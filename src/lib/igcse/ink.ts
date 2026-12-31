// Finds every line of writing on a rendered page and returns exact boxes, so highlights are
// placed from measured ink and never from guessed coordinates. Ported from the IGCSE paper
// marker skill (scripts/lib/ink.mjs) to run in the browser on a canvas.
// Works in pixels at Z px per point; returns boxes in points, top-left origin.

export type Box = [number, number, number, number]; // x0, y0, x1, y1 in pt

export interface InkLine {
  kind: "writing" | "drawing";
  box: Box;
  words: Box[];
}

interface Map2 {
  d: Uint8Array;
  w: number;
  h: number;
}

/** Dark pixels, judged against the local paper brightness (copes with shadows in photos). */
export function darkMap(rgba: Uint8ClampedArray, w: number, h: number): Map2 {
  const g = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    const r = rgba[p], gr = rgba[p + 1], b = rgba[p + 2];
    g[i] = (Math.min(r, gr, b) + (r * 0.3 + gr * 0.59 + b * 0.11)) / 2;
  }
  const B = 32, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  const bg = new Float32Array(bw * bh), hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++)
    for (let bx = 0; bx < bw; bx++) {
      hist.fill(0);
      let n = 0;
      for (let y = by * B; y < Math.min(h, by * B + B); y++)
        for (let x = bx * B; x < Math.min(w, bx * B + B); x++) {
          hist[g[y * w + x]]++;
          n++;
        }
      let c = 0, v = 255;
      for (; v > 0; v--) {
        c += hist[v];
        if (c >= n * 0.1) break;
      }
      bg[by * bw + bx] = v;
    }
  const bg2 = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      let m = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const X = x + i, Y = y + j;
          if (X >= 0 && Y >= 0 && X < bw && Y < bh) m = Math.max(m, bg[Y * bw + X]);
        }
      bg2[y * bw + x] = Math.max(m, 90);
    }
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (g[y * w + x] < 0.8 * bg2[((y / B) | 0) * bw + ((x / B) | 0)]) d[y * w + x] = 1;
  return { d, w, h };
}

function removeRules({ d, w, h }: Map2, Z: number) {
  const T = 5;
  const kill: number[] = [];
  const thick = (i: number, step: number, lim: number) => {
    let n = 1;
    for (let k = 1; k <= T && i - k * step >= 0 && d[i - k * step]; k++) n++;
    for (let k = 1; k <= T && i + k * step < lim && d[i + k * step]; k++) n++;
    return n;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; ) {
      if (!d[y * w + x]) {
        x++;
        continue;
      }
      let e = x;
      while (e < w && d[y * w + e]) e++;
      if (e - x >= 18 * Z) for (let k = x; k < e; k++) if (thick(y * w + k, w, w * h) <= T) kill.push(y * w + k);
      x = e;
    }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; ) {
      if (!d[y * w + x]) {
        y++;
        continue;
      }
      let e = y;
      while (e < h && d[e * w + x]) e++;
      if (e - y >= 30 * Z) for (let k = y; k < e; k++) if (thick(k * w + x, 1, w * h) <= T) kill.push(k * w + x);
      y = e;
    }
  for (const i of kill) d[i] = 0;
}

interface Comp {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  n: number;
}

