/**
 * Exam Annotation Skill v6 — Pure Layout, Coordinate, Collision & Self-QA Engine
 *
 * Implements the exact geometry, palette, mark-scheme clamping, `[n]` bracket lookup,
 * Multiply-highlighter line hugging, 22 pt score placement beside `[n]`, zero-overlap
 * feedback card search, 19 pt Page-1 Total box placement, and self-verifying QA audit.
 *
 * Pure TypeScript with zero browser/Node dependencies so it runs identically on client,
 * server, and in unit tests (`node:test`).
 */

export const V6_BASE_W = 595.0;
export const V6_SCORE_PT = 22.0;
export const V6_SCORE_GAP = 7.0;
export const V6_TOTAL_PT = 19.0;

export const V6_BRAND = {
  // Multiply-blended pastel highlighters painted OVER the page at full strength (opacity 1.0)
  hlGreen: "#99E58B", // rgb(0.6, 0.898, 0.545)
  hlRed: "#FFA6A6", // rgb(1.0, 0.651, 0.651)
  hlOpacity: 1.0,
  // Handwritten score ink
  scoreGreen: "#16A34A",
  scoreRed: "#DC2626",
  // Feedback card (lost-mark error card vs note/tip card)
  cardErrFill: "#FFF6F6",
  cardErrBorder: "#E5484D",
  cardErrTag: "#B42318",
  cardNoteFill: "#F5FBF7",
  cardNoteBorder: "#2FBF71",
  cardNoteTag: "#0B7A3E",
  // Green boxed model answer inside feedback card
  ansBoxFill: "#E9FBF0",
  ansBoxBorder: "#2FBF71",
  ansBoxText: "#0B7A3E",
  // Text
  tipText: "#334155",
  ink: "#1F2937",
  // Page-1 Total box (total only — no %, no grade, no sections)
  totFill: "#F2FAF5",
  totBorder: "#16A34A",
} as const;

export interface TopDownRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PdfWordBox extends TopDownRect {
  text: string;
}

export interface PdfPageLayout {
  pageNumber: number; // 1-based
  width: number;
  height: number;
  words: PdfWordBox[];
}

export interface MarksBracket extends TopDownRect {
  marks: number;
  pageIndex: number; // 0-based
}

export interface V6AnnotationItem {
  qid: string;
  page?: number; // 1-based
  awarded?: number | null;
  max?: number | null;
  status?: "correct" | "wrong" | "note";
  anchor?: string;
  q_y?: number;
  ans_end_y?: number;
  next_q_y?: number;
  stem_boxes?: [number, number, number, number][];
  bracket_box?: [number, number, number, number];
  hl?: [number, number, number, number][];
  hl_text?: string;
  issue?: string;
  correction?: string;
  tip?: string;
  score_pt?: number;
  show_score?: boolean;
  card_rect?: [number, number, number];
  score_pos?: [number, number];
  // Optional metadata for clean script generation when no original PDF is attached
  questionText?: string;
  studentAnswer?: string;
}

export interface V6ScoreReport {
  qid: string;
  page: number; // 1-based
  txt: string;
  color: string;
  rect: [number, number, number, number];
  mode: "bracket" | "stem" | "answer" | "manual";
  side: "right" | "left" | "answer" | "manual";
  outside_answer: boolean;
  bracket: [number, number, number, number] | null;
  gap: number | null;
  dy: number | null;
  line_ok: boolean;
  zone_ok: boolean;
}

