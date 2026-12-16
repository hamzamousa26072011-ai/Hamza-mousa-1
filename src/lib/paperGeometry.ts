// Page geometry for the paper marker: what is printed, what is handwritten, and where.
// Kept apart from paperAnnotator.ts so pdf-lib only loads once a paper is being marked.

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in pt, origin top-left

/** What we learn about one answer page before marking. */
export interface PageGeom {
  source: number; // index into AnnotateInput.sources
  pageIndex: number; // page number inside that source (0-based)
  wPt: number;
  hPt: number;
  s: number; // mask pixels per pt
  mw: number;
  mh: number;
  ink: Uint8Array; // 1 = writing (dark, not printed text, not ruling)
  inkAll: Uint8Array; // like ink, but printed text is kept: typed answers live in the text layer
  occ: Uint8Array; // 1 = anything drawn on the page (used to find blank space)
  words: Rect[]; // printed text boxes from the PDF text layer
  brackets: { n: number; r: Rect }[]; // printed "[n]" marks boxes from the text layer
  toUser: [number, number, number, number, number, number]; // top-down pt -> PDF user space
}

/** Printed words and "[n]" marks boxes from a pdf.js text layer, in top-down pt. */
export function textLayerBoxes(items: any[], vp1: any): { words: Rect[]; brackets: { n: number; r: Rect }[] } {
  const [a1, b1, c1, d1, e1, f1] = vp1.transform as number[];
  const words: Rect[] = [];
  const brackets: { n: number; r: Rect }[] = [];
  for (const it of items) {
    if (!it || typeof it.str !== "string" || !it.str.trim() || !Array.isArray(it.transform)) continue;
    const [a2, b2, c2, d2, e2, f2] = it.transform as number[];
    const tx = [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
    const h = Math.hypot(tx[2], tx[3]) || Math.abs(it.height) || 10;
    const w = Math.abs(it.width * (vp1.scale || 1)) || h * 0.5 * it.str.length;
    const r: Rect = [tx[4], tx[5] - h * 0.85, tx[4] + w, tx[5] + h * 0.22];
    words.push(r);
    const m = it.str.trim().match(/^\[\s*(\d{1,2})\s*\]$/);
    if (m && r[0] > 0.55 * vp1.width) brackets.push({ n: +m[1], r });
  }
  return { words, brackets };
}

/** Affine map from the viewport's top-down pt to PDF user space (handles rotated pages). */
export function userMatrix(vp1: any): [number, number, number, number, number, number] {
  const p = (x: number, y: number) => vp1.convertToPdfPoint(x, y) as [number, number];
  const o = p(0, 0);
  const x = p(1, 0);
  const y = p(0, 1);
  return [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1]];
}

/**
 * Builds the ink and occupancy maps of a rendered page. `scale` is canvas pixels per pt.
 * Printed words (text layer) and thin ruling (dotted answer lines, table rules) are removed
 * from the ink map, so what is left is the student's writing.
 */
export function analyseCanvas(
  canvas: HTMLCanvasElement,
  scale: number,
  words: Rect[]
): Pick<PageGeom, "s" | "mw" | "mh" | "ink" | "inkAll" | "occ"> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const mw = canvas.width;
  const mh = canvas.height;
  const px = ctx.getImageData(0, 0, mw, mh).data;
  const ink = new Uint8Array(mw * mh);
  const occ = new Uint8Array(mw * mh);
  for (let i = 0, p = 0; i < ink.length; i++, p += 4) {
    const r = px[p], g = px[p + 1], b = px[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum < 165 || (sat > 55 && lum < 215)) ink[i] = 1;
    if (lum < 228 || sat > 40) occ[i] = 1;
  }

  const inkAll = ink.slice();

  // Printed words are not writing.
  for (const [x0, y0, x1, y1] of words) {
    const c0 = Math.max(0, Math.floor((x0 - 0.8) * scale));
    const c1 = Math.min(mw, Math.ceil((x1 + 0.8) * scale));
    const r0 = Math.max(0, Math.floor((y0 - 0.8) * scale));
    const r1 = Math.min(mh, Math.ceil((y1 + 0.8) * scale));
    for (let y = r0; y < r1; y++) ink.fill(0, y * mw + c0, y * mw + c1);
  }

  // Thin horizontal ruling: a row much denser than the rows a little above and below it,
  // spread across a good part of the page.
  const d = Math.max(2, Math.round(1.6 * scale));
  const rowCnt = new Int32Array(mh);
  const rowL = new Int32Array(mh).fill(mw);
  const rowR = new Int32Array(mh).fill(-1);
  for (let y = 0; y < mh; y++) {
    let c = 0;
    const o = y * mw;
    for (let x = 0; x < mw; x++) {
      if (ink[o + x]) {
        c++;
        if (x < rowL[y]) rowL[y] = x;
        rowR[y] = x;
      }
    }
    rowCnt[y] = c;
  }
  const rule: number[] = [];
  for (let y = 0; y < mh; y++) {
    const c = rowCnt[y];
    if (c < 0.06 * mw || rowR[y] - rowL[y] < 0.3 * mw) continue;
    const above = y - d >= 0 ? rowCnt[y - d] : 0;
    const below = y + d < mh ? rowCnt[y + d] : 0;
    if (above < 0.55 * c && below < 0.55 * c) rule.push(y);
  }
  for (const y of rule) {
    ink.fill(0, y * mw, y * mw + mw);
    inkAll.fill(0, y * mw, y * mw + mw);
  }

  // Thin vertical rules (frames, table borders).
  const colCnt = new Int32Array(mw);
  for (let y = 0; y < mh; y++) {
    const o = y * mw;
    for (let x = 0; x < mw; x++) if (ink[o + x]) colCnt[x]++;
  }
  for (let x = 0; x < mw; x++) {
    const c = colCnt[x];
    if (c < 0.25 * mh) continue;
    const l = x - d >= 0 ? colCnt[x - d] : 0;
    const r = x + d < mw ? colCnt[x + d] : 0;
    if (l < 0.5 * c && r < 0.5 * c)
      for (let y = 0; y < mh; y++) {
        ink[y * mw + x] = 0;
        inkAll[y * mw + x] = 0;
      }
  }

  return { s: scale, mw, mh, ink, inkAll, occ };
}

/** "Q1(a)(ii)", "1 a ii", "1aii" -> "1AII" */
export const normId = (id: string) =>
  String(id ?? "")
    .toUpperCase()
    .replace(/^\s*(Q(UESTION)?\.?\s*)/, "")
    .replace(/[^0-9A-Z]/g, "");
