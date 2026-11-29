const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const start = html.indexOf("const KEY='skinPortfolio.v1'");
const end = html.indexOf('function go(', start);
if (start < 0 || end < 0) throw new Error('Could not isolate storage layer');
const source = html.slice(start, end);

function boot(initial, options = {}) {
  let stored = initial === undefined ? null : JSON.stringify(initial);
  const alerts = [];
  const storage = {
    getItem(key) { if (options.readThrows) throw new Error('read blocked'); return stored; },
    setItem(key, value) { if (options.writeThrows) throw new Error('quota exceeded'); stored = value; }
  };
  const context = {
    localStorage: storage, JSON, Date, Number, Math, Set, Intl,
    render() {}, alert: message => alerts.push(String(message))
  };
  vm.runInNewContext(source + ';globalThis.api={getState:()=>s,setState:v=>{s=v},load,save,portfolio:p};', context);
  return {context, alerts, storage, get stored(){return stored;}};
}

const fixture = {
  active: 'secondary',
  ports: [
    {id:'main',name:'Основной',items:[{id:'rifle',name:'AKR Carbon',price:120,qty:2,fav:true}],snap:[]},
    {id:'secondary',name:'Ножи',items:[{id:'knife',name:'Butterfly',price:500,qty:1}],snap:[]}
  ],
  goals:[{id:'g1',name:'Собрать нож',target:1000}],rem:7,last:123,
  avatar:'data:image/jpeg;base64,QUJD'
};
let run = boot(fixture);
let state = run.context.api.getState();
if (state.active !== 'secondary' || state.ports.length !== 2 || state.ports[0].items[0].qty !== 2) {
  throw new Error('Saved portfolios and items were not loaded correctly');
}
if (state.goals.length !== 1 || state.avatar !== fixture.avatar) throw new Error('Profile data was not restored');

state.ports[1].items.push({id:'new',name:'Новый предмет',price:75,qty:3});
state.goals.push({id:'g2',name:'Новая цель',target:200});
if (!run.context.api.save()) throw new Error('A valid save unexpectedly failed');
const reloaded = run.context.api.load();
if (reloaded.ports[1].items.length !== 2 || reloaded.ports[1].items[1].name !== 'Новый предмет') {
  throw new Error('New collection item did not persist after reload');
}
if (reloaded.goals.length !== 2 || reloaded.active !== 'secondary') {
  throw new Error('Goals or active portfolio did not persist after reload');
}

run = boot(fixture, {writeThrows:true});
const before = JSON.stringify(run.context.api.getState());
run.context.api.getState().ports[0].items[0].price = 99999;
if (run.context.api.save() !== false) throw new Error('Storage write failure was reported as success');
if (JSON.stringify(run.context.api.getState()) !== before) throw new Error('Failed save did not roll back in-memory state');
if (!run.alerts.some(x => x.includes('Не удалось сохранить'))) throw new Error('Failed save warning was not shown');

run = boot(undefined);
if (run.context.api.getState().ports.length !== 1 || run.context.api.getState().active !== 'main') {
  throw new Error('Empty install did not receive a default portfolio');
}
console.log('Storage tests OK: load, multi-portfolio persistence, goals/avatar restore, reload, write failure rollback, first launch');
