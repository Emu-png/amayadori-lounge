// Amayadori Share — menu-bar app. No window: a hidden page does the networking (renderer.js),
// this side owns the menu-bar icon, the one-time "許可しますか？" dialog and the list of screens.
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, desktopCapturer, screen, systemPreferences, shell, powerSaveBlocker } = require('electron');
const os = require('os');
const { spawn } = require('child_process');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.exit(0);
// a log for when something goes wrong: ~/Library/Logs/Amayadori Share/main.log
const fs = require('fs');
let LOG = null;
function log(...a) {
  try {
    if (!LOG) { const d = app.getPath('logs'); fs.mkdirSync(d, { recursive: true }); LOG = path.join(d, 'main.log'); }
    fs.appendFileSync(LOG, new Date().toISOString() + ' ' + a.map(x => x && x.stack ? x.stack : String(x)).join(' ') + '\n');
  } catch (e) { }
  try { console.log(...a); } catch (e) { }
}
process.on('uncaughtException', e => { log('uncaught', e); try { dialog.showErrorBox('Amayadori Share でエラーが起きました', String(e && e.stack || e)); } catch (x) { } });
process.on('unhandledRejection', e => log('unhandled', e));
log('start', app.getVersion(), process.arch, os.release());
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

let win = null, tray = null, state = { text: '準備中…', sharing: false, two: true, perm: '' }, blocker = -1;

// menu-bar icon: a small monitor, drawn here so the app needs no image files (template image: macOS tints it)
function icon(filled) {
  const S = 36, buf = Buffer.alloc(S * S * 4);
  const px = (x, y) => { const i = (y * S + x) * 4; buf[i] = buf[i + 1] = buf[i + 2] = 0; buf[i + 3] = 255; };
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y); };
  rect(4, 6, 31, 8); rect(4, 23, 31, 25); rect(4, 6, 6, 25); rect(29, 6, 31, 25); // screen frame
  if (filled) rect(9, 11, 26, 20);
  rect(16, 26, 19, 29); rect(11, 30, 24, 31); // stand
  const img = nativeImage.createFromBitmap(buf, { width: S, height: S, scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

function send(c) { if (win && !win.isDestroyed()) win.webContents.send('command', c); }

function buildMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  const items = [
    { label: state.text, enabled: false },
    { type: 'separator' },
    { label: '共有を止める', enabled: !!state.sharing, click: () => send('stop') },
    { label: '2台目のディスプレイも送る', type: 'checkbox', checked: state.two !== false, click: m => send(m.checked ? 'two-on' : 'two-off') },
  ];
  if (state.perm === 'denied') items.push({ label: '画面収録の設定を開く…', click: openScreenSettings });
  items.push(
    { type: 'separator' },
    { label: 'ログイン時に自動で起動', type: 'checkbox', checked: login, click: m => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { label: 'ペアリングをすべて解除…', click: unpair },
    { type: 'separator' },
    { label: 'Amayadori Share を終了', click: () => { send('stop'); setTimeout(() => app.quit(), 300); } },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setImage(icon(!!state.sharing));
  tray.setToolTip('Amayadori Share — ' + state.text);
}

function openScreenSettings() {
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
}

async function unpair() {
  app.focus({ steal: true });
  const r = await dialog.showMessageBox({
    type: 'warning', buttons: ['解除する', 'やめる'], defaultId: 1, cancelId: 1,
    message: 'すべての Quest とのペアリングを解除しますか？',
    detail: '解除すると、もう一度 Quest 側で「Mac とペアリング」を押して許可するまで、この Mac には接続できなくなります。',
  });
  if (r.response === 0) send('unpair');
}

ipcMain.handle('info', () => ({ host: os.hostname() }));

// every screen, the main display first, so the lounge's first screen is the Mac's main screen
ipcMain.handle('sources', async () => {
  if (process.platform === 'darwin') {
    const s = systemPreferences.getMediaAccessStatus('screen');
    if (s === 'denied' || s === 'restricted') { state.perm = 'denied'; buildMenu(); }
  }
  let list = [];
  try { list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }); } catch (e) { list = []; }
  const primary = String(screen.getPrimaryDisplay().id);
  list.sort((a, b) => (b.display_id === primary) - (a.display_id === primary));
  return list.map(s => ({ id: s.id, display: String(s.display_id), name: s.name }));
});

// virtual screens (ultrawide / 2 / 3 screens): a small helper keeps them alive while it runs
let vd = null;
function vdStop() {
  const c = vd; vd = null;
  if (!c) return;
  try { c.stdin.end(); } catch (e) { }
  setTimeout(() => { try { c.kill('SIGTERM'); } catch (e) { } }, 800);
}
ipcMain.handle('vdisplays', (_e, sizes) => new Promise(res => {
  vdStop();
  const bin = app.isPackaged ? path.join(process.resourcesPath, 'vdisplay') : path.join(__dirname, 'bin', 'vdisplay');
  let c;
  try { c = spawn(bin, sizes.map(s => s[0] + 'x' + s[1] + (s[2] === 2 ? '@2' : '')), { stdio: ['pipe', 'pipe', 'ignore'] }); } catch (e) { res({ error: 'spawn' }); return; }
  vd = c; let out = '', done = false;
  const fin = v => { if (done) return; done = true; res(v); };
  c.on('error', () => { if (vd === c) vd = null; fin({ error: 'spawn' }); });
  c.on('exit', () => { if (vd === c) vd = null; fin({ error: 'exit' }); });
  c.stdout.on('data', d => {
    out += d; const i = out.indexOf('\n'); if (i < 0) return;
    try { const j = JSON.parse(out.slice(0, i)); fin(j.ids ? { ids: j.ids.map(String) } : { error: j.error || 'helper' }); } catch (e) { fin({ error: 'parse' }); }
  });
  setTimeout(() => fin({ error: 'timeout' }), 10000);
}));
ipcMain.handle('vdisplays-stop', () => { vdStop(); return true; });
app.on('before-quit', vdStop);

let asking = null;
ipcMain.handle('ask-pair', async (_e, name) => {
  if (asking) return false;
  app.focus({ steal: true });
  asking = dialog.showMessageBox({
    type: 'question', buttons: ['許可', '許可しない'], defaultId: 0, cancelId: 1,
    message: `${name || 'Quest'} がこの Mac とつながろうとしています。許可しますか？`,
    detail: '許可すると、次からは Quest で Mac の方を見て「Connect」を押すだけで、この Mac の画面が映ります。\n心当たりがなければ「許可しない」を選んでください。',
  });
  try { const r = await asking; return r.response === 0; } finally { asking = null; }
});

ipcMain.on('status', (_e, s) => {
  const was = state.sharing;
  state = Object.assign(state, s);
  if (state.sharing && !was && blocker < 0) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!state.sharing && blocker >= 0) { powerSaveBlocker.stop(blocker); blocker = -1; }
  if (tray) buildMenu();
});

