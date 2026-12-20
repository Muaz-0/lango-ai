"""Trends across saved calls. All of it is counted from stored scores: no model call, and every figure carries the
number of calls behind it."""
from __future__ import annotations

from .rubrics import criteria

LOW, HIGH = 2, 4


def caveat(n_calls: int, who: str = "this employee") -> str:
    if n_calls <= 1:
        return f"Only one call is on record for {who}, so no trend can be drawn yet."
    if n_calls < 5:
        return (f"Based on only {n_calls} calls. Treat these as early signals to check on the next calls, not as a "
                f"reliable pattern.")
    return f"Based on {n_calls} calls."


def employee_trend(calls: list[dict], dept: str) -> dict:
    """calls: one employee's calls in one department, oldest first."""
    n = len(calls)
    latest, earlier = calls[-1], calls[:-1]
    rows, recurring, new_low, improved, declined, steady = [], [], [], [], [], []
    for c in criteria(dept):
        series = [(call["id"], call["analysis"]["rubric"][c.key]["score"]) for call in calls]
        scored = [(cid, s) for cid, s in series if s is not None]
        low_in = [cid for cid, s in scored if s <= LOW]
        high_in = [cid for cid, s in scored if s >= HIGH]
        now = series[-1][1]
        prev_scored = [s for _, s in series[:-1] if s is not None]
        row = {"key": c.key, "label": c.label, "series": series, "scored": len(scored), "low_in": low_in,
               "high_in": high_in, "avg": round(sum(s for _, s in scored) / len(scored), 1) if scored else None,
               "now": now, "before": prev_scored[-1] if prev_scored else None}
        rows.append(row)
        if not earlier or now is None:
            continue
        low_before = [cid for cid, s in series[:-1] if s is not None and s <= LOW]
        if now <= LOW and low_before:
            recurring.append(row)
        elif now <= LOW:
            new_low.append(row)
        # Movement is reported even when the score is still low, so a step from 1 to 2 is not hidden.
        if prev_scored and now >= prev_scored[-1] + 1:
            improved.append(row)
        if prev_scored and now <= prev_scored[-1] - 1:
            declined.append(row)
        if now >= HIGH and any(s >= HIGH for s in prev_scored):
            steady.append(row)
    avgs = [call["analysis"]["avg"] for call in calls]
    return {"n": n, "rows": rows, "recurring": recurring, "new_low": new_low, "improved": improved,
            "declined": declined, "steady": steady, "call_avgs": [(c["id"], c["analysis"]["avg"]) for c in calls],
            "caveat": caveat(n), "latest": latest["id"], "avg": _mean([a for a in avgs if a is not None])}


def _mean(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 1) if values else None


def team_overview(calls: list[dict], practices: list[dict]) -> dict:
    """Everything the manager view shows, grouped by department."""
    out = {"n_calls": len(calls), "departments": {}}
    for dept in ("sales", "service"):
        d_calls = [c for c in calls if c["department"] == dept]
        if not d_calls:
            continue
        employees: dict[str, list[dict]] = {}
        for c in d_calls:
            employees.setdefault(c["employee_key"], []).append(c)
        crit_rows, strong = [], []
        for c in criteria(dept):
            scored = [(call, call["analysis"]["rubric"][c.key]) for call in d_calls
                      if call["analysis"]["rubric"][c.key]["score"] is not None]
            low = [call for call, r in scored if r["score"] <= LOW]
            crit_rows.append({
                "key": c.key, "label": c.label, "drill": c.drill, "scored": len(scored),
                "top3": sum(1 for call in d_calls if any(t["criterion"] == c.key for t in call["analysis"]["top3"])),
                "avg": _mean([r["score"] for _, r in scored]), "low": len(low),
                "low_employees": sorted({call["employee"] for call in low}),
                "low_example": next(({"ev": call["analysis"]["rubric"][c.key]["ev"], "call": call["id"],
                                      "employee": call["employee"]}
                                     for call in low if call["analysis"]["rubric"][c.key]["ev"]), None)})
            for call, r in scored:
                if r["score"] >= HIGH and r["ev"]:
                    strong.append({"employee": call["employee"], "call": call["id"], "label": c.label,
                                   "score": r["score"], "ev": r["ev"]})
        best = None
        if not strong:
            cands = [(r["score"], call, c) for c in criteria(dept) for call in d_calls
                     for r in [call["analysis"]["rubric"][c.key]] if r["score"] is not None and r["ev"]]
            if cands:
                s, call, c = max(cands, key=lambda x: x[0])
                best = None if s < 3 else {"employee": call["employee"], "call": call["id"], "label": c.label, "score": s,
                        "ev": call["analysis"]["rubric"][c.key]["ev"]}
        emp_rows = []
        for key, e_calls in employees.items():
            tr = employee_trend(e_calls, dept)
            lows = sorted([r for r in tr["rows"] if r["low_in"]], key=lambda r: (-len(r["low_in"]), r["avg"] or 9))
            highs = [r for r in tr["rows"] if r["high_in"]]
            e_pr = [p for p in practices if p["employee_key"] == key and p["department"] == dept
                    and p["status"] == "evaluated"]
            emp_rows.append({"name": e_calls[-1]["employee"], "key": key, "calls": len(e_calls), "avg": tr["avg"],
                             "lows": lows[:3], "highs": highs[:2], "recurring": tr["recurring"],
                             "practices": e_pr, "caveat": tr["caveat"]})
        # Most calls low first; ties go to what the call analyses themselves named as a top-3 priority.
        priorities = sorted([r for r in crit_rows if r["low"]],
                            key=lambda r: (-r["low"], -r["top3"], r["avg"] or 9))[:3]
        out["departments"][dept] = {"calls": len(d_calls), "employees": emp_rows, "criteria": crit_rows,
                                    "strong": strong[:5], "best": best, "priorities": priorities}
    return out
