// Shapes of the Engez Nafsak mark (open book, orbit, star) on a 512 grid.
// Shared by the React logo and the script that writes the static icon files.

export const LOGO_VIEWBOX = "0 0 512 512";

/** Brown covers behind the pages. */
export const COVER_LEFT =
  "M250 352C212 326 158 318 92 324V214H114V302C166 298 214 308 250 334Z";
export const COVER_RIGHT =
  "M262 352C300 326 354 318 420 324V214H398V302C346 298 298 308 262 334Z";

/** Cream pages. */
export const PAGE_LEFT =
  "M250 336C218 306 176 296 128 300V176C182 174 228 196 250 244Z";
export const PAGE_RIGHT =
  "M262 336C294 306 336 296 384 300V176C330 174 284 196 262 244Z";

/** The orbit: a crescent, thick at the lower left, tapering to a point at the upper right. */
export const ORBIT =
  "M112 284C56 320 52 374 128 378C236 384 372 296 448 188C474 150 444 136 372 166C424 152 444 162 426 190C356 282 238 346 146 354C92 358 86 320 112 284Z";

/** Four-point star above the spine. */
export const STAR =
  "M252 96C254 116 260 122 278 125C260 128 254 134 252 154C250 134 244 128 226 125C244 122 250 116 252 96Z";

/** Theme colours for the static icon files. The React logo reads the same values from CSS variables. */
export const LOGO_COLORS = {
  dark: { bg: "#020a10", page: "#efe5d5", cover: "#7a5238", orbit: "#8cc8f5" },
  light: { bg: "#f0e7d6", page: "#fffaf1", cover: "#6b4430", orbit: "#2f7fc4" },
} as const;
