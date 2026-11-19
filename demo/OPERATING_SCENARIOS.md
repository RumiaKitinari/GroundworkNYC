# Local Operating Planner

Economics remains a deterministic what-if planner, separate from survival and
Huff location ranking. No price elasticity, seat utilization, staffing or sales
assumptions are learned from restaurant outcomes.
The original main charts and edit/save workflow remain. Added cost, capacity
and scenario results are behind the expandable Costs, capacity & scenarios
section; additional inputs remain in optional groups.

## Inputs and Compatibility

The original ten scenario fields remain required. Additional fields default to
zero expenses, manual capacity, two guests per check and 100% dine-in. Existing
saved scenarios load without acquiring new expenses; loading an older scenario
resets additional fields rather than retaining the last scenario's staffing.
Zero expenses mean not itemized, not verified free. Other fixed costs exclude
separately entered rent, scheduled labor, utilities and insurance.

Menu baskets can contain fractional portions (for example, 0.25 of a shared
starter per guest). Applying a basket copies spending and, only when every
selected dish has a cost, ingredient costs. Other expense assumptions remain.
The basket represents an expected purchasing mix, not observed orders.

## Calculations

- Dine-in capacity = floor(seats * service hours * 60 / dining minutes *
  assumed seat utilization). Total feasible guests are bounded by both manual
  kitchen/service capacity and dine-in capacity divided by dine-in share.
  Zero seats keeps manual capacity. All-offsite scenarios bypass seating limits.
- Checks/day = guests/day divided by average guests/check. This is an aggregate
  approximation, not a table assignment or queuing model.
- Scheduled labor/day = total staff hours * average wage * (1 + payroll add-on).
  Scheduled labor remains fixed as scenario volume changes.
- Daily fixed cost = rent, other monthly fixed costs, utilities and insurance
  divided by operating days, plus scheduled daily labor.
- Other variable costs include per-guest costs, packaging for offsite guests,
  effective payment fees on all sales, a fixed fee per average check and delivery
  commissions on the delivery share. Remaining share after dine-in and delivery
  is pickup. The same spend and ingredient cost per guest apply across channels.
- Capacity cost = premium * guests squared / (2 * feasible daily capacity).
- Profit = spending * guests - all entered costs. Monthly profit multiplies
  daily profit by operating days. Spending excludes tax and tips.
- Cash reserve = available cash before startup minus startup spending. Runway
  divides nonnegative reserve by monthly operating loss when losses occur.
  A startup funding shortfall is shown separately. This excludes debt service,
  taxes, depreciation and working-capital timing, so is not a full cash forecast.

Demand remains linear, anchored to entered spending and guest volume, with a
user-assumed elasticity. Percentage fees vary with spending in price scenarios
and the conditional optimum; fixed-volume revenue/profit charts hold spending
constant. Marginal cost in the demand chart differentiates costs along that
assumed demand curve. The two graph families answer different questions.

Conservative scenarios reduce guests by 20% and raise base costs by 10%;
optimistic scenarios increase guests by 20%, capped at feasible capacity, and
reduce base costs by 10%. Other assumptions stay fixed. These are neither
probability bounds nor confidence intervals. One-at-a-time sensitivity checks
test rent, base costs and wages at +10%, and guests at -20%.

## Checks

```sh
PYTHONPATH=demo .venv/bin/python -m pytest demo -q
node --test backend/tests/frontend_*.test.cjs
```

Focused tests cover itemized cost reconciliation, capacity/channel validation,
percentage-fee optima against a dense search, cash runway, older saved plans,
fractional basket quantities and missing ingredient costs. Browser QA also
checks saves/reloads, stale results, errors, charts and desktop/mobile layouts.
