/** Сервис-деск сервері. Бұл файлды tools/build.js жинайды, қолмен өзгертпеңіз. */
// Сервер логикасы. Осы код Apps Script-те (Code.gs), демо режимде браузерде және тестте бірдей жүреді.
// db: now() uid() code() sign(s) password() slow() rev() bump() next() load() put(ticket) remove(id) comment(c)
//     users() putUser(u) removeUser(id) get(key) set(key, text)
// Рөлдер: teacher – педагог, helper – әкімші көмекшісі, admin – жүйелік әкімші
var Core = (function () {
  var CATS = ['proj', 'pc', 'net', 'print', 'board', 'sound', 'other'];
  var PRIOS = ['low', 'mid', 'high'];
  var STATUSES = ['new', 'work', 'wait', 'done'];
  var DAY = 864e5, WAIT = 6e5, TRIES = 8;

  function fail(code) { throw new Error(code); }
  function str(v, n) { return String(v === undefined || v === null ? '' : v).trim().slice(0, n); }
  function pick(v, list) { return list.indexOf(v) < 0 ? fail('E_DATA') : v; }

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function user(db, id) { return db.users().filter(function (u) { return u.id === id; })[0]; }
  function isStaff(me) { return me.role === 'admin' || me.role === 'helper'; }

  // Пароль өзі сақталмайды, тек тұзды хэші. Кілті сервердің ішінде, кестеде жоқ.
  function hash(db, salt, pw) {
    var h = salt + '|' + pw;
    for (var i = 0; i < 100; i++) h = db.sign('pw|' + salt + '|' + h);
    return h;
  }
  function setPass(db, u, pw) {
    pw = String(pw || '');
    if (pw.length < 8 || pw.length > 100) fail('E_PWSHORT');
    u.salt = db.uid(); u.hash = hash(db, u.salt, pw);
  }

  // Пароль ауысса, сол адамның бұрынғы сессиялары жарамсыз болады. Рөлі әр сұрауда тізімнен алынады.
  function seal(db, body, u) { return db.sign(body + '|' + (u ? u.hash : '')); }
  function issue(db, kind, id, name, u) {
    var body = [id, kind, db.now() + (u ? 30 : 180) * DAY, encodeURIComponent(name)].join('~');
    return body + '~' + seal(db, body, u);
  }
  function session(db, u) { return { token: issue(db, 'staff', u.id, '', u), me: { id: u.id, role: u.role, name: u.name } }; }
  function auth(db, token) {
    var p = String(token || '').split('~'), u = null;
    if (p.length !== 5 || !(Number(p[2]) > db.now())) fail('E_AUTH');
    if (p[1] === 'staff') u = user(db, p[0]) || fail('E_AUTH');
    else if (p[1] !== 'teacher') fail('E_AUTH');
    if (seal(db, p.slice(0, 4).join('~'), u) !== p[4]) fail('E_AUTH');
    return u ? { id: u.id, role: u.role, name: u.name } : { id: p[0], role: 'teacher', name: decodeURIComponent(p[3]) };
  }
  function fullName(v) {
    var name = str(v, 80).replace(/\s+/g, ' ');
    return name.split(' ').length < 2 ? fail('E_NAME') : name;
  }

  // ---------- кіру ----------
  var doors = {
    enter: function (db, d) {
      if (d.role !== 'teacher') fail('E_AUTH');
      var name = fullName(d.name), id = '';
      // Сол құрылғыдан қайта кірген педагог өз өтінімдерін жоғалтпайды
      try { var old = auth(db, d.prev); if (old.role === 'teacher') id = old.id; } catch (e) { }
      id = id || 't' + db.uid();
      return { token: issue(db, 'teacher', id, name), me: { id: id, role: 'teacher', name: name } };
    },
    login: function (db, d) {
      var login = str(d.login, 30).toLowerCase(), now = db.now();
      var u = db.users().filter(function (x) { return x.login === login; })[0], f = { n: 0, at: 0 };
      if (u) {
        try { f = JSON.parse(db.get('try:' + u.id)) || f; } catch (e) { }
        if (now - f.at > WAIT) f.n = 0;
        if (f.n >= TRIES) fail('E_WAIT');
      }
      if (!u || hash(db, u.salt, String(d.password || '')) !== u.hash) {
        if (u) db.set('try:' + u.id, JSON.stringify({ n: f.n + 1, at: now }));
        db.slow(); fail('E_LOGIN');
      }
      if (f.n) db.set('try:' + u.id, '');
      return session(db, u);
    },
    register: function (db, d) {
      var users = db.users(), inv = invites(db), code = str(d.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
      var name = fullName(d.name), login = str(d.login, 31).toLowerCase(), role = '';
      if (!/^[a-z0-9._-]{3,30}$/.test(login)) fail('E_LOGINBAD');
      if (has(inv, code)) role = 'helper';
      // Бірде-бір жүйелік әкімші жоқ кезде ғана «Баптау» парағындағы код жарайды
      else if (!users.some(function (u) { return u.role === 'admin'; })) {
        var first = String(db.password() || '');
        if (first.length < 8) fail('E_PWSETUP');
        if (String(d.code || '').trim() === first) role = 'admin';
      }
      if (!role) fail('E_CODE');
      if (users.some(function (u) { return u.login === login; })) fail('E_LOGTAKEN');
      // Бұрын осы атпен жұмыс істеген әкімшінің өтінімдері өзінде қалады
      var id = 'a' + db.sign('id|' + name.toLowerCase()).slice(0, 12);
      if (users.some(function (u) { return u.id === id; })) id = 'a' + db.uid();
      var u = { id: id, name: name, login: login, role: role, created: db.now() };
      setPass(db, u, d.password);
      if (role === 'helper') { delete inv[code]; db.set('invites', JSON.stringify(inv)); }
      db.putUser(u);
      return session(db, u);
    }
  };

  // ---------- қызметкерлер ----------
  function invites(db) {
    var all = {}, out = {};
    try { all = JSON.parse(db.get('invites')) || {}; } catch (e) { }
    Object.keys(all).forEach(function (k) { if (all[k] > db.now()) out[k] = all[k]; });
    return out;
  }
  function people(db) {
    var inv = invites(db);
    return {
      users: db.users().map(function (u) { return { id: u.id, name: u.name, login: u.login, role: u.role, created: u.created }; }),
      invites: Object.keys(inv).map(function (k) { return { code: k, until: inv[k] }; })
    };
  }
  function other(db, me, d) { return d.id === me.id ? fail('E_SELF') : user(db, d.id) || fail('E_NOUSER'); }
  // Тек жүйелік әкімшіге. Өзін түсіріп не өшіріп тастай алмайды, сондықтан әкімшісіз қалмайды.
  var bosses = {
    staff: function () { },
    invite: function (db) {
      var inv = invites(db);
      if (Object.keys(inv).length >= 30) fail('E_INVMANY');
      inv[db.code()] = db.now() + 7 * DAY; db.set('invites', JSON.stringify(inv));
    },
    uninvite: function (db, me, d) { var inv = invites(db); delete inv[str(d.code, 40)]; db.set('invites', JSON.stringify(inv)); },
    reset: function (db, me, d) { var u = other(db, me, d); setPass(db, u, d.password); db.putUser(u); db.set('try:' + u.id, ''); },
    role: function (db, me, d) { var u = other(db, me, d); u.role = pick(d.role, ['admin', 'helper']); db.putUser(u); db.bump(); },
    fire: function (db, me, d) { var u = other(db, me, d); db.removeUser(u.id); db.set('try:' + u.id, ''); }
  };
  function ownPass(db, me, d) {
    var u = user(db, me.id) || fail('E_RIGHTS');
    if (hash(db, u.salt, String(d.old || '')) !== u.hash) fail('E_OLD');
    setPass(db, u, d.password); db.putUser(u);
    return session(db, u);
  }

  // ---------- өтінімдер ----------
  function list(db, me) {
    var rev = db.rev(), all = db.load();
    return { me: me, rev: rev, tickets: all.tickets, comments: all.comments };
  }
  function log(db, me, id, text, sys) {
    db.comment({ id: db.uid(), t: id, by: me.id, byName: me.name, role: me.role, text: text, sys: sys ? 1 : 0, at: db.now() });
  }
  function find(db, id) {
    var t = db.load().tickets.filter(function (x) { return x.id === id; })[0];
    return t || fail('E_GONE');
  }

  var actions = {
    create: function (db, me, d) {
      var now = db.now();
      var recent = db.load().tickets.filter(function (t) { return t.author === me.id && now - t.created < 6e5; });
      if (recent.length >= 10) fail('E_MANY');
      var t = {
        id: db.uid(), num: 0, room: str(d.room, 20), cat: pick(d.cat, CATS), title: str(d.title, 90), desc: str(d.desc, 1500),
        prio: pick(d.prio, PRIOS), status: 'new', author: me.id, authorName: me.name, assignee: '', assigneeName: '',
        created: now, updated: now, takenAt: 0, doneAt: 0
      };
      if (!t.room || !t.title) fail('E_DATA');
      // Жүйелік әкімші өтінімді жібере салып, бірден тапсыра алады. Өтінім жазылмай тұрып тексеріледі.
      if (d.to) { if (me.role !== 'admin') fail('E_RIGHTS'); if (d.to !== '*' && !user(db, d.to)) fail('E_NOUSER'); }
      t.num = db.next();
      db.put(t);
      if (d.to) actions.assign(db, me, { id: t.id, to: d.to, from: '' });
    },
    take: function (db, me, d) {
      if (!isStaff(me)) fail('E_RIGHTS');
      var t = find(db, d.id);
      if (t.status === 'done') fail('E_STATE');
      // Екі әкімші бір уақытта басса, біріншісінде қалады
      if (t.assignee !== str(d.from, 40)) fail('E_TAKEN');
      t.assignee = me.id; t.assigneeName = me.name; t.takenAt = t.updated = db.now();
      if (t.status === 'new') t.status = 'work';
      db.put(t); log(db, me, t.id, 'take', true);
    },
    // Жүйелік әкімші өтінімді бір қызметкерге не '*' арқылы бәріне береді. Бәріне берілсе, біріншісі алғанша ашық тұрады.
    assign: function (db, me, d) {
      if (me.role !== 'admin') fail('E_RIGHTS');
      var t = find(db, d.id), all = d.to === '*', u = all ? { id: '', name: '' } : user(db, d.to) || fail('E_NOUSER');
      if (t.status === 'done') fail('E_STATE');
      if (t.assignee !== str(d.from, 40)) fail('E_TAKEN');
      if (!all && t.assignee === u.id) return;
      t.assignee = u.id; t.assigneeName = u.name; t.updated = db.now(); t.takenAt = all ? 0 : t.updated;
      if (all) t.status = 'new'; else if (t.status === 'new') t.status = 'work';
      db.put(t); log(db, me, t.id, 'assign|' + (all ? '*' : u.name), true);
    },
    status: function (db, me, d) {
      var t = find(db, d.id), to = pick(d.status, STATUSES);
      var back = t.author === me.id && t.status === 'done' && to === 'work';
      if (!isStaff(me) && !back) fail('E_RIGHTS');
      if (t.status === to) return;
      if (to === 'new') { t.assignee = t.assigneeName = ''; t.takenAt = 0; }
      else if (!t.assignee && isStaff(me)) { t.assignee = me.id; t.assigneeName = me.name; t.takenAt = db.now(); }
      t.status = to; t.updated = db.now(); t.doneAt = to === 'done' ? t.updated : 0;
      db.put(t); log(db, me, t.id, isStaff(me) ? to : 'return', true);
    },
    comment: function (db, me, d) {
      var t = find(db, d.id), text = str(d.text, 1000);
      if (!text) fail('E_DATA');
      if (!isStaff(me) && t.author !== me.id) fail('E_RIGHTS');
      log(db, me, t.id, text, false);
    },
    remove: function (db, me, d) {
      if (me.role !== 'admin') fail('E_RIGHTS');
      db.remove(find(db, d.id).id);
    }
  };

  function handle(db, req) {
    try {
      req = req || {};
      var data;
      if (has(doors, req.action)) data = doors[req.action](db, req);
      else {
        var me = auth(db, req.token);
        if (req.action === 'list') data = req.rev === db.rev() ? { same: true } : list(db, me);
        else if (req.action === 'pass') data = ownPass(db, me, req);
        else if (has(bosses, req.action)) {
          if (me.role !== 'admin') fail('E_RIGHTS');
          bosses[req.action](db, me, req); data = people(db);
        }
        else if (has(actions, req.action)) {
          actions[req.action](db, me, req); db.bump(); data = list(db, me);
        } else fail('E_DATA');
      }
      return { ok: true, data: data };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }
  return { handle: handle, setPass: setPass, CATS: CATS, PRIOS: PRIOS, STATUSES: STATUSES };
})();
if (typeof module !== 'undefined') module.exports = Core;

// ===== Google Sheets сақтау қабаты =====
var T_COLS = ['num', 'room', 'cat', 'title', 'desc', 'prio', 'status', 'authorName', 'assigneeName', 'created', 'updated', 'takenAt', 'doneAt', 'author', 'assignee', 'id'];
var C_COLS = ['t', 'byName', 'role', 'text', 'sys', 'at', 'by', 'id'];
var U_COLS = ['name', 'login', 'role', 'created', 'hash', 'salt', 'id'];
var DATES = ['created', 'updated', 'takenAt', 'doneAt', 'at'], NUMS = ['num', 'sys'];

function sheet_(name, cols) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (cols) { sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold'); sh.setFrozenRows(1); }
  }
  return sh;
}
function tickets_() { return sheet_('Өтінімдер', T_COLS); }
function comments_() { return sheet_('Талқылау', C_COLS); }

function users_() { return sheet_('Қызметкерлер', U_COLS); }

/** Бірінші рет осыны іске қосыңыз: парақтар мен бірінші әкімшіні тіркеу коды дайындалады. */
function setup() {
  tickets_(); comments_(); users_();
  var sh = sheet_('Баптау');
  sh.getRange('A1').setValue('Бірінші жүйелік әкімшіні тіркеу коды (кемінде 8 таңба)');
  if (!sh.getRange('B1').getValue()) {
    sh.getRange('B1').setNumberFormat('@').setValue(Utilities.getUuid().replace(/-/g, '').slice(0, 10));
    sh.setColumnWidth(1, 280); sh.setColumnWidth(2, 180);
  }
}
/** Кесте қолмен өзгерсе, сайт жаңа деректі алады. */
function onEdit() { bump_(); }

function props_() { return PropertiesService.getScriptProperties(); }
function inc_(key) { var n = Number(props_().getProperty(key) || 0) + 1; props_().setProperty(key, String(n)); return n; }
function bump_() { return inc_('rev'); }
function secret_() {
  var s = props_().getProperty('secret');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props_().setProperty('secret', s); }
  return s;
}
// Алдына ' қойылған мәтін формула немесе күн болып кетпейді
function toRow_(o, cols) {
  return cols.map(function (c) {
    if (DATES.indexOf(c) >= 0) return o[c] ? new Date(o[c]) : '';
    if (NUMS.indexOf(c) >= 0) return o[c];
    return o[c] ? "'" + o[c] : '';
  });
}
function rows_(sh, cols) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map(function (r) {
    var o = {};
    cols.forEach(function (c, i) {
      o[c] = DATES.indexOf(c) >= 0 ? (r[i] instanceof Date ? r[i].getTime() : 0) : NUMS.indexOf(c) >= 0 ? Number(r[i]) || 0 : String(r[i]);
    });
    return o;
  }).filter(function (o) { return o.id; });
}
function rowOf_(sh, cols, id) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  var ids = sh.getRange(2, cols.length, n, 1).getValues();
  for (var i = 0; i < n; i++) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

