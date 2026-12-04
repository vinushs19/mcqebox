'use strict';

(() => {
  const core = window.McqEboxCore;
  const { STATES, DEFAULT_COLORS, DEFAULT_CONFIG } = core.constants;
  const { DOM_INSPECT_SCRIPT, buildDomClickScript } = core.domRadioInspector;
  const { MouseGuard } = core.mouseGuard;
  const { AutomationStateMachine } = core.stateMachine;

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

  // Browser / Sandbox Elements
  const btnWebBack = document.getElementById('btnWebBack');
  const btnWebFwd = document.getElementById('btnWebFwd');
  const btnWebReload = document.getElementById('btnWebReload');
  const webUrlInput = document.getElementById('webUrlInput');
  const btnWebGo = document.getElementById('btnWebGo');
  const targetIframe = document.getElementById('targetIframe');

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

  // Bookmarklet / Console Elements
  const bookmarkletLink = document.getElementById('bookmarkletLink');
  const btnCopyConsoleScript = document.getElementById('btnCopyConsoleScript');

  let isRunning = false;
  let isPaused = false;
  let scanTimer = null;
  let iframeReady = false;
  let lastMovePauseAt = 0;

  const mouseGuard = new MouseGuard({ moveThresholdPx: 30, settleMs: 120 });

  const machine = new AutomationStateMachine({
    onStateChange: () => updateDashboardUI(),
    onLog: (level, message) => appendLog(level, message, Date.now()),
  });

  function attachIframeListeners() {
    try {
      const win = targetIframe.contentWindow;
      if (!win) return;
      win.addEventListener('mousemove', (e) => {
        if (!isRunning || isPaused) return;
        const res = mouseGuard.checkCursor({ x: e.screenX, y: e.screenY });
        if (res.manualMove && Date.now() - lastMovePauseAt > 300) {
          lastMovePauseAt = Date.now();
          pauseAutomation(
            'PAUSED – MANUAL MOUSE MOVEMENT',
            `<b>PAUSED – MANUAL MOUSE MOVEMENT</b> (${Math.round(res.dist || 0)}px). Click <b>Resume</b> to continue.`
          );
        }
      });
      win.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'X')) {
          triggerEmergencyStop();
        }
      });
    } catch (_) {
      // Cross-origin iframe cannot be instrumented directly
    }
  }

  targetIframe.addEventListener('load', () => {
    iframeReady = true;
    attachIframeListeners();
    try {
      const href = targetIframe.contentWindow.location.href;
      if (href && href !== 'about:blank') {
        webUrlInput.value = href.endsWith('/sandbox.html') ? 'sandbox.html' : href;
      }
    } catch (_) {
      appendLog(
        'warn',
        'Cross-origin site loaded in iframe: browsers block direct DOM access across origins. Use the Bookmarklet below or the Windows .exe for external sites.'
      );
    }
  });

  function navigateIframe() {
    let url = (webUrlInput.value || '').trim();
    if (!url) return;
    iframeReady = false;
    targetIframe.src = url;
  }

  btnWebGo.addEventListener('click', navigateIframe);
  webUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') navigateIframe();
  });
  btnWebBack.addEventListener('click', () => {
    try {
      targetIframe.contentWindow.history.back();
    } catch (_) {}
  });
  btnWebFwd.addEventListener('click', () => {
    try {
      targetIframe.contentWindow.history.forward();
    } catch (_) {}
  });
  btnWebReload.addEventListener('click', () => {
    try {
      targetIframe.contentWindow.location.reload();
    } catch (_) {
      targetIframe.src = targetIframe.src;
    }
  });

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

    machine.updateConfig({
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
    machine.updateColors({ GREEN: { r, g, b } });
  }

  function updateDashboardUI(dash) {
    if (!dash) dash = machine.getDashboard();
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

  function evalInIframe(script) {
    if (!iframeReady || !targetIframe.contentWindow) return null;
    try {
      return targetIframe.contentWindow.eval(script) || null;
    } catch (_) {
      return null;
    }
  }

  function scanTick() {
    if (!isRunning || isPaused) return;

    try {
      const domSnapshot = evalInIframe(DOM_INSPECT_SCRIPT);
      if (!domSnapshot) {
        appendLog(
          'error',
          'Cannot inspect iframe DOM (cross-origin or not loaded). Use sandbox.html, a same-origin page, or the Bookmarklet on external sites.'
        );
        stopAutomation('Cross-origin / no DOM access');
        return;
      }

      const result = machine.step(domSnapshot, null, 0, 0);
      updateDashboardUI(result.dashboard);

      if (result.domClick) {
        const clickScript = buildDomClickScript(result.domClick.id, result.domClick.selector);
        const clickRes = evalInIframe(clickScript);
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
    mouseGuard.start({ x: 0, y: 0 });

    machine.start(Date.now());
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
    mouseGuard.stop();
    machine.pause(reason, Date.now());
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
    mouseGuard.resume();
    machine.resume(Date.now());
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
    mouseGuard.stop();
    pauseBanner.style.display = 'none';
    btnResume.style.display = 'none';
    machine.stop(reason);
    updateDashboardUI();
    btnStart.disabled = false;
    btnPause.disabled = true;
    btnStop.disabled = true;
  }

  function triggerEmergencyStop() {
    if (!isRunning) return;
    appendLog('warn', 'EMERGENCY STOP triggered via keyboard shortcut!');
    stopAutomation('Emergency Stop');
  }

  // Event Listeners
  btnStart.addEventListener('click', startAutomation);
  btnPause.addEventListener('click', () => pauseAutomation('Paused by user'));
  btnResume.addEventListener('click', resumeAutomation);
  btnStop.addEventListener('click', () => stopAutomation('Stopped by user'));
  btnClearLog.addEventListener('click', () => {
    activityLog.innerHTML = '';
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'X')) {
      triggerEmergencyStop();
    }
  });

  [cfgTolerance, cfgInterval, cfgGreenWindow, cfgStateTimeout, cfgUiDelay, cfgFailurePolicy, greenR, greenG, greenB].forEach(
    (input) => {
      input.addEventListener('change', syncSettingsToEngine);
    }
  );

  // Build self-contained external-site Bookmarklet using the exact same DOM inspector
  function buildExternalBookmarkletCode() {
    const inspectSrc = JSON.stringify(DOM_INSPECT_SCRIPT);
    return `(function(){if(window.__mcqEboxOverlay){window.__mcqEboxOverlay.remove();window.__mcqEboxOverlay=null;return;}var box=document.createElement('div');box.id='__mcqEboxOverlay';box.style.cssText='position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#0f172a;color:#f1f5f9;border:1px solid #38bdf8;border-radius:10px;padding:12px 14px;font:13px/1.4 system-ui,sans-serif;box-shadow:0 10px 25px rgba(0,0,0,.45);min-width:250px;';box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><b>MCQ Ebox</b><button id="__mcqClose" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:16px;">&times;</button></div><div id="__mcqStatus" style="color:#94a3b8;margin-bottom:8px;">Ready</div><div style="display:flex;gap:6px;"><button id="__mcqStart" style="flex:1;padding:6px;border:none;border-radius:6px;background:#22c55e;color:#052e16;font-weight:600;cursor:pointer;">Start</button><button id="__mcqStop" style="flex:1;padding:6px;border:none;border-radius:6px;background:#ef4444;color:#fff;font-weight:600;cursor:pointer;">Stop</button></div>';document.body.appendChild(box);window.__mcqEboxOverlay=box;var timer=null,clicked=new Set(),attempt=0,phase='select',lastSig='';function inspect(){return eval(${inspectSrc});}function clickEl(sel){var el=document.querySelector(sel);if(el){el.scrollIntoView({block:'center'});el.click();}}var st=document.getElementById('__mcqStatus');function stop(msg){if(timer){clearTimeout(timer);timer=null;}st.textContent=msg||'Stopped';}function tick(){try{var s=inspect();if(!s||!s.radios||!s.radios.length){st.textContent='Waiting for radios...';timer=setTimeout(tick,250);return;}if(s.signature!==lastSig){lastSig=s.signature;clicked.clear();attempt=0;phase='select';}if(s.greenFeedback&&s.greenFeedback.detected){st.textContent='Green detected! Clicking Next...';if(s.nextButton&&s.nextButton.found&&!s.nextButton.disabled){clickEl(s.nextButton.selector);phase='select';clicked.clear();}timer=setTimeout(tick,400);return;}if(phase==='select'){var avail=s.radios.filter(function(r){return r.visible&&!r.disabled&&!r.checked&&!clicked.has(r.id);});if(!avail.length){stop('All options tried');return;}var pick=avail[0];clicked.add(pick.id);attempt++;st.textContent='Selecting option '+attempt+': '+pick.label.slice(0,24);clickEl(pick.selector);phase='review';timer=setTimeout(tick,250);return;}if(phase==='review'){if(s.reviewButton&&s.reviewButton.found&&!s.reviewButton.disabled){st.textContent='Clicking Review Answer...';clickEl(s.reviewButton.selector);}phase='check';timer=setTimeout(tick,350);return;}if(phase==='check'){if(s.redFeedback&&s.redFeedback.detected){st.textContent='Red feedback -> next option';phase='select';}else{phase='select';}timer=setTimeout(tick,250);}}catch(e){stop('Error: '+e.message);}}document.getElementById('__mcqStart').onclick=function(){if(!timer){clicked.clear();attempt=0;phase='select';tick();}};document.getElementById('__mcqStop').onclick=function(){stop('Stopped');};document.getElementById('__mcqClose').onclick=function(){stop();box.remove();window.__mcqEboxOverlay=null;};})();`;
  }

  const bookmarkletCode = buildExternalBookmarkletCode();
  if (bookmarkletLink) {
    bookmarkletLink.href = 'javascript:' + encodeURIComponent(bookmarkletCode);
  }
  if (btnCopyConsoleScript) {
    btnCopyConsoleScript.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(bookmarkletCode);
        appendLog('info', 'Copied external-site script to clipboard! Paste in DevTools Console on any MCQ page.');
      } catch (_) {
        appendLog('warn', 'Clipboard access denied. Drag the Bookmarklet button to your bookmarks bar instead.');
      }
    });
  }

  // Bootstrap
  syncSettingsToEngine();
  updateDashboardUI();
})();
