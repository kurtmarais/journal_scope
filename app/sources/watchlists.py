"""Two warning lists: Scopus's discontinued titles and the hijacked-journal list.

Scopus discontinued titles
    Elsevier's Scopus source list (linked from its "content policy and selection"
    page, renewed monthly) has a sheet of titles Scopus stopped covering, with the
    reason (e.g. "Publication Concerns"). A journal on it was dropped after
    re-evaluation: articles after the date are no longer indexed.

Retraction Watch Hijacked Journal Checker
    Fake websites that copy a real journal's title and ISSN to collect APCs. A
    match on the journal's ISSN means fake copies exist (submit only through the
    original site); a match on the web address used in the report means that
    address is one of the fakes.

Both lists are downloaded by the desktop app and kept in its data folder
(the Scopus workbook for 30 days, the hijacked list for 7). The desktop app also
loads both into Supabase for the phone (ref_flags).
"""

from __future__ import annotations

import asyncio
import csv
import io
import re
import time
from pathlib import Path
from urllib.parse import urljoin, urlparse

from openpyxl import load_workbook

from ..fetch import FetchError, looks_blocked
from ..util import clean_text, find_issns, normalise_title
from . import ERROR, FOUND, NOT_FOUND, SKIPPED, source_result

SCOPUS_NAME = "Scopus discontinued titles"
HIJACK_NAME = "Hijacked journal check"
SCOPUS_PAGE = "https://www.elsevier.com/products/scopus/content/content-policy-and-selection"
HIJACK_SHEET = "1ak985WGOgGbJRJbZFanoktAN_UFeExpE"
HIJACK_PAGE = "https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/"
HIJACK_CSV = [f"https://docs.google.com/spreadsheets/d/{HIJACK_SHEET}/gviz/tq?tqx=out:csv&gid={gid}"
              for gid in ("5255084", "364865985")]
SCOPUS_MAX_AGE = 30 * 86400
HIJACK_MAX_AGE = 7 * 86400


# ------------------------------------------------------------------ parsing
def host(url: str | None) -> str:
    """'https://www.Example.com/path' -> 'example.com'."""
    if not url:
        return ""
    if "//" not in url:
        url = "http://" + url
    h = (urlparse(url.strip()).hostname or "").lower()
    return h[4:] if h.startswith("www.") else h


def parse_hijacked(text: str) -> list[dict]:
    """Rows of the Hijacked Journal Checker (CSV export of its Google Sheet)."""
    if looks_blocked(200, text[:5000]) or "<html" in text[:500].lower():
        raise ValueError("Google returned a web page instead of the hijacked-journal list")
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    head_i, cols = None, {}
    for i, row in enumerate(rows[:5]):
        low = [c.lower() for c in row]
        url_h = next((j for j, c in enumerate(low) if "url (hijacked)" in c), None)
        if url_h is not None:
            head_i = i
            cols = {"url": url_h, "title": url_h - 1,
                    "issn": next((j for j, c in enumerate(low) if "issn (hijacked)" in c), url_h + 1),
                    "original": next((j for j, c in enumerate(low) if "original journal" in c), url_h + 2),
                    "original_issn": next((j for j, c in enumerate(low) if "issn (original)" in c), url_h + 3),
                    "original_url": next((j for j, c in enumerate(low) if "url (original" in c), url_h + 4)}
            break
    if head_i is None:
        raise ValueError("The hijacked-journal list has an unexpected layout (no 'URL (Hijacked)' column)")
    out = []
    for row in rows[head_i + 1:]:
        def cell(k):
            j = cols[k]
            return clean_text(row[j]) if 0 <= j < len(row) else ""
        url = cell("url")
        if not url or not host(url):
            continue
        out.append({"title": cell("title"), "url": url, "host": host(url),
                    "issns": find_issns(cell("issn")), "original": cell("original"),
                    "original_issns": find_issns(cell("original_issn")), "original_url": cell("original_url") or None})
    if not out:
        raise ValueError("No entries found in the hijacked-journal list")
    return out


def scopus_list_url(html: str) -> str | None:
    """The newest Scopus source-list workbook linked from Elsevier's content policy page."""
    links = re.findall(r'href="([^"]+\.xlsx)"', html)
    for pattern in (r"ext_list", r"discontinued"):
        hit = next((u for u in links if re.search(pattern, u, re.I)), None)
        if hit:
            return urljoin(SCOPUS_PAGE, hit.replace("&amp;", "&"))
    return None


_D_COLS = {
    "title": ("source title", "title", "journal title", "title of source"),
    "issn": ("print-issn", "print issn", "issn", "p-issn"),
    "eissn": ("e-issn", "eissn", "electronic issn", "e issn"),
    "publisher": ("publisher", "publisher's name", "publisher name"),
}


