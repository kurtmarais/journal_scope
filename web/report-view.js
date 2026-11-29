// Renders a Journal Scope report. Shared by the desktop window and the phone app.
// Builds DOM nodes directly (no innerHTML), so it works under a strict CSP.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === "") continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SAFE = /^(https?:|mailto:)/i;
export function link(href, text) {
  if (!href || !SAFE.test(href)) return text ? document.createTextNode(text) : null;
  return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text || href);
}

function kv(pairs) {
  const rows = pairs.filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length));
  if (!rows.length) return null;
  return h("dl", { class: "kv" }, rows.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
}

const join = (nodes, sep = " · ") => nodes.filter(Boolean).flatMap((n, i) => (i ? [sep, n] : [n]));
const tag = (text, tone) => h("span", { class: `tag ${tone}` }, text);
export const quartileTone = (q) => ({ Q1: "good", Q2: "good", Q3: "warn", Q4: "bad" }[q] || "neutral");

const STATUS_CHIP = {
  found: ["Found", "good"],
  not_found: ["Not found", "warn"],
  error: ["Could not check", "bad"],
  skipped: ["Not checked", "neutral"],
  working: ["Checking…", "neutral"],
};

function when(iso) {
  return iso ? iso.replace("T", " ").replace("+00:00", " UTC") : "";
}

function card(title, purpose, r, body, opts = {}) {
  const [text, tone] = opts.chip || STATUS_CHIP[r.status] || [r.status, "neutral"];
  return h("article", { class: `card ${opts.wide ? "wide" : ""}` },
    h("header", {}, h("h3", {}, title), h("span", { class: `chip ${tone}` }, text)),
    h("p", { class: "purpose" }, purpose),
    body,
    r.note && h("p", { class: "note" }, r.note),
    r.error && h("p", { class: "err" }, r.error),
    r.url && h("p", { class: "src" }, link(r.url, `Open on ${opts.site || "source"}`),
      r.checked_at && h("span", { class: "ctx" }, ` checked ${when(r.checked_at)}`)),
  );
}

function scimagoCard(r) {
  const d = r.data || {};
  const body = [];
  if (r.status === "found") {
    const sjr = d.sjr && [String(d.sjr.value ?? "-"), " ", d.sjr.best_quartile && tag(d.sjr.best_quartile, quartileTone(d.sjr.best_quartile)),
      h("span", { class: "ctx" }, ` (${d.sjr.year}, best quartile)`)];
    const cites = (d.cites_per_doc_2y || []).map((c) => `${c.year}: ${c.value}`).join(" · ");
    const areas = (d.subject_areas || []).map((a) => a.area + (a.categories.length ? ` (${a.categories.join(", ")})` : "")).join("; ");
    body.push(kv([
      ["SJR", sjr],
      ["H-index", d.h_index != null ? String(d.h_index) : ""],
      ["Cites/doc (2 years)", cites],
      ["Coverage", d.coverage],
      ["ISSN", (d.issns || []).join(", ")],
      ["Publisher", d.publisher],
      ["Country", d.country],
      ["Type", d.publication_type],
      ["Subject areas", areas],
      ["Links", join([d.homepage && link(d.homepage, "Journal homepage"), d.how_to_publish && link(d.how_to_publish, "How to publish")])],
    ]));
    if (d.notice) body.push(h("p", { class: "note" }, d.notice));
    if ((d.category_quartiles || []).length) {
      body.push(h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Category"), h("th", {}, "Year"), h("th", {}, "Quartile"))),
        h("tbody", {}, d.category_quartiles.map((q) =>
          h("tr", {}, h("td", {}, q.category), h("td", {}, String(q.year)), h("td", {}, tag(q.quartile, quartileTone(q.quartile))))))));
    }
    if ((d.similar_journals || []).length) {
      body.push(h("p", { class: "note gap" }, h("strong", {}, "Similar journals"), " (SCImago, by shared references)"));
      body.push(h("ul", { class: "similar" }, d.similar_journals.map((s) =>
        h("li", {}, link(s.url, s.title), " ", h("span", { class: "ctx" }, s.similarity || ""), s.open_access && tag("OA", "neutral")))));
    }
  }
  return card("SCImago", "Existence and indexing, SJR / quartile, H-index, citations per document, related journals.", r, body, { site: "SCImago", wide: true });
}

// ------------------------------------------------------------- SCImago SJR
const SCIMAGO_HOME = "https://www.scimagojr.com/journalrank.php";

/** The report's SJR source from a SCImago list row (phone: ref_sjr; desktop: the downloaded list). */
export function sjrSource(row, listMeta) {
  if (!listMeta) return { status: "skipped", data: {}, url: SCIMAGO_HOME,
    note: "SCImago's list hasn't been loaded for the phone yet. On the PC: Settings → Refresh phone lists now." };
  if (!row) return { status: "not_found", data: { year: (listMeta.version || "").replace(/^SJR\s*/, "") || null }, url: SCIMAGO_HOME,
    note: "Not in SCImago's ranking (it covers journals indexed in Scopus)." };
  let categories = row.categories || [];
  if (typeof categories === "string") { try { categories = JSON.parse(categories); } catch { categories = []; } }
  return { status: "found", url: `https://www.scimagojr.com/journalsearch.php?q=${encodeURIComponent(row.key)}&tip=sid`,
    data: { title: row.title, issns: row.issns || [], sjr: row.sjr, quartile: row.quartile, categories, h_index: row.h_index,
      type: row.type, publisher: row.publisher, country: row.country, coverage: row.coverage, year: row.year, sourceid: row.key } };
}

export function sjrTile(src) {
  if (!src) return null;
  const d = src.data || {};
  if (src.status === "found" && (d.quartile || d.sjr != null)) {
    return { label: d.year ? `SJR quartile ${d.year}` : "SJR quartile",
      value: (d.quartile || "No quartile") + (d.sjr != null ? ` (SJR ${Number(d.sjr).toFixed(3)})` : ""),
      tone: { Q1: "good", Q2: "good", Q3: "warn", Q4: "bad" }[d.quartile] || "neutral", source: "sjr" };
  }
  if (src.status === "not_found") return { label: "SJR quartile", value: "Not ranked by SCImago", tone: "warn", source: "sjr" };
  return null;
}

function sjrCard(r) {
  if (!r) return null;                         // reports made before SJR was added
  const d = r.data || {};
  const body = [];
  if (r.status === "found") {
    body.push(kv([
      ["SJR quartile", d.quartile ? [tag(d.quartile, quartileTone(d.quartile)), h("span", { class: "ctx" }, " best across its subject categories")] : "No quartile given"],
      ["SJR", d.sjr != null ? `${Number(d.sjr).toFixed(3)}${d.year ? ` (${d.year})` : ""}` : ""],
      ["H-index", d.h_index != null ? String(d.h_index) : ""],
      ["Coverage", d.coverage],
      ["Publisher", d.publisher],
      ["Country", d.country],
    ]));
    if ((d.categories || []).length) {
      body.push(h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Subject category"), h("th", {}, "SJR quartile"))),
        h("tbody", {}, d.categories.map((c) => h("tr", {}, h("td", {}, c.name), h("td", {}, c.quartile ? tag(c.quartile, quartileTone(c.quartile)) : "–"))))));
    }
  }
  const chip = r.status === "found" && d.quartile ? [`SJR ${d.quartile}`, quartileTone(d.quartile)] : undefined;
  return card("SCImago (SJR)", "The SJR quartile (Q1–Q4) in each subject category, as SCImago ranks it. This is the quartile most rankings and tools use.",
    r, body, { site: "SCImago", wide: true, chip });
}

// ---------------------------------------------------------- journal name
const ISSN_ONLY = /^\s*\d{4}-?\d{3}[\dXx]\s*$/;

