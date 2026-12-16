// Draws the marking onto the student's own paper, following the exam annotation rules:
//  - light green (#99E58B) / light red (#FFA6A6) highlighter, Multiply-blended, one band per
//    written line that hugs the ink, never over printed text or the [n] marks box
//  - a big handwritten score (22 pt) beside each part's marks box, green for full marks,
//    red when marks were lost
//  - handwritten feedback cards on blank space: tag, Issue, model answer in a green box, Tip
//  - "Total: a/b" (19 pt) at the top of page 1, nothing else: no %, no grade, no ticks
// Everything runs in the browser with pdf-lib, so the paper never leaves the student's device
// except for the page images sent to the marking model.

import { BlendMode, PDFDocument, PDFFont, PDFPage, StandardFonts, degrees, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { normId, type PageGeom, type Rect } from "./paperGeometry";

export type { PageGeom, Rect };

/** Where the vision model found a part on a page (pt, top-down). */
export interface LayoutPart {
  id: string;
  page: number; // index into AnnotateInput.pages
  marksBox: Rect | null;
  answerBox: Rect | null;
}

export interface MarkedQuestion {
  id: string;
  max: number;
  awarded: number;
  issue?: string;
  fix?: string;
  tip?: string;
}

export type Source = { kind: "pdf"; bytes: ArrayBuffer } | { kind: "image"; jpeg: Uint8Array };

export interface AnnotateInput {
  sources: Source[];
  pages: PageGeom[];
  layout: LayoutPart[];
  questions: MarkedQuestion[];
  fontBytes: ArrayBuffer;
  title?: string;
}

export interface AnnotateResult {
  pdf: Uint8Array;
  got: number;
  total: number;
  placed: number; // parts whose score was written beside their marks box or answer
  unplaced: string[]; // parts that could not be found on the paper
}

/* ---------------------------------- palette --------------------------------- */
const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const C = {
  hlGreen: hex("#99E58B"),
  hlRed: hex("#FFA6A6"),
  scoreGreen: hex("#16A34A"),
  scoreRed: hex("#DC2626"),
  errFill: hex("#FFF6F6"),
  errBorder: hex("#E5484D"),
  errTag: hex("#B42318"),
  noteFill: hex("#F5FBF7"),
  noteBorder: hex("#2FBF71"),
  noteTag: hex("#0B7A3E"),
  ansFill: hex("#E9FBF0"),
  ansBorder: hex("#2FBF71"),
  ansText: hex("#0B7A3E"),
  tip: hex("#334155"),
  ink: hex("#1F2937"),
  totFill: hex("#F2FAF5"),
  totBorder: hex("#16A34A"),
};

const SCORE_PT = 22;
const SCORE_GAP = 7;
const TOTAL_PT = 19;

/* ------------------------------ highlighter --------------------------------- */

/** Highlighter bands: one per written line inside `box`, hugging the ink. */
function bandsIn(g: PageGeom, box: Rect, stopX: number): Rect[] {
  const s = g.s;
  const c0 = Math.max(0, Math.floor((box[0] - 6) * s));
  const c1 = Math.min(g.mw, Math.ceil((Math.min(box[2] + 6, stopX - 2.5)) * s));
  const r0 = Math.max(0, Math.floor((box[1] - 6) * s));
  const r1 = Math.min(g.mh, Math.ceil((box[3] + 6) * s));
  if (c1 - c0 < 3 || r1 - r0 < 3) return [];

  // Writing inside the answer area counts even when it sits in the PDF text layer (a typed answer):
  // printed words whose centre lies in the box are put back.
  const ink = g.ink.slice();
  for (const w of g.words) {
    const cx = (w[0] + w[2]) / 2;
    const cy = (w[1] + w[3]) / 2;
    if (cx < box[0] - 2 || cx > box[2] + 2 || cy < box[1] - 2 || cy > box[3] + 2) continue;
    const a0 = Math.max(0, Math.floor((w[0] - 0.8) * s));
    const a1 = Math.min(g.mw, Math.ceil((w[2] + 0.8) * s));
    const b0 = Math.max(0, Math.floor((w[1] - 0.8) * s));
    const b1 = Math.min(g.mh, Math.ceil((w[3] + 0.8) * s));
    for (let y = b0; y < b1; y++) for (let x = a0; x < a1; x++) ink[y * g.mw + x] = g.inkAll[y * g.mw + x];
  }

  const rows = new Int32Array(r1 - r0);
  for (let y = r0; y < r1; y++) {
    let c = 0;
    const o = y * g.mw;
    for (let x = c0; x < c1; x++) c += ink[o + x];
    rows[y - r0] = c;
  }

  // Group inked rows into lines (small gaps inside a line are bridged).
  const gap = Math.max(1, Math.round(1.5 * s));
  let runs: [number, number][] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i]) continue;
    const last = runs[runs.length - 1];
    if (last && i - last[1] <= gap) last[1] = i + 1;
    else runs.push([i, i + 1]);
  }

  // Split a run that covers more than one written line at its emptiest row.
  const split = (run: [number, number]): [number, number][] => {
    const [a, b] = run;
    if ((b - a) / s < 24) return [run];
    let peak = 0;
    for (let i = a; i < b; i++) peak = Math.max(peak, rows[i]);
    const lo = a + Math.floor((b - a) * 0.2);
    const hi = b - Math.floor((b - a) * 0.2);
    let mi = lo;
    for (let i = lo; i < hi; i++) if (rows[i] < rows[mi]) mi = i;
    if (rows[mi] > 0.15 * peak) return [run];
    return [...split([a, mi]), ...split([mi + 1, b])];
  };
  runs = runs.flatMap(split);

  const out: Rect[] = [];
  for (const [a, b] of runs) {
    if ((b - a) / s < 2.5) continue; // specks and leftover dots
    const cols = new Int32Array(c1 - c0);
    let total = 0;
    for (let y = r0 + a; y < r0 + b; y++) {
      const o = y * g.mw;
      for (let x = c0; x < c1; x++)
        if (ink[o + x]) {
          cols[x - c0]++;
          total++;
        }
    }
    if (total < 12 * s) continue;
    let acc = 0;
    let xa = 0;
    let xb = cols.length - 1;
    for (let i = 0; i < cols.length; i++) {
      acc += cols[i];
      if (acc >= total * 0.004) {
        xa = i;
        break;
      }
    }
    acc = 0;
    for (let i = cols.length - 1; i >= 0; i--) {
      acc += cols[i];
      if (acc >= total * 0.004) {
        xb = i;
        break;
      }
    }
    const x0 = (c0 + xa) / s - 1.8;
    const x1 = Math.min((c0 + xb + 1) / s + 2.8, stopX - 2.5);
    const y0 = (r0 + a) / s - 0.9;
    const y1 = (r0 + b) / s + 1.1;
    if (x1 - x0 > 3) out.push([x0, y0, x1, y1]);
  }
  return out;
}

