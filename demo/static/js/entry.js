/* Jas's original entry controls, isolated from dashboard scoring and storage. */
let entryHasSavedBrief = false;
let entryHasSubmitted = false;
const ideaOptions = [
  ["restaurant", "Sit-Down Restaurant", "restaurant"], ["bar", "Bar or Gastropub", "bar"],
  ["coffee", "Coffee and Breakfast", "coffee"], ["fast_casual", "Fast Casual", "fast_casual"],
  ["counter_service", "Counter Service", "counter_service"], ["bakery", "Bakery or Pastry Shop", "bakery"],
  ["fine_dining", "Fine Dining", "fine_dining"], ["takeout_delivery", "Takeout and Delivery", "takeout_delivery"],
  ["cafe", "Café", "coffee"], ["bistro", "Bistro", "restaurant"], ["pizzeria", "Pizzeria", "restaurant"],
  ["dessert_shop", "Dessert Shop", "bakery"], ["food_truck", "Food Truck", "counter_service"],
  ["other", "Other", "restaurant"],
].map(([value, label, profile]) => ({value, label, profile}));
let selectedIdea = null;
let hasSubmittedBrief = false;
let rentWasEntered = false;

function setupChoice(input, list, options, onChoose) {
  let shown = [], active = -1;
  function render(filter = false) {
    const query = filter ? normalizeConceptText(input.value) : "";
    shown = options().filter(item => !query || normalizeConceptText(item.label).includes(query));
    list.replaceChildren();
    shown.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.role = "option";
      button.id = `${list.id}-${index}`;
      button.textContent = item.label;
      button.addEventListener("mousedown", event => event.preventDefault());
      button.addEventListener("click", () => choose(item));
      list.append(button);
    });
    list.hidden = !shown.length;
    input.setAttribute("aria-expanded", String(Boolean(shown.length)));
    active = -1;
  }
  function choose(item) {
    input.value = item.label;
    onChoose(item);
    input.dispatchEvent(new Event("change", {bubbles: true}));
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  input.addEventListener("focus", () => render());
  input.addEventListener("click", () => { if (list.hidden) render(); });
  input.addEventListener("input", () => render(true));
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {list.hidden = true; input.setAttribute("aria-expanded", "false"); return;}
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) render();
      if (!shown.length) return;
      active = active < 0 ? (event.key === "ArrowDown" ? 0 : shown.length - 1)
        : (active + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
      list.querySelectorAll("button").forEach((button, index) => button.setAttribute("aria-selected", String(index === active)));
      input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
      list.children[active].scrollIntoView({block: "nearest"});
    } else if (event.key === "Enter" && !list.hidden && shown.length) {event.preventDefault(); choose(shown[Math.max(active, 0)]);}
  });
  input.addEventListener("blur", () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  });
}

