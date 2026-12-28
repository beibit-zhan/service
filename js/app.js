const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
const DEMO = !CONFIG.API_URL;
const S = { me: null, token: '', rev: -1, tickets: [], comments: [], ready: false, scope: 'mine', cat: '', exec: '', q: '', col: 'new', open: null, sure: false, seq: 0 };
LANG = ls.get('vsd-lang') || 'kk';

const I = {
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', snd: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', find: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', plus: '<path d="M12 5v14M5 12h14"/>', msg: '<path d="M4 5h16v11H9l-5 4z"/>', list: '<path d="M5 4h4v16H5zM15 4h4v10h-4z"/>', stat: '<path d="M5 20V11M12 20V4M19 20v-6"/>', ok: '<path d="M5 12l5 5L20 7"/>'
};
const ic = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const MARK = `<span class="mark">${ic('ok', 22)}</span>`;
const catName = k => L(k === 'sound' ? 'sound_c' : k);
const isAdm = () => S.me && S.me.role === 'admin';
const siteName = () => CONFIG.NAME[LANG === 'ru' ? 1 : 0];
const langSw = () => `<div class="seg" role="group" aria-label="Тіл / Язык">${['kk', 'ru'].map(l => `<button type="button" data-act="lang" data-v="${l}" aria-pressed="${LANG === l}">${l === 'kk' ? 'Қаз' : 'Рус'}</button>`).join('')}</div>`;
function ago(ms) {
  const m = Math.max(0, Date.now() - ms) / 6e4;
  return m < 1 ? L('now') : m < 60 ? `${m | 0} ${L('uMin')}` : m < 1440 ? `${m / 60 | 0} ${L('uHour')}` : `${m / 1440 | 0} ${L('uDay')}`;
}
let toastT;
function toast(text) {
  const t = $('toast'); t.textContent = text; clearTimeout(toastT);
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); toastT = setTimeout(() => t.hidePopover(), 4000); }
}

