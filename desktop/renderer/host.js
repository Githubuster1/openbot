// Desktop host for the shared OpenBot UI: IPC backend, on-device voice (Whisper via transformers.js), phone pairing, VMs.
(function () {
  const N = window.openbotNative;
  const listeners = {};
  N.on((ev, data) => (listeners[ev] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }));
  const backend = { call: (m, a) => N.call(m, a || {}), on: (ev, f) => (listeners[ev] = listeners[ev] || []).push(f) };
  const toast = (text) => window.OBApp && window.OBApp.toast({ text });

  // ---------- voice: mic + simple VAD + Whisper (offline after first download) ----------
  const Voice = {
    pipe: null, loading: null, stream: null, ctx: null, rms: 0, stopFlag: false, utter: null,
    async model() {
      if (this.pipe) return this.pipe;
      if (this.loading) return this.loading;
      this.loading = (async () => {
        const T = await import('../node_modules/@huggingface/transformers/dist/transformers.web.min.js');
        T.env.allowLocalModels = false;
        T.env.backends.onnx.wasm.wasmPaths = new URL('../node_modules/@huggingface/transformers/dist/', location.href).href;
        let shown = false;
        this.pipe = await T.pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', {
          dtype: 'q8', device: 'wasm',
          progress_callback: (p) => { if (!shown && p.status === 'download') { shown = true; toast('Downloading the speech model (one time, ~80 MB)…'); } },
        });
        return this.pipe;
      })();
      try { return await this.loading; } finally { this.loading = null; }
    },
    level() { return Math.min(1, this.rms * 12); },
    async listen(onPartial) {
      this.stopFlag = false;
      const pipe = this.model(); // start loading while we record
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      this.ctx = new AudioContext({ sampleRate: 16000 });
      const src = this.ctx.createMediaStreamSource(this.stream);
      const proc = this.ctx.createScriptProcessor(4096, 1, 1);
      const chunks = []; let speaking = false, silence = 0, total = 0;
      const done = new Promise((resolve) => {
        proc.onaudioprocess = (e) => {
          const d = e.inputBuffer.getChannelData(0);
          let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
          this.rms = Math.sqrt(s / d.length);
          const dt = d.length / 16000; total += dt;
          if (this.rms > 0.012) { speaking = true; silence = 0; } else if (speaking) silence += dt;
          if (speaking) chunks.push(new Float32Array(d));
          if (this.stopFlag || (speaking && silence > 0.9) || total > 25 || (!speaking && total > 12)) resolve();
        };
      });
      src.connect(proc); proc.connect(this.ctx.destination);
      onPartial && onPartial('…');
      await done;
      try { proc.disconnect(); src.disconnect(); } catch (e) { }
      this.cleanup();
      if (!chunks.length) return '';
      const audio = new Float32Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of chunks) { audio.set(c, o); o += c.length; }
      onPartial && onPartial('✍️ …');
      const out = await (await pipe)(audio);
      return String(out.text || '').replace(/\[(BLANK_AUDIO|Music|music)\]/g, '').trim();
    },
    cleanup() { try { this.stream && this.stream.getTracks().forEach((t) => t.stop()); } catch (e) { } try { this.ctx && this.ctx.close(); } catch (e) { } this.stream = null; this.ctx = null; this.rms = 0; },
    stopListening() { this.stopFlag = true; },
    voiceFor(bot) {
      const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
      if (!vs.length) return null;
      const saved = localStorage.getItem('ob-voice-' + (bot && bot.id));
      const pick = vs.find((v) => v.name === saved);
      if (pick) return pick;
      let h = 0; for (const c of String(bot && bot.name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const nice = vs.filter((v) => /natural|online|neural|aria|jenny|guy|sonia|ryan|libby/i.test(v.name));
      return (nice.length ? nice : vs)[h % (nice.length || vs.length)];
    },
    speak(text, bot) {
      return new Promise((resolve) => {
        const v = this.voiceFor(bot);
        if (!v) { backend.call('tts', { text }).then(resolve, resolve); return; }
        const u = new SpeechSynthesisUtterance(text); u.voice = v; u.rate = 1.05; u.onend = u.onerror = () => resolve();
        this.utter = u; speechSynthesis.speak(u);
      });
    },
    stopSpeaking() { speechSynthesis.cancel(); backend.call('ttsStop').catch(() => { }); },
    pickVoice() {
      const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
      if (!vs.length) return toast('No system voices found. On Linux install speech-dispatcher or espeak-ng.');
      const b = window.OBApp.Voice.bot; const cur = this.voiceFor(b);
      const i = (vs.indexOf(cur) + 1) % vs.length;
      localStorage.setItem('ob-voice-' + b.id, vs[i].name);
      toast(`${b.name} now speaks with “${vs[i].name}”`);
      const u = new SpeechSynthesisUtterance(`Hi, I'm ${b.name}.`); u.voice = vs[i]; speechSynthesis.speak(u);
    },
  };
  speechSynthesis.getVoices();

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.OBHost = {
    platform: 'desktop', backend, voice: Voice,
    openExternal: (url) => backend.call('openExternal', { url }),
    renderSettings(el, S) {
      const p = S.host.pairing || {};
      const addrs = (p.addresses || []).map((a) => `${a.address}:${p.port}`);
      el.innerHTML = `
        <div class="field"><label>📱 Pair the iPhone app</label>
          <div class="card" style="margin:0"><div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
            <div><div style="font-size:12px;color:var(--muted)">PC address</div><b style="font-size:15px">${esc(addrs[0] || 'no network')}</b>${addrs.length > 1 ? `<div style="font-size:11.5px;color:var(--faint)">also: ${esc(addrs.slice(1).join(', '))}</div>` : ''}</div>
            <div><div style="font-size:12px;color:var(--muted)">Pairing code</div><b style="font-size:18px;letter-spacing:.12em">${esc(p.code || '')}</b></div>
            <button class="btn" id="hRegen" style="margin-left:auto">New code</button></div>
            <div class="hint" style="margin-top:8px">${S.host.phones || 0} connected. Away from home? Install Tailscale on both devices and use the PC's Tailscale address.</div></div></div>
        <div class="field"><label>🧩 Chrome extension</label><div class="hint">${S.host.ext ? '✅ Connected — bots can use Chrome and join Google Meet.' : 'Not connected. Load the <b>extension</b> folder in chrome://extensions (Developer mode → Load unpacked).'}</div></div>
        <div class="field"><label>⏹ Emergency stop</label><div class="hint">Press <b>${esc(S.host.killSwitch || 'Ctrl+Alt+X')}</b> anywhere to stop every bot instantly.</div></div>
        <div class="field"><label><input type="checkbox" id="hRestore" ${S.settings.restoreCursor !== false ? 'checked' : ''}> Put my mouse back after each bot click</label></div>
        <div class="field"><button class="btn" id="hData">Open data folder</button></div>`;
      el.querySelector('#hRegen').onclick = async () => { await backend.call('regenCode'); toast('New pairing code made. Re-pair your phone.'); };
      el.querySelector('#hData').onclick = () => backend.call('openData');
    },
    async saveSettings(el) { const c = el.querySelector('#hRestore'); if (c) await backend.call('setSettings', { restoreCursor: c.checked }); },
    computersHelp(S) {
      const p = S.host.pairing || {};
      setTimeout(() => { const b = document.getElementById('hSandbox'); if (b) b.onclick = async () => { try { await backend.call('createSandbox', { name: 'Bot Sandbox' }); toast('Starting Windows Sandbox… it shows up here when ready.'); } catch (e) { toast(e.message); } }; }, 0);
      return `<div class="card"><h4>Give a bot its own computer</h4>
        ${S.host.platform === 'win32' ? `<p style="font-size:13px;margin:4px 0 10px">One click: a fresh, disposable Windows the bot can use without touching your desktop (needs Windows Pro + Windows Sandbox turned on).</p><button class="btn primary" id="hSandbox">Start Windows Sandbox for bots</button>` : ''}
        <p style="font-size:13px;margin:12px 0 4px"><b>Any VM or other PC</b> (VirtualBox, Hyper-V, VMware, a spare laptop): copy the <code>computer-agent</code> folder onto it and run <code>start-agent.bat</code>. Use address <b>${esc(((p.addresses || [])[0] || {}).address || 'this-pc')}</b> and code <b>${esc(p.code || '')}</b>. VirtualBox NAT: use <code>auto</code>.</p></div>`;
    },
  };
})();
