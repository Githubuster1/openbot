// Google Meet (page world): when a bot joins, its camera is its animated avatar and its mic is silent.
(function () {
  let bot = null, talking = 0;
  try { const m = location.hash.match(/ob=([^&]+)/); if (m) { bot = JSON.parse(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); } } catch (e) { }
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__ob !== 'cam') return;
    if (e.data.bot) bot = e.data.bot;
    if (e.data.talk) talking = Date.now();
  });
  const md = navigator.mediaDevices; if (!md || !md.getUserMedia) return;
  const real = md.getUserMedia.bind(md);
  function avatarStream() {
    const c = document.createElement('canvas'); c.width = 640; c.height = 360;
    const g = c.getContext('2d');
    const mk = (st) => { const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(OBAvatars.svg(Object.assign({}, bot.avatar, { tilt: 0 }), { size: 200, static: true })); return i; };
    const img = mk();
    const blink = new Image(); blink.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(OBAvatars.svg(Object.assign({}, bot.avatar, { tilt: 0, eyes: 'tiny' }), { size: 200, static: true }).replace(/stroke-width="6.5"/g, 'stroke-width="3"'));
    const tint = OBAvatars.shade(bot.avatar.color, 0.86);
    let t0 = performance.now();
    (function draw() {
      const t = (performance.now() - t0) / 1000;
      g.fillStyle = tint; g.fillRect(0, 0, 640, 360);
      const speaking = Date.now() - talking < 1500;
      const bob = Math.sin(t * (speaking ? 9 : 2)) * (speaking ? 8 : 5);
      const sq = speaking ? 1 + Math.sin(t * 18) * 0.04 : 1;
      const blinkNow = (t % 4.3) < 0.13;
      g.save(); g.translate(320, 190 + bob); g.scale(1 / sq, sq);
      g.drawImage(blinkNow && blink.complete ? blink : img, -100, -110, 200, 200); g.restore();
      g.fillStyle = 'rgba(0,0,0,.55)'; g.font = '600 18px system-ui,sans-serif'; g.fillText(bot.name, 18, 342);
      setTimeout(draw, 66);
    })();
    const v = c.captureStream(15);
    const ac = new AudioContext(); const dst = ac.createMediaStreamDestination(); const o = ac.createOscillator(); const gn = ac.createGain(); gn.gain.value = 0; o.connect(gn); gn.connect(dst); o.start();
    return new MediaStream([...v.getVideoTracks(), ...dst.stream.getAudioTracks()]);
  }
  md.getUserMedia = async function (cons) {
    if (!bot) return real(cons);
    const s = avatarStream();
    const out = new MediaStream();
    if (cons && cons.video) s.getVideoTracks().forEach((t) => out.addTrack(t));
    if (cons && cons.audio) s.getAudioTracks().forEach((t) => out.addTrack(t));
    return out;
  };
  const realEnum = md.enumerateDevices.bind(md);
  md.enumerateDevices = async function () {
    const list = await realEnum();
    if (!bot) return list;
    return list.concat([{ deviceId: 'openbot-cam', kind: 'videoinput', label: bot.name + ' (OpenBot)', groupId: 'ob' }, { deviceId: 'openbot-mic', kind: 'audioinput', label: bot.name + ' (OpenBot)', groupId: 'ob' }]);
  };
})();
