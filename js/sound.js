// Хабарландыру дыбысы: дайын әуендер немесе пайдаланушының өз файлы
const Snd = (() => {
  const def = { on: true, vol: 80, tune: 'bell', rep: 1, file: '', name: '' };
  let o = { ...def }, ctx;
  try { o = { ...def, ...JSON.parse(localStorage.getItem('vsd-snd')) }; } catch (e) { }
  const TUNES = { bell: [[880, 0], [1175, .16], [1480, .32]], urgent: [[1200, 0], [900, .14], [1200, .28], [900, .42]], soft: [[523, 0], [659, .22]] };
  function set(p) {
    const old = o; o = { ...o, ...p };
    try { localStorage.setItem('vsd-snd', JSON.stringify(o)); return true; } catch (e) { o = old; return false; }
  }
  function play(force) {
    if (!o.on && !force) return;
    if (o.tune === 'own' && o.file) {
      const a = new Audio(o.file); let n = o.rep; a.volume = o.vol / 100;
      a.onended = () => { if (--n > 0) a.play(); }; a.play().catch(() => { }); return;
    }
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
      const notes = TUNES[o.tune] || TUNES.bell;
      for (let r = 0; r < o.rep; r++) notes.forEach(([f, at]) => {
        const t = ctx.currentTime + .03 + at + r * .9, os = ctx.createOscillator(), g = ctx.createGain();
        os.type = o.tune === 'urgent' ? 'square' : 'triangle'; os.frequency.value = f;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol / 100 * (o.tune === 'urgent' ? .3 : .8), t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + .45);
        os.connect(g).connect(ctx.destination); os.start(t); os.stop(t + .5);
      });
    } catch (e) { }
  }
  return { get: () => o, set, play };
})();