/* ------------------------------ free-space search ---------------------------- */

const CELL = 3; // pt

class SpaceMap {
  gw: number;
  gh: number;
  grid: Uint8Array;
  sat: Int32Array | null = null;
  constructor(public g: PageGeom) {
    this.gw = Math.ceil(g.wPt / CELL);
    this.gh = Math.ceil(g.hPt / CELL);
    this.grid = new Uint8Array(this.gw * this.gh);
    const step = Math.max(1, Math.floor(g.s / 2));
    for (let y = 0; y < g.mh; y += step) {
      const gy = Math.min(this.gh - 1, Math.floor(y / g.s / CELL));
      const o = y * g.mw;
      for (let x = 0; x < g.mw; x += step) {
        if (g.occ[o + x]) this.grid[gy * this.gw + Math.min(this.gw - 1, Math.floor(x / g.s / CELL))] = 1;
      }
    }
  }
  mark(r: Rect) {
    const [a, b, c, d] = this.cells(r);
    for (let y = b; y < d; y++) for (let x = a; x < c; x++) this.grid[y * this.gw + x] = 1;
    this.sat = null;
  }
  private cells(r: Rect) {
    return [
      Math.max(0, Math.floor(r[0] / CELL)),
      Math.max(0, Math.floor(r[1] / CELL)),
      Math.min(this.gw, Math.ceil(r[2] / CELL)),
      Math.min(this.gh, Math.ceil(r[3] / CELL)),
    ];
  }
  free(r: Rect): boolean {
    if (r[0] < 0 || r[1] < 0 || r[2] > this.g.wPt || r[3] > this.g.hPt) return false;
    if (!this.sat) {
      const W = this.gw + 1;
      const sat = new Int32Array(W * (this.gh + 1));
      for (let y = 0; y < this.gh; y++)
        for (let x = 0; x < this.gw; x++)
          sat[(y + 1) * W + x + 1] =
            this.grid[y * this.gw + x] + sat[y * W + x + 1] + sat[(y + 1) * W + x] - sat[y * W + x];
      this.sat = sat;
    }
    const [a, b, c, d] = this.cells(r);
    const W = this.gw + 1;
    const s = this.sat;
    return s[d * W + c] - s[b * W + c] - s[d * W + a] + s[b * W + a] === 0;
  }
}