def parse_discontinued(path: Path) -> tuple[str | None, list[dict]]:
    """(sheet name, rows) of the discontinued-titles sheet(s) in Elsevier's workbook."""
    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        sheets = [ws for ws in wb.worksheets if re.search(r"discontinu", ws.title, re.I)] or \
                 ([wb.worksheets[0]] if len(wb.worksheets) == 1 else [])
        if not sheets:
            raise ValueError("No discontinued-titles sheet in the Scopus list (sheets: "
                             + ", ".join(ws.title for ws in wb.worksheets) + ")")
        out, seen = [], set()
        for ws in sheets:
            header, cols = None, {}
            for row in ws.iter_rows(values_only=True):
                cells = [clean_text(str(c)) if c is not None else "" for c in row]
                if header is None:
                    low = [c.lower() for c in cells]
                    if any("issn" in c for c in low) and any(c in _D_COLS["title"] for c in low):
                        header = cells
                        for key, names in _D_COLS.items():
                            cols[key] = next((j for j, c in enumerate(low) if c in names), None)
                        cols["reason"] = next((j for j, c in enumerate(low) if "reason" in c or "concern" in c), None)
                        cols["when"] = next((j for j, c in enumerate(low)
                                             if j != cols["reason"] and re.search(r"discontinu|year|date|coverage", c)), None)
                    continue
                def cell(k):
                    j = cols.get(k)
                    return cells[j] if j is not None and j < len(cells) else ""
                title = cell("title")
                if not title:
                    continue
                issns = find_issns(cell("issn") + " " + cell("eissn"))
                key = (",".join(issns) or normalise_title(title))
                if key in seen:
                    continue
                seen.add(key)
                extra = {header[j]: v for j, v in enumerate(cells)
                         if v and j < len(header) and header[j] and j not in cols.values()}
                out.append({"title": title, "title_norm": normalise_title(title), "issns": issns,
                            "publisher": cell("publisher") or None, "reason": cell("reason") or None,
                            "when": cell("when") or None, "sheet": ws.title, "extra": extra})
        if not out:
            raise ValueError("The Scopus discontinued-titles sheet has an unexpected layout")
        return sheets[0].title, out
    finally:
        wb.close()


# ------------------------------------------------------------------ results
def hijacked_result(rows: list[dict] | None, issns: list[str], urls: list[str]) -> dict:
    if rows is None:
        return source_result(HIJACK_NAME, SKIPPED, HIJACK_PAGE, note="The hijacked-journal list is not available here.")
    want, hosts = set(issns), {host(u) for u in urls if host(u)}
    used_fake = [r for r in rows if r["host"] in hosts]
    copies = [r for r in rows if want & set(r["original_issns"] + r["issns"])]
    if not used_fake and not copies:
        return source_result(HIJACK_NAME, NOT_FOUND, HIJACK_PAGE, {"checked_urls": sorted(hosts)},
                             note="Not on Retraction Watch's list of hijacked journals.")
    fakes = []
    for r in used_fake + copies:
        if r["url"] not in [f["url"] for f in fakes]:
            fakes.append(r)
    original = next((r["original_url"] for r in fakes if r.get("original_url")), None)
    data = {"fake_site_used": bool(used_fake), "fake_urls": [f["url"] for f in fakes][:10],
            "original_url": original, "original_title": fakes[0]["original"] or None, "checked_urls": sorted(hosts)}
    return source_result(HIJACK_NAME, FOUND, HIJACK_PAGE, data)


def discontinued_result(rows: list[dict] | None, issns: list[str], title: str | None, sheet: str | None = None) -> dict:
    if rows is None:
        return source_result(SCOPUS_NAME, SKIPPED, SCOPUS_PAGE, note="The Scopus list is not available here.")
    want, tn = set(issns), normalise_title(title)
    hit = next((r for r in rows if want & set(r["issns"])), None) or \
        next((r for r in rows if not r["issns"] and tn and r["title_norm"] == tn), None)
    if hit is None:
        return source_result(SCOPUS_NAME, NOT_FOUND, SCOPUS_PAGE, {"sheet": sheet},
                             note="Not on Scopus's list of discontinued titles.")
    return source_result(SCOPUS_NAME, FOUND, SCOPUS_PAGE,
                         {k: hit.get(k) for k in ("title", "issns", "publisher", "reason", "when", "extra")} | {"sheet": sheet})


def phone_rows(discontinued: list[dict] | None, hijacked: list[dict] | None, sheet: str | None = None) -> list[dict]:
    """Both lists as rows of the phone's ref_flags table."""
    rows, seen = [], set()
    for r in discontinued or []:
        key = "d:" + (",".join(r["issns"]) or r["title_norm"])[:200]
        if key not in seen:
            seen.add(key)
            rows.append({"key": key, "kind": "discontinued", "title": r["title"], "title_norm": r["title_norm"],
                         "issns": r["issns"], "data": {k: r.get(k) for k in ("publisher", "reason", "when", "extra")} | {"sheet": sheet}})
    for r in hijacked or []:
        key = "h:" + r["url"][:200]
        if key not in seen:
            seen.add(key)
            rows.append({"key": key, "kind": "hijacked", "title": r["title"],
                         "title_norm": normalise_title(r["original"] or r["title"]),
                         "issns": sorted(set(r["issns"] + r["original_issns"])),
                         "data": {k: r.get(k) for k in ("url", "host", "original", "original_url", "issns", "original_issns")}})
    return rows


