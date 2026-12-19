// Hub server: lets the Chrome extension, the iPhone app and remote computers (VMs / Windows Sandbox) connect.
//   /ext       Chrome extension (tool bridge + meeting events)      — localhost only, or with pairing code
//   /ui        phone / side panel UI clients (same call/event API as the desktop window)
//   /computer  remote computer agents (pc-helper.ps1 -HubUrl)
//   /gguf      lets the phone download a model from this PC's Ollama library for offline use
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');

class Hub {
  constructor({ port, code, engine, onComputer, log }) {
    Object.assign(this, { port, code, engine, onComputer, log });
    this.extSock = null; this.extPending = new Map(); this.n = 1; this.uiClients = new Set(); this.extInfo = null;
    this.handlers = {};
  }
  on(ev, fn) { this.handlers[ev] = fn; }
  isLocal(req) { const a = req.socket.remoteAddress || ''; return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'; }
  authed(req, url) { return url.searchParams.get('code') === this.code || (this.isLocal(req) && /^chrome-extension:\/\//.test(req.headers.origin || 'chrome-extension://')); }
  addresses() {
    const out = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push({ name, address: i.address });
    return out;
  }

  start() {
    const server = http.createServer((req, res) => this.http(req, res));
    const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
    server.on('upgrade', (req, sock, head) => {
      const url = new URL(req.url, 'http://x');
      if (!this.authed(req, url)) { sock.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); sock.destroy(); return; }
      wss.handleUpgrade(req, sock, head, (ws) => {
        if (url.pathname === '/ext') this.attachExt(ws);
        else if (url.pathname === '/computer') this.onComputer(url.searchParams.get('name') || 'Remote PC', ws);
        else this.attachUi(ws);
      });
    });
    server.on('error', (e) => this.log('hub error: ' + e.message));
    server.listen(this.port, '0.0.0.0', () => this.log('hub listening on ' + this.port));
    this.server = server;
    setInterval(() => { for (const c of this.uiClients) try { c.ping(); } catch (e) { } if (this.extSock) try { this.extSock.send(JSON.stringify({ type: 'ping' })); } catch (e) { } }, 20000);
  }

  http(req, res) {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (url.pathname === '/hello') { res.end(JSON.stringify({ app: 'OpenBot', name: os.hostname(), needsCode: true })); return; }
    if (url.searchParams.get('code') !== this.code) { res.statusCode = 401; res.end('pairing code required'); return; }
    if (url.pathname === '/gguf') return this.serveGguf(url.searchParams.get('model'), req, res);
    if (url.pathname === '/models') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(this.ollamaModels())); return;
    }
    res.statusCode = 404; res.end();
  }

