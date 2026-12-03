'use strict';

(() => {
  const api = window.electronAPI;
  const { STATES } = api.constants;

  // Control & Dashboard Elements
  const btnStart = document.getElementById('btnStart');
  const btnPause = document.getElementById('btnPause');
  const btnResume = document.getElementById('btnResume');
  const btnStop = document.getElementById('btnStop');
  const pauseBanner = document.getElementById('pauseBanner');
  const btnClearLog = document.getElementById('btnClearLog');

  const currentStateBadge = document.getElementById('currentStateBadge');
  const dashQuestion = document.getElementById('dashQuestion');
  const dashAttempt = document.getElementById('dashAttempt');
  const dashSelectedOption = document.getElementById('dashSelectedOption');
  const dashReviewStatus = document.getElementById('dashReviewStatus');
  const dashGreenStatus = document.getElementById('dashGreenStatus');
  const dashNextStatus = document.getElementById('dashNextStatus');
  const dashSuccessCount = document.getElementById('dashSuccessCount');
  const dashFailedCount = document.getElementById('dashFailedCount');

  // Browser Elements
  const btnWebBack = document.getElementById('btnWebBack');
  const btnWebFwd = document.getElementById('btnWebFwd');
  const btnWebReload = document.getElementById('btnWebReload');
  const webUrlInput = document.getElementById('webUrlInput');
  const btnWebGo = document.getElementById('btnWebGo');
  const targetWebview = document.getElementById('targetWebview');

  // Settings Elements
  const cfgTolerance = document.getElementById('cfgTolerance');
  const cfgInterval = document.getElementById('cfgInterval');
  const cfgGreenWindow = document.getElementById('cfgGreenWindow');
  const cfgStateTimeout = document.getElementById('cfgStateTimeout');
  const cfgUiDelay = document.getElementById('cfgUiDelay');
  const cfgFailurePolicy = document.getElementById('cfgFailurePolicy');

  const greenR = document.getElementById('greenR');
  const greenG = document.getElementById('greenG');
  const greenB = document.getElementById('greenB');
  const greenSwatch = document.getElementById('greenSwatch');
  const activityLog = document.getElementById('activityLog');

  const fallbackCanvas = document.getElementById('fallbackCanvas');
  const fallbackCtx = fallbackCanvas.getContext('2d', { willReadFrequently: true });

  let isRunning = false;
  let isPaused = false;
  let scanTimer = null;
  let webviewReady = false;

  targetWebview.addEventListener('did-finish-load', () => {
    webviewReady = true;
    const url = targetWebview.getURL();
    if (url) webUrlInput.value = url;
  });

  function navigateWebview() {
    let url = (webUrlInput.value || '').trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && url !== 'about:blank') {
      url = 'https://' + url;
    }
    webviewReady = false;
    targetWebview.loadURL(url);
  }

  btnWebGo.addEventListener('click', navigateWebview);
  webUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') navigateWebview();
  });
  btnWebBack.addEventListener('click', () => {
    if (targetWebview.canGoBack()) targetWebview.goBack();
  });
  btnWebFwd.addEventListener('click', () => {
    if (targetWebview.canGoForward()) targetWebview.goForward();
  });
  btnWebReload.addEventListener('click', () => targetWebview.reload());

  function appendLog(level, message, timestamp = Date.now()) {
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    const timeStr = new Date(timestamp).toLocaleTimeString();
    entry.innerHTML = `<span class="log-time">[${timeStr}]</span><span class="log-${level}"></span>`;
    entry.querySelector(`.log-${level}`).textContent = message;
    activityLog.appendChild(entry);

    while (activityLog.children.length > 300) {
      activityLog.removeChild(activityLog.firstChild);
    }
    activityLog.scrollTop = activityLog.scrollHeight;
  }

  function syncSettingsToEngine() {
    const tolerance = Math.min(255, Math.max(0, Number(cfgTolerance.value) || 0));
    const scanIntervalMs = Math.max(20, Number(cfgInterval.value) || 100);
    const greenWaitTimeoutMs = Math.max(0, Number(cfgGreenWindow.value) || 0);
    const stateTimeoutMs = Math.max(500, Number(cfgStateTimeout.value) || 5000);
    const uiUpdateDelayMs = Math.max(0, Number(cfgUiDelay.value) || 0);
    const failurePolicy = cfgFailurePolicy.value || 'pause';

    api.engine.updateConfig({
      tolerance,
      scanIntervalMs,
      greenWaitTimeoutMs,
      stateTimeoutMs,
      uiUpdateDelayMs,
      failurePolicy,
    });

    const r = Math.min(255, Math.max(0, Number(greenR.value) || 0));
    const g = Math.min(255, Math.max(0, Number(greenG.value) || 0));
    const b = Math.min(255, Math.max(0, Number(greenB.value) || 0));
    greenSwatch.style.background = `rgb(${r}, ${g}, ${b})`;
    api.engine.updateColors({ GREEN: { r, g, b } });
  }

  function updateDashboardUI(dash) {
    if (!dash) dash = api.engine.getDashboard();
    currentStateBadge.textContent = dash.state;
    currentStateBadge.className = `state-badge state-${dash.state}`;

    dashQuestion.textContent = String(dash.questionNumber || 1);
    dashAttempt.textContent = `${dash.currentAttempt || 0} / 4`;
    dashSelectedOption.textContent = dash.selectedOption
      ? `${dash.selectedOption.index}: ${dash.selectedOption.label}`
      : 'None';
    dashReviewStatus.textContent = dash.reviewStatus || 'Pending';
    dashGreenStatus.textContent = dash.greenStatus || 'Not Checked';
    dashNextStatus.textContent = dash.nextButtonStatus || 'Unknown';
    dashSuccessCount.textContent = String(dash.successCount || 0);
    dashFailedCount.textContent = String(dash.failedCount || 0);

    if (dash.state === STATES.PAUSED && !isPaused) {
      isPaused = true;
      if (scanTimer) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      pauseBanner.innerHTML = `${dash.pauseReason || 'PAUSED'}. Click <b>Resume</b> to continue.`;
      pauseBanner.style.display = 'block';
      btnPause.disabled = true;
      btnResume.style.display = 'inline-block';
    }
  }

  async function inspectDomSnapshot() {
    if (!webviewReady) return null;
    const url = targetWebview.getURL();
    if (!url || url === 'about:blank') return null;
    try {
      return (await targetWebview.executeJavaScript(api.dom.inspectScript, true)) || null;
    } catch (_) {
      return null;
    }
  }

  async function captureWebviewRgbaFallback() {
    try {
      const nativeImg = await targetWebview.capturePage();
      const dataUrl = nativeImg.toDataURL();
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = dataUrl;
      });
      if (img.width <= 0 || img.height <= 0) return null;
      // Crop out left 15% sidebar so old question checkmarks never trigger false green
      const cropX = Math.floor(img.width * 0.15);
      const cropW = Math.max(1, img.width - cropX);
      fallbackCanvas.width = cropW;
      fallbackCanvas.height = img.height;
      fallbackCtx.drawImage(img, cropX, 0, cropW, img.height, 0, 0, cropW, img.height);
      const imageData = fallbackCtx.getImageData(0, 0, cropW, img.height);
      return { rgbaBuffer: imageData.data, width: cropW, height: img.height };
    } catch (_) {
      return null;
    }
  }

  function isCheckResultState(state) {
    return (
      state === STATES.CHECK_RESULT_1 ||
      state === STATES.CHECK_RESULT_2 ||
      state === STATES.CHECK_RESULT_3 ||
      state === STATES.CHECK_RESULT_4
    );
  }

  async function scanTick() {
    if (!isRunning || isPaused) return;

    try {
      const domSnapshot = await inspectDomSnapshot();
      let rgbaBuffer = null;
      let width = 0;
      let height = 0;

      // Only capture RGB fallback when checking result and neither DOM green nor DOM red was detected
      const curState = api.engine.getState();
      const hasDomVerdict =
        domSnapshot &&
        ((domSnapshot.greenFeedback && domSnapshot.greenFeedback.detected) ||
          (domSnapshot.redFeedback && domSnapshot.redFeedback.detected));
      if (isCheckResultState(curState) && !hasDomVerdict) {
        const fb = await captureWebviewRgbaFallback();
        if (fb) {
          rgbaBuffer = fb.rgbaBuffer;
          width = fb.width;
          height = fb.height;
        }
      }

      const result = api.engine.step(domSnapshot, rgbaBuffer, width, height);
      updateDashboardUI(result.dashboard);

      if (result.domClick) {
        const clickScript = api.dom.buildClickScript(result.domClick.id, result.domClick.selector);
        const clickRes = await targetWebview.executeJavaScript(clickScript, true);
        if (clickRes && !clickRes.ok) {
          appendLog('warn', `DOM click failed for "${result.domClick.label}": ${clickRes.reason}`);
        }
      }
    } catch (err) {
      appendLog('error', `Automation error: ${err.message}`);
    }

    if (isRunning && !isPaused) {
      const interval = Math.max(20, Number(cfgInterval.value) || 100);
      scanTimer = setTimeout(scanTick, interval);
    }
  }

  function startAutomation() {
    if (isRunning) return;
    syncSettingsToEngine();

    isRunning = true;
    isPaused = false;
    pauseBanner.style.display = 'none';
    btnResume.style.display = 'none';
    btnStart.disabled = true;
    btnPause.disabled = false;
    btnStop.disabled = false;
    api.automation.setRunning(true);

    api.engine.start();
    updateDashboardUI();
    scanTick();
  }

  function pauseAutomation(reason = 'Paused by user', bannerHtml = null) {
    if (!isRunning || isPaused) return;
    isPaused = true;
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    api.engine.pause(reason);
    updateDashboardUI();
    pauseBanner.innerHTML = bannerHtml || `${reason}. Click <b>Resume</b> to continue.`;
    pauseBanner.style.display = 'block';
    btnPause.disabled = true;
    btnResume.style.display = 'inline-block';
  }

  function resumeAutomation() {
    if (!isRunning || !isPaused) return;
    isPaused = false;
    pauseBanner.style.display = 'none';
    btnResume.style.display = 'none';
    btnPause.disabled = false;
    api.engine.resume();
    api.automation.resume();
    updateDashboardUI();
    scanTick();
  }

  function stopAutomation(reason = 'Stopped by user') {
    if (!isRunning) return;
    isRunning = false;
    isPaused = false;
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    pauseBanner.style.display = 'none';
    btnResume.style.display = 'none';
    api.automation.setRunning(false);
    api.engine.stop(reason);
    updateDashboardUI();
    btnStart.disabled = false;
    btnPause.disabled = true;
    btnStop.disabled = true;
  }

  // Event Listeners
  btnStart.addEventListener('click', startAutomation);
  btnPause.addEventListener('click', () => pauseAutomation('Paused by user'));
  btnResume.addEventListener('click', resumeAutomation);
  btnStop.addEventListener('click', () => stopAutomation('Stopped by user'));
  btnClearLog.addEventListener('click', () => {
    activityLog.innerHTML = '';
  });

  [cfgTolerance, cfgInterval, cfgGreenWindow, cfgStateTimeout, cfgUiDelay, cfgFailurePolicy, greenR, greenG, greenB].forEach(
    (input) => {
      input.addEventListener('change', syncSettingsToEngine);
    }
  );

  api.automation.onEmergencyStop(() => {
    appendLog('warn', 'EMERGENCY STOP triggered via global shortcut!');
    stopAutomation('Emergency Stop');
  });

  api.automation.onPausedManualMouse(({ dist }) => {
    pauseAutomation(
      'PAUSED – MANUAL MOUSE MOVEMENT',
      `<b>PAUSED – MANUAL MOUSE MOVEMENT</b> (${dist}px). Click <b>Resume</b> to continue.`
    );
  });

  api.engine.onStateChange(() => {
    updateDashboardUI();
  });

  api.engine.onLog(({ level, message, timestamp }) => {
    appendLog(level, message, timestamp);
  });

  // Bootstrap
  syncSettingsToEngine();
  updateDashboardUI();
})();
