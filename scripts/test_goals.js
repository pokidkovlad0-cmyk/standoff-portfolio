const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const start = html.indexOf('function addGoal()');
const end = html.indexOf('function renderProfile()', start);
if (start < 0 || end < 0) throw new Error('Could not isolate addGoal');
const source = html.slice(start, end);

function run(name, target, saveResult = true) {
  const alerts = [];
  const context = {
    goalNm: {value: name},
    goalVal: {value: target},
    s: {goals: []},
    id: () => 'goal-1',
    save: () => saveResult,
    alert: message => alerts.push(String(message))
  };
  vm.runInNewContext(source + ';globalThis.addGoalTest=addGoal;', context);
  context.addGoalTest();
  return {context, alerts};
}

let result = run('Новая цель', '-50');
if (result.context.s.goals.length !== 0 || !result.alerts.some(x => x.includes('неотрицательным'))) {
  throw new Error('Negative goal target was accepted');
}
result = run('x'.repeat(121), '100');
if (result.context.s.goals.length !== 0 || !result.alerts.some(x => x.includes('120 символов'))) {
  throw new Error('Overlong goal name was accepted');
}
result = run('Мой набор', '2500');
if (result.context.s.goals.length !== 1 || result.context.s.goals[0].target !== 2500) {
  throw new Error('Valid goal was not created');
}
if (result.context.goalNm.value !== '' || result.context.goalVal.value !== '') {
  throw new Error('Inputs were not cleared after successful save');
}
result = run('Не сохранять', '100', false);
if (result.context.goalNm.value !== 'Не сохранять' || result.context.goalVal.value !== '100') {
  throw new Error('Goal form was cleared after failed save');
}
if (!html.includes("Текущий портфель: '")) {
  throw new Error('Goal progress does not identify the active portfolio');
}
console.log('Collector goal tests OK: target validation, name limit, save success/failure, active portfolio scope');
