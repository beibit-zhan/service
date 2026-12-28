// js/core.js + apps-script/sheets.gs → apps-script/Code.gs
const fs = require('fs'), path = require('path'), r = p => path.join(__dirname, '..', p);
const code = ['js/core.js', 'apps-script/sheets.gs'].map(p => fs.readFileSync(r(p), 'utf8').replace(/\r\n/g, '\n')).join('\n');
// Нұсқа – кодтың ізі. /exec сілтемесін браузерде ашса, жарияланған нұсқа көрінеді.
const ver = require('crypto').createHash('sha256').update(code).digest('hex').slice(0, 7);
fs.writeFileSync(r('apps-script/Code.gs'), '/** Сервис-деск сервері. Бұл файлды tools/build.js жинайды, қолмен өзгертпеңіз. */\n' + code.replace('__VER__', ver));
console.log('Code.gs дайын, нұсқа ' + ver);
