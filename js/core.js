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
