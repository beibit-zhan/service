const test = require('node:test'), A = require('node:assert'), crypto = require('crypto');
const Core = require('../js/core.js');
function mk() {
  let U = [], K = {}, T = [], C = [], n = 0, rev = 0, u = 0, pw = 'password1', clock = 1e12;
  return {
    users: () => JSON.parse(JSON.stringify(U)), putUser(x) { U = U.filter(y => y.id !== x.id).concat({ ...x }); }, removeUser(id) { U = U.filter(y => y.id !== id); }, get: k => K[k] || '', set(k, v) { K[k] = v; }, code: () => 'CODE' + (++u),
    now: () => clock, uid: () => 'u' + (++u), sign: s => crypto.createHmac('sha256', 'k').update(s).digest('hex'), password: () => pw, setPw: p => pw = p, tick: ms => clock += ms,
    slow() { }, rev: () => rev, bump: () => ++rev, next: () => ++n, load: () => JSON.parse(JSON.stringify({ tickets: T, comments: C })),
    put(t) { T = T.filter(x => x.id !== t.id).concat({ ...t }); }, comment(c) { C.push(c); }, remove(id) { T = T.filter(t => t.id !== id); C = C.filter(c => c.t !== id); }
  };
}
const go = (db, r) => { const x = Core.handle(db, r); if (!x.ok) throw new Error(x.error); return x.data; };
const inn = (db, name, role, extra) => go(db, { action: 'enter', name, role, ...extra }).token;
// Бірінші тіркелген адам жүйелік әкімші болады, қалғандары шақыру кодымен көмекші болады
const reg = (db, name, login, code, password = 'Pass-' + login) => go(db, { action: 'register', name, login, code, password });
const boss = db => reg(db, 'Нұр Әбен', 'nur', 'password1').token;
const inv = (db, a) => { const x = go(db, { action: 'invite', token: a }).invites; return x[x.length - 1].code; };
const nt = { action: 'create', room: '214', cat: 'proj', title: 'Қосылмайды', prio: 'high' };

