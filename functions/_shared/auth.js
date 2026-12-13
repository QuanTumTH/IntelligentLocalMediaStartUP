// ============================================================
// _shared/auth.js — ยูทิลิตี้ความปลอดภัยกลาง (ใช้ร่วมทุก endpoint)
//   - ตรวจสอบ Google ID token ฝั่งเซิร์ฟเวอร์
//   - ออก / ตรวจสอบ session token (JWT HS256) เก็บใน HttpOnly cookie
//   - ตัวช่วยจัดการคุกกี้และสิทธิ์ตามบทบาท
// ============================================================

const SESSION_COOKIE = "shotth_session";
const SESSION_TTL = 60 * 60 * 8; // 8 ชั่วโมง (วินาที)

// ---------- base64url ----------
function b64urlEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlEncodeStr(str) {
  return b64urlEncode(new TextEncoder().encode(str));
}
function b64urlDecodeToStr(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// ---------- HMAC helpers (Web Crypto) ----------
async function importKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

// ออก session JWT (HS256)
export async function signSession(payload, secret, ttl = SESSION_TTL) {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: now, exp: now + ttl };
  const data = b64urlEncodeStr(JSON.stringify(header)) + "." + b64urlEncodeStr(JSON.stringify(body));
  const key = await importKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return data + "." + b64urlEncode(sig);
}

// ตรวจสอบ session JWT — คืน payload หรือ null
export async function verifySession(token, secret) {
  if (!token || token.split(".").length !== 3) return null;
  const [h, p, s] = token.split(".");
  const data = h + "." + p;
  const key = await importKey(secret);
  let sigBytes;
  try {
    const norm = s.replace(/-/g, "+").replace(/_/g, "/");
    const padded = norm + "===".slice((norm.length + 3) % 4);
    const bin = atob(padded);
    sigBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) sigBytes[i] = bin.charCodeAt(i);
  } catch { return null; }
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(data));
  if (!ok) return null;
  let payload;
  try { payload = JSON.parse(b64urlDecodeToStr(p)); } catch { return null; }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

// ---------- ตรวจสอบ Google ID token ----------
// ใช้ปลายทาง tokeninfo ของ Google ตรวจลายเซ็น แล้วเราตรวจ aud/exp/email ซ้ำ
export async function verifyGoogleCredential(credential, clientId) {
  const res = await fetch(
    "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential)
  );
  if (!res.ok) return { ok: false, error: "ตรวจสอบโทเค็น Google ไม่สำเร็จ" };
  const info = await res.json();
  if (clientId && info.aud !== clientId)
    return { ok: false, error: "client_id ไม่ตรงกับที่กำหนดไว้" };
  if (info.email_verified !== "true" && info.email_verified !== true)
    return { ok: false, error: "อีเมล Google ยังไม่ได้รับการยืนยัน" };
  if (info.exp && Number(info.exp) < Math.floor(Date.now() / 1000))
    return { ok: false, error: "โทเค็น Google หมดอายุ" };
  return {
    ok: true,
    profile: {
      email: (info.email || "").toLowerCase(),
      name: info.name || info.email || "",
      picture: info.picture || "",
    },
  };
}

// ---------- รหัสผ่าน (PBKDF2-SHA256) ----------
function _bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function _hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
// คืนสตริงเก็บในฐานข้อมูล รูปแบบ "saltHex:hashHex" (มีเกลือในตัว)
export async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = saltHex ? _hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, keyMaterial, 256
  );
  return _bytesToHex(salt) + ":" + _bytesToHex(new Uint8Array(bits));
}
// เทียบรหัสผ่านกับค่าที่เก็บไว้ (constant-ish)
export async function verifyPassword(password, stored) {
  if (!stored || String(stored).indexOf(":") < 0) return false;
  const saltHex = String(stored).split(":")[0];
  const check = await hashPassword(password, saltHex);
  return check === stored;
}