# ------------------------------------------------------------------ lists
class WatchLists:
    """Both lists, downloaded on first use and kept in the data folder."""

    def __init__(self, fetcher, folder: Path, download=None):
        self.fetcher, self.folder, self.download = fetcher, Path(folder), download
        self.hijacked: list[dict] | None = None
        self.discontinued: list[dict] | None = None
        self.sheet: str | None = None
        self.errors: dict[str, str] = {}
        self._loaded: dict[str, float] = {}
        self._hlock, self._dlock = asyncio.Lock(), asyncio.Lock()   # the Scopus download is large: don't hold up the other

    def _fresh(self, path: Path, max_age: float) -> bool:
        return path.exists() and time.time() - path.stat().st_mtime < max_age

    async def _bytes(self, url: str, dest: Path) -> bytes:
        try:
            resp = await self.fetcher.get(url)
            if resp.status_code < 400 and not looks_blocked(resp.status_code, resp.text[:2000] if resp.content[:2] != b"PK" else ""):
                return resp.content
            reason = f"HTTP {resp.status_code}"
        except FetchError as exc:
            reason = str(exc)
        if self.download is None:
            raise FetchError(f"{url} refused the download ({reason})")
        tmp = dest.with_suffix(".download")
        tmp.unlink(missing_ok=True)
        await asyncio.wrap_future(self.download(url, tmp))
        data = tmp.read_bytes()
        tmp.unlink(missing_ok=True)
        return data

    async def ensure_hijacked(self) -> None:
        path = self.folder / "hijacked_journals.csv"
        if self.hijacked is not None and self._fresh(path, HIJACK_MAX_AGE):
            return
        try:
            if not self._fresh(path, HIJACK_MAX_AGE):
                last = None
                for url in HIJACK_CSV:
                    try:
                        text = (await self._bytes(url, path)).decode("utf-8", "replace")
                        parse_hijacked(text)
                        self.folder.mkdir(parents=True, exist_ok=True)
                        path.write_text(text, encoding="utf-8")
                        break
                    except (ValueError, FetchError) as exc:
                        last = exc
                else:
                    raise last or FetchError("download failed")
            self.hijacked = parse_hijacked(path.read_text(encoding="utf-8"))
            self.errors.pop("hijacked", None)
        except Exception as exc:
            self.errors["hijacked"] = str(exc)
            if self.hijacked is None and path.exists():
                try:
                    self.hijacked = parse_hijacked(path.read_text(encoding="utf-8"))
                except ValueError:
                    pass

    async def ensure_discontinued(self) -> None:
        path = self.folder / "scopus_source_list.xlsx"
        if self.discontinued is not None and self._fresh(path, SCOPUS_MAX_AGE):
            return
        try:
            if not self._fresh(path, SCOPUS_MAX_AGE):
                page = (await self._bytes(SCOPUS_PAGE, path.with_suffix(".html"))).decode("utf-8", "replace")
                url = scopus_list_url(page)
                if not url:
                    raise ValueError("No Scopus source list linked on Elsevier's content policy page")
                data = await self._bytes(url, path)
                self.folder.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".new.xlsx")
                tmp.write_bytes(data)
                await asyncio.to_thread(parse_discontinued, tmp)   # check before replacing the old copy
                tmp.replace(path)
            self.sheet, self.discontinued = await asyncio.to_thread(parse_discontinued, path)
            self.errors.pop("discontinued", None)
        except Exception as exc:
            self.errors["discontinued"] = str(exc)
            if self.discontinued is None and path.exists():
                try:
                    self.sheet, self.discontinued = await asyncio.to_thread(parse_discontinued, path)
                except Exception:
                    pass

    async def hijacked_check(self, issns: list[str], urls: list[str]) -> dict:
        async with self._hlock:
            await self.ensure_hijacked()
        if self.hijacked is None:
            return source_result(HIJACK_NAME, ERROR, HIJACK_PAGE, error=self.errors.get("hijacked", "not available"))
        return hijacked_result(self.hijacked, issns, urls)

    async def discontinued_check(self, issns: list[str], title: str | None) -> dict:
        async with self._dlock:
            await self.ensure_discontinued()
        if self.discontinued is None:
            return source_result(SCOPUS_NAME, ERROR, SCOPUS_PAGE, error=self.errors.get("discontinued", "not available"))
        return discontinued_result(self.discontinued, issns, title, self.sheet)
