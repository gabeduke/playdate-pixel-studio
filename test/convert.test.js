import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLACK, WHITE, CLEAR, gray, pixels, resizeArea, thicken, findDrawing, toPixels,
  removeSpecks, fill, clearOutside, convert, toRGBA, fromRGBA, grayFromRGBA,
} from '../src/convert.js';

// A big "scan": white paper with a hollow square drawn in a thin pen line,
// a scanner shadow down the left edge, and a speck of dust.
function scan() {
  const img = gray(2000, 1200);
  const set = (x, y) => { img.data[y * img.w + x] = 0; };
  for (let y = 300; y < 900; y++) for (let x = 600; x < 1400; x++) {
    const onLine = x < 615 || x >= 1385 || y < 315 || y >= 885;
    if (onLine) set(x, y);
  }
  for (let y = 0; y < 1200; y++) for (let x = 0; x < 6; x++) set(x, y);
  for (let y = 100; y < 103; y++) for (let x = 1800; x < 1803; x++) set(x, y);
  return img;
}

const count = (pix, v) => pix.data.reduce((n, c) => n + (c === v), 0);
const at = (pix, x, y) => pix.data[y * pix.w + x];

test('resizeArea keeps the average', () => {
  const img = gray(4, 4);
  img.data.set([0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255]);
  assert.deepEqual([...resizeArea(img, 2, 2).data], [0, 255, 0, 255]);
  const odd = resizeArea(img, 3, 1);
  assert.equal(odd.data.length, 3);
  assert.ok(Math.abs(odd.data[1] - 127.5) < 1e-3);
});

test('thicken grows dark lines', () => {
  const img = gray(5, 5);
  img.data[12] = 0;
  const t = thicken(img, 1);
  assert.equal(t.data.filter((v) => v === 0).length, 9);
});

test('findDrawing ignores the scanner edge and dust', () => {
  const box = findDrawing(scan());
  assert.ok(Math.abs(box.x - 600) <= 4 && Math.abs(box.y - 300) <= 4, JSON.stringify(box));
  assert.ok(Math.abs(box.w - 800) <= 8 && Math.abs(box.h - 600) <= 8, JSON.stringify(box));
});

test('findDrawing on a blank page is null', () => {
  assert.equal(findDrawing(gray(300, 200)), null);
});

test('a thin pen line survives a big shrink without breaking', () => {
  const art = convert(scan(), 40, 30, { margin: 0 });
  // the square fills the picture and its outline is unbroken all the way round
  const ink = [];
  for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) if (at(art, x, y) === BLACK) ink.push([x, y]);
  const xs = ink.map((p) => p[0]), ys = ink.map((p) => p[1]);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.max(...xs), 39);
  for (let x = 0; x < 40; x++) assert.equal(at(art, x, 0), BLACK, `top edge at ${x}`);
  for (let y = 0; y < 30; y++) assert.equal(at(art, 0, y), BLACK, `left edge at ${y}`);
  assert.equal(at(art, 20, 15), WHITE, 'the middle is empty');
});

test('without cropping the scanner shadow stays; thickening keeps a too-thin line', () => {
  assert.equal(at(convert(scan(), 100, 60, { crop: false, specks: 0 }), 0, 30), WHITE, 'a 6px line shrunk 20x is too faint');
  assert.equal(at(convert(scan(), 100, 60, { crop: false, specks: 0, thicken: 2 }), 0, 30), BLACK);
});

test('cutoff decides how dark is black', () => {
  const img = gray(3, 1);
  img.data.set([50, 150, 250]);
  assert.deepEqual([...toPixels(img, 100).data], [BLACK, WHITE, WHITE]);
  assert.deepEqual([...toPixels(img, 200).data], [BLACK, BLACK, WHITE]);
});

test('dots shading makes mid gray about half black', () => {
  const img = gray(32, 32, 128);
  const n = count(toPixels(img, 128, 'dots'), BLACK);
  assert.ok(n > 350 && n < 700, `${n} black`);
  const p = count(toPixels(img, 128, 'pattern'), BLACK);
  assert.ok(p > 350 && p < 700, `${p} black`);
});

test('removeSpecks drops small dots only', () => {
  const pix = pixels(10, 10);
  pix.data[0] = BLACK;
  for (let x = 3; x < 8; x++) pix.data[50 + x] = BLACK;
  removeSpecks(pix, 3);
  assert.equal(count(pix, BLACK), 5);
});

test('fill and clearOutside', () => {
  const pix = pixels(5, 5);
  for (let i = 0; i < 5; i++) { pix.data[5 + i] = BLACK; pix.data[15 + i] = BLACK; pix.data[i * 5 + 1] = BLACK; pix.data[i * 5 + 3] = BLACK; }
  clearOutside(pix);
  assert.equal(at(pix, 0, 0), CLEAR);
  assert.equal(at(pix, 2, 2), WHITE, 'white inside the outline stays white');
  fill(pix, 2, 2, BLACK);
  assert.equal(at(pix, 2, 2), BLACK);
});

test('cover fills the whole picture, contain leaves a margin', () => {
  const img = gray(200, 100, 0);
  const contain = convert(img, 50, 50, { crop: false, margin: 2 });
  assert.equal(at(contain, 25, 0), WHITE);
  assert.equal(at(contain, 25, 25), BLACK);
  const cover = convert(img, 50, 50, { crop: false, fit: 'cover' });
  assert.equal(count(cover, BLACK), 2500);
});

test('RGBA round trip keeps see-through', () => {
  const pix = pixels(3, 1);
  pix.data.set([BLACK, WHITE, CLEAR]);
  assert.deepEqual([...fromRGBA(toRGBA(pix), 3, 1).data], [BLACK, WHITE, CLEAR]);
  assert.deepEqual([...grayFromRGBA(new Uint8ClampedArray([0, 0, 0, 0]), 1, 1).data], [255]);
});
