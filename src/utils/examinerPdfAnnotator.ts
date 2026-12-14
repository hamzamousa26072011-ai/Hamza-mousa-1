/**
 * ============================================================================
 * EXAM ANNOTATION ENGINE v6 (Path B: pdf-lib + @pdf-lib/fontkit + Gochi Hand)
 * ============================================================================
 * Faithful implementation of Exam-Annotation-Skill-v6:
 *  1. Multiply-blended highlighter bands OVER the page at full strength (opacity 1):
 *     - Light green #99E58B for credited/correct writing
 *     - Light red   #FFA6A6 for wrong/lost-mark writing
 *     Paper is tinted while handwriting & print stay crisp black; opaque images
 *     or scans can never hide a band. One band per written line, hugging the ink.
 *  2. BIG 22 pt handwritten `a/m` scores in Gochi Hand, tilted ~3°, green (#16A34A)
 *     when full marks and red (#DC2626) when marks lost — placed 7 pt beside the
 *     printed marks box `[n]`, vertically centered on the box's line, outside the
 *     answer area.
 *  3. Handwritten feedback cards on blank space only (zero-overlap registry) for
 *     lost-mark items: `[Q{id}] · -x mark(s)` tag, `Issue:` line, model answer
 *     inside a green box (#E9FBF0 fill, #2FBF71 border, #0B7A3E text), and `Tip:`.
 *  4. BIG 19 pt Page-1 Total Box at the top-right of page 1: `Total: a/b` ONLY.
 *  5. Strict Ban List: NO ticks, NO crosses, NO ovals/pills, NO underlines,
 *     NO margin codes, NO percentages/grades on the PDF, NO email.
 */

import { BlendMode, degrees, PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  clampMark,
  extractMarksBrackets,
  findHighlightRectsFromWords,
  findQuestionBracket,
  formatNum,
  hexToRgbTuple,
  locateAnchorY,
  locateQidY,
  MarksBracket,
  PdfPageLayout,
  PdfWordBox,
  placeFeedbackCardRect,
  placePageOneTotalBoxRect,
  placeScoreAnnotation,
  runV6QaAudit,
  toPdfRect,
  toPdfY,
  TopDownRect,
  V6_BASE_W,
  V6_BRAND,
  V6_SCORE_PT,
  V6_TOTAL_PT,
  V6AnnotationItem,
  V6QaSummary,
  V6ScoreReport,
  winSafeText,
} from "./examAnnotationV6Layout";

export type { PdfPageLayout, PdfWordBox, V6AnnotationItem, V6QaSummary };

export interface QuestionAnnotationItem {
  questionNumber: string;
  maxMarks: number;
  awardedMarks: number;
  status: "correct" | "partially_correct" | "incorrect";
  studentAnswer?: string;
  promptText?: string;
  issue?: string;
  requiredImprovement?: string;
  examinerWording?: string;
  tip?: string;
  marksLost?: number;
  page?: number;
  anchor?: string;
  hlText?: string;
  markPoints?: Array<{
    markCode: string;
    description: string;
    awarded: boolean;
    reason?: string;
  }>;
}

export interface ExaminerPdfOptions {
  subject?: string;
  examBoard?: string;
  paperCode?: string;
  paperName?: string;
  session?: string;
  totalAwarded?: number;
  totalMax?: number;
  percentage?: number; // Ignored on PDF per Exam Annotation Skill v6 (no % on paper)
  provisionalGrade?: string; // Ignored on PDF per Exam Annotation Skill v6 (no grade on paper)
  markingMethod?: string;
  studentName?: string;
  questions?: QuestionAnnotationItem[];
  items?: V6AnnotationItem[];
  originalPdfBytes?: Uint8Array | ArrayBuffer;
  originalImages?: string[]; // Base64 JPEG/PNG data URLs or raw base64
  pageLayouts?: PdfPageLayout[]; // Word bounding boxes extracted by pdfjs-dist
  scoreBox?: boolean;
  totalBoxRect?: [number, number, number, number];
}

export interface V6PdfResult {
  pdfBytes: Uint8Array;
  qa: V6QaSummary;
}

let cachedHandFontBytes: Uint8Array | null = null;

