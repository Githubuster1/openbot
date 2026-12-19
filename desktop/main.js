// OpenBot desktop hub — Electron main process (Windows + Linux).
const { app, BrowserWindow, ipcMain, Notification, Tray, Menu, globalShortcut, desktopCapturer, screen, shell, nativeImage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Engine } = require('./shared/engine.js');
const { LocalComputer, RemoteComputer } = require('./lib/computers.js');
const { Cursors } = require('./lib/cursor.js');
const { Hub } = require('./lib/hub.js');
const { makeTools } = require('./lib/tools.js');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('dev.openbot.hub');

const DATA = path.join(app.getPath('userData'), 'openbot-data.json');
const HELPERS = app.isPackaged ? path.join(process.resourcesPath, 'helpers') : path.join(__dirname, 'helpers');
const ICON = path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const logLines = [];
const log = (s) => { const l = `[${new Date().toISOString().slice(11, 19)}] ${s}`; logLines.push(l); if (logLines.length > 500) logLines.shift(); console.log(l); };

let win = null, tray = null, engine, hub, cursors, tools, quitting = false;
const computers = new Map();

function load() { try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) { return null; } }
function save(d) { const tmp = DATA + '.tmp'; fs.mkdirSync(path.dirname(DATA), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(d)); fs.renameSync(tmp, DATA); }
const newCode = () => Array.from(crypto.randomBytes(6)).map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

// desktopCapturer screenshot (Linux; Windows uses the helper so ghost cursors stay out of the picture)
async function capture(max) {
  const d = screen.getPrimaryDisplay();
  const physW = Math.round(d.size.width * d.scaleFactor), physH = Math.round(d.size.height * d.scaleFactor);
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: physW, height: physH } });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[0];
  if (!src) throw new Error('Screen capture is not available');
  let img = src.thumbnail;
  const sz = img.getSize();
  if (sz.width > max) img = img.resize({ width: max, quality: 'good' });
  const s2 = img.getSize();
  return { image: 'data:image/jpeg;base64,' + img.toJPEG(70).toString('base64'), w: s2.width, h: s2.height, physW: sz.width || physW, physH: sz.height || physH };
}

function hostInfo() {
  const ext = hub && hub.extConnected();
  const phones = hub ? hub.uiClients.size : 0;
  return {
    platform: process.platform, label: ext ? 'Chrome ✓' : 'Hub', status: 'on',
    detail: `Chrome extension ${ext ? 'connected' : 'not connected'} · ${phones} phone/side-panel client(s)`,
    ext, phones, computers: [...computers.values()].map((c) => c.info()),
    pairing: { code: engine ? engine.settings.pairCode : '', port: engine ? engine.settings.hubPort : 47821, addresses: hub ? hub.addresses() : [] },
    killSwitch: 'Ctrl+Alt+X',
  };
}
const hostChanged = () => send('host', hostInfo());

function send(ev, data) {
  if (win && !win.isDestroyed()) win.webContents.send('ob:event', ev, data);
  if (hub) hub.broadcast(ev, data);
}