/* --------------------------------- drawing ---------------------------------- */

/** pdf-lib draws in PDF user space; we think in top-down pt. */
function frame(g: PageGeom) {
  const [a, b, c, d, e, f] = g.toUser;
  const pt = (x: number, y: number) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
  const angle = (Math.atan2(b, a) * 180) / Math.PI;
  return { pt, angle };
}

const roundRect = ([x0, y0, x1, y1]: Rect, r: number) => {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  return (
    `M ${x0 + rr} ${y0} H ${x1 - rr} Q ${x1} ${y0} ${x1} ${y0 + rr} V ${y1 - rr} Q ${x1} ${y1} ${x1 - rr} ${y1} ` +
    `H ${x0 + rr} Q ${x0} ${y1} ${x0} ${y1 - rr} V ${y0 + rr} Q ${x0} ${y0} ${x0 + rr} ${y0} Z`
  );
};

function drawBox(
  page: PDFPage,
  g: PageGeom,
  r: Rect,
  radius: number,
  opts: { fill?: ReturnType<typeof rgb>; border?: ReturnType<typeof rgb>; borderWidth?: number; multiply?: boolean }
) {
  const { pt, angle } = frame(g);
  const o = pt(0, 0);
  page.drawSvgPath(roundRect(r, radius), {
    x: o.x,
    y: o.y,
    rotate: degrees(angle),
    color: opts.fill,
    borderColor: opts.border,
    borderWidth: opts.border ? opts.borderWidth ?? 1 : 0,
    opacity: 1,
    borderOpacity: 1,
    blendMode: opts.multiply ? BlendMode.Multiply : undefined,
  });
}

function drawText(
  page: PDFPage,
  g: PageGeom,
  x: number,
  yBase: number,
  text: string,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>,
  tilt = 0
) {
  const { pt, angle } = frame(g);
  const p = pt(x, yBase);
  page.drawText(text, { x: p.x, y: p.y, size, font, color, rotate: degrees(angle + tilt) });
}

/** Keeps only characters the handwriting font can draw; common maths symbols get ASCII forms. */
function makeSafe(font: PDFFont) {
  const have = new Set(font.getCharacterSet());
  const swap: Record<string, string> = {
    "→": "->", "⇒": "=>", "←": "<-", "×": "x", "÷": "/", "−": "-", "–": "-", "—": "-",
    "²": "^2", "³": "^3", "≤": "<=", "≥": ">=", "≠": "!=", "≈": "~", "√": "sqrt", "π": "pi",
    "θ": "theta", "Δ": "delta", "µ": "u", "Ω": "ohm", "°": " deg", "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...",
  };
  return (t: string) =>
    Array.from(String(t ?? "").replace(/\s+/g, " ").trim())
      .map((ch) => (have.has(ch.codePointAt(0)!) ? ch : swap[ch] ?? (/\s/.test(ch) ? " " : "")))
      .join("");
}

