const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../demo/static/js/dashboard.js'), 'utf8');
const code = source.slice(source.indexOf('function installBoroughHighlight()'), source.indexOf('function propertyFeatureAtPoint('));

function context(enabled, loaded) {
  const visibility = {}, paint = {}, status = {textContent: ''};
  const env = vm.createContext({
    state: {preferredArea: 'Queens'}, highlightBoroughs: enabled,
    document: {querySelector: () => status},
    boroughBoundaryData: {type: 'FeatureCollection', features: []},
    locationMap: {
      getStyle: () => ({layers: []}), isStyleLoaded: () => loaded,
      getLayer: () => ({}), getSource: () => ({}),
      setLayoutProperty: (id, key, value) => {visibility[id] = value;},
      setPaintProperty: (id, key, value) => {paint[`${id}:${key}`] = value;},
    },
    installNycBoundary: () => {},
  });
  vm.runInContext(code, env);
  return {env, visibility, paint, status};
}

test('borough off works while basemap tiles are loading', () => {
  const {env, visibility, status} = context(false, false);
  vm.runInContext('installBoroughHighlight()', env);
  assert.equal(visibility['borough-highlight-fill'], 'none');
  assert.equal(visibility['borough-highlight-line'], 'none');
  assert.equal(status.textContent, '');
});

test('selected briefing borough receives emphasis rather than changing search filters', () => {
  const {env, paint, status} = context(true, true);
  vm.runInContext('installBoroughHighlight()', env);
  assert.deepEqual(JSON.parse(JSON.stringify(paint['borough-highlight-line:line-opacity'])), ['case', ['==', ['get', 'borough'], 'Queens'], 1, .25]);
  assert.match(status.textContent, /Queens highlighted/);
  assert.equal(env.state.preferredArea, 'Queens');
});

test('borough outline excludes internal island-shaped cutouts', () => {
  const {env} = context(true, true);
  const outer = [[0,0],[2,0],[2,2],[0,2],[0,0]];
  const hole = [[.2,.2],[.3,.2],[.3,.3],[.2,.3],[.2,.2]];
  env.boroughBoundaryData = {type:'FeatureCollection',features:[{type:'Feature',properties:{borough:'Queens'},geometry:{type:'Polygon',coordinates:[outer,hole]}}]};
  const sources = new Map();
  env.locationMap.getSource = id => sources.get(id);
  env.locationMap.addSource = (id, value) => sources.set(id, value);
  env.locationMap.addLayer = () => {};
  vm.runInContext('installBoroughHighlight()', env);
  const outline = sources.get('nyc-borough-outlines').data.features[0].geometry;
  assert.equal(outline.type, 'MultiLineString');
  assert.equal(outline.coordinates.length, 1);
  assert.equal(env.boroughBoundaryData.features[0].geometry.coordinates.length, 2);
});