var DB = {
  now: function () { return Date.now(); },
  uid: function () { return Utilities.getUuid().replace(/-/g, '').slice(0, 14); },
  code: function () { return Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(); },
  get: function (k) { return props_().getProperty(k); },
  set: function (k, v) { if (v) props_().setProperty(k, v); else props_().deleteProperty(k); },
  // Парақ әлі жоқ болса, оқу кезінде ашылмайды: қатар келген сұраулар бір-біріне кедергі жасамасын
  users: function () { return SpreadsheetApp.getActive().getSheetByName('Қызметкерлер') ? rows_(users_(), U_COLS) : []; },
  putUser: function (u) {
    var sh = users_(), r = rowOf_(sh, U_COLS, u.id) || sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, U_COLS.length).setValues([toRow_(u, U_COLS)]);
  },
  removeUser: function (id) { var r = rowOf_(users_(), U_COLS, id); if (r) users_().deleteRow(r); },
  sign: function (s) {
    return Utilities.computeHmacSha256Signature(s, secret_(), Utilities.Charset.UTF_8)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  },
  password: function () { return String(sheet_('Баптау').getRange('B1').getValue()).trim(); },
  slow: function () { Utilities.sleep(1500); },
  rev: function () { return Number(props_().getProperty('rev') || 0); },
  bump: bump_,
  next: function () { return inc_('num'); },
  load: function () { return { tickets: rows_(tickets_(), T_COLS), comments: rows_(comments_(), C_COLS) }; },
  put: function (t) {
    var sh = tickets_(), r = rowOf_(sh, T_COLS, t.id) || sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, T_COLS.length).setValues([toRow_(t, T_COLS)]);
  },
  comment: function (c) {
    var sh = comments_();
    sh.getRange(sh.getLastRow() + 1, 1, 1, C_COLS.length).setValues([toRow_(c, C_COLS)]);
  },
  remove: function (id) {
    var r = rowOf_(tickets_(), T_COLS, id), sh = comments_(), all = sh.getDataRange().getValues();
    if (r) tickets_().deleteRow(r);
    for (var i = all.length - 1; i > 0; i--) if (String(all[i][0]) === id) sh.deleteRow(i + 1);
  }
};