// tell the person it is running: the menu-bar icon can hide behind a MacBook's notch when the menu bar is full
function showStatus() {
  app.focus({ steal: true });
  dialog.showMessageBox({
    type: 'info', buttons: ['OK', 'メニューを開く', '終了する'], defaultId: 0, cancelId: 0,
    message: 'Amayadori Share は動いています',
    detail: '状態：' + state.text + '\n\nふだんはメニューバー（画面右上）のモニターのアイコンから操作します。アイコンが見えないとき（メニューバーがいっぱいで、カメラの切り欠きに隠れているとき）は、もう一度このアプリを開くと、この画面が出ます。',
  }).then(r => { if (r.response === 1 && tray) tray.popUpContextMenu(); if (r.response === 2) { send('stop'); setTimeout(() => app.quit(), 300); } });
}
app.whenReady().then(async () => {
  log('ready');
  if (app.dock) app.dock.hide();
  try { tray = new Tray(icon(false)); buildMenu(); log('tray ok'); } catch (e) { log('tray failed', e); }
  tray.on('click', () => tray.popUpContextMenu());
  // first launch: start at login from now on (can be turned off in the menu)
  const SMOKE = process.env.AMAYADORI_SMOKE === '1'; // CI: start, check the hidden page, quit
  const first = !SMOKE && !require('fs').existsSync(path.join(app.getPath('userData'), 'launched'));
  const atLogin = (() => { try { return app.getLoginItemSettings().wasOpenedAtLogin; } catch (e) { return false; } })();
  if (!first && !SMOKE && !atLogin) setTimeout(showStatus, 1500); // opened by hand: say so
  if (first) {
    try { require('fs').writeFileSync(path.join(app.getPath('userData'), 'launched'), '1'); } catch (e) { }
    try { app.setLoginItemSettings({ openAtLogin: true }); } catch (e) { log('login item', e); }
    app.focus({ steal: true });
    // ask macOS for screen-recording permission (after the welcome, not in the middle of the first Connect)
    setTimeout(() => { desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(e => log('sources', e)); }, 2500);
    dialog.showMessageBox({
      type: 'info', buttons: ['OK'],
      message: 'Amayadori Share を起動しました',
      detail: 'メニューバー（画面右上）のモニターのアイコンから操作できます。アイコンが見えないときは、もう一度このアプリを開くと状態が表示されます。\n\n1. 「画面収録」の許可を求められたら、システム設定で Amayadori Share をオンにしてください（オンにした後、アプリの再起動を求められることがあります）。\n2. Quest で雨宿りラウンジを開き、「Mac とペアリング」を押します。この Mac に確認が出たら「許可」を押してください。\n\nあとは Quest で Mac の方を見ると「Connect」が出ます。',
    });
  }
  win = new BrowserWindow({
    show: false, width: 320, height: 200,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  win.loadFile(path.join(__dirname, 'renderer.html'));
  if (SMOKE) win.webContents.on('did-finish-load', () => setTimeout(async () => {
    const r = await win.webContents.executeJavaScript('JSON.stringify({peer: typeof Peer, api: typeof window.api, share: !!window.__amaShare, server: window.__amaShare && window.__amaShare.st.server})').catch(e => String(e));
    console.log('SMOKE ' + r); app.exit(/"peer":"function".*"share":true/.test(r) ? 0 : 1);
  }, 8000));
  win.webContents.on('did-finish-load', () => log('page loaded'));
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) log('page', msg); });
  win.webContents.on('render-process-gone', (_e, d) => log('page gone', d && d.reason));
  win.webContents.on('render-process-gone', () => setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 2000));
});

app.on('second-instance', () => showStatus());
app.on('activate', () => showStatus()); // macOS: opening the app again while it runs
app.on('window-all-closed', () => { /* stay in the menu bar */ });
