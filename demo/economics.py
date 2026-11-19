"""Deterministic operating scenarios; demand is assumed, never inferred."""
from math import ceil, isfinite, sqrt

OPTIONAL_DEFAULTS = dict(seats=0, service_hours=8, dining_minutes=75, occupancy_pct=80,
                        party_size=2, dine_in_pct=100, delivery_pct=0, commission_pct=0,
                        packaging=0, other_variable=0, card_pct=0, card_fixed=0,
                        labor_hours=0, hourly_wage=0, payroll_pct=0, utilities=0,
                        insurance=0, startup_cost=0, cash_available=0)
OPTIONAL_LIMITS = dict(seats=(0, 1000), service_hours=(.5, 24), dining_minutes=(10, 360),
                       occupancy_pct=(1, 100), party_size=(1, 30), dine_in_pct=(0, 100),
                       delivery_pct=(0, 100), commission_pct=(0, 60), packaging=(0, 100),
                       other_variable=(0, 1000), card_pct=(0, 20), card_fixed=(0, 20),
                       labor_hours=(0, 1000), hourly_wage=(0, 500), payroll_pct=(0, 100),
                       utilities=(0, 1000000), insurance=(0, 1000000),
                       startup_cost=(0, 100000000), cash_available=(0, 100000000))


def scenario(args, _analysis=True):
    limits = {"monthly_rent": (0, 1000000), "monthly_fixed": (0, 2000000),
              "operating_days": (1, 31), "price": (1, 1000), "unit_cost": (0, 1000),
              "daily_covers": (1, 5000), "capacity": (1, 5000),
              "elasticity": (.1, 10), "congestion_cost": (0, 1000), "profit_target": (0, 100000)}
    limits = {**limits, **OPTIONAL_LIMITS}
    values = {}
    for name, (low, high) in limits.items():
        raw = args.get(name, OPTIONAL_DEFAULTS.get(name))
        try:
            if isinstance(raw, bool):
                raise ValueError
            value = float(raw)
        except (TypeError, ValueError):
            raise ValueError(f"Enter a valid {name.replace('_', ' ')}.") from None
        if not isfinite(value) or not low <= value <= high:
            raise ValueError(f"{name.replace('_', ' ').title()} must be between {low} and {high}.")
        values[name] = value
    v = values
    for name in ("operating_days", "capacity", "daily_covers", "seats"):
        if v[name] != int(v[name]):
            raise ValueError(f"{name.replace('_', ' ').title()} must be a whole number.")
    if v["dine_in_pct"] + v["delivery_pct"] > 100:
        raise ValueError("Dine-in and delivery shares cannot exceed 100%; the remainder is pickup.")
    p, q0, capacity = v["price"], v["daily_covers"], v["capacity"]
    dining_capacity = None
    if v["seats"] > 0:
        dining_capacity = int(v["seats"] * v["service_hours"] * 60 / v["dining_minutes"] * v["occupancy_pct"] / 100)
        if v["dine_in_pct"] > 0:
            capacity = min(capacity, int(dining_capacity / (v["dine_in_pct"] / 100)))
    if capacity < 1 or q0 > capacity:
        raise ValueError(f"Expected daily guests exceed feasible capacity ({capacity}); review seats, dining share, hours or daily volume.")
    labor = v["labor_hours"] * v["hourly_wage"] * (1 + v["payroll_pct"] / 100)
    fixed = (v["monthly_rent"] + v["monthly_fixed"] + v["utilities"] + v["insurance"]) / v["operating_days"] + labor
    rate = (v["card_pct"] + v["commission_pct"] * v["delivery_pct"] / 100) / 100
    unit = v["unit_cost"] + v["other_variable"] + v["packaging"] * (1 - v["dine_in_pct"] / 100) + v["card_fixed"] / v["party_size"]
    curvature = v["congestion_cost"] / (2 * capacity)
    intercept = p * (1 + 1 / v["elasticity"])
    slope = p / (v["elasticity"] * q0)

    def cost(q, spend=p):
        return fixed + (unit + rate * spend) * q + curvature * q * q

    def target_volume(target):
        margin = p * (1 - rate) - unit
        if margin <= 0:
            return None
        if curvature == 0:
            root = (fixed + target) / margin
        else:
            discriminant = margin * margin - 4 * curvature * (fixed + target)
            if discriminant < 0:
                return None
            root = 2 * (fixed + target) / (margin + sqrt(discriminant))
        covers = max(0, ceil(root - 1e-10))
        if covers > capacity or p * covers - cost(covers) < target - 1e-7:
            return None
        return covers

    # Concave revenue and convex costs give a bounded global scenario optimum.
    q_star = max(0, min(capacity, ((1 - rate) * intercept - unit) / (2 * ((1 - rate) * slope + curvature))))
    p_star = max(0, intercept - slope * q_star)
    current_profit = p * q0 - cost(q0)
    curves = []
    for index in range(101):
        q = capacity * index / 100
        price = max(0, intercept - slope * q)
        curves.append({"covers": round(q, 4), "revenue": round(p * q, 2),
                       "total_cost": round(cost(q), 2), "profit": round(p * q - cost(q), 2),
                       "demand_price": round(price, 2), "marginal_revenue": round(intercept - 2 * slope * q, 2),
                       "marginal_cost": round(unit + rate * (intercept - 2 * slope * q) + 2 * curvature * q, 2)})
    price_curve = []
    for index in range(101):
        price = intercept * index / 100
        covers = max(0, min(capacity, (intercept - price) / slope))
        price_curve.append({"price": round(price, 4), "covers": round(covers, 4),
                            "profit": round(price * covers - cost(covers, price), 2)})
    monthly_profit = current_profit * v["operating_days"]
    cash_remaining = v["cash_available"] - v["startup_cost"]
    result = {"inputs": values, "assessment_type": "User-Assumed Operating Scenario",
            "demand_estimated_from_data": False, "fixed_cost_per_day": round(fixed, 2),
            "current_daily_profit": round(current_profit, 2), "current_daily_sales": round(p * q0, 2),
            "break_even_covers": target_volume(0), "target_profit_covers": target_volume(v["profit_target"]),
            "capacity_utilization": round(q0 / capacity, 4),
            "feasible_capacity": capacity, "dining_capacity": dining_capacity,
            "estimated_parties_per_day": round(q0 / v["party_size"], 1),
            "monthly_profit": round(monthly_profit, 2), "daily_labor": round(labor, 2),
            "variable_cost_per_guest": round(unit + rate * p, 4),
            "cash_after_startup": round(cash_remaining, 2),
            "startup_shortfall": round(max(0, -cash_remaining), 2),
            "runway_months": round(max(0, cash_remaining) / -monthly_profit, 1) if monthly_profit < 0 else None,
            "cost_breakdown": {"Rent": v["monthly_rent"]/v["operating_days"],
                               "Other fixed": v["monthly_fixed"]/v["operating_days"],
                               "Utilities and insurance": (v["utilities"]+v["insurance"])/v["operating_days"],
                               "Scheduled labor": labor, "Ingredients / base variable": v["unit_cost"]*q0,
                               "Other variable": v["other_variable"]*q0,
                               "Packaging": v["packaging"]*(1-v["dine_in_pct"]/100)*q0,
                               "Payment and delivery fees": (rate*p+v["card_fixed"]/v["party_size"])*q0,
                               "Capacity premium": curvature*q0*q0},
            "modeled_optimum": {"covers": round(q_star, 2), "price": round(p_star, 2),
                                "daily_profit": round(p_star * q_star - cost(q_star, p_star), 2),
                                "capacity_binding": q_star >= capacity - 1e-8},
            "volume_curve": curves, "price_curve": price_curve,
            "assumptions": ["Linear demand anchored to entered price and daily covers; elasticity is a user assumption.",
                            "Variable cost is per cover; congestion adds a convex cost at higher volume.",
                            "Rent and fixed costs continue at zero covers; profit excludes unentered costs and financing.",
                            "Seats, service hours, dining duration and assumed seat utilization bound dine-in volume; the manual cap represents total kitchen/service capacity.",
                            "Average party size estimates checks, not exact table allocation; all sales are assumed subject to the entered payment fees. Packaging applies to pickup and delivery.",
                            "Scheduled labor is a daily fixed cost. Other fixed costs must exclude separately entered labor, utilities and insurance. Guest spending excludes tax and tips.",
                            "Cash runway is a steady monthly operating-loss estimate after startup spending; taxes, loan payments and working-capital timing are excluded.",
                            "The mathematical optimum is conditional on these assumptions, not a sales or profit forecast."]}
    if _analysis:
        cases = []
        for name, volume, ingredient in (("Conservative", .8, 1.1), ("Expected", 1, 1), ("Optimistic", 1.2, .9)):
            inputs = {**values, "daily_covers": max(1, min(capacity, round(q0 * volume))), "unit_cost": min(1000, v["unit_cost"]*ingredient)}
            run = scenario(inputs, _analysis=False)
            cases.append({"name": name, "covers": inputs["daily_covers"], "unit_cost": inputs["unit_cost"], "monthly_profit": run["monthly_profit"]})
        result["operating_cases"] = cases
        tests = [("Rent +10%", "monthly_rent", min(1000000, v["monthly_rent"]*1.1)),
                 ("Ingredient / base cost +10%", "unit_cost", min(1000, v["unit_cost"]*1.1)),
                 ("Wages +10%", "hourly_wage", min(500, v["hourly_wage"]*1.1)),
                 ("Guests -20%", "daily_covers", max(1, round(q0*.8)))]
        result["sensitivity"] = sorted([{"name": name, "monthly_change": round(scenario({**values, field: value}, _analysis=False)["monthly_profit"]-monthly_profit, 2)} for name,field,value in tests], key=lambda row: abs(row["monthly_change"]), reverse=True)
    return result
