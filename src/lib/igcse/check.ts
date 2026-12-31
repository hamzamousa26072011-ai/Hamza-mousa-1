// Tests the examiner model's marking against the papers, as the skill's check step does:
// marks add up, credited points have the student's words as evidence, dependent marks hold,
// every place is on the page, and the two blind markings agree. What code can settle it fixes;
// what it cannot is flagged for the teacher.
import type { Box, StudentPage } from "./prepare";

export interface Point {
  point: string;
  marks?: number;
  given: number;
  evidence?: string;
  at?: string[];
  reason?: string;
  code?: string;
  needs?: number[];
  implied?: boolean;
}

export interface Part {
  id: string;
  page?: number;
  question_at?: string;
  max: number;
  any_of?: number;
  answer: string;
  points: Point[];
  errors?: { quote?: string; why: string; at?: string[] }[];
  other_writing?: string[];
  mark: number;
  correct_answer?: string;
  comment?: string;
  check?: string;
  settled?: string;
  level?: string;
  strengths?: string[];
  missing?: string[];
  scheme?: string;
  // filled in here
  _page: number;
  _green: Hit[];
  _red: Hit[];
  _wantY: number | null;
  _question: string;
}

export interface Hit {
  page: number;
  rects: Box[];
}

export interface SchemePart {
  id: string;
  max: number;
  any_of?: number;
  scheme?: string;
  level?: boolean;
  points: { point: string; marks?: number; code?: string; needs?: number[] }[];
}

const int = (v: any, d = 0) => (Number.isFinite(+v) ? Math.round(+v) : d);
const flat = (s: any) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9.+\-×x/=]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const normId = (id: any) =>
  String(id ?? "")
    .toUpperCase()
    .replace(/^\s*(Q(UESTION)?\.?\s*)/, "")
    .replace(/[^0-9A-Z]/g, "");

/** Share of the quote's words found, in order, in the answer. */
function covered(quote: string, answer: string): number {
  const q = flat(quote).split(" ").filter(Boolean);
  if (!q.length) return 1;
  const a = flat(answer);
  let hit = 0;
  for (const piece of String(quote).split(/\.\.\.|…/)) {
    const ws = flat(piece).split(" ").filter(Boolean);
    if (ws.length && a.includes(ws.join(" "))) hit += ws.length;
    else hit += ws.filter((w) => a.includes(w)).length * 0.6;
  }
  return hit / q.length;
}

/** Word boxes of a line as the model counts its words (its own transcription). */
function wordGeom(p: StudentPage, id: string): { text: string[]; boxes: Box[]; line: Box } | null {
  const l = p.lines.find((x) => x.id === id);
  if (!l) return null;
  if (l.kind === "text") return { text: l.wordText || [], boxes: l.words, line: l.box };
  const text = l.text.split(/\s+/).filter(Boolean);
  if (!text.length || text.length === l.words.length) return { text, boxes: text.length ? l.words : [l.box], line: l.box };
  // counts differ: share the line out by characters
  const total = text.reduce((a, w) => a + w.length + 1, 0);
  const [x0, y0, x1, y1] = l.box;
  let c = 0;
  const boxes = text.map((w) => {
    const a = x0 + ((x1 - x0) * c) / total;
    c += w.length + 1;
    return [a, y0, x0 + ((x1 - x0) * (c - 1)) / total, y1] as Box;
  });
  return { text, boxes, line: l.box };
}

type Sel = { page: number; line: string; idx: Set<number> } | { page: number; box: Box };

