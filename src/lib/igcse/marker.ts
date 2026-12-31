// The IGCSE paper marker, run in the browser: prepare the papers, read the scheme first, mark
// every part point by point, mark it again blind, test both against the papers, settle the
// differences and write the marked PDF. The model calls go through `ask`, which the page
// supplies, so this module never holds a key.
import { prepareStudent, prepareScheme, identify, studentText, tariffsOf, type Box, type Line, type StudentPage } from "./prepare";
import { checkMarking, differences, normId, type CheckResult, type SchemePart } from "./check";
import { BOARD_NAME, BOARD_RULES, MARK_SYS, READ_SYS, SCAN_SYS, SCHEME_SYS, SECOND_SYS, SETTLE_SYS, type Board } from "./prompts";

export type Ask = (o: { system: string; messages: any[]; json?: boolean; vision?: boolean; signal?: AbortSignal }) => Promise<string>;

export interface MarkInput {
  answerFiles: File[];
  schemeFiles: File[];
  schemeText: string;
  ask: Ask;
  readImage: (img: string, label: string) => Promise<string>; // plain transcription of a scheme page image
  fonts: () => Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }>;
  progress: (text: string, pct: number) => void;
}

export interface MarkOutput {
  result: CheckResult;
  paper: { board: Board | null; subject?: string; code?: string; series?: string };
  pdf: Uint8Array | null;
  transcript: string;
  report: any; // the shape the results panel already shows
  notes: string[];
}

/** The first complete {...} in a model's answer, whatever it wrote before or after it. */
function firstObject(s: string): string | null {
  const a = s.indexOf("{");
  if (a < 0) return null;
  let depth = 0, str = false, esc = false;
  for (let i = a; i < s.length; i++) {
    const c = s[i];
    if (str) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return s.slice(a, i + 1);
  }
  return null;
}

const json = (s: string) => {
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error(`The marker did not return a result: ${s.slice(0, 200)}`);
  // the usual slips: a comma before a closing bracket, or a raw line break inside a string
  const tidy = (t: string) => t.replace(/,\s*([}\]])/g, "$1").replace(/[\u0000-\u001f]+/g, " ");
  const tries = [firstObject(s), s.slice(a, b + 1)].filter(Boolean) as string[];
  let last: any;
  for (const t of tries)
    for (const v of [t, tidy(t)]) {
      try {
        return JSON.parse(v);
      } catch (e) {
        last = e;
      }
    }
  throw last;
};

async function pool<T, R>(items: T[], n: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const r: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        r[k] = await fn(items[k], k);
      }
    })
  );
  return r;
}

/** Runs a step, and again (up to three times in all) when the answer comes back unusable. */
async function twice<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if ((e as any)?.fatal || i >= 2) throw e;
      console.warn("[marker] retrying after:", String((e as any)?.message || e).slice(0, 400));
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
}

/** Transcribes every labelled line of writing on one page. */
/** A model's box_2d ([ymin, xmin, ymax, xmax] in thousandths) as a page box in points, or null. */
function boxFrom(b: any, p: StudentPage): Box | null {
  if (!Array.isArray(b) || b.length < 4 || b.some((v) => !Number.isFinite(+v))) return null;
  const y0 = Math.min(+b[0], +b[2]), y1 = Math.max(+b[0], +b[2]), x0 = Math.min(+b[1], +b[3]), x1 = Math.max(+b[1], +b[3]);
  if (y1 - y0 < 2 || x1 - x0 < 2 || x1 > 1010 || y1 > 1010) return null;
  const c = (v: number, of: number) => Math.max(0, Math.min(of, (v / 1000) * of));
  return [c(x0, p.wPt), c(y0, p.hPt), c(x1, p.wPt), c(y1, p.hPt)];
}

