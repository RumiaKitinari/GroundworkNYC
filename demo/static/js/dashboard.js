let dashboard = null;
let sampleMode = true;
let selectedId = null;
let activeLayer = "opportunity";
let activeHeatMetric = "";
const heatmapTitles = {concept_demand:"Concept Demand",location_score:"Location Fit",demand:"Area Demand",customer_fit:"Customer Fit",access:"Accessibility",inverse_walkability:"Inverse Walkability (Customer Access)",walkability:"Walkability",competition_balance:"Competition Balance",market_gap:"Cuisine Supply",economics:"Commercial Fit"};
let economicsCharts = [];
let economicsRequestId = 0;
let economicsContext = "";
let economicsResult = null;
let economicsInputTimer = null;
let mapInventory = "properties";
let selectedPropertyId = null;
let OVERVIEW_RESULT_LIMIT = [5, 10, 15, 20, 25, 30, 35].includes(Number(localStorage.getItem("groundwork-result-limit"))) ? Number(localStorage.getItem("groundwork-result-limit")) : 5;
let propertyMapData = null;
let nycBoundaryData = null;
let boroughBoundaryData = null;
let boroughBoundaryPending = false;
let boroughBoundaryRetryAfter = 0;
let highlightBoroughs = true;
let nycBoundaryPending = false;
let nycBoundaryRetryAfter = 0;
let activeView = "discover";
let requestId = 0;
let dashboardController = null;
let dashboardInputTimer = null;
const locationDetailRequests = new WeakMap();
let detailRenderRequest = null;
let locationMap = null;
let mapSizeObserver = null;
let mapMarkers = [];
let mapPopup = null;
let restaurantPopup = null;
let restaurantDataPromise = null;
let restaurantStyleRevision = 0;
let showExistingRestaurants = localStorage.getItem("groundwork-show-restaurants") === "true";
let mapDataset = "";
let mapViewRequestId = 0;
let hovered3DFeatureId = "";
let pinned3DFeature = false;
let activeBasemap = "streets";
const mapLimits = {
  streets: {bounds: [[-74.55, 40.43], [-73.37, 41.02]], minZoom: 10},
  aerial: {bounds: [[-74.30, 40.47], [-73.60, 41.00]], minZoom: 9.7},
  buildings3d: {bounds: [[-74.30, 40.47], [-73.60, 41.00]], minZoom: 9.7},
};
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
let dashboardThemeChoice = ["light", "dark"].includes(localStorage.getItem("groundwork-theme")) ? localStorage.getItem("groundwork-theme") : "system";
let currentTheme = dashboardThemeChoice === "system" ? (systemTheme.matches ? "dark" : "light") : dashboardThemeChoice;
let savedIds = [];
let savedKey = "";
const competitionCache = new Map();
const catchmentCache = new Map();
const customerAccessCache = new Map();
let customerAccessRequest = 0;
let competitionRequest = 0;
let propertyView = "opportunities";
let propertyVisible = 12;
const hexCache = new Map();
let hexRequestId = 0;
let hoveredHexId = null;
const menuSections = ["Starters", "Mains", "Sides", "Desserts", "Drinks"];
let menuCatalog = null;
let menuCatalogKey = "";
let menuRequestId = 0;
let menuSavedKey = "";
let savedMenu = [];
let menuView = "plan";

const VECTOR_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

async function buildingMapStyle() {
  const response = await fetch(VECTOR_STYLE_URL, {mode: "cors"});
  if (!response.ok) throw new Error("3D street style unavailable");
  const style = await response.json();
  if (style.version !== 8 || style.sources?.openmaptiles?.type !== "vector" ||
      !style.layers?.some(layer => layer.source === "openmaptiles" && layer["source-layer"] === "building")) {
    throw new Error("3D building geometry unavailable");
  }
  style.glyphs ||= `${window.location.origin}/static/fonts/{fontstack}/{range}.pbf`;
  style.layers = style.layers.filter(layer => layer.type !== "raster");
  Object.keys(style.sources).forEach(id => {if (style.sources[id].type === "raster") delete style.sources[id];});
  const firstLabel = style.layers.findIndex(layer => layer.type === "symbol");
  style.layers.splice(firstLabel < 0 ? style.layers.length : firstLabel, 0, {
    id: "nyc-buildings-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14.5,
    filter: ["all", [">", ["to-number", ["get", "render_height"], 0], 0], ["!=", ["get", "hide_3d"], true]],
    paint: {"fill-extrusion-color": "#7fa8d3", "fill-extrusion-height": ["to-number", ["get", "render_height"], 0],
      "fill-extrusion-base": ["to-number", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.76},
  });
  style.layers.splice(firstLabel < 0 ? style.layers.length : firstLabel + 1, 0, {
    id: "nyc-pois-3d", type: "circle", source: "openmaptiles", "source-layer": "poi", minzoom: 16,
    filter: ["has", "name"], paint: {"circle-color": "#28b9b6", "circle-opacity": 0.82,
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 16, 2.5, 18, 4],
      "circle-stroke-color": "#102a33", "circle-stroke-width": 1},
  });
  return style;
}

function mapStyle(view) {
  if (view === "aerial") return {
    version: 8,
    glyphs: `${window.location.origin}/static/fonts/{fontstack}/{range}.pbf`,
    sources: {imagery: {type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, maxzoom: 19, attribution: 'Imagery &copy; <a href="https://www.esri.com/">Esri</a> and its data providers'}},
    layers: [{id: "imagery", type: "raster", source: "imagery"}],
  };
  const source = "osm";
  const vector = (id, sourceLayer, type, paint, layout = {}) => ({id, source, "source-layer": sourceLayer, type, paint, layout});
  const dark = currentTheme === "dark";
  const colors = dark ? {background: "#172125", land: "#20362e", park: "#2a5b42", forest: "#27503e", grass: "#31533f", residential: "#253337", water: "#244c5a", waterLine: "#367084", street: "#8b9b97", building: "#465357", buildingOutline: "#687574", label: "#e5f0eb", halo: "#19272a"} : {background: "#eef2f0", land: "#e7eee8", park: "#cde4ce", forest: "#bcdabb", grass: "#d7e9d2", residential: "#edf0eb", water: "#b9d9e3", waterLine: "#a0cad7", street: "#ffffff", building: "#d9d5cd", buildingOutline: "#c5c7c1", label: "#38515a", halo: "#f5f6f2"};
  return {
    version: 8,
    glyphs: `${window.location.origin}/static/fonts/{fontstack}/{range}.pbf`,
    sources: {osm: {type: "vector", tiles: [`${window.location.origin}/api/osm/tiles/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: 14, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="https://www.geofabrik.de/">Geofabrik</a>'}},
    layers: [
      {id: "background", type: "background", paint: {"background-color": colors.background}},
      vector("land", "land", "fill", {"fill-color": ["match", ["get", "kind"], "park", colors.park, "forest", colors.forest, "grass", colors.grass, "cemetery", colors.park, "residential", colors.residential, colors.land]}),
      vector("ocean", "ocean", "fill", {"fill-color": colors.water}),
      vector("water", "water_polygons", "fill", {"fill-color": colors.water}),
      vector("water-lines", "water_lines", "line", {"line-color": colors.waterLine, "line-width": 1}),
      vector("street-areas", "street_polygons", "fill", {"fill-color": colors.street}),
      vector("buildings", "buildings", "fill", {"fill-color": colors.building, "fill-outline-color": colors.buildingOutline}),
      vector("streets", "streets", "line", {"line-color": colors.street, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1, 14, 2, 18, 5]}),
      vector("street-labels", "street_labels", "symbol", {"text-color": colors.label, "text-halo-color": colors.halo, "text-halo-width": 1.3}, {"symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Open Sans Regular"], "text-size": 11}),
      vector("places", "place_labels", "symbol", {"text-color": colors.label, "text-halo-color": colors.halo, "text-halo-width": 1.5}, {"text-field": ["get", "name"], "text-font": ["Open Sans Regular"], "text-size": 12}),
    ],
  };
}

function applyMapLimits(view) {
  const limits = mapLimits[view];
  locationMap.setMaxBounds(limits.bounds);
  locationMap.setMinZoom(limits.minZoom);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function destinationForView(view) {
  if (["scorecard", "access", "whitespace"].includes(view)) return "analyze";
  if (["lease", "finance", "menu", "workspace"].includes(view)) return "plan";
  if (["reports", "layers"].includes(view)) return "report";
  if (["compare", "advisor", "settings"].includes(view)) return view;
  return "explore";
}
const destinationLastView = {explore:"discover", analyze:"scorecard", compare:"compare", plan:"lease", report:"reports", advisor:"advisor"};

function renderAnalysisNavigation() {
  const destination = destinationForView(activeView);
  if (destination !== "settings") destinationLastView[destination] = activeView;
  document.querySelectorAll("[data-destination]").forEach(button => button.setAttribute("aria-current", button.dataset.destination === destination ? "page" : "false"));
  document.querySelectorAll("[data-destination-group]").forEach(group => group.hidden = group.dataset.destinationGroup !== destination);
  document.querySelector(".contextual-nav").hidden = !["analyze","plan","report"].includes(destination);
  const nav = document.querySelector("#analysisNavigation");
  nav.hidden = !dashboard || ["discover", "settings", "layers"].includes(activeView);
  if (!dashboard) return;
  document.querySelector("#analysisLocationName").textContent = selectedLocation().name;
  const save = document.querySelector("#saveAnalysisLocation");
  save.textContent = savedIds.includes(selectedId) ? "Saved to compare ✓" : "Save to compare";
  save.setAttribute("aria-pressed", String(savedIds.includes(selectedId)));
}

function selectView(view) {
  activeView = view;
  if (dashboard && selectedLocation()._details_loaded === false) { hydrateSelectedLocation(); return; }
  document.querySelectorAll(".feature-tab").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === view);
    button.setAttribute("aria-current", button.dataset.view === view ? "page" : "false");
  });
  document.querySelectorAll(".nav-group").forEach(group => group.classList.toggle("has-active-tab", !!group.querySelector(".is-active")));
  document.querySelector(`.feature-tab[data-view="${view}"]`)?.scrollIntoView({block: "nearest", inline: "nearest"});
  renderConceptChrome();
  renderPanels();
  if (view === "advisor") syncAdvisorChatScope();
  if (view !== "advisor" && advisorPreview === "sample") initializeDashboardModules({showBrief: false});
  if (view === "menu") loadMenuSuggestions();
  if (view === "access") renderCustomerAccess();
  if (view === "finance") prepareEconomicsLab();
  if (view === "reports" && dashboard) renderReports();
  if (dashboard) renderTeamExplorers();
  if (view === "workspace" && dashboard) prepareBusinessWorkspace();
}

function shortlistKey() {
  const parts = [normalizeConceptText(conceptName()), state.profile, state.cuisine, state.dietary];
  return `groundwork-shortlist:${JSON.stringify(accountOwner ? [accountOwner, ...parts] : parts)}`;
}

const accountOwner = window.GROUNDWORK_ACCESS === "account" ? window.GROUNDWORK_MENU_OWNER : null;
const BRIEF_STORAGE_KEY = accountOwner ? `groundwork-active-brief-v1:${accountOwner}` : "groundwork-active-brief-v1";
const BRIEFS_STORAGE_KEY = `groundwork-saved-briefs-v1:${accountOwner || "guest"}`;
const briefFields = ["ideaChoice", "conceptName", "profile", "rentCap", "dealType", "preferredArea", "cuisine", "averageCheck", "priceMode", "priceTier", "dietary", "description", "purchaseBudget", "otherFixedCosts", "variableCostPct", "operatingDays", "serviceStyle", "audience", "daypart", "sortBy"];

function restoreBrief() {
  try {
    const saved = JSON.parse(localStorage.getItem(BRIEF_STORAGE_KEY) || "null");
    if (!saved || typeof saved.conceptName !== "string") return false;
    state.ideaChoice = typeof saved.ideaChoice === "string" ? saved.ideaChoice : "";
    briefFields.forEach(key => {
      if (typeof saved[key] === typeof state[key]) state[key] = saved[key];
    });
    sampleMode = false;
    return true;
  } catch {
    return false;
  }
}

function persistBrief() {
  if (sampleMode || !state.conceptName.trim()) return;
  const brief = Object.fromEntries(briefFields.map(key => [key, state[key]]));
  const previous = localStorage.getItem(BRIEF_STORAGE_KEY);
  localStorage.setItem(BRIEF_STORAGE_KEY, JSON.stringify(brief));
  const briefs = readStoredBriefs().filter(row => briefIdentity(row) !== briefIdentity(brief));
  briefs.unshift(brief);
  const storedBriefs = JSON.stringify(briefs.slice(0, 50));
  const previousBriefs = localStorage.getItem(BRIEFS_STORAGE_KEY);
  localStorage.setItem(BRIEFS_STORAGE_KEY, storedBriefs);
  renderSavedBriefs();
  if (previous !== JSON.stringify(brief) || previousBriefs !== storedBriefs) queueWorkspaceSync();
}

function syncSavedLocations() {
  const key = shortlistKey();
  if (key !== savedKey) {
    savedKey = key;
    try {
      let stored = JSON.parse(localStorage.getItem(key) || "null");
      if (!stored) {
        const prefix = accountOwner ? [accountOwner, normalizeConceptText(conceptName()), state.profile, state.cuisine, state.dietary] :
          [normalizeConceptText(conceptName()), state.profile, state.cuisine, state.dietary];
        stored = [];
        for (let index = 0; index < localStorage.length; index++) {
          const oldKey = localStorage.key(index);
          const parts = ownerOfStorageKey(oldKey, "groundwork-shortlist:");
          if (parts?.length > prefix.length && prefix.every((value, partIndex) => value === parts[partIndex])) {
            const oldIds = storedObject(oldKey);
            if (Array.isArray(oldIds)) stored.push(...oldIds);
          }
        }
        stored = [...new Set(stored)].slice(0, 4);
      }
      savedIds = Array.isArray(stored) ? stored.filter(id => typeof id === "string") : [];
    } catch {
      savedIds = [];
    }
  }
  const stored = JSON.stringify(savedIds);
  if (localStorage.getItem(savedKey) !== stored) {
    localStorage.setItem(savedKey, stored);
    queueWorkspaceSync();
  }
}

function toggleSavedLocation(id) {
  if (savedIds.includes(id)) savedIds = savedIds.filter(value => value !== id);
  else if (savedIds.length < 4) savedIds.push(id);
  else {
    const status = document.querySelector("#dashboardStatus");
    status.textContent = "Compare Up To Four Locations. Remove One To Save Another.";
    status.hidden = false;
    return;
  }
  localStorage.setItem(savedKey, JSON.stringify(savedIds));
  queueWorkspaceSync();
  renderAll();
}

const state = {
  conceptName: "",
  ideaChoice: "",
  profile: "restaurant",
  rentCap: 18000,
  dealType: "lease",
  preferredArea: "",
  cuisine: "any",
  averageCheck: 35,
  priceMode: "tier",
  priceTier: "$$",
  dietary: "none",
  description: "",
  purchaseBudget: 3000000,
  otherFixedCosts: "",
  variableCostPct: "",
  operatingDays: "26",
  serviceStyle: "casual",
  audience: "residents",
  daypart: "all_day",
  sortBy: "opportunity",
};
const PRICE_DEFAULTS = {"$": 18, "$$": 35, "$$$": 65, "$$$$": 110};
let availableConceptImages = {};
let workspaceReady = false;
let workspaceInitialization;
let workspaceRevision = 0;
let workspaceSyncing = false;
let workspaceSyncTimer = null;
let workspaceEditVersion = 0;
let workspaceBaseline = null;

function briefIdentity(brief) {
  return [normalizeConceptText(brief.conceptName || ""), brief.cuisine, brief.profile, brief.dietary, brief.dealType].join("|");
}

function readStoredBriefs() {
  try {
    const rows = JSON.parse(localStorage.getItem(BRIEFS_STORAGE_KEY) || "[]");
    return Array.isArray(rows) ? rows.filter(row => row && typeof row.conceptName === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}

function storedObject(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); }
  catch { return null; }
}

function ownerOfStorageKey(key, prefix) {
  if (!key.startsWith(prefix)) return null;
  try {
    const parts = JSON.parse(key.slice(prefix.length));
    return Array.isArray(parts) ? parts : null;
  } catch {
    return null;
  }
}

function workspaceSnapshot() {
  const shortlists = {};
  const menus = {};
  if (accountOwner) {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      const shortlistParts = ownerOfStorageKey(key, "groundwork-shortlist:");
      const menuParts = ownerOfStorageKey(key, "groundwork-menu-v2:");
      const value = storedObject(key);
      if (shortlistParts?.[0] === accountOwner && Array.isArray(value)) shortlists[key] = value.slice(0, 4);
      if (menuParts?.[0] === accountOwner && Array.isArray(value)) menus[key] = value.slice(0, 100);
    }
  }
  return {
    active_brief: storedObject(BRIEF_STORAGE_KEY),
    briefs: readStoredBriefs(),
    shortlists,
    menus,
    plans: storedObject(`groundwork-plans:${accountOwner || "guest"}`) || {},
    profile: storedObject(`groundwork-profile:${accountOwner || "guest"}`) || {},
  };
}

function applyWorkspace(workspace) {
  for (let index = localStorage.length - 1; index >= 0; index--) {
    const key = localStorage.key(index);
    if (ownerOfStorageKey(key, "groundwork-shortlist:")?.[0] === accountOwner ||
        ownerOfStorageKey(key, "groundwork-menu-v2:")?.[0] === accountOwner) localStorage.removeItem(key);
  }
  if (workspace.active_brief) localStorage.setItem(BRIEF_STORAGE_KEY, JSON.stringify(workspace.active_brief));
  else localStorage.removeItem(BRIEF_STORAGE_KEY);
  localStorage.setItem(BRIEFS_STORAGE_KEY, JSON.stringify(workspace.briefs || []));
  for (const [prefix, entries] of [["groundwork-shortlist:", workspace.shortlists], ["groundwork-menu-v2:", workspace.menus]]) {
    for (const [key, value] of Object.entries(entries || {})) {
      if (ownerOfStorageKey(key, prefix)?.[0] === accountOwner) localStorage.setItem(key, JSON.stringify(value));
    }
  }
  localStorage.setItem(`groundwork-plans:${accountOwner || "guest"}`, JSON.stringify(workspace.plans || {}));
  localStorage.setItem(`groundwork-profile:${accountOwner || "guest"}`, JSON.stringify(workspace.profile || {}));
  const profileForm = document.querySelector("#businessProfileForm");
  if (profileForm) for (const field of ["display_name", "company"]) profileForm.elements.namedItem(field).value = workspace.profile?.[field] || "";
  savedKey = "";
  menuSavedKey = "";
}

function mergeWorkspaces(base, incoming) {
  const briefs = [...(incoming.briefs || []), ...(base.briefs || [])];
  const seen = new Set();
  return {
    active_brief: incoming.active_brief || base.active_brief || null,
    plans: {...base.plans, ...incoming.plans},
    profile: {...base.profile, ...incoming.profile},
    briefs: briefs.filter(row => {
      const key = briefIdentity(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 50),
    shortlists: Object.fromEntries(
      [...new Set([...Object.keys(base.shortlists || {}), ...Object.keys(incoming.shortlists || {})])]
        .map(key => [key, [...new Set([...(incoming.shortlists?.[key] || []), ...(base.shortlists?.[key] || [])])].slice(0, 4)])
    ),
    menus: Object.fromEntries(
      [...new Set([...Object.keys(base.menus || {}), ...Object.keys(incoming.menus || {})])]
        .map(key => {
          const items = [...(incoming.menus?.[key] || []), ...(base.menus?.[key] || [])];
          const ids = new Set();
          return [key, items.filter(item => {
            if (ids.has(item.id)) return false;
            ids.add(item.id);
            return true;
          }).slice(0, 100)];
        })
    ),
  };
}

function guestWorkspace() {
  const shortlists = {};
  const menus = {};
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    const shortlistParts = ownerOfStorageKey(key, "groundwork-shortlist:");
    const menuParts = ownerOfStorageKey(key, "groundwork-menu-v2:");
    const value = storedObject(key);
    if ([4, 12].includes(shortlistParts?.length) && Array.isArray(value)) {
      shortlists[`groundwork-shortlist:${JSON.stringify([accountOwner, ...shortlistParts])}`] = value.slice(0, 4);
    }
    if (menuParts?.[0] === "guest" && Array.isArray(value)) {
      menus[`groundwork-menu-v2:${JSON.stringify([accountOwner, ...menuParts.slice(1)])}`] = value.slice(0, 100);
    }
  }
  const active = storedObject("groundwork-active-brief-v1");
  const briefs = storedObject("groundwork-saved-briefs-v1:guest");
  const profile = storedObject("groundwork-profile:guest") || {};
  return {
    active_brief: active && typeof active.conceptName === "string" ? active : null,
    briefs: Array.isArray(briefs) ? briefs : active ? [active] : [],
    shortlists,
    menus,
    profile: Object.fromEntries(Object.entries(profile).filter(([, value]) => typeof value === "string" && value.trim())),
    plans: Object.fromEntries(Object.entries(storedObject("groundwork-plans:guest") || {}).map(([key, value]) => {
      const parts = ownerOfStorageKey(key, "groundwork-menu-v2:");
      return [parts ? `groundwork-menu-v2:${JSON.stringify([accountOwner, ...parts.slice(1)])}` : key, value];
    })),
  };
}

function workspaceStatus(message) {
  document.querySelector("#workspaceSyncStatus").textContent = message;
  if (activeView === "menu" && accountOwner) document.querySelector("#menuSaveStatus").textContent = message;
}

function renderSavedBriefs() {
  const rows = readStoredBriefs();
  const board = document.querySelector("#savedBriefs");
  board.innerHTML = rows.length ? rows.map((brief, index) => `
    <div class="saved-brief-row">
      <div><strong>${escapeHtml(brief.conceptName)}</strong><span>${escapeHtml(profileLabel(brief.profile || "restaurant"))} · ${escapeHtml(brief.preferredArea || "New York City")}</span></div>
      <button type="button" data-open-brief="${index}" ${briefIdentity(brief) === briefIdentity(state) ? "disabled" : ""}>${briefIdentity(brief) === briefIdentity(state) ? "Current" : "Open"}</button>
      ${briefIdentity(brief) === briefIdentity(state) ? "" : `<button type="button" data-remove-brief="${index}" aria-label="Remove ${escapeHtml(brief.conceptName)}">×</button>`}
    </div>`).join("") : '<span class="saved-brief-empty">No Saved Concepts</span>';
}

function queueWorkspaceSync() {
  if (!accountOwner) {
    const version = Number(localStorage.getItem("groundwork-guest-workspace-revision") || 0) + 1;
    localStorage.setItem("groundwork-guest-workspace-revision", String(version));
    workspaceStatus("Saved on this device");
    return;
  }
  workspaceEditVersion++;
  localStorage.setItem(`groundwork-workspace-dirty:${accountOwner}`, "1");
  if (!workspaceReady) { workspaceStatus("Saved On This Device; Account Sync Pending"); return; }
  workspaceStatus("Saving...");
  clearTimeout(workspaceSyncTimer);
  workspaceSyncTimer = setTimeout(syncWorkspace, 500);
}

async function syncWorkspace() {
  if (!workspaceReady || workspaceSyncing) return;
  workspaceSyncing = true;
  const version = workspaceEditVersion;
  let payload = workspaceSnapshot();
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch("/api/workspace", {
        method: "PUT",
        headers: {"Content-Type": "application/json", "X-CSRF-Token": window.GROUNDWORK_CSRF},
        body: JSON.stringify({revision: workspaceRevision, workspace: payload}),
      });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (response.status === 409 && attempt === 0) {
        const current = await fetch("/api/workspace", {cache: "no-store"});
        if (!current.ok) throw new Error("Unable to reconcile workspace.");
        const remote = await current.json();
        workspaceRevision = remote.revision;
        payload = reconcileWorkspace(workspaceBaseline || {}, remote.workspace || {active_brief: null, briefs: [], shortlists: {}, menus: {}}, workspaceSnapshot());
        applyWorkspace(payload);
        continue;
      }
      if (!response.ok) throw new Error("Unable to save workspace.");
      workspaceRevision = (await response.json()).revision;
      workspaceBaseline = structuredClone(payload);
      if (version === workspaceEditVersion) {
        localStorage.removeItem(`groundwork-workspace-dirty:${accountOwner}`);
      }
      workspaceStatus(version === workspaceEditVersion ? "Saved to account" : "Saving…");
      return;
    }
    throw new Error("Workspace changed in another session.");
  } catch {
    workspaceStatus("Saved on this device; account sync unavailable");
  } finally {
    workspaceSyncing = false;
    if (version !== workspaceEditVersion) {
      clearTimeout(workspaceSyncTimer);
      workspaceSyncTimer = setTimeout(syncWorkspace, 500);
    }
  }
}

async function initializeWorkspace({showBrief = true} = {}) {
  if (accountOwner) {
    try {
      const response = await fetch("/api/workspace", {cache: "no-store"});
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!response.ok) throw new Error("Workspace unavailable.");
      const remote = await response.json();
      workspaceRevision = remote.revision;
      const local = workspaceSnapshot();
      const blank = {active_brief: null, briefs: [], shortlists: {}, menus: {}};
      workspaceBaseline = structuredClone(remote.workspace || blank);
      const hasLocalChanges = localStorage.getItem(`groundwork-workspace-dirty:${accountOwner}`);
      applyWorkspace(hasLocalChanges ? mergeWorkspaces(remote.workspace || blank, local) : remote.workspace || local);
      workspaceReady = true;
      if (hasLocalChanges) queueWorkspaceSync();
      else workspaceStatus("Saved to account");
    } catch {
      workspaceStatus("Account sync unavailable; working on this device");
    }
  } else workspaceStatus("Saved on this device");
  const hasSavedBrief = restoreBrief();
  entryHasSavedBrief = hasSavedBrief;

  renderSavedBriefs();
  updateConceptImage(state.cuisine);
  syncBriefControls();
  syncSavedLocations();
  if (window.GROUNDWORK_ACCESS && showBrief && !hasSavedBrief) {
    openBrief();
    return;
  }
  closeBrief();
  loadDashboard();
}

function updateConceptImage(cuisine) {
  const photo = document.querySelector("#briefPhoto");
  const key = cuisine && !["any", "fusion", "custom"].includes(cuisine) ? cuisine : "general";
  photo.style.backgroundImage = availableConceptImages[key] ? `url("${availableConceptImages[key]}")` : "";
}

async function loadConceptImages() {
  try {
    const response = await fetch("/api/concepts/images");
    if (!response.ok) return;
    availableConceptImages = (await response.json()).images || {};
    updateConceptImage(document.querySelector("#briefCuisine").value);
  } catch {
    // The default brief image remains available without the optional image set.
  }
}

function setTheme(theme, persist = true) {
  dashboardThemeChoice = ["light", "dark"].includes(theme) ? theme : "system";
  currentTheme = dashboardThemeChoice === "system" ? (systemTheme.matches ? "dark" : "light") : dashboardThemeChoice;
  document.documentElement.dataset.theme = currentTheme;
  if (persist) {
    if (dashboardThemeChoice === "system") localStorage.removeItem("groundwork-theme");
    else localStorage.setItem("groundwork-theme", dashboardThemeChoice);
  }
  document.querySelectorAll("[data-theme-choice]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === dashboardThemeChoice));
  });
  if (locationMap && activeBasemap === "streets") locationMap.setStyle(mapStyle("streets"));
  if (economicsResult && activeView === "finance") renderEconomicsCharts(economicsResult);
  if (activeView === "menu") renderAdvancedMenu();
  if (activeView === "workspace" && businessForecastResult) renderBusinessForecast(businessForecastResult);
}
systemTheme.addEventListener("change", () => {if (dashboardThemeChoice === "system") setTheme("system", false);});

const toneFor = {
  opportunity: ["#b6404a", "#df7653", "#e9b967", "#a8ca78", "#39ae88", "#087c78"],
  activity: ["#455c71", "#66849b", "#9bb2b2", "#c5ba83", "#e1a65d", "#b96a39"],
  whitespace: ["#725568", "#9a6b78", "#c28c87", "#c7ad7b", "#96bb8a", "#458a80"],
  cost: ["#a74b52", "#c47a5e", "#d5ab6f", "#b8c684", "#73af85", "#367d72"],
  walkability: ["#955158", "#c48261", "#d6b776", "#acc78c", "#6cac9a", "#337f90"],
  business_draw: ["#a34359", "#cf7968", "#deac70", "#b2c782", "#71b394", "#28878a"],
  inverse_walkability: ["#8d5261", "#bc8074", "#d2b17e", "#9fbc96", "#54a59b", "#167e88"],
  concept_demand: ["#ad4648", "#db7952", "#e9ba6e", "#a9c77b", "#49ad8c", "#087d82"],
  huff_demand: ["#ad4648", "#db7952", "#e9ba6e", "#a9c77b", "#49ad8c", "#087d82"],
};

const layerTitles = {
  opportunity: "Location Opportunities",
  activity: "Local Demand",
  whitespace: "Market Gaps",
  cost: "Commercial Suitability",
  walkability: "Area Walkability",
  business_draw: "Business Fit",
  inverse_walkability: "Customer Walking Access",
  concept_demand: "Concept Demand Index",
  huff_demand: "Huff Market Gaps (Scenario)",
};

function fmtMoney(value) {
  if (!Number.isFinite(Number(value))) return "--";
  return `$${Math.round(value / 1000)}k`;
}

function fmtDollar(value) {
  return Number.isFinite(Number(value)) ? `$${Math.round(Number(value)).toLocaleString("en-US")}` : "--";
}

function titleCase(value) {
  return String(value || "").replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function fmtPrice(value) {
  if (!value) return "--";
  if (value >= 1000000) return `$${(value / 1000000).toFixed(value >= 10000000 ? 0 : 1)}M`;
  return `$${Math.round(value / 1000)}k`;
}

function dealLabel(value) {
  if (value === "purchase") return "Purchase";
  if (value === "either") return "Lease Or Purchase";
  return "Lease";
}

function profileLabel(value) {
  if (value === "bar") return "Bar Or Gastropub";
  if (value === "coffee") return "Coffee And Breakfast";
  if (value === "fast_casual") return "Fast Casual";
  if (value === "counter_service") return "Counter Service";
  if (value === "bakery") return "Bakery Or Pastry Shop";
  if (value === "fine_dining") return "Fine Dining";
  if (value === "takeout_delivery") return "Takeout And Delivery";
  return "Sit-Down Restaurant";
}

function defaultServiceStyle(profile) {
  return profile === "fine_dining" ? "fine_dining" : ["fast_casual", "counter_service", "takeout_delivery", "coffee", "bakery"].includes(profile) ? "quick_service" : "casual";
}

function syncTransactionFields() {
  const purchaseOnly = state.dealType === "purchase";
  document.querySelector("#monthlyBudgetField").hidden = purchaseOnly;
  document.querySelector("#purchaseBudgetField").hidden = state.dealType === "lease";

}

function syncPriceModeControls() {
  document.querySelector("#briefTierField").hidden = false;
  document.querySelector("#briefExactPriceField").hidden = true;
  document.querySelector("#briefAverageCheck").required = false;
  document.querySelectorAll("[data-price-mode]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.priceMode === state.priceMode));
  });
}

function scoreClass(value) {
  if (value >= 82) return "score-good";
  if (value >= 68) return "score-mid";
  return "score-low";
}

function colorFor(value, layer = activeLayer) {
  if (value === null || value === undefined) return "#849097";
  const colors = toneFor[layer] || toneFor.opportunity;
  const position = Math.max(0, Math.min(100, Number(value))) / 20;
  const low = Math.min(4, Math.floor(position));
  const blend = Math.min(1, position - low);
  const a = colors[low].match(/\w\w/g).map(part => parseInt(part, 16));
  const b = colors[low + 1].match(/\w\w/g).map(part => parseInt(part, 16));
  return `rgb(${a.map((channel, index) => Math.round(channel + (b[index] - channel) * blend)).join(",")})`;
}

function setActiveLayer(layer) {
  if (activeHeatMetric) { activeHeatMetric = ""; document.querySelector("#heatmapMetricSelect").value = ""; }
  if (layer !== activeLayer) { hexRequestId++; clearHexLayer(); }
  activeLayer = layer;
  document.querySelector("#mapLayerSelect").value = layer;
  document.querySelectorAll(".layer").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.layer === activeLayer);
  });
  document.querySelectorAll(".mini-tab").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.layer === activeLayer);
  });
  document.querySelector("#mapModeTitle").textContent = layerTitles[activeLayer] || "NYC Score Surface";
  if (dashboard) {
    renderMap();
    renderIntel();
    renderRanking();
  }
}

function activeMetric(location) {
  return location[activeLayer];
}

function rentDisplay(row) {
  return row.rent_label || fmtMoney(row.rent);
}

function conceptName() {
  return sampleMode ? "Sample restaurant" : state.conceptName.trim() || "Restaurant Concept";
}

function cuisineLabel() {
  const cuisine = dashboard?.meta?.concept?.cuisine || state.cuisine;
  return [...document.querySelector("#briefCuisine").options].find(option => option.value === cuisine)?.textContent || "Not Specified";
}

const suggestionStyles = [
  {name: "Bistro", profile: "restaurant"},
  {name: "Café", profile: "coffee"},
  {name: "Restaurant", profile: "restaurant"},
  {name: "Restaurant With Bar", profile: "bar"},
  {name: "Fast Casual", profile: "fast_casual"},
  {name: "Counter Service", profile: "counter_service"},
  {name: "Fine Dining", profile: "fine_dining"},
  {name: "Takeout", profile: "takeout_delivery"},
];
let visibleSuggestions = [];
let selectedSuggestionIndex = -1;
let activeConceptInput = null;
let placeLookupId = 0;

function normalizeConceptText(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function conceptSuggestionsFor(query) {
  const text = normalizeConceptText(query);
  if (text.length < 2) return [];
  const dietary = ["vegan", "vegetarian", "halal", "kosher", "gluten free"].find(value => text.includes(value))?.replace(" ", "_") || "none";
  const catalog = [...document.querySelector("#briefCuisine").options].filter(option => !["any", "fusion", "custom", "vegetarian_vegan"].includes(option.value));
  const matches = catalog.map(option => {
    const name = normalizeConceptText(option.textContent);
    const primary = name.split(" ")[0];
    const position = text.indexOf(name);
    const primaryPosition = text.split(" ").indexOf(primary);
    return {option, matchLength: position >= 0 ? name.length : primary.length >= 3 && primaryPosition >= 0 ? primary.length : text.length >= 3 && name.startsWith(text) ? text.length : 0};
  }).filter(item => item.matchLength > 0).sort((a, b) => b.matchLength - a.matchLength);
  if (!matches.length && dietary === "none") return [];
  const match = matches[0]?.option;
  const cuisineName = match?.textContent.split(" /")[0] || "";
  const dietaryName = dietary === "none" ? "" : dietary.replace("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
  const baseName = [dietaryName, cuisineName].filter(Boolean).join(" ");
  const remaining = text.replace(normalizeConceptText(cuisineName), "").replace(normalizeConceptText(dietaryName), "").trim();
  const styles = match ? suggestionStyles : [suggestionStyles[2], suggestionStyles[1], suggestionStyles[0], ...suggestionStyles.slice(3)];
  const styleHint = /\b(with bar|gastropub|cocktail bar|wine bar)\b/.test(text) ? "bar" :
    /\b(fine dining|upscale|premium)\b/.test(text) ? "fine_dining" :
    /\b(fast casual)\b/.test(text) ? "fast_casual" :
    /\b(counter service)\b/.test(text) ? "counter_service" :
    /\b(takeout|take away|delivery)\b/.test(text) ? "takeout_delivery" :
    /\b(cafe|coffee shop)\b/.test(text) ? "coffee" : null;
  return styles.map((style, index) => ({
    title: `${baseName} ${style.name}`,
    cuisine: match?.value || "vegetarian_vegan",
    dietary,
    profile: style.profile,
    priority: styleHint === style.profile ? 200 - index : remaining && normalizeConceptText(style.name).includes(remaining) ? 100 - index : -index,
  })).sort((a, b) => b.priority - a.priority).slice(0, 5);
}

function closeConceptSuggestions() {
  document.querySelectorAll("#conceptInput, #searchInput").forEach(input => {
    const list = document.querySelector(`#${input.getAttribute("aria-controls")}`);
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  });
  visibleSuggestions = [];
  selectedSuggestionIndex = -1;
  activeConceptInput = null;
}

function chooseConceptSuggestion(item, input, preserveName = false) {
  if (item.kind === "property") {
    openPlanProperty(item.id); input.value = ""; closeConceptSuggestions(); return;
  }
  if (item.kind === "location") {
    mapInventory = "areas"; document.querySelector("#mapInventorySelect").value = "areas";
    if (!allLocations().some(row => row.id === item.id)) {
      openSearchedLocation(item.id); input.value = ""; closeConceptSuggestions(); return;
    }
    selectedId = item.id;
    selectedPropertyId = null;
    selectView("discover");
    renderAll();
    revealSelectedRanking();
    input.value = "";
    closeConceptSuggestions();
    return;
  }
  if (input.id === "briefConceptName") {
    if (!preserveName) input.value = item.title;
    document.querySelector("#briefCuisine").value = item.cuisine;
    document.querySelector("#briefDietary").value = item.dietary;
    document.querySelector("#briefProfile").value = item.profile;
    document.querySelector("#briefServiceStyle").value = defaultServiceStyle(item.profile);
    updateConceptImage(item.cuisine);
  } else {
    sampleMode = false; entryHasSubmitted = true; state.ideaChoice = "";
    state.conceptName = preserveName ? input.value.trim() : item.title;
    state.cuisine = item.cuisine;
    state.dietary = item.dietary;
    state.profile = item.profile;
    state.serviceStyle = defaultServiceStyle(item.profile);
    state.description = "";
    selectedId = null;
    if (input.id === "searchInput") input.value = "";
    syncBriefControls();
    selectView("discover");
    loadDashboard();
  }
  closeConceptSuggestions();
}

async function assessPlaceQuery(query) {
  const values = Object.fromEntries(conceptParams());
  for (const key of ["saved_id", "other_fixed_costs", "variable_cost_pct", "operating_days"]) delete values[key];
  values[/^\d{11}$/.test(query) ? "geoid" : "area"] = query;
  const response = await fetch("/api/model/assess", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(values)});
  const result = await response.json();
  return result;
}

async function presentPlaceAssessment(query) {
  const source = dashboard, ticket = ++placeLookupId;
  const status = document.querySelector("#dashboardStatus");
  status.hidden = false; status.textContent = "Checking area evidence...";
  try {
    const result = await assessPlaceQuery(query);
    if (source !== dashboard || ticket !== placeLookupId) return;
    status.textContent = result.score != null
      ? `${result.target_estimate ? "Reference-based estimate" : "Area score"}: ${result.score}/100 · 60/40 model. Review local evidence and the reference scope.`
      : result.choices?.length ? `${result.error} Options: ${result.choices.join("; ")}`
      : result.error || "Local model inputs are unavailable. Review the broader area or provide more location evidence.";
  } catch {
    if (source === dashboard && ticket === placeLookupId) status.textContent = "Area evidence is temporarily unavailable. Retry or select a listed location.";
  }
}

async function openSearchedLocation(geoid) {
  const source = dashboard, ticket = ++placeLookupId;
  const status = document.querySelector("#dashboardStatus");
  status.hidden = false; status.textContent = "Loading area evidence...";
  try {
    const params = conceptParams(); params.set("release_id", source.meta.release_id);
    const response = await fetch(`/api/dashboard/details/${encodeURIComponent(geoid)}?${params}`);
    const result = await response.json();
    if (source !== dashboard || ticket !== placeLookupId) return;
    if (!response.ok) {
      const assessment = await assessPlaceQuery(geoid);
      if (source !== dashboard || ticket !== placeLookupId) return;
      status.textContent = assessment.score != null
        ? `Reference-based area estimate: ${assessment.score}/100 using the 60/40 rule. Exact-location evidence is limited; review neighborhood, borough or city references.`
        : assessment.error || "No supported local estimate is available. Choose a nearby listed area or add location evidence.";
      return;
    }
    if (result.release_id !== source.meta.release_id) throw new Error("Area evidence changed. Refresh the search.");
    (source.explored_locations ||= []).push(result.location);
    selectedId = geoid; selectedPropertyId = null;
    mapInventory = "areas"; document.querySelector("#mapInventorySelect").value = "areas";
    selectView("discover"); renderAll(); status.hidden = true;
    if (locationMap) locationMap.flyTo({center:[result.location.longitude, result.location.latitude], zoom:13});
  } catch (error) {
    if (source === dashboard && ticket === placeLookupId) {status.hidden = false; status.textContent = error.message;}
  }
}

function renderConceptSuggestions(input) {
  if (activeConceptInput && activeConceptInput !== input) closeConceptSuggestions();
  activeConceptInput = input;
  const list = document.querySelector(`#${input.getAttribute("aria-controls")}`);
  const query = normalizeConceptText(input.value);
  if (input.id === "searchInput") {
    ++placeLookupId;
    if (dashboard && query.length >= 2 && !profileAreasResolved) {
      profileAreas().then(() => {
        if (document.activeElement === input && normalizeConceptText(input.value) === query) renderConceptSuggestions(input);
      }).catch(() => {});
    }
  }
  const areaRows = input.id === "searchInput" && profileAreasResolved
    ? profileAreasResolved.map(row => ({id:row.geoid, name:row.name, borough:row.borough})) : dashboard ? allLocations() : [];
  const locations = input.id === "searchInput" && dashboard && query.length >= 2
    ? areaRows.filter(row => (!state.preferredArea || row.borough === state.preferredArea) && normalizeConceptText(`${row.id} ${row.name} ${row.borough}`).includes(query))
      .slice(0, 5).map(row => ({kind: "location", id: row.id, title: `${row.name} · ${row.borough}`}))
    : [];
  const properties = input.id === "searchInput" && dashboard && query.length >= 2
    ? (dashboard.properties || []).filter(row => normalizeConceptText(`${row.id} ${row.address} ${row.location_name} ${row.borough}`).includes(query)).slice(0, 5)
      .map(row => ({kind: "property", id: row.id, title: `${row.address} · ${row.price_label}`})) : [];
  visibleSuggestions = input.id === "searchInput" ? [...properties, ...locations] : conceptSuggestionsFor(input.value);
  selectedSuggestionIndex = -1;
  list.replaceChildren();
  visibleSuggestions.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "option";
    button.id = `${list.id}Option${index}`;
    button.textContent = item.title;
    button.addEventListener("click", () => chooseConceptSuggestion(item, input));
    list.append(button);
  });
  if (!visibleSuggestions.length && input.id === "searchInput" && query.length >= 2) {
    const empty = document.createElement("div");
    empty.className = "search-empty";
    empty.textContent = "No matching locations or properties";
    list.append(empty);
  }
  list.hidden = !list.childElementCount;
  input.setAttribute("aria-expanded", String(!list.hidden));
}

