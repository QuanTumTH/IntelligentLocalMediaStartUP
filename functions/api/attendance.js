// ============================================================
// /api/attendance — ลงเวลา/Timesheet (HR)  [ต้องล็อกอิน]
//   GET            : ประวัติทั้งหมด (อาเรย์)
//   GET ?meta=1    : สถานะลงเวลาของฉันวันนี้ + ข้อมูลออฟฟิศ/QR (สำหรับการ์ดมือถือ)
//   POST {action:"check-in"}  : เช็คอินเข้างานด้วยตัวเอง (จับเวลา + GPS + QR)
//   POST {action:"check-out"} : เช็คเอาท์ออกงาน (คำนวณชั่วโมง)
//   POST (manual)  : หัวหน้าบันทึกเวลาให้ (emp_id + เวลา)
//   DELETE         : ลบบันทึก
// การยืนยัน GPS/QR เป็นแบบ "บันทึกสถานะ" ไม่บล็อกการลงเวลา
// ============================================================
import { jsonResponse } from "../_shared/auth.js";
import { softDelete } from "../_shared/trash.js";

function isManager(u) { return u && (u.role === "executive" || u.role === "head" || u.role === "org_admin"); }

function bkkNow() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
}
function hoursBetween(inT, outT) {
  if (!inT || !outT) return 0;
  const a = inT.split(":").map(Number), b = outT.split(":").map(Number);
  let h = (b[0] + b[1] / 60) - (a[0] + a[1] / 60);
  if (h < 0) h += 24;
  return Math.round(h * 100) / 100;
}
function distMeters(la1, lo1, la2, lo2) {
  const R = 6371000, t = (x) => (x * Math.PI) / 180;
  const dLa = t(la2 - la1), dLo = t(lo2 - lo1);
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(t(la1)) * Math.cos(t(la2)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function officeToken(env) { return env.OFFICE_QR_TOKEN || "SHOTTH-OFFICE-CHECKIN"; }

// เพิ่มคอลัมน์ใหม่อัตโนมัติ (selfie/อุปกรณ์/สถานที่/อากาศ) ถ้ายังไม่มี — ไม่ต้องแตะ D1 เอง
let _attColsReady = false;
async function ensureAttCols(env) {
  if (_attColsReady) return;
  try {
    const info = await env.DB.prepare("PRAGMA table_info(attendance)").all();
    const have = new Set((info.results || []).map((r) => r.name));
    const want = { selfie: "TEXT", device: "TEXT", site: "TEXT", weather: "TEXT", check_out_selfie: "TEXT" };
    for (const [c, ty] of Object.entries(want)) {
      if (!have.has(c)) { try { await env.DB.prepare("ALTER TABLE attendance ADD COLUMN " + c + " " + ty).run(); } catch (e) {} }
    }
    _attColsReady = true;
  } catch (e) {}
}

async function resolveEmployee(env, user, org) {
  if (!user || !user.email) return null;
  const e = (user.email || "").toLowerCase();
  return await env.DB.prepare(
    "SELECT id,name FROM employees WHERE (lower(user_email)=? OR lower(email)=?) AND org=? LIMIT 1"
  ).bind(e, e, org || "").first();
}
function checkLocation(env, lat, lng) {
  const oLat = parseFloat(env.OFFICE_LAT), oLng = parseFloat(env.OFFICE_LNG);
  if (isNaN(oLat) || isNaN(oLng)) return { ok: 1, enforced: false, dist: null };
  if (lat == null || lng == null) return { ok: 0, enforced: true, dist: null };
  const radius = parseFloat(env.OFFICE_RADIUS_M) || 250;
  const dist = Math.round(distMeters(oLat, oLng, Number(lat), Number(lng)));
  return { ok: dist <= radius ? 1 : 0, enforced: true, dist };
}

export async function onRequest(context) {
  const { request, env, data } = context;
  const method = request.method;
  const user = data.user;
  const org = data.org || "";
  const mOrg = data.isSuper ? "%" : org;  // super admin: จับทุกองค์กรด้วย id
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);
  const url = new URL(request.url);

  try {
    if (method === "GET") {
      if (url.searchParams.get("meta") === "1") {
        const emp = await resolveEmployee(env, user, org);
        let today = null;
        if (emp) {
          const { date } = bkkNow();
          today = await env.DB.prepare(
            "SELECT * FROM attendance WHERE emp_id=? AND work_date=? AND org=? ORDER BY id DESC LIMIT 1"
          ).bind(emp.id, date, org).first();
        }
        return jsonResponse({
          employee: emp || null,
          today: today || null,
          is_manager: isManager(user),
          office_enforced: !isNaN(parseFloat(env.OFFICE_LAT)) && !isNaN(parseFloat(env.OFFICE_LNG)),
          qr_token: isManager(user) ? officeToken(env) : undefined,
        });
      }
      if (!isManager(user)) {
        const emp = await resolveEmployee(env, user, org);
        if (!emp) return jsonResponse([]);
        const r = await env.DB.prepare("SELECT * FROM attendance WHERE emp_id=? AND org=? ORDER BY work_date DESC, id DESC LIMIT 200").bind(emp.id, org).all();
        return jsonResponse(r.results || []);
      }
      let list = (data.allOrg
        ? await env.DB.prepare("SELECT * FROM attendance ORDER BY work_date DESC, id DESC LIMIT 500").all()
        : await env.DB.prepare("SELECT * FROM attendance WHERE org=? ORDER BY work_date DESC, id DESC LIMIT 200").bind(org).all()).results || [];
      // หัวหน้าฝ่าย: เห็นเฉพาะการลงเวลาของพนักงานในฝ่ายตัวเอง
      if (user.role === "head" && user.dept !== "hr" && !data.isSuper) {
        const de = (await env.DB.prepare("SELECT id FROM employees WHERE org=? AND dept=?").bind(org, user.dept || "").all()).results || [];
        const ids = new Set(de.map((e) => e.id));
        list = list.filter((a) => ids.has(a.emp_id));
      }
      return jsonResponse(list);
    }

    if (method === "POST") {
      const b = await request.json();
      const action = b.action;

      if (action === "check-in" || action === "check-out") {
        let emp = null;
        if (b.emp_id && isManager(user)) {
          emp = await env.DB.prepare("SELECT id,name FROM employees WHERE id=? AND org=?").bind(b.emp_id, org).first();
        } else {
          emp = await resolveEmployee(env, user, org);
        }
        if (!emp)
          return jsonResponse({ error: "บัญชีนี้ยังไม่ผูกกับข้อมูลพนักงาน — ให้หัวหน้าตั้งค่า 'อีเมลบัญชีล็อกอิน' ในข้อมูลพนักงานก่อน" }, 400);

        const { date, time } = bkkNow();

        if (action === "check-in") {
          const open = await env.DB.prepare(
            "SELECT id FROM attendance WHERE emp_id=? AND work_date=? AND (check_out IS NULL OR check_out='') AND org=?"
          ).bind(emp.id, date, org).first();
          if (open) return jsonResponse({ error: "คุณเช็คอินไปแล้ววันนี้ (ยังไม่ได้เช็คเอาท์)" }, 409);

          const loc = checkLocation(env, b.lat, b.lng);
          const qr_ok = b.qr && b.qr === officeToken(env) ? 1 : 0;
          await ensureAttCols(env);
          await env.DB.prepare(
            "INSERT INTO attendance (emp_id,emp_name,work_date,check_in,check_out,hours,project,note,lat,lng,location_ok,qr_ok,selfie,device,site,weather,org) VALUES (?,?,?,?,'',0,?,?,?,?,?,?,?,?,?,?,?)"
          ).bind(emp.id, emp.name, date, time, b.project || "", b.note || "",
            b.lat == null ? null : Number(b.lat), b.lng == null ? null : Number(b.lng), loc.ok, qr_ok,
            b.selfie || "", b.device || "", b.site || "", b.weather || "", org).run();
          return jsonResponse({ ok: true, action: "checked-in", time, location_ok: loc.ok, qr_ok, dist: loc.dist, site: b.site || "", weather: b.weather || "" });
        }

        const open = await env.DB.prepare(
          "SELECT * FROM attendance WHERE emp_id=? AND work_date=? AND (check_out IS NULL OR check_out='') AND org=? ORDER BY id DESC LIMIT 1"
        ).bind(emp.id, date, org).first();
        if (!open) return jsonResponse({ error: "ยังไม่ได้เช็คอินวันนี้ จึงเช็คเอาท์ไม่ได้" }, 400);
        const hours = hoursBetween(open.check_in, time);
        await env.DB.prepare("UPDATE attendance SET check_out=?, hours=? WHERE id=?")
          .bind(time, hours, open.id).run();
        return jsonResponse({ ok: true, action: "checked-out", time, hours });
      }

      // ไม่อนุญาตให้กรอกเวลาเอง — ต้องเช็คอิน/เช็คเอาท์ด้วยเวลาจริงเท่านั้น
      return jsonResponse({ error: "ต้องลงเวลาด้วยการเช็คอิน/เช็คเอาท์ตามเวลาจริงเท่านั้น (กรอกเวลาเองไม่ได้)" }, 400);
    }

    if (method === "DELETE") {
      const b = await request.json();
      if (!b.id) return jsonResponse({ error: "ต้องระบุ id" }, 400);
      await softDelete(env, data, "attendance", "id=? AND org LIKE ?", [b.id, mOrg], "emp_name");
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "Method not allowed" }, 405);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
