const test = require('node:test'), A = require('node:assert'), crypto = require('crypto');
const Core = require('../js/core.js');
function mk() {
  let T = [], C = [], n = 0, rev = 0, u = 0, pw = 'password1', clock = 1e12;
  return {
    now: () => clock, uid: () => 'u' + (++u), sign: s => crypto.createHmac('sha256', 'k').update(s).digest('hex'), password: () => pw, setPw: p => pw = p, tick: ms => clock += ms,
    slow() { }, rev: () => rev, bump: () => ++rev, next: () => ++n, load: () => JSON.parse(JSON.stringify({ tickets: T, comments: C })),
    put(t) { T = T.filter(x => x.id !== t.id).concat({ ...t }); }, comment(c) { C.push(c); }, remove(id) { T = T.filter(t => t.id !== id); C = C.filter(c => c.t !== id); }
  };
}
const go = (db, r) => { const x = Core.handle(db, r); if (!x.ok) throw new Error(x.error); return x.data; };
const inn = (db, name, role, extra) => go(db, { action: 'enter', name, role, password: 'password1', ...extra }).token;
const nt = { action: 'create', room: '214', cat: 'proj', title: 'Қосылмайды', prio: 'high' };

test('толық цикл: жіберу, алу, орындау, қайтару', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), a = inn(db, 'Нұр Әбен', 'admin');
  const { tickets: [k] } = go(db, { ...nt, token: t });
  A.equal(k.num, 1); A.equal(k.status, 'new');
  let r = go(db, { action: 'take', id: k.id, from: '', token: a }); A.equal(r.tickets[0].status, 'work'); A.equal(r.tickets[0].assigneeName, 'Нұр Әбен');
  r = go(db, { action: 'status', id: k.id, status: 'done', token: a }); A.ok(r.tickets[0].doneAt);
  r = go(db, { action: 'status', id: k.id, status: 'work', token: t }); A.equal(r.tickets[0].doneAt, 0);
  A.deepEqual(r.comments.map(c => c.text), ['take', 'done', 'return']);
});
test('педагог рұқсатсыз әрекет жасай алмайды', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), o = inn(db, 'Бөтен Адам', 'teacher'), a = inn(db, 'Нұр Әбен', 'admin');
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  A.throws(() => go(db, { action: 'take', id, from: '', token: t }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'status', id, status: 'done', token: t }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'remove', id, token: o }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'comment', id, text: 'x', token: o }), /E_RIGHTS/);
  go(db, { action: 'take', id, from: '', token: a });
  A.throws(() => go(db, { action: 'remove', id, token: t }), /E_RIGHTS/);
});
test('екі әкімші бір өтінімді қатар ала алмайды', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), a = inn(db, 'Нұр Әбен', 'admin'), b = inn(db, 'Дана Төлеген', 'admin');
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  go(db, { action: 'take', id, from: '', token: a });
  A.throws(() => go(db, { action: 'take', id, from: '', token: b }), /E_TAKEN/);
});
test('құпиясөз, жалған және ескірген сессия', () => {
  const db = mk(), a = inn(db, 'Нұр Әбен', 'admin'), t = inn(db, 'Гүл Ахмет', 'teacher');
  A.throws(() => go(db, { action: 'enter', name: 'А Б', role: 'admin', password: 'x' }), /E_PASS/);
  A.throws(() => go(db, { action: 'list', token: t.replace('~teacher~', '~admin~') }), /E_AUTH/);
  A.throws(() => go(db, { action: 'constructor', token: t }), /E_DATA/);
  db.setPw('password2'); A.throws(() => go(db, { action: 'list', token: a }), /E_AUTH/); go(db, { action: 'list', token: t });
  db.tick(181 * 864e5); A.throws(() => go(db, { action: 'list', token: t }), /E_AUTH/);
});
test('қайта кірген педагогтің id-і сақталады, өзгеріс болмаса дерек жіберілмейді', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), t2 = inn(db, 'Гүл Ахмет', 'teacher', { prev: t });
  A.equal(t.split('~')[0], t2.split('~')[0]);
  const r = go(db, { action: 'list', token: t }); A.deepEqual(go(db, { action: 'list', rev: r.rev, token: t }), { same: true });
});
test('өтінім тасқынына шек қойылған', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher');
  for (let i = 0; i < 10; i++) go(db, { ...nt, token: t });
  A.throws(() => go(db, { ...nt, token: t }), /E_MANY/);
});
