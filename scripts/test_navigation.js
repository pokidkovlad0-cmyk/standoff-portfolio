const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const screensMatch = [...html.matchAll(/<section[^>]*class="[^"]*screen[^"]*"[^>]*id="([^"]+)"/g)];
const screenIds = screensMatch.map(x => x[1]);
const expected = ['home', 'catalog', 'history', 'profile'];
if (JSON.stringify(screenIds) !== JSON.stringify(expected)) {
  throw new Error('Expected exactly four ordered app screens; got ' + screenIds.join(','));
}
if (!html.includes('<nav class="tabs" aria-label="Основная навигация">')) {
  throw new Error('Bottom navigation is missing its accessible label');
}
for (const id of expected) {
  if (!html.includes('data-tab="' + id + '" aria-controls="' + id + '"')) {
    if (id === 'home') {
      if (!html.includes('data-tab="home" aria-controls="home"')) throw new Error('Home tab is not connected to its screen');
    } else throw new Error('Tab is not connected to screen: ' + id);
  }
}

function node(id, tab) {
  const attrs = {};
  const classes = new Set();
  return {
    id, dataset: tab ? {tab} : {},
    classList: {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    setAttribute(k,v) { attrs[k]=v; },
    removeAttribute(k) { delete attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs,k); },
    attr(k) { return attrs[k]; },
    active() { return classes.has('active'); }
  };
}
const screens = expected.map(id => node(id));
const tabs = expected.map(id => node('', id));
const calls = [];
const context = {
  document: {querySelectorAll(selector) { return selector === '.screen' ? screens : selector === '.tab' ? tabs : []; }},
  p: () => ({snap: []}),
  renderCategoryStats: () => calls.push('categoryStats'),
  chart: key => calls.push('chart:' + key),
  renderItems: () => calls.push('items'),
  fillSel: () => calls.push('fillSel'),
  drawItem: () => calls.push('drawItem'),
  drawTotalHistory: () => calls.push('drawTotalHistory'),
  renderProfile: () => calls.push('profile')
};
const start = html.indexOf('function go(id)');
const end = html.indexOf('function switchPort(v)', start);
if (start < 0 || end < 0) throw new Error('Could not isolate navigation function');
vm.runInNewContext(html.slice(start, end) + ';globalThis.goTest=go;', context);

for (const id of expected) {
  calls.length = 0;
  if (context.goTest(id) !== true) throw new Error('Navigation rejected valid screen: ' + id);
  if (screens.filter(x => x.active()).length !== 1 || !screens.find(x => x.id === id).active()) {
    throw new Error('Screen active state incorrect for ' + id);
  }
  if (tabs.filter(x => x.active()).length !== 1 || !tabs.find(x => x.dataset.tab === id).active()) {
    throw new Error('Tab active state incorrect for ' + id);
  }
  if (!tabs.find(x => x.dataset.tab === id).hasAttribute('aria-current') ||
      tabs.find(x => x.dataset.tab === id).attr('aria-current') !== 'page') {
    throw new Error('Current tab accessibility state incorrect for ' + id);
  }
  if (tabs.filter(x => x.hasAttribute('aria-current')).length !== 1) {
    throw new Error('Multiple tabs marked as current');
  }
  const expectedCall = {home:'categoryStats',catalog:'items',history:'fillSel',profile:'profile'}[id];
  if (!calls.includes(expectedCall)) throw new Error('Screen did not refresh its content: ' + id);
}
const before = screens.map(x => x.active()).join(',');
if (context.goTest('missing-screen') !== false) throw new Error('Invalid screen id was not rejected');
if (screens.map(x => x.active()).join(',') !== before) throw new Error('Invalid navigation changed the active screen');
console.log('Screen navigation OK: four screens, refresh hooks, single active tab, accessible current state and invalid-route guard');
