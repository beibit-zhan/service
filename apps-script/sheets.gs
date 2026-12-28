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
function doGet() { return ContentService.createTextOutput('Сервис-деск сервері жұмыс істеп тұр. Нұсқа: __VER__'); }