// ===== Telegram: жаңа және тапсырылған өтінім техниктер тобына барады =====
var SITE = 'https://beibit-zhan.github.io/service/';
var TG_CATS = { proj: 'Проектор', pc: 'Компьютер', net: 'Wi‑Fi / желі', print: 'Принтер', board: 'Интерактивті тақта', sound: 'Дыбыс', other: 'Басқа' };
var TG_PRIO = { low: '', mid: '🟠 Маңызды\n', high: '🔴 Шұғыл, сабақ үзіліп жатыр\n' };

function conf_(cell) { return String(sheet_('Баптау').getRange(cell).getValue()).trim(); }
function tg_(method, data) {
  var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + conf_('B2') + '/' + method,
    { method: 'post', contentType: 'application/json', payload: JSON.stringify(data), muteHttpExceptions: true });
  return JSON.parse(r.getContentText());
}
function send_(text) {
  var chat = conf_('B3');
  if (!conf_('B2') || !chat) return null;
  var msg = { chat_id: chat, text: text, reply_markup: { inline_keyboard: [[{ text: 'Сайтты ашу', url: SITE }]] } };
  var r = tg_('sendMessage', msg), moved = r.parameters && r.parameters.migrate_to_chat_id;
  // Топ супертопқа айналса, Telegram оның нөмірін ауыстырады
  if (moved) { msg.chat_id = String(moved); sheet_('Баптау').getRange('B3').setValue(msg.chat_id); r = tg_('sendMessage', msg); }
  return r;
}
// give: өтінімді кім тапсырды. Бос болса – жаңа өтінім.
function notify_(t, give) {
  try {
    var r = send_((give ? '📌 Өтінім тапсырылды №' : '🔧 Жаңа өтінім №') + t.num + '\n' + TG_PRIO[t.prio] +
      (give ? '\nТапсырған: ' + give + '\nКімге: ' + (t.assigneeName || 'барлық көмекшілерге') + '\n' : '') +
      '\n' + t.room + ' каб. · ' + TG_CATS[t.cat] + '\n' + t.title + (t.desc ? '\n' + t.desc.slice(0, 500) : '') + '\n\nЖіберген: ' + t.authorName);
    if (r && !r.ok) console.error('Telegram: ' + r.description);
  } catch (x) { console.error('Telegram хабары жіберілмеді'); }
}
/** Бот кілтін «Баптау» парағының B2 ұяшығына жазып, ботты топқа қосқан соң іске қосыңыз. */
function telegram() {
  var sh = sheet_('Баптау');
  sh.getRange('A2').setValue('Telegram бот кілті'); sh.getRange('A3').setValue('Telegram топ нөмірі (өзі толады)');
  if (!conf_('B2')) throw new Error('«Баптау» парағының B2 ұяшығына бот кілтін жазыңыз');
  if (!conf_('B3')) {
    var u = tg_('getUpdates', {}), chat = null;
    if (!u.ok) throw new Error('Telegram жауабы: ' + u.description);
    u.result.forEach(function (x) {
      var c = (x.message || x.my_chat_member || {}).chat;
      if (c && c.type.indexOf('group') >= 0) chat = c;
    });
    if (!chat) throw new Error('Бот қосылған топ табылмады. Ботты топқа қосып, топқа /start деп жазыңыз да, қайта іске қосыңыз');
    sh.getRange('B3').setValue(String(chat.id));
  }
  var r = send_('✅ Сервис-деск осы топқа қосылды. Жаңа өтінімдер осында келеді.');
  if (!r.ok) throw new Error('Telegram жауабы: ' + r.description);
}

function doPost(e) {
  var req, res, lock = null;
  try {
    req = JSON.parse(e.postData.contents);
    if (['list', 'enter', 'login', 'staff'].indexOf(req.action) < 0) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    res = Core.handle(DB, req);
    if (lock) SpreadsheetApp.flush();
  } catch (x) { res = { ok: false, error: 'E_BUSY' }; }
  finally { if (lock) lock.releaseLock(); }
  // Кезекті ұстап тұрмас үшін хабар құлып ашылған соң жіберіледі. Соңғы нөмір – жаңа өтінім
  if (res.ok && req.action === 'create') notify_(res.data.tickets.reduce(function (a, b) { return a.num > b.num ? a : b; }), req.to ? res.data.me.name : '');
  if (res.ok && req.action === 'assign') notify_(res.data.tickets.filter(function (t) { return t.id === req.id; })[0], res.data.me.name);
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('Сервис-деск сервері жұмыс істеп тұр. Нұсқа: 9142813'); }
