"""Independently rescore the saved 6-pair multi-condition benchmark. No dependencies or model calls."""
import json
import math
import statistics
from pathlib import Path

BASE = Path(__file__).parent
DATA = BASE / "results-multicondition"
PLACES = json.loads((BASE / "results" / "places.json").read_text(encoding="utf-8"))
COORDS = {
    1: (33.4018000, 126.6876000),
    2: (33.3931462, 126.7231699),
    3: (33.3939082, 126.7340978),
    4: (33.2913229, 126.6165367),
    5: (33.2776990, 126.5259810),
    6: (33.2620597, 126.4945908),
    7: (33.2470000, 126.2430000),
    8: (33.2203935, 126.2493174),
    9: (33.3043497, 126.2997940),
}


def haversine(a, b):
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(min(1.0, h)))


def is_indoor(pid):
    return PLACES[str(pid)]["category"] in ("CAFE", "RESTAURANT")


def matches(rule, days):
    kind = rule["type"]
    day = rule["day"]
    scoped = [days[day]] if day else list(days.values())
    ids = [p for group in scoped for p in group]
    p, q = rule["placeId"], rule["otherPlaceId"]
    if kind == "FREE_DAY":
        return not ids
    if kind == "BEFORE":
        return p in ids and q in ids and ids.index(p) < ids.index(q)
    if kind == "INCLUDE":
        return p in ids
    if kind == "EXCLUDE":
        return p not in ids
    if kind in ("FIRST", "LAST"):
        return bool(ids) and ids[0 if kind == "FIRST" else -1] == p
    if kind == "PREFER_INDOOR":
        if day:
            return bool(ids) and sum(is_indoor(i) for i in ids) > sum(not is_indoor(i) for i in ids)
        non_empty = [g for g in scoped if g]
        return bool(non_empty) and all(sum(is_indoor(i) for i in g) > sum(not is_indoor(i) for i in g) for g in non_empty)
    if kind == "PREFER_OUTDOOR":
        if day:
            return bool(ids) and sum(not is_indoor(i) for i in ids) > sum(is_indoor(i) for i in ids)
        non_empty = [g for g in scoped if g]
        return bool(non_empty) and all(sum(not is_indoor(i) for i in g) > sum(is_indoor(i) for i in g) for g in non_empty)
    assert kind in ("MIN_VISITS", "MAX_VISITS", "MIN_CATEGORY", "MAX_CATEGORY")
    for group in scoped:
        count = sum(1 for i in group if not rule["category"] or PLACES[str(i)]["category"] == rule["category"])
        if kind.startswith("MIN") and count < rule["count"] or kind.startswith("MAX") and count > rule["count"]:
            return False
    return True


def rescore(scenario, row):
    assert row["model"] == "gpt-6-luna" and row["id"] == scenario["id"]
    assert row["possible"] == len(scenario["expected"])
    assert row["output"] is not None and row["error"] is None
    days = {1: [], 2: [], 3: []}
    seen = set()
    for visit in row["output"]["visits"]:
        group = days[visit["dayNumber"]]
        pid = visit["placeId"]
        assert str(pid) in PLACES and pid not in seen and visit["visitOrder"] == len(group) + 1
        group.append(pid)
        seen.add(pid)
    assert seen
    missed = [i for i, r in enumerate(scenario["expected"]) if not matches(r, days)]
    assert missed == row["violations"] and row["matched"] == row["possible"] - len(missed)
    dist = round(sum(
        haversine(COORDS[g[i]], COORDS[g[i + 1]])
        for g in days.values() for i in range(len(g) - 1)
    ), 2)
    assert abs(dist - row["totalDistanceKm"]) <= 0.02, (dist, row["totalDistanceKm"])
    return dist


if __name__ == "__main__":
    scenarios = json.loads((DATA / "scenarios.json").read_text(encoding="utf-8"))
    assert len(scenarios) == 6
    weather_ids = {"weather-rain-indoor-mix", "rainy-final-day-vibe", "rainy-start-rest-end"}
    for mode in ("before", "after"):
        rows = [json.loads((DATA / f"{s['id']}-{mode}.json").read_text(encoding="utf-8")) for s in scenarios]
        dists = []
        weather_dists = []
        for s, row in zip(scenarios, rows):
            dist = rescore(s, row)
            dists.append(dist)
            if s["id"] in weather_ids:
                weather_dists.append(dist)
            print(f"{mode:6s} {s['id']:26s} {row['matched']}/{row['possible']} dist={dist:6.2f}km {row['elapsedMs']}ms")
        perfect = sum(r["matched"] == r["possible"] for r in rows)
        print(f"TOTAL {mode:6s}: perfect={perfect}/6 matched={sum(r['matched'] for r in rows)}/{sum(r['possible'] for r in rows)} "
              f"dist_sum={sum(dists):.2f}km avg_dist={statistics.mean(dists):.2f}km "
              f"weather3_dist={sum(weather_dists):.2f}km avg_ms={statistics.mean(r['elapsedMs'] for r in rows):.1f}")
