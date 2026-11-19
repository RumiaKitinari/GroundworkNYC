/* Optional runtime assets and keyboard behavior share the existing visual UI. */
let chartLibraryPromise = null;
function ensureCharts() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (!chartLibraryPromise) {
    chartLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = window.GROUNDWORK_CHART_URL;
      script.onload = () => window.Chart ? resolve(window.Chart) : reject(new Error("Charts unavailable. Please retry."));
      script.onerror = () => {script.remove(); reject(new Error("Charts unavailable. Please retry."));};
      document.head.append(script);
    }).catch(error => {chartLibraryPromise = null; throw error;});
  }
  return chartLibraryPromise;
}

function initializeModalFocus() {
  const dialogs = [...document.querySelectorAll("#welcomeOverlay, #briefOverlay")];
  const frame = document.querySelector(".app-frame");
  const focusable = dialog => [...dialog.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
    .filter(element => !element.disabled && element.tabIndex >= 0 && !element.closest('[hidden], [inert]') && element.getClientRects().length);
  let active = null;
  let returnFocus = null;
  function sync() {
    const next = dialogs.find(dialog => dialog.classList.contains("is-open")) || null;
    const previous = active;
    const focused = document.activeElement;
    active = next;
    for (const dialog of dialogs) {
      dialog.inert = dialog !== next;
      dialog.setAttribute("aria-hidden", String(dialog !== next));
    }
    frame.inert = Boolean(next);
    if (next === previous) return;
    if (next) {
      if (!previous) returnFocus = focused;
      if (!next.contains(document.activeElement)) (focusable(next)[0] || next).focus({preventScroll:true});
    } else if (returnFocus?.isConnected && returnFocus !== document.body && !returnFocus.closest('[inert]')) {
      returnFocus.focus({preventScroll:true});
      returnFocus = null;
    }
  }
  for (const dialog of dialogs) {
    dialog.tabIndex = -1;
    new MutationObserver(sync).observe(dialog, {attributes:true, attributeFilter:["class"]});
  }
  document.addEventListener("keydown", event => {
    if (!active || event.key !== "Tab" || document.querySelector("dialog[open]")) return;
    const nodes = focusable(active);
    if (!nodes.length) {event.preventDefault(); active.focus(); return;}
    const index = nodes.indexOf(document.activeElement);
    if (event.shiftKey && index <= 0) {event.preventDefault(); nodes.at(-1).focus();}
    else if (!event.shiftKey && (index === -1 || index === nodes.length - 1)) {event.preventDefault(); nodes[0].focus();}
  });
  document.addEventListener("focusin", event => {
    if (active && !active.contains(event.target) && !event.target.closest("dialog[open]")) {
      (focusable(active)[0] || active).focus({preventScroll:true});
    }
  });
  sync();
}
document.addEventListener("DOMContentLoaded", initializeModalFocus);
