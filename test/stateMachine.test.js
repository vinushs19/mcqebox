'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { STATES } = require('../src/shared/constants');
const { AutomationStateMachine } = require('../src/core/stateMachine');

function makeDomSnapshot({
  questionKey = 'Q1',
  checkedIndex = -1,
  greenDetected = false,
  redDetected = false,
} = {}) {
  const radios = [0, 1, 2, 3].map((i) => ({
    id: `id:opt${i + 1}`,
    kind: i % 2 === 0 ? 'native' : 'custom',
    checked: i === checkedIndex,
    disabled: false,
    interactable: true,
    visible: true,
    label: `Option ${i + 1}`,
    x: 20,
    y: 20 + i * 30,
    selector: `#opt${i + 1}`,
  }));

  return {
    radios,
    reviewButton: { found: true, text: 'Review Answer', disabled: false, interactable: true, visible: true, x: 50, y: 150, selector: '#review' },
    nextButton: { found: true, text: 'Next', disabled: false, interactable: true, visible: true, x: 120, y: 150, selector: '#next' },
    greenFeedback: { detected: greenDetected, reason: greenDetected ? 'DOM class' : null, text: '' },
    redFeedback: { detected: redDetected, reason: redDetected ? 'Option row red CSS' : null, text: '' },
    questionKey,
    signature: radios.map((r) => r.id).join(';'),
  };
}

test('20-state sequential DOM workflow: attempts 1 -> 2 -> 3 (Green!) -> SUCCESS -> CLICK_NEXT -> WAIT_FOR_NEXT_QUESTION -> RESET', () => {
  const transitions = [];
  const sm = new AutomationStateMachine({
    config: { uiUpdateDelayMs: 100, greenWaitTimeoutMs: 200, stateTimeoutMs: 5000 },
    onStateChange: (next) => transitions.push(next),
  });

  sm.start(1000);
  assert.equal(sm.state, STATES.INITIALIZE);

  // INITIALIZE -> DETECT_ELEMENTS
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1000);
  assert.equal(sm.state, STATES.DETECT_ELEMENTS);

  // DETECT_ELEMENTS -> SELECT_OPTION_1
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1010);
  assert.equal(sm.state, STATES.SELECT_OPTION_1);

  // Attempt 1: Click Option 1 -> wait uiUpdateDelayMs -> REVIEW_OPTION_1 -> CHECK_RESULT_1 -> No Green -> SELECT_OPTION_2
  const r1 = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1020);
  assert.equal(r1.domClick.id, 'id:opt1');
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0 }) }, 1150);
  assert.equal(sm.state, STATES.REVIEW_OPTION_1);

  const rev1 = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0 }) }, 1160);
  assert.equal(rev1.domClick.selector, '#review');
  assert.equal(sm.state, STATES.CHECK_RESULT_1);

  // After greenWaitTimeoutMs without green -> SELECT_OPTION_2
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0, greenDetected: false }) }, 1500);
  assert.equal(sm.state, STATES.SELECT_OPTION_2);

  // Attempt 2: Option 2 -> Review -> No Green -> SELECT_OPTION_3
  const r2 = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0 }) }, 1510);
  assert.equal(r2.domClick.id, 'id:opt2');
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 1 }) }, 1650);
  assert.equal(sm.state, STATES.REVIEW_OPTION_2);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 1 }) }, 1660);
  assert.equal(sm.state, STATES.CHECK_RESULT_2);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 1, greenDetected: false }) }, 2000);
  assert.equal(sm.state, STATES.SELECT_OPTION_3);

  // Attempt 3: Option 3 -> Review -> GREEN DETECTED -> SUCCESS!
  const r3 = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 1 }) }, 2010);
  assert.equal(r3.domClick.id, 'id:opt3');
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 2 }) }, 2150);
  assert.equal(sm.state, STATES.REVIEW_OPTION_3);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 2 }) }, 2160);
  assert.equal(sm.state, STATES.CHECK_RESULT_3);

  // Green detected after uiUpdateDelayMs
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 2, greenDetected: true }) }, 2300);
  assert.equal(sm.state, STATES.SUCCESS);

  // SUCCESS -> CLICK_NEXT
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 2, greenDetected: true }) }, 2450);
  assert.equal(sm.state, STATES.CLICK_NEXT);
  assert.equal(sm.successCount, 1);

  // CLICK_NEXT -> WAIT_FOR_NEXT_QUESTION
  const nxt = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 2, greenDetected: true }) }, 2460);
  assert.equal(nxt.domClick.selector, '#next');
  assert.equal(sm.state, STATES.WAIT_FOR_NEXT_QUESTION);

  // New question Q2 loads -> RESET -> DETECT_ELEMENTS
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q2', checkedIndex: -1, greenDetected: false }) }, 2600);
  assert.equal(sm.state, STATES.RESET);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q2', checkedIndex: -1, greenDetected: false }) }, 2610);
  assert.equal(sm.state, STATES.DETECT_ELEMENTS);
  assert.equal(sm.questionNumber, 2);
});