const ideaInput = document.querySelector("#briefConceptName");
setupChoice(ideaInput, document.querySelector("#conceptSuggestions"), () => ideaOptions, item => {
  selectedIdea = item;
  document.querySelector("#customIdeaField").hidden = item.value !== "other";
  document.querySelector("#ideaError").hidden = true;
  document.querySelector("#briefCustomIdea").required = item.value === "other";
});
ideaInput.addEventListener("input", () => {selectedIdea = null; document.querySelector("#briefCustomIdea").required = false; document.querySelector("#customIdeaField").hidden = true;});
const cuisineInput = document.querySelector("#cuisineSearch");
const cuisineSelect = document.querySelector("#briefCuisine");
setupChoice(cuisineInput, document.querySelector("#cuisineSuggestions"), () => [...cuisineSelect.options].filter(option => option.value).map(option => ({value: option.value, label: option.textContent})), item => {
  cuisineSelect.value = item.value;
  updateConceptImage(item.value);
  document.querySelector("#customCuisineField").hidden = item.value !== "custom";
  document.querySelector("#cuisineError").hidden = true;
});
cuisineInput.addEventListener("input", () => {cuisineSelect.value = ""; document.querySelector("#customCuisineField").hidden = true;});
document.querySelector("#briefPriceTier").addEventListener("change", () => document.querySelector("#priceError").hidden = true);
for (const id of ["briefCustomIdea", "briefCustomCuisine", "briefDescription"]) {
  document.getElementById(id).addEventListener("input", event => event.target.setCustomValidity(""));
}
const descriptionIdeas = [
  {text: "Seasonal pastries", terms: "cafe café coffee bakery pastry breakfast brunch seasonal"},
  {text: "Specialty coffee", terms: "cafe café coffee espresso breakfast"},
  {text: "Weekday breakfast", terms: "cafe café breakfast brunch bakery morning weekday"},
  {text: "Quick weekday lunches", terms: "lunch sandwich deli fast casual counter weekday"},
  {text: "Family dining", terms: "family dinner restaurant bistro neighborhood"},
  {text: "Late-night dining", terms: "late night bar dinner gastropub"},
  {text: "Vegetarian options", terms: "vegetarian vegan plant salad healthy"},
  {text: "Takeout and delivery", terms: "takeout delivery quick pizza"},
];
const descriptionField = document.querySelector("#briefDescription");
const descriptionList = document.querySelector("#descriptionSuggestions");
let activeDescriptionSuggestion = -1;
let visibleDescriptionSuggestions = [];
function closeDescriptionSuggestions() {
  descriptionList.hidden = true;
  descriptionField.setAttribute("aria-expanded", "false");
  activeDescriptionSuggestion = -1;
}
function renderDescriptionSuggestions() {
  const writing = descriptionField.value.toLowerCase();
  const context = `${ideaInput.value} ${writing}`.toLowerCase();
  const words = context.match(/[\p{L}]+/gu) || [];
  visibleDescriptionSuggestions = descriptionIdeas
    .filter(item => !writing.includes(item.text.toLowerCase()))
    .map(item => ({...item, score: words.reduce((score, word) => score + (word.length > 2 && item.terms.includes(word) ? 1 : 0), 0)}))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  descriptionList.replaceChildren();
  visibleDescriptionSuggestions.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.text;
    button.setAttribute("aria-label", `Add ${item.text} to description`);
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => insertDescriptionSuggestion(index));
    descriptionList.append(button);
  });
  activeDescriptionSuggestion = -1;
  descriptionList.hidden = !visibleDescriptionSuggestions.length;
  descriptionField.setAttribute("aria-expanded", String(!descriptionList.hidden));
}
function insertDescriptionSuggestion(index) {
  const suggestion = visibleDescriptionSuggestions[index]?.text;
  if (!suggestion || descriptionField.value.toLowerCase().includes(suggestion.toLowerCase())) return;
  const existing = descriptionField.value.trimEnd();
  const separator = existing ? (/[.!?]$/.test(existing) ? " " : ". ") : "";
  if (existing.length + separator.length + suggestion.length > descriptionField.maxLength) return;
  descriptionField.value = existing + separator + suggestion;
  descriptionField.dispatchEvent(new Event("input", {bubbles: true}));
  closeDescriptionSuggestions();
  descriptionField.focus();
}
descriptionField.addEventListener("input", renderDescriptionSuggestions);
ideaInput.addEventListener("input", renderDescriptionSuggestions);
descriptionField.addEventListener("focus", renderDescriptionSuggestions);
descriptionField.addEventListener("keydown", event => {
  if (event.key === "Escape") {closeDescriptionSuggestions(); return;}
  if (descriptionList.hidden) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    activeDescriptionSuggestion = (activeDescriptionSuggestion + (event.key === "ArrowDown" ? 1 : -1) + visibleDescriptionSuggestions.length) % visibleDescriptionSuggestions.length;
    descriptionList.querySelectorAll("button").forEach((button, index) => button.setAttribute("aria-selected", String(index === activeDescriptionSuggestion)));
  } else if (event.key === "Enter" && activeDescriptionSuggestion >= 0) {
    event.preventDefault();
    insertDescriptionSuggestion(activeDescriptionSuggestion);
  }
});
descriptionField.addEventListener("blur", () => setTimeout(closeDescriptionSuggestions, 120));

