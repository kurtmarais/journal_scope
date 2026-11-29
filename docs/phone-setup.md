# Phone setup

The phone app checks journals **on its own**, even with the PC off:

- **Scopus:** CiteScore, quartile and percentile per subject, SJR, coverage, through a small Supabase **Edge Function** that holds your Elsevier API key (the phone never sees the key)
- **CREST's DHET-approved master list:** subsidy status and reason (a list the PC loads into Supabase about weekly)
- **SANLiC's R&P title list:** APC agreement coverage (likewise)
- **SCImago's SJR ranking:** the SJR quartile per subject category (likewise; the PC's copy is renewed monthly)

Three things still need the PC, because they need a browser engine: the **Kanalregister level**, the **journal website statistics** (decision times, acceptance rate, APC) and the **word and page limits** from the author guidelines. The phone report links to Kanalregister so you can open it yourself, and **Get full report from my PC** queues the complete check for when the PC is on.

```
 PC (Journal Scope)  <── sync ──>  Supabase (your project)  <── sync ──>  Phone app
 runs the lookups                   reports + requests                (static files on Cloudflare)
```

- **Checking on the phone:** type a title or ISSN and tap **Check journal**. The result is instant and comes from the lists. If a title matches several journals you choose one. An ISSN is also looked up in the ISSN register, so the journal is found under both its print and online ISSN (this needs the latest `discover` function; redeploy it after updating).
- **Saved journals:** tap **☆ Save journal** on any report. **★ Saved journals** (above the report list) shows them in a table; tap one for its report. They are kept in Supabase, so clearing history or reinstalling the app doesn't lose them, and the PC shows the same list.
- **Finding journals:** the second search bar lists journals for a keyword, by title or by what they publish (scope), each with its DHET and SANLiC status. Tap one for its check.
- **Full report:** tap **Get full report from my PC**. The PC picks it up within 20 seconds when Journal Scope is running there (the tray counts); otherwise it waits until the PC is next on. Full reports appear in the phone's list.
- **Older reports** (made before a new section was added) can be updated without searching again: **Update N older reports on my PC** on the home screen, or **Update this report on my PC** on one report. The PC runs them again and replaces them in place.
- **Reports** checked on the PC appear on the phone within about 20 seconds.
- **Deleting** a report on either device removes it from both.

Journal Scope uses its **own Supabase project** (`journal_scope`), separate from Sidebar's. The steps match the Sidebar phone setup.

## 1. Create the database tables (one time)

1. In Supabase, open the **journal_scope** project, then **SQL Editor**, then **New query**.
2. Paste the contents of [`supabase/migrations/20261103090000_journal_scope.sql`](../supabase/migrations/20261103090000_journal_scope.sql) and click **Run**.
3. New query again: paste [`supabase/migrations/20261104090000_reference_lists.sql`](../supabase/migrations/20261104090000_reference_lists.sql) and click **Run**.
4. New query again: paste [`supabase/migrations/20261105090000_saved_journals.sql`](../supabase/migrations/20261105090000_saved_journals.sql) and click **Run** (saved/starred journals).
5. New query again: paste [`supabase/migrations/20261108090000_sjr_list.sql`](../supabase/migrations/20261108090000_sjr_list.sql) and click **Run** (SJR quartiles on the phone).
6. New query again: paste [`supabase/migrations/20261129090000_warning_lists.sql`](../supabase/migrations/20261129090000_warning_lists.sql) and click **Run** (Scopus-discontinued and hijacked-journal warnings on the phone).

This creates `journal_reports`, `journal_requests`, `journal_saved` and the list tables (`ref_crest`, `ref_sanlic`, `ref_sjr`, `ref_flags`, `ref_lists`) with row-level security. A signed-in account can only see or change its own rows, and signed-out requests get nothing. It is safe to run again.

## 2. Create your account and lock sign-ups (one time)

This project has its own users, so create an account here even if you have one in Sidebar's project. The same email and password can be reused.

1. **Authentication → Users → Add user → Create new user**, with **Auto Confirm User** ticked.
2. **Authentication → Sign In / Providers**: keep **Email** on and turn **off** "Allow new users to sign up".

## 3. Scopus lookups for the phone (one time)

1. Get a free Elsevier API key at https://dev.elsevier.com/apikey/manage (sign in, **Create API Key**). The same key goes in the desktop app (⚙ Settings → **API keys (Scopus, OpenAlex)…**).
2. In Supabase: **Edge Functions → Secrets** (or Project Settings → Edge Functions): add `ELSEVIER_API_KEY` with your key. If your library gave you an institution token, add it as `ELSEVIER_INSTTOKEN`.
3. **Edge Functions → Deploy a new function → Via Editor**. Name it exactly `scopus`, replace the sample code with the contents of [`supabase/functions/scopus/index.ts`](../supabase/functions/scopus/index.ts), and click **Deploy**. Leave "Verify JWT" on, so only you (signed in) can use it.

