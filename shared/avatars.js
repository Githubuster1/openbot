/* OpenBot avatars — flat colour blobs with white capsule eyes (Grok Bot style).
   Six states: idle, thinking, working, waiting, blocked, done.
   Works in browser pages, Electron renderers and Chrome extension pages. */
(function (root) {
  const COLORS = ['#111111', '#00BBA7', '#925CFF', '#1185FE', '#FF6600', '#FF9500', '#FF3399', '#7A7A7A', '#96683F', '#16B364', '#F04438', '#E5B300'];
  const SHAPES = ['circle', 'ellipse', 'squircle', 'tilted', 'triangle', 'cloud', 'can', 'drop', 'heart'];
  const EYES = ['pills', 'slant', 'ovals', 'dots', 'mismatch', 'tiny'];
  const STATES = ['idle', 'thinking', 'working', 'waiting', 'blocked', 'done'];

  function hash(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  }
  const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];
  const rng = (rnd, a, b) => Math.round(a + rnd() * (b - a));

  function random(seed) {
    const rnd = hash(String(seed == null ? Math.random() : seed));
    return { color: pick(rnd, COLORS), shape: pick(rnd, SHAPES), eyes: pick(rnd, EYES), tilt: rng(rnd, -10, 10), lookX: rng(rnd, -9, 9), lookY: rng(rnd, -8, 4), eyeTilt: rng(rnd, -22, 22) };
  }

  function normalize(cfg) {
    const d = random('default');
    cfg = Object.assign({}, d, cfg || {});
    if (!SHAPES.includes(cfg.shape)) cfg.shape = d.shape;
    if (!EYES.includes(cfg.eyes)) cfg.eyes = d.eyes;
    return cfg;
  }

  function shade(hex, amt) {
    let c = String(hex).replace('#', '');
    if (c.length === 3) c = c.split('').map((x) => x + x).join('');
    const n = parseInt(c, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
    return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  // Each shape: svg markup + where the face sits.
  function shape(kind, fill) {
    switch (kind) {
      case 'ellipse': return { svg: `<ellipse cx="50" cy="54" rx="44" ry="37" fill="${fill}" transform="rotate(8 50 54)"/>`, fx: 50, fy: 46 };
      case 'squircle': return { svg: `<path d="M50 12C80 12 89 18 89 50S80 89 50 89 11 82 11 50 20 12 50 12z" fill="${fill}" transform="rotate(-8 50 50)"/>`, fx: 50, fy: 52 };
      case 'tilted': return { svg: `<path d="M50 16C74 16 82 22 82 50S74 84 50 84 18 76 18 50 26 16 50 16z" fill="${fill}" transform="rotate(-36 50 50)"/>`, fx: 46, fy: 54 };
      case 'triangle': return { svg: `<path d="M50 10c6 0 10 5 14 11l25 43c8 15 2 26-39 26S3 79 11 64l25-43c4-6 8-11 14-11z" fill="${fill}"/>`, fx: 50, fy: 56 };
      case 'cloud': return { svg: `<g fill="${fill}"><circle cx="30" cy="62" r="21"/><circle cx="50" cy="40" r="22"/><circle cx="72" cy="50" r="20"/><circle cx="68" cy="72" r="19"/><circle cx="46" cy="74" r="20"/><circle cx="50" cy="58" r="22"/></g>`, fx: 50, fy: 56 };
      case 'can': return { svg: `<path d="M24 26c0-14 52-14 52 0v48c0 14-52 14-52 0z" fill="${fill}" transform="rotate(22 50 50)"/>`, fx: 46, fy: 52 };
      case 'drop': return { svg: `<path d="M50 9c10 20 34 32 34 55 0 17-15 28-34 28S16 81 16 64c0-23 24-35 34-55z" fill="${fill}" transform="rotate(-24 50 54)"/>`, fx: 50, fy: 60 };
      case 'heart': return { svg: `<path d="M50 88C30 74 10 60 10 38c0-14 10-24 22-24 8 0 14 4 18 10 4-6 10-10 18-10 12 0 22 10 22 24 0 22-20 36-40 50z" fill="${fill}" transform="rotate(-12 50 50)"/>`, fx: 52, fy: 44 };
      default: return { svg: `<circle cx="50" cy="50" r="42" fill="${fill}"/>`, fx: 50, fy: 50 };
    }
  }

  // Eyes are drawn around (0,0); the group gets translated onto the face.
  function eyes(kind, tilt) {
    const W = '#fff';
    const cap = (x, y, len, w, rot) => `<line x1="${x}" y1="${y - len / 2}" x2="${x}" y2="${y + len / 2}" stroke="${W}" stroke-width="${w}" stroke-linecap="round" transform="rotate(${rot} ${x} ${y})"/>`;
    switch (kind) {
      case 'slant': return cap(-10, 0, 15, 7.5, -25 + tilt * 0.3) + cap(10, 0, 15, 7.5, -25 + tilt * 0.3);
      case 'ovals': return `<ellipse cx="-10" cy="0" rx="5.8" ry="8" fill="${W}" transform="rotate(${tilt * 0.4} -10 0)"/><ellipse cx="10" cy="0" rx="5.8" ry="8" fill="${W}" transform="rotate(${tilt * 0.4} 10 0)"/>`;
      case 'dots': return `<ellipse cx="-11" cy="1" rx="6" ry="8" fill="${W}"/><circle cx="10" cy="0" r="8.5" fill="${W}"/>`;
      case 'mismatch': return cap(-9, 2, 15, 7.5, -30) + `<path d="M5 -8q8 3 10 15" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round"/>`;
      case 'tiny': return cap(-7, 1, 7, 6.5, -35 + tilt * 0.3) + cap(7, -2, 7, 6.5, -35 + tilt * 0.3);
      default: return cap(-9, 0, 12, 8, 8 + tilt * 0.3) + cap(9, 0, 12, 8, 8 + tilt * 0.3);
    }
  }

  function svg(cfg, opts) {
    cfg = normalize(cfg);
    opts = opts || {};
    const size = opts.size || 48;
    const s = opts.tile ? { svg: `<defs><linearGradient id="g${cfg.color.slice(1)}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(cfg.color, 0.32)}"/><stop offset="1" stop-color="${cfg.color}"/></linearGradient></defs><rect x="4" y="4" width="92" height="92" rx="26" fill="url(#g${cfg.color.slice(1)})"/>`, fx: 50, fy: 52 } : shape(cfg.shape, cfg.color);
    if (opts.tile) cfg = Object.assign({}, cfg, { tilt: 0, lookX: Math.max(-6, Math.min(6, cfg.lookX || 0)), lookY: 0 });
    const ex = s.fx + (cfg.lookX || 0), ey = s.fy + (cfg.lookY || 0);
    const ring = cfg.color.toLowerCase() === '#111111' ? ' bl-darkbody' : '';
    return `<svg class="bl-svg${ring}" viewBox="0 0 100 100" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g class="bl-body"><g transform="rotate(${cfg.tilt || 0} 50 50)">
    ${s.svg}
    <g transform="translate(${ex} ${ey}) scale(${opts.tile ? 1.55 : 1})"><g class="bl-face">
      <g class="bl-eyes">${eyes(cfg.eyes, cfg.eyeTilt || 0)}</g>
      ${opts.static ? '' : `<g class="bl-eyes-happy"><path d="M-15 3q6-9 12 0M3 3q6-9 12 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></g>
      <g class="bl-eyes-flat"><path d="M-15 0h11M4 0h11" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/></g>`}
    </g></g>
  </g></g>
  ${opts.static ? '' : `<g class="bl-fx bl-fx-thinking"><g class="bl-dots"><rect x="66" y="0" width="32" height="15" rx="7.5" fill="#fff" stroke="#e4e4e7" stroke-width="1.5"/><circle cx="74" cy="7.5" r="2.4" fill="#71717a"/><circle cx="82" cy="7.5" r="2.4" fill="#71717a"/><circle cx="90" cy="7.5" r="2.4" fill="#71717a"/></g></g>
  <g class="bl-fx bl-fx-working"><circle cx="86" cy="14" r="13" fill="#18181b"/><g class="bl-spin"><path d="M86 6a8 8 0 1 1-8 8" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></g></g>
  <g class="bl-fx bl-fx-waiting"><circle cx="86" cy="14" r="13" fill="#F5A524"/><g class="bl-clock"><path d="M86 14V7.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g><path d="M86 14h5" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>
  <g class="bl-fx bl-fx-blocked"><circle cx="86" cy="14" r="13" fill="#F04438"/><rect x="84.2" y="6" width="3.6" height="10" rx="1.8" fill="#fff"/><circle cx="86" cy="20.5" r="2.1" fill="#fff"/></g>
  <g class="bl-fx bl-fx-done"><circle cx="86" cy="14" r="13" fill="#16B364" class="bl-pop"/><path d="M80.5 14.5l3.8 3.8 7.4-7.6" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>`}
</svg>`;
  }

  const css = `
.bl-avatar{display:inline-block;position:relative;line-height:0}
.bl-avatar svg{overflow:visible}
.bl-avatar .bl-body,.bl-avatar .bl-eyes,.bl-avatar .bl-face,.bl-avatar .bl-spin,.bl-avatar .bl-clock,.bl-avatar .bl-dots,.bl-avatar .bl-pop{transform-box:fill-box;transform-origin:center}
.bl-avatar .bl-body{transform-origin:50% 90%}
.bl-avatar .bl-clock{transform-origin:50% 100%}
.ob-ghost .bl-avatar .bl-fx{display:none!important}
.bl-avatar .bl-fx,.bl-avatar .bl-eyes-happy,.bl-avatar .bl-eyes-flat{display:none}
.bl-avatar .bl-eyes{animation:bl-blink 4.8s infinite}
.bl-dark .bl-avatar .bl-darkbody,.bl-avatar.bl-on-dark .bl-darkbody{filter:drop-shadow(0 0 1.5px rgba(255,255,255,.45))}
.bl-avatar[data-state=idle] .bl-body{animation:bl-bob 3.4s ease-in-out infinite}
.bl-avatar[data-state=idle] .bl-face{animation:bl-look 8s ease-in-out infinite}
.bl-avatar[data-state=thinking] .bl-fx-thinking{display:block}
.bl-avatar[data-state=thinking] .bl-face{transform:translate(3px,-4px)}
.bl-avatar[data-state=thinking] .bl-body{animation:bl-tilt 2.4s ease-in-out infinite}
.bl-avatar[data-state=thinking] .bl-dots circle{animation:bl-dot 1.2s infinite}
.bl-avatar[data-state=thinking] .bl-dots circle:nth-of-type(2){animation-delay:.2s}
.bl-avatar[data-state=thinking] .bl-dots circle:nth-of-type(3){animation-delay:.4s}
.bl-avatar[data-state=working] .bl-fx-working{display:block}
.bl-avatar[data-state=working] .bl-body{animation:bl-squash .6s ease-in-out infinite}
.bl-avatar[data-state=working] .bl-face{transform:translate(0,3px)}
.bl-avatar[data-state=working] .bl-spin{animation:bl-rot .9s linear infinite}
.bl-avatar[data-state=waiting] .bl-fx-waiting{display:block}
.bl-avatar[data-state=waiting] .bl-body{animation:bl-sway 2.8s ease-in-out infinite}
.bl-avatar[data-state=waiting] .bl-face{animation:bl-lr 2.8s ease-in-out infinite}
.bl-avatar[data-state=waiting] .bl-clock{animation:bl-rot 2s linear infinite}
.bl-avatar[data-state=blocked] .bl-fx-blocked{display:block}
.bl-avatar[data-state=blocked] .bl-eyes{display:none}
.bl-avatar[data-state=blocked] .bl-eyes-flat{display:block}
.bl-avatar[data-state=blocked] .bl-body{animation:bl-shake .45s ease-in-out 3}
.bl-avatar[data-state=done] .bl-fx-done{display:block}
.bl-avatar[data-state=done] .bl-eyes{display:none}
.bl-avatar[data-state=done] .bl-eyes-happy{display:block}
.bl-avatar[data-state=done] .bl-body{animation:bl-hop .9s ease-out 2}
.bl-avatar[data-state=done] .bl-pop{animation:bl-popin .35s ease-out}
@keyframes bl-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
@keyframes bl-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.12)}}
@keyframes bl-look{0%,100%{transform:translate(0,0)}20%,38%{transform:translate(-4px,0)}55%,75%{transform:translate(4px,1px)}}
@keyframes bl-lr{0%,100%{transform:translate(-4px,0)}50%{transform:translate(4px,0)}}
@keyframes bl-tilt{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}
@keyframes bl-dot{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes bl-squash{0%,100%{transform:scale(1,1) translateY(0)}30%{transform:scale(1.06,.92)}60%{transform:scale(.96,1.05) translateY(-6%)}}
@keyframes bl-rot{to{transform:rotate(360deg)}}
@keyframes bl-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
@keyframes bl-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-5%)}75%{transform:translateX(5%)}}
@keyframes bl-hop{0%{transform:translateY(0) scale(1)}20%{transform:scale(1.08,.9)}50%{transform:translateY(-16%) scale(.95,1.06)}80%{transform:scale(1.05,.95)}100%{transform:translateY(0) scale(1)}}
@keyframes bl-popin{from{transform:scale(0)}to{transform:scale(1)}}
`;

  function injectCss(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || doc.getElementById('bl-avatar-css')) return;
    const s = doc.createElement('style'); s.id = 'bl-avatar-css'; s.textContent = css;
    (doc.head || doc.documentElement).appendChild(s);
  }

  function html(cfg, state, size, tile) {
    return `<span class="bl-avatar" data-state="${state || 'idle'}">${svg(cfg, { size: size || 40, tile })}</span>`;
  }

  function cursorSvg(color, size) {
    size = size || 30;
    return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><path d="M4 3l23 10.5-10 3-4 10z" fill="${color}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
  }
  // Grok-style ghost cursor: coloured arrow with the bot's little body tucked under it.
  function ghostCursorHtml(cfg, size) {
    cfg = normalize(cfg); size = size || 28;
    return `<span class="ob-ghost" style="position:relative;display:inline-block;width:${size * 2}px;height:${size * 2}px">
      <span style="position:absolute;left:0;top:0">${cursorSvg(cfg.color, size)}</span>
      <span class="bl-avatar" data-state="working" style="position:absolute;left:${size * 0.32}px;top:${size * 0.52}px;filter:drop-shadow(0 0 0 #fff) drop-shadow(0 1px 0 #fff) drop-shadow(1px 0 0 #fff) drop-shadow(-1px 0 0 #fff) drop-shadow(0 -1px 0 #fff)">${svg(Object.assign({}, cfg, { tilt: 0 }), { size: size * 1.1 })}</span></span>`;
  }

  const api = { COLORS, SHAPES, EYES, STATES, random, normalize, svg, html, css, injectCss, cursorSvg, ghostCursorHtml, shade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.OBAvatars = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