/** The journal's name for a report: never just the ISSN that was searched, when any source knows the name. */
export function reportTitle(report) {
  const r = report || {};
  const t = (r.identity || {}).title;
  if (t && !ISSN_ONLY.test(t)) return t;
  for (const k of ["scopus", "kanalregister", "crest", "sjr", "sanlic", "issn", "scimago"]) {
    const src = (r.sources || {})[k];
    const v = src && src.status === "found" && src.data && src.data.title;
    if (v && !ISSN_ONLY.test(v)) return v;
  }
  return t || r.query || "";
}

// ------------------------------------------------------------ ISSN register
const ISSN_PORTAL = "https://portal.issn.org/";

/** ISSNs end in a check digit (mod 11); a typo almost always breaks it. */
export function issnCheckDigitOk(issn) {
  const d = String(issn || "").replace("-", "").toUpperCase();
  if (!/^\d{7}[\dX]$/.test(d)) return false;
  let total = 0;
  for (let i = 0; i < 7; i++) total += Number(d[i]) * (8 - i);
  const check = (11 - (total % 11)) % 11;
  return d[7] === (check === 10 ? "X" : String(check));
}

const cleanRecordTitle = (v) => {
  const t = (v || "").replace(/\s+/g, " ").trim().replace(/\s*[./:;,=]+\s*$/, "");
  return t ? t[0].toUpperCase() + t.slice(1) : "";
};

/** The ISSN Portal record page (HTML) -> the same fields as app/sources/issn_portal.py, or null. */
export function parseIssnRecord(html, issn) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  const text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const field = (key) => text(doc.querySelector(`[data-key="${key}"]`));
  if (normaliseIssn(field("issn")) !== issn) return null;
  const issnL = normaliseIssn((doc.querySelector("[data-issnl]") || { dataset: {} }).dataset.issnl || "");
  const others = [];
  for (const a of doc.querySelectorAll('[data-key="other-media"] a[href]')) {
    const o = normaliseIssn(a.getAttribute("href").split("/").pop());
    if (o && o !== issn && !others.some((x) => x.issn === o)) others.push({ issn: o, medium: text(a) || null });
  }
  const keyTitle = text(doc.querySelector(".record__title .display--primary"));
  const links = [...new Set([...doc.querySelectorAll('[data-key="resource-link"] a[href]')].map((a) => a.getAttribute("href")))];
  const country = field("country");
  return {
    issn, issn_l: issnL || null, other_issns: others, key_title: keyTitle || null,
    title: cleanRecordTitle(field("title-proper")) || keyTitle.replace(/\s*\((?:Print|Online)\)\s*$/, "") || null,
    variants: [...doc.querySelectorAll('[data-key="title-variants"]')].map((e) => cleanRecordTitle(text(e))).filter(Boolean),
    medium: field("medium") || null,
    country: country && country === country.toUpperCase() ? country.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : country || null,
    homepage: links.find((u) => !/oclc\.org|worldcat\.org|issn\.org|ulrichsweb/i.test(u)) || null,
    links, record_status: text(doc.querySelector("[data-category]")) || null,
  };
}

export function issnRecordIssns(d) {
  const out = [d.issn, ...(d.other_issns || []).map((o) => o.issn), d.issn_l].filter(Boolean);
  return out.filter((x, i) => out.indexOf(x) === i);
}

/** The report's ISSN-register section. `record` from parseIssnRecord; `error` when the lookup failed. */
export function issnSource(issn, record, error) {
  const url = issn ? `https://portal.issn.org/resource/ISSN/${issn}` : ISSN_PORTAL;
  if (!issn) return { status: "skipped", data: {}, url, note: "No ISSN to look up." };
  if (!issnCheckDigitOk(issn)) return { status: "not_found", url, data: { issn, invalid: true },
    note: `${issn} is not a valid ISSN: its last digit (the check digit) doesn't match. Check for a typo.` };
  if (error) return { status: "error", data: {}, url, error };
  if (!record) return { status: "not_found", data: { issn }, url, note: "The ISSN register has no record for this ISSN." };
  return { status: "found", data: record, url };
}

export function issnTile(src) {
  if (!src || src.status !== "not_found") return null;
  const bad = (src.data || {}).invalid;
  return { label: "ISSN", value: bad ? "Not a valid ISSN (typo?)" : "No record in the ISSN register", tone: bad ? "bad" : "warn", source: "issn" };
}

function issnCard(r) {
  if (!r) return null;                         // reports made before this was added
  const d = r.data || {};
  const body = [];
  if (r.status === "found") {
    body.push(kv([
      ["Title", d.title],
      ["Key title", d.key_title],
      ["ISSN", [d.issn, d.medium ? h("span", { class: "ctx" }, ` (${d.medium})`) : null]],
      ["Other ISSN", join((d.other_issns || []).map((o) => [o.issn, o.medium ? h("span", { class: "ctx" }, ` (${o.medium})`) : null]))],
      ["ISSN-L", d.issn_l && d.issn_l !== d.issn ? d.issn_l : ""],
      ["Country", d.country],
      ["Web address", d.homepage ? link(d.homepage, d.homepage.replace(/^https?:\/\//, "").replace(/\/$/, "")) : ""],
    ]));
  }
  const chip = r.status === "found" ? [d.record_status || "Registered", "good"]
    : r.status === "not_found" ? [d.invalid ? "Invalid ISSN" : "No record", d.invalid ? "bad" : "warn"] : undefined;
  return card("ISSN register", "Who the ISSN belongs to, and the journal's other ISSN (print or online), from the ISSN Portal.", r, body,
    { site: "the ISSN Portal", chip });
}

function scopusCard(r) {
  const d = r.data || {};
  const body = [];
  if (r.status === "found") {
    const cs = d.citescore;
    const pct = d.best_percentile != null ? `, best: ${Math.round(d.best_percentile)}th percentile` : "";
    body.push(kv([
      ["CiteScore", cs && cs.value != null ? [String(cs.value), " ", d.best_quartile && tag(`CiteScore ${d.best_quartile}`, quartileTone(d.best_quartile)),
        h("span", { class: "ctx" }, ` (${cs.year || ""}${pct})`)] : ""],
      ["CiteScore Tracker", d.citescore_tracker && d.citescore_tracker.value != null ? `${d.citescore_tracker.value} (${d.citescore_tracker.year}, in progress)` : ""],
      ["SJR", d.sjr ? `${d.sjr.value} (${d.sjr.year})` : ""],
      ["Coverage", d.coverage],
      ["ISSN", (d.issns || []).join(", ")],
      ["Publisher", d.publisher],
      ["Type", d.type],
      ["Links", join([d.homepage && link(d.homepage, "Journal homepage"), d.scopus_url && link(d.scopus_url, "Scopus source page")])],
    ]));
    if ((d.subject_ranks || []).length) {
      body.push(h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Subject"), h("th", {}, "Rank"), h("th", {}, "Percentile"), h("th", {}, "CiteScore quartile"))),
        h("tbody", {}, d.subject_ranks.map((x) => h("tr", {}, h("td", {}, x.subject), h("td", {}, String(x.rank ?? "")),
          h("td", {}, x.percentile != null ? `${Math.round(x.percentile)}th` : ""), h("td", {}, x.quartile ? tag(x.quartile, quartileTone(x.quartile)) : ""))))));
    } else if (d.ranks_unavailable) {
      body.push(h("p", { class: "note" }, "Subject ranks and quartiles were not available for this lookup."));
    }
  }
  return card("Scopus (CiteScore)", "Existence and indexing, CiteScore and its CiteScore quartile in each subject (Q1 = 75th percentile and above). CiteScore quartiles can differ from SJR quartiles.", r, body, { site: "Scopus", wide: true });
}

function crestCard(r) {
  const d = r.data || {};
  let body = null;
  let chip;
  if (r.status === "found") {
    chip = d.eligible ? ["Eligible for subsidy", "good"] : [d.status, "bad"];
    body = kv([
      ["Status", tag(d.status, d.eligible ? "good" : "bad")],
      ["Reason", d.reason],
      ["Listed as", d.title],
      ["Publisher", d.publisher],
      ["ISSN / eISSN", [d.issn, d.eissn].filter(Boolean).join(" / ")],
      ["Journal ID", d.journal_id],
    ]);
  } else if (r.status === "not_found") {
    chip = ["Not on list", "bad"];
  }
  return card("CREST - DHET subsidy", "Whether 2026 articles in this journal are eligible for DHET subsidy.", r, body, { site: "CREST", chip });
}

function kanalCard(r) {
  const d = r.data || {};
  const body = [];
  let chip;
  if (r.status === "found") {
    const tone = d.ceased ? "bad" : { 2: "good", 1: "good", 0: "bad", X: "warn" }[d.level] || "neutral";
    chip = [d.level ? `Level ${d.level}` : "Listed", tone];
    body.push(kv([
      ["Level", d.level_meaning || d.level || "-"],
      ["Ceased", d.ceased ? `Publication ceased in ${d.ceased}` : ""],
      ["Decision", d.decision_note],
      ["DOAJ", d.doaj == null ? "" : d.doaj ? "Indexed in DOAJ" : "Not indexed in DOAJ"],
      ["Publisher", d.publisher],
      ["ISSN", (d.issns || []).join(", ")],
      ["Website", link(d.homepage)],
    ]));
    if ((d.level_history || []).length) {
      body.push(h("div", { class: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, d.level_history.map((x) => h("th", {}, String(x.year))))),
        h("tbody", {}, h("tr", {}, d.level_history.map((x) => h("td", {}, x.level)))))));
    }
  } else if (r.status === "not_found") {
    chip = ["Not listed", "warn"];
  }
  return card("Kanalregister", "Credibility: Norwegian Register level (2 leading, 1 approved, 0 not approved, X under discussion).", r, body, { site: "Kanalregister", chip });
}

