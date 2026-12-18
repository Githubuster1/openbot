// iOS host. Online: talks to the OpenBot hub on your PC (bots can use the PC, VMs, Chrome, Meet).
// Offline (plane mode, no PC): bots run right here on an on-device model; PC jobs get queued and sent later.
(function () {
  const W = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ob;
  let n = 1; const pend = new Map(); const nl = {};
  const native = (op, args) => new Promise((res, rej) => { if (!W) return rej(new Error('native bridge missing')); const id = n++; pend.set(id, { res, rej }); W.postMessage({ op, id, args: args || {} }); });
  window.OBNative = {
    _reply(id, v, e) { const p = pend.get(id); if (!p) return; pend.delete(id); e ? p.rej(new Error(e)) : p.res(v); },
    _emit(ev, v) { (nl[ev] || []).forEach((f) => f(v)); },
    on(ev, f) { (nl[ev] = nl[ev] || []).push(f); },
  };
  const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
  const listeners = {};
  const fire = (ev, d) => (listeners[ev] || []).forEach((f) => { try { f(d); } catch (e) { console.error(e); } });
  const on = (ev, f) => (listeners[ev] = listeners[ev] || []).push(f);
  const toast = (text) => window.OBApp && window.OBApp.toast({ text });

  const MODELS = [
    { name: 'Qwen3-1.7B-Q4_K_M.gguf', label: 'Qwen3 1.7B — best all-rounder (1.1 GB)', url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf' },
    { name: 'Qwen3-4B-Q4_K_M.gguf', label: 'Qwen3 4B — smarter, needs a newer iPhone (2.5 GB)', url: 'https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf' },
    { name: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf', label: 'Llama 3.2 3B (2.0 GB)', url: 'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf' },
    { name: 'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf', label: 'Qwen2.5 0.5B — tiny & fast, basic (0.4 GB)', url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf' },
  ];

  // ---------- on-device model provider ----------
  function family(name) { name = (name || '').toLowerCase(); return /llama-?3/.test(name) ? 'llama3' : /gemma/.test(name) ? 'gemma' : 'chatml'; }
  function format(messages, fam) {
    if (fam === 'llama3') return messages.map((m) => `<|start_header_id|>${m.role === 'tool' ? 'user' : m.role}<|end_header_id|>\n\n${m.content}<|eot_id|>`).join('') + '<|start_header_id|>assistant<|end_header_id|>\n\n';
    if (fam === 'gemma') { let sys = ''; return messages.map((m) => { if (m.role === 'system') { sys = m.content + '\n\n'; return ''; } const r = m.role === 'assistant' ? 'model' : 'user'; const c = (r === 'user' ? sys : '') + m.content; if (r === 'user') sys = ''; return `<start_of_turn>${r}\n${c}<end_of_turn>\n`; }).join('') + '<start_of_turn>model\n'; }
    return messages.map((m) => `<|im_start|>${m.role === 'tool' ? 'user' : m.role}\n${m.content}${m.role === 'system' && /qwen3/i.test(LS.get('ob-model', '')) ? ' /no_think' : ''}<|im_end|>\n`).join('') + '<|im_start|>assistant\n';
  }
  let genSeq = 0;
  const STOPS = ['<|im_end|>', '<|eot_id|>', '<end_of_turn>', '<|im_start|>', '<|endoftext|>'];
  async function ensureModel() {
    const m = LS.get('ob-model', null);
    if (!m) throw new Error('No on-device model yet. Open Settings → On-device model and download one (do it before your flight!).');
    await native('load', { name: m });
    return m;
  }
  async function chatStream({ messages, signal, onChunk }) {
    const model = await ensureModel();
    const prompt = format(messages, family(model));
    let text = '';
    const gen = await new Promise((resolve, reject) => {
      const id = n; // the native call id doubles as the generation id
      const tok = (v) => {
        if (v.gen !== id) return;
        text += v.text;
        let cut = -1;
        for (const s of STOPS) { const i = text.indexOf(s); if (i >= 0 && (cut < 0 || i < cut)) cut = i; }
        const tclose = text.indexOf('</tool>'); if (tclose >= 0) cut = cut < 0 ? tclose + 7 : Math.min(cut, tclose + 7);
        if (cut >= 0) { text = text.slice(0, cut); native('stop', { gen: id }); }
        else onChunk && onChunk({ type: 'token', text: v.text });
      };
      OBNative.on('token', tok);
      if (signal) signal.addEventListener('abort', () => native('stop', { gen: id }));
      native('generate', { prompt, maxTokens: 1200 }).then(resolve, reject);
    });
    void gen; genSeq++;
    return { role: 'assistant', content: text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), tool_calls: [] };
  }

  // ---------- web search on the phone (works with internet but no PC) ----------
  const strip = (html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,svg,nav,footer,header,form,iframe').forEach((e) => e.remove());
    const main = doc.querySelector('article,main,[role=main]') || doc.body;
    return { title: (doc.title || '').trim(), text: ((main && main.innerText) || (main && main.textContent) || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() };
  };
  async function webSearch(q) {
    const r = await native('http', { url: 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q) });
    const doc = new DOMParser().parseFromString(r.text || '', 'text/html');
    let out = [...doc.querySelectorAll('.result')].slice(0, 8).map((el) => {
      const a = el.querySelector('a.result__a'); if (!a) return null;
      let href = a.getAttribute('href') || '';
      const m = href.match(/uddg=([^&]+)/); if (m) href = decodeURIComponent(m[1]);
      if (href.startsWith('//')) href = 'https:' + href;
      const sn = el.querySelector('.result__snippet');
      return { title: a.textContent.trim(), url: href, snippet: sn ? sn.textContent.trim() : '' };
    }).filter((x) => x && /^https?:/.test(x.url) && !/duckduckgo\.com\/y\.js/.test(x.url));
    if (!out.length) {
      const r2 = await native('http', { url: 'https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q) });
      const d2 = new DOMParser().parseFromString(r2.text || '', 'text/html');
      out = [...d2.querySelectorAll('a.result-link')].slice(0, 8).map((a) => { let h = a.getAttribute('href') || ''; const m = h.match(/uddg=([^&]+)/); if (m) h = decodeURIComponent(m[1]); return { title: a.textContent.trim(), url: h, snippet: '' }; });
    }
    return out;
  }
  const webTools = [
    { name: 'web_search', risk: 'low', label: (a) => `Searching “${String(a.query || '').slice(0, 40)}”`, description: 'Search the web. Returns titles, links and snippets. Follow up with read_page on the best results.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      run: async (a) => { const res = await webSearch(a.query); if (!res.length) return 'No results (search may be blocked on this network). Answer from what you know and say so.'; return res.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.snippet}`).join('\n\n'); } },
    { name: 'read_page', risk: 'low', label: (a) => `Reading ${String(a.url || '').replace(/^https?:\/\//, '').slice(0, 40)}`, description: 'Read a web page and get its main text.', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      run: async (a) => { const r = await native('http', { url: a.url }); if (r.status >= 400) return `Page returned HTTP ${r.status}.`; const p = strip(r.text || ''); return `${p.title}\n${a.url}\n\n${p.text.slice(0, 5000)}${p.text.length > 5000 ? '\n…(cut)' : ''}`; } },
  ];

  // ---------- offline engine ----------
  function offlineEngine() {
    const queueTool = { name: 'queue_for_pc', risk: 'low', label: () => 'Queuing a job for the PC', description: "You're offline on the iPhone. If a task needs the PC, a website, a meeting or a big model, queue it here; it is sent to you on the PC as soon as the phone reconnects.", parameters: { type: 'object', properties: { task: { type: 'string' } }, required: ['task'] },
      run: (a, c) => { const q = LS.get('ob-queue', []); q.push({ bot: c.bot.name, task: a.task, ts: Date.now() }); LS.set('ob-queue', q); return 'Queued. It will run on the PC when the phone reconnects.'; } };
    const engine = new OBEngine.Engine({
      load: () => LS.get('ob-offline', null), save: (d) => LS.set('ob-offline', d),
      provider: () => ({ chatStream, textTools: true }),
      defaultSettings: { maxSteps: 10 },
      hostTools: () => (navigator.onLine ? webTools.concat([queueTool]) : [queueTool]),
      hostPrompt: (bot) => navigator.onLine
        ? `\nYou are running on ${'iPhone'} with an on-device model and the internet (the PC is not connected). For anything factual, current or that you're not sure about, use web_search, then read_page on the 1-3 best results, and answer properly with the key details and the source links. Be thorough and genuinely helpful, not lazy: give a complete answer, not a one-liner. You can't use the computer or meetings right now — use queue_for_pc for those.`
        : `\nYou are running fully OFFLINE on ${'iPhone'} (no internet, no PC). Answer from your own knowledge as fully and helpfully as you can, and say when something might be out of date. You can't search the web, use the computer or meetings right now — use queue_for_pc for jobs that need them.`,
      hostInfo: () => ({ label: 'On iPhone', status: 'busy', detail: 'Offline mode: on-device model. PC jobs are queued.', computers: [] }),
    });
    if ((engine.data.settings.maxSteps || 0) < 10) engine.data.settings.maxSteps = 10; // older installs saved 6
    engine.on('*', (ev, p) => fire(ev, p));
    engine.on('notify', (x) => native('notify', { title: x.bot ? x.bot.name : 'OpenBot', body: x.text }).catch(() => { }));
    return { call: (m, a) => engine.call(m, a || {}), on };
  }

  // ---------- online (PC hub) ----------
  function remote(hub) {
    return new Promise((resolve, reject) => {
      const addr = hub.address.includes(':') ? hub.address : hub.address + ':47821';
      const ws = new WebSocket(`ws://${addr}/ui?code=${encodeURIComponent(hub.code)}`);
      const pd = new Map(); let k = 1;
      const t = setTimeout(() => { try { ws.close(); } catch (e) { } reject(new Error('PC not reachable')); }, 3500);
      const call = (c, a) => new Promise((res, rej) => { if (ws.readyState !== 1) return rej(new Error('Lost connection to the PC')); const id = k++; pd.set(id, { res, rej }); ws.send(JSON.stringify({ id, call: c, args: a || {} })); });
      ws.onopen = () => { clearTimeout(t); resolve({ call, on, ws }); };
      ws.onmessage = (e) => { const j = JSON.parse(e.data); if (j.id) { const p = pd.get(j.id); if (p) { pd.delete(j.id); j.error ? p.rej(new Error(j.error)) : p.res(j.result); } } else { fire(j.event, j.data); if (j.event === 'notify' && document.hidden) native('notify', { title: j.data.bot ? j.data.bot.name : 'OpenBot', body: j.data.text }).catch(() => { }); } };
      ws.onerror = () => { clearTimeout(t); reject(new Error('PC not reachable')); };
      ws.onclose = () => { if (window.OBHost.mode === 'pc') { toast('Lost the PC — switching to offline mode.'); setTimeout(() => location.reload(), 1200); } };
    });
  }
  async function flushQueue(b) {
    const q = LS.get('ob-queue', []); if (!q.length) return;
    const st = await b.call('state');
    for (const j of q) {
      const bot = st.bots.find((x) => x.name === j.bot) || st.bots[0];
      await b.call('send', { thread: 'dm:' + bot.id, text: `(Queued from my phone while offline) ${j.task}` });
    }
    LS.set('ob-queue', []);
    toast(`Sent ${q.length} queued job${q.length > 1 ? 's' : ''} to your PC.`);
  }

  const hub = LS.get('ob-hub', null);
  const ready = (hub ? remote(hub).then(async (b) => { window.OBHost.mode = 'pc'; flushQueue(b).catch(() => { }); return b; }) : Promise.reject(new Error('no hub')))
    .catch(() => { window.OBHost.mode = 'offline'; return offlineEngine(); })
    .then((b) => { window.OBHost.backend = b; });

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.OBHost = {
    platform: 'ios', mode: 'offline', ready, hideModelSettings: true,
    openExternal: (url) => native('openURL', { url }),
    notify: (x) => native('notify', { title: x.bot ? x.bot.name : 'OpenBot', body: x.text }).catch(() => { }),
    banner: () => window.OBHost.mode === 'pc' ? `<div class="offline-banner" style="background:var(--accent-soft);color:var(--accent)">🖥️ Connected to your PC — bots can use your computer.</div>`
      : `<div class="offline-banner">${navigator.onLine ? '🌐 No PC — bots run on this iPhone and can search the web' : '✈️ Offline — bots run on this iPhone'}${LS.get('ob-model', null) ? '' : ' (download a model in Settings)'}. ${LS.get('ob-queue', []).length ? LS.get('ob-queue', []).length + ' PC job(s) queued.' : ''}</div>`,
    voice: {
      async listen(onP) { const off = (v) => onP && onP(v.text); OBNative.on('partial', off); const t = await native('listen'); (nl.partial || []).splice((nl.partial || []).indexOf(off), 1); return t; },
      stopListening() { native('stopListening').catch(() => { }); },
      speak(text, bot) { let h = 0; for (const c of String(bot && bot.name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return native('speak', { text, voice: h % 7 }); },
      stopSpeaking() { native('stopSpeaking').catch(() => { }); },
      _lvl: 0, level() { native('level').then((v) => { this._lvl = Math.min(1, v * 14); }).catch(() => { }); return this._lvl; },
    },
    async renderSettings(el) {
      const hub = LS.get('ob-hub', { address: '', code: '' });
      let have = []; try { have = await native('models'); } catch (e) { }
      const cur = LS.get('ob-model', null);
      el.innerHTML = `
        <div class="field"><label>🖥️ Your PC (OpenBot desktop → Settings shows these)</label>
          <input id="iA" placeholder="192.168.1.20" value="${esc(hub.address)}" style="margin-bottom:6px"><input id="iC" placeholder="Pairing code" value="${esc(hub.code)}" autocapitalize="characters">
          <div class="hint">${window.OBHost.mode === 'pc' ? '✅ Connected' : 'Not connected — running offline.'}</div></div>
        <div class="field"><label>✈️ On-device model (works with no internet)</label>
          ${have.map((m) => `<div class="item"><div class="grow"><b>${esc(m.name)}</b><small>${(m.size / 1e9).toFixed(2)} GB${m.name === cur ? ' · in use' : ''}</small></div><button class="btn" data-use="${esc(m.name)}">${m.name === cur ? '✓' : 'Use'}</button><button class="btn" data-del="${esc(m.name)}">🗑</button></div>`).join('') || '<div class="hint">No models yet.</div>'}
          <select id="iM">${MODELS.filter((m) => !have.some((h) => h.name === m.name)).map((m) => `<option value="${esc(m.name)}">${esc(m.label)}</option>`).join('')}</select>
          <button class="btn primary" id="iDl" style="margin-top:8px">Download</button> <button class="btn" id="iPc" style="margin-top:8px">Copy a model from my PC</button>
          <div class="hint" id="iProg">Download on Wi-Fi before you travel. You can also drop .gguf files into the OpenBot folder in the Files app.</div></div>`;
      el.querySelectorAll('[data-use]').forEach((b) => b.onclick = async () => { LS.set('ob-model', b.dataset.use); toast('Loading ' + b.dataset.use + '…'); try { await native('load', { name: b.dataset.use }); toast('Ready offline ✓'); } catch (e) { toast(e.message); } });
      el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { await native('deleteModel', { name: b.dataset.del }); if (LS.get('ob-model') === b.dataset.del) LS.set('ob-model', null); toast('Deleted'); });
      OBNative.on('download', (p) => { const e = document.getElementById('iProg'); if (e) e.textContent = `Downloading ${p.name}… ${Math.round(p.progress * 100)}%`; });
      el.querySelector('#iDl').onclick = async () => {
        const m = MODELS.find((x) => x.name === el.querySelector('#iM').value); if (!m) return;
        try { await native('download', { url: m.url, name: m.name }); LS.set('ob-model', m.name); toast(m.name + ' downloaded — offline mode ready ✓'); } catch (e) { toast('Download failed: ' + e.message); }
      };
      el.querySelector('#iPc').onclick = async () => {
        const h = { address: el.querySelector('#iA').value.trim(), code: el.querySelector('#iC').value.trim().toUpperCase() };
        if (!h.address) return toast('Enter your PC address first.');
        const base = `http://${h.address.includes(':') ? h.address : h.address + ':47821'}`;
        try {
          const list = await (await fetch(`${base}/models?code=${h.code}`)).json();
          const small = list.filter((m) => m.size < 3.5e9);
          if (!small.length) return toast('No small models on the PC. Run e.g. "ollama pull qwen3:1.7b" there.');
          const pick = small[0]; const name = pick.model.replace(/[:/]/g, '-') + '.gguf';
          toast(`Copying ${pick.model} from your PC…`);
          await native('download', { url: `${base}/gguf?model=${encodeURIComponent(pick.model)}&code=${h.code}`, name });
          LS.set('ob-model', name); toast(`${pick.model} copied — offline mode ready ✓`);
        } catch (e) { toast("Couldn't reach the PC: " + e.message); }
      };
    },
    async saveSettings(el) {
      const a = el.querySelector('#iA'); if (!a) return;
      const h = { address: a.value.trim(), code: el.querySelector('#iC').value.trim().toUpperCase() };
      const old = LS.get('ob-hub', {});
      if (h.address !== old.address || h.code !== old.code) { LS.set('ob-hub', h.address ? h : null); setTimeout(() => location.reload(), 300); }
    },
  };
})();
