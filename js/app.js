const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } } };
const DEMO = !CONFIG.API_URL;
const S = { me: null, token: '', rev: -1, tickets: [], comments: [], ready: false, scope: 'mine', cat: '', exec: '', q: '', col: 'new', open: null, sure: false, seq: 0, staff: null, fire: '' };
LANG = ls.get('vsd-lang') || 'kk';

const I = {
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', snd: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', find: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', plus: '<path d="M12 5v14M5 12h14"/>', msg: '<path d="M4 5h16v11H9l-5 4z"/>', list: '<path d="M5 4h4v16H5zM15 4h4v10h-4z"/>', team: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3 2.6 3 5.5"/>', stat: '<path d="M5 20V11M12 20V4M19 20v-6"/>', ok: '<path d="M5 12l5 5L20 7"/>'
};
const ic = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const MARK = `<span class="mark">${ic('ok', 22)}</span>`;
const catName = k => L(k === 'sound' ? 'sound_c' : k);
const isAdm = () => !!S.me && S.me.role === 'admin';
const isStaff = () => isAdm() || (!!S.me && S.me.role === 'helper');
const sysText = c => { if (c.text === 'assign|*') return L('y_assignAll'); const [k, name] = c.text.split('|'); return L('y_' + k) + (name ? `: ${name}` : ''); };
const siteName = () => CONFIG.NAME[LANG === 'ru' ? 1 : 0], orgName = () => CONFIG.ORG[LANG === 'ru' ? 1 : 0];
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
  // Рөлді жүйелік әкімші ауыстырса, келесі жаңартуда көрінеді
  if (d.me && d.me.role !== S.me.role) { S.me = d.me; ls.set('vsd-sess', { token: S.token, me: d.me }); if (S.scope === 'mine') S.scope = 'all'; }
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
  if (isStaff()) S.tickets.forEach(t => { if (t.author !== S.me.id) out.push({ id: t.id, t, at: t.created, who: t.authorName, text: L('y_create'), hot: t.prio === 'high' }); });
  S.comments.forEach(c => {
    const t = by.get(c.t); if (!t || c.by === S.me.id) return;
    if (isStaff() ? t.assignee === S.me.id || (!t.assignee && (!c.sys || c.text === 'assign|*')) : t.author === S.me.id) out.push({ id: c.id, t, at: c.at, who: c.byName, text: c.sys ? sysText(c) : c.text });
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
const person = (id, name, label, cls = '', none = 'execNone') => `<div class="pp ${cls}"><span class="av" aria-hidden="true">${name ? esc(name.split(' ').map(w => w[0]).slice(0, 2).join('')) : '?'}</span><span><small>${esc(label)}</small><b>${name ? esc(name) : L(none)}</b>${id && id === S.me.id ? ` <i>${L('you')}</i>` : ''}</span></div>`;
const execP = t => t.assignee ? person(t.assignee, t.assigneeName, L(t.status === 'done' ? 'execDone' : 'execNow'), 'ex') : person('', '', L('exec'), 'none', S.comments.some(c => c.t === t.id && c.sys && c.text === 'assign|*') ? 'toAll' : 'execNone');
function card(t) {
  const n = S.comments.filter(c => c.t === t.id && !c.sys).length;
  return `<article class="card ${t.prio === 'high' && t.status !== 'done' ? 'hot' : ''}">
  <div class="r1"><span>№${t.num}</span>${n ? `<span class="cn">${ic('msg', 15)} ${n}</span>` : ''}<b>${L('cab')} ${esc(t.room)}</b></div>
  <h3><button data-act="open" data-id="${esc(t.id)}">${esc(t.title)}</button></h3>
  <div class="chips"><span class="chip">${catName(t.cat)}</span>${t.prio !== 'low' ? `<span class="chip ${t.prio}">${L(t.prio)}</span>` : ''}</div>
  <div class="ppl">${person(t.author, t.authorName, `${L('reported')}, ${ago(t.created)}`)}${execP(t)}</div>
  ${isStaff() && t.status === 'new' ? `<button class="btn p" data-act="take" data-id="${esc(t.id)}">${L('confirm')}</button>` : ''}</article>`;
}
function visible() {
  const q = S.q.trim().toLowerCase();
  return S.tickets.filter(t => (S.scope === 'all' || t.author === S.me.id || (isStaff() && (t.assignee === S.me.id || t.status === 'new')))
    && (!S.cat || t.cat === S.cat) && (!S.exec || (S.exec === '-' ? !t.assignee : t.assignee === S.exec))
    && (!q || [t.num, t.room, t.title, t.desc, t.authorName, t.assigneeName, catName(t.cat)].join(' ').toLowerCase().includes(q)));
}
const opts = (list, v) => list.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
function boardHtml() {
  const v = visible(), ex = new Map(S.tickets.filter(t => t.assignee).map(t => [t.assignee, t.assigneeName]));
  const rank = t => (t.prio === 'high' ? 0 : t.prio === 'mid' ? 1 : 2);
  const cols = Core.STATUSES.map(s => [s, v.filter(t => t.status === s).sort((a, b) => s === 'done' ? b.doneAt - a.doneAt : rank(a) - rank(b) || a.created - b.created)]);
  return `<div class="bar"><div class="seg">${[['mine', isStaff() ? 'mineAdmin' : 'mine'], ['all', 'all']].map(([k, n]) => `<button data-act="scope" data-v="${k}" aria-pressed="${S.scope === k}">${L(n)}</button>`).join('')}</div>
  <select id="fCat" aria-label="${L('category')}">${opts([['', L('allCats')], ...Core.CATS.map(c => [c, catName(c)])], S.cat)}</select>
  ${isStaff() ? `<select id="fExec" aria-label="${L('exec')}">${opts([['', L('allExec')], ['-', L('noExec')], ...ex], S.exec)}</select>` : ''}</div>
  ${!S.ready ? `<p class="empty">${L('loading')}</p>` : !isStaff() && !v.length ? `<p class="empty big">${L('emptyT')}</p>` : `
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
const view = () => location.hash === '#stats' ? 'stats' : location.hash === '#staff' && isAdm() ? 'staff' : 'board';
function render() {
  document.documentElement.lang = LANG; document.title = `${siteName()} – ${orgName()}`;
  $('login').hidden = !!S.me; $('app').hidden = !S.me;
  if (!S.me) return;
  const v = view(), open = S.tickets.filter(t => t.status !== 'done').length, un = events().filter(e => e.at > seen()).length, hadQ = document.activeElement && document.activeElement.id === 'q';
  $('side').innerHTML = `<div class="logo">${MARK}<span><small>${esc(orgName())}</small>${esc(siteName())}</span></div>
  <nav><a href="#board" ${v === 'board' ? 'aria-current="page"' : ''}>${ic('list')}${L('tickets')}<b>${open}</b></a><a href="#stats" ${v === 'stats' ? 'aria-current="page"' : ''}>${ic('stat')}${L('stats')}</a>${isAdm() ? `<a href="#staff" ${v === 'staff' ? 'aria-current="page"' : ''}>${ic('team')}${L('staff')}</a>` : ''}</nav>
  <button class="btn new" data-act="new">${ic('plus')}${L('report')}</button>
  <div class="who"><b>${esc(S.me.name)}</b><span>${L(S.me.role)}</span><div class="acts">${isStaff() ? `<button data-act="pass">${L('myPass')}</button>` : ''}<button data-act="logout">${L('logout')}</button></div></div>`;
  if (!$('q')) $('top').innerHTML = '<h1></h1><label class="find"><input id="q" type="search"></label><div class="tools"></div>';
  $('top').querySelector('h1').textContent = L(v === 'board' ? 'tickets' : v);
  const q = $('q'); q.placeholder = L('search'); q.setAttribute('aria-label', L('search')); q.parentElement.hidden = v !== 'board';
  $('top').querySelector('.tools').innerHTML = `${langSw()}<button class="sq" data-act="sound" aria-label="${L('sound')}">${ic(Snd.get().on ? 'snd' : 'mute')}</button><button class="sq" data-act="bell" aria-label="${L('notifs')}: ${un}">${ic('bell')}${un ? `<b>${un}</b>` : ''}</button>`;
  const f = document.activeElement, fid = f && f.id;
  $('view').innerHTML = v === 'board' ? boardHtml() : v === 'staff' ? staffHtml() : statsHtml();
  if (fid && !hadQ && $(fid) && document.activeElement !== $(fid)) $(fid).focus();
  if (S.open) drawDrawer();
}

// ---------- өтінім ----------
function openT(id) {
  Snd.stop();
  if (!S.tickets.some(t => t.id === id)) return;
  S.open = id; S.sure = false; $('panel').close(); $('drawer').innerHTML = ''; drawDrawer(); if (!$('drawer').open) $('drawer').showModal(); if (isAdm()) loadStaff();
}
function staffOpts(t, first, to) {
  const load = id => S.tickets.filter(x => x.assignee === id && x.status !== 'done').length;
  const list = S.staff.users.filter(u => u.id !== t.assignee && u.id !== S.me.id).sort((a, b) => (a.role < b.role ? 1 : a.role > b.role ? -1 : a.name.localeCompare(b.name)));
  return list.length ? opts([['', L(first)], ['*', L('allHelpers')], ...list.map(u => [u.id, `${u.name} (${L('inWork')}: ${load(u.id)})`])], to) : '';
}
function assignHtml(t, to) {
  if (!S.staff) return '';
  const o = staffOpts(t, 'choose', to);
  if (!o) return `<p class="hint">${L('noHelpers')}</p>`;
  return `<form id="af"><label>${L('assignTo')}<select name="to" required>${o}</select></label><button class="btn p">${L('assign')}</button></form>`;
}
function drawDrawer() {
  const t = S.tickets.find(x => x.id === S.open), d = $('drawer'); if (!t) return;
  const mine = t.author === S.me.id, sel = d.querySelector('#af select'), to = sel ? sel.value : '', adm = isStaff(), old = d.querySelector('textarea'), txt = old ? old.value : '', foc = old && document.activeElement === old, top = d.querySelector('.body') ? d.querySelector('.body').scrollTop : 0;
  const cs = S.comments.filter(c => c.t === t.id);
  let a = '';
  if (adm && t.status === 'new') a += `<button class="btn p" data-act="take" data-id="${esc(t.id)}">${L('confirm')}</button>`;
  else if (adm && t.assignee !== S.me.id && t.status !== 'done') a += `<button class="btn" data-act="take" data-id="${esc(t.id)}">${L('steal')}</button>`;
  if (!adm && mine && t.status === 'done') a += `<button class="btn" data-act="status" data-v="work">${L('ret')}</button>`;
  const del = isAdm();
  d.innerHTML = `<header><h2>${esc(t.title)}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header><div class="body">
  <div class="two">${person(t.author, t.authorName, L('reported'))}${execP(t)}</div>
  <dl><dt>№</dt><dd>${t.num}</dd><dt>${L('room')}</dt><dd><b>${esc(t.room)}</b></dd><dt>${L('category')}</dt><dd>${catName(t.cat)}</dd><dt>${L('prio')}</dt><dd>${L(t.prio)}</dd><dt>${L('setStatus')}</dt><dd><i class="dot ${t.status}"></i>${L(t.status)}</dd><dt>${L('created')}</dt><dd>${new Date(t.created).toLocaleString('ru', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></dl>
  ${t.desc ? `<p class="desc">${esc(t.desc)}</p>` : ''}
  ${adm ? `<div class="acts" role="group" aria-label="${L('setStatus')}">${Core.STATUSES.map(s => `<button class="btn" data-act="status" data-v="${s}" aria-pressed="${t.status === s}">${L(s)}</button>`).join('')}</div>` : ''}
  ${a ? `<div class="acts">${a}</div>` : ''}
  ${isAdm() && t.status !== 'done' ? assignHtml(t, to) : ''}
  <h3>${L('talk')}</h3><div class="talk">${cs.map(c => c.sys ? `<p class="sys"><b>${esc(c.byName)}</b> ${esc(sysText(c))} <small>${ago(c.at)}</small></p>` : `<div class="cm ${c.by === S.me.id ? 'me' : ''}"><small><b>${esc(c.byName)}</b>${c.role !== 'teacher' ? `, ${L(c.role).toLowerCase()}` : ''} · ${ago(c.at)}</small><p>${esc(c.text)}</p></div>`).join('') || `<p class="sys">${L('noTalk')}</p>`}</div>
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
  ${isAdm() ? `<label>${L('assignTo')}<select name="to"><option value="">${L('later')}</option></select></label>` : ''}
  <div class="acts"><button class="btn p">${L('send')}</button><button type="button" class="btn" data-act="close">${L('cancel')}</button></div></form>`;
  $('form').showModal();
  // Тізім бұрыннан болса бірден, болмаса жүктелген соң толады
  const sel = $('form').querySelector('[name=to]'), fill = () => { if (S.staff && sel.isConnected) sel.innerHTML = staffOpts({}, 'later', sel.value) || sel.innerHTML; };
  if (sel) { fill(); loadStaff().then(fill); }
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

// ---------- қызметкерлер (тек жүйелік әкімшіге) ----------
async function loadStaff() {
  const token = S.token;
  try { const d = await api('staff'); if (token === S.token) { S.staff = d; render(); } }
  catch (e) { if (token !== S.token) return; if (e.message === 'E_AUTH') logout(); toast(L(e.message)); }
}
async function staffAct(action, data, ok) {
  if (busy) return false;
  busy = true; document.body.classList.add('busy'); const token = S.token;
  try { const d = await api(action, data); if (token !== S.token) return false; S.staff = d; render(); if (ok) toast(L(ok)); return true; }
  catch (e) { if (token === S.token) { if (e.message === 'E_AUTH') logout(); toast(L(e.message)); } return false; }
  finally { busy = false; document.body.classList.remove('busy'); }
}
const codeText = c => c.replace(/^(.{5})/, '$1-');
function staffHtml() {
  const d = S.staff; if (!d) return `<p class="empty">${L('loading')}</p>`;
  const group = r => d.users.filter(u => u.role === r).sort((a, b) => a.name.localeCompare(b.name));
  const row = u => `<li>${person(u.id, u.name, `${L('loginW')}: ${u.login}`, 'ex')}${u.id === S.me.id ? '' : `<div class="acts">
    <button class="btn" data-act="reset" data-id="${esc(u.id)}">${L('resetP')}</button>
    <button class="btn" data-act="role" data-id="${esc(u.id)}" data-v="${u.role === 'admin' ? 'helper' : 'admin'}">${L(u.role === 'admin' ? 'toHelper' : 'toAdmin')}</button>
    <button class="btn del" data-act="fire" data-id="${esc(u.id)}">${L(S.fire === u.id ? 'fireSure' : 'fire')}</button></div>`}</li>`;
  return `<div class="staff"><section class="pan"><h2>${L('invT')}</h2><p>${L('invD')}</p>
  ${d.invites.length ? `<ul>${d.invites.map(i => `<li><code>${esc(codeText(i.code))}</code><small>${L('until')} ${new Date(i.until).toLocaleDateString('ru', { day: '2-digit', month: '2-digit', year: 'numeric' })}</small><div class="acts"><button class="btn" data-act="copy" data-v="${esc(codeText(i.code))}">${L('copy')}</button><button class="btn del" data-act="uninvite" data-v="${esc(i.code)}">${L('cancelInv')}</button></div></li>`).join('')}</ul>` : ''}
  <button class="btn p" data-act="invite">${ic('plus')}${L('invNew')}</button></section>
  ${['admin', 'helper'].map(r => `<section class="pan"><h2>${L(r + 's')}</h2>${group(r).length ? `<ul>${group(r).map(row).join('')}</ul>` : `<p>${L('noHelpers')}</p>`}</section>`).join('')}</div>`;
}
// id бос болса – өз паролі, болмаса – қызметкердікі
function openPass(id) {
  const u = id && S.staff.users.find(x => x.id === id);
  $('form').innerHTML = `<header><h2>${L(id ? 'resetP' : 'myPass')}</h2><button class="sq" data-act="close" aria-label="${L('close')}">${ic('x')}</button></header><form id="pf" class="body" data-id="${esc(id)}">
  ${id ? `<p><b>${esc(u.name)}</b>. ${L('resetD')}</p>` : `<label>${L('oldP')}<input type="password" name="old" required autocomplete="current-password"></label>`}
  <label>${L('newP')}<input type="${id ? 'text' : 'password'}" name="password" required minlength="8" maxlength="100" autocomplete="${id ? 'off' : 'new-password'}"></label>
  <p class="err" role="alert"></p><div class="acts"><button class="btn p">${L('save')}</button><button type="button" class="btn" data-act="close">${L('cancel')}</button></div></form>`;
  $('form').showModal();
}
async function savePass(f) {
  const b = f.querySelector('.p'), id = f.dataset.id, token = S.token; b.disabled = true;
  try {
    const d = await api(id ? 'reset' : 'pass', id ? { id, password: f.password.value } : { old: f.old.value, password: f.password.value });
    if (token !== S.token) return;
    if (id) S.staff = d; else { S.token = d.token; ls.set('vsd-sess', d); poll(); }
    $('form').close(); toast(L('tSaved'));
  } catch (e) { if (e.message === 'E_AUTH') { logout(); toast(L('E_AUTH')); } else { f.querySelector('.err').textContent = L(e.message); b.disabled = false; } }
}

// ---------- кіру ----------
let loginMode = '';
function showLogin(mode) {
  const f = $('lf'), last = ls.get('vsd-last') || {}, v = { ...last, ...(f ? Object.fromEntries(new FormData(f)) : {}) };
  // Бұрынғы нұсқада сақталған «admin» рөлі енді қызметкер болып есептеледі
  mode = loginMode = mode === undefined ? (last.role === 'admin' ? 'staff' : last.role || '') : mode;
  const reg = mode === 'reg', inp = (n, max, more = '') => `<label>${L(n)}<input name="${n}" maxlength="${max}" value="${esc(v[n])}" ${more}></label>`;
  const names = `<div class="two">${inp('first', 40, 'autocomplete="given-name"')}${inp('last', 40, 'autocomplete="family-name"')}</div>`;
  const login = inp('loginW', 30, 'autocomplete="username" autocapitalize="none" spellcheck="false"');
  const pass = `<label>${L('password')}<input type="password" name="password" maxlength="100" autocomplete="${reg ? 'new-password' : 'current-password'}" value="${esc(v.password)}"></label>`;
  $('login').innerHTML = `<form id="lf" novalidate><div class="lh">${MARK}${langSw()}</div><div><p class="org">${esc(orgName())}</p><h1>${L(reg ? 'regTitle' : 'loginTitle')}</h1></div>${reg ? `<p>${L('regD')}</p>` : ''}
  ${reg ? '' : `<fieldset class="roles"><legend>${L('whoAre')}</legend>${['teacher', 'staff'].map(r => `<label><input type="radio" name="role" value="${r}" ${mode === r ? 'checked' : ''}><b>${L(r === 'staff' ? 'staffRole' : r)}</b><small>${L(r + 'Sub')}</small></label>`).join('')}</fieldset>`}
  ${reg ? inp('code', 40, 'autocomplete="off" autocapitalize="characters" spellcheck="false"') + names + login + pass + `<p class="hint">${L('regHint')}</p>` : mode === 'staff' ? login + pass : mode === 'teacher' ? `<p>${L('loginDesc')}</p>${names}` : ''}
  <p class="err" id="lerr" role="alert"></p>${mode ? `<button class="btn p">${L(reg ? 'regGo' : 'enter')}</button>` : ''}
  ${reg ? `<button type="button" class="link" data-act="mode" data-v="staff">${L('toLogin')}</button>` : mode === 'staff' ? `<button type="button" class="link" data-act="mode" data-v="reg">${L('toReg')}</button><p class="hint">${L('forgot')}</p>` : ''}
  ${DEMO ? `<p class="demo">${L('demo')}</p>` : ''}</form>`;
  render();
}
async function login(f) {
  const cap = s => s.trim().replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()), d = Object.fromEntries(new FormData(f)), mode = loginMode, err = c => { const e = $('lerr'); if (e) e.textContent = L(c); };
  if (!mode) return err('E_ROLE');
  const first = cap(d.first || ''), last = cap(d.last || ''), name = `${first} ${last}`, ids = ls.get('vsd-ids') || {}, key = name.toLowerCase(), b = f.querySelector('button.p');
  if (mode !== 'staff' && (!first || !last)) return err('E_NAME');
  if (mode !== 'teacher' && (!d.loginW.trim() || !d.password || (mode === 'reg' && !d.code.trim()))) return err('E_DATA');
  if (mode === 'reg' && d.password.length < 8) return err('E_PWSHORT');
  b.disabled = true; b.textContent = L('entering');
  try {
    const r = await (mode === 'teacher' ? api('enter', { name, role: 'teacher', prev: ids[key] }) : mode === 'reg' ? api('register', { name, login: d.loginW, password: d.password, code: d.code }) : api('login', { login: d.loginW, password: d.password }));
    if (mode === 'teacher') { ids[key] = r.token; ls.set('vsd-ids', ids); ls.set('vsd-last', { first, last, role: 'teacher' }); }
    else ls.set('vsd-last', { loginW: d.loginW.trim(), role: 'staff' });
    ls.set('vsd-sess', r); start(r);
  } catch (e) {
    // Ескі Code.gs тіркелуді білмейді, сондықтан E_AUTH қайтарады
    err(e.message === 'E_AUTH' && mode !== 'teacher' ? 'E_OLDSRV' : e.message); if (b.isConnected) { b.disabled = false; b.textContent = L(mode === 'reg' ? 'regGo' : 'enter'); }
  }
}
function start(d) {
  Object.assign(S, { me: d.me, token: d.token, rev: -1, tickets: [], comments: [], ready: false, scope: d.me.role === 'teacher' ? 'mine' : 'all', cat: '', exec: '', q: '', open: null, staff: null, fire: '' });
  known = null; if ($('q')) $('q').value = '';
  $('login').innerHTML = ''; render(); poll(); Snd.check(); if (view() === 'staff') loadStaff();
}
function logout() {
  clearTimeout(pollT); ls.del('vsd-sess'); S.me = null; S.token = ''; known = null;
  document.querySelectorAll('dialog[open]').forEach(d => d.close()); showLogin();
}

// ---------- оқиғалар ----------
const A = {
  lang(v) { LANG = v; ls.set('vsd-lang', v); S.me ? render() : showLogin(loginMode); },
  mode(v) { showLogin(v); }, pass() { openPass(''); }, reset(v, id) { openPass(id); },
  invite() { staffAct('invite'); }, uninvite(v) { staffAct('uninvite', { code: v }); },
  async copy(v) { try { await navigator.clipboard.writeText(v); toast(L('tCopied')); } catch (e) { toast(v); } },
  role(v, id) { staffAct('role', { id, role: v }, 'tSaved'); },
  fire(v, id) { if (S.fire !== id) { S.fire = id; render(); const b = document.querySelector(`[data-act=fire][data-id="${id}"]`); if (b) b.focus(); return; } S.fire = ''; staffAct('fire', { id }, 'tFired'); },
  scope(v) { S.scope = v; render(); }, col(v) { S.col = v; render(); }, new: openForm, bell: openBell, sound: openSound, logout,
  open(v, id) { openT(id); }, close(v, id, b) { b.closest('dialog').close(); }, test() { Snd.play(true); },
  take(v, id) { const t = S.tickets.find(x => x.id === id); if (t) act('take', { id, from: t.assignee }); },
  async status(v) {
    const id = S.open;
    if (!await act('status', { id, status: v }) || v !== 'done') return;
    toast(L('tDone'));
    // Жұмыс бітті: басты бетке қайтамыз. Жіберілмеген хабарлама жазулы тұрса, жоғалмасын деп терезе ашық қалады.
    const ta = $('drawer').querySelector('textarea');
    if (S.open !== id || (ta && ta.value.trim())) return;
    $('drawer').close(); location.hash = ''; scrollTo(0, 0);
  },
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
  if (f.id === 'af') { const t = S.tickets.find(x => x.id === S.open); if (t && await act('assign', { id: t.id, to: f.to.value, from: t.assignee })) toast(L('tAssigned')); return; }
  if (f.id === 'pf') return savePass(f);
  if (f.id === 'cf') { const ta = f.text, text = ta.value; if (!text.trim() || busy) return; ta.value = ''; if (!await act('comment', { id: S.open, text })) { const n = $('drawer').querySelector('textarea'); if (n && !n.value) n.value = text; } }
  if (f.id === 'nf') {
    const b = f.querySelector('.p'); b.disabled = true; b.textContent = L('sending');
    if (await act('create', Object.fromEntries(new FormData(f)))) { const to = f.to && f.to.value; $('form').close();
      // Code.gs ескі болса, create кезіндегі тапсыруды елемейді. Онда тапсыру бөлек сұраумен жіберіледі.
      const t = to && S.tickets.filter(x => x.author === S.me.id).sort((a, b) => b.num - a.num)[0];
      const given = !t || S.comments.some(c => c.t === t.id && c.sys && c.text.startsWith('assign|')) || await act('assign', { id: t.id, to, from: '' });
      if (given) toast(L(to ? 'tSentTo' : 'tSent'));
    } else { b.disabled = false; b.textContent = L('send'); }
  }
});
document.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; render(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'role' && t.form && t.form.id === 'lf') { showLogin(t.value); $('lf').querySelector(`[name=role][value=${t.value}]`).focus(); return; }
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
addEventListener('hashchange', () => { S.fire = ''; render(); if (view() === 'staff') loadStaff(); });
Snd.onLock(on => { $('lock').hidden = !on; $('lock').textContent = L('locked'); });

const sess = ls.get('vsd-sess');
if (sess && sess.me && sess.token) start(sess); else showLogin();
