// Демо режим: сервер орнына браузер жады
const DEMO_KEY = 'vsd-demo';
function demoDb() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch (e) { }
  if (!s || !s.users) s = demoSeed();
  const save = () => localStorage.setItem(DEMO_KEY, JSON.stringify(s));
  s.kv = s.kv || {};
  const db = {
    code: () => Math.random().toString(36).slice(2, 12).toUpperCase(), get: k => s.kv[k] || '', set: (k, v) => { s.kv[k] = v; save(); },
    users: () => JSON.parse(JSON.stringify(s.users)), putUser: u => { s.users = s.users.filter(x => x.id !== u.id).concat(u); save(); }, removeUser: id => { s.users = s.users.filter(u => u.id !== id); save(); },
    now: () => Date.now(), uid: () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36),
    // Демода қорғайтын ештеңе жоқ, сондықтан қарапайым хэш жеткілікті
    sign: t => { let a = 5381, b = 52711; for (const c of t) { a = (a * 33 ^ c.codePointAt(0)) >>> 0; b = (b * 31 + c.codePointAt(0)) >>> 0; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); },
    password: () => 'demo2026', slow() { }, rev: () => s.rev, bump: () => { s.rev++; save(); }, next: () => ++s.num,
    load: () => JSON.parse(JSON.stringify({ tickets: s.tickets, comments: s.comments })),
    put: t => { const i = s.tickets.findIndex(x => x.id === t.id); i < 0 ? s.tickets.push(t) : s.tickets[i] = t; },
    comment: c => s.comments.push(c),
    remove: id => { s.tickets = s.tickets.filter(t => t.id !== id); s.comments = s.comments.filter(c => c.t !== id); }
  };
  if (!s.users.length) [['da0', 'Нұрлан Әбенов', 'admin', 'admin'], ['da1', 'Дана Төлеген', 'dana', 'helper'], ['da2', 'Ерасыл Мұратов', 'erasyl', 'helper']].forEach(([id, name, login, role]) => {
    const u = { id, name, login, role, created: Date.now() }; Core.setPass(db, u, 'demo2026'); db.putUser(u);
  });
  return db;
}
function demoSeed() {
  const H = 36e5, now = Date.now(), P = ['Гүлмира Ахметова', 'Асқар Байжанов', 'Марат Жұмабаев', 'Сәуле Омарова'], X = ['Нұрлан Әбенов', 'Дана Төлеген', 'Ерасыл Мұратов'];
  const rows = [
    ['214', 'proj', 'Проектор қосылмайды', 'high', 'new', 0, -1, .3], ['305', 'net', 'Wi‑Fi әлсіз ұстайды', 'mid', 'new', 1, -1, 2], ['118', 'print', 'Принтер қағазды тартпайды', 'low', 'new', 3, -1, 3],
    ['214', 'board', 'Тақта сенсоры жауап бермейді', 'high', 'work', 0, 0, 5], ['207', 'pc', 'Компьютер баяу жүктеледі', 'mid', 'work', 2, 1, 8], ['401', 'sound', 'Колонкадан дыбыс шықпайды', 'low', 'work', 3, 1, 20],
    ['312', 'pc', 'Пернетақта істен шықты', 'mid', 'wait', 1, 2, 26], ['109', 'proj', 'Проектор шамы күңгірт', 'low', 'wait', 2, 0, 50],
    ['207', 'net', 'Интернет кабелі ажыраған', 'high', 'done', 2, 0, 30, 4], ['305', 'print', 'Картридж ауыстыру', 'low', 'done', 1, 0, 55, 9], ['118', 'pc', 'Windows жаңартуы қатып қалды', 'mid', 'done', 3, 1, 80, 14]
  ];
  const s = { rev: 1, num: rows.length, tickets: [], comments: [], users: [] };
  rows.forEach((r, i) => {
    const c = now - r[7] * H, e = r[6], fin = r[8] ? c + r[8] * H : 0, id = 'd' + i;
    s.tickets.push({ id, num: i + 1, room: r[0], cat: r[1], title: r[2], desc: '', prio: r[3], status: r[4], author: 'dt' + r[5], authorName: P[r[5]], assignee: e < 0 ? '' : 'da' + e, assigneeName: X[e] || '', created: c, updated: fin || c, takenAt: e < 0 ? 0 : c + H / 4, doneAt: fin });
    if (e >= 0) s.comments.push({ id: 'k' + i, t: id, by: 'da' + e, byName: X[e], role: 'admin', text: 'take', sys: 1, at: c + H / 4 });
    if (fin) s.comments.push({ id: 'f' + i, t: id, by: 'da' + e, byName: X[e], role: 'admin', text: 'done', sys: 1, at: fin });
  });
  return s;
}