async function extraCall(method, a) {
  switch (method) {
    case 'startOllama': return ensureOllama(false);
    case 'openExternal': if (/^https?:\/\//.test(a.url)) shell.openExternal(a.url); return true;
    case 'regenCode': engine.settings.pairCode = newCode(); engine.save(); hub.code = engine.settings.pairCode; hostChanged(); return engine.settings.pairCode;
    case 'log': return logLines.slice(-200).join('\n');
    case 'openData': shell.openPath(path.dirname(DATA)); return true;
    case 'tts': return speakNative(a.text);
    case 'ttsStop': try { ttsProc && ttsProc.kill(); } catch (e) { } return true;
    case 'createSandbox': return createSandbox(a.name || 'Bot Sandbox');
    case 'agentScript': return { path: HELPERS, code: engine.settings.pairCode, port: engine.settings.hubPort, addresses: hub.addresses() };
    default: throw new Error('Unknown call ' + method);
  }
}

// Linux TTS fallback when Chromium has no speechSynthesis voices
let ttsProc = null;
function speakNative(text) {
  return new Promise((resolve) => {
    const tries = process.platform === 'linux' ? [['spd-say', ['-w', text]], ['espeak-ng', [text]], ['espeak', [text]]] : [];
    const next = () => {
      const t = tries.shift(); if (!t) return resolve(false);
      ttsProc = spawn(t[0], t[1]); ttsProc.on('error', next); ttsProc.on('exit', (c) => resolve(true));
    };
    next();
  });
}

// ---------- Ollama: make sure the local model server is running ----------
function ollamaUp(url) {
  return fetch(String(url || 'http://127.0.0.1:11434').replace(/\/$/, '') + '/api/tags', { signal: AbortSignal.timeout(2500) }).then((r) => r.ok, () => false);
}
function which(cmd) {
  try { return require('child_process').execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch (e) { return ''; }
}
function detached(cmd, args) {
  try { const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }); p.on('error', () => { }); p.unref(); return true; } catch (e) { return false; }
}
let ollamaStarting = null;
async function ensureOllama(quiet) {
  const url = engine && engine.settings.ollamaUrl;
  if (!/127\.0\.0\.1|localhost/.test(url || 'localhost')) return true; // remote Ollama: not ours to start
  if (await ollamaUp(url)) return true;
  if (ollamaStarting) return ollamaStarting;
  ollamaStarting = (async () => {
    let started = false;
    if (process.platform === 'win32') {
      const app = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama app.exe');
      if (fs.existsSync(app)) started = detached(app, []);
      else { const bin = which('ollama'); if (bin) started = detached(bin, ['serve']); }
    } else if (process.platform === 'linux') {
      // installed with ollama.com/install.sh → a systemd service (may show a password prompt the first time)
      const svc = await new Promise((res) => require('child_process').execFile('systemctl', ['start', 'ollama'], { timeout: 60000 }, (err) => res(!err)));
      started = svc;
      if (!svc) { const bin = which('ollama'); if (bin) started = detached(bin, ['serve']); }
    } else { const bin = which('ollama'); if (bin) started = detached(bin, ['serve']); }
    if (!started) {
      if (!quiet) send('toast', { text: 'Ollama isn\'t installed. Get it from ollama.com, then reopen OpenBot.' });
      log('ollama: not installed'); return false;
    }
    log('ollama: starting…');
    for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 1000)); if (await ollamaUp(url)) { log('ollama: up'); send('toast', { text: '🦙 Ollama started.' }); return true; } }
    if (!quiet) send('toast', { text: 'Ollama didn\'t start. Open a terminal and run: ollama serve' });
    return false;
  })();
  try { return await ollamaStarting; } finally { ollamaStarting = null; }
}

// Windows Sandbox: a throwaway computer for a bot. Needs Windows 10/11 Pro with "Windows Sandbox" turned on.
function createSandbox(name) {
  if (process.platform !== 'win32') throw new Error('Windows Sandbox is only on Windows. On Linux, run a Windows VM and start the agent inside it.');
  const wsb = path.join(app.getPath('userData'), 'OpenBot-Sandbox.wsb');
  const xml = `<Configuration>
  <Networking>Enable</Networking>
  <ClipboardRedirection>Enable</ClipboardRedirection>
  <MappedFolders><MappedFolder><HostFolder>${HELPERS}</HostFolder><SandboxFolder>C:\\OpenBot</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder></MappedFolders>
  <LogonCommand><Command>powershell.exe -ExecutionPolicy Bypass -WindowStyle Minimized -File C:\\OpenBot\\pc-helper.ps1 -HubUrl auto -Code ${engine.settings.pairCode} -Name "${name.replace(/"/g, '')}"</Command></LogonCommand>
</Configuration>`;
  fs.writeFileSync(wsb, xml);
  shell.openPath(wsb).then((err) => { if (err) send('toast', { text: 'Could not start Windows Sandbox: ' + err + '. Turn it on in “Turn Windows features on or off”.' }); });
  return { ok: true, file: wsb };
}

function onRemoteComputer(name, ws) {
  const id = 'vm:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const existing = computers.get(id);
  if (existing) existing.attach(ws); else computers.set(id, new RemoteComputer(name, ws, log));
  log('computer connected: ' + name);
  send('toast', { text: `🖥️ ${name} connected. Assign it to a bot in the bot's Profile.` });
  ws.on('close', () => { log('computer disconnected: ' + name); hostChanged(); });
  hostChanged();
}

