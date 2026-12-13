// ============================================================
// /api/users — จัดการผู้ใช้/อนุมัติสิทธิ์ (เฉพาะหัวหน้า/ผู้บริหาร/super)
//   GET    : รายชื่อผู้ใช้ (รออนุมัติขึ้นก่อน)  ?all=1 = ทุกองค์กร (super)
//   PUT    : อนุมัติ/กำหนดบทบาท+แผนก+องค์กร/ระงับ {email, role, dept?, status, org?}
//   DELETE : ลบบัญชีผู้ใช้ {email}  (super = ทุกองค์กร | หัวหน้า/ผู้บริหาร = องค์กรตนเอง)
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  if (!isManager(data.user) && !data.isSuper && data.org !== "b") return jsonResponse({ error: "เฉพาะหัวหน้า/ผู้บริหารเท่านั้น" }, 403);
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  const org = data.org || "";
  const url = new URL(request.url);
  const allOrgs = data.isSuper && (url.searchParams.get("all") === "1" || data.allOrg);

  try {
    if (method === "GET") {
      let results;
      if (allOrgs) {
        results = (await env.DB.prepare("SELECT email,name,picture,role,dept,status,org,created_at,last_login FROM users ORDER BY org, (status='pending') DESC, created_at DESC").all()).results;
      } else {
        results = (await env.DB.prepare("SELECT email,name,picture,role,dept,status,org,created_at,last_login FROM users WHERE org=? ORDER BY (status='pending') DESC, created_at DESC").bind(org).all()).results;
      }
      return jsonResponse(results || []);
    }

    if (method === "PUT") {
      const b = await request.json();
      if (!b.email) return jsonResponse({ error: "ต้องระบุ email" }, 400);
      // กันไม่ให้ลดสิทธิ์/ระงับตัวเอง
      if (b.email.toLowerCase() === (data.user.email || "").toLowerCase() && b.status && b.status !== "active")
        return jsonResponse({ error: "ไม่สามารถระงับบัญชีตัวเองได้" }, 400);
      if (data.isSuper) {
        // super admin: แก้ได้ทุกองค์กร + ย้ายองค์กรได้ (คงแผนกเดิมถ้าไม่ได้ส่งมา)
        await env.DB.prepare("UPDATE users SET role=?, dept=COALESCE(?,dept), status=?, org=COALESCE(?,org) WHERE email=?")
          .bind(b.role || "staff", (b.dept != null ? b.dept : null), b.status || "active", (b.org != null ? b.org : null), b.email).run();
      } else {
        // หัวหน้า/ผู้บริหาร: เฉพาะผู้ใช้ในองค์กรตัวเอง
        await env.DB.prepare("UPDATE users SET role=?, dept=?, status=? WHERE email=? AND org=?")
          .bind(b.role || "staff", b.dept || "creative", b.status || "active", b.email, org).run();
      }
      return jsonResponse({ ok: true });
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (!b.email) return jsonResponse({ error: "ต้องระบุ email" }, 400);
      if (b.email.toLowerCase() === (data.user.email || "").toLowerCase())
        return jsonResponse({ error: "ไม่สามารถลบบัญชีตัวเองได้" }, 400);
      if (data.isSuper) {
        await env.DB.prepare("DELETE FROM users WHERE email=?").bind(b.email).run();
      } else {
        await env.DB.prepare("DELETE FROM users WHERE email=? AND org=?").bind(b.email, org).run();
      }
      try { await env.DB.prepare("DELETE FROM notifications WHERE lower(recipient_email)=?").bind(b.email.toLowerCase()).run(); } catch (e) {}
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
