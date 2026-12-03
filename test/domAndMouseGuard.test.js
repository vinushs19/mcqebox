'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isDomRadioEligible, computeDomRadioSignature } = require('../src/core/domRadioInspector');
const { MouseGuard } = require('../src/core/mouseGuard');

test('isDomRadioEligible filters checked, invisible, disabled, and already-clicked radios', () => {
  const clicked = new Set(['id:opt1']);
  assert.equal(isDomRadioEligible({ id: 'id:opt1', checked: false, visible: true }, clicked), false);
  assert.equal(isDomRadioEligible({ id: 'id:opt2', checked: true, visible: true }, clicked), false);
  assert.equal(isDomRadioEligible({ id: 'id:opt3', checked: false, visible: false }, clicked), false);
  assert.equal(isDomRadioEligible({ id: 'id:opt4', checked: false, visible: true, disabled: true }, clicked), false);
  assert.equal(isDomRadioEligible({ id: 'id:opt5', checked: false, visible: true }, clicked), true);
});

test('computeDomRadioSignature produces stable signature', () => {
  const sig = computeDomRadioSignature([
    { id: 'id:a', label: 'Alpha' },
    { id: 'id:b', label: 'Beta' },
  ]);
  assert.equal(sig, 'id:a|Alpha;;id:b|Beta');
});

test('MouseGuard detects manual movement, ignores automated moves, and requires resume', () => {
  const guard = new MouseGuard({ moveThresholdPx: 10, settleMs: 100 });
  guard.start({ x: 100, y: 100 });

  assert.equal(guard.checkCursor({ x: 104, y: 103 }, 1000).manualMove, false);

  guard.beginAutomatedMove();
  assert.equal(guard.checkCursor({ x: 500, y: 500 }, 1050).manualMove, false);
  guard.endAutomatedMove({ x: 500, y: 500 }, 1100);
  assert.equal(guard.checkCursor({ x: 505, y: 505 }, 1150).manualMove, false);

  const res = guard.checkCursor({ x: 600, y: 500 }, 1300);
  assert.equal(res.manualMove, true);
  assert.equal(guard.paused, true);

  assert.equal(guard.checkCursor({ x: 700, y: 500 }, 1400).manualMove, false);
  guard.resume({ x: 700, y: 500 });
  assert.equal(guard.paused, false);
  assert.equal(guard.checkCursor({ x: 702, y: 502 }, 1500).manualMove, false);
});
