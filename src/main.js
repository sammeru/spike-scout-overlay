const { app, BrowserWindow, globalShortcut, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { Riot } = require('./riot');
const { scout, agentOf } = require('./scout');
const { mockLobby } = require('./mock');

const MOCK_ARG = process.argv.find(a => a.startsWith('--mock'));
const MOCK = !!MOCK_ARG;
const MOCK_MODE = (MOCK_ARG || '').split('=')[1] || 'competitive';
const POLL_MS = 4000;
const INGAME_SHOW_MS = 25000; // overlay stays up this long when a match starts

let win, tray, clickThrough = false, hideTimer = null;
const riot = new Riot();
let current = { key: null, model: null, picks: {} };

function withPicks(m) {
  for (const p of m.ally) {
    const k = current.picks[p.puuid];
    if (k) { p.agent = agentOf(k.id); p.locked = k.locked; }
  }
  return m;
}

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const w = Math.min(1100, workArea.width - 80), h = Math.min(640, workArea.height - 120);
  win = new BrowserWindow({
    width: w, height: h,
    x: workArea.x + Math.round((workArea.width - w) / 2), y: workArea.y + 60,
    frame: false, transparent: true, resizable: true, skipTaskbar: true,
    alwaysOnTop: true, focusable: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => showOverlay());
}

function showOverlay(ms) {
  clearTimeout(hideTimer);
  win.showInactive(); // don't steal focus from the game
  if (ms) hideTimer = setTimeout(() => win.hide(), ms);
}
function toggle() { win.isVisible() ? win.hide() : showOverlay(); }
function setClickThrough(on) {
  clickThrough = on;
  win.setIgnoreMouseEvents(on, { forward: true });
  send('clickthrough', on);
}

async function poll() {
  if (MOCK) return;
  try {
    if (!riot.s) {
      if (!(await riot.connect())) { send('status', { state: 'offline' }); current.key = null; return; }
    }
    let state = 'ingame', raw = null;
    try { raw = await riot.coreMatch(); } catch (e) {
      if (e.status !== 404) throw e;
      state = 'pregame';
      try { raw = await riot.pregameMatch(); } catch (e2) { if (e2.status !== 404) throw e2; raw = null; }
    }
    if (!raw) { send('status', { state: 'idle' }); current.key = null; return; }

    const key = state + ':' + (raw.ID || raw.MatchID);
    if (key !== current.key) {
      current = { key, model: null, picks: {} };
      showOverlay(state === 'ingame' ? INGAME_SHOW_MS : 0);
      scout(riot, state, raw, m => { if (current.key === key) { current.model = m; send('lobby', withPicks(m)); } })
        .catch(e => send('status', { state: 'error', msg: e.message }));
    } else if (state === 'pregame') {
      // Keep agent picks live during agent select.
      for (const p of raw.AllyTeam.Players) current.picks[p.Subject] = { id: p.CharacterID, locked: p.CharacterSelectionState === 'locked' };
      if (current.model) send('lobby', withPicks(current.model));
    }
  } catch (e) {
    riot.s = null; // reconnect next tick (client restarted, token expired…)
    send('status', { state: 'error', msg: e.message });
  }
}

app.whenReady().then(() => {
  createWindow();
  globalShortcut.register('CommandOrControl+Shift+S', toggle);
  globalShortcut.register('CommandOrControl+Shift+X', () => setClickThrough(!clickThrough));

  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'icon.png')));
  tray.setToolTip('Spike Scout');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show / hide  (Ctrl+Shift+S)', click: toggle },
    { label: 'Click-through  (Ctrl+Shift+X)', click: () => setClickThrough(!clickThrough) },
    { type: 'separator' }, { label: 'Quit', click: () => app.quit() }
  ]));

  ipcMain.on('hide', () => win.hide());
  ipcMain.on('clickthrough', (_, on) => setClickThrough(on));
  ipcMain.on('ready', () => {
    if (MOCK) { send('lobby', mockLobby(MOCK_MODE)); return; }
    poll();
  });
  setInterval(poll, POLL_MS);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
