// Computers the bots can drive: this PC (Windows or Linux), plus remote ones (VMs, Windows Sandbox, other PCs)
// that connect in to the hub with helpers/pc-helper.ps1 -HubUrl.
const { spawn, execFile } = require('child_process');
const path = require('path');
const os = require('os');

const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: opts.timeout || 20000, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) =>
    resolve({ ok: !err, code: err ? err.code : 0, stdout: String(stdout || ''), stderr: String(stderr || '') || (err ? err.message : '') }));
});

// ---------- Windows: persistent PowerShell helper over stdin/stdout ----------
class WinBackend {
  constructor(helperDir, log) { this.helper = path.join(helperDir, 'pc-helper.ps1'); this.log = log; this.proc = null; this.pending = new Map(); this.n = 1; this.buf = ''; this.ready = null; }
  start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.helper], { windowsHide: true });
      this.proc = p; let started = false;
      const t = setTimeout(() => { if (!started) reject(new Error('PC helper did not start')); }, 25000);
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', (d) => {
        this.buf += d; let nl;
        while ((nl = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, nl).trim(); this.buf = this.buf.slice(nl + 1); if (!line) continue;
          let j; try { j = JSON.parse(line); } catch (e) { this.log('helper: ' + line.slice(0, 200)); continue; }
          if (j.ready) { started = true; clearTimeout(t); resolve(); continue; }
          const pd = this.pending.get(j.id); if (pd) { this.pending.delete(j.id); clearTimeout(pd.t); j.ok ? pd.resolve(j.result) : pd.reject(new Error(j.error)); }
        }
      });
      p.stderr.on('data', (d) => this.log('helper err: ' + String(d).trim().slice(0, 300)));
      p.on('exit', () => { for (const v of this.pending.values()) v.reject(new Error('PC helper stopped')); this.pending.clear(); this.ready = null; this.proc = null; if (!started) reject(new Error('PC helper failed to start')); });
    });
    return this.ready;
  }
  async call(cmd, args = {}, timeout = 30000) {
    await this.start();
    const id = this.n++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('PC helper timeout: ' + cmd)); }, timeout);
      this.pending.set(id, { resolve, reject, t });
      this.proc.stdin.write(JSON.stringify(Object.assign({ id, cmd }, args)) + '\n');
    });
  }
  stop() { try { this.proc && this.proc.kill(); } catch (e) { } }
}