async function loadGochiHandFontBytes(): Promise<Uint8Array | null> {
  if (cachedHandFontBytes && cachedHandFontBytes.byteLength > 8000) {
    return cachedHandFontBytes;
  }

  // Browser path: fetch bundled /fonts/GochiHand-Regular.ttf
  if (typeof window !== "undefined" && typeof fetch === "function") {
    try {
      const res = await fetch("/fonts/GochiHand-Regular.ttf");
      if (res.ok) {
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength > 8000) {
          cachedHandFontBytes = buf;
          return buf;
        }
      }
    } catch {
      // fall through
    }
  }

  // Node.js path: read public/fonts/GochiHand-Regular.ttf dynamically so browser bundlers ignore fs
  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const fsModule = "node:fs/promises";
      const pathModule = "node:path";
      const fs = await import(/* @vite-ignore */ fsModule);
      const path = await import(/* @vite-ignore */ pathModule);
      const candidates = [
        path.join(process.cwd(), "public", "fonts", "GochiHand-Regular.ttf"),
        "/tmp/hand_font.ttf",
      ];
      for (const p of candidates) {
        try {
          const data = await fs.readFile(p);
          if (data && data.byteLength > 8000) {
            cachedHandFontBytes = new Uint8Array(data);
            return cachedHandFontBytes;
          }
        } catch {
          // try next
        }
      }
    } catch {
      // fall through
    }
  }

  return null;
}

function rgbHex(hex: string) {
  const [r, g, b] = hexToRgbTuple(hex);
  return rgb(r, g, b);
}

function measureWidth(font: PDFFont, text: string, size: number, isHandFont: boolean): number {
  const safe = isHandFont ? sanitizeHandText(text) : winSafeText(text);
  try {
    return font.widthOfTextAtSize(safe, size);
  } catch {
    return safe.length * size * 0.52;
  }
}

function sanitizeHandText(text: string): string {
  // Gochi Hand covers Latin-1 + common math/punctuation; normalize unsupported glyphs cleanly
  return String(text ?? "")
    .replace(/→/g, "->")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/≈/g, "~")
    .replace(/−/g, "-")
    .replace(/—/g, "-")
    .replace(/–/g, "-")
    .replace(/·/g, " - ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number, isHandFont: boolean): string[] {
  const safe = isHandFont ? sanitizeHandText(text) : winSafeText(text);
  if (!safe) return [""];
  const out: string[] = [];
  for (const para of safe.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let cur = "";
    for (const w of words) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (cur && measureWidth(font, candidate, size, isHandFont) > maxWidth) {
        out.push(cur);
        cur = w;
      } else {
        cur = candidate;
      }
    }
    if (cur) out.push(cur);
  }
  return out.length > 0 ? out : [""];
}

function normalizeItems(options: ExaminerPdfOptions): V6AnnotationItem[] {
  if (Array.isArray(options.items) && options.items.length > 0) {
    return options.items.map((it) => {
      if (it.awarded != null && it.max != null) {
        const clamped = clampMark(it.awarded, it.max);
        return { ...it, awarded: clamped.awarded, max: clamped.max };
      }
      return it;
    });
  }

  return (options.questions || []).map((q) => {
    const clamped = clampMark(q.awardedMarks, q.maxMarks);
    const lost = clamped.max - clamped.awarded;
    const isLost = lost > 1e-6;
    return {
      qid: String(q.questionNumber || "1").replace(/^Q/i, ""),
      page: q.page,
      awarded: clamped.awarded,
      max: clamped.max,
      anchor: q.anchor || q.promptText?.split(/\s+/).slice(0, 6).join(" "),
      hl_text: q.hlText || q.studentAnswer,
      issue: isLost ? q.issue || `Missed ${formatNum(lost)} mark scheme point(s).` : undefined,
      correction: isLost ? q.examinerWording || q.requiredImprovement : undefined,
      tip: isLost ? q.tip : undefined,
      questionText: q.promptText,
      studentAnswer: q.studentAnswer,
    };
  });
}

function drawRoundedRect(
  page: PDFPage,
  pageHeight: number,
  rect: TopDownRect,
  opts: {
    fillHex?: string;
    fillOpacity?: number;
    borderHex?: string;
    borderWidth?: number;
    blendMode?: BlendMode;
  }
) {
  const pdfR = toPdfRect(pageHeight, rect);
  if (pdfR.width <= 0.2 || pdfR.height <= 0.2) return;
  page.drawRectangle({
    x: pdfR.x,
    y: pdfR.y,
    width: pdfR.width,
    height: pdfR.height,
    color: opts.fillHex ? rgbHex(opts.fillHex) : undefined,
    opacity: opts.fillOpacity ?? 1,
    borderColor: opts.borderHex ? rgbHex(opts.borderHex) : undefined,
    borderWidth: opts.borderWidth ?? 0,
    blendMode: opts.blendMode,
  });
}

function drawHandScore(
  page: PDFPage,
  pageHeight: number,
  x: number,
  yMid: number,
  txt: string,
  size: number,
  colorHex: string,
  rotDeg: number,
  font: PDFFont,
  isHandFont: boolean
) {
  const safe = isHandFont ? sanitizeHandText(txt) : winSafeText(txt);
  // PDF bottom-up baseline Y corresponding to top-down visual center yMid
  const baselineTopDown = yMid + size * 0.28;
  page.drawText(safe, {
    x,
    y: toPdfY(pageHeight, baselineTopDown),
    size,
    font,
    color: rgbHex(colorHex),
    rotate: degrees(rotDeg),
  });
}

