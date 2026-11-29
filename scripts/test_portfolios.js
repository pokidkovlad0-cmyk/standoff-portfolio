const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const switchStart = html.indexOf('function switchPort(v)');
const dialogStart = html.indexOf('function textDialog(', switchStart);
const createStart = html.indexOf('function newPort()', dialogStart);
const end = html.indexOf('function snap()', createStart);
if (switchStart < 0 || dialogStart < 0 || createStart < 0 || end < 0) throw new Error('Could not isolate portfolio management functions');
const source = html.slice(switchStart, dialogStart) + html.slice(createStart, end);

function setup(options = {}) {
  const alerts = [];
  let nextId = 2;
  const state = {
    ports: [{id: '1', name: 'Основной', items: [{id: 'item-1'}], snap: []}],
    active: '1'
  };
  let confirmResult = options.confirm !== false;
  const context = {
    s: state,
    p: () => state.ports.find(x => x.id === state.active) || state.ports[0],
    id: () => String(nextId++),
    save: () => options.saveResult !== false,
    alert: message => alerts.push(String(message)),
    confirm: () => confirmResult,
    textDialog: (title, initial, done) => {
      context.dialog = {title, initial, done};
      if (options.dialogValue !== undefined) done(options.dialogValue);
    }
  };
  vm.runInNewContext(source + ';globalThis.api={switchPort,newPort,renamePort,deletePort};', context);
  return {context, state, alerts, setConfirm: value => {confirmResult = value;}};
}

let x = setup();
x.context.api.switchPort('missing');
if (x.state.active !== '1') throw new Error('Switching to an unknown portfolio changed active selection');

x = setup({dialogValue: 'Второй'});
x.context.api.newPort();
if (x.state.ports.length !== 2 || x.state.active !== '2' || x.state.ports[1].items.length !== 0) {
  throw new Error('New portfolio was not created as an empty active portfolio');
}
if (x.state.ports[0].items.length !== 1) throw new Error('Creating a portfolio modified existing items');

x = setup({dialogValue: 'Новое имя'});
x.context.api.renamePort();
if (x.state.ports[0].name !== 'Новое имя') throw new Error('Portfolio rename failed');

x = setup();
x.context.api.deletePort();
if (x.state.ports.length !== 1 || !x.alerts.some(a => a.includes('последний портфель'))) {
  throw new Error('Deleting the last portfolio was not blocked');
}

x = setup({dialogValue: 'Второй'});
x.context.api.newPort();
x.setConfirm(false);
x.context.api.deletePort();
if (x.state.ports.length !== 2) throw new Error('Cancelled portfolio deletion still deleted data');
x.setConfirm(true);
x.context.api.deletePort();
if (x.state.ports.length !== 1 || x.state.active !== '1' || x.state.ports[0].items.length !== 1) {
  throw new Error('Portfolio deletion did not preserve remaining portfolio and select it');
}

x = setup();
x.state.ports = Array.from({length: 100}, (_, i) => ({id: String(i), name: 'P' + i, items: [], snap: []}));
x.context.api.newPort();
if (x.state.ports.length !== 100 || !x.alerts.some(a => a.includes('100 портфелей'))) {
  throw new Error('Portfolio maximum limit was not enforced');
}
console.log('Portfolio management tests OK: switch, create, rename, delete/cancel, last-portfolio and 100-portfolio safeguards');
