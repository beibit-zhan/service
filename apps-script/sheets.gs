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

function doPost(e) {
  var req, res, lock = null;
  try {
    req = JSON.parse(e.postData.contents);
    if (req.action !== 'list' && req.action !== 'enter') { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    res = Core.handle(DB, req);
    if (lock) SpreadsheetApp.flush();
  } catch (x) { res = { ok: false, error: 'E_BUSY' }; }
  finally { if (lock) lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('Сервис-деск сервері жұмыс істеп тұр.'); }
