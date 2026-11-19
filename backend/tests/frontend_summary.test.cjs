const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../demo/static/js/dashboard.js'), 'utf8');
const template = fs.readFileSync(path.resolve(__dirname, '../../demo/templates/index.html'), 'utf8');

function summary(properties) {
  const ribbon = {};
  const context = vm.createContext({dashboard: {properties, locations: [], comparison: {eligible_count: 690}},
    state: {preferredArea: 'Queens'}, displayNumber: String, escapeHtml: String,
    document: {querySelector: () => ribbon}});
  vm.runInContext(source.slice(source.indexOf('function renderMetrics()'), source.indexOf('function renderLocationSelect()')), context);
  vm.runInContext('renderMetrics()', context);
  return ribbon.innerHTML;
}

test('overview omits zero sourced leads but retains synthetic inventory disclosure', () => {
  const html = summary([{lead_type: 'synthetic'}]);
  assert.doesNotMatch(html, /Sourced property leads/);
  assert.match(html, /Eligible areas/);
  assert.match(html, /Synthetic scenarios/);
  assert.match(html, /not available listings/);
  assert.equal((html.match(/<article/g) || []).length, 2);
});

test('nonzero sourced leads remain visible and distinct from scenarios', () => {
  const html = summary([{lead_type: 'synthetic'}, {lead_type: 'listing'}]);
  assert.match(html, /Sourced property leads/);
  assert.equal((html.match(/<article/g) || []).length, 3);
});

test('overview banner is removed without removing model explanation from analysis', () => {
  assert.doesNotMatch(template, /id="survivalModelStatus"/);
  assert.match(source, /Three-year archive-persistence proxy/);
  assert.match(source, /not verified business survival/);
});