function wrap(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    const t = cur ? cur + " " + w : w;
    if (cur && font.widthOfTextAtSize(t, size) > maxW) {
      out.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

/* ---------------------------------- cards ----------------------------------- */

interface CardSpec {
  tag: string;
  issue: string;
  fix: string;
  tip: string;
}

interface CardLayout {
  w: number;
  h: number;
  draw: (page: PDFPage, g: PageGeom, x: number, y: number) => void;
}

function layoutCard(c: CardSpec, font: PDFFont, w: number): CardLayout {
  const pad = 8;
  const inner = w - pad * 2 - 4; // 4 = accent bar
  const TAG = 11.5;
  const BODY = 11;
  const lh = (s: number) => s * 1.18;
  const issue = c.issue ? wrap("Issue: " + c.issue, font, BODY, inner) : [];
  const fix = c.fix ? wrap(c.fix, font, BODY, inner - 10) : [];
  const tip = c.tip ? wrap("Tip: " + c.tip, font, BODY, inner) : [];
  let h = pad + lh(TAG) + 2;
  h += issue.length * lh(BODY);
  if (fix.length) h += 4 + fix.length * lh(BODY) + 8;
  if (tip.length) h += 3 + tip.length * lh(BODY);
  h += pad - 2;

  return {
    w,
    h,
    draw(page, g, x, y) {
      drawBox(page, g, [x, y, x + w, y + h], 6, { fill: C.errFill, border: C.errBorder, borderWidth: 1 });
      drawBox(page, g, [x + 1.5, y + 4, x + 4.5, y + h - 4], 1.5, { fill: C.errBorder });
      const tx = x + pad + 4;
      let cy = y + pad + TAG * 0.85;
      drawText(page, g, tx, cy, c.tag, font, TAG, C.errTag);
      cy += lh(TAG) - TAG * 0.85 + 2;
      for (const l of issue) {
        cy += BODY * 0.85;
        drawText(page, g, tx, cy, l, font, BODY, C.ink);
        cy += lh(BODY) - BODY * 0.85;
      }
      if (fix.length) {
        cy += 4;
        const bh = fix.length * lh(BODY) + 8;
        drawBox(page, g, [tx - 1, cy, x + w - pad, cy + bh], 4, { fill: C.ansFill, border: C.ansBorder, borderWidth: 0.9 });
        let fy = cy + 4;
        for (const l of fix) {
          fy += BODY * 0.85;
          drawText(page, g, tx + 4, fy, l, font, BODY, C.ansText);
          fy += lh(BODY) - BODY * 0.85;
        }
        cy += bh;
      }
      if (tip.length) {
        cy += 3;
        for (const l of tip) {
          cy += BODY * 0.85;
          drawText(page, g, tx, cy, l, font, BODY, C.tip);
          cy += lh(BODY) - BODY * 0.85;
        }
      }
    },
  };
}

/* ---------------------------------- build ----------------------------------- */

export async function annotatePaper(inp: AnnotateInput): Promise<AnnotateResult> {
  const out = await PDFDocument.create();
  out.registerFontkit(fontkit);
  const hand = await out.embedFont(inp.fontBytes, { subset: true });
  const safe = makeSafe(hand);
  await out.embedFont(StandardFonts.Helvetica); // keeps viewers happy when a glyph is missing

  // 1. Copy every answer page into the output, in order.
  const loaded = new Map<number, PDFDocument>();
  const pdfPages: PDFPage[] = [];
  for (const g of inp.pages) {
    const src = inp.sources[g.source];
    if (src.kind === "pdf") {
      let doc = loaded.get(g.source);
      if (!doc) {
        doc = await PDFDocument.load(src.bytes, { ignoreEncryption: true });
        loaded.set(g.source, doc);
      }
      const [p] = await out.copyPages(doc, [g.pageIndex]);
      pdfPages.push(out.addPage(p));
    } else {
      const img = await out.embedJpg(src.jpeg);
      const p = out.addPage([g.wPt, g.hPt]);
      p.drawImage(img, { x: 0, y: 0, width: g.wPt, height: g.hPt });
      pdfPages.push(p);
    }
  }
  if (inp.title) out.setTitle(inp.title);

  const spaces = inp.pages.map((g) => new SpaceMap(g));
  const qs = inp.questions.map((q) => ({
    ...q,
    max: Math.max(0, +q.max || 0),
    awarded: Math.min(Math.max(0, +q.max || 0), Math.max(0, +q.awarded || 0)),
  }));
  const got = qs.reduce((a, q) => a + q.awarded, 0);
  const total = qs.reduce((a, q) => a + q.max, 0);

  // 2. Total box, top of page 1, before anything else takes the space.
  if (inp.pages.length) {
    const g = inp.pages[0];
    const label = `Total: ${fmt(got)}/${fmt(total)}`;
    const w = hand.widthOfTextAtSize(label, TOTAL_PT) + 26;
    const h = TOTAL_PT + 14;
    let spot: Rect | null = null;
    for (let y = 12; y < g.hPt * 0.45 - h && !spot; y += 3)
      for (let x = g.wPt - w - 14; x >= 14 && !spot; x -= 6) {
        const r: Rect = [x, y, x + w, y + h];
        if (spaces[0].free([r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3])) spot = r;
      }
    spot = spot ?? [g.wPt - w - 14, 12, g.wPt - 14, 12 + h];
    drawBox(pdfPages[0], g, spot, 8, { fill: C.totFill, border: C.totBorder, borderWidth: 1.4 });
    drawText(pdfPages[0], g, spot[0] + 13, spot[1] + h / 2 + TOTAL_PT * 0.3, label, hand, TOTAL_PT, C.ink, 0);
    spaces[0].mark(spot);
  }

  // 3. Per part: highlighter, score, card.
  const byId = new Map<string, LayoutPart[]>();
  for (const p of inp.layout) {
    const k = normId(p.id);
    if (!k) continue;
    byId.set(k, [...(byId.get(k) || []), p]);
  }

  const overflow: CardLayout[] = [];
  const unplaced: string[] = [];
  let placed = 0;
  // Bands first (they sit under nothing), then scores, then cards.
  const scoreJobs: { q: (typeof qs)[number]; part: LayoutPart; box: Rect | null }[] = [];

  for (const q of qs) {
    const parts = byId.get(normId(q.id)) || [];
    if (!parts.length) {
      unplaced.push(q.id);
      continue;
    }
    // Credited writing is green; an answer that earned nothing is red.
    const color = q.awarded > 0 ? C.hlGreen : C.hlRed;
    for (const part of parts) {
      const g = inp.pages[part.page];
      const box = snapBracket(g, part, q.max);
      part.marksBox = box;
      if (!part.answerBox) continue;
      const stopX = box && box[1] < part.answerBox[3] + 14 && box[3] > part.answerBox[1] - 14 ? box[0] : g.wPt;
      for (const b of bandsIn(g, part.answerBox, stopX)) {
        drawBox(pdfPages[part.page], g, b, 1.8, { fill: color, multiply: true });
      }
    }
    const main = parts.find((p) => p.marksBox) || parts[parts.length - 1];
    scoreJobs.push({ q, part: main, box: main.marksBox });
  }

  for (const { q, part, box } of scoreJobs) {
    const g = inp.pages[part.page];
    const page = pdfPages[part.page];
    const full = q.awarded >= q.max;
    const label = `${fmt(q.awarded)}/${fmt(q.max)}`;
    const w = hand.widthOfTextAtSize(label, SCORE_PT);
    let x: number;
    let mid: number;
    if (box) {
      mid = (box[1] + box[3]) / 2;
      x = box[2] + SCORE_GAP;
      if (x + w > g.wPt - 4) x = box[0] - SCORE_GAP - w;
    } else if (part.answerBox) {
      mid = part.answerBox[1] + 8;
      x = Math.min(part.answerBox[2] + 10, g.wPt - w - 8);
    } else continue;
    const r: Rect = [x - 1, mid - SCORE_PT * 0.62, x + w + 1, mid + SCORE_PT * 0.5];
    drawText(page, g, x, mid + SCORE_PT * 0.3, label, hand, SCORE_PT, full ? C.scoreGreen : C.scoreRed, full ? 3 : -2.5);
    spaces[part.page].mark(r);
    placed++;
  }

  for (const { q, part } of scoreJobs) {
    if (q.awarded >= q.max || !(q.issue || q.fix || q.tip)) continue;
    const lost = q.max - q.awarded;
    const spec: CardSpec = {
      tag: safe(`[Q${displayId(q.id)}] · -${fmt(lost)} mark${lost === 1 ? "" : "s"}`),
      issue: safe(q.issue || ""),
      fix: safe(q.fix || ""),
      tip: safe(q.tip || ""),
    };
    const g = inp.pages[part.page];
    const zone = part.answerBox || part.marksBox;
    const target = zone ? zone[3] : g.hPt / 2;
    let done = false;
    for (const w of [Math.min(250, g.wPt * 0.42), Math.min(200, g.wPt * 0.36), 160]) {
      const card = layoutCard(spec, hand, w);
      const spot = findSpot(spaces[part.page], g, card.w, card.h, target);
      if (spot) {
        card.draw(pdfPages[part.page], g, spot[0], spot[1]);
        spaces[part.page].mark(spot);
        done = true;
        break;
      }
    }
    if (!done) overflow.push(layoutCard(spec, hand, 250));
  }

  // 4. Cards with no blank space on their page go on a feedback page at the end.
  if (overflow.length) {
    const last = inp.pages[inp.pages.length - 1];
    const W = last?.wPt || 595;
    const H = last?.hPt || 842;
    const fake: PageGeom = {
      source: -1, pageIndex: -1, wPt: W, hPt: H, s: 1, mw: 0, mh: 0,
      ink: new Uint8Array(0), inkAll: new Uint8Array(0), occ: new Uint8Array(0), words: [], brackets: [], toUser: [1, 0, 0, -1, 0, H],
    };
    let page = out.addPage([W, H]);
    drawText(page, fake, 40, 56, "Feedback", hand, 22, C.ink);
    let y = 76;
    let col = 0;
    let colY = [y, y];
    for (const card of overflow) {
      col = colY[0] <= colY[1] ? 0 : 1;
      if (colY[col] + card.h > H - 36) {
        if (colY[1 - col] + card.h <= H - 36) col = 1 - col;
        else {
          page = out.addPage([W, H]);
          colY = [40, 40];
          col = 0;
        }
      }
      card.draw(page, fake, 40 + col * (card.w + 15), colY[col]);
      colY[col] += card.h + 12;
    }
  }

  const pdf = await out.save();
  return { pdf, got, total, placed, unplaced };
}

/** The printed "[n]" box for a part: the text-layer bracket nearest the model's guess. */
function snapBracket(g: PageGeom, part: LayoutPart, max: number): Rect | null {
  const guess = part.marksBox;
  const ref = guess || part.answerBox;
  if (!ref) return null;
  const cy = guess ? (guess[1] + guess[3]) / 2 : ref[3];
  const want = g.brackets.filter((b) => b.n === Math.round(max));
  let best: Rect | null = null;
  let bestD = guess ? 45 : 60;
  for (const b of want) {
    const by = (b.r[1] + b.r[3]) / 2;
    const dy = Math.abs(by - cy);
    const dx = guess ? Math.abs((b.r[0] + b.r[2]) / 2 - (guess[0] + guess[2]) / 2) : 0;
    if (!guess && by < ref[1] - 10) continue;
    const dd = dy + dx * 0.3;
    if (dd < bestD) {
      bestD = dd;
      best = b.r;
    }
  }
  return best || guess;
}

function findSpot(space: SpaceMap, g: PageGeom, w: number, h: number, targetY: number): Rect | null {
  const pad = 4;
  const ys: number[] = [];
  for (let y = 14; y + h < g.hPt - 14; y += CELL) ys.push(y);
  ys.sort((a, b) => Math.abs(a - targetY) - Math.abs(b - targetY));
  for (const y of ys) {
    for (let x = g.wPt - w - 16; x >= 16; x -= 6) {
      if (space.free([x - pad, y - pad, x + w + pad, y + h + pad])) return [x, y, x + w, y + h];
    }
  }
  return null;
}

const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ""));

/** "1aii" -> "1(a)(ii)" for the card tag. */
function displayId(id: string): string {
  const n = normId(id);
  const m = n.match(/^(\d+)(.*)$/);
  if (!m) return String(id);
  let rest = m[2];
  let outS = m[1];
  const roman = rest.match(/^([A-Z])((?:I|II|III|IV|V|VI|VII|VIII|IX|X))$/);
  if (roman) return `${outS}(${roman[1].toLowerCase()})(${roman[2].toLowerCase()})`;
  while (rest) {
    const r = rest.match(/^(\d+|[A-Z])/);
    if (!r) break;
    outS += `(${r[1].toLowerCase()})`;
    rest = rest.slice(r[1].length);
  }
  return outS;
}
