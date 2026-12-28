// js/core.js + apps-script/sheets.gs → apps-script/Code.gs
const fs = require('fs'), path = require('path'), r = p => path.join(__dirname, '..', p);
fs.writeFileSync(r('apps-script/Code.gs'), '/** Сервис-деск сервері. Бұл файлды tools/build.js жинайды, қолмен өзгертпеңіз. */\n' +
  fs.readFileSync(r('js/core.js'), 'utf8') + '\n' + fs.readFileSync(r('apps-script/sheets.gs'), 'utf8'));
console.log('Code.gs дайын');
