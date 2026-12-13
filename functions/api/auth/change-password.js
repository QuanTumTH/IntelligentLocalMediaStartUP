// ============================================================
// POST /api/auth/change-password — เปลี่ยนรหัสผ่าน (ต้องล็อกอินอยู่)
//   body: { oldPassword, newPassword }
//   บัญชีที่ยังไม่เคยตั้งรหัส → oldPassword = "1234"
// ============================================================
import { jsonResponse, hashPassword, verifyPassword } from "../../_shared/auth.js";

const DEFAULT_PW = "1234";

export async function onRequestPost(context) {
  const { request, env, data } = context;
  const me = data && data.user;
  if (!me || !me.email) return jsonResponse({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  let body;
  try { body = await request.json(); } catch { return jsonResponse({ error: "รูปแบบคำขอไม่ถูกต้อง" }, 400); }
  const oldPassword = String((body && body.oldPassword) || "");
  const newPassword = String((body && body.newPassword) || "");
  if (newPassword.length < 4) return jsonResponse({ error: "รหัสผ่านใหม่ต้องยาวอย่างน้อย 4 ตัวอักษร" }, 400);
  if (newPassword === DEFAULT_PW) return jsonResponse({ error: "ห้ามใช้รหัสเริ่มต้น 1234 กรุณาตั้งรหัสใหม่" }, 400);

  let row;
  try {
    row = await env.DB.prepare("SELECT password_hash FROM users WHERE lower(email)=?").bind(me.email.toLowerCase()).first();
  } catch (e) {
    return jsonResponse({ error: "เกิดข้อผิดพลาดกับฐานข้อมูล: " + e.message }, 500);
  }
  if (!row) return jsonResponse({ error: "ไม่พบบัญชี" }, 404);

  const hasHash = row.password_hash && String(row.password_hash).indexOf(":") >= 0;
  const okOld = hasHash ? await verifyPassword(oldPassword, row.password_hash) : (oldPassword === DEFAULT_PW);
  if (!okOld) return jsonResponse({ error: "รหัสผ่านเดิมไม่ถูกต้อง" }, 401);

  const newHash = await hashPassword(newPassword);
  try {
    await env.DB.prepare("UPDATE users SET password_hash=?, must_change_pw=0 WHERE lower(email)=?")
      .bind(newHash, me.email.toLowerCase()).run();
  } catch (e) {
    return jsonResponse({ error: "บันทึกรหัสผ่านไม่สำเร็จ: " + e.message }, 500);
  }
  return jsonResponse({ ok: true });
}
