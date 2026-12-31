// Prepares the student's paper and the mark scheme for marking, following the IGCSE paper
// marker skill: every line of writing gets a label (i1, i2 ...), every printed or typed line
// of a digital PDF a t label, with exact boxes for each word. The model cites these labels,
// so highlights land on the student's own words.
import * as pdfjsLib from "pdfjs-dist";
import { darkMap, inkLines, type Box } from "./ink";

export type { Box };

export interface Line {
  id: string; // "t3" printed or typed text from the PDF, "i4" writing found in the ink
  kind: "text" | "writing" | "drawing";
  box: Box;
  words: Box[];
  wordText?: string[]; // text lines only
  text: string; // text lines: the text layer; writing lines: filled in after reading
}

export interface StudentPage {
  n: number; // 1-based page number across all the student's files
  source: number; // index into sources
  pageIndex: number; // page inside that source
  wPt: number; // displayed width in pt (rotation applied)
  hPt: number;
  scan: boolean; // no usable text layer
  lines: Line[];
  tariffs: { marks: number; y: number }[]; // printed mark boxes: [2], (2), [2 marks]
  img: string; // clean page, JPEG base64
  labelled: string; // the same page with the writing labels drawn on, JPEG base64
}

export type Source = { kind: "pdf"; bytes: ArrayBuffer } | { kind: "image"; jpeg: Uint8Array; wPt: number; hPt: number };

const LONG = 1800; // longest side of the rendered page, px

const jpg = (c: HTMLCanvasElement, q = 0.82) => c.toDataURL("image/jpeg", q).split(",")[1];
const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

interface Word {
  t: string;
  b: Box;
}

let measureCtx: CanvasRenderingContext2D | null = null;
const measure = (t: string) => {
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
  if (!measureCtx) return t.length;
  measureCtx.font = "100px sans-serif";
  return measureCtx.measureText(t).width;
};

/** Text runs (for masking printed text out of the ink) and their words, in top-down pt. */
function layerWords(items: any[], vp1: any): Word[] & { runs?: Box[] } {
  const [a1, b1, c1, d1, e1, f1] = vp1.transform as number[];
  const out: Word[] & { runs?: Box[] } = [];
  const runs: Box[] = [];
  out.runs = runs;
  for (const it of items) {
    if (!it || typeof it.str !== "string" || !it.str.trim() || !Array.isArray(it.transform)) continue;
    const [a2, b2, c2, d2, e2, f2] = it.transform as number[];
    const tx = [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
    const h = Math.hypot(tx[2], tx[3]) || Math.abs(it.height) || 10;
    const w = Math.abs(it.width) || h * 0.5 * it.str.length;
    const x0 = tx[4], y0 = tx[5] - h * 0.85, y1 = tx[5] + h * 0.22;
    const str: string = it.str;
    runs.push([x0 - 1, tx[5] - h * 1.0, x0 + w + 1, tx[5] + h * 0.32]);
    const full = Math.max(1e-6, measure(str));
    let pos = 0;
    for (const part of str.split(/\s+/)) {
      if (!part) continue;
      const at = str.indexOf(part, pos);
      const s = at < 0 ? pos : at;
      const a = measure(str.slice(0, s)) / full, b = measure(str.slice(0, s + part.length)) / full;
      out.push({ t: part, b: [x0 + w * a, y0, x0 + w * b, y1] });
      pos = s + part.length;
    }
  }
  return out;
}

/** Words grouped into printed lines: same row, close together. */
function textLines(words: Word[]): { words: Word[] }[] {
  const ws = [...words].sort((a, b) => (a.b[1] + a.b[3]) / 2 - (b.b[1] + b.b[3]) / 2);
  const rows: { cy: number; h: number; w: Word[] }[] = [];
  for (const w of ws) {
    const cy = (w.b[1] + w.b[3]) / 2, h = w.b[3] - w.b[1];
    const r = rows[rows.length - 1];
    if (r && Math.abs(cy - r.cy) < 0.45 * Math.max(h, r.h)) r.w.push(w);
    else rows.push({ cy, h, w: [w] });
  }
  const out: { words: Word[] }[] = [];
  for (const r of rows) {
    r.w.sort((a, b) => a.b[0] - b.b[0]);
    let cur: Word[] = [];
    for (const w of r.w) {
      const last = cur[cur.length - 1];
      if (last && w.b[0] - last.b[2] > Math.max(28, 2.5 * r.h)) {
        out.push({ words: cur });
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) out.push({ words: cur });
  }
  return out;
}

const boxOf = (bs: Box[]): Box => [
  Math.min(...bs.map((b) => b[0])),
  Math.min(...bs.map((b) => b[1])),
  Math.max(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3]))
];

