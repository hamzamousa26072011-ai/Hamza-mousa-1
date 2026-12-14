import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  V6_BRAND,
  V6_SCORE_GAP,
  V6_SCORE_PT,
  V6_TOTAL_PT,
  buildV6ChatReport,
  clampMark,
  extractMarksBrackets,
  findQuestionBracket,
  overlaps,
  parseQid,
  placeFeedbackCardRect,
  placePageOneTotalBoxRect,
  placeScoreAnnotation,
  type PdfPageLayout,
  type PdfWordBox,
} from "./examAnnotationV6Layout";
import { generateExamAnnotationV6Pdf } from "./examinerPdfAnnotator";
import {
  extractJsonFromText,
  hasNvidiaImages,
  normalizeNvidiaMessages,
  resolveNvidiaApiKey,
  selectNvidiaModels,
} from "../../api/_lib/nvidia";

test("clampMark enforces mark-scheme-is-law bounds (0 <= awarded <= max)", () => {
  assert.deepEqual(clampMark(5, 3), { awarded: 3, max: 3 });
  assert.deepEqual(clampMark(-2, 4), { awarded: 0, max: 4 });
  assert.deepEqual(clampMark(1.5, 2), { awarded: 1.5, max: 2 });
  assert.deepEqual(clampMark(Number.NaN, -5), { awarded: 0, max: 0 });
});

test("parseQid extracts ordered tokens for standard exam numbering", () => {
  assert.deepEqual(parseQid("3(b)(ii)"), ["3", "B", "II"]);
  assert.deepEqual(parseQid("Q2a"), ["2", "A"]);
  assert.deepEqual(parseQid("12"), ["12"]);
});

test("extractMarksBrackets detects single-token [n] and split [ n ] marks boxes", () => {
  const words: PdfWordBox[] = [
    { x0: 42, y0: 120, x1: 60, y1: 132, text: "1(a)" },
    { x0: 70, y0: 120, x1: 240, y1: 132, text: "Define mitosis." },
    { x0: 500, y0: 120, x1: 520, y1: 132, text: "[2]" },
    { x0: 42, y0: 260, x1: 60, y1: 272, text: "1(b)" },
    { x0: 495, y0: 260, x1: 500, y1: 272, text: "[" },
    { x0: 502, y0: 260, x1: 510, y1: 272, text: "3" },
    { x0: 512, y0: 260, x1: 517, y1: 272, text: "]" },
  ];

  const brackets = extractMarksBrackets(words, 0);
  assert.equal(brackets.length, 2);
  assert.equal(brackets[0].marks, 2);
  assert.equal(brackets[1].marks, 3);

  const matched = findQuestionBracket(brackets, 3, 250, 320);
  assert.ok(matched);
  assert.equal(matched.marks, 3);
});

test("placeScoreAnnotation places 22 pt score 7 pt beside [n], vertically centered, outside answer area", () => {
  const bracket = { x0: 492, y0: 140, x1: 512, y1: 154 };
  const hlRect = { x0: 72, y0: 170, x1: 410, y1: 186 };

  const res = placeScoreAnnotation({
    qid: "1(a)",
    pageIndex: 0,
    txt: "2/2",
    color: V6_BRAND.scoreGreen,
    size: V6_SCORE_PT,
    textWidth: 32,
    pageWidth: 595,
    pageHeight: 842,
    scale: 1,
    zoneTop: 120,
    zoneBottom: 230,
    bracket,
    stemBoxes: [],
    placedRects: [],
    hlRects: [hlRect],
    printedWords: [{ ...bracket, text: "[2]" }],
  });

  assert.equal(res.report.mode, "bracket");
  assert.equal(res.report.side, "right");
  assert.equal(res.report.outside_answer, true);
  assert.equal(res.report.line_ok, true);
  assert.ok(res.report.gap !== null && Math.abs(res.report.gap - V6_SCORE_GAP) <= 2);
  assert.ok(res.report.dy !== null && res.report.dy <= 3);
  assert.equal(overlaps(res.bbox, hlRect), false);
});

test("placeScoreAnnotation flips to left of [n] when right edge leaves the page", () => {
  const edgeBracket = { x0: 562, y0: 140, x1: 582, y1: 154 };

  const res = placeScoreAnnotation({
    qid: "2(a)",
    pageIndex: 0,
    txt: "1/3",
    color: V6_BRAND.scoreRed,
    size: V6_SCORE_PT,
    textWidth: 34,
    pageWidth: 595,
    pageHeight: 842,
    scale: 1,
    zoneTop: 120,
    zoneBottom: 220,
    bracket: edgeBracket,
    stemBoxes: [],
    placedRects: [],
    hlRects: [],
    printedWords: [{ ...edgeBracket, text: "[3]" }],
  });

  assert.equal(res.report.mode, "bracket");
  assert.equal(res.report.side, "left");
  assert.ok(res.bbox.x1 <= edgeBracket.x0);
});