/** "p3:i4", "p3:i4:2-5", "p3:i4-i6", "p3:t9:1-3", "p3:box:x0,y0,x1,y1" -> selections */
function parsePlace(ref: string, pages: StudentPage[], defPage: number): Sel[] | null {
  const s = String(ref || "").trim().replace(/\*/g, "");
  let m = s.match(/^(?:p(\d+):)?box:([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/i);
  if (m) {
    const page = m[1] ? +m[1] : defPage;
    if (!pages[page - 1]) return null;
    return [{ page, box: [+m[2], +m[3], +m[4], +m[5]] }];
  }
  m = s.match(/^(?:p(\d+):)?([it])(\d+)(?:-[it]?(\d+))?(?::(\d+)(?:-(\d+))?)?$/i);
  if (!m) return null;
  const page = m[1] ? +m[1] : defPage;
  const P = pages[page - 1];
  if (!P) return null;
  const kind = m[2].toLowerCase();
  const a = +m[3], b = m[4] ? +m[4] : a;
  const out: Sel[] = [];
  for (let n = Math.min(a, b); n <= Math.max(a, b); n++) {
    const id = `${kind}${n}`;
    const g = wordGeom(P, id);
    if (!g) continue;
    const all = new Set(g.boxes.map((_, i) => i));
    let idx = all;
    if (m[5] && a === b) {
      const w0 = Math.max(1, +m[5]), w1 = m[6] ? +m[6] : w0;
      idx = new Set([...all].filter((i) => i + 1 >= w0 && i + 1 <= w1));
      if (!idx.size) idx = all;
    }
    out.push({ page, line: id, idx });
  }
  return out.length ? out : null;
}

/** Narrows a whole-line selection to the quoted words when the quote is found on that line. */
function narrow(sel: Sel, quote: string | undefined, pages: StudentPage[]): Sel {
  if (!quote || "box" in sel) return sel;
  const g = wordGeom(pages[sel.page - 1], sel.line);
  if (!g || sel.idx.size !== g.boxes.length || g.text.length !== g.boxes.length) return sel;
  const words = g.text.map(flat);
  for (const piece of String(quote).split(/\.\.\.|…/)) {
    const q = flat(piece).split(" ").filter(Boolean);
    if (!q.length || q.length >= words.length) continue;
    for (let i = 0; i + q.length <= words.length; i++)
      if (q.every((w, k) => words[i + k] === w)) return { ...sel, idx: new Set(q.map((_, k) => i + k)) };
  }
  return sel;
}

const pageOfPlace = (ref?: string) => {
  const m = String(ref || "").match(/^p(\d+):/i);
  return m ? +m[1] : 0;
};

export interface CheckResult {
  parts: Part[];
  got: number;
  total: number;
  warnings: string[];
  checks: string[];
}

/**
 * Normalises the marking and works out where everything goes on the paper.
 * `scheme` is the prepared list of parts; the marking must cover every one of them.
 */
export function checkMarking(raw: any[], scheme: SchemePart[], pages: StudentPage[], statedTotal: number | null): CheckResult {
  const warnings: string[] = [];
  const byId = new Map<string, any>();
  for (const q of Array.isArray(raw) ? raw : []) if (q && q.id != null && !byId.has(normId(q.id))) byId.set(normId(q.id), q);
  const order: SchemePart[] = scheme.length ? scheme : [...byId.values()].map((q) => ({ id: String(q.id), max: int(q.max, 1), points: [] as any[] }));
  const parts: Part[] = [];
  let lastPage = 1;

  for (const sp of order) {
    const q = byId.get(normId(sp.id)) || {};
    const max = Math.max(1, int(sp.max || q.max, 1));
    if (q.max != null && int(q.max) !== max) warnings.push(`${sp.id}: the marking used max ${q.max}, the mark scheme gives ${max}`);
    const anyOf = int(q.any_of ?? sp.any_of, 0) || undefined;
    const answer = typeof q.answer === "string" ? q.answer : "";
    const srcPts: any[] = Array.isArray(q.points) && q.points.length ? q.points : (sp.points || []).map((p) => ({ ...p, given: 0 }));
    const points: Point[] = srcPts.map((p) => {
      const marks = Math.max(1, int(p.marks, 1));
      return {
        point: String(p.point ?? p.text ?? "").trim(),
        marks,
        given: Math.min(marks, Math.max(0, int(p.given ?? (p.earned ? marks : 0)))),
        evidence: p.evidence ? String(p.evidence) : undefined,
        at: Array.isArray(p.at) ? p.at.map(String) : p.at ? [String(p.at)] : undefined,
        reason: p.reason ? String(p.reason).replace(/:\s*/g, ", ") : undefined,
        code: p.code ? String(p.code) : undefined,
        needs: Array.isArray(p.needs) ? p.needs.map((n: any) => int(n)).filter((n: number) => n > 0) : undefined,
        implied: !!p.implied
      };
    });
    const part: Part = {
      id: String(sp.id),
      page: int(q.page, 0) || undefined,
      question_at: q.question_at ? String(q.question_at) : undefined,
      max,
      any_of: anyOf,
      answer,
      points,
      errors: Array.isArray(q.errors) ? q.errors.filter((e: any) => e && (e.why || e.quote)).map((e: any) => ({ quote: e.quote, why: String(e.why || "wrong"), at: Array.isArray(e.at) ? e.at : e.at ? [e.at] : [] })) : [],
      other_writing: Array.isArray(q.other_writing) ? q.other_writing : [],
      mark: 0,
      correct_answer: q.correct_answer ? String(q.correct_answer) : undefined,
      comment: q.comment ? String(q.comment) : undefined,
      check: q.check ? String(q.check) : undefined,
      settled: q.settled ? String(q.settled) : undefined,
      level: q.level && typeof q.level === "string" ? q.level : undefined,
      strengths: Array.isArray(q.strengths) ? q.strengths.map(String) : undefined,
      missing: Array.isArray(q.missing) ? q.missing.map(String) : undefined,
      scheme: sp.scheme,
      _page: 1,
      _green: [],
      _red: [],
      _wantY: null,
      _question: ""
    };
    const addCheck = (why: string) => {
      if (!part.check) part.check = why;
      else if (!part.check.includes(why)) part.check += "; " + why;
    };
    if (!byId.has(normId(sp.id))) addCheck("this part was not found in the marking, so it shows 0 until a teacher marks it");

    // dependent marks: an A mark needs its M mark
    part.points.forEach((p, i) => {
      if (p.given > 0 && p.needs?.some((n) => n !== i + 1 && !(part.points[n - 1]?.given > 0))) {
        p.given = 0;
        p.reason = p.reason || "depends on an earlier mark that was not earned";
      }
    });
    const blank = !answer.trim();
    for (const p of part.points) {
      if (p.given > 0 && !p.implied && !part.level) {
        if (!p.evidence) addCheck(`"${p.point.slice(0, 40)}" was credited without a quote from the answer`);
        else if (!blank && covered(p.evidence, answer) < 0.6) addCheck(`the evidence for "${p.point.slice(0, 40)}" could not be matched to the transcribed answer`);
      }
      if (p.given < (p.marks || 1) && p.at?.length && !p.reason) p.reason = "not given";
    }
    if (blank && part.points.some((p) => p.given > 0)) {
      part.points.forEach((p) => (p.given = 0));
      addCheck("marks had been given to a blank answer and were removed");
    }
    const sum = part.points.reduce((a, p) => a + p.given, 0);
    part.mark = Math.min(sum, anyOf || max, max);
    if (q.mark != null && int(q.mark) !== part.mark) warnings.push(`${part.id}: mark ${q.mark} did not match its credited points; set to ${part.mark}`);
    if (part.mark < max && !part.correct_answer)
      part.correct_answer = part.points.filter((p) => !(p.given > 0)).map((p) => p.point).join("; ");
    if (/\[(illegible|unclear)/i.test(answer)) addCheck("part of the answer could not be read");
    if (part.level && max >= 4) addCheck("levels-of-response marking is a best-fit judgement");

    // page and places
    const pg =
      part.page && pages[part.page - 1]
        ? part.page
        : pageOfPlace(part.question_at) || pageOfPlace(part.points.flatMap((p) => p.at || [])[0]) || lastPage;
    part._page = pages[pg - 1] ? pg : 1;
    lastPage = part._page;
    const sels: { sel: Sel; red: boolean }[] = [];
    const add = (refs: string[] | undefined, red: boolean, quote?: string) => {
      for (const r of refs || []) {
        const s = parsePlace(r, pages, part._page);
        if (!s) {
          warnings.push(`${part.id}: the place "${r}" is not on the paper`);
          continue;
        }
        s.forEach((x) => sels.push({ sel: narrow(x, quote, pages), red }));
      }
    };
    for (const p of part.points) if (p.at?.length) add(p.at, !(p.given > 0), p.evidence);
    for (const e of part.errors || []) add(e.at, true, e.quote);
    part._green = toHits(sels, false, pages);
    part._red = toHits(sels, true, pages);
    if (!blank && !part._green.length && !part._red.length) warnings.push(`${part.id}: nothing on the paper is highlighted for this answer`);

    // where the note should sit: level with the answer, else the question line, else the printed mark box
    const qs = part.question_at ? parsePlace(part.question_at, pages, part._page) : null;
    const qLine = qs && !("box" in qs[0]) ? pages[qs[0].page - 1].lines.find((l) => l.id === (qs[0] as any).line) : null;
    if (qLine) part._question = qLine.text;
    const hits = [...part._green, ...part._red].filter((h) => h.page === part._page).flatMap((h) => h.rects);
    part._wantY = hits.length ? Math.min(...hits.map((r) => r[1])) : qLine && qs![0].page === part._page ? qLine.box[1] : null;
    parts.push(part);
  }

  // printed mark boxes against the parts
  const tariffs = pages.flatMap((p) => p.tariffs.map((t) => t.marks));
  if (tariffs.length >= 3 && tariffs.length === parts.length) {
    const i = tariffs.findIndex((t, k) => t !== parts[k].max);
    if (i >= 0) warnings.push(`the printed mark boxes read ${tariffs.join(" ")} but the parts are ${parts.map((p) => p.max).join(" ")} (first difference at part ${parts[i].id})`);
  }
  const total = parts.reduce((a, p) => a + p.max, 0);
  if (statedTotal && statedTotal !== total) warnings.push(`the paper is out of ${statedTotal} but the parts add up to ${total}`);
  return {
    parts,
    got: parts.reduce((a, p) => a + p.mark, 0),
    total,
    warnings,
    checks: parts.filter((p) => p.check).map((p) => p.id)
  };
}

/** One band per run of selected words on a line. Red wins where the two colours meet. */
function toHits(sels: { sel: Sel; red: boolean }[], red: boolean, pages: StudentPage[]): Hit[] {
  const byLine = new Map<string, { page: number; line: string; g: Set<number>; r: Set<number> }>();
  const boxes: Hit[] = [];
  for (const { sel, red: isRed } of sels) {
    if ("box" in sel) {
      if (isRed === red) boxes.push({ page: sel.page, rects: [sel.box] });
      continue;
    }
    const k = `${sel.page}:${sel.line}`;
    const e = byLine.get(k) || { page: sel.page, line: sel.line, g: new Set<number>(), r: new Set<number>() };
    sel.idx.forEach((i) => (isRed ? e.r : e.g).add(i));
    byLine.set(k, e);
  }
  const out: Hit[] = [...boxes];
  for (const e of byLine.values()) {
    const want = red ? e.r : new Set([...e.g].filter((i) => !e.r.has(i)));
    if (!want.size) continue;
    const g = wordGeom(pages[e.page - 1], e.line);
    if (!g) continue;
    const idx = [...want].sort((a, b) => a - b);
    const rects: Box[] = [];
    let run: number[] = [];
    const flush = () => {
      if (!run.length) return;
      const bs = run.map((i) => g.boxes[i]).filter(Boolean);
      if (bs.length) {
        // a run that starts or ends the line reaches the line's own edge, so no ink is left out
        const x0 = run[0] === 0 ? g.line[0] : Math.min(...bs.map((b) => b[0]));
        const x1 = run[run.length - 1] === g.boxes.length - 1 ? g.line[2] : Math.max(...bs.map((b) => b[2]));
        rects.push([x0, Math.min(g.line[1], ...bs.map((b) => b[1])), x1, Math.max(g.line[3], ...bs.map((b) => b[3]))]);
      }
      run = [];
    };
    for (const i of idx) {
      if (run.length && i !== run[run.length - 1] + 1) flush();
      run.push(i);
    }
    flush();
    if (rects.length) out.push({ page: e.page, rects });
  }
  return out;
}

/** Parts where the blind second marking gave a different mark. */
export function differences(parts: Part[], second: Record<string, any> | null): { id: string; first: number; second: number; why: string }[] {
  if (!second || typeof second !== "object") return [];
  const s = new Map<string, any>();
  for (const [k, v] of Object.entries(second)) s.set(normId(k), v);
  const out: { id: string; first: number; second: number; why: string }[] = [];
  for (const p of parts) {
    const v = s.get(normId(p.id));
    if (!v || !Number.isFinite(+v.mark)) continue;
    if (Math.round(+v.mark) !== p.mark) out.push({ id: p.id, first: p.mark, second: Math.round(+v.mark), why: String(v.why || "") });
  }
  return out;
}