// ---------- Linux: xdotool / wmctrl / AT-SPI (X11; Wayland works for XWayland apps) ----------
const XKEY = { enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', backspace: 'BackSpace', delete: 'Delete', del: 'Delete', tab: 'Tab', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next', space: 'space', win: 'super', windows: 'super', meta: 'super', cmd: 'super', ctrl: 'ctrl', control: 'ctrl', alt: 'alt', shift: 'shift', insert: 'Insert', capslock: 'Caps_Lock', printscreen: 'Print', volumeup: 'XF86AudioRaiseVolume', volumedown: 'XF86AudioLowerVolume', mute: 'XF86AudioMute', playpause: 'XF86AudioPlay', '-': 'minus', '=': 'equal', '.': 'period', ',': 'comma', '/': 'slash' };
class LinuxBackend {
  constructor(helperDir, log) { this.helperDir = helperDir; this.log = log; }
  async xd(args) { const r = await run('xdotool', args); if (!r.ok && /ENOENT/.test(r.stderr)) throw new Error('xdotool is not installed. Run: sudo apt install xdotool wmctrl'); return r; }
  async pos() { const r = await this.xd(['getmouselocation', '--shell']); const x = +(r.stdout.match(/X=(\d+)/) || [])[1], y = +(r.stdout.match(/Y=(\d+)/) || [])[1]; return { x, y }; }
  async call(cmd, a = {}) {
    switch (cmd) {
      case 'ping': return { pong: true };
      case 'pos': return this.pos();
      case 'move': await this.xd(['mousemove', String(a.x), String(a.y)]); return { ok: true };
      case 'click': {
        const old = await this.pos().catch(() => null);
        const btn = a.button === 'right' ? '3' : a.button === 'middle' ? '2' : '1';
        await this.xd(['mousemove', String(a.x), String(a.y), 'sleep', '0.04', 'click', '--repeat', String(a.count || 1), '--delay', '80', btn]);
        if (a.restore !== false && old) await this.xd(['mousemove', String(old.x), String(old.y)]);
        return { ok: true };
      }
      case 'drag': {
        const old = await this.pos().catch(() => null);
        await this.xd(['mousemove', String(a.x), String(a.y), 'mousedown', '1', 'sleep', '0.08', 'mousemove', String(a.x2), String(a.y2), 'sleep', '0.08', 'mouseup', '1']);
        if (a.restore !== false && old) await this.xd(['mousemove', String(old.x), String(old.y)]);
        return { ok: true };
      }
      case 'scroll': {
        const old = await this.pos().catch(() => null);
        const n = Math.min(30, Math.abs(a.amount || 3));
        await this.xd(['mousemove', String(a.x), String(a.y), 'click', '--repeat', String(n), '--delay', '30', a.amount > 0 ? '4' : '5']);
        if (a.restore !== false && old) await this.xd(['mousemove', String(old.x), String(old.y)]);
        return { ok: true };
      }
      case 'type': await this.xd(['type', '--delay', '8', '--', Buffer.from(a.b64, 'base64').toString('utf8')]); return { ok: true };
      case 'keys': {
        const combo = String(a.combo).split('+').map((k) => k.trim()).filter(Boolean).map((k) => XKEY[k.toLowerCase()] || (/^f\d{1,2}$/i.test(k) ? k.toUpperCase() : k)).join('+');
        for (let i = 0; i < Math.min(50, a.times || 1); i++) await this.xd(['key', '--clearmodifiers', combo]);
        return { ok: true };
      }
      case 'windows': {
        const r = await run('wmctrl', ['-l']);
        let wins = [];
        if (r.ok) wins = r.stdout.split('\n').filter(Boolean).map((l) => { const m = l.match(/^(\S+)\s+\S+\s+\S+\s+(.*)$/); return m && { title: m[2], handle: m[1] }; }).filter(Boolean);
        else { const s = await this.xd(['search', '--onlyvisible', '--name', '.']); for (const id of s.stdout.split('\n').filter(Boolean).slice(0, 60)) { const n = await this.xd(['getwindowname', id]); if (n.stdout.trim()) wins.push({ title: n.stdout.trim(), handle: id }); } }
        const act = await this.xd(['getactivewindow', 'getwindowname']).catch(() => ({ stdout: '' }));
        return { windows: wins, active: act.stdout.trim() };
      }
      case 'focus': {
        const t = Buffer.from(a.b64, 'base64').toString('utf8');
        let r = await run('wmctrl', ['-a', t]);
        if (!r.ok) r = await this.xd(['search', '--onlyvisible', '--name', t, 'windowactivate']);
        if (!r.ok) throw new Error(`No window matching '${t}'`);
        return { ok: true, title: t };
      }
      case 'active': { const r = await this.xd(['getactivewindow', 'getwindowname']); return { title: r.stdout.trim() }; }
      case 'elements': {
        const r = await run('python3', [path.join(this.helperDir, 'atspi-elements.py'), String(a.max || 160)], { timeout: 30000 });
        let j; try { j = JSON.parse(r.stdout); } catch (e) { throw new Error('AT-SPI helper failed: ' + (r.stderr || r.stdout).slice(0, 200)); }
        if (j.error) throw new Error(j.error);
        return j;
      }
      case 'open': {
        const t = Buffer.from(a.b64, 'base64').toString('utf8');
        const target = /^(https?:|file:|\/)/.test(t) ? ['xdg-open', [t]] : ['gtk-launch', [t]];
        let r = await run(target[0], target[1], { timeout: 8000 });
        if (!r.ok) { const p = spawn(t.split(' ')[0], t.split(' ').slice(1), { detached: true, stdio: 'ignore' }); p.on('error', () => { }); p.unref(); r = { ok: true }; }
        return { ok: r.ok };
      }
      case 'run': { const r = await run('bash', ['-lc', Buffer.from(a.b64, 'base64').toString('utf8')], { timeout: 120000 }); return { exitCode: r.code, stdout: (r.stdout + r.stderr).slice(-20000) }; }
      default: throw new Error('Unsupported on Linux: ' + cmd);
    }
  }
  stop() { }
}

