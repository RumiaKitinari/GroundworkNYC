/* Exercises the real template and APIs using fabricated data only. */
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const port = process.env.GROUNDWORK_TEST_PORT || '5019';
const base = 'http://127.0.0.1:' + port;
const server = spawn(process.env.PYTHON || 'python', ['scripts/browser_fixture.py'], {
  cwd:root, env:{...process.env, GROUNDWORK_TEST_PORT:port}, stdio:['ignore','pipe','pipe'],
});
let serverLog='';
for(const stream of [server.stdout,server.stderr]) stream.on('data',chunk=>serverLog+=chunk);
(async()=>{
  let browser;
  try {
    let ready=false;
    for(let attempt=0;attempt<100;attempt++) {
      try {if((await fetch(base)).ok){ready=true;break;}} catch {}
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    assert(ready,'Fixture server did not start: '+serverLog);
    browser=await chromium.launch({headless:true,
      ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{}),
      args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light'});
    const page=await context.newPage();const errors=[];let searches=0;let chartRequests=0;
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{
      if(new URL(request.url()).pathname==='/api/dashboard') searches++;
      if(request.url().includes('/vendor/chartjs/'))chartRequests++;
    });
    // Network basemaps are not required for deterministic interaction checks.
    await page.route('**/api/osm/tiles/**',route=>route.fulfill({status:200,body:Buffer.alloc(0),contentType:'application/x-protobuf'}));
    await page.goto(base,{waitUntil:'load'});
    await page.keyboard.press('Tab');
    assert(await page.evaluate(()=>!!document.activeElement.closest('#welcomeOverlay')),'Welcome focus escaped');
    assert(await page.locator('.app-frame').evaluate(node=>node.inert));
    const csrf=await page.evaluate(()=>window.GROUNDWORK_CSRF);
    await context.request.post(base+'/auth/guest',{form:{csrf_token:csrf}});
    await page.reload({waitUntil:'load'});
    await page.waitForFunction(()=>!!document.activeElement.closest('#briefOverlay'));
    await page.locator('#briefConceptName').fill('Restaurant');
    await page.locator('#conceptSuggestions [role="option"]').first().click();
    await page.locator('#cuisineSearch').fill('Italian');
    await page.locator('#cuisineSuggestions [role="option"]').first().click();
    await page.locator('#briefPriceTier').selectOption('$$');
    await page.locator('#briefArea').selectOption('Queens');
    await page.locator('#briefForm button[type="submit"]').click();
    await page.waitForFunction(()=>dashboard?.meta?.concept?.cuisine==='italian' && !document.querySelector('#briefOverlay').classList.contains('is-open') && document.querySelector('#dashboardStatus').hidden);
    assert.equal(chartRequests,0,'Chart.js loaded before a chart was requested');
    assert.equal(await page.evaluate(()=>dashboard.transport),'summary-v1');
    const bytes=await page.evaluate(async()=>new TextEncoder().encode(await (await fetch('/api/dashboard?view=summary&borough=Queens&cuisine=italian')).text()).length);
    assert(bytes<40000,'Small-fixture summary exceeded the 40 KB performance budget');
    const target=await page.evaluate(()=>dashboard.locations.find(row=>row._details_loaded===false).id);
    await page.evaluate(()=>selectView('scorecard'));
    await page.locator('#locationSelect').selectOption(target);
    await page.waitForFunction(id=>selectedLocation().id===id && selectedLocation()._details_loaded===true,target);
    await page.waitForFunction(id=>document.querySelector('#selectedName').textContent===allLocations().find(row=>row.id===id).name,target);
    const before=searches;
    await page.evaluate(()=>{for(const value of [22,23,24]){const range=document.querySelector('#rentRange');range.value=value;range.dispatchEvent(new Event('input',{bubbles:true}));}});
    await page.waitForFunction(()=>selectedLocation().rent===24000 && document.querySelector('#dashboardStatus').hidden);
    await page.waitForTimeout(400);
    assert.equal(searches-before,1,'A slider burst should produce one dashboard request');
    await page.locator('#briefEditButton').click();
    await page.waitForFunction(()=>!!document.activeElement.closest('#briefOverlay'));
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(()=>!!document.activeElement.closest('#briefOverlay')));
    await page.locator('#briefSkip').click();
    await page.waitForFunction(()=>document.activeElement.id==='briefEditButton');
    await page.evaluate(()=>selectView('finance'));
    await page.waitForFunction(()=>economicsCharts.length>0);
    assert.equal(chartRequests,1,'Chart.js should load once');
    await page.evaluate(()=>selectView('menu'));
    await page.locator('#menuCustomName').fill('Fabricated regression dish');
    await page.locator('#menuCustomForm button[type="submit"]').click();
    await page.locator('[data-menu-price]').fill('15');
    await page.locator('[data-menu-cost]').fill('5');
    assert.match(await page.locator('[data-menu-difference]').innerText(),/10/);
    await page.evaluate(()=>selectView('advisor'));
    async function ask(message) {
      const count=await page.locator('.advisor-chat-reply').count();
      await page.locator('#advisorChatMessage').fill(message);await page.locator('#advisorChatSend').click();
      await page.waitForFunction(count=>document.querySelectorAll('.advisor-chat-reply').length>count,count);
      await page.waitForFunction(()=>!document.querySelector('#advisorChatSend').disabled);
    }
    await ask('Where should I start looking?');
    await ask('What if I charge $50 per guest?');
    await page.getByRole('button',{name:'Discard preview',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#advisorChatSend').disabled);
    await ask('What if I charge $45 per guest?');
    await page.getByRole('button',{name:'Apply scenario',exact:true}).click();
    await page.getByRole('button',{name:'Undo applied scenario',exact:true}).waitFor();
    for(const width of [390,320]) {
      await page.setViewportSize({width,height:844});
      for(const view of ['discover','scorecard','finance','menu','advisor']) {
        await page.evaluate(view=>selectView(view),view);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow: '+view+' '+width);
      }
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:true,summaryBytes:bytes,chartRequests,checks:'entry, focus, details, debounce, charts, menu costs, Advisor preview/discard/apply, mobile'}));
  } finally {await browser?.close();server.kill('SIGTERM');}
})().catch(error=>{console.error(error);console.error(serverLog.slice(-3000));process.exitCode=1;server.kill('SIGTERM');});