function conceptParams() {
  const params = new URLSearchParams({
    assessment_mode: window.GROUNDWORK_ASSESSMENT_MODE || "research",
    concept_name: conceptName(),
    profile: state.profile,
    rent_cap: String(state.rentCap),
    purchase_budget: String(state.purchaseBudget),
    other_fixed_costs: state.otherFixedCosts,
    variable_cost_pct: state.variableCostPct,
    operating_days: state.operatingDays,
    deal_type: state.dealType,
    borough: state.preferredArea,
    cuisine: state.cuisine,
    ...(state.priceMode === "exact" ? {average_check: String(state.averageCheck)} : {}),
    price_tier: state.priceTier,
    price_mode: state.priceMode,
    dietary: state.dietary,
    description: state.description,
    service_style: state.serviceStyle,
    audience: state.audience,
    daypart: state.daypart,
    sort_by: state.sortBy,
  });
  const currentSaved = storedObject(shortlistKey());
  if (Array.isArray(currentSaved)) currentSaved.slice(0, 4).forEach(id => params.append("saved_id", id));
  return params;
}

async function loadDashboard() {
  clearTimeout(dashboardInputTimer);
  dashboardController?.abort();
  const controller = new AbortController();
  dashboardController = controller;
  const currentRequest = ++requestId;
  const status = document.querySelector("#dashboardStatus");
  status.hidden = false;
  status.textContent = "Updating Locations...";
  document.querySelector(".workspace").setAttribute("aria-busy", "true");
  const params = conceptParams();
  params.set("view", "summary");
  if (selectedId) params.set("detail_id", selectedId);
  const restoredPropertyId = selectedPropertyId || (!selectedId ? currentPlan().selected_property_id : null);
  if (restoredPropertyId) params.set("detail_property_id", restoredPropertyId);
  try {
    const response = await fetch(`/api/dashboard?${params}`, {signal:controller.signal});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Dashboard request failed");
    if (currentRequest !== requestId) return false;
    if (!result.locations?.length) {
      status.textContent = result.error || "No Locations Found. Update Your Search Brief.";
      document.querySelector(".workspace").classList.add("has-no-results");
      return false;
    }
    Object.defineProperty(result, "_detailQuery", {value:params.toString()});
    dashboard = result;
    if (!selectedPropertyId && !selectedId) selectedPropertyId = currentPlan().selected_property_id || null;
    if (!(dashboard.properties || []).some(row => row.id === selectedPropertyId)) selectedPropertyId = null;
    updateHuffAvailability();
    hexCache.clear();
    hexRequestId++;
    clearHexLayer();
    competitionCache.clear();
    catchmentCache.clear();
    customerAccessCache.clear();
    customerAccessRequest++;
    persistBrief();
    document.querySelector(".workspace").classList.remove("has-no-results");
    const restoredProperty = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
    selectedId = restoredProperty?.location_id || selectedId || dashboard.selected;
    if (mapInventory === "properties" && !selectedPropertyId && !params.has("detail_id")) {
      const property = (dashboard.properties || []).find(row => row.lead_type === "synthetic");
      if (property) { selectedPropertyId = property.id; selectedId = property.location_id; }
    }
    if (!allLocations().some((location) => location.id === selectedId)) {
      selectedId = dashboard.selected;
    }
    syncSavedLocations();
    await loadLocationDetails(result, selectedLocation().id, controller.signal);
    if (currentRequest !== requestId || controller.signal.aborted) return false;
    renderAll();
    if (activeView === "menu") loadMenuSuggestions();
    status.hidden = true;
    return true;
  } catch (error) {
    if (controller.signal.aborted) return false;
    if (currentRequest === requestId) {
      status.textContent = error.message || "Unable To Update Locations. Select Refresh To Retry.";
      document.querySelector(".workspace").classList.add("has-no-results");
    }
    return false;
  } finally {
    if (currentRequest === requestId) document.querySelector(".workspace").setAttribute("aria-busy", "false");
  }
}


function scheduleDashboardLoad() {
  clearTimeout(dashboardInputTimer);
  ++requestId;
  dashboardController?.abort();
  dashboardInputTimer = setTimeout(loadDashboard, 250);
}

async function loadLocationDetails(source, id, signal = dashboardController?.signal) {
  const groups = [source.locations, source.saved_locations || [], source.property_locations || [], source.explored_locations || []];
  const row = groups.flat().find(item => item.id === id);
  if (!row || row._details_loaded !== false) return;
  if (!locationDetailRequests.has(source)) locationDetailRequests.set(source, new Map());
  const requests = locationDetailRequests.get(source);
  if (!requests.has(id)) {
    const params = new URLSearchParams(source._detailQuery);
    params.delete("view");
    params.set("release_id", source.meta.release_id);
    const pending = fetch(`/api/dashboard/details/${encodeURIComponent(id)}?${params}`, {signal})
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Area details unavailable. Refresh to retry.");
        if (result.release_id !== source.meta.release_id || result.location?.id !== id) throw new Error("Area evidence changed. Refresh the search.");
        for (const group of groups) for (const item of group) if (item.id === id) Object.assign(item, result.location);
      }).catch(error => {requests.delete(id); throw error;});
    requests.set(id, pending);
  }
  return requests.get(id);
}

function hydrateSelectedLocation() {
  const source = dashboard, id = selectedLocation().id;
  if (detailRenderRequest?.source === source && detailRenderRequest.id === id) return;
  const ticket = {source, id};
  detailRenderRequest = ticket;
  loadLocationDetails(source, id).then(() => {
    if (dashboard !== source || selectedLocation().id !== id) return;
    const focusId = document.activeElement?.id;
    renderAll();
    selectView(activeView);
    if (focusId) document.getElementById(focusId)?.focus({preventScroll:true});
  }).catch(error => {
    if (error.name === "AbortError" || dashboard !== source || selectedLocation().id !== id) return;
    const status = document.querySelector("#dashboardStatus");
    status.hidden = false;
    status.textContent = error.message;
  }).finally(() => {if (detailRenderRequest === ticket) detailRenderRequest = null;});
}

function allLocations() {
  const rows = [...dashboard.locations];
  const existing = new Set(rows.map(row => row.id));
  for (const row of [...(dashboard.saved_locations || []), ...(dashboard.property_locations || []), ...(dashboard.explored_locations || [])]) {
    if (!existing.has(row.id)) { rows.push(row); existing.add(row.id); }
  }
  return rows;
}

function selectedLocation() {
  return allLocations().find((location) => location.id === selectedId) || dashboard.locations[0];
}

function propertyRecordLabel(row) {
  if (row?.lead_type === "synthetic") return "Synthetic scenario · not a listing";
  if (row?.lead_type === "registry_record") return "Registry research · availability unverified";
  return row?.lead_type === "listing" ? "Sourced lead · verify availability" : "Property record · evidence unavailable";
}

function overviewRecommendations(kind = mapInventory) {
  const rows = kind === "properties"
    ? (dashboard.properties || []).filter(row => row.lead_type !== "registry_record")
    : dashboard.locations;
  return rows.slice(0, OVERVIEW_RESULT_LIMIT);
}

function selectOverviewResult(id, focus = true) {
  const propertyMode = mapInventory === "properties" && !isHexLayer();
  const row = overviewRecommendations(propertyMode ? "properties" : "areas").find(item => item.id === id);
  if (!row) return;
  selectedPropertyId = propertyMode ? row.id : null;
  selectedId = propertyMode ? row.location_id : row.id;
  renderAll();
  revealSelectedRanking();
  if (focus) {
    const center = mapCoordinates(row);
    if (center && locationMap) locationMap.flyTo({center, zoom: activeBasemap === "buildings3d" ? 17 : propertyMode ? 15 : 13});
  }
}

function renderResultNavigation() {
  const propertyMode = mapInventory === "properties" && !isHexLayer();
  const rows = overviewRecommendations(propertyMode ? "properties" : "areas");
  const index = rows.findIndex(row => row.id === (propertyMode ? selectedPropertyId : selectedId));
  const nav = document.querySelector("#resultNavigation");
  nav.hidden = !rows.length;
  nav.innerHTML = `<button type="button" class="quiet-action" id="previousResult" aria-label="Previous result" ${index <= 0 ? "disabled" : ""}>←</button><span role="status">${index < 0 ? "Choose a result" : `Result ${index + 1} of ${rows.length}`}</span><button type="button" class="quiet-action" id="nextResult" aria-label="Next result" ${index < 0 || index >= rows.length - 1 ? "disabled" : ""}>→</button>`;
  for (const [id, offset] of [["previousResult", -1], ["nextResult", 1]]) {
    document.querySelector(`#${id}`).addEventListener("click", () => {
      const target = rows[index + offset];
      if (!target || index < 0) return;
      selectOverviewResult(target.id);
      document.querySelector(`#${id}`)?.focus({preventScroll:true});
    });
  }
}

function renderMetrics() {
  const properties = dashboard.properties || [];
  const metrics = [
    ["Eligible areas", displayNumber(dashboard.comparison?.eligible_count ?? dashboard.locations.length), state.preferredArea || "All NYC · active concept"],
    ...(properties.some(row => row.lead_type === "listing") ? [["Sourced property leads", properties.filter(row => row.lead_type === "listing").length, "Source-reported · verify availability"]] : []),
    ["Synthetic scenarios", properties.filter(row => row.lead_type === "synthetic").length, "Modeled spaces · not available listings"],
  ];

  document.querySelector("#metricRibbon").innerHTML = metrics.map(([label, value, sub]) => `
    <article class="metric">
      <div class="metric-label">${label}</div>
      <div class="metric-value">${escapeHtml(value)}</div>
      <div class="metric-sub">${escapeHtml(sub)}</div>
    </article>
  `).join("");
}

function renderLocationSelect() {
  const select = document.querySelector("#locationSelect");
  select.innerHTML = allLocations().map(location => `<option value="${escapeHtml(location.id)}">${escapeHtml(location.name)}</option>`).join("");
  select.value = selectedId;
  const count = document.querySelector("#compareCount");
  count.textContent = savedIds.length;
  count.hidden = savedIds.length === 0;
}

function toggleExpandedMap(force) {
  const module = document.querySelector(".map-module");
  const expanded = typeof force === "boolean" ? force : !module.classList.contains("is-expanded");
  module.classList.toggle("is-expanded", expanded);
  document.body.classList.toggle("map-expanded", expanded);
  const button = document.querySelector("#expandMapButton");
  button.setAttribute("aria-label", expanded ? "Close Expanded Map" : "Expand Map");
  button.title = expanded ? "Close Expanded Map" : "Expand Map";
  button.textContent = expanded ? "×" : "⛶";
  requestAnimationFrame(() => locationMap?.resize());
}

function resetToNYC() {
  if (!locationMap) return;
  locationMap.fitBounds([[-74.23, 40.49], [-73.70, 40.91]], {
    padding: 30, maxZoom: 11.5, duration: 300, bearing: 0, pitch: 0,
  });
}

const heatmapExplanations = {
  concept_demand: "Concept-specific demand screening index.", demand: "Relative resident and worker demand.",
  customer_fit: "Audience fit for the current restaurant brief.", access: "Transit and activity access for the concept.",
  inverse_walkability: "Network-based customer access; a relative index, not walking time.",
  walkability: "Relative built-environment walkability, not a measured route.",
  competition_balance: "Competitive pressure balanced against local demand.", market_gap: "Cuisine supply context; sparse records can limit interpretation.",
  economics: "Relative commercial fit; not a property rent quote.", location_score: "Combined location fit for the current concept."
};

function updateHeatmapHelp(message = "") {
  const help = document.querySelector("#heatmapHelp");
  if (!help) return;
  help.hidden = !isHexLayer();
  const guide = document.querySelector("#heatmapGuide");
  if (guide) guide.hidden = help.hidden;
  if (help.hidden) return;
  const resolution = {sector: 7, cell: 8, fine: 9}[locationMap ? hexLevel() : "sector"];
  if (activeLayer === "huff_demand") {
    help.textContent = `Experimental Huff scenario · H3 resolution ${resolution}. Outside-option share and unserved-demand units require calibration; not measured visits or success probabilities. ${message}`;
    return;
  }
  help.textContent = `${heatmapExplanations[activeHeatMetric || "concept_demand"]} 0–100 relative index; higher indicates stronger fit. H3 resolution ${resolution} (changes with zoom). Opacity shows evidence coverage, not confidence or success probability. Tract-based estimates; finer cells do not add building-level precision. ${message}`;
}

function clearHexLayer() {
  hoveredHexId = null;
  if (!locationMap?.getStyle()) return;
  for (const id of ["concept-hex-hover", "concept-hex-outline", "concept-hex-fill"]) {
    if (locationMap.getLayer(id)) locationMap.removeLayer(id);
  }
  if (locationMap.getSource("concept-hexes")) locationMap.removeSource("concept-hexes");
}

function paintHexLayer(data) {
  const status = document.querySelector("#dashboardStatus");
  if (data.meta?.status === "no_feature_coverage") {
    status.textContent = "No Recorded Coverage For This Feature And Concept."; status.hidden = false;
  } else if (status.textContent === "No Recorded Coverage For This Feature And Concept." || /Temporarily Unavailable\.$/.test(status.textContent)) status.hidden = true;
  if (!isHexLayer() || !locationMap?.getStyle()) return;
  updateHeatmapHelp(data.meta?.status === "no_feature_coverage" ? "No recorded coverage for this metric and concept." : "Hover for scores; click to pin a cell.");
  clearHexLayer();
  const vector = data.tiles && data.source_layer;
  locationMap.addSource("concept-hexes", vector ? {type: "vector", tiles: data.tiles, minzoom: 0, maxzoom: 18} : {type: "geojson", data});
  const sourceLayer = vector ? {"source-layer": data.source_layer} : {};
  const labelLayer = activeBasemap === "streets" && locationMap.getLayer("street-labels") ? "street-labels" :
    activeBasemap === "buildings3d" ? locationMap.getStyle().layers.find(layer => layer.type === "symbol")?.id : undefined;
  locationMap.addLayer({id: "concept-hex-fill", type: "fill", source: "concept-hexes", ...sourceLayer, paint: {
    "fill-color": ["interpolate", ["linear"], ["get", "score"], 0, "#b2182b", 25, "#ef8a62", 45, "#fddc7a", 60, "#a6dba0", 78, "#1b9e77", 100, "#006837"],
    "fill-opacity": ["case", ["all", ["has", "score"], ["!=", ["get", "score"], null], [">", ["coalesce", ["get", "coverage"], 0], 0]], ["interpolate", ["linear"], ["get", "coverage"], 0, .10, 35, .38, 70, .59, 100, .70], 0],
  }}, labelLayer);
  locationMap.addLayer({id: "concept-hex-outline", type: "line", source: "concept-hexes", ...sourceLayer, paint: {
    "line-color": "#ffffff", "line-opacity": .48, "line-width": ["interpolate", ["linear"], ["zoom"], 9, .35, 14, .8],
  }}, labelLayer);
  locationMap.addLayer({id:"concept-hex-hover",type:"line",source:"concept-hexes",...sourceLayer,
    filter:["==",["get","id"],""],paint:{"line-color":"#153f5a","line-opacity":1,"line-width":2.2}},labelLayer);
  installNycBoundary();
}

function highlightHex(feature) {
  if (!locationMap.getLayer("concept-hex-hover")) return;
  if (!feature) { locationMap.setFilter("concept-hex-hover", ["==",1,0]); return; }
  const identity = String(feature?.properties?.cell_id ?? feature?.properties?.id ?? feature?.id ?? "");
  locationMap.setFilter("concept-hex-hover", ["any",
    ["==",["to-string",["coalesce",["get","cell_id"],["get","id"],""]],identity],
    ["==",["to-string",["id"]],identity]]);
}

function showHexDetails(feature, lngLat, pinned = false) {
  const {score, coverage, level, cell_count: count} = feature.properties;
  const detail = document.createElement("div");
  detail.className = "map-location-detail";
  if (activeLayer === "huff_demand") {
    const gap = Number(score), demand = Number(feature.properties.unserved_demand);
    detail.innerHTML = `<strong>Huff Market Gap Scenario</strong><div><span>Outside Option Share</span><b>${Number.isFinite(gap) ? gap.toFixed(1) : "--"}%</b></div><div><span>Unserved Demand Units</span><b>${Number.isFinite(demand) ? Math.round(demand).toLocaleString("en-US") : "--"}</b></div><small>Scenario estimate; weights and capacity require calibration.</small>`;
  } else {
    detail.innerHTML = `<strong>${heatmapTitles[activeHeatMetric || "concept_demand"]}</strong><div><span>${level === "sector" ? "Sector Score" : "Local Score"}</span><b>${score == null ? "Unavailable" : `${escapeHtml(score)}/100`}</b></div><div><span>Evidence Coverage</span><b>${coverage == null ? "Unavailable" : `${escapeHtml(coverage)}%`}</b></div><small>Tract-Based Estimate${count ? ` · ${count} Local Cells` : ""}</small>`;
  }
  mapPopup?.remove();
  mapPopup = new maplibregl.Popup({closeButton:pinned,closeOnClick:false,offset:12,maxWidth:"230px"})
    .setLngLat(lngLat).setDOMContent(detail).addTo(locationMap);
}

