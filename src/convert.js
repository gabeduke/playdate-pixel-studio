// Turning a picture into 1-bit pixel art for the Playdate.
// Pure functions, no DOM: the browser and the tests share them.
//
// A gray image is {w, h, data: Float32Array}, 0 = black .. 255 = white.
// Pixel art is {w, h, data: Uint8Array} holding BLACK, WHITE or CLEAR.

export const BLACK = 0;
export const WHITE = 1;
export const CLEAR = 2;

export function gray(w, h, fill = 255) {
  return { w, h, data: new Float32Array(w * h).fill(fill) };
}

export function pixels(w, h, fill = WHITE) {
  return { w, h, data: new Uint8Array(w * h).fill(fill) };
}

// RGBA bytes (as from a canvas) to gray. See-through counts as white paper.
export function grayFromRGBA(rgba, w, h) {
  const out = gray(w, h);
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const l = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    out.data[i] = l * a + 255 * (1 - a);
  }
  return out;
}

// For each output cell along one axis: the source cells it covers and how much.
function spans(srcLen, dstLen) {
  const s = srcLen / dstLen;
  const out = [];
  for (let i = 0; i < dstLen; i++) {
    const a = i * s, b = (i + 1) * s;
    const parts = [];
    let total = 0;
    for (let j = Math.floor(a); j < Math.min(srcLen, Math.ceil(b)); j++) {
      const wgt = Math.min(b, j + 1) - Math.max(a, j);
      if (wgt > 0) { parts.push(j, wgt); total += wgt; }
    }
    out.push({ parts, total });
  }
  return out;
}

// Resize by averaging the area each new pixel covers. Shrinking this way keeps
// thin pen lines as gray instead of skipping over them.
export function resizeArea(img, w, h) {
  const xs = spans(img.w, w), ys = spans(img.h, h);
  const tmp = new Float32Array(w * img.h);
  for (let y = 0; y < img.h; y++) {
    const row = y * img.w;
    for (let x = 0; x < w; x++) {
      const { parts, total } = xs[x];
      let sum = 0;
      for (let k = 0; k < parts.length; k += 2) sum += img.data[row + parts[k]] * parts[k + 1];
      tmp[y * w + x] = sum / total;
    }
  }
  const out = gray(w, h);
  for (let y = 0; y < h; y++) {
    const { parts, total } = ys[y];
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = 0; k < parts.length; k += 2) sum += tmp[parts[k] * w + x] * parts[k + 1];
      out.data[y * w + x] = sum / total;
    }
  }
  return out;
}

export function crop(img, { x, y, w, h }) {
  const out = gray(w, h);
  for (let r = 0; r < h; r++) out.data.set(img.data.subarray((y + r) * img.w + x, (y + r) * img.w + x + w), r * w);
  return out;
}

// Darkest value in a (2r+1) square: makes dark lines r pixels fatter on each side.
export function thicken(img, r) {
  if (r <= 0) return img;
  const pass = (src, w, h, dx, dy) => {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = 255;
      for (let k = -r; k <= r; k++) {
        const xx = x + k * dx, yy = y + k * dy;
        if (xx >= 0 && xx < w && yy >= 0 && yy < h) m = Math.min(m, src[yy * w + xx]);
      }
      out[y * w + x] = m;
    }
    return out;
  };
  const data = pass(pass(img.data, img.w, img.h, 1, 0), img.w, img.h, 0, 1);
  return { w: img.w, h: img.h, data };
}

// Groups of touching (8 ways) cells where isOn(i) is true. Each is a list of indexes.
export function groups(w, h, isOn) {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !isOn(start)) continue;
    const group = [], stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      group.push(i);
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!seen[j] && isOn(j)) { seen[j] = 1; stack.push(j); }
      }
    }
    out.push(group);
  }
  return out;
}

