// Injected into pages: numbered elements, the bot's ghost cursor, click/type/scroll.
(function () {
  if (window.__ob) return;
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.right > 0 && r.top < innerHeight * 3; };
  const label = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.title || el.alt || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  let els = [];
  let host = null, cur = null;
  function cursor(bot) {
    if (!host) {
      host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
      const sh = host.attachShadow({ mode: 'open' });
      sh.innerHTML = `<style>${window.OBAvatars ? OBAvatars.css : ''}.c{position:fixed;transition:left .55s cubic-bezier(.4,0,.2,1),top .55s cubic-bezier(.4,0,.2,1),opacity .4s;filter:drop-shadow(0 3px 6px rgba(0,0,0,.3))}.r{position:fixed;width:14px;height:14px;margin:-7px;border-radius:50%;border:3px solid;animation:r .5s ease-out forwards}@keyframes r{to{transform:scale(3.2);opacity:0}}</style><div class="c"></div>`;
      document.documentElement.appendChild(host);
      cur = sh.querySelector('.c'); cur.style.left = innerWidth / 2 + 'px'; cur.style.top = innerHeight / 2 + 'px';
    }
    if (bot && window.OBAvatars && cur.dataset.bot !== bot.id) { cur.innerHTML = OBAvatars.ghostCursorHtml(bot.avatar, 26); cur.dataset.bot = bot.id; cur.dataset.color = bot.avatar.color; }
    cur.style.opacity = 1;
    clearTimeout(cur._t); cur._t = setTimeout(() => { cur.style.opacity = 0; }, 6000);
    return cur;
  }
  async function glide(bot, el) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 80));
    const r = el.getBoundingClientRect(); const c = cursor(bot);
    c.style.left = r.left + Math.min(r.width / 2, 40) + 'px'; c.style.top = r.top + r.height / 2 + 'px';
    await new Promise((x) => setTimeout(x, 600));
    const rp = document.createElement('div'); rp.className = 'r'; rp.style.left = c.style.left; rp.style.top = c.style.top; rp.style.borderColor = c.dataset.color || '#1185FE';
    host.shadowRoot.appendChild(rp); setTimeout(() => rp.remove(), 520);
  }
  function read(a) {
    els = [...document.querySelectorAll('a[href],button,input,textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=option],[contenteditable=true],summary')].filter(vis).slice(0, 180);
    const lines = els.map((e, i) => {
      const tag = e.tagName.toLowerCase(); const type = e.getAttribute('role') || (tag === 'input' ? 'input:' + (e.type || 'text') : tag);
      return `[${i + 1}] ${type} "${label(e)}"${e.value && tag !== 'button' ? ` value="${String(e.value).slice(0, 40)}"` : ''}${e.disabled ? ' (disabled)' : ''}`;
    });
    const main = document.querySelector('main,article,[role=main]') || document.body;
    const text = (main.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    return `${document.title}\n${location.href}\n\n--- text ---\n${text.slice(0, a && a.full_text ? 30000 : 5000)}${text.length > 5000 && !(a && a.full_text) ? '\n… (use full_text for more)' : ''}\n\n--- elements ---\n${lines.join('\n')}`;
  }
  const setVal = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, 'value'); d && d.set ? d.set.call(el, v) : (el.value = v);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  window.__ob = {
    async run(cmd, a) {
      if (cmd === 'read') return read(a);
      if (cmd === 'scroll') { const d = a.direction; if (d === 'top') scrollTo(0, 0); else if (d === 'bottom') scrollTo(0, document.body.scrollHeight); else scrollBy(0, (d === 'up' ? -1 : 1) * innerHeight * 0.8); return 'Scrolled ' + d; }
      const el = els[(a.element || 0) - 1];
      if (!el || !el.isConnected) return { error: 'Element not found. Call browser_read again to refresh the numbers.' };
      await glide(a.bot, el);
      if (cmd === 'click') { el.focus && el.focus(); el.click(); return `Clicked "${label(el)}"`; }
      if (cmd === 'type') {
        el.focus();
        if (el.isContentEditable) { document.execCommand('selectAll'); document.execCommand('insertText', false, a.text); }
        else setVal(el, a.text);
        if (a.submit) {
          const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true };
          el.dispatchEvent(new KeyboardEvent('keydown', o)); el.dispatchEvent(new KeyboardEvent('keypress', o)); el.dispatchEvent(new KeyboardEvent('keyup', o));
          if (el.form && !a.noFormSubmit) { try { el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); } catch (e) { } }
        }
        return `Typed into "${label(el)}"${a.submit ? ' and submitted' : ''}`;
      }
      return { error: 'unknown ' + cmd };
    },
  };
})();