/** Printed marks: [2] Cambridge, (2) Edexcel, [2 marks] OxfordAQA. */
function tariffsOf(lines: Line[], width: number) {
  const out: { marks: number; y: number }[] = [];
  for (const l of lines) {
    if (l.kind !== "text" || !l.wordText) continue;
    for (let k = 0; k < l.wordText.length; k++) {
      const t = l.wordText[k], next = l.wordText[k + 1] || "";
      let m = t.match(/^\[(\d{1,2})\]$/) || (l.words[k][0] > 0.72 * width && k === l.wordText.length - 1 ? t.match(/^\((\d{1,2})\)$/) : null);
      if (!m && /^\[(\d{1,2})$/.test(t) && /^marks?\]$/i.test(next)) m = t.match(/^\[(\d{1,2})$/);
      if (m && +m[1] > 0) out.push({ marks: +m[1], y: Math.round(l.words[k][1]) });
    }
  }
  return out;
}

/** The page with a blue label beside every line of writing, for the model to cite. */
function labelPage(c: HTMLCanvasElement, lines: Line[], k: number): string {
  const o = document.createElement("canvas");
  o.width = c.width;
  o.height = c.height;
  const x = o.getContext("2d")!;
  x.drawImage(c, 0, 0);
  const fs = Math.max(13, Math.round(8.5 * k));
  x.font = `bold ${fs}px sans-serif`;
  x.textBaseline = "middle";
  for (const l of lines) {
    if (l.kind === "text") continue;
    const [x0, y0, x1, y1] = l.box.map((v) => v * k);
    x.strokeStyle = "rgba(29,78,216,0.55)";
    x.lineWidth = Math.max(1, k * 0.5);
    x.strokeRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
    const tw = x.measureText(l.id).width + 6, th = fs + 4;
    let lx = x0 - tw - 3;
    let ly = (y0 + y1) / 2 - th / 2;
    if (lx < 0) {
      lx = Math.max(0, x0);
      ly = y0 - th - 1;
      if (ly < 0) ly = y1 + 1;
    }
    x.fillStyle = "#1D4ED8";
    x.fillRect(lx, ly, tw, th);
    x.fillStyle = "#fff";
    x.fillText(l.id, lx + 3, ly + th / 2 + 1);
  }
  return jpg(o, 0.85);
}

function finishPage(
  c: HTMLCanvasElement,
  k: number,
  wPt: number,
  hPt: number,
  words: Word[] & { runs?: Box[] }
): Pick<StudentPage, "scan" | "lines" | "tariffs" | "img" | "labelled"> {
  const scan = words.length < 8;
  const lines: Line[] = [];
  if (!scan) {
    textLines(words).forEach((tl, i) =>
      lines.push({
        id: `t${i + 1}`,
        kind: "text",
        box: boxOf(tl.words.map((w) => w.b)),
        words: tl.words.map((w) => w.b),
        wordText: tl.words.map((w) => w.t),
        text: tl.words.map((w) => w.t).join(" ")
      })
    );
  }
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const masks: Box[] = scan ? [] : words.runs || words.map((w) => [w.b[0] - 0.8, w.b[1] - 0.8, w.b[2] + 0.8, w.b[3] + 0.8] as Box);
  inkLines(darkMap(px, c.width, c.height), masks, k).forEach((l, i) =>
    lines.push({ id: `i${i + 1}`, kind: l.kind, box: l.box, words: l.words, text: "" })
  );
  return { scan, lines, tariffs: tariffsOf(lines, wPt), img: jpg(c), labelled: labelPage(c, lines, k) };
}

/** Renders and maps every page of the student's files. */
export async function prepareStudent(
  files: File[],
  onPage?: (done: number) => void
): Promise<{ pages: StudentPage[]; sources: Source[]; text: string }> {
  const pages: StudentPage[] = [];
  const sources: Source[] = [];
  let all = "";
  for (const f of files) {
    if (isPdf(f)) {
      const bytes = await f.arrayBuffer();
      let pdf: any;
      try {
        pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) } as any).promise;
      } catch {
        throw new Error(`${f.name} could not be opened. Check that it is a normal PDF, or upload photos of the pages instead.`);
      }
      const si = sources.push({ kind: "pdf", bytes }) - 1;
      for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
        const pg = await pdf.getPage(i);
        const v0 = pg.getViewport({ scale: 1 });
        const k = LONG / Math.max(v0.width, v0.height);
        const vp = pg.getViewport({ scale: k });
        const c = document.createElement("canvas");
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp } as any).promise;
        const tc = await pg.getTextContent();
        const words = layerWords(tc.items, v0);
        all += " " + words.map((w) => w.t).join(" ");
        pages.push({ n: pages.length + 1, source: si, pageIndex: i - 1, wPt: v0.width, hPt: v0.height, ...finishPage(c, k, v0.width, v0.height, words) });
        onPage?.(pages.length);
      }
    } else {
      const bmp = await createImageBitmap(f);
      const land = bmp.width > bmp.height;
      const wPt = land ? 842 : 595;
      const hPt = (wPt * bmp.height) / bmp.width;
      const k = LONG / Math.max(wPt, hPt);
      const c = document.createElement("canvas");
      c.width = Math.round(wPt * k);
      c.height = Math.round(hPt * k);
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const done = finishPage(c, k, wPt, hPt, []);
      const si = sources.push({ kind: "image", jpeg: b64ToBytes(done.img), wPt, hPt }) - 1;
      pages.push({ n: pages.length + 1, source: si, pageIndex: 0, wPt, hPt, ...done });
      onPage?.(pages.length);
    }
  }
  if (!pages.length) throw new Error("No pages of the paper could be read.");
  return { pages, sources, text: all };
}

