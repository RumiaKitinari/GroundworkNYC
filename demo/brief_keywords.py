"""Deterministic briefing phrases shared by preview and server-side resolution.

Only existing structured concept fields affect assessment. Other recognized
preferences remain context; they are not invented model inputs or hard filters.
"""
import re
import unicodedata

BOROUGHS = ("Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island")
RULES = {
    "profile": {
        "fine_dining": ("fine dining", "tasting menu", "omakase", "prix fixe"),
        "fast_casual": ("fast casual", "build your own", "grab and go"),
        "counter_service": ("counter service", "food truck", "food cart", "quick service"),
        "takeout_delivery": ("delivery only", "takeout only", "take away only", "ghost kitchen", "cloud kitchen"),
        "coffee": ("cafe", "coffee shop", "coffeehouse", "coffee house", "espresso bar", "tea shop", "boba shop"),
        "bakery": ("bakery", "pastry shop", "patisserie", "dessert shop"),
        "bar": ("gastropub", "cocktail bar", "wine bar", "sports bar", "beer garden", "taproom", "with a bar", "with bar"),
        "restaurant": ("sit down", "full service", "bistro", "restaurant"),
    },
    "service_style": {
        "fine_dining": ("fine dining", "tasting menu", "omakase", "prix fixe"),
        "quick_service": ("quick service", "counter service", "fast casual", "grab and go", "food truck", "takeout only", "delivery only"),
        "casual": ("casual dining", "sit down", "full service", "bistro"),
    },
    "audience": {
        "workers": ("office workers", "nearby workers", "office lunch", "business lunch", "office crowd", "commuters", "workforce"),
        "residents": ("local residents", "neighborhood residents", "neighbourhood residents", "families", "family friendly", "family dining", "local community"),
        "destination": ("destination diners", "destination dining", "tourists", "visitors", "special occasion", "special occasions"),
    },
    "daypart": {
        "all_day": ("all day", "24 hour", "24 hours", "around the clock"),
        "morning": ("breakfast", "morning", "early risers"),
        "lunch": ("lunch", "lunchtime", "midday"),
        "evening": ("dinner", "evening", "late night", "nightlife", "after work"),
    },
    "dietary": {
        "vegan": ("vegan", "plant based", "plantbased"),
        "vegetarian": ("vegetarian", "meat free", "meatless"),
        "halal": ("halal",), "kosher": ("kosher",),
        "gluten_free": ("gluten free", "celiac friendly", "coeliac friendly"),
    },
}
EXTRA_CUISINES = {
    "coffee_tea": ("espresso", "boba", "bubble tea", "coffeehouse"),
    "pizza": ("pizzeria", "pizzas"), "burgers": ("burger", "hamburger", "hamburgers"),
    "bakery_pastries": ("patisserie", "pastries"), "sandwiches_deli": ("sandwiches", "delicatessen"),
    "japanese": ("sushi", "izakaya", "omakase"), "vietnamese": ("pho", "banh mi"),
    "mexican": ("tacos", "taqueria"), "ethiopian": ("eritrean",),
    "southern_soul": ("soul food",), "barbecue": ("bbq", "barbeque"),
    "breakfast_brunch": ("brunch",),
}
PREFERENCES = {
    "Outdoor seating": ("outdoor seating", "sidewalk seating", "patio", "rooftop", "terrace"),
    "Step-free access": ("wheelchair accessible", "step free", "accessible entrance"),
    "Ground floor": ("ground floor", "street level"),
    "Existing kitchen / ventilation": ("existing kitchen", "commercial kitchen", "ventilation", "extraction hood", "vented kitchen"),
    "Near transit": ("near transit", "near subway", "near the subway", "subway access", "near a subway", "near train"),
    "Parking": ("parking",), "Alcohol service": ("liquor license", "liquor licence", "cocktails", "wine", "beer"),
    "Live music": ("live music",), "Takeout / delivery": ("takeout", "take away", "pickup", "delivery"),
    "Local / seasonal ingredients": ("seasonal", "locally sourced", "farm to table", "local ingredients"),
    "Dietary options": ("vegan options", "vegetarian options", "halal options", "kosher options", "gluten free options"),
}
CONCEPT_CATEGORIES = {"pizza", "burgers", "barbecue", "steakhouse", "seafood", "sandwiches", "sandwiches_deli",
                      "bakery", "bakery_pastries", "coffee_tea", "desserts", "desserts_ice_cream", "salads",
                      "salads_bowls", "breakfast_brunch", "noodles", "diner", "health_focused", "vegetarian_vegan"}


