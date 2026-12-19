// Ghost cursors: transparent click-through overlay windows that draw each bot's own cursor.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

class Cursors {
  constructor(rootDir) {
    this.rootDir = rootDir;
    this.wins = [];
    this.pos = new Map(); // botId -> {x,y} in DIP
    this.hideTimers = new Map();
  }

  init() {
    // Overlays are created on first use and hidden whenever no bot cursor is on screen:
    // a full-screen transparent always-on-top window makes X11 compositors redraw everything (input lag).
    this.visible = new Set();
    const rb = () => { if (this.wins.length) this.rebuild(); };
    screen.on('display-added', rb);
    screen.on('display-removed', rb);
    screen.on('display-metrics-changed', rb);
  }
  ensure() { if (!this.wins.length) this.rebuild(); }
  hideWindowsSoon() {
    clearTimeout(this._hw);
    this._hw = setTimeout(() => { if (!this.visible.size) for (const w of this.wins) if (!w.isDestroyed() && w.isVisible()) w.hide(); }, 500);
  }

  rebuild() {
    for (const w of this.wins) { try { w.destroy(); } catch (e) { } }
    this.wins = screen.getAllDisplays().map((d) => {
      const w = new BrowserWindow({
        x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
        transparent: true, frame: false, alwaysOnTop: true, skipTaskbar: true, focusable: false,
        resizable: false, movable: false, hasShadow: false, show: false, enableLargerThanScreen: true,
        backgroundColor: '#00000000',
        webPreferences: { preload: path.join(this.rootDir, 'overlay-preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: true },
      });
      w.setIgnoreMouseEvents(true);
      w.setAlwaysOnTop(true, 'screen-saver');
      try { w.setContentProtection(true); } catch (e) { } // keep ghost cursors out of the bots' own screenshots
      w.loadFile(path.join(this.rootDir, 'renderer', 'overlay.html'));
      w._ready = new Promise((res) => w.webContents.once('did-finish-load', () => { w.webContents.send('overlay:init', { bounds: d.bounds }); res(); }));
      w._bounds = d.bounds;
      return w;
    });
  }

  toDip(x, y) {
    if (process.platform === 'win32' && screen.screenToDipPoint) return screen.screenToDipPoint({ x, y });
    const sf = screen.getPrimaryDisplay().scaleFactor || 1;
    return { x: x / sf, y: y / sf };
  }

  showAll() { clearTimeout(this._hw); for (const w of this.wins) if (!w.isDestroyed() && !w.isVisible()) w.showInactive(); }

  send(msg) { for (const w of this.wins) if (!w.isDestroyed()) w.webContents.send('overlay:cursor', msg); }

  // Glide bot's cursor to a physical-pixel target. Resolves when the animation lands.
  async glide(bot, physX, physY, opts = {}) {
    this.ensure();
    if (!this.wins.length) return;
    await Promise.all(this.wins.map((w) => w._ready));
    this.visible.add(bot.id);
    this.showAll();
    const to = this.toDip(physX, physY);
    let from = this.pos.get(bot.id);
    if (!from) {
      const c = screen.getCursorScreenPoint();
      from = { x: c.x + 60, y: c.y + 60 };
    }
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const speed = opts.speed || 1;
    const duration = Math.round(Math.min(950, Math.max(260, 200 + dist * 0.55)) / speed);
    this.pos.set(bot.id, to);
    clearTimeout(this.hideTimers.get(bot.id));
    this.send({ kind: 'move', botId: bot.id, name: bot.name, avatar: bot.avatar, from, to, duration, label: opts.label || '' });
    await new Promise((r) => setTimeout(r, duration + 40));
  }

  click(bot, opts = {}) { this.send({ kind: 'click', botId: bot.id, button: opts.button || 'left' }); }
  label(bot, text) { this.send({ kind: 'label', botId: bot.id, label: text || '' }); }

  // Hide a bot's cursor after it's been idle for a while.
  idle(bot, ms = 5000) {
    clearTimeout(this.hideTimers.get(bot.id));
    this.hideTimers.set(bot.id, setTimeout(() => { this.send({ kind: 'hide', botId: bot.id }); this.pos.delete(bot.id); this.visible.delete(bot.id); this.hideWindowsSoon(); }, ms));
  }
  hideAll() { this.send({ kind: 'hideAll' }); this.pos.clear(); this.visible.clear(); this.hideWindowsSoon(); }
}

module.exports = { Cursors };