function syncEntryFields() {
  scheduleKeywordPreview();
  document.querySelector("#briefArea").dataset.explicit = String(entryHasSavedBrief || entryHasSubmitted);
  if (!entryHasSavedBrief && !entryHasSubmitted) {
    selectedIdea=null;ideaInput.value="";cuisineInput.value="";cuisineSelect.value="";
    document.querySelector("#briefPriceTier").value="";
    for (const id of ["briefBudget","briefPurchaseBudget","briefDeal","briefServiceStyle","briefAudience","briefDaypart"]) document.getElementById(id).value="";
    document.querySelector("#monthlyBudgetField").hidden=false;
    document.querySelector("#purchaseBudgetField").hidden=false;
    document.querySelector("#customIdeaField").hidden=true;
    document.querySelector("#customCuisineField").hidden=true;
    document.querySelector("#briefSkip").textContent="Explore a sample";
    return;
  }
  const known = ideaOptions.find(item => item.label.toLowerCase() === state.conceptName.toLowerCase());
  selectedIdea = state.ideaChoice === "other" ? {...ideaOptions.find(item => item.value === "other"), profile:state.profile}
    : known ? {...known,profile:state.profile} : {value:"restored",label:state.conceptName,profile:state.profile};
  ideaInput.value = selectedIdea.label;
  document.querySelector("#customIdeaField").hidden = selectedIdea.value !== "other";
  document.querySelector("#briefCustomIdea").value = selectedIdea.value === "other" ? state.conceptName : "";
  cuisineInput.value = cuisineSelect.selectedOptions[0]?.textContent || "";
  if (!cuisineSelect.value || cuisineSelect.value === "any") cuisineInput.value = "";
  document.querySelector("#customCuisineField").hidden = cuisineSelect.value !== "custom";
  const custom = state.cuisine === "custom" ? state.description.match(/(?:^|\. )Cuisine: (.*)$/) : null;
  document.querySelector("#briefCustomCuisine").value = custom?.[1] || "";
  if (custom) descriptionField.value = state.description.slice(0, custom.index);
  document.querySelector("#briefSkip").hidden = false;
  document.querySelector("#briefSkip").textContent = "Back to Dashboard";
}