// ---------- Simulated (macOS/dev) ----------
class SimBackend {
  constructor(log) { this.log = log; }
  async call(cmd, a) {
    this.log('[sim] ' + cmd);
    if (cmd === 'elements') return { window: 'Simulated window', elements: [{ type: 'Button', name: 'Save', enabled: true, x: 100, y: 100, w: 80, h: 30 }, { type: 'Edit', name: 'Search', value: '', enabled: true, x: 300, y: 100, w: 300, h: 30 }] };
    if (cmd === 'windows') return { windows: [{ title: 'Simulated window', handle: 1 }], active: 'Simulated window' };
    if (cmd === 'active') return { title: 'Simulated window' };
    if (cmd === 'run') return { exitCode: 0, stdout: '(simulated)' };
    return { ok: true, simulated: true };
  }
  stop() { }
}

// ---------- One computer the bots can use ----------
class Computer {
  constructor(o) { Object.assign(this, o); this.ui = new Map(); }
  get online() { return this.kind === 'remote' ? !!(this.ws && this.ws.readyState === 1) : true; }
  info() { return { id: this.id, name: this.name, kind: this.kindLabel, online: this.online, detail: this.detail || '' }; }
  call(cmd, args, timeout) { return this.backend.call(cmd, args, timeout); }
}

class LocalComputer extends Computer {
  constructor(helperDir, log, capture) {
    const plat = process.platform;
    const backend = plat === 'win32' ? new WinBackend(helperDir, log) : plat === 'linux' ? new LinuxBackend(helperDir, log) : new SimBackend(log);
    super({ id: 'local', name: `This PC (${os.hostname()})`, kind: 'local', kindLabel: plat === 'win32' ? 'Windows' : plat === 'linux' ? 'Linux' : 'Simulated', backend });
    this.capture = capture; // desktopCapturer-based fallback (Linux/mac)
    if (plat === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland') this.detail = 'Wayland: native Wayland apps can only be seen, not clicked. Log in with an X11 session for full control.';
  }
  async screenshot(max) {
    if (process.platform === 'win32') { const r = await this.call('shot', { max: max || 1280 }, 30000); return { image: 'data:image/jpeg;base64,' + r.jpeg, w: r.w, h: r.h, physW: r.physW, physH: r.physH }; }
    return this.capture(max || 1280);
  }
}

class RemoteComputer extends Computer {
  constructor(name, ws, log) {
    super({ id: 'vm:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, kind: 'remote', kindLabel: 'Remote / VM', log });
    this.pending = new Map(); this.n = 1;
    this.backend = { call: (cmd, args, timeout) => this.send(cmd, args, timeout) };
    this.attach(ws);
  }
  attach(ws) {
    this.ws = ws;
    ws.on('message', (d) => {
      let j; try { j = JSON.parse(String(d)); } catch (e) { return; }
      const p = this.pending.get(j.id); if (p) { this.pending.delete(j.id); clearTimeout(p.t); j.ok ? p.resolve(j.result) : p.reject(new Error(j.error)); }
    });
    ws.on('close', () => { for (const p of this.pending.values()) p.reject(new Error(this.name + ' disconnected')); this.pending.clear(); });
  }
  send(cmd, args = {}, timeout = 45000) {
    if (!this.online) return Promise.reject(new Error(`${this.name} is offline. Start the OpenBot computer agent on it.`));
    const id = this.n++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('Timeout talking to ' + this.name)); }, timeout);
      this.pending.set(id, { resolve, reject, t });
      this.ws.send(JSON.stringify(Object.assign({ id, cmd }, args)));
    });
  }
  async screenshot(max) { const r = await this.call('shot', { max: max || 1280 }, 45000); return { image: 'data:image/jpeg;base64,' + r.jpeg, w: r.w, h: r.h, physW: r.physW, physH: r.physH }; }
}

module.exports = { LocalComputer, RemoteComputer, run };
