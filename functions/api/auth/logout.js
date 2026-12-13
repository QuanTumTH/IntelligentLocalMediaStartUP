// ============================================================
// POST /api/auth/logout — ล้าง session cookie
// ============================================================
import { clearCookie, jsonResponse } from "../../_shared/auth.js";

export async function onRequestPost() {
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": clearCookie() });
}