def normalize(text):
    value = unicodedata.normalize("NFKD", str(text))
    value = "".join(c for c in value if not unicodedata.combining(c)).lower()
    return re.sub(r"[-_/]+", " ", value)


def positive_matches(text, phrases):
    matches = []
    for phrase in phrases:
        for match in re.finditer(r"(?<!\w)" + re.escape(normalize(phrase)) + r"(?!\w)", text):
            clause = re.split(r"[.!?;,]|\b(?:but|however|instead)\b", text[:match.start()])[-1]
            clause = re.sub(r"\bnot (?:only|just)\b", "", clause)
            if re.search(r"\b(?:no|not|without|avoid|excluding|exclude)\b(?:\s+\w+){0,4}\s*$", clause):
                continue
            matches.append((phrase, match.start(), match.end()))
    return matches


def analyze(text, cuisines, aliases):
    text = normalize(text)
    recognized, candidates, ambiguous = [], {}, {}
    for field, values in RULES.items():
        hits = []
        for value, phrases in values.items():
            for phrase, start, end in positive_matches(text, phrases):
                if field == "dietary" and re.match(r"\s+(?:options|choices)\b", text[end:]):
                    continue
                hits.append((value, phrase))
                recognized.append({"field": field, "value": value, "phrase": phrase})
        values_found = list(dict.fromkeys(value for value, _ in hits))
        if field == "profile":
            # Specific formats beat the generic word 'restaurant'.
            specific = [value for value in values_found if value != "restaurant"]
            values_found = specific or values_found
        if field == "daypart" and ("all_day" in values_found or len(values_found) > 1):
            candidates[field] = "all_day"
        elif len(values_found) == 1:
            candidates[field] = values_found[0]
        elif len(values_found) > 1:
            ambiguous[field] = values_found
    cuisine_hits = []
    for value in cuisines:
        if value in {"any", "custom", "vegan", "vegetarian"}:
            continue
        phrases = (value.replace("_", " "), *aliases.get(value, ()), *EXTRA_CUISINES.get(value, ()))
        for phrase, start, end in positive_matches(text, phrases):
            if value == "vegetarian_vegan" and re.match(r"\s+options\b", text[end:]):
                continue
            cuisine_hits.append((0 if value == "vegetarian_vegan" else 1, len(phrase), value, phrase))
    if cuisine_hits:
        winner = max(cuisine_hits)
        candidates["cuisine"] = winner[2]
        for _, _, value, phrase in cuisine_hits:
            recognized.append({"field": "cuisine", "value": value, "phrase": phrase})
        specific = sorted({value for priority, _, value, _ in cuisine_hits if priority})
        geographic = [value for value in specific if value not in CONCEPT_CATEGORIES]
        # Breakfast, coffee, BBQ or a dietary option may describe a Korean
        # restaurant without introducing a second cuisine identity.
        if geographic:
            specific = geographic
            if len(geographic) == 1:
                candidates["cuisine"] = geographic[0]
        if len(specific) > 1:
            ambiguous["cuisine"] = specific
            # Do not guess which of several named cuisines is primary.
            candidates["cuisine"] = "fusion" if "fusion" in text else "any"
    boroughs = []
    for borough in BOROUGHS:
        for phrase, start, end in positive_matches(text, (borough, "the Bronx") if borough == "Bronx" else (borough,)):
            if re.match(r"\s+style\b", text[end:]):
                continue
            if borough not in boroughs:
                boroughs.append(borough)
                recognized.append({"field": "borough", "value": borough, "phrase": phrase})
    if len(boroughs) == 1:
        candidates["borough"] = boroughs[0]
    elif len(boroughs) > 1:
        ambiguous["borough"] = boroughs
    preferences = [label for label, phrases in PREFERENCES.items() if positive_matches(text, phrases)]
    return {"inferred": candidates, "recognized_keywords": recognized,
            "context_preferences": preferences, "ambiguities": ambiguous}