test("placeFeedbackCardRect and placePageOneTotalBoxRect respect blank space and avoid collisions", () => {
  const printedWords: PdfWordBox[] = [
    { x0: 42, y0: 40, x1: 280, y1: 58, text: "IGCSE Biology Paper 4" },
    { x0: 42, y0: 120, x1: 420, y1: 136, text: "1(a) Describe active transport." },
  ];
  const hlRects = [{ x0: 54, y0: 146, x1: 380, y1: 164 }];

  const cardRect = placeFeedbackCardRect({
    cardWidth: 300,
    cardHeight: 74,
    anchorY: 166,
    zoneTop: 120,
    zoneBottom: 320,
    pageWidth: 595,
    pageHeight: 842,
    scale: 1,
    placedRects: [],
    hlRects,
    printedWords,
  });
  assert.ok(cardRect, "should find blank space below the student's answer");
  assert.equal(overlaps(cardRect, hlRects[0]), false);

  const totalRect = placePageOneTotalBoxRect({
    boxWidth: 140,
    boxHeight: 36,
    pageWidth: 595,
    pageHeight: 842,
    scale: 1,
    placedRects: [cardRect],
    hlRects,
    printedWords,
  });
  assert.ok(totalRect.x1 <= 595 && totalRect.x0 > 350, "total box should sit in top-right");
  assert.ok(totalRect.y0 < 200, "total box should sit in page-1 header");
  assert.equal(overlaps(totalRect, printedWords[0]), false);
});

test("buildV6ChatReport outputs v6 §7.3 total-only format with no percentage or letter grade", () => {
  const report = buildV6ChatReport("Biology Paper 4", [
    { qid: "1(a)", awarded: 2, max: 2, status: "correct" },
    {
      qid: "1(b)",
      awarded: 1,
      max: 3,
      status: "wrong",
      issue: "Missed ATP energy requirement and concentration gradient direction",
      correction: "Active transport moves ions against a concentration gradient using energy from respiration (ATP).",
    },
  ]);

  assert.match(report, /Biology Paper 4 marked · Total: 3\/5/);
  assert.match(report, /1\(b\) 1\/3 — Missed ATP energy requirement/);
  assert.doesNotMatch(report, /%/, "must never include percentage");
  assert.doesNotMatch(report, /\bGrade\b/i, "must never include letter grade");
  assert.doesNotMatch(report, /1\(a\)/, "full-mark questions should not appear in lost-mark list");
});

test("generateExamAnnotationV6Pdf produces a valid PASS PDF for a clean script with Gochi Hand font", async () => {
  const { pdfBytes, qa } = await generateExamAnnotationV6Pdf({
    subject: "Physics",
    paperName: "Physics_Paper_2",
    questions: [
      {
        questionNumber: "1(a)",
        promptText: "State Hooke's law.",
        studentAnswer: "Extension is directly proportional to load up to the limit of proportionality.",
        awardedMarks: 2,
        maxMarks: 2,
        status: "correct",
      },
      {
        questionNumber: "1(b)",
        promptText: "Calculate the spring constant when F = 12 N and x = 0.04 m.",
        studentAnswer: "k = 12 * 0.04 = 0.48 N/m",
        awardedMarks: 0,
        maxMarks: 2,
        status: "incorrect",
        issue: "Multiplied instead of dividing force by extension.",
        examinerWording: "k = F / x = 12 / 0.04 = 300 N/m",
        tip: "Check the unit N/m — dividing N by m confirms F / x.",
      },
    ],
  });

  const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
  assert.equal(header, "%PDF-");
  assert.equal(qa.used_handwritten_font, true);
  assert.equal(qa.score_pt, V6_SCORE_PT);
  assert.equal(qa.total_pt, V6_TOTAL_PT);
  assert.equal(qa.total_awarded, 2);
  assert.equal(qa.total_max, 4);
  assert.equal(qa.collisions, 0);
  assert.equal(qa.qa, "PASS");
});