function sanlicCard(r) {
  const d = r.data || {};
  const body = [];
  let chip;
  if (r.status === "found") {
    chip = d.included ? ["Covered", "good"] : ["Not covered", "warn"];
    body.push(kv([
      ["Included in R&P agreement", d.included ? "Yes" : "No"],
      ["Open access model", d.oa_type],
      ["Explanation", d.explanation],
      ["Publisher", d.publisher],
      ["Agreement period", d.agreement_period],
      ["Agreement details", link(d.agreement_page, "SANLiC agreement page")],
      ["Listed as", d.title],
    ]));
  } else if (r.status === "not_found") {
    chip = ["Not covered", "warn"];
  }
  if (d.title_list) body.push(h("p", { class: "src" }, link(d.title_list, "SANLiC title list (xlsx)")));
  return card("SANLiC", "Whether a SANLiC read-and-publish agreement covers the APC.", r, body, { site: "SANLiC", chip });
}

function siteCard(r) {
  const d = r.data || {};
  const metrics = Object.values(d.metrics || {});
  const body = [];
  if (metrics.length) {
    body.push(h("table", { class: "metrics" },
      h("thead", {}, h("tr", {}, h("th", {}, "Statistic"), h("th", {}, "Value"), h("th", {}, "Read from"))),
      h("tbody", {}, metrics.map((m) => {
        let path = m.url;
        try { path = new URL(m.url).pathname || m.url; } catch { /* keep */ }
        const ctx = m.context.length > 110 ? m.context.slice(0, 110) + "…" : m.context;
        return h("tr", {}, h("td", {}, m.label), h("td", {}, h("strong", {}, m.value)),
          h("td", { class: "ctx", title: m.context }, link(m.url, path), h("br"), `“${ctx}”`));
      }))));
  }
  if ((d.pages_checked || []).length) {
    body.push(h("p", { class: "note" }, "Pages read: ", join(d.pages_checked.map((u) => link(u)), ", ")));
  }
  return card("Journal website", "Days to decision, acceptance rate and APC as stated by the journal.", r, body, { site: "journal site", wide: true });
}

// ------------------------------------------------- older reports
// Sections of a full report, with the name used when telling the user what an older report lacks.
// Keep in step with REPORT_SECTIONS in app/util.py.
export const REPORT_SECTIONS = { scopus: "Scopus", crest: "CREST", kanalregister: "Kanalregister", sanlic: "SANLiC",
  journal_site: "journal statistics", apc: "APC", guidelines: "word and page limits", sjr: "SJR quartile", issn: "ISSN register",
  discontinued: "Scopus discontinued check", hijacked: "hijacked-journal check", retractions: "retractions" };

export function missingSections(report) {
  const s = (report && report.sources) || {};
  if (!Object.keys(s).length || (report.candidates || []).length || report.quick) return [];
  return Object.keys(REPORT_SECTIONS).filter((k) => !s[k]).map((k) => REPORT_SECTIONS[k]);
}

// ------------------------------------------------------- length limits
function limitsCard(report) {
  const r = (report.sources || {}).guidelines;
  if (!r) return null;                         // reports made before this was added
  const d = r.data || {};
  const limits = d.limits || [];
  const body = [];
  if (limits.length) {
    body.push(h("table", { class: "metrics limits" },
      h("thead", {}, h("tr", {}, h("th", {}, "Limit"), h("th", {}, "Value"), h("th", {}, "As written"))),
      h("tbody", {}, limits.map((l) => h("tr", {},
        h("td", {}, l.label, l.section ? h("div", { class: "ctx" }, l.section) : null),
        h("td", {}, h("strong", {}, l.value)),
        h("td", { class: "ctx" }, `“${l.text}”`))))));
    body.push(h("p", { class: "note" }, "Limits often differ by article type; check the row's wording and the section it sits under."));
  }
  if (d.review) {
    body.unshift(kv([["Peer review", [h("strong", {}, d.review.types.join(" · ")), h("div", { class: "ctx" }, `“${d.review.text}”`)]]]));
  }
  const guide = d.guidelines_url || (templateLinks(report).find((l) => /guidelines/i.test(l.label)) || {}).url;
  if (guide && !r.url) body.push(h("p", { class: "src" }, link(guide, "Open the author guidelines")));
  const chip = r.status === "found" ? [limits.length ? `${limits.length} stated` : "No limits stated", "neutral"]
    : r.status === "not_found" ? ["None stated", "neutral"] : undefined;
  return card("Word limits and peer review", "Length limits and the kind of peer review, as stated in the journal's author guidelines.", r, body,
    { site: "author guidelines", wide: true, chip });
}

// ------------------------------------------------------------ warning signs
// Mirrors app/sources/output.py, retractions.py and watchlists.py, and integrity_tiles in app/report.py.
const SCOPUS_POLICY = "https://www.elsevier.com/products/scopus/content/content-policy-and-selection";
const HIJACK_PAGE = "https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/";

export function outputGrowth(countsByYear, today = new Date()) {
  const yearNow = today.getFullYear();
  const counts = {};
  for (const c of countsByYear || []) if (c.year) counts[Number(c.year)] = Number(c.works_count || 0);
  const full = Object.keys(counts).map(Number).filter((y) => y < yearNow).sort((a, b) => a - b);
  if (!full.length) return null;
  const last = full[full.length - 1], baseYear = last - 2, base = counts[baseYear], n = counts[last];
  const ratio = base ? Math.round((n / base) * 10) / 10 : null;
  const flag = ratio && n >= 100 ? (ratio >= 3 ? "surge" : ratio >= 2 ? "rapid" : null) : null;
  let recentTotal = 0;
  for (let y = last - 4; y <= last; y++) recentTotal += counts[y] || 0;
  return { years: full.slice(-6).map((y) => ({ year: y, papers: counts[y] })), last_year: last, last: n,
    base_year: baseYear, base: base ?? null, ratio, flag, recent_total: recentTotal };
}

