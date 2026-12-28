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