// Where the drawing is on the paper: the box around its ink, ignoring specks
// and the dark lines scanners leave at the paper's edge. Null if there's no ink.
export function findDrawing(img, cutoff = 160) {
  const k = Math.max(1, Math.ceil(Math.max(img.w, img.h) / 600));
  const sw = Math.max(1, Math.round(img.w / k)), sh = Math.max(1, Math.round(img.h / k));
  const small = resizeArea(img, sw, sh);
  const minSize = Math.max(4, sw * sh * 0.00008);
  let ink = groups(sw, sh, (i) => small.data[i] < cutoff).filter((g) => g.length >= minSize);
  const edge = Math.max(1, Math.round(Math.max(sw, sh) * 0.015));
  const box = (g) => {
    let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
    for (const i of g) { const x = i % sw, y = (i - x) / sw; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
  };
  const inside = ink.filter((g) => {
    const b = box(g);
    return b.x0 >= edge && b.y0 >= edge && b.x1 < sw - edge && b.y1 < sh - edge;
  });
  if (inside.length) ink = inside;
  if (!ink.length) return null;
  const b = box(ink.flat());
  const sx = img.w / sw, sy = img.h / sh;
  const x = Math.max(0, Math.floor(b.x0 * sx)), y = Math.max(0, Math.floor(b.y0 * sy));
  return {
    x, y,
    w: Math.min(img.w, Math.ceil((b.x1 + 1) * sx)) - x,
    h: Math.min(img.h, Math.ceil((b.y1 + 1) * sy)) - y,
  };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Gray to black and white. `cutoff`: grays darker than this turn black.
// `shading`: 'none' (hard edge), 'dots' (Atkinson, the classic Mac look) or 'pattern'.
export function toPixels(img, cutoff = 170, shading = 'none') {
  const out = pixels(img.w, img.h);
  const { w, h } = img;
  if (shading === 'dots') {
    const buf = Float32Array.from(img.data, (v) => v + (128 - cutoff));
    const push = (x, y, e) => { if (x >= 0 && x < w && y < h) buf[y * w + x] += e; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = buf[i], on = v < 128;
      out.data[i] = on ? BLACK : WHITE;
      const e = (v - (on ? 0 : 255)) / 8;
      push(x + 1, y, e); push(x + 2, y, e); push(x - 1, y + 1, e);
      push(x, y + 1, e); push(x + 1, y + 1, e); push(x, y + 2, e);
    }
    return out;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const t = shading === 'pattern' ? cutoff + (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.47) * 128 : cutoff;
    out.data[i] = img.data[i] < t ? BLACK : WHITE;
  }
  return out;
}

// Black dots smaller than `size` pixels become white.
export function removeSpecks(pix, size) {
  if (size <= 1) return pix;
  for (const g of groups(pix.w, pix.h, (i) => pix.data[i] === BLACK)) {
    if (g.length < size) for (const i of g) pix.data[i] = WHITE;
  }
  return pix;
}

// Starting at (x, y), every touching (4 ways) pixel of the same color becomes `color`.
export function fill(pix, x, y, color) {
  const { w, h, data } = pix;
  const from = data[y * w + x];
  if (from === color) return pix;
  const stack = [y * w + x];
  while (stack.length) {
    const i = stack.pop();
    if (data[i] !== from) continue;
    data[i] = color;
    const xx = i % w;
    if (xx > 0) stack.push(i - 1);
    if (xx < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  return pix;
}

// White that reaches the edge of the picture becomes see-through (for sprites).
export function clearOutside(pix) {
  const { w, h, data } = pix;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (data[y * w + x] === WHITE) fill(pix, x, y, CLEAR);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (data[y * w + x] === WHITE) fill(pix, x, y, CLEAR);
  return pix;
}

export const DEFAULTS = {
  fit: 'contain', // 'contain' whole picture | 'cover' fill and trim | 'stretch'
  crop: true, // zoom in on the drawing first
  margin: 0, // empty pixels around the picture, for 'contain'
  cutoff: 170,
  shading: 'none',
  thicken: 0, // fatten lines before shrinking, in quarter pixels
  specks: 3,
  invert: false,
  clearOutside: false,
};

const SUPER = 4; // work at 4x the final size, so thickening can be finer than a pixel

// The whole recipe: picture (gray) -> pixel art of width x height.
export function convert(src, width, height, options = {}) {
  const o = { ...DEFAULTS, ...options };
  let img = src;
  if (o.crop) {
    const box = findDrawing(img);
    if (box) img = crop(img, box);
  }
  let tw = width, th = height;
  if (o.fit === 'contain') {
    const m = Math.min(o.margin, Math.floor((Math.min(width, height) - 1) / 2));
    const s = Math.min((width - 2 * m) / img.w, (height - 2 * m) / img.h);
    tw = Math.max(1, Math.min(width, Math.round(img.w * s)));
    th = Math.max(1, Math.min(height, Math.round(img.h * s)));
  } else if (o.fit === 'cover') {
    const s = Math.max(width / img.w, height / img.h);
    const cw = Math.min(img.w, Math.round(width / s)), ch = Math.min(img.h, Math.round(height / s));
    img = crop(img, { x: Math.floor((img.w - cw) / 2), y: Math.floor((img.h - ch) / 2), w: cw, h: ch });
  }
  let work = resizeArea(img, tw * SUPER, th * SUPER);
  work = thicken(work, o.thicken);
  const small = resizeArea(work, tw, th);
  if (o.invert) for (let i = 0; i < small.data.length; i++) small.data[i] = 255 - small.data[i];
  const art = removeSpecks(toPixels(small, o.cutoff, o.shading), o.specks);
  const out = pixels(width, height);
  const ox = Math.floor((width - tw) / 2), oy = Math.floor((height - th) / 2);
  for (let y = 0; y < th; y++) out.data.set(art.data.subarray(y * tw, (y + 1) * tw), (y + oy) * width + ox);
  return o.clearOutside ? clearOutside(out) : out;
}

// Pixel art to RGBA bytes for a canvas or a PNG.
export function toRGBA(pix) {
  const out = new Uint8ClampedArray(pix.w * pix.h * 4);
  for (let i = 0; i < pix.data.length; i++) {
    const v = pix.data[i];
    const c = v === BLACK ? 0 : 255;
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = c;
    out[i * 4 + 3] = v === CLEAR ? 0 : 255;
  }
  return out;
}

// Pixel art from RGBA bytes: see-through stays see-through, the rest is black or white.
export function fromRGBA(rgba, w, h) {
  const out = pixels(w, h);
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < 128) out.data[i] = CLEAR;
    else out.data[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2] < 128 ? BLACK : WHITE;
  }
  return out;
}