4. Deploy a second function the same way for **Find journals**, ISSN lookups in the ISSN register and retraction counts: name it exactly `discover`, with the contents of [`supabase/functions/discover/index.ts`](../supabase/functions/discover/index.ts). It uses the same `ELSEVIER_API_KEY` secret. Optionally add an `OPENALEX_API_KEY` secret (free from https://openalex.org/settings/api); without it OpenAlex still works but shares a small daily allowance with everyone else using Supabase's servers.

CiteScore quartiles need institutional access. Elsevier grants it to requests from your university's network, and the Edge Function runs in Supabase's cloud, so without an institution token the phone shows CiteScore but says the subject ranks weren't available. The desktop app on the university network or VPN gets them with the key alone.

## 4. Turn on sync on the PC

**Project Settings → API Keys** in the journal_scope project gives the **Project URL** (`https://<something>.supabase.co`) and the **publishable key** (`sb_publishable_…`). Never use the secret or service_role key.

⚙ **Settings** (bottom left of the window) → **Phone sync…**. Enter that URL and key, your email and password, then click **Sign in and sync**.

- The password is used once and not stored. The sign-in token is encrypted with Windows data protection for your account.
- The bottom of the history panel shows **Synced HH:MM**.
- The first sync loads the three lists (a few minutes; SCImago's has about 30,000 journals). After that they reload about weekly; **Settings → Refresh phone lists now** forces it. The status line says when it is done or which list failed.
- Tick **Start with Windows** in Settings so full-report requests are handled whenever the PC is on.

## 5. Put the phone app online with Cloudflare (one time)

1. https://dash.cloudflare.com → **Workers & Pages → Create → Import a repository** → choose `journal_scope`.
2. Branch: `claude/upbeat-cerf-mntinq` (or `main` once merged). Leave the build command empty; the deploy command is `npx wrangler deploy` (it reads `wrangler.jsonc`, which serves `web/`).
3. In the Worker's **Settings → Build**, on the **Production** tab:
   - **Disable builds** must be **off**. When it is on, pushes are ignored and **Retry** only rebuilds the old commit.
   - Under **Variables and secrets**, add `SKIP_DEPENDENCY_INSTALL` = `1`. Without it, Cloudflare installs the desktop app's Python packages (PySide6 and Playwright, several hundred MB) before every build. Variables on the **Previews Base** tab don't apply to production builds.
4. Keep Supabase from pausing: Supabase's free plan pauses a project after about a week without activity. The Worker pings it every three days if it knows where to: in the Worker's **Settings → Variables and Secrets** (the runtime ones, not the build ones), add `SUPABASE_URL` (the Project URL) and `SUPABASE_KEY` (the publishable key, `sb_publishable_…`). Each ping appears under the Worker's **Logs** / cron events as `Supabase keep-alive: ok`.
5. Deploy. You get an address like `https://journal-scope.<you>.workers.dev`. Every push to that branch redeploys it; the build log should end with asset files being uploaded and `Success! Build completed`.

Optional: protect the address with **Zero Trust → Access** (allow only your email), as with Sidebar.

## 6. Install it on the phone

1. Open the workers.dev address in Safari.
2. Enter the project URL and publishable key. To skip this step, put them in `web/config.js` and push.
3. Sign in with your Supabase email and password.
4. **Share → Add to Home Screen**.

Home-screen apps keep their own storage, separate from Safari, so sign in again after adding it.

## Privacy summary

| Where | What's there |
|---|---|
| Supabase | Your reports, pending requests and the CREST, SANLiC and SCImago lists, readable only by your account; your Elsevier API key as an Edge Function secret. |
| Cloudflare | Only the app's own files. Reports never pass through it; the phone talks to Supabase directly. |
| Phone | A copy of your reports and the sign-in token, in the app's own storage. **Sign out** removes them. |
| PC | Report history (`%APPDATA%\JournalScope\journal_scope.db`), settings and logs. |

The phone app loads no third-party scripts, fonts or trackers, and its security headers (`web/_headers`) only allow connections to Supabase. Scopus requests go phone → your Edge Function → Elsevier.

## If you ran the setup in Sidebar's project earlier

An earlier version used Sidebar's Supabase project. If you ran the Journal Scope SQL there, remove it: in **Sidebar's** project, **SQL Editor**, run the following. It only touches Journal Scope's tables; Sidebar's `boards` and `cards` are unaffected.

```sql
drop table if exists public.journal_reports;
drop table if exists public.journal_requests;
drop table if exists public.journal_saved;
drop table if exists public.ref_scimago, public.ref_crest, public.ref_sanlic, public.ref_lists;
drop function if exists public.journal_scope_newest_wins();
```

If the desktop app was already signed in to Sidebar's project: tray → **Phone sync…** → **Sign out**, then sign in with the journal_scope project's URL and key. On the phone, **Sign out**, tap **Change project** on the sign-in screen, and enter the journal_scope project's URL and key.