export function retractionsSummary(message, today = new Date()) {
  const yearNow = today.getFullYear();
  const retracted = new Map(), concerns = new Set();
  for (const item of (message && message.items) || []) {
    for (const u of item["update-to"] || []) {
      const doi = (u.DOI || "").toLowerCase();
      if (!doi) continue;
      const when = (((u.updated || {})["date-parts"] || [[null]])[0] || [null])[0];
      if (u.type === "retraction") retracted.set(doi, Math.max(retracted.get(doi) || 0, when || 0) || null);
      else if (u.type === "expression_of_concern") concerns.add(doi);
    }
  }
  const byYear = {};
  for (const y of retracted.values()) if (y) byYear[y] = (byYear[y] || 0) + 1;
  const recent = [...retracted.values()].filter((y) => y && y >= yearNow - 4).length;
  return { retracted: retracted.size, recent, recent_years: 5, concerns: [...concerns].filter((d) => !retracted.has(d)).length,
    by_year: byYear, capped: ((message && message["total-results"]) || 0) > 1000 };
}

const hostOf = (u) => {
  try { return new URL(/\/\//.test(u) ? u : "http://" + u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
};

/** Sources for the phone's quick check from ref_flags rows (kind 'discontinued' / 'hijacked'). */
export function flagSources(rows, listMeta, issns, urls) {
  if (!listMeta) {
    const skipped = { status: "skipped", data: {}, note: "The warning lists haven't been loaded for the phone yet. On the PC: Settings → Refresh phone lists now." };
    return { discontinued: { ...skipped, url: SCOPUS_POLICY }, hijacked: { ...skipped, url: HIJACK_PAGE } };
  }
  const want = new Set(issns || []);
  const disc = (rows || []).find((r) => r.kind === "discontinued" && (r.issns || []).some((i) => want.has(i)));
  const hosts = new Set((urls || []).map(hostOf).filter(Boolean));
  const fakes = (rows || []).filter((r) => r.kind === "hijacked" && ((r.issns || []).some((i) => want.has(i)) || hosts.has((r.data || {}).host)));
  const used = fakes.some((r) => hosts.has((r.data || {}).host));
  return {
    discontinued: disc ? { status: "found", url: SCOPUS_POLICY, data: { title: disc.title, issns: disc.issns, ...(disc.data || {}) } }
      : { status: "not_found", url: SCOPUS_POLICY, data: {}, note: "Not on Scopus's list of discontinued titles." },
    hijacked: fakes.length ? { status: "found", url: HIJACK_PAGE, data: { fake_site_used: used, fake_urls: fakes.map((r) => r.data.url).slice(0, 10),
      original_url: (fakes.find((r) => r.data.original_url) || { data: {} }).data.original_url || null, original_title: fakes[0].data.original || null } }
      : { status: "not_found", url: HIJACK_PAGE, data: {}, note: "Not on Retraction Watch's list of hijacked journals." },
  };
}

export function retractionsSource(issn, message, error) {
  const url = issn ? `https://search.crossref.org/search/works?q=${issn}&from_ui=yes` : null;
  if (!issn) return { status: "skipped", data: {}, note: "No ISSN to look retractions up with." };
  if (error) return { status: "error", data: {}, url, error };
  return { status: "found", url, data: retractionsSummary(message) };
}

/** Same tiles as integrity_tiles() in app/report.py. */
export function integrityTiles(report) {
  const s = report.sources || {};
  const found = (k) => (s[k] && s[k].status === "found" ? s[k].data || {} : null);
  const tiles = [];
  const d = found("discontinued");
  if (d) tiles.push({ label: "Scopus", tone: "bad", source: "discontinued",
    value: "Discontinued" + (d.when ? ` (${d.when})` : "") + (d.reason ? `: ${d.reason}` : "") });
  const hj = found("hijacked");
  if (hj) tiles.push({ label: "Hijacked journal", tone: hj.fake_site_used ? "bad" : "warn", source: "hijacked",
    value: hj.fake_site_used ? "The web address found is a fake copy" : `Fake copies exist (${(hj.fake_urls || []).length}); use the original site` });
  const oa = ((found("apc") || {}).openalex) || {};
  const g = outputGrowth(oa.counts_by_year);
  const r = found("retractions");
  if (r) {
    const n = r.retracted || 0, recent = r.recent || 0;
    const rate = g && g.recent_total ? recent / g.recent_total : null;
    const tone = n === 0 ? "good" : recent >= 10 || (rate != null && rate >= 0.01) ? "bad" : recent ? "warn" : "neutral";
    tiles.push({ label: "Retracted articles", tone, source: "retractions",
      value: n === 0 ? "None found" : `${n}${r.capped ? "+" : ""} (${recent} in the last ${r.recent_years || 5} years)` });
  }
  if (g && g.flag) tiles.push({ label: "Papers per year", tone: g.flag === "surge" ? "bad" : "warn", source: "openalex",
    value: `${g.last.toLocaleString("en-US")} in ${g.last_year}, ×${g.ratio} since ${g.base_year}` });
  const rv = ((s.guidelines || {}).data || {}).review;
  if (rv) tiles.push({ label: "Peer review", value: rv.types[0], tone: "neutral", source: "guidelines" });
  return tiles;
}

function warningsCard(report) {
  const s = report.sources || {};
  const g = outputGrowth((((s.apc || {}).data || {}).openalex || {}).counts_by_year);
  if (!s.discontinued && !s.hijacked && !s.retractions && !g) return null;   // reports made before these checks
  const st = (src, ok, bad) => !src ? "" : src.status === "found" ? bad(src.data || {}) : src.status === "not_found" ? ok
    : src.status === "error" ? h("span", { class: "err" }, src.error || "failed") : h("span", { class: "ctx" }, src.note || "Not checked");
  const rows = [
    ["Scopus", st(s.discontinued, tag("Not discontinued", "good"), (d) => [tag("Discontinued", "bad"),
      " ", [d.when, d.reason].filter(Boolean).join(" · "), h("div", { class: "ctx" }, "Scopus stopped indexing this journal after re-evaluating it; articles after that date are not indexed.")])],
    ["Hijacked copies", st(s.hijacked, tag("None known", "good"), (d) => [
      tag(d.fake_site_used ? "The address found is fake" : "Fake copies exist", d.fake_site_used ? "bad" : "warn"),
      h("div", { class: "ctx" }, "Fake sites: ", join((d.fake_urls || []).map((u) => u.replace(/^https?:\/\//, "")), ", ")),
      d.original_url ? h("div", {}, "Submit only through the original: ", link(d.original_url, d.original_url.replace(/^https?:\/\//, ""))) : null])],
    ["Retracted articles", st(s.retractions, "", (d) => d.retracted ? [
      h("strong", {}, `${d.retracted}${d.capped ? "+" : ""}`), ` in total, ${d.recent} in the last ${d.recent_years || 5} years`,
      d.concerns ? h("span", { class: "ctx" }, ` · ${d.concerns} expression${d.concerns > 1 ? "s" : ""} of concern`) : null,
      Object.keys(d.by_year || {}).length ? h("div", { class: "ctx" }, "By year: " + Object.entries(d.by_year).map(([y, n]) => `${y}: ${n}`).join(" · ")) : null]
      : "None found" + (d.concerns ? ` (${d.concerns} expression${d.concerns > 1 ? "s" : ""} of concern)` : ""))],
  ].filter(([, v]) => v !== "");
  const body = [kv(rows)];
  if (g) {
    body.push(kv([["Papers per year", h("span", { class: "growth" },
      join(g.years.map((y) => h("span", { class: "nowrap" }, `${y.year}: `, h("strong", {}, y.papers.toLocaleString("en-US")))), " · "))]]));
    if (g.flag) body.push(h("p", { class: g.flag === "surge" ? "err" : "note" },
      `Output went from ${(g.base || 0).toLocaleString("en-US")} in ${g.base_year} to ${g.last.toLocaleString("en-US")} in ${g.last_year} (×${g.ratio}). `
      + "Sudden growth like this often comes before an index re-evaluates a journal."));
  }
  const bad = integrityTiles(report).filter((t) => t.tone === "bad" && t.label !== "Peer review").length;
  const warn = integrityTiles(report).filter((t) => t.tone === "warn").length;
  const chip = bad ? [`${bad} warning${bad > 1 ? "s" : ""}`, "bad"] : warn ? ["Check", "warn"] : ["None found", "good"];
  return card("Warning signs", "Signs an indexed journal may still be a poor choice: dropped from Scopus, fake copies, retractions, sudden growth.",
    { status: "found" }, body, { wide: true, chip });
}

// ------------------------------------------------------------------ APC
const priceText = (p) => (p && typeof p.price === "number" ? `${p.currency || ""} ${p.price.toLocaleString("en-US")}`.trim() : "");

export function apcFromSources(openalexSource, doajResult) {
  const data = {};
  if (openalexSource) {
    data.openalex = { apc_usd: openalexSource.apc_usd ?? null, is_oa: !!openalexSource.is_oa, url: openalexSource.id || null,
      prices: (openalexSource.apc_prices || []).filter((p) => p.price != null).map((p) => ({ price: p.price, currency: p.currency })),
      counts_by_year: (openalexSource.counts_by_year || []).filter((c) => c.year).map((c) => ({ year: c.year, works_count: c.works_count })) };
  }
  if (doajResult) {
    const b = doajResult.bibjson || {};
    const apc = b.apc || {};
    data.doaj = { has_apc: apc.has_apc ?? null, prices: apc.max || [], url: apc.url || (b.ref || {}).oa_statement || null,
      waiver: (b.waiver || {}).has_waiver ?? null };
  }
  return data;
}

export function apcTile(report) {
  const s = report.sources || {};
  const site = (((s.journal_site || {}).data || {}).metrics || {}).apc;
  const a = (s.apc || {}).data || {};
  const covered = (s.sanlic || {}).status === "found" && s.sanlic.data.included;
  let value = null, source = null;
  if (site) { value = site.value; source = "journal_site"; }
  else if (a.doaj) {
    const usd = a.doaj.prices.find((p) => p.currency === "USD") || a.doaj.prices[0];
    value = a.doaj.has_apc === false ? "No APC" : priceText(usd) || null;
    source = "doaj";
  }
  if (!value && a.openalex && a.openalex.apc_usd) { value = `USD ${a.openalex.apc_usd.toLocaleString("en-US")} (list price)`; source = "openalex"; }
  if (!value) return null;
  if (covered && value !== "No APC") value += " · SANLiC covered";
  return { label: "APC", value, tone: covered || value === "No APC" ? "good" : "neutral", source };
}

function apcCard(report) {
  const s = report.sources || {};
  const r = s.apc;
  const site = (((s.journal_site || {}).data || {}).metrics || {}).apc;
  if (!r && !site) return null;               // reports made before APC was added
  const a = (r && r.data) || {};
  const sanl = s.sanlic || {};
  const rows = [
    ["Stated by the journal", site ? [site.value, " ", h("span", { class: "ctx" }, "("), link(site.url, "page"), h("span", { class: "ctx" }, ")")] : ""],
    ["DOAJ", a.doaj ? [a.doaj.has_apc === false ? "No APC: free to publish" : a.doaj.prices.map(priceText).join(" · ") || "Has an APC (amount not listed)",
      a.doaj.waiver ? h("span", { class: "ctx" }, " · waivers available") : null, a.doaj.url ? [" ", link(a.doaj.url, "details")] : null] : ""],
    ["OpenAlex list price", a.openalex ? (a.openalex.prices.length ? a.openalex.prices.map(priceText).join(" · ")
      : a.openalex.apc_usd ? `USD ${a.openalex.apc_usd.toLocaleString("en-US")}` : "Not listed") : ""],
    ["SANLiC agreement", sanl.status === "found"
      ? (sanl.data.included ? `Covered (${sanl.data.oa_type || "R&P"}): no APC or a discount for authors at participating institutions` : "Not covered")
      : sanl.status === "not_found" ? "Not covered" : ""],
  ];
  const card_r = r || { status: "found", data: {} };
  return card("APC (article processing charge)", "What publishing open access costs, by source. List prices can differ from what you are charged.",
    card_r, kv(rows), { chip: (() => { const t = apcTile(report); return t ? [t.value.replace(" · SANLiC covered", ""), t.tone] : null; })() || undefined });
}

// ---------------------------------------------------- templates & guidelines
// Links only, built from the journal's name, publisher and homepage.
const PUBLISHERS = [
  { key: "elsevier", name: "Elsevier", match: /elsevier|academic press|cell press|pergamon/i, host: /sciencedirect|elsevier/,
    templates: "https://www.elsevier.com/researcher/author/policies-and-guidelines/latex-instructions",
    overleaf: "https://www.overleaf.com/latex/templates/tagged/elsevier" },
  { key: "springer", name: "Springer Nature", match: /springer|biomed central|\bbmc\b|nature portfolio|palgrave/i, host: /springer|biomedcentral|nature\.com/,
    templates: "https://www.springernature.com/gp/authors/campaigns/latex-author-support",
    overleaf: "https://www.overleaf.com/gallery/tagged/springer" },
  { key: "wiley", name: "Wiley", match: /wiley|blackwell|hindawi/i, host: /wiley/,
    templates: null, overleaf: "https://www.overleaf.com/gallery/tagged/wiley-official" },
  { key: "tandf", name: "Taylor & Francis", match: /taylor|francis|routledge/i, host: /tandfonline/,
    templates: "https://authorservices.taylorandfrancis.com/publishing-your-research/writing-your-paper/formatting-and-templates/" },
  { key: "sage", name: "SAGE", match: /\bsage\b/i, host: /sagepub/,
    templates: "https://www.sagepub.com/journals/information-for-authors/preparing-your-manuscript" },
  { key: "ieee", name: "IEEE", match: /\bieee\b|institute of electrical/i, host: /ieee/,
    templates: "https://template-selector.ieee.org/" },
  { key: "mdpi", name: "MDPI", match: /\bmdpi\b/i, host: /mdpi\.com/, templates: "https://www.mdpi.com/authors/layout" },
  { key: "frontiers", name: "Frontiers", match: /frontiers/i, host: /frontiersin/, templates: "https://www.frontiersin.org/guidelines/author-guidelines" },
  { key: "oup", name: "Oxford University Press", match: /oxford university press|\boup\b/i, host: /academic\.oup\.com/,
    templates: "https://academic.oup.com/pages/for-authors/journals/preparing-and-submitting-your-manuscript" },
];

export function journalGuidelinesUrl(homepage) {
  let u;
  try { u = new URL(homepage); } catch { return null; }
  const seg = u.pathname.split("/").filter(Boolean);
  const after = (name) => (seg.indexOf(name) >= 0 ? seg[seg.indexOf(name) + 1] : null);
  const host = u.hostname;
  if (/sciencedirect\.com$/.test(host) && after("journal")) return `https://www.sciencedirect.com/journal/${after("journal")}/publish/guide-for-authors`;
  if (/journals\.elsevier\.com$/.test(host) && seg[0]) return `https://www.sciencedirect.com/journal/${seg[0]}/publish/guide-for-authors`;
  if (/springer\.com$/.test(host)) { const m = /\/journal\/(\d+)/.exec(u.pathname); if (m) return `https://link.springer.com/journal/${m[1]}/submission-guidelines`; }
  if (/mdpi\.com$/.test(host) && after("journal")) return `https://www.mdpi.com/journal/${after("journal")}/instructions`;
  if (/tandfonline\.com$/.test(host)) {
    const code = after("journals") || after("toc") || after("loi") || new URLSearchParams(u.search).get("journalCode");
    if (code) return `https://www.tandfonline.com/action/authorSubmission?show=instructions&journalCode=${code}`;
  }
  if (/frontiersin\.org$/.test(host) && after("journals")) return `https://www.frontiersin.org/journals/${after("journals")}/for-authors/author-guidelines`;
  if (/sagepub\.com$/.test(host) && after("home")) return `https://journals.sagepub.com/author-instructions/${after("home").toUpperCase()}`;
  if (/onlinelibrary\.wiley\.com$/.test(host) && after("journal")) return `https://onlinelibrary.wiley.com/page/journal/${after("journal")}/homepage/forauthors.html`;
  return null;
}

export function templateLinks(report) {
  const id = report.identity || {};
  const s = report.sources || {};
  const data = (k) => ((s[k] && s[k].status === "found" && s[k].data) || {});
  const title = reportTitle(report);
  const publisher = id.publisher || data("scopus").publisher || data("crest").publisher || data("kanalregister").publisher || "";
  const homepage = id.homepage || data("scopus").homepage || data("kanalregister").homepage || (data("journal_site").homepage) || "";
  let host = "";
  try { host = new URL(homepage).hostname; } catch { /* no homepage */ }
  const pub = PUBLISHERS.find((p) => p.match.test(publisher) || (host && p.host.test(host)));
  const links = [];
  const guide = journalGuidelinesUrl(homepage);
  if (guide) links.push({ label: "Author guidelines for this journal", note: "templates are usually linked here", url: guide });
  else if (homepage) links.push({ label: "Journal homepage", note: "look for 'Guide for authors' or 'Submission guidelines'", url: homepage });
  if (pub && pub.templates) links.push({ label: `${pub.name} templates and formatting`, note: "the publisher's Word/LaTeX templates", url: pub.templates });
  if (pub && pub.overleaf) links.push({ label: `${pub.name} templates on Overleaf`, note: "official LaTeX templates", url: pub.overleaf });
  if (title) {
    links.push({ label: "Search Overleaf for this journal's template", note: "LaTeX, via a web search of Overleaf's gallery",
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:overleaf.com/latex/templates "${title}"`)}` });
    links.push({ label: "Citation style (Zotero / Mendeley / EndNote)", note: "the journal's reference style, if listed",
      url: `https://www.zotero.org/styles?q=${encodeURIComponent(title)}` });
  }
  return links;
}

function templatesCard(report) {
  const links = templateLinks(report);
  if (!links.length) return null;
  return h("article", { class: "card templates" },
    h("header", {}, h("h3", {}, "Templates & author guidelines")),
    h("p", { class: "purpose" }, "Where to get this journal's manuscript template and reference style."),
    h("ul", { class: "tlinks" }, links.map((l) => h("li", {}, link(l.url, l.label), l.note && h("span", { class: "ctx" }, ` (${l.note})`)))));
}

// The two quartile rankings (SJR, then CiteScore) lead, side by side; "Indexed in Scopus" goes last.
const isQuartileTile = (g) => g.source === "sjr" || /^CiteScore/.test(g.label);

export function orderGlance(glance) {
  const all = glance || [];
  const quart = all.filter(isQuartileTile).sort((a, b) => (a.source === "sjr" ? 0 : 1) - (b.source === "sjr" ? 0 : 1));
  const rest = all.filter((g) => !isQuartileTile(g));
  const last = rest.filter((g) => g.label === "Indexed in Scopus");
  return { quart, rest: [...rest.filter((g) => g.label !== "Indexed in Scopus"), ...last] };
}

export function glanceTiles(glance) {
  const tile = (g) => h("div", { class: `tile ${g.tone}` },
    h("div", { class: "l" }, g.label), h("div", { class: "v" }, g.value),
    h("div", { class: "s" }, { sjr: "SCImago", journal_site: "journal site", issn: "ISSN register", discontinued: "Scopus list",
      hijacked: "Retraction Watch", retractions: "Crossref", openalex: "OpenAlex", guidelines: "author guidelines" }[g.source] || g.source.replace("_", " ")));
  const { quart, rest } = orderGlance(glance);
  return h("div", { class: "glance" }, [...quart, ...rest].map(tile));
}

// opts: { saved: bool, onStar: () => void, extra: Node } — the star button appears when onStar is given.
export function renderReport(report, opts = {}) {
  const id = report.identity || {};
  const s = report.sources;
  const meta = join([
    (id.issns || []).length ? `ISSN ${id.issns.join(", ")}` : "",
    id.publisher, id.country,
    id.homepage ? link(id.homepage, "homepage") : "",
  ].filter(Boolean));
  return h("div", { class: "report" },
    h("div", { class: "identity" },
      h("div", { class: "id-row" }, h("h2", {}, reportTitle(report)),
        opts.onStar && h("button", { type: "button", class: `star ${opts.saved ? "on" : ""}`, onclick: opts.onStar,
          "aria-pressed": opts.saved ? "true" : "false", title: opts.saved ? "Remove from saved journals" : "Save this journal" },
          opts.saved ? "★ Saved" : "☆ Save journal")),
      h("div", { class: "meta" }, meta), opts.extra || null),
    glanceTiles(report.glance),
    report.timings && Object.keys(report.timings).length > 0 && h("p", { class: "timings" },
      "Time taken: " + Object.entries(report.timings).map(([k, v]) => `${{ scopus: "Scopus", crest: "CREST", sanlic: "SANLiC", kanalregister: "Kanalregister", journal_site: "journal site", apc: "APC", guidelines: "author guidelines", sjr: "SCImago", issn: "ISSN register", discontinued: "Scopus list", hijacked: "hijacked list", retractions: "Crossref" }[k] || k} ${v} s`).join(" · ")),
    h("div", { class: "cards" },
      sjrCard(s.sjr), s.scopus ? scopusCard(s.scopus) : s.scimago ? scimagoCard(s.scimago) : null, warningsCard(report), issnCard(s.issn), crestCard(s.crest), kanalCard(s.kanalregister), sanlicCard(s.sanlic), siteCard(s.journal_site), limitsCard(report), apcCard(report), templatesCard(report)));
}

export function renderCandidates(query, candidates, onPick) {
  return h("div", { class: "candidates-box" },
    h("h2", {}, `Several journals match “${query}”`),
    h("p", { class: "note" }, "Choose one (from SCImago):"),
    h("ul", { class: "candidates" }, candidates.map((c) =>
      h("li", {}, h("button", { type: "button", onclick: () => onPick(c) },
        c.title, h("small", {}, [c.country, c.publisher].filter(Boolean).join(" · ")))))));
}


// ------------------------------------------------------------- phone lists
// The phone gets Scopus data through a Supabase Edge Function (it holds the
// Elsevier API key) and searches the CREST and SANLiC lists the PC loads into
// Supabase, then builds a report in the same shape as the PC's.

export function normaliseTitle(v) {
  if (!v) return "";
  let s = v.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/&/g, " and ").replace(/,\s*the\s*$/, "").replace(/^the\s+/, "");
  return s.replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

export function normaliseIssn(v) {
  const m = /^\s*(\d{4})[-\s]?(\d{3}[\dXx])\s*$/.exec(v || "");
  return m ? `${m[1]}-${m[2].toUpperCase()}` : null;
}

const SANLIC_PAGES = {
  ELSEVIER: "sciencedirect-elsevier", "TAYLOR & FRANCIS": "taylor-francis", SPRINGER: "springer", WILEY: "wiley",
  SAGE: "sage-publishing", OUP: "oxford-university-press-journals", CUP: "cambridge-university-press", EMERALD: "emerald",
  BENTHAM: "bentham-science-publishers-2", ACS: "american-chemical-society-acs", ACM: "association-for-computing-machinery-acm",
  IOP: "iopscience-extra", RSC: "royal-society-of-chemistry", AIP: "american-institute-of-physics-2",
  "ROYAL SOCIETY": "royal-society", "THE COMPANY OF BIOLOGIST": "the-company-of-biologists",
  "THE COMPANY OF BIOLOGISTS": "the-company-of-biologists",
};

const loadedNote = (meta) => meta ? `From the ${meta.version || "current"} list, loaded ${new Date(meta.refreshed_at).toLocaleDateString()}.` : null;

// --- Scopus (Elsevier Serial Title API), same parsing as app/sources/scopus.py
const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const num = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
export const scopusQuartile = (p) => (p == null ? null : p >= 75 ? "Q1" : p >= 50 ? "Q2" : p >= 25 ? "Q3" : "Q4");

export function scopusEntries(payload) {
  const resp = (payload && payload["serial-metadata-response"]) || {};
  return asList(resp.entry).filter((e) => e && !e.error && (e["dc:title"] || e["source-id"]));
}

function issnsOf(e) {
  return [e["prism:issn"], e["prism:eIssn"]].map(normaliseIssn).filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
}

export function scopusCandidates(items) {
  return items.map((e) => ({ source_id: issnsOf(e)[0], title: e["dc:title"] || "", publisher: e["dc:publisher"] || null, country: null }))
    .filter((c) => c.source_id);
}

export function parseScopusEntry(e, limited = false) {
  const subjects = Object.fromEntries(asList(e["subject-area"]).filter((x) => x["@code"]).map((x) => [String(x["@code"]), x.$]));
  const links = Object.fromEntries(asList(e.link).map((l) => [l["@ref"], l["@href"]]));
  const cs = e.citeScoreYearInfoList || {};
  let citescore = cs.citeScoreCurrentMetric != null ? { year: num(cs.citeScoreCurrentMetricYear), value: num(cs.citeScoreCurrentMetric) } : null;
  const tracker = cs.citeScoreTracker != null ? { year: num(cs.citeScoreTrackerYear), value: num(cs.citeScoreTracker) } : null;
  const ranks = [];
  const complete = asList(cs.citeScoreYearInfo).filter((y) => (y["@status"] || "").toLowerCase() === "complete")
    .sort((a, b) => num(b["@year"]) - num(a["@year"]));
  if (complete.length) {
    const year = num(complete[0]["@year"]);
    for (const il of asList(complete[0].citeScoreInformationList)) {
      for (const info of asList(il.citeScoreInfo)) {
        if ((info.docType || "all") !== "all") continue;
        if (!citescore || citescore.year === year) citescore = { year, value: num(info.citeScore) };
        for (const r of asList(info.citeScoreSubjectRank)) {
          const p = num(r.percentile);
          ranks.push({ subject: subjects[String(r.subjectCode)] || String(r.subjectCode), code: String(r.subjectCode), year,
            rank: r.rank, percentile: p, quartile: scopusQuartile(p) });
        }
      }
    }
  }
  ranks.sort((a, b) => (b.percentile || 0) - (a.percentile || 0));
  const sjr = asList((e.SJRList || {}).SJR).map((x) => ({ year: num(x["@year"]), value: num(x.$) }))
    .filter((x) => x.year && x.value != null).sort((a, b) => b.year - a.year)[0] || null;
  const start = e.coverageStartYear, end = e.coverageEndYear;
  return {
    title: e["dc:title"] || "", publisher: e["dc:publisher"] || null, source_id: e["source-id"] ? String(e["source-id"]) : null,
    type: e["prism:aggregationType"] || null, issns: issnsOf(e), subjects: Object.values(subjects),
    citescore, citescore_tracker: tracker, subject_ranks: ranks,
    best_quartile: ranks.length ? ranks[0].quartile : null, best_percentile: ranks.length ? ranks[0].percentile : null,
    sjr, coverage: start && end ? `${start}-${end}` : null, coverage_last_year: num(end),
    homepage: links.homepage || null, scopus_url: links["scopus-source"] || null,
    ranks_unavailable: !ranks.length && (limited || citescore != null),
  };
}

function scopusSource(d, note, error) {
  const url = (d && d.scopus_url) || "https://www.scopus.com/sources";
  if (error) return { status: "error", url, data: {}, error };
  if (!d) return { status: "not_found", url, data: {}, note: "Not in Scopus, so the journal is not (or no longer) indexed there." };
  return { status: "found", url, data: d, note };
}

function crestSource(r, meta, title) {
  const url = "https://db.crest.sun.ac.za/zapublications/";
  if (!r) return { status: "not_found", url, data: { eligible: false },
    note: "Not on the DHET-approved journal list, so articles are not eligible for subsidy. " + (loadedNote(meta) || "") };
  const eligible = /eligible for subsidy|^active$/i.test(r.status || "");
  return { status: "found", url, note: loadedNote(meta), data: {
    title: r.title, publisher: r.publisher, issn: r.issn, eissn: r.eissn, journal_id: r.key,
    status: r.status || "Listed", eligible, reason: r.reason } };
}

function sanlicSource(r, meta) {
  const url = "https://sanlic.ac.za/read-and-publish-agreements/";
  if (!r) return { status: "not_found", url, data: { included: false, title_list: meta && meta.source_url },
    note: "Not on SANLiC's list of journals covered by R&P agreements; the APC is not covered by SANLiC. " + (loadedNote(meta) || "") };
  const page = SANLIC_PAGES[(r.publisher || "").trim().toUpperCase()];
  return { status: "found", url, note: loadedNote(meta), data: {
    title: r.title, included: r.included, oa_type: r.oa_type, explanation: r.explanation, publisher: r.publisher,
    agreement_page: page ? `https://sanlic.ac.za/${page}/` : null, title_list: meta && meta.source_url } };
}

export function quickReport(query, { scopus, scopusNote, scopusError, crest, sanlic, lists, issns, title, apc, sjr, issn, homepage, warnings }) {
  const meta = Object.fromEntries((lists || []).map((l) => [l.key, l]));
  const sj = scopusSource(scopus, scopusNote, scopusError);
  const kanalTerm = (issns || [])[0] || title || query;
  const sources = {
    scopus: sj,
    crest: crestSource(crest, meta.crest, title),
    sanlic: sanlicSource(sanlic, meta.sanlic),
    kanalregister: { status: "skipped", data: {},
      url: `https://kanalregister.hkdir.no/en/sok?option=journals&input=${encodeURIComponent(kanalTerm)}`,
      note: "Kanalregister builds its pages in a browser, so it is checked by your PC. Open it here, or get the full report from your PC." },
    apc: apc && Object.keys(apc).length ? { status: "found", data: apc } : { status: apc ? "not_found" : "skipped", data: {},
      note: apc ? "Neither OpenAlex nor DOAJ lists an APC for this journal." : null },
    journal_site: { status: "skipped", data: {},
      note: "Decision times, acceptance rate and APC come from the publisher's site, which your PC reads. Get the full report from your PC." },
    guidelines: { status: "skipped", data: {},
      note: "Word and page limits are read from the journal's author guidelines by your PC. Get the full report from your PC, or open the guidelines from the Templates card." },
    sjr: sjrSource(sjr, meta.sjr),
  };
  if (issn) sources.issn = issn;
  const glance = [];
  let indexed = null;
  const st = sjrTile(sources.sjr);
  if (st) glance.push(st);
  const it = issnTile(sources.issn);
  if (it) glance.push(it);
  if (sj.status === "found") {
    const d = sj.data;
    const last = d.coverage_last_year || (d.citescore && d.citescore.year);
    indexed = { label: "Indexed in Scopus", value: d.coverage ? `Coverage ${d.coverage}` : "Listed",
      tone: last >= new Date().getFullYear() - 2 ? "good" : "warn", source: "scopus" };
    if (d.citescore && d.citescore.value != null) {
      const extra = d.best_quartile && d.best_percentile != null ? ` (${d.best_quartile}, ${Math.round(d.best_percentile)}th percentile)` : "";
      glance.push({ label: d.citescore.year ? `CiteScore ${d.citescore.year} (not SJR)` : "CiteScore (not SJR)", value: `${d.citescore.value.toFixed(1)}${extra}`,
        tone: { Q1: "good", Q2: "good", Q3: "warn", Q4: "bad" }[d.best_quartile] || "neutral", source: "scopus" });
    }
    if (d.sjr && !st) glance.push({ label: `SJR ${d.sjr.year}`, value: d.sjr.value.toFixed(3), tone: "neutral", source: "scopus" });
  } else if (sj.status === "not_found") {
    indexed = { label: "Indexed in Scopus", value: "Not found", tone: "bad", source: "scopus" };
  }
  const c = sources.crest;
  glance.push(c.status === "found" ? { label: "DHET subsidy", value: c.data.status, tone: c.data.eligible ? "good" : "bad", source: "crest" }
    : { label: "DHET subsidy", value: "Not on approved list", tone: "bad", source: "crest" });
  const n = sources.sanlic;
  glance.push(n.status === "found" ? { label: "SANLiC APC agreement", value: (n.data.included ? "Covered" : "Not covered") + (n.data.oa_type ? ` (${n.data.oa_type})` : ""), tone: n.data.included ? "good" : "warn", source: "sanlic" }
    : { label: "SANLiC APC agreement", value: "Not covered", tone: "warn", source: "sanlic" });
  const t = apcTile({ sources });
  if (t) glance.push(t);
  Object.assign(sources, warnings || {});
  const extra = integrityTiles({ sources });
  const alerts = extra.filter((x) => x.tone === "bad" || x.tone === "warn");
  glance.splice(glance.filter((x) => x.source === "sjr" || /^CiteScore/.test(x.label)).length, 0, ...alerts);
  glance.push(...extra.filter((x) => !alerts.includes(x)));
  if (indexed) glance.push(indexed);
  return {
    query, quick: true, candidates: [], glance, sources,
    identity: { title: title || query, issns: issns || [], publisher: sj.data.publisher || (c.data && c.data.publisher),
      country: sj.data.country || (issn && issn.data && issn.data.country) || null, homepage: sj.data.homepage || homepage || null },
  };
}


// ------------------------------------------------------- saved journals
export function journalKey(report) {
  const id = report.identity || {};
  const issns = (id.issns || []).map(normaliseIssn).filter(Boolean).sort();
  return issns.length ? issns[0] : "t:" + normaliseTitle(id.title || report.query || "");
}

/** The saved entry (from `saved`, a list of {uid, issns, title}) that matches this report, if any. */
export function findSaved(saved, report) {
  const id = report.identity || {};
  const want = new Set((id.issns || []).map(normaliseIssn).filter(Boolean));
  const t = normaliseTitle(id.title || report.query || "");
  return (saved || []).find((x) => (x.issns || []).some((i) => want.has(i)) || (!want.size && t && normaliseTitle(x.title) === t)) || null;
}

/** One table row of headline values from a report. */
export function summarise(report) {
  const s = report.sources || {};
  const found = (k) => (s[k] && s[k].status === "found" ? s[k].data : null);
  const sc = found("scopus");
  const sm = found("scimago");
  const sj = found("sjr");
  const cr = s.crest || {};
  const kn = found("kanalregister");
  const sn = s.sanlic || {};
  const m = ((s.journal_site || {}).data || {}).metrics || {};
  const apc = apcTile(report);
  const eligible = cr.status === "found" && cr.data.eligible;
  return {
    sjr: sj ? (sj.sjr != null ? Number(sj.sjr).toFixed(3) : "") : sm && sm.sjr ? String(sm.sjr.value ?? "") : "",
    sjr_quartile: (sj && sj.quartile) || (sm && sm.sjr && sm.sjr.best_quartile) || null,
    citescore: sc && sc.citescore && sc.citescore.value != null ? `${sc.citescore.value}${sc.best_quartile ? ` ${sc.best_quartile}` : ""}`
      : "",
    quartile: (sc && sc.best_quartile) || null,
    dhet: cr.status === "found" ? [eligible ? "Eligible" : cr.data.status, eligible ? "good" : "bad"]
      : cr.status === "not_found" ? ["Not on list", "bad"] : ["", "neutral"],
    sanlic: sn.status === "found" ? [sn.data.included ? "Covered" : "Not covered", sn.data.included ? "good" : "warn"]
      : sn.status === "not_found" ? ["Not covered", "warn"] : ["", "neutral"],
    level: kn ? (kn.ceased ? `${kn.level || "?"} (ceased)` : kn.level ? `Level ${kn.level}` : "Listed") : (s.kanalregister || {}).status === "not_found" ? "Not listed" : "",
    apc: apc ? apc.value.replace(" · SANLiC covered", "") : "",
    first_decision: m.first_decision ? m.first_decision.value : "",
    acceptance_rate: m.acceptance_rate ? m.acceptance_rate.value : "",
    quick: !!report.quick,
  };
}

export function renderSaved(saved, onOpen, onRemove) {
  if (!saved.length) {
    return h("div", { class: "saved" }, h("h2", {}, "Saved journals"),
      h("p", { class: "note" }, "None yet. Open a journal's report and tap ☆ Save journal to keep it here. Saved journals stay when history is cleared and sync between the PC and phone."));
  }
  const dateFmt = (t) => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const cell = (v, label) => h("td", { "data-label": label || null }, v || h("span", { class: "ctx" }, "–"));
  const chip = ([text, tone]) => (text ? tag(text, tone) : null);
  return h("div", { class: "saved" },
    h("h2", {}, `Saved journals (${saved.length})`),
    h("div", { class: "scroll" }, h("table", { class: "saved-table" },
      h("thead", {}, h("tr", {}, ["Journal", "SJR", "CiteScore", "DHET", "SANLiC", "Norway", "APC", "1st decision", "Acceptance", "Checked", ""]
        .map((t) => h("th", {}, t)))),
      h("tbody", {}, saved.map((item) => {
        const r = summarise(item.report || {});
        return h("tr", { class: "saved-row", onclick: () => onOpen(item), tabindex: "0",
          onkeydown: (e) => { if (e.key === "Enter") onOpen(item); } },
          h("td", { class: "j" }, h("b", {}, item.title), h("small", {}, (item.issns || [])[0] || "")),
          cell((r.sjr || r.sjr_quartile) && h("span", {}, r.sjr, r.sjr_quartile ? tag(r.sjr_quartile, quartileTone(r.sjr_quartile)) : null), "SJR"),
          cell(r.citescore && h("span", {}, r.citescore.replace(/ Q\d$/, ""), r.quartile ? tag(r.quartile, quartileTone(r.quartile)) : null), "CiteScore"),
          cell(chip(r.dhet), "DHET"), cell(chip(r.sanlic), "SANLiC"), cell(r.level, "Norway"), cell(r.apc, "APC"),
          cell(r.first_decision, "1st decision"), cell(r.acceptance_rate, "Acceptance"),
          cell(dateFmt((item.report && item.report.created_at) || item.updated_at) + (r.quick ? " (quick)" : ""), "Checked"),
          h("td", { class: "x" }, h("button", { type: "button", class: "unsave", title: "Remove from saved", "aria-label": "Remove from saved",
            onclick: (e) => { e.stopPropagation(); onRemove(item); } }, "✕")));
      })))),
    h("p", { class: "note" }, "Click a journal for its full report. Starred journals keep their newest full report automatically."));
}