interface CardBlock {
  kind: "tag" | "text" | "answer";
  lines: string[];
  size: number;
  h: number;
  color: string;
}

function buildFeedbackCardLayout(
  font: PDFFont,
  isHandFont: boolean,
  cardWidth: number,
  scale: number,
  data: { tag: string; issue: string; correction: string; tip: string; isErr: boolean }
): { blocks: CardBlock[]; height: number } {
  const pad = 8.0 * scale;
  const inner = 5.5 * scale;
  const gap = 4.5 * scale;
  const lh = 1.35;
  const tagSz = 9.4 * scale;
  const bodySz = 8.6 * scale;
  const ansSz = 8.9 * scale;
  const wTxt = Math.max(80 * scale, cardWidth - 2 * pad);

  const blocks: CardBlock[] = [];
  let yCur = 0;

  blocks.push({
    kind: "tag",
    lines: [data.tag],
    size: tagSz,
    h: tagSz * lh,
    color: data.isErr ? V6_BRAND.cardErrTag : V6_BRAND.cardNoteTag,
  });
  yCur += tagSz * lh + gap;

  if (data.issue) {
    const lines = wrapText(font, `Issue: ${data.issue}`, bodySz, wTxt, isHandFont);
    const h = lines.length * bodySz * lh;
    blocks.push({
      kind: "text",
      lines,
      size: bodySz,
      h,
      color: data.isErr ? V6_BRAND.cardErrTag : V6_BRAND.ink,
    });
    yCur += h + gap;
  }

  if (data.correction) {
    const lines = wrapText(font, data.correction, ansSz, Math.max(60 * scale, wTxt - 2 * inner), isHandFont);
    const h = lines.length * ansSz * lh + 2 * inner;
    blocks.push({
      kind: "answer",
      lines,
      size: ansSz,
      h,
      color: V6_BRAND.ansBoxText,
    });
    yCur += h + gap;
  }

  if (data.tip) {
    const lines = wrapText(font, `Tip: ${data.tip}`, bodySz, wTxt, isHandFont);
    const h = lines.length * bodySz * lh;
    blocks.push({
      kind: "text",
      lines,
      size: bodySz,
      h,
      color: V6_BRAND.tipText,
    });
    yCur += h + gap;
  }

  const totalH = Math.max(24 * scale, yCur - gap + 2 * pad);
  return { blocks, height: totalH };
}

function drawFeedbackCard(
  page: PDFPage,
  pageHeight: number,
  rect: TopDownRect,
  blocks: CardBlock[],
  scale: number,
  isErr: boolean,
  font: PDFFont,
  isHandFont: boolean
) {
  const pad = 8.0 * scale;
  const inner = 5.5 * scale;
  const gap = 4.5 * scale;
  const lh = 1.35;
  const fill = isErr ? V6_BRAND.cardErrFill : V6_BRAND.cardNoteFill;
  const border = isErr ? V6_BRAND.cardErrBorder : V6_BRAND.cardNoteBorder;

  // Card background & border
  drawRoundedRect(page, pageHeight, rect, {
    fillHex: fill,
    fillOpacity: 0.97,
    borderHex: border,
    borderWidth: 0.9 * scale,
  });

  // Left accent bar in the border color
  drawRoundedRect(
    page,
    pageHeight,
    {
      x0: rect.x0 + 1.2 * scale,
      y0: rect.y0 + 2.2 * scale,
      x1: rect.x0 + 3.4 * scale,
      y1: rect.y1 - 2.2 * scale,
    },
    { fillHex: border, fillOpacity: 0.98 }
  );

  let yy = rect.y0 + pad;
  for (const blk of blocks) {
    if (blk.kind === "answer") {
      // Model answer inside a green box (#E9FBF0 fill, #2FBF71 border, #0B7A3E text)
      const boxRect: TopDownRect = {
        x0: rect.x0 + pad,
        y0: yy,
        x1: rect.x1 - pad,
        y1: yy + blk.h,
      };
      drawRoundedRect(page, pageHeight, boxRect, {
        fillHex: V6_BRAND.ansBoxFill,
        fillOpacity: 0.98,
        borderHex: V6_BRAND.ansBoxBorder,
        borderWidth: 0.9 * scale,
      });
      let ty = yy + inner + blk.size * 0.9;
      for (const ln of blk.lines) {
        page.drawText(isHandFont ? sanitizeHandText(ln) : winSafeText(ln), {
          x: rect.x0 + pad + inner,
          y: toPdfY(pageHeight, ty),
          size: blk.size,
          font,
          color: rgbHex(blk.color),
        });
        ty += blk.size * lh;
      }
    } else {
      let ty = yy + blk.size * 0.9;
      for (const ln of blk.lines) {
        page.drawText(isHandFont ? sanitizeHandText(ln) : winSafeText(ln), {
          x: rect.x0 + pad,
          y: toPdfY(pageHeight, ty),
          size: blk.size,
          font,
          color: rgbHex(blk.color),
        });
        ty += blk.size * lh;
      }
    }
    yy += blk.h + gap;
  }
}