function isHexLayer() {
  return !!activeHeatMetric || activeLayer === "concept_demand" || activeLayer === "huff_demand";
}

async function updateHuffAvailability() {
  const option = document.querySelector('option[value="huff_demand"]');
  if (!option) return;
  try {
    const response = await fetch("/api/v1/spatial/huff");
    option.disabled = !response.ok;
    option.textContent = response.ok ? "Huff Market Gaps (Scenario)" : "Huff Market Gaps (Unavailable)";
  } catch {
    option.disabled = true;
  }
}

function hexLevel() {
  const zoom = locationMap.getZoom();
  return zoom >= 14 ? "fine" : zoom >= 11.5 ? "cell" : "sector";
}

async function showHexLayer() {
  if (!locationMap || !isHexLayer() || !dashboard) return;
  const level = hexLevel();
  updateHeatmapHelp("Loading surface…");
  const params = conceptParams();
  params.set("level", level);
  params.set("metric", activeHeatMetric || "concept_demand");
  const key = `${activeLayer}:${activeHeatMetric}:${dashboard.meta.data_release}:${params}`;
  const requestedLayer = activeLayer;
  const currentRequest = ++hexRequestId;
  if (hexCache.has(key)) {
    paintHexLayer(hexCache.get(key));
    return;
  }
  try {
    let data;
    if (window.GROUNDWORK_SPATIAL_BACKEND && (!activeHeatMetric || activeHeatMetric === "concept_demand")) {
      const resolution = level === "fine" ? "9" : level === "cell" ? "8" : "7";
      const endpoint = requestedLayer === "huff_demand" ? "/api/v1/spatial/huff" : `/api/v1/spatial/resolve?${params}`;
      const response = await fetch(endpoint);
      if (response.ok) {
        const manifest = await response.json();
        const tile = manifest.tiles?.[resolution];
        if (tile && manifest.source_layer && (requestedLayer === "huff_demand" || manifest.data_release === dashboard.meta.data_release)) {
          data = {tiles: [new URL(tile, window.location.origin).href.replace(/%7B/gi, "{").replace(/%7D/gi, "}")], source_layer: manifest.source_layer};
        }
      }
    }
    if (!data) {
      if (requestedLayer === "huff_demand") throw new Error("Huff surface unavailable");
      const response = await fetch(`/api/hex-demand?${params}`);
      if (!response.ok) throw new Error("Hex demand request failed");
      data = await response.json();
    }
    hexCache.set(key, data);
    if (currentRequest === hexRequestId && activeLayer === requestedLayer && level === hexLevel()) paintHexLayer(data);
  } catch {
    if (currentRequest === hexRequestId && activeLayer === requestedLayer) {
      clearHexLayer();
      const status = document.querySelector("#dashboardStatus");
      status.textContent = requestedLayer === "huff_demand" ? "Huff Market Gaps Are Temporarily Unavailable." : `${heatmapTitles[activeHeatMetric] || "Concept Demand"} Is Temporarily Unavailable.`;
      status.hidden = false;
      updateHeatmapHelp("Surface unavailable. Change metric or retry.");
    }
  }
}

function hexAtPoint(point) {
  if (!isHexLayer() || !locationMap.getLayer("concept-hex-fill")) return null;
  return locationMap.queryRenderedFeatures(point, {layers: ["concept-hex-fill"]})[0] || null;
}

function setMapViewStatus(message, isError = false) {
  const status = document.querySelector("#mapViewStatus");
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle("is-error", isError);
}

function collapseMapAttribution() {
  const attribution = document.querySelector("#mapStage .maplibregl-ctrl-attrib");
  if (!attribution || attribution.dataset.userOpened === "true") return;
  if (!attribution.open && !attribution.classList.contains("maplibregl-compact-show")) return;
  attribution.open = false;
  attribution.classList.remove("maplibregl-compact-show");
}

function fallbackToAerial(message) {
  if (!locationMap || activeBasemap !== "buildings3d") return;
  activeBasemap = "aerial";
  document.querySelector("#mapBasemapSelect").value = "aerial";
  syncRestaurantVisibility();
  locationMap.setStyle(mapStyle("aerial"));
  applyMapLimits("aerial");
  locationMap.easeTo({pitch: 0, bearing: 0, duration: 250});
  setMapViewStatus(message, true);
}

const RESTAURANT_LAYERS = ["restaurant-clusters", "restaurant-cluster-count", "restaurant-points"];

function syncRestaurantVisibility() {
  const in3D = activeBasemap === "buildings3d";
  document.querySelector(".restaurant-toggle").hidden = !in3D;
  if (isHexLayer()) document.querySelector(".restaurant-toggle").hidden = true;
  const legend = document.querySelector(".legend-restaurant-entry");
  if (legend) legend.hidden = !in3D || !showExistingRestaurants || isHexLayer();
  if (!locationMap) return;
  const visible = in3D && showExistingRestaurants && !isHexLayer();
  document.querySelector("#showRestaurantsToggle").disabled = isHexLayer();
  RESTAURANT_LAYERS.forEach(id => {
    if (locationMap.getLayer(id)) locationMap.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  });
  if (!visible) {
    restaurantPopup?.remove();
    restaurantPopup = null;
  }
}

function restaurantData() {
  if (!restaurantDataPromise) {
    restaurantDataPromise = fetch("/api/map/restaurants")
      .then(response => { if (!response.ok) throw new Error("Restaurant map data unavailable"); return response.json(); })
      .catch(error => { restaurantDataPromise = null; throw error; });
  }
  return restaurantDataPromise;
}

async function installRestaurantLayers(revision) {
  try {
    const data = await restaurantData();
    if (!locationMap || activeBasemap !== "buildings3d" || revision !== restaurantStyleRevision || locationMap.getSource("existing-restaurants")) return;
    locationMap.addSource("existing-restaurants", {type: "geojson", data, cluster: true, clusterRadius: 45, clusterMaxZoom: 13});
    locationMap.addLayer({id: "restaurant-clusters", type: "circle", source: "existing-restaurants", filter: ["has", "point_count"],
      paint: {"circle-color": "#1662c2", "circle-radius": ["step", ["get", "point_count"], 12, 100, 16, 1000, 21],
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5, "circle-opacity": 1}});
    locationMap.addLayer({id: "restaurant-cluster-count", type: "symbol", source: "existing-restaurants", filter: ["has", "point_count"],
      layout: {"text-field": ["get", "point_count_abbreviated"], "text-font": ["Open Sans Regular"], "text-size": 11},
      paint: {"text-color": "#ffffff"}});
    locationMap.addLayer({id: "restaurant-points", type: "circle", source: "existing-restaurants", filter: ["!", ["has", "point_count"]],
      paint: {"circle-color": "#2487df", "circle-radius": 3.5, "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 0.8, "circle-opacity": 1}});
    syncRestaurantVisibility();
  } catch {
    setMapViewStatus("Existing restaurant locations could not load.", true);
  }
}

async function handleRestaurantClick(event) {
  if (activeBasemap !== "buildings3d" || !showExistingRestaurants || !locationMap?.getLayer("restaurant-points")) return false;
  const feature = locationMap.queryRenderedFeatures(event.point, {layers: ["restaurant-points", "restaurant-clusters"]})[0];
  if (!feature) return false;
  if (feature.properties.cluster) {
    const source = locationMap.getSource("existing-restaurants");
    try {
      const zoom = await source.getClusterExpansionZoom(feature.properties.cluster_id);
      if (activeBasemap === "buildings3d" && showExistingRestaurants && source === locationMap.getSource("existing-restaurants")) {
        locationMap.easeTo({center: feature.geometry.coordinates, zoom, duration: 400});
      }
    } catch (_) {}
    return true;
  }
  mapPopup?.remove();
  restaurantPopup?.remove();
  const details = document.createElement("div");
  details.className = "map-restaurant-detail";
  details.innerHTML = `<strong>${escapeHtml(feature.properties.name || "Name unavailable")}</strong>
    <div><span>Cuisine</span><b>${escapeHtml(feature.properties.cuisine || "Unavailable")}</b></div>
    <div><span>Address</span><b>${escapeHtml(feature.properties.address || "Unavailable")}</b></div>`;
  restaurantPopup = new maplibregl.Popup({closeButton: true, closeOnClick: true, offset: 10, maxWidth: "290px"})
    .setLngLat(feature.geometry.coordinates).setDOMContent(details).addTo(locationMap);
  return true;
}

function mapCoordinates(record) {
  if (!record || record.latitude == null || record.longitude == null || record.latitude === "" || record.longitude === "") return null;
  const latitude = Number(record.latitude), longitude = Number(record.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= 40.45 && latitude <= 40.95 && longitude >= -74.3 && longitude <= -73.65
    ? [longitude, latitude] : null;
}

function focusPropertyOnMap(property) {
  const center = mapCoordinates(property);
  if (!center || !locationMap) return;
  locationMap.flyTo({center, zoom:activeBasemap === "buildings3d" ? 17 : 15});
}

function selectedMapPoint() {
  const property = (dashboard?.properties || []).find(row => row.id === selectedPropertyId);
  return mapCoordinates(property || selectedLocation());
}

function propertyPrecisionLabel(property) {
  return property.lead_type === "synthetic" || property.location_precision === "tract_approximate"
    ? "Approximate area point; no verified building" : "Source-reported point; building match unverified";
}

async function changeMapView(next) {
  const request = ++mapViewRequestId;
  if (!locationMap || !["streets", "aerial", "buildings3d"].includes(next)) return;
  if (next === activeBasemap) return;
  let style;
  if (next === "buildings3d") {
    setMapViewStatus("Loading 3D street map...");
    try {
      style = await buildingMapStyle();
    } catch {
      if (request !== mapViewRequestId) return;
      document.querySelector("#mapBasemapSelect").value = activeBasemap;
      setMapViewStatus("3D street map is unavailable. Aerial and Streets are still available.", true);
      return;
    }
  }
  if (request !== mapViewRequestId) return;
  activeBasemap = next;
  document.querySelector("#mapBasemapSelect").value = next;
  restaurantStyleRevision++;
  restaurantPopup?.remove();
  syncRestaurantVisibility();
  pinned3DFeature = false;
  hovered3DFeatureId = "";
  mapPopup?.remove();
  locationMap.setStyle(style || mapStyle(next));
  applyMapLimits(next);
  if (next === "buildings3d") {
    const center = selectedMapPoint();
    locationMap.easeTo({...(center ? {center} : {}), zoom:Math.max(locationMap.getZoom(), 17), pitch: 54, bearing: -18, duration: 550});
    setMapViewStatus("Loading 3D buildings...");
  } else {
    locationMap.easeTo({pitch: 0, bearing: 0, duration: 300});
    setMapViewStatus("");
  }
}

function featureAtPoint(point) {
  if (activeBasemap !== "buildings3d" || !locationMap.getLayer("nyc-buildings-3d")) return null;
  const streetLayers = locationMap.getStyle().layers.filter(layer => layer.source === "openmaptiles" &&
    layer["source-layer"] === "transportation_name" && layer.type === "symbol").map(layer => layer.id);
  const layers = ["nyc-pois-3d", ...streetLayers, "nyc-buildings-3d"].filter(id => locationMap.getLayer(id));
  return locationMap.queryRenderedFeatures(point, {layers})[0] || null;
}

function show3DFeature(feature, lngLat, pinned = false) {
  const properties = feature.properties || {};
  const layer = feature.layer.id;
  const isBuilding = layer === "nyc-buildings-3d";
  const isPoi = layer === "nyc-pois-3d";
  const title = isBuilding ? "Building" : properties.name || (isPoi ? "Point Of Interest" : "Street");
  const detail = document.createElement("div");
  detail.className = "map-location-detail";
  const heading = document.createElement("strong");
  heading.textContent = title;
  detail.append(heading);
  const row = (label, value) => {
    const wrapper = document.createElement("div");
    const name = document.createElement("span");
    const text = document.createElement("b");
    name.textContent = label;
    text.textContent = value;
    wrapper.append(name, text);
    detail.append(wrapper);
  };
  if (isBuilding) {
    const height = Number(properties.render_height);
    if (Number.isFinite(height) && height > 0) row("Rendered Height", `${Math.round(height)} m`);
    row("Geometry", "OpenFreeMap");
  } else if (isPoi) {
    row("Category", titleCase((properties.class || properties.subclass || "Point Of Interest").replaceAll("_", " ")));
    if (properties.housenumber) row("Street Number", String(properties.housenumber));
  } else row("Map Feature", "Street");
  mapPopup?.remove();
  pinned3DFeature = pinned;
  const popup = new maplibregl.Popup({closeButton: pinned, closeOnClick: !pinned, offset: 12, maxWidth: "260px"})
    .setLngLat(lngLat).setDOMContent(detail).addTo(locationMap);
  popup.on("close", () => { if (mapPopup === popup) pinned3DFeature = false; });
  mapPopup = popup;
}

function installNycBoundary() {
  if (!locationMap?.getStyle()) return;
  if (!nycBoundaryData) {
    if (nycBoundaryPending || Date.now() < nycBoundaryRetryAfter) return;
    nycBoundaryPending = true;
    fetch("/api/geography/nyc-boundary").then(response => {
      if (!response.ok) throw new Error("Boundary unavailable");
      return response.json();
    }).then(data => {
      if (data.type !== "FeatureCollection" || data.features?.length !== 3) throw new Error("Invalid city boundary");
      nycBoundaryData = data;
      installNycBoundary();
    }).catch(() => { nycBoundaryRetryAfter = Date.now() + 60000; })
      .finally(() => { nycBoundaryPending = false; });
    return;
  }
  if (!locationMap.isStyleLoaded()) return;
  const ids = ["nyc-context-mask"];
  for (const id of ["nyc-boundary-halo", "nyc-boundary-line"]) {
    if (locationMap.getLayer(id)) locationMap.removeLayer(id);
  }
  if (!locationMap.getSource("nyc-city-partition")) {
    locationMap.addSource("nyc-city-partition", {type:"geojson",data:nycBoundaryData});
    locationMap.addLayer({id:ids[0],type:"fill",source:"nyc-city-partition",filter:["==",["get","kind"],"outside"],paint:{"fill-color":"#102030","fill-opacity":.27}});
  }
  const opacity = activeBasemap === "aerial" ? .14 : currentTheme === "dark" ? .14 : .08;
  if (locationMap.getPaintProperty(ids[0],"fill-opacity") !== opacity) locationMap.setPaintProperty(ids[0],"fill-opacity",opacity);
  // Keep the city partition above heatmaps, but below every interactive marker and label.
  const foreground = ["restaurant-clusters", "restaurant-points", "property-clusters", "property-points", "property-selection",
    "restaurant-cluster-count", "property-cluster-count", "property-rank-label", "property-selection-rank"].filter(id=>locationMap.getLayer(id));
  const boroughLayers = ["borough-highlight-fill", "borough-highlight-line"].filter(id => locationMap.getLayer(id));
  const ordered = [...ids, ...boroughLayers, ...foreground];
  const last = locationMap.getStyle().layers.slice(-ordered.length).map(layer=>layer.id);
  if (ordered.some((id,index)=>last[index] !== id)) ordered.forEach(id=>locationMap.moveLayer(id));
}

function installBoroughHighlight() {
  const selected = state.preferredArea;
  const status = document.querySelector("#boroughHighlightStatus");
  if (status) status.textContent = !highlightBoroughs ? "" : selected ? `${selected} highlighted · Selected in your brief` : "All five boroughs outlined";
  // A checkbox change must hide existing layers even while new tiles load.
  if (locationMap?.getStyle()) {
    for (const id of ["borough-highlight-fill", "borough-highlight-line"]) {
      if (locationMap.getLayer(id)) locationMap.setLayoutProperty(id, "visibility", highlightBoroughs ? "visible" : "none");
    }
  }
  if (!locationMap?.isStyleLoaded()) return;
  if (!boroughBoundaryData) {
    if (boroughBoundaryPending || Date.now() < boroughBoundaryRetryAfter || !highlightBoroughs) return;
    boroughBoundaryPending = true;
    fetch("/api/geography/boroughs").then(response => {
      if (!response.ok) throw new Error("Borough boundaries unavailable");
      return response.json();
    }).then(data => {
      if (data.type !== "FeatureCollection" || data.features?.length !== 5) throw new Error("Incomplete borough geography");
      boroughBoundaryData = data;
      installBoroughHighlight();
    }).catch(() => {
      boroughBoundaryRetryAfter = Date.now() + 60000;
      if (status) status.textContent = "Borough outlines unavailable; search filters still apply.";
    }).finally(() => { boroughBoundaryPending = false; });
    return;
  }
  if (!locationMap.getSource("nyc-boroughs")) {
    locationMap.addSource("nyc-boroughs", {type:"geojson", data:boroughBoundaryData});
    locationMap.addLayer({id:"borough-highlight-fill", type:"fill", source:"nyc-boroughs", paint:{"fill-color":"#248fbd", "fill-opacity":0}});
    // Polygon line layers also stroke every internal hole. Use exterior rings
    // only so tiny cutouts do not appear as floating island-shaped outlines.
    const outlines = {type:"FeatureCollection", features:boroughBoundaryData.features.map(feature => ({
      type:"Feature", properties:feature.properties,
      geometry:{type:"MultiLineString", coordinates:feature.geometry.type === "MultiPolygon"
        ? feature.geometry.coordinates.map(polygon => polygon[0]) : [feature.geometry.coordinates[0]]},
    }))};
    locationMap.addSource("nyc-borough-outlines", {type:"geojson", data:outlines});
    locationMap.addLayer({id:"borough-highlight-line", type:"line", source:"nyc-borough-outlines", paint:{"line-color":"#43a9da", "line-width":2}});
  }
  const chosen = ["==", ["get", "borough"], selected];
  for (const id of ["borough-highlight-fill", "borough-highlight-line"]) locationMap.setLayoutProperty(id, "visibility", highlightBoroughs ? "visible" : "none");
  locationMap.setPaintProperty("borough-highlight-fill", "fill-opacity", selected ? ["case", chosen, .13, 0] : .025);
  locationMap.setPaintProperty("borough-highlight-line", "line-opacity", selected ? ["case", chosen, 1, .25] : .8);
  locationMap.setPaintProperty("borough-highlight-line", "line-width", selected ? ["case", chosen, 3.5, 1] : 1.5);
  installNycBoundary();
}

function propertyFeatureAtPoint(point) {
  const layers = ["property-selection", "property-points", "property-clusters"].filter(id => locationMap.getLayer(id));
  return layers.length ? locationMap.queryRenderedFeatures(point, {layers})[0] : null;
}

function syncPropertyVisibility() {
  if (!locationMap?.getStyle()) return;
  const visible = mapInventory === "properties" && !isHexLayer();
  for (const id of ["property-clusters", "property-points", "property-cluster-count", "property-rank-label", "property-selection", "property-selection-rank"]) {
    if (!locationMap.getLayer(id)) continue;
    const next = visible || (id.startsWith("property-selection") && isHexLayer()) ? "visible" : "none";
    if (locationMap.getLayoutProperty(id,"visibility") !== next) locationMap.setLayoutProperty(id,"visibility",next);
  }
}

function installPropertyLayers() {
  syncPropertyVisibility();
  if (!locationMap.isStyleLoaded() || !propertyMapData) return;
  if (!locationMap.getSource("property-opportunities")) {
    locationMap.addSource("property-opportunities", {type: "geojson", data: propertyMapData, cluster: true, clusterMaxZoom: 12, clusterRadius: 35});
    locationMap.addLayer({id: "property-clusters", type: "circle", source: "property-opportunities", filter: ["has", "point_count"], paint: {"circle-color": "#246da5", "circle-opacity": 1, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 13, 10, 18, 40, 24]}});
    locationMap.addLayer({id: "property-points", type: "circle", source: "property-opportunities", filter: ["!", ["has", "point_count"]], paint: {"circle-color": ["case", ["==", ["get", "approximate"], true], "#ffffff", ["get", "color"]], "circle-radius": ["case", ["get", "selected"], 16, 13], "circle-stroke-color": ["case", ["==", ["get", "approximate"], true], ["get", "color"], "#ffffff"], "circle-stroke-width": 3}});
    const font = locationMap.getStyle().layers.find(layer => layer.type === "symbol" && Array.isArray(layer.layout?.["text-font"]))?.layout["text-font"] || ["Open Sans Regular"];
    locationMap.addLayer({id:"property-cluster-count",type:"symbol",source:"property-opportunities",filter:["has","point_count"],layout:{"text-field":["get","point_count_abbreviated"],"text-font":font,"text-size":12,"text-allow-overlap":true},paint:{"text-color":"#ffffff"}});
    locationMap.addLayer({id:"property-rank-label",type:"symbol",source:"property-opportunities",filter:["!",["has","point_count"]],layout:{"text-field":["to-string",["get","rank"]],"text-font":font,"text-size":10,"text-allow-overlap":true},paint:{"text-color":"#102a33","text-halo-color":"#ffffff","text-halo-width":.7}});
  }
  const selectedProperty = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  const selectedArea = selectedProperty && allLocations().find(row => row.id === selectedProperty.location_id);
  const selection = {type:"FeatureCollection", features: selectedProperty && selectedArea && Number.isFinite(Number(selectedProperty.longitude)) && Number.isFinite(Number(selectedProperty.latitude)) ? [{
    type:"Feature", geometry:{type:"Point",coordinates:[Number(selectedProperty.longitude),Number(selectedProperty.latitude)]},
    properties:{property_id:selectedProperty.id,rank:selectedProperty.lead_type === "registry_record" ? "R" : (dashboard.properties || []).filter(row => row.lead_type !== "registry_record").findIndex(row => row.id === selectedProperty.id) + 1,
      color:colorFor(activeLayer === "inverse_walkability" ? selectedProperty.customer_access?.index : activeMetric(selectedArea)), selected:true}
  }] : []};
  if (!locationMap.getSource("property-selection")) {
    locationMap.addSource("property-selection", {type:"geojson", data:selection});
    locationMap.addLayer({id:"property-selection",type:"circle",source:"property-selection",paint:{"circle-color":["case",["==",["get","approximate"],true],"#ffffff",["get","color"]],"circle-radius":18,"circle-stroke-color":["get","color"],"circle-stroke-width":5}});
    const font = locationMap.getStyle().layers.find(layer => layer.type === "symbol" && Array.isArray(layer.layout?.["text-font"]))?.layout["text-font"] || ["Open Sans Regular"];
    locationMap.addLayer({id:"property-selection-rank",type:"symbol",source:"property-selection",layout:{"text-field":["to-string",["get","rank"]],"text-font":font,"text-size":11,"text-allow-overlap":true},paint:{"text-color":"#102a33","text-halo-color":"#ffffff","text-halo-width":1}});
  } else {
    const signature = JSON.stringify(selection);
    if (locationMap._groundworkSelection !== signature) { locationMap.getSource("property-selection").setData(selection); locationMap._groundworkSelection = signature; }
  }
  syncPropertyVisibility();
}

function renderMap() {
  updateHeatmapHelp();
  if (!locationMap) {
    try {
      locationMap = new maplibregl.Map({container: "mapStage", style: mapStyle(activeBasemap), center: [-73.96, 40.73], zoom: 11, minZoom: mapLimits[activeBasemap].minZoom, maxZoom: 19, maxBounds: mapLimits[activeBasemap].bounds, attributionControl: false});
    } catch {
      setMapViewStatus("Map unavailable: WebGL could not initialize. Rankings and detailed analysis remain available.", true);
      return;
    }
    locationMap.addControl(new maplibregl.NavigationControl({showCompass: true}), "top-left");
    locationMap.addControl(new maplibregl.AttributionControl({compact: true}), "bottom-right");
    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.id = "resetNycButton";
    resetButton.className = "map-reset-button";
    resetButton.textContent = "Reset to NYC";
    resetButton.addEventListener("click", resetToNYC);
    document.querySelector("#mapStage").append(resetButton);
    const attribution = document.querySelector("#mapStage .maplibregl-ctrl-attrib");
    attribution.querySelector("summary").addEventListener("click", () => {
      attribution.dataset.userOpened = attribution.open ? "false" : "true";
    });
    collapseMapAttribution();
    locationMap.on("zoomend", () => {
      if (isHexLayer()) showHexLayer();
    });
    mapSizeObserver = new ResizeObserver(() => requestAnimationFrame(() => {
      const bounds = document.querySelector("#mapStage").getBoundingClientRect();
      if (bounds.width && bounds.height) locationMap.resize();
    }));
    mapSizeObserver.observe(document.querySelector("#mapStage"));
    locationMap.on("load", () => {
      installNycBoundary();
      if (isHexLayer()) showHexLayer();
    });
    locationMap.on("idle", () => {
      installNycBoundary();
      installBoroughHighlight();
      installPropertyLayers();
      if (activeBasemap === "buildings3d" && !locationMap.getSource("existing-restaurants")) installRestaurantLayers(restaurantStyleRevision);
      if (isHexLayer() && !locationMap.getLayer("concept-hex-fill")) showHexLayer();
      if (activeBasemap === "buildings3d" && locationMap.getLayer("nyc-buildings-3d") && locationMap.isSourceLoaded("openmaptiles")) setMapViewStatus("");
      collapseMapAttribution();
    });
    locationMap.on("render", () => {
      collapseMapAttribution();
      const status = document.querySelector("#mapViewStatus");
      if (activeBasemap === "buildings3d" && !status.hidden && !status.classList.contains("is-error") &&
          locationMap.getLayer("nyc-buildings-3d") && locationMap.queryRenderedFeatures({layers: ["nyc-buildings-3d"]}).length) {
        setMapViewStatus("");
      }
    });
    locationMap.on("style.load", () => {
      installNycBoundary();
      installBoroughHighlight();
      installPropertyLayers();
      if (isHexLayer()) showHexLayer();
    });
    locationMap.on("error", event => {
      if (activeBasemap === "buildings3d" && (event.sourceId === "openmaptiles" || /openfreemap/i.test(event.error?.message || ""))) {
        fallbackToAerial("3D building tiles could not load. Aerial remains active.");
      }
    });
    locationMap.on("mousemove", (event) => {
      if (!isHexLayer()) return;
      const feature = hexAtPoint(event.point);
      locationMap.getCanvas().style.cursor = feature ? "pointer" : "";
      if (!feature) {
        hoveredHexId = null;
        highlightHex(null);
        mapPopup?.remove();
        return;
      }
      const identity = feature.id ?? feature.properties.cell_id ?? feature.properties.id;
      if (identity === hoveredHexId) return;
      hoveredHexId = identity;
      highlightHex(feature);
      showHexDetails(feature,event.lngLat);
    });
    locationMap.on("mousemove", event => {
      if (mapInventory !== "properties" || isHexLayer()) return;
      const feature = propertyFeatureAtPoint(event.point);
      locationMap.getCanvas().style.cursor = feature ? "pointer" : "";
      if (!feature) { mapPopup?.remove(); return; }
      const detail = document.createElement("div"); detail.className = "map-location-detail";
      if (feature.properties.cluster) {
        detail.innerHTML = `<strong>${displayNumber(Number(feature.properties.point_count))} Property Scenarios / Leads</strong><small>Zoom In To View Individual Properties</small>`;
      } else {
        const property = dashboard.properties.find(row => row.id === feature.properties.property_id);
        if (!property) return;
        detail.innerHTML = `<strong>${escapeHtml(property.address)}</strong><small>${propertyRecordLabel(property)}</small><div><span>${property.transaction === "purchase" ? "Purchase Price" : "Monthly Rent"}${property.lead_type === "synthetic" ? " (Modeled)" : ""}</span><b>${escapeHtml(property.price_label)}</b></div><div><span>Floor Area</span><b>${displayNumber(property.sqft)} Sq Ft</b></div><div><span>Area Score</span><b>${property.location_score}/100</b></div><div><span>Customer Access</span><b>${property.customer_access?.index == null ? "Unavailable" : `${property.customer_access.index}/100`}</b></div>${property.broker_name ? `<div><span>Broker / Owner</span><b>${escapeHtml(property.broker_name)}</b></div>` : ""}`;
      }
      mapPopup?.remove(); mapPopup = new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:14,maxWidth:"290px"}).setLngLat(feature.geometry.coordinates).setDOMContent(detail).addTo(locationMap);
    });
    locationMap.on("click", async event => {
      if (mapInventory !== "properties" || isHexLayer()) return;
      const feature = propertyFeatureAtPoint(event.point);
      if (!feature) return;
      if (feature.properties.cluster) {
        try {
          const source = locationMap.getSource("property-opportunities");
          const zoom = await source.getClusterExpansionZoom(Number(feature.properties.cluster_id));
          if (locationMap.getSource("property-opportunities") === source) locationMap.easeTo({center: feature.geometry.coordinates, zoom, duration: 400});
        } catch { /* A basemap change can replace the source while expansion is pending. */ }
      } else {
        const property = dashboard.properties.find(row => row.id === feature.properties.property_id);
        if (!property) return;
        selectOverviewResult(property.id, false);
      }
    });
    locationMap.on("click", (event) => {
      const feature = hexAtPoint(event.point);
      if (feature?.properties.level === "sector") {
        const ring = feature.geometry.coordinates[0];
        const center = ring.slice(0, -1).reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0]).map(value => value / (ring.length - 1));
        locationMap.easeTo({center, zoom: 12, duration: 450});
      } else if (feature) {
        highlightHex(feature);
        showHexDetails(feature,event.lngLat,true);
      }
    });
    locationMap.on("mousemove", event => {
      if (mapInventory === "properties" && propertyFeatureAtPoint(event.point)) return;
      if (activeBasemap !== "buildings3d" || isHexLayer() || pinned3DFeature) return;
      const feature = featureAtPoint(event.point);
      locationMap.getCanvas().style.cursor = feature ? "pointer" : "";
      if (!feature) {
        hovered3DFeatureId = "";
        mapPopup?.remove();
        return;
      }
      const identity = `${feature.layer.id}:${feature.id ?? JSON.stringify(feature.geometry?.coordinates?.[0]?.[0] ?? feature.properties)}`;
      if (identity === hovered3DFeatureId) return;
      hovered3DFeatureId = identity;
      show3DFeature(feature, event.lngLat);
    });
    locationMap.on("click", event => {
      if (mapInventory === "properties" && propertyFeatureAtPoint(event.point)) return;
      if (activeBasemap !== "buildings3d" || isHexLayer()) return;
      if (showExistingRestaurants && locationMap.getLayer("restaurant-points") &&
          locationMap.queryRenderedFeatures(event.point, {layers: ["restaurant-points", "restaurant-clusters"]}).length) {
        handleRestaurantClick(event);
        return;
      }
      const feature = featureAtPoint(event.point);
      if (feature) show3DFeature(feature, event.lngLat, true);
      else mapPopup?.remove();
    });
    const expand = document.createElement("button");
    expand.id = "expandMapButton";
    expand.className = "map-expand-button";
    expand.type = "button";
    expand.textContent = "⛶";
    expand.title = "Expand Map";
    expand.setAttribute("aria-label", "Expand Map");
    expand.addEventListener("click", () => toggleExpandedMap());
    document.querySelector("#mapStage").append(expand);
    const legend = document.createElement("div");
    legend.className = "map-legend";
    legend.innerHTML = '<div><b class="legend-recommendation-dot"></b><span>Recommended Area</span><span>0</span><i></i><span>100</span></div><div class="legend-precision-entry" hidden><b class="legend-approximate-dot"></b><span>Hollow = approximate scenario</span></div><div class="legend-restaurant-entry" hidden><b class="legend-restaurant-dot"></b><span>Existing Restaurant</span></div>';
    document.querySelector("#mapStage").append(legend);
    syncRestaurantVisibility();
  }
  mapPopup?.remove();
  pinned3DFeature = false;
  mapMarkers.forEach(marker => marker.remove());
  mapMarkers = [];
  if (isHexLayer()) showHexLayer();
  else clearHexLayer();
  const locationLookup = new Map(allLocations().map(row => [row.id, row]));
  const points = mapInventory === "properties"
    ? overviewRecommendations("properties").map((property,index) => ({
        property, location: locationLookup.get(property.location_id),
        latitude: Number(property.latitude), longitude: Number(property.longitude), id: property.id, rank: index + 1,
      }))
    : overviewRecommendations("areas")
      .map((location,index) => ({location, latitude: location.latitude, longitude: location.longitude, id: location.id, rank:index + 1}));
  const locations = points.filter(row => row.location && Number.isFinite(row.latitude) && Number.isFinite(row.longitude) && row.latitude >= 40.45 && row.latitude <= 40.95 && row.longitude >= -74.3 && row.longitude <= -73.65);
  if (mapInventory === "properties") {
    propertyMapData = {type:"FeatureCollection",features:locations.map(point => ({type:"Feature",geometry:{type:"Point",coordinates:[point.longitude,point.latitude]},properties:{property_id:point.property.id,rank:point.rank,color:colorFor(activeLayer === "inverse_walkability" ? point.property.customer_access?.index : activeMetric(point.location)),approximate:point.property.lead_type === "synthetic" || point.property.location_precision === "tract_approximate",selected:point.property.id === selectedPropertyId}}))};
    locationMap.getSource("property-opportunities")?.setData(propertyMapData);
  }
  installPropertyLayers();
  syncRestaurantVisibility();
  document.querySelector("#mapInventorySelect").disabled = isHexLayer();
  document.querySelector("#mapLayerSelect").disabled = !!activeHeatMetric;
  document.querySelector("#mapInventorySelect").hidden = isHexLayer();
  document.querySelector("#mapLayerSelect").hidden = isHexLayer() || !!activeHeatMetric;
  document.querySelector(".legend-precision-entry").hidden = mapInventory !== "properties" || !propertyMapData?.features.some(row => row.properties.approximate);
  document.querySelector(".map-legend")?.classList.toggle("is-hex", isHexLayer());
  document.querySelector(".legend-recommendation-dot + span").textContent = mapInventory === "properties" && !isHexLayer() ? "Property Scenario / Lead" : "Recommended Area";
  const selectedArea = selectedLocation();
  const areaPoints = mapInventory === "areas" && !locations.some(point => point.id === selectedId)
    ? [...locations, {location:selectedArea, id:selectedArea.id, latitude:selectedArea.latitude, longitude:selectedArea.longitude, outsideShortlist:true}] : locations;
  if (!isHexLayer() && mapInventory === "areas") areaPoints.filter(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)).forEach((point,index) => {
    const {location, property} = point;
    const selected = property ? property.id === selectedPropertyId : location.id === selectedId;
    const element = document.createElement("button");
    element.className = `map-score-marker${property ? " map-property-marker" : ""}${selected ? " is-selected" : ""}`;
    element.dataset.propertyId = property?.id || "";
    element.type = "button";
    element.textContent = point.outsideShortlist ? "●" : String(point.rank);
    element.style.backgroundColor = colorFor(activeMetric(location));
    element.title = `${point.outsideShortlist ? "Selected location outside displayed Top " + OVERVIEW_RESULT_LIMIT + " · " : ""}${property?.address || location.name} · ${property?.price_label || `Area Score ${location.opportunity}`}`;
    element.setAttribute("aria-label", element.title);
    const showDetail = () => {
      mapPopup?.remove();
      const propertyLabel = property ? propertyRecordLabel(property) : "Area assessment";
      const detail = document.createElement("div");
      detail.className = "map-location-detail";
      detail.innerHTML = `
        <strong>${escapeHtml(property?.address || location.name)}</strong>
        <div><span>Area Score</span><b>${location.opportunity}/100</b></div>
        <div><span>Customer Access</span><b>${(property ? property.customer_access?.index : location.inverse_walkability) ?? "Unavailable"}${(property ? property.customer_access?.index : location.inverse_walkability) != null ? "/100" : ""}</b></div>
        <small>${propertyLabel}</small>
        <p>${escapeHtml(location.name)}</p>
        ${property ? `<div><span>${property.transaction === "purchase" ? "Purchase Price" : "Monthly Rent"}${property.lead_type === "synthetic" ? " (Modeled)" : ""}</span><b>${escapeHtml(property.price_label || "Unavailable")}</b></div><div><span>Floor Area</span><b>${property.sqft ? `${displayNumber(property.sqft)} Sq Ft` : "Unavailable"}</b></div>` : `<div><span>Matching Scenarios</span><b>${(dashboard.properties || []).filter(row => row.geoid === location.geoid && row.lead_type === "synthetic").length}</b></div>`}
        ${property?.lead_type === "listing" ? `<div><span>Broker / Owner</span><b>${escapeHtml(property.broker_name || "Not In Source")}</b></div>` : ""}
      `;
      mapPopup = new maplibregl.Popup({closeButton: false, closeOnClick: false, offset: 16, maxWidth: "270px"})
        .setLngLat([point.longitude, point.latitude]).setDOMContent(detail).addTo(locationMap);
    };
    element.addEventListener("mouseenter", showDetail);
    element.addEventListener("focus", showDetail);
    element.addEventListener("mouseleave", () => mapPopup?.remove());
    element.addEventListener("blur", () => mapPopup?.remove());
    element.addEventListener("click", () => {
      selectedId = location.id;
      selectedPropertyId = property?.id || null;
      renderAll();
      revealSelectedRanking();
    });
    mapMarkers.push(new maplibregl.Marker({element, anchor: "center"}).setLngLat([point.longitude, point.latitude]).addTo(locationMap));
  });
  const key = `${mapInventory}:${dashboard.meta.data_release}:${locations.map(row => row.id).join(",")}`;
  if (key !== mapDataset && locations.length) {
    const latitudes = locations.map(row => row.latitude);
    const longitudes = locations.map(row => row.longitude);
    locationMap.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], {padding: 35, maxZoom: 14, duration: 0});
    mapDataset = key;
  }
  document.querySelector(".map-legend i").style.background = `linear-gradient(90deg, ${toneFor[activeLayer].join(",")})`;
  if (activeHeatMetric) {
    document.querySelector(".legend-recommendation-dot + span").textContent = `${heatmapTitles[activeHeatMetric]} · Relative Index`;
    document.querySelector(".map-legend i").style.background = "linear-gradient(90deg,#b2182b,#fddc7a,#1b9e77,#006837)";
  }
}

