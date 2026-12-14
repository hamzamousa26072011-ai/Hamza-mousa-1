// Writes the static logo files in public/ from the shapes in src/lib/logoPaths.ts.
// Run with: node --import tsx scripts/make-logo.ts
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { COVER_LEFT, COVER_RIGHT, LOGO_COLORS, ORBIT, PAGE_LEFT, PAGE_RIGHT, STAR } from "../src/lib/logoPaths";

type Mode = keyof typeof LOGO_COLORS;
const out = (name: string) => path.join(process.cwd(), "public", name);

/** The mark's shapes, drawn over a given background colour. */
function mark(mode: Mode, gap: string) {
  const c = LOGO_COLORS[mode];
  const edge = mode === "light" ? c.cover : c.page;
  return [
    `<path d="${COVER_LEFT}" fill="${c.cover}"/>`,
    `<path d="${COVER_RIGHT}" fill="${c.cover}"/>`,
    `<path d="${PAGE_LEFT}" fill="${c.page}" stroke="${edge}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="${PAGE_RIGHT}" fill="${c.page}" stroke="${edge}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="${ORBIT}" fill="${c.orbit}" stroke="${gap}" stroke-width="10" stroke-linejoin="round" paint-order="stroke"/>`,
    `<path d="${STAR}" fill="${c.orbit}"/>`,
  ].join("");
}

/** Square app icon: the mark on a rounded tile. */
function emblem(mode: Mode) {
  const c = LOGO_COLORS[mode];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${c.bg}"/><g transform="translate(-20 3) scale(1.05)">${mark(mode, c.bg)}</g></svg>`;
}

/** Mark above the name, as in the supplied logo. */
function lockup(mode: Mode, w: number, h: number) {
  const c = LOGO_COLORS[mode];
  const ink = mode === "light" ? "#2b1c12" : "#efe5d5";
  const blue = mode === "light" ? "#1f5f9e" : c.orbit;
  const s = (h * 0.62) / 512;
  const x = w / 2 - 256 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${c.bg}"/>
<g transform="translate(${x} ${h * 0.02}) scale(${s})">${mark(mode, c.bg)}</g>
<text xml:space="preserve" x="${w / 2}" y="${h * 0.86}" text-anchor="middle" font-family="Outfit, 'Segoe UI', Arial, sans-serif" font-weight="600" font-size="${h * 0.15}"><tspan fill="${ink}">Engez </tspan><tspan fill="${blue}">Nafsak</tspan></text></svg>`;
}

async function main() {
  fs.writeFileSync(out("engez_brand_emblem.svg"), emblem("light"));
  fs.writeFileSync(out("engez_brand_emblem_dark.svg"), emblem("dark"));
  fs.writeFileSync(out("engez_brand_logo.svg"), lockup("light", 1024, 1024));
  fs.writeFileSync(out("engez_brand_logo_dark.svg"), lockup("dark", 1024, 1024));
  await sharp(Buffer.from(emblem("dark"))).resize(180, 180).png().toFile(out("apple-touch-icon.png"));
  await sharp(Buffer.from(emblem("dark"))).resize(512, 512).png().toFile(out("engez_brand_emblem_dark.png"));
  await sharp(Buffer.from(emblem("light"))).resize(512, 512).png().toFile(out("engez_brand_emblem.png"));
  await sharp(Buffer.from(lockup("dark", 1200, 630))).png().toFile(out("og-image.png"));
  console.log("logo files written");
}

main();