test('толық цикл: жіберу, алу, орындау, қайтару', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), a = boss(db);
  const { tickets: [k] } = go(db, { ...nt, token: t });
  A.equal(k.num, 1); A.equal(k.status, 'new');
  let r = go(db, { action: 'take', id: k.id, from: '', token: a }); A.equal(r.tickets[0].status, 'work'); A.equal(r.tickets[0].assigneeName, 'Нұр Әбен');
  r = go(db, { action: 'status', id: k.id, status: 'done', token: a }); A.ok(r.tickets[0].doneAt);
  r = go(db, { action: 'status', id: k.id, status: 'work', token: t }); A.equal(r.tickets[0].doneAt, 0);
  A.deepEqual(r.comments.map(c => c.text), ['take', 'done', 'return']);
});
test('педагог рұқсатсыз әрекет жасай алмайды', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), o = inn(db, 'Бөтен Адам', 'teacher'), a = boss(db);
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  A.throws(() => go(db, { action: 'take', id, from: '', token: t }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'status', id, status: 'done', token: t }), /E_RIGHTS/);
  for (const token of [t, o]) A.throws(() => go(db, { action: 'remove', id, token }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'comment', id, text: 'x', token: o }), /E_RIGHTS/);
  go(db, { action: 'take', id, from: '', token: a });
  A.throws(() => go(db, { action: 'remove', id, token: t }), /E_RIGHTS/);
});
test('екі әкімші бір өтінімді қатар ала алмайды', () => {
  const db = mk(), t = inn(db, 'Гүл Ахмет', 'teacher'), a = boss(db), b = reg(db, 'Дана Төлеген', 'dana', inv(db, a)).token;
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  go(db, { action: 'take', id, from: '', token: a });
  A.throws(() => go(db, { action: 'take', id, from: '', token: b }), /E_TAKEN/);
});
test('жалған және ескірген сессия', () => {
  const db = mk(), a = boss(db), t = inn(db, 'Гүл Ахмет', 'teacher'), id = a.split('~')[0];
  A.throws(() => inn(db, 'А Б', 'admin'), /E_AUTH/);
  for (const bad of [t.replace('~teacher~', '~staff~'), t.replace('~teacher~', '~admin~'), t.replace(/^[^~]+~teacher/, id + '~staff'), a.replace('~staff~', '~teacher~'), '', 'a~b'])
    A.throws(() => go(db, { action: 'list', token: bad }), /E_AUTH/);
  for (const x of ['constructor', 'toString', 'nope']) A.throws(() => go(db, { action: x, token: t }), /E_DATA/);
  db.tick(31 * 864e5); A.throws(() => go(db, { action: 'list', token: a }), /E_AUTH/); go(db, { action: 'list', token: t });
  db.tick(150 * 864e5); A.throws(() => go(db, { action: 'list', token: t }), /E_AUTH/);
});
test('тіркелу: бірінші әкімші кестедегі кодпен, көмекші бір реттік шақыру кодымен', () => {
  const db = mk();
  db.setPw(''); A.throws(() => boss(db), /E_PWSETUP/); db.setPw('password1');
  A.throws(() => reg(db, 'Нұр Әбен', 'nur', 'басқа'), /E_CODE/);
  const a = boss(db); A.equal(go(db, { action: 'list', token: a }).me.role, 'admin');
  A.throws(() => reg(db, 'Қу Адам', 'qu', 'password1'), /E_LOGINBAD/); A.throws(() => reg(db, 'Қу Адам', 'quu', 'password1'), /E_CODE/);
  const c = inv(db, a);
  A.throws(() => reg(db, 'Дана', 'dana', c), /E_NAME/); A.throws(() => reg(db, 'Дана Төлеген', 'NUR', c), /E_LOGTAKEN/); A.throws(() => reg(db, 'Дана Төлеген', 'dana', c, '1234567'), /E_PWSHORT/);
  const h = reg(db, 'Дана Төлеген', ' Dana ', ' ' + c.toLowerCase() + ' ', 'Құпия сөз'); A.equal(h.me.role, 'helper');
  A.throws(() => reg(db, 'Ерен Сақ', 'eren', c), /E_CODE/);
  const c2 = inv(db, a); db.tick(8 * 864e5); A.throws(() => reg(db, 'Ерен Сақ', 'eren', c2), /E_CODE/);
  const c3 = inv(db, a); go(db, { action: 'uninvite', code: c3, token: a }); A.throws(() => reg(db, 'Ерен Сақ', 'eren', c3), /E_CODE/);
  A.equal(go(db, { action: 'login', login: 'DANA', password: 'Құпия сөз' }).me.name, 'Дана Төлеген');
  A.ok(!JSON.stringify(db.users()).includes('Құпия')); A.ok(!/hash|salt/.test(JSON.stringify(go(db, { action: 'staff', token: a }))));
});
test('көмекші өтінім орындайды, бірақ жоя алмайды және қызметкерлерді басқармайды', () => {
  const db = mk(), a = boss(db), h = reg(db, 'Дана Төлеген', 'dana', inv(db, a)), t = inn(db, 'Гүл Ахмет', 'teacher'), aid = a.split('~')[0];
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  go(db, { action: 'take', id, from: '', token: h.token }); go(db, { action: 'comment', id, text: 'х', token: h.token }); go(db, { action: 'status', id, status: 'done', token: h.token });
  A.throws(() => go(db, { action: 'remove', id, token: h.token }), /E_RIGHTS/);
  for (const token of [h.token, t]) for (const action of ['staff', 'invite', 'uninvite', 'reset', 'role', 'fire']) A.throws(() => go(db, { action, id: aid, role: 'helper', password: 'password9', token }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'pass', token: t, old: '', password: 'password9' }), /E_RIGHTS/);
  go(db, { action: 'remove', id, token: a });
});
test('жүйелік әкімші өтінімді таңдаған көмекшіге тапсырады', () => {
  const db = mk(), a = boss(db), h = reg(db, 'Дана Төлеген', 'dana', inv(db, a)), e = reg(db, 'Ерен Сақ', 'eren', inv(db, a)), t = inn(db, 'Гүл Ахмет', 'teacher');
  const id = go(db, { ...nt, token: t }).tickets[0].id;
  for (const token of [t, h.token]) A.throws(() => go(db, { action: 'assign', id, to: e.me.id, from: '', token }), /E_RIGHTS/);
  A.throws(() => go(db, { action: 'assign', id, to: t.split('~')[0], from: '', token: a }), /E_NOUSER/);
  let r = go(db, { action: 'assign', id, to: h.me.id, from: '', token: a }); A.equal(r.tickets[0].assigneeName, 'Дана Төлеген'); A.equal(r.tickets[0].status, 'work'); A.equal(r.comments[0].text, 'assign|Дана Төлеген');
  A.throws(() => go(db, { action: 'assign', id, to: e.me.id, from: '', token: a }), /E_TAKEN/);
  r = go(db, { action: 'assign', id, to: e.me.id, from: h.me.id, token: a }); A.equal(r.tickets[0].assignee, e.me.id);
  r = go(db, { action: 'assign', id, to: '*', from: e.me.id, token: a }); A.equal(r.tickets[0].assignee, ''); A.equal(r.tickets[0].status, 'new'); A.equal(r.tickets[0].takenAt, 0);
  A.throws(() => go(db, { action: 'assign', id, to: '*', from: '', token: h.token }), /E_RIGHTS/);
  go(db, { action: 'take', id, from: '', token: e.token }); A.throws(() => go(db, { action: 'take', id, from: '', token: h.token }), /E_TAKEN/);
  go(db, { action: 'status', id, status: 'done', token: e.token }); A.throws(() => go(db, { action: 'assign', id, to: h.me.id, from: e.me.id, token: a }), /E_STATE/);
});
test('жүйелік әкімші өтінімді жібере салып бірден тапсырады, басқалар тапсыра алмайды', () => {
  const db = mk(), a = boss(db), h = reg(db, 'Дана Төлеген', 'dana', inv(db, a)), t = inn(db, 'Гүл Ахмет', 'teacher');
  for (const token of [t, h.token]) A.throws(() => go(db, { ...nt, token, to: h.me.id }), /E_RIGHTS/);
  A.throws(() => go(db, { ...nt, token: a, to: 'joq' }), /E_NOUSER/); A.equal(go(db, { action: 'list', token: a }).tickets.length, 0);
  let r = go(db, { ...nt, token: a, to: h.me.id }); A.equal(r.tickets[0].assignee, h.me.id); A.equal(r.tickets[0].status, 'work'); A.equal(r.comments[0].text, 'assign|Дана Төлеген');
  r = go(db, { ...nt, token: a, to: '*' }); A.equal(r.tickets[1].assignee, ''); A.equal(r.comments[1].text, 'assign|*');
  r = go(db, { ...nt, token: a, to: '' }); A.equal(r.tickets[2].status, 'new'); A.equal(r.comments.length, 2);
});
test('парольді ауыстыру, қалпына келтіру, рөл және шығару', () => {
  const db = mk(), a = boss(db), h = reg(db, 'Дана Төлеген', 'dana', inv(db, a)), id = h.me.id, aid = a.split('~')[0];
  A.throws(() => go(db, { action: 'pass', token: h.token, old: 'қате', password: 'жаңа-пароль' }), /E_OLD/);
  const h2 = go(db, { action: 'pass', token: h.token, old: 'Pass-dana', password: 'жаңа-пароль' }).token;
  A.throws(() => go(db, { action: 'list', token: h.token }), /E_AUTH/); go(db, { action: 'list', token: h2 });
  go(db, { action: 'reset', id, password: 'уақытша1', token: a }); A.throws(() => go(db, { action: 'list', token: h2 }), /E_AUTH/);
  const h3 = go(db, { action: 'login', login: 'dana', password: 'уақытша1' }).token;
  for (const action of ['reset', 'role', 'fire']) A.throws(() => go(db, { action, id: aid, role: 'helper', password: 'password9', token: a }), /E_SELF/);
  go(db, { action: 'role', id, role: 'admin', token: a }); A.equal(go(db, { action: 'list', token: h3 }).me.role, 'admin');
  go(db, { action: 'fire', id, token: a }); A.throws(() => go(db, { action: 'list', token: h3 }), /E_AUTH/); A.throws(() => go(db, { action: 'login', login: 'dana', password: 'уақытша1' }), /E_LOGIN/);
});
test('пароль теруге шек: 8 қатеден соң 10 минут күту', () => {
  const db = mk(); boss(db); const l = p => go(db, { action: 'login', login: 'nur', password: p });
  for (let i = 0; i < 8; i++) A.throws(() => l('x'), /E_LOGIN/);
  A.throws(() => l('Pass-nur'), /E_WAIT/); db.tick(601e3); l('Pass-nur');
  A.throws(() => go(db, { action: 'login', login: 'joq', password: 'x' }), /E_LOGIN/);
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
