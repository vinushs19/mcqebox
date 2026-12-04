// Auto-generated from src/shared and src/core by scripts/build-web.js
(function (global) {
  'use strict';
  var factories = {};
  var cache = {};
  function load(id) {
    if (cache[id]) return cache[id].exports;
    var mod = { exports: {} };
    cache[id] = mod;
    factories[id](mod, mod.exports, function (req) {
      return load(resolve(id, req));
    });
    return mod.exports;
  }
  function resolve(fromId, reqPath) {
    if (reqPath === '../shared/constants') return 'shared/constants';
    if (reqPath === './colorDetector') return 'core/colorDetector';
    if (reqPath === './domRadioInspector') return 'core/domRadioInspector';
    if (reqPath === './mouseGuard') return 'core/mouseGuard';
    if (reqPath === './stateMachine') return 'core/stateMachine';
    throw new Error("Unsupported require: " + reqPath + " from " + fromId);
  }
  factories['shared/constants'] = function (module, exports, require) {
'use strict';

const STATES = Object.freeze({
  IDLE: 'IDLE',
  INITIALIZE: 'INITIALIZE',
  DETECT_ELEMENTS: 'DETECT_ELEMENTS',
  SELECT_OPTION_1: 'SELECT_OPTION_1',
  REVIEW_OPTION_1: 'REVIEW_OPTION_1',
  CHECK_RESULT_1: 'CHECK_RESULT_1',
  SELECT_OPTION_2: 'SELECT_OPTION_2',
  REVIEW_OPTION_2: 'REVIEW_OPTION_2',
  CHECK_RESULT_2: 'CHECK_RESULT_2',
  SELECT_OPTION_3: 'SELECT_OPTION_3',
  REVIEW_OPTION_3: 'REVIEW_OPTION_3',
  CHECK_RESULT_3: 'CHECK_RESULT_3',
  SELECT_OPTION_4: 'SELECT_OPTION_4',
  REVIEW_OPTION_4: 'REVIEW_OPTION_4',
  CHECK_RESULT_4: 'CHECK_RESULT_4',
  SUCCESS: 'SUCCESS',
  CLICK_NEXT: 'CLICK_NEXT',
  WAIT_FOR_NEXT_QUESTION: 'WAIT_FOR_NEXT_QUESTION',
  RESET: 'RESET',
  PAUSED: 'PAUSED',
  FAILED: 'FAILED',
});

const DEFAULT_COLORS = Object.freeze({
  GREEN: { r: 0, g: 200, b: 0 },
});

const DEFAULT_CONFIG = Object.freeze({
  tolerance: 15,
  scanIntervalMs: 100,
  uiUpdateDelayMs: 250,
  greenWaitTimeoutMs: 3000,
  stateTimeoutMs: 5000,
  minClusterPixels: 4,
  failurePolicy: 'pause', // 'pause' | 'skip'
});

module.exports = {
  STATES,
  DEFAULT_COLORS,
  DEFAULT_CONFIG,
};

  };
  factories['core/colorDetector'] = function (module, exports, require) {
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

  };
  factories['core/domRadioInspector'] = function (module, exports, require) {
'use strict';

/**
 * Pure helper to determine if a DOM-like radio descriptor is eligible for clicking.
 * @param {{id: string, checked: boolean, visible: boolean, disabled?: boolean}} radio
 * @param {Set<string>} clickedIds
 * @returns {boolean}
 */
function isDomRadioEligible(radio, clickedIds) {
  if (!radio || !radio.visible || radio.disabled) {
    return false;
  }
  if (radio.checked) {
    return false;
  }
  if (clickedIds && clickedIds.has(radio.id)) {
    return false;
  }
  return true;
}

/**
 * Computes a stable signature for a list of detected DOM radio buttons.
 * @param {Array<{id: string, label: string}>} radios
 * @returns {string}
 */
function computeDomRadioSignature(radios) {
  if (!Array.isArray(radios) || radios.length === 0) {
    return '';
  }
  return radios.map((r) => `${r.id}|${(r.label || '').slice(0, 40)}`).join(';;');
}

/**
 * Self-contained browser-context script that inspects the current webpage DOM for:
 * - Question text / key
 * - Visible radio buttons (input[type="radio"] and [role="radio"])
 * - Review Answer button
 * - Next button
 * - Green success feedback (DOM classes, ARIA, text, or computed green CSS colors)
 */
const DOM_INSPECT_SCRIPT = `(() => {
  const isElemVisible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const getLabelForInput = (el) => {
    if (el.id) {
      const explicit = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (explicit) return explicit;
    }
    return el.closest('label');
  };

  const getLabelText = (el, labelEl) => {
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const parts = labelledBy.split(/\\s+/).map((id) => {
        const ref = document.getElementById(id);
        return ref ? ref.innerText.trim() : '';
      }).filter(Boolean);
      if (parts.length > 0) return parts.join(' ');
    }

    if (labelEl && labelEl.innerText && labelEl.innerText.trim()) {
      return labelEl.innerText.trim();
    }

    const container = el.closest('[role="radiogroup"] > *, li, .option, .answer, div');
    if (container && container.innerText && container.innerText.trim()) {
      return container.innerText.trim().split('\\n')[0].trim();
    }
    return '';
  };

  const getCssPath = (el) => {
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let seg = cur.tagName.toLowerCase();
      if (cur.id) {
        seg = '#' + CSS.escape(cur.id);
        parts.unshift(seg);
        break;
      }
      const parent = cur.parentElement;
      if (parent) {
        const idx = Array.prototype.indexOf.call(parent.children, cur) + 1;
        seg += ':nth-child(' + idx + ')';
      }
      parts.unshift(seg);
      cur = parent;
    }
    return parts.join(' > ');
  };

  // 1. Detect radio buttons
  const candidates = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'));
  const radios = [];
  const seen = new Set();

  candidates.forEach((el, index) => {
    if (seen.has(el)) return;
    seen.add(el);

    const isNative = el.tagName === 'INPUT' && el.type === 'radio';
    const labelEl = isNative ? getLabelForInput(el) : el.closest('label');

    const elVisible = isElemVisible(el);
    const labelVisible = isElemVisible(labelEl);
    const visible = elVisible || labelVisible;
    if (!visible) return;

    const elRect = el.getBoundingClientRect();
    const clickTarget = (elVisible && elRect.width >= 4 && elRect.height >= 4) ? el : (labelEl || el);
    const rect = clickTarget.getBoundingClientRect();
    const checked = isNative
      ? Boolean(el.checked)
      : el.getAttribute('aria-checked') === 'true';
    const disabled = Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true');
    const label = getLabelText(el, labelEl);
    const id = el.id
      ? 'id:' + el.id
      : 'idx:' + index + ':' + (el.name || (isNative ? 'native' : 'custom'));

    const rowFeedback = (() => {
      let cur = clickTarget;
      for (let depth = 0; cur && depth < 6; depth++, cur = cur.parentElement) {
        const cls = (cur.className && typeof cur.className === 'string') ? cur.className.toLowerCase() : '';
        if (/\\b(incorrect|wrong|error|danger|invalid)\\b/.test(cls)) return 'red';
        if (/\\b(correct|is-correct|success|right|valid)\\b/.test(cls)) return 'green';
        const style = window.getComputedStyle(cur);
        const parseC = (s) => {
          const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?/i.exec(s || '');
          if (!m || (m[4] !== undefined && parseFloat(m[4]) === 0)) return null;
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
        };
        const cols = [
          parseC(style.borderColor),
          parseC(style.borderTopColor),
          parseC(style.borderRightColor),
          parseC(style.borderBottomColor),
          parseC(style.borderLeftColor),
          parseC(style.outlineColor),
          parseC(style.backgroundColor),
          parseC(style.boxShadow),
        ];
        for (const c of cols) {
          if (c && c.g >= 80 && c.g >= c.r + 5 && c.g >= c.b + 5) return 'green';
          if (c && c.r >= 130 && c.r >= c.g + 12 && c.r >= c.b + 12 && c.g - c.b < 25) return 'red';
        }
        // Also check direct child icons/badges in the row (depth 1..2)
        if (depth >= 1 && depth <= 2) {
          const children = cur.querySelectorAll('svg, i, span, div');
          for (let ci = 0; ci < Math.min(children.length, 8); ci++) {
            const cs = window.getComputedStyle(children[ci]);
            const cc = [parseC(cs.color), parseC(cs.backgroundColor), parseC(cs.borderColor)];
            for (const c of cc) {
              if (c && c.g >= 80 && c.g >= c.r + 12 && c.g >= c.b + 12) return 'green';
            }
          }
        }
      }
      return null;
    })();

    radios.push({
      id,
      kind: isNative ? 'native' : 'custom',
      checked,
      disabled,
      interactable: !disabled,
      visible,
      label,
      feedbackColor: rowFeedback,
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      selector: getCssPath(clickTarget),
    });
  });

  // 2. Detect Review Answer & Next buttons
  const findActionButton = (patterns) => {
    const btns = Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"], [role="button"], a.btn'));
    for (const pattern of patterns) {
      for (const btn of btns) {
        if (!isElemVisible(btn)) continue;
        const text = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim();
        if (pattern.test(text)) {
          const rect = btn.getBoundingClientRect();
          const disabled = Boolean(btn.disabled || btn.getAttribute('aria-disabled') === 'true');
          return {
            found: true,
            text,
            disabled,
            interactable: !disabled,
            visible: true,
            x: Math.round(rect.left + rect.width / 2),
            y: Math.round(rect.top + rect.height / 2),
            selector: getCssPath(btn),
          };
        }
      }
    }
    return { found: false, text: '', disabled: false, interactable: false, visible: false, selector: '' };
  };

  const reviewButton = findActionButton([/^review\\s*answer$/i, /review\\s*answer/i, /^check\\s*answer$/i, /^review$/i]);
  const nextButton = findActionButton([/^next$/i, /^next\\s*question$/i, /next/i, /^continue$/i]);

  // 3. Detect Green (correct) and Red (incorrect) feedback via selected option container, feedback els, or CSS colors
  const parseRgb = (str) => {
    const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?/i.exec(str || '');
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  };

  const isGreenCss = (rgb) =>
    Boolean(rgb && rgb.g >= 80 && rgb.g >= rgb.r + 5 && rgb.g >= rgb.b + 5);
  const isRedCss = (rgb) =>
    Boolean(
      rgb &&
        rgb.r >= 130 &&
        rgb.r >= rgb.g + 12 &&
        rgb.r >= rgb.b + 12 &&
        rgb.g - rgb.b < 25
    );

  const checkElementColors = (el) => {
    if (!el || !isElemVisible(el)) return null;
    const style = window.getComputedStyle(el);
    const colors = [
      parseRgb(style.borderColor),
      parseRgb(style.borderTopColor),
      parseRgb(style.borderLeftColor),
      parseRgb(style.backgroundColor),
      parseRgb(style.color),
      parseRgb(style.boxShadow),
    ];
    for (const c of colors) {
      if (isGreenCss(c)) return 'green';
      if (isRedCss(c)) return 'red';
    }
    return null;
  };

  let greenFeedback = { detected: false, reason: null, text: '' };
  let redFeedback = { detected: false, reason: null, text: '' };

  // 3a. Check the currently checked radio button's option row & its parent/children
  const checkedRadio = radios.find((r) => r.checked);
  if (checkedRadio) {
    let rowEl = null;
    if (checkedRadio.id && checkedRadio.id.startsWith('id:')) {
      rowEl = document.getElementById(checkedRadio.id.slice(3));
    }
    if (!rowEl && checkedRadio.selector) {
      rowEl = document.querySelector(checkedRadio.selector);
    }
    let cur = rowEl;
    for (let depth = 0; cur && depth < 6; depth++, cur = cur.parentElement) {
      const cls = (cur.className && typeof cur.className === 'string') ? cur.className.toLowerCase() : '';
      if (/\\b(incorrect|wrong|error|danger|invalid)\\b/.test(cls)) {
        redFeedback = { detected: true, reason: 'Option row class', text: checkedRadio.label.slice(0, 60) };
        break;
      }
      if (/\\b(correct|is-correct|success|right|valid)\\b/.test(cls)) {
        greenFeedback = { detected: true, reason: 'Option row class', text: checkedRadio.label.slice(0, 60) };
        break;
      }
      const colorHit = checkElementColors(cur);
      if (colorHit === 'green') {
        greenFeedback = { detected: true, reason: 'Option row green CSS', text: checkedRadio.label.slice(0, 60) };
        break;
      }
      if (colorHit === 'red') {
        redFeedback = { detected: true, reason: 'Option row red CSS', text: checkedRadio.label.slice(0, 60) };
        break;
      }
    }
  }

  // 3b. Check dedicated feedback / alert / explanation elements
  if (!greenFeedback.detected && !redFeedback.detected) {
    const feedbackEls = Array.from(document.querySelectorAll(
      '[role="alert"], [role="status"], [aria-live], .feedback, .alert, .result, .explanation, .correct, .is-correct, .incorrect, .wrong, .success, .text-success, .bg-success, [class*="correct"], [class*="success"], [class*="wrong"], [class*="error"], [data-status], [data-correct]'
    ));

    for (const el of feedbackEls) {
      if (!isElemVisible(el)) continue;
      const cls = (el.className && typeof el.className === 'string') ? el.className.toLowerCase() : '';
      const dataCorrect = el.getAttribute('data-correct');
      const dataStatus = (el.getAttribute('data-status') || '').toLowerCase();
      const txt = (el.innerText || '').trim();

      if (
        dataCorrect === 'false' ||
        dataStatus === 'incorrect' ||
        dataStatus === 'wrong' ||
        /\\b(incorrect|wrong|error|danger)\\b/.test(cls)
      ) {
        redFeedback = { detected: true, reason: 'DOM class/attribute', text: txt.slice(0, 80) };
        break;
      }

      if (
        dataCorrect === 'true' ||
        dataStatus === 'correct' ||
        dataStatus === 'success' ||
        /\\b(correct|is-correct|success|text-success|bg-success)\\b/.test(cls)
      ) {
        greenFeedback = { detected: true, reason: 'DOM class/attribute', text: txt.slice(0, 80) };
        break;
      }

      const colorHit = checkElementColors(el);
      if (colorHit === 'green') {
        greenFeedback = { detected: true, reason: 'CSS green style', text: txt.slice(0, 80) };
        break;
      }
      if (colorHit === 'red') {
        redFeedback = { detected: true, reason: 'CSS red style', text: txt.slice(0, 80) };
        break;
      }

      if (/\\b(incorrect|wrong answer|try again)\\b/i.test(txt)) {
        redFeedback = { detected: true, reason: 'Feedback text', text: txt.slice(0, 80) };
        break;
      }
      if (/\\b(correct|well done|right answer)\\b/i.test(txt) && !/\\bincorrect\\b/i.test(txt)) {
        greenFeedback = { detected: true, reason: 'Feedback text', text: txt.slice(0, 80) };
        break;
      }
    }
  }

  // 4. Compute question key for detecting question changes
  const headingEl = document.querySelector('h1, h2, h3, .question, .question-text, [class*="question"]');
  const questionText = headingEl ? (headingEl.innerText || '').trim().slice(0, 120) : '';
  const signature = radios.map((r) => r.id + '|' + r.label.slice(0, 40)).join(';;');
  const questionKey = questionText + '##' + signature;

  return {
    radios,
    reviewButton,
    nextButton,
    greenFeedback,
    redFeedback,
    questionText,
    signature,
    questionKey,
  };
})()`;

/**
 * Generates a browser-context script to click a specific element by id or CSS selector.
 * @param {string} id
 * @param {string} selector
 * @returns {string}
 */
function buildDomClickScript(id, selector) {
  return `(() => {
    const safeSelector = ${JSON.stringify(selector || '')};
    const targetId = ${JSON.stringify(id || '')};
    let el = null;
    if (targetId && targetId.startsWith('id:')) {
      el = document.getElementById(targetId.slice(3));
    }
    if (!el && safeSelector) {
      el = document.querySelector(safeSelector);
    }
    if (!el) return { ok: false, reason: 'Element not found' };
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const evtOpts = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
    el.dispatchEvent(new MouseEvent('mousedown', evtOpts));
    el.dispatchEvent(new MouseEvent('mouseup', evtOpts));
    el.click();
    return { ok: true, x: Math.round(cx), y: Math.round(cy) };
  })()`;
}

module.exports = {
  DOM_INSPECT_SCRIPT,
  buildDomClickScript,
  isDomRadioEligible,
  computeDomRadioSignature,
};

  };
  factories['core/mouseGuard'] = function (module, exports, require) {
'use strict';

class MouseGuard {
  /**
   * @param {{moveThresholdPx?: number, settleMs?: number}} [options]
   */
  constructor(options = {}) {
    this.moveThresholdPx = options.moveThresholdPx ?? 10;
    this.settleMs = options.settleMs ?? 120;
    this.active = false;
    this.paused = false;
    this.isAutomatedMove = false;
    this.suppressUntil = 0;
    this.lastPoint = null;
  }

  start(initialPoint) {
    this.active = true;
    this.paused = false;
    this.isAutomatedMove = false;
    this.suppressUntil = 0;
    this.lastPoint = initialPoint ? { x: initialPoint.x, y: initialPoint.y } : null;
  }

  stop() {
    this.active = false;
    this.paused = false;
    this.isAutomatedMove = false;
    this.suppressUntil = 0;
    this.lastPoint = null;
  }

  resume(currentPoint) {
    this.paused = false;
    this.isAutomatedMove = false;
    this.suppressUntil = 0;
    if (currentPoint) {
      this.lastPoint = { x: currentPoint.x, y: currentPoint.y };
    }
  }

  beginAutomatedMove() {
    this.isAutomatedMove = true;
  }

  endAutomatedMove(currentPoint, now = Date.now()) {
    this.isAutomatedMove = false;
    this.suppressUntil = now + this.settleMs;
    if (currentPoint) {
      this.lastPoint = { x: currentPoint.x, y: currentPoint.y };
    }
  }

  /**
   * Checks whether the cursor moved manually since the last check.
   * @param {{x: number, y: number}} currentPoint
   * @param {number} [now]
   * @returns {{manualMove: boolean, dist?: number}}
   */
  checkCursor(currentPoint, now = Date.now()) {
    if (!this.active || this.paused || !currentPoint) {
      return { manualMove: false };
    }

    if (this.isAutomatedMove || now < this.suppressUntil) {
      this.lastPoint = { x: currentPoint.x, y: currentPoint.y };
      return { manualMove: false };
    }

    if (!this.lastPoint) {
      this.lastPoint = { x: currentPoint.x, y: currentPoint.y };
      return { manualMove: false };
    }

    const dist = Math.hypot(currentPoint.x - this.lastPoint.x, currentPoint.y - this.lastPoint.y);
    if (dist > this.moveThresholdPx) {
      this.paused = true;
      return { manualMove: true, dist };
    }

    this.lastPoint = { x: currentPoint.x, y: currentPoint.y };
    return { manualMove: false };
  }
}

module.exports = {
  MouseGuard,
};

  };
  factories['core/stateMachine'] = function (module, exports, require) {
'use strict';

const { STATES, DEFAULT_COLORS, DEFAULT_CONFIG } = require('../shared/constants');
const { findColorRegionCenter } = require('./colorDetector');

const ATTEMPT_STATES = {
  1: { select: STATES.SELECT_OPTION_1, review: STATES.REVIEW_OPTION_1, check: STATES.CHECK_RESULT_1 },
  2: { select: STATES.SELECT_OPTION_2, review: STATES.REVIEW_OPTION_2, check: STATES.CHECK_RESULT_2 },
  3: { select: STATES.SELECT_OPTION_3, review: STATES.REVIEW_OPTION_3, check: STATES.CHECK_RESULT_3 },
  4: { select: STATES.SELECT_OPTION_4, review: STATES.REVIEW_OPTION_4, check: STATES.CHECK_RESULT_4 },
};

class AutomationStateMachine {
  constructor(options = {}) {
    this.colors = {
      GREEN: { ...DEFAULT_COLORS.GREEN, ...(options.colors?.GREEN || {}) },
    };

    this.config = {
      ...DEFAULT_CONFIG,
      ...(options.config || {}),
    };

    this.onStateChange = options.onStateChange || (() => {});
    this.onLog = options.onLog || (() => {});

    this.state = STATES.IDLE;
    this.pausedFromState = null;
    this.pauseReason = null;
    this.stateEnteredAt = 0;

    // Dashboard counters & statuses
    this.questionNumber = 1;
    this.currentAttempt = 0;
    this.selectedOption = null;
    this.reviewStatus = 'Pending';
    this.greenStatus = 'Not Checked';
    this.nextButtonStatus = 'Unknown';
    this.successCount = 0;
    this.failedCount = 0;

    // Detected DOM elements for current question
    this.detectedOptions = [];
    this.reviewButton = null;
    this.nextButton = null;
    this.currentQuestionKey = null;

    // Per-attempt / per-question duplicate prevention flags
    this.optionClickedForAttempt = false;
    this.optionClickedAt = 0;
    this.reviewClickedForAttempt = false;
    this.nextClicked = false;
    this.attemptsLog = [];
  }

  updateConfig(partialConfig = {}) {
    this.config = { ...this.config, ...partialConfig };
  }

  updateColors(partialColors = {}) {
    if (partialColors.GREEN) {
      this.colors.GREEN = { ...this.colors.GREEN, ...partialColors.GREEN };
    }
  }

  getDashboard() {
    return {
      state: this.state,
      questionNumber: this.questionNumber,
      currentAttempt: this.currentAttempt,
      selectedOption: this.selectedOption,
      reviewStatus: this.reviewStatus,
      greenStatus: this.greenStatus,
      nextButtonStatus: this.nextButtonStatus,
      successCount: this.successCount,
      failedCount: this.failedCount,
      pauseReason: this.pauseReason,
    };
  }

  start(now = Date.now()) {
    this.questionNumber = 1;
    this.successCount = 0;
    this.failedCount = 0;
    this.pausedFromState = null;
    this.pauseReason = null;
    this._resetQuestionData();
    this._transition(STATES.INITIALIZE, now, 'Automation started');
  }

  stop(reason = 'Stopped by user') {
    this.pausedFromState = null;
    this.pauseReason = null;
    if (this.state !== STATES.IDLE) {
      this._transition(STATES.IDLE, Date.now(), reason);
    }
  }

  pause(reason = 'Paused by user', now = Date.now()) {
    if (this.state === STATES.IDLE || this.state === STATES.PAUSED) {
      return;
    }
    this.pausedFromState = this.state;
    this.pauseReason = reason;
    this._transition(STATES.PAUSED, now, reason);
  }

  resume(now = Date.now()) {
    if (this.state !== STATES.PAUSED) {
      return;
    }
    const targetState = this.pausedFromState || STATES.DETECT_ELEMENTS;
    this.pausedFromState = null;
    this.pauseReason = null;
    this._transition(targetState, now, `Resumed to ${targetState}`);
  }

  _resetQuestionData() {
    this.currentAttempt = 0;
    this.selectedOption = null;
    this.reviewStatus = 'Pending';
    this.greenStatus = 'Not Checked';
    this.nextButtonStatus = 'Unknown';
    this.detectedOptions = [];
    this.reviewButton = null;
    this.nextButton = null;
    this.currentQuestionKey = null;
    this.optionClickedForAttempt = false;
    this.optionClickedAt = 0;
    this.reviewClickedForAttempt = false;
    this.nextClicked = false;
    this.attemptsLog = [];
  }

  _transition(nextState, now, reason) {
    const prevState = this.state;
    this.state = nextState;
    this.stateEnteredAt = now;
    this.onStateChange(nextState, prevState, reason);
    if (reason) {
      this.onLog('info', `[${nextState}] ${reason}`);
    }
  }

  _parseAttemptState() {
    for (const [kStr, map] of Object.entries(ATTEMPT_STATES)) {
      const k = Number(kStr);
      if (this.state === map.select) return { attempt: k, phase: 'SELECT' };
      if (this.state === map.review) return { attempt: k, phase: 'REVIEW' };
      if (this.state === map.check) return { attempt: k, phase: 'CHECK' };
    }
    return null;
  }

  /**
   * Processes one DOM snapshot (and optional RGB fallback buffer for green feedback)
   * according to the 20-state sequential browser automation workflow.
   *
   * @param {object} frame
   * @param {object|null} [frame.domSnapshot]
   * @param {Uint8Array|Uint8ClampedArray} [frame.rgbaBuffer] - Optional RGB fallback buffer for Green detection
   * @param {number} [frame.width]
   * @param {number} [frame.height]
   * @param {number} [now]
   */
  step(frame, now = Date.now()) {
    const emptyResult = (extra = {}) => ({
      state: this.state,
      domClick: null,
      dashboard: this.getDashboard(),
      ...extra,
    });

    if (this.state === STATES.IDLE || this.state === STATES.PAUSED || !frame) {
      return emptyResult();
    }

    const { domSnapshot, rgbaBuffer, width, height } = frame;
    const { tolerance, minClusterPixels, stateTimeoutMs, greenWaitTimeoutMs, uiUpdateDelayMs } =
      this.config;

    // 1. INITIALIZE
    if (this.state === STATES.INITIALIZE) {
      this._resetQuestionData();
      this._transition(
        STATES.DETECT_ELEMENTS,
        now,
        `Question #${this.questionNumber}: Detecting 4 radio options, Review Answer, and Next`
      );
      return emptyResult();
    }

    // 2. DETECT_ELEMENTS
    if (this.state === STATES.DETECT_ELEMENTS) {
      if (domSnapshot && Array.isArray(domSnapshot.radios) && domSnapshot.radios.length > 0) {
        const interactableRadios = domSnapshot.radios.filter((r) => r.visible && r.interactable);
        const revBtn = domSnapshot.reviewButton;
        const nxtBtn = domSnapshot.nextButton;

        this.reviewStatus = revBtn && revBtn.found ? (revBtn.disabled ? 'Disabled' : 'Ready') : 'Missing';
        this.nextButtonStatus = nxtBtn && nxtBtn.found ? (nxtBtn.disabled ? 'Disabled' : 'Ready') : 'Missing';

        if (interactableRadios.length > 0 && revBtn && revBtn.found && nxtBtn && nxtBtn.found) {
          this.detectedOptions = interactableRadios.slice(0, 4);
          this.reviewButton = revBtn;
          this.nextButton = nxtBtn;
          this.currentQuestionKey = domSnapshot.questionKey || domSnapshot.signature;

          this.onLog(
            'info',
            `Question #${this.questionNumber}: Detected ${this.detectedOptions.length} options, Review("${revBtn.text}"), Next("${nxtBtn.text}")`
          );
          this.optionClickedForAttempt = false;
          this._transition(STATES.SELECT_OPTION_1, now, 'Starting Attempt 1/4');
          return emptyResult();
        }
      }

      if (now - this.stateEnteredAt >= stateTimeoutMs) {
        this.onLog('warn', `DETECT_ELEMENTS timed out after ${stateTimeoutMs}ms; retrying...`);
        this.stateEnteredAt = now;
      }
      return emptyResult();
    }

    // 3. SELECT_OPTION_k / REVIEW_OPTION_k / CHECK_RESULT_k
    const attemptInfo = this._parseAttemptState();
    if (attemptInfo) {
      const { attempt, phase } = attemptInfo;
      this.currentAttempt = attempt;

      // --- SELECT_OPTION_k ---
      if (phase === 'SELECT') {
        const option = this.detectedOptions[attempt - 1];
        if (!option) {
          this.onLog('warn', `Option ${attempt}/4 not found. Marking question as FAILED.`);
          this._transition(STATES.FAILED, now, `Missing option ${attempt}`);
          return emptyResult();
        }

        if (this.optionClickedForAttempt) {
          if (now - this.optionClickedAt < uiUpdateDelayMs) {
            return emptyResult();
          }

          let confirmed = false;
          if (domSnapshot && Array.isArray(domSnapshot.radios)) {
            const liveOpt = domSnapshot.radios.find((r) => r.id === option.id);
            confirmed = liveOpt ? liveOpt.checked : false;
          }

          if (!confirmed) {
            this.onLog(
              'warn',
              `Option ${attempt}/4 selection not confirmed via DOM; proceeding to Review.`
            );
          } else {
            this.onLog('info', `Option ${attempt}/4 selection confirmed.`);
          }

          this.reviewClickedForAttempt = false;
          this._transition(
            ATTEMPT_STATES[attempt].review,
            now,
            `Option ${attempt}/4 selected -> Review Answer`
          );
          return emptyResult();
        }

        this.optionClickedForAttempt = true;
        this.optionClickedAt = now;
        this.selectedOption = {
          index: attempt,
          label: option.label || `Option ${attempt}`,
          id: option.id,
        };
        this.attemptsLog.push({ attempt, option: this.selectedOption.label, timestamp: now });

        this.onLog(
          'action',
          `Attempt ${attempt}/4: Clicking DOM option "${this.selectedOption.label}"`
        );
        const domClick = {
          id: option.id,
          selector: option.selector,
          label: this.selectedOption.label,
          kind: option.kind || 'radio',
        };

        if (uiUpdateDelayMs <= 0) {
          this.reviewClickedForAttempt = false;
          this._transition(ATTEMPT_STATES[attempt].review, now, `Option ${attempt}/4 -> Review`);
        }
        return emptyResult({ domClick });
      }

      // --- REVIEW_OPTION_k ---
      if (phase === 'REVIEW') {
        if (this.reviewClickedForAttempt) {
          return emptyResult();
        }

        const revBtn =
          domSnapshot && domSnapshot.reviewButton && domSnapshot.reviewButton.found
            ? domSnapshot.reviewButton
            : this.reviewButton;

        if (!revBtn || !revBtn.found || revBtn.disabled) {
          if (now - this.stateEnteredAt >= stateTimeoutMs) {
            this.onLog('warn', `Review Answer button unavailable for Attempt ${attempt}/4.`);
            this._transition(STATES.FAILED, now, 'Review Answer button missing');
          }
          return emptyResult();
        }

        this.reviewClickedForAttempt = true;
        this.reviewStatus = 'Clicked';
        this.greenStatus = 'Checking...';
        this.onLog('action', `Attempt ${attempt}/4: Clicking Review Answer ("${revBtn.text}")`);
        this._transition(
          ATTEMPT_STATES[attempt].check,
          now,
          `Waiting for feedback & checking Green (${attempt}/4)`
        );
        return emptyResult({
          domClick: {
            id: null,
            selector: revBtn.selector,
            label: revBtn.text,
            kind: 'button',
          },
        });
      }

      // --- CHECK_RESULT_k ---
      if (phase === 'CHECK') {
        if (now - this.stateEnteredAt < uiUpdateDelayMs) {
          return emptyResult();
        }

        // Primary: Check the attempted option row's own feedbackColor (works even if custom radio doesn't set .checked)
        if (domSnapshot && Array.isArray(domSnapshot.radios)) {
          const attemptedOpt =
            (this.selectedOption &&
              domSnapshot.radios.find((r) => r.id === this.selectedOption.id)) ||
            domSnapshot.radios[attempt - 1];
          if (attemptedOpt && attemptedOpt.feedbackColor === 'green') {
            this.greenStatus = 'Detected (DOM)';
            this.onLog(
              'action',
              `GREEN detected on Option ${attempt}/4 ("${attemptedOpt.label}")!`
            );
            this._transition(STATES.SUCCESS, now, `Question #${this.questionNumber} succeeded!`);
            return emptyResult();
          }
          if (attemptedOpt && attemptedOpt.feedbackColor === 'red') {
            this.greenStatus = 'Red (Incorrect)';
            this.onLog(
              'info',
              `RED (incorrect) detected on Option ${attempt}/4 ("${attemptedOpt.label}").`
            );
            if (attempt < 4) {
              this.optionClickedForAttempt = false;
              this.reviewClickedForAttempt = false;
              this._transition(
                ATTEMPT_STATES[attempt + 1].select,
                now,
                `Moving to Attempt ${attempt + 1}/4`
              );
            } else {
              this._transition(STATES.FAILED, now, 'All 4 options failed (Red feedback)');
            }
            return emptyResult();
          }
        }

        // Primary: DOM green feedback detection
        if (domSnapshot && domSnapshot.greenFeedback && domSnapshot.greenFeedback.detected) {
          this.greenStatus = 'Detected (DOM)';
          this.onLog(
            'action',
            `GREEN detected via DOM (${domSnapshot.greenFeedback.reason}) on Attempt ${attempt}/4!`
          );
          this._transition(STATES.SUCCESS, now, `Question #${this.questionNumber} succeeded!`);
          return emptyResult();
        }

        // Primary: DOM red (incorrect) feedback detection -> advance immediately to next option
        if (domSnapshot && domSnapshot.redFeedback && domSnapshot.redFeedback.detected) {
          this.greenStatus = 'Red (Incorrect)';
          this.onLog(
            'info',
            `RED (incorrect) detected via DOM (${domSnapshot.redFeedback.reason}) on Attempt ${attempt}/4.`
          );
          if (attempt < 4) {
            this.optionClickedForAttempt = false;
            this.reviewClickedForAttempt = false;
            this._transition(
              ATTEMPT_STATES[attempt + 1].select,
              now,
              `Moving to Attempt ${attempt + 1}/4`
            );
          } else {
            this._transition(STATES.FAILED, now, 'All 4 options failed (Red feedback)');
          }
          return emptyResult();
        }

        // Fallback: RGB green detection if DOM feedback detection did not trigger
        if (rgbaBuffer && width > 0 && height > 0) {
          const greenMatch = findColorRegionCenter(
            rgbaBuffer,
            width,
            height,
            this.colors.GREEN,
            tolerance,
            { minClusterPixels }
          );
          if (greenMatch) {
            this.greenStatus = 'Detected (RGB)';
            this.onLog(
              'action',
              `GREEN detected via RGB(${greenMatch.rgb.r},${greenMatch.rgb.g},${greenMatch.rgb.b}) fallback on Attempt ${attempt}/4!`
            );
            this._transition(STATES.SUCCESS, now, `Question #${this.questionNumber} succeeded!`);
            return emptyResult();
          }
        }

        if (now - this.stateEnteredAt >= uiUpdateDelayMs + greenWaitTimeoutMs) {
          this.greenStatus = 'Not Detected';
          this.onLog('info', `No Green or Red feedback detected within ${greenWaitTimeoutMs}ms on Attempt ${attempt}/4.`);
          if (attempt < 4) {
            this.optionClickedForAttempt = false;
            this.reviewClickedForAttempt = false;
            this._transition(
              ATTEMPT_STATES[attempt + 1].select,
              now,
              `Moving to Attempt ${attempt + 1}/4`
            );
          } else {
            this._transition(STATES.FAILED, now, 'All 4 options failed to produce Green feedback');
          }
        }
        return emptyResult();
      }
    }

    // 4. SUCCESS
    if (this.state === STATES.SUCCESS) {
      if (now - this.stateEnteredAt < uiUpdateDelayMs) {
        return emptyResult();
      }
      this.successCount++;
      this.nextClicked = false;
      this._transition(STATES.CLICK_NEXT, now, `Question #${this.questionNumber} SUCCESS -> Clicking Next`);
      return emptyResult();
    }

    // 5. CLICK_NEXT
    if (this.state === STATES.CLICK_NEXT) {
      if (this.nextClicked) {
        return emptyResult();
      }

      const nxtBtn =
        domSnapshot && domSnapshot.nextButton && domSnapshot.nextButton.found
          ? domSnapshot.nextButton
          : this.nextButton;

      if (!nxtBtn || !nxtBtn.found || nxtBtn.disabled) {
        if (now - this.stateEnteredAt >= stateTimeoutMs) {
          this.nextButtonStatus = 'Missing';
          this.onLog('warn', 'Next button unavailable or disabled.');
          this.pause('Next button unavailable', now);
        }
        return emptyResult();
      }

      this.nextClicked = true;
      this.nextButtonStatus = 'Clicked';
      this.onLog('action', `Clicking Next ("${nxtBtn.text}")`);
      this._transition(STATES.WAIT_FOR_NEXT_QUESTION, now, 'Waiting for next question to load');
      return emptyResult({
        domClick: {
          id: null,
          selector: nxtBtn.selector,
          label: nxtBtn.text,
          kind: 'button',
        },
      });
    }

    // 6. WAIT_FOR_NEXT_QUESTION
    if (this.state === STATES.WAIT_FOR_NEXT_QUESTION) {
      if (now - this.stateEnteredAt < uiUpdateDelayMs) {
        return emptyResult();
      }

      if (
        domSnapshot &&
        domSnapshot.questionKey &&
        domSnapshot.questionKey !== this.currentQuestionKey &&
        domSnapshot.radios.length > 0
      ) {
        this._transition(STATES.RESET, now, 'New question loaded -> Resetting');
        return emptyResult();
      }

      if (now - this.stateEnteredAt >= stateTimeoutMs) {
        this.onLog('warn', 'Timeout waiting for next question; resetting to detect elements.');
        this._transition(STATES.RESET, now, 'Next question wait timeout -> Resetting');
      }
      return emptyResult();
    }

    // 7. RESET
    if (this.state === STATES.RESET) {
      this.questionNumber++;
      this._resetQuestionData();
      this._transition(
        STATES.DETECT_ELEMENTS,
        now,
        `Starting Question #${this.questionNumber}`
      );
      return emptyResult();
    }

    // 8. FAILED
    if (this.state === STATES.FAILED) {
      this.failedCount++;
      this.onLog(
        'error',
        `Question #${this.questionNumber} FAILED after ${this.attemptsLog.length} attempt(s).`
      );
      if (this.config.failurePolicy === 'skip') {
        this.nextClicked = false;
        this._transition(STATES.CLICK_NEXT, now, 'Failure policy=skip -> Clicking Next');
      } else {
        this.pause(`Question #${this.questionNumber} FAILED (all options failed)`, now);
      }
      return emptyResult();
    }

    return emptyResult();
  }
}

module.exports = {
  AutomationStateMachine,
};

  };
  global.McqEboxCore = {
    constants: load('shared/constants'),
    colorDetector: load('core/colorDetector'),
    domRadioInspector: load('core/domRadioInspector'),
    mouseGuard: load('core/mouseGuard'),
    stateMachine: load('core/stateMachine'),
  };
})(window);