function components({ d, w, h }: Map2): Comp[] {
  const par: number[] = [];
  const find = (a: number) => {
    while (par[a] !== a) a = par[a] = par[par[a]];
    return a;
  };
  const runs: { y: number; a: number; b: number; id: number }[] = [];
  let prev: typeof runs = [];
  for (let y = 0; y < h; y++) {
    const cur: typeof runs = [];
    for (let x = 0; x < w; ) {
      if (!d[y * w + x]) {
        x++;
        continue;
      }
      let e = x;
      while (e < w && d[y * w + e]) e++;
      const id = par.length;
      par.push(id);
      const r = { y, a: x, b: e, id };
      cur.push(r);
      runs.push(r);
      x = e;
    }
    for (let i = 0, j = 0; i < cur.length && j < prev.length; ) {
      const c = cur[i], p = prev[j];
      if (c.a <= p.b && p.a <= c.b) {
        const A = find(c.id), B = find(p.id);
        if (A !== B) par[A] = B;
      }
      if (c.b < p.b) i++;
      else j++;
    }
    prev = cur;
  }
  const m = new Map<number, Comp>();
  for (const r of runs) {
    const k = find(r.id), c = m.get(k);
    if (!c) m.set(k, { x0: r.a, x1: r.b, y0: r.y, y1: r.y + 1, n: r.b - r.a });
    else {
      c.x0 = Math.min(c.x0, r.a);
      c.x1 = Math.max(c.x1, r.b);
      c.y1 = r.y + 1;
      c.n += r.b - r.a;
    }
  }
  return [...m.values()];
}

/** Dotted answer lines: long chains of evenly spaced specks. */
function removeDots(cs: Comp[], Z: number): Comp[] {
  const small = cs.filter((c) => c.x1 - c.x0 <= 2.6 * Z && c.y1 - c.y0 <= 2.6 * Z).sort((a, b) => a.x0 - b.x0);
  const chains: Comp[][] = [];
  const cy = (c: Comp) => (c.y0 + c.y1) / 2;
  for (const c of small) {
    let best: Comp[] | null = null;
    for (const ch of chains) {
      const l = ch[ch.length - 1];
      if (
        c.x0 - l.x1 <= 8 * Z &&
        c.x0 >= l.x0 &&
        Math.abs(cy(c) - cy(l)) <= 1.2 * Z &&
        (!best || l.x1 > best[best.length - 1].x1)
      )
        best = ch;
    }
    if (best) best.push(c);
    else chains.push([c]);
  }
  const dead = new Set<Comp>();
  const rules = chains.filter((ch) => ch.length >= 8);
  for (const ch of rules) ch.forEach((c) => dead.add(c));
  for (const ch of chains)
    if (ch.length < 8)
      for (const c of ch)
        if (
          rules.some((r) => {
            const a = r[0], b = r[r.length - 1];
            const t = b.x0 === a.x0 ? 0 : (c.x0 - a.x0) / (b.x0 - a.x0);
            return t > -0.6 && t < 1.6 && Math.abs(cy(c) - (cy(a) + t * (cy(b) - cy(a)))) <= 1.5 * Z;
          })
        )
          dead.add(c);
  return cs.filter((c) => !dead.has(c));
}

const med = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};
const uni = (a: Comp | Omit<Comp, "n">, b: Comp | Omit<Comp, "n">) => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1)
});

/**
 * Lines of writing in reading order. `masks` are printed-text boxes (pt) to remove first.
 * Z is the map's pixels per point.
 */
