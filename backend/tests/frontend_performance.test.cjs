const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../../demo/static/js/dashboard.js'),'utf8');
const helpers=source.slice(source.indexOf('function scheduleDashboardLoad('),source.indexOf('function allLocations('));

test('budget changes cancel obsolete work and schedule one final search',()=>{
  const timers=new Map();let id=0,aborts=0,loads=0;
  const context=vm.createContext({dashboardInputTimer:null,requestId:1,dashboardController:{abort(){aborts++;}},
    setTimeout(callback,delay){assert.equal(delay,250);timers.set(++id,callback);return id;},clearTimeout(id){timers.delete(id);},loadDashboard(){loads++;}});
  vm.runInContext(helpers,context);
  vm.runInContext('scheduleDashboardLoad();scheduleDashboardLoad();scheduleDashboardLoad();',context);
  assert.equal(timers.size,1);assert.equal(aborts,3);assert.equal(context.requestId,4);
  [...timers.values()][0]();assert.equal(loads,1);
});

function details(response) {
  let calls=0;
  const context=vm.createContext({URLSearchParams,WeakMap,Map,encodeURIComponent,locationDetailRequests:new WeakMap(),dashboardController:null,
    fetch:async()=>{calls++;return{ok:true,json:async()=>response};}});
  vm.runInContext(helpers,context);
  context.source={locations:[{id:'a',_details_loaded:false}],meta:{release_id:'v1'},_detailQuery:'cuisine=italian&view=summary'};
  return {context,calls:()=>calls};
}

test('concurrent area detail requests share one fetch and restore the evidence record',async()=>{
  const {context,calls}=details({release_id:'v1',location:{id:'a',_details_loaded:true,opportunity:77}});
  await vm.runInContext('Promise.all([loadLocationDetails(source,"a"),loadLocationDetails(source,"a")])',context);
  assert.equal(calls(),1);assert.equal(context.source.locations[0].opportunity,77);
  await vm.runInContext('loadLocationDetails(source,"a")',context);assert.equal(calls(),1);
});

test('area evidence from a different release is rejected without mutating the current record',async()=>{
  const {context}=details({release_id:'v2',location:{id:'a',_details_loaded:true,opportunity:99}});
  await assert.rejects(vm.runInContext('loadLocationDetails(source,"a")',context),/evidence changed/);
  assert.equal(context.source.locations[0]._details_loaded,false);
  assert.equal(context.source.locations[0].opportunity,undefined);
});

test('optional charts load once and a failed download can be retried',async()=>{
  const runtime=fs.readFileSync(path.resolve(__dirname,'../../demo/static/js/runtime.js'),'utf8');
  const scripts=[];
  const context=vm.createContext({window:{GROUNDWORK_CHART_URL:'/charts.js'},document:{addEventListener(){},createElement(){return{remove(){}};},head:{append(script){scripts.push(script);}}}});
  vm.runInContext(runtime,context);
  const first=vm.runInContext('ensureCharts()',context),second=vm.runInContext('ensureCharts()',context);
  assert.equal(first,second);assert.equal(scripts.length,1);
  scripts[0].onerror();await assert.rejects(first,/Charts unavailable/);
  const retry=vm.runInContext('ensureCharts()',context);assert.equal(scripts.length,2);
  context.window.Chart=function Chart(){};scripts[1].onload();await retry;
  assert.equal(await vm.runInContext('ensureCharts()',context),context.window.Chart);
});

test('searched areas outside the displayed shortlist remain selectable without duplicating rows',()=>{
  const context=vm.createContext({dashboard:{locations:[{id:'top'}],saved_locations:[],property_locations:[{id:'property-area'}],explored_locations:[{id:'searched'},{id:'top'}]}});
  vm.runInContext(source.slice(source.indexOf('function allLocations('),source.indexOf('function selectedLocation(')),context);
  assert.deepEqual(Array.from(vm.runInContext('allLocations().map(row=>row.id)',context)),['top','property-area','searched']);
});