// ---------- คุกกี้ ----------
export function parseCookies(request) {
  const out = {};
  const raw = request.headers.get("Cookie") || "";
  raw.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
export function sessionCookie(token, ttl = SESSION_TTL) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${ttl}`;
}
export function clearCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}
export function getSessionToken(request) {
  return parseCookies(request)[SESSION_COOKIE] || null;
}

// ---------- สิทธิ์ ----------
// กำหนดบทบาทเริ่มต้น: อีเมลใน ADMIN_EMAILS = executive, ที่เหลือ = staff
export function defaultRoleFor(email, env) {
  const admins = (env.ADMIN_EMAILS || "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return admins.includes((email || "").toLowerCase()) ? "executive" : "staff";
}

// อนุญาตเฉพาะอีเมล/โดเมนที่กำหนด (ถ้าตั้งค่าไว้)
export function isEmailAllowed(email, env) {
  email = (email || "").toLowerCase();
  const domain = (env.ALLOWED_DOMAIN || "").trim().toLowerCase();
  const list = (env.ALLOWED_EMAILS || "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const admins = (env.ADMIN_EMAILS || "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  // ถ้าไม่ตั้งค่าจำกัดใด ๆ เลย = อนุญาตทุกคน (เหมาะกับช่วงทดสอบ)
  if (!domain && list.length === 0) return true; // ไม่ตั้งโดเมน/รายชื่อ = เปิดให้ลงทะเบียนทั่วไป
  if (admins.includes(email)) return true;
  if (list.includes(email)) return true;
  if (domain && email.endsWith("@" + domain)) return true;
  return false;
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

// ============================================================
// Multi-tenant helpers — ระบุองค์กร (org) จาก subdomain + super admin
// ============================================================
export function orgFromHost(host) {
  host = String(host || "").toLowerCase().split(":")[0].trim();
  if (!host || host === "localhost" || /^[0-9.]+$/.test(host)) return "";
  const parts = host.split(".");
  const isPages = host.endsWith(".pages.dev");
  const baseLen = isPages ? 3 : 2;          // proj.pages.dev = 3, domain.com = 2 → ถือเป็นฐาน (org="")
  if (parts.length <= baseLen) return "";
  const first = parts[0];
  if (first === "www") return "";
  return first;                              // ป้าย subdomain = รหัสองค์กร (a/b/c/d)
}
export function isSuperAdmin(email, env) {
  const e = (email || "").toLowerCase();
  const supers = (env.SUPER_ADMINS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (supers.length) return supers.includes(e);
  // ยังไม่ตั้ง SUPER_ADMINS → ให้ ADMIN_EMAILS ทำหน้าที่ super admin ชั่วคราว (จะได้เริ่มสร้างองค์กรได้เลย)
  return (env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(e);
}

// เพิ่มคอลัมน์ org ให้ทุกตารางครั้งเดียว (idempotent) — เรียกจาก middleware
let _tenantReady = false;
export async function ensureTenantColumns(env) {
  if (_tenantReady || !env || !env.DB) return;
  const tables = ["users", "tasks", "equipment", "bookings", "campaigns", "social_posts", "employees", "leave_requests", "attendance", "content_analysis", "documents", "maintenance"];
  for (const t of tables) {
    try {
      const i = await env.DB.prepare("PRAGMA table_info(" + t + ")").all();
      const h = new Set((i.results || []).map((r) => r.name));
      if ((i.results || []).length && !h.has("org")) {
        try { await env.DB.prepare("ALTER TABLE " + t + " ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {}
      }
    } catch (e) {}
  }
  _tenantReady = true;
}

// ล้างรหัสองค์กรซ้ำอัตโนมัติครั้งเดียว: "organization x" -> "x" ทุกตาราง
// (แก้ปัญหาข้อมูลกระจายคนละรหัสจากการพิมพ์รหัสไม่ตรงในอดีต)
let _normReady = false;
export async function normalizeOrgCodes(env) {
  if (_normReady || !env || !env.DB) return;
  const tables = ["users", "tasks", "equipment", "bookings", "campaigns", "social_posts", "employees", "leave_requests", "attendance", "content_analysis", "documents", "maintenance"];
  for (const t of tables) {
    try {
      await env.DB.prepare(
        "UPDATE " + t + " SET org=trim(replace(lower(org),'organization','')) WHERE lower(org) LIKE 'organization %'"
      ).run();
    } catch (e) {}
  }
  // ตารางองค์กร: ยุบการ์ดซ้ำ "organization x" -> "x" (ถ้ามี x อยู่แล้วให้ลบตัวซ้ำ + คงชื่อที่ดีกว่า)
  try {
    const rows = (await env.DB.prepare("SELECT code,name FROM orgs WHERE lower(code) LIKE 'organization %'").all()).results || [];
    for (const r of rows) {
      const canon = String(r.code).toLowerCase().replace("organization", "").trim();
      if (!canon) continue;
      const exists = await env.DB.prepare("SELECT code FROM orgs WHERE code=?").bind(canon).first();
      if (exists) {
        if (r.name && r.name !== r.code) { try { await env.DB.prepare("UPDATE orgs SET name=? WHERE code=?").bind(r.name, canon).run(); } catch (e) {} }
        await env.DB.prepare("DELETE FROM orgs WHERE code=?").bind(r.code).run();
      } else {
        try { await env.DB.prepare("UPDATE orgs SET code=? WHERE code=?").bind(canon, r.code).run(); } catch (e) {}
      }
    }
  } catch (e) {}
  _normReady = true;
}
