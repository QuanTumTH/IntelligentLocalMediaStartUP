// ============================================================
// POST /api/auth/login — เข้าสู่ระบบ 2 วิธี
//   1) Google (สำหรับองค์กรอื่น เช่น Time Young / HŌME) → body { credential }
//   2) อีเมล + รหัสผ่าน (เฉพาะองค์กร Freelance = org 'b') → body { email, password }
//      บัญชี Freelance ที่ยังไม่ตั้งรหัส → รหัสเริ่มต้น "1234" และบังคับเปลี่ยนครั้งแรก
// ============================================================
import {
  verifyGoogleCredential, signSession, sessionCookie, isEmailAllowed,
  jsonResponse, orgFromHost, verifyPassword,
} from "../../_shared/auth.js";

const DEFAULT_PW = "1234";
const PW_ORG = "b"; // องค์กร Freelance ที่อนุญาตให้ล็อกอินด้วยอีเมล+รหัสผ่าน

function isAdmin(email, env) {
  return (env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
    .includes((email || "").toLowerCase());
}
async function ensureAuthColumns(env) {
  try {
    const info = await env.DB.prepare("PRAGMA table_info(users)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    if (!have.has("org")) { try { await env.DB.prepare("ALTER TABLE users ADD COLUMN org TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!have.has("password_hash")) { try { await env.DB.prepare("ALTER TABLE users ADD COLUMN password_hash TEXT DEFAULT ''").run(); } catch (e) {} }
    if (!have.has("must_change_pw")) { try { await env.DB.prepare("ALTER TABLE users ADD COLUMN must_change_pw INTEGER DEFAULT 1").run(); } catch (e) {} }
  } catch (e) {}
}
// อนุญาตล็อกอินด้วยรหัสผ่านเมื่อองค์กร = b (รวม super admin ที่ org = 'a/b/c/d')
function canUsePassword(org) {
  const parts = String(org || "").split("/").map((s) => s.trim());
  return org === PW_ORG || parts.includes(PW_ORG);
}

export async function onRequestPost(context) {
  const { request, env, data } = context;
  if (!env.SESSION_SECRET) return jsonResponse({ error: "ระบบยังไม่ได้ตั้งค่า SESSION_SECRET" }, 500);
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: "รูปแบบคำขอไม่ถูกต้อง" }, 400); }
  await ensureAuthColumns(env);

  // ---------- (2) อีเมล + รหัสผ่าน (เฉพาะ Freelance) ----------
  if (body && body.email && body.password != null) {
    const email = String(body.email).trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !password) return jsonResponse({ error: "กรุณากรอกอีเมลและรหัสผ่าน" }, 400);

    let user;
    try {
      user = await env.DB.prepare(
        "SELECT email,name,picture,role,dept,status,org,password_hash,must_change_pw FROM users WHERE lower(email)=?"
      ).bind(email).first();
    } catch (e) { return jsonResponse({ error: "เกิดข้อผิดพลาดกับฐานข้อมูล: " + e.message }, 500); }
    if (!user) {
      // Freelance: ยังไม่มีบัญชีล็อกอิน แต่มีในตารางพนักงาน (org b) → สร้างบัญชีให้อัตโนมัติ รหัสเริ่มต้น 1234
      let emp = null;
      try { emp = await env.DB.prepare("SELECT id,name,org FROM employees WHERE (lower(email)=? OR lower(user_email)=?) LIMIT 1").bind(email, email).first(); } catch (e) {}
      if (emp && emp.org === PW_ORG) {
        try {
          await env.DB.prepare("INSERT INTO users (email,name,picture,role,dept,status,org,password_hash,must_change_pw,last_login) VALUES (?,?,?,?,?,?,?,?,1,datetime('now'))")
            .bind(email, emp.name || "", "", "freelance", "", "active", PW_ORG, "").run();
        } catch (e) { return jsonResponse({ error: "สร้างบัญชีอัตโนมัติไม่สำเร็จ: " + e.message }, 500); }
        user = { email, name: emp.name || "", picture: "", role: "freelance", dept: "", status: "active", org: PW_ORG, password_hash: "", must_change_pw: 1 };
      } else {
        return jsonResponse({ error: "ไม่พบบัญชีนี้ในระบบ (อีเมลไม่ตรงกับข้อมูลพนักงาน Freelance) กรุณาติดต่อผู้ดูแล" }, 401);
      }
    }
    if (user.status === "disabled") return jsonResponse({ error: "บัญชีถูกระงับการใช้งาน" }, 403);
    if (!canUsePassword(user.org)) return jsonResponse({ error: "องค์กรนี้ให้เข้าสู่ระบบด้วย Google เท่านั้น" }, 403);

    const hasHash = user.password_hash && String(user.password_hash).indexOf(":") >= 0;
    let ok = false, mustChange = false;
    if (hasHash) { ok = await verifyPassword(password, user.password_hash); mustChange = Number(user.must_change_pw) === 1; }
    else { ok = password === DEFAULT_PW; mustChange = true; }
    if (!ok) return jsonResponse({ error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);

    try { await env.DB.prepare("UPDATE users SET last_login=datetime('now') WHERE lower(email)=?").bind(email).run(); } catch (e) {}
    const sess = {
      email: user.email, name: user.name || "", role: user.role || "staff",
      dept: user.dept || "creative", status: user.status || "active", org: user.org || "",
    };
    const token = await signSession(sess, env.SESSION_SECRET);
    return jsonResponse(
      { ok: true, mustChange, user: { ...sess, picture: user.picture || "" } },
      200, { "Set-Cookie": sessionCookie(token) }
    );
  }

  // ---------- (1) Google (องค์กรอื่น) ----------
  const credential = body && body.credential;
  if (!credential) return jsonResponse({ error: "ไม่พบข้อมูลเข้าสู่ระบบ" }, 400);
  if (!env.GOOGLE_CLIENT_ID) return jsonResponse({ error: "ระบบยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID" }, 500);

  const verified = await verifyGoogleCredential(credential, env.GOOGLE_CLIENT_ID);
  if (!verified.ok) return jsonResponse({ error: verified.error }, 401);
  const { email, name, picture } = verified.profile;
  if (!isEmailAllowed(email, env))
    return jsonResponse({ error: "อีเมลนี้ไม่ได้รับอนุญาตให้ลงทะเบียน (จำกัดเฉพาะองค์กร)" }, 403);

  const reqOrg = (data && data.reqOrg) || orgFromHost(new URL(request.url).hostname);
  const admin = isAdmin(email, env);
  let role = admin ? "executive" : "staff";
  let dept = "creative";
  let status = admin ? "active" : "pending";
  let org = reqOrg;

  try {
    const existing = await env.DB.prepare("SELECT role,dept,status,org FROM users WHERE email=?").bind(email).first();
    if (existing) {
      if (existing.status === "disabled") return jsonResponse({ error: "บัญชีถูกระงับการใช้งาน" }, 403);
      // องค์กร Freelance (b) ต้องเข้าด้วยอีเมล/รหัสผ่านเท่านั้น — บล็อก Google
      if (existing.org === PW_ORG) return jsonResponse({ error: "องค์กร Freelance ให้เข้าสู่ระบบด้วยอีเมลและรหัสผ่านเท่านั้น (ไม่ใช้ Google)" }, 403);
      role = existing.role || role; dept = existing.dept || dept; status = existing.status || status;
      org = (existing.org != null && existing.org !== "") ? existing.org : reqOrg;
      await env.DB.prepare("UPDATE users SET name=?,picture=?,org=?,last_login=datetime('now') WHERE email=?")
        .bind(name, picture, org, email).run();
    } else {
      await env.DB.prepare("INSERT INTO users (email,name,picture,role,dept,status,org,last_login) VALUES (?,?,?,?,?,?,?,datetime('now'))")
        .bind(email, name, picture, role, dept, status, org).run();
    }
  } catch (e) {
    return jsonResponse({ error: "เกิดข้อผิดพลาดกับฐานข้อมูล: " + e.message }, 500);
  }

  const token = await signSession({ email, name, role, dept, status, org }, env.SESSION_SECRET);
  return jsonResponse(
    { ok: true, user: { email, name, picture, role, dept, status, org } },
    200, { "Set-Cookie": sessionCookie(token) }
  );
}
