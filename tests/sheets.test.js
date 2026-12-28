// Code.gs-ті жасанды Google Sheets-пен тексеру
const test = require('node:test'), A = require('node:assert'), vm = require('vm'), fs = require('fs'), crypto = require('crypto'), path = require('path');
test('Code.gs: setup, өтінім, талқылау, жою', () => {
  const sheets = {}, props = {}, sent = [];
  let reply = () => ({ ok: true, result: {} });
  const mkSheet = () => {
    let d = [];
    const range = (r, c, h = 1, w = 1) => {
      if (typeof r === 'string') return range(+r.slice(1), r.charCodeAt(0) - 64);
      const o = {
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? '')), getValue: () => o.getValues()[0][0],
        setValues: v => { v.forEach((row, i) => row.forEach((x, j) => { while (d.length < r + i) d.push([]); d[r - 1 + i][c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; })); return o; },
        setValue: v => o.setValues([[v]]), setFontWeight: () => o, setNumberFormat: () => o
      }; return o;
    };
    return { getRange: range, getLastRow: () => d.length, getDataRange: () => range(1, 1, d.length, 8), setFrozenRows() { }, setColumnWidth() { }, deleteRow: n => d.splice(n - 1, 1) };
  };
  const ctx = vm.createContext({
    Date, JSON, SpreadsheetApp: { flush() { }, getActive: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = mkSheet() }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => props[k] = v, deleteProperty: k => { delete props[k]; } }) },
    Utilities: { Charset: {}, getUuid: () => crypto.randomUUID(), sleep() { }, computeHmacSha256Signature: (s, k) => [...crypto.createHmac('sha256', k).update(s).digest()].map(b => b > 127 ? b - 256 : b) },
    console: { error() { } }, UrlFetchApp: { fetch: (u, o) => { sent.push([u, JSON.parse(o.payload)]); const x = reply(u, JSON.parse(o.payload)); return { getContentText: () => JSON.stringify(x) }; } },
    LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  const post = r => { const x = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(r) } })); A.ok(x.ok, x.error); return x.data; };
  ctx.setup();
  const pw = sheets['Баптау'].getRange('B1').getValue(); A.equal(pw.length, 10);
  const t = post({ action: 'enter', name: 'Гүл Ахмет', role: 'teacher' }).token, reg = post({ action: 'register', name: 'Нұр Әбен', login: 'nur', password: '=1+1=2ab', code: pw });
  A.equal(reg.me.role, 'admin'); const a = post({ action: 'login', login: 'nur', password: '=1+1=2ab' }).token;
  const code = post({ action: 'invite', token: a }).invites[0].code; A.match(code, /^[0-9A-F]{10}$/);
  const h = post({ action: 'register', name: 'Дана Төлеген', login: 'dana', password: 'password2', code }); A.equal(h.me.role, 'helper');
  A.equal(sheets['Қызметкерлер'].getLastRow(), 3); A.equal(post({ action: 'fire', id: h.me.id, token: a }).users.length, 1); A.equal(sheets['Қызметкерлер'].getLastRow(), 2);
  let r = post({ action: 'create', token: t, room: '012', cat: 'pc', title: '=1+1', prio: 'low' });
  const k = r.tickets[0]; A.equal(k.room, '012'); A.equal(k.title, '=1+1'); A.equal(k.num, 1); A.ok(Math.abs(k.created - Date.now()) < 5000);
  post({ action: 'take', token: a, id: k.id, from: '' });
  r = post({ action: 'comment', token: a, id: k.id, text: 'Дайын' }); A.equal(r.tickets.length, 1); A.equal(r.tickets[0].status, 'work'); A.equal(r.comments.length, 2); A.equal(r.comments[1].text, 'Дайын');
  r = post({ action: 'remove', token: a, id: k.id }); A.equal(r.tickets.length + r.comments.length, 0);

  // Telegram: кілт жоқта ештеңе жіберілмейді
  const mk = (x = {}) => post({ action: 'create', token: t, room: '214', cat: 'proj', title: 'Проектор <b>', prio: 'high', ...x });
  A.equal(sent.length, 0); A.throws(() => ctx.telegram(), /B2/);
  const cfg = sheets['Баптау']; cfg.getRange('B2').setValue('12:KEY');
  mk(); A.equal(sent.length, 0);
  // Топ әлі табылмаса, түсінікті қате; табылса, нөмірі жазылып, сынақ хабар кетеді
  reply = () => ({ ok: true, result: [] }); A.throws(() => ctx.telegram(), /топ/);
  reply = () => ({ ok: false, description: 'Unauthorized' }); A.throws(() => ctx.telegram(), /Unauthorized/);
  reply = u => ({ ok: true, result: /getUpdates/.test(u) ? [{ message: { chat: { id: 5, type: 'private' } } }, { my_chat_member: { chat: { id: -77, type: 'group', title: 'Т' } } }] : {} });
  ctx.telegram(); A.equal(String(cfg.getRange('B3').getValue()), '-77');
  // Жаңа өтінім топқа бір рет барады, басқа әрекеттер үнсіз
  sent.length = 0; r = mk({ title: 'Проектор <b>' }); A.equal(sent.length, 1);
  A.match(sent[0][0], /bot12:KEY\/sendMessage$/); A.equal(sent[0][1].chat_id, '-77'); A.equal(sent[0][1].parse_mode, undefined);
  for (const w of ['214', 'Проектор <b>', 'Гүл Ахмет', 'Шұғыл']) A.ok(sent[0][1].text.includes(w), w);
  const last = r.tickets.reduce((x, y) => x.num > y.num ? x : y); A.ok(sent[0][1].text.includes('№' + last.num));
  post({ action: 'take', token: a, id: last.id, from: '' }); post({ action: 'comment', token: a, id: last.id, text: 'х' }); A.equal(sent.length, 1);
  // Тапсырылған өтінімде кім бергені мен кімге берілгені жазылады
  const c2 = post({ action: 'invite', token: a }).invites[0].code, hh = post({ action: 'register', name: 'Ерен Сақ', login: 'eren', password: 'password3', code: c2 });
  sent.length = 0; const aid = a.split('~')[0];
  post({ action: 'assign', token: a, id: last.id, from: aid, to: hh.me.id }); post({ action: 'assign', token: a, id: last.id, from: hh.me.id, to: '*' }); A.equal(sent.length, 2);
  A.match(sent[0][1].text, /тапсырылды №\d+[\s\S]*Тапсырған: Нұр Әбен\nКімге: Ерен Сақ[\s\S]*Жіберген: Гүл Ахмет/); A.match(sent[1][1].text, /Тапсырған: Нұр Әбен\nКімге: барлық көмекшілерге/);
  const no = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'assign', token: hh.token, id: last.id, from: '', to: '*' }) } })); A.equal(no.error, 'E_RIGHTS'); A.equal(sent.length, 2);
  // Әкімші жібере салып тапсырса, екі емес, бір хабар барады
  post({ action: 'create', token: a, room: '7', cat: 'pc', title: 'Тест', prio: 'low', to: hh.me.id }); A.equal(sent.length, 3); A.match(sent[2][1].text, /тапсырылды №[\s\S]*Тапсырған: Нұр Әбен\nКімге: Ерен Сақ/);
  // Топ супертопқа айналса, жаңа нөмір жазылып, хабар қайта жіберіледі
  reply = (u, p) => p.chat_id === '-77' ? { ok: false, parameters: { migrate_to_chat_id: -100 } } : { ok: true };
  sent.length = 0; mk(); A.equal(sent.length, 2); A.equal(String(cfg.getRange('B3').getValue()), '-100');
  // Telegram істемесе де өтінім сақталады
  reply = () => { throw new Error('down'); }; const n = mk().tickets.length; A.equal(mk().tickets.length, n + 1);
});
