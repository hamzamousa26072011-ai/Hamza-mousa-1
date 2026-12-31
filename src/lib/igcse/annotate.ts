// Writes the marked PDF the way the IGCSE paper marker skill does (scripts/lib/annotate.mjs):
// green and red highlights on the student's own writing, a side note beside each answer in an
// added margin, the total on page 1 and a mark table at the end. Also writes the transcript.
import { BlendMode, PDFDocument, PDFFont, PDFPage, degrees, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Part, CheckResult } from "./check";
import type { Source, StudentPage } from "./prepare";
import { BOARD_NAME, type Board } from "./prompts";

const hex = (h: string) => rgb(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]));
const C = {
  green: hex("#9BE88F"),
  red: hex("#FF9E9E"),
  okText: hex("#14703A"),
  badText: hex("#B3201B"),
  part: hex("#9A5B00"),
  ink: hex("#1F2937"),
  soft: hex("#5B6472"),
  line: hex("#C9CED6"),
  paper: hex("#FBFBFC"),
  white: rgb(1, 1, 1),
  checkBg: hex("#FFF4D6"),
  check: hex("#8A5A00")
};
type Col = ReturnType<typeof rgb>;
const G = 10; // gap between paper and notes

interface Block {
  t: string;
  c: Col;
  bold: boolean;
  ind: number;
  bg?: boolean;
  lines?: string[];
}

const isLetter = (q: Part) => q.max === 1 && q.points.length === 1 && /^[A-H]$/i.test(String(q.points[0].point).trim());

/** What the side note says, in the skill's words. */
export function noteOf(q: Part): Block[] {
  const pts = q.points;
  const got = pts.filter((p) => p.given > 0);
  const lost = pts.filter((p) => !(p.given > 0));
  const o: Block[] = [];
  const add = (t: string | undefined, c: Col = C.ink, bold = false, ind = 0) => {
    if (t) o.push({ t, c, bold, ind });
  };
  const mark = (p: Part["points"][number]) =>
    (p.code ? `${p.code} ` : "") + p.point + (p.implied && p.given > 0 ? " (not written, but shown by the correct answer)" : "");
  const full = q.mark === q.max;
  const blank = !q.answer.trim();
  if (q.level) {
    add(full ? `Correct. ${q.level}. The answer meets everything the mark scheme asks for at this level:` : `${q.level}.`, full ? C.okText : C.ink, true);
    for (const p of pts) add(p.reason ? p.reason[0].toUpperCase() + p.reason.slice(1) : "");
    for (const s of q.strengths || []) add(`✓ ${s}`, C.okText, false, 8);
    for (const s of q.missing || []) add(`✗ ${s}`, C.badText, false, 8);
  } else if (full) {
    const n = got.length;
    const implied = got.some((p) => p.implied);
    add(
      q.any_of && q.any_of < pts.length
        ? `Correct. The student states ${n} valid mark scheme point${n > 1 ? "s" : ""} (${q.any_of} needed):`
        : implied
        ? "Correct. The answer earns all the mark scheme points:"
        : n > 1
        ? "Correct. The student states all the mark scheme points:"
        : "Correct. The student states the mark scheme point:",
      C.okText,
      true
    );
    got.forEach((p) => add(`✓ ${mark(p)}`, C.okText, false, 8));
  } else {
    add(blank ? "No answer given." : q.mark ? "Partly correct." : "Incorrect.", q.mark ? C.part : C.badText, true);
    got.forEach((p) => add(`✓ ${mark(p)}`, C.okText, false, 8));
    const mcq = isLetter(q) && !blank;
    const why = mcq ? [] : lost.filter((p) => p.reason);
    const rest = mcq ? [] : lost.filter((p) => !p.reason);
    if (mcq) add(`✗ The student chose ${q.answer.trim()}${lost[0]?.reason ? `: ${lost[0].reason}` : ""}`, C.badText, false, 8);
    why.forEach((p) => add(`✗ ${mark(p)}: ${p.reason}`, C.badText, false, 8));
    if (rest.length && !blank && !q.any_of) rest.forEach((p) => add(`✗ ${mark(p)}: not given`, C.badText, false, 8));
  }
  for (const x of q.errors || []) add(`✗ ${x.quote ? `"${x.quote}": ` : ""}${x.why}`, C.badText, false, 8);
  if (q.comment) add(q.comment, C.soft);
  if (!full) {
    add("Correct answer:", C.ink, true);
    add(q.correct_answer);
  }
  if (q.check) o.push({ t: `Teacher to check: ${q.check}`, c: C.check, bold: true, ind: 0, bg: true });
  return o;
}

