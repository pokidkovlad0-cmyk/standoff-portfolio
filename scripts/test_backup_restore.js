const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const start = html.indexOf('function restore(e)');
const end = html.indexOf('function renderCategoryStats()', start);
if (start < 0 || end < 0) throw new Error('Could not isolate backup restore function');
const restoreSource = html.slice(start, end);

function runRestore(payload, options = {}) {
  const original = {marker: 'existing-collection'};
  const alerts = [];
  class MockFileReader {
    readAsText(file) {
      this.result = file.content;
      this.onload();
    }
  }
  const context = {
    s: original,
    FileReader: MockFileReader,
    confirm: () => options.confirm !== false,
    alert: message => alerts.push(String(message)),
    saveResult: options.saveResult !== false,
    render: () => {}
  };
  vm.runInNewContext('function save(){ globalThis.savedState = s; return saveResult; }\\n' + restoreSource + ';globalThis.runRestore = restore;', context);
  const target = {files: [{size: options.size ?? Buffer.byteLength(JSON.stringify(payload)), content: JSON.stringify(payload)}], value: 'backup.json'};
  context.runRestore({target});
  return {context, original, alerts, target};
}

const valid = {
  active: 'p1',
  ports: [{id: 'p1', name: 'Основной', items: [], snap: []}],
  goals: [],
  rem: 0,
  last: 0
};
let result = runRestore(valid);
if (!result.context.s || result.context.s.ports?.[0]?.id !== 'p1') throw new Error('Valid backup was not restored');
if (!result.alerts.some(x => x.includes('Резервная копия восстановлена'))) throw new Error('Success confirmation missing');
if (result.target.value !== '') throw new Error('File input was not reset after import');

const invalid = {
  active: 'p1',
  ports: [{id: 'p1', name: 'Повреждённый', items: [{id: 'x', name: 'Bad item', price: -10, qty: 1}]}],
  goals: []
};
result = runRestore(invalid);
if (result.context.s !== result.original) throw new Error('Invalid backup overwrote current collection');
if (!result.alerts.some(x => x.includes('повреждена'))) throw new Error('Invalid backup warning missing');

result = runRestore(valid, {confirm: false});
if (result.context.s !== result.original) throw new Error('Cancelled import changed current collection');

result = runRestore(valid, {size: 20 * 1024 * 1024 + 1});
if (result.context.s !== result.original) throw new Error('Oversized backup changed current collection');
if (!result.alerts.some(x => x.includes('слишком большой'))) throw new Error('Oversized backup warning missing');

result = runRestore(valid, {saveResult: false});
if (result.context.s !== result.original) throw new Error('Failed save did not restore previous collection');

console.log('Backup restore tests OK: valid import, invalid file, cancel, size limit, and save failure');