export interface V6QaSummary {
  qa: "PASS" | "REVIEW NEEDED";
  collisions: number;
  hl_count: number;
  scores_total: number;
  scores_beside: string;
  scores_on_bracket: string;
  scores_on_line: string;
  scores_outside_answer: string;
  total_awarded: number;
  total_max: number;
  score_pt: number;
  total_pt: number;
  used_handwritten_font: boolean;
  scores: V6ScoreReport[];
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export function rectWidth(r: TopDownRect): number {
  return Math.max(0, r.x1 - r.x0);
}

export function rectHeight(r: TopDownRect): number {
  return Math.max(0, r.y1 - r.y0);
}

export function overlaps(a: TopDownRect, b: TopDownRect, pad = 0): boolean {
  return !(a.x1 + pad <= b.x0 || a.x0 - pad >= b.x1 || a.y1 + pad <= b.y0 || a.y0 - pad >= b.y1);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Strict mark-scheme clamping: never negative, never above MS max. */
export function clampMark(awarded: number, max: number): { awarded: number; max: number } {
  const safeMax = Number.isFinite(max) ? Math.max(0, Math.round(max * 10) / 10) : 0;
  const rawAw = Number.isFinite(awarded) ? Math.round(awarded * 10) / 10 : 0;
  const safeAw = clamp(rawAw, 0, safeMax);
  return { awarded: safeAw, max: safeMax };
}

export function formatNum(v: number): string {
  if (!Number.isFinite(v)) return "0";
  if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
  return v.toFixed(1).replace(/0+$/, "").replace(/\.$/, "");
}

/** Single top-down -> PDF bottom-up rectangle converter (Exam Annotation Skill v6 §8). */
export function toPdfRect(
  pageHeight: number,
  r: TopDownRect
): { x: number; y: number; width: number; height: number } {
  const width = Math.max(0, r.x1 - r.x0);
  const height = Math.max(0, r.y1 - r.y0);
  return {
    x: r.x0,
    y: pageHeight - r.y1,
    width,
    height,
  };
}

/** Convert top-down baseline Y into PDF bottom-up baseline Y. */
export function toPdfY(pageHeight: number, topDownY: number): number {
  return pageHeight - topDownY;
}

/** WinAnsi-safe text sanitizer for non-TTF fallback fonts. */
export function winSafeText(s: string): string {
  return String(s ?? "")
    .replace(/→/g, "->")
    .replace(/[−–—]/g, "-")
    .replace(/·/g, " - ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/Δ/g, "d")
    .replace(/Ω/g, "ohm")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/×/g, "x")
    .replace(/÷/g, "/")
    .replace(/±/g, "+/-")
    .replace(/°/g, " deg")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse '3(b)(ii)' / 'Q3 Bii' / '3bii' -> ['3', 'B', 'II']. */
export function parseQid(qid: string): string[] {
  const q = String(qid || "")
    .toUpperCase()
    .replace(/[\s().\-]/g, "")
    .replace(/^Q/, "");
  const m = q.match(/^(\d+)(.*)$/);
  if (!m) return q ? [q] : [];
  const parts: string[] = [m[1]];
  const rest = m[2];
  let i = 0;
  while (i < rest.length) {
    const ch = rest[i];
    if (/\d/.test(ch)) {
      let j = i;
      while (j < rest.length && /\d/.test(rest[j])) j++;
      parts.push(rest.slice(i, j));
      i = j;
    } else if ("IVX".includes(ch) && [...rest.slice(i)].every((c) => "IVX".includes(c))) {
      parts.push(rest.slice(i));
      i = rest.length;
    } else {
      parts.push(ch);
      i++;
    }
  }
  return parts;
}

function normToken(t: string): string {
  return String(t || "")
    .trim()
    .toUpperCase()
    .replace(/[\s()[\]{}.,:]/g, "");
}

/** Extract printed `[n]` marks boxes from a page's word boxes. */
export function extractMarksBrackets(words: PdfWordBox[], pageIndex: number): MarksBracket[] {
  const brackets: MarksBracket[] = [];
  const sorted = [...words].sort((a, b) => (Math.abs(a.y0 - b.y0) > 3 ? a.y0 - b.y0 : a.x0 - b.x0));

  for (let i = 0; i < sorted.length; i++) {
    const w = sorted[i];
    const t = w.text.trim();
    const direct = t.match(/^\[(\d{1,2})\]$/);
    if (direct) {
      brackets.push({
        x0: w.x0,
        y0: w.y0,
        x1: w.x1,
        y1: w.y1,
        marks: parseInt(direct[1], 10),
        pageIndex,
      });
      continue;
    }

    // Handle split tokens like "[" "2" "]" on the same line
    if (t === "[" && i + 2 < sorted.length) {
      const mid = sorted[i + 1];
      const close = sorted[i + 2];
      if (
        /^\d{1,2}$/.test(mid.text.trim()) &&
        close.text.trim() === "]" &&
        Math.abs(mid.y0 - w.y0) <= 4 &&
        Math.abs(close.y0 - w.y0) <= 4 &&
        close.x1 - w.x0 <= 40
      ) {
        brackets.push({
          x0: Math.min(w.x0, mid.x0, close.x0),
          y0: Math.min(w.y0, mid.y0, close.y0),
          x1: Math.max(w.x1, mid.x1, close.x1),
          y1: Math.max(w.y1, mid.y1, close.y1),
          marks: parseInt(mid.text.trim(), 10),
          pageIndex,
        });
        i += 2;
      }
    }
  }

  return brackets;
}

/** Locate the top-down Y of a printed phrase (`anchor`) on a page. */
export function locateAnchorY(words: PdfWordBox[], phrase?: string): number | null {
  if (!phrase) return null;
  const key = phrase.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (key.length < 3) return null;

  const sorted = [...words]
    .map((w) => ({
      y0: w.y0,
      x0: w.x0,
      tok: w.text.toLowerCase().replace(/[^a-z0-9]/g, ""),
    }))
    .filter((w) => w.tok.length > 0)
    .sort((a, b) => (Math.abs(a.y0 - b.y0) > 2 ? a.y0 - b.y0 : a.x0 - b.x0));

  if (sorted.length === 0) return null;

  const spans: { a: number; b: number; y0: number }[] = [];
  let pos = 0;
  let hay = "";
  for (const w of sorted) {
    spans.push({ a: pos, b: pos + w.tok.length, y0: w.y0 });
    pos += w.tok.length;
    hay += w.tok;
  }

  const idx = hay.indexOf(key);
  if (idx < 0) return null;
  const hit = spans.find((sp) => sp.a <= idx && idx < sp.b);
  if (!hit) return null;
  const sameLine = spans.filter((sp) => Math.abs(sp.y0 - hit.y0) <= 4.5).map((sp) => sp.y0);
  return Math.min(...sameLine);
}

/** Locate the top-down Y of a printed question label (`qid`) in the left margin. */
export function locateQidY(words: PdfWordBox[], qid: string, pageWidth: number, topFrame = 24): number | null {
  const parts = parseQid(qid);
  if (parts.length === 0) return null;

  const left = words
    .filter((w) => w.x1 < 0.36 * pageWidth)
    .map((w) => ({ y0: w.y0, x0: w.x0, tok: normToken(w.text) }))
    .filter((w) => w.tok.length > 0 && w.tok.length <= 5)
    .sort((a, b) => (Math.abs(a.y0 - b.y0) > 2 ? a.y0 - b.y0 : a.x0 - b.x0));

  let yCur = topFrame - 3;
  let last: { y0: number; x0: number; tok: string } | null = null;
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k];
    let found = left.find(
      (t) => t.y0 >= yCur - 1.5 && t.tok === part && (k > 0 || t.x0 <= 0.34 * pageWidth)
    );
    if (!found && k === 0) {
      found = left.find((t) => t.y0 >= yCur - 1.5 && t.tok.startsWith(part) && t.x0 < 0.22 * pageWidth);
    }
    if (!found) return null;
    yCur = found.y0 + 1.0;
    last = found;
  }

  return last ? last.y0 : null;
}

/** Find the printed `[n]` marks box for a question part inside its zone (or top of next page). */
export function findQuestionBracket(
  pageBrackets: MarksBracket[],
  maxMarks: number,
  zoneTop: number,
  zoneBottom: number,
  nextPageBrackets: MarksBracket[] = [],
  nextPageHeight = 842
): MarksBracket | null {
  const target = Math.round(maxMarks);
  const inZone = pageBrackets.filter(
    (b) => b.y0 >= zoneTop - 8 && b.y0 <= zoneBottom + 10
  );

  // Prefer exact `[n]` match with n === max
  const exact = inZone.filter((b) => b.marks === target);
  if (exact.length > 0) {
    // Pick the one furthest down in the question's zone (marks box sits at the bottom-right of the part)
    return exact.sort((a, b) => b.y0 - a.y0)[0];
  }

  // If question is near bottom of page, check top 15% of next page
  if (nextPageBrackets.length > 0 && zoneBottom > nextPageHeight * 0.72) {
    const nextTop = nextPageBrackets.filter((b) => b.y0 <= nextPageHeight * 0.16 && b.marks === target);
    if (nextTop.length > 0) return nextTop[0];
  }

  // If single bracket exists in the zone, use it
  if (inZone.length === 1) return inZone[0];
  return null;
}

/**
 * Find per-line Multiply highlighter bands hugging student answer words (`hl_text`)
 * inside a question zone, stopping 2.5 pt left of any `[n]` bracket.
 */
export function findHighlightRectsFromWords(opts: {
  words: PdfWordBox[];
  hlText?: string;
  explicitHl?: [number, number, number, number][];
  zoneTop: number;
  zoneBottom: number;
  brackets: MarksBracket[];
  pageWidth: number;
  scale?: number;
}): TopDownRect[] {
  const s = opts.scale ?? 1.0;
  const rightFrame = opts.pageWidth - 20 * s;

  const trimAgainstBrackets = (r: TopDownRect): TopDownRect | null => {
    let x1 = Math.min(r.x1, rightFrame - 2 * s);
    for (const b of opts.brackets) {
      if (Math.abs((b.y0 + b.y1) / 2 - (r.y0 + r.y1) / 2) <= 12 * s && b.x0 > r.x0) {
        x1 = Math.min(x1, b.x0 - 2.5 * s);
      }
    }
    if (x1 - r.x0 < 4 * s) return null;
    return { x0: r.x0, y0: r.y0, x1, y1: r.y1 };
  };

  if (opts.explicitHl && opts.explicitHl.length > 0) {
    return opts.explicitHl
      .map(([x0, y0, x1, y1]) => trimAgainstBrackets({ x0, y0, x1, y1 }))
      .filter((r): r is TopDownRect => r !== null);
  }

  if (!opts.hlText || !opts.hlText.trim()) return [];

  const tokens = opts.hlText
    .toLowerCase()
    .replace(/[^a-z0-9.+-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];
  const tokenSet = new Set(tokens);

  const inZone = opts.words.filter((w) => {
    if (w.y0 < opts.zoneTop + 6 * s || w.y1 > opts.zoneBottom + 4 * s) return false;
    if (/^\[\d{1,2}\]$/.test(w.text.trim())) return false;
    const norm = w.text.toLowerCase().replace(/[^a-z0-9.+-]/g, "");
    return norm.length > 0 && tokenSet.has(norm);
  });

  if (inZone.length === 0) return [];

  // Group matched words into horizontal lines (within 5 pt vertically)
  const sorted = [...inZone].sort((a, b) => (Math.abs(a.y0 - b.y0) > 4.5 * s ? a.y0 - b.y0 : a.x0 - b.x0));
  const lines: PdfWordBox[][] = [];
  for (const w of sorted) {
    const cur = lines[lines.length - 1];
    if (cur && Math.abs(cur[0].y0 - w.y0) <= 5.5 * s) {
      cur.push(w);
    } else {
      lines.push([w]);
    }
  }

  // Hug each written line (0.9 pt top, 1.1 pt bottom, 1.8 pt left, 2.8 pt right per v6 §3a)
  const out: TopDownRect[] = [];
  for (const line of lines) {
    const x0 = Math.min(...line.map((w) => w.x0)) - 1.8 * s;
    const y0 = Math.min(...line.map((w) => w.y0)) - 0.9 * s;
    const x1 = Math.max(...line.map((w) => w.x1)) + 2.8 * s;
    const y1 = Math.max(...line.map((w) => w.y1)) + 1.1 * s;
    const trimmed = trimAgainstBrackets({ x0, y0, x1, y1 });
    if (trimmed) out.push(trimmed);
  }
  return out;
}

export interface PlaceScoreInput {
  qid: string;
  pageIndex: number; // 0-based
  txt: string;
  color: string;
  size: number;
  textWidth: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
  zoneTop: number;
  zoneBottom: number;
  bracket: TopDownRect | null;
  stemBoxes: TopDownRect[];
  placedRects: TopDownRect[];
  hlRects: TopDownRect[];
  printedWords: PdfWordBox[];
  manualPos?: [number, number];
}

export interface PlaceScoreResult {
  x: number;
  yMid: number;
  bbox: TopDownRect;
  report: V6ScoreReport;
}

/**
 * Exam Annotation Skill v6 score placement:
 * - Primary: 22 pt handwritten `a/m` placed **7 pt right** of `[n]` marks box (or **7 pt left** if right
 *   leaves the page or collides), vertically centered on the box's line (|dy| <= 3 pt), outside answer area.
 * - Fallback (only when part has no marks box): beside the question stem line, outside answer area.
 */
export function placeScoreAnnotation(inp: PlaceScoreInput): PlaceScoreResult {
  const { size, textWidth: tw, pageWidth: w, pageHeight: h, scale: s, bracket, stemBoxes } = inp;
  const hitAny = (r: TopDownRect, pad: number) =>
    inp.placedRects.some((p) => overlaps(r, p, pad)) ||
    inp.hlRects.some((hl) => overlaps(r, hl, 1.5 * s));

  const printedHits = (r: TopDownRect) =>
    inp.printedWords.filter((pw) => overlaps(r, pw, 0.8 * s)).length;

  const makeBox = (x: number, yMid: number): TopDownRect => ({
    x0: x - 1.2 * s,
    y0: yMid - 0.42 * size,
    x1: x + tw + 1.2 * s,
    y1: yMid + 0.44 * size,
  });

  if (inp.manualPos) {
    const [mx, my] = inp.manualPos;
    const bbox = makeBox(mx, my);
    const outside = !inp.hlRects.some((q) => overlaps(bbox, q, 0.5 * s));
    return {
      x: mx,
      yMid: my,
      bbox,
      report: {
        qid: inp.qid,
        page: inp.pageIndex + 1,
        txt: inp.txt,
        color: inp.color,
        rect: [round1(bbox.x0), round1(bbox.y0), round1(bbox.x1), round1(bbox.y1)],
        mode: "manual",
        side: "manual",
        outside_answer: outside,
        bracket: bracket ? [round1(bracket.x0), round1(bracket.y0), round1(bracket.x1), round1(bracket.y1)] : null,
        gap: null,
        dy: 0,
        line_ok: true,
        zone_ok: true,
      },
    };
  }

  let mode: "bracket" | "stem" | "answer" = "stem";
  let yAnchor = inp.zoneTop + 10 * s;
  const xs: number[] = [];
  let dys: number[] = [0, 1.5, -1.5, 3, -3];

  if (bracket) {
    mode = "bracket";
    yAnchor = (bracket.y0 + bracket.y1) / 2;
    const xRight = bracket.x1 + V6_SCORE_GAP * s;
    const xLeft = bracket.x0 - V6_SCORE_GAP * s - tw;
    // Prefer right of `[n]` (7 pt gap), then left of `[n]` (7 pt gap) if right would leave page or collide
    if (xRight + tw <= w - 4 * s) {
      xs.push(xRight, xLeft, xRight + 4 * s, xLeft - 4 * s);
    } else {
      xs.push(xLeft, xLeft - 4 * s, Math.max(4 * s, w - tw - 4 * s));
    }
    dys = [0, 1.5, -1.5, 2.8, -2.8];
  } else if (stemBoxes.length > 0) {
    mode = "stem";
    const firstStem = stemBoxes[0];
    yAnchor = (firstStem.y0 + firstStem.y1) / 2;
    const rightFrame = w - 26 * s;
    xs.push(rightFrame - tw, firstStem.x1 + 10 * s, Math.max(8 * s, firstStem.x0 - tw - 10 * s));
    dys = [0, 2, -2, 3, -3];
  } else {
    mode = "stem";
    yAnchor = clamp(inp.zoneTop + 10 * s, 28 * s, h - 28 * s);
    const rightFrame = w - 26 * s;
    xs.push(rightFrame - tw, rightFrame - tw - 14 * s, 10 * s);
    dys = [0, 2, -2, 3, -3];
  }

  interface Cand {
    x: number;
    yMid: number;
    bbox: TopDownRect;
    cost: number;
    clear: boolean;
  }

  const cands: Cand[] = [];
  for (let xi = 0; xi < xs.length; xi++) {
    const x = xs[xi];
    if (x < 3 * s || x + tw > w - 3 * s) continue;
    for (const dy of dys) {
      const yMid = clamp(yAnchor + dy * s, 16 * s, h - 16 * s);
      const bbox = makeBox(x, yMid);
      const pHits = printedHits(bbox);
      const colHit = hitAny(bbox, 2.0 * s);
      const clear = !colHit && pHits === 0;
      const cost =
        (colHit ? 5000 : 0) +
        pHits * 300 +
        Math.abs(dy) * 8 +
        xi * 20;
      cands.push({ x, yMid, bbox, cost, clear });
    }
  }

  const best =
    cands.filter((c) => c.clear).sort((a, b) => a.cost - b.cost)[0] ||
    cands.sort((a, b) => a.cost - b.cost)[0] || {
      x: clamp(w - tw - 16 * s, 6 * s, w - tw - 4 * s),
      yMid: yAnchor,
      bbox: makeBox(clamp(w - tw - 16 * s, 6 * s, w - tw - 4 * s), yAnchor),
      cost: 9999,
      clear: false,
    };

  const outside = !inp.hlRects.some((q) => overlaps(best.bbox, q, 0.5 * s));
  let side: "right" | "left" | "answer" = "right";
  let gap: number | null = null;
  let dyLine = round1(best.yMid - yAnchor);
  let lineOk = Math.abs(dyLine) <= 3.5 * s;
  let zoneOk = true;

  if (mode === "bracket" && bracket) {
    side = best.x >= bracket.x1 ? "right" : "left";
    gap = round1(side === "right" ? best.x - bracket.x1 : bracket.x0 - (best.x + tw));
    lineOk = Math.abs(dyLine) <= 3.5 * s && gap <= (V6_SCORE_GAP + 9) * s;
    zoneOk = true;
  } else {
    side = best.x >= w * 0.5 ? "right" : "left";
    zoneOk = best.bbox.y0 >= inp.zoneTop - 16 * s && best.bbox.y1 <= inp.zoneBottom + 12 * s;
  }

  return {
    x: best.x,
    yMid: best.yMid,
    bbox: best.bbox,
    report: {
      qid: inp.qid,
      page: inp.pageIndex + 1,
      txt: inp.txt,
      color: inp.color,
      rect: [round1(best.bbox.x0), round1(best.bbox.y0), round1(best.bbox.x1), round1(best.bbox.y1)],
      mode,
      side,
      outside_answer: outside,
      bracket: bracket ? [round1(bracket.x0), round1(bracket.y0), round1(bracket.x1), round1(bracket.y1)] : null,
      gap,
      dy: dyLine,
      line_ok: lineOk,
      zone_ok: zoneOk,
    },
  };
}

/** Find a zero-overlap blank space rectangle for a handwritten feedback card. */
export function placeFeedbackCardRect(opts: {
  cardWidth: number;
  cardHeight: number;
  anchorY: number;
  zoneTop: number;
  zoneBottom: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
  placedRects: TopDownRect[];
  hlRects: TopDownRect[];
  printedWords: PdfWordBox[];
}): TopDownRect | null {
  const { cardWidth: cw, cardHeight: ch, pageWidth: w, pageHeight: h, scale: s } = opts;
  const sx0 = 38 * s;
  const sx1 = Math.max(sx0 + cw, w - 38 * s);

  const isFree = (r: TopDownRect): boolean => {
    if (r.x0 < 12 * s || r.x1 > w - 12 * s || r.y0 < 16 * s || r.y1 > h - 14 * s) return false;
    if (opts.placedRects.some((p) => overlaps(r, p, 3.0 * s))) return false;
    if (opts.hlRects.some((hl) => overlaps(r, hl, 3.0 * s))) return false;
    if (opts.printedWords.some((pw) => overlaps(r, pw, 2.0 * s))) return false;
    return true;
  };

  // Search near the question's answer first, then across the full page
  const ranges: [number, number][] = [
    [Math.max(24 * s, opts.anchorY), Math.min(h - 14 * s, Math.max(opts.zoneBottom + 12 * s, opts.anchorY + 140 * s))],
    [28 * s, h - 14 * s],
  ];

  let best: TopDownRect | null = null;
  let bestScore = Infinity;

  for (const [yl, yh] of ranges) {
    for (let y = yl; y + ch <= yh + 0.5; y += 8 * s) {
      for (let x = sx0; x + cw <= sx1 + 0.5; x += 16 * s) {
        const cand: TopDownRect = { x0: x, y0: y, x1: x + cw, y1: y + ch };
        if (!isFree(cand)) continue;
        const dist = Math.abs(y - opts.anchorY) * 1.4 + (x - sx0) * 0.08 + (y < opts.anchorY - 4 * s ? 55 : 0);
        if (dist < bestScore) {
          bestScore = dist;
          best = cand;
        }
      }
    }
    if (best) return best;
  }

  return null;
}

/** Find a zero-overlap spot in the top-right header (upper 45%) of Page 1 for the 19 pt `Total: a/b` box. */
export function placePageOneTotalBoxRect(opts: {
  boxWidth: number;
  boxHeight: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
  placedRects: TopDownRect[];
  hlRects: TopDownRect[];
  printedWords: PdfWordBox[];
  manualRect?: [number, number, number, number];
}): TopDownRect {
  if (opts.manualRect) {
    const [x0, y0, x1, y1] = opts.manualRect;
    return { x0, y0, x1, y1 };
  }

  const { boxWidth: bw, boxHeight: bh, pageWidth: w, pageHeight: h, scale: s } = opts;
  const rf = w - 24 * s;
  const lf = 24 * s;
  const yTop = 18 * s;
  const yEnd = Math.max(yTop + bh + 4 * s, 0.45 * h);

  let best: TopDownRect | null = null;
  let bestCost = Infinity;

  for (let y = yTop; y + bh <= yEnd + 0.5; y += 4 * s) {
    for (let x = lf; x + bw <= rf + 0.5; x += 8 * s) {
      const r: TopDownRect = { x0: x, y0: y, x1: x + bw, y1: y + bh };
      const col =
        opts.placedRects.some((p) => overlaps(r, p, 2 * s)) ||
        opts.hlRects.some((hl) => overlaps(r, hl, 2 * s));
      const pHits = opts.printedWords.filter((pw) => overlaps(r, pw, 1.5 * s)).length;
      // Strongly prefer zero collisions, zero printed text overlap, and top-right corner
      const cost = (col ? 10000 : 0) + pHits * 600 + (rf - r.x1) * 0.6 + (r.y0 - yTop) * 0.8;
      if (cost < bestCost) {
        bestCost = cost;
        best = r;
      }
    }
  }

  return best || { x0: Math.max(lf, rf - bw), y0: yTop, x1: rf, y1: yTop + bh };
}

/** Run Exam Annotation Skill v6 self-verifying QA audit across all pages. */
export function runV6QaAudit(opts: {
  placedByPage: TopDownRect[][];
  hlByPage: TopDownRect[][];
  scoreReports: V6ScoreReport[];
  totalAwarded: number;
  totalMax: number;
  usedHandwrittenFont: boolean;
  scorePt?: number;
  totalPt?: number;
}): V6QaSummary {
  let collisions = 0;
  let hlCount = 0;
  const nPages = Math.max(opts.placedByPage.length, opts.hlByPage.length);

  for (let p = 0; p < nPages; p++) {
    const placed = opts.placedByPage[p] || [];
    const hls = opts.hlByPage[p] || [];
    hlCount += hls.length;
    const all = [...placed, ...hls];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        if (overlaps(all[i], all[j], -0.6)) {
          collisions++;
        }
      }
    }
  }

