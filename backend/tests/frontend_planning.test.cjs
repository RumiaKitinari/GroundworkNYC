const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../demo/static/js/planning.js'), 'utf8');

function environment() {
  const context = vm.createContext({});
  vm.runInContext(source, context);
  return context;
}

test('workspace reconciliation retains remote-only edits without resurrecting local deletions', () => {
  const context=environment();
  context.base={plans:{cafe:{scenarios:{Expected:{price:35},Old:{price:20}},property_ids:['a','b']}}};
  context.remote={plans:{cafe:{scenarios:{Expected:{price:40},Old:{price:20}},property_ids:['a','b']}}};
  context.local={plans:{cafe:{scenarios:{Expected:{price:35}},property_ids:['b']}}};
  const result=JSON.parse(JSON.stringify(vm.runInContext('reconcileWorkspace(base,remote,local)',context)));
  assert.deepEqual(result,{plans:{cafe:{scenarios:{Expected:{price:40}},property_ids:['b']}}});
});

test('same-field conflicts preserve this editor while independent remote fields survive', () => {
  const context=environment();context.base={profile:{company:'Old',display_name:'Chef'}};
  context.remote={profile:{company:'Remote',display_name:'New Name'}};
  context.local={profile:{company:'Local',display_name:'Chef'}};
  const result=JSON.parse(JSON.stringify(vm.runInContext('reconcileWorkspace(base,remote,local)',context)));
  assert.deepEqual(result,{profile:{company:'Local',display_name:'New Name'}});
});

test('lease and purchase financial plans have separate keys', () => {
  const context=environment();context.menuKey=()=> 'groundwork-menu-v2:["chef","Cafe","any","coffee","none"]';context.state={dealType:'lease'};
  const lease=vm.runInContext('planKey()',context);context.state.dealType='purchase';
  assert.notEqual(vm.runInContext('planKey()',context),lease);
});

test('a guest basket requires every selected dish to be priced and costed separately', () => {
  const context=environment();context.syncSavedMenu=()=>{};
  context.savedMenu=[{id:'main',price:'25',cost:'8'},{id:'drink',price:'',cost:''}];
  context.plan={basket:{main:1,drink:1}};
  let result=vm.runInContext('basketSummary(plan)',context);
  assert.equal(result.priced,false);assert.equal(result.costed,false);
  context.savedMenu[1].price='5';result=vm.runInContext('basketSummary(plan)',context);
  assert.equal(result.priced,true);assert.equal(result.price,30);assert.equal(result.costed,false);
});

test('shared dish portions contribute fractional spend and ingredient cost', () => {
  const context=environment();context.syncSavedMenu=()=>{};
  context.savedMenu=[{id:'main',price:20,cost:6},{id:'shared',price:20,cost:4}];
  context.plan={basket:{main:1,shared:.25}};
  const result=vm.runInContext('basketSummary(plan)',context);
  assert.equal(result.price,25);assert.equal(result.cost,7);
  assert.equal(result.quantity,1.25);assert.equal(result.costed,true);
});

test('menu transfer copies known ingredient costs without replacing staffing inputs', () => {
  const context=environment();
  const form={elements:{price:{value:'35'},unit_cost:{value:'12'},labor_hours:{value:'30'}}};
  const status={};context.document={querySelector:selector=>selector==='#economicsLabForm'?form:status};
  context.basketSummary=()=>({priced:true,costed:true,price:25,cost:7});
  context.selectView=()=>{};context.prepareEconomicsLab=()=>{};context.calculateEconomics=()=>{};
  vm.runInContext('useMenuBasket()',context);
  assert.equal(form.elements.price.value,'25.00');assert.equal(form.elements.unit_cost.value,'7.00');
  assert.equal(form.elements.labor_hours.value,'30');
  context.basketSummary=()=>({priced:true,costed:false,price:30,cost:0});
  vm.runInContext('useMenuBasket()',context);
  assert.equal(form.elements.price.value,'30.00');assert.equal(form.elements.unit_cost.value,'7.00');
});