export function inkLines(map: Map2, masks: Box[], Z: number): InkLine[] {
  const { d, w, h } = map;
  for (const [x0, y0, x1, y1] of masks) {
    const a = Math.max(0, Math.floor(x0 * Z)), b = Math.min(w, Math.ceil(x1 * Z));
    for (let y = Math.max(0, Math.floor(y0 * Z)); y < Math.min(h, Math.ceil(y1 * Z)); y++)
      d.fill(0, y * w + a, y * w + Math.max(a, b));
  }
  removeRules(map, Z);
  // sides of printed answer boxes: thin, long and perfectly straight, unlike a handwritten 1 or l
  const isRule = (c: Comp) => {
    const cw = c.x1 - c.x0, ch = c.y1 - c.y0;
    return ((cw <= 2 * Z && ch >= 17 * Z) || (ch <= 2 * Z && cw >= 17 * Z)) && c.n >= 0.9 * cw * ch;
  };
  let cs = removeDots(
    components(map).filter((c) => c.n >= 5 && !isRule(c)),
    Z
  );
  const big = cs.filter((c) => c.y1 - c.y0 > 45 * Z);
  cs = cs.filter(
    (c) => c.y1 - c.y0 <= 45 * Z && !big.some((b) => c.x0 >= b.x0 && c.x1 <= b.x1 && c.y0 >= b.y0 && c.y1 <= b.y1)
  );
  const H = Math.max(5 * Z, med(cs.filter((c) => c.y1 - c.y0 > 3 * Z).map((c) => c.y1 - c.y0)));

  // letters -> lines, left to right; a letter joins the line whose recent letters sit level with it
  const body = cs.filter((c) => c.y1 - c.y0 >= 0.45 * H).sort((a, b) => a.x0 - b.x0);
  const bits = cs.filter((c) => c.y1 - c.y0 < 0.45 * H);
  const lines: { c: Comp[] }[] = [];
  for (const c of body) {
    let best: { c: Comp[] } | null = null;
    let bd = 1e9;
    const cy = (c.y0 + c.y1) / 2;
    for (const l of lines) {
      const tail = l.c.slice(-4);
      const ly = tail.reduce((s, t) => s + (t.y0 + t.y1) / 2, 0) / tail.length;
      const gap = c.x0 - Math.max(...tail.map((t) => t.x1));
      const dy = Math.abs(cy - ly);
      if (gap <= 22 * Z && dy <= 0.62 * H && dy + Math.max(0, gap) * 0.1 < bd) {
        best = l;
        bd = dy + Math.max(0, gap) * 0.1;
      }
    }
    if (best) best.c.push(c);
    else lines.push({ c: [c] });
  }
  // dots, commas, minus signs and accents go to the nearest line
  for (const c of bits) {
    let best: { c: Comp[] } | null = null;
    let bd = 9 * Z;
    for (const l of lines)
      for (const t of l.c) {
        const dx = Math.max(0, t.x0 - c.x1, c.x0 - t.x1);
        const dy = Math.max(0, t.y0 - c.y1, c.y0 - t.y1);
        const v = dx + dy * 1.4;
        if (v < bd) {
          bd = v;
          best = l;
        }
      }
    if (best) best.c.push(c);
    else if (c.n >= 12 * Z) lines.push({ c: [c] });
  }
  type Raw = { x0: number; y0: number; x1: number; y1: number; words: { x0: number; y0: number; x1: number; y1: number }[]; kind: "writing" | "drawing" };
  const out: Raw[] = lines
    .map((l) => {
      l.c.sort((a, b) => a.x0 - b.x0);
      const gapMin = Math.max(2.6 * Z, 0.36 * H);
      const words: { x0: number; y0: number; x1: number; y1: number }[] = [];
      for (const c of l.c) {
        const t = words[words.length - 1];
        if (t && c.x0 - t.x1 < gapMin) Object.assign(t, uni(t, c));
        else words.push({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 });
      }
      return { ...l.c.reduce((a, b) => uni(a, b) as Comp), words, kind: "writing" as const };
    })
    .filter((l) => (l.x1 - l.x0) * (l.y1 - l.y0) > 14 * Z * Z);
  for (const b of big)
    out.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, words: [{ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }], kind: "drawing" });
  const pt = (b: { x0: number; y0: number; x1: number; y1: number }): Box =>
    [b.x0 / Z, b.y0 / Z, b.x1 / Z, b.y1 / Z].map((v) => Math.round(v * 10) / 10) as Box;
  // reading order: rows top to bottom, then left to right
  out.sort((a, b) => a.y0 + a.y1 - (b.y0 + b.y1));
  const rows: { cy: number; l: Raw[] }[] = [];
  for (const l of out) {
    const r = rows[rows.length - 1];
    const cy = (l.y0 + l.y1) / 2;
    if (r && Math.abs(cy - r.cy) < 0.5 * H) r.l.push(l);
    else rows.push({ cy, l: [l] });
  }
  return rows
    .flatMap((r) => r.l.sort((a, b) => a.x0 - b.x0))
    .map((l) => ({ kind: l.kind, box: pt(l), words: l.words.map(pt) }));
}
