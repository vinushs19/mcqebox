'use strict';

/**
 * Checks whether an RGB pixel matches a target color within a per-channel tolerance.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {{r: number, g: number, b: number}} target
 * @param {number} tolerance
 * @returns {boolean}
 */
function isColorMatch(r, g, b, target, tolerance) {
  return (
    Math.abs(r - target.r) <= tolerance &&
    Math.abs(g - target.g) <= tolerance &&
    Math.abs(b - target.b) <= tolerance
  );
}

/**
 * Finds the largest contiguous cluster of pixels matching `targetColor` within `tolerance`
 * (used as RGB fallback for Green success feedback detection).
 *
 * @param {Uint8Array|Uint8ClampedArray} rgbaBuffer
 * @param {number} width
 * @param {number} height
 * @param {{r: number, g: number, b: number}} targetColor
 * @param {number} tolerance
 * @param {{minClusterPixels?: number, stride?: number}} [options]
 * @returns {{x: number, y: number, pixelCount: number, rgb: {r: number, g: number, b: number}} | null}
 */
function findColorRegionCenter(rgbaBuffer, width, height, targetColor, tolerance, options = {}) {
  if (!rgbaBuffer || width <= 0 || height <= 0) {
    return null;
  }

  const stride = Math.max(1, options.stride || (width * height > 640000 ? 2 : 1));
  const minClusterPixels = options.minClusterPixels ?? 4;

  const cols = Math.ceil(width / stride);
  const rows = Math.ceil(height / stride);
  const totalCells = cols * rows;

  const mask = new Uint8Array(totalCells);
  let matchCount = 0;

  for (let row = 0; row < rows; row++) {
    const py = row * stride;
    const rowOffset = py * width;
    for (let col = 0; col < cols; col++) {
      const px = col * stride;
      const idx = (rowOffset + px) * 4;
      if (isColorMatch(rgbaBuffer[idx], rgbaBuffer[idx + 1], rgbaBuffer[idx + 2], targetColor, tolerance)) {
        mask[row * cols + col] = 1;
        matchCount++;
      }
    }
  }

  if (matchCount === 0) {
    return null;
  }

  const effectiveMin = Math.max(1, Math.ceil(minClusterPixels / (stride * stride)));
  const visited = new Uint8Array(totalCells);
  const queue = new Int32Array(totalCells);

  let bestCluster = null;

  for (let i = 0; i < totalCells; i++) {
    if (mask[i] === 0 || visited[i] === 1) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    while (head < tail) {
      const cell = queue[head++];
      const row = Math.floor(cell / cols);
      const col = cell - row * cols;
      const px = col * stride;
      const py = row * stride;

      count++;
      sumX += px;
      sumY += py;

      const idx = (py * width + px) * 4;
      sumR += rgbaBuffer[idx];
      sumG += rgbaBuffer[idx + 1];
      sumB += rgbaBuffer[idx + 2];

      if (col > 0 && mask[cell - 1] === 1 && visited[cell - 1] === 0) {
        visited[cell - 1] = 1;
        queue[tail++] = cell - 1;
      }
      if (col + 1 < cols && mask[cell + 1] === 1 && visited[cell + 1] === 0) {
        visited[cell + 1] = 1;
        queue[tail++] = cell + 1;
      }
      if (row > 0 && mask[cell - cols] === 1 && visited[cell - cols] === 0) {
        visited[cell - cols] = 1;
        queue[tail++] = cell - cols;
      }
      if (row + 1 < rows && mask[cell + cols] === 1 && visited[cell + cols] === 0) {
        visited[cell + cols] = 1;
        queue[tail++] = cell + cols;
      }
    }

    if (count >= effectiveMin && (!bestCluster || count > bestCluster.pixelCount)) {
      bestCluster = {
        x: Math.round(sumX / count),
        y: Math.round(sumY / count),
        pixelCount: count * stride * stride,
        rgb: {
          r: Math.round(sumR / count),
          g: Math.round(sumG / count),
          b: Math.round(sumB / count),
        },
      };
    }
  }

  return bestCluster;
}

module.exports = {
  isColorMatch,
  findColorRegionCenter,
};
