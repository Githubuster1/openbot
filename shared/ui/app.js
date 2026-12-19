/* OpenBot UI — one responsive app for the desktop hub, the iOS app and the Chrome side panel.
   The host (host.js) provides window.OBHost = { platform, backend:{call,on}, voice?, notify?, ... } */
(async function () {
  const H = window.OBHost;
  if (H.ready) await H.ready;
  const B = H.backend;
  const Av = window.OBAvatars; Av.injectCss();
  const $ = (s, el) => (el || document).querySelector(s);
  const h = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const appEl = $('#app');

  const I = {
    plus: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    send: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
    phone: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M19 11a7 7 0 0 1-14 0M12 18v3"/></svg>',
    screen: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    clock: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    brain: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/></svg>',
    user: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    gear: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    chat: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
    mic: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M19 11a7 7 0 0 1-14 0M12 18v3"/></svg>',
    x: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    stop: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
    pc: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8"/></svg>',
    smile: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/></svg>',
    trash: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    play: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  };
  const HEART = 'openbot-heart';
  const heartSvg = (s) => Av.svg({ color: '#F0386B', shape: 'heart', eyes: 'slant', tilt: 0, lookX: 2, lookY: 0, eyeTilt: 0 }, { size: s || 16 });
  const REACTIONS = ['👍', HEART, '🎉', '😂', '👀', '✅', '🚀', '🔥'];

  let S = await B.call('state');
  let cur = null, msgs = [], panel = null;
  const screens = {}, logs = {}, counted = new Set();
  const isNarrow = () => window.innerWidth <= 760;
  const settings = () => S.settings || {};
  applyTheme();

  function applyTheme() {
    const t = settings().theme || 'light';
    const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  }
  const bot = (id) => S.bots.find((b) => b.id === id);
  const chan = (id) => S.channels.find((c) => c.id === id);
  const ago = (ts) => {
    if (!ts) return '';
    const d = new Date(ts), s = (Date.now() - d) / 1000;
    if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };
  const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const avHtml = (b, size, tile) => Av.html(b.avatar, b.state || 'idle', size, tile);

  // ---------- markdown-lite ----------
  function md(text) {
    let t = h(text || '');
    const blocks = [];
    t = t.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => { blocks.push(`<pre><code>${c}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
    t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?]|$)/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" data-ext>$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" data-ext>$2</a>')
      .replace(/^#{1,4} (.+)$/gm, '<b>$1</b>');
    const names = S.bots.map((b) => b.name).sort((a, b) => b.length - a.length);
    for (const n of names) t = t.replace(new RegExp('@' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), `<span class="mention">@${h(n)}</span>`);
    t = t.replace(/(^|\s)@(here|everyone|marketing|channel)\b/g, '$1<span class="mention">@$2</span>');
    t = t.replace(/(^|\s)#([a-z0-9-_]+)\b/g, (m, a, n) => (S.channels.some((c) => c.name === n) ? `${a}<span class="mention">#${n}</span>` : m));
    const lines = t.split('\n'); let out = '', inList = false;
    for (const ln of lines) {
      const li = ln.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
      if (li) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${li[1]}</li>`; continue; }
      if (inList) { out += '</ul>'; inList = false; }
      out += ln.trim() ? `<p>${ln}</p>` : '';
    }
    if (inList) out += '</ul>';
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
  }

  // ---------- charts ----------
  function chartSvg(c) {
    const W = 520, Hh = 200, pl = 34, pr = 10, pt = 12, pb = 26;
    const cols = ['#1185FE', '#9CA3AF', '#D1D5DB', '#925CFF', '#FF6600'];
    const all = c.series.flatMap((s) => s.values || []); const max = Math.max(1, ...all) * 1.08, min = Math.min(0, ...all);
    const n = Math.max(1, c.labels.length), x = (i) => pl + (n === 1 ? (W - pl - pr) / 2 : i * (W - pl - pr) / (n - 1)), y = (v) => pt + (1 - (v - min) / (max - min)) * (Hh - pt - pb);
    let g = '';
    for (let k = 0; k <= 4; k++) { const v = min + (max - min) * k / 4; g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".08"/><text x="${pl - 6}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="currentColor" opacity=".45">${Math.round(v)}</text>`; }
    c.labels.forEach((l, i) => { g += `<text x="${c.type === 'bar' ? pl + (i + .5) * (W - pl - pr) / n : x(i)}" y="${Hh - 8}" font-size="10" text-anchor="middle" fill="currentColor" opacity=".5">${h(l)}</text>`; });
    let body = '';
    if (c.type === 'bar') {
      const gw = (W - pl - pr) / n, bw = Math.min(28, gw * .7 / c.series.length);
      c.series.forEach((s, si) => (s.values || []).forEach((v, i) => { const bx = pl + i * gw + gw / 2 - (bw * c.series.length) / 2 + si * bw; body += `<rect x="${bx}" y="${y(v)}" width="${bw - 3}" height="${y(min) - y(v)}" rx="4" fill="${cols[si % 5]}"/>`; }));
    } else {
      c.series.forEach((s, si) => {
        const pts = (s.values || []).map((v, i) => [x(i), y(v)]); if (!pts.length) return;
        let d = `M${pts[0][0]},${pts[0][1]}`;
        for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2; d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`; }
        if (si === 0) body += `<defs><linearGradient id="cg${c._id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cols[0]}" stop-opacity=".22"/><stop offset="1" stop-color="${cols[0]}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${pts[pts.length - 1][0]},${y(min)} L${pts[0][0]},${y(min)}Z" fill="url(#cg${c._id})"/>`;
        body += `<path d="${d}" fill="none" stroke="${cols[si % 5]}" stroke-width="${si === 0 ? 3 : 2}" stroke-linecap="round"/>`;
        const lp = pts[pts.length - 1]; body += `<circle cx="${lp[0]}" cy="${lp[1]}" r="4.5" fill="#fff" stroke="${cols[si % 5]}" stroke-width="2.5"/>`;
      });
    }
    const legend = c.series.map((s, si) => `<span><i style="background:${cols[si % 5]}"></i>${h(s.name || 'Series')} <b>${s.values && s.values.length ? h(s.values[s.values.length - 1]) + h(c.unit || '') : ''}</b></span>`).join('');
    return `<div class="card"><h4>${h(c.title)}</h4><svg viewBox="0 0 ${W} ${Hh}" width="100%" style="color:var(--text);display:block">${g}${body}</svg><div class="chart-legend">${legend}</div></div>`;
  }

  // ---------- layout ----------
  appEl.innerHTML = `
    <aside class="side">
      <div class="brand"><img class="logo" src="logo.svg" alt=""><b>OpenBot</b><span class="host" id="hostStatus"></span></div>
      <div class="side-scroll" id="sideList"></div>
      <div class="side-foot">
        <button id="btnComputers" title="Computers">${I.pc}<span>Computers</span></button>
        <button id="btnSettings" title="Settings">${I.gear}<span>Settings</span></button>
      </div>
    </aside>
    <main class="main" id="main"></main>
    <aside class="panel hidden" id="panel"></aside>`;

  function renderHost() {
    const hs = S.host || {};
    const el = $('#hostStatus');
    el.innerHTML = `<span class="dot ${hs.status || 'on'}"></span>${h(hs.label || '')}`;
    el.title = hs.detail || '';
  }

  function renderSide() {
    const L = S.last || {};
    const rowBot = (b) => {
      const t = 'dm:' + b.id, un = S.unread[t] || 0, last = L[t];
      const busy = b.state && b.state !== 'idle' && b.state !== 'done';
      return `<div class="row ${cur === t ? 'sel' : ''}" data-t="${t}">
        ${avHtml(b, 34)}
        <div class="meta"><div class="nm">${h(b.name)}</div><div class="sub ${busy ? 'act' : ''}">${busy ? h(b.activity || b.state) : h(last ? (last.author === 'user' ? 'You: ' : '') + last.text : b.title)}</div></div>
        <div class="tm">${un ? `<span class="badge">${un}</span>` : h(ago(b.lastActivity))}</div></div>`;
    };
    const rowCh = (c) => {
      const t = 'ch:' + c.id, un = S.unread[t] || 0, last = L[t];
      const lastBot = last && bot(last.author);
      return `<div class="row ${cur === t ? 'sel' : ''}" data-t="${t}"><div class="hash">#</div>
        <div class="meta"><div class="nm">${h(c.name)}</div><div class="sub">${h(last ? (lastBot ? lastBot.name + ': ' : last.author === 'user' ? 'You: ' : '') + last.text : c.topic || c.members.length + ' bots')}</div></div>
        <div class="tm">${un ? `<span class="badge">${un}</span>` : ''}</div></div>`;
    };
    $('#sideList').innerHTML = `
      ${H.banner ? H.banner(S) : ''}
      <div class="sec">Bots <button id="addBot" title="New bot">+</button></div>
      ${S.bots.map(rowBot).join('')}
      <div class="sec">Channels <button id="addCh" title="New channel">+</button></div>
      ${S.channels.map(rowCh).join('') || '<div class="row"><div class="sub">No channels yet</div></div>'}`;
    $('#addBot').onclick = () => botModal();
    $('#addCh').onclick = () => channelModal();
    for (const r of document.querySelectorAll('#sideList .row[data-t]')) r.onclick = () => open(r.dataset.t);
  }

  function headerInfo() {
    if (!cur) return null;
    if (cur.startsWith('dm:')) { const b = bot(cur.slice(3)); return b && { kind: 'dm', b }; }
    const c = chan(cur.slice(3)); return c && { kind: 'ch', c };
  }

  function renderMain() {
    const m = $('#main');
    const hi = headerInfo();
    if (!hi) {
      m.innerHTML = `<div class="empty"><div style="display:flex;gap:6px">${S.bots.slice(0, 5).map((b) => avHtml(b, 44)).join('')}</div><h2>Say hi to your new teammates</h2><div>Pick a bot or a channel to get started.</div></div>`;
      return;
    }
    let head;
    if (hi.kind === 'dm') {
      const b = hi.b, busy = b.state !== 'idle' && b.state !== 'done';
      head = `<button class="back" id="back">‹</button>${avHtml(b, 38)}
        <div class="who"><b>${h(b.name)}</b><span class="${busy ? 'act' : ''}" id="whoSub">${busy ? h(b.activity || '') : h(b.title)}</span></div>
        <span class="chip ${b.state} hide-narrow" id="stChip">${h(b.state)}</span>
        ${busy ? `<button class="hbtn stop" id="hStop" title="Stop">${I.stop}</button>` : ''}
        ${H.voice ? `<button class="hbtn" id="hCall" title="Voice call">${I.phone}</button>` : ''}
        <button class="hbtn ${panel === 'computer' ? 'on' : ''} ${screens[b.id] ? 'live' : ''}" data-p="computer" title="Computer">${I.screen}</button>
        <button class="hbtn hide-narrow ${panel === 'routines' ? 'on' : ''}" data-p="routines" title="Routines">${I.clock}</button>
        <button class="hbtn hide-narrow ${panel === 'memory' ? 'on' : ''}" data-p="memory" title="Memory">${I.brain}</button>
        <button class="hbtn ${panel === 'profile' ? 'on' : ''}" data-p="profile" title="Profile">${I.user}</button>`;
    } else {
      const c = hi.c;
      head = `<button class="back" id="back">‹</button><div class="hash">#</div>
        <div class="who"><b>${h(c.name)}</b><span>${h(c.topic || '')}${c.topic ? ' · ' : ''}${c.members.map((x) => (bot(x) || {}).name).filter(Boolean).join(', ')}</span></div>
        <div style="display:flex;margin-right:4px" class="hide-narrow">${c.members.slice(0, 5).map((x) => bot(x)).filter(Boolean).map((b) => `<span style="margin-left:-6px">${avHtml(b, 28)}</span>`).join('')}</div>
        <button class="hbtn" id="chEdit" title="Channel settings">${I.gear}</button>`;
    }
    const placeholder = hi.kind === 'dm' ? `Message ${hi.b.name}` : `Message #${hi.c.name} — @mention a bot`;
    m.innerHTML = `<div class="head">${head}</div>
      <div class="timeline" id="tl"></div>
      ${H.composerBanner ? H.composerBanner(S, cur) : ''}
      <div class="composer"><div class="cbox" style="position:relative">
        <div class="mentions hidden" id="ment"></div>
        <textarea id="inp" rows="1" placeholder="${h(placeholder)}"></textarea>
        ${H.voice ? `<button class="cbtn" id="micBtn" title="Dictate">${I.mic}</button>` : ''}
        <button class="cbtn send" id="sendBtn" disabled>${I.send}</button>
      </div></div>`;
    $('#back').onclick = () => { appEl.classList.remove('chat-open'); cur = null; renderSide(); };
    for (const b of m.querySelectorAll('[data-p]')) b.onclick = () => togglePanel(b.dataset.p);
    if ($('#hStop')) $('#hStop').onclick = () => B.call('stop', { bot: hi.b.id });
    if ($('#hCall')) $('#hCall').onclick = () => Voice.start(hi.b);
    if ($('#chEdit')) $('#chEdit').onclick = () => channelModal(hi.c);
    if ($('#micBtn')) $('#micBtn').onclick = dictate;
    wireComposer();
    renderTimeline();
  }

  function updateHeaderState() {
    const hi = headerInfo(); if (!hi || hi.kind !== 'dm') return;
    const b = hi.b, busy = b.state !== 'idle' && b.state !== 'done';
    const headAv = $('#main .head .bl-avatar'); if (headAv) headAv.dataset.state = b.state;
    const sub = $('#whoSub'); if (sub) { sub.textContent = busy ? b.activity || '' : b.title; sub.className = busy ? 'act' : ''; }
    const chip = $('#stChip'); if (chip) { chip.className = 'chip hide-narrow ' + b.state; chip.textContent = b.state; }
    const hasStop = !!$('#hStop');
    if (busy !== hasStop) renderMain();
  }

  function wireComposer() {
    const inp = $('#inp'), btn = $('#sendBtn'), ment = $('#ment');
    let mIdx = 0, mList = [];
    const resize = () => { inp.style.height = 'auto'; inp.style.height = Math.min(160, inp.scrollHeight) + 'px'; btn.disabled = !inp.value.trim(); };
    const mentionQuery = () => { const v = inp.value.slice(0, inp.selectionStart); const mm = v.match(/@([\w ]{0,20})$/); return mm ? mm[1].toLowerCase() : null; };
    const showMentions = () => {
      const q = mentionQuery();
      if (q === null) { ment.classList.add('hidden'); mList = []; return; }
      mList = S.bots.filter((b) => b.name.toLowerCase().startsWith(q) || b.name.toLowerCase().includes(q)).slice(0, 6);
      if (!mList.length) { ment.classList.add('hidden'); return; }
      mIdx = Math.min(mIdx, mList.length - 1);
      ment.innerHTML = mList.map((b, i) => `<div class="row ${i === mIdx ? 'sel' : ''}" data-i="${i}">${avHtml(b, 24)}<div class="meta"><div class="nm">${h(b.name)}</div></div><div class="sub">${h(b.title)}</div></div>`).join('');
      ment.classList.remove('hidden');
      for (const r of ment.querySelectorAll('.row')) r.onmousedown = (e) => { e.preventDefault(); pickMention(+r.dataset.i); };
    };
    const pickMention = (i) => {
      const b = mList[i]; if (!b) return;
      const pos = inp.selectionStart, before = inp.value.slice(0, pos).replace(/@([\w ]{0,20})$/, '@' + b.name + ' ');
      inp.value = before + inp.value.slice(pos); inp.selectionStart = inp.selectionEnd = before.length;
      ment.classList.add('hidden'); mList = []; resize(); inp.focus();
    };
    const send = () => {
      const text = inp.value.trim(); if (!text) return;
      B.call('send', { thread: cur, text });
      inp.value = ''; resize(); ment.classList.add('hidden');
    };
    inp.oninput = () => { resize(); showMentions(); };
    inp.onkeydown = (e) => {
      if (mList.length && !ment.classList.contains('hidden')) {
        if (e.key === 'ArrowDown') { mIdx = (mIdx + 1) % mList.length; showMentions(); e.preventDefault(); return; }
        if (e.key === 'ArrowUp') { mIdx = (mIdx - 1 + mList.length) % mList.length; showMentions(); e.preventDefault(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { pickMention(mIdx); e.preventDefault(); return; }
        if (e.key === 'Escape') { ment.classList.add('hidden'); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !isNarrow()) { e.preventDefault(); send(); }
    };
    btn.onclick = send;
    if (!isNarrow()) setTimeout(() => inp.focus(), 30);
  }

  // ---------- timeline ----------
  function msgHtml(m, prev) {
    if (m.kind === 'event') return `<div class="evt" data-id="${m.id}">${h(m.text)}</div>`;
    const b = bot(m.author), isUser = m.author === 'user', isSys = m.author === 'system';
    const cont = prev && prev.author === m.author && prev.kind !== 'event' && !m.kind && !prev.kind && (new Date(m.ts) - new Date(prev.ts)) < 5 * 60e3 && !m.routine;
    const name = isUser ? h(settings().userName || 'You') : isSys ? 'OpenBot' : b ? h(b.name) : 'Deleted bot';
    const av = isUser ? `<div class="user-av">${h((settings().userName || 'Y')[0].toUpperCase())}</div>` : b ? Av.html(b.avatar, 'idle', 36, true) : `<div class="user-av" style="background:var(--bg);color:var(--muted)">⏰</div>`;
    let inner = '';
    if (m.kind === 'approval') {
      const ap = m.approval;
      inner = `<div class="card approval"><div class="what">🔐 <b>Needs your OK:</b> ${h(m.text)}</div>${ap.status === 'pending'
        ? `<button class="btn" data-ap="${ap.id}" data-ok="0">Deny</button><button class="btn primary" data-ap="${ap.id}" data-ok="1">Approve</button>`
        : `<span class="chip ${ap.status === 'approved' ? 'done' : 'blocked'}">${ap.status}</span>`}</div>`;
    } else {
      if (m.tools && m.tools.length) {
        const running = m.tools.some((t) => t.status === 'running');
        const lastT = m.tools[m.tools.length - 1];
        inner += `<details class="steps" ${m.streaming && running ? 'open' : ''}><summary><span class="st ${running ? 'running' : m.tools.some((t) => t.status === 'flagged') ? 'flagged' : m.tools.some((t) => t.status === 'failed') ? 'failed' : 'done'}"></span>${running ? h(lastT.label || lastT.name) + '…' : `Used ${m.tools.length} tool${m.tools.length > 1 ? 's' : ''}`}<span style="margin-left:auto">▾</span></summary>
          ${m.tools.map((t) => `<div class="step"><span class="st ${t.status}"></span><div><div>${h(t.label || t.name)}</div>${t.result ? `<div class="res">${h(String(t.result).slice(0, 300))}</div>` : ''}</div></div>`).join('')}</details>`;
      }
      inner += `<div class="text ${m.streaming ? 'caret' : ''}">${md(m.text)}</div>`;
      for (const c of m.cards || []) if (c.kind === 'chart') inner += chartSvg(Object.assign({ _id: m.id }, c));
      if (m.voice) inner += `<div style="font-size:11px;color:var(--faint)">🎙 voice</div>`;
    }
    const rx = Object.entries(m.reactions || {});
    const reacts = rx.length ? `<div class="reacts">${rx.map(([e, who]) => `<button class="react ${who.includes('user') ? 'mine' : ''}" data-rx="${h(e)}" title="${h(who.map((w) => (w === 'user' ? 'You' : (bot(w) || {}).name || '')).join(', '))}"><span class="e">${e === HEART ? heartSvg(16) : h(e)}</span>${who.length}</button>`).join('')}</div>` : '';
    return `<div class="msg ${cont ? 'cont' : ''} ${m.routine ? 'routine-msg' : ''}" data-id="${m.id}">
      <div class="av">${av}</div>
      <div class="body"><div class="hdr"><b>${name}</b>${b ? '<span class="botbadge">BOT</span>' : ''}<time>${clock(m.ts)}</time></div>${inner}${reacts}</div>
      <div class="tools-hover"><button data-react title="React">${I.smile}</button></div></div>`;
  }

  function renderTimeline() {
    const tl = $('#tl'); if (!tl) return;
    if (!msgs.length) { tl.innerHTML = `<div class="empty"><div>No messages yet.</div></div>`; return; }
    tl.innerHTML = msgs.map((m, i) => msgHtml(m, msgs[i - 1])).join('');
    wireTimeline(tl);
    tl.style.scrollBehavior = 'auto'; tl.scrollTop = tl.scrollHeight; tl.style.scrollBehavior = '';
  }
  function wireTimeline(root) {
    for (const b of root.querySelectorAll('[data-ap]')) b.onclick = () => B.call('approve', { id: b.dataset.ap, ok: b.dataset.ok === '1' });
    for (const b of root.querySelectorAll('[data-rx]')) b.onclick = () => B.call('react', { thread: cur, msg: b.closest('.msg').dataset.id, emoji: b.dataset.rx });
    for (const b of root.querySelectorAll('[data-react]')) b.onclick = (e) => reactPicker(e, b.closest('.msg').dataset.id);
    for (const a of root.querySelectorAll('a[data-ext]')) a.onclick = (e) => { e.preventDefault(); H.openExternal ? H.openExternal(a.href) : window.open(a.href, '_blank'); };
  }
  function upsertMsg(m) {
    const i = msgs.findIndex((x) => x.id === m.id);
    if (i >= 0) msgs[i] = m; else msgs.push(m);
    const tl = $('#tl'); if (!tl) return;
    const near = tl.scrollHeight - tl.scrollTop - tl.clientHeight < 140;
    const idx = msgs.findIndex((x) => x.id === m.id);
    const div = document.createElement('div'); div.innerHTML = msgHtml(m, msgs[idx - 1]);
    const el = div.firstElementChild;
    const old = tl.querySelector(`[data-id="${m.id}"]`);
    if (old) {
      const det = old.querySelector('details'); const wasOpen = det && det.open;
      old.replaceWith(el);
      const nd = el.querySelector('details'); if (nd && wasOpen) nd.open = true;
    } else { const empty = tl.querySelector('.empty'); if (empty) empty.remove(); tl.appendChild(el); }
    wireTimeline(el.parentNode === tl ? el : tl);
    if (near || m.author === 'user') tl.scrollTop = tl.scrollHeight;
  }
  function reactPicker(e, msgId) {
    document.querySelectorAll('.picker').forEach((p) => p.remove());
    const p = document.createElement('div'); p.className = 'picker';
    p.innerHTML = REACTIONS.map((r) => `<button data-e="${r}">${r === HEART ? heartSvg(22) : r}</button>`).join('');
    document.body.appendChild(p);
    const r = e.currentTarget.getBoundingClientRect();
    p.style.top = Math.max(8, r.top - 46) + 'px'; p.style.left = Math.max(8, Math.min(window.innerWidth - p.offsetWidth - 8, r.right - p.offsetWidth)) + 'px';
    for (const b of p.querySelectorAll('button')) b.onclick = () => { B.call('react', { thread: cur, msg: msgId, emoji: b.dataset.e }); p.remove(); };
    setTimeout(() => document.addEventListener('click', function off(ev) { if (!p.contains(ev.target)) { p.remove(); document.removeEventListener('click', off); } }), 0);
  }

  async function open(t) {
    cur = t; msgs = await B.call('thread', { thread: t });
    if (S.unread[t]) { S.unread[t] = 0; B.call('markRead', { thread: t }); }
    if (!t.startsWith('dm:') && panel && panel !== 'none') panel = null;
    appEl.classList.add('chat-open');
    renderSide(); renderMain(); renderPanel();
  }

  // ---------- right panel ----------
  function togglePanel(p) { panel = panel === p ? null : p; renderMain(); renderPanel(); }
  function renderPanel() {
    const el = $('#panel'); const hi = headerInfo();
    if (!panel || !hi || hi.kind !== 'dm') { el.classList.add('hidden'); return; }
    const b = hi.b; el.classList.remove('hidden');
    const tabs = [['computer', 'Computer'], ['routines', 'Routines'], ['memory', 'Memory'], ['profile', 'Profile']];
    el.innerHTML = `<div class="ptabs">${tabs.map(([k, n]) => `<button class="${panel === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}<button class="hbtn x" id="pClose">${I.x}</button></div><div class="pbody" id="pbody"></div>`;
    for (const t of el.querySelectorAll('[data-tab]')) t.onclick = () => { panel = t.dataset.tab; renderMain(); renderPanel(); };
    $('#pClose').onclick = () => togglePanel(panel);
    const pb = $('#pbody');
    if (panel === 'computer') {
      const sc = screens[b.id]; const lg = logs[b.id] || [];
      const comp = (S.host.computers || []).find((c) => c.id === (b.computer || 'local'));
      pb.innerHTML = `<div class="screen" id="scr">${sc ? `<img src="${sc.image}">` : `<div>No screen yet.<br>When ${h(b.name)} uses ${comp ? h(comp.name) : 'a computer'}, you'll watch it here.</div>`}</div>
        <div class="screen-cap"><span class="dot ${comp && comp.online ? 'on' : 'off'}"></span>${h(comp ? comp.name : 'No computer')} ${sc ? '· ' + clock(sc.ts) : ''}
        <span style="margin-left:auto"></span>${b.state !== 'idle' && b.state !== 'done' ? `<button class="btn danger" id="pStop">Stop</button>` : ''}</div>
        <div class="log">${lg.slice().reverse().map((l) => `<div><time>${clock(l.ts)}</time><span>${h(l.text)}</span></div>`).join('') || '<div style="color:var(--faint)">Activity shows up here.</div>'}</div>`;
      if (sc && sc.cursor) { const g = document.createElement('div'); g.className = 'gc'; g.innerHTML = Av.ghostCursorHtml(b.avatar, 22); g.style.left = sc.cursor.x * 100 + '%'; g.style.top = sc.cursor.y * 100 + '%'; $('#scr').appendChild(g); }
      if ($('#pStop')) $('#pStop').onclick = () => B.call('stop', { bot: b.id });
    } else if (panel === 'routines') {
      pb.innerHTML = `${(b.routines || []).map((r) => `<div class="item"><div class="grow"><b>${h(r.prompt)}</b><small>${h(r.label)}${r.lastRun ? ' · last ran ' + ago(r.lastRun) + ' ago' : ''}</small></div>
          <button class="hbtn" data-run="${r.id}" title="Run now">${I.play}</button><button class="toggle ${r.enabled ? 'on' : ''}" data-tog="${r.id}" title="${r.enabled ? 'Pause' : 'Resume'}"></button><button class="hbtn" data-del="${r.id}" title="Delete">${I.trash}</button></div>`).join('') || `<div style="color:var(--muted);margin-bottom:12px">No routines yet. Ask ${h(b.name)} (“every weekday at 9, post a standup in #general”) or add one:</div>`}
        <div class="field"><label>Task</label><textarea id="rP" rows="2" placeholder="Summarise yesterday's messages and post in #general"></textarea></div>
        <div class="field"><label>When</label><input id="rW" placeholder="daily 08:00 · weekdays 09:30 · every 30m · in 20m"></div>
        <button class="btn primary" id="rAdd">Add routine</button>`;
      for (const x of pb.querySelectorAll('[data-run]')) x.onclick = () => B.call('routine', { bot: b.id, op: 'run', id: x.dataset.run });
      for (const x of pb.querySelectorAll('[data-tog]')) x.onclick = () => B.call('routine', { bot: b.id, op: 'toggle', id: x.dataset.tog });
      for (const x of pb.querySelectorAll('[data-del]')) x.onclick = () => B.call('routine', { bot: b.id, op: 'delete', id: x.dataset.del });
      $('#rAdd').onclick = async () => { try { await B.call('routine', { bot: b.id, op: 'add', prompt: $('#rP').value.trim(), when: $('#rW').value.trim() }); } catch (e) { toast({ text: e.message }); } };
    } else if (panel === 'memory') {
      pb.innerHTML = `<div style="color:var(--muted);font-size:12.5px;margin-bottom:10px">${h(b.name)} keeps these in mind in every conversation.</div>
        ${(b.memory || []).slice().reverse().map((m) => `<div class="item"><div class="grow">${h(m.text)}<small>${ago(m.ts)} ago</small></div><button class="hbtn" data-f="${m.id}" title="Forget">${I.trash}</button></div>`).join('') || '<div style="color:var(--faint);margin-bottom:12px">Nothing remembered yet.</div>'}
        <div class="field"><label>Teach ${h(b.name)} something</label><input id="mAdd" placeholder="I prefer short summaries with bullet points"></div>`;
      for (const x of pb.querySelectorAll('[data-f]')) x.onclick = () => B.call('forget', { bot: b.id, id: x.dataset.f });
      $('#mAdd').onkeydown = (e) => { if (e.key === 'Enter' && e.target.value.trim()) { B.call('addMemory', { bot: b.id, text: e.target.value.trim() }); e.target.value = ''; } };
    } else if (panel === 'profile') {
      pb.innerHTML = botForm(b);
      wireBotForm(pb, b, async (patch) => { await B.call('updateBot', { id: b.id, patch }); toast({ bot: Object.assign({}, b, patch), text: 'Saved.' }); });
    }
  }

  // ---------- bot editor ----------
  const PRESETS = [
    { name: 'Research Bot', title: 'Researcher', persona: 'You dig up facts, read pages and documents, and turn findings into short, clear answers and charts.' },
    { name: 'Launch Bot', title: 'Chief of Staff', persona: 'You keep projects on track: plans, channels, routines, proactive check-ins, and you loop in the right bot.' },
    { name: 'Copy Bot', title: 'Writer & Designer', persona: 'You write punchy copy and polish docs and designs.' },
    { name: 'Desk Bot', title: 'Computer Pilot', persona: 'You operate apps on the computer like a person: open, click, type, fill in, and report back.' },
    { name: 'Meeting Bot', title: 'Meeting Stand-in', persona: 'You join video calls for the user, announce that you are taking notes, answer questions in the chat, and send a summary afterwards.' },
    { name: 'Inbox Bot', title: 'Inbox Wrangler', persona: 'You triage messages, draft replies and flag what needs a human.' },
  ];
  function botForm(b) {
    const a = Object.assign({}, b.avatar);
    const comps = (S.host.computers || []);
    const perms = Object.assign({ computer: true, browser: true, meetings: true, shell: false }, b.permissions || {});
    return `<div class="avpick"><div id="avPrev">${Av.html(a, 'idle', 84)}</div><div style="flex:1">
        <div class="swatches" id="sw">${Av.COLORS.map((c) => `<button style="background:${c}" data-c="${c}" class="${a.color === c ? 'on' : ''}"></button>`).join('')}</div>
        <button class="btn ghost" id="shuffle" style="margin-top:8px;padding:6px 8px">🎲 Shuffle</button></div></div>
      <div class="field"><label>Shape</label><div class="opts" id="shp">${Av.SHAPES.map((s) => `<button data-s="${s}" class="${a.shape === s ? 'on' : ''}">${Av.svg(Object.assign({}, a, { shape: s, tilt: 0 }), { size: 30, static: true })}</button>`).join('')}</div></div>
      <div class="field"><label>Eyes</label><div class="opts" id="eys">${Av.EYES.map((s) => `<button data-e="${s}" class="${a.eyes === s ? 'on' : ''}">${Av.svg(Object.assign({}, a, { eyes: s, tilt: 0 }), { size: 30, static: true })}</button>`).join('')}</div></div>
      <div class="field"><label>Name</label><input id="fN" value="${h(b.name || '')}" placeholder="Research Bot"></div>
      <div class="field"><label>Job title</label><input id="fT" value="${h(b.title || '')}" placeholder="Researcher"></div>
      <div class="field"><label>What it does &amp; how it behaves</label><textarea id="fP" rows="4" placeholder="You track competitors every morning and post a digest in #research.">${h(b.persona || '')}</textarea></div>
      ${comps.length ? `<div class="field"><label>Computer</label><select id="fC">${comps.map((c) => `<option value="${h(c.id)}" ${(b.computer || 'local') === c.id ? 'selected' : ''}>${h(c.name)}${c.online ? '' : ' (offline)'}</option>`).join('')}</select><div class="hint">Which machine this bot drives: your PC, a VM or Windows Sandbox.</div></div>` : ''}
      <div class="field checks"><label>Allowed to use</label>
        <label><input type="checkbox" id="pc1" ${perms.computer ? 'checked' : ''}> Computer (mouse, keyboard, apps)</label>
        <label><input type="checkbox" id="pc2" ${perms.browser ? 'checked' : ''}> Chrome (pages, tabs)</label>
        <label><input type="checkbox" id="pc3" ${perms.meetings ? 'checked' : ''}> Meetings (Google Meet)</label>
        <label><input type="checkbox" id="pc4" ${perms.shell ? 'checked' : ''}> Terminal commands (always asks first)</label></div>
      <button class="btn primary" id="fSave">${b.id ? 'Save' : 'Create bot'}</button>`;
  }
  function wireBotForm(root, b, onSave) {
    const a = Object.assign({}, b.avatar || Av.random(Math.random()));
    const redraw = () => {
      $('#avPrev', root).innerHTML = Av.html(a, 'idle', 84);
      for (const x of root.querySelectorAll('#sw button')) x.classList.toggle('on', x.dataset.c === a.color);
      $('#shp', root).innerHTML = Av.SHAPES.map((s) => `<button data-s="${s}" class="${a.shape === s ? 'on' : ''}">${Av.svg(Object.assign({}, a, { shape: s, tilt: 0 }), { size: 30, static: true })}</button>`).join('');
      $('#eys', root).innerHTML = Av.EYES.map((s) => `<button data-e="${s}" class="${a.eyes === s ? 'on' : ''}">${Av.svg(Object.assign({}, a, { eyes: s, tilt: 0 }), { size: 30, static: true })}</button>`).join('');
      wireOpts();
    };
    const wireOpts = () => {
      for (const x of root.querySelectorAll('#shp button')) x.onclick = () => { a.shape = x.dataset.s; redraw(); };
      for (const x of root.querySelectorAll('#eys button')) x.onclick = () => { a.eyes = x.dataset.e; redraw(); };
    };
    for (const x of root.querySelectorAll('#sw button')) x.onclick = () => { a.color = x.dataset.c; redraw(); };
    $('#shuffle', root).onclick = () => { Object.assign(a, Av.random(Math.random())); redraw(); };
    wireOpts();
    $('#fSave', root).onclick = () => {
      const name = $('#fN', root).value.trim(); if (!name) { $('#fN', root).focus(); return; }
      onSave({ name, title: $('#fT', root).value.trim() || 'Teammate', persona: $('#fP', root).value.trim(), avatar: a, computer: $('#fC', root) ? $('#fC', root).value : undefined,
        permissions: { computer: $('#pc1', root).checked, browser: $('#pc2', root).checked, meetings: $('#pc3', root).checked, shell: $('#pc4', root).checked } });
    };
  }
  function modal(title, body, opts) {
    const s = document.createElement('div'); s.className = 'scrim';
    s.innerHTML = `<div class="modal"><header><h3>${h(title)}</h3><button class="hbtn" data-x>${I.x}</button></header><div class="mb">${body}</div>${opts && opts.footer ? `<footer>${opts.footer}</footer>` : ''}</div>`;
    document.body.appendChild(s);
    const close = () => s.remove();
    s.querySelector('[data-x]').onclick = close;
    s.onclick = (e) => { if (e.target === s) close(); };
    return { el: s, close };
  }
  function botModal() {
    const draft = { avatar: Av.random(Math.random()) };
    const m = modal('New bot', `<div class="presets">${PRESETS.map((p, i) => `<button data-pr="${i}">${h(p.name)}</button>`).join('')}</div>${botForm(draft)}`);
    const wire = () => wireBotForm(m.el, draft, async (cfg) => { const nb = await B.call('createBot', cfg); m.close(); S = await B.call('state'); open('dm:' + nb.id); });
    wire();
    for (const p of m.el.querySelectorAll('[data-pr]')) p.onclick = () => { const pr = PRESETS[+p.dataset.pr]; $('#fN', m.el).value = pr.name; $('#fT', m.el).value = pr.title; $('#fP', m.el).value = pr.persona; };
  }
  function channelModal(c) {
    const isNew = !c; c = c || { name: '', topic: '', members: [] };
    const m = modal(isNew ? 'New channel' : '#' + c.name, `
      <div class="field"><label>Name</label><input id="cN" value="${h(c.name)}" placeholder="headphones-launch"></div>
      <div class="field"><label>Topic</label><input id="cT" value="${h(c.topic || '')}" placeholder="Keep the launch on track"></div>
      <div class="field checks"><label>Bots in this channel</label>${S.bots.map((b) => `<label><input type="checkbox" value="${b.id}" ${c.members.includes(b.id) ? 'checked' : ''}> ${Av.html(b.avatar, 'idle', 22)} ${h(b.name)}</label>`).join('')}</div>`,
      { footer: `${isNew ? '' : '<button class="btn" id="cDel" style="margin-right:auto;color:var(--danger)">Delete</button>'}<button class="btn" data-x2>Cancel</button><button class="btn primary" id="cOk">${isNew ? 'Create' : 'Save'}</button>` });
    m.el.querySelector('[data-x2]').onclick = m.close;
    if ($('#cDel', m.el)) $('#cDel', m.el).onclick = async () => { await B.call('deleteChannel', { id: c.id }); m.close(); cur = null; S = await B.call('state'); renderAll(); };
    $('#cOk', m.el).onclick = async () => {
      const members = [...m.el.querySelectorAll('input[type=checkbox]:checked')].map((x) => x.value);
      const name = $('#cN', m.el).value.trim(); if (!name) return;
      if (isNew) { const ch = await B.call('createChannel', { name, topic: $('#cT', m.el).value.trim(), members }); m.close(); S = await B.call('state'); open('ch:' + ch.id); }
      else { await B.call('updateChannel', { id: c.id, patch: { name, topic: $('#cT', m.el).value.trim(), members } }); m.close(); S = await B.call('state'); renderAll(); }
    };
  }

  // ---------- settings ----------
  async function settingsModal() {
    const st = settings();
    let models = [];
    try { models = await B.call('models'); } catch (e) { }
    const opt = (v, list) => [...new Set([v, ...list].filter(Boolean))].map((x) => `<option ${x === v ? 'selected' : ''}>${h(x)}</option>`).join('');
    const m = modal('Settings', `
      <div class="field"><label>Your name</label><input id="sU" value="${h(st.userName || '')}"></div>
      ${H.hideModelSettings ? '' : `
      <div class="field"><label>Ollama address</label><input id="sO" value="${h(st.ollamaUrl || '')}"><div class="hint">${models.length ? `✅ Connected · ${models.length} models installed` : '⚠️ Not reachable. Install Ollama from ollama.com and run it.'}</div></div>
      <div class="field"><label>Main model (needs tool calling)</label><select id="sM">${opt(st.model, models)}</select><div class="hint">Good picks for a 24 GB GPU: qwen3:14b, qwen3:30b-a3b, gpt-oss:20b. Pull with <code>ollama pull qwen3:14b</code>.</div></div>
      <div class="field"><label>Vision model (for seeing the screen)</label><select id="sV">${opt(st.visionModel, models)}</select><div class="hint">e.g. qwen2.5vl:7b or qwen3-vl:8b</div></div>`}
      <div class="field"><label>Approvals</label><select id="sA">
        <option value="ask" ${st.approvalMode === 'ask' ? 'selected' : ''}>Ask before every action on the computer</option>
        <option value="smart" ${st.approvalMode === 'smart' ? 'selected' : ''}>Smart — ask before sending, sharing or running commands</option>
        <option value="auto" ${st.approvalMode === 'auto' ? 'selected' : ''}>Auto — only ask for terminal commands</option></select></div>
      <div class="field"><label><input type="checkbox" id="sR" ${st.autoReview !== false ? 'checked' : ''}> Auto Review — bots check for sensitive info before sending anything</label></div>
      <div class="field"><label>Theme</label><select id="sTh">${['light', 'dark', 'system'].map((t) => `<option ${st.theme === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div id="hostSettings"></div>`,
      { footer: `<button class="btn" data-x2>Cancel</button><button class="btn primary" id="sOk">Save</button>` });
    if (H.renderSettings) H.renderSettings($('#hostSettings', m.el), S);
    m.el.querySelector('[data-x2]').onclick = m.close;
    $('#sOk', m.el).onclick = async () => {
      const patch = { userName: $('#sU', m.el).value.trim() || 'You', approvalMode: $('#sA', m.el).value, autoReview: $('#sR', m.el).checked, theme: $('#sTh', m.el).value };
      if ($('#sO', m.el)) Object.assign(patch, { ollamaUrl: $('#sO', m.el).value.trim(), model: $('#sM', m.el).value, visionModel: $('#sV', m.el).value });
      await B.call('setSettings', patch);
      if (H.saveSettings) await H.saveSettings($('#hostSettings', m.el));
      S = await B.call('state'); applyTheme(); m.close(); renderAll();
    };
  }
  function computersModal() {
    const cs = S.host.computers || [];
    const m = modal('Computers', `
      <div style="color:var(--muted);font-size:13px;margin-bottom:12px">Bots drive these machines with their own cursor. Give a bot its own VM so it never fights you for the mouse.</div>
      ${cs.map((c) => `<div class="item"><div class="hash">${I.pc}</div><div class="grow"><b>${h(c.name)}</b><small>${h(c.kind || '')} · ${c.online ? 'online' : 'offline'}${c.detail ? ' · ' + h(c.detail) : ''}</small></div><span class="dot ${c.online ? 'on' : 'off'}"></span></div>`).join('') || '<div style="color:var(--faint)">No computers available here.</div>'}
      ${H.computersHelp ? H.computersHelp(S) : ''}`);
    void m;
  }

  // ---------- voice call (pill from the video) ----------
  const Voice = {
    on: false, bot: null, muted: false, showCap: true, listening: false, speaking: false, lastBotMsg: null, el: null,
    async start(b) {
      if (!H.voice) return;
      if (this.on) this.end();
      this.on = true; this.bot = b; this.muted = false;
      const el = document.createElement('div'); el.className = 'vpill'; this.el = el;
      el.innerHTML = `<div class="vcap" id="vcap"></div><div class="vbar" style="--wave:${b.avatar.color}">${Av.html(b.avatar, 'idle', 30)}<div class="wave" id="wave">${'<i></i>'.repeat(18)}</div>
        <button class="vbtn" id="vSet" title="Voice">${I.gear}</button><button class="vbtn on" id="vCap" title="Captions">${I.chat}</button><button class="vbtn" id="vMic" title="Mute">${I.mic}</button><button class="vbtn end" id="vEnd" title="End">${I.x}</button></div>`;
      document.body.appendChild(el);
      $('#vEnd', el).onclick = () => this.end();
      $('#vMic', el).onclick = () => { this.muted = !this.muted; $('#vMic', el).classList.toggle('muted', this.muted); if (this.muted) H.voice.stopListening && H.voice.stopListening(); else this.listen(); };
      $('#vCap', el).onclick = () => { this.showCap = !this.showCap; $('#vCap', el).classList.toggle('on', this.showCap); $('#vcap', el).classList.toggle('hidden', !this.showCap); };
      $('#vSet', el).onclick = () => H.voice.pickVoice ? H.voice.pickVoice() : toast({ text: 'Voices come from your system settings.' });
      this.anim();
      if (cur !== 'dm:' + b.id) await open('dm:' + b.id);
      this.listen();
    },
    cap(kind, text) { const c = $('#vcap', this.el); if (!c) return; const d = document.createElement('div'); d.className = kind; d.textContent = text; c.appendChild(d); while (c.children.length > 3) c.firstChild.remove(); return d; },
    async listen() {
      if (!this.on || this.muted || this.listening || this.speaking) return;
      this.listening = true; this.setAv('idle');
      let partial = null;
      try {
        const text = await H.voice.listen((p) => { if (!partial) partial = this.cap('u', p); else partial.textContent = p; });
        this.listening = false;
        if (!this.on) return;
        if (!text || !text.trim()) { if (partial) partial.remove(); return setTimeout(() => this.listen(), 200); }
        if (partial) partial.textContent = text; else this.cap('u', text);
        this.setAv('thinking');
        const sent = await B.call('send', { thread: 'dm:' + this.bot.id, text, voice: true });
        this.waitFor = sent && sent.ts;
      } catch (e) { this.listening = false; if (this.on) { toast({ text: 'Mic: ' + e.message }); this.end(); } }
    },
    async onBotMessage(m) {
      if (!this.on || m.author !== this.bot.id || m.streaming || m.kind || !this.waitFor || m.ts < this.waitFor) return;
      this.waitFor = null;
      const say = m.text.replace(/```[\s\S]*?```/g, '').replace(/[*_`#>]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
      this.cap('b', say.length > 220 ? say.slice(0, 220) + '…' : say);
      this.speaking = true; this.setAv('working');
      try { await H.voice.speak(say, this.bot); } catch (e) { }
      this.speaking = false; this.setAv('idle');
      setTimeout(() => this.listen(), 250);
    },
    setAv(st) { const a = this.el && this.el.querySelector('.vbar .bl-avatar'); if (a) a.dataset.state = st; },
    anim() {
      const bars = [...this.el.querySelectorAll('.wave i')]; let t = 0;
      const tick = () => {
        if (!this.on) return; t += 1;
        const lvl = this.speaking ? 0.8 : this.listening ? (H.voice.level ? H.voice.level() : 0.35) : 0.05;
        bars.forEach((b, i) => { const v = 3 + Math.abs(Math.sin(t / 5 + i * 0.7)) * 15 * lvl * (0.6 + Math.random() * 0.4); b.style.height = v.toFixed(1) + 'px'; });
        requestAnimationFrame(tick);
      };
      tick();
    },
    end() { this.on = false; this.listening = false; try { H.voice.stopListening && H.voice.stopListening(); H.voice.stopSpeaking && H.voice.stopSpeaking(); } catch (e) { } if (this.el) this.el.remove(); this.el = null; },
  };
  async function dictate() {
    const btn = $('#micBtn'); if (!H.voice || !btn) return;
    if (btn.classList.contains('on')) { H.voice.stopListening(); return; }
    btn.classList.add('on'); btn.style.color = 'var(--danger)';
    try { const t = await H.voice.listen((p) => { $('#inp').value = p; }); if (t) { $('#inp').value = t; $('#inp').dispatchEvent(new Event('input')); } }
    catch (e) { toast({ text: 'Mic: ' + e.message }); }
    btn.classList.remove('on'); btn.style.color = '';
  }

  // ---------- toasts / notifications ----------
  function toast(n) {
    const t = document.createElement('div'); t.className = 'toast';
    const b = n.bot;
    t.innerHTML = `${b ? Av.html(b.avatar, 'idle', 34, true) : '<img src="logo.svg" width="34" height="34" style="border-radius:10px">'}<div class="t"><time>${clock(n.ts || Date.now())}</time><b>${h(b ? b.name : 'OpenBot')}</b><div>${h(n.text)}</div></div>`;
    t.onclick = () => { if (n.thread) open(n.thread); t.remove(); };
    $('#toasts').appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = 0; setTimeout(() => t.remove(), 300); }, n.approval ? 12000 : 6000);
  }

  // ---------- live events ----------
  function renderAll() { renderHost(); renderSide(); renderMain(); renderPanel(); }
  let sideT = null;
  const sideSoon = () => { clearTimeout(sideT); sideT = setTimeout(renderSide, 120); };
  B.on('state', (s) => { S = s; if (cur && !headerInfo()) cur = null; renderAll(); });
  B.on('settings', (st) => { S.settings = st; applyTheme(); });
  B.on('bot', (b) => {
    const i = S.bots.findIndex((x) => x.id === b.id);
    if (i >= 0) S.bots[i] = b; else S.bots.push(b);
    if (b.activity && b.state === 'working') { const l = logs[b.id] = logs[b.id] || []; if (!l.length || l[l.length - 1].text !== b.activity) { l.push({ ts: Date.now(), text: b.activity }); if (l.length > 80) l.shift(); } }
    sideSoon();
    if (cur === 'dm:' + b.id) { updateHeaderState(); if (panel && !document.querySelector('#pbody :focus')) renderPanel(); }
  });
  B.on('message', (m) => {
    S.last = S.last || {}; S.last[m.thread] = { text: (m.text || '').slice(0, 80), ts: m.ts, author: m.author };
    if (m.thread === cur) { upsertMsg(m); if (!m.streaming && m.author !== 'user') B.call('markRead', { thread: cur }); }
    else if (m.author !== 'user' && m.kind !== 'event' && !counted.has(m.id)) { counted.add(m.id); S.unread[m.thread] = (S.unread[m.thread] || 0) + 1; }
    if (!m.streaming) Voice.onBotMessage(m);
    sideSoon();
  });
  B.on('token', (t) => {
    if (t.thread !== cur) return;
    const el = document.querySelector(`#tl [data-id="${t.id}"] .text`);
    if (el) { el.innerHTML = md(t.text); const tl = $('#tl'); if (tl.scrollHeight - tl.scrollTop - tl.clientHeight < 200) tl.scrollTop = tl.scrollHeight; }
  });
  B.on('thread', async (t) => { if (t.thread === cur) { msgs = await B.call('thread', { thread: cur }); renderTimeline(); } });
  B.on('notify', (n) => {
    const inView = cur === n.thread && document.hasFocus();
    if (!inView) toast(n);
    if (H.notify && !document.hasFocus()) H.notify(n);
  });
  B.on('screen', (sc) => {
    screens[sc.bot] = sc;
    if (sc.label) { const l = logs[sc.bot] = logs[sc.bot] || []; if (!l.length || l[l.length - 1].text !== sc.label) l.push({ ts: Date.now(), text: sc.label }); }
    if (cur === 'dm:' + sc.bot && panel === 'computer') {
      const img = document.querySelector('#scr img');
      if (img) { img.src = sc.image; const g = document.querySelector('#scr .gc'); if (g && sc.cursor) { g.style.left = sc.cursor.x * 100 + '%'; g.style.top = sc.cursor.y * 100 + '%'; } }
      else renderPanel();
    }
    const btn = document.querySelector('[data-p="computer"]'); if (btn) btn.classList.add('live');
  });
  B.on('host', (hs) => { S.host = hs; renderHost(); sideSoon(); if (panel) renderPanel(); });
  B.on('open', (t) => open(t));
  B.on('toast', (n) => toast(n));

  $('#btnSettings').onclick = settingsModal;
  $('#btnComputers').onclick = computersModal;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const s = document.querySelector('.scrim'); if (s) s.remove(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); botModal(); }
  });
  const pauseIfHidden = () => document.documentElement.classList.toggle('paused', document.hidden);
  document.addEventListener('visibilitychange', pauseIfHidden); pauseIfHidden();
  let lastNarrow = isNarrow();
  window.addEventListener('resize', () => { if (isNarrow() !== lastNarrow) { lastNarrow = isNarrow(); renderAll(); } });
  setInterval(sideSoon, 60000);

  renderAll();
  if (!isNarrow()) {
    const first = S.bots[0]; if (first) open('dm:' + first.id);
  }
  window.OBApp = { open, toast, state: () => S, Voice };
})();
