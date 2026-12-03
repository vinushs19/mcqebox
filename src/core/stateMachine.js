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
