// ============================================================
// GET /api/config — ข้อมูลตั้งค่าสาธารณะ + องค์กรของ subdomain นี้ (multi-tenant)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

export async function onRequestGet(context) {
  const { env, data } = context;
  const reqOrg = (data && data.reqOrg) || "";
  let orgName = "";
  let orgs = [];
  if (env.DB) {
    try {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS orgs (code TEXT PRIMARY KEY, name TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')))").run();
      try { const ui = await env.DB.prepare("PRAGMA table_info(users)").all(); const uh = new Set((ui.results||[]).map((r)=>r.name)); if (!uh.has("org")) { try { await env.DB.prepare("ALTER TABLE users ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} } } catch (e) {}
      orgs = (await env.DB.prepare("SELECT code,name FROM orgs ORDER BY code").all()).results || [];
      if (reqOrg) {
        const o = await env.DB.prepare("SELECT name FROM orgs WHERE code=?").bind(reqOrg).first();
        if (o) orgName = o.name || "";
      }
    } catch (e) {}
  }
  return jsonResponse({
    googleClientId: env.GOOGLE_CLIENT_ID || "",
    appName: "Intelligent local media startUP",
    org: reqOrg,
    orgName: orgName,
    orgs: orgs,
    chosen: !!(data && data.picked),
    configured: Boolean(env.GOOGLE_CLIENT_ID && env.SESSION_SECRET),
  });
}
