const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const start = html.indexOf('function renderProfile()');
const end = html.indexOf('function setAvatar(e)', start);
if (start < 0 || end < 0) throw new Error('Could not isolate profile renderer');
const source = html.slice(start, end);

function element() {
  const node = {
    children: [], style: {}, className: '', classList: {
      add() {}, remove() {}
    },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    get childElementCount() { return this.children.length; },
    set textContent(value) { this._text = String(value); },
    get textContent() { return this._text || ''; }
  };
  return node;
}
function setup(state) {
  const nodes = {
    goals: element(), remDays: element(), remStatus: element(),
    profileSummary: element(), profileAvatar: element()
  };
  const context = {
    s: state,
    p: () => state.ports.find(x => x.id === state.active) || state.ports[0],
    fmt: n => String(n),
    document: {getElementById: id => nodes[id] || null, createElement: () => element()},
    console,
    Math, Number, String
  };
  vm.runInNewContext(source + ';globalThis.renderProfileTest=renderProfile;globalThis.renderAvatarTest=renderAvatar;', context);
  return {context, nodes};
}

const state = {
  active: 'p2',
  ports: [
    {id:'p1',name:'Основной',items:[{name:'AKR',price:100,qty:1,fav:true}],snap:[]},
    {id:'p2',name:'Ножи',items:[{name:'Butterfly',price:250,qty:2,fav:false}],snap:[]}
  ],
  goals: [{id:'g1',name:'Собрать нож',target:1000}],
  rem: 14, last: 123,
  avatar: 'data:image/jpeg;base64,QUJD'
};
const x = setup(state);
x.context.renderProfileTest();
if (x.nodes.profileSummary.children.length !== 4) throw new Error('Profile summary did not render all four statistics');
if (x.nodes.goals.children.length !== 1) throw new Error('Profile goal was not rendered');
if (!x.nodes.goals.children[0].children[0].children[1].textContent.includes('500 из 1000')) {
  throw new Error('Goal progress did not use active portfolio value and quantities');
}
if (x.nodes.remDays.value !== '14' || !x.nodes.remStatus.textContent.includes('14 дн.')) {
  throw new Error('Reminder settings were not reflected in profile');
}
if (x.nodes.profileAvatar.src !== state.avatar || x.nodes.profileAvatar.alt !== 'Аватар коллекционера') {
  throw new Error('Saved collector avatar was not displayed');
}
x.nodes.profileAvatar.onerror();
if (!x.nodes.profileAvatar.src.startsWith('data:image/svg+xml')) throw new Error('Broken avatar did not fall back to placeholder');

delete state.avatar;
x.context.renderAvatarTest();
if (!x.nodes.profileAvatar.src.startsWith('data:image/svg+xml')) throw new Error('Missing avatar did not show placeholder');

state.goals = [];
x.context.renderProfileTest();
if (!x.nodes.goals.children.length || x.nodes.goals.children[0].textContent !== 'Целей пока нет.') {
  throw new Error('Empty goals state was not displayed');
}
console.log('Profile tests OK: statistics, active-portfolio goal progress, reminder status, saved/missing/broken avatar and empty goals');