// ---------- сервер ----------
async function api(action, data) {
  const req = { ...data, action, token: S.token };
  let res;
  if (DEMO) res = Core.handle(demoDb(), req);
  else {
    try {
      const r = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify(req), signal: AbortSignal.timeout(40000) });
      res = await r.json();
    } catch (e) { throw new Error('E_NET'); }
  }
  if (!res.ok) throw new Error(res.error);
  return res.data;
}
function accept(d) {
  $('warn').hidden = true;
  if (d.same) return;
  S.rev = d.rev; S.tickets = d.tickets; S.comments = d.comments.sort((a, b) => a.at - b.at); S.ready = true;
  if (S.open && !S.tickets.some(t => t.id === S.open)) $('drawer').close();
  announce(); render();
}
// Өзгерту. Сәтті болса true қайтарады.
let busy = false;
async function act(action, data) {
  if (busy) return false;
  busy = true; document.body.classList.add('busy'); S.seq++;
  const token = S.token;
  try { const d = await api(action, data); if (token !== S.token) return false; accept(d); return true; }
  catch (e) {
    if (token !== S.token) return false;
    if (e.message === 'E_AUTH') logout();
    toast(L(e.message));
    if (/E_GONE|E_TAKEN|E_STATE/.test(e.message)) setTimeout(poll);
    return false;
  }
  finally { S.seq++; busy = false; document.body.classList.remove('busy'); }
}
let pollT;
async function poll() {
  clearTimeout(pollT);
  if (!S.me) return;
  const seq = S.seq, token = S.token;
  try { const d = await api('list', { rev: S.rev }); if (seq === S.seq && token === S.token) accept(d); }
  catch (e) {
    if (token !== S.token) return;
    if (e.message === 'E_AUTH') { logout(); toast(L('E_AUTH')); return; }
    $('warn').textContent = L('offline'); $('warn').hidden = false;
  }
  if (token !== S.token) return;
  clearTimeout(pollT); pollT = setTimeout(poll, CONFIG.POLL * (document.hidden ? 3 : 1) * 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
addEventListener('storage', e => { if (e.key === 'vsd-demo') poll(); });

// ---------- хабарландыру ----------
function events() {
  const by = new Map(S.tickets.map(t => [t.id, t])), out = [];
  if (isAdm()) S.tickets.forEach(t => { if (t.author !== S.me.id) out.push({ id: t.id, t, at: t.created, who: t.authorName, text: L('y_create'), hot: t.prio === 'high' }); });
  S.comments.forEach(c => {
    const t = by.get(c.t); if (!t || c.by === S.me.id) return;
    if (isAdm() ? t.assignee === S.me.id || (!t.assignee && !c.sys) : t.author === S.me.id) out.push({ id: c.id, t, at: c.at, who: c.byName, text: c.sys ? L('y_' + c.text) : c.text });
  });
  return out.sort((a, b) => b.at - a.at).slice(0, 40);
}
const seenKey = () => 'vsd-seen-' + S.me.id;
const seen = () => ls.get(seenKey()) || 0;
let known = null;
function announce() {
  // Бірінші жүктеуде пайдаланушы жоқта келген, әлі оқылмағандары хабарланады
  const ev = events(), fresh = ev.filter(e => known ? !known.has(e.id) : e.at > seen());
  known = new Set([...(known || []), ...ev.map(e => e.id)]);
  if (!fresh.length) return;
  const e = fresh[0], text = `${e.who}: ${e.text}`;
  Snd.play(); toast(`${e.t.title}. ${text}`);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { const n = new Notification(`${L('cab')} ${e.t.room}: ${e.t.title}`, { body: text, tag: e.id }); n.onclick = () => { focus(); openT(e.t.id); n.close(); }; } catch (x) { }
  }
}

// ---------- көрініс ----------
const person = (id, name, label, cls = '') => `<div class="pp ${cls}"><span class="av" aria-hidden="true">${name ? esc(name.split(' ').map(w => w[0]).slice(0, 2).join('')) : '?'}</span><span><small>${esc(label)}</small><b>${name ? esc(name) : L('execNone')}</b>${id && id === S.me.id ? ` <i>${L('you')}</i>` : ''}</span></div>`;
const execP = t => t.assignee ? person(t.assignee, t.assigneeName, L(t.status === 'done' ? 'execDone' : 'execNow'), 'ex') : person('', '', L('exec'), 'none');
function card(t) {
  const n = S.comments.filter(c => c.t === t.id && !c.sys).length;
  return `<article class="card ${t.prio === 'high' && t.status !== 'done' ? 'hot' : ''}">
  <div class="r1"><span>№${t.num}</span>${n ? `<span class="cn">${ic('msg', 15)} ${n}</span>` : ''}<b>${L('cab')} ${esc(t.room)}</b></div>
  <h3><button data-act="open" data-id="${esc(t.id)}">${esc(t.title)}</button></h3>
  <div class="chips"><span class="chip">${catName(t.cat)}</span>${t.prio !== 'low' ? `<span class="chip ${t.prio}">${L(t.prio)}</span>` : ''}</div>
  <div class="ppl">${person(t.author, t.authorName, `${L('reported')}, ${ago(t.created)}`)}${execP(t)}</div>
  ${isAdm() && t.status === 'new' ? `<button class="btn p" data-act="take" data-id="${esc(t.id)}">${L('confirm')}</button>` : ''}</article>`;
}
function visible() {
  const q = S.q.trim().toLowerCase();
  return S.tickets.filter(t => (S.scope === 'all' || t.author === S.me.id || (isAdm() && (t.assignee === S.me.id || t.status === 'new')))
    && (!S.cat || t.cat === S.cat) && (!S.exec || (S.exec === '-' ? !t.assignee : t.assignee === S.exec))
    && (!q || [t.num, t.room, t.title, t.desc, t.authorName, t.assigneeName, catName(t.cat)].join(' ').toLowerCase().includes(q)));
}
const opts = (list, v) => list.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
function boardHtml() {
  const v = visible(), ex = new Map(S.tickets.filter(t => t.assignee).map(t => [t.assignee, t.assigneeName]));
  const rank = t => (t.prio === 'high' ? 0 : t.prio === 'mid' ? 1 : 2);
  const cols = Core.STATUSES.map(s => [s, v.filter(t => t.status === s).sort((a, b) => s === 'done' ? b.doneAt - a.doneAt : rank(a) - rank(b) || a.created - b.created)]);
  return `<div class="bar"><div class="seg">${[['mine', isAdm() ? 'mineAdmin' : 'mine'], ['all', 'all']].map(([k, n]) => `<button data-act="scope" data-v="${k}" aria-pressed="${S.scope === k}">${L(n)}</button>`).join('')}</div>
  <select id="fCat" aria-label="${L('category')}">${opts([['', L('allCats')], ...Core.CATS.map(c => [c, catName(c)])], S.cat)}</select>
  ${isAdm() ? `<select id="fExec" aria-label="${L('exec')}">${opts([['', L('allExec')], ['-', L('noExec')], ...ex], S.exec)}</select>` : ''}</div>
  ${!S.ready ? `<p class="empty">${L('loading')}</p>` : !isAdm() && !v.length ? `<p class="empty big">${L('emptyT')}</p>` : `
  <div class="tabs" role="group" aria-label="${L('setStatus')}">${cols.map(([s, l]) => `<button data-act="col" data-v="${s}" aria-pressed="${S.col === s}"><i class="dot ${s}"></i>${L(s)} <b>${l.length}</b></button>`).join('')}</div>
  <div class="cols">${cols.map(([s, l]) => `<section class="col ${S.col === s ? 'cur' : ''}"><h2><i class="dot ${s}"></i>${L(s)}<span>${l.length}</span></h2>${l.map(card).join('') || `<p class="empty">${L('empty')}</p>`}</section>`).join('')}</div>`}`;
}
function statsHtml() {
  if (!S.ready) return `<p class="empty">${L('loading')}</p>`;
  const T = S.tickets, open = T.filter(t => t.status !== 'done'), done = T.filter(t => t.status === 'done' && t.doneAt);
  const avg = done.length ? done.reduce((s, t) => s + t.doneAt - t.created, 0) / done.length / 36e5 : 0;
  const num = n => n.toLocaleString('ru', { maximumFractionDigits: 1 });
  const group = (list, key, name) => { const m = new Map(); list.forEach(t => { const k = key(t); m.set(k, [name(t), (m.get(k) || [0, 0])[1] + 1]); }); return [...m.values()].sort((a, b) => b[1] - a[1]); };
  const bars = (title, arr) => { const mx = Math.max(1, ...arr.map(x => x[1])); return `<section class="pan"><h2>${L(title)}</h2>${arr.map(([k, n]) => `<div class="hb"><span>${esc(k)}</span><div><i style="width:${n / mx * 100}%"></i></div><b>${n}</b></div>`).join('') || `<p class="empty">${L('noData')}</p>`}</section>`; };
  return `<div class="stats"><div class="kpis">${[[open.length, 'kOpen'], [open.filter(t => t.prio === 'high').length, 'kUrg'], [done.filter(t => t.doneAt > Date.now() - 6048e5).length, 'kWeek'], [!avg ? '0' : avg < 24 ? `${num(avg)} ${L('h')}` : `${num(avg / 24)} ${L('d')}`, 'kAvg']].map(([n, k]) => `<div><b>${n}</b><span>${L(k)}</span></div>`).join('')}</div>
  ${bars('sCats', group(T, t => t.cat, t => catName(t.cat)))}${bars('sRooms', group(open, t => t.room, t => `${L('room')} ${t.room}`).slice(0, 8))}
  ${bars('sNow', group(open, t => t.assignee, t => t.assigneeName || L('noExec')))}${bars('sDone', group(done.filter(t => t.assignee), t => t.assignee, t => t.assigneeName))}
  ${bars('sSt', Core.STATUSES.map(s => [L(s), T.filter(t => t.status === s).length]))}</div>`;
}
const view = () => location.hash === '#stats' ? 'stats' : 'board';
function render() {
  document.documentElement.lang = LANG; document.title = siteName();
  $('login').hidden = !!S.me; $('app').hidden = !S.me;
  if (!S.me) return;
  const v = view(), open = S.tickets.filter(t => t.status !== 'done').length, un = events().filter(e => e.at > seen()).length, hadQ = document.activeElement && document.activeElement.id === 'q';
  $('side').innerHTML = `<div class="logo">${MARK}<span>${esc(siteName())}</span></div>
  <nav><a href="#board" ${v === 'board' ? 'aria-current="page"' : ''}>${ic('list')}${L('tickets')}<b>${open}</b></a><a href="#stats" ${v === 'stats' ? 'aria-current="page"' : ''}>${ic('stat')}${L('stats')}</a></nav>
  <button class="btn new" data-act="new">${ic('plus')}${L('report')}</button>
  <div class="who"><b>${esc(S.me.name)}</b><span>${L(S.me.role)}</span><button data-act="logout">${L('logout')}</button></div>`;
  if (!$('q')) $('top').innerHTML = '<h1></h1><label class="find"><input id="q" type="search"></label><div class="tools"></div>';
  $('top').querySelector('h1').textContent = L(v === 'board' ? 'tickets' : 'stats');
  const q = $('q'); q.placeholder = L('search'); q.setAttribute('aria-label', L('search')); q.parentElement.hidden = v !== 'board';
  $('top').querySelector('.tools').innerHTML = `${langSw()}<button class="sq" data-act="sound" aria-label="${L('sound')}">${ic(Snd.get().on ? 'snd' : 'mute')}</button><button class="sq" data-act="bell" aria-label="${L('notifs')}: ${un}">${ic('bell')}${un ? `<b>${un}</b>` : ''}</button>`;
  const f = document.activeElement, fid = f && f.id;
  $('view').innerHTML = v === 'board' ? boardHtml() : statsHtml();
  if (fid && !hadQ && $(fid) && document.activeElement !== $(fid)) $(fid).focus();
  if (S.open) drawDrawer();
}

// ---------- өтінім ----------
function openT(id) {
  Snd.stop();
  if (!S.tickets.some(t => t.id === id)) return;
  S.open = id; S.sure = false; $('panel').close(); $('drawer').innerHTML = ''; drawDrawer(); if (!$('drawer').open) $('drawer').showModal();
}
function drawDrawer() {
  const t = S.tickets.find(x => x.id === S.open), d = $('drawer'); if (!t) return;
  const mine = t.author === S.me.id, adm = isAdm(), old = d.querySelector('textarea'), txt = old ? old.value : '', foc = old && document.activeElement === old, top = d.querySelector('.body') ? d.querySelector('.body').scrollTop : 0;
  const cs = S.comments.filter(c => c.t === t.id);
  let a = '';
  if (adm && t.status === 'new') a += `<button class="btn p" data-act="take" data-id="${esc(t.id)}">${L('confirm')}</button>`;
  else if (adm && t.assignee !== S.me.id && t.status !== 'done') a += `<button class="btn" data-act="take" data-id="${esc(t.id)}">${L('steal')}</button>`;
  if (!adm && mine && t.status === 'done') a += `<button class="btn" data-act="status" data-v="work">${L('ret')}</button>`;
  const del = adm || (mine && t.status === 'new');
  d.innerHTML = `<header><h2>${esc(t.title)}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header><div class="body">
  <div class="two">${person(t.author, t.authorName, L('reported'))}${execP(t)}</div>
  <dl><dt>№</dt><dd>${t.num}</dd><dt>${L('room')}</dt><dd><b>${esc(t.room)}</b></dd><dt>${L('category')}</dt><dd>${catName(t.cat)}</dd><dt>${L('prio')}</dt><dd>${L(t.prio)}</dd><dt>${L('setStatus')}</dt><dd><i class="dot ${t.status}"></i>${L(t.status)}</dd><dt>${L('created')}</dt><dd>${new Date(t.created).toLocaleString('ru', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></dl>
  ${t.desc ? `<p class="desc">${esc(t.desc)}</p>` : ''}
  ${adm ? `<div class="acts" role="group" aria-label="${L('setStatus')}">${Core.STATUSES.map(s => `<button class="btn" data-act="status" data-v="${s}" aria-pressed="${t.status === s}">${L(s)}</button>`).join('')}</div>` : ''}
  ${a ? `<div class="acts">${a}</div>` : ''}
  <h3>${L('talk')}</h3><div class="talk">${cs.map(c => c.sys ? `<p class="sys"><b>${esc(c.byName)}</b> ${L('y_' + c.text)} <small>${ago(c.at)}</small></p>` : `<div class="cm ${c.by === S.me.id ? 'me' : ''}"><small><b>${esc(c.byName)}</b>${c.role === 'admin' ? `, ${L('admin').toLowerCase()}` : ''} · ${ago(c.at)}</small><p>${esc(c.text)}</p></div>`).join('') || `<p class="sys">${L('noTalk')}</p>`}</div>
  ${adm || mine ? `<form id="cf"><textarea name="text" rows="2" maxlength="1000" required placeholder="${L('commentPh')}" aria-label="${L('commentPh')}"></textarea><button class="btn p">${L('sendC')}</button></form>` : ''}
  ${del ? `<button class="btn del" data-act="del">${L(S.sure ? 'delSure' : 'del')}</button>` : ''}</div>`;
  const n = d.querySelector('textarea'); if (n) { n.value = txt; if (foc) n.focus(); }
  d.querySelector('.body').scrollTop = top;
}
$('drawer').addEventListener('close', () => { S.open = null; });

function openForm() {
  $('form').innerHTML = `<header><h2>${L('report')}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header><form id="nf" class="body">
  <div class="two"><label>${L('room')}<input name="room" required maxlength="20" list="rooms" placeholder="${L('roomPh')}" autocomplete="off"></label><label>${L('what')}<select name="cat">${opts(Core.CATS.map(c => [c, catName(c)]), 'proj')}</select></label></div>
  <datalist id="rooms">${[...new Set(S.tickets.map(t => t.room))].sort().map(r => `<option value="${esc(r)}">`).join('')}</datalist>
  <label>${L('short')}<input name="title" required maxlength="90" placeholder="${L('shortPh')}"></label>
  <label>${L('desc')}<textarea name="desc" rows="4" maxlength="1500" placeholder="${L('descPh')}"></textarea></label>
  <fieldset><legend>${L('prio')}</legend>${Core.PRIOS.map((p, i) => `<label class="rad"><input type="radio" name="prio" value="${p}" ${i ? '' : 'checked'}>${L(p === 'high' ? 'highFull' : p)}</label>`).join('')}</fieldset>
  <div class="acts"><button class="btn p">${L('send')}</button><button type="button" class="btn" data-act="close">${L('cancel')}</button></div></form>`;
  $('form').showModal();
}
function openBell() {
  Snd.stop();
  const s = seen(), ev = events();
  $('panel').innerHTML = `<header><h2>${L('notifs')}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header>
  ${'Notification' in window && Notification.permission === 'default' ? `<button class="btn wide" data-act="push">${L('push')}</button>` : ''}
  ${ev.map(e => `<button class="ev ${e.at > s ? 'un' : ''}" data-act="open" data-id="${esc(e.t.id)}"><b>${esc(e.t.title)}</b><span>${esc(e.who)}: ${esc(e.text)}</span><small class="${e.hot ? 'hotx' : ''}">${e.hot ? L('high') + ', ' : ''}${L('cab')} ${esc(e.t.room)}, ${ago(e.at)}</small></button>`).join('') || `<p class="empty">${L('emptyN')}</p>`}`;
  $('panel').showModal();
  if (ev[0]) ls.set(seenKey(), Math.max(s, ev[0].at)); render();
}
function openSound() {
  const o = Snd.get();
  $('panel').innerHTML = `<header><h2>${L('sound')}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header><form id="sf" class="body">
  <label class="rad"><input type="checkbox" name="on" ${o.on ? 'checked' : ''}>${L('sndOn')}</label>
  <label>${L('vol')}<input type="range" name="vol" min="0" max="100" step="5" value="${o.vol}"></label>
  <label>${L('tune')}<select name="tune">${opts([...['bell', 'urgent', 'soft'].map(k => [k, L(k)]), ...(o.file ? [['own', `${L('own')}: ${o.name}`]] : [])], o.tune)}</select></label>
  <label>${L('repeat')}<select name="rep">${opts(['1', '2', '3', '5'].map(n => [n, n]), String(o.rep))}</select></label>
  <label>${L('file')}<input type="file" name="file" accept="audio/*"></label>
  <button type="button" class="btn p" data-act="test">${L('testS')}</button></form>`;
  if (!$('panel').open) $('panel').showModal();
}

// ---------- кіру ----------
function showLogin(keep) {
  const f = keep && $('lf'), last = ls.get('vsd-last') || {}, v = f ? { fn: f.fn.value, ln: f.ln.value, role: f.role.value, pw: f.pw.value } : last;
  $('login').innerHTML = `<form id="lf"><div class="lh">${MARK}${langSw()}</div><h1>${L('loginTitle')}</h1><p>${L('loginDesc')}</p>
  <div class="two"><label>${L('first')}<input name="fn" maxlength="40" autocomplete="given-name" value="${esc(v.fn)}"></label><label>${L('last')}<input name="ln" maxlength="40" autocomplete="family-name" value="${esc(v.ln)}"></label></div>
  <fieldset class="roles"><legend>${L('whoAre')}</legend>${['teacher', 'admin'].map(r => `<label><input type="radio" name="role" value="${r}" ${v.role === r ? 'checked' : ''}><b>${L(r)}</b><small>${L(r + 'Sub')}</small></label>`).join('')}</fieldset>
  <label class="pw">${L('password')}<input type="password" name="pw" autocomplete="current-password" value="${esc(v.pw)}"></label>
  <p class="err" id="lerr" role="alert"></p><button class="btn p">${L('enter')}</button>${DEMO ? `<p class="demo">${L('demo')}</p>` : ''}</form>`;
  render();
}
async function login(f) {
  const cap = s => s.trim().replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()), fn = cap(f.fn.value), ln = cap(f.ln.value), role = f.role.value, err = c => { const e = $('lerr'); if (e) e.textContent = L(c); };
  if (!fn || !ln) return err('E_NAME');
  if (!role) return err('E_ROLE');
  const name = `${fn} ${ln}`, ids = ls.get('vsd-ids') || {}, key = name.toLowerCase(), b = f.querySelector('button.p');
  b.disabled = true; b.textContent = L('entering');
  try {
    const d = await api('enter', { name, role, password: f.pw.value, prev: ids[key] });
    if (role === 'teacher') { ids[key] = d.token; ls.set('vsd-ids', ids); }
    ls.set('vsd-last', { fn, ln, role }); ls.set('vsd-sess', d); start(d);
  } catch (e) { err(e.message); if (b.isConnected) { b.disabled = false; b.textContent = L('enter'); } }
}
function start(d) {
  Object.assign(S, { me: d.me, token: d.token, rev: -1, tickets: [], comments: [], ready: false, scope: d.me.role === 'admin' ? 'all' : 'mine', cat: '', exec: '', q: '', open: null });
  known = null; if ($('q')) $('q').value = '';
  $('login').innerHTML = ''; render(); poll(); Snd.check();
}
function logout() {
  clearTimeout(pollT); ls.del('vsd-sess'); S.me = null; S.token = ''; known = null;
  document.querySelectorAll('dialog[open]').forEach(d => d.close()); showLogin();
}

