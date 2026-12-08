// The page: load a picture, convert it, draw on it, save it.
import { BLACK, WHITE, CLEAR, pixels, grayFromRGBA, convert, fill, toRGBA, fromRGBA } from './convert.js';

const $ = (id) => document.getElementById(id);
const MAX_SOURCE = 2000; // big scans are shrunk to this on load; plenty for 400 x 240
const NAMES = { '400x240': 'title', '350x155': 'card', '32x32': 'icon', '16x16': 'sprite', '32x32s': 'big_sprite', '8x8': 'tile' };
const STORE = 'pixel-studio';

const state = {
  art: pixels(16, 16),
  source: null, // the loaded picture as gray, or null when drawing from blank
  tool: 'black',
  zoom: 0, // 0 = fit the screen
  grid: true,
  undo: [],
  redo: [],
};

// ---- size ----

function size() {
  const v = $('preset').value;
  if (v === 'custom') return [clamp(+$('cw').value, 1, 400), clamp(+$('ch').value, 1, 240)];
  const [w, h] = v.match(/\d+/g).map(Number);
  return [w, h];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v) || lo));

function sizeChanged() {
  $('custom').hidden = $('preset').value !== 'custom';
  const name = NAMES[$('preset').value];
  if (name) $('name').value = name;
  const [w, h] = size();
  $('margin').value = Math.min(w, h) >= 100 ? 8 : 0;
  $('clear').checked = Math.max(w, h) <= 32;
  remember();
  if (state.source) reconvert();
  else state.art = resized(state.art, w, h);
  state.zoom = 0;
  draw();
}

// Keep what's drawn, top-left, when a blank picture changes size.
function resized(art, w, h) {
  const out = pixels(w, h, Math.max(w, h) <= 32 ? CLEAR : WHITE);
  for (let y = 0; y < Math.min(h, art.h); y++) for (let x = 0; x < Math.min(w, art.w); x++) out.data[y * w + x] = art.data[y * art.w + x];
  return out;
}

// ---- loading a picture ----

async function load(blob) {
  const bmp = await createImageBitmap(blob);
  if (await openAsPixelArt(bmp)) return;
  const s = Math.min(1, MAX_SOURCE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  state.source = grayFromRGBA(ctx.getImageData(0, 0, w, h).data, w, h);
  $('original').src = URL.createObjectURL(blob);
  $('settings').hidden = false;
  reconvert();
  draw();
}

// A picture that's already Playdate pixel art (only black, white and see-through,
// and small enough) opens as it is, to touch up, instead of being converted.
async function openAsPixelArt(bmp) {
  if (bmp.width > 400 || bmp.height > 240) return false;
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
  g.drawImage(bmp, 0, 0);
  const rgba = g.getImageData(0, 0, bmp.width, bmp.height).data;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3], v = rgba[i];
    const pure = a === 0 || (a === 255 && (v === 0 || v === 255) && rgba[i + 1] === v && rgba[i + 2] === v);
    if (!pure) return false;
  }
  snapshot();
  state.source = null;
  $('settings').hidden = true;
  state.art = fromRGBA(rgba, bmp.width, bmp.height);
  const preset = [...$('preset').options].find((o) => o.value.startsWith(`${bmp.width}x${bmp.height}`));
  $('preset').value = preset ? preset.value : 'custom';
  $('custom').hidden = !!preset;
  $('cw').value = bmp.width; $('ch').value = bmp.height;
  state.zoom = 0;
  remember(); draw();
  return true;
}

function options() {
  return {
    cutoff: +$('cutoff').value,
    thicken: +$('thicken').value,
    specks: +$('specks').value,
    shading: $('shading').value,
    fit: $('fit').value,
    margin: +$('margin').value,
    crop: $('crop').checked,
    invert: $('invert').checked,
    clearOutside: $('clear').checked,
  };
}

function reconvert() {
  const [w, h] = size();
  snapshot();
  state.art = convert(state.source, w, h, options());
  remember();
}