test('all 4 options fail -> FAILED -> PAUSED (never clicks Next automatically when failurePolicy=pause)', () => {
  const sm = new AutomationStateMachine({
    config: { uiUpdateDelayMs: 0, greenWaitTimeoutMs: 50, failurePolicy: 'pause' },
  });

  sm.start(1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1000); // INITIALIZE -> DETECT_ELEMENTS
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1010); // DETECT_ELEMENTS -> SELECT_OPTION_1

  let t = 1020;
  for (let k = 1; k <= 4; k++) {
    sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, t); // SELECT -> REVIEW
    t += 10;
    sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, t); // REVIEW -> CHECK
    t += 100;
    sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', greenDetected: false }) }, t); // CHECK -> next or FAILED
    t += 10;
  }

  assert.equal(sm.state, STATES.FAILED);
  const res = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, t);
  assert.equal(res.domClick, null);
  assert.equal(sm.failedCount, 1);
  assert.equal(sm.state, STATES.PAUSED);
});

test('pause and resume preserves exact question and attempt state', () => {
  const sm = new AutomationStateMachine({
    config: { uiUpdateDelayMs: 0, greenWaitTimeoutMs: 50 },
  });

  sm.start(1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1010);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1020); // SELECT_OPTION_1 -> REVIEW_OPTION_1
  assert.equal(sm.state, STATES.REVIEW_OPTION_1);

  sm.pause('PAUSED – MANUAL MOUSE MOVEMENT', 1030);
  assert.equal(sm.state, STATES.PAUSED);
  // Step while paused does nothing
  const pausedStep = sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1040);
  assert.equal(pausedStep.domClick, null);
  assert.equal(sm.state, STATES.PAUSED);

  sm.resume(1050);
  assert.equal(sm.state, STATES.REVIEW_OPTION_1);
  assert.equal(sm.questionNumber, 1);
});

test('RGB green fallback triggers SUCCESS when DOM green feedback is not detected', () => {
  const sm = new AutomationStateMachine({
    config: { tolerance: 15, uiUpdateDelayMs: 0, greenWaitTimeoutMs: 200 },
  });

  sm.start(1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1000); // INITIALIZE -> DETECT_ELEMENTS
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1010); // DETECT_ELEMENTS -> SELECT_OPTION_1
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1020); // SELECT_OPTION_1 -> REVIEW_OPTION_1
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0 }) }, 1030); // REVIEW_OPTION_1 -> CHECK_RESULT_1
  assert.equal(sm.state, STATES.CHECK_RESULT_1);

  // Create RGBA buffer with a Green rectangle (0, 200, 0) while DOM greenDetected is false
  const buf = new Uint8ClampedArray(50 * 50 * 4);
  buf.fill(255);
  for (let y = 10; y < 20; y++) {
    for (let x = 10; x < 20; x++) {
      const idx = (y * 50 + x) * 4;
      buf[idx] = 0;
      buf[idx + 1] = 200;
      buf[idx + 2] = 0;
    }
  }

  const res = sm.step(
    { domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0, greenDetected: false }), rgbaBuffer: buf, width: 50, height: 50 },
    1050
  );
  assert.equal(sm.state, STATES.SUCCESS);
  assert.equal(res.dashboard.greenStatus, 'Detected (RGB)');
});

test('DOM red feedback immediately advances from CHECK_RESULT_1 to SELECT_OPTION_2', () => {
  const sm = new AutomationStateMachine({
    config: { uiUpdateDelayMs: 0, greenWaitTimeoutMs: 5000 },
  });

  sm.start(1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1000);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1010);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1' }) }, 1020);
  sm.step({ domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0 }) }, 1030);
  assert.equal(sm.state, STATES.CHECK_RESULT_1);

  const res = sm.step(
    { domSnapshot: makeDomSnapshot({ questionKey: 'Q1', checkedIndex: 0, redDetected: true }) },
    1040
  );
  assert.equal(sm.state, STATES.SELECT_OPTION_2);
  assert.equal(res.dashboard.greenStatus, 'Red (Incorrect)');
});
