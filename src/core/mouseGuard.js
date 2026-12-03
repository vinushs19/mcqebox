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