let keywordRequest = 0;
let keywordTimer = null;
const keywordPreview = document.querySelector("#briefKeywordPreview");
function entryKeywordPayload() {
  const custom = document.querySelector("#briefCustomIdea").value.trim();
  return {
    concept_name: `${selectedIdea?.value === "other" ? custom : ideaInput.value} ${cuisineInput.value}`.trim(),
    description: descriptionField.value.trim(),
    profile: selectedIdea?.value === "other" ? "" : selectedIdea?.profile || "",
    cuisine: cuisineSelect.value || "any", dietary: document.querySelector("#briefDietary").value || "none",
    ...(document.querySelector("#briefArea").value || document.querySelector("#briefArea").dataset.explicit === "true"
      ? {borough:document.querySelector("#briefArea").value} : {}),
    service_style: document.querySelector("#briefServiceStyle").value,
    audience: document.querySelector("#briefAudience").value,
    daypart: document.querySelector("#briefDaypart").value,
    price_mode: "tier", price_tier: document.querySelector("#briefPriceTier").value || "$$",
  };
}
async function resolveEntryKeywords(payload) {
  const response = await fetch("/api/concepts/resolve", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Unable to interpret this brief.");
  return result;
}
function showKeywordInterpretation(result) {
  const labels = {service_style:{quick_service:"Quick service",casual:"Casual dining",fine_dining:"Fine dining"},
    audience:{workers:"Nearby workers",residents:"Local residents",destination:"Destination diners"},
    daypart:{morning:"Morning",lunch:"Lunch",evening:"Evening",all_day:"All day"}};
  const values = [];
  if (result.concept.cuisine !== "any") values.push([...cuisineSelect.options].find(o=>o.value===result.concept.cuisine)?.textContent || result.concept.cuisine);
  for (const field of ["service_style","audience","daypart"]) {
    if (result.field_sources[field] !== "default") values.push(labels[field][result.concept[field]]);
  }
  if (result.concept.dietary !== "none") values.push(result.concept.dietary.replaceAll("_"," "));
  if (result.borough) values.push(result.borough);
  keywordPreview.textContent = values.length ? `Brief understood as: ${[...new Set(values)].join(" · ")}` : "Describe your concept to identify relevant preferences.";
  const payload = entryKeywordPayload();
  const ambiguous = Object.keys(result.ambiguities || {}).filter(field=>!payload[field] || ["none","any"].includes(payload[field]));
  if (ambiguous.length) keywordPreview.textContent += ` Multiple ${ambiguous.join(" / ")} choices mentioned; use the fields to choose.`;
  const notes = result.context_preferences || [];
  document.querySelector("#briefKeywordDetails").hidden = !notes.length;
  document.querySelector("#briefKeywordContext").textContent = notes.length ? `${notes.join(" · ")}. Saved in your description; these preferences are not applied as property filters.` : "";
}
function scheduleKeywordPreview() {
  clearTimeout(keywordTimer);
  const ticket = ++keywordRequest;
  keywordTimer = setTimeout(async () => {
    try {
      const result = await resolveEntryKeywords(entryKeywordPayload());
      if (ticket === keywordRequest) showKeywordInterpretation(result);
    } catch {
      if (ticket === keywordRequest) keywordPreview.textContent = "Select your preferences in the fields, or try the description again.";
    }
  }, 300);
}
for (const id of ["briefConceptName","briefCustomIdea","cuisineSearch","briefCustomCuisine","briefDescription","briefArea","briefServiceStyle","briefAudience","briefDaypart","briefDietary"]) {
  document.getElementById(id).addEventListener("input", scheduleKeywordPreview);
  document.getElementById(id).addEventListener("change", scheduleKeywordPreview);
}
document.querySelector("#briefArea").addEventListener("change", () => {
  document.querySelector("#briefArea").dataset.explicit = "true";
  scheduleKeywordPreview();
});

async function submitEntryBrief() {
  const price = document.querySelector("#briefPriceTier"), customIdea = document.querySelector("#briefCustomIdea"), customCuisine = document.querySelector("#briefCustomCuisine");
  const exactIdea = ideaOptions.find(item => normalizeConceptText(item.label) === normalizeConceptText(ideaInput.value));
  if (!selectedIdea && exactIdea) {selectedIdea=exactIdea;ideaInput.value=exactIdea.label;}
  const exactCuisine = [...cuisineSelect.options].find(option => option.value && normalizeConceptText(option.textContent) === normalizeConceptText(cuisineInput.value));
  if (!cuisineSelect.value && exactCuisine) cuisineSelect.value=exactCuisine.value;
  clearTimeout(keywordTimer);
  keywordRequest++;
  let interpreted;
  const keywordPayload = entryKeywordPayload();
  try {
    interpreted = await resolveEntryKeywords(keywordPayload);
    if (JSON.stringify(keywordPayload) !== JSON.stringify(entryKeywordPayload())) return;
    showKeywordInterpretation(interpreted);
    if (!cuisineSelect.value && interpreted.concept.cuisine !== "any") {
      cuisineSelect.value = interpreted.concept.cuisine;
      cuisineInput.value = cuisineSelect.selectedOptions[0]?.textContent || "";
    }
  } catch (error) {
    keywordPreview.textContent = error.message;
    return;
  }
  const checks = [["ideaError",Boolean(selectedIdea && ideaInput.value === selectedIdea.label)], ["cuisineError",Boolean(cuisineSelect.value && cuisineSelect.value !== "any")], ["priceError",Boolean(price.value)]];
  checks.forEach(([id,valid],index) => {
    document.getElementById(id).hidden=valid;
    [ideaInput,cuisineInput,price][index].setAttribute("aria-invalid",String(!valid));
  });
  customIdea.required=selectedIdea?.value === "other";customCuisine.required=cuisineSelect.value === "custom";
  document.querySelector("#customIdeaField").hidden = !customIdea.required;
  document.querySelector("#customCuisineField").hidden = !customCuisine.required;
  customIdea.setCustomValidity(customIdea.required && !customIdea.value.trim() ? "Enter your restaurant idea." : "");
  customCuisine.setCustomValidity(customCuisine.required && !customCuisine.value.trim() ? "Enter your cuisine." : "");
  if (!checks.every(([,valid]) => valid)) {(!checks[0][1] ? ideaInput : !checks[1][1] ? cuisineInput : price).focus();return;}
  if (!document.querySelector("#briefForm").reportValidity()) return;
  const description=[descriptionField.value.trim(),cuisineSelect.value === "custom" ? `Cuisine: ${customCuisine.value.trim()}` : ""].filter(Boolean).join(". ");
  if (description.length>500) {descriptionField.setCustomValidity("Keep the concept and custom cuisine within 500 characters.");descriptionField.reportValidity();return;}
  Object.assign(state,{conceptName:selectedIdea.value === "other" ? customIdea.value.trim() : selectedIdea.label,
    profile:interpreted.profile,cuisine:interpreted.concept.cuisine,priceTier:price.value,priceMode:"tier",averageCheck:PRICE_DEFAULTS[price.value],
    dietary:interpreted.concept.dietary,description,
    dealType:document.querySelector("#briefDeal").value || "either",preferredArea:interpreted.borough,
    serviceStyle:interpreted.concept.service_style,
    audience:interpreted.concept.audience,daypart:interpreted.concept.daypart,
    rentCap:Number(document.querySelector("#briefBudget").value || 18000),purchaseBudget:Number(document.querySelector("#briefPurchaseBudget").value || 3000000)});
  try { localStorage.removeItem(entryDraftKey()); } catch { /* Storage may be disabled. */ }
  state.ideaChoice=selectedIdea.value; sampleMode=false;
  entryHasSubmitted=true;selectedId=null;selectedPropertyId=null;syncBriefControls();persistBrief();closeBrief();selectView("discover");loadDashboard();
}

// An unfinished first brief belongs to this device and the current workspace.
function entryDraftKey() {
  return `groundwork-onboarding-draft:${accountOwner || "guest"}`;
}

const entryForm = document.querySelector("#briefForm");
const draftFields = [...entryForm.querySelectorAll(".brief-scroll input[id], .brief-scroll select[id], .brief-scroll textarea[id]")];

function saveEntryDraft() {
  if (!window.GROUNDWORK_ACCESS || entryHasSavedBrief || entryHasSubmitted) return;
  const draft = Object.fromEntries(draftFields.map(field => [field.id, field.value]));
  draft.diningProfileOpen = document.querySelector("#diningProfile").open;
  try {
    const serialized = JSON.stringify(draft);
    if (localStorage.getItem(entryDraftKey()) === serialized) return;
    localStorage.setItem(entryDraftKey(), serialized);
    if (!accountOwner) {
      const revision = Number(localStorage.getItem("groundwork-guest-workspace-revision") || 0);
      localStorage.setItem("groundwork-guest-workspace-revision", String(revision + 1));
    }
  } catch { /* Device storage is optional. */ }
}

function restoreEntryDraft() {
  let draft;
  try { draft = JSON.parse(localStorage.getItem(entryDraftKey())); } catch { return; }
  if (!draft || typeof draft !== "object") return;
  for (const field of draftFields) {
    if (typeof draft[field.id] === "string") field.value = draft[field.id];
  }
  document.querySelector("#diningProfile").open = draft.diningProfileOpen === true;
  selectedIdea = ideaOptions.find(item => item.label === ideaInput.value) || null;
  document.querySelector("#customIdeaField").hidden = selectedIdea?.value !== "other";
  document.querySelector("#briefCustomIdea").required = selectedIdea?.value === "other";
  document.querySelector("#customCuisineField").hidden = cuisineSelect.value !== "custom";
  document.querySelector("#monthlyBudgetField").hidden = draft.briefDeal === "purchase";
  document.querySelector("#purchaseBudgetField").hidden = draft.briefDeal === "lease";
  updateConceptImage(cuisineSelect.value);
}

document.querySelector("#diningProfile").addEventListener("toggle", saveEntryDraft);
entryForm.addEventListener("input", saveEntryDraft);
entryForm.addEventListener("change", saveEntryDraft);
