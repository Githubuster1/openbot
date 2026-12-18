/* OpenBot agent core — a tool-using loop on a local Ollama model.
   Used by both the desktop hub (Node/Electron) and the Chrome extension (standalone mode). */
(function (root) {
  const TOOLS_UNSUPPORTED = new Set();

  function stripThink(t) {
    return (t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, '').trim();
  }

  // Some local models write tool calls as text instead of native tool_calls. Catch the common shapes.
  function parseTextToolCalls(text, toolNames) {
    const calls = [];
    const pats = [/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, /<tool>\s*([\s\S]*?)\s*<\/tool>/g, /```(?:json|tool)?\s*(\{[\s\S]*?\})\s*```/g];
    for (const re of pats) {
      let m;
      while ((m = re.exec(text))) {
        try {
          const o = JSON.parse(m[1]);
          const name = o.name || o.tool || o.function;
          const args = o.arguments || o.args || o.parameters || {};
          if (name && toolNames.has(name)) calls.push({ function: { name, arguments: typeof args === 'string' ? JSON.parse(args) : args }, _raw: m[0] });
        } catch (e) { /* not a tool call */ }
      }
      if (calls.length) break;
    }
    if (!calls.length) {
      const t = text.trim();
      if (t.startsWith('{') && t.endsWith('}')) {
        try {
          const o = JSON.parse(t);
          const name = o.name || o.tool;
          if (name && toolNames.has(name)) calls.push({ function: { name, arguments: o.arguments || o.args || o.parameters || {} }, _raw: t });
        } catch (e) { }
      }
    }
    return calls;
  }

  function textProtocolPrompt(tools) {
    const lines = tools.map((t) => `- ${t.name}(${Object.keys((t.parameters && t.parameters.properties) || {}).join(', ')}): ${t.description}`);
    return `\n\n## Tools\nYou can use these tools:\n${lines.join('\n')}\n\nTo use a tool, reply with ONLY this and nothing else:\n<tool>{"name": "tool_name", "arguments": {"arg": "value"}}</tool>\nYou will get the result back, then continue. When you are finished, reply normally with no <tool> tag.`;
  }

  async function streamChat({ ollamaUrl, body, signal, onChunk }) {
    const res = await fetch(ollamaUrl.replace(/\/$/, '') + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err = new Error(`Ollama ${res.status}: ${txt.slice(0, 300)}`); err.status = res.status; err.body = txt; throw err;
    }
    const msg = { role: 'assistant', content: '', thinking: '', tool_calls: [] };
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let j; try { j = JSON.parse(line); } catch (e) { continue; }
        if (j.error) throw new Error('Ollama: ' + j.error);
        const m = j.message || {};
        if (m.thinking) { msg.thinking += m.thinking; onChunk && onChunk({ type: 'thinking', text: m.thinking }); }
        if (m.content) { msg.content += m.content; onChunk && onChunk({ type: 'token', text: m.content }); }
        if (m.tool_calls && m.tool_calls.length) msg.tool_calls.push(...m.tool_calls);
      }
    }
    if (buf.trim()) {
      try { const j = JSON.parse(buf); const m = j.message || {}; if (m.content) msg.content += m.content; if (m.tool_calls) msg.tool_calls.push(...m.tool_calls); } catch (e) { }
    }
    return msg;
  }

  /**
   * runAgent: loops model -> tools -> model until the model answers without tools.
   * tools: [{name, description, parameters}]  execTool: async (name, args) => string|object
   * onEvent: ({type:'thinking'|'token'|'tool_start'|'tool_end'|'mode', ...})
   */
  async function runAgent(opts) {
    const { ollamaUrl = 'http://127.0.0.1:11434', model, tools = [], execTool, onEvent = () => { }, signal, maxSteps = 14, options } = opts;
    const messages = opts.messages.slice();
    const toolNames = new Set(tools.map((t) => t.name));
    let textMode = TOOLS_UNSUPPORTED.has(model) || opts.forceTextTools;
    const added = [];
    let finalText = '';

    const sysIdx = messages.findIndex((m) => m.role === 'system');
    const baseSystem = sysIdx >= 0 ? messages[sysIdx].content : '';
    const applyMode = () => {
      if (sysIdx >= 0) messages[sysIdx] = { role: 'system', content: baseSystem + (textMode && tools.length ? textProtocolPrompt(tools) : '') };
    };
    applyMode();

    for (let step = 0; step < maxSteps; step++) {
      if (signal && signal.aborted) throw new Error('Stopped');
      const body = { model, messages, stream: true };
      if (options) body.options = options;
      if (!textMode && tools.length) body.tools = tools.map((t) => ({ type: 'function', function: t }));
      let msg;
      try {
        onEvent({ type: 'llm_start', step });
        msg = opts.chatStream
          ? await opts.chatStream({ messages: body.messages, tools: body.tools, signal, onChunk: (c) => onEvent(c) })
          : await streamChat({ ollamaUrl, body, signal, onChunk: (c) => onEvent(c) });
      } catch (e) {
        if (!textMode && /does not support tools|tools? (are|is) not supported/i.test(e.body || e.message || '')) {
          TOOLS_UNSUPPORTED.add(model); textMode = true; applyMode();
          onEvent({ type: 'mode', mode: 'text-tools' });
          step--; continue;
        }
        throw e;
      }
      let calls = msg.tool_calls || [];
      let content = stripThink(msg.content);
      if (!calls.length && tools.length) {
        const parsed = parseTextToolCalls(content, toolNames);
        if (parsed.length) { calls = parsed; for (const c of parsed) content = content.replace(c._raw, '').trim(); }
      }
      if (!calls.length) {
        finalText = content;
        const a = { role: 'assistant', content };
        messages.push(a); added.push(a);
        onEvent({ type: 'final', text: content });
        return { text: content, added };
      }
      const asst = textMode
        ? { role: 'assistant', content: msg.content }
        : { role: 'assistant', content, tool_calls: calls.map((c) => ({ function: { name: c.function.name, arguments: c.function.arguments } })) };
      messages.push(asst); added.push(asst);
      if (content) onEvent({ type: 'interim', text: content });
      for (const c of calls) {
        const name = c.function.name;
        let args = c.function.arguments || {};
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch (e) { args = {}; } }
        onEvent({ type: 'tool_start', name, args });
        let result;
        try {
          if (!toolNames.has(name)) throw new Error(`Unknown tool "${name}"`);
          result = await execTool(name, args, { signal });
        } catch (e) {
          if (signal && signal.aborted) throw new Error('Stopped');
          result = { error: e.message || String(e) };
        }
        const text = typeof result === 'string' ? result : JSON.stringify(result);
        onEvent({ type: 'tool_end', name, args, result: text });
        const tm = textMode
          ? { role: 'user', content: `[tool result for ${name}]\n${text.slice(0, 12000)}` }
          : { role: 'tool', content: text.slice(0, 12000), tool_name: name };
        messages.push(tm); added.push(tm);
      }
    }
    finalText = 'I hit my step limit for this task. Tell me to keep going if you want me to continue.';
    const a = { role: 'assistant', content: finalText };
    added.push(a);
    onEvent({ type: 'final', text: finalText });
    return { text: finalText, added };
  }

  async function simpleChat({ ollamaUrl = 'http://127.0.0.1:11434', model, messages, signal, options, chatStream }) {
    if (chatStream) { const m = await chatStream({ messages, signal, onChunk: null }); return stripThink(m.content); }
    const res = await fetch(ollamaUrl.replace(/\/$/, '') + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ model, messages, stream: false, options }),
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json();
    return stripThink((j.message && j.message.content) || '');
  }

  async function listModels(ollamaUrl = 'http://127.0.0.1:11434') {
    const res = await fetch(ollamaUrl.replace(/\/$/, '') + '/api/tags');
    if (!res.ok) throw new Error('Ollama not reachable');
    const j = await res.json();
    return (j.models || []).map((m) => m.name);
  }

  const api = { runAgent, simpleChat, listModels, parseTextToolCalls, stripThink };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OBAgent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
