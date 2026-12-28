// Code.gs-ті жасанды Google Sheets-пен тексеру
const test = require('node:test'), A = require('node:assert'), vm = require('vm'), fs = require('fs'), crypto = require('crypto'), path = require('path');
test('Code.gs: setup, өтінім, талқылау, жою', () => {
  const sheets = {}, props = {};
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
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => props[k] = v }) },
    Utilities: { Charset: {}, getUuid: () => crypto.randomUUID(), sleep() { }, computeHmacSha256Signature: (s, k) => [...crypto.createHmac('sha256', k).update(s).digest()].map(b => b > 127 ? b - 256 : b) },
    LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), ctx);
  const post = r => { const x = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(r) } })); A.ok(x.ok, x.error); return x.data; };
  ctx.setup();
  const pw = sheets['Баптау'].getRange('B1').getValue(); A.equal(pw.length, 10);
  const t = post({ action: 'enter', name: 'Гүл Ахмет', role: 'teacher' }).token, a = post({ action: 'enter', name: 'Нұр Әбен', role: 'admin', password: pw }).token;
  let r = post({ action: 'create', token: t, room: '012', cat: 'pc', title: '=1+1', prio: 'low' });
  const k = r.tickets[0]; A.equal(k.room, '012'); A.equal(k.title, '=1+1'); A.equal(k.num, 1); A.ok(Math.abs(k.created - Date.now()) < 5000);
  post({ action: 'take', token: a, id: k.id, from: '' });
  r = post({ action: 'comment', token: a, id: k.id, text: 'Дайын' }); A.equal(r.tickets.length, 1); A.equal(r.tickets[0].status, 'work'); A.equal(r.comments.length, 2); A.equal(r.comments[1].text, 'Дайын');
  r = post({ action: 'remove', token: a, id: k.id }); A.equal(r.tickets.length + r.comments.length, 0);
});