function assessmentBasis(location) {
  const mode = location.assessment_policy?.cuisine_mode;
  if (location.assessment_policy?.recommendation_eligible === false) return "Insufficient Evidence";
  if (mode === "cuisine_supply_supported") return "Cuisine-Supported Fit";
  if (mode === "pooled_cuisine_supply") return "Limited Cuisine Evidence";
  return "General Location Fit";
}

function renderIntel() {
  if (selectedLocation()._details_loaded === false) { hydrateSelectedLocation(); return; }
  renderResultNavigation();
  const location = selectedLocation();
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  const summary = document.querySelector("#selectedPropertySummary");
  summary.hidden = !property;
  summary.innerHTML = property ? `<span class="eyebrow">${property.lead_type === "synthetic" ? "Synthetic Property Scenario" : "Source-Reported Property Lead"}</span><strong>${escapeHtml(property.address)}</strong><small class="property-map-precision">${propertyPrecisionLabel(property)}</small><div><span>${property.transaction === "purchase" ? "Purchase" : "Lease"}</span><b>${escapeHtml(property.price_label)}</b></div><div><span>Floor Area</span><b>${displayNumber(property.sqft)} Sq Ft</b></div><div class="selected-property-actions"><button type="button" class="quiet-action" id="inspectSelectedProperty">Property Details</button><button type="button" class="quiet-action" id="inspectProperty3d">Inspect in 3D</button></div>` : "";
  document.querySelector("#inspectSelectedProperty")?.addEventListener("click", () => { propertyView = property.lead_type; propertyVisible = Math.max(12, (dashboard.properties || []).filter(row => row.lead_type === propertyView).findIndex(row => row.id === property.id) + 1); renderLease(); selectView("lease"); document.querySelector(`[data-property-card="${CSS.escape(property.id)}"]`)?.scrollIntoView({block:"center"}); });
  document.querySelector("#inspectProperty3d")?.addEventListener("click", async () => {
    selectView("discover");
    await changeMapView("buildings3d");
    focusPropertyOnMap(property);
  });
  document.querySelector("#selectedName").textContent = location.name;
  document.querySelector("#selectedMeta").textContent = `${location.borough} · ${titleCase(location.archetype)}${location.ranking_components?.has_estimated_components ? " · Estimated inputs" : ""}`;
  document.querySelector("#selectedScore").textContent = displayNumber(location.opportunity);
  document.querySelector("#scoreOrb").style.background = `conic-gradient(${colorFor(location.opportunity, "opportunity")} 0 ${location.opportunity}%, rgba(33,54,77,.95) ${location.opportunity}% 100%)`;
  document.querySelector("#confidencePill").textContent = `${location.confidence_score}% evidence strength`;
  document.querySelector("#confidencePill").title = "Assessment basis, not a calibrated probability of success";
  document.querySelector("#walkabilityPair").innerHTML = `
    <div><span>Walkability</span><strong>${location.walkability ?? "--"}<small>/100</small></strong></div>
    <button class="access-insight-link" id="openCustomerAccess" type="button" title="Network-Based Customer Access; Not Predicted Visits"><span>${property ? "Property Access" : "Customer Access"}</span><strong>${(property ? property.customer_access?.index : location.inverse_walkability) ?? "--"}<small>/100</small></strong></button>
  `;
  document.querySelector("#openCustomerAccess").addEventListener("click", () => selectView("access"));

  const ranking = location.ranking_components;
  const scoreSignals = ranking ? [
    {label: ranking.target === "archive_persistence_proxy" ? "Archive-Proxy Percentile" : "Survival Percentile", score: Math.round(100 * ranking.survival_percentile)},
    ranking.general_fit_index != null
      ? {label: "General Location Fit", score: ranking.general_fit_index}
      : {label: ranking.cuisine_scope === "general_restaurant_density" ? "General Restaurant Density" : "H3 Cuisine Supply", score: Math.round(100 * ranking.cuisine_gap)},
  ] : location.score_components.filter((component) => component.coverage > 0);
  if (!scoreSignals.length) scoreSignals.push({label: "Insufficient Evidence", score: 0});
  document.querySelector("#barStack").innerHTML = [...scoreSignals].sort((a, b) => b.score - a.score).slice(0, 3).map((component) => `
    <div class="bar-row">
      <div class="bar-line"><span>${component.label}</span><strong>${component.score}</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width:${component.score}%;background:${colorFor(component.score, "opportunity")}"></div></div>
    </div>
  `).join("");

  const signals = [...scoreSignals].sort((a, b) => b.score - a.score);
  document.querySelector("#driverList").innerHTML = `
    <li><span>Strongest Factor</span><strong>${escapeHtml(signals[0].label)}</strong></li>
    <li><span>Key Tradeoff</span><strong>${escapeHtml(signals[signals.length - 1].label)}</strong></li>
    <li><span>Cuisine Position</span><strong>${escapeHtml(location.concept_evidence.positioning)}</strong></li>
  `;
  document.querySelector("#selectedRecommendation").textContent = location.recommendation || "No decision summary available for this location.";
  const save = document.querySelector("#saveLocation");
  save.textContent = savedIds.includes(location.id) ? "Remove From Compare" : "Save To Compare";
  save.setAttribute("aria-pressed", String(savedIds.includes(location.id)));
}

function renderRanking() {
  const available = mapInventory === "properties" && !isHexLayer()
    ? (dashboard.properties || []).filter(row => row.lead_type !== "registry_record").length : dashboard.locations.length;
  document.querySelector("#opportunitiesHeading").textContent = available ? `Top ${Math.min(OVERVIEW_RESULT_LIMIT, available)} Opportunities` : "No matching recommendations";
  document.querySelector("#recommendationCount").textContent = `${Math.min(OVERVIEW_RESULT_LIMIT, available)} of ${available} returned matches`;
  document.querySelector("#recommendationLimit").value = String(OVERVIEW_RESULT_LIMIT);
  document.querySelector("#rankingBasis").textContent = mapInventory === "properties" && !isHexLayer()
    ? dashboard.meta.sort_by === "inverse_walkability" ? "Ordered by property customer access. Area scores describe the surrounding tract and do not determine this ordering."
    : dashboard.survival_model?.ranking_mode === "survival_cuisine_gap" ? "Ordered by 60% archive-persistence percentile and 40% cuisine gap inherited from the surrounding tract. Property budgets are eligibility filters; modeled space-match scores do not determine this order. Ties use stable property identifiers."
    : "Synthetic spaces use the existing match index: 70% area score, 23% modeled space readiness and format fit, and 7% budget fit. A better space match can outrank a higher-scoring area. Sourced leads use area score after budget screening. Registry research records are excluded. Match scores do not measure availability or success."
    : "Areas follow the active location or customer-access ranking for your concept and borough. The shortlist is separate from the full eligible population used for averages and medians.";
  const rows = overviewRecommendations("areas");
  const table = document.querySelector("#rankingTable");
  const previousTop = table.scrollTop;
  const previousLeft = table.scrollLeft;
  table.classList.toggle("is-property-ranking", mapInventory === "properties" && !isHexLayer());
  if (mapInventory === "properties" && !isHexLayer()) {
    const properties = overviewRecommendations("properties");
    const shown = properties;
    table.innerHTML = `<div class="table-row header"><span>#</span><span>Space / record type</span><span>${dashboard.survival_model?.ranking_mode === "survival_cuisine_gap" ? "Rank score" : "Match"}</span><span>Area</span><span>Access</span><span>Price</span><span>Size</span></div>${shown.map((row, index) => `<div class="table-row${row.id === selectedPropertyId ? " is-selected" : ""}" data-opportunity-property="${escapeHtml(row.id)}" aria-current="${row.id === selectedPropertyId}" tabindex="0"><span>${index + 1}</span><button class="place-name" type="button">${escapeHtml(row.address)}<small>${row.lead_type === "synthetic" ? "Synthetic · not a listing" : "Sourced lead · verify"} · ${row.transaction === "purchase" ? "Purchase" : "Lease"}</small></button><span data-column="Rank score" class="rank-score">${dashboard.survival_model?.ranking_mode === "survival_cuisine_gap" ? displayNumber(row.fit_score) : row.property_match_score ?? row.location_score}</span><span data-column="Area">${displayNumber(row.location_score)}</span><span data-column="Access">${row.customer_access?.index ?? "—"}</span><span class="rank-price">${escapeHtml(row.price_label)}</span><span>${displayNumber(row.sqft)} SF</span></div>`).join("")}${!properties.length ? '<div class="property-empty"><h3>No Properties Match This Brief</h3><button type="button" class="quiet-action" id="editOpportunityBrief">Edit Brief</button></div>' : ""}`;
    document.querySelector("#editOpportunityBrief")?.addEventListener("click", () => openBrief());
    document.querySelectorAll("[data-opportunity-property]").forEach(row => {
      const choose = () => {
        const property = properties.find(item => item.id === row.dataset.opportunityProperty);
        selectOverviewResult(property.id);
      };
      row.addEventListener("click", choose);
      row.addEventListener("keydown", event => { if (event.target === row && ["Enter", " "].includes(event.key)) { event.preventDefault(); choose(); } });
    });
    table.scrollTop = previousTop; table.scrollLeft = previousLeft;
    return;
  }
  table.innerHTML = `
    <div class="table-row header">
      <span>#</span><span>Location</span><span>Score</span><span>Access</span><span>Evidence</span><span>Compare</span>
    </div>
    ${rows.map((row, index) => `
      <div class="table-row${row.id === selectedId ? " is-selected" : ""}" data-id="${row.id}" tabindex="0" role="row" aria-current="${row.id === selectedId ? "true" : "false"}">
        <button type="button">${index + 1}</button>
        <button class="place-name" type="button">${escapeHtml(row.name)}</button>
        <span data-column="Score" class="${scoreClass(row.opportunity)}">${row.opportunity}</span>
        <span data-column="Access">${row.inverse_walkability ?? "--"}</span>
        <span data-column="Evidence">${row.confidence_score}%</span>
        <button class="save-row" type="button" data-save-id="${row.id}" aria-label="${savedIds.includes(row.id) ? "Remove" : "Save"} ${escapeHtml(row.name)} ${savedIds.includes(row.id) ? "from" : "to"} comparison" aria-pressed="${savedIds.includes(row.id)}">${savedIds.includes(row.id) ? "Saved" : "Save"}</button>
      </div>
    `).join("")}
  `;

  document.querySelectorAll(".table-row[data-id]").forEach((row) => {
    const choose = () => {
      selectedId = row.dataset.id;
      selectedPropertyId = null;
      renderAll();
    };
    row.addEventListener("click", choose);
    row.addEventListener("keydown", event => {
      if (event.target === row && (event.key === "Enter" || event.key === " ")) {event.preventDefault(); choose();}
    });
  });
  document.querySelectorAll("[data-save-id]").forEach(button => button.addEventListener("click", event => {
    event.stopPropagation();
    toggleSavedLocation(button.dataset.saveId);
  }));
  table.scrollTop = previousTop;
  table.scrollLeft = previousLeft;
}

function revealSelectedRanking() {
  const table = document.querySelector("#rankingTable");
  const propertyMode = mapInventory === "properties" && !isHexLayer();
  const row = [...table.querySelectorAll(".table-row[data-id], .table-row[data-opportunity-property]")].find(item => propertyMode ? item.dataset.opportunityProperty === selectedPropertyId : item.dataset.id === selectedId);
  if (!row) return;
  const rowBounds = row.getBoundingClientRect();
  const tableBounds = table.getBoundingClientRect();
  const headerHeight = table.querySelector(".table-row.header")?.getBoundingClientRect().height || 0;
  if (rowBounds.top < tableBounds.top + headerHeight) table.scrollTop += rowBounds.top - tableBounds.top - headerHeight;
  else if (rowBounds.bottom > tableBounds.bottom) table.scrollTop += rowBounds.bottom - tableBounds.bottom;
}

function displayNumber(value) {
  return value === null || value === undefined ? "Unavailable" : Math.round(value).toLocaleString("en-US");
}

function householdIncome(value) {
  if (value == null || value === "" || typeof value === "boolean" || !Number.isFinite(Number(value)) || Number(value) < 0) return "Unavailable";
  // ACS B19013's upper open interval is exported as 250001, not an exact income.
  return Number(value) === 250001 ? "$250,000+" : fmtDollar(Math.round(Number(value) / 100) * 100);
}

