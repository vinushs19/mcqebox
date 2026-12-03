'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isColorMatch, findColorRegionCenter } = require('../src/core/colorDetector');

function createSolidBuffer(width, height, r, g, b) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = 255;
  }
  return buf;
}

function paintRect(buf, width, x, y, w, h, r, g, b) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      const idx = (py * width + px) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
}

test('isColorMatch respects per-channel tolerance', () => {
  const target = { r: 0, g: 200, b: 0 };
  assert.equal(isColorMatch(0, 200, 0, target, 0), true);
  assert.equal(isColorMatch(10, 210, 5, target, 15), true);
  assert.equal(isColorMatch(25, 200, 0, target, 15), false);
});

test('findColorRegionCenter finds centroid of largest green fallback cluster', () => {
  const width = 100;
  const height = 100;
  const buf = createSolidBuffer(width, height, 255, 255, 255);

  paintRect(buf, width, 5, 5, 3, 3, 0, 200, 0);
  paintRect(buf, width, 50, 40, 11, 11, 0, 200, 0);

  const match = findColorRegionCenter(buf, width, height, { r: 0, g: 200, b: 0 }, 15);
  assert.ok(match);
  assert.equal(match.x, 55);
  assert.equal(match.y, 45);
  assert.equal(match.pixelCount, 121);
});

test('findColorRegionCenter ignores clusters smaller than minClusterPixels', () => {
  const buf = createSolidBuffer(50, 50, 255, 255, 255);
  paintRect(buf, 50, 10, 10, 1, 2, 0, 200, 0);

  const match = findColorRegionCenter(
    buf,
    50,
    50,
    { r: 0, g: 200, b: 0 },
    15,
    { minClusterPixels: 4 }
  );
  assert.equal(match, null);
});
