/* Source recipes remain separate from concept fit, prices and popularity. */
const libraryRecipes = new Map();
let libraryRequest = 0;
let libraryOffset = 0;
let libraryQueryTimer;

function recipeCredit(source) {
  return source ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">Wikibooks contributors</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a> · Adapted for menu planning` : "";
}

async function getLibraryRecipe(id) {
  if (libraryRecipes.has(id)) return libraryRecipes.get(id);
  const response = await fetch(`/api/menu/recipes/${encodeURIComponent(id)}`);
  const row = await response.json();
  if (!response.ok) throw new Error(row.error || "Recipe unavailable");
  libraryRecipes.set(id, row);
  return row;
}

async function loadRecipeLibrary(append = false) {
  const ticket = ++libraryRequest;
  const offset = append ? libraryOffset : 0;
  const results = document.querySelector("#recipeLibraryResults");
  const more = document.querySelector("#recipeLibraryMore");
  const status = document.querySelector("#recipeLibraryStatus");
  more.disabled = true; status.textContent = "Loading recipes…";
  if (!append) results.replaceChildren();
  try {
    const params = new URLSearchParams({q: document.querySelector("#recipeLibrarySearch").value.trim(), section: document.querySelector("#recipeLibrarySection").value, offset});
    const response = await fetch(`/api/menu/recipes?${params}`);
    const data = await response.json();
    if (ticket !== libraryRequest) return;
    if (!response.ok) throw new Error(data.error || "Recipes unavailable");
    results.insertAdjacentHTML("beforeend", data.items.map(item => `<div class="menu-idea library-recipe"><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.category)} · Section editable</span></div><button type="button" class="quiet-action" data-library-recipe="${escapeHtml(item.id)}">View</button></div>`).join(""));
    libraryOffset = offset + data.items.length;
    status.textContent = data.total ? `${libraryOffset} of ${data.total} recipes` : "No matching recipes";
    more.hidden = libraryOffset >= data.total;
    more.textContent = "More recipes";
    more.disabled = false;
  } catch (error) {
    if (ticket !== libraryRequest) return;
    status.textContent = error.message; more.hidden = false; more.disabled = false;
    more.textContent = "Retry";
  }
}

async function showLibraryRecipe(id) {
  const status = document.querySelector("#recipeLibraryStatus");
  try {
    const row = await getLibraryRecipe(id);
    const dialog = document.querySelector("#sourceRecipeDialog");
    dialog.dataset.recipeId = id;
    document.querySelector("#sourceRecipeTitle").textContent = row.name;
    document.querySelector("#sourceRecipeSection").value = row.section;
    document.querySelector("#sourceRecipeContent").innerHTML = `<p class="recipe-source-yield">Source yield: ${escapeHtml(row.servings_text || "Not specified")} · July 2024 collection</p><h3>Ingredients</h3><ul>${row.ingredients.map(v=>`<li>${escapeHtml(v)}</li>`).join("")}</ul><details><summary>Method</summary><ol>${row.instructions.map(v=>`<li>${escapeHtml(v)}</li>`).join("")}</ol></details><p class="recipe-credit">${recipeCredit({url:row.source_url})}</p>`;
    const add = document.querySelector("#sourceRecipeAdd");
    add.disabled = savedMenu.some(v=>v.id===id) || savedMenu.length >= 100;
    add.textContent = savedMenu.some(v=>v.id===id) ? "Already on menu" : "Add to menu";
    dialog.showModal();
  } catch(error) { status.textContent=error.message; }
}

function initializeMenuLibrary() {
  document.querySelectorAll("[data-library-mode]").forEach(button=>button.addEventListener("click",()=>{
    const library = button.dataset.libraryMode === "library";
    document.querySelector("#conceptDishIdeas").hidden = library;
    document.querySelector("#recipeLibraryPane").hidden = !library;
    document.querySelectorAll("[data-library-mode]").forEach(v=>v.setAttribute("aria-pressed",String(v===button)));
    if (library) loadRecipeLibrary();
  }));
  for (const id of ["recipeLibrarySearch", "recipeLibrarySection"]) document.getElementById(id).addEventListener(id.endsWith("Search")?"input":"change",()=>{
    libraryRequest++;clearTimeout(libraryQueryTimer);libraryQueryTimer=setTimeout(()=>loadRecipeLibrary(),250);
  });
  document.querySelector("#recipeLibraryMore").addEventListener("click",event=>{
    const retry=event.target.textContent==="Retry";event.target.textContent="More recipes";loadRecipeLibrary(!retry);
  });
  document.querySelector("#recipeLibraryResults").addEventListener("click",event=>{
    const button=event.target.closest("[data-library-recipe]");if(button)showLibraryRecipe(button.dataset.libraryRecipe);
  });
  document.body.insertAdjacentHTML("beforeend",`<dialog id="sourceRecipeDialog" class="recipe-dialog source-recipe-dialog" aria-labelledby="sourceRecipeTitle"><header><h2 id="sourceRecipeTitle"></h2><button type="button" class="quiet-action" id="sourceRecipeClose" aria-label="Close recipe">×</button></header><div id="sourceRecipeContent"></div><footer><label>Menu section<select id="sourceRecipeSection">${menuSections.map(v=>`<option>${v}</option>`).join("")}</select></label><button type="button" id="sourceRecipeAdd" class="primary-action">Add to menu</button></footer></dialog>`);
  document.querySelector("#sourceRecipeClose").addEventListener("click",()=>document.querySelector("#sourceRecipeDialog").close());
  document.querySelector("#sourceRecipeAdd").addEventListener("click",()=>{
    const dialog=document.querySelector("#sourceRecipeDialog"), row=libraryRecipes.get(dialog.dataset.recipeId);
    if(!row || savedMenu.length>=100 || savedMenu.some(v=>v.id===row.id))return;
    const plan=currentPlan();
    plan.menu_details[row.id]={recipe_source:{id:row.id,url:row.source_url}};
    if(!savePlan(plan))return;
    savedMenu.push({id:row.id,name:row.name.slice(0,80),section:document.querySelector("#sourceRecipeSection").value,price:"",cost:"",note:"",custom:true});
    savedMenuFilter="all";persistMenu();dialog.close();renderMenu();
    document.querySelector(`#menuSaved [data-menu-id="${CSS.escape(row.id)}"]`)?.scrollIntoView({block:"center",behavior:"smooth"});
  });
}
