// ============================================================
// _middleware.js — ยามเฝ้าประตู /api/* + ระบุองค์กร (multi-tenant)
//   - แนบ data.user, data.org (องค์กรของผู้ใช้), data.reqOrg (จาก subdomain), data.isSuper
// ============================================================
import { getSessionToken, verifySession, jsonResponse, orgFromHost, isSuperAdmin, ensureTenantColumns, normalizeOrgCodes } from "../_shared/auth.js";

const PUBLIC_PATHS = ["/api/config", "/api/auth/login"];
const POST_AUTH_OK = ["/api/auth/me", "/api/auth/logout"];

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  let reqOrg = orgFromHost(url.hostname);
  let picked = false;
  if (!reqOrg) {
    const ck = request.headers.get("Cookie") || "";
    const m = ck.match(/(?:^|; )picked_org=([^;]*)/);
    if (m) { picked = true; const val = decodeURIComponent(m[1] || ""); reqOrg = (val === "__base__") ? "" : val; }
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: {
      "Access-Control-Allow-Origin": url.origin,
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Credentials": "true",
    } });
  }

  // หมายเหตุ: ตัด ensureTenantColumns / normalizeOrgCodes ออกจากการรันทุก request
  // (เป็น migration ครั้งเดียว ทำเสร็จแล้ว) — สแกน 12 ตารางทุกคำขอกินโควตา D1 มาก
  // ถ้าต้องรัน migration อีก ให้เรียกผ่าน endpoint เฉพาะกิจแทน

  if (PUBLIC_PATHS.includes(url.pathname)) { context.data.reqOrg = reqOrg; context.data.picked = picked; return next(); }
  if (!env.SESSION_SECRET) return jsonResponse({ error: "ระบบยังไม่ได้ตั้งค่า SESSION_SECRET" }, 500);

  const token = getSessionToken(request);
  const payload = token ? await verifySession(token, env.SESSION_SECRET) : null;
  if (!payload || !payload.email) return jsonResponse({ error: "unauthorized", message: "กรุณาเข้าสู่ระบบ" }, 401);

  let user = { email: payload.email, name: payload.name, role: payload.role || "staff", dept: payload.dept || "creative", status: payload.status || "active", org: payload.org || "" };
  if (env.DB) {
    try {
      const row = await env.DB.prepare("SELECT email,name,picture,role,dept,status,org FROM users WHERE email=?").bind(payload.email).first();
      if (row) user = row;
    } catch (e) { /* users อาจยังไม่มีคอลัมน์ org */ }
  }

  if (user.status && user.status !== "active" && !POST_AUTH_OK.includes(url.pathname)) {
    return jsonResponse({ error: "pending", status: user.status, message: "บัญชีของคุณรอการอนุมัติจากฝ่ายบุคคล" }, 403);
  }

  const superFlag = isSuperAdmin(user.email, env);
  // องค์กรที่ใช้กรองข้อมูล: ผู้ใช้ทั่วไป = องค์กรของตัวเอง (แยกเด็ดขาด) | super admin = เลือกได้ผ่าน ?_org หรือ subdomain
  let org = user.org || "";
  let allOrg = false;
  if (superFlag) {
    const forced = url.searchParams.get("_org");
    org = forced != null ? forced : (reqOrg || "");
    // super admin ที่หน้าหลัก/ผู้ดูแลระบบ (ยังไม่เข้าองค์กรใดองค์กรหนึ่ง) → รวมข้อมูลทุกสาขา
    allOrg = (org === "");
  }
  context.data.user = user;
  context.data.org = org;
  context.data.allOrg = allOrg;
  context.data.reqOrg = reqOrg;
  context.data.picked = picked;
  context.data.isSuper = superFlag;
  return next();
}