function locationComparisonMarkup(location) {
  const comparison = dashboard.comparison;
  if (!comparison?.complete_population || !comparison.count || comparison.median == null) return '<p class="decision-note">Population comparison unavailable. No median is inferred from the displayed shortlist.</p>';
  const value = location[comparison.metric];
  const inPopulation = location.assessment_policy?.recommendation_eligible && (comparison.geography === "New York City" || comparison.geography === location.borough);
  const delta = typeof value === "number" && inPopulation ? value - comparison.median : null;
  const cell = (label, score) => `<div><span>${label}</span><strong>${score}</strong></div>`;
  const position = number => Math.max(0,Math.min(100,number));
  return `<section class="score-comparison"><div class="card-heading"><h3>${escapeHtml(comparison.label)} in context</h3><span class="muted">${escapeHtml(comparison.geography)}</span></div>
    <div class="comparison-scale" role="img" aria-label="Selected ${value ?? 'unavailable'}, population mean ${comparison.mean.toFixed(1)}, median ${comparison.median.toFixed(1)} out of 100">
      <span class="scale-line"></span><i class="scale-mark scale-mean" style="left:${position(comparison.mean)}%" title="Mean ${comparison.mean.toFixed(1)}"></i><i class="scale-mark scale-median" style="left:${position(comparison.median)}%" title="Median ${comparison.median.toFixed(1)}"></i>${typeof value === "number" ? `<i class="scale-mark scale-selected" style="left:${position(value)}%" title="Selected ${value.toFixed(1)}"></i>` : ""}
    </div><div class="scale-endpoints"><span>0 · Lower relative score</span><span>100 · Higher relative score</span></div>
    <div class="comparison-values">
    ${cell("Selected Location", value == null ? "Unavailable" : `${value.toFixed(1)}/100`)}
    ${cell("Population Mean", `${comparison.mean.toFixed(1)}/100`)}
    ${cell("Population Median", `${comparison.median.toFixed(1)}/100`)}
    ${cell("Difference From Median", delta == null ? "Outside Comparable Population" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)} points`)}
    </div><details class="comparison-method"><summary>${displayNumber(comparison.count)} comparable tracts · How this comparison works</summary><p>${displayNumber(comparison.eligible_count)} eligible tracts. ${escapeHtml(comparison.definition)}</p></details></section>`;
}

function modelEvidenceMarkup(location) {
  const decision = location.model_assessment;
  if (!decision) return "";
  const ranking = location.ranking_components || {};
  const support = location.concept_evidence?.support || {};
  const references = [["Archive-proxy component", ranking.survival_reference_evidence], ["Cuisine-gap component", ranking.gap_reference_evidence]].filter(([,value]) => value);
  return `<details class="factor-details"><summary>Data support and fallback sources${references.length ? " · estimated inputs" : ""}</summary>
    <p>${references.length ? "The 60/40 score includes reference-area estimates. Borrowed evidence is not a direct observation for this tract." : "The existing 60/40 score uses the available model components. The score is a relative index, not a probability of business success."}</p>
    ${references.map(([label,source]) => `<div class="intelligence-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(titleCase(source.scope))} · ${source.reference_count} references<small>${source.small_sample ? "Very limited sample · " : ""}${source.nearest_reference_miles == null ? "Distance unavailable" : `Nearest reference ${source.nearest_reference_miles} miles`} · median of available references</small></dd></div>`).join("")}
    ${ranking.cuisine_scope === "general_restaurant_density" ? "<p>The 40% gap component uses all-cuisine restaurant density because a dedicated cuisine surface is unavailable.</p>" : ""}
    <p>Recorded local restaurant inventory: ${displayNumber(support.local_inventory_records)}. Cuisine-label coverage: ${Math.round((support.label_coverage || 0)*100)}%. Competition context: ${escapeHtml((support.reference_scope || "unavailable").replaceAll("_", " "))}.</p>
    ${decision.small_sample ? `<p>Only ${decision.comparison_areas} areas have scores in this comparison. Treat the relative ordering as provisional.</p>` : ""}
    <p>Available restaurant records do not measure customer demand or verify current property availability.</p></details>`;
}

function renderMarketProfile() {
  if (selectedLocation()._details_loaded === false) { hydrateSelectedLocation(); return; }
  const location = selectedLocation(), profile = location.market_profile || {};
  const factors = [...location.score_components].filter(row => row.coverage > 0 && row.score != null).sort((a,b) => b.score - a.score);
  const modelRanking = Boolean(location.ranking_components);
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId && row.location_id === location.id);
  const localProperties = (dashboard.properties || []).filter(row => row.location_id === location.id && row.lead_type !== "registry_record");
  const scenarios = localProperties.filter(row => row.lead_type === "synthetic").length;
  const sourced = localProperties.filter(row => row.lead_type === "listing").length;
  const residentDetails = document.querySelector("#residentDetails"), transitDetails = document.querySelector("#transitDetails");
  const score = value => value == null ? "Unavailable" : `${Math.round(value)}/100`;
  const row = (label,value,note="") => `<div class="intelligence-row"><dt>${label}</dt><dd>${value}${note ? `<small>${note}</small>` : ""}</dd></div>`;
  const factor = (item, type) => `<article class="factor-card ${type}"><span class="eyebrow">${type === "strength" ? "Strongest signal" : "Key tradeoff"}</span>${item ? `<div class="factor-heading"><h3>${escapeHtml(item.label)}</h3><strong>${score(item.score)}</strong></div><meter min="0" max="100" value="${item.score}" aria-label="${escapeHtml(item.label)}: ${item.score} out of 100"></meter><p>${escapeHtml(item.description || "Relative screening factor for this concept.")}</p><small>${item.coverage}% evidence coverage</small>` : '<p>No recorded evidence for this assessment.</p>'}</article>`;
  document.querySelector("#scorecardBoard").innerHTML = `
    <article class="location-hero">
      <div><span class="eyebrow">${escapeHtml(location.borough)} · ${escapeHtml(profile.neighborhood || "Tract assessment")}</span><h2>${escapeHtml(location.name)}</h2><p>${escapeHtml(location.recommendation || "Review the available evidence before shortlisting this area.")}</p><div class="hero-evidence"><span>${assessmentBasis(location)}</span><span><b>${location.confidence_score}%</b> evidence strength</span></div></div>
      <div class="hero-score"><strong>${location.opportunity}</strong><span>/ 100</span><small>Location score</small></div>
    </article>
    ${location.ranking_components ? `<section class="profile-section"><div class="card-heading"><h3>Two-stage model</h3><span>60% / 40%</span></div><p>${location.ranking_components.general_fit_index != null ? "Archive-persistence percentile / general location fit" : location.ranking_components.cuisine_scope === "general_restaurant_density" ? "Archive-persistence percentile / all-cuisine restaurant density gap" : "Archive-persistence percentile / H3 cuisine gap"} · not a survival probability</p><dl>${row("Three-year archive-persistence proxy", location.survival?.status === "available" ? `${(100 * location.survival.probability).toFixed(1)}%` : "Unavailable", "Experimental archive-disappearance estimate; not verified business survival")}</dl></section>` : ""}
    ${modelEvidenceMarkup(location)}
    ${locationComparisonMarkup(location)}
    <section class="profile-section"><div class="section-intro"><h3>${modelRanking ? "Area context" : "What shapes this recommendation"}</h3><p>${modelRanking ? "Screening factors provide context; the two-stage model above determines the ranking." : "Compare the strongest available screening factor with the area’s main constraint."}</p></div><div class="factor-pair">${factor(factors[0],"strength")}${factor(factors.length > 1 ? factors[factors.length-1] : null,"tradeoff")}</div>
      <details class="factor-details"><summary>All scoring factors & evidence coverage</summary><div class="comparison-scroll"><table class="intelligence-table"><thead><tr><th>Factor</th><th>Relative score</th><th>Coverage</th></tr></thead><tbody>${location.score_components.map(item => `<tr><th scope="row">${escapeHtml(item.label)}<small>${escapeHtml(item.description || "")}</small></th><td>${item.coverage > 0 ? score(item.score) : "Unavailable"}</td><td>${item.coverage}%</td></tr>`).join("")}</tbody></table></div></details>
    </section>
    <section class="profile-section"><div class="section-intro"><h3>Market intelligence</h3><p>Source observations and area context. Open a section for deeper exploration.</p></div>
      <div class="intelligence-grid">
        <article class="intelligence-card"><div class="card-heading"><h3>People & workforce</h3><span class="source-tag">ACS · LODES</span></div><dl>
          ${row("Residents",displayNumber(profile.population),"2020–2024 ACS estimate")}
          ${row("Workplace jobs",displayNumber(profile.jobs),"2023 LODES · separate from residents")}
          ${row("Median household income",householdIncome(profile.median_household_income),Number(profile.median_household_income) === 250001 ? 'ACS upper open interval · not an exact value' : profile.income_margin_of_error == null ? "ACS five-year estimate · rounded to $100" : `±${fmtDollar(profile.income_margin_of_error)} margin of error`)}
          </dl><div id="demographicsDetailMount"></div></article>
        <article class="intelligence-card"><div class="card-heading"><h3>Transit & customer access</h3><span class="source-tag">Indices + source data</span></div><dl>
          ${row("Walkability",score(location.walkability),"EPA built-environment index")}
          ${row("Network customer access",score(location.inverse_walkability),"Relative access · not travel time")}
          ${row("Nearest subway",profile.subway_distance_miles == null ? "Unavailable" : `${Number(profile.subway_distance_miles).toFixed(2)} mi`,escapeHtml(profile.nearest_subway_station || ""))}
          ${row("Station entries",displayNumber(profile.nearest_subway_weekly_ridership),escapeHtml(profile.subway_vintage || "Nearest station · sampled week"))}
          </dl><div id="transitDetailMount"></div><button class="text-action" type="button" data-detail-view="access">Explore customer access →</button></article>
        <article class="intelligence-card"><div class="card-heading"><h3>Competition & local activity</h3><span class="source-tag">Recorded activity</span></div><dl>
          ${row("Recorded restaurants",displayNumber(profile.active_restaurants),"DOHMH records in this tract")}
          ${row("Citi Bike departures",displayNumber(profile.bike_departures_latest_month ?? profile.bike_departures_august_2026),escapeHtml(profile.bike_activity_month || "Latest available month"))}
          ${row("Pedestrian count",displayNumber(profile.pedestrian_counter_latest),profile.pedestrian_counter_distance_miles == null ? "Nearest monitor · observation date unavailable" : `${Number(profile.pedestrian_counter_distance_miles).toFixed(2)} mi to monitor · date unavailable`)}
          </dl><button class="text-action" type="button" data-detail-view="whitespace">Explore nearby restaurants →</button>
          <details class="inline-details"><summary>10-minute walking catchment</summary><div class="catchment-result" id="catchmentResult"><p>Analysis starts at the tract centroid, not a storefront.</p><button class="quiet-action" type="button" id="analyzeCatchment">Analyze walking network</button></div></details></article>
        <article class="intelligence-card"><div class="card-heading"><h3>Space & cost context</h3><span class="source-tag">Planning inputs</span></div>
          ${property ? `<div class="property-context-note"><span class="record-badge ${property.lead_type}">${propertyRecordLabel(property)}</span><strong>${escapeHtml(property.address)}</strong><span>${escapeHtml(property.price_label)}</span></div>` : '<p class="muted">Select a property scenario or sourced lead to carry its assumptions into your plan.</p>'}
          <dl>${row("Space candidates in this tract",`${scenarios} scenarios · ${sourced} sourced leads`,"Scenarios are not available listings")}
          ${row("Reported vacant parcels",displayNumber(profile.reported_vacant_storefronts),"DOF filings · not verified availability")}
          ${row(state.dealType === "purchase" ? "Purchase budget" : "Rent budget / month",state.dealType === "purchase" ? fmtPrice(state.purchaseBudget) : fmtDollar(state.rentCap),"Your brief assumption")}</dl><button class="text-action" type="button" data-detail-view="lease">Explore space options →</button></article>
      </div>
    </section>
    <details class="profile-limitations" id="analysisLimitations"><summary>Evidence, limitations & due diligence <span>${location.confidence_score}% evidence strength</span></summary><p>Tract-level screening estimates and relative indices are not building-level demand measurements or validated restaurant-success probabilities. Finer H3 cells do not increase the precision of their source data. Property scenarios are synthetic; sourced terms and availability require verification.</p><ul>${(location.risk_flags || []).map(risk => `<li>${escapeHtml(risk)}</li>`).join("")}</ul><p>ACS median household income of $250,000+ is an upper open interval. <a href="https://data.census.gov/table/ACSDT5Y2024.B19013" target="_blank" rel="noopener noreferrer">Census B19013 documentation</a>.</p><button class="text-action" type="button" data-detail-view="layers">Sources & research →</button></details>
  `;
  document.querySelector("#demographicsDetailMount").append(residentDetails);
  document.querySelector("#transitDetailMount").append(transitDetails);
  document.querySelectorAll("[data-detail-view]").forEach(button => button.addEventListener("click", () => selectView(button.dataset.detailView)));
  const cached = catchmentCache.get(`${location.id}:${dashboard.meta.concept.cuisine}`);
  if (cached) renderCatchmentResult(cached);
  else document.querySelector("#analyzeCatchment").addEventListener("click", analyzeSelectedCatchment);
}

function renderCustomerAccess() {
  const board = document.querySelector("#customerAccessBoard");
  if (!board || !dashboard) return;
  const revision = ++customerAccessRequest;
  const location = selectedLocation();
  const access = location.customer_access || {};
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId && row.location_id === location.id);
  const percentage = value => value == null ? "Unavailable" : `${Math.round(value * 100)}%`;
  const options = (values, selected) => values.map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`).join("");
  const priceField = mode => mode === "tier"
    ? `<label class="control-field"><span>Price Range</span><select name="priceTier">${options(Object.entries(PRICE_DEFAULTS).map(([tier, price]) => [tier, `${tier} · About $${price} Per Guest`]), state.priceTier)}</select></label>`
    : `<label class="control-field"><span>Spend Per Guest ($)</span><input name="averageCheck" type="number" min="5" max="250" step="1" required value="${dashboard.meta.concept.average_check}" /></label>`;
  const measure = (label, value, caption) => `<div class="market-measure"><span>${label}</span><strong>${value}</strong><small>${caption}</small></div>`;
  board.innerHTML = `
    <div class="access-heading"><div><span class="eyebrow">${escapeHtml(location.borough)}</span><h3>${escapeHtml(location.name)}</h3></div><span class="access-status">${access.index == null ? "Limited Coverage" : "Network Assessment"}</span></div>
    ${property ? `<div class="selected-property-access"><div><span>${propertyRecordLabel(property)}</span><strong>${escapeHtml(property.address)}</strong></div><div><span>Property Access</span><strong>${property.customer_access?.index == null ? "Unavailable" : `${property.customer_access.index}/100`}</strong></div></div>` : ""}
    <div class="access-summary market-measures">
      ${measure("Area access score", access.index == null ? "Unavailable" : `${access.index}<small>/100</small>`, "Walking network from the tract center")}
      ${measure("Resident Reach", displayNumber(access.resident_opportunities), "Distance-weighted residents")}
      ${measure("Workplace Reach", displayNumber(access.worker_opportunities), "Distance-weighted jobs")}
      ${measure("Reachable Origins", displayNumber(access.reachable_origin_tracts), `${access.max_walk_minutes || 30}-Minute Walking Catchment`)}
    </div>
    <form class="access-controls" id="customerAccessForm" data-price-mode="${state.priceMode}">
      <label class="control-field"><span>Dining Style</span><select name="serviceStyle">${options([["quick_service", "Quick Service"], ["casual", "Casual Dining"], ["fine_dining", "Fine Dining"]], state.serviceStyle)}</select></label>
      <label class="control-field"><span>Customer Focus</span><select name="audience">${options([["residents", "Local Residents"], ["workers", "Nearby Workers"], ["destination", "Destination Diners"]], state.audience)}</select></label>
      <label class="control-field"><span>Service Hours</span><select name="daypart">${options([["all_day", "All Day"], ["morning", "Morning"], ["lunch", "Lunch"], ["evening", "Evening"]], state.daypart)}</select></label>
      <div id="accessPriceValue">${priceField(state.priceMode)}</div>
      <div class="access-form-actions"><div class="segmented-control" role="group" aria-label="Customer Access Price Input"><button type="button" data-access-price="tier" aria-pressed="${state.priceMode === "tier"}">Price Tier</button><button type="button" data-access-price="exact" aria-pressed="${state.priceMode === "exact"}">Per Guest</button></div><button class="primary-action" type="submit">Update Assessment</button></div>
    </form>
    <div class="access-detail-grid"><section class="access-origins"><div class="access-section-head"><h3>Origin Areas</h3><button class="quiet-action" id="accessMapButton" type="button">View On Map</button></div><div id="accessOriginRows" aria-live="polite">${access.index == null ? '<p class="access-empty">Insufficient coverage for a customer-access ranking.</p>' : '<p class="access-empty">Loading origin areas…</p>'}</div></section>
    <aside class="access-coverage"><h3>Assessment Coverage</h3><div class="kv"><span>Walking Routes</span><strong>${percentage(access.routing_coverage)}</strong></div><div class="kv"><span>Resident Income</span><strong>${percentage(access.income_coverage)}</strong></div><div class="kv"><span>Area Walkability</span><strong>${location.walkability ?? "--"}/100</strong></div><div class="kv"><span>Travel Half-Life</span><strong>${access.travel_half_life_minutes ?? "--"} min</strong></div><div class="kv"><span>Assessment Date</span><strong>${escapeHtml(access.as_of || "Unavailable")}</strong></div>
    <details class="access-assumptions"><summary>Assessment Basis</summary><p>Local OSM walking routes, ACS residents and LODES jobs. Tract centroids represent origin areas. Travel and affordability settings are assumptions; transit journeys are not included.</p></details></aside></div>
    <div class="access-footer"><small>Relative access estimates, not predicted visits.</small><button class="quiet-action" id="accessRankButton" type="button">${state.sortBy === "inverse_walkability" ? "Restore Location Ranking" : "Rank Locations By Access"}</button></div>
  `;
  const form = document.querySelector("#customerAccessForm");
  form.querySelectorAll("[data-access-price]").forEach(button => button.addEventListener("click", () => {
    form.dataset.priceMode = button.dataset.accessPrice;
    form.querySelectorAll("[data-access-price]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    document.querySelector("#accessPriceValue").innerHTML = priceField(form.dataset.priceMode);
  }));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    state.serviceStyle = values.get("serviceStyle");
    state.audience = values.get("audience");
    state.daypart = values.get("daypart");
    state.priceMode = form.dataset.priceMode;
    if (state.priceMode === "tier") { state.priceTier = values.get("priceTier"); state.averageCheck = PRICE_DEFAULTS[state.priceTier]; }
    else state.averageCheck = Number(values.get("averageCheck"));
    syncBriefControls();
    const apply = form.querySelector('[type="submit"]');
    apply.disabled = true;
    apply.textContent = "Updating…";
    try {
      await loadDashboard();
    } finally {
      apply.disabled = false;
      apply.textContent = "Update Assessment";
    }
  });
  document.querySelector("#accessMapButton").addEventListener("click", () => {setActiveLayer("inverse_walkability"); selectView("discover");});
  document.querySelector("#accessRankButton").addEventListener("click", async () => {
    const previous = state.sortBy;
    state.sortBy = state.sortBy === "inverse_walkability" ? "opportunity" : "inverse_walkability";
    if (!await loadDashboard()) { state.sortBy = previous; return; }
    setActiveLayer(state.sortBy === "inverse_walkability" ? "inverse_walkability" : "opportunity");
    selectView("discover");
  });
  if (activeView !== "access" || access.index == null) return;
  const params = conceptParams();
  params.set("geoid", location.geoid);
  const key = params.toString();
  const showOrigins = origins => {
    const target = document.querySelector("#accessOriginRows");
    if (!target) return;
    target.innerHTML = origins.length ? `<table class="access-origin-table"><thead><tr><th scope="col">Area</th><th scope="col">Walk</th><th scope="col">Weighted Reach</th></tr></thead><tbody>${origins.map(row => `<tr><th scope="row">${escapeHtml(row.name)}<small>Tract ${escapeHtml(row.geoid.slice(-6))}</small></th><td>${row.walking_minutes} min</td><td>${displayNumber(row.weighted_opportunities)}</td></tr>`).join("")}</tbody></table>` : '<p class="access-empty">No reachable origin areas recorded.</p>';
  };
  if (customerAccessCache.has(key)) {showOrigins(customerAccessCache.get(key)); return;}
  fetch(`/api/customer-access?${params}`).then(response => {if (!response.ok) throw new Error("Unavailable"); return response.json();}).then(result => {
    if (revision !== customerAccessRequest || selectedId !== location.id || activeView !== "access") return;
    customerAccessCache.set(key, result.origins || []);
    showOrigins(result.origins || []);
  }).catch(() => {
    if (revision !== customerAccessRequest || activeView !== "access") return;
    document.querySelector("#accessOriginRows").innerHTML = '<p class="access-empty">Origin details are currently unavailable.</p><button class="quiet-action" id="retryAccessOrigins" type="button">Retry</button>';
    document.querySelector("#retryAccessOrigins").addEventListener("click", renderCustomerAccess);
  });
}

function renderCatchmentResult(evidence) {
  const container = document.querySelector("#catchmentResult");
  container.innerHTML = evidence.status === "available" ? `<div class="market-measures">
    <div class="market-measure"><span>Reachable Restaurants</span><strong>${displayNumber(evidence.recorded_restaurants)}</strong><small>DOHMH records · 10-minute walk</small></div>
    <div class="market-measure"><span>Subway Stations</span><strong>${displayNumber(evidence.nearby_subway_stations)}</strong><small>Reachable from tract centroid</small></div>
    <div class="market-measure"><span>Same Cuisine</span><strong>${displayNumber(evidence.same_cuisine_restaurants)}</strong><small>Classified restaurants only</small></div>
  </div>` : `<span>Walking Network Unavailable For This Tract Centroid.</span>`;
}

async function analyzeSelectedCatchment() {
  const location = selectedLocation();
  const cuisine = dashboard.meta.concept.cuisine;
  const container = document.querySelector("#catchmentResult");
  container.innerHTML = "<span>Analyzing Walk Network...</span>";
  try {
    const response = await fetch("/api/sites/analyze", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({latitude: location.latitude, longitude: location.longitude, cuisine, profile: state.profile, dietary: state.dietary})});
    if (!response.ok) throw new Error("Catchment request failed");
    const result = await response.json();
    if (selectedId !== location.id) return;
    catchmentCache.set(`${location.id}:${cuisine}`, result.site_evidence);
    renderCatchmentResult(result.site_evidence);
  } catch {
    container.innerHTML = '<span>Walking Analysis Unavailable.</span><button class="quiet-action" type="button" id="retryCatchment">Retry</button>';
    document.querySelector("#retryCatchment").addEventListener("click", analyzeSelectedCatchment);
  }
}

const advisorPreview = document.body.dataset.advisorPreview;
const advisorModeControl = document.querySelector("#siteAdvisorMode");
const advisorChat = {
  form: document.querySelector("#advisorChatForm"),
  input: document.querySelector("#advisorChatMessage"),
  send: document.querySelector("#advisorChatSend"),
  thread: document.querySelector("#advisorChatThread"),
  welcome: document.querySelector("#advisorChatWelcome"),
  status: document.querySelector("#advisorChatStatus"),
  scope: document.querySelector("#advisorChatDashboardScope"),
  query: null,
  context: null,
  controller: null,
};
const decisionLabCurrency = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD", minimumFractionDigits: 0});
let advisorRevision = 0;
let advisorEvidenceVersion = null;
let decisionLabController = null;
let advisorResearchKey = null;
let advisorBriefKey = null;
let dashboardModulesInitialized = false;

function updateAdvisorChrome() {
  const advisorOpen = activeView === "advisor";
  document.body.classList.toggle("advisor-open", advisorOpen);
  document.body.classList.toggle("advisor-sample", advisorOpen && advisorModeControl.value === "sample");
}

function updateAdvisorMode() {
  updateAdvisorChrome();
  for (const element of document.querySelectorAll("[data-advisor-mode]")) {
    const visible = element.dataset.advisorMode === advisorModeControl.value;
    element.hidden = !visible;
    element.querySelectorAll("input, select, textarea").forEach(field => { field.disabled = !visible; });
  }
  document.querySelector("#advisorResearchTools").open = advisorModeControl.value === "sample";
  resetAdvisorResults();
}

advisorModeControl.addEventListener("change", () => {
  updateAdvisorMode();
  if (advisorModeControl.value === "live") initializeDashboardModules({showBrief: false});
});
updateAdvisorMode();