/** Mark scheme pages: text layer where it is good, otherwise a page image for the model to read. */
export async function prepareScheme(files: File[]): Promise<{ pages: { label: string; text: string; img: string }[]; text: string }> {
  const pages: { label: string; text: string; img: string }[] = [];
  let all = "";
  for (const f of files) {
    if (isPdf(f)) {
      let pdf: any;
      try {
        pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) } as any).promise;
      } catch {
        throw new Error(`${f.name} could not be opened. Check that it is a normal PDF, or upload photos of the pages instead.`);
      }
      for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
        const pg = await pdf.getPage(i);
        const v0 = pg.getViewport({ scale: 1 });
        const words = layerWords((await pg.getTextContent()).items, v0);
        const text = textLines(words)
          .map((l) => l.words.map((w) => w.t).join(" "))
          .join("\n");
        all += " " + text;
        let img = "";
        if (words.length < 25) {
          const vp = pg.getViewport({ scale: LONG / Math.max(v0.width, v0.height) });
          const c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          const ctx = c.getContext("2d")!;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, c.width, c.height);
          await pg.render({ canvasContext: ctx, viewport: vp } as any).promise;
          img = jpg(c);
        }
        pages.push({ label: `${f.name}, page ${i}`, text: words.length < 25 ? "" : text, img });
      }
    } else {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      pages.push({ label: f.name, text: "", img: jpg(c) });
    }
  }
  return { pages, text: all };
}

const CODE = /\b(\d{4}|4[A-Z]{2}\d|[A-Z]{3}\d{2})\s?\/\s?([0-9A-Z]{1,4})\b/g;
const SERIES = /\b(January|February\/March|March|May\/June|June|October\/November|November|Summer|Winter|Autumn)\s+(20\d\d)\b/i;

/** Board, paper codes, series and stated total, read from printed text. */
export function identify(text: string) {
  const codes: Record<string, number> = {};
  for (const m of text.matchAll(CODE))
    if (!/^(19|20)\d\d$/.test(m[1])) {
      const c = `${m[1]}/${m[2]}`;
      codes[c] = (codes[c] || 0) + 1;
    }
  const t = text.replace(/\s+/g, " ");
  const tot = t.match(
    /(?:total (?:number of )?marks? for this (?:paper|component|exam\w*) (?:is|are|=)|maximum (?:raw )?mark(?: for this paper is)?s?\s*[:=]?|total for (?:this )?paper\s*(?:=|is|:)?)\s*\[?\s*(\d{2,3})\b/i
  );
  const board = /cambridge (igcse|international|o level)|ucles|cambridge university press/i.test(t)
    ? "cambridge"
    : /oxford\s?aqa|oxford international aqa/i.test(t)
    ? "oxfordaqa"
    : /edexcel|pearson/i.test(t)
    ? "edexcel"
    : null;
  return {
    board: board as "cambridge" | "edexcel" | "oxfordaqa" | null,
    codes: Object.entries(codes)
      .sort((a, b) => b[1] - a[1])
      .map((e) => e[0])
      .slice(0, 4),
    series: t.match(SERIES)?.[0] || null,
    total: tot ? +tot[1] : null
  };
}

/** The student's pages as labelled text: what the examiner model reads and cites. */
export function studentText(pages: StudentPage[]): string {
  const out: string[] = [];
  for (const p of pages) {
    out.push(`--- page ${p.n}${p.scan ? " (scan: printed text is labelled i as well)" : ""} ---`);
    const ls = [...p.lines].sort((a, b) => a.box[1] + a.box[3] - (b.box[1] + b.box[3]) || a.box[0] - b.box[0]);
    for (const l of ls) {
      const tag = l.kind === "text" ? "printed/typed" : l.kind === "drawing" ? "drawing" : "writing";
      out.push(`p${p.n}:${l.id} [${tag}] ${l.text || (l.kind === "drawing" ? "[drawing]" : "")}`.trimEnd());
    }
  }
  return out.join("\n");
}
