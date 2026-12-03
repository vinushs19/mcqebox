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
