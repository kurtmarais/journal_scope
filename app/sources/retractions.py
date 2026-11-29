"""Retracted articles in the journal, from Crossref.

Crossref carries publishers' retraction notices and, since 2023, the Retraction
Watch database. Both name the retracted article, so retracted articles are
counted once each (a notice and the Retraction Watch entry for the same article
are one retraction). Expressions of concern are counted separately.
"""

from __future__ import annotations

import json
from datetime import date
from urllib.parse import urlencode

from ..fetch import FetchError
from . import ERROR, FOUND, SKIPPED, source_result

NAME = "Retractions (Crossref)"
API = "https://api.crossref.org/works"
ROWS = 1000
RECENT_YEARS = 5


def query_url(issn: str) -> str:
    return f"{API}?" + urlencode({"filter": f"issn:{issn},update-type:retraction,update-type:expression_of_concern",
                                  "rows": ROWS, "select": "DOI,update-to,issued"})


def public_url(issn: str) -> str:
    return f"https://search.crossref.org/search/works?q={issn}&from_ui=yes"


def summarise(message: dict, today: date | None = None) -> dict:
    """Counts from a Crossref works response (the 'message' part)."""
    year_now = (today or date.today()).year
    retracted: dict[str, int | None] = {}
    concerns: set[str] = set()
    for item in message.get("items") or []:
        for u in item.get("update-to") or []:
            doi = (u.get("DOI") or "").lower()
            if not doi:
                continue
            when = ((u.get("updated") or {}).get("date-parts") or [[None]])[0][0]
            if u.get("type") == "retraction":
                retracted[doi] = max(filter(None, [retracted.get(doi), when]), default=None)
            elif u.get("type") == "expression_of_concern":
                concerns.add(doi)
    recent = sum(1 for y in retracted.values() if y and y >= year_now - RECENT_YEARS + 1)
    by_year: dict[int, int] = {}
    for y in retracted.values():
        if y:
            by_year[y] = by_year.get(y, 0) + 1
    return {"retracted": len(retracted), "recent": recent, "recent_years": RECENT_YEARS,
            "concerns": len(concerns - set(retracted)), "by_year": dict(sorted(by_year.items())),
            "capped": (message.get("total-results") or 0) > ROWS}


async def lookup(fetcher, issns: list[str]) -> dict:
    if not issns:
        return source_result(NAME, SKIPPED, note="No ISSN to look retractions up with.")
    issn = issns[0]
    try:
        resp = await fetcher.get(query_url(issn), headers={"Accept": "application/json",
                                                           "User-Agent": "JournalScope/1.0 (journal checker)"})
        if resp.status_code >= 400:
            raise FetchError(f"Crossref HTTP {resp.status_code}")
        data = summarise(json.loads(resp.text).get("message") or {})
    except (FetchError, ValueError) as exc:
        return source_result(NAME, ERROR, public_url(issn), error=str(exc))
    return source_result(NAME, FOUND, public_url(issn), data)
