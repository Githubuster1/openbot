// Desktop hub tools: computer use (own cursor), vision, Chrome (via extension), Google Meet, terminal.
const Agent = require('../shared/agent-core.js');

const T = (name, risk, label, description, properties, required, run, extra) =>
  Object.assign({ name, risk, label, description, parameters: { type: 'object', properties: properties || {}, required: required || [] }, run }, extra || {});

function makeTools(ctx) {
  const { engine, computers, cursors, hub } = ctx;
  const S = () => engine.settings;
  const lastSnap = new Map();

  const compFor = (bot) => {
    const c = computers.get(bot.computer || 'local') || computers.get('local');
    if (!c.online) throw new Error(`${c.name} is offline. Start the OpenBot computer agent on it, or switch ${bot.name} to another computer in its profile.`);
    return c;
  };
  const isLocal = (c) => c.id === 'local';

  async function snap(bot, comp, label, phys) {
    const now = Date.now();
    if (now - (lastSnap.get(bot.id) || 0) < 350) return null;
    lastSnap.set(bot.id, now);
    try {
      const s = await comp.screenshot(1100);
      const cursor = phys && s.physW ? { x: phys.x / s.physW, y: phys.y / s.physH } : null;
      engine.emit('screen', { bot: bot.id, computer: comp.id, image: s.image, cursor, label, ts: now });
      return s;
    } catch (e) { return null; }
  }
  const later = (fn, ms) => setTimeout(fn, ms || 450);

  async function pointAt(bot, comp, x, y, label) {
    if (isLocal(comp)) await cursors.glide(bot, x, y, { label, speed: S().cursorSpeed || 1 });
    else engine.setState(bot, 'working', label);
  }

  function elementCenter(bot, comp, n) {
    const els = comp.ui.get(bot.id) || [];
    const e = els[n - 1];
    if (!e) throw new Error(`No element [${n}]. Call list_ui again to refresh the numbers.`);
    return { x: Math.round(e.x + e.w / 2), y: Math.round(e.y + e.h / 2), e };
  }

  async function vision(bot, comp, prompt, max) {
    const s = await comp.screenshot(max || 1280);
    engine.emit('screen', { bot: bot.id, computer: comp.id, image: s.image, cursor: null, label: 'Looking at the screen', ts: Date.now() });
    const ans = await Agent.simpleChat({ ollamaUrl: S().ollamaUrl, model: S().visionModel, messages: [{ role: 'user', content: prompt(s), images: [s.image.split(',')[1]] }] });
    return { ans, s };
  }

  const computerTools = [
    T('look_at_screen', 'low', () => 'Looking at the screen', 'Take a screenshot of your computer and ask the vision model about it (what is open, what a dialog says, where things are).',
      { question: { type: 'string', description: 'what you want to know about the screen' } }, ['question'],
      async (a, { bot }) => {
        const comp = compFor(bot);
        const { ans, s } = await vision(bot, comp, () => `${a.question}\nAnswer concisely and concretely. Mention exact visible text of buttons/fields that matter.`);
        const act = await comp.call('active').catch(() => ({}));
        return `Active window: ${act.title || '?'} · Screen ${s.physW}x${s.physH}\n${ans}`;
      }),
    T('list_ui', 'low', () => 'Reading the window', 'List clickable/typeable elements in the active window with numbers. Fast and exact: use the numbers with click and type_text.',
      {}, [],
      async (a, { bot }) => {
        const comp = compFor(bot);
        const r = await comp.call('elements', { max: 160 }, 40000);
        const els = (r.elements || []);
        comp.ui.set(bot.id, els);
        later(() => snap(bot, comp, 'Reading the window'));
        if (!els.length) return `Window "${r.window}": no accessible elements found. Use look_at_screen / click_on_screen instead.`;
        return `Window "${r.window}":\n` + els.map((e, i) => `[${i + 1}] ${e.type} "${e.name}"${e.value ? ` value="${e.value}"` : ''}${e.enabled === false ? ' (disabled)' : ''}`).join('\n');
      }),
    T('click', 'act', (a) => (a.element ? `Clicking [${a.element}]` : 'Clicking'), 'Click an element number from list_ui (preferred), or x/y screen pixel coordinates. Set double for double-click, button "right" for context menu.',
      { element: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, double: { type: 'boolean' } }, [],
      async (a, { bot }) => {
        const comp = compFor(bot);
        let x = a.x, y = a.y, what = `(${x}, ${y})`;
        if (a.element) { const c = elementCenter(bot, comp, a.element); x = c.x; y = c.y; what = `${c.e.type} "${c.e.name}"`; }
        if (x == null || y == null) throw new Error('Give an element number or x and y.');
        const label = `Clicking ${what}`;
        engine.setState(bot, 'working', label);
        await pointAt(bot, comp, x, y, label);
        if (isLocal(comp)) cursors.click(bot, { button: a.button });
        await comp.call('click', { x, y, button: a.button || 'left', count: a.double ? 2 : 1, restore: S().restoreCursor !== false });
        later(() => snap(bot, comp, label, { x, y }), 600);
        return `Clicked ${what}.`;
      }, { summary: (a) => `Click ${a.element ? 'element ' + a.element : a.x + ',' + a.y} on the computer` }),
    T('click_on_screen', 'act', (a) => `Finding “${a.target}”`, "Find something on screen by description using vision (for apps without accessible elements, games, canvases) and click it.",
      { target: { type: 'string', description: 'e.g. "the blue Export button in the top right"' }, double: { type: 'boolean' }, button: { type: 'string', enum: ['left', 'right'] } }, ['target'],
      async (a, { bot }) => {
        const comp = compFor(bot);
        const { ans, s } = await vision(bot, comp, (s) => `This screenshot is ${s.w}x${s.h} pixels. Find: ${a.target}.\nReply with ONLY JSON like {"x": 123, "y": 456} giving the pixel center of it in this image, or {"x": null} if it is not visible.`);
        const m = ans.match(/\{[\s\S]*?\}/); let j = null; try { j = m && JSON.parse(m[0]); } catch (e) { }
        if (!j || j.x == null) return `Couldn't find "${a.target}" on screen. Vision said: ${ans.slice(0, 200)}`;
        let px = Number(j.x), py = Number(j.y);
        if (px <= 1 && py <= 1) { px *= s.w; py *= s.h; }
        const x = Math.round(Math.min(s.w - 1, Math.max(0, px)) * s.physW / s.w), y = Math.round(Math.min(s.h - 1, Math.max(0, py)) * s.physH / s.h);
        const label = `Clicking “${a.target}”`;
        engine.setState(bot, 'working', label);
        await pointAt(bot, comp, x, y, label);
        if (isLocal(comp)) cursors.click(bot);
        await comp.call('click', { x, y, button: a.button || 'left', count: a.double ? 2 : 1, restore: S().restoreCursor !== false });
        later(() => snap(bot, comp, label, { x, y }), 600);
        return `Clicked at (${x}, ${y}). Check with look_at_screen if it worked.`;
      }),
    T('type_text', 'act', () => 'Typing', 'Type text with the keyboard. Optionally click an element first to focus it, and press Enter after.',
      { text: { type: 'string' }, element: { type: 'number' }, submit: { type: 'boolean' } }, ['text'],
      async (a, { bot }) => {
        const comp = compFor(bot);
        let phys = null;
        if (a.element) { const c = elementCenter(bot, comp, a.element); phys = c; await pointAt(bot, comp, c.x, c.y, 'Typing'); if (isLocal(comp)) cursors.click(bot); await comp.call('click', { x: c.x, y: c.y, restore: S().restoreCursor !== false }); await new Promise((r) => setTimeout(r, 150)); }
        else if (isLocal(comp)) cursors.label(bot, 'Typing…');
        await comp.call('type', { b64: Buffer.from(String(a.text), 'utf8').toString('base64'), delay: 4 }, 120000);
        if (a.submit) await comp.call('keys', { combo: 'enter' });
        later(() => snap(bot, comp, 'Typing', phys), 400);
        return `Typed ${String(a.text).length} characters${a.submit ? ' and pressed Enter' : ''}.`;
      }, { summary: (a) => `Type “${String(a.text).slice(0, 80)}”${a.submit ? ' and press Enter' : ''}` }),
    T('press_keys', 'act', (a) => `Pressing ${a.keys}`, 'Press a key or shortcut, e.g. "enter", "ctrl+s", "alt+tab", "win+r", "ctrl+shift+t", "f5". times repeats it.',
      { keys: { type: 'string' }, times: { type: 'number' } }, ['keys'],
      async (a, { bot }) => { const comp = compFor(bot); await comp.call('keys', { combo: a.keys, times: a.times || 1 }); later(() => snap(bot, comp, 'Pressing ' + a.keys)); return `Pressed ${a.keys}${a.times > 1 ? ' x' + a.times : ''}.`; },
      { summary: (a) => `Press ${a.keys}` }),
    T('scroll', 'act', (a) => `Scrolling ${a.direction}`, 'Scroll the mouse wheel over an element (or the screen centre).',
      { direction: { type: 'string', enum: ['up', 'down'] }, amount: { type: 'number', description: 'notches, default 5' }, element: { type: 'number' } }, ['direction'],
      async (a, { bot }) => {
        const comp = compFor(bot);
        let x, y;
        if (a.element) ({ x, y } = elementCenter(bot, comp, a.element));
        else { const s = await comp.screenshot(400); x = Math.round(s.physW / 2); y = Math.round(s.physH / 2); }
        await pointAt(bot, comp, x, y, 'Scrolling');
        const n = Math.max(1, Math.min(30, a.amount || 5));
        await comp.call('scroll', { x, y, amount: a.direction === 'up' ? n : -n, restore: S().restoreCursor !== false });
        later(() => snap(bot, comp, 'Scrolling', { x, y }));
        return 'Scrolled.';
      }),
    T('drag', 'act', () => 'Dragging', 'Drag from one point to another (screen pixels), e.g. to move a window or slider.',
      { x: { type: 'number' }, y: { type: 'number' }, to_x: { type: 'number' }, to_y: { type: 'number' } }, ['x', 'y', 'to_x', 'to_y'],
      async (a, { bot }) => { const comp = compFor(bot); await pointAt(bot, comp, a.x, a.y, 'Dragging'); if (isLocal(comp)) cursors.glide(bot, a.to_x, a.to_y, { label: 'Dragging' }); await comp.call('drag', { x: a.x, y: a.y, x2: a.to_x, y2: a.to_y, restore: S().restoreCursor !== false }); later(() => snap(bot, comp, 'Dragging', { x: a.to_x, y: a.to_y })); return 'Dragged.'; }),
    T('open_app', 'act', (a) => `Opening ${a.name}`, 'Open an app, file or URL on the computer (e.g. "notepad", "spotify", "C:\\\\Users\\\\me\\\\doc.docx", "https://figma.com"). For websites prefer browser_open when Chrome is connected.',
      { name: { type: 'string' } }, ['name'],
      async (a, { bot }) => {
        const comp = compFor(bot);
        const r = await comp.call('open', { b64: Buffer.from(a.name, 'utf8').toString('base64') });
        if (r && r.ok === false && process.platform === 'win32' && isLocal(comp)) {
          await comp.call('keys', { combo: 'win' }); await new Promise((x) => setTimeout(x, 500));
          await comp.call('type', { b64: Buffer.from(a.name, 'utf8').toString('base64'), delay: 10 }); await new Promise((x) => setTimeout(x, 700));
          await comp.call('keys', { combo: 'enter' });
        }
        await new Promise((x) => setTimeout(x, 1500));
        later(() => snap(bot, comp, 'Opening ' + a.name));
        const act = await comp.call('active').catch(() => ({}));
        return `Opened. Active window now: ${act.title || 'unknown'}`;
      }),
    T('list_windows', 'low', () => 'Checking open windows', 'List open windows and which one is active.', {}, [],
      async (a, { bot }) => { const r = await compFor(bot).call('windows'); return `Active: ${r.active}\n` + (r.windows || []).map((w) => '- ' + w.title).join('\n'); }),
    T('focus_window', 'act', (a) => `Switching to ${a.title}`, 'Bring a window to the front by (part of) its title.', { title: { type: 'string' } }, ['title'],
      async (a, { bot }) => { const comp = compFor(bot); const r = await comp.call('focus', { b64: Buffer.from(a.title, 'utf8').toString('base64') }); later(() => snap(bot, comp, 'Switching window')); return `Focused "${r.title}".`; }),
    T('wait', 'low', (a) => `Waiting ${a.seconds}s`, 'Wait for something to load.', { seconds: { type: 'number' } }, ['seconds'],
      async (a, { signal }) => { await new Promise((r) => { const t = setTimeout(r, Math.min(60, Math.max(0.5, a.seconds)) * 1000); signal && signal.addEventListener('abort', () => { clearTimeout(t); r(); }); }); return 'Waited.'; }),
  ];

  const shellTool = T('run_command', 'danger', (a) => `Running ${String(a.command).slice(0, 40)}`, 'Run a terminal command on the computer (PowerShell on Windows, bash on Linux) and get its output. Always asks the user first.',
    { command: { type: 'string' } }, ['command'],
    async (a, { bot }) => { const comp = compFor(bot); const r = await comp.call('run', { b64: Buffer.from(a.command, 'utf8').toString('base64') }, 130000); return `exit ${r.exitCode}\n${String(r.stdout || '').slice(-6000)}`; },
    { summary: (a) => `Run command: ${a.command}`, alwaysAsk: true });

  const ext = (tool, args, timeout) => hub.ext(tool, args, timeout);
  const browserTools = [
    T('browser_open', 'act', (a) => `Opening ${String(a.url).replace(/^https?:\/\//, '').slice(0, 40)}`, 'Open a URL in Chrome (new tab by default) and wait for it to load.', { url: { type: 'string' }, same_tab: { type: 'boolean' } }, ['url'], (a, { bot }) => ext('open', Object.assign({ bot: botInfo(bot) }, a))),
    T('browser_read', 'low', () => 'Reading the page', 'Read the current Chrome tab: title, URL, main text and numbered interactive elements.', { full_text: { type: 'boolean' } }, [], (a, { bot }) => ext('read', Object.assign({ bot: botInfo(bot) }, a))),
    T('browser_click', 'act', (a) => `Clicking [${a.element}] in Chrome`, 'Click a numbered element from browser_read. Your cursor glides to it on the page.', { element: { type: 'number' } }, ['element'], (a, { bot }) => ext('click', Object.assign({ bot: botInfo(bot) }, a))),
    T('browser_type', 'act', () => 'Typing in Chrome', 'Type into a numbered input from browser_read. submit presses Enter.', { element: { type: 'number' }, text: { type: 'string' }, submit: { type: 'boolean' } }, ['element', 'text'], (a, { bot }) => ext('type', Object.assign({ bot: botInfo(bot) }, a)), { summary: (a) => `Type “${String(a.text).slice(0, 80)}” in Chrome` }),
    T('browser_scroll', 'low', (a) => `Scrolling ${a.direction}`, 'Scroll the current Chrome tab.', { direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] } }, ['direction'], (a, { bot }) => ext('scroll', Object.assign({ bot: botInfo(bot) }, a))),
    T('browser_tabs', 'low', () => 'Checking tabs', 'List open Chrome tabs.', {}, [], () => ext('tabs', {})),
    T('browser_switch_tab', 'low', (a) => `Switching tab`, 'Switch to a Chrome tab by id from browser_tabs.', { tab: { type: 'number' } }, ['tab'], (a) => ext('switch', a)),
    T('browser_back', 'low', () => 'Going back', 'Go back in the current tab.', {}, [], () => ext('back', {})),
  ];
  const meetTools = [
    T('join_meeting', 'act', () => 'Joining the call', 'Join a Google Meet call. Your animated avatar appears as your camera, you announce yourself in the chat, and captions are recorded so you can take notes. If the browser is signed out, you join as a guest with your bot name and the host admits you.',
      { url: { type: 'string', description: 'meet.google.com link' }, announce: { type: 'boolean', description: 'post a hello in the meeting chat (default true)' } }, ['url'],
      (a, { bot, threadId }) => ext('meet_join', { url: a.url, announce: a.announce !== false && S().meetAnnounce !== false, bot: botInfo(bot), thread: threadId, user: S().userName }, 120000),
      { summary: (a) => `Join meeting ${a.url}` }),
    T('meeting_chat', 'send', () => 'Posting in the meeting chat', 'Send a message in the meeting chat (everyone in the call sees it).', { text: { type: 'string' }, user_confirmed: { type: 'boolean' } }, ['text'],
      (a, { bot }) => ext('meet_chat', { text: a.text, bot: botInfo(bot) }), { summary: (a) => `Post in the meeting chat: “${String(a.text).slice(0, 120)}”` }),
    T('meeting_notes', 'low', () => 'Reading the meeting', 'Get the captions transcript and chat so far for the meeting you are in.', {}, [], (a, { bot }) => ext('meet_notes', { bot: botInfo(bot) })),
    T('leave_meeting', 'act', () => 'Leaving the call', 'Leave the meeting.', {}, [], (a, { bot }) => ext('meet_leave', { bot: botInfo(bot) })),
  ];

  function botInfo(bot) { return { id: bot.id, name: bot.name, avatar: bot.avatar }; }

  return {
    forBot(bot) {
      const p = Object.assign({ computer: true, browser: true, meetings: true, shell: false }, bot.permissions || {});
      let out = [];
      if (p.computer) out = out.concat(computerTools);
      if (p.shell) out.push(shellTool);
      if (hub.extConnected()) { if (p.browser) out = out.concat(browserTools); if (p.meetings) out = out.concat(meetTools); }
      return out;
    },
    prompt(bot) {
      const p = Object.assign({ computer: true, browser: true, meetings: true, shell: false }, bot.permissions || {});
      const c = computers.get(bot.computer || 'local') || computers.get('local');
      let s = '\nYour tools and environment:';
      if (p.computer) s += `\n- You operate "${c.name}" (${c.kindLabel}${c.online ? '' : ', currently OFFLINE'}) with your own cursor. For desktop apps: list_ui → click/type_text by element number (fast and exact). If something isn't in the list, use look_at_screen or click_on_screen. Prefer keyboard shortcuts. After important steps, verify with look_at_screen.`;
      if (hub.extConnected()) s += `\n- Chrome is connected: for websites use browser_open / browser_read / browser_click / browser_type (much faster and more reliable than clicking pixels).${p.meetings ? ' You can join Google Meet calls with join_meeting and talk through the meeting chat.' : ''}`;
      else s += '\n- Chrome extension is not connected, so do websites through the computer (open_app with the URL, then look_at_screen).';
      if (p.shell) s += '\n- You can run terminal commands with run_command (the user approves each one).';
      return s + '\n';
    },
  };
}

module.exports = { makeTools };