function renderSiteBrief(result, panel) {
  const append = (parent, tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  panel.replaceChildren();
  const summary = append(panel, "p", result.summary);
  summary.id = "siteBriefSummary";
  const assumptions = result.assumptions;
  const inputText = [assumptions.cuisine, assumptions.average_check == null ? null : `$${assumptions.average_check} per guest`,
    assumptions.daypart, assumptions.audience].filter(Boolean).map(value => value.replaceAll("_", " "));
  if (inputText.length) append(panel, "p", `Brief assumptions: ${inputText.join(" · ")}`);
  if (result.economics) append(panel, "p", result.economics);
  for (const site of result.sites) {
    const section = append(panel, "section", "");
    section.className = "site-advisor-evidence";
    append(section, "h3", site.name);
    if (site.gaps.length) append(section, "p", `Missing evidence: ${site.gaps.join(", ")}.`);
    for (const caution of site.cautions) append(section, "p", caution);
    append(section, "strong", "Verify before touring");
    const checks = append(section, "ul", "");
    site.checks.forEach(check => append(checks, "li", check));
    const details = append(section, "details", "");
    append(details, "summary", "Supporting evidence");
    const list = append(details, "ul", "");
    for (const fact of site.facts) {
      const item = append(list, "li", `${fact.label}: ${fact.value ?? "Unavailable"} (${fact.basis})`);
      if (fact.source && fact.value != null) {
        const label = `${fact.source.name} · ${fact.source.vintage}`;
        item.append(" · ");
        if (fact.source.url?.startsWith("https://")) {
          const link = append(item, "a", label);
          link.href = fact.source.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
        } else append(item, "span", label);
      }
    }
  }
  if (result.coverage.survival && result.coverage.survival !== "available") {
    append(panel, "p", "No validated survival estimate was used in this brief.");
  }
  append(panel, "p", result.limitations);
  panel.hidden = false;
}

async function generateSiteBrief(event) {
  const generate = document.querySelector("#generateSiteBrief");
  const polish = document.querySelector("#polishSiteBrief");
  const status = document.querySelector("#siteBriefStatus");
  const panel = document.querySelector("#siteBriefResult");
  const wording = event.currentTarget === polish;
  const revision = advisorRevision;
  const modeAtRequest = advisorModeControl.value;
  const sample = modeAtRequest === "sample";
  const params = sample ? null : conceptParams();
  const token = advisorEvidenceVersion;
  if (wording && !token) return;
  generate.disabled = polish.disabled = true;
  status.hidden = false;
  status.textContent = wording ? "Polishing wording locally…" : "Preparing evidence brief…";
  if (!wording) {
    polish.hidden = true;
    advisorEvidenceVersion = null;
    panel.hidden = true;
  }
  try {
    const response = await fetch(sample ? "/api/site-brief/sample" : `/api/site-brief?${params}`, {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify(wording ? {wording: true, evidence_version: token} : {}),
    });
    const result = await response.json();
    if (revision !== advisorRevision) return;
    if (!sample && String(params) !== String(conceptParams())) {
      status.textContent = "Search settings changed. Generate a new brief.";
      return;
    }
    if (!response.ok) throw new Error(result.error || "Site brief unavailable.");
    if (wording) {
      if (result.evidence_version !== token) throw new Error("Evidence changed. Generate a new brief.");
      if (result.mode !== "local_model") {
        status.textContent = "Local AI is unavailable or busy. Your evidence brief is unchanged.";
        return;
      }
      panel.querySelector("#siteBriefSummary").textContent = result.summary;
    } else {
      advisorEvidenceVersion = result.evidence_version;
      renderSiteBrief(result, panel);
      polish.hidden = !document.body.hasAttribute("data-advisor-wording");
    }
    status.textContent = [result.scope, wording ? "Local AI wording" : "Evidence brief", result.release].filter(Boolean).join(" · ");
  } catch (error) {
    if (revision === advisorRevision) status.textContent = error.message || "Site brief unavailable.";
  } finally {
    generate.disabled = polish.disabled = false;
  }
}

document.querySelector("#generateSiteBrief").addEventListener("click", generateSiteBrief);
document.querySelector("#polishSiteBrief").addEventListener("click", generateSiteBrief);

async function compareSiteScenario(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const panel = document.querySelector("#siteScenarioResult");
  const status = document.querySelector("#siteScenarioStatus");
  const revision = advisorRevision;
  const modeAtRequest = advisorModeControl.value;
  const sample = modeAtRequest === "sample";
  const params = sample ? null : conceptParams();
  const fields = new FormData(form);
  const changes = {};
  if (fields.get("average_check") !== "") changes.average_check = Number(fields.get("average_check"));
  if (fields.get("daypart")) changes.daypart = fields.get("daypart");
  panel.hidden = true;
  panel.replaceChildren();
  if (!Object.keys(changes).length) {
    status.textContent = "Change spend per guest or trading period first.";
    return;
  }
  button.disabled = true;
  status.textContent = sample ? "Comparing saved shortlists…" : "Recomputing both shortlists…";
  try {
    const response = await fetch(sample ? "/api/site-brief/sample/scenario" : `/api/site-brief/scenario?${params}`, {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(changes),
    });
    const result = await response.json();
    if (revision !== advisorRevision) return;
    if (!sample && String(params) !== String(conceptParams())) {
      status.textContent = "Search settings changed. Compare again.";
      return;
    }
    if (!response.ok) throw new Error(result.error || "Scenario comparison unavailable.");
    const write = (tag, text) => {
      const element = document.createElement(tag);
      element.textContent = text;
      panel.append(element);
      return element;
    };
    const formatInputs = ({average_check, daypart}) => `$${average_check} per guest · ${daypart.replaceAll("_", " ")}`;
    write("p", `${formatInputs(result.inputs[0])} → ${formatInputs(result.inputs[1])}`);
    for (const [label, rows] of [["Current top three", result.before], ["Scenario top three", result.after]]) {
      write("strong", `${label} · ${result.ranking_basis}`);
      const list = write("ol", "");
      for (const row of rows) {
        const item = document.createElement("li");
        item.textContent = `${row.name} · ${row.score ?? "Unavailable"}`;
        list.append(item);
      }
    }
    const names = rows => rows.map(row => row.name).join(", ") || "None";
    write("p", `Entered: ${names(result.entered)}. Left: ${names(result.left)}.`);
    const moves = result.retained.filter(row => row.previous_rank !== row.current_rank);
    if (moves.length) write("p", `Moved: ${moves.map(row => `${row.name} (${row.previous_rank} → ${row.current_rank})`).join(", ")}.`);
    if (result.explanations?.length) {
      write("strong", "What changed behind the rankings");
      const explanationList = write("ul", "");
      const signed = value => value > 0 ? `+${value}` : String(value);
      const rank = value => value == null ? "Not in results" : `#${value}`;
      for (const change of result.explanations) {
        const item = document.createElement("li");
        const label = document.createElement("strong");
        label.textContent = `${change.name} · ${rank(change.before_rank)} → ${rank(change.after_rank)}`;
        item.append(label);
        if (change.score_delta != null) {
          item.append(` · score ${change.before_score} → ${change.after_score} (${signed(change.score_delta)})`);
        }
        if (change.factors.length) {
          const factors = document.createElement("p");
          factors.textContent = change.factors.map(f => `${f.label}: ${f.before} → ${f.after} (${signed(f.delta)})${f.coverage_changed ? " · evidence coverage changed" : ""}`).join("; ");
          item.append(factors);
        }
        if (change.note) {
          const note = document.createElement("p");
          note.textContent = change.note;
          item.append(note);
        }
        explanationList.append(item);
      }
      write("p", "These are changes in individual component scores. They don’t add up to the overall score change or prove what caused the rank change.");
    }
    write("p", result.limitations);
    status.textContent = result.scope;
    panel.hidden = false;
  } catch (error) {
    if (revision === advisorRevision) status.textContent = error.message || "Scenario comparison unavailable.";
  } finally {
    button.disabled = false;
  }
}

document.querySelector("#siteScenarioForm").addEventListener("submit", compareSiteScenario);

function decisionLabText(parent, tag, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function decisionLabScenarioLabel({average_check, daypart}) {
  const period = {all_day: "All day", morning: "Morning", lunch: "Lunch", evening: "Evening"}[daypart] || "Trading period unavailable";
  return `${decisionLabCurrency.format(average_check)} per guest · ${period}`;
}

function addDecisionSource(parent, source) {
  if (source?.url?.startsWith("https://")) {
    const link = decisionLabText(parent, "a", source.name);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  } else if (source?.name) decisionLabText(parent, "small", source.name);
}

function renderDecisionFacts(parent, evidence) {
  if (!evidence?.length) return;
  const facts = decisionLabText(parent, "ul");
  for (const fact of evidence) {
    const value = fact.id === "median_household_income" ? householdIncome(fact.value)
      : fact.value == null ? "Unavailable" : [fact.value.toLocaleString(), fact.unit].filter(Boolean).join(fact.unit?.startsWith("/") ? "" : " ");
    const item = decisionLabText(facts, "li", `${fact.label} · ${value}`);
    const coverage = fact.coverage == null ? null : `${fact.coverage}% evidence coverage`;
    const basis = [fact.status === "modeled" ? "Modeled" : null, fact.basis, fact.grain, fact.vintage, coverage].filter(Boolean).join(" · ");
    if (basis) decisionLabText(item, "small", basis);
    addDecisionSource(item, fact.source);
  }
}

function renderDecisionDossier(site, panel) {
  const {evidence, property_gates: gates, next_check: next, break_even: breakEven} = site;
  panel.replaceChildren();
  if (next) {
    decisionLabText(panel, "strong", `Next check · ${next.label}`);
    if (next.detail) decisionLabText(panel, "p", next.detail);
  }
  if (gates) {
    decisionLabText(panel, "strong", "Property search evidence");
    decisionLabText(panel, "p", `${gates.verified_live_count} verified live listings · ${gates.sourced_count} sourced leads · ${gates.registry_count} registry records · ${gates.synthetic_count} synthetic examples`);
    if (gates.scope) decisionLabText(panel, "p", gates.scope);
    if (gates.lead) {
      const lead = gates.lead;
      const quote = lead.transaction === "lease" && lead.asking_rent != null ? `${decisionLabCurrency.format(lead.asking_rent)}/month`
        : lead.asking_price != null ? decisionLabCurrency.format(lead.asking_price) : null;
      const listing = decisionLabText(panel, "p", [lead.address || lead.title, quote, lead.sqft ? `${lead.sqft.toLocaleString()} sq ft` : null,
        "Source-reported lead · Confirm availability and terms"].filter(Boolean).join(" · "));
      addDecisionSource(listing, lead.source);
      const walking = lead.site_evidence;
      if (walking?.status === "available") {
        decisionLabText(panel, "strong", `${walking.minutes}-minute walking catchment from the reported address`);
        renderDecisionFacts(panel, walking.evidence);
      } else if (walking?.reason) decisionLabText(panel, "p", walking.reason);
    }
    if (gates.checks?.length) {
      const list = decisionLabText(panel, "ul");
      for (const check of gates.checks) decisionLabText(list, "li", [check.label, check.detail].filter(Boolean).join(". "));
    }
  }
  if (breakEven?.required_covers_per_day != null) {
    const basis = breakEven.basis === "source_reported_asking_rent" ? "Source-reported asking rent" : "Entered rent target";
    decisionLabText(panel, "p", `Break-even scenario · ${breakEven.required_covers_per_day} covers per day · ${decisionLabCurrency.format(breakEven.required_monthly_sales)} in monthly sales. ${basis} · ${decisionLabCurrency.format(breakEven.rent_monthly)} per month.`);
    if (breakEven.detail) decisionLabText(panel, "p", breakEven.detail);
  } else if (breakEven?.status === "incomplete") {
    decisionLabText(panel, "p", "Enter operating costs in Operating Economics to calculate a break-even scenario.");
  }
  if (evidence?.length) {
    decisionLabText(panel, "strong", "Supporting area evidence");
    renderDecisionFacts(panel, evidence);
  }
  for (const group of site.profile_detail || []) {
    const details = decisionLabText(panel, "details");
    decisionLabText(details, "summary", group.label);
    renderDecisionFacts(details, group.evidence);
  }
}

function addDecisionDossier(parent, candidate, context) {
  const {result, params, signal, dossiers} = context;
  const initial = dossiers.get(candidate.id);
  if (!initial && (!result.snapshot_id || !candidate.name)) return;
  const details = decisionLabText(parent, "details");
  decisionLabText(details, "summary", "Supporting evidence and property checks");
  const body = decisionLabText(details, "div");
  if (initial) renderDecisionDossier(initial, body);
  if (!result.snapshot_id || (initial && !initial.property_gates?.lead)) return;
  const status = decisionLabText(details, "p");
  status.setAttribute("role", "status");
  const load = decisionLabText(details, "button", initial ? "Load address-level evidence" : "Load evidence");
  load.type = "button";
  load.className = "quiet-action";
  load.addEventListener("click", async () => {
    if (params !== conceptParams().toString()) {
      status.textContent = "Search settings changed. Run the Decision Lab again.";
      return;
    }
    load.disabled = true;
    status.textContent = "Loading supporting evidence…";
    try {
      const response = await fetch(`/api/site-brief/decision-lab/dossier?${params}`, {
        method: "POST", headers: {"Content-Type": "application/json"}, signal,
        body: JSON.stringify({id: candidate.id, snapshot_id: result.snapshot_id}),
      });
      const data = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!response.ok || !data?.sites?.length) throw new Error(data?.error || "Supporting evidence is unavailable for this area.");
      renderDecisionDossier(data.sites[0], body);
      status.textContent = "Supporting evidence is ready.";
      load.hidden = true;
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = error.message || "Supporting evidence could not be loaded.";
      load.disabled = false;
    }
  });
}

function renderDecisionCandidate(parent, candidate, scenarios, context) {
  const details = decisionLabText(parent, "details");
  details.className = "decision-lab-candidate";
  const name = candidate.name || `Saved area ${candidate.id}`;
  const count = context.result.summary.comparable_count;
  const heading = decisionLabText(details, "summary");
  decisionLabText(heading, "strong", name);
  if (candidate.saved) decisionLabText(heading, "span", "Saved area");
  decisionLabText(heading, "span", candidate.available_count ? `${candidate.clear_count}/${count} clear top-three finishes` : "Rank unavailable");
  if (!candidate.available_count) {
    decisionLabText(details, "p", "No comparable rank was available for this area in the tested scenarios.");
  } else {
    decisionLabText(details, "p", `Clearly in the top three in ${candidate.clear_count} of ${count} comparable scenarios. In the top three or tied at the cutoff in ${candidate.possible_count} of ${count}. Ranked in ${candidate.available_count} of ${count}.`);
    if (candidate.score_range) {
      const {min, max} = candidate.score_range;
      decisionLabText(details, "p", `Score range ${min === max ? min : `${min}–${max}`} · Largest gap to the leader ${candidate.max_gap_to_leader} points`);
    }
    const results = decisionLabText(details, "ul");
    for (const entry of candidate.results) {
      const scenario = scenarios.get(entry.scenario_id);
      const unavailable = {missing_score: "Score unavailable for this area", not_ranked: "Area outside the scored results", scenario_insufficient: "Scenario had insufficient evidence", scenario_unavailable: "Scenario unavailable"};
      const rank = entry.rank_min == null ? unavailable[entry.status] || "Rank unavailable" : entry.rank_min === entry.rank_max
        ? `Rank ${entry.rank_min}` : `Tied across ranks ${entry.rank_min}–${entry.rank_max}`;
      decisionLabText(results, "li", [decisionLabScenarioLabel(scenario), rank, entry.score == null ? null : `Score ${entry.score}`].filter(Boolean).join(" · "));
    }
  }
  addDecisionDossier(details, candidate, context);
}

function renderDecisionLab(panel, result, params, signal) {
  const {summary, scenarios, candidates, one_factor_flips: flips} = result;
  const scenarioById = new Map(scenarios.map(scenario => [scenario.id, scenario]));
  const candidateNames = new Map(candidates.map(candidate => [candidate.id, candidate.name]));
  const dossiers = new Map((result.dossiers?.sites || []).map(site => [site.id, site]));
  const context = {result, params, signal, dossiers};
  const baseline = scenarioById.get(summary.baseline_id);
  panel.replaceChildren();
  decisionLabText(panel, "h3", "Decision brief");
  if (typeof result.brief === "string") decisionLabText(panel, "p", result.brief).className = "decision-lab-finding";
  const metrics = decisionLabText(panel, "dl");
  metrics.className = "decision-lab-metrics";
  for (const [label, value] of [
    ["Scenarios tested", summary.scenario_count],
    ["Comparable", summary.comparable_count],
    ["Insufficient evidence", summary.insufficient_count],
    ["Unavailable", summary.unavailable_count],
  ]) {
    const metric = decisionLabText(metrics, "div");
    decisionLabText(metric, "dt", label);
    decisionLabText(metric, "dd", String(value));
  }

  const basis = decisionLabText(panel, "details");
  decisionLabText(basis, "summary", "Assumptions and evidence coverage");
  if (baseline) decisionLabText(basis, "p", `Current search · ${decisionLabScenarioLabel(baseline)}`);
  decisionLabText(basis, "p", [result.ranking_basis, result.release].filter(Boolean).join(" · "));
  if (result.assumptions) {
    const {borough, cuisine, service_style: serviceStyle, audience} = result.assumptions;
    const scope = [borough || "All NYC", cuisine === "any" ? null : cuisine, serviceStyle, audience]
      .filter(Boolean).map(value => value.replaceAll("_", " "));
    decisionLabText(basis, "p", scope.join(" · "));
  }
  if (result.method_note) decisionLabText(basis, "p", result.method_note);
  if (summary.coverage_changed_pair_count) decisionLabText(basis, "p", `The set of scored areas changed in ${summary.coverage_changed_pair_count} one-assumption comparisons. Shortlist moves below compare areas with a score on both sides.`);
  if (summary.tied_cutoff_count) decisionLabText(basis, "p", "Equal scores at the cutoff can span several rank positions. The possible shortlist includes all areas tied there.");

  const comparison = decisionLabText(panel, "details");
  decisionLabText(comparison, "summary", "Results for each scenario");
  const scenarioList = decisionLabText(comparison, "ul");
  for (const scenario of scenarios) {
    const item = decisionLabText(scenarioList, "li");
    decisionLabText(item, "strong", `${decisionLabScenarioLabel(scenario)}${scenario === baseline ? " · Current search" : ""}`);
    if (scenario.status !== "comparable") {
      decisionLabText(item, "div", scenario.status === "insufficient" ? "Insufficient evidence to compare" : "Unavailable for comparison");
      continue;
    }
    decisionLabText(item, "small", `${scenario.eligible_count.toLocaleString()} scored areas`);
    const top = decisionLabText(item, "ul");
    for (const row of scenario.displayed_top_three) decisionLabText(top, "li", `${row.name} · Score ${row.score}`);
    if (scenario.cutoff_tied) decisionLabText(item, "small", "Other areas share the cutoff score.");
  }

  if (flips.length) {
    const changes = decisionLabText(panel, "details");
    decisionLabText(changes, "summary", "What changed the shortlist when one assumption moved");
    const list = decisionLabText(changes, "ul");
    const names = ids => ids.map(id => candidateNames.get(id) || id).join(", ");
    for (const flip of flips) {
      const before = decisionLabScenarioLabel(scenarioById.get(flip.before_id));
      const after = decisionLabScenarioLabel(scenarioById.get(flip.after_id));
      const item = decisionLabText(list, "li", `${before} → ${after}`);
      if (flip.entered_ids.length) decisionLabText(item, "div", `Entered the possible shortlist · ${names(flip.entered_ids)}`);
      if (flip.left_ids.length) decisionLabText(item, "div", `Left the possible shortlist · ${names(flip.left_ids)}`);
    }
  } else if (summary.matched_pair_count) {
    decisionLabText(panel, "p", "No tested change to a single assumption altered the possible shortlist among comparable scenarios.");
  }

  if (candidates.length) {
    decisionLabText(panel, "h3", "Areas to review");
    const board = decisionLabText(panel, "div");
    const load = decisionLabText(panel, "button");
    load.type = "button";
    load.className = "quiet-action";
    let shown = 0;
    const showMore = () => {
      const next = candidates.slice(shown, shown + 16);
      for (const candidate of next) renderDecisionCandidate(board, candidate, scenarioById, context);
      shown += next.length;
      load.hidden = shown === candidates.length;
      load.textContent = `Show more areas (${shown} of ${candidates.length} shown)`;
    };
    load.addEventListener("click", showMore);
    showMore();
  }
  const selected = dashboard && selectedId ? selectedLocation() : null;
  if (result.snapshot_id && selected && selected.id === selectedId && /^\d{11}$/.test(selected.id) && !candidateNames.has(selected.id)) {
    const area = decisionLabText(panel, "section");
    decisionLabText(area, "h3", "Selected map area");
    decisionLabText(area, "p", selected.name);
    addDecisionDossier(area, selected, context);
  }
  for (const note of [result.limitations].flat().filter(Boolean)) decisionLabText(panel, "p", note);
  panel.hidden = false;
}

function resetDecisionLab() {
  decisionLabController?.abort();
  decisionLabController = null;
  const form = document.querySelector("#siteDecisionLabForm");
  form.querySelector('button[type="submit"]').disabled = false;
  form.removeAttribute("aria-busy");
  document.querySelector("#siteDecisionLabStatus").textContent = "";
  const panel = document.querySelector("#siteDecisionLabResult");
  panel.hidden = true;
  panel.replaceChildren();
}

async function runDecisionLab(event) {
  event.preventDefault();
  const form = event.currentTarget;
  resetDecisionLab();
  const controller = new AbortController();
  decisionLabController = controller;
  const {signal} = controller;
  const button = form.querySelector('button[type="submit"]');
  const status = document.querySelector("#siteDecisionLabStatus");
  const panel = document.querySelector("#siteDecisionLabResult");
  const params = conceptParams().toString();
  const fields = new FormData(form);
  const changes = {
    average_checks: [...new Set(fields.getAll("average_check").filter(Boolean).map(Number))],
    dayparts: [...new Set(fields.getAll("daypart").filter(Boolean))],
  };
  form.setAttribute("aria-busy", "true");
  button.disabled = true;
  status.textContent = "Testing your assumptions…";
  try {
    const response = await fetch(`/api/site-brief/decision-lab?${params}`, {
      method: "POST", headers: {"Content-Type": "application/json"}, signal, body: JSON.stringify(changes),
    });
    const result = await response.json().catch(() => null);
    if (signal.aborted) return;
    if (params !== conceptParams().toString()) {
      status.textContent = "Search settings changed. Run the Decision Lab again.";
      return;
    }
    if (!response.ok || !result) throw new Error(result?.error || "Decision Lab is unavailable.");
    renderDecisionLab(panel, result, params, signal);
    status.textContent = "Decision Lab results are ready.";
  } catch (error) {
    if (!signal.aborted) status.textContent = error.message || "Decision Lab is unavailable.";
  } finally {
    if (!signal.aborted) {
      button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  }
}

document.querySelector("#siteDecisionLabForm").addEventListener("submit", runDecisionLab);
document.querySelector("#siteDecisionLabForm").addEventListener("input", () => {
  if (!decisionLabController) return;
  resetDecisionLab();
  document.querySelector("#siteDecisionLabStatus").textContent = "Assumptions changed. Run the Decision Lab again.";
});

function setAdvisorChatBusy(busy) {
  advisorChat.form.setAttribute("aria-busy", String(busy));
  advisorChat.input.readOnly = busy;
  advisorChat.send.disabled = busy;
  document.querySelectorAll("[data-advisor-chat-prompt]").forEach(button => { button.disabled = busy; });
}

function clearAdvisorChat(status = "") {
  advisorChat.controller?.abort();
  advisorChat.controller = null;
  advisorChat.query = null;
  advisorChat.context = null;
  advisorChat.thread.replaceChildren();
  advisorChat.welcome.hidden = false;
  advisorChat.input.value = "";
  advisorChat.status.textContent = status;
  setAdvisorChatBusy(false);
}

function syncAdvisorChatScope() {
  advisorChat.scope.textContent = `Dashboard search · ${conceptName()} · ${state.preferredArea || "All NYC"}`;
  if (advisorChat.query !== null && advisorChat.query !== advisorSearchKey()) {
    clearAdvisorChat("Your dashboard search changed. Start a new conversation for the current search.");
  }
}

function advisorSearchKey() {
  const params = conceptParams();
  params.delete("saved_id");
  return params.toString();
}

function advisorEvidenceKey() {
  return JSON.stringify([advisorSearchKey(), dashboard?.meta?.release_id || dashboard?.meta?.data_release,
    dashboard?.meta?.model_version, dashboard?.scoring?.ranking_mode, dashboard?.customer_access_model?.artifact_id]);
}

function renderAdvisorChatActions(parent, items, description) {
  if (!Array.isArray(items)) return;
  const actions = document.createElement("div");
  actions.className = "advisor-chat-prompts advisor-chat-actions";
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-label", description);
  for (const item of items) {
    const {label, prompt} = item || {};
    if (typeof label !== "string" || !label.trim() || typeof prompt !== "string" || !prompt.trim()) continue;
    const button = decisionLabText(actions, "button", label);
    button.type = "button";
    button.className = "quiet-action";
    button.dataset.advisorChatPrompt = prompt;
  }
  if (actions.childElementCount) parent.append(actions);
}

function renderAdvisorAreaComparison(parent, comparison) {
  if (!Array.isArray(comparison?.groups) || !comparison.groups.length) return;
  const section = decisionLabText(parent, "section");
  section.className = "advisor-chat-area-comparison";
  decisionLabText(section, "h4", comparison.metric_label || "Area comparison");
  const groups = decisionLabText(section, "div");
  groups.className = "advisor-chat-cards";
  const score = value => Number.isFinite(value) ? value.toLocaleString("en-US", {maximumFractionDigits: 2}) : "Unavailable";
  for (const group of comparison.groups) {
    const item = decisionLabText(groups, "div");
    item.className = "advisor-chat-card";
    decisionLabText(item, "h5", group.label);
    const stats = decisionLabText(item, "dl");
    const range = Number.isFinite(group.low_score) && Number.isFinite(group.high_score)
      ? `${score(group.low_score)}–${score(group.high_score)}` : "Unavailable";
    for (const [label, value] of [["Median score", score(group.median_score)], ["Score range", range]]) {
      const stat = decisionLabText(stats, "div");
      decisionLabText(stat, "dt", label);
      decisionLabText(stat, "dd", value);
    }
    const {matched_count: matched, eligible_count: eligible, scored_count: scored} = group;
    const coverage = [matched, eligible, scored].every(Number.isInteger)
      ? `${displayNumber(scored)} scored · ${displayNumber(eligible)} eligible · ${displayNumber(matched)} matched tracts`
      : "Tract coverage unavailable";
    decisionLabText(item, "small", coverage);
  }
}

function advisorScenarioScore(value) {
  return Number.isFinite(value) ? value.toLocaleString("en-US", {maximumFractionDigits: 2}) : "Unavailable";
}

function advisorScenarioRank(result) {
  if (result?.status !== "ranked" || !Number.isInteger(result.rank_min) || !Number.isInteger(result.rank_max)) return "Rank unavailable";
  return result.rank_min === result.rank_max ? `Rank ${result.rank_min}` : `Tied ranks ${result.rank_min}–${result.rank_max}`;
}

function renderAdvisorScenario(parent, scenario) {
  if (!scenario) return;
  const section = decisionLabText(parent, "section");
  section.className = "advisor-chat-scenario";
  section.setAttribute("aria-label", "Scenario comparison");
  decisionLabText(section, "h4", "Compared settings");
  const settings = decisionLabText(section, "dl");
  for (const [label, value] of [["Comparison baseline", scenario.before_scope || scenario.before_label],
    ["Preview", scenario.after_scope || scenario.after_label]]) {
    const item = decisionLabText(settings, "div");
    decisionLabText(item, "dt", label);
    decisionLabText(item, "dd", value || "Unavailable");
  }
  if (Array.isArray(scenario.groups) && scenario.groups.length) {
    const groups = decisionLabText(section, "div");
    groups.className = "advisor-chat-cards";
    for (const group of scenario.groups) {
      const card = decisionLabText(groups, "div");
      card.className = "advisor-chat-card";
      decisionLabText(card, "h5", group.label);
      for (const [label, run] of [["Baseline", group.before], ["Preview", group.after]]) {
        decisionLabText(card, "p", `${label} median ${advisorScenarioScore(run?.median_score)}`);
        decisionLabText(card, "small", `${Number.isInteger(run?.scored_count) ? displayNumber(run.scored_count) : "Unknown"} scored tracts`);
      }
      if (group.coverage_changed) decisionLabText(card, "small", "The set of scored tracts changed between runs.");
    }
  }
}

function renderAdvisorScenarioTarget(parent, target) {
  if (!target) return;
  const section = decisionLabText(parent, "div");
  section.className = "advisor-chat-scenario-target";
  const stats = decisionLabText(section, "dl");
  for (const [label, run] of [["Baseline", target.before], ["Preview", target.after]]) {
    const item = decisionLabText(stats, "div");
    decisionLabText(item, "dt", label);
    decisionLabText(item, "dd", `${advisorScenarioScore(run?.score)} · ${advisorScenarioRank(run)}`);
  }
  if (Number.isFinite(target.score_delta)) {
    decisionLabText(section, "p", `Score change ${target.score_delta > 0 ? "+" : ""}${advisorScenarioScore(target.score_delta)}`);
  }
  if (Array.isArray(target.factors) && target.factors.length) {
    const details = decisionLabText(section, "details");
    decisionLabText(details, "summary", "Screening factors that changed");
    const list = decisionLabText(details, "ul");
    for (const factor of target.factors) {
      decisionLabText(list, "li", `${factor.label}: ${advisorScenarioScore(factor.before)} → ${advisorScenarioScore(factor.after)}${factor.coverage_changed ? " (evidence coverage changed)" : ""}`);
    }
    decisionLabText(details, "small", "These are component scores; their changes do not add directly to the total score change.");
  }
}

function renderAdvisorChatReply(result, turn) {
  const reply = document.createElement("div");
  reply.className = "advisor-chat-reply";
  decisionLabText(reply, "strong", "Groundwork");
  const answer = decisionLabText(reply, "p", result.answer);
  answer.className = "advisor-chat-answer";
  if (result.scope) {
    const scopeLabel = result.temporary_calculation ? "Temporary rent calculation" : result.preview ? "Scenario preview" : "Conversation scope";
    const scope = decisionLabText(reply, "p", `${scopeLabel} · ${result.scope}`);
    scope.className = "advisor-chat-scope";
  }
  renderAdvisorAreaComparison(reply, result.area_comparison);
  renderAdvisorScenario(reply, result.scenario);
  if (result.cards?.length) {
    const cards = decisionLabText(reply, "div");
    cards.className = "advisor-chat-cards";
    for (const card of result.cards) {
      const item = decisionLabText(cards, "article");
      item.className = "advisor-chat-card";
      if (card.context_label) decisionLabText(item, "small", card.context_label);
      decisionLabText(item, "h4", card.name);
      if (card.label) decisionLabText(item, "small", card.label);
      if (card.score != null) decisionLabText(item, "p", `Score ${card.score}`);
      renderAdvisorScenarioTarget(item, result.scenario?.targets?.find(target => target.id === card.id));
      renderAdvisorChatActions(item, card.actions, `Follow-up questions about ${card.name}`);
      const dossier = card.dossier?.sites?.[0] || card.dossier;
      if (dossier?.evidence?.length) {
        const details = decisionLabText(item, "details");
        decisionLabText(details, "summary", "Review evidence and property checks");
        renderDecisionDossier(dossier, decisionLabText(details, "div"));
      }
    }
  }
  if (result.sources?.length) {
    const details = decisionLabText(reply, "details");
    details.className = "advisor-chat-sources";
    decisionLabText(details, "summary", "Sources for this reply");
    const list = decisionLabText(details, "ul");
    for (const source of result.sources) {
      const item = decisionLabText(list, "li");
      addDecisionSource(item, source);
      if (source.vintage) decisionLabText(item, "small", source.vintage);
    }
  }
  renderAdvisorChatActions(reply, result.actions, "Suggested follow-up questions");
  turn.append(reply);
}

async function sendAdvisorChat(rawMessage) {
  if (advisorChat.controller || advisorModeControl.value !== "live") return;
  const message = rawMessage.trim();
  if (!message || message.length > advisorChat.input.maxLength) {
    advisorChat.status.textContent = "Enter a question up to 500 characters.";
    advisorChat.input.focus();
    return;
  }
  syncAdvisorChatScope();
  const query = conceptParams().toString();
  advisorChat.query = advisorSearchKey();
  const controller = new AbortController();
  advisorChat.controller = controller;
  const {signal} = controller;
  const promptFocused = document.activeElement?.matches("[data-advisor-chat-prompt]");
  const turn = decisionLabText(advisorChat.thread, "div");
  turn.className = "advisor-chat-turn";
  const question = decisionLabText(turn, "div");
  question.className = "advisor-chat-question";
  decisionLabText(question, "strong", "You");
  decisionLabText(question, "p", message);
  advisorChat.input.value = "";
  advisorChat.welcome.hidden = true;
  setAdvisorChatBusy(true);
  if (promptFocused) advisorChat.thread.focus({preventScroll: true});
  advisorChat.thread.scrollTop = advisorChat.thread.scrollHeight;
  advisorChat.status.textContent = "Checking the available evidence…";
  try {
    const response = await fetch(`/api/site-brief/chat?${query}`, {
      method: "POST", headers: {"Content-Type": "application/json"}, signal,
      body: JSON.stringify({message, context: advisorChat.context, selected_id: /^\d{11}$/.test(selectedId || "") ? selectedId : null}),
    });
    const result = await response.json().catch(() => null);
    if (signal.aborted) return;
    syncAdvisorChatScope();
    if (signal.aborted) return;
    if (response.status === 409) {
      clearAdvisorChat("The previous conversation expired or its data changed. Send your question to start again.");
      advisorChat.input.value = message;
      advisorChat.input.focus({preventScroll: true});
      return;
    }
    if (!response.ok || typeof result?.answer !== "string" || !result.answer.trim()) {
      throw new Error(result?.error || "The Advisor could not answer. Try sending your question again.");
    }
    const followReply = advisorChat.thread.scrollHeight - advisorChat.thread.scrollTop - advisorChat.thread.clientHeight <= 3;
    renderAdvisorChatReply(result, turn);
    advisorChat.context = typeof result.context === "string" ? result.context : null;
    while (advisorChat.thread.children.length > 12) advisorChat.thread.firstElementChild.remove();
    // Keep the beginning of a long answer visible, including on narrow displays.
    // Preserve the reader’s position if they scrolled up during the request.
    if (followReply) {
      const delta = turn.getBoundingClientRect().top - advisorChat.thread.getBoundingClientRect().top;
      advisorChat.thread.scrollTop += delta;
    }
    advisorChat.status.textContent = "";
  } catch (error) {
    if (signal.aborted) return;
    turn.remove();
    advisorChat.welcome.hidden = Boolean(advisorChat.thread.children.length);
    advisorChat.input.value = message;
    advisorChat.status.textContent = error.message || "The Advisor could not answer. Try sending your question again.";
  } finally {
    if (!signal.aborted) {
      advisorChat.controller = null;
      setAdvisorChatBusy(false);
    }
  }
}

advisorChat.form.addEventListener("submit", event => {
  event.preventDefault();
  sendAdvisorChat(advisorChat.input.value);
});
advisorChat.input.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!advisorChat.send.disabled) advisorChat.form.requestSubmit();
  }
});
document.querySelector("#advisorChat").addEventListener("click", event => {
  const prompt = event.target.closest("[data-advisor-chat-prompt]");
  if (prompt) sendAdvisorChat(prompt.dataset.advisorChatPrompt);
});
document.querySelector("#advisorChatReset").addEventListener("click", () => {
  clearAdvisorChat("New conversation ready.");
  advisorChat.input.focus();
});

function resetAdvisorResults() {
  advisorRevision++;
  resetDecisionLab();
  syncAdvisorChatScope();
  document.querySelector("#siteScenarioResult").hidden = true;
  document.querySelector("#siteScenarioStatus").textContent = "";
  resetAdvisorBrief();
  advisorResearchKey = advisorEvidenceKey();
  advisorBriefKey = conceptParams().toString();
}

function resetAdvisorBrief() {
  advisorEvidenceVersion = null;
  document.querySelector("#polishSiteBrief").hidden = true;
  document.querySelector("#siteBriefResult").hidden = true;
  document.querySelector("#siteBriefStatus").hidden = true;
}

function syncAdvisorResults() {
  syncAdvisorChatScope();
  if (advisorResearchKey !== advisorEvidenceKey()) {
    resetAdvisorResults();
  } else if (advisorBriefKey !== conceptParams().toString()) {
    advisorRevision++;
    advisorBriefKey = conceptParams().toString();
    resetAdvisorBrief();
  }
}