// ---------- оқиғалар ----------
const A = {
  lang(v) { LANG = v; ls.set('vsd-lang', v); S.me ? render() : showLogin(true); },
  scope(v) { S.scope = v; render(); }, col(v) { S.col = v; render(); }, new: openForm, bell: openBell, sound: openSound, logout,
  open(v, id) { openT(id); }, close(v, id, b) { b.closest('dialog').close(); }, test() { Snd.play(true); },
  take(v, id) { const t = S.tickets.find(x => x.id === id); if (t) act('take', { id, from: t.assignee }); },
  status(v) { act('status', { id: S.open, status: v }); },
  async del() { if (!S.sure) { S.sure = true; drawDrawer(); $('drawer').querySelector('.del').focus(); return; } if (await act('remove', { id: S.open })) toast(L('tDel')); },
  async push() { const r = await Notification.requestPermission(); toast(L(r === 'granted' ? 'tPush' : 'tNoPush')); $('panel').close(); }
};
document.addEventListener('click', e => {
  if (e.target.tagName === 'DIALOG' && e.target.id !== 'form') { e.target.close(); return; }
  const b = e.target.closest('[data-act]'); if (b) A[b.dataset.act](b.dataset.v, b.dataset.id, b);
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'lf') login(f);
  if (f.id === 'cf') { const ta = f.text, text = ta.value; if (!text.trim() || busy) return; ta.value = ''; if (!await act('comment', { id: S.open, text })) { const n = $('drawer').querySelector('textarea'); if (n && !n.value) n.value = text; } }
  if (f.id === 'nf') {
    const b = f.querySelector('.p'); b.disabled = true; b.textContent = L('sending');
    if (await act('create', Object.fromEntries(new FormData(f)))) { $('form').close(); toast(L('tSent')); } else { b.disabled = false; b.textContent = L('send'); }
  }
});
document.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; render(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fCat') { S.cat = t.value; render(); }
  if (t.id === 'fExec') { S.exec = t.value; render(); }
  if (t.form && t.form.id === 'sf') {
    if (t.name === 'file') {
      const file = t.files[0]; if (!file) return;
      if (file.size > 1.5e6 || !file.type.startsWith('audio/')) { toast(L('badFile')); t.value = ''; return; }
      const r = new FileReader(); r.onload = () => { if (Snd.set({ file: r.result, name: file.name, tune: 'own' })) openSound(); else toast(L('badFile')); }; r.readAsDataURL(file); return;
    }
    Snd.set({ [t.name]: t.type === 'checkbox' ? t.checked : t.name === 'tune' ? t.value : Number(t.value) }); render(); if (t.name === 'on') Snd.check();
  }
});
addEventListener('hashchange', render);
Snd.onLock(on => { $('lock').hidden = !on; $('lock').textContent = L('locked'); });

const sess = ls.get('vsd-sess');
if (sess && sess.me && sess.token) start(sess); else showLogin();
