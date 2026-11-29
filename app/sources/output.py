"""Papers published per year (OpenAlex), and whether output has surged.

A sudden multiplication of output (e.g. tripling in two years) is a common sign
of a journal turning into a mass publisher, often through special issues, and it
typically comes before indexes re-evaluate or drop the journal. The counts come
with the OpenAlex record already fetched for the APC.
"""

from __future__ import annotations

from datetime import date

MIN_PAPERS = 100   # below this, swings say little


def growth(counts_by_year: list[dict] | None, today: date | None = None) -> dict | None:
    """Per-year counts for the last six complete years, and the change over the last two."""
    year_now = (today or date.today()).year
    counts = {int(c["year"]): int(c.get("works_count") or 0) for c in counts_by_year or [] if c.get("year")}
    full = sorted(y for y in counts if y < year_now)
    if not full:
        return None
    last = full[-1]
    base_year = last - 2
    base, n = counts.get(base_year), counts[last]
    ratio = round(n / base, 1) if base else None
    flag = None
    if ratio and n >= MIN_PAPERS:
        flag = "surge" if ratio >= 3 else "rapid" if ratio >= 2 else None
    years = [{"year": y, "papers": counts[y]} for y in full[-6:]]
    return {"years": years, "last_year": last, "last": n, "base_year": base_year, "base": base,
            "ratio": ratio, "flag": flag, "recent_total": sum(counts.get(y, 0) for y in range(last - 4, last + 1))}