/**
 * Generates an Exam-Annotation-Skill-v6 annotated PDF + self-QA audit summary.
 */
export async function generateExamAnnotationV6Pdf(options: ExaminerPdfOptions): Promise<V6PdfResult> {
  const items = normalizeItems(options);
  const paperName =
    options.paperName ||
    [options.examBoard, options.subject, options.paperCode].filter(Boolean).join(" · ") ||
    "Exam Paper";

  let doc: PDFDocument;
  let mode: "existing-pdf" | "images" | "clean-script" = "clean-script";

  if (options.originalPdfBytes && (options.originalPdfBytes as any).byteLength > 0) {
    try {
      doc = await PDFDocument.load(options.originalPdfBytes, { ignoreEncryption: true });
      if (doc.getPageCount() > 0) mode = "existing-pdf";
    } catch {
      doc = await PDFDocument.create();
    }
  } else {
    doc = await PDFDocument.create();
  }

  // If no original PDF was loaded but image pages were uploaded, embed each image as a full page
  if (mode === "clean-script" && Array.isArray(options.originalImages) && options.originalImages.length > 0) {
    let embeddedAny = false;
    for (const imgStr of options.originalImages) {
      try {
        const cleanB64 = String(imgStr || "").replace(/^data:[^;]+;base64,/, "").trim();
        if (!cleanB64) continue;
        const isPng = imgStr.includes("image/png") || cleanB64.startsWith("iVBORw0KGgo");
        const bytes = decodeBase64(cleanB64);
        const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        const scaleFit = Math.min(V6_BASE_W / embedded.width, 841.89 / embedded.height);
        const pw = embedded.width * scaleFit;
        const ph = embedded.height * scaleFit;
        const page = doc.addPage([pw, ph]);
        page.drawImage(embedded, { x: 0, y: 0, width: pw, height: ph });
        embeddedAny = true;
      } catch {
        // skip unreadable image
      }
    }
    if (embeddedAny) mode = "images";
  }

  // Register fontkit & embed Gochi Hand (handwritten font required by Exam Annotation Skill v6)
  doc.registerFontkit(fontkit);
  const printRegular = await doc.embedFont(StandardFonts.Helvetica);
  const printBold = await doc.embedFont(StandardFonts.HelveticaBold);

  let handFont: PDFFont = printBold;
  let usedHandwrittenFont = false;
  const handBytes = await loadGochiHandFontBytes();
  if (handBytes) {
    try {
      handFont = await doc.embedFont(handBytes);
      usedHandwrittenFont = true;
    } catch (fontErr) {
      console.warn("[Exam Annotation v6] Could not embed GochiHand-Regular.ttf:", fontErr);
    }
  }

  // Per-page synthetic layout metadata (used for clean-script OR combined with pdfjs-dist layouts)
  const pageWords: PdfWordBox[][] = [];
  const pageBrackets: MarksBracket[][] = [];
  const syntheticHighlights = new Map<number, TopDownRect[]>(); // item index -> highlight rects
  const syntheticBrackets = new Map<number, MarksBracket>(); // item index -> [n] box
  const syntheticItemPage = new Map<number, number>(); // item index -> 0-based page
  const syntheticZones = new Map<number, { qy: number; ay: number; nqy: number }>();

  // If clean-script mode (no original PDF or images), render crisp printed questions + `[n]` boxes + student answers
  // first, then run the exact v6 Multiply highlighter + 22 pt score + feedback card + 19 pt total overlay!
  if (mode === "clean-script") {
    const PW = 595.28;
    const PH = 841.89;
    let pageIdx = 0;
    let page = doc.addPage([PW, PH]);
    pageWords.push([]);
    pageBrackets.push([]);

    // Top-left title header (leaving top-right completely clear for the 19 pt Page-1 Total box!)
    const titleStr = winSafeText(paperName);
    page.drawText(titleStr, {
      x: 42,
      y: toPdfY(PH, 42),
      size: 13,
      font: printBold,
      color: rgbHex(V6_BRAND.ink),
    });
    pageWords[0].push({ x0: 42, y0: 28, x1: Math.min(370, 42 + measureWidth(printBold, titleStr, 13, false)), y1: 46, text: titleStr });

    const subStr = winSafeText("Marked Examination Script");
    page.drawText(subStr, {
      x: 42,
      y: toPdfY(PH, 58),
      size: 9.5,
      font: printRegular,
      color: rgbHex(V6_BRAND.tipText),
    });
    pageWords[0].push({ x0: 42, y0: 48, x1: 220, y1: 62, text: subStr });

    let curY = 88; // top-down Y

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const maxM = it.max ?? 0;
      const awM = it.awarded ?? 0;
      const hasCard = Boolean(it.issue || it.correction || it.tip);
      const ansText = winSafeText(it.studentAnswer || it.hl_text || "No answer written");
      const ansLines = wrapText(printRegular, ansText, 10, 405, false).slice(0, 6);
      const qStem = winSafeText(`Q${it.qid}. ${it.questionText || it.anchor || "Examination question"}`);
      const stemLines = wrapText(printBold, qStem, 10, 435, false).slice(0, 3);

      // Estimate vertical space needed (stem + answer lines + optional feedback card room)
      const estCardH = hasCard ? 92 : 0;
      const estBlockH = stemLines.length * 14 + ansLines.length * 15 + estCardH + 34;

      if (curY + estBlockH > PH - 44) {
        page = doc.addPage([PW, PH]);
        pageIdx++;
        pageWords.push([]);
        pageBrackets.push([]);
        curY = 44;
      }

      const qy = curY;

      // Print question stem
      for (const sl of stemLines) {
        page.drawText(sl, {
          x: 42,
          y: toPdfY(PH, curY + 10),
          size: 10,
          font: printBold,
          color: rgbHex(V6_BRAND.ink),
        });
        const sw = measureWidth(printBold, sl, 10, false);
        pageWords[pageIdx].push({ x0: 42, y0: curY, x1: 42 + sw, y1: curY + 13, text: sl });
        curY += 14;
      }

      curY += 6;
      const itemHlRects: TopDownRect[] = [];

      // Print student's answer lines (to be Multiply-highlighted right over!)
      for (const al of ansLines) {
        const awWidth = measureWidth(printRegular, al, 10, false);
        page.drawText(al, {
          x: 54,
          y: toPdfY(PH, curY + 10),
          size: 10,
          font: printRegular,
          color: rgb(0.08, 0.08, 0.1),
        });
        // Hugging ink rect: 1.8 pt left, 2.8 pt right, 0.9 pt top, 1.1 pt bottom
        itemHlRects.push({
          x0: 54 - 1.8,
          y0: curY - 0.9,
          x1: Math.min(485, 54 + awWidth + 2.8),
          y1: curY + 12.1,
        });
        curY += 15;
      }

      // Print official marks bracket `[n]` at the bottom-right of the question (x = 492)
      // leaving clean room 7 pt to its right (x = 516..570) for the BIG 22 pt handwritten `a/m` score!
      if (it.max != null && maxM > 0) {
        const brTxt = `[${formatNum(maxM)}]`;
        const brW = measureWidth(printBold, brTxt, 10, false);
        const brX = 490;
        const brYTop = Math.max(qy, curY - 14);
        page.drawText(brTxt, {
          x: brX,
          y: toPdfY(PH, brYTop + 10),
          size: 10,
          font: printBold,
          color: rgbHex(V6_BRAND.ink),
        });
        const brBox: MarksBracket = {
          x0: brX,
          y0: brYTop,
          x1: brX + brW,
          y1: brYTop + 12,
          marks: Math.round(maxM),
          pageIndex: pageIdx,
        };
        pageWords[pageIdx].push({ ...brBox, text: brTxt });
        pageBrackets[pageIdx].push(brBox);
        syntheticBrackets.set(idx, brBox);
      }

      const ay = curY;
      // Reserve clean blank room for the feedback card below the answer if marks were lost
      const cardReserve = hasCard ? Math.max(82, (it.issue ? 24 : 0) + (it.correction ? 36 : 0) + (it.tip ? 22 : 0) + 34) : 14;
      curY += cardReserve;

      syntheticItemPage.set(idx, pageIdx);
      syntheticHighlights.set(idx, itemHlRects);
      syntheticZones.set(idx, { qy, ay, nqy: curY });
    }
  } else {
    // Existing PDF or image pages: load extracted pdfjs-dist word layouts when supplied
    const layoutMap = new Map<number, PdfPageLayout>();
    for (const pl of options.pageLayouts || []) {
      layoutMap.set(pl.pageNumber - 1, pl);
    }
    for (let p = 0; p < doc.getPageCount(); p++) {
      const words = layoutMap.get(p)?.words || [];
      pageWords.push(words);
      pageBrackets.push(extractMarksBrackets(words, p));
    }
  }

  const nPages = doc.getPageCount();
  const placedByPage: TopDownRect[][] = Array.from({ length: nPages }, () => []);
  const hlByPage: TopDownRect[][] = Array.from({ length: nPages }, () => []);
  const scoreReports: V6ScoreReport[] = [];

  // Resolve each item's page & vertical zone
  interface EnrichedItem {
    item: V6AnnotationItem;
    idx: number;
    pageIdx: number;
    scale: number;
    qy: number;
    ay: number;
    nqy: number;
    hlRects: TopDownRect[];
  }

  const enriched: EnrichedItem[] = [];
  let totAw = 0;
  let totMax = 0;
  let hasAnyScored = false;

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const rawPageIdx = syntheticItemPage.has(idx)
      ? syntheticItemPage.get(idx)!
      : Math.max(0, Math.min(nPages - 1, (it.page ? it.page - 1 : 0)));
    const page = doc.getPage(rawPageIdx);
    const { width: pw, height: ph } = page.getSize();
    const s = pw / V6_BASE_W;
    const words = pageWords[rawPageIdx] || [];

    let qy: number;
    let ay: number;
    let nqy: number;

    if (syntheticZones.has(idx)) {
      const z = syntheticZones.get(idx)!;
      qy = z.qy;
      ay = z.ay;
      nqy = z.nqy;
    } else {
      const located =
        it.q_y ??
        locateAnchorY(words, it.anchor) ??
        locateQidY(words, it.qid, pw, 24 * s) ??
        Math.min(ph - 120 * s, 90 * s + (idx % 5) * 135 * s);
      qy = located;
      nqy = it.next_q_y ?? Math.min(ph - 28 * s, qy + 125 * s);
      ay = it.ans_end_y ?? Math.min(nqy - 12 * s, qy + 52 * s);
    }

    if (it.awarded != null && it.max != null) {
      const clamped = clampMark(it.awarded, it.max);
      totAw += clamped.awarded;
      totMax += clamped.max;
      hasAnyScored = true;
    }

    enriched.push({ item: it, idx, pageIdx: rawPageIdx, scale: s, qy, ay, nqy, hlRects: [] });
  }

  // Refine nqy on existing PDFs when multiple questions share a page
  if (mode !== "clean-script") {
    for (let p = 0; p < nPages; p++) {
      const onPage = enriched.filter((e) => e.pageIdx === p).sort((a, b) => a.qy - b.qy);
      const { height: ph } = doc.getPage(p).getSize();
      for (let i = 0; i < onPage.length; i++) {
        if (onPage[i].item.next_q_y == null && i + 1 < onPage.length) {
          onPage[i].nqy = Math.max(onPage[i].qy + 24, onPage[i + 1].qy - 6);
          onPage[i].ay = Math.min(onPage[i].ay, onPage[i].nqy - 8);
        } else if (onPage[i].item.next_q_y == null) {
          onPage[i].nqy = Math.min(ph - 24, Math.max(onPage[i].qy + 80, ph - 36));
        }
      }
    }
  }

  // =========================================================================
  // LAYER 1: MULTIPLY-BLENDED HIGHLIGHTER BANDS (OVER THE PAGE, OPACITY 1.0)
  // =========================================================================
  for (const en of enriched) {
    const it = en.item;
    const page = doc.getPage(en.pageIdx);
    const { width: pw, height: ph } = page.getSize();
    const isFull =
      it.awarded != null && it.max != null
        ? it.awarded >= it.max - 1e-6
        : it.status === "correct" || it.status === "note";
    const hlColorHex = isFull ? V6_BRAND.hlGreen : V6_BRAND.hlRed;

    let rects: TopDownRect[] = [];
    if (syntheticHighlights.has(en.idx)) {
      rects = syntheticHighlights.get(en.idx)!;
    } else {
      rects = findHighlightRectsFromWords({
        words: pageWords[en.pageIdx] || [],
        hlText: it.hl_text,
        explicitHl: it.hl,
        zoneTop: en.qy,
        zoneBottom: en.nqy,
        brackets: pageBrackets[en.pageIdx] || [],
        pageWidth: pw,
        scale: en.scale,
      });
    }

    for (const r of rects) {
      drawRoundedRect(page, ph, r, {
        fillHex: hlColorHex,
        fillOpacity: V6_BRAND.hlOpacity,
        blendMode: BlendMode.Multiply,
      });
      hlByPage[en.pageIdx].push(r);
    }
    en.hlRects = rects;
  }

  // =========================================================================
  // LAYER 2: BIG 22 PT HANDWRITTEN `a/m` SCORES BESIDE `[n]` MARKS BOXES
  // =========================================================================
  for (const en of enriched) {
    const it = en.item;
    if (it.show_score === false || it.awarded == null || it.max == null) continue;

    const clamped = clampMark(it.awarded, it.max);
    const txt = `${formatNum(clamped.awarded)}/${formatNum(clamped.max)}`;
    const isFull = clamped.awarded >= clamped.max - 1e-6;
    const colorHex = isFull ? V6_BRAND.scoreGreen : V6_BRAND.scoreRed;
    // Slight handwritten pen tilt: +3° green, -2.5° red in PDF bottom-up coordinates
    const rotDeg = isFull ? 3.0 : -2.5;

    let targetPageIdx = en.pageIdx;
    let bracket: TopDownRect | null = null;

    if (it.bracket_box) {
      const [x0, y0, x1, y1] = it.bracket_box;
      bracket = { x0, y0, x1, y1 };
    } else if (syntheticBrackets.has(en.idx)) {
      bracket = syntheticBrackets.get(en.idx)!;
    } else {
      const nextBrackets = targetPageIdx + 1 < nPages ? pageBrackets[targetPageIdx + 1] : [];
      const nextPh = targetPageIdx + 1 < nPages ? doc.getPage(targetPageIdx + 1).getSize().height : 842;
      const found = findQuestionBracket(
        pageBrackets[targetPageIdx] || [],
        clamped.max,
        en.qy,
        en.nqy,
        nextBrackets,
        nextPh
      );
      if (found) {
        bracket = found;
        targetPageIdx = found.pageIndex;
      }
    }

    const page = doc.getPage(targetPageIdx);
    const { width: pw, height: ph } = page.getSize();
    const s = pw / V6_BASE_W;
    const size = (it.score_pt ?? V6_SCORE_PT) * s;
    const tw = measureWidth(handFont, txt, size, usedHandwrittenFont);

    const stemBoxes: TopDownRect[] = (it.stem_boxes || []).map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 }));

    const placement = placeScoreAnnotation({
      qid: it.qid,
      pageIndex: targetPageIdx,
      txt,
      color: colorHex,
      size,
      textWidth: tw,
      pageWidth: pw,
      pageHeight: ph,
      scale: s,
      zoneTop: en.qy,
      zoneBottom: en.nqy,
      bracket,
      stemBoxes,
      placedRects: placedByPage[targetPageIdx],
      hlRects: hlByPage[targetPageIdx],
      printedWords: pageWords[targetPageIdx] || [],
      manualPos: it.score_pos,
    });

    drawHandScore(page, ph, placement.x, placement.yMid, txt, size, colorHex, rotDeg, handFont, usedHandwrittenFont);
    placedByPage[targetPageIdx].push(placement.bbox);
    scoreReports.push(placement.report);
  }

  // =========================================================================
  // LAYER 3: HANDWRITTEN FEEDBACK CARDS (LOST-MARK ITEMS ONLY, BLANK SPACE ONLY)
  // =========================================================================
  const overflowCards: Array<{ item: V6AnnotationItem; tag: string; isErr: boolean }> = [];

  for (const en of enriched) {
    const it = en.item;
    const iss = String(it.issue || "").trim();
    const cor = String(it.correction || "").trim();
    const tip = String(it.tip || "").trim();
    if (!iss && !cor && !tip) continue;

    const lost = it.awarded != null && it.max != null ? Math.max(0, it.max - it.awarded) : 0;
    const isErr = Boolean(iss) || (lost > 1e-6 && Boolean(cor));
    const unit = Math.abs(lost - 1) < 1e-6 ? "mark" : "marks";
    const tag = isErr && lost > 1e-6 ? `[Q${it.qid}] - -${formatNum(lost)} ${unit}` : `[Q${it.qid}]`;

    const page = doc.getPage(en.pageIdx);
    const { width: pw, height: ph } = page.getSize();
    const s = pw / V6_BASE_W;
    const maxW = Math.max(200 * s, pw - 96 * s);
    const cw = it.card_rect?.[2] ?? Math.min(maxW, maxW * 0.72);
    const layout = buildFeedbackCardLayout(handFont, usedHandwrittenFont, cw, s, {
      tag,
      issue: iss,
      correction: cor,
      tip,
      isErr,
    });

    let chosen: TopDownRect | null = null;
    if (it.card_rect) {
      const [ox, oy] = it.card_rect;
      chosen = { x0: ox, y0: oy, x1: ox + cw, y1: oy + layout.height };
    } else {
      chosen = placeFeedbackCardRect({
        cardWidth: cw,
        cardHeight: layout.height,
        anchorY: en.ay + 6 * s,
        zoneTop: en.qy,
        zoneBottom: en.nqy,
        pageWidth: pw,
        pageHeight: ph,
        scale: s,
        placedRects: placedByPage[en.pageIdx],
        hlRects: hlByPage[en.pageIdx],
        printedWords: pageWords[en.pageIdx] || [],
      });
    }

    if (chosen) {
      drawFeedbackCard(page, ph, chosen, layout.blocks, s, isErr, handFont, usedHandwrittenFont);
      placedByPage[en.pageIdx].push(chosen);
    } else {
      // Never overlap printed text or student writing on crowded scans: collect onto a clean notes sheet
      overflowCards.push({ item: it, tag, isErr });
    }
  }

  // Render any cards that couldn't fit on crowded scanned pages onto a clean blank feedback page (zero collisions!)
  if (overflowCards.length > 0) {
    let notesPage = doc.addPage([595.28, 841.89]);
    let notesPageIdx = doc.getPageCount() - 1;
    placedByPage.push([]);
    hlByPage.push([]);
    let curY = 42;
    const cw = 490;

    for (const oc of overflowCards) {
      const layout = buildFeedbackCardLayout(handFont, usedHandwrittenFont, cw, 1.0, {
        tag: oc.tag,
        issue: String(oc.item.issue || "").trim(),
        correction: String(oc.item.correction || "").trim(),
        tip: String(oc.item.tip || "").trim(),
        isErr: oc.isErr,
      });

      if (curY + layout.height > 800) {
        notesPage = doc.addPage([595.28, 841.89]);
        notesPageIdx = doc.getPageCount() - 1;
        placedByPage.push([]);
        hlByPage.push([]);
        curY = 42;
      }

      const rect: TopDownRect = { x0: 48, y0: curY, x1: 48 + cw, y1: curY + layout.height };
      drawFeedbackCard(notesPage, 841.89, rect, layout.blocks, 1.0, oc.isErr, handFont, usedHandwrittenFont);
      placedByPage[notesPageIdx].push(rect);
      curY += layout.height + 14;
    }
  }

  // =========================================================================
  // LAYER 4: BIG 19 PT PAGE-1 TOTAL BOX (TOP-RIGHT OF PAGE 1 — TOTAL ONLY!)
  // =========================================================================
  const finalTotAw = hasAnyScored ? totAw : Number(options.totalAwarded || 0);
  const finalTotMax = hasAnyScored ? totMax : Number(options.totalMax || 0);

  if (options.scoreBox !== false && finalTotMax > 0 && nPages > 0) {
    const page0 = doc.getPage(0);
    const { width: pw0, height: ph0 } = page0.getSize();
    const s0 = pw0 / V6_BASE_W;
    const f1 = V6_TOTAL_PT * s0;
    const totTxt = `Total:  ${formatNum(finalTotAw)}/${formatNum(finalTotMax)}`;
    const tw0 = measureWidth(handFont, totTxt, f1, usedHandwrittenFont);
    const bw = Math.min(tw0 + 22 * s0, pw0 - 16 * s0);
    const bh = f1 * 1.83;

    const totRect = placePageOneTotalBoxRect({
      boxWidth: bw,
      boxHeight: bh,
      pageWidth: pw0,
      pageHeight: ph0,
      scale: s0,
      placedRects: placedByPage[0],
      hlRects: hlByPage[0],
      printedWords: pageWords[0] || [],
      manualRect: options.totalBoxRect,
    });

    drawRoundedRect(page0, ph0, totRect, {
      fillHex: V6_BRAND.totFill,
      fillOpacity: 0.97,
      borderHex: V6_BRAND.totBorder,
      borderWidth: 1.2 * s0,
    });

    const textX = totRect.x0 + (totRect.x1 - totRect.x0 - tw0) / 2;
    const textBaselineTopDown = totRect.y0 + bh / 2 + f1 * 0.32;
    page0.drawText(usedHandwrittenFont ? sanitizeHandText(totTxt) : winSafeText(totTxt), {
      x: textX,
      y: toPdfY(ph0, textBaselineTopDown),
      size: f1,
      font: handFont,
      color: rgbHex(V6_BRAND.ink),
    });

    placedByPage[0].push(totRect);
  }

  // =========================================================================
  // SELF-VERIFYING QA AUDIT (Exam Annotation Skill v6 §7)
  // =========================================================================
  const qa = runV6QaAudit({
    placedByPage,
    hlByPage,
    scoreReports,
    totalAwarded: finalTotAw,
    totalMax: finalTotMax,
    usedHandwrittenFont,
  });

  doc.setTitle(`${paperName} — Marked paper`);
  doc.setSubject("Marked exam paper");

  const pdfBytes = await doc.save();
  return { pdfBytes, qa };
}

/** Backwards-compatible wrapper returning raw Uint8Array PDF bytes. */
export async function generateAnnotatedExamPdf(options: ExaminerPdfOptions): Promise<Uint8Array> {
  const { pdfBytes } = await generateExamAnnotationV6Pdf(options);
  return pdfBytes;
}

function decodeBase64(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** Triggers a download of the annotated PDF directly in the browser. */
export function downloadPdfBlob(pdfBytes: Uint8Array, fileName = "Exam_ANNOTATED.pdf") {
  if (typeof window === "undefined") return;
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