function renderCompare() {
  const candidates = savedIds.map(id => allLocations().find(row => row.id === id)).filter(Boolean);
  const available = dashboard.locations.filter(row => !savedIds.includes(row.id));
  const addControl = savedIds.length < 4 ? `<select id="addComparison" aria-label="Add location to comparison"><option value="">Add a location</option>${available.map(row => `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join("")}</select>` : "";
  if (!candidates.length) {
    document.querySelector("#compareBoard").innerHTML = `<div class="comparison-empty"><h3>Compare saved locations</h3><p>Save up to four locations to compare their scores and market evidence.</p>${addControl}</div>`;
  } else {
    const rows = [
      ["Location Score", "opportunity"], ["Customer Access", "inverse_walkability"],
      ["Customer Fit", "customer"], ["Cuisine Supply", "whitespace"],
      ["Walkability", "walkability"], ["Commercial Fit", "cost"],
      ["Evidence Strength", "confidence_score"],
    ];
    const leader = [...candidates].sort((a, b) => b.opportunity - a.opportunity)[0];
    const differential = candidates.length > 1 ? Math.max(...candidates.map(row => row.opportunity)) - Math.min(...candidates.map(row => row.opportunity)) : null;
    const scoreSummary = differential === null ? "Add another location for a side-by-side comparison."
      : differential === 0 ? "These locations have the same location score."
      : `The highest and lowest location scores differ by ${differential} ${differential === 1 ? "point" : "points"}.`;
    document.querySelector("#compareBoard").innerHTML = `
      <div class="comparison-toolbar"><span>${candidates.length} of 4 locations saved</span>${addControl}</div>
      <div class="comparison-scroll" tabindex="0" role="region" aria-label="Saved location comparison"><table class="comparison-table" style="--location-count:${candidates.length}"><thead><tr><th scope="col">Measure</th>${candidates.map(row => `<th scope="col"><button type="button" class="comparison-place" data-open-id="${row.id}">${escapeHtml(row.name)}</button><button type="button" class="comparison-remove" data-remove-id="${row.id}" aria-label="Remove ${escapeHtml(row.name)}">×</button></th>`).join("")}</tr></thead><tbody>
      ${rows.map(([label, key]) => {
        const values = candidates.map(row => row[key]).filter(value => value != null);
        const max = Math.max(...values);
        const hasDifference = values.length > 1 && Math.min(...values) < max;
        return `<tr><th scope="row">${label}</th>${candidates.map(row => `<td class="${hasDifference && row[key] === max ? "comparison-best" : ""}">${row[key] == null ? "—" : row[key] + (key === "confidence_score" ? "%" : "")}</td>`).join("")}</tr>`;
      }).join("")}
      <tr><th scope="row">Assessment Basis</th>${candidates.map(row => `<td>${assessmentBasis(row)}</td>`).join("")}</tr>
      <tr><th scope="row">Recorded Restaurants</th>${candidates.map(row => `<td>${displayNumber(row.market_profile?.active_restaurants)}</td>`).join("")}</tr>
      <tr><th scope="row">Local Residents</th>${candidates.map(row => `<td>${displayNumber(row.market_profile?.population)}</td>`).join("")}</tr>
      <tr><th scope="row">Nearby Jobs</th>${candidates.map(row => `<td>${displayNumber(row.market_profile?.jobs)}</td>`).join("")}</tr>
      </tbody></table></div>
      <div class="comparison-summary"><strong>${escapeHtml(leader.name)}</strong><span>${scoreSummary}</span></div>`;
  }
  document.querySelector("#addComparison")?.addEventListener("change", event => {
    if (event.target.value) toggleSavedLocation(event.target.value);
  });
  document.querySelectorAll("[data-remove-id]").forEach(button => button.addEventListener("click", () => toggleSavedLocation(button.dataset.removeId)));
  document.querySelectorAll("[data-open-id]").forEach(button => button.addEventListener("click", () => {
    selectedId = button.dataset.openId;
    selectedPropertyId = null;
    renderAll();
    selectView("scorecard");
  }));
}

function renderLease() {
  let candidates = dashboard.properties || [];
  document.querySelector("#propertyHeading").textContent = state.dealType === "purchase" ? "Purchase Properties" : state.dealType === "either" ? "Lease & Purchase Properties" : "Lease Properties";
  if (state.preferredArea) {
    candidates = candidates.filter((row) => row.borough === state.preferredArea);
  }
  const listingCount = candidates.filter(row => row.lead_type === "listing").length;
  const syntheticCount = candidates.filter(row => row.lead_type === "synthetic").length;
  const registryCount = candidates.filter(row => row.lead_type === "registry_record").length;
  const filter = `<p class="property-intro">Explore sourced leads, modeled spaces and historical storefront records. Confirm availability and terms with the source.</p><details class="ranking-explanation"><summary>Why space match can differ from area score</summary><p>The existing synthetic match index combines 70% area score, 23% modeled space readiness/format fit and 7% budget fit. Sourced leads use area score after budget screening. Access-ranked searches use property access instead.</p></details><div class="property-toolbar"><span>${listingCount} sourced lead${listingCount === 1 ? "" : "s"} · ${syntheticCount} modeled space${syntheticCount === 1 ? "" : "s"} · ${registryCount} registry record${registryCount === 1 ? "" : "s"}</span><label class="property-record-filter">Record type<select id="propertyRecordType"><option value="opportunities" ${propertyView === "opportunities" ? "selected" : ""}>Spaces & scenarios</option><option value="listing" ${propertyView === "listing" ? "selected" : ""}>Sourced leads</option><option value="synthetic" ${propertyView === "synthetic" ? "selected" : ""}>Synthetic scenarios</option>${state.dealType !== "purchase" ? `<option value="registry_record" ${propertyView === "registry_record" ? "selected" : ""}>Registry research</option>` : ""}<option value="all" ${propertyView === "all" ? "selected" : ""}>All records</option></select></label></div>`;
  if (state.dealType === "purchase" && propertyView === "registry_record") propertyView = "opportunities";
  if (propertyView === "opportunities") candidates = candidates.filter(row => row.lead_type !== "registry_record");
  else if (propertyView !== "all") candidates = candidates.filter(row => row.lead_type === propertyView);
  if (!candidates.length) {
    const emptyTitle = propertyView === "synthetic" ? "No Scenarios Match This Budget" : propertyView === "listing" ? "No Sourced Leads Match" : "No Property Records Found";
    document.querySelector("#leaseBoard").innerHTML = `
      ${filter}
      <article class="property-empty">
        <h3>${emptyTitle}</h3>
        <button class="quiet-action" type="button" onclick="openBrief()">Edit Search Brief</button>
      </article>
    `;
    bindPropertyFilters();
    renderPropertyShortlist();
    return;
  }
  const shown = candidates.slice(0, propertyVisible);
  document.querySelector("#leaseBoard").innerHTML = filter + shown.map((row) => {
    const priceLine = row.price_label || "Unavailable";
    const imageClass = row.image ? "property-image" : "property-image no-image";
    const imageStyle = row.image ? ` style="background-image:url('${escapeHtml(row.image.replaceAll("'", "%27"))}')"` : "";
    const badge = row.transaction_label || "Property Record";
    const sqft = row.sqft ? `${row.sqft.toLocaleString()} Sq Ft` : (row.sqft_label || "Sq Ft Not In Source");
    const contactUrl = row.broker_contact && /^https:\/\/[^\s]+$/i.test(row.broker_contact) ? row.broker_contact : null;
    return `
      <article data-property-card="${escapeHtml(row.id)}" class="property-card${row.lead_type === "synthetic" ? " synthetic-card" : ""}${row.id === selectedPropertyId ? " is-selected-property" : ""}">
        ${row.image ? `<div class="${imageClass}"${imageStyle}>
          <span>${escapeHtml(badge)}</span>
          ${row.image ? "" : "<strong>Photo Unavailable</strong>"}
        </div>` : ""}
        <div class="property-body">
          <span class="record-badge ${row.lead_type}">${row.lead_type === "synthetic" ? "Synthetic scenario · not a listing" : row.lead_type === "registry_record" ? "Registry research · availability unknown" : "Sourced lead · verify availability"}</span>
          <div class="property-title">
            <div>
              <h3>${escapeHtml(row.address)}</h3>
              <p>${escapeHtml(row.title)}</p>
            </div>
            <div class="property-area-score"><span>${row.property_match_score == null ? "Area score" : "Space match"}</span><strong>${row.property_match_score ?? row.location_score}</strong></div>
          </div>
          <div class="property-price${row.lead_type === "registry_record" ? " unpriced" : ""}"><strong>${row.lead_type === "registry_record" ? "Price not recorded" : escapeHtml(priceLine)}</strong><span>${row.lead_type === "synthetic" ? "Modeled" : "Source-reported"} · ${row.transaction === "purchase" ? "Purchase" : row.transaction === "lease" ? "Lease" : "Terms unverified"}</span></div>
          <div class="property-specs">
            <span>${escapeHtml(row.lead_type === "synthetic" ? row.corridor_context.replace(" scenario", "") : row.location_name)}</span>
            ${row.sqft ? `<span>${sqft}</span>` : ""}
            ${row.lead_type === "synthetic" ? `<span>${escapeHtml(row.condition.replace(" (Simulated)", ""))}</span>` : ""}
          </div>
          ${row.property_match_score != null ? `<div class="kv"><span>Area score</span><strong>${row.location_score}/100</strong></div>` : ""}<div class="kv"><span>Customer access</span><strong>${row.customer_access?.index == null ? "Unavailable" : `${row.customer_access.index}/100`}</strong></div>
          <details class="property-record-details"><summary>Details & evidence</summary>
          ${row.site_evidence?.status === "available" ? `<div class="kv"><span>Approx. 10-Minute Walk</span><strong>${row.site_evidence.recorded_restaurants.toLocaleString()} Restaurants · ${row.site_evidence.nearby_subway_stations} Subway Stations</strong></div>` : ""}

          ${row.site_evidence?.same_cuisine_restaurants != null ? `<div class="kv"><span>Recorded Same-Cuisine Restaurants</span><strong>${row.site_evidence.same_cuisine_restaurants}</strong></div>` : ""}
          ${row.site_evidence?.status === "unavailable" && row.lead_type !== "synthetic" ? '<div class="kv"><span>Walking Catchment</span><strong>Unavailable</strong></div>' : ""}
          ${row.lead_type === "synthetic" ? `<div class="kv"><span>${row.transaction === "purchase" ? "Modeled Price / SF" : "Modeled Annual Rent / SF"}</span><strong>${escapeHtml(fmtDollar(row.transaction === "purchase" ? row.asking_price_psf : row.annual_rent_psf))}</strong></div>
          <div class="property-source-note">Approximate area · Not an available listing</div>
          <details class="property-details"><summary>Space Details</summary>
            <div class="kv"><span>Setting</span><strong>${escapeHtml(row.corridor_context)}</strong></div>
            <div class="kv"><span>Building</span><strong>${escapeHtml(row.building_type)} · ${escapeHtml(row.floor)} Floor</strong></div>
            <div class="kv"><span>Kitchen</span><strong>${escapeHtml(row.kitchen_status)}</strong></div>
            <div class="kv"><span>Ventilation</span><strong>${escapeHtml(row.ventilation_status)}</strong></div>
            <div class="kv"><span>Outdoor Space</span><strong>${escapeHtml(row.outdoor_space_potential)}</strong></div>
          </details>` : ""}
          ${row.lead_type === "synthetic" ? "" : `<div class="kv"><span>Status</span><strong>${escapeHtml(row.availability)}</strong></div>`}
          ${row.checked_at ? `<div class="kv"><span>Source Checked</span><strong>${escapeHtml(row.checked_at)}</strong></div>` : ""}
          ${row.broker_name ? `<div class="kv"><span>Broker / Owner</span><strong>${escapeHtml(row.broker_name)}</strong></div>` : ""}
          ${row.broker_contact && !contactUrl ? `<div class="kv"><span>Leasing Contact</span><strong>${escapeHtml(row.broker_contact)}</strong></div>` : ""}
          ${row.lead_type === "synthetic" ? "" : `<div class="kv"><span>${row.lead_type === "registry_record" ? "Reported Activity" : "Condition"}</span><strong>${escapeHtml(row.condition)}</strong></div>`}
          ${row.lead_type === "registry_record" ? '<div class="property-source-note">Registry Record · Transaction And Contact Unverified</div>' : ""}
          ${row.source_url ? `<a class="property-link" href="${escapeHtml(row.source_url)}" target="_blank" rel="noopener noreferrer">Source Listing</a>` : ""}
          ${contactUrl ? `<a class="property-link" href="${escapeHtml(contactUrl)}" target="_blank" rel="noopener noreferrer">Contact Leasing Office</a>` : ""}
          </details>
          <div class="property-card-actions">
          ${row.latitude && row.longitude ? `<button type="button" class="quiet-action" data-property-map="${escapeHtml(row.id)}">Show On Map</button>` : ""}
          <button type="button" class="quiet-action" data-save-property="${escapeHtml(row.id)}" aria-pressed="${currentPlan().property_ids.includes(row.id)}">${currentPlan().property_ids.includes(row.id) ? "Saved Property" : "Save Property"}</button>
          ${row.lead_type !== "synthetic" ? `<a class="property-link" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${row.address}, ${row.borough}, New York`)}" target="_blank" rel="noopener noreferrer">View Address</a>` : ""}
          </div>
        </div>
      </article>
    `;
  }).join("") + (candidates.length > shown.length ? `<button class="quiet-action property-more" type="button" id="showMoreProperties">Show More · ${candidates.length - shown.length} Remaining</button>` : "");
  document.querySelector("#showMoreProperties")?.addEventListener("click", () => {
    propertyVisible += 12;
    renderLease();
    const cards = document.querySelectorAll("#leaseBoard [data-property-card]");
    cards[shown.length]?.querySelector("summary")?.focus();
  });
  document.querySelectorAll("[data-property-map]").forEach(button => button.addEventListener("click", () => {
    const property = (dashboard.properties || []).find(row => row.id === button.dataset.propertyMap);
    if (!property) return;
    selectedId = property.location_id; selectedPropertyId = property.id;
    mapInventory = "properties"; document.querySelector("#mapInventorySelect").value = mapInventory;
    if (isHexLayer()) setActiveLayer("opportunity");
    renderAll(); selectView("discover");
    focusPropertyOnMap(property);
  }));
  bindPropertyFilters();
  renderPropertyShortlist();
}

function bindPropertyFilters() {
  document.querySelector("#propertyRecordType")?.addEventListener("change", event => {
    propertyView = event.target.value; propertyVisible = 12; renderLease();
    document.querySelector("#propertyRecordType").focus();
  });
  document.querySelectorAll("[data-property-view]").forEach(button => button.addEventListener("click", () => {
    propertyView = button.dataset.propertyView;
    propertyVisible = 12;
    renderLease();
  }));
}

function renderWhitespace() {
  if (!document.querySelector("#competitionExplorer")) document.querySelector("#gapBoard").innerHTML = "<section id=\"competitionExplorer\" class=\"competition-explorer\"></section>";
}

async function loadCompetition() {
  renderWhitespace();
  await renderCompetitionExplorer();
}

function renderFinance() {
  const finance = dashboard.finance;
  document.querySelector("#financeScenarioForm").hidden = true;
  document.querySelector("#financeBoard").hidden = state.dealType !== "purchase";
  if (state.dealType === "purchase") {
    const verifiedPrices = (dashboard.properties || []).filter(row => row.transaction === "purchase" && row.lead_type === "listing" && row.asking_price).map(row => row.asking_price);
    const scenarioPrices = (dashboard.properties || []).filter(row => row.transaction === "purchase" && row.lead_type === "synthetic" && row.asking_price).map(row => row.asking_price);
    const askingPrices = verifiedPrices.length ? verifiedPrices : scenarioPrices;
    const lowestAskingPrice = askingPrices.length ? fmtPrice(Math.min(...askingPrices)) : "Unavailable";
    document.querySelector("#financeBoard").innerHTML = `
      <article class="finance-cell"><h3>Purchase Budget</h3><strong class="finance-figure">${fmtPrice(state.purchaseBudget)}</strong><span class="finance-basis">User Budget</span></article>
      <article class="finance-cell"><h3>${verifiedPrices.length ? "Lowest Listed Asking Price" : "Lowest Modeled Purchase Price"}</h3><strong class="finance-figure">${lowestAskingPrice}</strong><span class="finance-basis">${verifiedPrices.length ? `${verifiedPrices.length} Source-Linked Listing${verifiedPrices.length === 1 ? "" : "s"}` : scenarioPrices.length ? "Synthetic Scenarios · No Verified Sale Offer" : "No Sale Scenario In Budget"}</span></article>
    `;
    return;
  }
  const cells = [
    ["Monthly Rent Target", fmtDollar(finance.rent_target), "User Budget"],
    ["Guest Spend", fmtDollar(finance.guest_spend), state.priceMode === "tier" ? `${state.priceTier} Tier Assumption` : "User Estimate"],
  ];
  if (finance.status === "ready") {
    cells.push(["Required Monthly Sales", fmtDollar(finance.required_monthly_sales), "Entered Cost Scenario"]);
    cells.push(["Required Covers", `${finance.required_covers_per_day}/Day`, `${finance.operating_days} Operating Days`]);
  } else {
    cells.push(["Operating Scenario", "Pending", "Enter Cost Assumptions"]);
  }
  const rentBenchmarks = dashboard.rent_benchmarks || {};
  const tractRent = rentBenchmarks.by_geoid?.[selectedLocation().id];
  const reportedRent = tractRent?.reported_median_monthly_rent_psf;
  const rentContext = `<div class="finance-rent-benchmark">
    <span>${rentBenchmarks.reporting_year || "NYC"} Reported Occupied Rent</span>
    <strong>${reportedRent != null ? `${fmtDollar(reportedRent)}/SF/Month` : "Not Reported For This Tract"}</strong>
    <small>NYC DOF · Not An Asking Rent</small>
  </div>`;
  document.querySelector("#financeBoard").innerHTML = cells.map(([label, value, sub]) => `
    <article class="finance-cell">
      <h3>${label}</h3>
      <strong class="finance-figure">${value}</strong>
      <span class="finance-basis">${sub}</span>
    </article>
  `).join("") + (finance.status === "ready" ? `
    <section class="finance-sensitivity"><h3>Guest Spend Sensitivity</h3><div class="sensitivity-grid">
      ${[0.8, 1, 1.2].map((factor, index) => {
        const spend = finance.guest_spend * factor;
        const covers = Math.ceil((finance.rent_target + finance.other_fixed_costs) / (1 - finance.variable_cost_pct / 100) / spend / finance.operating_days);
        return `<div><span>${["20% Lower", "Entered Spend", "20% Higher"][index]}</span><strong>${covers} Covers / Day</strong><small>${fmtDollar(spend)} Per Guest</small></div>`;
      }).join("")}
    </div></section>` : "") + rentContext;
}

function renderReports() {
  const location = selectedLocation();
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  const alternatives = savedIds.filter(id => id !== location.id).map(id => allLocations().find(row => row.id === id)).filter(Boolean);
  document.querySelector("#reportBoard").innerHTML = `
    <div class="report-toolbar"><span>Location Brief</span><button class="primary-action" id="printReport" type="button">Print / Save PDF</button></div>
    <article class="location-report">
      <header><span class="eyebrow">Groundwork / New York City</span><span>${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span></header>
      <h2>${escapeHtml(conceptName())}</h2>
      <p>${profileLabel(state.profile)} · ${escapeHtml(cuisineLabel())} · ${state.priceMode === "tier" ? `${state.priceTier} Price Range` : `$${state.averageCheck} Per Guest`} · ${dealLabel(state.dealType)} · ${state.dealType === "purchase" ? `${fmtPrice(state.purchaseBudget)} Purchase Budget` : `${fmtMoney(state.rentCap)}/Month Budget`}</p>
      <section class="report-recommendation"><div><span class="eyebrow">Selected Location</span><h3>${escapeHtml(location.name)}</h3><p>${escapeHtml(location.recommendation)}</p></div><strong>${location.opportunity}<small>/100</small></strong></section>
      ${property ? `<h3>Selected property record</h3><div class="report-factors"><div class="kv"><span>${escapeHtml(property.address)}</span><strong>${escapeHtml(property.price_label)}</strong></div><div class="kv"><span>${property.transaction === "purchase" ? "Purchase" : "Lease"} · ${property.sqft > 0 ? `${displayNumber(property.sqft)} SF` : "Size unavailable"}</span><strong>${propertyRecordLabel(property)}</strong></div></div>` : ""}
      ${alternatives.length ? `<h3>Saved Alternatives</h3><div class="report-factors">${alternatives.map(row => `<div class="kv"><span>${escapeHtml(row.name)}</span><strong>${row.opportunity}/100</strong></div>`).join("")}</div>` : ""}
      <p>${assessmentBasis(location)} · ${location.ranking_components ? "Experimental Model Ranking" : "Screening Estimate"}</p>
      ${locationComparisonMarkup(location)}
      <h3>Location Factors</h3>
      <div class="report-factors">${location.score_components.map((item) => `<div class="kv"><span>${escapeHtml(item.label)}</span><strong>${item.coverage > 0 ? `${item.score}/100` : "Unavailable"}</strong></div>`).join("")}</div>
      <h3>Due Diligence</h3><ul>${location.risk_flags.map((risk) => `<li>${escapeHtml(risk)}</li>`).join("")}</ul>
      <footer>${location.confidence_score}% Evidence Strength · Preliminary Tract-Level Screening<br>Walkability ${location.walkability ?? "Unavailable"}/100 · Customer Access ${location.inverse_walkability ?? "Unavailable"}/100<br>Scores Are Relative Indicators, Not Visit Or Revenue Forecasts.<br>Property Availability, Asking Prices And Lease Terms Require Verification.</footer>
    </article>
  `;
  document.querySelector("#printReport").addEventListener("click", () => window.print());
  renderPlanReport();
}

function renderDataLayers() {
  document.querySelector("#layerBoard").innerHTML = `
    <div class="view-heading"><div><span class="eyebrow">Data Register</span><h3>Sources & Coverage</h3></div></div>
    <div class="assessment-status-strip"><div><span>Location Ranking</span><strong>${dashboard.survival_model?.ranking_mode?.startsWith("survival_") ? "Experimental Two-Stage Ranking" : "Location-Fit Screening"}</strong></div><div><span>Model Inference</span><strong>${dashboard.survival_model?.status === "available" ? "Experimental Artifact Connected" : "Not Deployed"}</strong></div><div><span>Customer Access</span><strong>${dashboard.customer_access_model?.status === "available" ? "Network-Based Scenario" : "Unavailable"}</strong></div><div><span>Property Inventory</span><strong>${dashboard.property_search?.synthetic_inventory_total ?? "--"} Synthetic Scenarios</strong></div></div>
    <section class="research-results planning-section" aria-labelledby="researchResultsHeading">
      <div class="view-heading"><div><span class="eyebrow">Offline Research · November 2, 2026</span><h3 id="researchResultsHeading">Concept Scenario Results</h3></div></div>
      <p>Otis’s published benchmark evaluates 50 concepts at three guest prices across 1,000 synthetic properties. Screening and experimental walking Huff rankings are separate from live dashboard scoring. The offline map shows selection frequency and scenario top-five properties, not measured demand or validated success probabilities.</p>
      <div class="intel-actions"><a class="quiet-action" href="https://github.com/RumiaKitinari/GroundworkNYC/blob/main/reports/2026-11-02-model-results/README.md" target="_blank" rel="noopener noreferrer">Read Research & Limitations</a><a class="quiet-action" href="https://github.com/RumiaKitinari/GroundworkNYC/blob/main/reports/2026-11-02-model-results/maps/heatmaps.html?raw=1" target="_blank" rel="noopener noreferrer">Download Offline Interactive Map</a><a class="quiet-action" href="https://github.com/RumiaKitinari/GroundworkNYC/tree/main/reports/2026-11-02-model-results/scenarios" target="_blank" rel="noopener noreferrer">Scenario Tables & Rankings</a></div>
      <p class="decision-note">Download the HTML map and open it locally in a browser; GitHub previews HTML as source. These published exports use fixed research assumptions and do not follow your active brief or filters. Properties are synthetic, screening is uncalibrated, and archive-disappearance predictions do not establish verified closure or restaurant-success probabilities. No research artifact is activated by these links.</p>
    </section>
    <details class="source-register"><summary>Source register · ${dashboard.feeds.length} datasets</summary><div class="source-table"><div class="source-row source-row--head"><span>Source</span><span>Vintage / Geography</span><span>Coverage</span></div>
    ${dashboard.feeds.map(row => `<div class="source-row"><strong>${row.url ? `<a href="${escapeHtml(row.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.name)}</a>` : escapeHtml(row.name)}</strong><span>${escapeHtml(row.vintage)}<small>${escapeHtml(row.grain)}</small></span><span>${escapeHtml(row.coverage)}<small>${escapeHtml(row.purpose)}</small></span></div>`).join("")}</div></details>
    <div class="source-limitations"><h3>Not Available In This Search</h3><div>${dashboard.meta.unsupported_values.map(value => `<span>${escapeHtml(value)}</span>`).join("")}</div></div>`;
}

function menuKey() {
  return `groundwork-menu-v2:${JSON.stringify([window.GROUNDWORK_MENU_OWNER || "guest", normalizeConceptText(conceptName()), state.cuisine, state.profile, state.dietary])}`;
}

function syncSavedMenu() {
  const key = menuKey();
  if (key === menuSavedKey) return;
  menuSavedKey = key;
  try {
    const spend = state.priceMode === "tier" ? PRICE_DEFAULTS[state.priceTier] : state.averageCheck;
    const oldKey = `groundwork-menu-v1:${JSON.stringify([normalizeConceptText(conceptName()), state.cuisine, state.profile, state.dietary, spend])}`;
    // Pre-account menus belong to the guest workspace until its owner imports it.
    const stored = JSON.parse(localStorage.getItem(key) || (!accountOwner && localStorage.getItem(oldKey)) || "[]");
    savedMenu = Array.isArray(stored) ? stored.filter(item => item && typeof item.id === "string" &&
      typeof item.name === "string" && menuSections.includes(item.section)).slice(0, 100) : [];
    if (!localStorage.getItem(key) && savedMenu.length) localStorage.setItem(key, JSON.stringify(savedMenu));
  } catch {
    savedMenu = [];
  }
}

function persistMenu(message = "Saved On This Device") {
  try {
    localStorage.setItem(menuSavedKey, JSON.stringify(savedMenu));
    document.querySelector("#menuSaveStatus").textContent = accountOwner && workspaceReady ? "Saving To Account..." : message;
    queueWorkspaceSync();
  } catch {
    document.querySelector("#menuSaveStatus").textContent = "Browser Storage Is Unavailable. Export Your Menu Before Leaving.";
  }
}

async function loadMenuSuggestions() {
  syncSavedMenu();
  const key = `${menuKey()}:${conceptParams()}`;
  if (key === menuCatalogKey && menuCatalog && menuCatalog.status !== "error") return renderMenu();
  const currentRequest = ++menuRequestId;
  menuCatalogKey = key;
  menuCatalog = null;
  renderMenu();
  try {
    const response = await fetch(`/api/menu/suggestions?${conceptParams()}`);
    if (!response.ok) throw new Error("Menu suggestions unavailable");
    const result = await response.json();
    if (currentRequest !== menuRequestId || key !== `${menuKey()}:${conceptParams()}`) return;
    menuCatalog = result;
    renderMenu();
  } catch {
    if (currentRequest === menuRequestId) {
      menuCatalog = {status: "error", items: [], message: "Dish Ideas Are Temporarily Unavailable."};
      renderMenu();
    }
  }
}

function renderMenuSuggestions() {
  const container = document.querySelector("#menuSuggestions");
  if (!menuCatalog) {
    container.innerHTML = '<div class="menu-empty">Loading Dish Ideas...</div>';
    document.querySelector("#menuSuggestionCount").textContent = "";
    return;
  }
  const query = document.querySelector("#menuSearch").value.trim().toLowerCase();
  const section = document.querySelector("#menuSectionFilter").value;
  const items = (menuCatalog.items || []).filter(item => (section === "all" || item.section === section) && item.name.toLowerCase().includes(query));
  document.querySelector("#menuSuggestionCount").textContent = `${items.length} Ideas`;
  if (!items.length) {
    const message = menuCatalog.status === "unavailable" || menuCatalog.status === "error" ? menuCatalog.message : "No Matching Dishes";
    container.innerHTML = `<div class="menu-empty">${escapeHtml(message)}${menuCatalog.status === "error" ? '<button type="button" class="quiet-action" data-menu-retry>Retry</button>' : ""}</div>`;
    return;
  }
  container.innerHTML = items.map(item => {
    const added = savedMenu.some(saved => saved.id === item.id);
    const review = item.review_signal;
    return `<div class="menu-idea">
      <div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.section)}${review ? ` · ${review.mention_count} Attributed Review Mentions` : ""}</span></div>
      <button type="button" class="menu-add" data-menu-add="${escapeHtml(item.id)}" ${added || savedMenu.length >= 100 ? "disabled" : ""} aria-label="${added ? "Added" : "Add"} ${escapeHtml(item.name)} To Menu">${added ? "Added" : "+ Add"}</button>
    </div>`;
  }).join("");
}

function renderMenuSummary() {
  const priced = savedMenu.filter(item => Number(item.price) > 0);
  const costed = priced.filter(item => menuReviewState(item).costed);
  const averagePrice = priced.length ? priced.reduce((sum, item) => sum + Number(item.price), 0) / priced.length : null;
  const averageMargin = costed.length ? costed.reduce((sum, item) => sum + (Number(item.price) - Number(item.cost)) / Number(item.price), 0) / costed.length : null;
  document.querySelector("#menuKpis").innerHTML = [
    ["Dishes", String(savedMenu.length)],
    ["Average Price", averagePrice == null ? "—" : money(averagePrice)],
    ["Priced & costed", `${costed.length} / ${savedMenu.length}`],
    ["Avg. ingredient margin", averageMargin == null ? "—" : `${Math.round(averageMargin * 100)}%`],
  ].map(([name, value]) => `<div class="menu-kpi"${name === "Avg. ingredient margin" ? ' title="Unweighted average across priced and costed dishes; excludes labor, rent and other operating costs."' : ""}><span>${name}</span><strong>${value}</strong></div>`).join("");
  const unpriced = savedMenu.filter(item => !(Number(item.price) > 0)).length;
  const underCost = costed.filter(item => Number(item.cost) >= Number(item.price)).length;
  document.querySelector("#menuReviewStatus").textContent = underCost ? `${underCost} Items At Or Below Ingredient Cost` : unpriced ? `${unpriced} Items Need Prices` : savedMenu.length ? "All Items Priced" : "";
  document.querySelector("#menuApplyPricing").disabled = !savedMenu.some(item => !(Number(item.price) > 0) && Number(item.cost) > 0);
}

function renderMenu() {
  if (activeView !== "menu") return;
  syncSavedMenu();
  const cuisine = state.cuisine;
  const label = cuisine === "any" ? profileLabel(state.profile) : `${titleCase(cuisine.replaceAll("_", " "))} · ${profileLabel(state.profile)}`;
  document.querySelector("#menuContext").textContent = label;
  document.querySelector("#menuItemCount").textContent = `${savedMenu.length} ${savedMenu.length === 1 ? "Item" : "Items"}`;
  document.querySelector("#menuExport").disabled = !savedMenu.length;
  document.querySelector("#menuPrint").disabled = !savedMenu.length;
  renderMenuSummary();
  document.querySelector(".menu-workspace").hidden = menuView !== "plan";
  document.querySelector("#menuPreview").hidden = menuView !== "preview";
  document.querySelectorAll("[data-menu-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.menuView === menuView)));
  renderMenuSuggestions();
  const groups = menuSections.map(section => [section, savedMenu.filter(item => item.section === section)]).filter(([, items]) => items.length);
  const menuPlan = currentPlan();
  document.querySelector("#menuSavedFilter").value = savedMenuFilter;
  const visibleGroups = menuSections.map(section => [section, savedMenu.filter(item => item.section === section && menuMatchesReview(item, savedMenuFilter))]).filter(([,items])=>items.length);
  document.querySelector("#menuSaved").innerHTML = visibleGroups.length ? visibleGroups.map(([section, items]) => `
    <div class="menu-saved-section"><h4>${section} <span>${items.length}</span></h4>${items.map((item,index) => {
      const feedback = menuDishFeedback(item);
      const target = targetMenuPrice(item.cost, document.querySelector("#menuTargetCost").value);
      const fullSection = savedMenu.filter(row=>row.section===section);
      const position = fullSection.findIndex(row=>row.id===item.id);
      return `<article class="menu-saved-item" data-menu-id="${escapeHtml(item.id)}">
        <div class="menu-dish-main"><label class="menu-item-name"><span class="sr-only">Dish name</span><input data-menu-name maxlength="80" value="${escapeHtml(item.name)}" aria-label="Dish name" /></label>
          <div class="menu-order"><button type="button" data-menu-move="up" ${position===0?"disabled":""} aria-label="Move ${escapeHtml(item.name)} up" title="Move up">↑</button><button type="button" data-menu-move="down" ${position===fullSection.length-1?"disabled":""} aria-label="Move ${escapeHtml(item.name)} down" title="Move down">↓</button></div>
          <button type="button" class="menu-remove" data-menu-remove title="Remove dish" aria-label="Remove ${escapeHtml(item.name)}">×</button></div>
        <div class="menu-dish-pricing">
          <label class="menu-price"><small>Price / portion</small><span>$</span><input type="number" data-menu-price min="0" max="1000" step="0.01" value="${escapeHtml(item.price ?? "")}" placeholder="Not set" aria-label="Planned price for ${escapeHtml(item.name)}" /></label>
          <label class="menu-price"><small>Ingredients / portion</small><span>$</span><input type="number" data-menu-cost min="0" max="1000" step="0.01" value="${escapeHtml(item.cost ?? "")}" placeholder="Not set" aria-label="Ingredient cost per portion for ${escapeHtml(item.name)}" /></label>
          <div class="menu-dish-contribution${feedback.warning?" is-warning":""}" title="Price minus ingredients; excludes other operating costs"><small>Price less ingredients</small><strong data-menu-difference>${feedback.difference}</strong><small data-menu-cost-status role="status">${feedback.status}</small></div>
        </div>
        <div class="menu-dish-bottom"><details data-menu-details ${expandedMenuDishes.has(item.id)?"open":""}><summary>Dish details</summary><div class="menu-dish-details">
          <label>Section<select data-menu-section aria-label="Section for ${escapeHtml(item.name)}">${menuSections.map(option=>`<option${option===section?" selected":""}>${option}</option>`).join("")}</select></label>
          <label>Description<input class="menu-note" type="text" data-menu-note maxlength="200" value="${escapeHtml(item.note || "")}" placeholder="Optional" aria-label="Description for ${escapeHtml(item.name)}" /></label>
          <div class="menu-item-tools"><button type="button" data-recipe-edit="${escapeHtml(item.id)}" class="quiet-action">Recipe cost</button><button type="button" data-menu-duplicate="${escapeHtml(item.id)}" class="quiet-action">Duplicate dish</button></div>${menuPlan.menu_details[item.id]?.recipe_source ? `<p class="recipe-credit">${recipeCredit(menuPlan.menu_details[item.id].recipe_source)}</p>` : ""}
        </div></details><button type="button" class="menu-target-price quiet-action" data-menu-target-price="${target??""}" ${target==null?"disabled":""} title="Apply a price from the target ingredient percentage, rounded up to $0.50">${target==null?"No suggestion":`Use ${money(target)}`}</button></div>
      </article>`;
    }).join("")}</div>`).join("") : `<div class="menu-empty">${savedMenu.length?"No dishes need this review.":"No dishes yet"}</div>`;
  document.querySelector("#menuPreview").innerHTML = `<div class="menu-preview-head"><span>Groundwork Menu</span><h3>${escapeHtml(conceptName())}</h3><p>${escapeHtml(label)}</p></div>${groups.length ? groups.map(([section, items]) => `<section><h4>${section}</h4>${items.map(item => `<div class="menu-preview-item"><div><strong>${escapeHtml(item.name)}</strong>${item.note ? `<p>${escapeHtml(item.note)}</p>` : ""}${menuPlan.menu_details[item.id]?.recipe_source ? `<p class="recipe-credit">${recipeCredit(menuPlan.menu_details[item.id].recipe_source)}</p>` : ""}</div><span>${Number(item.price) > 0 ? money(Number(item.price)) : ""}</span></div>`).join("")}</section>`).join("") : '<div class="menu-empty">Add dishes to preview your menu.</div>'}`;
  renderMenuPlanning();
  renderAdvancedMenu();
}

function money(value) { return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(value)); }

const operatingDefaults = {seats:0,service_hours:8,dining_minutes:75,occupancy_pct:80,party_size:2,
  dine_in_pct:100,delivery_pct:0,commission_pct:0,packaging:0,other_variable:0,card_pct:0,card_fixed:0,
  labor_hours:0,hourly_wage:0,payroll_pct:0,utilities:0,insurance:0,startup_cost:0,cash_available:0};

function fillEconomicsInputs(values) {
  const form=document.querySelector("#economicsLabForm");
  Object.entries({...operatingDefaults,...values}).forEach(([name,value])=>{const field=form.elements.namedItem(name);if(field)field.value=value;});
}

function prepareEconomicsLab() {
  if (!dashboard || activeView !== "finance") return;
  const key = `groundwork-economics-v1:${menuKey()}:${state.dealType}`;
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  document.querySelector("#economicsUseProperty").disabled = !property || property.transaction !== "lease" || !(property.asking_rent > 0);
  if (economicsContext === key) return;
  economicsContext = key;
  const defaults = {monthly_rent: state.dealType === "purchase" ? 0 : state.rentCap,
    monthly_fixed: state.otherFixedCosts!=="" && state.otherFixedCosts!=null && Number.isFinite(Number(state.otherFixedCosts)) ? Number(state.otherFixedCosts) : 12000, operating_days: Number(state.operatingDays) || 26,
    price: dashboard.meta.concept.average_check, unit_cost: +(dashboard.meta.concept.average_check * .35).toFixed(2),
    daily_covers:100,capacity:200,elasticity:1.5,congestion_cost:5,profit_target:500};
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(key) || "null"); } catch { /* Use the labeled illustrative defaults. */ }
  saved = currentPlan().draft && Object.keys(currentPlan().draft).length ? currentPlan().draft : saved;
  fillEconomicsInputs({...defaults,...saved});
  calculateEconomics();
}

async function calculateEconomics() {
  const form = document.querySelector("#economicsLabForm");
  if (!form.reportValidity()) return;
  const request = ++economicsRequestId;
  const params = new URLSearchParams(new FormData(form));
  const status = document.querySelector("#economicsStatus");
  status.hidden = false;
  status.textContent = "Calculating Scenario...";
  try {
    const response = await fetch(`/api/economics/scenario?${params}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Scenario unavailable");
    await ensureCharts();
    if (request !== economicsRequestId) return;
    try {
      localStorage.setItem(economicsContext, JSON.stringify(Object.fromEntries(params)));
      const plan = currentPlan(); plan.draft = Object.fromEntries(params); savePlan(plan);
    } catch { /* Calculation does not require browser storage. */ }
    status.textContent = ""; status.hidden = true;
    renderEconomicsCharts(result);
    document.querySelector("#economicsResults").classList.remove("is-stale");
    renderScenarioLibrary();
  } catch (error) {
    if (request !== economicsRequestId) return;
    economicsResult = null;
    status.hidden = false;
    status.textContent = error.message;
    economicsCharts.forEach(chart => chart.destroy()); economicsCharts = [];
    document.querySelector("#economicsResults").replaceChildren();
  }
}