// A drawing to try it on: thick marker lines on slightly gray paper.
async function sample() {
  const c = new OffscreenCanvas(1200, 900);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 1200, 900);
  g.strokeStyle = '#222'; g.lineWidth = 14; g.lineCap = g.lineJoin = 'round';
  const path = (f) => { g.beginPath(); f(); g.stroke(); };
  path(() => g.ellipse(600, 470, 190, 150, 0, 0, Math.PI * 2)); // body
  for (const x of [530, 610, 690]) path(() => { g.moveTo(x, 330); g.quadraticCurveTo(x + 30, 470, x, 610); }); // stripes
  path(() => g.ellipse(520, 270, 110, 80, -0.5, 0, Math.PI * 2)); // wings
  path(() => g.ellipse(690, 270, 110, 80, 0.5, 0, Math.PI * 2));
  path(() => g.arc(830, 450, 70, 0, Math.PI * 2)); // head
  g.fillStyle = '#222'; g.beginPath(); g.arc(850, 430, 12, 0, Math.PI * 2); g.fill();
  path(() => { g.moveTo(820, 385); g.quadraticCurveTo(800, 300, 760, 290); }); // feelers
  path(() => { g.moveTo(860, 385); g.quadraticCurveTo(900, 300, 940, 300); });
  path(() => { g.moveTo(410, 470); g.lineTo(360, 500); g.lineTo(410, 520); }); // stinger
  g.fillStyle = '#999'; g.fillRect(4, 0, 10, 900); // a scanner's shadow, to show it gets ignored
  load(await c.convertToBlob());
}

// ---- drawing ----

const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const flat = document.createElement('canvas');

function zoom() {
  if (state.zoom) return state.zoom;
  const stage = canvas.parentElement.getBoundingClientRect();
  const fit = Math.floor(Math.min((stage.width - 40) / state.art.w, (window.innerHeight * 0.7) / state.art.h));
  return clamp(fit, 1, 40);
}

let checker;
function draw() {
  const { art } = state;
  const z = zoom();
  flat.width = art.w; flat.height = art.h;
  flat.getContext('2d').putImageData(new ImageData(toRGBA(art), art.w, art.h), 0, 0);
  canvas.width = art.w * z; canvas.height = art.h * z;
  if (!checker) {
    const t = document.createElement('canvas'); t.width = t.height = 8;
    const tc = t.getContext('2d'); tc.fillStyle = '#fff'; tc.fillRect(0, 0, 8, 8);
    tc.fillStyle = '#d6d2c8'; tc.fillRect(0, 0, 4, 4); tc.fillRect(4, 4, 4, 4);
    checker = ctx.createPattern(t, 'repeat');
  }
  ctx.fillStyle = checker; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(flat, 0, 0, canvas.width, canvas.height);
  if (state.grid && z >= 6) {
    ctx.strokeStyle = 'rgba(128,128,128,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < art.w; x++) { ctx.moveTo(x * z + 0.5, 0); ctx.lineTo(x * z + 0.5, canvas.height); }
    for (let y = 1; y < art.h; y++) { ctx.moveTo(0, y * z + 0.5); ctx.lineTo(canvas.width, y * z + 0.5); }
    ctx.stroke();
  }
  $('real2').hidden = art.w > 100; // 2x of a big picture won't fit the panel
  for (const [id, s] of [['real', 1], ['real2', 2]]) {
    const r = $(id), rc = r.getContext('2d');
    r.width = art.w * s; r.height = art.h * s;
    rc.imageSmoothingEnabled = false;
    rc.drawImage(flat, 0, 0, r.width, r.height);
  }
  $('dims').textContent = `${art.w} × ${art.h} pixels · ${art.w > 100 ? 'real size' : 'left: real size · right: 2×'}`;
  $('undo').disabled = !state.undo.length;
  $('redo').disabled = !state.redo.length;
}

function snapshot() {
  state.undo.push(state.art);
  if (state.undo.length > 100) state.undo.shift();
  state.redo = [];
  state.art = { ...state.art, data: state.art.data.slice() };
}

function step(from, to) {
  if (!from.length) return;
  to.push(state.art);
  state.art = from.pop();
  remember(); draw();
}

const COLORS = { black: BLACK, white: WHITE, clear: CLEAR };
let last = null;

function cell(e) {
  const r = canvas.getBoundingClientRect();
  return [Math.floor(((e.clientX - r.left) / r.width) * state.art.w), Math.floor(((e.clientY - r.top) / r.height) * state.art.h)];
}

function plot(x, y) {
  const { art } = state;
  if (x >= 0 && y >= 0 && x < art.w && y < art.h) art.data[y * art.w + x] = COLORS[state.tool];
}

