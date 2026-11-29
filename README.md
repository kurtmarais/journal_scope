# journal_scope

Checks a journal's validity and credibility for publication by pulling, in one report, what you would otherwise look up on five sites:

| Source | What is taken from it |
| --- | --- |
| [SCImago](https://www.scimagojr.com/journalrank.php) (yearly ranking download) | SJR and the **SJR quartile** (Q1–Q4) in each subject category, best quartile, H-index. This is the quartile SCImago, ExCITATION and most rankings use |
| [Scopus](https://www.scopus.com/sources) (Elsevier API) | Existence and coverage in Scopus, CiteScore with its rank, percentile and CiteScore quartile in each subject (Q1 = 75th percentile and above; can differ from the SJR quartile), homepage link |
| [ISSN Portal](https://portal.issn.org/) (ISSN register) | Whether the ISSN exists (and a check-digit test for typos), the title it is registered to, the journal's other ISSN (print or online), country and web address. Used to match the journal in the other sources under both of its ISSNs |
| [Scopus source list](https://www.elsevier.com/products/scopus/content/content-policy-and-selection) (discontinued titles) | Whether Scopus has dropped the journal, when and why (e.g. "Publication Concerns") |
| [Retraction Watch Hijacked Journal Checker](https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/) | Whether fake copies of the journal exist, and whether the web address the report found is one of them |
| [Crossref](https://www.crossref.org/) (incl. the Retraction Watch database) | Retracted articles in the journal, in total and in the last five years, and expressions of concern |
| [CREST ZA Publications Monitor](https://db.crest.sun.ac.za/zapublications/) | DHET subsidy status (eligible / discontinued / delisted / ...) and the stated reason |
| [Kanalregister](https://kanalregister.hkdir.no/en) | Norwegian Register level (2, 1, 0, X), level history, ceased flag, DOAJ indexing |
| Journal website | Days to first decision / decision after review / acceptance / publication, acceptance rate, APC, impact factor as reported by the journal |
| Journal's author guidelines | Word, page and character limits, abstract length, and caps on figures, tables and references, each quoted as written |
| [SANLiC](https://sanlic.ac.za/read-and-publish-agreements/) | Whether a SANLiC read-and-publish agreement covers the journal, OA model, explanation, agreement period |

**Saved journals:** the ☆ on a report stars the journal. **★ Saved journals** (above History) opens a table of them: CiteScore and quartile, DHET, SANLiC, Norwegian level, APC, first-decision time and acceptance rate. Click one for its full report, with **Check again** to refresh it. Saved journals are kept apart from history (clearing history doesn't remove them), keep their newest full report automatically, and sync with the phone.

**Warning signs:** indexing is a minimum, not a guarantee: journals can stay indexed for years while publishing poor work, and fake sites copy real journals. The *Warning signs* card collects what catches that: Scopus discontinuation (with reason), known hijacked copies, retracted articles, and papers per year from OpenAlex (a jump to two or three times the output within two years is flagged; such surges usually come before an index re-evaluates a journal). The author guidelines are also read for the kind of peer review (double-anonymised, single-anonymised, open).

**Searching by ISSN:** the ISSN is first looked up in the ISSN register, which gives the journal's title and its other ISSN. Many lists (CREST, SANLiC, SCImago) and Scopus hold only one of a journal's two ISSNs, so every source is searched with both, and CREST (which searches by title) no longer waits for Kanalregister. A mistyped ISSN is flagged straight away.

**SJR vs CiteScore quartiles:** reports lead with the SJR quartile from SCImago. The CiteScore quartile from Scopus is shown separately and labelled "not SJR"; the two often differ for the same journal. SCImago's ranking is downloaded once a month (SCImago updates it yearly); if SCImago asks for its "are you a person" check, a window opens for you to complete it. Find journals shows each result's SJR quartile and can be filtered to SJR Q1, Q1–Q2 or Q1–Q3.

**Updating older reports:** when a new section is added to the report, older reports in History are marked *older*. **Update older reports (N)** above History runs them again in the background (about a minute each) and replaces each one in place, keeping its place in History; **Update this report** does one. The phone offers the same, carried out by the PC. Saved journals pick up the updated report automatically.

**Word and page limits:** the desktop app reads the journal's author guidelines (known pages for Elsevier, Springer, MDPI, Taylor & Francis, Frontiers, SAGE and Wiley; otherwise the homepage's "Guide for authors" link) and lists each sentence that states a limit, with the section it sits under. Limits usually differ by article type, so the wording is shown rather than one number. On the phone this needs the full report from the PC.

**APC:** each report shows the APC as stated by the journal's website, by DOAJ (open-access journals) and as OpenAlex's list price, plus whether SANLiC covers it. List prices can differ from what you are charged.

**Find journals** (the second search bar) lists journals for a keyword, each with its DHET (CREST) and SANLiC status, OpenAlex citation figures, and the APC and weeks to publication from DOAJ for open-access journals:
- **Titles:** journals whose titles contain the words (OpenAlex, DOAJ, the CREST list).
- **Scope:** journals that published the most papers on the topic in the last five years (OpenAlex, Scopus), plus DOAJ journals whose keywords or subjects match. Scopus's part needs your institution's access.

Click a journal to run its full check. OpenAlex works without a key but then shares a small daily allowance with everyone on your network; a free key from [openalex.org/settings/api](https://openalex.org/settings/api) (Settings → API keys) gives you your own.

Values are copied as each source states them, with a link back (and, for the journal site, the sentence each value was read from). Nothing is scored or combined.

It comes in two parts, set up like Sidebar:

1. **Desktop app (Windows, Python + PySide6).** A window with the search and your report history, plus a tray icon. Closing the window keeps it in the tray. It does all lookups.
2. **Phone app (static web app on Cloudflare, added to the iPhone home screen).** Checks journals on its own: Scopus through a Supabase Edge Function, and CREST and SANLiC lists the PC loads into Supabase weekly, and can ask the PC for the full report (adds Kanalregister and the journal's own statistics). Sync goes through your own Supabase project; see [docs/phone-setup.md](docs/phone-setup.md).

## Install on Windows

Needs Python 3.10+ and Git. Run these in PowerShell, one at a time.

```powershell
git clone -b claude/upbeat-cerf-mntinq https://github.com/kurtmarais/journal_scope "$HOME\Apps\journal_scope"
```

```powershell
cd "$HOME\Apps\journal_scope"
```

```powershell
py -m pip install --user -r requirements.txt
```

```powershell
pyw run_journal_scope.py
```

Then open **⚙ Settings** (bottom left of the window) → **API keys (Scopus, OpenAlex)…** and paste a free key from [dev.elsevier.com](https://dev.elsevier.com/apikey/manage). CiteScore quartiles need your institution's access, which works automatically on the university network or VPN; elsewhere, ask the library for an institution token. Without a key the other sources still run.

Also in ⚙ **Settings** (or the tray icon), or right-click the tray icon (Windows may tuck it under the **^** by the clock). Closing the window quits the app:
- **Phone sync…** connects the phone app (see [docs/phone-setup.md](docs/phone-setup.md)).
- **Add desktop shortcut** puts an icon on your real (OneDrive) Desktop.
- **Start with Windows** keeps it in the tray from sign-in, so phone requests are handled.
- **Update and restart** pulls the latest version. It also updates itself when you quit, as Sidebar does.

Pages are loaded in the app's own embedded browser (Qt WebEngine), so nothing else needs installing. Some publisher sites occasionally show an "are you a person" check; when that happens a small window opens with the check for you to complete, and the lookup carries on. The site's cookie is kept, so it is rarely needed twice.

Data lives in `%APPDATA%\JournalScope`: `journal_scope.db` (history), `settings.json`, `launch.log` (with start-up timings), `error.log`, `update.log`, and `startup-crash.log` if it fails to start. The very first launch after installing or updating is slower while Python compiles its files.

## How lookups work

- Scopus comes from Elsevier's Serial Title API (JSON, with your key). Kanalregister and publisher sites are loaded in the app's embedded browser (Kanalregister builds its pages in the browser; many publishers refuse plain scripted requests). CREST and SANLiC are fetched directly. A lookup started from the phone while nobody is at the PC fails for a site that asks for a human check; the phone shows the error.
- SANLiC's "Journals covered by R&P agreements" spreadsheet is downloaded and cached for 7 days.
- Publisher statistics are found by their labels. Known statistics pages are tried first for Elsevier (Journal Insights), Springer, MDPI, Taylor & Francis, Frontiers, BMC and Wiley; other publishers use the homepage only. If the homepage found is wrong, paste the journal's URL into "Journal website".

## Limitations

- These are scraped pages, not APIs. When a site changes its layout, the matching module in `app/sources/` needs updating; the tests run against saved copies of each page and show which source broke.
- CiteScore is Scopus's metric, not the Clarivate Journal Impact Factor; the JIF appears only if the journal's own site states it.
- Elsevier's free key allows 20,000 lookups a week, far more than needed.
- CREST's search does not accept ISSNs, so it is searched by title and then matched on ISSN.
- Kanalregister offers an official API on request (publiseringskanaler@hkdir.no), which would be faster and more stable than rendering the site.

## Layout

```
run_journal_scope.py   launcher for pyw / shortcuts (logs start, catches early crashes)
desktop/               PySide6 app: tray, window (Qt WebEngine), sync engine, updater, Windows helpers
app/                   lookup engine (sources/), local web server and UI, SQLite history
web/                   phone app (static); report-view.js and report.css are shared with the desktop UI
supabase/migrations/   tables + row-level security for sync
wrangler.jsonc         Cloudflare deployment of web/
tests/                 pytest: parsers, report, storage, sync (fake Supabase), desktop (offscreen Qt), phone (headless Chromium)
```

## Tests

```powershell
py -m pip install --user -r requirements-dev.txt
```

```powershell
py -m pytest
```
