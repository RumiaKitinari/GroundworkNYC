const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../demo/static/js/menu_lab.js'), 'utf8');
function environment() { const context = vm.createContext({structuredClone}); vm.runInContext(source, context); return context; }

test('menu contribution excludes unknown costs and prices while retaining losses', () => {
  const context = environment();
  context.items = [{name:'A',price:20,cost:5},{name:'B',price:10,cost:15},{name:'C',price:0,cost:0},{name:'D',price:10,cost:''}];
  const rows = vm.runInContext('menuContribution(items)',context);
  assert.equal(rows.length,2); assert.equal(rows[0].contribution,15); assert.equal(rows[1].contribution,-5);
});
test('duplicate names remain unique and bounded', () => {
  const context=environment(); context.items=[{name:'Rice (Copy)'}];
  assert.equal(vm.runInContext('duplicateDishName("Rice",items)',context),'Rice (Copy 2)');
  assert.equal(vm.runInContext('duplicateDishName("A".repeat(80),[])',context).length,80);
});
test('undo captures only the removed dish rather than unrelated financial state', () => {
  const context=environment();context.planKey=()=> 'menu:lease';context.savedMenu=[{id:'a',name:'Rice'}];
  context.currentPlan=()=>({menu_details:{a:{ingredients:'Rice'}},basket:{a:2},draft:{price:90}});
  vm.runInContext('rememberRemovedMenuItem("a")',context);
  assert.equal(vm.runInContext('removedMenuItem.quantity',context),2);
  assert.equal(vm.runInContext('removedMenuItem.draft',context),undefined);
  context.savedMenu[0].name='Changed';assert.equal(vm.runInContext('removedMenuItem.item.name',context),'Rice');
});
test('cash CSV preserves numeric losses and escapes formula-like scenario names', () => {
  const context=environment();
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../demo/static/js/business_workspace.js'), 'utf8'),context);
  assert.equal(vm.runInContext('businessCsvCell(-4200.5)',context),'"-4200.5"');
  assert.equal(vm.runInContext('businessCsvCell("=HYPERLINK(1)")',context),'"\'=HYPERLINK(1)"');
  assert.equal(vm.runInContext('businessCsvCell(null)',context),'""');
});

test('review filters distinguish missing costs from explicit zero and preserve losses', () => {
  const ctx=environment();
  ctx.items=[{price:'',cost:''},{price:12,cost:''},{price:12,cost:0},{price:12,cost:15},{price:12,cost:12}];
  assert.equal(vm.runInContext('items.filter(x=>menuMatchesReview(x,"unpriced")).length',ctx),1);
  assert.equal(vm.runInContext('items.filter(x=>menuMatchesReview(x,"uncosted")).length',ctx),2);
  assert.equal(vm.runInContext('items.filter(x=>menuMatchesReview(x,"below_cost")).length',ctx),2);
  assert.equal(vm.runInContext('items.filter(x=>menuMatchesReview(x,"all")).length',ctx),5);
});

test('dish feedback reports missing observations and negative ingredient contribution honestly', () => {
  const ctx=environment();ctx.money=x=>'$'+Number(x).toFixed(2);
  assert.equal(vm.runInContext('menuDishFeedback({price:12,cost:""}).difference',ctx),'Unavailable');
  assert.equal(vm.runInContext('menuDishFeedback({price:12,cost:0}).difference',ctx),'$12.00');
  assert.equal(vm.runInContext('menuDishFeedback({price:12,cost:15}).warning',ctx),true);
  assert.equal(vm.runInContext('menuDishFeedback({price:12,cost:15}).difference',ctx),'$-3.00');
  assert.equal(vm.runInContext('menuDishFeedback({price:12,cost:3}).status',ctx),'25.0% ingredient cost');
});