// Every cell on the line between two points, so fast strokes don't leave gaps.
function line([x0, y0], [x1, y1]) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const [x, y] = cell(e);
  if (x < 0 || y < 0 || x >= state.art.w || y >= state.art.h) return;
  snapshot();
  if (state.tool === 'fill') { fill(state.art, x, y, COLORS[lastColor]); remember(); draw(); return; }
  canvas.setPointerCapture(e.pointerId);
  last = [x, y]; plot(x, y); draw();
});
canvas.addEventListener('pointermove', (e) => {
  if (!last) return;
  const p = cell(e);
  line(last, p); last = p; draw();
});
const stop = () => { if (last) { last = null; remember(); } };
canvas.addEventListener('pointerup', stop);
canvas.addEventListener('pointercancel', stop);

// Fill uses the last color picked.
let lastColor = 'black';

function pick(tool) {
  state.tool = tool;
  if (tool !== 'fill') lastColor = tool;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
  document.querySelector('[data-tool=fill]').title = `Fill with ${lastColor} (F)`;
}

// ---- saving ----

function download() {
  const name = ($('name').value.trim() || 'picture').replace(/[^\w.-]+/g, '_').replace(/\.png$/i, '');
  flat.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}

function remember() {
  try {
    const { w, h, data } = state.art;
    localStorage.setItem(STORE, JSON.stringify({ w, h, data: Array.from(data).join(''), preset: $('preset').value, name: $('name').value }));
  } catch { /* storage full or off: fine */ }
}

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (!s) return false;
    $('preset').value = s.preset;
    if (s.preset === 'custom') { $('custom').hidden = false; $('cw').value = s.w; $('ch').value = s.h; }
    $('name').value = s.name;
    state.art = { w: s.w, h: s.h, data: Uint8Array.from(s.data, Number) };
    return true;
  } catch { return false; }
}

// ---- wiring ----

$('file').addEventListener('change', (e) => e.target.files[0] && load(e.target.files[0]));
$('sample').addEventListener('click', sample);
$('blank').addEventListener('click', () => {
  const [w, h] = size();
  snapshot();
  state.source = null;
  $('settings').hidden = true;
  state.art = pixels(w, h, Math.max(w, h) <= 32 ? CLEAR : WHITE);
  remember(); draw();
});
$('preset').addEventListener('change', sizeChanged);
$('cw').addEventListener('change', sizeChanged);
$('ch').addEventListener('change', sizeChanged);
for (const id of ['cutoff', 'thicken', 'specks', 'shading', 'fit', 'margin', 'crop', 'invert', 'clear']) {
  $(id).addEventListener(id === 'cutoff' || id === 'thicken' || id === 'specks' || id === 'margin' ? 'input' : 'change', () => {
    if (state.source) { reconvert(); draw(); }
  });
}
for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => pick(b.dataset.tool));
$('undo').addEventListener('click', () => step(state.undo, state.redo));
$('redo').addEventListener('click', () => step(state.redo, state.undo));
$('flip').addEventListener('click', () => {
  snapshot();
  const { w, h, data } = state.art, src = data.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = src[y * w + (w - 1 - x)];
  remember(); draw();
});
$('grid').addEventListener('click', () => { state.grid = !state.grid; $('grid').classList.toggle('on', state.grid); draw(); });
$('zoomin').addEventListener('click', () => { state.zoom = clamp(zoom() + Math.max(1, zoom() >> 2), 1, 40); draw(); });
$('zoomout').addEventListener('click', () => { state.zoom = clamp(zoom() - Math.max(1, zoom() >> 2), 1, 40); draw(); });
$('download').addEventListener('click', download);
$('name').addEventListener('change', remember);

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(state.redo, state.undo) : step(state.undo, state.redo); return; }
  const tool = { b: 'black', w: 'white', e: 'clear', f: 'fill' }[e.key.toLowerCase()];
  if (tool && !e.ctrlKey && !e.metaKey) pick(tool);
});

document.addEventListener('paste', (e) => {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
  if (item) load(item.getAsFile());
});
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
document.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (f) load(f);
});
window.addEventListener('resize', () => { if (!state.zoom) draw(); });

$('grid').classList.add('on');
if (!restore()) sizeChanged();
draw();