function renderEconomicsCharts(result) {
  const advancedWasOpen = document.querySelector("#advancedEconomics")?.open || false;
  economicsResult = result;
  document.querySelector("#economicsResults").hidden = false;
  economicsCharts.forEach(chart => chart.destroy()); economicsCharts = [];
  const best = result.modeled_optimum;
  const dollars = value => fmtDollar(Math.round(value));
  const chartSection = (id,title) => `<section class="economics-chart-section"><h4>${title}</h4><div class="economics-chart"><canvas id="${id}" role="img" aria-label="${title}"></canvas></div></section>`;
  const kpis = [["Scenario operating profit / day", dollars(result.current_daily_profit)],
    ["Break-even guests / day", result.break_even_covers == null ? "Beyond capacity" : `${result.break_even_covers} guests`],
    ["Daily sales at assumed volume", dollars(result.current_daily_sales)],
    ["Capacity used", `${Math.round(result.capacity_utilization*100)}%`]];
  document.querySelector("#economicsResults").innerHTML = `<div class="economics-kpis">${kpis.map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join("")}</div>
    <div class="scenario-basis"><span>Based on <b>${dollars(result.inputs.price)} / guest</b> · <b>${Math.round(result.inputs.daily_covers)} guests / day</b> · <b>${dollars(result.inputs.monthly_rent)} monthly rent</b> · ${Math.round(result.inputs.operating_days)} days / month</span><button type="button" class="text-action" id="editEconomicsInputs">Edit assumptions</button></div>
    <div class="economics-primary-chart">${chartSection("econRevenue","Revenue, cost & break-even")}</div>
    <p class="economics-chart-caption">At your assumed spend per guest. ${result.break_even_covers == null ? "No break-even volume is feasible within the entered capacity." : `Break-even requires at least ${result.break_even_covers} guests per day.`} Unentered costs and financing are excluded.</p>
    <details class="economics-advanced" id="advancedEconomics"><summary>Advanced analysis · profit, marginal cost & price sensitivity</summary><div class="economics-chart-grid">${chartSection("econProfit","Operating profit at different volumes")}${chartSection("econMarginal","Assumed demand, marginal revenue & cost")}${chartSection("econPricing","Price sensitivity under assumed demand")}</div>
      <div class="economics-optimum"><div><span>Conditional optimum · spend</span><strong>${dollars(best.price)}</strong></div><div><span>Conditional optimum · guests</span><strong>${Math.round(best.covers)} / day</strong></div><div><span>Conditional optimum · profit</span><strong>${dollars(best.daily_profit)} / day</strong></div><div><span>Capacity constraint</span><strong>${best.capacity_binding ? "Binding" : "Not binding"}</strong></div></div><p class="muted">Mathematical results depend on the entered elasticity and cost assumptions; no demand curve is fitted to observed customers.</p>
      <p>Profit target: ${result.target_profit_covers == null ? "Not feasible within capacity" : `${result.target_profit_covers} guests / day`} at ${dollars(result.inputs.profit_target)} per day.</p>
    </details>
    ${renderOperatingDetails(result)}
    <details class="economics-assumptions"><summary>Calculation notes & limitations</summary><ul>${result.assumptions.map(value=>`<li>${escapeHtml(value)}</li>`).join("")}</ul><p>At an interior optimum, marginal revenue equals marginal cost. Capacity and zero-volume boundaries are included.</p></details>`;
  document.querySelector("#editEconomicsInputs").addEventListener("click", () => {
    const editor = document.querySelector("#economicsEditor"); editor.open = true; editor.scrollIntoView({block:"start",behavior:"smooth"});
  });
  const series = (name,rows,x,y,color,dash=[])=>({label:name,data:rows.map(row=>({x:row[x],y:row[y]})),borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:0,pointHitRadius:10,borderDash:dash,tension:0});
  const draw = (id,datasets,xTitle,yTitle) => {
    const options = financialChartOptions(xTitle, yTitle);
    options.scales.x.type = "linear";
    options.interaction.mode = "nearest";
    economicsCharts.push(new Chart(document.getElementById(id), {type: "line", data: {datasets}, options}));
  };
  const rows = result.volume_curve;
  const mainSeries = [series("Revenue",rows,"covers","revenue","#15836e"),series("Total cost",rows,"covers","total_cost","#c44b55")];
  if (result.break_even_covers != null) mainSeries.push(series(`Break-even: ${result.break_even_covers} guests`,[{covers:result.break_even_covers,amount:0},{covers:result.break_even_covers,amount:Math.max(...rows.map(row=>Math.max(row.revenue,row.total_cost)))}],"covers","amount","#bb7b17",[5,4]));
  draw("econRevenue",mainSeries,"Guests per day","USD per day");
  const advanced = document.querySelector("#advancedEconomics");
  advanced.addEventListener("toggle", () => {
    if (!advanced.open || advanced.dataset.rendered) return;
    advanced.dataset.rendered = "true";
  draw("econProfit",[series("Operating Profit",rows,"covers","profit","#246da5"),series("Break-Even",rows.map(row=>({...row,zero:0})),"covers","zero","#717982",[5,4]),series("Profit Target",rows.map(row=>({...row,target:result.inputs.profit_target})),"covers","target","#bb7b17",[5,4])],"Daily Covers","USD / Day");
  draw("econMarginal",[series("Demand Price",rows,"covers","demand_price","#246da5"),series("Marginal Revenue",rows,"covers","marginal_revenue","#b0609e"),series("Marginal Cost",rows,"covers","marginal_cost","#c44b55")],"Daily Covers","USD / Guest");
  draw("econPricing",[series("Demand-Adjusted Profit",result.price_curve,"price","profit","#15836e")],"Spend Per Guest ($)","USD / Day");
  });
  advanced.open = advancedWasOpen;
}

function exportMenu() {
  if (!savedMenu.length) return;
  const quote = value => `"${String(value ?? "").replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const details = currentPlan().menu_details;
  const rows = [["section", "dish", "planned_price_usd", "ingredient_cost_usd", "item_margin_percent", "description", "source", "recipe_source_url", "recipe_license", "ingredient_price_references"],
    ...savedMenu.map(item => [item.section, item.name, item.price || "", item.cost ?? "",
      Number(item.price) > 0 && item.cost !== "" && item.cost != null ? Math.round((Number(item.price) - Number(item.cost)) / Number(item.price) * 100) : "",
      item.note || "", details[item.id]?.recipe_source ? "Wikibooks contributors; adapted" : item.custom ? "custom" : "editorial_catalog",
      details[item.id]?.recipe_source?.url || "", details[item.id]?.recipe_source ? "CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/" : "",
      JSON.stringify(details[item.id]?.price_sources || {})])];
  const csv = rows.map(row => row.map(quote).join(",")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob([csv], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${normalizeConceptText(conceptName()).replace(/[^a-z0-9]+/g, "-") || "groundwork"}-menu.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderPanels() {
  updateAdvisorChrome();
  renderAnalysisNavigation();
  const section = ["lease", "finance", "menu"].includes(activeView) ? "lease" : ["workspace", "reports", "layers", "settings"].includes(activeView) ? "reports" : "discover";
  document.querySelectorAll("[data-section-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.sectionView === section)));
  document.querySelectorAll(".nav-group").forEach(group => group.classList.toggle("has-active-tab", !!group.querySelector(".is-active")));
  const workspace = document.querySelector(".workspace");
  workspace?.classList.toggle("is-discover", activeView === "discover");
  workspace?.classList.toggle("is-settings", activeView === "settings");
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.classList.toggle("is-hidden", panel.dataset.panel !== activeView);
  });
  if (activeView === "discover" && locationMap) requestAnimationFrame(() => locationMap.resize());
  if (activeView === "whitespace") loadCompetition();
}

function renderAll() {
  if (selectedLocation()._details_loaded === false) { hydrateSelectedLocation(); return; }
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  if (property && property.location_id !== selectedId) selectedPropertyId = null;
  rememberPropertySelection();
  renderConceptChrome();
  renderLocationSelect();
  renderMetrics();
  renderMap();
  renderIntel();
  renderRanking();
  renderMarketProfile();
  renderCustomerAccess();
  renderCompare();
  syncAdvisorResults();
  renderLease();
  renderWhitespace();
  renderFinance();
  renderReports();
  renderDataLayers();
  renderPanels();
  renderMenu();
  if (activeView === "finance") prepareEconomicsLab();
  renderTeamExplorers();
  if (activeView === "workspace") prepareBusinessWorkspace();
}

function renderConceptChrome() {
  const name = conceptName();
  const titles = {discover: "Location Search", scorecard: "Market Profile", access: "Customer Access", whitespace: "Competition", compare: "Location Comparison", advisor: "Site Advisor", lease: "Property Search", finance: "Operating Economics", menu: "Menu Studio", workspace: "Business Plan", reports: "Decision Report", layers: "Sources & Coverage", settings: "Workspace Settings"};
  document.querySelector("#workspaceTitle").textContent = titles[activeView] || "Explore NYC";
  document.title = `${titles[activeView] || "Location Search"} | Groundwork NYC`;
  document.querySelector("#activeConceptName").textContent = name;
  document.querySelector("#sampleNotice").hidden = !sampleMode;
  document.querySelector("#activeFormat").textContent = `${dealLabel(state.dealType)} · ${profileLabel(state.profile)}`;
  document.querySelector("#activeCuisine").textContent = state.cuisine === "custom"
    ? (document.querySelector("#briefCustomCuisine").value.trim() || "Other Cuisine") : cuisineLabel();
  document.querySelector("#activePrice").textContent = state.priceMode === "tier" ? `${state.priceTier} Price Range` : `$${state.averageCheck} Per Guest`;
  document.querySelector("#activeArea").textContent = state.preferredArea || "Anywhere In NYC";
  document.querySelector("#activeBudget").textContent = state.dealType === "purchase" ? `${fmtPrice(state.purchaseBudget)} purchase budget` : state.dealType === "either" ? `${fmtMoney(state.rentCap)}/month · ${fmtPrice(state.purchaseBudget)} purchase` : `${fmtMoney(state.rentCap)}/month budget`;
  installBoroughHighlight();
}

document.querySelectorAll(".feature-tab").forEach((button) => {
  button.addEventListener("click", () => {
    selectView(button.dataset.view);
    renderConceptChrome();
  });
});

document.querySelector("#menuSearch").addEventListener("input", renderMenuSuggestions);
function targetMenuPrice(cost, percentage) {
  const value = Number(cost), target = Number(percentage);
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(target) || target < 10 || target > 70) return null;
  const price = Math.ceil(value / (target / 100) * 2) / 2;
  return price <= 1000 ? price : null;
}
document.querySelector("#menuApplyPricing").addEventListener("click", () => {
  const target = document.querySelector("#menuTargetCost");
  if (!target.reportValidity()) return;
  let changed = 0;
  for (const item of savedMenu) {
    const price = targetMenuPrice(item.cost, target.value);
    if (!(Number(item.price) > 0) && price != null) { item.price = price.toFixed(2); changed++; }
  }
  persistMenu(`${changed} Prices Set From Ingredient Costs`); renderMenu();
});
document.querySelector("#menuSectionFilter").addEventListener("change", renderMenuSuggestions);
document.querySelector("#menuExport").addEventListener("click", exportMenu);
document.querySelector("#menuPrint").addEventListener("click", () => {
  menuView = "preview";
  renderMenu();
  window.print();
});
document.querySelectorAll("[data-menu-view]").forEach(button => button.addEventListener("click", () => {
  menuView = button.dataset.menuView;
  renderMenu();
}));
document.querySelector("#menuSuggestions").addEventListener("click", event => {
  if (event.target.closest("[data-menu-retry]")) { loadMenuSuggestions(); return; }
  const button = event.target.closest("[data-menu-add]");
  if (!button || !menuCatalog) return;
  const item = menuCatalog.items.find(candidate => candidate.id === button.dataset.menuAdd);
  if (!item || savedMenu.some(saved => saved.id === item.id) || savedMenu.length >= 100) return;
  savedMenu.push({id: item.id, name: item.name, section: item.section, price: "", cost: "", note: "", custom: false});
  persistMenu();
  renderMenu();
});
document.querySelector("#menuCustomForm").addEventListener("submit", event => {
  event.preventDefault();
  const input = document.querySelector("#menuCustomName");
  const name = input.value.trim();
  if (!name || savedMenu.length >= 100) return;
  if (savedMenu.some(item => item.name.toLowerCase() === name.toLowerCase())) {
    document.querySelector("#menuSaveStatus").textContent = "That Dish Is Already On Your Menu.";
    return;
  }
  savedMenu.push({id: `custom:${crypto.randomUUID()}`, name, section: document.querySelector("#menuCustomSection").value,
    price: "", cost: "", note: "", custom: true});
  input.value = "";
  persistMenu();
  renderMenu();
});
document.querySelector("#menuSaved").addEventListener("click", event => {
  const move = event.target.closest("[data-menu-move]");
  if (move) {
    const id = move.closest("[data-menu-id]")?.dataset.menuId;
    const current = savedMenu.findIndex(item => item.id === id);
    const sectionItems = savedMenu.map((item, index) => ({item, index})).filter(({item}) => item.section === savedMenu[current]?.section);
    const sectionPosition = sectionItems.findIndex(({index}) => index === current);
    const target = sectionItems[sectionPosition + (move.dataset.menuMove === "up" ? -1 : 1)];
    if (target) {
      [savedMenu[current], savedMenu[target.index]] = [savedMenu[target.index], savedMenu[current]];
      persistMenu();
      renderMenu();
    }
    return;
  }
  const button = event.target.closest("[data-menu-remove]");
  if (!button) return;
  const id = button.closest("[data-menu-id]")?.dataset.menuId;
  rememberRemovedMenuItem(id);
  savedMenu = savedMenu.filter(item => item.id !== id);
  const plan = currentPlan(); delete plan.basket[id]; delete plan.menu_details[id]; savePlan(plan);
  persistMenu();
  renderMenu();
});
document.querySelector("#menuSaved").addEventListener("change", event => {
  const id = event.target.closest("[data-menu-id]")?.dataset.menuId;
  const item = savedMenu.find(candidate => candidate.id === id);
  if (!item) return;
  if (event.target.matches("[data-menu-price]")) {
    const price = event.target.value;
    item.price = price && Number(price) > 0 && Number(price) <= 1000 ? price : "";
  } else if (event.target.matches("[data-menu-cost]")) {
    const cost = event.target.value;
    item.cost = cost !== "" && Number(cost) >= 0 && Number(cost) <= 1000 ? cost : "";
  } else if (event.target.matches("[data-menu-name]")) {
    const name = event.target.value.trim().slice(0, 80);
    if (!name) { renderMenu(); return; }
    item.name = name;
  } else if (event.target.matches("[data-menu-note]")) item.note = event.target.value.trim().slice(0, 200);
  else if (event.target.matches("[data-menu-section]")) item.section = event.target.value;
  persistMenu();
  if (event.target.matches("[data-menu-price], [data-menu-cost]")) {
    updateDishFeedback(event.target.closest("[data-menu-id]"));
    renderMenuSummary();
    renderMenuPlanning();
  } else renderMenu();
});

document.querySelector("#locationSelect").addEventListener("change", event => {
  selectedId = event.target.value;
  selectedPropertyId = null;
  renderAll();
});

document.querySelector("#saveLocation").addEventListener("click", () => toggleSavedLocation(selectedId));

document.querySelectorAll(".layer").forEach((button) => {
  button.addEventListener("click", () => {
    setActiveLayer(button.dataset.layer);
  });
});

document.querySelectorAll(".mini-tab").forEach((button) => {
  button.addEventListener("click", () => {
    setActiveLayer(button.dataset.layer);
  });
});

function syncBriefControls() {
  document.querySelector("#conceptInput").value = conceptName();
  document.querySelector("#profileSelect").value = state.profile;
  document.querySelector("#dealSelect").value = state.dealType;
  document.querySelector("#rentRange").value = String(Math.round(state.rentCap / 1000));
  document.querySelector("#rentLabel").textContent = fmtMoney(state.rentCap);
  document.querySelector("#briefCuisine").value = state.cuisine;
  document.querySelector("#briefAverageCheck").value = state.averageCheck;
  document.querySelector("#briefPriceTier").value = state.priceTier;
  document.querySelector("#briefDietary").value = state.dietary;
  document.querySelector("#briefDescription").value = state.description;
  document.querySelector("#briefPurchaseBudget").value = state.purchaseBudget;
  document.querySelector("#briefServiceStyle").value = state.serviceStyle;
  document.querySelector("#briefAudience").value = state.audience;
  document.querySelector("#briefDaypart").value = state.daypart;
  document.querySelector("#briefConceptName").value = conceptName();
  document.querySelector("#briefProfile").value = state.profile;
  document.querySelector("#briefDeal").value = state.dealType;
  document.querySelector("#briefBudget").value = String(state.rentCap);
  document.querySelector("#briefArea").value = state.preferredArea;
  document.querySelector("#financeFixedCosts").value = state.otherFixedCosts;
  document.querySelector("#financeVariableCosts").value = state.variableCostPct;
  document.querySelector("#financeOperatingDays").value = state.operatingDays;
  syncTransactionFields();
  syncPriceModeControls();
  updateConceptImage(state.cuisine);
  renderConceptChrome();
  syncEntryFields();
}

function closeBrief() {
  const overlay = document.querySelector("#briefOverlay");
  const hadFocus = overlay.contains(document.activeElement);
  overlay.classList.remove("is-open");
  if (!document.querySelector("#welcomeOverlay").classList.contains("is-open")) {
    document.querySelector(".app-frame").inert = false;
    if (hadFocus) document.querySelector("#briefEditButton").focus();
  }
}

function openBrief() {
  syncBriefControls();
  const overlay = document.querySelector("#briefOverlay");
  overlay.classList.add("is-open");
  const onboarding = !entryHasSavedBrief && !entryHasSubmitted;
  if (onboarding) restoreEntryDraft();
  entryForm.inert = false;
  const skip = document.querySelector("#briefSkip");
  if (onboarding && accountOwner) skip.textContent = "Sign out";
  if (!document.querySelector("#welcomeOverlay").classList.contains("is-open")) {
    document.querySelector(".app-frame").inert = true;
    document.querySelector("#briefTitle").focus({preventScroll: true});
  }
}

function applyBrief() { submitEntryBrief(); }

document.querySelector("#briefEditButton").addEventListener("click", openBrief);

document.querySelector("#dealSelect").addEventListener("change", event => {
  state.dealType = event.target.value;
  syncBriefControls();
  persistBrief();
  loadDashboard();
});

document.querySelector("#rentRange").addEventListener("input", event => {
  state.rentCap = Number(event.target.value) * 1000;
  syncBriefControls();
  persistBrief();
  scheduleDashboardLoad();
});

document.querySelector("#briefDeal").addEventListener("change", (event) => {
  const deal = event.target.value || "either";
  document.querySelector("#monthlyBudgetField").hidden = deal === "purchase";
  document.querySelector("#purchaseBudgetField").hidden = deal === "lease";
});

document.querySelector("#briefPriceTier").addEventListener("change", (event) => {
  if (state.priceMode === "tier") document.querySelector("#briefAverageCheck").value = PRICE_DEFAULTS[event.target.value];
});

document.querySelectorAll("[data-price-mode]").forEach(button => button.addEventListener("click", () => {
  state.priceMode = button.dataset.priceMode;
  syncPriceModeControls();
}));

document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => setTheme(button.dataset.themeChoice)));

document.querySelectorAll("#searchInput").forEach(input => {
  input.addEventListener("input", () => renderConceptSuggestions(input));
  input.addEventListener("focus", () => renderConceptSuggestions(input));
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeConceptSuggestions();
      return;
    }
    if (input.id === "searchInput" && event.key === "Enter" && !visibleSuggestions.length && input.value.trim()) {
      event.preventDefault(); presentPlaceAssessment(input.value.trim()); return;
    }
    if (activeConceptInput !== input || !visibleSuggestions.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selectedSuggestionIndex = (selectedSuggestionIndex + (event.key === "ArrowDown" ? 1 : -1) + visibleSuggestions.length) % visibleSuggestions.length;
      document.querySelectorAll(`#${input.getAttribute("aria-controls")} button`).forEach((button, index) => button.setAttribute("aria-selected", String(index === selectedSuggestionIndex)));
      input.setAttribute("aria-activedescendant", `${input.getAttribute("aria-controls")}Option${selectedSuggestionIndex}`);
    } else if (event.key === "Enter") {
      event.preventDefault();
      chooseConceptSuggestion(visibleSuggestions[selectedSuggestionIndex >= 0 ? selectedSuggestionIndex : 0], input);
    }
  });
  input.addEventListener("blur", () => {
    const query = input.value;
    setTimeout(() => {
      if (input.value !== query || !query.trim()) return;
      if (input.id === "briefConceptName" && !document.querySelector("#briefOverlay").classList.contains("is-open")) return;
      if (input.id === "searchInput") return;
      const suggestion = input.id === "searchInput" ? null : conceptSuggestionsFor(query)[0];
      if (suggestion) chooseConceptSuggestion(suggestion, input, true);
      else if (input.id === "conceptInput") {
        state.conceptName = query.trim();
        state.cuisine = "any";
        state.dietary = "none";
        selectedId = null;
        syncBriefControls();
        loadDashboard();
      }
    }, 120);
  });
});
document.addEventListener("click", event => {
  if (!event.target.closest(".concept-search")) closeConceptSuggestions();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.querySelector(".map-module.is-expanded")) toggleExpandedMap(false);
});



document.querySelector("#briefProfile").addEventListener("change", (event) => {
  document.querySelector("#briefServiceStyle").value = defaultServiceStyle(event.target.value);
});

document.querySelector("#briefCuisine").addEventListener("change", event => updateConceptImage(event.target.value));



document.querySelector("#briefForm").addEventListener("submit", (event) => {
  event.preventDefault();
  applyBrief();
});

document.querySelector("#financeScenarioForm").addEventListener("submit", event => {
  event.preventDefault();
  state.otherFixedCosts = document.querySelector("#financeFixedCosts").value;
  state.variableCostPct = document.querySelector("#financeVariableCosts").value;
  state.operatingDays = document.querySelector("#financeOperatingDays").value;
  loadDashboard();
});

document.querySelector("#briefSkip").addEventListener("click", () => {
  if (accountOwner && !entryHasSavedBrief && !entryHasSubmitted) {
    document.querySelector("#logoutForm").requestSubmit();
    return;
  }
  closeBrief();
  if (!dashboard) loadDashboard();
});



document.querySelector("#refreshButton").addEventListener("click", () => {
  loadDashboard();
});

document.querySelector("#viewAnalysis").addEventListener("click", () => selectView("scorecard"));
document.querySelector("#mapLayerSelect").addEventListener("change", event => setActiveLayer(event.target.value));
document.querySelector("#heatmapMetricSelect").addEventListener("change", event => {
  const status = document.querySelector("#dashboardStatus");
  if (status.textContent === "No Recorded Coverage For This Feature And Concept." || /Temporarily Unavailable\.$/.test(status.textContent)) status.hidden = true;
  activeHeatMetric = event.target.value;
  mapPopup?.remove();
  if (activeLayer === "huff_demand" || activeLayer === "concept_demand") activeLayer = "opportunity";
  document.querySelector("#mapLayerSelect").value = activeLayer;
  hexRequestId++; clearHexLayer(); renderMap(); renderRanking();
  document.querySelector("#mapModeTitle").textContent = activeHeatMetric ? `${heatmapTitles[activeHeatMetric]} Heatmap` : "Location Opportunities";
});
document.querySelector("#economicsLabForm").addEventListener("submit", event => { event.preventDefault(); calculateEconomics(); });
document.querySelector("#economicsLabForm").addEventListener("input", () => {
  clearTimeout(economicsInputTimer);
  if (!document.querySelector("#economicsLabForm").checkValidity()) {
    economicsRequestId++; economicsResult = null;
    document.querySelector("#economicsResults").hidden = true;
    document.querySelector("#economicsStatus").textContent = "Enter Valid Scenario Inputs To Update Results.";
    return;
  }
  economicsInputTimer = setTimeout(() => { if (document.querySelector("#economicsLabForm").checkValidity()) calculateEconomics(); }, 450);
});
document.querySelector("#economicsUseProperty").addEventListener("click", () => {
  const property = (dashboard.properties || []).find(row => row.id === selectedPropertyId);
  if (property?.transaction === "lease" && property.asking_rent > 0) {
    document.querySelector('#economicsLabForm [name="monthly_rent"]').value = property.asking_rent;
    calculateEconomics();
  }
});
document.querySelector("#highlightBoroughs")?.addEventListener("change", event => {
  highlightBoroughs = event.target.checked;
  installBoroughHighlight();
});

document.querySelector("#mapInventorySelect").addEventListener("change", event => { mapInventory = event.target.value; renderMap(); renderRanking(); renderMetrics(); });
document.querySelector("#mapBasemapSelect").addEventListener("change", event => changeMapView(event.target.value));
document.querySelectorAll("[data-section-view]").forEach(button => button.addEventListener("click", () => selectView(button.dataset.sectionView)));
document.querySelector("#showRestaurantsToggle").checked = showExistingRestaurants;
document.querySelector("#showRestaurantsToggle").addEventListener("change", event => {
  showExistingRestaurants = event.target.checked;
  localStorage.setItem("groundwork-show-restaurants", String(showExistingRestaurants));
  syncRestaurantVisibility();
});

document.querySelector("#savedBriefs").addEventListener("click", event => {
  const open = event.target.closest("[data-open-brief]");
  const remove = event.target.closest("[data-remove-brief]");
  const rows = readStoredBriefs();
  if (open && rows[Number(open.dataset.openBrief)]) {
    const brief = rows[Number(open.dataset.openBrief)];
    state.ideaChoice = typeof brief.ideaChoice === "string" ? brief.ideaChoice : "";
    briefFields.forEach(key => { if (typeof brief[key] === typeof state[key]) state[key] = brief[key]; });
    sampleMode = false; entryHasSavedBrief = true;
    persistBrief();
    selectedId = null; selectedPropertyId = null;
    syncBriefControls();
    selectView("discover");
    loadDashboard();
  }
  if (remove && rows[Number(remove.dataset.removeBrief)]) {
    rows.splice(Number(remove.dataset.removeBrief), 1);
    localStorage.setItem(BRIEFS_STORAGE_KEY, JSON.stringify(rows));
    renderSavedBriefs();
    queueWorkspaceSync();
  }
});
document.querySelectorAll("[data-logout]").forEach(button => button.addEventListener("click", async () => {
  button.disabled = true;
  clearTimeout(workspaceSyncTimer);
  for (let attempt=0; workspaceSyncing && attempt<30; attempt++) await new Promise(resolve=>setTimeout(resolve,100));
  if (accountOwner && localStorage.getItem(`groundwork-workspace-dirty:${accountOwner}`)) await syncWorkspace();
  document.querySelector("#logoutForm").submit();
}));
setTheme(dashboardThemeChoice, false);
updateConceptImage(state.cuisine);
loadConceptImages();
if (advisorPreview) selectView("advisor");
function initializeDashboardModules({showBrief = true} = {}) {
  if (dashboardModulesInitialized) return;
  dashboardModulesInitialized = true;
  workspaceInitialization = initializeWorkspace({showBrief});
  initializePlanningControls();
  initializeMenuLab();
  initializeMenuLibrary();
  initializeBusinessWorkspace();
}
if (advisorPreview === "live" || (!advisorPreview && window.GROUNDWORK_ACCESS)) {
  const settingsResponse = document.querySelector("[data-auth-settings-response]");
  initializeDashboardModules({showBrief: advisorPreview !== "live" && !settingsResponse});
}
setActiveLayer(activeLayer);

document.querySelector("#recommendationLimit").addEventListener("change", event => {
  const limit = Number(event.target.value);
  if (![5, 10, 15, 20, 25, 30, 35].includes(limit)) return;
  OVERVIEW_RESULT_LIMIT = limit;
  try { localStorage.setItem("groundwork-result-limit", String(limit)); } catch { /* Optional device preference. */ }
  renderRanking(); renderMap();
});

document.querySelectorAll("[data-analysis-view]").forEach(button => button.addEventListener("click", () => {
  selectView(button.dataset.analysisView);
  const section = document.getElementById(button.dataset.analysisSection || "analysisNavigation");
  if (section) {
    if (section.tagName === "DETAILS") {section.open = true; renderTeamExplorers();}
    section.scrollIntoView({block:"start", behavior:"smooth"});
    if (section.hasAttribute("tabindex")) section.focus({preventScroll:true});
  }
}));

document.querySelector("#saveAnalysisLocation").addEventListener("click", () => toggleSavedLocation(selectedId));

document.querySelectorAll("[data-destination]").forEach(button => button.addEventListener("click", () => selectView(destinationLastView[button.dataset.destination])));

document.addEventListener("invalid", event => {
  for (let parent=event.target.parentElement;parent;parent=parent.parentElement) if (parent.tagName === "DETAILS") parent.open = true;
}, true);
