// ============================================================
// GET /api/auth/me — คืนข้อมูลผู้ใช้ปัจจุบัน + องค์กร (multi-tenant)
// ============================================================
import { jsonResponse } from "../../_shared/auth.js";

export async function onRequestGet(context) {
  const user = context.data.user;
  if (!user) return jsonResponse({ error: "unauthorized" }, 401);
  // บังคับเปลี่ยนรหัสเฉพาะผู้ใช้องค์กร Freelance (org 'b' ล้วน) ที่ยังไม่ตั้งรหัสจริง
  // ผู้ใช้ Google (Time Young / HŌME) และ super admin จะไม่ถูกบังคับ
  let mustChange = false;
  if (context.env && context.env.DB && (user.org || "") === "b") {
    try {
      const r = await context.env.DB.prepare("SELECT password_hash, must_change_pw FROM users WHERE lower(email)=?")
        .bind(String(user.email).toLowerCase()).first();
      if (r) mustChange = Number(r.must_change_pw) === 1 || !(r.password_hash && String(r.password_hash).indexOf(":") >= 0);
    } catch (e) {}
  }
  return jsonResponse({
    user,
    isSuper: !!context.data.isSuper,
    org: context.data.org || "",
    reqOrg: context.data.reqOrg || "",
    mustChange,
  });
}
