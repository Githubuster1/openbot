// Side panel host: uses the desktop hub when it's running; otherwise runs bots right here on Ollama (browser tools only).
(function () {
  const listeners = {};
  const fire = (ev, d) => (listeners[ev] || []).forEach((f) => { try { f(d); } catch (e) { console.error(e); } });
  const on = (ev, f) => (listeners[ev] = listeners[ev] || []).push(f);
  let ready;
  function remote() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket('ws://127.0.0.1:47821/ui');
      const pend = new Map(); let n = 1;
      const t = setTimeout(() => { try { ws.close(); } catch (e) { } reject(new Error('no hub')); }, 1500);
      ws.onopen = () => { clearTimeout(t); resolve({ call: (c, a) => new Promise((res, rej) => { const id = n++; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, call: c, args: a || {} })); }), on }); };
      ws.onmessage = (e) => { const j = JSON.parse(e.data); if (j.id) { const p = pend.get(j.id); if (p) { pend.delete(j.id); j.error ? p.rej(new Error(j.error)) : p.res(j.result); } } else fire(j.event, j.data); };
      ws.onerror = () => reject(new Error('no hub'));
      ws.onclose = () => setTimeout(() => location.reload(), 3000);
    });
  }
  function local() {
    const T = (name, risk, label, description, props, req, tool) => ({ name, risk, label: () => label, description, parameters: { type: 'object', properties: props, required: req }, run: (a, c) => chrome.runtime.sendMessage({ from: 'panel', tool, args: Object.assign({ bot: { id: c.bot.id, name: c.bot.name, avatar: c.bot.avatar } }, a) }).then((r) => (r.error ? { error: r.error } : r.result)) });
    const tools = [
      T('browser_open', 'act', 'Opening a page', 'Open a URL in a new tab.', { url: { type: 'string' } }, ['url'], 'open'),
      T('browser_read', 'low', 'Reading the page', 'Read the current tab: text and numbered elements.', { full_text: { type: 'boolean' } }, [], 'read'),
      T('browser_click', 'act', 'Clicking', 'Click a numbered element from browser_read.', { element: { type: 'number' } }, ['element'], 'click'),
      T('browser_type', 'act', 'Typing', 'Type into a numbered input; submit presses Enter.', { element: { type: 'number' }, text: { type: 'string' }, submit: { type: 'boolean' } }, ['element', 'text'], 'type'),
      T('browser_scroll', 'low', 'Scrolling', 'Scroll the page.', { direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] } }, ['direction'], 'scroll'),
      T('browser_tabs', 'low', 'Checking tabs', 'List tabs.', {}, [], 'tabs'),
    ];
    const engine = new OBEngine.Engine({
      load: () => { try { return JSON.parse(localStorage.getItem('openbot') || 'null'); } catch (e) { return null; } },
      save: (d) => localStorage.setItem('openbot', JSON.stringify(d)),
      hostTools: () => tools,
      hostPrompt: () => '\nYou are running inside the Chrome side panel (the desktop hub is not running), so you can only use Chrome: browser_open / browser_read / browser_click / browser_type.',
      hostInfo: () => ({ label: 'Chrome only', status: 'busy', detail: 'Desktop hub not running — bots run here on Ollama with browser tools only.', computers: [] }),
    });
    engine.on('*', (ev, p) => fire(ev, p));
    return { call: (m, a) => engine.call(m, a || {}), on };
  }
  ready = remote().catch(() => local()).then((b) => { window.OBHost.backend = b; });
  window.OBHost = { platform: 'extension', ready, openExternal: (u) => chrome.tabs.create({ url: u }),
    voice: ('webkitSpeechRecognition' in window) ? {
      listen(onP) { return new Promise((res, rej) => { const r = new webkitSpeechRecognition(); this.r = r; r.interimResults = true; r.lang = 'en-US'; let fin = ''; r.onresult = (e) => { let s = ''; for (const x of e.results) s += x[0].transcript; fin = s; onP && onP(s); }; r.onerror = (e) => (e.error === 'no-speech' ? res('') : rej(new Error(e.error === 'not-allowed' ? 'Allow the microphone for the extension' : e.error))); r.onend = () => res(fin); r.start(); }); },
      stopListening() { try { this.r && this.r.stop(); } catch (e) { } },
      speak(text) { return new Promise((r) => { const u = new SpeechSynthesisUtterance(text); u.onend = u.onerror = r; speechSynthesis.speak(u); }); },
      stopSpeaking() { speechSynthesis.cancel(); },
    } : null,
  };
})();