  const totalScores = opts.scoreReports.length;
  const beside = opts.scoreReports.filter((sr) => sr.zone_ok).length;
  const outside = opts.scoreReports.filter((sr) => sr.outside_answer).length;
  const brScores = opts.scoreReports.filter((sr) => sr.mode === "bracket");
  const onBracket = brScores.filter((sr) => sr.line_ok).length;
  const stScores = opts.scoreReports.filter((sr) => sr.mode === "stem");
  const onLine = stScores.filter((sr) => sr.line_ok).length;

  const qaOk =
    collisions === 0 &&
    beside === totalScores &&
    outside === totalScores &&
    onBracket === brScores.length &&
    onLine === stScores.length;

  return {
    qa: qaOk ? "PASS" : "REVIEW NEEDED",
    collisions,
    hl_count: hlCount,
    scores_total: totalScores,
    scores_beside: `${beside}/${totalScores}`,
    scores_on_bracket: `${onBracket}/${brScores.length}`,
    scores_on_line: `${onLine}/${stScores.length}`,
    scores_outside_answer: `${outside}/${totalScores}`,
    total_awarded: opts.totalAwarded,
    total_max: opts.totalMax,
    score_pt: opts.scorePt ?? V6_SCORE_PT,
    total_pt: opts.totalPt ?? V6_TOTAL_PT,
    used_handwritten_font: opts.usedHandwrittenFont,
    scores: opts.scoreReports,
  };
}

/** Build the exact v6 §7.3 total-only chat report (no percentages, no grades). */
export function buildV6ChatReport(paperName: string, items: V6AnnotationItem[]): string {
  let totAw = 0;
  let totMax = 0;
  const lostLines: string[] = [];

  for (const it of items) {
    if (it.awarded == null || it.max == null) continue;
    const { awarded, max } = clampMark(it.awarded, it.max);
    totAw += awarded;
    totMax += max;
    if (awarded < max) {
      const reason = (it.issue || it.correction || "missed mark scheme point").trim();
      lostLines.push(`${it.qid} ${formatNum(awarded)}/${formatNum(max)} — ${reason}`);
    }
  }

  const head = `${paperName || "Paper"} marked · Total: ${formatNum(totAw)}/${formatNum(totMax)}`;
  return lostLines.length > 0 ? [head, ...lostLines].join("\n") : head;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