// Meeting events from the extension
function onMeet(j) {
  const b = engine.bot(j.bot && j.bot.id); if (!b) return;
  const thread = j.thread || 'dm:' + b.id;
  if (j.kind === 'joined') engine.addMessage(thread, { author: 'system', kind: 'event', text: `📞 ${b.name} joined the call` });
  if (j.kind === 'waiting') engine.addMessage(thread, { author: 'system', kind: 'event', text: `📞 ${b.name} is waiting to be let in` });
  if (j.kind === 'mention') {
    const m = engine.addMessage(thread, { author: 'system', text: `📞 In the meeting, ${j.from || 'someone'} said: “${j.text}”. If it's for you, answer them with meeting_chat (short, friendly). Use meeting_notes for context.` });
    engine.runBot(b.id, thread, m, 0);
  }
  if (j.kind === 'ended') {
    const m = engine.addMessage(thread, { author: 'system', text: `📞 The meeting ended. Transcript and chat:\n${String(j.transcript || '').slice(-12000)}\n\nWrite a short summary for ${engine.settings.userName}: key points, decisions, action items (with owners). Then send it with notify.` });
    engine.runBot(b.id, thread, m, 0);
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 360, minHeight: 480, show: false, backgroundColor: '#F4F5F7', icon: ICON, title: 'OpenBot', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => { if (!quitting && tray) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon-32.png')));
    tray.setToolTip('OpenBot');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open OpenBot', click: () => { win.show(); win.focus(); } },
      { label: 'Stop all bots  (Ctrl+Alt+X)', click: () => engine.stopAll() },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } },
    ]));
    tray.on('click', () => { win.show(); win.focus(); });
  } catch (e) { tray = null; }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'notifications', 'clipboard-sanitized-write'].includes(perm)));
  cursors = new Cursors(__dirname);
  cursors.init();
  computers.set('local', new LocalComputer(HELPERS, log, capture));

  const hubShim = { ext: (...a) => hub.ext(...a), extConnected: () => !!(hub && hub.extConnected()) };
  engine = new Engine({
    load, save,
    defaultSettings: { userName: (os.userInfo().username || 'You').replace(/^./, (c) => c.toUpperCase()), restoreCursor: true, cursorSpeed: 1, meetAnnounce: true, hubPort: 47821 },
    provider: () => (process.platform === 'linux' ? { options: { num_thread: Math.max(2, os.cpus().length - 2) } } : {}),
    hostTools: (bot) => tools.forBot(bot),
    hostPrompt: (bot) => tools.prompt(bot),
    hostInfo, extraCall,
    onStopAll: () => { cursors.hideAll(); hub && hub.extEvent('stopAll', {}); },
    onRunEnd: (bot) => cursors.idle(bot, 4000),
    beforeRun: () => ensureOllama(false),
  });
  if (!engine.settings.pairCode) { engine.settings.pairCode = newCode(); engine.save(); }
  tools = makeTools({ engine, computers, cursors, hub: hubShim });

  hub = new Hub({ port: engine.settings.hubPort || 47821, code: engine.settings.pairCode, engine, onComputer: onRemoteComputer, log });
  hub.on('call', (m, a) => engine.call(m, a));
  hub.on('changed', hostChanged);
  hub.on('meet', onMeet);
  hub.start();

  engine.on('*', (ev, data) => send(ev, data));
  engine.on('notify', (n) => {
    if (win && win.isFocused()) return;
    if (!Notification.isSupported()) return;
    const no = new Notification({ title: n.bot ? n.bot.name : 'OpenBot', body: n.text, icon: path.join(__dirname, 'assets', 'icon-128.png'), silent: false });
    no.on('click', () => { win.show(); win.focus(); send('open', n.thread); });
    no.show();
  });

  ipcMain.handle('ob:call', (e, method, args) => engine.call(method, args));
  globalShortcut.register('CommandOrControl+Alt+X', () => { engine.stopAll(); send('toast', { text: '⏹ All bots stopped.' }); });

  if (!process.env.OB_NO_WINDOW) createWindow();
  setTimeout(() => ensureOllama(false), 1500);
  setInterval(() => { if (engine.runs.size === 0) ensureOllama(true); }, 5 * 60e3);
  if (!process.env.OB_NO_TRAY) createTray();
  if (process.platform === 'win32') computers.get('local').backend.start().catch((e) => log('helper: ' + e.message));
});

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('before-quit', () => { quitting = true; try { engine.flush(); } catch (e) { } for (const c of computers.values()) try { c.backend.stop && c.backend.stop(); } catch (e) { } });
app.on('window-all-closed', () => { if (!tray) app.quit(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
