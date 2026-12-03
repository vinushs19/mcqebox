'use strict';

const path = require('path');
const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  globalShortcut,
} = require('electron');
const { MouseGuard } = require('../core/mouseGuard');

let mainWindow = null;
const mouseGuard = new MouseGuard({ moveThresholdPx: 25, settleMs: 120 });
let cursorPollTimer = null;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#0f172a',
    title: 'Browser Automation – Sequential Radio Clicking',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startCursorMonitor() {
  stopCursorMonitor();
  mouseGuard.start(screen.getCursorScreenPoint());
  cursorPollTimer = setInterval(() => {
    const res = mouseGuard.checkCursor(screen.getCursorScreenPoint());
    if (res.manualMove) {
      stopCursorMonitor();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('automation:paused-manual-mouse', {
          dist: Math.round(res.dist || 0),
        });
      }
    }
  }, 40);
}

function stopCursorMonitor() {
  if (cursorPollTimer) {
    clearInterval(cursorPollTimer);
    cursorPollTimer = null;
  }
}

function registerEmergencyShortcuts() {
  const triggerStop = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('automation:emergency-stop');
    }
    unregisterEmergencyShortcuts();
    stopCursorMonitor();
    mouseGuard.stop();
  };

  try {
    globalShortcut.register('CommandOrControl+Shift+X', triggerStop);
    globalShortcut.register('Escape', triggerStop);
  } catch (err) {
    console.error('Failed to register emergency shortcuts:', err);
  }
}

function unregisterEmergencyShortcuts() {
  try {
    globalShortcut.unregister('CommandOrControl+Shift+X');
    globalShortcut.unregister('Escape');
  } catch (_) {
    // Ignore
  }
}

app.whenReady().then(() => {
  createMainWindow();

  ipcMain.on('automation:set-running', (_event, isRunning) => {
    if (isRunning) {
      registerEmergencyShortcuts();
      startCursorMonitor();
    } else {
      unregisterEmergencyShortcuts();
      stopCursorMonitor();
      mouseGuard.stop();
    }
  });

  ipcMain.on('automation:resume', () => {
    registerEmergencyShortcuts();
    mouseGuard.resume(screen.getCursorScreenPoint());
    startCursorMonitor();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('will-quit', () => {
  unregisterEmergencyShortcuts();
  stopCursorMonitor();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
