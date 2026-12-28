/** Сервис-деск сервері. Бұл файлды tools/build.js жинайды, қолмен өзгертпеңіз. */
// Сервер логикасы. Осы код Apps Script-те (Code.gs), демо режимде браузерде және тестте бірдей жүреді.
// db: now() uid() sign(s) password() slow() rev() bump() next() load() put(ticket) remove(id) comment(c)
var Core = (function () {
  var CATS = ['proj', 'pc', 'net', 'print', 'board', 'sound', 'other'];
  var PRIOS = ['low', 'mid', 'high'];
  var STATUSES = ['new', 'work', 'wait', 'done'];
  var DAY = 864e5;

  function fail(code) { throw new Error(code); }
  function str(v, n) { return String(v === undefined || v === null ? '' : v).trim().slice(0, n); }
  function pick(v, list) { return list.indexOf(v) < 0 ? fail('E_DATA') : v; }

  // Әкімші құпиясөзі ауысса, оның бұрынғы сессиялары жарамсыз болады
  function seal(db, body, role) { return db.sign(body + '|' + (role === 'admin' ? db.password() : '')); }
  function issue(db, me) {
    var days = me.role === 'admin' ? 30 : 180;
    var body = [me.id, me.role, db.now() + days * DAY, encodeURIComponent(me.name)].join('~');
    return body + '~' + seal(db, body, me.role);
  }
  function auth(db, token) {
    var p = String(token || '').split('~');
    if (p.length !== 5 || !(Number(p[2]) > db.now())) fail('E_AUTH');
    if (seal(db, p.slice(0, 4).join('~'), p[1]) !== p[4]) fail('E_AUTH');
    return { id: p[0], role: p[1], name: decodeURIComponent(p[3]) };
  }

  function enter(db, d) {
    var name = str(d.name, 80).replace(/\s+/g, ' ');
    if (name.split(' ').length < 2) fail('E_NAME');
    var me = { name: name, role: d.role === 'admin' ? 'admin' : 'teacher' };
    if (me.role === 'admin') {
      var pw = String(db.password() || '');
      if (pw.length < 8) fail('E_PWSETUP');
      if (String(d.password || '').trim() !== pw) { db.slow(); fail('E_PASS'); }
      me.id = 'a' + db.sign('id|' + name.toLowerCase()).slice(0, 12);
    } else {
      // Сол құрылғыдан қайта кірген педагог өз өтінімдерін жоғалтпайды
      try { var old = auth(db, d.prev); if (old.role === 'teacher') me.id = old.id; } catch (e) { }
      me.id = me.id || 't' + db.uid();
    }
    return { token: issue(db, me), me: me };
  }

  function list(db) {
    var rev = db.rev(), all = db.load();
    return { rev: rev, tickets: all.tickets, comments: all.comments };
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
      t.num = db.next();
      db.put(t);
    },
    take: function (db, me, d) {
      if (me.role !== 'admin') fail('E_RIGHTS');
      var t = find(db, d.id);
      if (t.status === 'done') fail('E_STATE');
      // Екі әкімші бір уақытта басса, біріншісінде қалады
      if (t.assignee !== str(d.from, 40)) fail('E_TAKEN');
      t.assignee = me.id; t.assigneeName = me.name; t.takenAt = t.updated = db.now();
      if (t.status === 'new') t.status = 'work';
      db.put(t); log(db, me, t.id, 'take', true);
    },
    status: function (db, me, d) {
      var t = find(db, d.id), to = pick(d.status, STATUSES);
      var back = t.author === me.id && t.status === 'done' && to === 'work';
      if (me.role !== 'admin' && !back) fail('E_RIGHTS');
      if (t.status === to) return;
      if (to === 'new') { t.assignee = t.assigneeName = ''; t.takenAt = 0; }
      else if (!t.assignee && me.role === 'admin') { t.assignee = me.id; t.assigneeName = me.name; t.takenAt = db.now(); }
      t.status = to; t.updated = db.now(); t.doneAt = to === 'done' ? t.updated : 0;
      db.put(t); log(db, me, t.id, me.role === 'admin' ? to : 'return', true);
    },
    comment: function (db, me, d) {
      var t = find(db, d.id), text = str(d.text, 1000);
      if (!text) fail('E_DATA');
      if (me.role !== 'admin' && t.author !== me.id) fail('E_RIGHTS');
      log(db, me, t.id, text, false);
    },
    remove: function (db, me, d) {
      var t = find(db, d.id);
      if (me.role !== 'admin' && !(t.author === me.id && t.status === 'new')) fail('E_RIGHTS');
      db.remove(t.id);
    }
  };

  function handle(db, req) {
    try {
      req = req || {};
      var data;
      if (req.action === 'enter') data = enter(db, req);
      else {
        var me = auth(db, req.token);
        if (req.action === 'list') data = req.rev === db.rev() ? { same: true } : list(db);
        else if (Object.prototype.hasOwnProperty.call(actions, req.action)) {
          actions[req.action](db, me, req); db.bump(); data = list(db);
        } else fail('E_DATA');
      }
      return { ok: true, data: data };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }
  return { handle: handle, CATS: CATS, PRIOS: PRIOS, STATUSES: STATUSES };
})();
if (typeof module !== 'undefined') module.exports = Core;

// ===== Google Sheets сақтау қабаты =====
var T_COLS = ['num', 'room', 'cat', 'title', 'desc', 'prio', 'status', 'authorName', 'assigneeName', 'created', 'updated', 'takenAt', 'doneAt', 'author', 'assignee', 'id'];
var C_COLS = ['t', 'byName', 'role', 'text', 'sys', 'at', 'by', 'id'];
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

/** Бірінші рет осыны іске қосыңыз: парақтар мен әкімші құпиясөзі дайындалады. */
function setup() {
  tickets_(); comments_();
  var sh = sheet_('Баптау');
  if (!sh.getRange('B1').getValue()) {
    sh.getRange('A1').setValue('Әкімші құпиясөзі (кемінде 8 таңба)');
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

// ===== Telegram: жаңа өтінім техниктер тобына барады =====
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
function notify_(t) {
  try {
    var r = send_('🔧 Жаңа өтінім №' + t.num + '\n' + TG_PRIO[t.prio] + '\n' + t.room + ' каб. · ' + TG_CATS[t.cat] + '\n' + t.title +
      (t.desc ? '\n' + t.desc.slice(0, 500) : '') + '\n\nЖіберген: ' + t.authorName);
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
    if (req.action !== 'list' && req.action !== 'enter') { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    res = Core.handle(DB, req);
    if (lock) SpreadsheetApp.flush();
  } catch (x) { res = { ok: false, error: 'E_BUSY' }; }
  finally { if (lock) lock.releaseLock(); }
  // Кезекті ұстап тұрмас үшін хабар құлып ашылған соң жіберіледі. Соңғы нөмір – жаңа өтінім
  if (res.ok && req.action === 'create') notify_(res.data.tickets.reduce(function (a, b) { return a.num > b.num ? a : b; }));
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('Сервис-деск сервері жұмыс істеп тұр.'); }