test("generateExamAnnotationV6Pdf annotates an existing PDF with [n] marks brackets and passes QA", async () => {
  const srcDoc = await PDFDocument.create();
  const page = srcDoc.addPage([595, 842]);
  const font = await srcDoc.embedFont(StandardFonts.Helvetica);

  page.drawText("Chemistry Practice Paper", { x: 42, y: 800, size: 14, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("1(a) Define an isotope.", { x: 42, y: 720, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("[2]", { x: 500, y: 720, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("Atoms with same protons different neutrons", { x: 56, y: 694, size: 11, font, color: rgb(0.1, 0.2, 0.5) });

  page.drawText("1(b) State the relative charge of a neutron.", { x: 42, y: 600, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("[1]", { x: 500, y: 600, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("Negative one (-1)", { x: 56, y: 574, size: 11, font, color: rgb(0.1, 0.2, 0.5) });

  const originalPdfBytes = await srcDoc.save();
  const pageLayouts: PdfPageLayout[] = [
    {
      pageNumber: 1,
      width: 595,
      height: 842,
      words: [
        { x0: 42, y0: 30, x1: 210, y1: 46, text: "Chemistry Practice Paper" },
        { x0: 42, y0: 112, x1: 68, y1: 124, text: "1(a)" },
        { x0: 74, y0: 112, x1: 185, y1: 124, text: "Define an isotope." },
        { x0: 500, y0: 112, x1: 518, y1: 124, text: "[2]" },
        { x0: 56, y0: 138, x1: 100, y1: 150, text: "Atoms" },
        { x0: 104, y0: 138, x1: 130, y1: 150, text: "with" },
        { x0: 134, y0: 138, x1: 165, y1: 150, text: "same" },
        { x0: 169, y0: 138, x1: 215, y1: 150, text: "protons" },
        { x0: 219, y0: 138, x1: 268, y1: 150, text: "different" },
        { x0: 272, y0: 138, x1: 325, y1: 150, text: "neutrons" },
        { x0: 42, y0: 232, x1: 68, y1: 244, text: "1(b)" },
        { x0: 74, y0: 232, x1: 280, y1: 244, text: "State the relative charge of a neutron." },
        { x0: 500, y0: 232, x1: 518, y1: 244, text: "[1]" },
        { x0: 56, y0: 258, x1: 112, y1: 270, text: "Negative" },
        { x0: 116, y0: 258, x1: 145, y1: 270, text: "one" },
        { x0: 149, y0: 258, x1: 175, y1: 270, text: "(-1)" },
      ],
    },
  ];

  const { pdfBytes, qa } = await generateExamAnnotationV6Pdf({
    subject: "Chemistry",
    paperName: "Chem_Quiz",
    originalPdfBytes,
    pageLayouts,
    items: [
      {
        qid: "1(a)",
        page: 1,
        awarded: 2,
        max: 2,
        status: "correct",
        anchor: "Define an isotope",
        hl_text: "Atoms with same protons different neutrons",
      },
      {
        qid: "1(b)",
        page: 1,
        awarded: 0,
        max: 1,
        status: "wrong",
        anchor: "relative charge of a neutron",
        hl_text: "Negative one (-1)",
        issue: "Confused neutron with electron.",
        correction: "0 (neutral / no charge)",
        tip: "Neutron = neutral (0); electron = -1; proton = +1.",
      },
    ],
  });

  const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
  assert.equal(header, "%PDF-");
  assert.equal(qa.used_handwritten_font, true);
  assert.equal(qa.total_awarded, 2);
  assert.equal(qa.total_max, 3);
  assert.equal(qa.collisions, 0);
  assert.equal(qa.scores_total, 2);
  assert.equal(qa.scores_on_bracket, "2/2");
  assert.equal(qa.scores_outside_answer, "2/2");
  assert.equal(qa.qa, "PASS");
});

test("NVIDIA NIM client helpers resolve secret, parse JSON, and format multimodal messages", () => {
  const prev = process.env.nvidea;
  try {
    process.env.nvidea = "nvapi-test-secret-value-123456";
    assert.equal(resolveNvidiaApiKey(), "nvapi-test-secret-value-123456");
    assert.equal(resolveNvidiaApiKey("placeholder"), "nvapi-test-secret-value-123456");
  } finally {
    if (prev === undefined) delete process.env.nvidea;
    else process.env.nvidea = prev;
  }

  assert.deepEqual(extractJsonFromText('```json\n{"total": 8, "ok": true}\n```'), {
    total: 8,
    ok: true,
  });

  const msgs = [
    { role: "user", content: [{ text: "Grade this" }, { image: "iVBORw0KGgoAAAANSUhEUg==", mimeType: "image/png" }] },
  ];
  assert.equal(hasNvidiaImages(msgs), true);
  const norm = normalizeNvidiaMessages("You are an examiner.", msgs);
  assert.equal(norm[0].role, "system");
  assert.equal(norm[1].content[1].type, "image_url");
  assert.ok(norm[1].content[1].image_url.url.startsWith("data:image/png;base64,"));

  const visionModels = selectNvidiaModels(true);
  assert.ok(visionModels[0].includes("vision") || visionModels[0].includes("vl"));
});