/** Word boxes for a line whose words were not measured: the box shared out by word length. */
function shareWords(box: Box, text: string): { words: Box[]; wordText: string[] } {
  const ws = text.split(/\s+/).filter(Boolean);
  if (!ws.length) return { words: [box], wordText: [] };
  const total = ws.reduce((a, w) => a + w.length + 1, 0);
  let x = box[0];
  const words = ws.map((w) => {
    const wd = ((w.length + 1) / total) * (box[2] - box[0]);
    const b: Box = [x, box[1], x + wd * (w.length / (w.length + 1)), box[3]];
    x += wd;
    return b;
  });
  return { words, wordText: ws };
}

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))) : 0;
};
const clean = (t: any) => String(t ?? "").replace(/\s+/g, " ").trim();

/**
 * Reads one page. A page with a text layer keeps its found lines and gains any writing the line
 * finder missed; a scanned page is read whole from the picture, printed text and writing alike.
 */
async function readPage(p: StudentPage, ask: Ask) {
  if (p.scan) return readScan(p, ask);
  const ink = p.lines.filter((l) => l.kind !== "text");
  const pos = (v: number, of: number) => Math.round((v / of) * 1000);
  const list = ink
    .map((l) => `${l.id} [${pos(l.box[1], p.hPt)},${pos(l.box[0], p.wPt)},${pos(l.box[3], p.hPt)},${pos(l.box[2], p.wPt)}]${l.kind === "drawing" ? " drawing" : ""}`)
    .join("\n");
  const got = await twice(async () =>
    json(
      await ask({
        system: READ_SYS,
        json: true,
        vision: true,
        messages: [
          {
            role: "user",
            content: [
              { image: ink.length ? p.labelled : p.img },
              { text: `Page ${p.n}. ${ink.length ? `Labels and their boxes [ymin, xmin, ymax, xmax]:\n${list}` : "The line finder found no writing on this page, so there are no labels: check every answer space yourself."}\n\nReturn the JSON now.` }
            ]
          }
        ]
      })
    )
  );
  const byId = new Map<string, string>();
  for (const x of Array.isArray(got.lines) ? got.lines : []) if (x && x.id) byId.set(String(x.id).trim().toLowerCase(), String(x.text ?? ""));
  for (const l of ink) l.text = clean(byId.get(l.id));
  // writing the line finder missed
  let n = ink.reduce((m, l) => Math.max(m, +l.id.slice(1) || 0), 0);
  for (const x of Array.isArray(got.extra) ? got.extra : []) {
    const text = clean(x?.text), box = boxFrom(x?.box_2d ?? x?.box, p);
    if (!text || !box) continue;
    // not new if it sits on a line already read, or is the printed paper itself
    if (p.lines.some((l) => overlap(l.box, box) > 0.5 && (l.kind !== "text" || l.text.replace(/\W/g, "").toLowerCase().includes(text.replace(/\W/g, "").toLowerCase())))) continue;
    const kind = /^\[(?!circled|ticked|crossed|illegible)/i.test(text) ? "drawing" : "writing";
    p.lines.push({ id: `i${++n}`, kind, box, words: shareWords(box, text).words, text });
  }
}

async function readScan(p: StudentPage, ask: Ask) {
  const got = await twice(async () => {
    const j = json(
      await ask({
        system: SCAN_SYS,
        json: true,
        vision: true,
        messages: [{ role: "user", content: [{ image: p.img }, { text: `Page ${p.n}. Return the JSON now.` }] }]
      })
    );
    if (!Array.isArray(j.items)) throw new Error("no items");
    return j;
  });
  const found = p.lines; // what the line finder saw: used to tighten the model's boxes
  const lines: Line[] = [];
  let t = 0, i = 0;
  for (const x of got.items) {
    const text = clean(x?.text);
    let box = boxFrom(x?.box_2d ?? x?.box, p);
    if (!text || !box) continue;
    const hit = found.filter((l) => overlap(l.box, box as Box) > 0.6 && l.box[3] - l.box[1] < (box as Box)[3] - (box as Box)[1] + 14);
    if (hit.length) {
      const u: Box = [Math.min(...hit.map((l) => l.box[0])), Math.min(...hit.map((l) => l.box[1])), Math.max(...hit.map((l) => l.box[2])), Math.max(...hit.map((l) => l.box[3]))];
      if (overlap(u, box) > 0.5 && u[2] - u[0] < (box[2] - box[0]) * 1.6) box = u;
    }
    const kind = x.kind === "printed" ? "text" : x.kind === "drawing" ? "drawing" : "writing";
    const sw = shareWords(box, text);
    lines.push(kind === "text" ? { id: `t${++t}`, kind, box, words: sw.words, wordText: sw.wordText, text } : { id: `i${++i}`, kind, box, words: sw.words, text });
  }
  p.lines = lines;
  p.tariffs = tariffsOf(lines, p.wPt);
}

const chunk = <T,>(a: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

/** Parts in groups of whole questions, so a question is never split between two markings. */
function groups(parts: SchemePart[], size = 10): SchemePart[][] {
  const byQ: SchemePart[][] = [];
  let last = "";
  for (const p of parts) {
    const q = String(p.id).match(/^\D*(\d+)/)?.[1] || p.id;
    if (q !== last || !byQ.length) byQ.push([]);
    byQ[byQ.length - 1].push(p);
    last = q;
  }
  const out: SchemePart[][] = [];
  for (const g of byQ) {
    const cur = out[out.length - 1];
    if (cur && cur.length + g.length <= size) cur.push(...g);
    else out.push(...(g.length > size ? chunk(g, size) : [[...g]]));
  }
  return out;
}

export async function markPaper(inp: MarkInput): Promise<MarkOutput> {
  const { ask, progress } = inp;
  const notes: string[] = [];

  // 1. prepare
  progress("Finding every line of writing on the paper", 3);
  const S = await prepareStudent(inp.answerFiles, (n) => progress(`Mapping page ${n} of the paper`, Math.min(12, 3 + n)));
  progress("Reading the mark scheme", 13);
  const M = await prepareScheme(inp.schemeFiles);
  const msPages: string[] = [];
  let k = 0;
  await pool(M.pages, 4, async (pg, i) => {
    msPages[i] = pg.text || (pg.img ? await inp.readImage(pg.img, pg.label) : "");
    k++;
    progress(`Reading the mark scheme, page ${k} of ${M.pages.length}`, 13 + Math.round((k / Math.max(1, M.pages.length)) * 7));
  });
  const msText = [msPages.map((t, i) => `[${M.pages[i].label}]\n${t}`).join("\n\n"), inp.schemeText.trim()].filter(Boolean).join("\n\n");
  if (msText.replace(/\s/g, "").length < 40) throw new Error("The mark scheme could not be read. Upload the PDF, a sharper photo, or type it in.");

  const idP = identify(S.text), idM = identify(msText);
  if (idP.codes.length && idM.codes.length && !idP.codes.some((c) => idM.codes.includes(c)))
    throw new Error(
      `This looks like paper ${idP.codes[0]}, but the mark scheme is for ${idM.codes[0]}. Upload the mark scheme for the same paper, or remove the codes if you are sure they match.`
    );
  const board: Board | null = idM.board || idP.board;
  const rules = board ? BOARD_RULES[board] : `The exam board could not be identified. Follow the mark scheme's own instructions first; otherwise use these Cambridge rules.\n${BOARD_RULES.cambridge}`;

  // 2. read the writing, and at the same time 3. read the scheme, before any answer
  // every page is looked at: writing the line finder cannot see (faint pencil, ticks) is still writing
  const toRead = S.pages;
  let r = 0, sc = 0;
  // the scheme goes a few pages at a time, so each answer is short and they run side by side
  const msChunks: string[] = [];
  for (const t of [...msPages.map((t, i) => (t.trim() ? `[${M.pages[i].label}]\n${t}` : "")), inp.schemeText.trim()].filter(Boolean)) {
    const last = msChunks.length - 1;
    if (last >= 0 && msChunks[last].length + t.length < 5000) msChunks[last] += "\n\n" + t;
    else msChunks.push(t.slice(0, 30000));
  }
  const show = () =>
    progress(
      `Reading the writing (${r} of ${toRead.length} pages) and the mark scheme (${sc} of ${msChunks.length} sections)`,
      20 + Math.round(((r + sc) / Math.max(1, toRead.length + msChunks.length)) * 30)
    );
  show();
  const readingP = pool(toRead, 5, async (p) => {
    try {
      await readPage(p, ask);
    } catch (e) {
      if ((e as any)?.fatal) throw e;
      // Marking writing that could not be read would mislead the student, so stop here.
      throw new Error(
        `The handwriting reader is not answering right now, so page ${p.n} could not be read and the paper was not marked. Please try again in a few minutes.`
      );
    }
    r++;
    show();
  });
  const schemeP = pool(msChunks, 4, async (text, i) => {
    const out = await twice(async () => json(await ask({
          system: SCHEME_SYS,
          json: true,
          messages: [
            {
              role: "user",
              content: `BOARD RULES:\n${rules}\n\nMARK SCHEME (section ${i + 1} of ${msChunks.length}; list only the parts whose marking points appear in this section, and return "parts": [] if it holds only general guidance):\n${text}\n\nReturn the JSON now.`
            }
          ]
        })
      )
    );
    sc++;
    show();
    return out;
  });
  const [, schs] = await Promise.all([readingP, schemeP]);
  const listing = studentText(S.pages);
  // Sections that list no parts are the scheme's general rules (units, error carried forward,
  // what the codes mean). They apply to every part, so they go with every marking request.
  const guidance = msChunks
    .filter((_, i) => !(Array.isArray(schs[i]?.parts) && schs[i].parts.length))
    .join("\n\n")
    .slice(0, 5000);
  const sch = { paper: schs.map((x) => x?.paper).find((x) => x && (x.code || x.subject || x.board)) || {}, parts: schs.flatMap((x) => (Array.isArray(x?.parts) ? x.parts : [])) };
  const scheme: SchemePart[] = (Array.isArray(sch.parts) ? sch.parts : [])
    .filter((p: any) => p && p.id != null && +p.max > 0)
    .map((p: any) => ({
      id: String(p.id).trim(),
      max: Math.round(+p.max),
      any_of: +p.any_of > 0 ? Math.round(+p.any_of) : undefined,
      scheme: p.scheme ? String(p.scheme) : undefined,
      level: !!p.level,
      points: (Array.isArray(p.points) ? p.points : []).map((x: any) => ({
        point: String(x.point ?? x ?? ""),
        marks: Math.max(1, Math.round(+x.marks || 1)),
        code: x.code ? String(x.code) : undefined,
        needs: Array.isArray(x.needs) ? x.needs : undefined
      }))
    }));
  // a part that straddles two sections is listed twice: keep the fuller one
  const byId = new Map<string, SchemePart>();
  for (const p of scheme) {
    const k = normId(p.id), old = byId.get(k);
    if (!old || p.points.length > old.points.length) byId.set(k, old ? { ...p, max: Math.max(p.max, old.max) } : p);
  }
  const parts = [...byId.values()];
  if (!parts.length) throw new Error("No questions could be found in the mark scheme. Check that it is the right file.");
  const paper = {
    board: (sch.paper?.board in BOARD_RULES ? sch.paper.board : board) as Board | null,
    subject: sch.paper?.subject || undefined,
    code: idM.codes[0] || sch.paper?.code || idP.codes[0] || undefined,
    series: idM.series || sch.paper?.series || idP.series || undefined
  };
  const stated = idP.total || idM.total || null;
  const rulesFinal = paper.board ? BOARD_RULES[paper.board] : rules;

  // 4. mark, and mark again blind, at the same time
  // Each request carries only its own parts (with their scheme text), not the whole mark scheme.
  const base = `BOARD: ${paper.board ? BOARD_NAME[paper.board] : "unknown"}\n\nBOARD RULES:\n${rulesFinal}${guidance ? `\n\nTHE MARK SCHEME'S GENERAL RULES (they apply to every part):\n${guidance}` : ""}\n\nSTUDENT'S PAGES (labelled lines):\n${listing}`;
  const gs = groups(parts, 6);
  let done = 0;
  const step = () => progress(`Marking point by point, twice (${done} of ${gs.length * 2} markings done)`, 50 + Math.round((done / (gs.length * 2)) * 32));
  step();
  const jobs = gs.flatMap((g) => [{ g, blind: false }, { g, blind: true }]);
  const outs = await pool(jobs, 6, async ({ g, blind }) => {
    let out: any = null;
    try {
      out = await twice(async () => json(await ask({
            system: blind ? SECOND_SYS : MARK_SYS,
            json: true,
            messages: [
              {
                role: "user",
                content: blind
                  ? `${base}\n\nPARTS (id, max and mark scheme):\n${JSON.stringify(g.map((p) => ({ id: p.id, max: p.max, any_of: p.any_of, scheme: p.scheme, points: p.points.map((x) => x.point) })))}\n\nRead each answer from the lines under that part's own printed question number. Mark every part now. Return the JSON only.`
                  : `${base}\n\nPARTS TO MARK (prepared from the scheme, with the scheme's own words):\n${JSON.stringify(g)}\n\nA paper can repeat similar wording, so cite only the lines that sit under that part's own printed question number. Mark these parts now. Return the JSON only.`
              }
            ]
          })
        )
      );
    } catch (e) {
      if (!blind) throw e; // the first marking is needed; a missing second marking is reported
    }
    done++;
    step();
    return out;
  });
  const first = jobs.map((j, i) => (j.blind ? [] : Array.isArray(outs[i]?.questions) ? outs[i].questions : []));
  const blindOuts = jobs.map((j, i) => (j.blind ? outs[i] : undefined)).filter((x) => x !== undefined);
  const second: Record<string, any> | null = blindOuts.every((x) => !x) ? null : Object.assign({}, ...blindOuts.filter(Boolean));
  if (blindOuts.some((x) => !x) && second) notes.push("Part of the second, independent marking did not finish, so some marks were not double-checked.");
  let raw: any[] = first.flat();
  if (!raw.length) throw new Error("No questions could be marked. Check the mark scheme and the answer pages.");

  // Answers the marking skipped: a part left blank although writing on the pages belongs to no part
  // (or the marking gave it marks without an answer). Those parts are marked again, on their own.
  {
    const flatT = (t: any) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
    const claimed = flatT(raw.map((q) => q?.answer || "").join(" "));
    const loose = S.pages.flatMap((p) =>
      p.lines.filter((l) => l.kind !== "text" && flatT(l.text).length >= 2 && !claimed.includes(flatT(l.text))).map((l) => `p${p.n}:${l.id}`)
    );
    const byId = new Map<string, any>(raw.filter((q) => q && q.id != null).map((q) => [normId(q.id), q]));
    const skipped = parts.filter((p) => {
      const q = byId.get(normId(p.id));
      if (!q) return true;
      if (String(q.answer || "").trim()) return false;
      return loose.length > 0 || +q.mark > 0 || (Array.isArray(q.points) && q.points.some((x: any) => +x?.given > 0));
    });
    if (skipped.length) {
      progress(`Looking again at ${skipped.length} answer${skipped.length > 1 ? "s" : ""} the first marking passed over`, 82);
      const again = await pool(groups(skipped, 6), 4, async (g) => {
        try {
          return await twice(async () =>
            json(
              await ask({
                system: MARK_SYS,
                json: true,
                messages: [
                  {
                    role: "user",
                    content: `${base}\n\nPARTS TO MARK (prepared from the scheme, with the scheme's own words):\n${JSON.stringify(g)}\n\nAn earlier marking found NO answer for these parts.${loose.length ? ` Yet these lines of the student's writing were not used for any part: ${loose.slice(0, 80).join(", ")}.` : ""} Look again at the lines under each part's own printed question number, and at later pages for a continued answer. Give "answer": "" only when that space is truly empty. Mark these parts now. Return the JSON.`
                  }
                ]
              })
            )
          );
        } catch {
          return null; // the first marking stands
        }
      });
      const found = new Map<string, any>();
      for (const o of again) for (const q of Array.isArray(o?.questions) ? o.questions : []) if (q && q.id != null && String(q.answer || "").trim()) found.set(normId(q.id), q);
      if (found.size) raw = [...raw.filter((q) => !(q && q.id != null && found.has(normId(q.id)))), ...found.values()];
    }
  }
  let result = checkMarking(raw, parts, S.pages, stated);
  if (!second) notes.push("The second, independent marking did not finish, so the marks were not double-checked this time.");

  // 5. settle what the two markings disagree on
  const diff = differences(result.parts, second);
  if (diff.length) {
    progress(`Settling ${diff.length} part${diff.length > 1 ? "s" : ""} the two markings disagree on`, 84);
    const ids = new Set(diff.map((d) => normId(d.id)));
    try {
      const s = json(
        await ask({
          system: SETTLE_SYS,
          json: true,
          signal: AbortSignal.timeout(110000),
          messages: [
            {
              role: "user",
              content: `${base}\n\nTHE PARTS IN DOUBT:\n${JSON.stringify(
                diff.map((d) => ({
                  first: raw.find((q) => normId(q.id) === normId(d.id)),
                  second: { mark: d.second, why: d.why },
                  prepared: parts.find((p) => normId(p.id) === normId(d.id))
                }))
              )}\n\nDecide each part. Return the JSON only.`
            }
          ]
        })
      );
      const fixed = new Map<string, any>();
      for (const q of Array.isArray(s.questions) ? s.questions : []) if (q?.id != null && ids.has(normId(q.id))) fixed.set(normId(q.id), q);
      raw = raw.map((q) => fixed.get(normId(q.id)) || q);
      result = checkMarking(raw, parts, S.pages, stated);
    } catch {
      /* fall through: the remaining differences are flagged below */
    }
    for (const d of differences(result.parts, second)) {
      const q = result.parts.find((p) => normId(p.id) === normId(d.id))!;
      if (!q.settled) {
        const why = `two independent markings gave ${d.first} and ${d.second} marks`;
        q.check = q.check ? `${q.check}; ${why}` : why;
      }
    }
    result.checks = result.parts.filter((p) => p.check).map((p) => p.id);
  }
  notes.push(...result.warnings.slice(0, 8));

  // 6. the marked paper
  progress("Writing the marking onto the paper", 92);
  let pdf: Uint8Array | null = null;
  let transcript = "";
  try {
    const { annotate } = await import("./annotate");
    const title = (inp.answerFiles[0]?.name || "Paper").replace(/\.[^.]+$/, "");
    const out = await annotate({ result, pages: S.pages, sources: S.sources, fonts: await inp.fonts(), paper, title });
    pdf = out.pdf;
    transcript = out.transcript;
  } catch (e) {
    console.warn("[marking] annotate:", e);
  }

  // 7. the report the results panel shows
  const lost = result.parts.filter((q) => q.mark < q.max);
  const report = {
    overall_feedback:
      `${result.got} out of ${result.total} marks` +
      (paper.board ? `, marked to the ${BOARD_NAME[paper.board]} rules` : "") +
      (paper.code ? ` for paper ${paper.code}` : "") +
      `. ${lost.length ? `Marks were lost on ${lost.length} part${lost.length > 1 ? "s" : ""}.` : "Every part earned full marks."}` +
      (result.checks.length ? ` A teacher should check ${result.checks.join(", ")}.` : "") +
      " Marks are checked twice, but this is still an AI marking: use it to learn, not as an official grade.",
    questions: result.parts.map((q) => ({
      id: q.id,
      question: q._question || "",
      max_marks: q.max,
      awarded: q.mark,
      student_answer: q.answer || "",
      correct_answer: q.mark < q.max ? q.correct_answer || "" : "",
      check: q.check || "",
      points: q.points.map((p) => ({ text: p.point + (p.given > 0 ? "" : p.reason ? ` (${p.reason})` : ""), earned: p.given > 0 })),
      mistakes: [
        ...q.points
          .filter((p) => !(p.given > 0) && p.reason && p.reason !== "not given")
          .map((p) => ({ issue: `${p.point}: ${p.reason}`, fix: q.correct_answer || "", tip: "" })),
        ...(q.errors || []).map((e) => ({ issue: (e.quote ? `"${e.quote}": ` : "") + e.why, fix: q.correct_answer || "", tip: "" })),
        ...(q.comment ? [{ issue: q.comment, fix: "", tip: "" }] : [])
      ]
    }))
  };
  return { result, paper, pdf, transcript, report, notes };
}
