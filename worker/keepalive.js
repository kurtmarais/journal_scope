// Journal Scope: the phone app's Worker.
//
// Requests are answered from the static files in web/ (the "assets"); this script
// only adds a scheduled job. Supabase's free plan pauses a project after about a
// week without activity, so every few days the job makes one small database read
// in the journal_scope project. Row-level security returns nothing to it (it isn't
// signed in), but the request still counts as activity.
//
// Needs two variables in Cloudflare (Worker -> Settings -> Variables and Secrets):
//   SUPABASE_URL   https://<project>.supabase.co
//   SUPABASE_KEY   the publishable key (sb_publishable_...), the same one the phone uses

export async function ping(env, fetchImpl = fetch) {
  const url = (env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.SUPABASE_KEY || "";
  if (!url || !key) return { ok: false, status: 0, note: "SUPABASE_URL or SUPABASE_KEY is not set on the Worker" };
  const resp = await fetchImpl(`${url}/rest/v1/ref_lists?select=key&limit=1`, {
    headers: { apikey: key, Accept: "application/json" },
  });
  return { ok: resp.ok, status: resp.status };
}

export default {
  fetch(request, env) {
    return env.ASSETS.fetch(request);   // everything is a static file
  },
  async scheduled(event, env, ctx) {
    const result = await ping(env);
    console.log(`Supabase keep-alive: ${result.ok ? "ok" : "FAILED"} (HTTP ${result.status})${result.note ? " - " + result.note : ""}`);
    if (!result.ok) throw new Error(`Supabase keep-alive failed (HTTP ${result.status})`);   // shows as a failed cron run
  },
};
