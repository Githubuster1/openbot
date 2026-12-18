// Google Meet (extension world): join as the bot, read captions + chat, answer mentions, post in chat, leave.
(function () {
  let S = null; // { bot, thread, announce, user }
  const transcript = []; const chatSeen = new Set(); const chat = [];
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const byLabel = (re) => $$('button,[role=button],div[role=button]').find((b) => re.test((b.getAttribute('aria-label') || '') + ' ' + (b.innerText || '')));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const send = (msg) => chrome.runtime.sendMessage(Object.assign({ from: 'meet' }, msg)).catch(() => { });
  const inCall = () => !!byLabel(/leave call|leave meeting/i);

  async function waitFor(fn, ms) { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(400); } return null; }

  async function join(a) {
    S = a;
    window.postMessage({ __ob: 'cam', bot: a.bot }, '*');
    await waitFor(() => byLabel(/join now|ask to join|switch here/i) || document.querySelector('input[aria-label*="name" i],input[placeholder*="name" i]'), 30000);
    const nameBox = document.querySelector('input[aria-label*="name" i],input[placeholder*="name" i]');
    if (nameBox && !nameBox.value) { nameBox.focus(); const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(nameBox, a.bot.name); nameBox.dispatchEvent(new Event('input', { bubbles: true })); await sleep(400); }
    // camera/mic off is not needed: our avatar stream replaces them, and the mic is silent
    const btn = await waitFor(() => byLabel(/^\s*(join now|ask to join|switch here)\s*$/i) || byLabel(/join now|ask to join/i), 20000);
    if (!btn) return { error: 'Could not find the Join button. Is the link right, and is this browser allowed to join?' };
    const asked = /ask/i.test(btn.innerText || btn.getAttribute('aria-label') || '');
    btn.click();
    if (asked) send({ kind: 'waiting', bot: a.bot, thread: a.thread });
    const ok = await waitFor(inCall, asked ? 300000 : 30000);
    if (!ok) return { error: asked ? 'Nobody let me in within 5 minutes.' : 'Joining did not finish.' };
    send({ kind: 'joined', bot: a.bot, thread: a.thread });
    await sleep(1500);
    const cc = byLabel(/turn on captions/i); if (cc) cc.click();
    watch();
    if (a.announce) await chatSend(`👋 Hi, I'm ${a.bot.name}, an AI teammate${a.user ? ' for ' + a.user : ''}. I'm taking notes — mention "${a.bot.name.split(' ')[0]}" in the chat if you need me.`);
    return `Joined the call${asked ? ' (I was let in)' : ''}. Captions are on and I'm taking notes.`;
  }

  async function openChat() {
    let box = document.querySelector('textarea[aria-label*="message" i],textarea[placeholder*="message" i]');
    if (box) return box;
    const b = byLabel(/chat with everyone|^chat$|open chat|in-call messages/i); if (b) b.click();
    return waitFor(() => document.querySelector('textarea[aria-label*="message" i],textarea[placeholder*="message" i]'), 6000);
  }
  async function chatSend(text) {
    const box = await openChat(); if (!box) return { error: 'Could not open the meeting chat.' };
    box.focus();
    const d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value'); d.set.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(200);
    const sb = byLabel(/send a message|send message/i);
    if (sb && !sb.disabled) sb.click(); else box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    window.postMessage({ __ob: 'cam', talk: true }, '*');
    chat.push({ from: S ? S.bot.name : 'bot', text, ts: Date.now() });
    return 'Sent in the meeting chat.';
  }

  let lastCap = '';
  function watch() {
    setInterval(() => {
      if (!S) return;
      // captions
      const reg = document.querySelector('[role=region][aria-label*="aption" i]') || document.querySelector('div[jsname="dsyhDe"]');
      if (reg) {
        const txt = reg.innerText.trim();
        if (txt && txt !== lastCap) {
          const fresh = txt.startsWith(lastCap.slice(0, 40)) ? txt.slice(lastCap.length) : txt; lastCap = txt;
          if (fresh.trim()) { transcript.push({ ts: Date.now(), text: fresh.trim() }); if (transcript.length > 2000) transcript.shift(); maybeMention('Someone (spoken)', fresh); }
        }
      }
      // chat messages
      for (const m of $$('[data-message-id]')) {
        const id = m.getAttribute('data-message-id'); if (chatSeen.has(id)) continue; chatSeen.add(id);
        const text = (m.innerText || '').trim(); if (!text || (S && text.includes("I'm " + S.bot.name))) continue;
        const sender = (m.closest('[data-sender-name]') && m.closest('[data-sender-name]').getAttribute('data-sender-name')) || 'Someone';
        chat.push({ from: sender, text, ts: Date.now() }); maybeMention(sender, text);
      }
      if (!inCall() && S && S.joinedAt && Date.now() - S.joinedAt > 5000) end();
      if (inCall() && S && !S.joinedAt) S.joinedAt = Date.now();
    }, 1200);
  }
  let lastMention = 0;
  function maybeMention(from, text) {
    const first = S.bot.name.split(' ')[0];
    if (!new RegExp('\\b(' + first + '|' + S.bot.name.replace(/\s+/g, '\\s+') + ')\\b', 'i').test(text)) return;
    if (Date.now() - lastMention < 4000) return; lastMention = Date.now();
    send({ kind: 'mention', bot: S.bot, thread: S.thread, from, text: text.slice(0, 600) });
  }
  function notes() {
    return 'Captions:\n' + transcript.map((t) => t.text).join(' ').slice(-15000) + '\n\nChat:\n' + chat.map((c) => `${c.from}: ${c.text}`).join('\n').slice(-6000);
  }
  function end() { if (!S) return; const s = S; S = null; send({ kind: 'ended', bot: s.bot, thread: s.thread, transcript: notes() }); }
  async function leave() { const b = byLabel(/leave call|leave meeting/i); if (b) b.click(); await sleep(800); end(); return 'Left the call.'; }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.to !== 'meet') return;
    (async () => {
      try {
        if (m.cmd === 'join') return reply({ result: await join(m.args) });
        if (m.cmd === 'chat') return reply({ result: await chatSend(m.args.text) });
        if (m.cmd === 'notes') return reply({ result: notes() || '(nothing yet)' });
        if (m.cmd === 'leave') return reply({ result: await leave() });
        reply({ error: 'unknown' });
      } catch (e) { reply({ error: e.message }); }
    })();
    return true;
  });
})();
