// OpenBot extension service worker: connects to the desktop hub and runs browser + Meet tools for the bots.
const HUB = 'ws://127.0.0.1:47821/ext';
let ws = null, lastTab = null, meetTab = null;

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => { });
chrome.alarms.create('ob-keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => connect());
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);

function connect() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  try { ws = new WebSocket(HUB); } catch (e) { return; }
  ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', role: 'ext', version: chrome.runtime.getManifest().version })); setBadge(true); };
  ws.onclose = () => { ws = null; setBadge(false); };
  ws.onerror = () => { };
  ws.onmessage = async (e) => {
    let j; try { j = JSON.parse(e.data); } catch (x) { return; }
    if (j.type === 'tool') {
      let out;
      try { out = { type: 'result', id: j.id, result: await runTool(j.tool, j.args || {}) }; }
      catch (err) { out = { type: 'result', id: j.id, error: err.message || String(err) }; }
      if (out.result && typeof out.result === 'object' && out.result.error) out = { type: 'result', id: j.id, error: out.result.error };
      ws && ws.readyState === 1 && ws.send(JSON.stringify(out));
    }
  };
}
connect();
const setBadge = (on) => { chrome.action.setBadgeText({ text: on ? '' : '!' }).catch(() => { }); chrome.action.setBadgeBackgroundColor({ color: '#E5383B' }).catch(() => { }); };

async function activeTab() {
  if (lastTab) { try { const t = await chrome.tabs.get(lastTab); if (t) return t; } catch (e) { } }
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) throw new Error('No Chrome tab is open.');
  return t;
}
const waitLoad = (tabId) => new Promise((resolve) => {
  const done = () => { chrome.tabs.onUpdated.removeListener(l); clearTimeout(t); setTimeout(resolve, 400); };
  const l = (id, info) => { if (id === tabId && info.status === 'complete') done(); };
  chrome.tabs.onUpdated.addListener(l);
  const t = setTimeout(done, 20000);
});
async function inPage(tabId, cmd, args) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['ui/avatars.js', 'page.js'] });
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: (c, a) => window.__ob.run(c, a), args: [cmd, args] });
  return r && r.result;
}
const restricted = (url) => /^(chrome|edge|about|chrome-extension|devtools):/.test(url || '') || /chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(url || '');

async function runTool(tool, a) {
  switch (tool) {
    case 'open': {
      let url = String(a.url || ''); if (!/^https?:\/\//.test(url)) url = 'https://' + url;
      let tab;
      if (a.same_tab) { tab = await activeTab(); await chrome.tabs.update(tab.id, { url }); }
      else tab = await chrome.tabs.create({ url, active: true });
      lastTab = tab.id; await waitLoad(tab.id);
      const t = await chrome.tabs.get(tab.id);
      return `Opened "${t.title}" (${t.url}). Use browser_read to see it.`;
    }
    case 'read': case 'click': case 'type': case 'scroll': {
      const tab = await activeTab();
      if (restricted(tab.url)) return { error: `Chrome doesn't let extensions use ${tab.url}. Open a normal website.` };
      lastTab = tab.id;
      const r = await inPage(tab.id, tool, a);
      if (tool === 'click' || tool === 'type') { await new Promise((x) => setTimeout(x, 700)); }
      return r;
    }
    case 'tabs': { const ts = await chrome.tabs.query({}); return ts.map((t) => `${t.id}${t.active ? ' (active)' : ''}: ${t.title} — ${t.url}`).join('\n'); }
    case 'switch': { const t = await chrome.tabs.update(a.tab, { active: true }); lastTab = t.id; await chrome.windows.update(t.windowId, { focused: true }); return 'Switched to ' + t.title; }
    case 'back': { const t = await activeTab(); await chrome.tabs.goBack(t.id); await waitLoad(t.id); return 'Went back.'; }
    case 'meet_join': {
      if (!/^https:\/\/meet\.google\.com\//.test(a.url)) return { error: 'That is not a meet.google.com link.' };
      const bot = { id: a.bot.id, name: a.bot.name, avatar: a.bot.avatar };
      const tab = await chrome.tabs.create({ url: a.url.split('#')[0] + '#ob=' + encodeURIComponent(JSON.stringify(bot)), active: true });
      meetTab = tab.id; await waitLoad(tab.id); await new Promise((r) => setTimeout(r, 2500));
      return meetMsg('join', a, 330000);
    }
    case 'meet_chat': return meetMsg('chat', a);
    case 'meet_notes': return meetMsg('notes', a);
    case 'meet_leave': return meetMsg('leave', a);
    default: return { error: 'Unknown tool ' + tool };
  }
}
async function meetMsg(cmd, args, timeout) {
  if (!meetTab) { const [t] = await chrome.tabs.query({ url: 'https://meet.google.com/*' }); if (t) meetTab = t.id; }
  if (!meetTab) return { error: "You're not in a meeting. Use join_meeting first." };
  const r = await Promise.race([
    chrome.tabs.sendMessage(meetTab, { to: 'meet', cmd, args }),
    new Promise((res) => setTimeout(() => res({ error: 'Meet tab did not answer' }), timeout || 30000)),
  ]);
  return r && r.error ? { error: r.error } : r && r.result;
}

// meeting events -> hub
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.from === 'meet') { ws && ws.readyState === 1 && ws.send(JSON.stringify(Object.assign({ type: 'meet' }, m))); return; }
  if (m.from === 'panel' && m.tool) { runTool(m.tool, m.args || {}).then((r) => reply({ result: r }), (e) => reply({ error: e.message })); return true; }
  if (m.from === 'panel' && m.q === 'hub') { reply({ connected: !!(ws && ws.readyState === 1) }); }
});
