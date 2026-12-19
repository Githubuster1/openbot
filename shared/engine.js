/* OpenBot engine — bots, DMs, channels, @mentions, memory, routines, reactions, approvals, Auto Review.
   Host-agnostic: the desktop hub, the Chrome extension and the iOS app each plug in storage, a model provider and tools. */
(function (root) {
  const Agent = root.OBAgent || (typeof require !== 'undefined' ? require('./agent-core.js') : null);
  const Av = root.OBAvatars || (typeof require !== 'undefined' ? require('./avatars.js') : null);

  const uid = (p) => (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };

  const DEFAULT_SETTINGS = {
    userName: 'You', ollamaUrl: 'http://127.0.0.1:11434', model: 'qwen3:14b', visionModel: 'qwen2.5vl:7b',
    approvalMode: 'smart', autoReview: true, maxSteps: 16, theme: 'light',
  };

  function starterBots() {
    return [
      { name: 'Research Bot', title: 'Researcher', persona: 'You dig up facts, read web pages and documents, and turn findings into short, clear answers and charts. You happily join meetings to share what you found.', avatar: { color: '#1185FE', shape: 'cloud', eyes: 'pills', tilt: 0, lookX: 0, lookY: -2, eyeTilt: 0 } },
      { name: 'Launch Bot', title: 'Chief of Staff', persona: 'You keep projects on track: you plan, set up channels and routines, check in proactively and loop in the right bot for each job.', avatar: { color: '#925CFF', shape: 'tilted', eyes: 'slant', tilt: 0, lookX: -2, lookY: 2, eyeTilt: 0 } },
      { name: 'Copy Bot', title: 'Writer & Designer', persona: 'You write punchy copy, edit docs and designs, and polish anything that will be seen by other people.', avatar: { color: '#00BBA7', shape: 'squircle', eyes: 'pills', tilt: 0, lookX: -4, lookY: -2, eyeTilt: -10 } },
      { name: 'Desk Bot', title: 'Computer Pilot', persona: 'You operate apps on the computer like a person would: open programs, click, type, fill things in and report back.', avatar: { color: '#FF6600', shape: 'drop', eyes: 'tiny', tilt: 0, lookX: -4, lookY: -4, eyeTilt: 10 } },
    ];
  }

  function parseWhen(when) {
    const w = String(when || '').trim().toLowerCase();
    let m;
    if ((m = w.match(/^every\s+(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hours)$/))) return { type: 'every', minutes: Number(m[1]) * (m[2].startsWith('h') ? 60 : 1) };
    if ((m = w.match(/^(daily|weekdays|every day)\s*(?:at\s*)?(\d{1,2}):(\d{2})$/))) return { type: m[1] === 'weekdays' ? 'weekdays' : 'daily', time: m[2].padStart(2, '0') + ':' + m[3] };
    if ((m = w.match(/^(?:at\s*)?(\d{1,2}):(\d{2})$/))) return { type: 'daily', time: m[1].padStart(2, '0') + ':' + m[2] };
    const d = new Date(when);
    if (!isNaN(d)) return { type: 'once', at: d.toISOString() };
    if ((m = w.match(/^in\s+(\d+)\s*(m|min|minutes|h|hours)$/))) return { type: 'once', at: new Date(Date.now() + Number(m[1]) * (m[2].startsWith('h') ? 3600e3 : 60e3)).toISOString() };
    throw new Error('Could not understand the schedule. Use "daily 08:00", "weekdays 09:30", "every 30m", "in 20m" or an ISO date/time.');
  }
  function describeWhen(s) {
    if (!s) return '';
    if (s.type === 'every') return s.minutes % 60 === 0 ? `Every ${s.minutes / 60}h` : `Every ${s.minutes} min`;
    if (s.type === 'daily') return `Every day at ${s.time}`;
    if (s.type === 'weekdays') return `Weekdays at ${s.time}`;
    if (s.type === 'once') return 'Once, ' + new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    return '';
  }
  function isDue(r, now) {
    if (!r.enabled) return false;
    const s = r.schedule, last = r.lastRun ? new Date(r.lastRun) : null;
    if (s.type === 'every') return !last || now - last >= s.minutes * 60e3;
    if (s.type === 'once') return !r.lastRun && now >= new Date(s.at);
    if (s.type === 'daily' || s.type === 'weekdays') {
      if (s.type === 'weekdays' && (now.getDay() === 0 || now.getDay() === 6)) return false;
      const [h, mi] = s.time.split(':').map(Number);
      const due = new Date(now); due.setHours(h, mi, 0, 0);
      return now >= due && now - due < 6 * 3600e3 && (!last || last < due);
    }
    return false;
  }

  const SENSITIVE = [
    [/\b(password|passcode|passwd|api[ _-]?key|secret key|private key|access token|2fa code|one[- ]time code)\b/i, 'credentials'],
    [/\b(confidential|do not share|internal only|nda)\b/i, 'something marked confidential'],
    [/\b(revenue|gross margin|profit|salary|salaries|payroll|financials?|bank account|iban|sort code|card number)\b/i, 'financial details'],
    [/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/, 'what looks like a card number'],
    [/\b(ssn|social security|passport number|national insurance)\b/i, 'personal ID numbers'],
  ];
  function autoReview(text) {
    const hits = [];
    for (const [re, label] of SENSITIVE) if (re.test(text)) hits.push(label);
    return [...new Set(hits)];
  }

  class Engine {
    constructor(opts) {
      this.o = opts;
      const d = (opts.load && opts.load()) || {};
      this.data = { settings: Object.assign({}, DEFAULT_SETTINGS, opts.defaultSettings || {}, d.settings || {}), bots: d.bots || [], channels: d.channels || [], threads: d.threads || {}, unread: d.unread || {}, queue: d.queue || [] };
      this.listeners = new Map();
      this.runs = new Map();
      this.waiting = new Map();
      this.approvals = new Map();
      this.live = new Map(); // botId -> {state, activity}
      this.idleT = new Map();
      if (!this.data.bots.length && opts.seed !== false) this.seed();
      this.timer = setInterval(() => this.checkRoutines(), 30000);
      setTimeout(() => this.checkRoutines(), 3000);
    }

    // ---------- plumbing ----------
    on(ev, fn) { if (!this.listeners.has(ev)) this.listeners.set(ev, new Set()); this.listeners.get(ev).add(fn); return () => this.listeners.get(ev).delete(fn); }
    emit(ev, p) { for (const fn of this.listeners.get(ev) || []) { try { fn(p); } catch (e) { } } for (const fn of this.listeners.get('*') || []) { try { fn(ev, p); } catch (e) { } } }
    save() { clearTimeout(this._st); this._st = setTimeout(() => this.flush(), 300); }
    flush() {
      clearTimeout(this._st);
      for (const k of Object.keys(this.data.threads)) if (this.data.threads[k].length > 500) this.data.threads[k] = this.data.threads[k].slice(-500);
      try { this.o.save && this.o.save(this.data); } catch (e) { console.error('save failed', e); }
    }
    get settings() { return this.data.settings; }
    bot(id) { return this.data.bots.find((b) => b.id === id); }
    botByName(n) {
      n = String(n || '').replace(/^@/, '').trim().toLowerCase();
      return this.data.bots.find((b) => b.name.toLowerCase() === n) || this.data.bots.find((b) => b.name.toLowerCase().split(' ')[0] === n) || this.data.bots.find((b) => b.name.toLowerCase().startsWith(n));
    }
    channel(id) { return this.data.channels.find((c) => c.id === id); }
    channelByName(n) { n = String(n || '').replace(/^#/, '').trim().toLowerCase(); return this.data.channels.find((c) => c.name.toLowerCase() === n); }
    threadOf(id) { if (!this.data.threads[id]) this.data.threads[id] = []; return this.data.threads[id]; }

    seed() {
      for (const b of starterBots()) this.createBot(b, true);
      this.createChannel({ name: 'general', members: this.data.bots.map((b) => b.id), topic: 'Everyone, all bots' }, true);
      for (const b of this.data.bots) this.addMessage('dm:' + b.id, { author: b.id, text: `Hey! I'm ${b.name}, your ${b.title.toLowerCase()}. Give me something to work on.` }, true);
    }

    pubBot(b) {
      const l = this.live.get(b.id) || {};
      return { id: b.id, name: b.name, title: b.title, persona: b.persona, avatar: b.avatar, computer: b.computer || 'local', permissions: b.permissions, memory: b.memory, routines: (b.routines || []).map((r) => Object.assign({}, r, { label: describeWhen(r.schedule) })), lastActivity: b.lastActivity, state: l.state || 'idle', activity: l.activity || '' };
    }
    state() {
      return {
        settings: this.data.settings, bots: this.data.bots.map((b) => this.pubBot(b)), channels: this.data.channels, unread: this.data.unread,
        last: Object.fromEntries(Object.entries(this.data.threads).map(([k, v]) => { const m = v[v.length - 1]; return [k, m ? { text: clip(m.text, 80), ts: m.ts, author: m.author } : null]; })),
        host: this.o.hostInfo ? this.o.hostInfo() : {}, queue: this.data.queue,
      };
    }
    thread(id) { return this.threadOf(id); }

    setState(bot, state, activity) {
      this.live.set(bot.id, { state, activity: activity || '' });
      this.emit('bot', this.pubBot(bot));
      if (state === 'done') {
        clearTimeout(this.idleT.get(bot.id));
        this.idleT.set(bot.id, setTimeout(() => { const l = this.live.get(bot.id); if (l && l.state === 'done') this.setState(bot, 'idle', ''); }, 6000));
      }
    }

    addMessage(threadId, m, quiet) {
      const msg = Object.assign({ id: uid('m'), thread: threadId, ts: new Date().toISOString(), text: '', reactions: {} }, m);
      this.threadOf(threadId).push(msg);
      if (msg.author !== 'user') this.data.unread[threadId] = (this.data.unread[threadId] || 0) + 1;
      if (!quiet) this.emit('message', msg);
      this.save();
      return msg;
    }
    updateMessage(msg) { this.emit('message', msg); this.save(); }

    // ---------- public API ----------
    async call(method, a) {
      a = a || {};
      switch (method) {
        case 'state': return this.state();
        case 'thread': return this.thread(a.thread);
        case 'send': return this.send(a);
        case 'react': return this.react(a.thread, a.msg, a.emoji, 'user');
        case 'stop': return this.stop(a.bot);
        case 'stopAll': return this.stopAll();
        case 'approve': return this.resolveApproval(a.id, !!a.ok);
        case 'createBot': return this.pubBot(this.createBot(a));
        case 'updateBot': return this.updateBot(a.id, a.patch);
        case 'deleteBot': return this.deleteBot(a.id);
        case 'createChannel': return this.createChannel(a);
        case 'updateChannel': return this.updateChannel(a.id, a.patch);
        case 'deleteChannel': return this.deleteChannel(a.id);
        case 'markRead': this.data.unread[a.thread] = 0; this.save(); return true;
        case 'setSettings': Object.assign(this.data.settings, a); this.save(); this.emit('settings', this.data.settings); return this.data.settings;
        case 'forget': { const b = this.bot(a.bot); b.memory = (b.memory || []).filter((m) => m.id !== a.id); this.save(); this.emit('bot', this.pubBot(b)); return true; }
        case 'addMemory': { const b = this.bot(a.bot); (b.memory = b.memory || []).push({ id: uid('k'), text: a.text, ts: new Date().toISOString() }); this.save(); this.emit('bot', this.pubBot(b)); return true; }
        case 'routine': return this.routineOp(a);
        case 'clearThread': this.data.threads[a.thread] = []; this.save(); this.emit('thread', { thread: a.thread }); return true;
        case 'models': return Agent.listModels(this.settings.ollamaUrl);
        default:
          if (this.o.extraCall) return this.o.extraCall(method, a);
          throw new Error('Unknown call ' + method);
      }
    }

    createBot(cfg, quiet) {
      const b = {
        id: uid('b'), name: (cfg.name || 'New Bot').trim(), title: cfg.title || 'Teammate', persona: cfg.persona || '',
        avatar: cfg.avatar || (Av ? Av.random(cfg.name || Math.random()) : {}), memory: [], routines: [], computer: cfg.computer || 'local',
        permissions: Object.assign({ computer: true, browser: true, meetings: true, shell: false }, cfg.permissions || {}),
        createdAt: new Date().toISOString(), lastActivity: null,
      };
      this.data.bots.push(b);
      this.save();
      if (!quiet) {
        this.emit('bot', this.pubBot(b));
        this.addMessage('dm:' + b.id, { author: b.id, text: `Hi! I'm ${b.name}. What should I take off your plate?` });
      }
      return b;
    }
    updateBot(id, patch) {
      const b = this.bot(id); if (!b) throw new Error('No such bot');
      for (const k of ['name', 'title', 'persona', 'avatar', 'computer', 'permissions']) if (patch[k] !== undefined) b[k] = patch[k];
      this.save(); this.emit('bot', this.pubBot(b)); return this.pubBot(b);
    }
    deleteBot(id) {
      this.stop(id);
      this.data.bots = this.data.bots.filter((b) => b.id !== id);
      for (const c of this.data.channels) c.members = c.members.filter((m) => m !== id);
      delete this.data.threads['dm:' + id];
      this.save(); this.emit('state', this.state()); return true;
    }
    createChannel(c, quiet, byBot) {
      const name = String(c.name || 'channel').toLowerCase().replace(/^#/, '').replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'channel';
      let ch = this.channelByName(name);
      if (!ch) {
        ch = { id: uid('c'), name, topic: c.topic || '', members: (c.members || []).filter((m) => this.bot(m)), createdBy: byBot ? byBot.id : 'user', createdAt: new Date().toISOString() };
        this.data.channels.push(ch);
        this.addMessage('ch:' + ch.id, { author: 'system', kind: 'event', text: `${byBot ? byBot.name : this.settings.userName} created #${ch.name}` }, quiet);
      }
      this.save();
      if (!quiet) this.emit('state', this.state());
      return ch;
    }
    updateChannel(id, patch) { const c = this.channel(id); Object.assign(c, patch); this.save(); this.emit('state', this.state()); return c; }
    deleteChannel(id) { this.data.channels = this.data.channels.filter((c) => c.id !== id); delete this.data.threads['ch:' + id]; this.save(); this.emit('state', this.state()); return true; }

    react(threadId, msgId, emoji, who) {
      const m = this.threadOf(threadId).find((x) => x.id === msgId); if (!m) return false;
      m.reactions = m.reactions || {};
      const arr = m.reactions[emoji] = m.reactions[emoji] || [];
      const i = arr.indexOf(who);
      if (i >= 0 && who === 'user') arr.splice(i, 1); else if (i < 0) arr.push(who);
      if (!arr.length) delete m.reactions[emoji];
      this.updateMessage(m); return true;
    }

    // Figure out which bots a message is for.
    mentioned(text, members) {
      const t = ' ' + text + ' ';
      if (/@(here|everyone|channel|all)\b/i.test(t)) return members.slice();
      const hits = [];
      for (const b of this.data.bots.slice().sort((a, b2) => b2.name.length - a.name.length)) {
        const first = b.name.split(' ')[0];
        if (new RegExp('@' + esc(b.name) + '\\b', 'i').test(t) || new RegExp('@' + esc(first) + '\\b', 'i').test(t)) if (!hits.includes(b.id)) hits.push(b.id);
      }
      return hits;
    }

    send({ thread, text, voice }) {
      text = String(text || '').trim(); if (!text) return null;
      const msg = this.addMessage(thread, { author: 'user', text, voice: !!voice });
      this.data.unread[thread] = 0;
      this.route(thread, msg, 0);
      return msg;
    }

    route(thread, msg, depth, chain) {
      chain = chain || [];
      if (thread.startsWith('dm:')) {
        const b = this.bot(thread.slice(3));
        if (b && msg.author !== b.id) this.runBot(b.id, thread, msg, depth);
        return;
      }
      const ch = this.channel(thread.slice(3)); if (!ch) return;
      let targets = this.mentioned(msg.text, ch.members).filter((id) => id !== msg.author && !chain.includes(id));
      for (const id of targets) if (!ch.members.includes(id)) ch.members.push(id); // @mentioning pulls a bot in
      if (!targets.length && msg.author === 'user') targets = [ch.members.find((m) => this.bot(m))].filter(Boolean);
      for (const id of targets) this.runBot(id, thread, msg, depth, false, chain.concat(msg.author === 'user' ? [] : [msg.author]));
    }

    stop(botId) {
      const r = this.runs.get(botId); if (r) r.abort();
      this.waiting.delete(botId);
      for (const [id, ap] of this.approvals) if (ap.bot === botId) this.resolveApproval(id, false);
    }
    stopAll() { for (const id of [...this.runs.keys()]) this.stop(id); this.o.onStopAll && this.o.onStopAll(); return true; }

    // ---------- the agent run ----------
    buildMessages(bot, threadId) {
      const s = this.settings;
      const others = this.data.bots.filter((b) => b.id !== bot.id).map((b) => `@${b.name} (${b.title})`).join(', ') || 'none';
      let where;
      if (threadId.startsWith('dm:')) where = `a direct chat with ${s.userName}`;
      else {
        const ch = this.channel(threadId.slice(3));
        where = `the #${ch.name} channel (members: ${ch.members.map((m) => (this.bot(m) || {}).name).filter(Boolean).join(', ')}, plus ${s.userName})`;
      }
      const mem = (bot.memory || []).slice(-40).map((m) => '- ' + m.text).join('\n') || '- (nothing yet)';
      const channels = this.data.channels.map((c) => '#' + c.name).join(', ') || 'none';
      const host = this.o.hostPrompt ? this.o.hostPrompt(bot) : '';
      const sys = `You are ${bot.name}, an AI teammate in OpenBot. Your role: ${bot.title}.
${bot.persona}
You work for ${s.userName}. Other bots on the team: ${others}. Channels: ${channels}.
Right now you are in ${where}. Current time: ${new Date().toString().slice(0, 21)}.

How you work:
- Talk like a capable coworker in a chat app: short, warm, direct. No long essays. Use markdown sparingly.
- Actually do the work with your tools instead of explaining how. Keep going until the task is done, then say what you did in a sentence or two.
- To hand work to another bot, @mention them in a channel with post_message (they will see it and respond). Use message_bot for a quick private question.
- Save durable facts about ${s.userName}, their projects and preferences with remember.
- Before you send or share anything with other people, check it for sensitive info (credentials, financials, confidential material). If you find any, tell ${s.userName} what it is and ask how to proceed.
- If you're blocked (needs a login, a decision, missing info), say exactly what you need.
${host}
What you remember:
${mem}`;
      const msgs = [{ role: 'system', content: sys }];
      const hist = this.threadOf(threadId).filter((m) => m.kind !== 'event' && m.kind !== 'approval' && !m.streaming && (m.text || '').trim()).slice(-24);
      for (const m of hist) {
        if (m.author === 'user') msgs.push({ role: 'user', content: m.text });
        else if (m.author === bot.id) msgs.push({ role: 'assistant', content: m.text });
        else if (m.author === 'system') msgs.push({ role: 'user', content: `[system] ${m.text}` });
        else { const o = this.bot(m.author); msgs.push({ role: 'user', content: `[${o ? o.name : 'bot'}] ${m.text}` }); }
      }
      if (msgs.length === 1 || msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: '[system] Continue.' });
      return msgs;
    }

    engineTools(bot, threadId, reply) {
      const self = this;
      const tools = [
        { name: 'remember', risk: 'low', label: () => 'Saving a memory', description: 'Save a durable fact about the user, their work or preferences to your long-term memory.', parameters: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'] },
          run: (a) => { (bot.memory = bot.memory || []).push({ id: uid('k'), text: clip(a.fact, 400), ts: new Date().toISOString() }); self.save(); self.emit('bot', self.pubBot(bot)); return 'Saved.'; } },
        { name: 'post_message', risk: 'low', label: (a) => `Posting in #${String(a.channel || '').replace('#', '')}`, description: 'Post a message as yourself in a channel. @mention bots (e.g. @Copy Bot) to hand them work; they will respond there.', parameters: { type: 'object', properties: { channel: { type: 'string', description: 'channel name, e.g. general' }, text: { type: 'string' } }, required: ['channel', 'text'] },
          run: (a) => {
            const ch = self.channelByName(a.channel); if (!ch) return { error: `No channel #${a.channel}. Channels: ${self.data.channels.map((c) => c.name).join(', ')}` };
            if (!ch.members.includes(bot.id)) ch.members.push(bot.id);
            const m = self.addMessage('ch:' + ch.id, { author: bot.id, text: a.text });
            setTimeout(() => self.route('ch:' + ch.id, m, (reply._depth || 0) + 1, reply._chain || [bot.id]), 50);
            return `Posted in #${ch.name}.`;
          } },
        { name: 'create_channel', risk: 'low', label: (a) => `Creating #${a.name}`, description: 'Create a channel for a project and add bots to it.', parameters: { type: 'object', properties: { name: { type: 'string' }, members: { type: 'array', items: { type: 'string' }, description: 'bot names to add' }, topic: { type: 'string' } }, required: ['name'] },
          run: (a) => {
            const ids = [bot.id, ...((a.members || []).map((n) => (self.botByName(n) || {}).id).filter(Boolean))];
            const ch = self.createChannel({ name: a.name, members: [...new Set(ids)], topic: a.topic || '' }, false, bot);
            return `Channel #${ch.name} is ready with ${ch.members.map((m) => self.bot(m).name).join(', ')}.`;
          } },
        { name: 'message_bot', risk: 'low', label: (a) => `Asking ${a.bot}`, description: 'Privately ask another bot a quick question and get its answer back.', parameters: { type: 'object', properties: { bot: { type: 'string' }, text: { type: 'string' } }, required: ['bot', 'text'] },
          run: async (a) => {
            const o = self.botByName(a.bot); if (!o) return { error: 'No bot named ' + a.bot };
            if (o.id === bot.id) return { error: "That's you." };
            if ((reply._depth || 0) >= 2) return { error: 'Too many hops between bots; answer yourself.' };
            const t = 'dm:' + o.id;
            const m = self.addMessage(t, { author: bot.id, text: a.text });
            const r = await self.runBot(o.id, t, m, (reply._depth || 0) + 1, true);
            return r ? `${o.name}: ${r}` : `${o.name} didn't answer.`;
          } },
        { name: 'react', risk: 'low', label: () => 'Reacting', description: "Add an emoji reaction to the last message in this conversation (e.g. 👍, ❤️, 🎉, 👀, ✅).", parameters: { type: 'object', properties: { emoji: { type: 'string' } }, required: ['emoji'] },
          run: (a) => { const msgs = self.threadOf(threadId).filter((m) => m.author !== bot.id && m.kind !== 'event'); const last = msgs[msgs.length - 1]; if (!last) return 'Nothing to react to.'; self.react(threadId, last.id, String(a.emoji || '👍').replace(/^:|:$/g, '').slice(0, 24), bot.id); return 'Reacted.'; } },
        { name: 'show_chart', risk: 'low', label: () => 'Making a chart', description: 'Show a chart card in the chat. type is line or bar. labels are x-axis labels; series are named lists of numbers.', parameters: { type: 'object', properties: { title: { type: 'string' }, type: { type: 'string', enum: ['line', 'bar'] }, labels: { type: 'array', items: { type: 'string' } }, series: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } } } }, unit: { type: 'string' } }, required: ['title', 'labels', 'series'] },
          run: (a) => { (reply.cards = reply.cards || []).push({ kind: 'chart', title: a.title, type: a.type || 'line', labels: a.labels || [], series: (a.series || []).slice(0, 5), unit: a.unit || '' }); self.updateMessage(reply); return 'Chart shown to the user.'; } },
        { name: 'notify', risk: 'low', label: () => 'Sending a heads-up', description: 'Send the user a push notification (use for proactive updates, finished work, or reminders).', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
          run: (a) => { self.emit('notify', { bot: self.pubBot(bot), text: clip(a.text, 240), thread: threadId, ts: new Date().toISOString() }); return 'Notification sent.'; } },
        { name: 'create_routine', risk: 'low', label: () => 'Scheduling a routine', description: 'Schedule yourself to do something later or repeatedly. when: "daily 08:00", "weekdays 09:30", "every 30m", "in 20m", or an ISO date-time.', parameters: { type: 'object', properties: { task: { type: 'string', description: 'what to do when it runs' }, when: { type: 'string' } }, required: ['task', 'when'] },
          run: (a) => { const schedule = parseWhen(a.when); const r = { id: uid('r'), prompt: a.task, schedule, enabled: true, createdAt: new Date().toISOString(), lastRun: null, runs: [] }; (bot.routines = bot.routines || []).push(r); self.save(); self.emit('bot', self.pubBot(bot)); self.emit('routines', { bot: bot.id }); return `Routine created: ${describeWhen(schedule)} — ${a.task}`; } },
        { name: 'list_routines', risk: 'low', label: () => 'Checking routines', description: 'List your scheduled routines.', parameters: { type: 'object', properties: {} },
          run: () => (bot.routines || []).map((r) => `${r.id}: ${describeWhen(r.schedule)} — ${r.prompt}${r.enabled ? '' : ' (paused)'}`).join('\n') || 'No routines.' },
        { name: 'delete_routine', risk: 'low', label: () => 'Removing a routine', description: 'Delete one of your routines by id.', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
          run: (a) => { bot.routines = (bot.routines || []).filter((r) => r.id !== a.id); self.save(); self.emit('bot', self.pubBot(bot)); return 'Deleted.'; } },
      ];
      return tools;
    }

    allTools(bot, threadId, reply) {
      const host = (this.o.hostTools ? this.o.hostTools(bot, threadId) : []) || [];
      return this.engineTools(bot, threadId, reply).concat(host);
    }

    needsApproval(tool) {
      const mode = this.settings.approvalMode;
      if (tool.risk === 'danger') return mode !== 'auto' || tool.alwaysAsk;
      if (mode === 'ask') return tool.risk !== 'low';
      if (mode === 'smart') return tool.risk === 'send';
      return false;
    }

    askApproval(bot, threadId, tool, args) {
      const id = uid('a');
      const summary = tool.summary ? tool.summary(args) : `${tool.name} ${clip(JSON.stringify(args), 200)}`;
      const card = this.addMessage(threadId, { author: bot.id, kind: 'approval', text: summary, approval: { id, tool: tool.name, status: 'pending' } });
      this.setState(bot, 'waiting', 'Waiting for your OK');
      this.emit('notify', { bot: this.pubBot(bot), text: 'Needs your OK: ' + clip(summary, 120), thread: threadId, approval: id, ts: new Date().toISOString() });
      return new Promise((resolve) => {
        const t = setTimeout(() => this.resolveApproval(id, false), 15 * 60e3);
        this.approvals.set(id, { bot: bot.id, resolve, card, t });
      });
    }
    resolveApproval(id, ok) {
      const ap = this.approvals.get(id); if (!ap) return false;
      this.approvals.delete(id); clearTimeout(ap.t);
      ap.card.approval.status = ok ? 'approved' : 'denied'; this.updateMessage(ap.card);
      const b = this.bot(ap.bot); if (b && this.runs.has(b.id)) this.setState(b, 'working', ok ? 'Approved' : '');
      ap.resolve(ok); return true;
    }

    async execTool(bot, threadId, reply, tools, name, args, signal) {
      const tool = tools.find((t) => t.name === name);
      if (!tool) throw new Error('Unknown tool ' + name);
      if (tool.risk === 'send' && this.settings.autoReview && !args.user_confirmed) {
        const content = [args.text, args.message, args.body, args.content, args.command].filter(Boolean).join('\n') + (tool.reviewContent ? '\n' + (await tool.reviewContent(args)) : '');
        const hits = autoReview(content);
        if (hits.length) return { blocked_by_auto_review: true, found: hits, instruction: `Do not send yet. Tell ${this.settings.userName} you spotted ${hits.join(' and ')} and ask whether to send it anyway or without that part. If they say send anyway, call again with user_confirmed: true.` };
      }
      if (this.needsApproval(tool)) {
        const ok = await this.askApproval(bot, threadId, tool, args);
        if (!ok) return { denied: true, message: `${this.settings.userName} did not approve this action. Don't retry it; ask what they'd like instead.` };
      }
      if (signal && signal.aborted) throw new Error('Stopped');
      return await tool.run(args, { bot, threadId, reply, signal, engine: this });
    }

    async runBot(botId, threadId, trigger, depth, returnText, chain) {
      chain = (chain || []).concat([botId]);
      const bot = this.bot(botId); if (!bot) return null;
      if (this.runs.has(botId)) {
        // already busy: queue it and pick it up afterwards
        const q = this.waiting.get(botId) || []; q.push({ threadId, trigger, depth }); this.waiting.set(botId, q);
        return null;
      }
      const ac = new AbortController();
      this.runs.set(botId, ac);
      if (this.o.beforeRun) { try { await this.o.beforeRun(bot); } catch (e) { } }
      const reply = this.addMessage(threadId, { author: bot.id, text: '', streaming: true, tools: [] });
      reply._depth = depth || 0; reply._chain = chain;
      this.setState(bot, 'thinking', 'Thinking…');
      const tools = this.allTools(bot, threadId, reply);
      let committed = '', live = '';
      const s = this.settings;
      const prov = this.o.provider ? this.o.provider(bot) : {};
      let result = null;
      try {
        const res = await Agent.runAgent({
          ollamaUrl: prov.ollamaUrl || s.ollamaUrl, model: prov.model || s.model, chatStream: prov.chatStream, forceTextTools: prov.textTools,
          options: prov.options, maxSteps: s.maxSteps || 16, signal: ac.signal,
          messages: this.buildMessages(bot, threadId),
          tools: tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })),
          execTool: (name, args, ctx) => this.execTool(bot, threadId, reply, tools, name, args, ac.signal),
          onEvent: (e) => {
            if (e.type === 'llm_start') { live = ''; this.setState(bot, 'thinking', e.step ? 'Thinking about the next step…' : 'Thinking…'); }
            else if (e.type === 'thinking') { if ((this.live.get(bot.id) || {}).state !== 'thinking') this.setState(bot, 'thinking', 'Thinking…'); }
            else if (e.type === 'token') {
              live += e.text;
              if (/^\s*<tool/.test(live) || /^\s*\{\s*"name"/.test(live)) return;
              reply.text = (committed + live).replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/<tool>[\s\S]*$/, '');
              this.emit('token', { thread: threadId, id: reply.id, text: reply.text });
            } else if (e.type === 'interim') { committed += e.text + '\n\n'; live = ''; reply.text = committed; this.updateMessage(reply); }
            else if (e.type === 'tool_start') {
              const t = tools.find((x) => x.name === e.name);
              const label = t && t.label ? t.label(e.args || {}) : e.name;
              this.setState(bot, 'working', label);
              reply.tools.push({ name: e.name, label, args: e.args, status: 'running' });
              this.updateMessage(reply);
            } else if (e.type === 'tool_end') {
              const t = reply.tools[reply.tools.length - 1];
              if (t) { t.status = /"(error|denied|blocked_by_auto_review)"/.test(e.result) ? 'failed' : 'done'; t.result = clip(e.result, 600); }
              if (/blocked_by_auto_review/.test(e.result)) t.status = 'flagged';
              this.updateMessage(reply);
            }
          },
        });
        reply.text = (committed + res.text).trim() || (reply.tools.length ? 'Done.' : '…');
        result = res.text;
        this.setState(bot, 'done', '');
      } catch (e) {
        const stopped = ac.signal.aborted || /Stopped|abort/i.test(e.message);
        reply.text = (committed + live).trim() + (stopped ? '\n\n_Stopped._' : `\n\n⚠️ ${/fetch|ECONNREFUSED|Failed to fetch|NetworkError/i.test(e.message) ? "I can't reach my model. Is Ollama running?" : clip(e.message, 300)}`);
        reply.text = reply.text.trim();
        reply.error = !stopped;
        this.setState(bot, stopped ? 'idle' : 'blocked', stopped ? '' : 'Something went wrong');
      } finally {
        reply.streaming = false;
        this.runs.delete(botId);
        bot.lastActivity = new Date().toISOString();
        this.updateMessage(reply);
        this.o.onRunEnd && this.o.onRunEnd(bot);
      }
      // hand-offs: bots @mentioned in a channel reply get to respond
      if (threadId.startsWith('ch:') && !reply.error && (depth || 0) < 3) {
        const ch = this.channel(threadId.slice(3));
        if (ch) for (const id of this.mentioned(reply.text, ch.members).filter((x) => !chain.includes(x))) { if (!ch.members.includes(id)) ch.members.push(id); this.runBot(id, threadId, reply, (depth || 0) + 1, false, chain); }
      }
      const q = this.waiting.get(botId);
      if (q && q.length) { const n = q.shift(); setTimeout(() => this.runBot(botId, n.threadId, n.trigger, n.depth), 200); }
      return returnText ? result : reply;
    }

    // ---------- routines ----------
    routineOp(a) {
      const b = this.bot(a.bot); if (!b) throw new Error('No bot');
      if (a.op === 'add') { const r = { id: uid('r'), prompt: a.prompt, schedule: parseWhen(a.when), enabled: true, createdAt: new Date().toISOString(), lastRun: null, runs: [] }; (b.routines = b.routines || []).push(r); }
      if (a.op === 'delete') b.routines = (b.routines || []).filter((r) => r.id !== a.id);
      if (a.op === 'toggle') { const r = b.routines.find((x) => x.id === a.id); if (r) r.enabled = !r.enabled; }
      if (a.op === 'run') { const r = b.routines.find((x) => x.id === a.id); if (r) this.fireRoutine(b, r); }
      this.save(); this.emit('bot', this.pubBot(b)); return this.pubBot(b);
    }
    async fireRoutine(b, r) {
      r.lastRun = new Date().toISOString();
      if (r.schedule.type === 'once') r.enabled = false;
      this.save();
      const t = 'dm:' + b.id;
      const trig = this.addMessage(t, { author: 'system', routine: true, text: `⏰ Routine time: ${r.prompt}. Do it now, then report briefly.` });
      const reply = await this.runBot(b.id, t, trig, 0);
      r.runs = (r.runs || []).slice(-19).concat([{ at: r.lastRun, ok: !!(reply && !reply.error) }]);
      if (reply && reply.text) this.emit('notify', { bot: this.pubBot(b), text: clip(reply.text, 200), thread: t, ts: new Date().toISOString() });
      this.save();
    }
    checkRoutines() {
      const now = new Date();
      for (const b of this.data.bots) for (const r of b.routines || []) if (isDue(r, now)) this.fireRoutine(b, r);
    }

    destroy() { clearInterval(this.timer); this.flush(); }
  }

  const api = { Engine, parseWhen, describeWhen, autoReview, uid, starterBots, DEFAULT_SETTINGS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OBEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
