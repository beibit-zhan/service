// Хабарландыру дыбысы: дайын әуендер немесе пайдаланушының өз файлы
const Snd = (() => {
  const def = { on: true, vol: 100, tune: 'bell', rep: 2, file: '', name: '' };
  let o = { ...def }, ctx, out, audio;
  try { o = { ...def, ...JSON.parse(localStorage.getItem('vsd-snd')) }; } catch (e) { }
  // Әр әуен: [жиілік, басталуы, ұзақтығы], секунд. Бір қайталауы шамамен 2,5 секунд.
  const LEN = 2.7;
  const TUNES = {
    bell: [[523, 0, 1.3], [659, .18, 1.3], [784, .36, 1.3], [1047, .54, 1.7], [784, 1.3, 1.1], [1047, 1.5, 1.2]],
    urgent: [[784, 0, .6], [1047, .16, .8], [784, .7, .6], [1047, .86, .8], [784, 1.4, .6], [1047, 1.56, 1.1]],
    soft: [[440, 0, 1.6], [554, .5, 1.6], [659, 1, 1.7]]
  };
  function set(p) {
    const old = o; o = { ...o, ...p };
    try { localStorage.setItem('vsd-snd', JSON.stringify(o)); return true; } catch (e) { o = old; return false; }
  }
  // Компрессор дыбысты бұрмаламай күшейтеді
  function master(c, vol) {
    const g = c.createGain(), k = c.createDynamicsCompressor(), end = c.createGain();
    g.gain.value = 1.6; k.threshold.value = -20; k.ratio.value = 12; k.attack.value = .003; k.release.value = .15; end.gain.value = vol / 100 * .8;
    g.connect(k).connect(end).connect(c.destination); return { in: g, end };
  }
  function schedule(c, node, tune, rep) {
    for (let r = 0; r < rep; r++) (TUNES[tune] || TUNES.bell).forEach(([f, at, len]) => {
      const t = c.currentTime + .03 + at + r * LEN;
      // Қоңырау үні: таза негізгі тон мен тез сөнетін әлсіз обертондар
      [[1, .6, 1], [2, .22, .6], [3, .08, .35]].forEach(([k, v, d]) => {
        const os = c.createOscillator(), g = c.createGain(), end = t + len * d;
        os.frequency.value = f * k;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.001, end);
        os.connect(g).connect(node); os.start(t); os.stop(end + .02);
      });
    });
  }
  function wake() {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
  }
  function stop() {
    if (audio) { audio.pause(); audio = null; }
    if (out) { out.end.disconnect(); out = null; }
  }
  // Бұғат ашылғанша күтеді: браузер дыбысқа тек бірінші басудан кейін рұқсат береді
  const unlocked = async () => {
    wake();
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]);
    return ctx.state === 'running';
  };
  let pending = false, watch = () => { };
  async function check() { let ok = false; try { ok = await unlocked(); } catch (e) { } watch(o.on && !ok); return ok; }
  async function play(force) {
    if (!o.on && !force) return;
    if (!await check()) { pending = true; return; }
    pending = false; stop();
    try {
      out = master(ctx, o.vol);
      if (o.tune === 'own' && o.file) {
        const a = audio = new Audio(o.file); let n = o.rep;
        ctx.createMediaElementSource(a).connect(out.in);
        a.onended = () => { if (--n > 0 && audio === a) a.play(); }; a.play().catch(() => { });
      } else schedule(ctx, out.in, o.tune, o.rep);
    } catch (e) { }
  }
  // Бірінші басу бұғатты ашады, күтіп тұрған дыбыс сол сәтте шығады
  const gesture = async () => { if (ctx && ctx.state === 'running' && !pending) return; if (await check() && pending) play(); };
  ['pointerup', 'keydown'].forEach(n => addEventListener(n, gesture, true));
  return { get: () => o, set, play, stop, check, onLock: f => { watch = f; }, master, schedule, LEN };
})();
