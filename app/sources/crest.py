"""CREST ZA Publications Monitor (db.crest.sun.ac.za/zapublications).

Used for: whether articles in the journal are eligible for DHET subsidy.
A journal that is absent from this list is not DHET-approved.
"""

from __future__ import annotations

import re
from urllib.parse import urlencode

from bs4 import BeautifulSoup

from ..fetch import FetchError, Fetcher
from ..util import clean_text, normalise_issn, normalise_title
from . import ERROR, FOUND, NOT_FOUND, SKIPPED, source_result

NAME = "CREST (DHET subsidy list)"
HOME = "https://db.crest.sun.ac.za/zapublications/"
SEARCH = "https://db.crest.sun.ac.za/zapublications/journal-search"


def search_url(term: str) -> str:
    return f"{SEARCH}?{urlencode({'search': term})}"


def parse_rows(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    rows = []
    for tr in soup.select("#tbl_journal_search tbody tr"):
        title_cell = tr.find("th")
        cells = tr.find_all("td")
        if title_cell is None or len(cells) < 5:
            continue
        title_el = title_cell.select_one(".journal-title-text") or title_cell
        status_el = cells[4].select_one(".status-pill")
        status = clean_text(status_el.get("data-status") or status_el.get_text()) if status_el else clean_text(cells[4].get_text())
        status = status.replace("ⓘ", "").strip()
        rows.append(
            {
                "title": clean_text(title_el.get_text()),
                "title_variants": [clean_text(li.get_text()) for li in title_cell.select(".title-variants-source li")],
                "publisher": clean_text(cells[0].get_text()) or None,
                "issn": normalise_issn(cells[1].get_text()),
                "eissn": normalise_issn(cells[2].get_text()),
                "journal_id": clean_text(cells[3].get_text()) or None,
                "status": status,
                "eligible": status.lower() == "eligible for subsidy",
                "reason": (status_el.get("data-reason") if status_el else None) or None,
            }
        )
    return rows


_PREFIX = re.compile(r"^\s*(?:active|inactive|discontinued|delisted)\s*:\s*", re.I)


def title_key(value: str | None) -> str:
    """Title for matching: CREST's status prefixes ("ACTIVE: ...") and a leading "The" ignored."""
    return normalise_title(_PREFIX.sub("", value or ""))


def _variants(row: dict) -> list[str]:
    v = row.get("title_variants")
    if v is None:   # a row of the downloaded master list: variants in one cell
        v = re.split(r"\s*(?:;|\||\n| or )\s*", row.get("variants") or "")
    return [x for x in v if x]


def match_list(rows: list[dict], issns: list[str], title: str | None) -> dict | None:
    """The master-list row for the journal: by any of its ISSNs, else by title or a title variant."""
    wanted = {i for i in issns if i}
    for r in rows:
        if wanted & ({r.get("issn"), r.get("eissn")} - {None}):
            return r
    target = title_key(title)
    if target:
        for r in rows:
            if any(title_key(n) == target for n in [r.get("title"), *_variants(r)]):
                return r
    return None


def from_list_row(r: dict) -> dict:
    """A master-list row in the shape of a search-result row."""
    status = (r.get("status") or "").strip()
    return {"title": _PREFIX.sub("", r.get("title") or ""), "title_variants": _variants(r), "publisher": r.get("publisher"),
            "issn": r.get("issn"), "eissn": r.get("eissn"), "journal_id": r.get("key"), "status": status or "Listed",
            "eligible": bool(re.search(r"eligible for subsidy|^active$", status, re.I)), "reason": r.get("reason")}


def match(rows: list[dict], issns: list[str], title: str | None) -> dict | None:
    wanted = set(issns)
    for r in rows:
        if wanted & {r["issn"], r["eissn"]} - {None}:
            return r
    target = title_key(title)
    if target:
        for r in rows:
            names = [r["title"], *r["title_variants"]]
            if any(title_key(n) == target for n in names):
                return r
    return None


async def lookup(fetcher: Fetcher, title: str | None, issns: list[str], lists=None) -> dict:
    # 1. CREST's downloadable master list (every approved journal), matched by ISSN or title. The website's
    #    search returns at most 500 rows, so for common words the journal could be missing from it.
    if lists is not None:
        try:
            await lists.ensure()
        except Exception:   # the list is optional here: fall back to the website search
            pass
        hit = match_list(lists.crest or [], issns, title)
        if hit is not None:
            row = from_list_row(hit)
            return source_result(NAME, FOUND, search_url(row["title"] or (issns or [""])[0]), row,
                                 note="Matched in CREST's downloadable journal master list.")
    if not title:
        if lists is not None and (lists.crest or []):
            return source_result(NAME, NOT_FOUND, HOME, data={"eligible": False},
                                 note="None of this journal's ISSNs is on the DHET-approved journal list (and no title was found to search by).")
        return source_result(NAME, SKIPPED, HOME, note="CREST can only be searched by journal title, and no title was found for this ISSN.")
    url = search_url(title)
    try:
        html = await fetcher.get_text(url, headers={"X-Requested-With": "XMLHttpRequest"})
        rows = parse_rows(html)
        hit = match(rows, issns, title)
        if hit is None and "&" in title:
            alt = await fetcher.get_text(search_url(title.replace("&", "and")), headers={"X-Requested-With": "XMLHttpRequest"})
            hit = match(parse_rows(alt), issns, title)
    except FetchError as exc:
        return source_result(NAME, ERROR, url, error=str(exc))
    if hit is None:
        return source_result(
            NAME,
            NOT_FOUND,
            url,
            data={"eligible": False},
            note="Not on the DHET-approved journal list, so articles are not eligible for subsidy.",
        )
    return source_result(NAME, FOUND, url, hit)
