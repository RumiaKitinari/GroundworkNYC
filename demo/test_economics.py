import math
import pytest
from economics import scenario


BASE = dict(monthly_rent=2600, monthly_fixed=0, operating_days=26, price=20,
            unit_cost=8, daily_covers=100, capacity=200, elasticity=2,
            congestion_cost=0, profit_target=500)


def test_break_even_profit_and_interior_mr_mc():
    result = scenario(BASE)
    assert result["current_daily_profit"] == 1100
    assert result["break_even_covers"] == 9
    assert result["target_profit_covers"] == 50
    assert result["modeled_optimum"] == dict(covers=110., price=19., daily_profit=1110., capacity_binding=False)
    assert not result["demand_estimated_from_data"]


def test_optimum_matches_dense_bounded_search_with_capacity_costs():
    for premium in (0, 8, 40):
        result = scenario({**BASE, "congestion_cost": premium})
        best = result["modeled_optimum"]
        brute = max((30-.1*q)*q - (100+8*q+premium*q*q/400)
                    for q in (index/100 for index in range(20001)))
        assert abs(best["daily_profit"]-brute) < .02
        assert best["daily_profit"] >= result["current_daily_profit"]-.01


def test_infeasible_break_even_and_zero_output_remain_losses():
    result = scenario({**BASE, "unit_cost": 40})
    assert result["break_even_covers"] is None
    assert result["modeled_optimum"]["covers"] == 0
    assert result["modeled_optimum"]["daily_profit"] == -100
    result = scenario({**BASE, "monthly_fixed": 1000000})
    assert result["break_even_covers"] is None
    assert result["target_profit_covers"] is None


@pytest.mark.parametrize("patch", [{"price":math.nan},{"capacity":0},{"daily_covers":201},
                                  {"elasticity":0},{"operating_days":26.5},{"price":True}])
def test_invalid_inputs_rejected(patch):
    with pytest.raises(ValueError):
        scenario({**BASE, **patch})


def test_endpoint_validates_and_returns_scenario_not_forecast():
    from app import app
    client = app.test_client()
    response = client.get("/api/economics/scenario", query_string=BASE)
    assert response.status_code == 200
    assert not response.json["demand_estimated_from_data"]
    assert client.get("/api/economics/scenario").status_code == 400


def test_itemized_costs_reconcile_and_fees_change_with_price():
    inputs = {**BASE, "labor_hours":20, "hourly_wage":20, "payroll_pct":10,
              "utilities":260, "insurance":260, "dine_in_pct":50, "delivery_pct":20,
              "commission_pct":25, "packaging":2, "other_variable":1, "card_pct":3,
              "card_fixed":.3, "party_size":3, "congestion_cost":5}
    result = scenario(inputs)
    assert result["daily_labor"] == 440
    assert result["fixed_cost_per_day"] == 560
    assert result["variable_cost_per_guest"] == 11.7
    assert abs(sum(result["cost_breakdown"].values()) - (2000-result["current_daily_profit"])) < .01
    brute = max(((30-.1*q)*.92-10.1)*q-560-.0125*q*q for q in (i/100 for i in range(20001)))
    assert abs(result["modeled_optimum"]["daily_profit"]-brute)<.02
    assert result["estimated_parties_per_day"] == 33.3


def test_seating_capacity_and_offsite_share():
    inputs = {**BASE, "seats":20, "service_hours":4, "dining_minutes":60,
              "occupancy_pct":50, "dine_in_pct":50, "daily_covers":60}
    result = scenario(inputs)
    assert result["dining_capacity"] == 40
    assert result["feasible_capacity"] == 80
    assert result["capacity_utilization"] == .75
    assert result["operating_cases"][-1]["covers"] <= 80
    with pytest.raises(ValueError):scenario({**inputs,"daily_covers":81})
    assert scenario({**inputs,"dine_in_pct":0})["feasible_capacity"] == 200


def test_cash_runway_and_sensitivity_are_scenarios():
    result = scenario({**BASE,"unit_cost":30,"cash_available":160000,"startup_cost":100000})
    assert result["monthly_profit"] == -28600
    assert result["cash_after_startup"] == 60000
    assert result["runway_months"] == 2.1
    assert result["operating_cases"][1]["monthly_profit"] == result["monthly_profit"]
    assert len(result["sensitivity"]) == 4
    short = scenario({**BASE,"cash_available":1000,"startup_cost":2000})
    assert short["startup_shortfall"] == 1000
    assert short["runway_months"] is None


@pytest.mark.parametrize("patch", [{"seats":-1},{"seats":3.5},{"party_size":0},
                                  {"dine_in_pct":80,"delivery_pct":30},{"card_pct":float('nan')},
                                  {"cash_available":True}])
def test_invalid_optional_inputs(patch):
    with pytest.raises(ValueError):scenario({**BASE,**patch})


def test_workspace_accepts_old_and_expanded_scenarios_and_shared_dishes():
    from workspace_schema import valid_plans
    assert valid_plans({"cafe":{"draft":BASE}})
    assert valid_plans({"cafe":{"draft":scenario(BASE)["inputs"],"basket":{"shared_starter":.25}}})
    assert not valid_plans({"cafe":{"basket":{"shared_starter":float('nan')}}})