export interface AnnotateInput {
  result: CheckResult;
  pages: StudentPage[];
  sources: Source[];
  fonts: { regular: ArrayBuffer; bold: ArrayBuffer };
  paper: { board?: Board | null; subject?: string; code?: string; series?: string };
  title: string;
}

export async function annotate(inp: AnnotateInput): Promise<{ pdf: Uint8Array; transcript: string }> {
  const { result: R, pages } = inp;
  const Q = R.parts;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(inp.fonts.regular, { subset: true });
  const bold = await doc.embedFont(inp.fonts.bold, { subset: true });
  const okChars = new Set(reg.getCharacterSet());
  const safe = (s: any) =>
    [...String(s ?? "").replace(/\t/g, " ")].map((ch) => (ch === "\n" || okChars.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  const wrap = (t: string, f: PDFFont, s: number, w: number) => {
    const L: string[] = [];
    for (const para of safe(t).split("\n")) {
      let cur = "";
      for (let word of para.split(/ +/)) {
        while (f.widthOfTextAtSize(word, s) > w) {
          let k = word.length - 1;
          while (k > 1 && f.widthOfTextAtSize(word.slice(0, k), s) > w) k--;
          if (cur) {
            L.push(cur);
            cur = "";
          }
          L.push(word.slice(0, k));
          word = word.slice(k);
        }
        const n = cur ? `${cur} ${word}` : word;
        if (f.widthOfTextAtSize(n, s) > w) {
          L.push(cur);
          cur = word;
        } else cur = n;
      }
      L.push(cur);
    }
    return L;
  };
  const short = (q: Part) => (q.mark === q.max ? C.okText : q.mark ? C.part : C.badText);
  const checks = R.checks;
  const headH = (s: number) => s * 1.9;
  const cardPad = 5;
  type Card = { q: Part; L: Block[]; s: number; h: number; mini?: boolean; oneRow?: string; want?: number; y?: number };
  const layout = (q: Part, width: number, s: number): Card => {
    const w = width - 2 * cardPad - 4;
    const L = noteOf(q).map((b) => ({ ...b, lines: wrap(b.t, b.bold ? bold : reg, s, w - b.ind) }));
    return { q, L, s, h: headH(s) + L.reduce((a, b) => a + b.lines!.length * s * 1.27 + 1.5, 0) + cardPad };
  };
  const oneLine = (q: Part) => {
    const L = String(q.points[0].point).trim();
    const a = q.answer.trim().replace(/\s+/g, " ").slice(0, 12);
    return q.mark ? `✓ Correct: ${L}` : a ? `✗ ${a}. Correct answer: ${L}` : `✗ Blank. Correct answer: ${L}`;
  };
  const saysMore = (q: Part) => !isLetter(q) || !!q.check || !!q.comment || !!q.points[0].reason || String(q.correct_answer || "").trim().length > 3;
  const row = (q: Part, s: number, t: string): Card => ({ q, s, h: s * 1.75, mini: true, oneRow: t, L: [] });
  const crowded = new Set(pages.map((P) => P.n).filter((n) => Q.filter((q) => q._page === n && isLetter(q)).length > 14));
  const card = (q: Part, w: number, s: number) => (crowded.has(q._page) && isLetter(q) ? row(q, s, oneLine(q)) : layout(q, w, s));
  const wantY = (q: Part) => {
    if (q._wantY != null) return q._wantY;
    const P = pages[q._page - 1];
    const onPage = Q.filter((x) => x._page === q._page);
    if (P.tariffs.length === onPage.length) return Math.max(10, P.tariffs[onPage.indexOf(q)].y - 14);
    return P.hPt * 0.5;
  };
  const topOf = (n: number) => (n === 1 ? 72 + (checks.length ? 14 : 0) : 12);

  // widest useful text first: raise the margin before shrinking the font
  let SW = 0, FS = 0;
  for (const [w, s] of [[215, 8.4], [250, 8.4], [285, 8.4], [285, 7.8], [310, 7.4]]) {
    SW = w;
    FS = s;
    if (
      pages.every((P) => {
        const L = Q.filter((q) => q._page === P.n).map((q) => {
          const c = card(q, w - G - 6, s);
          return c.h + (c.mini ? 2.5 : 5);
        });
        return L.reduce((a, b) => a + b, 0) <= P.hPt - topOf(P.n) - 10;
      })
    )
      break;
  }
  const text = (pg: PDFPage, H: number, t: string, x: number, y: number, s: number, f: PDFFont, c: Col) =>
    pg.drawText(t, { x, y: H - y, size: s, font: f, color: c });
  const drawCard = (pg: PDFPage, H: number, K: Card, x: number, y: number, w: number) => {
    const c = short(K.q);
    pg.drawRectangle({ x, y: H - y - K.h, width: w, height: K.h, color: C.white, borderColor: C.line, borderWidth: 0.6 });
    pg.drawRectangle({ x, y: H - y - K.h, width: 3, height: K.h, color: c });
    if (K.oneRow) {
      const s = K.s, m = `${K.q.mark}/${K.q.max}`, Y = y + s * 1.2;
      text(pg, H, safe(K.q.id), x + 7, Y, s, bold, C.ink);
      text(pg, H, wrap(K.oneRow, reg, s, w - 75)[0], x + 42, Y, s, reg, /^[✓✗]/.test(K.oneRow) ? c : C.soft);
      text(pg, H, m, x + w - cardPad - bold.widthOfTextAtSize(m, s), Y, s, bold, c);
      return;
    }
    const s = K.s, X = x + cardPad + 3, m = `${K.q.mark}/${K.q.max}`;
    text(pg, H, safe(K.q.id), X, y + s * 1.45, s * 1.2, bold, C.ink);
    text(pg, H, m, x + w - cardPad - bold.widthOfTextAtSize(m, s * 1.35), y + s * 1.5, s * 1.35, bold, c);
    let Y = y + headH(s);
    for (const b of K.L) {
      const n = b.lines!.length;
      if (b.bg) pg.drawRectangle({ x: X - 2, y: H - Y - n * s * 1.27 - 1.5, width: w - cardPad - 6, height: n * s * 1.27 + 1.5, color: C.checkBg });
      b.lines!.forEach((l, i) => {
        text(pg, H, l, X + b.ind + (i && /^[✓✗]/.test(b.t) ? 0 : b.ind ? -6 : 0), Y + s * 0.98, s, b.bold ? bold : reg, b.c);
        Y += s * 1.27;
      });
      Y += 1.5;
    }
  };

  const srcDocs = new Map<number, PDFDocument>();
  for (const P of pages) {
    const src = inp.sources[P.source];
    const H = P.hPt;
    const pg = doc.addPage([P.wPt + SW, H]);
    pg.drawRectangle({ x: 0, y: 0, width: P.wPt, height: H, color: C.white });
    if (src.kind === "pdf") {
      let sd = srcDocs.get(P.source);
      if (!sd) {
        sd = await PDFDocument.load(src.bytes.slice(0), { ignoreEncryption: true });
        srcDocs.set(P.source, sd);
      }
      const sp = sd.getPage(P.pageIndex);
      const cb = sp.getCropBox();
      const rot = (((sp.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
      const em = await doc.embedPage(sp, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
      const at = { 0: [0, 0, 0], 90: [0, cb.width, -90], 180: [cb.width, cb.height, 180], 270: [cb.height, 0, 90] }[rot] || [0, 0, 0];
      pg.drawPage(em, { x: at[0], y: at[1], rotate: degrees(at[2]) });
    } else {
      const im = await doc.embedJpg(src.jpeg);
      pg.drawImage(im, { x: 0, y: 0, width: P.wPt, height: H });
    }
    pg.drawRectangle({ x: P.wPt, y: 0, width: SW, height: H, color: C.paper });
    pg.drawLine({ start: { x: P.wPt, y: 0 }, end: { x: P.wPt, y: H }, thickness: 0.6, color: C.line });

    // highlights: one band per run of words, multiplied so the ink stays readable
    const seen = new Set<string>();
    for (const q of Q)
      for (const [set, col, nm] of [
        [q._green, C.green, "g"],
        [q._red, C.red, "r"]
      ] as const)
        for (const L of set)
          if (L.page === P.n)
            for (const r of L.rects) {
              const k = nm + r.join();
              if (seen.has(k)) continue;
              seen.add(k);
              const x0 = Math.max(0, r[0] - 2), y0 = Math.max(0, r[1] - 1.2), x1 = Math.min(P.wPt, r[2] + 2), y1 = Math.min(H, r[3] + 1.2);
              pg.drawRectangle({ x: x0, y: H - y1, width: x1 - x0, height: y1 - y0, color: col, blendMode: BlendMode.Multiply });
            }

    // notes: level with the answer, pushed apart so they never overlap
    const X = P.wPt + G, w = SW - G - 6, top = topOf(P.n), avail = H - 8;
    let cards: Card[] = Q.filter((q) => q._page === P.n)
      .map((q) => ({ ...card(q, w, FS), want: wantY(q) }))
      .sort((a, b) => a.want! - b.want!);
    const over: Card[] = cards.filter((c) => c.oneRow && saysMore(c.q)).map((c) => ({ ...c }));
    const listed = cards.length > 0 && cards.every((c) => c.oneRow);
    if (listed) cards.sort((a, b) => Q.indexOf(a.q) - Q.indexOf(b.q));
    const sp1 = (c: Card) => (c.mini ? 2.5 : 5);
    const need = () => cards.reduce((a, c) => a + c.h + sp1(c), 0);
    while (need() > avail - top && cards.some((c) => !c.mini)) {
      const big = cards.filter((c) => !c.mini).reduce((a, b) => (b.h > a.h ? b : a));
      over.push({ ...big });
      Object.assign(big, row(big.q, FS, isLetter(big.q) ? oneLine(big.q) : "Full note on the next page"));
    }
    if (need() > avail - top) {
      // too many parts for one margin: list the rest on a notes page
      while (need() > avail - top && cards.length) over.push(cards.pop()!);
    }
    let y = top;
    for (const c of cards) {
      c.y = listed ? y : Math.max(c.want! - 4, y);
      y = c.y + c.h + sp1(c);
    }
    let lim = avail;
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i];
      c.y = Math.min(c.y!, lim - c.h);
      lim = c.y - (i ? sp1(cards[i - 1]) : 0);
    }
    for (const c of cards) {
      const ay = Math.min(H - 6, c.want! + 6);
      const cy = Math.min(Math.max(ay, c.y! + 6), c.y! + c.h - 4);
      if (!listed) pg.drawLine({ start: { x: P.wPt, y: H - ay }, end: { x: X, y: H - cy }, thickness: 0.8, color: short(c.q) });
      drawCard(pg, H, c, X, c.y!, w);
    }
    if (P.n === 1) {
      const t = `${R.got} / ${R.total}`;
      pg.drawRectangle({ x: X, y: H - 10 - (top - 16), width: w, height: top - 16, color: C.white, borderColor: C.ink, borderWidth: 1 });
      text(pg, H, "TOTAL MARK", X + 9, 26, 8.5, bold, C.soft);
      text(pg, H, t, X + 9, 50, 21, bold, C.ink);
      const lx = X + w - 82;
      ([[C.green, "right"], [C.red, "wrong"]] as const).forEach(([c, s], i) => {
        pg.drawRectangle({ x: lx, y: H - 30 - i * 14, width: 14, height: 9, color: c });
        text(pg, H, s, lx + 19, 28.5 + i * 14, 8, reg, C.ink);
      });
      if (checks.length)
        wrap(`Teacher to check: ${checks.join(", ")}`, bold, 7.6, w - 18)
          .slice(0, 2)
          .forEach((l, i) => text(pg, H, l, X + 9, 64 + i * 9.5, 7.6, bold, C.check));
    }
    if (over.length) {
      let op: PDFPage | null = null;
      let Y = 0;
      for (const c of over.sort((a, b) => a.want! - b.want!)) {
        const K = layout(c.q, P.wPt + SW - 80, 8.8);
        if (!op || Y + K.h > H - 30) {
          op = doc.addPage([P.wPt + SW, H]);
          text(op, H, `Notes for page ${P.n}, continued`, 40, 40, 12, bold, C.ink);
          Y = 56;
        }
        drawCard(op, H, K, 40, Y, P.wPt + SW - 80);
        Y += K.h + 8;
      }
    }
  }

  // mark table
  {
    const P = pages[0], Wd = P.wPt + SW, H = P.hPt;
    let pg!: PDFPage, col = 0, y = 92;
    const cw = Math.floor((Wd - 80) / 3);
    const start = (first: boolean) => {
      pg = doc.addPage([Wd, H]);
      text(pg, H, first ? "Mark summary" : "Mark summary, continued", 40, 44, 15, bold, C.ink);
      if (first) {
        text(pg, H, `Total ${R.got} / ${R.total}`, 40, 66, 12, bold, C.ink);
        const p = inp.paper;
        text(pg, H, safe([p.board && BOARD_NAME[p.board], p.subject, p.code, p.series].filter(Boolean).join("  ")), 160, 66, 9.5, reg, C.soft);
      }
      col = 0;
      y = 92;
    };
    start(true);
    const groups = new Map<string, Part[]>();
    for (const q of Q) {
      const g = String(q.id).match(/^\D*\d+/)?.[0] || q.id;
      groups.set(g, [...(groups.get(g) || []), q]);
    }
    const step = (h: number) => {
      if (y + h > H - 36) {
        col++;
        y = 92;
        if (col > 2) start(false);
      }
    };
    for (const [g, list] of groups) {
      if (list.length > 1) step(30);
      for (const q of list) {
        step(14);
        const x = 40 + col * cw, m = `${q.mark}/${q.max}`;
        text(pg, H, safe(q.id), x, y, 9, reg, C.ink);
        text(pg, H, m, x + 78, y, 9, bold, short(q));
        if (q.check) text(pg, H, "check", x + 112, y, 7.5, bold, C.check);
        y += 14;
      }
      if (list.length > 1) {
        step(16);
        const x = 40 + col * cw;
        pg.drawLine({ start: { x, y: H - y + 9 }, end: { x: x + 104, y: H - y + 9 }, thickness: 0.5, color: C.line });
        text(pg, H, safe(`Question ${g}`), x, y + 1, 9, bold, C.ink);
        text(pg, H, `${list.reduce((a, q) => a + q.mark, 0)}/${list.reduce((a, q) => a + q.max, 0)}`, x + 78, y + 1, 9, bold, C.ink);
        y += 22;
      }
    }
  }
  doc.setTitle(`${inp.title} (marked ${R.got}/${R.total})`);
  const pdf = await doc.save();

  // transcript
  const md = [`# ${inp.title}: transcript and marking`, ``, `**Total: ${R.got}/${R.total}**`, ``];
  for (const q of Q)
    md.push(
      `## ${q.id}: ${q.mark}/${q.max}`,
      ``,
      ...(q._question ? [`**Question**`, ``, `> ${q._question}`, ``] : []),
      `**Student's answer**`,
      ``,
      ...(q.answer.trim() || "(blank)").split("\n").map((l) => `> ${l}`),
      ``,
      ...(q.scheme ? [`**Mark scheme**`, ``, "```text", q.scheme, "```", ``] : []),
      `**Marking**`,
      ``,
      ...noteOf(q).map((b) => `- ${b.t.replace(/\n/g, " ")}`),
      ...(q.settled ? [`- The two markings differed and this decided it: ${q.settled}`] : []),
      ``
    );
  return { pdf, transcript: md.join("\n") };
}