  // Ollama keeps models as GGUF blobs; the phone can download one for offline use.
  // Ollama stores models in ~/.ollama/models, or (Linux system install) /usr/share/ollama/.ollama/models
  ollamaDir() {
    const c = [process.env.OLLAMA_MODELS, path.join(os.homedir(), '.ollama', 'models'), '/usr/share/ollama/.ollama/models', '/var/lib/ollama/.ollama/models'].filter(Boolean);
    return c.find((d) => { try { return fs.readdirSync(path.join(d, 'manifests')).length > 0; } catch (e) { return false; } }) || c[1];
  }
  ollamaModels() {
    const base = path.join(this.ollamaDir(), 'manifests', 'registry.ollama.ai', 'library');
    const out = [];
    try {
      for (const name of fs.readdirSync(base)) for (const tag of fs.readdirSync(path.join(base, name))) {
        try {
          const man = JSON.parse(fs.readFileSync(path.join(base, name, tag), 'utf8'));
          const layer = (man.layers || []).find((l) => /image\.model$/.test(l.mediaType));
          if (layer) out.push({ model: `${name}:${tag}`, size: layer.size, digest: layer.digest });
        } catch (e) { }
      }
    } catch (e) { }
    return out.sort((a, b) => a.size - b.size);
  }
  serveGguf(model, req, res) {
    const m = this.ollamaModels().find((x) => x.model === model);
    if (!m) { res.statusCode = 404; res.end('model not found'); return; }
    const file = path.join(this.ollamaDir(), 'blobs', m.digest.replace(':', '-'));
    let st; try { st = fs.statSync(file); } catch (e) { res.statusCode = 404; res.end('blob missing'); return; }
    const range = req.headers.range && req.headers.range.match(/bytes=(\d+)-(\d*)/);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    if (range) {
      const start = +range[1], end = range[2] ? +range[2] : st.size - 1;
      res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`); res.setHeader('Content-Length', end - start + 1);
      fs.createReadStream(file, { start, end }).pipe(res);
    } else { res.setHeader('Content-Length', st.size); fs.createReadStream(file).pipe(res); }
  }

  // ---- UI clients (phone app, side panel) ----
  attachUi(ws) {
    this.uiClients.add(ws);
    ws.on('message', async (d) => {
      let j; try { j = JSON.parse(String(d)); } catch (e) { return; }
      if (!j.call) return;
      try { const result = await this.handlers.call(j.call, j.args || {}, 'remote'); ws.send(JSON.stringify({ id: j.id, result })); }
      catch (e) { ws.send(JSON.stringify({ id: j.id, error: e.message })); }
    });
    ws.on('close', () => { this.uiClients.delete(ws); this.handlers.changed && this.handlers.changed(); });
    this.handlers.changed && this.handlers.changed();
  }
  broadcast(event, data) {
    if (!this.uiClients.size) return;
    const s = JSON.stringify({ event, data });
    for (const c of this.uiClients) if (c.readyState === 1) { if (event === 'screen' && c.bufferedAmount > 2e6) continue; c.send(s); }
  }

  // ---- Chrome extension ----
  attachExt(ws) {
    if (this.extSock) try { this.extSock.close(); } catch (e) { }
    this.extSock = ws;
    ws.on('message', (d) => {
      let j; try { j = JSON.parse(String(d)); } catch (e) { return; }
      if (j.type === 'hello') { this.extInfo = j; this.handlers.changed && this.handlers.changed(); return; }
      if (j.type === 'result') { const p = this.extPending.get(j.id); if (p) { this.extPending.delete(j.id); clearTimeout(p.t); j.error ? p.reject(new Error(j.error)) : p.resolve(j.result); } return; }
      if (j.type === 'call') { // the side panel can talk to the hub through the extension's socket too
        Promise.resolve(this.handlers.call(j.call, j.args || {}, 'ext')).then((result) => ws.send(JSON.stringify({ type: 'callResult', id: j.id, result })), (e) => ws.send(JSON.stringify({ type: 'callResult', id: j.id, error: e.message })));
        return;
      }
      if (j.type === 'meet') { this.handlers.meet && this.handlers.meet(j); return; }
    });
    ws.on('close', () => { if (this.extSock === ws) { this.extSock = null; this.extInfo = null; for (const p of this.extPending.values()) p.reject(new Error('Chrome extension disconnected')); this.extPending.clear(); this.handlers.changed && this.handlers.changed(); } });
  }
  extConnected() { return !!(this.extSock && this.extSock.readyState === 1); }
  ext(tool, args, timeout) {
    if (!this.extConnected()) return Promise.reject(new Error('The OpenBot Chrome extension is not connected. Open Chrome with the extension installed.'));
    const id = this.n++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.extPending.delete(id); reject(new Error('Chrome took too long (' + tool + ')')); }, timeout || 45000);
      this.extPending.set(id, { resolve, reject, t });
      this.extSock.send(JSON.stringify({ type: 'tool', id, tool, args }));
    });
  }
  extEvent(event, data) { if (this.extConnected()) this.extSock.send(JSON.stringify({ type: 'event', event, data })); }
}

module.exports = { Hub };
