'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const { STATES, DEFAULT_COLORS, DEFAULT_CONFIG } = require('../shared/constants');
const { AutomationStateMachine } = require('../core/stateMachine');
const { DOM_INSPECT_SCRIPT, buildDomClickScript } = require('../core/domRadioInspector');

let machine = null;
let stateListeners = [];
let logListeners = [];

function ensureMachine() {
  if (!machine) {
    machine = new AutomationStateMachine({
      onStateChange: (nextState, prevState, reason) => {
        for (const cb of stateListeners) {
          cb({ nextState, prevState, reason });
        }
      },
      onLog: (level, message) => {
        for (const cb of logListeners) {
          cb({ level, message, timestamp: Date.now() });
        }
      },
    });
  }
  return machine;
}

contextBridge.exposeInMainWorld('electronAPI', {
  constants: {
    STATES,
    DEFAULT_COLORS,
    DEFAULT_CONFIG,
  },
  automation: {
    setRunning: (isRunning) => ipcRenderer.send('automation:set-running', isRunning),
    resume: () => ipcRenderer.send('automation:resume'),
    onEmergencyStop: (cb) => {
      const handler = () => cb();
      ipcRenderer.on('automation:emergency-stop', handler);
      return () => ipcRenderer.removeListener('automation:emergency-stop', handler);
    },
    onPausedManualMouse: (cb) => {
      const handler = (_e, data) => cb(data);
      ipcRenderer.on('automation:paused-manual-mouse', handler);
      return () => ipcRenderer.removeListener('automation:paused-manual-mouse', handler);
    },
  },
  dom: {
    inspectScript: DOM_INSPECT_SCRIPT,
    buildClickScript: (id, selector) => buildDomClickScript(id, selector),
  },
  engine: {
    start: () => ensureMachine().start(Date.now()),
    stop: (reason) => ensureMachine().stop(reason),
    pause: (reason) => ensureMachine().pause(reason, Date.now()),
    resume: () => ensureMachine().resume(Date.now()),
    updateConfig: (cfg) => ensureMachine().updateConfig(cfg),
    updateColors: (colors) => ensureMachine().updateColors(colors),
    getState: () => ensureMachine().state,
    getDashboard: () => ensureMachine().getDashboard(),
    step: (domSnapshot, rgbaBuffer = null, width = 0, height = 0) => {
      return ensureMachine().step(
        { domSnapshot, rgbaBuffer, width, height },
        Date.now()
      );
    },
    onStateChange: (cb) => {
      stateListeners.push(cb);
      return () => {
        stateListeners = stateListeners.filter((fn) => fn !== cb);
      };
    },
    onLog: (cb) => {
      logListeners.push(cb);
      return () => {
        logListeners = logListeners.filter((fn) => fn !== cb);
      };
    },
  },
});
