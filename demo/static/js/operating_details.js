function renderOperatingDetails(result) {
  const v=result.inputs;
  const runway=v.cash_available===0 && v.startup_cost===0 ? "No cash reserve entered" : result.startup_shortfall>0 ? `${money(result.startup_shortfall)} startup shortfall` : result.runway_months==null ? "No operating cash burn" : `${result.runway_months} months at this loss`;
  const total=Object.values(result.cost_breakdown).reduce((sum,value)=>sum+value,0);
  const expanded=document.querySelector("#operatingOutlook")?.open || false;
  return `<section class="operating-detail-section" aria-labelledby="operatingOutlookHeading">
    <details id="operatingOutlook" ${expanded?"open":""}><summary id="operatingOutlookHeading">Costs, capacity & scenarios</summary>
    <div class="economics-kpis"><div><span>Scenario profit / month</span><strong>${money(result.monthly_profit)}</strong></div><div><span>Feasible guests / day</span><strong>${result.feasible_capacity}</strong></div><div><span>Estimated checks / day</span><strong>${result.estimated_parties_per_day}</strong></div><div><span>Cash reserve</span><strong>${escapeHtml(runway)}</strong></div></div>
    <p class="muted">${result.dining_capacity==null ? "Manual kitchen/service capacity." : `${result.dining_capacity} dine-in guests / day at ${v.occupancy_pct}% assumed seat utilization.`} ${v.dine_in_pct}% dine-in · ${v.delivery_pct}% delivery · ${Math.round((100-v.dine_in_pct-v.delivery_pct)*100)/100}% pickup. Average check size: ${v.party_size} guests.</p>
    <h4>Conservative, expected & optimistic</h4>
    <div class="comparison-scroll"><table class="comparison-table"><thead><tr><th>Scenario</th><th>Guests / day</th><th>Base cost / guest</th><th>Profit / month</th></tr></thead><tbody>${result.operating_cases.map(row=>`<tr><th scope="row">${escapeHtml(row.name)}</th><td>${row.covers}</td><td>${money(row.unit_cost)}</td><td>${money(row.monthly_profit)}</td></tr>`).join("")}</tbody></table></div>
    <p class="muted">Conservative: 20% fewer guests and 10% higher base costs. Optimistic: 20% more guests and 10% lower base costs, capped by capacity. Spending, staffing and other inputs stay fixed; these are scenarios, not confidence intervals.</p>
    <details><summary>Daily cost breakdown</summary><div class="operating-cost-list">${Object.entries(result.cost_breakdown).map(([name,value])=>`<div><span>${escapeHtml(name)}</span><meter min="0" max="${Math.max(1,total)}" value="${value}" aria-label="${escapeHtml(name)} daily cost"></meter><strong>${money(value)}</strong></div>`).join("")}<div class="operating-cost-total"><span>Total daily costs</span><span></span><strong>${money(total)}</strong></div></div></details>
    <details><summary>Which assumptions affect profit most?</summary><div class="comparison-scroll"><table class="comparison-table"><thead><tr><th>Change tested separately</th><th>Monthly profit change</th></tr></thead><tbody>${result.sensitivity.map(row=>`<tr><th scope="row">${escapeHtml(row.name)}</th><td>${row.monthly_change>0?"+":""}${money(row.monthly_change)}</td></tr>`).join("")}</tbody></table></div></details>
    </details></section>`;
}
