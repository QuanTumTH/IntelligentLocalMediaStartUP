try { document.documentElement.dataset.theme = localStorage.getItem("theme") || "light"; } catch (e) {}
/* ========================================================
   Intelligent local media startUP — app.js
   โครงสร้าง: API helper · Auth(Google) · UI helpers ·
   Dashboard · Kanban · Equipment · Analytics
   ======================================================== */
"use strict";

// ---------------- ดักจับข้อผิดพลาดทั่วโลก (กันจอขาว) ----------------
function showBootError(msg, file, line) {
  try {
    var el = document.getElementById("boot-error");
    if (!el) {
      el = document.createElement("div");
      el.id = "boot-error";
      el.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#b91c1c;color:#fff;" +
        "font:13px/1.5 system-ui,-apple-system,sans-serif;padding:12px 16px;white-space:pre-wrap;" +
        "box-shadow:0 -4px 16px rgba(0,0,0,.3)";
      el.onclick = function () { el.remove(); };
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = "⚠️ เกิดข้อผิดพลาด: " + msg + (file ? (" (" + String(file).split("/").pop() + ":" + line + ")") : "") + "  — แตะเพื่อปิด";
  } catch (_) {}
}
window.addEventListener("error", function (e) { showBootError(e.message, e.filename, e.lineno); });
window.addEventListener("unhandledrejection", function (e) {
  var r = e && e.reason; showBootError((r && r.message) || String(r || "promise error"));
});

// ---------------- สถานะกลาง ----------------
const State = {
  user: null,
  tasks: [],
  equipment: [],
  bookings: [],
  campaigns: [],
  employees: [],
  leave: [],
  attendance: [],
  hrSub: "employees",
  analyses: [],
  users: [],
  documents: [],
  notifs: [],
  maintenance: [],
  isSuper: false,
  orgName: "",
  org: "",
  finSub: "income",
  mktSub: "ops",
};
const charts = {}; // เก็บอินสแตนซ์ Chart.js เพื่อทำลายก่อนวาดใหม่

const DEPT_LABEL = { creative: "ครีเอทีฟ", sales: "การขาย", production: "โปรดักชัน", editing: "ตัดต่อ", admin: "บริหาร/แอดมิน", finance: "การเงิน", marketing: "การตลาด", hr: "ฝ่ายบุคคล" };
// ===== สีประจำองค์กร (สำหรับ super admin จำแนกสาขา) =====
const ORG_PALETTE = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#0ea5e9", "#8b5cf6", "#f43f5e", "#14b8a6", "#eab308", "#0891b2"];
function orgColor(code) { code = String(code || ""); if (!code) return "#94a3b8"; let h = 0; for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0; return ORG_PALETTE[h % ORG_PALETTE.length]; }
function orgLabel(code) { const c = String(code || ""); if (!c) return "—"; const m = State.orgNames || {}; return m[c] || m[c.toLowerCase()] || m[c.toUpperCase()] || c.toUpperCase(); }
function orgBadge(code) { if (!code) return ""; return '<span class="org-chip" style="--oc:' + orgColor(code) + '">' + esc(orgLabel(code)) + '</span>'; }
function showOrgTag() { return State.isSuper && !State.org; }
const STATUS_COL = [
  { key: "brief", label: "บรีฟ" },
  { key: "pre-prod", label: "เตรียมงาน" },
  { key: "prod", label: "ถ่ายทำ" },
  { key: "post-prod", label: "หลังการผลิต" },
  { key: "done", label: "เสร็จสิ้น" },
];
const PLATFORM_LABEL = { yt: "YouTube", tt: "TikTok", fb: "Facebook", ig: "Instagram" };
const ROLE_LABEL = { executive: "ผู้บริหารสูงสุด", org_admin: "ผู้บริหารองค์กร", head: "หัวหน้า", staff: "ทีมงาน", freelance: "ผู้ผลิตอิสระ" };
function roleTitle(u) {
  if (u && u.role === "head" && u.dept) return "หัวหน้าฝ่าย" + (HR_DEPT[u.dept] || u.dept);
  return (u && (ROLE_LABEL[u.role] || u.role)) || "";
}

// ---------------- API helper ----------------
function _arr(x) { return Array.isArray(x) ? x : []; }
async function api(path, method = "GET", body) {
  const opt = { method, credentials: "include", cache: "no-store", headers: {} };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  const res = await fetch(path, opt);
  if (res.status === 401) { showLogin(); throw new Error("unauthorized"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

// ---------------- UI helpers ----------------
function $(sel, root = document) { return root.querySelector(sel); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
// ===== จัดเรียงตารางเมื่อคลิกหัวคอลัมน์ (ใช้กับ table.sortable ทุกที่) =====
(function bindTruncTitle() {
  if (window._truncBound) return; window._truncBound = true;
  document.addEventListener("mouseover", function (e) {
    const td = e.target && e.target.closest ? e.target.closest("td, th") : null;
    if (!td || td.title) return;
    if (td.scrollWidth > td.clientWidth + 1) td.title = (td.textContent || "").trim();
  });
})();

(function bindSortable() {
  if (window._sortBound) return; window._sortBound = true;
  document.addEventListener("click", function (ev) {
    const th = ev.target && ev.target.closest ? ev.target.closest("table.sortable thead th") : null;
    if (!th || th.classList.contains("no-sort")) return;
    const table = th.closest("table"); const tb = table.tBodies[0]; if (!tb) return;
    const heads = [].slice.call(th.parentNode.children);
    const i = heads.indexOf(th);
    const rows = [].slice.call(tb.rows).filter((r) => r.cells.length > i && !r.querySelector(".empty"));
    if (!rows.length) return;
    const dir = th.getAttribute("data-dir") === "asc" ? "desc" : "asc";
    heads.forEach((h) => { h.removeAttribute("data-dir"); h.classList.remove("sorted-asc", "sorted-desc"); });
    th.setAttribute("data-dir", dir); th.classList.add(dir === "asc" ? "sorted-asc" : "sorted-desc");
    const txt = (r) => (r.cells[i] ? r.cells[i].textContent : "").trim();
    const isDate = (v) => /^\d{4}-\d{2}-\d{2}/.test(v);
    const num = (v) => { const x = String(v).replace(/[,\s฿%]/g, "").replace(/ครั้ง|คน|งาน|ชิ้น|บาท/g, ""); return /^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : null; };
    rows.sort((a, b) => {
      const va = txt(a), vb = txt(b);
      let c;
      if (isDate(va) && isDate(vb)) c = va.localeCompare(vb);
      else { const na = num(va), nb = num(vb); c = (na !== null && nb !== null) ? na - nb : va.localeCompare(vb, "th"); }
      return dir === "asc" ? c : -c;
    });
    rows.forEach((r) => tb.appendChild(r));
  });
})();

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function toast(msg, type = "ok") {
  const icons = { ok: "fa-circle-check", err: "fa-circle-exclamation", warn: "fa-triangle-exclamation" };
  const t = el("div", "toast " + type, `<i class="fa-solid ${icons[type] || icons.ok}"></i><span>${esc(msg)}</span>`);
  $("#toast-stack").appendChild(t);
  setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 250); }, 3200);
}

function openModal(title, fieldsHTML, onSubmit) {
  $("#modal-title").textContent = title;
  const form = $("#modal-form");
  form.innerHTML = fieldsHTML +
    `<div class="modal-actions"><button type="button" class="btn btn-ghost" id="modal-cancel">ยกเลิก</button>
     <button type="submit" class="btn btn-primary">บันทึก</button></div>`;
  $("#modal").classList.remove("hidden");
  $("#modal-cancel").onclick = closeModal;
  form.onsubmit = async (e) => { e.preventDefault(); try { await onSubmit(new FormData(form)); closeModal(); } catch (err) { toast(err.message, "err"); } };
  form.onkeydown = (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); };
}
function closeModal() { $("#modal").classList.add("hidden"); $("#modal-form").onsubmit = null; const b = document.querySelector("#modal .modal"); if (b) { b.classList.remove("resizable"); b.style.width = ""; b.style.height = ""; } }
function openInfoModal(title, html) {
  $("#modal-title").textContent = title;
  const form = $("#modal-form");
  form.innerHTML = html + '<div class="modal-actions"><button type="button" class="btn btn-primary" id="modal-ok">ปิด</button></div>';
  const box = document.querySelector("#modal .modal");
  if (box) { box.classList.add("resizable"); box.style.width = ""; box.style.height = ""; }  // ให้ลากขยายได้อิสระ
  $("#modal").classList.remove("hidden");
  $("#modal-ok").onclick = closeModal;
  form.onsubmit = (e) => { e.preventDefault(); closeModal(); };
}
// แสดง "ใครคือปัญหา" ของแต่ละการแจ้งเตือน — รายชื่อ/รายการที่ทำให้ต่ำกว่าเป้า พร้อมป้ายองค์กร
window.openAlertDetail = function (key) {
  const A = { title: "รายละเอียดปัญหา", rows: [], c3: "รายละเอียด" };
  if (key === "punctual") {
    A.title = "พนักงานที่เข้างานสาย (หลัง 09:00 น.)"; A.c3 = "วันที่ · เวลาเข้า";
    A.rows = (State.attendance || []).filter((a) => a.check_in && a.check_in > "09:00").map((a) => ({ n: a.emp_name || "-", o: a.org, d: (a.work_date || "") + " · เข้า " + a.check_in + " น." }));
  } else if (key === "docpending") {
    A.title = "เอกสารรออนุมัติ"; A.c3 = "ประเภท · จำนวนเงิน";
    A.rows = (State.documents || []).filter((d) => d.status === "pending").map((d) => ({ n: d.title || d.doc_no, o: d.org, d: (DOC_TYPES[d.doc_type] ? DOC_TYPES[d.doc_type].label : d.doc_type) + " · " + fmt(d.amount) + " ฿" }));
  } else if (key === "leave") {
    A.title = "คำขอลารออนุมัติ"; A.c3 = "ประเภท · ช่วงวัน";
    A.rows = (State.leave || []).filter((l) => l.status === "pending").map((l) => ({ n: l.emp_name || "-", o: l.org, d: (LEAVE_TYPE[l.leave_type] || l.leave_type) + " · " + l.start_date + " → " + l.end_date }));
  } else if (key === "maint") {
    A.title = "อุปกรณ์ที่ต้องซ่อม/กำลังซ่อม"; A.c3 = "สถานะ";
    A.rows = (State.maintenance || []).filter((m) => m.status !== "done" && m.status !== "rejected").map((m) => ({ n: m.equipment_name || m.equipment_id, o: m.org, d: MT_STATUS[m.status] || m.status }));
  } else if (key === "netloss") {
    A.title = "รายจ่ายสูงสุด (ควรทบทวน)"; A.c3 = "จำนวนเงิน";
    A.rows = (State.documents || []).filter((d) => d.module === "finance" && EXPENSE_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).sort((a, b) => (b.amount || 0) - (a.amount || 0)).slice(0, 25).map((d) => ({ n: d.title || d.doc_no, o: d.org, d: fmt(d.amount) + " ฿" }));
  } else if (key === "turnover") {
    A.title = "พนักงานเสี่ยงลาออกสูง (คะแนนเสี่ยง ≥ 60)"; A.c3 = "คะแนนเสี่ยง";
    A.rows = (State.employees || []).filter((e) => computeMetrics(e)[9] >= 60).sort((a, b) => computeMetrics(b)[9] - computeMetrics(a)[9]).map((e) => ({ n: e.name, o: e.org, d: computeMetrics(e)[9] + "/100" }));
  } else if (key === "sentiment") {
    A.title = "คอนเทนต์ที่ความรู้สึกบวกต่ำ (< 60%)"; A.c3 = "ความรู้สึกบวก";
    A.rows = (State.analyses || []).filter((a) => a.result && a.result.sentiment && Number(a.result.sentiment.positive) < 60).map((a) => ({ n: (PLATFORM_LABEL[a.platform] || a.platform || "-") + (a.content_type ? " · " + a.content_type : ""), o: a.org, d: a.result.sentiment.positive + "% บวก" }));
  } else if (key === "headcount") {
    A.title = "พนักงานทั้งหมด"; A.c3 = "ฝ่าย · ตำแหน่ง";
    A.rows = (State.employees || []).map((e) => ({ n: e.name, o: e.org, d: (HR_DEPT[e.dept] || e.dept) + (e.position ? " · " + e.position : "") }));
  } else if (key === "perf") {
    A.title = "ผลงานพนักงาน (เรียงจากต่ำสุด)"; A.c3 = "คะแนนผลงาน";
    A.rows = (State.employees || []).map((e) => ({ n: e.name, o: e.org, s: computeMetrics(e)[0] })).sort((a, b) => a.s - b.s).map((r) => ({ n: r.n, o: r.o, d: r.s + "/100" }));
  } else if (key === "income") {
    A.title = "รายการรายรับ (อนุมัติ/ชำระ)"; A.c3 = "ประเภท · จำนวนเงิน";
    A.rows = (State.documents || []).filter((d) => d.module === "finance" && INCOME_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).sort((a, b) => (b.amount || 0) - (a.amount || 0)).map((d) => ({ n: d.title || d.doc_no, o: d.org, d: (DOC_TYPES[d.doc_type] ? DOC_TYPES[d.doc_type].label : d.doc_type) + " · " + fmt(d.amount) + " ฿" }));
  } else if (key === "expense") {
    A.title = "รายการรายจ่าย (อนุมัติ/ชำระ)"; A.c3 = "ประเภท · จำนวนเงิน";
    A.rows = (State.documents || []).filter((d) => d.module === "finance" && EXPENSE_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).sort((a, b) => (b.amount || 0) - (a.amount || 0)).map((d) => ({ n: d.title || d.doc_no, o: d.org, d: (DOC_TYPES[d.doc_type] ? DOC_TYPES[d.doc_type].label : d.doc_type) + " · " + fmt(d.amount) + " ฿" }));
  } else if (key === "orgnet") {
    A.title = "กำไรสุทธิรายสาขา (ไม่รวมงบลงทุน)"; A.c3 = "กำไรสุทธิ (รับ−จ่าย)";
    const doneS = ["paid", "approved", "done"];
    const orgs = [...new Set((State.documents || []).filter((d) => d.module === "finance").map((d) => d.org || ""))].filter(Boolean);
    A.rows = orgs.map((c) => {
      const df = (State.documents || []).filter((d) => d.module === "finance" && (d.org || "") === c);
      const inc = df.filter((d) => INCOME_TYPES.includes(d.doc_type) && doneS.includes(d.status)).reduce((a, d) => a + (d.amount || 0), 0);
      const exp = df.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && doneS.includes(d.status)).reduce((a, d) => a + (d.amount || 0), 0);
      return { n: orgLabel(c), o: c, d: fmt(inc - exp) + " ฿ (รับ " + fmt(inc) + " / จ่าย " + fmt(exp) + ")" };
    });
  } else if (key === "ar") {
    A.title = "ลูกหนี้คงค้าง (ใบแจ้งหนี้ยังไม่ชำระ)"; A.c3 = "จำนวนเงิน · สถานะ";
    A.rows = (State.documents || []).filter((d) => d.module === "finance" && d.doc_type === "invoice" && !["paid", "rejected"].includes(d.status)).map((d) => ({ n: d.title || d.doc_no, o: d.org, d: fmt(d.amount) + " ฿ · " + (DOC_STATUS[d.status] || d.status) }));
  } else if (key === "campaigns") {
    A.title = "แคมเปญทั้งหมด"; A.c3 = "ยอดวิว";
    A.rows = (State.campaigns || []).map((c) => ({ n: c.name || c.id, o: c.org, d: fmt(c.total_views || 0) + " วิว" }));
  } else if (key === "views") {
    A.title = "ยอดวิวรายแคมเปญ (มากสุดก่อน)"; A.c3 = "ยอดวิว";
    A.rows = (State.campaigns || []).slice().sort((a, b) => (b.total_views || 0) - (a.total_views || 0)).map((c) => ({ n: c.name || c.id, o: c.org, d: fmt(c.total_views || 0) + " วิว" }));
  } else if (key === "mktpending") {
    A.title = "เอกสารการตลาดรออนุมัติ"; A.c3 = "ประเภท";
    A.rows = (State.documents || []).filter((d) => d.module === "marketing" && d.status === "pending").map((d) => ({ n: d.title || d.doc_no, o: d.org, d: (DOC_TYPES[d.doc_type] ? DOC_TYPES[d.doc_type].label : d.doc_type) }));
  } else if (key === "eqavail") {
    A.title = "อุปกรณ์พร้อมใช้งาน"; A.c3 = "หมวดหมู่";
    A.rows = (State.equipment || []).filter((e) => e.status === "Available").map((e) => ({ n: e.name, o: e.org, d: e.category || "-" }));
  } else if (key === "eqinuse") {
    A.title = "อุปกรณ์ที่กำลังใช้งาน"; A.c3 = "กำหนดคืน";
    A.rows = (State.equipment || []).filter((e) => e.status === "In-Use").map((e) => ({ n: e.name, o: e.org, d: "คืน " + (e.due_date || "-") }));
  } else if (key === "bookings") {
    A.title = "การจองอุปกรณ์ทั้งหมด"; A.c3 = "ผู้จอง · ช่วงวัน";
    A.rows = (State.bookings || []).map((bk) => { const eq = (State.equipment || []).find((x) => x.id === bk.equipment_id); return { n: eq ? eq.name : bk.equipment_id, o: bk.org, d: (bk.booking_user || "-") + " · " + bk.start_date + "→" + bk.end_date }; });
  } else if (key === "tasks") {
    A.title = "งานทั้งหมด"; A.c3 = "แผนก · สถานะ";
    A.rows = (State.tasks || []).map((t) => ({ n: t.title, o: t.org, d: (DEPT_LABEL[t.dept] || t.dept) + " · " + (t.status || "-") }));
  } else if (key === "tasksdone") {
    A.title = "งานที่เสร็จสิ้น"; A.c3 = "แผนก";
    A.rows = (State.tasks || []).filter((t) => t.status === "done").map((t) => ({ n: t.title, o: t.org, d: (DEPT_LABEL[t.dept] || t.dept) }));
  }
  A.rows.sort((a, b) => String(orgLabel(a.o)).localeCompare(String(orgLabel(b.o)), "th"));
  const body = A.rows.length
    ? '<p class="soc-note">พบ ' + A.rows.length + ' รายการที่เป็นปัญหา — จัดกลุ่มตามองค์กร (แยกสี) เพื่อตรวจสอบง่าย</p><div class="table-wrap"><table class="data-table"><thead><tr><th>รายการ</th><th>องค์กร</th><th>' + A.c3 + '</th></tr></thead><tbody>' +
      A.rows.map((r) => '<tr style="border-left:4px solid ' + (r.o ? orgColor(r.o) : "transparent") + '"><td><b>' + esc(r.n) + '</b></td><td>' + (r.o ? orgBadge(r.o) : '<span style="color:var(--muted)">-</span>') + '</td><td>' + esc(r.d) + '</td></tr>').join("") +
      '</tbody></table></div>'
    : '<div class="empty">ไม่พบรายการที่เป็นปัญหา (ข้อมูลอาจอัปเดตแล้ว)</div>';
  openInfoModal(A.title, body);
};
function field(label, name, type = "text", value = "", attrs = "") {
  return `<div class="field"><label>${label}</label><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}/></div>`;
}
function selectField(label, name, options, value) {
  const opts = options.map((o) => `<option value="${o.v}" ${o.v === value ? "selected" : ""}>${esc(o.t)}</option>`).join("");
  return `<div class="field"><label>${label}</label><select name="${name}" class="select">${opts}</select></div>`;
}

// ================= AUTH =================
function showLogin() { $("#login-screen").classList.remove("hidden"); $("#pending-screen").classList.add("hidden"); $("#app").classList.add("hidden"); }
function showApp() { $("#login-screen").classList.add("hidden"); $("#pending-screen").classList.add("hidden"); $("#app").classList.remove("hidden"); }

function setLoginStatus(msg, cls = "") { const s = $("#login-status"); s.textContent = msg || ""; s.className = "login-status " + cls; }
function applyTheme() {
  let t = "light"; try { t = localStorage.getItem("theme") || "light"; } catch (e) {}
  document.documentElement.dataset.theme = t;
  const ic = document.querySelector("#btn-theme i");
  if (ic) ic.className = t === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon";
}
window.toggleTheme = function () {
  const next = (document.documentElement.dataset.theme === "dark") ? "light" : "dark";
  try { localStorage.setItem("theme", next); } catch (e) {}
  applyTheme();
};

async function bootAuth() {
  showLogin();
  setLoginStatus("กำลังเชื่อมต่อ...", "");

  // โหลด config ก่อน (รายชื่อองค์กร ฯลฯ)
  let cfg = {};
  try { cfg = await (await fetch("/api/config", { cache: "no-store", credentials: "include" })).json(); }
  catch (e) { setLoginStatus("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ลองรีเฟรชอีกครั้ง", "err"); return; }
  State.orgName = cfg.orgName || ""; State.org = cfg.org || "";
  window._cfgOrgs = cfg.orgs || [];

  // มี session อยู่แล้วหรือไม่
  try {
    const me = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
    if (me.ok) {
      const d = await me.json();
      State.user = d.user; State.isSuper = !!d.isSuper; State.org = d.org || "";
      if (d.mustChange) return showChangePw();   // บังคับเปลี่ยนรหัสก่อนเข้าใช้งาน
      return enterApp();
    }
  } catch (e) { /* ยังไม่ล็อกอิน */ }

  setLoginStatus("", "");
  renderLoginForm();                    // อีเมล+รหัสผ่าน (Freelance)
  window._googleClientId = cfg.googleClientId || "";
  if (cfg.googleClientId) {             // Google สำหรับองค์กรอื่น (Time Young / HŌME)
    const inapp = inAppBrowserName();
    if (inapp && isHighConfidenceInApp(inapp)) showEmbeddedGuide(inapp);
    else initGoogleButton(cfg.googleClientId);
  } else {
    const gb = document.getElementById("google-btn"); if (gb) gb.style.display = "none";
    const gd = document.getElementById("login-or"); if (gd) gd.style.display = "none";
  }
}

// ---------------- ฟอร์มล็อกอิน (อีเมล + รหัสผ่าน) ----------------
function renderLoginForm() {
  const cpf = document.getElementById("change-pw-form");
  if (cpf) { cpf.classList.add("hidden"); cpf.innerHTML = ""; }
  const f = document.getElementById("login-form");
  if (!f) return;
  f.classList.remove("hidden");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const email = (document.getElementById("login-email").value || "").trim();
    const password = document.getElementById("login-password").value || "";
    if (!email || !password) { setLoginStatus("กรอกอีเมลและรหัสผ่าน", "err"); return; }
    const btn = document.getElementById("login-submit"); if (btn) btn.disabled = true;
    setLoginStatus("กำลังเข้าสู่ระบบ...", "");
    try {
      // ยิงตรง ไม่ผ่าน api() เพราะ api() จะดัก 401 แล้วโชว์ "unauthorized" แทนข้อความจริง
      const res = await fetch("/api/auth/login", {
        method: "POST", credentials: "include", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setLoginStatus(d.error || "เข้าสู่ระบบไม่สำเร็จ", "err"); if (btn) btn.disabled = false; return; }
      State.user = d.user;
      if (d.mustChange) { setLoginStatus("", ""); if (btn) btn.disabled = false; return showChangePw(); }
      setLoginStatus("เข้าสู่ระบบสำเร็จ", "ok");
      enterApp();
    } catch (err) {
      setLoginStatus(err.message || "เข้าสู่ระบบไม่สำเร็จ", "err");
      if (btn) btn.disabled = false;
    }
  };
}

// ---------------- หน้าเปลี่ยนรหัสผ่าน (ครั้งแรก/ทั่วไป) ----------------
function showChangePw() {
  showLogin();
  const f = document.getElementById("login-form"); if (f) f.classList.add("hidden");
  const box = document.getElementById("change-pw-form"); if (!box) return;
  box.classList.remove("hidden");
  setLoginStatus("กรุณาตั้งรหัสผ่านใหม่ก่อนเข้าใช้งาน (ครั้งแรกรหัสเดิมคือ 1234)", "");
  box.innerHTML =
    '<div class="field"><label>รหัสผ่านเดิม</label><input id="cpw-old" type="password" placeholder="ครั้งแรกใส่ 1234" autocomplete="current-password"></div>' +
    '<div class="field"><label>รหัสผ่านใหม่</label><input id="cpw-new" type="password" placeholder="อย่างน้อย 4 ตัวอักษร" autocomplete="new-password"></div>' +
    '<div class="field"><label>ยืนยันรหัสผ่านใหม่</label><input id="cpw-new2" type="password" autocomplete="new-password"></div>' +
    '<button class="btn btn-primary" id="cpw-submit" style="width:100%" onclick="submitChangePw()">บันทึกรหัสใหม่ &amp; เข้าใช้งาน</button>';
}
window.submitChangePw = async function () {
  const oldp = (document.getElementById("cpw-old") || {}).value || "";
  const np = (document.getElementById("cpw-new") || {}).value || "";
  const np2 = (document.getElementById("cpw-new2") || {}).value || "";
  if (np.length < 4) { setLoginStatus("รหัสใหม่ต้องยาวอย่างน้อย 4 ตัว", "err"); return; }
  if (np !== np2) { setLoginStatus("ยืนยันรหัสใหม่ไม่ตรงกัน", "err"); return; }
  const btn = document.getElementById("cpw-submit"); if (btn) btn.disabled = true;
  setLoginStatus("กำลังบันทึก...", "");
  try {
    await api("/api/auth/change-password", "POST", { oldPassword: oldp, newPassword: np });
    setLoginStatus("เปลี่ยนรหัสสำเร็จ กำลังเข้าระบบ...", "ok");
    enterApp();
  } catch (err) {
    setLoginStatus(err.message || "เปลี่ยนรหัสไม่สำเร็จ", "err");
    if (btn) btn.disabled = false;
  }
};
function showOrgPicker(orgs) {
  $("#login-screen").classList.add("hidden");
  $("#pending-screen").classList.add("hidden");
  $("#app").classList.add("hidden");
  const pk = document.getElementById("org-picker"); if (!pk) return;
  pk.classList.remove("hidden");
  const grid = document.getElementById("org-picker-grid");
  grid.innerHTML = (orgs || []).map((o) =>
    '<button class="org-pick-card" style="--oc:' + orgColor(o.code) + '" onclick="pickOrg(\'' + esc(o.code) + '\')">' +
      '<span class="org-pick-name">' + esc(o.name || o.code) + '</span></button>').join("") +
    '<button class="org-pick-card admin" style="--oc:#64748b" onclick="pickOrg(\'\')">' +
      '<span class="org-pick-name"><i class="fa-solid fa-shield-halved"></i> ผู้ดูแลระบบ</span>' +
      '<span class="org-pick-sub">โดเมนหลัก · จัดการทุกองค์กร</span></button>';
}
window.pickOrg = function (code) {
  const val = code === "" ? "__base__" : code;
  document.cookie = "picked_org=" + encodeURIComponent(val) + "; path=/; max-age=86400; samesite=lax";
  location.reload();
};
window.changeOrg = function () {
  document.cookie = "picked_org=; path=/; max-age=0";
  location.reload();
};
window.openSwitchOrg = function () {
  const orgs = window._cfgOrgs || [];
  if (!orgs.length) { toast("ยังไม่มีองค์กร — ไปที่เมนู “จัดการองค์กร” เพื่อสร้างองค์กรก่อน", "warn"); return; }
  showOrgPicker(orgs);
};

async function logout() {
  try { await fetch("/api/auth/logout", { method: "POST", credentials: "include" }); } catch {}
  try { if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); } catch (e) {}
  State.user = null;
  showLogin();
  renderLoginForm();
  if (window._googleClientId) initGoogleButton(window._googleClientId);
  setLoginStatus("ออกจากระบบแล้ว", "ok");
}

// ---------------- Google Sign-in (สำหรับองค์กรที่ไม่ใช่ Freelance) ----------------
function inAppBrowserName() {
  const ua = navigator.userAgent || "";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "Facebook";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Line\//i.test(ua) || /\bLine\b/i.test(ua)) return "LINE";
  if (/MicroMessenger/i.test(ua)) return "WeChat";
  if (/Messenger/i.test(ua)) return "Messenger";
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return "TikTok";
  if (/Twitter/i.test(ua)) return "Twitter/X";
  if (/GSA\//i.test(ua)) return "Google App";
  if (/; wv\)/i.test(ua)) return "In-App WebView";
  const iOS = /iPhone|iPad|iPod/i.test(ua);
  if (iOS && !/Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) return "In-App Browser";
  return "";
}
function isHighConfidenceInApp(name) {
  return /Facebook|Instagram|LINE|WeChat|Messenger|TikTok|Twitter|Google App|In-App WebView/.test(name);
}
function showEmbeddedGuide(name) {
  const wrap = document.getElementById("google-btn");
  if (wrap) wrap.innerHTML = "";
  let host = document.getElementById("inapp-guide");
  if (!host) {
    host = document.createElement("div");
    host.id = "inapp-guide"; host.className = "inapp-guide";
    if (wrap && wrap.parentNode) wrap.parentNode.insertBefore(host, wrap);
  }
  const iOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  const how = iOS
    ? 'แตะปุ่มเมนูมุมขวาบน แล้วเลือก "เปิดในเบราว์เซอร์" หรือ "เปิดใน Safari"'
    : 'แตะปุ่มเมนูมุมขวาบน แล้วเลือก "เปิดในเบราว์เซอร์" (Chrome)';
  host.innerHTML =
    '<div class="inapp-ic"><i class="fa-solid fa-shield-halved"></i></div>' +
    '<h3>เปิดด้วยเบราว์เซอร์จริงเพื่อล็อกอิน Google</h3>' +
    '<p>คุณเปิดผ่านเบราว์เซอร์ในแอป' + (name ? " (" + esc(name) + ")" : "") +
    ' ซึ่ง Google ไม่อนุญาตให้ล็อกอิน (disallowed_useragent) — องค์กร Freelance ใช้อีเมล/รหัสผ่านด้านล่างได้เลย</p>' +
    '<p class="inapp-how">' + how + '</p>';
}
function ensureGsiScript() {
  if (window.google && window.google.accounts) return;
  let el = document.getElementById("gsi-script");
  if (!el) {
    el = document.createElement("script");
    el.id = "gsi-script"; el.src = "https://accounts.google.com/gsi/client"; el.async = true; el.defer = true;
    document.head.appendChild(el);
  }
}
function initGoogleButton(clientId, tries = 0) {
  if (tries === 0) ensureGsiScript();
  const wrap = document.getElementById("google-btn");
  if (!wrap) return;
  if (!window.google || !window.google.accounts || !window.google.accounts.id) {
    if (tries > 200) return;
    if (tries === 30) ensureGsiScript();
    return setTimeout(() => initGoogleButton(clientId, tries + 1), 150);
  }
  try {
    window.google.accounts.id.initialize({
      client_id: clientId, callback: onGoogleCredential,
      itp_support: true, use_fedcm_for_prompt: true, auto_select: false,
    });
    const avail = wrap.clientWidth || (document.documentElement.clientWidth - 80) || 300;
    const w = Math.max(220, Math.min(360, Math.round(avail)));
    window.google.accounts.id.renderButton(wrap, {
      theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", width: w, locale: "th",
    });
  } catch (e) { /* ปล่อยให้ใช้อีเมลแทนได้ */ }
}
async function onGoogleCredential(response) {
  setLoginStatus("กำลังตรวจสอบสิทธิ์...", "");
  try {
    const d = await api("/api/auth/login", "POST", { credential: response.credential });
    State.user = d.user;
    setLoginStatus("เข้าสู่ระบบสำเร็จ", "ok");
    enterApp();
  } catch (err) {
    setLoginStatus(err.message || "เข้าสู่ระบบไม่สำเร็จ", "err");
  }
}

// ================= APP ENTRY =================
function renderUserChip() {
  const u = State.user || {};
  $("#user-name").textContent = u.name || u.email || "";
  $("#user-role").textContent = roleTitle(u);
  const pic = $("#user-pic");
  if (u.picture) { pic.src = u.picture; pic.style.display = ""; } else { pic.style.display = "none"; }
}

async function enterApp() {
  if (State.user && State.user.status && State.user.status !== "active") return showPending();
  showApp();
  try { const c = await (await fetch("/api/config", { credentials: "include", cache: "no-store" })).json(); State.orgName = c.orgName || ""; if (!State.org) State.org = c.org || ""; } catch (e) {}
  updateOrgBadge();
  renderUserChip();
  startClock();
  await loadAllData();
  applyRolePermissions();
  updateNotifBadge();
  // ดึงแจ้งเตือนเป็นระยะ (หัวหน้าฝ่ายเห็นงานที่เพิ่งเสร็จโดยไม่ต้องรีเฟรช)
  clearInterval(window._notifPoll);
  window._notifPoll = setInterval(async () => {
    try { State.notifs = await api("/api/notifications"); updateNotifBadge();
      const panel = document.getElementById("notif-panel");
      if (panel && !panel.classList.contains("hidden")) renderNotifPanel();
    } catch (e) {}
  }, 90000);
  navTo("dashboard");
}

async function loadAllData() {
  try {
    const [tasks, equipment, bookings, campaigns] = await Promise.all([
      api("/api/tasks"), api("/api/equipment"), api("/api/bookings"), api("/api/campaigns"),
    ]);
    State.tasks = _arr(tasks); State.equipment = _arr(equipment); State.bookings = _arr(bookings); State.campaigns = _arr(campaigns);
  } catch (err) {
    if (err.message !== "unauthorized") toast("โหลดข้อมูลไม่สำเร็จ: " + err.message, "err");
  }
  // โหลดข้อมูล HR แยก (ไม่ให้พังทั้งแอปถ้าตาราง HR ยังไม่ถูกสร้าง)
  try {
    const [employees, leave, attendance] = await Promise.all([
      api("/api/employees"), api("/api/leave"), api("/api/attendance"),
    ]);
    State.employees = _arr(employees); State.leave = _arr(leave); State.attendance = _arr(attendance);
  } catch (e) { /* โมดูล HR อาจยังไม่พร้อม */ }
  try { State.analyses = _arr(await api("/api/ai-analyze")); } catch (e) { /* โมดูล AI อาจยังไม่พร้อม */ }
  try { State.users = _arr(await api("/api/users")); } catch (e) { /* เฉพาะหัวหน้า */ }
  if (State.isSuper) { try { const _os = await api("/api/orgs"); State.orgNames = {}; (_os||[]).forEach((o) => { State.orgNames[o.code] = o.name; }); } catch (e) {} }
  try { State.documents = _arr(await api("/api/documents")); } catch (e) { /* เอกสาร */ }
  try { State.notifs = _arr(await api("/api/notifications")); } catch (e) { /* แจ้งเตือน */ }
  try { State.maintenance = _arr(await api("/api/maintenance")); } catch (e) { /* ซ่อมบำรุง */ }
}

// ================= NAVIGATION =================
function navTo(view) {
  // การตลาดถูกยุบเข้าหน้า "เอกสาร" (finance) แล้ว → รีไดเรกต์ไปแท็บการตลาดในนั้น
  if (view === "marketing") { view = "finance"; State.finSub = "mkt_ops"; }
  const _allow = allowedViews();
  if (!_allow.includes(view)) view = _allow[0] || "dashboard";
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === view));
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $("#view-" + view).classList.add("active");
  $("#sidebar").classList.remove("open");
  if (view === "dashboard") renderDashboard();
  if (view === "kanban") renderKanban();
  if (view === "equipment") renderEquipment();
  if (view === "analytics") renderAnalytics();
  if (view === "hr") renderHR();
  if (view === "ai") renderAI();
  if (view === "finance") renderFinance();
  if (view === "marketing") renderMarketing();
  if (view === "orgs") renderOrgs();
  if (view === "compare") renderOrgCompare(true);
  if (view === "trash") renderTrash(true);
  try { syncReportButtons(); } catch (e) {}
}

// ================= DASHBOARD =================
function renderDashboard() {
  if (!canDelete()) return renderStaffDashboard();
  renderExecDashboard();
}

// ===== Executive AI Dashboard — KPI ทุกโมดูลจากข้อมูลจริง =====
function renderExecDashboard() {
  { const b = document.getElementById("btn-print-report"); if (b) b.classList.remove("hidden"); }
  const _ru = State.user || {};
  const _headDept = (_ru.role === "head" && !State.isSuper) ? _ru.dept : null;  // หัวหน้าฝ่าย → นับเฉพาะฝ่ายตน
  // ---------- HR ----------
  const emps = State.employees;
  const headcount = emps.length;
  const att = State.attendance;
  const punctual = att.length ? Math.round((1 - att.filter((a) => a.check_in && a.check_in > "09:00").length / att.length) * 100) : 100;
  const pendingLeave = State.leave.filter((l) => l.status === "pending").length;
  const perf = headcount ? Math.round(emps.reduce((s, e) => s + computeMetrics(e)[0], 0) / headcount) : 0;
  const turnover = headcount ? Math.round(emps.reduce((s, e) => s + computeMetrics(e)[9], 0) / headcount) : 0;
  const highRisk = emps.filter((e) => computeMetrics(e)[9] >= 60).length;
  // ---------- Finance ----------
  const fin = State.documents.filter((d) => d.module === "finance");
  const income = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
  const expense = fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
  const net = income - expense;
  const ar = fin.filter((d) => d.doc_type === "invoice" && !["paid", "rejected"].includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
  const finPending = fin.filter((d) => d.status === "pending").length;
  // ---------- Marketing ----------
  const totalViews = State.campaigns.reduce((s, c) => s + (c.total_views || 0), 0);
  const campaigns = State.campaigns.length;
  const sentiment = campaigns ? Math.round(State.campaigns.reduce((s, c) => s + (c.sent_pos || 0), 0) / campaigns) : 0;
  const mktPending = State.documents.filter((d) => d.module === "marketing" && d.status === "pending").length;
  // ---------- Asset & Lab ----------
  const eqTotal = State.equipment.length;
  const eqAvail = State.equipment.filter((e) => e.status === "Available").length;
  const eqInUse = State.equipment.filter((e) => e.status === "In-Use").length;
  const eqMaint = State.equipment.filter((e) => e.status === "Maintenance").length;
  const availRate = eqTotal ? Math.round((eqAvail / eqTotal) * 100) : 0;
  // ---------- Ops ----------
  const tasksTotal = State.tasks.length;
  const tasksDone = State.tasks.filter((t) => t.status === "done" && (!_headDept || t.dept === _headDept)).length;

  // state: good | warn | bad
  const KPIS = [
    { grp: "HR — บุคลากร", view: "hr", tone: 212, items: [
      { ic: "blue", icon: "fa-users", v: headcount, label: "พนักงานทั้งหมด", dk: "headcount", state: "good" },
      { ic: "green", icon: "fa-user-check", v: punctual + "%", label: "ตรงเวลา", dk: "punctual", target: "≥ 90%", state: punctual >= 90 ? "good" : "bad" },
      { ic: "violet", icon: "fa-gauge-high", v: perf, label: "ผลงานเฉลี่ย", dk: "perf", target: "≥ 70", state: perf >= 70 ? "good" : "warn" },
      { ic: "amber", icon: "fa-plane-departure", v: pendingLeave, label: "ลารออนุมัติ", dk: "leave", target: "0", state: pendingLeave > 0 ? "warn" : "good" },
      { ic: "amber", icon: "fa-person-circle-exclamation", v: turnover, label: "เสี่ยงลาออกเฉลี่ย", dk: "turnover", target: "≤ 50", state: turnover > 50 ? "bad" : "good" },
    ]},
    { grp: "Finance — การเงิน", view: "finance", tone: 158, items: [
      { ic: "green", icon: "fa-arrow-down", v: fmt(income) + " ฿", label: "รายรับรวม", dk: "income", state: "good", small: true },
      { ic: "amber", icon: "fa-arrow-up", v: fmt(expense) + " ฿", label: "รายจ่ายรวม", dk: "expense", state: "good", small: true },
      { ic: "blue", icon: "fa-scale-balanced", v: fmt(net) + " ฿", label: "กำไรสุทธิ (ไม่รวมงบลงทุน)", dk: "orgnet", target: "≥ 0", state: net >= 0 ? "good" : "bad", small: true },
      { ic: "violet", icon: "fa-file-invoice", v: fmt(ar) + " ฿", label: "ลูกหนี้คงค้าง", dk: "ar", state: ar > 0 ? "warn" : "good", small: true },
      { ic: "amber", icon: "fa-hourglass-half", v: finPending, label: "เอกสารรออนุมัติ", dk: "docpending", target: "0", state: finPending > 0 ? "warn" : "good" },
    ]},
    { grp: "Marketing — การตลาด", view: "analytics", tone: 276, items: [
      { ic: "amber", icon: "fa-eye", v: fmt(totalViews), label: "ยอดวิวรวม", dk: "views", state: "good" },
      { ic: "blue", icon: "fa-bullhorn", v: campaigns, label: "แคมเปญ", dk: "campaigns", state: "good" },
      { ic: "green", icon: "fa-face-smile", v: sentiment + "%", label: "ความรู้สึกบวกเฉลี่ย", dk: "sentiment", target: "≥ 60%", state: sentiment >= 60 ? "good" : "warn" },
      { ic: "violet", icon: "fa-file-lines", v: mktPending, label: "เอกสารตลาดรออนุมัติ", dk: "mktpending", target: "0", state: mktPending > 0 ? "warn" : "good", view: "marketing" },
    ]},
    { grp: "Asset & Lab — ทรัพย์สิน", view: "equipment", tone: 190, items: [
      { ic: "green", icon: "fa-camera", v: eqAvail + "/" + eqTotal, label: "อุปกรณ์พร้อมใช้", dk: "eqavail", target: "≥ 50%", state: availRate >= 50 ? "good" : "warn" },
      { ic: "blue", icon: "fa-circle-play", v: eqInUse, label: "กำลังใช้งาน", dk: "eqinuse", state: "good" },
      { ic: "amber", icon: "fa-screwdriver-wrench", v: eqMaint, label: "ซ่อมบำรุง", dk: "maint", target: "0", state: eqMaint > 0 ? "warn" : "good" },
      { ic: "violet", icon: "fa-calendar-check", v: State.bookings.length, label: "การจองทั้งหมด", dk: "bookings", state: "good" },
    ]},
    { grp: "งานผลิต — Operations", view: "kanban", tone: 235, items: [
      { ic: "blue", icon: "fa-list-check", v: tasksTotal, label: "งานทั้งหมด", dk: "tasks", state: "good" },
      { ic: "green", icon: "fa-circle-check", v: tasksDone, label: "งานเสร็จสิ้น", dk: "tasksdone", state: "good" },
    ]},
  ];

  $("#stat-grid").innerHTML = KPIS.map((g) => {
    const hue = g.tone || 212;
    const border = `hsl(${hue},64%,50%)`;                 // ขอบการ์ด: สีเดียวทั้งคอลัมน์
    const headC = `hsl(${hue},60%,42%)`;
    return `<div class="kpi-group-head" style="color:${headC}"><i class="fa-solid fa-layer-group" style="color:${border}"></i> ${g.grp}</div>` +
    g.items.map((k, i) => {
      const view = k.view || g.view;
      const L1 = 63 - i * 6;                               // ไล่เฉดไอคอน อ่อน→เข้ม
      const ic = `linear-gradient(135deg, hsl(${hue},74%,${L1}%), hsl(${hue},76%,${L1 - 13}%))`;
      return `<div class="stat kpi kpi-${k.state}" style="--kb:${border}" onclick="${k.dk ? "openAlertDetail('" + k.dk + "')" : "navTo('" + view + "')"}" title="ดูรายละเอียด ${g.grp} — แตะเพื่อดูรายการ">
        <div class="stat-ic" style="background:${ic}"><i class="fa-solid ${k.icon}"></i></div>
        <div class="stat-info"><b style="font-size:${k.small ? "17px" : "23px"}">${k.v}</b><span>${k.label}</span>
        ${k.target ? `<span class="kpi-target ${k.state === "bad" ? "bad" : ""}">เป้า ${k.target}</span>` : ""}</div>
      </div>`;
    }).join("");
  }).join("");

  // ---------- AI Insight + แจ้งเตือน ----------
  const alerts = [];
  if (net < 0) alerts.push({ t: "การเงิน", m: "กำไรสุทธิติดลบ " + fmt(net) + " ฿ — ควรทบทวนรายจ่าย/เร่งเก็บหนี้", v: "finance", k: "netloss" });
  if (punctual < 90) alerts.push({ t: "HR", m: "อัตราตรงเวลา " + punctual + "% ต่ำกว่าเป้า 90%", v: "hr", k: "punctual" });
  if (turnover > 50) alerts.push({ t: "HR", m: "ความเสี่ยงลาออกเฉลี่ย " + turnover + " สูงกว่าเป้า — มี " + highRisk + " คนเสี่ยงสูง", v: "hr", k: "turnover" });
  if (finPending + mktPending > 0) alerts.push({ t: "เอกสาร", m: "มีเอกสารรออนุมัติ " + (finPending + mktPending) + " รายการ", v: "finance", k: "docpending" });
  if (pendingLeave > 0) alerts.push({ t: "HR", m: "คำขอลารออนุมัติ " + pendingLeave + " รายการ", v: "hr", k: "leave" });
  if (eqMaint > 0) alerts.push({ t: "ทรัพย์สิน", m: "อุปกรณ์ซ่อมบำรุง " + eqMaint + " ชิ้น", v: "equipment", k: "maint" });
  if (sentiment && sentiment < 60) alerts.push({ t: "การตลาด", m: "ความรู้สึกบวกเฉลี่ย " + sentiment + "% ต่ำกว่าเป้า 60%", v: "analytics", k: "sentiment" });

  const summary = net >= 0
    ? "ภาพรวมองค์กรอยู่ในเกณฑ์ดี กำไรสุทธิ " + fmt(net) + " ฿"
    : "ต้องเฝ้าระวัง: กำไรสุทธิติดลบ " + fmt(net) + " ฿";
  $("#exec-insight").innerHTML =
    '<div class="card exec-card">' +
      '<div class="exec-head"><h3><i class="fa-solid fa-robot"></i> AI Insight ผู้บริหาร</h3>' +
        '<span class="exec-badge ' + (alerts.length ? "warn" : "ok") + '">' + (alerts.length ? alerts.length + " การแจ้งเตือน" : "ไม่มีการแจ้งเตือน") + '</span></div>' +
      '<p class="exec-summary">' + esc(summary) + ' · รายรับ ' + fmt(income) + ' ฿ · รายจ่าย ' + fmt(expense) + ' ฿ · พนักงาน ' + headcount + ' คน · งานเสร็จ ' + tasksDone + "/" + tasksTotal + '</p>' +
      (alerts.length
        ? '<div class="exec-alerts">' + alerts.map((a) =>
            '<div class="exec-alert" onclick="openAlertDetail(\'' + (a.k || "") + '\')" title="ดูว่าใครคือปัญหา"><i class="fa-solid fa-triangle-exclamation"></i> <b>[' + a.t + ']</b> ' + esc(a.m) + ' <span style="margin-left:auto;font-size:11px;white-space:nowrap"><i class="fa-solid fa-magnifying-glass"></i> ดูรายละเอียด</span></div>').join("")
          + '</div>'
        : '<div class="exec-ok"><i class="fa-solid fa-circle-check"></i> ทุก KPI อยู่ในเป้าหมาย</div>') +
    '</div>';

  // ---------- สรุปรายสาขา (เฉพาะ super admin ที่หน้าหลัก — รวมทุกองค์กร) ----------
  if (State.isSuper && !State.org) {
    const doneS = ["paid", "approved", "done"];
    const orgSet = new Set();
    State.employees.forEach((e) => orgSet.add(e.org || ""));
    State.tasks.forEach((t) => orgSet.add(t.org || ""));
    (State.documents || []).forEach((d) => orgSet.add(d.org || ""));
    const brows = [...orgSet].filter((c) => c !== "").sort().map((c) => {
      const emp = State.employees.filter((e) => (e.org || "") === c).length;
      const tk = State.tasks.filter((t) => (t.org || "") === c);
      const tkDone = tk.filter((t) => t.status === "done").length;
      const dfin = (State.documents || []).filter((d) => (d.org || "") === c && d.module === "finance");
      const inc = dfin.filter((d) => INCOME_TYPES.includes(d.doc_type) && doneS.includes(d.status)).reduce((a, d) => a + (d.amount || 0), 0);
      const exp = dfin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && doneS.includes(d.status)).reduce((a, d) => a + (d.amount || 0), 0);
      const nm = (State.orgNames && State.orgNames[c]) || c.toUpperCase();
      return '<tr style="cursor:pointer;border-left:4px solid ' + orgColor(c) + '" onclick="pickOrg(\'' + esc(c) + '\')" title="เข้าไปดูสาขานี้">' +
        '<td><span class="org-dot" style="background:' + orgColor(c) + '"></span> <b>' + esc(nm) + '</b> <span class="emp-pos">' + esc(c) + '</span></td>' +
        '<td style="text-align:center">' + emp + '</td>' +
        '<td style="text-align:center">' + tkDone + '/' + tk.length + '</td>' +
        '<td style="text-align:right;color:#16a34a">' + fmt(inc) + '</td>' +
        '<td style="text-align:right;color:#d97706">' + fmt(exp) + '</td>' +
        '<td style="text-align:right"><b>' + fmt(inc - exp) + '</b></td></tr>';
    }).join("");
    if (brows) {
      $("#exec-insight").innerHTML +=
        '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-sitemap"></i> สรุปรายสาขา (รวมทุกองค์กร)</h3>' +
        '<p class="soc-note">แตะแถวเพื่อเข้าไปดูข้อมูลของสาขานั้น</p>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>สาขา</th><th style="text-align:center">พนักงาน</th><th style="text-align:center">งานเสร็จ</th><th style="text-align:right">รายรับ (฿)</th><th style="text-align:right">รายจ่าย (฿)</th><th style="text-align:right">กำไรสุทธิ (฿)</th></tr></thead><tbody>' + brows + '</tbody></table></div></div>';
    }
  }

  // ---------- charts ----------
  const plat = { yt: 0, tt: 0, fb: 0, ig: 0 };
  State.campaigns.forEach((c) => { const bp = c.by_platform || {}; Object.keys(plat).forEach((k) => plat[k] += bp[k] || 0); });
  // รวมยอดวิวจากผลวิเคราะห์คอนเทนต์จริงด้วย (ดึงข้อมูลทุกแหล่งมาแสดง)
  _arr(State.analyses).forEach((a) => { const pk = a.platform; if (plat[pk] !== undefined) plat[pk] += Number((a.metrics || {}).views) || 0; });
  drawChart("chart-platform", "bar", {
    labels: Object.keys(plat).map((k) => PLATFORM_LABEL[k]),
    datasets: [{ label: "ยอดวิว", data: Object.values(plat), backgroundColor: ["#ef4444", "#06b6d4", "#2563eb", "#db2777"], borderRadius: 8 }],
  }, { plugins: { legend: { display: false } } });
  const counts = STATUS_COL.map((c) => State.tasks.filter((t) => t.status === c.key).length);
  drawChart("chart-tasks", "doughnut", {
    labels: STATUS_COL.map((c) => c.label),
    datasets: [{ data: counts, backgroundColor: ["#94a3b8", "#7c3aed", "#2563eb", "#d97706", "#16a34a"] }],
  }, { plugins: { legend: { position: "bottom" } } });
  drawChart("chart-finance", "bar", {
    labels: ["รายรับ", "รายจ่าย", "กำไรสุทธิ"],
    datasets: [{ label: "บาท", data: [income, expense, net], backgroundColor: ["#16a34a", "#d97706", net >= 0 ? "#2563eb" : "#dc2626"], borderRadius: 8 }],
  }, { plugins: { legend: { display: false } } });

  renderDashControls();
  renderDashExtra();
  applyDashVisibility();
}

// ---------- แดชบอร์ด: ปรับการแสดงผล (เลือกซ่อน/แสดงส่วนต่าง ๆ) + รายละเอียดทุกด้าน ----------
const DASH_SECTIONS = [
  { k: "charts", t: "กราฟภาพรวม", el: "dash-charts" },
  { k: "insight", t: "AI & แจ้งเตือน", el: "exec-insight" },
  { k: "kpi", t: "KPI รายฝ่าย", el: "stat-grid" },
  { k: "extra", t: "ตารางรายละเอียด", el: "dash-extra" },
];
function dashShow() {
  try { const j = JSON.parse(localStorage.getItem("dash_show")); if (Array.isArray(j)) return new Set(j); } catch (e) {}
  return new Set(DASH_SECTIONS.map((x) => x.k));
}
window.toggleDashSection = function (k) {
  const set = dashShow(); if (set.has(k)) set.delete(k); else set.add(k);
  try { localStorage.setItem("dash_show", JSON.stringify([...set])); } catch (e) {}
  renderDashControls(); applyDashVisibility();
};
function applyDashVisibility() {
  const set = dashShow();
  DASH_SECTIONS.forEach((x) => { const el = document.getElementById(x.el); if (el) el.style.display = set.has(x.k) ? "" : "none"; });
}
function renderDashControls() {
  const box = document.getElementById("dash-controls"); if (!box) return;
  const set = dashShow();
  box.innerHTML = '<div class="range-bar"><span><i class="fa-solid fa-sliders"></i> ปรับการแสดงผล:</span>' +
    DASH_SECTIONS.map((x) => '<button type="button" class="range-btn' + (set.has(x.k) ? " on" : "") + '" onclick="toggleDashSection(\'' + x.k + '\')">' +
      '<i class="fa-solid ' + (set.has(x.k) ? "fa-eye" : "fa-eye-slash") + '"></i> ' + x.t + '</button>').join("") + '</div>';
}
function renderDashExtra() {
  const box = document.getElementById("dash-extra"); if (!box) return;
  const _ru = State.user || {};
  const scope = (_ru.role === "head" && !State.isSuper) ? norm(_ru.dept) : null;
  const emps = _arr(State.employees).filter((e) => !scope || norm(e.dept) === scope);
  const att = _arr(State.attendance);
  const tasks = _arr(State.tasks).filter((t) => !scope || norm(t.dept) === scope);
  const docs = _arr(State.documents).filter((d) => d.module === "finance");
  const eq = _arr(State.equipment);
  const paidOk = (d) => ["paid", "approved", "done"].includes(d.status);
  const money = (n) => fmt(Math.round(n)) + " ฿";

  // HR ตามฝ่าย
  const hrByDept = {};
  emps.forEach((e) => { const d = e.dept || "other"; hrByDept[d] = (hrByDept[d] || 0) + 1; });
  const hrRows = Object.keys(hrByDept).map((d) =>
    '<tr style="border-left:4px solid ' + (DEPT_COLOR[d] || "#94a3b8") + '"><td>' + esc(HR_DEPT[d] || d) + '</td><td style="text-align:right">' + hrByDept[d] + ' คน</td></tr>').join("") || '<tr><td colspan="2" class="empty">-</td></tr>';

  // การเงินตามหมวด
  const finByType = {};
  docs.filter(paidOk).forEach((d) => { const k = d.doc_type; finByType[k] = finByType[k] || 0; finByType[k] += Number(d.amount) || 0; });
  const finRows = Object.keys(finByType).sort((a, b) => finByType[b] - finByType[a]).map((k) =>
    '<tr><td>' + esc((DOC_TYPES[k] && DOC_TYPES[k].label) || k) + '</td><td style="text-align:right">' + money(finByType[k]) + '</td></tr>').join("") || '<tr><td colspan="2" class="empty">-</td></tr>';

  // งานตามสถานะ
  const taskRows = STATUS_COL.map((c) => {
    const n = tasks.filter((t) => t.status === c.key).length;
    return '<tr><td>' + esc(c.label) + '</td><td style="text-align:right">' + n + ' งาน</td></tr>';
  }).join("");

  // อุปกรณ์ตามสถานะ
  const eqBy = {};
  eq.forEach((e) => { const k = e.status || "-"; eqBy[k] = (eqBy[k] || 0) + 1; });
  const eqRows = Object.keys(eqBy).map((k) => '<tr><td>' + esc(k) + '</td><td style="text-align:right">' + eqBy[k] + ' ชิ้น</td></tr>').join("") || '<tr><td colspan="2" class="empty">ไม่มีอุปกรณ์</td></tr>';

  const card = (icon, title, rows) =>
    '<div class="card"><h3><i class="fa-solid ' + icon + '"></i> ' + title + '</h3><div class="table-wrap"><table class="data-table"><tbody>' + rows + '</tbody></table></div></div>';

  box.innerHTML = '<div class="dash-extra-grid">' +
    card("fa-users", "พนักงานตามฝ่าย", hrRows) +
    card("fa-file-invoice-dollar", "การเงินตามหมวด (อนุมัติ/จ่าย)", finRows) +
    card("fa-table-columns", "งานตามสถานะ" + (scope ? " (ฝ่ายคุณ)" : ""), taskRows) +
    (scope ? "" : card("fa-camera", "อุปกรณ์ตามสถานะ", eqRows)) +
    '</div>';
}

function drawChart(id, type, data, options) {
  const ctx = document.getElementById(id);
  if (!ctx || !window.Chart) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(ctx, { type, data, options: { responsive: true, maintainAspectRatio: false, ...(options || {}) } });
}
function fmt(n) { return (n || 0).toLocaleString("th-TH"); }
// แปลงชั่วโมง (ทศนิยม) เป็นข้อความ "X ชั่วโมง Y นาที"
function taskTime(x) {
  if (!x) return "";
  const m = String(x).replace("T", " ").match(/(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2})/);
  if (!m) return String(x).slice(0, 16);
  const TM = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  return Number(m[3]) + " " + TM[Number(m[2]) - 1] + " " + m[4] + ":" + m[5];
}
function hoursText(h) {
  h = Number(h) || 0;
  let m = Math.round(h * 60);
  const hh = Math.floor(m / 60); m = m % 60;
  if (hh && m) return hh + " ชั่วโมง " + m + " นาที";
  if (hh) return hh + " ชั่วโมง";
  return m + " นาที";
}

// ================= KANBAN =================
function renderKanban() {
  const filter = $("#kanban-filter").value;
  const board = $("#kanban-board");
  board.innerHTML = "";
  STATUS_COL.forEach((col) => {
    const items = State.tasks.filter((t) => t.status === col.key && (filter === "all" || t.dept === filter));
    const colEl = el("div", "kcol");
    colEl.dataset.status = col.key;
    colEl.innerHTML = `<div class="kcol-head"><span>${col.label}</span><span class="count">${items.length}</span></div>`;
    items.forEach((t) => colEl.appendChild(taskCard(t)));
    colEl.addEventListener("dragover", (e) => { e.preventDefault(); colEl.classList.add("drop-hover"); });
    colEl.addEventListener("dragleave", () => colEl.classList.remove("drop-hover"));
    colEl.addEventListener("drop", (e) => { e.preventDefault(); colEl.classList.remove("drop-hover"); onTaskDrop(e, col.key); });
    board.appendChild(colEl);
  });
}
function norm(x) { return String(x || "").trim().toLowerCase(); }
function myEmployee() {
  const em = norm(State.user && State.user.email);
  if (!em) return null;
  return State.employees.find((e) => norm(e.user_email) === em || norm(e.email) === em) || null;
}
function myEmpName() { const e = myEmployee(); return (e && e.name) || (State.user && State.user.name) || ""; }
function isTaskOwner(t) {
  const a = norm(t.assignee); if (!a) return false;
  return a === norm(myEmpName()) || a === norm(State.user && State.user.name);
}
// เจ้าของงาน หรือ หัวหน้าฝ่ายของงานนั้น หรือ ผู้บริหาร เท่านั้นที่ย้ายได้
function canMoveTask(t) {
  const u = State.user || {};
  if (State.isSuper || u.role === "executive" || u.role === "org_admin") return true;
  if (isFreelanceOrg()) return true;   // Freelance: ทุกคนย้าย/แก้การ์ดได้ (ทีมแบนราบ)
  if (u.role === "head" && norm(u.dept) === norm(t.dept)) return true;
  return isTaskOwner(t);
}
// Freelance หรือหัวหน้า/ผู้บริหาร = เปิดแก้/สร้าง/ลบการ์ดงานได้
function canTaskEdit() { return canDelete() || isFreelanceOrg(); }

function taskCard(t) {
  const c = el("div", "kcard");
  const movable = canMoveTask(t);
  c.draggable = movable;
  if (!movable) c.classList.add("locked");
  c.dataset.id = t.id;
  c.innerHTML = `<div class="kt">${esc(t.title)} ${movable ? "" : '<span class="klock" title="เฉพาะเจ้าของงาน/หัวหน้าฝ่าย/ผู้บริหารเท่านั้นที่ย้ายได้"><i class="fa-solid fa-lock"></i></span>'}</div>
    <div class="kmeta"><span class="dept-tag dept-${t.dept}">${DEPT_LABEL[t.dept] || t.dept}</span>${showOrgTag() ? " " + orgBadge(t.org) : ""}
    <span><i class="fa-regular fa-user"></i> ${esc(t.assignee || "-")}</span></div>
    <div class="kmeta" style="margin-top:6px"><span><i class="fa-regular fa-calendar"></i> ${esc(t.due_date || "-")}</span></div>
    <div class="ktime">
      ${t.created_at ? `<span title="เวลาสั่งงาน"><i class="fa-solid fa-flag-checkered"></i> สั่งงาน ${esc(taskTime(t.created_at))}</span>` : ""}
      ${t.updated_at && t.updated_at !== t.created_at ? `<span title="อัปเดตล่าสุดตามการย้ายการ์ด"><i class="fa-solid fa-arrows-rotate"></i> อัปเดต ${esc(taskTime(t.updated_at))}</span>` : ""}
      ${t.status === "done" && t.done_at ? `<span class="kdone" title="เวลาเสร็จสิ้น"><i class="fa-solid fa-circle-check"></i> เสร็จ ${esc(taskTime(t.done_at))}</span>` : ""}
    </div>`;
  c.addEventListener("dragstart", () => { c.classList.add("dragging"); window._dragId = t.id; });
  c.addEventListener("dragend", () => c.classList.remove("dragging"));
  if (canTaskEdit()) c.addEventListener("click", () => openTaskModal(t));
  else if (movable) c.addEventListener("click", () => openMoveModal(t));
  return c;
}
// เจ้าของงาน (ไม่ใช่หัวหน้า/ผู้บริหาร) ใช้เปลี่ยนสถานะแบบไม่ต้องลาก (ดีบนมือถือ)
function openMoveModal(t) {
  const html = selectField("สถานะงาน", "status", statusOptions(), t.status);
  openModal("ย้ายสถานะงาน: " + t.title, html, async (fd) => {
    const status = fd.get("status");
    if (status === t.status) return;
    try {
      await api("/api/tasks", "PUT", { id: t.id, status });
      toast("ย้ายงานแล้ว" + (status === "done" ? " · แจ้งหัวหน้าฝ่ายแล้ว" : ""), "ok");
      await loadAllData(); renderKanban(); updateNotifBadge();
    } catch (err) { toast(err.message, "err"); }
  });
}
async function onTaskDrop(e, newStatus) {
  const id = window._dragId; if (!id) return;
  const t = State.tasks.find((x) => x.id == id); if (!t) return;
  if (!canMoveTask(t)) { toast("คุณไม่มีสิทธิ์ย้ายงานนี้", "warn"); return; }
  if (t.status === newStatus) return;
  const prev = t.status; t.status = newStatus; renderKanban();
  try {
    await api("/api/tasks", "PUT", { id: t.id, status: newStatus });
    toast("ย้ายงานแล้ว" + (newStatus === "done" ? " · แจ้งหัวหน้าฝ่ายแล้ว" : ""), "ok");
    if (newStatus === "done") { try { State.notifs = await api("/api/notifications"); updateNotifBadge(); } catch (e) {} }
  } catch (err) { t.status = prev; renderKanban(); toast(err.message, "err"); }
}
function deptOptions() { return Object.keys(DEPT_LABEL).map((k) => ({ v: k, t: DEPT_LABEL[k] })); }
function statusOptions() { return STATUS_COL.map((c) => ({ v: c.key, t: c.label })); }

// รายชื่อผู้รับผิดชอบ = พนักงานในแผนกนั้นที่ลงทะเบียนด้วย Gmail (มีบัญชีล็อกอิน)
function assigneeOptions(dept, current) {
  const inDept = State.employees.filter((e) => (norm(e.dept) === norm(dept) || (e.depts || "").split(",").map((x) => norm(x)).includes(norm(dept))) && (e.status === "active" || !e.status));
  const linked = inDept.filter((e) => e.user_email);   // ลงทะเบียนด้วย Gmail แล้ว
  const base = linked.length ? linked : inDept;         // ถ้ายังไม่มีใครผูก Gmail ใช้รายชื่อทั้งแผนก
  const opts = [{ v: "", t: "— เลือกผู้รับผิดชอบ —" }];
  base.forEach((e) => opts.push({
    v: e.name,
    t: e.name + (e.position ? " (" + e.position + ")" : "") + (e.user_email ? " ✓" : ""),
  }));
  if (current && !base.some((e) => e.name === current)) opts.push({ v: current, t: current + " (เดิม)" });
  return opts;
}
function buildSelectOptions(options, value) {
  return options.map((o) => '<option value="' + esc(o.v) + '"' + (o.v === value ? " selected" : "") + '>' + esc(o.t) + '</option>').join("");
}

function openTaskModal(task) {
  const isEdit = !!task;
  const t = task || { title: "", dept: "creative", assignee: "", due_date: "", status: "brief" };
  let html = field("ชื่องาน", "title", "text", t.title, "required") +
    selectField("แผนก", "dept", deptOptions(), t.dept) +
    selectField("ผู้รับผิดชอบ", "assignee", assigneeOptions(t.dept, t.assignee), t.assignee) +
    field("กำหนดส่ง", "due_date", "date", t.due_date) +
    selectField("สถานะ", "status", statusOptions(), t.status);
  if (isEdit && canTaskEdit()) html += `<button type="button" class="btn btn-danger" id="task-del"><i class="fa-solid fa-trash"></i> ลบงานนี้</button>`;
  openModal(isEdit ? "แก้ไขงาน" : "เพิ่มงานใหม่", html, async (fd) => {
    const payload = Object.fromEntries(fd.entries());
    if (isEdit) { await api("/api/tasks", "PUT", { ...payload, id: t.id }); toast("บันทึกงานแล้ว"); }
    else { await api("/api/tasks", "POST", payload); toast("เพิ่มงานแล้ว"); }
    await loadAllData(); renderKanban();
  });
  // เปลี่ยนแผนก → อัปเดตรายชื่อผู้รับผิดชอบให้ตรงแผนกใหม่
  const deptSel = document.querySelector('#modal-form select[name="dept"]');
  const assigneeSel = document.querySelector('#modal-form select[name="assignee"]');
  if (deptSel && assigneeSel) {
    deptSel.addEventListener("change", () => {
      assigneeSel.innerHTML = buildSelectOptions(assigneeOptions(deptSel.value, ""), "");
    });
  }
  if (isEdit && canTaskEdit()) $("#task-del").onclick = async () => {
    if (!confirm("ลบงานนี้?")) return;
    try { await api("/api/tasks", "DELETE", { id: t.id }); toast("ลบงานแล้ว"); closeModal(); await loadAllData(); renderKanban(); }
    catch (err) { toast(err.message, "err"); }
  };
}
// องค์กร Freelance (b): ทีมแบนราบ ทุกคนเป็นผู้ผลิตอิสระ + มีสิทธิ์เต็มในองค์กรตัวเอง (ไม่มีเงินเดือน)
function isFreelanceOrg() { return (State.org || "") === "b"; }
function canDelete() { return State.isSuper || isFreelanceOrg() || (State.user && (State.user.role === "executive" || State.user.role === "org_admin" || State.user.role === "head")); }
function canEditHR() { return State.isSuper || isFreelanceOrg() || (State.user && (State.user.role === "executive" || State.user.role === "org_admin" || State.user.role === "head" || State.user.dept === "hr")); }
function canManageEmp() { return State.isSuper || isFreelanceOrg() || (State.user && (State.user.role === "executive" || State.user.role === "org_admin" || State.user.dept === "hr")); }
function canAccessRequests() { return State.isSuper || isFreelanceOrg() || (State.user && (State.user.role === "executive" || State.user.role === "org_admin" || (State.user.role === "head" && State.user.dept === "hr"))); }
function canManageFinance() { return State.isSuper || isFreelanceOrg() || (State.user && (State.user.role === "executive" || State.user.role === "org_admin" || (State.user.role === "head" && State.user.dept === "finance"))); }

// ================= EQUIPMENT =================
const STATUS_CLASS = { "Available": "st-available", "In-Use": "st-inuse", "Maintenance": "st-maintenance" };
const STATUS_TH = { "Available": "ว่าง", "In-Use": "กำลังใช้งาน", "Maintenance": "ซ่อมบำรุง" };
function renderEquipment() {
  const grid = $("#equip-grid");
  const exec = State.isSuper || (State.user && (State.user.role === "executive" || State.user.role === "org_admin"));
  grid.innerHTML = State.equipment.map((e) => {
    const pending = e.approval === "pending";
    const bookable = e.status === "Available" && !pending;
    return `
    <div class="equip ${pending ? "eq-pending" : ""}">
      ${e.photo ? `<div class="eq-photo"><img src="${e.photo}" onclick="showEqPhoto('${esc(e.id)}')" alt=""></div>` : ""}
      <div class="eq-top"><div><div class="eq-id">${esc(e.id)}</div><div class="eq-name">${esc(e.name)}</div>
        <div class="eq-cat"><i class="fa-solid fa-tag"></i> ${esc(e.category || "-")}</div></div>
        ${pending ? '<span class="status-pill st-maintenance">รออนุมัติ</span>' : `<span class="status-pill ${STATUS_CLASS[e.status] || ""}">${STATUS_TH[e.status] || e.status}</span>`}</div>
      <div class="eq-foot"><span class="eq-cat">${e.due_date && e.due_date !== "-" ? "คืน: " + esc(e.due_date) : "&nbsp;"}</span>
        <div class="eq-actions">
          <button class="btn ${bookable ? "btn-primary" : "btn-ghost"}" ${bookable ? "" : "disabled"}
            onclick="openBookingModal('${esc(e.id)}')"><i class="fa-regular fa-calendar-plus"></i> จอง</button>
          <button class="btn btn-ghost" onclick="openRepairModal('${esc(e.id)}')" title="แจ้งซ่อม"><i class="fa-solid fa-screwdriver-wrench"></i></button>
          ${exec && pending ? `<button class="btn btn-approve" onclick="approveEquipment('${esc(e.id)}')" title="อนุมัติอุปกรณ์"><i class="fa-solid fa-check"></i></button>` : ""}
          ${exec ? `<button class="btn btn-danger" onclick="delEquipment('${esc(e.id)}')" title="ลบอุปกรณ์ (เฉพาะผู้บริหาร)"><i class="fa-solid fa-trash"></i></button>` : ""}
        </div></div>
    </div>`;
  }).join("") || `<div class="empty">ยังไม่มีอุปกรณ์</div>`;

  const BK_STATUS = { pending: "รออนุมัติ", approved: "อนุมัติ", rejected: "ปฏิเสธ" };
  const bkCls = (st) => st === "approved" ? "lv-approved" : st === "rejected" ? "lv-rejected" : "lv-pending";
  const isOwner = (b) => { const n = norm(b.booking_user); return !!n && (n === norm(myEmpName()) || n === norm(State.user && State.user.name)); };
  const mng = canDelete();
  const rows = State.bookings.slice(0, 40).map((b) => {
    const eq = State.equipment.find((e) => e.id === b.equipment_id);
    const st = b.status || "approved";
    let act = "";
    if (mng && st === "pending") {
      act += '<button class="btn btn-approve" onclick="approveBooking(' + b.id + ')" title="อนุมัติ"><i class="fa-solid fa-check"></i></button> ';
      act += '<button class="btn btn-reject" onclick="rejectBooking(' + b.id + ')" title="ปฏิเสธ (ใส่เหตุผล)"><i class="fa-solid fa-ban"></i></button> ';
    }
    if (st === "approved" && (mng || isOwner(b))) act += '<button class="btn btn-ghost" onclick="cancelBooking(' + b.id + ')"><i class="fa-solid fa-rotate-left"></i> คืน</button> ';
    if (st === "pending" && isOwner(b) && !mng) act += '<button class="btn btn-ghost" onclick="cancelBooking(' + b.id + ')" title="ยกเลิกคำขอ"><i class="fa-solid fa-xmark"></i> ยกเลิก</button> ';
    if (st === "rejected" && mng) act += '<button class="btn btn-ghost" onclick="cancelBooking(' + b.id + ')" title="ลบรายการ"><i class="fa-solid fa-trash"></i></button> ';
    const pill = '<span class="leave-pill ' + bkCls(st) + '"' + (st === "rejected" && b.reject_reason ? ' title="เหตุผล: ' + esc(b.reject_reason) + '"' : '') + '>' + (BK_STATUS[st] || st) + '</span>';
    return `<tr><td>${esc(b.equipment_id)}</td><td>${esc(eq ? eq.name : "-")}</td><td>${esc(b.booking_user)}</td>
      <td>${esc(b.start_date)} → ${esc(b.end_date)}</td><td>${pill}</td>
      <td style="white-space:nowrap">${act || "-"}</td></tr>`;
  }).join("");
  $("#bookings-table").innerHTML =
    `<thead><tr><th>รหัส</th><th>อุปกรณ์</th><th>ผู้จอง</th><th>ช่วงวันที่</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">ยังไม่มีการจอง</td></tr>'}</tbody>`;

  renderMaintenanceTable();
}

const MT_STATUS = { reported: "รอผู้บริหารอนุมัติ", approved: "อนุมัติแล้ว (รอรับเข้า)", in_repair: "กำลังซ่อม", done: "ซ่อมเสร็จ", rejected: "ไม่อนุมัติ" };
function mtCls(st) { return st === "done" || st === "approved" ? "lv-approved" : st === "rejected" ? "lv-rejected" : "lv-pending"; }
function renderMaintenanceTable() {
  const el = document.getElementById("maintenance-table"); if (!el) return;
  const mng = canDelete();
  const exec = State.isSuper || (State.user && (State.user.role === "executive" || State.user.role === "org_admin"));
  const rows = (State.maintenance || []).slice(0, 40).map((m) => {
    const st = m.status || "reported";
    let act = "";
    if (st === "reported" && exec) {
      act += '<button class="btn btn-approve" onclick="approveRepair(' + m.id + ')" title="อนุมัติซ่อม"><i class="fa-solid fa-check"></i></button> ';
      act += '<button class="btn btn-reject" onclick="rejectRepair(' + m.id + ')" title="ไม่อนุมัติ (ใส่เหตุผล)"><i class="fa-solid fa-ban"></i></button> ';
    }
    if (st === "approved" && mng) act += '<button class="btn btn-ghost" onclick="receiveRepair(' + m.id + ')" title="รับเข้าซ่อม"><i class="fa-solid fa-inbox"></i> รับเข้า</button> ';
    if (st === "in_repair" && mng) act += '<button class="btn btn-ghost" onclick="completeRepair(' + m.id + ')" title="ซ่อมเสร็จ"><i class="fa-solid fa-flag-checkered"></i> เสร็จ</button> ';
    if (mng) act += '<button class="btn btn-danger" onclick="delRepair(' + m.id + ')" title="ลบ"><i class="fa-solid fa-trash"></i></button>';
    const pill = '<span class="leave-pill ' + mtCls(st) + '"' + (st === "rejected" && m.reject_reason ? ' title="เหตุผล: ' + esc(m.reject_reason) + '"' : '') + '>' + (MT_STATUS[st] || st) + '</span>';
    const costTxt = st === "done" && m.cost ? " · ค่าซ่อม " + fmt(m.cost) + " ฿" : "";
    return `<tr><td>${esc(m.equipment_id)}</td><td>${esc(m.equipment_name || "-")}</td><td>${esc(m.issue || "-")}${costTxt}</td>
      <td>${esc(m.reporter || "-")}</td><td>${pill}</td><td style="white-space:nowrap">${act || "-"}</td></tr>`;
  }).join("");
  el.innerHTML = `<thead><tr><th>รหัส</th><th>อุปกรณ์</th><th>อาการ/รายละเอียด</th><th>ผู้แจ้ง</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">ยังไม่มีงานซ่อมบำรุง</td></tr>'}</tbody>`;
}
window.openRepairModal = function (eqId) {
  const eq = State.equipment.find((e) => e.id === eqId);
  const html = field("อุปกรณ์", "eqname", "text", (eq ? eq.name : eqId), "readonly") +
    '<div class="field"><label>อาการเสีย/รายละเอียดที่ต้องซ่อม</label><textarea name="issue" rows="3" placeholder="เช่น เลนส์ขึ้นรา / แบตเตอรี่เสื่อม / จอแตก" required></textarea></div>' +
    '<div class="hint-note"><i class="fa-solid fa-circle-info"></i> คำขอแจ้งซ่อมจะส่งให้ผู้บริหารอนุมัติก่อนดำเนินการ</div>';
  openModal("แจ้งซ่อม: " + (eq ? eq.name : eqId), html, async (fd) => {
    const issue = (fd.get("issue") || "").trim();
    if (!issue) throw new Error("กรุณาระบุอาการเสีย");
    await api("/api/maintenance", "POST", { equipment_id: eqId, issue });
    toast("ส่งคำขอแจ้งซ่อมแล้ว รอผู้บริหารอนุมัติ", "ok");
    await loadAllData(); renderEquipment(); updateNotifBadge();
  });
};
window.approveRepair = async function (id) {
  if (!confirm("อนุมัติซ่อมบำรุงรายการนี้?")) return;
  try { await api("/api/maintenance", "PUT", { id, action: "approve" }); toast("อนุมัติซ่อมแล้ว", "ok"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.rejectRepair = function (id) {
  const html = '<div class="field"><label>เหตุผลที่ไม่อนุมัติ</label><textarea name="reason" rows="3" required></textarea></div>';
  openModal("ไม่อนุมัติการซ่อม", html, async (fd) => {
    const reason = (fd.get("reason") || "").trim(); if (!reason) throw new Error("กรุณาระบุเหตุผล");
    await api("/api/maintenance", "PUT", { id, action: "reject", reason });
    toast("บันทึกไม่อนุมัติแล้ว", "ok"); await loadAllData(); renderEquipment();
  });
};
window.receiveRepair = async function (id) {
  try { await api("/api/maintenance", "PUT", { id, action: "receive" }); toast("รับเข้าซ่อมแล้ว (อุปกรณ์เป็นสถานะซ่อมบำรุง)", "ok"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.completeRepair = function (id) {
  const html = field("ค่าซ่อม (บาท)", "cost", "number", 0) +
    '<div class="field"><label>สรุปการซ่อม/หมายเหตุ</label><textarea name="note" rows="2"></textarea></div>';
  openModal("ปิดงานซ่อม (ซ่อมเสร็จ)", html, async (fd) => {
    await api("/api/maintenance", "PUT", { id, action: "complete", cost: Number(fd.get("cost")) || 0, note: fd.get("note") || "" });
    toast("ปิดงานซ่อมแล้ว อุปกรณ์กลับมาพร้อมใช้งาน", "ok"); await loadAllData(); renderEquipment();
  });
};
window.delRepair = async function (id) {
  if (!confirm("ลบรายการแจ้งซ่อมนี้?")) return;
  try { await api("/api/maintenance", "DELETE", { id }); toast("ลบแล้ว"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.openBookingModal = function (eqId) {
  const eq = State.equipment.find((e) => e.id === eqId);
  const today = new Date().toISOString().slice(0, 10);
  openModal("ขอจองอุปกรณ์: " + (eq ? eq.name : eqId),
    field("ผู้จอง", "booking_user", "text", State.user.name || State.user.email) +
    field("วันเริ่ม", "start_date", "date", today, "required") +
    field("วันคืน", "end_date", "date", today, "required") +
    '<div class="hint-note"><i class="fa-solid fa-circle-info"></i> คำขอจองจะถูกส่งให้หัวหน้าฝ่าย/ผู้บริหารอนุมัติก่อน</div>',
    async (fd) => {
      const p = Object.fromEntries(fd.entries()); p.equipment_id = eqId;
      await api("/api/bookings", "POST", p);
      toast("ส่งคำขอจองแล้ว รออนุมัติจากหัวหน้า/ผู้บริหาร", "ok");
      await loadAllData(); renderEquipment(); updateNotifBadge();
    });
};
window.approveBooking = async function (id) {
  try { await api("/api/bookings", "PUT", { id, action: "approve" }); toast("อนุมัติการจองแล้ว", "ok"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.rejectBooking = function (id) {
  const html = '<div class="field"><label>เหตุผลที่ปฏิเสธการจอง</label><textarea name="reason" rows="3" placeholder="เช่น อุปกรณ์ติดคิวงานอื่น / ช่วงเวลาไม่เหมาะสม" required></textarea></div>';
  openModal("ปฏิเสธการจอง", html, async (fd) => {
    const reason = (fd.get("reason") || "").trim();
    if (!reason) throw new Error("กรุณาระบุเหตุผล");
    await api("/api/bookings", "PUT", { id, action: "reject", reason });
    toast("ปฏิเสธการจองแล้ว", "ok"); await loadAllData(); renderEquipment();
  });
};
window.cancelBooking = async function (id) {
  if (!confirm("คืนอุปกรณ์/ยกเลิกการจองนี้?")) return;
  try { await api("/api/bookings", "DELETE", { id }); toast("ดำเนินการแล้ว"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};

// ===== รายงานอุปกรณ์ประจำเดือน (เลือกช่วงวัน) =====
const BK_STATUS_TH = { pending: "รออนุมัติ", approved: "อนุมัติ", rejected: "ปฏิเสธ" };
window.openEquipReportModal = function () {
  const now = new Date(); const from = monthStart(now), to = todayStr();
  const html =
    selectField("ช่วงเวลา", "preset", [{ v: "month", t: "เดือนนี้" }, { v: "lastmonth", t: "เดือนที่แล้ว" }, { v: "year", t: "ปีนี้" }, { v: "custom", t: "กำหนดเอง" }], "month") +
    field("ตั้งแต่วันที่", "from", "date", from) + field("ถึงวันที่", "to", "date", to);
  openModal("พิมพ์รายงานอุปกรณ์", html, async (fd) => { printEquipReport(fd.get("from"), fd.get("to")); });
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]'), tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "lastmonth") { const lm = new Date(n.getFullYear(), n.getMonth() - 1, 1); f = monthStart(lm); const d = new Date(monthStart(n)); d.setDate(d.getDate() - 1); t = d.toISOString().slice(0, 10); }
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
};
window.printEquipReport = function (from, to) {
  from = from || "0000-01-01"; to = to || "9999-12-31";
  const overlap = (s, e) => !((e || s) < from || s > to);
  const bks = State.bookings.filter((b) => overlap(b.start_date, b.end_date));
  const cnt = { pending: 0, approved: 0, rejected: 0 };
  bks.forEach((b) => { const s = b.status || "approved"; cnt[s] = (cnt[s] || 0) + 1; });
  const rows = bks.map((b) => {
    const eq = State.equipment.find((e) => e.id === b.equipment_id); const st = b.status || "approved";
    return '<tr><td>' + esc(b.equipment_id) + '</td><td>' + esc(eq ? eq.name : "-") + '</td><td>' + esc(b.booking_user) + '</td><td>' + esc(b.start_date) + ' → ' + esc(b.end_date) + '</td><td>' + (BK_STATUS_TH[st] || st) + '</td></tr>';
  }).join("") || '<tr><td colspan="5" style="text-align:center;color:#888">ไม่มีการจองในช่วงนี้</td></tr>';
  const eqTotal = State.equipment.length;
  const avail = State.equipment.filter((e) => e.status === "Available").length;
  const inuse = State.equipment.filter((e) => e.status === "In-Use").length;
  const maint = State.equipment.filter((e) => e.status === "Maintenance").length;
  const kpi = (label, val, color) => '<div class="rp-kpi"><div class="rp-kpi-v" style="color:' + (color || "#1f2a44") + '">' + val + '</div><div class="rp-kpi-l">' + label + '</div></div>';
  const html =
    '<div class="dp-toolbar no-print"><button class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> พิมพ์ / บันทึก PDF</button><button class="btn btn-ghost" onclick="closeDocPrint()">ปิด</button></div>' +
    '<div class="dp-sheet"><div class="dp-paper">' +
      '<div class="dp-head"><div class="dp-co"><div class="dp-co-name">' + esc(coName()) + '</div><div class="dp-co-sub">' + esc(COMPANY.th) + '</div></div>' +
        '<div class="dp-title"><div class="dp-title-th">รายงานอุปกรณ์</div><div class="dp-title-en">EQUIPMENT REPORT</div></div></div>' +
      '<div class="dp-meta"><div><b>ช่วงเวลา:</b> ' + esc(from) + ' ถึง ' + esc(to) + '</div><div style="text-align:right"><b>พิมพ์เมื่อ:</b> ' + new Date().toLocaleString("th-TH") + '</div></div>' +
      '<div class="rp-kpis">' +
        kpi("อุปกรณ์ทั้งหมด", eqTotal) + kpi("ว่าง", avail, "#16a34a") + kpi("กำลังใช้งาน", inuse, "#2563eb") + kpi("ซ่อมบำรุง", maint, "#d97706") +
      '</div>' +
      '<h3 class="rp-h">สรุปการจองในช่วงนี้: อนุมัติ ' + (cnt.approved || 0) + ' · รออนุมัติ ' + (cnt.pending || 0) + ' · ปฏิเสธ ' + (cnt.rejected || 0) + '</h3>' +
      '<table class="dp-items"><thead><tr><th>รหัส</th><th>อุปกรณ์</th><th>ผู้จอง</th><th>ช่วงวันที่</th><th style="width:90px">สถานะ</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="dp-sign"><div><div class="dp-sign-line"></div>ผู้จัดทำรายงาน</div><div><div class="dp-sign-line"></div>ผู้อนุมัติ</div></div>' +
      '<div class="dp-foot">รายงานนี้สร้างโดยระบบ ' + esc(coName()) + '</div>' +
    '</div></div>';
  closeDocPrint();
  const wrap = document.createElement("div"); wrap.id = "doc-print"; wrap.innerHTML = html; document.body.appendChild(wrap);
};
function openEquipmentModal() {
  window._eqPhoto = null;
  const html =
    field("รหัส (เช่น EQ-008)", "id", "text", "", "required") +
    field("ชื่ออุปกรณ์", "name", "text", "", "required") +
    field("หมวดหมู่", "category", "text") +
    selectField("สถานะ", "status", [{ v: "Available", t: "ว่าง" }, { v: "Maintenance", t: "ซ่อมบำรุง" }], "Available") +
    '<div class="field"><label>รูปถ่ายอุปกรณ์ <span style="color:var(--amber)">(จำเป็น)</span></label>' +
      '<input type="file" accept="image/*" capture="environment" id="eq-photo-input" style="display:none">' +
      '<div id="eq-photo-box" class="att-selfie-box"><i class="fa-solid fa-camera"></i><span>แตะเพื่อถ่าย/อัปโหลดรูปอุปกรณ์</span></div></div>' +
    (State.user && State.user.role === "executive" ? "" : '<div class="hint-note"><i class="fa-solid fa-circle-info"></i> หัวหน้าฝ่ายเพิ่มอุปกรณ์ได้ แต่ต้องรอผู้บริหารอนุมัติ</div>');
  openModal("เพิ่มอุปกรณ์ใหม่", html, async (fd) => {
    if (!window._eqPhoto) throw new Error("กรุณาแนบรูปถ่ายอุปกรณ์");
    const p = Object.fromEntries(fd.entries()); p.photo = window._eqPhoto;
    const r = await api("/api/equipment", "POST", p);
    toast(r.approval === "pending" ? "เพิ่มอุปกรณ์แล้ว รอผู้บริหารอนุมัติ" : "เพิ่มอุปกรณ์แล้ว", "ok");
    window._eqPhoto = null;
    await loadAllData(); renderEquipment(); updateNotifBadge();
  });
  const inp = document.getElementById("eq-photo-input"), box = document.getElementById("eq-photo-box");
  if (box && inp) {
    box.onclick = () => inp.click();
    inp.onchange = (ev) => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 700; let w = img.width, h = img.height;
          if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
          else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
          const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          window._eqPhoto = cv.toDataURL("image/jpeg", 0.6);
          box.classList.add("has"); box.innerHTML = '<img src="' + window._eqPhoto + '"/>';
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    };
  }
}
window.approveEquipment = async function (id) {
  try { await api("/api/equipment", "PUT", { id, action: "approve" }); toast("อนุมัติอุปกรณ์แล้ว", "ok"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.delEquipment = async function (id) {
  if (!confirm("ลบอุปกรณ์ " + id + " ?")) return;
  try { await api("/api/equipment", "DELETE", { id }); toast("ลบอุปกรณ์แล้ว", "ok"); await loadAllData(); renderEquipment(); }
  catch (err) { toast(err.message, "err"); }
};
window.showEqPhoto = function (id) {
  const e = State.equipment.find((x) => x.id === id); if (!e || !e.photo) return;
  const el = document.createElement("div"); el.className = "selfie-lightbox"; el.onclick = () => el.remove();
  el.innerHTML = '<div class="selfie-lb-inner"><img src="' + e.photo + '"/><div class="selfie-lb-meta">' + esc(e.id) + ' · ' + esc(e.name) + '</div></div>';
  document.body.appendChild(el);
};

// ================= ANALYTICS =================
function renderAnalytics() {
  // ดึงข้อมูลจริงจากหน้า "วิเคราะห์คอนเทนต์ด้วย AI"
  const A = State.analyses || [];
  const num = (a, k) => Number(a.metrics && a.metrics[k]) || 0;
  const posts = A.length;
  const totalViews = A.reduce((s, a) => s + num(a, "views"), 0);
  const avgER = posts ? Math.round(A.reduce((s, a) => s + (Number(a.engagement_rate) || 0), 0) / posts * 10) / 10 : 0;
  const avgScore = posts ? Math.round(A.reduce((s, a) => s + (Number(a.overall_score) || 0), 0) / posts) : 0;

  const stats = [
    { ic: "blue", icon: "fa-file-lines", n: posts, label: "โพสต์ที่วิเคราะห์" },
    { ic: "amber", icon: "fa-eye", n: fmt(totalViews), label: "ยอดวิวรวม" },
    { ic: "green", icon: "fa-heart", n: avgER + "%", label: "Engagement เฉลี่ย" },
    { ic: "violet", icon: "fa-star", n: avgScore + "/100", label: "คะแนนเฉลี่ย" },
  ];
  const ss = document.getElementById("soc-stats");
  if (ss) ss.innerHTML = stats.map((x) => '<div class="stat"><div class="stat-ic ' + x.ic + '"><i class="fa-solid ' + x.icon + '"></i></div><div class="stat-info"><b style="font-size:20px">' + x.n + '</b><span>' + x.label + '</span></div></div>').join("");

  // ยอดวิวตามแพลตฟอร์ม (จากยอดวิวจริงของแต่ละโพสต์)
  const pv = { yt: 0, tt: 0, fb: 0, ig: 0 };
  A.forEach((a) => { if (pv[a.platform] != null) pv[a.platform] += num(a, "views"); });
  drawChart("chart-platform-views", "bar", {
    labels: ["YouTube", "TikTok", "Facebook", "Instagram"],
    datasets: [{ label: "ยอดวิว", data: [pv.yt, pv.tt, pv.fb, pv.ig], backgroundColor: ["#ef4444", "#06b6d4", "#2563eb", "#db2777"], borderRadius: 8 }],
  }, { plugins: { legend: { display: false } } });

  // ความรู้สึกของผู้ชม (เฉลี่ยจากผล AI)
  let sp = 0, sn = 0, sg = 0, scnt = 0;
  A.forEach((a) => {
    const st = a.result && a.result.sentiment;
    if (st && (st.positive != null || st.neutral != null || st.negative != null)) {
      sp += Number(st.positive) || 0; sn += Number(st.neutral) || 0; sg += Number(st.negative) || 0; scnt++;
    }
  });
  const pos = scnt ? Math.round(sp / scnt) : 0, neu = scnt ? Math.round(sn / scnt) : 0, neg = scnt ? Math.round(sg / scnt) : 0;
  drawChart("chart-sentiment", "doughnut", {
    labels: ["บวก", "กลาง", "ลบ"],
    datasets: [{ data: scnt ? [pos, neu, neg] : [0, 0, 0], backgroundColor: ["#16a34a", "#94a3b8", "#dc2626"] }],
  }, { plugins: { legend: { position: "bottom" } } });
  const ssum = document.getElementById("soc-sentiment-sum");
  if (ssum) ssum.innerHTML = scnt
    ? 'ความรู้สึกบวก <b style="color:#16a34a">' + pos + '%</b> · กลาง <b style="color:#64748b">' + neu + '%</b> · ลบ <b style="color:#dc2626">' + neg + '%</b>'
    : 'ยังไม่มีข้อมูลความรู้สึก — วิเคราะห์คอนเทนต์ด้วย AI เพื่อดึงข้อมูล';

  // ความคิดเห็นเด่น (รวมจากทุกโพสต์)
  const cmts = [];
  A.forEach((a) => { const tc = a.result && a.result.top_comments; if (Array.isArray(tc)) tc.forEach((c) => cmts.push({ c: c, plat: PLAT_LABEL[a.platform] || a.platform })); });
  cmts.reverse(); // ล่าสุดขึ้นก่อน
  const sc = document.getElementById("soc-comments");
  if (sc) { sc.classList.toggle("scrollable", cmts.length > 10); sc.innerHTML = cmts.length
    ? cmts.map((x) => '<div class="soc-comment"><i class="fa-solid fa-quote-left"></i> ' + esc(x.c) + ' <span class="soc-comment-meta">— ' + esc(x.plat) + '</span></div>').join("")
    : '<div class="empty">ยังไม่มีความคิดเห็นเด่น — ไปที่ "วิเคราะห์คอนเทนต์ด้วย AI" แล้ววิเคราะห์โพสต์เพื่อดึงข้อมูล</div>'; }
}
function renderCampaignDetail(id) {
  const c = State.campaigns.find((x) => x.id === id); if (!c) return;
  const cpm = c.total_views ? (c.prod_cost / c.total_views * 1000).toFixed(2) : "-";
  $("#campaign-detail").innerHTML = `
    <div class="kv"><span>ต้นทุนผลิต</span><b>${fmt(c.prod_cost)} ฿</b></div>
    <div class="kv"><span>ยอดวิวรวม</span><b>${fmt(c.total_views)}</b></div>
    <div class="kv"><span>CPM</span><b>${cpm} ฿</b></div>
    <div style="margin-top:12px;font-size:13px;color:var(--muted)">ความรู้สึกผู้ชม</div>
    <div class="sent-bar"><i class="sent-pos" style="width:${c.sent_pos}%"></i><i class="sent-neu" style="width:${c.sent_neu}%"></i><i class="sent-neg" style="width:${c.sent_neg}%"></i></div>
    <div style="font-size:12px;color:var(--muted)">บวก ${c.sent_pos}% · กลาง ${c.sent_neu}% · ลบ ${c.sent_neg}%</div>
    ${c.top_comment ? `<div style="margin-top:12px;font-size:13px;font-style:italic">“${esc(c.top_comment)}”</div>` : ""}`;

  const bp = c.by_platform || {};
  drawChart("chart-campaign", "bar", {
    labels: ["yt", "tt", "fb", "ig"].map((k) => PLATFORM_LABEL[k]),
    datasets: [{ label: "ยอดวิว", data: ["yt", "tt", "fb", "ig"].map((k) => bp[k] || 0),
      backgroundColor: ["#ef4444", "#06b6d4", "#2563eb", "#db2777"], borderRadius: 8 }],
  }, { plugins: { legend: { display: false } } });
}
function openCampaignModal(id) {
  const c = id ? State.campaigns.find((x) => x.id === id) : null;
  const e = c || { id: "", name: "", prod_cost: 0, sent_pos: 70, sent_neu: 20, sent_neg: 10, top_comment: "", by_platform: {} };
  const bp = e.by_platform || {};
  openModal(c ? "แก้ไขแคมเปญ" : "เพิ่มแคมเปญใหม่",
    field("รหัส (อังกฤษ เช่น new-ad)", "id", "text", e.id, c ? "readonly" : "required") +
    field("ชื่อแคมเปญ", "name", "text", e.name, "required") +
    field("ต้นทุนผลิต (บาท)", "prod_cost", "number", e.prod_cost) +
    field("ความรู้สึกบวก (%)", "sent_pos", "number", e.sent_pos) +
    field("กลาง (%)", "sent_neu", "number", e.sent_neu) +
    field("ลบ (%)", "sent_neg", "number", e.sent_neg) +
    field("ความคิดเห็นเด่น", "top_comment", "text", e.top_comment) +
    '<div class="field"><label style="color:var(--primary)"><i class="fa-solid fa-eye"></i> ยอดวิวตามแพลตฟอร์ม (กรอกตัวเลขจริง)</label></div>' +
    field("YouTube", "v_yt", "number", bp.yt || 0) +
    field("TikTok", "v_tt", "number", bp.tt || 0) +
    field("Facebook", "v_fb", "number", bp.fb || 0) +
    field("Instagram", "v_ig", "number", bp.ig || 0) +
    (c ? '<button type="button" class="btn btn-danger" id="camp-del"><i class="fa-solid fa-trash"></i> ลบแคมเปญนี้</button>' : ""),
    async (fd) => {
      const p = Object.fromEntries(fd.entries());
      ["prod_cost", "sent_pos", "sent_neu", "sent_neg"].forEach((k) => p[k] = +p[k] || 0);
      const cid = p.id;
      const camp = { id: cid, name: p.name, prod_cost: p.prod_cost, sent_pos: p.sent_pos, sent_neu: p.sent_neu, sent_neg: p.sent_neg, top_comment: p.top_comment || "" };
      if (c) await api("/api/campaigns", "PUT", camp); else await api("/api/campaigns", "POST", camp);
      const pf = [["yt", "v_yt"], ["tt", "v_tt"], ["fb", "v_fb"], ["ig", "v_ig"]];
      for (const [plat, key] of pf) { await api("/api/social-posts", "POST", { project: cid, platform: plat, views: +p[key] || 0 }); }
      toast(c ? "บันทึกแคมเปญแล้ว" : "เพิ่มแคมเปญแล้ว");
      await loadAllData(); renderAnalytics();
    });
  if (c) document.getElementById("camp-del").onclick = async () => {
    if (!confirm("ลบแคมเปญนี้และยอดวิวทั้งหมด?")) return;
    try { await api("/api/campaigns", "DELETE", { id: c.id }); toast("ลบแคมเปญแล้ว"); closeModal(); await loadAllData(); renderAnalytics(); }
    catch (err) { toast(err.message, "err"); }
  };
}
window.openCampaignModal = openCampaignModal;
window.delCampaign = async function (id) {
  if (!confirm("ลบแคมเปญนี้?")) return;
  try { await api("/api/campaigns", "DELETE", { id }); toast("ลบแล้ว"); await loadAllData(); renderAnalytics(); }
  catch (err) { toast(err.message, "err"); }
};

// ================= HR (บุคคล) =================
const HR_DEPT = { creative: "ครีเอทีฟ", sales: "การขาย", production: "โปรดักชัน", editing: "ตัดต่อ", admin: "บริหาร/แอดมิน", finance: "การเงิน", marketing: "การตลาด", hr: "ฝ่ายบุคคล" };
const DEPT_COLOR = { creative: "#6366f1", sales: "#0ea5e9", production: "#f59e0b", editing: "#ec4899", admin: "#64748b", finance: "#10b981", marketing: "#f43f5e", hr: "#8b5cf6", other: "#94a3b8" };
const EMP_TYPE = { "full-time": "ประจำ", "freelance": "ฟรีแลนซ์", "intern": "ฝึกงาน" };
const EMP_TYPE_CLASS = { "full-time": "t-fulltime", "freelance": "t-freelance", "intern": "t-intern" };
const LEAVE_TYPE = { sick: "ลาป่วย", personal: "ลากิจ", vacation: "พักร้อน" };
const LEAVE_STATUS = { pending: "รออนุมัติ", approved: "อนุมัติแล้ว", rejected: "ปฏิเสธ" };
const LEAVE_CLASS = { pending: "lv-pending", approved: "lv-approved", rejected: "lv-rejected" };

function empById(id) { return State.employees.find((e) => e.id === id); }
function todayStr() { return new Date().toISOString().slice(0, 10); }

function renderHR() {
  const _mgr = canDelete();
  const _access = canAccessRequests();
  if (!_access && State.hrSub === "access") State.hrSub = "employees";
  const _ab = document.querySelector('#hr-subtabs [data-sub="access"]');
  if (_ab) _ab.style.display = _access ? "" : "none";
  // ปุ่มการทำงานตามสิทธิ์
  const acts = $("#hr-actions");
  acts.innerHTML =
    (canPrintReport()
      ? `<button class="btn btn-ghost rep-btn" onclick="openHRReport()"><i class="fa-solid fa-file-arrow-down"></i> พิมพ์รายงานละเอียด</button>`
      : "") +
    `<button class="btn btn-ghost" onclick="openLeaveModal()"><i class="fa-solid fa-plane-departure"></i> ยื่นลา</button>` +
    (canManageEmp()
      ? `<button class="btn btn-primary" onclick="openEmployeeModal(null)"><i class="fa-solid fa-user-plus"></i> เพิ่มพนักงาน</button>`
      : "");

  // สถิติ
  const total = State.employees.length;
  const today = todayStr();
  const onLeave = State.leave.filter((l) => l.status === "approved" && l.start_date <= today && l.end_date >= today).length;
  const pending = State.leave.filter((l) => l.status === "pending").length;
  const freelance = State.employees.filter((e) => e.employment_type === "freelance").length;
  $("#hr-stats").innerHTML = [
    { ic: "blue", icon: "fa-users", n: total, label: "พนักงานทั้งหมด" },
    { ic: "amber", icon: "fa-plane-departure", n: onLeave, label: "ลาวันนี้" },
    { ic: "violet", icon: "fa-hourglass-half", n: pending, label: "คำขอลารออนุมัติ" },
    { ic: "green", icon: "fa-user-clock", n: freelance, label: "ฟรีแลนซ์" },
  ].map((s) => `<div class="stat"><div class="stat-ic ${s.ic}"><i class="fa-solid ${s.icon}"></i></div>
     <div class="stat-info"><b>${s.n}</b><span>${s.label}</span></div></div>`).join("");

  if (!_mgr) $("#hr-stats").innerHTML = "";

  // แท็บย่อย
  document.querySelectorAll("#hr-subtabs .subtab").forEach((b) => {
    b.onclick = () => { State.hrSub = b.dataset.sub; renderHR(); };
    b.classList.toggle("active", b.dataset.sub === State.hrSub);
  });
  // แท็บ "รายงานสรุปรวม" เฉพาะหัวหน้า/ผู้บริหาร
  const _rb = document.querySelector('#hr-subtabs [data-sub="report"]');
  if (_rb) _rb.style.display = canPrintReport() ? "" : "none";
  if (!canPrintReport() && State.hrSub === "report") State.hrSub = "employees";

  ["employees", "leave", "attendance", "access", "report"].forEach((p) => {
    const el = document.getElementById("hr-panel-" + p);
    if (el) el.classList.toggle("hidden", p !== State.hrSub);
  });

  if (State.hrSub === "employees") renderEmployees();
  if (State.hrSub === "leave") renderLeaveTable();
  if (State.hrSub === "attendance") { renderMyAttendance(); renderAttendanceTable(); }
  if (State.hrSub === "access") renderUsers();
  if (State.hrSub === "report") renderHRSummary();
}

function isMyEmp(e) {
  const em = norm(State.user && State.user.email);
  const nm = norm(State.user && State.user.name);
  return (em && (norm(e.email) === em || norm(e.user_email) === em)) || (nm && norm(e.name) === nm);
}
function renderEmployees() {
  const manager = canEditHR();   // เห็นรายชื่อ/เงินเดือน/รูป
  const canMng = canManageEmp();  // แก้ข้อมูลพนักงาน (เฉพาะฝ่ายบุคคล+ผู้บริหาร)
  const grid = $("#employees-grid");
  // พนักงานทั่วไปเห็นเฉพาะข้อมูล HR ของตัวเอง
  const list = manager ? State.employees : State.employees.filter(isMyEmp);
  if (!list.length) {
    grid.innerHTML = manager
      ? '<div class="empty">ยังไม่มีข้อมูลพนักงาน</div>'
      : '<div class="empty"><i class="fa-solid fa-link-slash"></i> บัญชีของคุณยังไม่ถูกผูกกับข้อมูลพนักงาน<br>กรุณาให้ HR ตั้งค่า “อีเมลบัญชี Google” ในข้อมูลพนักงานของคุณ</div>';
    return;
  }
  const cardHTML = (e) => {
    const salaryLine = (manager && !isFreelanceOrg())
      ? `<div><i class="fa-solid fa-coins"></i> ${fmt(e.salary)} ฿ ${e.employment_type === "freelance" ? "/วัน" : "/เดือน"}</div>` : "";
    const canPhoto = manager || isMyEmp(e);
    const avatar = e.photo
      ? `<div class="emp-avatar has-photo ${canPhoto ? "up" : ""}" ${canPhoto ? `onclick="openProfilePhoto('${esc(e.id)}')"` : ""}><img src="${e.photo}" alt="">${canPhoto ? '<span class="emp-avatar-cam"><i class="fa-solid fa-camera"></i></span>' : ""}</div>`
      : `<div class="emp-avatar ${canPhoto ? "up" : ""}" ${canPhoto ? `onclick="openProfilePhoto('${esc(e.id)}')"` : ""}>${esc((e.name || "?").trim().charAt(0))}${canPhoto ? '<span class="emp-avatar-cam"><i class="fa-solid fa-camera"></i></span>' : ""}</div>`;
    const dc = DEPT_COLOR[e.dept] || "#94a3b8";
    return `<div class="emp-card" style="--dc:${dc}">
      <div class="emp-top">
        ${avatar}
        <div><div class="emp-name">${esc(e.name)}</div><div class="emp-pos">${esc(e.position || "-")}</div></div>
      </div>
      <div class="emp-body">
        <div>${showOrgTag() ? orgBadge(e.org) + " " : ""}<i class="fa-solid fa-building"></i> ${HR_DEPT[e.dept] || e.dept}${(e.depts || "").split(",").filter(Boolean).length ? " <span style=\"color:var(--muted)\">+ " + e.depts.split(",").filter(Boolean).map((d) => HR_DEPT[d] || d).join(", ") + "</span>" : ""}</div>
        <div><i class="fa-solid fa-envelope"></i> ${esc(e.email || "-")}</div>
        <div><i class="fa-solid fa-phone"></i> ${esc(e.phone || "-")}</div>
        <div><i class="fa-solid fa-calendar-day"></i> เริ่มงาน ${esc(e.start_date || "-")}</div>
        <div><i class="fa-solid fa-umbrella-beach"></i> โควตาลา ${e.leave_quota} วัน/ปี</div>
        ${salaryLine}
      </div>
      ${manager ? `<div class="emp-radar"><canvas id="rad-${esc(e.id)}" width="200" height="200"></canvas><div class="radar-cap">วิเคราะห์อัตโนมัติจากการทำงาน</div></div>` : ""}
      <div class="emp-foot">
        <span class="type-badge ${EMP_TYPE_CLASS[e.employment_type] || ""}">${EMP_TYPE[e.employment_type] || e.employment_type}</span>
        ${canPrintReport() ? `<button class="btn btn-ghost" title="พิมพ์รายงานเจาะลึกรายบุคคล" onclick="event.stopPropagation();openEmpReport('${esc(e.id)}')"><i class="fa-solid fa-file-arrow-down"></i> รายงาน</button>` : ""}
        ${(canMng || isMyEmp(e)) ? `<button class="btn btn-ghost" onclick="openEmployeeModal('${esc(e.id)}')"><i class="fa-solid fa-pen"></i> ${canMng ? "แก้ไข" : "แก้ข้อมูลของฉัน"}</button>` : ""}
      </div>
    </div>`;
  };
  if (manager) {
    grid.classList.add("grouped");
    if (showOrgTag()) {
      // super admin (มุมมองรวม): จัดกลุ่มตามองค์กร (แยกสีประจำองค์กร) เพื่อตรวจสอบง่าย
      const groups = {};
      list.forEach((e) => { const o = e.org || ""; (groups[o] = groups[o] || []).push(e); });
      const order = Object.keys(groups).sort((a, b) => String(orgLabel(a)).localeCompare(String(orgLabel(b)), "th"));
      grid.innerHTML = order.map((o) => {
        const oc = orgColor(o);
        return `<section class="dept-group" style="--dc:${oc}"><header class="dept-head"><span class="dept-dot"></span><h3>${esc(orgLabel(o))}</h3><span class="dept-count">${groups[o].length} คน</span></header><div class="dept-cards">${groups[o].map(cardHTML).join("")}</div></section>`;
      }).join("");
    } else {
      // จัดกลุ่มพนักงานตามฝ่าย (แยกสีตาม DEPT_COLOR)
      const groups = {};
      list.forEach((e) => { const d = e.dept || "other"; (groups[d] = groups[d] || []).push(e); });
      const order = [...Object.keys(HR_DEPT), ...Object.keys(groups).filter((d) => !(d in HR_DEPT))];
      grid.innerHTML = order.filter((d) => groups[d] && groups[d].length).map((d) => {
        const dc = DEPT_COLOR[d] || "#94a3b8";
        return `<section class="dept-group" style="--dc:${dc}"><header class="dept-head"><span class="dept-dot"></span><h3>${HR_DEPT[d] || d}</h3><span class="dept-count">${groups[d].length} คน</span></header><div class="dept-cards">${groups[d].map(cardHTML).join("")}</div></section>`;
      }).join("");
    }
  } else {
    grid.classList.remove("grouped");
    grid.innerHTML = list.map(cardHTML).join("");
  }
  if (manager) list.forEach((e) => drawMetricsRadar("rad-" + e.id, computeMetrics(e)));
}
window.openProfilePhoto = function (id) {
  window._profPhoto = null;
  const html = '<div class="field"><label>รูปโปรไฟล์ของคุณ</label>' +
    '<input type="file" accept="image/*" id="pf-input" style="display:none">' +
    '<div id="pf-box" class="att-selfie-box" style="min-height:170px"><i class="fa-solid fa-camera"></i><span>แตะเพื่อถ่าย/อัปโหลดรูป</span></div></div>';
  openModal("อัปโหลดรูปโปรไฟล์", html, async () => {
    if (!window._profPhoto) throw new Error("กรุณาเลือก/ถ่ายรูปก่อน");
    await api("/api/employees", "PUT", { action: "photo", id: id, photo: window._profPhoto });
    toast("อัปเดตรูปโปรไฟล์แล้ว", "ok");
    window._profPhoto = null;
    await loadAllData(); renderHR();
  });
  const inp = document.getElementById("pf-input"), box = document.getElementById("pf-box");
  if (box && inp) {
    box.onclick = () => inp.click();
    inp.onchange = (ev) => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 400; let w = img.width, h = img.height;
          if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
          else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
          const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          window._profPhoto = cv.toDataURL("image/jpeg", 0.7);
          box.classList.add("has"); box.innerHTML = '<img src="' + window._profPhoto + '"/>';
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    };
  }
};

function renderLeaveTable() {
  const manager = canDelete();
  const rows = State.leave.map((l) => {
    const actions = [];
    if (manager && l.status === "pending") {
      actions.push(`<button class="btn btn-ghost" onclick="setLeave(${l.id},'approved')"><i class="fa-solid fa-check"></i></button>`);
      actions.push(`<button class="btn btn-danger" onclick="setLeave(${l.id},'rejected')"><i class="fa-solid fa-xmark"></i></button>`);
    }
    if (manager) actions.push(`<button class="btn btn-ghost" onclick="delLeave(${l.id})"><i class="fa-solid fa-trash"></i></button>`);
    return `<tr><td>${esc(l.emp_name)}</td><td>${LEAVE_TYPE[l.leave_type] || l.leave_type}</td>
      <td>${esc(l.start_date)} → ${esc(l.end_date)}</td><td>${l.days}</td><td>${esc(l.reason || "-")}</td>
      <td><span class="leave-pill ${LEAVE_CLASS[l.status]}">${LEAVE_STATUS[l.status] || l.status}</span></td>
      <td>${esc(l.approver || "-")}</td><td style="white-space:nowrap">${actions.join(" ") || "-"}</td></tr>`;
  }).join("");
  { const _t=document.getElementById("leave-table"); if(_t) _t.classList.add("sortable"); } $("#leave-table").innerHTML =
    `<thead><tr><th>พนักงาน</th><th>ประเภท</th><th>ช่วงวันที่</th><th>วัน</th><th>เหตุผล</th><th>สถานะ</th><th>ผู้อนุมัติ</th><th></th></tr></thead>
     <tbody>${rows || '<tr><td colspan="8" class="empty">ยังไม่มีคำขอลา</td></tr>'}</tbody>`;
}

function renderAttendanceTable() {
  const manager = canDelete();
  const _tag = showOrgTag();
  const _base = Array.isArray(State.attendance) ? State.attendance : [];
  const _att = _tag ? _base.slice().sort((x, y) => String(orgLabel(x.org)).localeCompare(String(orgLabel(y.org)), "th") || String(y.work_date).localeCompare(String(x.work_date))) : _base;
  const rows = _att.map((a) => {
    const selfie = a.selfie
      ? `<img src="${a.selfie}" class="att-thumb" onclick="showSelfie('${a.id}')" title="ดูภาพ Selfie"/>`
      : '<span class="att-nopic"><i class="fa-regular fa-image"></i></span>';
    const meta = [a.site, a.weather, a.device].filter(Boolean).map(esc).join(" · ") || "-";
    return `<tr${_tag && a.org ? ` style="border-left:4px solid ${orgColor(a.org)}"` : ""}><td>${esc(a.work_date)}</td><td>${_tag && a.org ? orgBadge(a.org) + " " : ""}${esc(a.emp_name)}</td><td>${selfie}</td>
     <td>${esc(a.check_in || "-")} - ${esc(a.check_out || "-")}</td><td>${hoursText(a.hours)}</td>
     <td style="font-size:12.5px;color:var(--muted)">${meta}</td>
     <td>${manager ? `<button class="btn btn-ghost" onclick="delAttendance(${a.id})"><i class="fa-solid fa-trash"></i></button>` : "-"}</td></tr>`;
  }).join("");
  { const _t=document.getElementById("attendance-table"); if(_t) _t.classList.add("sortable"); } $("#attendance-table").innerHTML =
    `<thead><tr><th>วันที่</th><th>พนักงาน</th><th>Selfie</th><th>เข้า-ออก</th><th>ชั่วโมง</th><th>สถานที่ · อากาศ · อุปกรณ์</th><th></th></tr></thead>
     <tbody>${rows || '<tr><td colspan="7" class="empty">ยังไม่มีบันทึกเวลา</td></tr>'}</tbody>`;
}

function deptHrOptions() { return Object.keys(HR_DEPT).map((k) => ({ v: k, t: HR_DEPT[k] })); }
function empOptions() { return State.employees.map((e) => ({ v: e.id, t: e.name + " (" + (HR_DEPT[e.dept] || e.dept) + ")" })); }

window.openEmployeeModal = function (id) {
  const emp = id ? empById(id) : null;
  const e = emp || { id: "", name: "", position: "", dept: "creative", employment_type: "full-time", start_date: todayStr(), email: "", phone: "", salary: 0, bank_account: "", ssn: "", emergency: "", skills: "", leave_quota: 10, status: "active" };
  let html =
    // โหมดเพิ่มใหม่: รหัสสร้างอัตโนมัติฝั่งเซิร์ฟเวอร์ (ไม่ให้ผู้ใช้ใส่เอง เพื่อกันซ้ำ/ชนข้าม org)
    // โหมดแก้ไข: แสดงรหัสเดิมแบบ readonly
    (emp
      ? field("รหัสพนักงาน", "id", "text", e.id, "readonly")
      : `<div class="field"><label>รหัสพนักงาน</label><input type="text" value="ระบบสร้างให้อัตโนมัติ" readonly disabled style="opacity:.7;font-style:italic" /><input type="hidden" name="id" value="" /></div>`) +
    field("ชื่อ-สกุล", "name", "text", e.name, "required") +
    field("ตำแหน่ง", "position", "text", e.position) +
    selectField("แผนก (หลัก)", "dept", deptHrOptions(), e.dept) +
    '<div class="field"><label>ตำแหน่งงานเพิ่มเติม (เลือกได้หลายฝ่าย — กด Ctrl/⌘ ค้างเพื่อเลือกหลายอัน)</label>' +
      '<select name="depts" class="select" multiple size="5">' +
      Object.keys(HR_DEPT).map((k) => '<option value="' + k + '"' + (((e.depts || "").split(",").indexOf(k) >= 0) ? " selected" : "") + '>' + HR_DEPT[k] + '</option>').join("") +
      '</select><div class="soc-note">พนักงานจะไปอยู่ในรายชื่อ “ผู้รับผิดชอบ” ของทุกฝ่ายที่เลือก → มอบหมายการ์ดงานข้ามฝ่ายได้</div></div>' +
    selectField("ประเภทการจ้าง", "employment_type", [{ v: "full-time", t: "ประจำ" }, { v: "freelance", t: "ฟรีแลนซ์" }, { v: "intern", t: "ฝึกงาน" }], e.employment_type) +
    field("วันเริ่มงาน", "start_date", "date", e.start_date) +
    field("อีเมล", "email", "email", e.email) +
    field("เบอร์โทร", "phone", "text", e.phone) +
    field("อีเมลบัญชี Google (สำหรับลงเวลาเอง)", "user_email", "email", e.user_email || "") +
    field("โควตาลา (วัน/ปี)", "leave_quota", "number", e.leave_quota) +
    `<div class="field"><label style="color:var(--amber)"><i class="fa-solid fa-lock"></i> ข้อมูลลับ (เห็นเฉพาะหัวหน้า/ผู้บริหาร)</label></div>` +
    (isFreelanceOrg() ? "" : field("เงินเดือน/ค่าจ้าง (บาท)", "salary", "number", e.salary)) +
    field("เลขบัญชีธนาคาร", "bank_account", "text", e.bank_account) +
    field("เลขประกันสังคม/บัตร", "ssn", "text", e.ssn) +
    field("ผู้ติดต่อฉุกเฉิน", "emergency", "text", e.emergency) +
    selectField("สถานะ", "status", [{ v: "active", t: "ทำงานอยู่" }, { v: "inactive", t: "พ้นสภาพ" }], e.status);
  if (emp && canManageEmp()) html += `<button type="button" class="btn btn-danger" id="emp-del"><i class="fa-solid fa-trash"></i> ลบพนักงานนี้</button>`;
  openModal(emp ? "แก้ไขข้อมูลพนักงาน" : "เพิ่มพนักงานใหม่", html, async (fd) => {
    const p = Object.fromEntries(fd.entries());
    p.depts = fd.getAll("depts").join(",");
    if (emp) { await api("/api/employees", "PUT", { ...p, id: e.id }); toast("บันทึกข้อมูลพนักงานแล้ว"); }
    else {
      const r = await api("/api/employees", "POST", p);
      toast("เพิ่มพนักงานแล้ว (รหัส " + ((r && r.id) ? r.id : "ใหม่") + ")");
    }
    await loadAllData(); renderHR();
  });
  if (emp && canManageEmp()) $("#emp-del").onclick = async () => {
    if (!confirm("ลบพนักงาน \"" + (e.name || "") + "\"?\nระบบจะลบข้อมูลที่เกี่ยวข้องด้วย: บันทึกลงเวลา, คำขอลา และปลดงานที่มอบหมายไว้")) return;
    try {
      const r = await api("/api/employees", "DELETE", { id: e.id });
      const c = (r && r.cleaned) || {};
      toast("ลบพนักงานแล้ว · ลงเวลา " + (c.attendance || 0) + " · ลา " + (c.leave || 0) + " · ปลดงาน " + (c.tasks || 0), "ok");
      closeModal(); await loadAllData(); renderHR();
    }
    catch (err) { toast(err.message, "err"); }
  };
};

window.openLeaveModal = function () {
  if (!State.employees.length) return toast("ยังไม่มีข้อมูลพนักงาน", "warn");
  openModal("ยื่นคำขอลา",
    selectField("พนักงาน", "emp_id", empOptions(), State.employees[0].id) +
    selectField("ประเภทการลา", "leave_type", [{ v: "sick", t: "ลาป่วย" }, { v: "personal", t: "ลากิจ" }, { v: "vacation", t: "พักร้อน" }], "personal") +
    field("วันเริ่ม", "start_date", "date", todayStr(), "required") +
    field("วันสิ้นสุด", "end_date", "date", todayStr(), "required") +
    field("เหตุผล", "reason", "text", ""),
    async (fd) => {
      const p = Object.fromEntries(fd.entries());
      const emp = empById(p.emp_id); p.emp_name = emp ? emp.name : "";
      await api("/api/leave", "POST", p); toast("ยื่นคำขอลาแล้ว");
      await loadAllData(); State.hrSub = "leave"; renderHR();
    });
};

window.openAttendanceModal = function () {
  if (!State.employees.length) return toast("ยังไม่มีข้อมูลพนักงาน", "warn");
  openModal("บันทึกเวลาทำงาน",
    selectField("พนักงาน", "emp_id", empOptions(), State.employees[0].id) +
    field("วันที่", "work_date", "date", todayStr(), "required") +
    field("เวลาเข้า", "check_in", "time", "08:30") +
    field("เวลาออก", "check_out", "time", "17:30") +
    field("โครงการ", "project", "text", "") +
    field("หมายเหตุ", "note", "text", ""),
    async (fd) => {
      const p = Object.fromEntries(fd.entries());
      const emp = empById(p.emp_id); p.emp_name = emp ? emp.name : "";
      await api("/api/attendance", "POST", p); toast("บันทึกเวลาแล้ว");
      await loadAllData(); State.hrSub = "attendance"; renderHR();
    });
};

window.setLeave = async function (id, status) {
  try { await api("/api/leave", "PUT", { id, status }); toast(status === "approved" ? "อนุมัติแล้ว" : "ปฏิเสธแล้ว"); await loadAllData(); renderHR(); }
  catch (err) { toast(err.message, "err"); }
};
window.delLeave = async function (id) {
  if (!confirm("ลบคำขอลานี้?")) return;
  try { await api("/api/leave", "DELETE", { id }); toast("ลบแล้ว"); await loadAllData(); renderHR(); }
  catch (err) { toast(err.message, "err"); }
};
window.delAttendance = async function (id) {
  if (!confirm("ลบบันทึกเวลานี้?")) return;
  try { await api("/api/attendance", "DELETE", { id }); toast("ลบแล้ว"); await loadAllData(); renderHR(); }
  catch (err) { toast(err.message, "err"); }
};

// ================= วิเคราะห์ด้วย AI =================
// ---------- ตรวจสถานะการเชื่อมต่อ Gemini (ช่วยวินิจฉัยเมื่อ AI ใช้ไม่ได้) ----------
window.checkAIStatus = async function () {
  toast("กำลังตรวจสอบการเชื่อมต่อ AI...");
  try {
    const r = await api("/api/ai-status");
    const ok = r.test && r.test.ok;
    const row = (k, v) => '<tr><th style="text-align:left;padding:4px 8px;white-space:nowrap">' + k + '</th><td style="padding:4px 8px">' + v + '</td></tr>';
    const html =
      '<div style="' + (ok ? 'color:#16a34a' : 'color:#dc2626') + ';font-weight:700;margin-bottom:10px;font-size:15px">' +
        (ok ? '<i class="fa-solid fa-circle-check"></i> เชื่อมต่อ Gemini สำเร็จ' : '<i class="fa-solid fa-triangle-exclamation"></i> เชื่อมต่อ Gemini ไม่สำเร็จ') + '</div>' +
      '<table class="dp-form" style="width:100%">' +
        row("มีคีย์ในระบบ", r.hasKey ? "ใช่ (ยาว " + r.keyLength + " ตัว ลงท้าย " + esc(r.keyTail) + ")" : '<b style="color:#dc2626">ไม่มี</b>') +
        row("โมเดลที่ตั้งค่าไว้", esc(r.envModel)) +
        row("โมเดลที่คีย์นี้ใช้ได้", r.models && r.models.length ? esc(r.models.slice(0, 8).join(", ")) : '<b style="color:#dc2626">ดึงรายชื่อไม่ได้</b>') +
        (r.listError ? row("ข้อผิดพลาดตอนดึงรายชื่อ", '<span style="color:#dc2626">' + esc(r.listError) + '</span>') : "") +
        row("ผลทดสอบยิงจริง", ok ? '<b style="color:#16a34a">ผ่าน (' + esc(r.test.model) + ')</b>' : '<span style="color:#dc2626">' + esc(r.test.error) + '</span>') +
      '</table>' +
      (ok ? '' :
        '<div style="margin-top:12px;padding:10px;border:1px dashed #cbd5e1;border-radius:8px;font-size:13px;line-height:1.7">' +
        '<b>วิธีแก้ตามข้อความข้างบน</b><br>' +
        '• ขึ้น <b>403 / API_KEY_INVALID</b> → คีย์ผิดหรือถูกจำกัด: ไปที่ Google AI Studio สร้างคีย์ใหม่ และอย่าตั้ง HTTP referrer restriction<br>' +
        '• ขึ้น <b>SERVICE_DISABLED / has not been used</b> → ต้องเปิด "Generative Language API" ในโปรเจกต์ Google Cloud ที่ผูกกับคีย์<br>' +
        '• ขึ้น <b>429</b> → โควตายังไม่อัปเดต: billing ที่เพิ่งเปิดอาจใช้เวลาสักครู่ และคีย์ต้องอยู่ในโปรเจกต์เดียวกับที่เปิด billing<br>' +
        '• ขึ้น <b>ไม่มีคีย์</b> → ตั้งค่าใน Cloudflare Pages → Settings → Environment variables → ชื่อ <b>GEMINI_API_KEY</b> (แบบ Secret) แล้ว redeploy' +
        '</div>');
    openInfoModal("สถานะการเชื่อมต่อ AI (Gemini)", html);
  } catch (err) {
    toast(err.message, "err");
  }
};

const PLAT_LABEL = { fb: "Facebook", ig: "Instagram", tt: "TikTok", yt: "YouTube", other: "ทั่วไป" };
// ===== Video Value Proposition Score (VP Score) =====
// องค์กรกรอก "Value Propositions" ของตัวเอง — AI ใช้เกณฑ์มาตรฐาน 7 มิติ (คงที่) ประเมินว่าคลิปสื่อสารคุณค่าเหล่านั้นได้ดีแค่ไหน → 100%
// (ยกเลิกเกณฑ์ 7 มิติ — ใช้ Value Propositions ขององค์กรเป็นเกณฑ์แทน)

const VP_PLACEHOLDER =
  "- นำเสนอข่าวสารและเรื่องราวของชุมชนอย่างถูกต้อง รวดเร็ว น่าเชื่อถือ ผ่านรูปแบบสื่อที่หลากหลายและเข้าถึงง่าย\n" +
  "- ผลิตคอนเทนต์ที่สะท้อนวิถีชีวิต วัฒนธรรม ภูมิปัญญา อาหาร การท่องเที่ยว และเรื่องราวของคนในท้องถิ่น เพื่อสร้างความภาคภูมิใจในชุมชน\n" +
  "- เปิดพื้นที่ให้ประชาชน หน่วยงาน และผู้ประกอบการท้องถิ่นมีส่วนร่วมในการสื่อสาร";

// ---- Value Propositions เก็บที่เซิร์ฟเวอร์ (ทั้งองค์กรใช้ร่วมกัน) ----
function canEditVP() {
  const u = State.user || {};
  return !!(State.isSuper || u.role === "executive" || u.role === "org_admin");
}
function vpValuesText() { return (State.vpDoc && State.vpDoc.values) || ""; }
function vpValuesList(t) {
  return String(t === undefined ? vpValuesText() : t)
    .split("\n").map((x) => x.replace(/^\s*[-•*\d.)]+\s*/, "").trim()).filter(Boolean);
}
async function loadVpValues(force) {
  if (State.vpDoc && !force) return State.vpDoc;
  try { State.vpDoc = await api("/api/vp-values"); }
  catch (e) { State.vpDoc = { values: "", can_edit: canEditVP() }; }
  return State.vpDoc;
}
window.saveVpValues = async function () {
  const ta = document.getElementById("vp-values"); if (!ta) return;
  try {
    State.vpDoc = await api("/api/vp-values", "PUT", { values: ta.value });
    State.vpEditing = false;
    toast("บันทึก Value Propositions แล้ว — ครั้งต่อไปวางลิงก์ได้เลย ไม่ต้องกรอกซ้ำ", "ok");
    renderVP();
  } catch (err) { toast(err.message, "err"); }
};
window.deleteVpValues = async function () {
  if (!confirm("ลบ Value Propositions ขององค์กรนี้ทั้งหมด?")) return;
  try {
    State.vpDoc = await api("/api/vp-values", "DELETE");
    State.vpEditing = false;
    toast("ลบแล้ว", "ok");
    renderVP();
  } catch (err) { toast(err.message, "err"); }
};
window.editVpValues = function () { State.vpEditing = true; renderVP(); };
window.cancelVpEdit = function () { State.vpEditing = false; renderVP(); };

function renderVP() {
  const box = document.getElementById("ai-vp"); if (!box) return;
  const doc = State.vpDoc || { values: "", can_edit: canEditVP() };
  const canEd = doc.can_edit !== undefined ? doc.can_edit : canEditVP();
  const saved = doc.values || "";
  const list = vpValuesList(saved);
  const editing = !!State.vpEditing || (canEd && !saved);

  const rubric = '';

  let body;
  if (editing) {
    body =
      '<label class="vp-vlabel">Value Propositions ขององค์กร <span id="vp-vcount"></span></label>' +
      '<textarea id="vp-values" class="vp-values" rows="6" placeholder="' + esc(VP_PLACEHOLDER) + '">' + esc(saved) + '</textarea>' +
      '<div class="vp-btns">' +
        '<button type="button" class="btn btn-primary" onclick="saveVpValues()"><i class="fa-solid fa-floppy-disk"></i> บันทึก</button>' +
        (saved ? '<button type="button" class="btn btn-ghost" onclick="cancelVpEdit()"><i class="fa-solid fa-xmark"></i> ยกเลิก</button>' : "") +
        (saved ? '<button type="button" class="btn btn-danger" onclick="deleteVpValues()"><i class="fa-solid fa-trash"></i> ลบทั้งหมด</button>' : "") +
      '</div>';
  } else if (list.length) {
    body =
      '<label class="vp-vlabel">Value Propositions ขององค์กร <span>(' + list.length + ' ข้อ)</span></label>' +
      '<ul class="vp-vlist">' + list.map((x) => '<li>' + esc(x) + '</li>').join("") + '</ul>' +
      '<div class="vp-meta">' +
        (doc.updated_at ? '<i class="fa-regular fa-clock"></i> อัปเดตล่าสุด ' + esc(doc.updated_at) + (doc.updated_by ? ' โดย ' + esc(doc.updated_by) : "") : "") +
        (canEd
          ? '<span class="vp-btns inline">' +
              '<button type="button" class="btn btn-ghost" onclick="editVpValues()"><i class="fa-solid fa-pen"></i> แก้ไข</button>' +
              '<button type="button" class="btn btn-ghost" onclick="deleteVpValues()"><i class="fa-solid fa-trash"></i> ลบ</button>' +
            '</span>'
          : '<span class="vp-lock"><i class="fa-solid fa-lock"></i> แก้ไขได้เฉพาะผู้บริหาร/ผู้ดูแลระบบ</span>') +
      '</div>';
  } else {
    body = '<div class="vp-empty"><i class="fa-solid fa-circle-info"></i> องค์กรนี้ยังไม่ได้ตั้งค่า Value Propositions — ' +
      (canEd ? 'กด “แก้ไข” เพื่อกรอก' : 'กรุณาแจ้งผู้บริหารให้ตั้งค่าก่อนจึงจะวิเคราะห์ได้') + '</div>' +
      (canEd ? '<div class="vp-btns"><button type="button" class="btn btn-primary" onclick="editVpValues()"><i class="fa-solid fa-plus"></i> ตั้งค่า Value Propositions</button></div>' : "");
  }

  box.innerHTML =
    '<div class="vp-head"><b><i class="fa-solid fa-clapperboard"></i> Video Value Proposition Score (VP Score)</b>' +
      '<span class="vp-total">AI ให้คะแนน · เต็ม 100%</span></div>' +
    '<div class="vp-sub">AI จะใช้ <b>Value Propositions ขององค์กร</b> (บันทึกไว้ครั้งเดียว ใช้ได้ตลอด · แต่ละองค์กรต่างกัน) เป็นเกณฑ์ แล้วประเมินว่าคลิปนี้ส่งมอบคุณค่าแต่ละข้อได้ดีแค่ไหน ให้คะแนนข้อละ 0-100 แล้วเฉลี่ยเป็น 100%</div>' +
    body + rubric;

  const ta = document.getElementById("vp-values");
  if (ta) ta.addEventListener("input", updateVpGate);
  updateVpGate();
}

function vpState() {
  const ta = document.getElementById("vp-values");
  // ระหว่างแก้ไขให้ใช้ข้อความในช่อง (ยังไม่บันทึก) เพื่อโชว์สถานะ — แต่การวิเคราะห์จะใช้ค่าที่บันทึกแล้ว
  const txt = ta ? ta.value : vpValuesText();
  const values = vpValuesList(txt);
  const savedValues = vpValuesList(vpValuesText());
  return { values, savedValues, text: txt, unsaved: !!ta && ta.value !== vpValuesText(), complete: savedValues.length > 0 };
}
function updateVpGate() {
  const st = vpState();
  const c = document.getElementById("vp-vcount");
  if (c) c.textContent = st.values.length ? "(" + st.values.length + " ข้อ)" : "";
  const gate = document.getElementById("ai-vp-gate");
  const btn = document.getElementById("ai-submit");
  if (btn) btn.disabled = !st.complete;
  if (gate) gate.innerHTML = st.complete
    ? '<span class="vp-ok"><i class="fa-solid fa-circle-check"></i> ใช้ Value Proposition ' + st.savedValues.length + ' ข้อที่บันทึกไว้' +
        (st.unsaved ? ' <b style="color:#d97706">(มีการแก้ไขที่ยังไม่บันทึก — กดบันทึกก่อนจึงจะมีผล)</b>' : '') + '</span>'
    : '<span class="vp-warn"><i class="fa-solid fa-triangle-exclamation"></i> ยังไม่มี Value Propositions ที่บันทึกไว้ — ' +
        (canEditVP() ? 'กรอกแล้วกด “บันทึก” ก่อนจึงจะวิเคราะห์ได้' : 'ให้ผู้บริหารตั้งค่าก่อน') + '</span>';
}

function renderAI() {
  const form = $("#ai-form");
  if (form && !form.dataset.bound) {
    form.dataset.bound = "1";
    form.addEventListener("submit", onAnalyze);
    form.addEventListener("input", updateLiveER);
    const ibox = document.getElementById("ai-insight-box");
    const iinp = document.getElementById("ai-insight-input");
    if (ibox && iinp) { ibox.onclick = () => iinp.click(); iinp.addEventListener("change", onInsightImage); }
  }
  updateLiveER();
  renderVP();
  loadVpValues().then(() => renderVP()).catch(() => {});
  renderAIHistory();
  try { renderAIDash(); } catch (e) {}
}
// คำนวณ Engagement Rate สดขณะพิมพ์ (ยืนยันว่าช่องสถิติทำงาน + ให้ฟีดแบ็กทันที)
function updateLiveER() {
  const form = $("#ai-form"); if (!form) return;
  const el = document.getElementById("ai-er-live"); if (!el) return;
  const g = (n) => { const inp = form.querySelector('[name="' + n + '"]'); return inp ? (Number(inp.value) || 0) : 0; };
  const base = g("reach") || g("impressions") || g("views");
  const inter = g("likes") + g("comments") + g("shares") + g("saves");
  const b = el.querySelector("b"), hint = el.querySelector(".ai-er-hint");
  if (base > 0) {
    const er = Math.round((inter / base) * 1000) / 10;
    if (b) b.textContent = er + "%";
    if (hint) hint.textContent = "(มีส่วนร่วม " + fmt(inter) + " จากฐาน " + fmt(base) + ")";
    el.classList.add("on");
  } else {
    if (b) b.textContent = "—";
    if (hint) hint.textContent = "(กรอก Reach / Impressions / ยอดวิว เพื่อคำนวณ)";
    el.classList.remove("on");
  }
}

function fileToResizedDataURL(file, maxW, quality) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = () => reject(new Error("อ่านไฟล์ภาพไม่สำเร็จ"));
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, (maxW || 1500) / img.width);
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", quality || 0.85));
      };
      img.onerror = () => reject(new Error("ไฟล์ไม่ใช่รูปภาพ"));
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
async function onInsightImage(e) {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const box = document.getElementById("ai-insight-box");
  if (box) box.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>AI กำลังอ่านตัวเลขจากภาพ...</span>';
  try {
    const dataUrl = await fileToResizedDataURL(f, 1500, 0.85);
    const r = await api("/api/insight-ocr", "POST", { image: dataUrl });
    const m = r.metrics || {}; const form = $("#ai-form"); let n = 0;
    Object.keys(m).forEach((k) => { const inp = form && form.querySelector('[name="' + k + '"]'); if (inp) { inp.value = m[k]; n++; } });
    updateLiveER();
    toast(n ? ("AI อ่านได้ " + n + " ค่า — ตรวจสอบแล้วกดวิเคราะห์") : "อ่านตัวเลขจากภาพไม่ได้ — ลองภาพที่ชัดขึ้น", n ? "ok" : "warn");
    if (box) box.innerHTML = '<i class="fa-solid fa-circle-check"></i><span>อ่านแล้ว ' + n + ' ค่า — แตะเพื่ออ่านภาพใหม่</span>';
  } catch (err) {
    toast(err.message, "err");
    if (box) box.innerHTML = '<i class="fa-solid fa-chart-column"></i><span>แตะเพื่ออัปโหลด/ถ่ายภาพหน้า Insights อีกครั้ง</span>';
  } finally { e.target.value = ""; }
}
async function onAnalyze(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const v = Object.fromEntries(fd.entries());
  const metrics = {};
  ["reach", "impressions", "views", "likes", "comments", "shares", "saves", "watch_time", "ctr"].forEach((k) => {
    if (v[k] !== "" && v[k] != null) metrics[k] = Number(v[k]);
  });
  const vp = vpState();
  if (!vp.complete) { toast("ยังไม่มี Value Propositions ที่บันทึกไว้ — ให้ผู้บริหารตั้งค่าก่อน", "warn"); return; }
  if (vp.unsaved) { toast("มีการแก้ไข Value Propositions ที่ยังไม่บันทึก — กดบันทึกก่อน", "warn"); return; }
  const vpValues = vp.savedValues;
  const btn = $("#ai-submit");
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังวิเคราะห์...';
  $("#ai-result").innerHTML = '<div class="spinner"></div><div class="empty">AI กำลังประมวลผล อาจใช้เวลาสักครู่...</div>';
  try {
    const res = await api("/api/ai-analyze", "POST", { url: v.url, content_type: v.content_type, audience: v.audience, content_note: v.content_note || "", metrics, vp_values: vpValues });
    renderAIResult(res.result, res.engagement_rate, PLAT_LABEL[res.platform] || res.platform_label, res.vp);
    toast("วิเคราะห์เสร็จแล้ว");
    State.analyses = _arr(await api("/api/ai-analyze")); renderAIHistory(); try { renderAIDash(); } catch (e) {}
  } catch (err) {
    $("#ai-result").innerHTML = '<div class="empty" style="color:var(--red)"><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(err.message) + '</div>';
    toast(err.message, "err");
  } finally {
    btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> วิเคราะห์ด้วย AI';
    updateVpGate();
  }
}

function renderAIResult(r, er, platformLabel, vp) {
  if (!r) { $("#ai-result").innerHTML = '<div class="empty">ไม่มีผลลัพธ์</div>'; return; }
  const score = Number(r.overall_score) || 0;
  const color = score >= 70 ? "#16a34a" : score >= 40 ? "#d97706" : "#dc2626";
  const list = (arr, cls) => Array.isArray(arr) && arr.length
    ? '<ul class="ai-list ' + cls + '">' + arr.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
  $("#ai-result").innerHTML =
    '<div class="ai-score">' +
      '<div class="score-ring" style="background: conic-gradient(' + color + ' ' + score + '%, var(--surface-2) 0)"><span>' + score + '</span></div>' +
      '<div><div style="font-weight:600">' + (platformLabel || "") + ' · คะแนนรวม ' + score + '/100</div>' +
      (er ? '<div style="margin-top:6px"><span class="ai-er">Engagement Rate ' + er + '%</span></div>' : "") + '</div>' +
    '</div>' +
    (r.summary ? '<div class="ai-block"><p>' + esc(r.summary) + '</p></div>' : "") +
    (vp && vp.scores && Object.keys(vp.scores).length ? vpResultBlock(vp) : "") +
    (r.vp_insight ? '<div class="ai-block"><h4><i class="fa-solid fa-clapperboard"></i> วิเคราะห์คุณค่าวิดีโอ (VP)</h4><p>' + esc(r.vp_insight) + '</p></div>' : "") +
    (r.metrics_insight ? '<div class="ai-block"><h4><i class="fa-solid fa-chart-simple"></i> อ่านสถิติ</h4><p>' + esc(r.metrics_insight) + '</p></div>' : "") +
    (r.audience_fit ? '<div class="ai-block"><h4><i class="fa-solid fa-bullseye"></i> ความตรงกลุ่มเป้าหมาย</h4><p>' + esc(r.audience_fit) + '</p></div>' : "") +
    (list(r.strengths, "good") ? '<div class="ai-block"><h4><i class="fa-solid fa-thumbs-up"></i> จุดแข็ง</h4>' + list(r.strengths, "good") + '</div>' : "") +
    (list(r.weaknesses, "bad") ? '<div class="ai-block"><h4><i class="fa-solid fa-triangle-exclamation"></i> จุดที่ควรปรับ</h4>' + list(r.weaknesses, "bad") + '</div>' : "") +
    (list(r.recommendations, "tip") ? '<div class="ai-block"><h4><i class="fa-solid fa-lightbulb"></i> คำแนะนำพัฒนาเนื้อหา</h4>' + list(r.recommendations, "tip") + '</div>' : "") +
    (r.sentiment ? sentimentBlock(r.sentiment) : "") +
    (list(r.top_comments, "tip") ? '<div class="ai-block"><h4><i class="fa-solid fa-comments"></i> ความคิดเห็นเด่น</h4>' + list(r.top_comments, "tip") + '</div>' : "");
}
function vpResultBlock(vp) {
  if (!vp) return "";
  // รูปแบบใหม่: AI ให้คะแนนรายหัวข้อ 0-100 แล้วเฉลี่ยถ่วงน้ำหนักเป็น 100%
  const items = Array.isArray(vp.items) ? vp.items : null;
  let rows = "";
  if (items) {
    rows = items.map((it) => {
      const v = Math.max(0, Math.min(100, Number(it.score) || 0));
      const c = v >= 70 ? "#16a34a" : v >= 50 ? "#d97706" : "#dc2626";
      return '<div class="vpr-row"><span class="vpr-l">' + esc(it.name || "-") +
        (it.weight ? ' <span class="vpr-w">น้ำหนัก ' + it.weight + '</span>' : "") + '</span>' +
        '<span class="vpr-bar"><span style="width:' + v + '%;background:' + c + '"></span></span>' +
        '<b class="vpr-v" style="color:' + c + '">' + v + '</b></div>' +
        (it.reason ? '<div class="vpr-why">' + esc(it.reason) + '</div>' : "");
    }).join("");
  } else if (vp.scores && typeof vp.scores === "object") {
    rows = Object.keys(vp.scores).map((k) => {
      const v = Number(vp.scores[k]) || 0;
      return '<div class="vpr-row"><span class="vpr-l">' + esc(k) + '</span>' +
        '<span class="vpr-bar"><span style="width:' + Math.min(100, v) + '%;background:#2563eb"></span></span>' +
        '<b class="vpr-v">' + v + '</b></div>';
    }).join("");
  }
  const total = Math.round(Number(vp.total) || 0);
  const tc = total >= 70 ? "#16a34a" : total >= 50 ? "#d97706" : "#dc2626";
  return '<div class="ai-block"><h4><i class="fa-solid fa-clapperboard"></i> Video Value Proposition Score (AI ประเมิน)</h4>' +
    '<div class="vpr-total" style="color:' + tc + '">' + total + ' <span>/ 100%</span></div>' + rows + '</div>';
}
function sentimentBlock(st) {
  const p = Number(st.positive) || 0, n = Number(st.neutral) || 0, g = Number(st.negative) || 0;
  return '<div class="ai-block"><h4><i class="fa-solid fa-face-smile"></i> ความรู้สึกของผู้ชม</h4>' +
    '<div class="sent-bar">' +
      '<span style="width:' + p + '%;background:#16a34a"></span>' +
      '<span style="width:' + n + '%;background:#94a3b8"></span>' +
      '<span style="width:' + g + '%;background:#dc2626"></span></div>' +
    '<div class="sent-legend"><span><i class="sdot" style="background:#16a34a"></i> บวก ' + p + '%</span>' +
      '<span><i class="sdot" style="background:#94a3b8"></i> กลาง ' + n + '%</span>' +
      '<span><i class="sdot" style="background:#dc2626"></i> ลบ ' + g + '%</span></div></div>';
}

// ---------- แดชบอร์ดผลการทำงาน (หน้าวิเคราะห์ด้วย AI) ----------
const PLAT_ICON = { fb: "fa-brands fa-facebook", ig: "fa-brands fa-instagram", tt: "fa-brands fa-tiktok", yt: "fa-brands fa-youtube", other: "fa-solid fa-globe" };
const PLAT_COLOR = { fb: "#1877f2", ig: "#e1306c", tt: "#000000", yt: "#ff0000", other: "#64748b" };
function _avg(arr) { return arr.length ? arr.reduce((x, v) => x + v, 0) / arr.length : 0; }
function _vpOf(a) { return (a.vp && a.vp.total !== undefined) ? Number(a.vp.total) || 0 : null; }

window.setAiRange = function (r) { State.aiRange = r; renderAIDash(); };
window.setAiOrg = function (o) { State.aiOrg = o; renderAIDash(); };
function renderAIDash() {
  const box = document.getElementById("ai-dash"); if (!box) return;
  const src = _arr(State.analyses);
  // ---- ตัวเลือกช่วงเวลา ----
  const R = State.aiRange || "all";
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  let from = "0000-01-01";
  if (R === "7") from = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
  else if (R === "30") from = new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10);
  else if (R === "month") from = now.toISOString().slice(0, 7) + "-01";
  else if (R === "year") from = now.getFullYear() + "-01-01";
  const inRange = (a) => (a.created_at || "").slice(0, 10) >= from;
  const _tag = showOrgTag();
  const _no = (x) => norm(x || "");   // เทียบรหัสองค์กรแบบไม่สนตัวพิมพ์/ช่องว่าง (กันข้อมูลเก่าที่ code ไม่ตรงกัน)
  // จับกลุ่มองค์กรจากรหัสที่ normalize แล้ว (a / A / organization a = องค์กรเดียวกัน)
  const orgRep = {};
  if (_tag) src.forEach((a) => { const k = _no(a.org); if (k && !(k in orgRep)) orgRep[k] = a.org; });
  const orgSet = Object.keys(orgRep).sort((a, b) => String(orgLabel(orgRep[a])).localeCompare(String(orgLabel(orgRep[b])), "th"));
  const selOrg = State.aiOrg || "__all__";
  const all = src.filter(inRange).filter((a) => !_tag || selOrg === "__all__" || _no(a.org) === selOrg);
  const rangeBtns = [["7", "7 วัน"], ["30", "30 วัน"], ["month", "เดือนนี้"], ["year", "ปีนี้"], ["all", "ทั้งหมด"]]
    .map((x) => '<button type="button" class="range-btn' + (R === x[0] ? " on" : "") + '" onclick="setAiRange(\'' + x[0] + '\')">' + x[1] + '</button>').join("");
  const orgBtns = _tag && orgSet.length
    ? '<div class="range-bar" style="margin-top:-4px"><span><i class="fa-solid fa-building"></i> องค์กร:</span>' +
      '<button type="button" class="range-btn' + (selOrg === "__all__" ? " on" : "") + '" onclick="setAiOrg(\'__all__\')">ทุกองค์กร</button>' +
      orgSet.map((k) => '<button type="button" class="range-btn' + (selOrg === k ? " on" : "") + '" onclick="setAiOrg(\'' + esc(k) + '\')">' + esc(orgLabel(orgRep[k])) + '</button>').join("") + '</div>'
    : "";
  const rangeBar = '<div class="range-bar"><span><i class="fa-regular fa-calendar"></i> ช่วงเวลา:</span>' + rangeBtns + '</div>' + orgBtns;

  // ---- ตัวนับการใช้งาน (จำนวนครั้งที่วิเคราะห์) ----
  const usageStat =
    '<div class="stat"><div class="stat-ic blue"><i class="fa-solid fa-wand-magic-sparkles"></i></div>' +
    '<div class="stat-info"><b style="font-size:26px">' + all.length + '</b><span>ครั้งที่วิเคราะห์ด้วย AI (ในช่วงที่เลือก)</span></div></div>';
  // super admin (มุมมองรวม) → แยกจำนวนครั้งตามองค์กร
  let orgUsage = "";
  if (_tag) {
    const byOrg = {};
    src.filter(inRange).forEach((a) => { const k = _no(a.org) || "-"; byOrg[k] = (byOrg[k] || 0) + 1; });
    const mx = Math.max(1, ...Object.values(byOrg));
    const rows2 = Object.keys(byOrg).sort((x, y) => byOrg[y] - byOrg[x]).map((k) =>
      '<div class="cmp-row"><div class="cmp-rlab">' + esc(orgLabel(orgRep[k] || k)) + '</div>' +
      '<div class="cmp-track"><div class="cmp-fill" style="width:' + Math.round(byOrg[k] / mx * 100) + '%;background:' + orgColor(orgRep[k] || k) + '"></div></div>' +
      '<div class="cmp-val">' + byOrg[k] + ' ครั้ง</div></div>').join("");
    orgUsage = '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-building"></i> จำนวนครั้งการวิเคราะห์แยกตามองค์กร <span style="color:var(--muted);font-weight:400;font-size:13px">· รวม ' + Object.values(byOrg).reduce((x, v) => x + v, 0) + ' ครั้ง (' + Object.keys(byOrg).length + ' องค์กร) — กดปุ่มองค์กรด้านบนเพื่อดูเฉพาะองค์กร</span></h3>' + rows2 + '</div>';
  }

  if (!all.length) {
    box.innerHTML = rangeBar + '<div class="card"><h3><i class="fa-solid fa-chart-pie"></i> แดชบอร์ดการใช้งาน AI</h3><div class="stat-grid" style="margin-top:12px">' + usageStat + '</div><div class="empty">ยังไม่มีการวิเคราะห์ในช่วงเวลานี้</div></div>' + orgUsage;
    return;
  }
  const num = (a, k) => Number((a.metrics || {})[k]) || 0;
  const sum = (arr, k) => arr.reduce((x, a) => x + num(a, k), 0);
  const vpAll = all.map(_vpOf).filter((v) => v !== null);

  const stat = (ic, icon, n, label) =>
    '<div class="stat"><div class="stat-ic ' + ic + '"><i class="fa-solid ' + icon + '"></i></div>' +
    '<div class="stat-info"><b style="font-size:20px">' + n + '</b><span>' + label + '</span></div></div>';

  // ---- แยกตามแพลตฟอร์ม ----
  const plats = {};
  all.forEach((a) => { const k = a.platform || "other"; (plats[k] = plats[k] || []).push(a); });
  const platRows = Object.keys(plats).sort((x, y) => plats[y].length - plats[x].length).map((k) => {
    const g = plats[k];
    const vp = g.map(_vpOf).filter((v) => v !== null);
    return '<tr style="border-left:4px solid ' + (PLAT_COLOR[k] || "#64748b") + '">' +
      '<td><i class="' + (PLAT_ICON[k] || "fa-solid fa-globe") + '" style="color:' + (PLAT_COLOR[k] || "#64748b") + '"></i> <b>' + esc(PLAT_LABEL[k] || k) + '</b></td>' +
      '<td style="text-align:center">' + g.length + '</td>' +
      '<td style="text-align:center">' + Math.round(_avg(g.map((a) => Number(a.overall_score) || 0))) + '</td>' +
      '<td style="text-align:center">' + (vp.length ? Math.round(_avg(vp)) + "%" : "-") + '</td>' +
      '<td style="text-align:center">' + (Math.round(_avg(g.map((a) => Number(a.engagement_rate) || 0)) * 100) / 100) + '%</td>' +
      '<td style="text-align:right">' + fmt(sum(g, "views")) + '</td>' +
      '<td style="text-align:right">' + fmt(sum(g, "likes") + sum(g, "comments") + sum(g, "shares") + sum(g, "saves")) + '</td>' +
      '<td style="text-align:center">' + (canPrintReport()
        ? '<button class="btn btn-ghost" onclick="openPlatReport(\'' + k + '\')"><i class="fa-solid fa-file-arrow-down"></i> พิมพ์</button>'
        : '-') + '</td></tr>';
  }).join("");

  // ---- ค่าเฉลี่ย VP รายข้อ (ตาม Value Propositions ขององค์กร) ----
  const vpAgg = {};
  all.forEach((a) => {
    if (a.vp && Array.isArray(a.vp.items)) a.vp.items.forEach((it) => {
      const k = it.name || "-"; (vpAgg[k] = vpAgg[k] || []).push(Number(it.score) || 0);
    });
  });
  const dimRows = Object.keys(vpAgg).map((k) => {
    const v = Math.round(_avg(vpAgg[k]));
    const c = v >= 70 ? "#16a34a" : v >= 50 ? "#d97706" : "#dc2626";
    return '<tr><td><b>' + esc(k) + '</b></td>' +
      '<td style="text-align:center">' + vpAgg[k].length + '</td>' +
      '<td style="text-align:center"><b style="color:' + c + '">' + v + '</b></td>' +
      '<td style="width:160px"><div style="background:var(--surface-2,#e2e8f0);border-radius:6px;height:9px"><div style="background:' + c + ';height:9px;border-radius:6px;width:' + v + '%"></div></div></td></tr>';
  }).join("") || '<tr><td colspan="4" class="empty">ยังไม่มีคะแนน VP</td></tr>';

  // ---- Top / Bottom ----
  const ranked = all.slice().sort((a, b) => (Number(b.overall_score) || 0) - (Number(a.overall_score) || 0));
  const miniRow = (a) => {
    const sc = Number(a.overall_score) || 0;
    const c = sc >= 70 ? "#16a34a" : sc >= 40 ? "#d97706" : "#dc2626";
    const vp = _vpOf(a);
    return '<tr style="cursor:pointer" onclick="viewAnalysis(' + a.id + ')">' +
      '<td><i class="' + (PLAT_ICON[a.platform] || "fa-solid fa-globe") + '" style="color:' + (PLAT_COLOR[a.platform] || "#64748b") + '"></i></td>' +
      '<td>' + (showOrgTag() && a.org ? orgBadge(a.org) + ' ' : '') + '<span class="tcell" style="display:inline-block;max-width:260px;vertical-align:bottom" title="' + esc(a.url || '') + '">' + esc(a.url || "-") + '</span></td>' +
      '<td style="text-align:center"><b style="color:' + c + '">' + sc + '</b></td>' +
      '<td style="text-align:center">' + (vp === null ? "-" : Math.round(vp) + "%") + '</td>' +
      '<td style="text-align:center">' + (Number(a.engagement_rate) || 0) + '%</td>' +
      '<td>' + esc((a.created_at || "").replace("T", " ").slice(0, 16)) + '</td></tr>';
  };

  box.innerHTML = rangeBar +
    '<div class="card"><h3><i class="fa-solid fa-chart-pie"></i> แดชบอร์ดการใช้งาน & ผลวิเคราะห์ AI</h3>' +
      '<div class="stat-grid" style="margin-top:12px">' +
        usageStat +
        stat("blue", "fa-file-video", all.length, "คอนเทนต์ที่วิเคราะห์") +
        stat("green", "fa-star", Math.round(_avg(all.map((a) => Number(a.overall_score) || 0))) + "/100", "คะแนนเฉลี่ย") +
        stat("violet", "fa-clapperboard", vpAll.length ? Math.round(_avg(vpAll)) + "%" : "-", "VP Score เฉลี่ย") +
        stat("amber", "fa-heart", (Math.round(_avg(all.map((a) => Number(a.engagement_rate) || 0)) * 100) / 100) + "%", "ER เฉลี่ย") +
        stat("blue", "fa-eye", fmt(sum(all, "views")), "ยอดวิวรวม") +
      '</div>' +
      (canPrintReport()
        ? '<div class="doc-create" style="margin-top:14px"><button class="btn btn-primary" onclick="openDeptReport(\'ai\')"><i class="fa-solid fa-file-arrow-down"></i> พิมพ์รายงาน (เลือกช่วงเวลา/แพลตฟอร์ม)</button></div>'
        : "") +
    '</div>' +
    orgUsage +

    '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-layer-group"></i> ผลงานแยกตามแพลตฟอร์ม</h3><div class="table-wrap">' +
      '<table class="data-table"><thead><tr><th>แพลตฟอร์ม</th><th style="text-align:center">จำนวน</th><th style="text-align:center">คะแนนเฉลี่ย</th>' +
      '<th style="text-align:center">VP เฉลี่ย</th><th style="text-align:center">ER เฉลี่ย</th><th style="text-align:right">ยอดวิวรวม</th>' +
      '<th style="text-align:right">ปฏิสัมพันธ์รวม</th><th style="text-align:center">รายงาน</th></tr></thead><tbody>' + platRows + '</tbody></table></div></div>' +

    '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-clapperboard"></i> คะแนน VP เฉลี่ยรายข้อ (ตาม Value Propositions องค์กร)</h3><div class="table-wrap">' +
      '<table class="data-table"><thead><tr><th>Value Proposition</th><th style="text-align:center">คลิป</th><th style="text-align:center">เฉลี่ย</th><th></th></tr></thead><tbody>' + dimRows + '</tbody></table></div></div>' +

    '<div class="analytics-grid" style="margin-top:14px">' +
      '<div class="card"><h3><i class="fa-solid fa-arrow-trend-up"></i> คอนเทนต์คะแนนสูงสุด</h3><div class="table-wrap">' +
        '<table class="data-table"><thead><tr><th></th><th>URL</th><th style="text-align:center">คะแนน</th><th style="text-align:center">VP</th><th style="text-align:center">ER</th><th>เวลา</th></tr></thead><tbody>' +
        ranked.slice(0, 5).map(miniRow).join("") + '</tbody></table></div></div>' +
      '<div class="card"><h3><i class="fa-solid fa-arrow-trend-down"></i> คอนเทนต์ที่ควรพัฒนา</h3><div class="table-wrap">' +
        '<table class="data-table"><thead><tr><th></th><th>URL</th><th style="text-align:center">คะแนน</th><th style="text-align:center">VP</th><th style="text-align:center">ER</th><th>เวลา</th></tr></thead><tbody>' +
        ranked.slice(-5).reverse().map(miniRow).join("") + '</tbody></table></div></div>' +
    '</div>';
}
// พิมพ์รายงานเฉพาะแพลตฟอร์มเดียว (จากปุ่มในตาราง)
window.openPlatReport = function (plat) {
  if (!canPrintReport()) return toast("ไม่มีสิทธิ์พิมพ์รายงาน", "warn");
  const now = new Date();
  const html =
    selectField("ช่วงเวลา", "preset", [
      { v: "week", t: "สัปดาห์นี้" }, { v: "lastweek", t: "สัปดาห์ที่แล้ว" },
      { v: "month", t: "เดือนนี้" }, { v: "year", t: "ปีนี้" },
      { v: "all", t: "ทั้งหมด" }, { v: "custom", t: "กำหนดเอง" },
    ], "month") +
    field("ตั้งแต่วันที่", "from", "date", monthStart(now)) +
    field("ถึงวันที่", "to", "date", todayStr());
  openModal("พิมพ์รายงาน " + (PLAT_LABEL[plat] || plat), html, async (fd) => {
    printDeptReport("ai", fd.get("from"), fd.get("to"), null, plat);
  });
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]');
  const tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "week") { const w = _weekRange(n); f = w.from; t = w.to; }
    else if (sel.value === "lastweek") { const lw = _weekRange(new Date(n.getTime() - 7 * 86400000)); f = lw.from; t = lw.to; }
    else if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else if (sel.value === "all") { f = "2000-01-01"; t = "2999-12-31"; }
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
};

function renderAIHistory() {
  const _tag = showOrgTag();   // super admin มุมมองรวม → แสดงองค์กรของแต่ละรายการ
  const list = _arr(State.analyses).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const rows = list.map((a) => {
    const score = a.overall_score || 0;
    const color = score >= 70 ? "var(--green)" : score >= 40 ? "var(--amber)" : "var(--red)";
    const dt = (a.created_at || "").replace("T", " ").slice(0, 16);
    const icon = a.platform === "tt" ? "tiktok" : a.platform === "yt" ? "youtube" : a.platform === "ig" ? "instagram" : "facebook";
    return '<tr style="cursor:pointer' + (_tag && a.org ? ';border-left:4px solid ' + orgColor(a.org) : '') + '" onclick="viewAnalysis(' + a.id + ')">' +
      (_tag ? '<td>' + (a.org ? orgBadge(a.org) : '-') + '</td>' : '') +
      '<td><i class="fa-brands fa-' + icon + '"></i></td>' +
      '<td><div class="tcell" style="max-width:280px" title="' + esc(a.url) + '">' + esc(a.url) + '</div></td>' +
      '<td><b style="color:' + color + '">' + score + '</b></td>' +
      '<td>' + (a.vp && a.vp.total !== undefined ? (Math.round(Number(a.vp.total) || 0) + '%') : '-') + '</td>' +
      '<td>' + (a.engagement_rate || 0) + '%</td>' +
      '<td>' + esc(dt) + '</td>' +
      '<td><button class="btn btn-ghost no-sort" onclick="event.stopPropagation();delAnalysis(' + a.id + ')"><i class="fa-solid fa-trash"></i></button></td></tr>';
  }).join("");
  const cols = _tag ? 8 : 7;
  const el = document.getElementById("ai-history"); if (el) el.classList.add("sortable");
  $("#ai-history").innerHTML =
    '<thead><tr>' + (_tag ? '<th>องค์กร</th>' : '') + '<th class="no-sort"></th><th>URL</th><th>คะแนน</th><th>VP</th><th>ER</th><th>เวลา</th><th class="no-sort"></th></tr></thead>' +
    '<tbody>' + (rows || '<tr><td colspan="' + cols + '" class="empty">ยังไม่มีประวัติการวิเคราะห์</td></tr>') + '</tbody>';
}

window.viewAnalysis = function (id) {
  const a = State.analyses.find((x) => x.id === id); if (!a) return;
  renderAIResult(a.result, a.engagement_rate, PLAT_LABEL[a.platform] || a.platform, a.vp);
  document.getElementById("ai-result-card").scrollIntoView({ behavior: "smooth", block: "center" });
};
window.delAnalysis = async function (id) {
  if (!confirm("ลบผลวิเคราะห์นี้?")) return;
  try { await api("/api/ai-analyze", "DELETE", { id }); toast("ลบแล้ว"); State.analyses = _arr(await api("/api/ai-analyze")); renderAIHistory(); try { renderAIDash(); } catch (e) {} }
  catch (err) { toast(err.message, "err"); }
};

// ================= CLOCK =================
function startClock() {
  const tick = () => {
    const d = new Date();
    $("#clock").innerHTML = '<i class="fa-regular fa-clock"></i> ' +
      d.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
  };
  tick(); clearInterval(window._clk); window._clk = setInterval(tick, 30000);
}

// ================= NOTIFICATIONS (แจ้งเตือนหัวหน้าฝ่าย) =================
function unreadNotifs() { return (State.notifs || []).filter((n) => !n.is_read); }
function updateNotifBadge() {
  const b = document.getElementById("notif-badge");
  if (!b) return;
  const n = unreadNotifs().length;
  b.textContent = n > 9 ? "9+" : String(n);
  b.classList.toggle("hidden", n === 0);
}
function toggleNotifPanel() {
  const panel = document.getElementById("notif-panel");
  if (!panel) return;
  const willShow = panel.classList.contains("hidden");
  panel.classList.toggle("hidden");
  if (willShow) renderNotifPanel();
}
function renderNotifPanel() {
  const panel = document.getElementById("notif-panel");
  if (!panel) return;
  const list = (State.notifs || []);
  const head = '<div class="notif-head"><b><i class="fa-regular fa-bell"></i> แจ้งเตือน</b><span class="notif-actions">' +
    (list.some((n) => !n.is_read) ? '<button class="notif-readall" onclick="markAllNotifsRead()">อ่านทั้งหมด</button>' : "") +
    (list.some((n) => n.is_read) ? '<button class="notif-clear" onclick="clearReadNotifs()"><i class="fa-solid fa-trash"></i> ลบที่อ่านแล้ว</button>' : "") +
    '</span></div>';
  const body = list.length
    ? list.map((n) =>
        '<div class="notif-item ' + (n.is_read ? "" : "unread") + '" onclick="onNotifClick(' + n.id + ')">' +
          '<button class="notif-del" title="ลบ" onclick="event.stopPropagation();delNotif(' + n.id + ')"><i class="fa-solid fa-xmark"></i></button>' +
          '<div class="notif-title">' + esc(n.title || "") + '</div>' +
          '<div class="notif-body">' + esc(n.body || "") + '</div>' +
          '<div class="notif-time">' + esc((n.created_at || "").replace("T", " ").slice(0, 16)) + '</div>' +
        '</div>').join("")
    : '<div class="notif-empty">ยังไม่มีการแจ้งเตือน</div>';
  panel.innerHTML = head + '<div class="notif-list">' + body + '</div>';
}
window.onNotifClick = async function (id) {
  const n = (State.notifs || []).find((x) => x.id === id);
  if (n && !n.is_read) { try { await api("/api/notifications", "PUT", { id }); n.is_read = 1; } catch (e) {} }
  updateNotifBadge();
  const panel = document.getElementById("notif-panel"); if (panel) panel.classList.add("hidden");
  navTo("kanban");
};
window.markAllNotifsRead = async function () {
  try { await api("/api/notifications", "PUT", { all: true }); (State.notifs || []).forEach((n) => (n.is_read = 1)); } catch (e) {}
  updateNotifBadge(); renderNotifPanel();
};
window.clearReadNotifs = async function () {
  try { await api("/api/notifications", "DELETE", { clearRead: true }); } catch (e) { toast(e.message, "err"); }
  State.notifs = (State.notifs || []).filter((n) => !n.is_read);
  updateNotifBadge(); renderNotifPanel();
};
window.delNotif = async function (id) {
  try { await api("/api/notifications", "DELETE", { id }); } catch (e) { toast(e.message, "err"); }
  State.notifs = (State.notifs || []).filter((n) => n.id !== id);
  updateNotifBadge(); renderNotifPanel();
};

function updateOrgBadge() {
  const el = document.getElementById("org-badge"); if (!el) return;
  const org = State.org || "";
  if (!org) { el.classList.add("hidden"); return; }
  el.textContent = "🏢 " + (State.orgName || org.toUpperCase());
  el.classList.remove("hidden");
}

// ================= จัดการองค์กร (Super Admin) =================
async function renderOrgs() {
  let orgs = [], users = [];
  try { orgs = await api("/api/orgs"); } catch (e) { toast(e.message, "err"); }
  try { users = await api("/api/users?all=1"); } catch (e) {}
  const ot = $("#orgs-table");
  if (ot) ot.innerHTML = '<thead><tr><th>รหัส (subdomain)</th><th>ชื่อองค์กร</th><th>ผู้ใช้</th><th>จัดการ</th></tr></thead><tbody>' +
    ((orgs || []).map((o) => '<tr><td><b>' + esc(o.code) + '</b></td><td>' + esc(o.name || "-") + '</td><td>' + (o.users || 0) + '</td>' +
      '<td style="white-space:nowrap"><button class="btn btn-primary" onclick="pickOrg(\'' + esc(o.code) + '\')" title="เข้าใช้งานองค์กรนี้"><i class="fa-solid fa-arrow-right-to-bracket"></i> เข้า</button> ' +
      '<button class="btn btn-ghost" onclick="renameOrg(\'' + esc(o.code) + '\',\'' + esc(o.name || "") + '\')"><i class="fa-solid fa-pen"></i></button> ' +
      '<button class="btn btn-danger" onclick="delOrg(\'' + esc(o.code) + '\')"><i class="fa-solid fa-trash"></i></button></td></tr>').join("") ||
      '<tr><td colspan="4" class="empty">ยังไม่มีองค์กร — กด “เพิ่มองค์กร”</td></tr>') + '</tbody>';

  // รวมรหัสองค์กรทั้งหมด (จากตาราง orgs + จากที่ผู้ใช้ถูกผูกไว้จริง แม้ยังไม่ลงทะเบียน)
  const codeSet = new Set();
  (orgs || []).forEach((o) => o.code && codeSet.add(o.code));
  (users || []).forEach((u) => { if (u.org) codeSet.add(u.org); });
  const orgName = (c) => { const o = (orgs || []).find((x) => x.code === c); return o && o.name ? o.name : c; };
  const allCodes = [...codeSet].sort();
  const orgSelOpts = (v) => '<option value="">— ไม่ระบุ —</option>' +
    allCodes.map((c) => '<option value="' + esc(c) + '"' + (v === c ? " selected" : "") + '>' + esc(orgName(c)) + ' (' + esc(c) + ')</option>').join("");

  // เติมตัวเลือกในแผงย้าย/รวมข้อมูล
  const rf = document.getElementById("remap-from"), rt = document.getElementById("remap-to");
  if (rf && rt) {
    const opts = allCodes.map((c) => '<option value="' + esc(c) + '">' + esc(orgName(c)) + ' (' + esc(c) + ')</option>').join("");
    rf.innerHTML = opts; rt.innerHTML = opts;
  }

  const roleOpts = (v) => [["staff", "ทีมงาน"], ["head", "หัวหน้า"], ["executive", "ผู้บริหารสูงสุด"], ["org_admin", "ผู้บริหารองค์กร"], ["freelance", "ผู้ผลิตอิสระ"]].map((o) => '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + '>' + o[1] + '</option>').join("");
  const deptOpts = (v) => Object.keys(HR_DEPT).map((k) => '<option value="' + k + '"' + (v === k ? " selected" : "") + '>' + HR_DEPT[k] + '</option>').join("");
  const stOpts = (v) => [["active", "ใช้งาน"], ["pending", "รออนุมัติ"], ["disabled", "ระงับ"]].map((o) => '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + '>' + o[1] + '</option>').join("");
  const ut = $("#all-users-table");
  if (ut) ut.innerHTML = '<thead><tr><th>ผู้ใช้</th><th>องค์กร</th><th>บทบาท</th><th>ตำแหน่งงาน</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
    ((users || []).map((u, i) => '<tr><td>' + esc(u.name || u.email) + '<div class="emp-pos">' + esc(u.email) + '</div></td>' +
      '<td><select class="select" id="suorg-' + i + '" style="min-width:150px">' + orgSelOpts(u.org || "") + '</select></td>' +
      '<td><select class="select" id="surole-' + i + '">' + ((u.org === "b") ? '<option value="freelance" selected>ผู้ผลิตอิสระ</option>' : roleOpts(u.role)) + '</select></td>' +
      '<td>' + ((u.org === "b")
        ? '<input class="select" id="sudept-' + i + '" style="min-width:130px" value="' + esc(u.dept || "") + '" placeholder="ตำแหน่ง (กำหนดเอง)">'
        : '<select class="select" id="sudept-' + i + '" style="min-width:130px">' + deptOpts(u.dept) + '</select>') + '</td>' +
      '<td><select class="select" id="sustatus-' + i + '">' + stOpts(u.status) + '</select></td>' +
      '<td style="white-space:nowrap"><button class="btn btn-primary" onclick="saveSuperUser(' + i + ',\'' + esc(u.email) + '\')">บันทึก</button> ' +
      '<button class="btn btn-danger" onclick="delSuperUser(\'' + esc(u.email) + '\',\'' + esc(u.name || u.email) + '\')" title="ลบบัญชีนี้"><i class="fa-solid fa-user-xmark"></i></button></td></tr>').join("") ||
      '<tr><td colspan="6" class="empty">ยังไม่มีผู้ใช้</td></tr>') + '</tbody>';
}
window.addOrg = async function () {
  const code = prompt("รหัสองค์กร (subdomain เช่น a, b, c, d):"); if (!code) return;
  const name = prompt("ชื่อองค์กร:", code) || code;
  try { await api("/api/orgs", "POST", { code: code.trim().toLowerCase(), name }); toast("เพิ่มองค์กรแล้ว", "ok"); renderOrgs(); }
  catch (e) { toast(e.message, "err"); }
};
window.renameOrg = async function (code, cur) {
  const name = prompt("ชื่อองค์กรใหม่:", cur); if (name === null) return;
  try { await api("/api/orgs", "PUT", { code, name }); toast("บันทึกแล้ว", "ok"); renderOrgs(); }
  catch (e) { toast(e.message, "err"); }
};
window.delOrg = async function (code) {
  if (!confirm("ลบองค์กร " + code + " ?\n(ข้อมูลที่ผูกองค์กรนี้ยังอยู่ในฐานข้อมูล ต้องจัดการแยก)")) return;
  try { await api("/api/orgs", "DELETE", { code }); toast("ลบองค์กรแล้ว", "ok"); renderOrgs(); }
  catch (e) { toast(e.message, "err"); }
};
window.remapOrg = async function () {
  const from = (document.getElementById("remap-from") || {}).value || "";
  const to = (document.getElementById("remap-to") || {}).value || "";
  if (!from || !to) return toast("เลือกรหัสต้นทางและปลายทาง", "err");
  if (from === to) return toast("ต้นทางและปลายทางต้องต่างกัน", "err");
  if (!confirm("ย้ายข้อมูลทั้งหมดจาก “" + from + "” ไปยัง “" + to + "” ?\n(พนักงาน งาน เอกสาร การเงิน อุปกรณ์ ฯลฯ)")) return;
  try {
    const r = await api("/api/orgs", "POST", { action: "remap", from, to });
    const n = Object.values(r.moved || {}).reduce((s, x) => s + x, 0);
    toast("ย้ายข้อมูลแล้ว " + n + " รายการ", "ok"); renderOrgs();
  } catch (e) { toast(e.message, "err"); }
};
window.delSuperUser = async function (email, name) {
  if (!confirm("ลบบัญชี “" + name + "” (" + email + ") ?\nผู้ใช้จะเข้าระบบไม่ได้อีก และแจ้งเตือนของบัญชีนี้จะถูกลบ\n(ข้อมูลพนักงาน/งานที่ผูกไว้ยังอยู่ — จัดการแยกที่หน้า HR)")) return;
  try { await api("/api/users", "DELETE", { email }); toast("ลบบัญชีแล้ว", "ok"); renderOrgs(); }
  catch (e) { toast(e.message, "err"); }
};
window.saveSuperUser = async function (i, email) {
  const org = document.getElementById("suorg-" + i).value.trim().toLowerCase();
  const role = document.getElementById("surole-" + i).value;
  const dept = document.getElementById("sudept-" + i).value;
  const status = document.getElementById("sustatus-" + i).value;
  try { await api("/api/users", "PUT", { email, role, dept, status, org }); toast("บันทึกผู้ใช้แล้ว", "ok"); renderOrgs(); }
  catch (e) { toast(e.message, "err"); }
};

// ================= WIRE UP =================
document.addEventListener("DOMContentLoaded", () => {
  applyTheme();
  const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
  document.querySelectorAll(".nav-item").forEach((n) => n.addEventListener("click", () => navTo(n.dataset.view)));
  on("#btn-logout", "click", logout);
  on("#btn-notif", "click", (e) => { e.stopPropagation(); toggleNotifPanel(); });
  document.addEventListener("click", (e) => {
    const p = document.getElementById("notif-panel");
    if (p && !p.classList.contains("hidden") && !e.target.closest("#notif-panel") && !e.target.closest("#btn-notif")) p.classList.add("hidden");
  });
  on("#menu-toggle", "click", () => { const sb = $("#sidebar"); if (sb) sb.classList.toggle("open"); });
  on("#modal-close", "click", closeModal);
  on("#modal", "mousedown", (e) => { window._modalDown = e.target.id; });
  on("#modal", "click", (e) => { if (e.target.id === "modal" && window._modalDown === "modal") closeModal(); });
  on("#kanban-filter", "change", renderKanban);
  on("#btn-add-task", "click", () => openTaskModal(null));
  on("#btn-add-equipment", "click", openEquipmentModal);
  on("#btn-equip-report", "click", openEquipReportModal);
  on("#btn-add-campaign", "click", () => openCampaignModal());
  bootAuth();
});
// ================= ลงเวลามือถือ (self-service) =================
window._lastQr = null;
window._gps = null;

async function renderMyAttendance() {
  const box = $("#my-attendance");
  if (!box) return;
  let meta;
  try { meta = await api("/api/attendance?meta=1"); }
  catch (e) { box.innerHTML = '<div class="card"><div class="empty">โหลดสถานะลงเวลาไม่สำเร็จ</div></div>'; return; }

  // กำหนดพนักงานที่กำลังลงเวลา (ผูกบัญชี หรือเลือกเองในโหมดหัวหน้า)
  let activeId = meta.employee ? meta.employee.id : null;
  let pickerHtml = "";
  if (!meta.employee) {
    if (meta.is_manager) {
      if (!window._attPick || !State.employees.some((x) => x.id === window._attPick))
        window._attPick = State.employees[0] ? State.employees[0].id : "";
      activeId = window._attPick;
      const opts = State.employees.map((x) => '<option value="' + esc(x.id) + '" ' + (x.id === activeId ? "selected" : "") + '>' + esc(x.name) + '</option>').join("");
      pickerHtml = '<div class="field" style="margin-bottom:12px"><label>บัญชีนี้ยังไม่ผูกพนักงาน — เลือกพนักงานเพื่อลงเวลา (โหมดหัวหน้า)</label>' +
        '<select id="att-emp-pick" class="select">' + opts + '</select></div>';
    } else {
      box.innerHTML = '<div class="card"><div class="empty"><i class="fa-solid fa-link-slash"></i> บัญชี Google ของคุณยังไม่ถูกผูกกับข้อมูลพนักงาน<br>กรุณาให้หัวหน้าตั้งค่า “อีเมลบัญชี Google” ในข้อมูลพนักงานของคุณก่อน</div></div>';
      return;
    }
  }

  // หาเรคคอร์ดวันนี้ของพนักงานที่เลือก (โหมดหัวหน้าคำนวณจากรายการที่โหลดมา)
  let t = meta.today;
  if (!meta.employee) {
    const bkkToday = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const todays = State.attendance.filter((a) => a.emp_id === activeId && a.work_date === bkkToday);
    t = todays.find((a) => !a.check_out) || todays[0] || null;
  }
  const checkedOut = t && t.check_out;
  const checkedIn = t && !t.check_out;
  let statusHtml, btnHtml;
  if (checkedOut) {
    statusHtml = '<div class="att-status done"><i class="fa-solid fa-circle-check"></i> วันนี้ลงเวลาครบแล้ว — เข้า ' + esc(t.check_in) + ' ออก ' + esc(t.check_out) + ' (' + hoursText(t.hours) + ')</div>';
    btnHtml = '<button class="att-btn att-done" disabled><i class="fa-solid fa-check"></i> เสร็จสิ้นวันนี้</button>';
  } else if (checkedIn) {
    statusHtml = '<div class="att-status in"><i class="fa-solid fa-right-to-bracket"></i> เช็คอินแล้วเมื่อ ' + esc(t.check_in) + ' น.</div>';
    btnHtml = '<button class="att-btn att-out" onclick="doCheckOut()"><i class="fa-solid fa-right-from-bracket"></i> เช็คเอาท์ออกงาน</button>';
  } else {
    statusHtml = '<div class="att-status idle"><i class="fa-regular fa-clock"></i> ยังไม่เช็คอินวันนี้</div>';
    btnHtml = '<button class="att-btn att-in" onclick="doCheckIn()"><i class="fa-solid fa-fingerprint"></i> เช็คอินเข้างาน</button>';
  }

  // แผงถ่าย Selfie + เลือกสถานที่ทำงาน (เฉพาะตอนยังไม่เช็คอิน)
  const showCapture = !checkedIn && !checkedOut;
  const selfieInner = window._selfie
    ? '<img src="' + window._selfie + '" alt="selfie"/><span class="att-selfie-redo"><i class="fa-solid fa-rotate-right"></i> ถ่าย/เลือกใหม่</span>'
    : '<i class="fa-solid fa-camera"></i><span>แตะเพื่อถ่าย หรืออัปโหลด Selfie<br><small>จำเป็นต้องมีก่อนเช็คอิน</small></span>';
  const siteOpts = ATT_SITES.map((s) => '<option ' + (window._attSite === s ? "selected" : "") + '>' + esc(s) + '</option>').join("");
  const captureHtml = showCapture
    ? '<div class="att-capture">' +
        '<input type="file" accept="image/*" capture="user" id="att-selfie-input" style="display:none">' +
        '<div id="att-selfie-box" class="att-selfie-box ' + (window._selfie ? "has" : "") + '">' + selfieInner + '</div>' +
        '<div class="field" style="margin-top:10px"><label><i class="fa-solid fa-building"></i> สถานที่ทำงาน</label>' +
          '<select id="att-site" class="select">' + siteOpts + '</select></div>' +
      '</div>'
    : "";

  box.innerHTML = '<div class="card att-card">' +
    '<div class="att-clock" id="att-clock">--:--:--</div>' +
    '<div class="att-date" id="att-date"></div>' +
    pickerHtml + statusHtml + captureHtml +
    '<div class="att-verify">' +
      '<span id="att-gps" class="vchip"><i class="fa-solid fa-location-dot"></i> GPS: ยังไม่ระบุ</span>' +
      '<span id="att-device" class="vchip ok"><i class="fa-solid fa-mobile-screen-button"></i> ' + detectDevice() + '</span>' +
      '<span id="att-weather" class="vchip">' + (window._weather ? '<i class="fa-solid fa-cloud-sun"></i> ' + esc(window._weather) : '<i class="fa-solid fa-cloud-sun"></i> อากาศ: —') + '</span>' +
    '</div>' +
    btnHtml +
  '</div>' +
  "";

  startAttClock();
  const pickEl = document.getElementById("att-emp-pick");
  if (pickEl) pickEl.onchange = () => { window._attPick = pickEl.value; renderMyAttendance(); };
  const selfieInput = document.getElementById("att-selfie-input");
  const selfieBox = document.getElementById("att-selfie-box");
  if (selfieInput) selfieInput.addEventListener("change", window.onSelfiePick);
  if (selfieBox && selfieInput) selfieBox.onclick = () => selfieInput.click();
  const siteEl = document.getElementById("att-site");
  if (siteEl) { if (window._attSite) siteEl.value = window._attSite; siteEl.onchange = () => { window._attSite = siteEl.value; }; }
  if (window._gps) updateGpsChip();
  if (window._lastQr) { const c = document.getElementById("att-qr"); if (c) { c.innerHTML = '<i class="fa-solid fa-qrcode"></i> QR: ยืนยันแล้ว'; c.classList.add("ok"); } }
}

function managerQRCard(token) {
  const src = "https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(token);
  return '<div class="card" style="margin-top:14px;text-align:center"><h3>QR สำหรับติดที่ออฟฟิศ (เฉพาะหัวหน้า)</h3>' +
    '<img src="' + src + '" alt="office QR" style="width:200px;height:200px;border-radius:10px"/>' +
    '<div style="font-size:12px;color:var(--muted);margin-top:8px">โทเค็น: <code>' + esc(token) + '</code><br>พิมพ์ติดไว้หน้าออฟฟิศ ให้พนักงานสแกนตอนเช็คอิน</div></div>';
}

function startAttClock() {
  const tick = () => {
    const c = document.getElementById("att-clock");
    if (!c) { clearInterval(window._attClk); return; }
    const d = new Date();
    c.textContent = d.toLocaleTimeString("th-TH", { hour12: false });
    const dd = document.getElementById("att-date");
    if (dd) dd.textContent = d.toLocaleDateString("th-TH", { dateStyle: "full" });
  };
  tick(); clearInterval(window._attClk); window._attClk = setInterval(tick, 1000);
}

const ATT_SITES = ["สำนักงานใหญ่", "ออกกอง / นอกสถานที่", "ทำงานที่บ้าน (WFH)", "สาขา / พื้นที่อื่น"];

function detectDevice() {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "") ? "Mobile" : "Web";
}
function wcodeTh(code) {
  if (code === 0) return "☀️ แจ่มใส";
  if ([1, 2, 3].includes(code)) return "⛅ มีเมฆบางส่วน";
  if ([45, 48].includes(code)) return "🌫️ หมอก";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧️ ฝนตก";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️ หิมะ";
  if ([95, 96, 99].includes(code)) return "⛈️ พายุฝนฟ้าคะนอง";
  return "🌡️";
}
async function fetchWeather(gps) {
  if (!gps) return "";
  try {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + gps.lat + "&longitude=" + gps.lng + "&current=temperature_2m,weather_code";
    const r = await fetch(u);
    const j = await r.json();
    const c = j.current;
    if (!c) return "";
    return Math.round(c.temperature_2m) + "°C " + wcodeTh(c.weather_code);
  } catch (e) { return ""; }
}
// ถ่าย/อัปโหลด Selfie แล้วย่อขนาด (กันไฟล์ใหญ่) ก่อนเก็บเป็น dataURL
window.onSelfiePick = function (ev) {
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 420; let w = img.width, h = img.height;
      if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
      else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      window._selfie = cv.toDataURL("image/jpeg", 0.5);
      renderMyAttendance();
    };
    img.src = rd.result;
  };
  rd.readAsDataURL(f);
};
window.showSelfie = function (id) {
  const a = State.attendance.find((x) => String(x.id) === String(id));
  if (!a || !a.selfie) return;
  const d = document.createElement("div");
  d.className = "selfie-lightbox";
  d.onclick = () => d.remove();
  d.innerHTML = '<div class="selfie-lb-inner"><img src="' + a.selfie + '"/>' +
    '<div class="selfie-lb-meta">' + esc(a.emp_name || "") + ' · ' + esc(a.work_date || "") + ' · เข้า ' + esc(a.check_in || "-") +
    (a.site ? ' · ' + esc(a.site) : "") + (a.weather ? ' · ' + esc(a.weather) : "") + (a.device ? ' · ' + esc(a.device) : "") + '</div></div>';
  document.body.appendChild(d);
};

function getGPS() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null), { enableHighAccuracy: true, timeout: 8000 });
  });
}
function updateGpsChip() {
  const el = document.getElementById("att-gps");
  if (el && window._gps) { el.innerHTML = '<i class="fa-solid fa-location-dot"></i> GPS: ระบุแล้ว'; el.classList.add("ok"); }
}
function pickedEmp() { const s = document.getElementById("att-emp-pick"); return s ? s.value : null; }

window.doCheckIn = async function () {
  if (!window._selfie) { toast("กรุณาถ่าย/อัปโหลด Selfie ก่อนเช็คอิน", "warn"); return; }
  const btn = document.querySelector(".att-in");
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังเช็คอิน...'; }
  const gps = await getGPS(); window._gps = gps; updateGpsChip();
  window._weather = await fetchWeather(gps);
  const wEl = document.getElementById("att-weather");
  if (wEl && window._weather) wEl.innerHTML = '<i class="fa-solid fa-cloud-sun"></i> ' + window._weather;
  const siteEl = document.getElementById("att-site");
  const site = siteEl ? siteEl.value : (window._attSite || "");
  try {
    const body = {
      action: "check-in", lat: gps ? gps.lat : null, lng: gps ? gps.lng : null, qr: window._lastQr || "",
      selfie: window._selfie, device: detectDevice(), site: site, weather: window._weather || "",
    };
    const ep = pickedEmp(); if (ep) body.emp_id = ep;
    const r = await api("/api/attendance", "POST", body);
    let msg = "เช็คอินสำเร็จ " + r.time + " น.";
    if (r.qr_ok) msg += " · ยืนยัน QR ✓";
    if (r.location_ok) msg += " · ในพื้นที่ ✓"; else if (r.dist != null) msg += " · นอกพื้นที่ (" + r.dist + " ม.)";
    toast(msg, r.location_ok ? "ok" : "warn");
    window._lastQr = null; window._selfie = null; window._weather = null;
    State.attendance = await api("/api/attendance"); renderMyAttendance(); renderAttendanceTable();
  } catch (err) { toast(err.message, "err"); renderMyAttendance(); }
};

window.doCheckOut = async function () {
  const btn = document.querySelector(".att-out");
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังเช็คเอาท์...'; }
  const gps = await getGPS(); window._gps = gps;
  try {
    const body = { action: "check-out", lat: gps ? gps.lat : null, lng: gps ? gps.lng : null };
    const ep = pickedEmp(); if (ep) body.emp_id = ep;
    const r = await api("/api/attendance", "POST", body);
    toast("เช็คเอาท์สำเร็จ " + r.time + " น. · รวม " + hoursText(r.hours), "ok");
    State.attendance = await api("/api/attendance"); renderMyAttendance(); renderAttendanceTable();
  } catch (err) { toast(err.message, "err"); renderMyAttendance(); }
};

function stopQR() {
  if (window._qrInstance) {
    try { window._qrInstance.stop().then(() => window._qrInstance.clear()).catch(() => {}); } catch (e) {}
    window._qrInstance = null;
  }
}
window.openQRScanner = function () {
  if (!window.Html5Qrcode) { toast("ตัวสแกน QR ยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง", "warn"); return; }
  openModal("สแกน QR ที่ออฟฟิศ", '<div id="qr-reader" style="width:100%"></div>', async () => {});
  const actions = document.querySelector("#modal-form .modal-actions");
  if (actions) actions.style.display = "none";
  const qr = new Html5Qrcode("qr-reader");
  window._qrInstance = qr;
  qr.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 },
    (decoded) => {
      window._lastQr = decoded;
      const chip = document.getElementById("att-qr");
      if (chip) { chip.innerHTML = '<i class="fa-solid fa-qrcode"></i> QR: ยืนยันแล้ว'; chip.classList.add("ok"); }
      toast("อ่าน QR สำเร็จ", "ok");
      stopQR(); closeModal();
    }, () => {}
  ).catch(() => toast("เปิดกล้องไม่สำเร็จ ตรวจสิทธิ์การเข้าถึงกล้อง", "err"));
  $("#modal-close").addEventListener("click", stopQR, { once: true });
};

// ================= ลงทะเบียน / รออนุมัติ =================
function showPending() {
  $("#login-screen").classList.add("hidden");
  $("#app").classList.add("hidden");
  $("#pending-screen").classList.remove("hidden");
  const u = State.user || {};
  $("#pending-card").innerHTML =
    '<div class="login-logo" style="background:linear-gradient(135deg,#d97706,#f59e0b)"><i class="fa-solid fa-user-clock"></i></div>' +
    '<h1 style="font-size:22px">รอการอนุมัติ</h1>' +
    '<p class="login-sub">สวัสดีคุณ ' + esc(u.name || u.email) + '<br>บัญชีของคุณลงทะเบียนเรียบร้อยแล้ว ฝ่ายบุคคลกำลังตรวจสอบและกำหนดสิทธิ์การเข้าใช้งาน</p>' +
    '<div style="background:var(--surface-2);border-radius:12px;padding:14px;font-size:13px;color:var(--muted);margin-bottom:16px;text-align:left"><i class="fa-solid fa-hourglass-half"></i> สถานะ: <b>รอผู้ดูแลอนุมัติ</b><br>เมื่อได้รับอนุมัติแล้ว กด “ตรวจสอบสถานะอีกครั้ง” เพื่อเข้าใช้งาน</div>' +
    '<button class="btn btn-primary" style="width:100%;margin-bottom:10px" onclick="recheckStatus()"><i class="fa-solid fa-rotate"></i> ตรวจสอบสถานะอีกครั้ง</button>' +
    '<button class="btn btn-ghost" style="width:100%" onclick="logout()">ออกจากระบบ</button>';
}
window.recheckStatus = async function () {
  try {
    const me = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
    if (me.ok) {
      const d = await me.json(); State.user = d.user;
      if (State.user && State.user.status === "active") { toast("ได้รับอนุมัติแล้ว! กำลังเข้าระบบ", "ok"); return enterApp(); }
    }
    toast("ยังรอการอนุมัติอยู่", "warn");
  } catch (e) { toast("ตรวจสอบไม่สำเร็จ", "err"); }
};

// ================= จัดการผู้ใช้/สิทธิ์ (HR) =================
function renderUsers() {
  const _tag = showOrgTag();
  const _list = State.users.map((u, i) => ({ u, i }));
  if (_tag) _list.sort((a, b) => String(orgLabel(a.u.org)).localeCompare(String(orgLabel(b.u.org)), "th"));
  const rows = _list.map(({ u, i }) => {
    const isFree = (u.org === "b");  // Freelance: บทบาทเดียว "ผู้ผลิตอิสระ" + ตำแหน่งกำหนดเอง
    const roleOpts = isFree
      ? '<option value="freelance" selected>ผู้ผลิตอิสระ</option>'
      : [["staff", "ทีมงาน"], ["head", "หัวหน้า"], ["executive", "ผู้บริหารสูงสุด"], ["org_admin", "ผู้บริหารองค์กร"], ["freelance", "ผู้ผลิตอิสระ"]]
        .map((o) => '<option value="' + o[0] + '" ' + (u.role === o[0] ? "selected" : "") + '>' + o[1] + '</option>').join("");
    const deptCell = isFree
      ? '<input class="select" id="udept-' + i + '" value="' + esc(u.dept || "") + '" placeholder="ตำแหน่ง (กำหนดเอง)">'
      : '<select class="select" id="udept-' + i + '">' + Object.keys(HR_DEPT).map((k) => '<option value="' + k + '" ' + (u.dept === k ? "selected" : "") + '>' + HR_DEPT[k] + '</option>').join("") + '</select>';
    const stCls = u.status === "active" ? "lv-approved" : u.status === "pending" ? "lv-pending" : "lv-rejected";
    const stTxt = u.status === "active" ? "ใช้งานได้" : u.status === "pending" ? "รออนุมัติ" : u.status === "disabled" ? "ถูกระงับ" : u.status;
    return '<tr' + (_tag && u.org ? ' style="border-left:4px solid ' + orgColor(u.org) + '"' : '') + '>' +
      '<td>' + (_tag && u.org ? orgBadge(u.org) + ' ' : '') + esc(u.name || "-") + '<br><span style="font-size:11px;color:var(--muted)">' + esc(u.email) + '</span></td>' +
      '<td><span class="leave-pill ' + stCls + '">' + stTxt + '</span></td>' +
      '<td><select class="select" id="urole-' + i + '">' + roleOpts + '</select></td>' +
      '<td>' + deptCell + '</td>' +
      '<td style="white-space:nowrap"><button class="btn btn-primary" onclick="saveUser(' + i + ',&#39;active&#39;)">' + (u.status === "pending" ? "อนุมัติ" : "บันทึก") + '</button> ' +
      '<button class="btn btn-danger" onclick="saveUser(' + i + ',&#39;disabled&#39;)">ระงับ</button>' +
      (State.isSuper ? ' <button class="btn btn-danger" onclick="delUser(' + i + ')" title="ลบบัญชีนี้ถาวร"><i class="fa-solid fa-user-xmark"></i> ลบ</button>' : '') +
      '</td></tr>';
  }).join("");
  { const _t=document.getElementById("users-table"); if(_t) _t.classList.add("sortable"); } $("#users-table").innerHTML =
    '<thead><tr><th>ผู้ใช้</th><th>สถานะ</th><th>บทบาท</th><th>แผนก</th><th></th></tr></thead>' +
    '<tbody>' + (rows || '<tr><td colspan="6" class="empty">ยังไม่มีผู้ใช้</td></tr>') + '</tbody>';
}
window.delUser = async function (i) {
  if (!State.isSuper) return toast("เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่ลบบัญชีได้", "warn");
  const u = State.users[i]; if (!u) return;
  if (!confirm("ลบบัญชี “" + (u.name || u.email) + "” (" + u.email + ") ถาวร ?\nผู้ใช้จะเข้าระบบไม่ได้อีก และแจ้งเตือนของบัญชีนี้จะถูกลบ")) return;
  try {
    await api("/api/users", "DELETE", { email: u.email });
    toast("ลบบัญชีแล้ว", "ok");
    State.users = await api("/api/users"); renderUsers();
  } catch (err) { toast(err.message, "err"); }
};
window.saveUser = async function (i, status) {
  const u = State.users[i]; if (!u) return;
  const role = document.getElementById("urole-" + i).value;
  const dept = document.getElementById("udept-" + i).value;
  try {
    await api("/api/users", "PUT", { email: u.email, role, dept, status });
    toast(status === "active" ? "บันทึกสิทธิ์แล้ว" : "ระงับผู้ใช้แล้ว");
    State.users = await api("/api/users"); renderUsers();
  } catch (err) { toast(err.message, "err"); }
};

// รายละเอียดการใช้งาน AI ของแต่ละองค์กร (กดจากตารางเปรียบเทียบ)
// เจาะลึกตัวชี้วัดของแต่ละองค์กร (กดจากตัวเลขในตารางเปรียบเทียบ) — ใช้ข้อมูลทุกองค์กรที่ super admin โหลดไว้
window.showOrgMetric = function (code, metric) {
  if (metric === "content" || metric === "vp") return showOrgAIUsage(code);
  const r = (window._cmpRows || []).find((x) => x.org === code);
  const name = r ? r.name : orgLabel(code);
  const byOrg = (arr) => _arr(arr).filter((x) => x.org === code);
  const emps = byOrg(State.employees);
  const att = byOrg(State.attendance);
  const docs = byOrg(State.documents).filter((d) => d.module === "finance");
  const tasks = byOrg(State.tasks);
  const paidOk = (d) => ["paid", "approved", "done"].includes(d.status);
  const money = (n) => fmt(Math.round(Number(n) || 0)) + " ฿";
  const tbl = (heads, rows) => rows.length
    ? '<div class="table-wrap"><table class="data-table sortable"><thead><tr>' + heads.map((h) => '<th' + (h.a ? ' style="text-align:' + h.a + '"' : '') + '>' + esc(h.t) + '</th>').join("") + '</tr></thead><tbody>' +
      rows.map((row) => '<tr>' + row.map((c, i) => '<td' + (heads[i] && heads[i].a ? ' style="text-align:' + heads[i].a + '"' : '') + '><div class="tcell" style="max-width:320px">' + c + '</div></td>').join("") + '</tr>').join("") + '</tbody></table></div>'
    : '<div class="empty">ไม่มีข้อมูล</div>';
  let title = "", html = "";

  if (metric === "overview" || metric === "headcount") {
    title = "พนักงาน — " + name;
    const g = {}; emps.forEach((e) => { const d = e.dept || "other"; (g[d] = g[d] || []).push(e); });
    html = '<p class="soc-note">พนักงานทั้งหมด ' + emps.length + ' คน</p>' +
      Object.keys(g).map((d) => '<h3 style="margin:10px 0 4px"><span class="org-dot" style="background:' + (DEPT_COLOR[d] || "#94a3b8") + '"></span> ' + esc(HR_DEPT[d] || d) + ' (' + g[d].length + ')</h3>' +
        tbl([{t:"ชื่อ"},{t:"ตำแหน่ง"},{t:"ประเภท"}], g[d].map((e) => [esc(e.name), esc(e.position || "-"), esc(EMP_TYPE[e.employment_type] || e.employment_type || "-")]))).join("");
  } else if (metric === "present") {
    title = "การเช็คอิน — " + name;
    const per = {}; att.forEach((a) => { if (!a.check_in) return; const k = a.emp_id; per[k] = per[k] || { name: a.emp_name, n: 0, late: 0 }; per[k].n++; if (a.check_in > "09:00") per[k].late++; });
    const rows = Object.values(per).sort((a, b) => b.n - a.n).map((x) => [esc(x.name || "-"), x.n + " ครั้ง", x.late ? '<b style="color:#dc2626">' + x.late + '</b>' : "0"]);
    html = '<p class="soc-note">คนที่เช็คอินแล้ว ' + Object.keys(per).length + ' คน · รวม ' + att.filter((a) => a.check_in).length + ' ครั้ง</p>' +
      tbl([{t:"พนักงาน"},{t:"เช็คอิน",a:"center"},{t:"มาสาย",a:"center"}], rows);
  } else if (metric === "punctual") {
    title = "การเข้างาน (ตรงเวลา) — " + name;
    const rows = att.slice().sort((a, b) => String(b.work_date).localeCompare(String(a.work_date))).slice(0, 300).map((a) => [
      esc(a.work_date), esc(a.emp_name || "-"), esc(a.check_in || "-") + " - " + esc(a.check_out || "-"),
      (a.check_in && a.check_in > "09:00") ? '<b style="color:#dc2626">สาย</b>' : '<span style="color:#16a34a">ตรงเวลา</span>']);
    html = '<p class="soc-note">อัตราตรงเวลา ' + (r ? r.punctual : "-") + '% · มาสาย ' + att.filter((a) => a.check_in && a.check_in > "09:00").length + ' ครั้ง จาก ' + att.length + '</p>' +
      tbl([{t:"วันที่"},{t:"พนักงาน"},{t:"เข้า-ออก"},{t:"สถานะ",a:"center"}], rows);
  } else if (metric === "income" || metric === "expense" || metric === "net") {
    const INC = INCOME_TYPES, EXP = EXPENSE_TYPES;
    const inc = docs.filter((d) => INC.includes(d.doc_type) && paidOk(d));
    const exp = docs.filter((d) => EXP.includes(d.doc_type) && paidOk(d));
    const row = (d) => [esc(d.doc_no || "-"), esc((DOC_TYPES[d.doc_type] && DOC_TYPES[d.doc_type].label) || d.doc_type), esc(d.doc_date || "-"), esc(d.title || d.party || "-"), money(d.amount)];
    const H = [{t:"เลขที่"},{t:"ประเภท"},{t:"วันที่"},{t:"รายการ"},{t:"จำนวน",a:"right"}];
    if (metric === "income") { title = "รายรับ — " + name; html = '<p class="soc-note">รายรับรวม ' + money(r && r.income) + ' (' + inc.length + ' รายการ)</p>' + tbl(H, inc.map(row)); }
    else if (metric === "expense") { title = "รายจ่าย — " + name; html = '<p class="soc-note">รายจ่ายรวม ' + money(r && r.expense) + ' (' + exp.length + ' รายการ)</p>' + tbl(H, exp.map(row)); }
    else { title = "กำไรสุทธิ (ไม่รวมงบลงทุน) — " + name;
      html = '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px">' +
        '<div class="stat" style="flex:1;min-width:130px"><div class="stat-ic green"><i class="fa-solid fa-arrow-down"></i></div><div class="stat-info"><b>' + money(r && r.income) + '</b><span>รายรับ</span></div></div>' +
        '<div class="stat" style="flex:1;min-width:130px"><div class="stat-ic amber"><i class="fa-solid fa-arrow-up"></i></div><div class="stat-info"><b>' + money(r && r.expense) + '</b><span>รายจ่าย</span></div></div>' +
        '<div class="stat" style="flex:1;min-width:130px"><div class="stat-ic blue"><i class="fa-solid fa-scale-balanced"></i></div><div class="stat-info"><b>' + money(r && r.net) + '</b><span>สุทธิ</span></div></div></div>' +
        '<h3 style="margin:8px 0 4px">รายรับ (' + inc.length + ')</h3>' + tbl(H, inc.map(row)) +
        '<h3 style="margin:8px 0 4px">รายจ่าย (' + exp.length + ')</h3>' + tbl(H, exp.map(row)); }
  } else if (metric === "tasks") {
    title = "งาน — " + name;
    const done = tasks.filter((t) => t.status === "done");
    const stL = (k) => { const c = STATUS_COL.find((x) => x.key === k); return c ? c.label : k; };
    html = '<p class="soc-note">งานทั้งหมด ' + tasks.length + ' · เสร็จ ' + done.length + '</p>' +
      tbl([{t:"งาน"},{t:"แผนก"},{t:"ผู้รับผิดชอบ"},{t:"สถานะ"},{t:"เวลาเสร็จ"}],
        tasks.slice().sort((a, b) => (a.status === "done" ? -1 : 1)).slice(0, 400).map((t) => [
          '<b>' + esc(t.title) + '</b>', esc(DEPT_LABEL[t.dept] || t.dept || "-"), esc(t.assignee || "-"),
          esc(stL(t.status)), esc(taskTime(t.done_at) || "-")]));
  } else { return; }
  openInfoModal(title, html);
};

window.showOrgAIUsage = function (code) {
  const r = (window._cmpRows || []).find((x) => x.org === code);
  if (!r) return;
  const items = _arr(r.aiItems);
  const RATE = 2;
  const bt = r.aiByType || { content: items.length, receipt: 0, insight: 0 };
  const KIND = { content: "วิเคราะห์คอนเทนต์", receipt: "อ่านใบเสร็จ", insight: "อ่านภาพ Insights" };
  const KIND_IC = { content: "fa-wand-magic-sparkles", receipt: "fa-receipt", insight: "fa-chart-column" };
  const PL = { fb: "Facebook", ig: "Instagram", tt: "TikTok", yt: "YouTube", other: "อื่น ๆ" };

  // สรุปแยกชนิดงาน
  const typeChips = ["content", "receipt", "insight"].filter((k) => (bt[k] || 0) > 0).map((k) =>
    '<span class="ai-typechip"><i class="fa-solid ' + KIND_IC[k] + '"></i> ' + KIND[k] + ': <b>' + (bt[k] || 0) + '</b></span>').join("");

  const rowsH = items.map((it, i) =>
    '<tr><td style="text-align:center">' + (i + 1) + '</td>' +
    '<td><span class="ai-kind ai-kind-' + (it.kind || "content") + '"><i class="fa-solid ' + (KIND_IC[it.kind] || "fa-wand-magic-sparkles") + '"></i> ' + esc(KIND[it.kind] || it.kind || "-") + '</span></td>' +
    '<td>' + (it.kind === "content" ? esc(PL[it.platform] || it.platform || "-") : "-") + '</td>' +
    '<td style="font-size:11px"><div class="tcell" style="max-width:300px" title="' + esc(it.url || it.content_type || "") + '">' + esc(it.url || it.content_type || "-") + '</div></td>' +
    '<td style="text-align:center">' + (it.score === null || it.score === undefined ? "-" : it.score) + '</td>' +
    '<td style="text-align:center">' + (it.vp === null || it.vp === undefined ? "-" : Math.round(it.vp) + "%") + '</td>' +
    '<td style="font-size:11px">' + esc((it.at || "").replace("T", " ").slice(0, 16)) + '</td>' +
    '<td style="font-size:11px">' + esc(it.by || "-") + '</td></tr>').join("")
    || '<tr><td colspan="8" class="empty">ยังไม่มีการใช้งาน AI</td></tr>';

  const html =
    '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">' +
      '<div class="stat" style="flex:1;min-width:150px"><div class="stat-ic blue"><i class="fa-solid fa-wand-magic-sparkles"></i></div><div class="stat-info"><b style="font-size:22px">' + (r.aiUses || 0) + '</b><span>ครั้งที่ใช้ AI (ทุกชนิด)</span></div></div>' +
      '<div class="stat" style="flex:1;min-width:150px"><div class="stat-ic amber"><i class="fa-solid fa-coins"></i></div><div class="stat-info"><b style="font-size:22px">' + fmt((r.aiUses || 0) * RATE) + ' ฿</b><span>ค่าใช้จ่าย (ประเมิน ' + RATE + ' บาท/ครั้ง)</span></div></div>' +
    '</div>' +
    (typeChips ? '<div class="ai-typebar">' + typeChips + '</div>' : "") +
    ((r.aiUses || 0) > items.length ? '<div class="soc-note">แสดงรายการล่าสุด ' + items.length + ' จากทั้งหมด ' + r.aiUses + ' ครั้ง</div>' : "") +
    '<div class="table-wrap"><table class="data-table sortable"><thead><tr><th style="text-align:center">#</th><th>งาน AI</th><th>แพลตฟอร์ม</th><th>รายละเอียด / URL</th><th style="text-align:center">คะแนน</th><th style="text-align:center">VP</th><th>เวลา</th><th>ผู้ใช้</th></tr></thead><tbody>' + rowsH + '</tbody></table></div>';
  openInfoModal('การใช้งาน AI — ' + esc(r.name), html);
};

// ================= เปรียบเทียบพัฒนาการระหว่างองค์กร (super admin) =================
async function renderOrgCompare(force) {
  const box = document.getElementById("compare-panel"); if (!box) return;
  if (!State.isSuper) { box.innerHTML = '<div class="empty">เฉพาะผู้ดูแลระบบสูงสุดเท่านั้น</div>'; return; }
  if (!State.orgCompare || force) {
    box.innerHTML = '<div class="card"><div class="spinner"></div><div class="empty">กำลังรวบรวมข้อมูลทุกองค์กร...</div></div>';
    try { State.orgCompare = await api("/api/org-compare"); }
    catch (e) { box.innerHTML = '<div class="card"><div class="empty" style="color:var(--red)">โหลดข้อมูลไม่สำเร็จ: ' + esc(e.message) + '</div></div>'; return; }
  }
  const rows = _arr(State.orgCompare);
  window._cmpRows = rows;
  if (!rows.length) { box.innerHTML = '<div class="card"><div class="empty">ยังไม่มีข้อมูลองค์กร</div></div>'; return; }

  const oc = (r) => orgColor(r.org);
  const maxOf = (k) => Math.max(1, ...rows.map((r) => Math.abs(Number(r[k]) || 0)));

  // แผงการ์ดสรุปแต่ละองค์กร
  const cards = rows.map((r) =>
    '<div class="cmp-card" style="--oc:' + oc(r) + '">' +
      '<div class="cmp-name"><span class="org-dot" style="background:' + oc(r) + '"></span>' + esc(r.name) + '</div>' +
      '<div class="cmp-net" style="color:' + (r.net >= 0 ? "#16a34a" : "#dc2626") + '">' + (r.net >= 0 ? "+" : "") + fmt(Math.round(r.net)) + ' ฿</div>' +
      '<div class="cmp-sub">สุทธิ (ไม่รวมงบลงทุน) · พนักงาน ' + r.headcount + ' คน</div>' +
      '<div class="cmp-mini">' +
        '<span><b style="color:#16a34a">' + fmt(Math.round(r.income)) + '</b> รับ</span>' +
        '<span><b style="color:#d97706">' + fmt(Math.round(r.expense)) + '</b> จ่าย</span>' +
      '</div>' +
    '</div>').join("");

  // ---- ตัวชี้วัดทั้งหมด (เลือกดูเองได้) ----
  const METRICS_C = [
    { k: "net", t: "กำไรสุทธิ (ไม่รวมงบลงทุน)", ic: "fa-scale-balanced", u: " ฿", money: true },
    { k: "income", t: "รายรับ", ic: "fa-arrow-down", u: " ฿", money: true },
    { k: "expense", t: "รายจ่าย", ic: "fa-arrow-up", u: " ฿", money: true },
    { k: "headcount", t: "จำนวนพนักงาน", ic: "fa-users", u: " คน" },
    { k: "present", t: "จำนวนคนเช็คอิน", ic: "fa-user-check", u: " คน" },
    { k: "punctual", t: "อัตราตรงเวลา", ic: "fa-clock", u: "%" },
    { k: "tasksDone", t: "งานที่เสร็จ", ic: "fa-circle-check", u: " งาน" },
    { k: "tasksTotal", t: "งานทั้งหมด", ic: "fa-list-check", u: " งาน" },
    { k: "contentCount", t: "คอนเทนต์ที่วิเคราะห์", ic: "fa-file-video", u: " ชิ้น" },
    { k: "aiUses", t: "การใช้งาน AI (ครั้ง)", ic: "fa-wand-magic-sparkles", u: " ครั้ง" },
    { k: "aiCost", t: "ค่าใช้จ่าย AI (ประมาณ ฿)", ic: "fa-coins", u: " ฿", money: true },
    { k: "vpAvg", t: "VP Score เฉลี่ย", ic: "fa-clapperboard", u: "%" },
  ];
  if (!State.cmpSel) State.cmpSel = ["net", "income", "tasksDone", "vpAvg"];
  const sel = State.cmpSel;

  const chips = '<div class="cmp-picker"><span class="cmp-picker-h"><i class="fa-solid fa-sliders"></i> เลือกตัวชี้วัดที่จะเปรียบเทียบ:</span>' +
    METRICS_C.map((m) => {
      const on = sel.indexOf(m.k) >= 0;
      return '<button type="button" class="cmp-chip' + (on ? " on" : "") + '" onclick="toggleCmpMetric(\'' + m.k + '\')">' +
        '<i class="fa-solid ' + (on ? "fa-check" : "fa-plus") + '"></i> ' + esc(m.t) + '</button>';
    }).join("") + '</div>';

  // แถบเปรียบเทียบตามตัวชี้วัดที่เลือก
  const metricBar = (m) => {
    const mx = Math.max(1, ...rows.map((r) => Math.abs(Number(r[m.k]) || 0)));
    const bars = rows.slice().sort((a, b) => (Number(b[m.k]) || 0) - (Number(a[m.k]) || 0)).map((r) => {
      const raw = r[m.k];
      const v = Number(raw) || 0;
      const disp = (raw === null || raw === undefined) ? "-" : (m.money ? fmt(Math.round(v)) : fmt(v)) + m.u;
      return '<div class="cmp-row"><div class="cmp-rlab">' + esc(r.name) + '</div>' +
        '<div class="cmp-track"><div class="cmp-fill" style="width:' + Math.round(Math.abs(v) / mx * 100) + '%;background:' + oc(r) + '"></div></div>' +
        '<div class="cmp-val">' + disp + '</div></div>';
    }).join("");
    return '<div class="card"><h3><i class="fa-solid ' + m.ic + '"></i> ' + esc(m.t) + '</h3>' + bars + '</div>';
  };
  const selMetrics = METRICS_C.filter((m) => sel.indexOf(m.k) >= 0);
  const barsGrid = selMetrics.length
    ? '<div class="cmp-grid">' + selMetrics.map(metricBar).join("") + '</div>'
    : '<div class="card"><div class="empty">เลือกตัวชี้วัดอย่างน้อย 1 อย่างด้านบน</div></div>';

  // ตารางรวม
  const th = (t, a) => '<th' + (a ? ' style="text-align:' + a + '"' : '') + '>' + t + '</th>';
  const table =
    '<div class="card"><h3><i class="fa-solid fa-table"></i> ตารางเปรียบเทียบทุกตัวชี้วัด</h3><div class="table-wrap">' +
    '<table class="data-table"><thead><tr>' + th("องค์กร") + th("พนักงาน", "center") + th("เช็คอิน", "center") + th("ตรงเวลา%", "center") +
      th("รายรับ", "right") + th("รายจ่าย", "right") + th("สุทธิ", "right") + th("งานเสร็จ", "center") + th("คอนเทนต์", "center") + th("AI (ครั้ง)", "center") + th("ค่า AI ฿", "right") + th("VP เฉลี่ย", "center") + '</tr></thead><tbody>' +
    rows.map((r) =>
      (function () {
        const L = (metric, inner) => '<a class="cmp-link" onclick="showOrgMetric(\'' + esc(r.org) + '\',\'' + metric + '\')">' + inner + '</a>';
        return '<tr style="border-left:4px solid ' + oc(r) + '"><td><b>' + L("overview", esc(r.name)) + '</b></td>' +
        '<td style="text-align:center">' + L("headcount", r.headcount) + '</td>' +
        '<td style="text-align:center">' + L("present", r.present) + '</td>' +
        '<td style="text-align:center">' + L("punctual", r.punctual + "%") + '</td>' +
        '<td style="text-align:right;color:#16a34a">' + L("income", fmt(Math.round(r.income))) + '</td>' +
        '<td style="text-align:right;color:#d97706">' + L("expense", fmt(Math.round(r.expense))) + '</td>' +
        '<td style="text-align:right;color:' + (r.net >= 0 ? "#16a34a" : "#dc2626") + '"><b>' + L("net", fmt(Math.round(r.net))) + '</b></td>' +
        '<td style="text-align:center">' + L("tasks", r.tasksDone + "/" + r.tasksTotal) + '</td>' +
        '<td style="text-align:center">' + L("content", r.contentCount) + '</td>' +
        '<td style="text-align:center"><a class="cmp-ailink" onclick="showOrgAIUsage(\'' + esc(r.org) + '\')">' + (r.aiUses || 0) + '</a></td>' +
        '<td style="text-align:right"><a class="cmp-ailink" onclick="showOrgAIUsage(\'' + esc(r.org) + '\')">' + fmt(r.aiCost || 0) + '</a></td>' +
        '<td style="text-align:center">' + L("vp", (r.vpAvg === null ? "-" : r.vpAvg + "%")) + '</td></tr>';
      })()).join("") +
    '</tbody></table></div></div>';

  box.innerHTML =
    '<p class="soc-note">ภาพรวมเปรียบเทียบทุกองค์กร (เฉพาะผู้ดูแลระบบ) — จัดอันดับตามกำไรสุทธิ · <b>การใช้งาน AI</b> = จำนวนครั้งที่วิเคราะห์คอนเทนต์ · <b>ค่า AI</b> ประเมินที่ 2 บาท/ครั้ง · แตะที่ตัวเลขในตารางเพื่อดูว่าองค์กรใช้ AI ทำอะไรบ้าง</p>' +
    '<div class="cmp-cards">' + cards + '</div>' +
    chips +
    barsGrid +
    table;
}
window.toggleCmpMetric = function (k) {
  if (!State.cmpSel) State.cmpSel = [];
  const i = State.cmpSel.indexOf(k);
  if (i >= 0) State.cmpSel.splice(i, 1); else State.cmpSel.push(k);
  renderOrgCompare();
};

// ================= ถังขยะ (soft-delete) — ดู/กู้คืน/ลบถาวร =================
const TRASH_LABEL = {
  content_analysis: "วิเคราะห์ AI", tasks: "งาน", attendance: "ลงเวลา",
  documents: "เอกสาร/การเงิน", employees: "พนักงาน", leave_requests: "การลา",
  equipment: "อุปกรณ์", bookings: "การจอง", campaigns: "แคมเปญ",
  social_posts: "โพสต์", maintenance: "ซ่อมบำรุง",
};
async function renderTrash(force) {
  const box = document.getElementById("trash-panel"); if (!box) return;
  box.innerHTML = '<div class="card"><div class="spinner"></div><div class="empty">กำลังโหลดถังขยะ...</div></div>';
  let rows;
  try { rows = await api("/api/trash"); }
  catch (e) { box.innerHTML = '<div class="card"><div class="empty" style="color:var(--red)">โหลดไม่สำเร็จ: ' + esc(e.message) + '</div></div>'; return; }
  rows = _arr(rows);
  if (!rows.length) { box.innerHTML = '<div class="card"><div class="empty"><i class="fa-solid fa-trash-can"></i> ถังขยะว่าง — ไม่มีรายการที่ถูกลบ</div></div>'; return; }
  const rowsH = rows.map((r) =>
    '<tr><td>' + esc(TRASH_LABEL[r.src_table] || r.src_table) + '</td>' +
    '<td><div class="tcell" style="max-width:280px" title="' + esc(r.label || "") + '">' + esc(r.label || "-") + '</div></td>' +
    (State.isSuper ? '<td>' + esc(orgLabel(r.org) || "-") + '</td>' : '') +
    '<td style="font-size:12px">' + esc(r.deleted_by || "-") + '</td>' +
    '<td style="font-size:12px">' + esc(String(r.deleted_at || "").replace("T", " ").slice(0, 16)) + '</td>' +
    '<td style="text-align:right;white-space:nowrap">' +
      '<button class="btn btn-primary" onclick="trashRestore(' + r.id + ')"><i class="fa-solid fa-rotate-left"></i> กู้คืน</button> ' +
      '<button class="btn btn-ghost" onclick="trashPurge(' + r.id + ')"><i class="fa-solid fa-xmark"></i> ลบถาวร</button>' +
    '</td></tr>').join("");
  box.innerHTML =
    '<div class="card"><p class="soc-note">ข้อมูลที่ถูกลบจะถูกเก็บไว้ที่นี่ กด "กู้คืน" เพื่อนำกลับ หรือ "ลบถาวร" เพื่อล้างทิ้ง — พบ ' + rows.length + ' รายการ</p>' +
    '<div class="table-wrap"><table class="data-table sortable"><thead><tr><th>ประเภท</th><th>รายละเอียด</th>' +
    (State.isSuper ? '<th>องค์กร</th>' : '') + '<th>ลบโดย</th><th>เมื่อ</th><th style="text-align:right">จัดการ</th></tr></thead><tbody>' +
    rowsH + '</tbody></table></div></div>';
}
window.trashRestore = async function (id) {
  try { await api("/api/trash", "POST", { id }); toast("กู้คืนข้อมูลสำเร็จ", "ok"); try { await loadAllData(); } catch (e) {} renderTrash(true); }
  catch (e) { toast("กู้คืนไม่สำเร็จ: " + e.message, "err"); }
};
window.trashPurge = async function (id) {
  if (!confirm("ลบถาวรรายการนี้? จะกู้คืนไม่ได้อีก")) return;
  try { await api("/api/trash", "DELETE", { id }); toast("ลบถาวรแล้ว", "ok"); renderTrash(true); }
  catch (e) { toast("ลบไม่สำเร็จ: " + e.message, "err"); }
};

// ================= สิทธิ์ตามบทบาท (RBAC) =================
// สิทธิ์การเข้าถึงเมนูตามบทบาท+แผนก
function allowedViews() {
  const u = State.user || {};
  if (State.isSuper) return ["dashboard", "kanban", "equipment", "analytics", "hr", "ai", "finance", "marketing", "orgs", "compare", "trash"];
  if (isFreelanceOrg()) return ["dashboard", "kanban", "equipment", "analytics", "hr", "ai", "finance"];  // Freelance: เห็นทุกเมนูหลัก
  if (u.role === "executive" || u.role === "org_admin") return ["dashboard", "kanban", "equipment", "analytics", "hr", "ai", "finance", "marketing", "trash"];
  if (u.role === "head") {
    if (u.dept === "finance") return ["dashboard", "kanban", "hr", "finance"]; // หัวหน้าฝ่ายการเงิน (hr = ลงเวลา)
    if (u.dept === "marketing") return ["dashboard", "kanban", "marketing", "analytics", "ai", "hr", "finance"]; // หัวหน้าฝ่ายการตลาด (hr = ลงเวลา)
    return ["dashboard", "kanban", "equipment", "analytics", "hr", "ai", "finance"]; // หัวหน้าฝ่ายปฏิบัติการอื่น
  }
  if (u.dept === "marketing") return ["dashboard", "kanban", "equipment", "hr", "finance", "marketing", "analytics", "ai"]; // ทีมงานการตลาด
  return ["dashboard", "kanban", "equipment", "hr", "finance"]; // ทีมงาน (การเงิน = เฉพาะแท็บถ่ายใบเสร็จ)
}
function applyRolePermissions() {
  const allow = allowedViews();
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.style.display = allow.includes(n.dataset.view) ? "" : "none";
  });
  const mgr = canDelete();
  const addTask = $("#btn-add-task"); if (addTask) addTask.style.display = (mgr || isFreelanceOrg()) ? "" : "none";
  const addEq = $("#btn-add-equipment"); if (addEq) addEq.style.display = mgr ? "" : "none";
  const eqRep = $("#btn-equip-report"); if (eqRep) eqRep.style.display = mgr ? "" : "none";
  const sw = document.getElementById("btn-switch-org"); if (sw) sw.classList.add("hidden"); // ย้ายไปเป็น dropdown ในแถบเมนู
  renderOrgSwitch();
  updateFinanceLabel();
}

// ชื่อเมนู/หัวข้อการเงิน เปลี่ยนตามองค์กร:
//   Freelance (b) → "เอกสารFreelance" (เอกสารฟรีแลนซ์)  |  องค์กรอื่น/รวม → "การเงิน" (เต็ม แยกจากฟรีแลนซ์)
function updateFinanceLabel() {
  const free = isFreelanceOrg();
  const navSpan = document.querySelector('.nav-item[data-view="finance"] span');
  if (navSpan) navSpan.textContent = free ? "เอกสารFreelance" : "การเงิน";
  const navIcon = document.querySelector('.nav-item[data-view="finance"] i');
  if (navIcon) navIcon.className = free ? "fa-solid fa-folder-open" : "fa-solid fa-file-invoice-dollar";
  const head = document.querySelector('#view-finance .view-head h2');
  if (head) head.innerHTML = free
    ? '<i class="fa-solid fa-folder-open"></i> เอกสาร Freelance'
    : '<i class="fa-solid fa-file-invoice-dollar"></i> การเงิน (Finance)';
}

// dropdown สลับองค์กรในแถบเมนู (เฉพาะ super admin)
function renderOrgSwitch() {
  const box = document.getElementById("side-orgswitch");
  if (!box) return;
  if (!State.isSuper) { box.style.display = "none"; box.innerHTML = ""; return; }
  const orgs = window._cfgOrgs || [];
  const opts = ['<option value="__base__"' + (!State.org ? " selected" : "") + '>ทุกองค์กร (ผู้ดูแล)</option>']
    .concat(orgs.map((o) => '<option value="' + esc(o.code) + '"' + (State.org === o.code ? " selected" : "") + '>' + esc(o.name || o.code) + '</option>'));
  box.style.display = "";
  box.innerHTML =
    '<label class="side-org-label"><i class="fa-solid fa-building-user"></i> องค์กรที่กำลังดู</label>' +
    '<select class="select" id="side-org-select" onchange="pickOrg(this.value === \'__base__\' ? \'\' : this.value)">' + opts.join("") + '</select>';
}

// แดชบอร์ดสำหรับทีมงาน (staff) — เห็นเฉพาะสถานะของตัวเอง
function renderStaffDashboard() {
  { const b = document.getElementById("btn-print-report"); if (b) b.classList.remove("hidden"); }
  const u = State.user || {};
  const myEmp = State.employees.find((e) =>
    (e.user_email || "").toLowerCase() === (u.email || "").toLowerCase() ||
    (e.email || "").toLowerCase() === (u.email || "").toLowerCase());
  const myName = myEmp ? myEmp.name : u.name;
  const myTasks = State.tasks.filter((t) => t.assignee === myName);
  const myDone = myTasks.filter((t) => t.status === "done").length;
  const bkkToday = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const myAtt = myEmp ? State.attendance.find((a) => a.emp_id === myEmp.id && a.work_date === bkkToday) : null;
  const attTxt = myAtt ? (myAtt.check_out ? ("เข้า " + myAtt.check_in + " · ออก " + myAtt.check_out) : ("เข้า " + myAtt.check_in + " น.")) : "ยังไม่เช็คอิน";
  const myLeavePending = State.leave.filter((l) => l.status === "pending").length;

  const stats = [
    { ic: "blue", icon: "fa-list-check", n: myTasks.length, label: "งานของฉัน", big: true },
    { ic: "green", icon: "fa-circle-check", n: myDone, label: "งานเสร็จของฉัน", big: true },
    { ic: "violet", icon: "fa-clock", n: attTxt, label: "ลงเวลาวันนี้", big: false },
    { ic: "amber", icon: "fa-plane-departure", n: myLeavePending, label: "คำขอลาของฉัน (รออนุมัติ)", big: true },
  ];
  $("#stat-grid").innerHTML = stats.map((s) =>
    '<div class="stat"><div class="stat-ic ' + s.ic + '"><i class="fa-solid ' + s.icon + '"></i></div>' +
    '<div class="stat-info"><b style="font-size:' + (s.big ? "23px" : "14px") + '">' + s.n + '</b><span>' + s.label + '</span></div></div>').join("");

  const taskRows = myTasks.map((t) =>
    '<tr><td>' + esc(t.title) + '</td><td>' + ((STATUS_COL.find((c) => c.key === t.status) || {}).label || t.status) + '</td><td>' + esc(t.due_date || "-") + '</td></tr>').join("");
  document.querySelector("#view-dashboard .chart-grid").innerHTML =
    '<div class="card"><h3>งานของฉัน</h3>' +
    (myTasks.length ? '<div class="table-wrap"><table class="data-table"><thead><tr><th>งาน</th><th>สถานะ</th><th>กำหนดส่ง</th></tr></thead><tbody>' + taskRows + '</tbody></table></div>'
      : '<div class="empty">ยังไม่มีงานที่มอบหมายให้คุณ</div>') + '</div>' +
    '<div class="card"><h3>ข้อมูลของฉัน</h3>' +
    '<div class="kv"><span>ชื่อ</span><b>' + esc(u.name || "") + '</b></div>' +
    '<div class="kv"><span>บทบาท</span><b>' + (ROLE_LABEL[u.role] || u.role) + '</b></div>' +
    '<div class="kv"><span>แผนก</span><b>' + (DEPT_LABEL[u.dept] || u.dept || "-") + '</b></div>' +
    (myEmp ? '<div class="kv"><span>ตำแหน่ง</span><b>' + esc(myEmp.position || "-") + '</b></div>'
      : '<div style="margin-top:10px;font-size:12.5px;color:var(--amber)"><i class="fa-solid fa-circle-info"></i> บัญชียังไม่ผูกกับข้อมูลพนักงาน — ติดต่อ HR เพื่อกำหนดข้อมูลและสิทธิ์</div>') +
    '</div>';
}

// ================= วิเคราะห์ HR 10 ตัวชี้วัด (Radar) =================
const METRICS = [
  { key: "productivity", label: "ผลิตภาพ", full: "Productivity Score" },
  { key: "kpi", label: "KPI", full: "KPI Achievement %" },
  { key: "attendance", label: "เข้างาน", full: "Attendance Score" },
  { key: "teamwork", label: "ทีมเวิร์ก", full: "Teamwork Score" },
  { key: "learning", label: "เรียนรู้", full: "Learning Score" },
  { key: "engagement", label: "ผูกพัน", full: "Engagement Score" },
  { key: "leadership", label: "ผู้นำ", full: "Leadership Score" },
  { key: "discipline", label: "วินัย", full: "Discipline Score" },
  { key: "promotion", label: "พร้อมเลื่อน", full: "Promotion Readiness" },
  { key: "turnover", label: "เสี่ยงลาออก", full: "Turnover Risk" },
];
const _clampM = (x) => Math.max(0, Math.min(100, Math.round(x)));

// คำนวณ 10 ค่าจากข้อมูลการทำงานจริง (งาน/ลงเวลา/ลา/อายุงาน/ตำแหน่ง)
function computeMetrics(e) {
  const myTasks = State.tasks.filter((t) => t.assignee === e.name);
  const assigned = myTasks.length;
  const done = myTasks.filter((t) => t.status === "done").length;
  const myAtt = State.attendance.filter((a) => a.emp_id === e.id);
  const presentDays = new Set(myAtt.map((a) => a.work_date)).size;
  const lateDays = myAtt.filter((a) => a.check_in && a.check_in > "09:00").length;
  const totalHours = myAtt.reduce((s, a) => s + (a.hours || 0), 0);
  const avgHours = presentDays ? totalHours / presentDays : 0;
  const qrOk = myAtt.length ? myAtt.filter((a) => a.qr_ok).length / myAtt.length : 0;
  const locOk = myAtt.length ? myAtt.filter((a) => a.location_ok).length / myAtt.length : 0;
  const myLeave = State.leave.filter((l) => l.emp_id === e.id && l.status !== "rejected");
  const leaveDays = myLeave.reduce((s, l) => s + (l.days || 0), 0);
  const sick = myLeave.filter((l) => l.leave_type === "sick").length;
  const tenureMo = e.start_date ? Math.max(0, (Date.now() - new Date(e.start_date).getTime()) / 2592000000) : 0;
  const isLead = /หัวหน้า|CEO|ผู้บริหาร|lead|director|หัว/i.test(e.position || "");

  const kpi = assigned ? _clampM((done / assigned) * 100) : 60;
  const productivity = _clampM(50 + done * 7 + (avgHours >= 8 ? 15 : avgHours >= 6 ? 6 : 0) - lateDays * 4);
  const attendance = _clampM(55 + Math.min(presentDays, 6) * 8 - lateDays * 9);
  const discipline = _clampM(60 + qrOk * 18 + locOk * 12 - lateDays * 9 - sick * 3);
  const engagement = _clampM(58 + Math.min(presentDays, 6) * 5 + (assigned ? 10 : 0) - leaveDays * 2);
  const teamwork = _clampM(60 + done * 4 + (isLead ? 10 : 0) - sick * 2);
  const learning = _clampM(50 + Math.min(tenureMo, 12) * 2 + done * 3);
  const leadership = _clampM((isLead ? 70 : 45) + Math.min(tenureMo, 18) * 1.5 + done * 2);
  const promotion = _clampM((productivity + kpi + leadership + discipline) / 4 + Math.min(tenureMo, 12) - 6);
  const turnover = _clampM(70 - engagement * 0.45 - attendance * 0.2 + lateDays * 4 + leaveDays * 2);

  return [productivity, kpi, attendance, teamwork, learning, engagement, leadership, discipline, promotion, turnover];
}

function drawMetricsRadar(id, data) {
  const ctx = document.getElementById(id);
  if (!ctx || !window.Chart) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(ctx, {
    type: "radar",
    data: { labels: METRICS.map((m) => m.label), datasets: [{ data, backgroundColor: "rgba(124,58,237,.16)", borderColor: "#7c3aed", borderWidth: 2, pointBackgroundColor: "#7c3aed", pointRadius: 1.5 }] },
    options: {
      responsive: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => METRICS[it[0].dataIndex].full + " (" + it[0].formattedValue + ")" } } },
      scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 25 }, pointLabels: { font: { size: 8.5 } }, grid: { color: "#e3e9f2" }, angleLines: { color: "#e3e9f2" } } },
    },
  });
}

// ================= เอกสาร การเงิน/การตลาด =================
const DOC_TYPES = {
  quotation: { label: "ใบเสนอราคา", prefix: "QT", money: true },
  invoice: { label: "ใบแจ้งหนี้", prefix: "INV", money: true },
  receipt: { label: "ใบเสร็จรับเงิน", prefix: "RC", money: true },
  tax_invoice: { label: "ใบกำกับภาษี", prefix: "TAX", money: true },
  pr: { label: "ใบขออนุมัติซื้อ (PR)", prefix: "PR", money: true },
  po: { label: "ใบสั่งซื้อ (PO)", prefix: "PO", money: true },
  gr: { label: "ใบรับสินค้า", prefix: "GR", money: false },
  payment_voucher: { label: "ใบสำคัญจ่าย", prefix: "PV", money: true },
  expense_claim: { label: "ใบเบิกค่าใช้จ่าย", prefix: "EX", money: true },
  asset: { label: "ทรัพย์สิน / งบลงทุน", prefix: "AST", money: true },
  media_request: { label: "แบบฟอร์มขอทำสื่อ", prefix: "MD", money: false },
  promo_request: { label: "แบบฟอร์มขอโปรโมท", prefix: "PM", money: false },
  event_request: { label: "แบบฟอร์มจัดกิจกรรม", prefix: "EV", money: false },
  campaign_report: { label: "รายงานผลแคมเปญ", prefix: "CR", money: false },
  loan_contract: { label: "สัญญาเงินกู้", prefix: "LN", money: true },
  job_order: { label: "ใบสั่งจ้าง", prefix: "JO", money: true },
  job_confirm: { label: "ใบยืนยันการจ้างงาน", prefix: "JCF", money: false },
  employment_contract: { label: "สัญญาจ้างงาน", prefix: "EMC", money: true },
  job_change: { label: "ใบขอเปลี่ยนแปลงงาน", prefix: "JCH", money: false },
};
const INCOME_TYPES = ["quotation", "invoice", "receipt", "tax_invoice"];
const INCOME_TYPES_FREE = ["invoice", "receipt", "quotation"];  // Freelance: เอาเฉพาะที่จำเป็น
const EXPENSE_TYPES = ["pr", "po", "gr", "payment_voucher", "expense_claim"];
const ASSET_TYPES = ["asset"];
const LOAN_TYPES = ["loan_contract"];
const EMPLOY_TYPES = ["job_order", "job_confirm", "employment_contract", "job_change"];  // เอกสารจ้างงาน (Freelance)
const MKT_TYPES = ["media_request", "promo_request", "event_request", "campaign_report"];
// ช่องกรอกเฉพาะของแบบฟอร์มขอ (นอกเหนือจากชื่อเรื่อง/คู่ค้า/วันที่/สถานะ)
const DOC_FIELDS = {
  media_request: [
    { n: "objective", l: "วัตถุประสงค์", t: "text" },
    { n: "media_type", l: "ประเภทสื่อ (วิดีโอ/ภาพ/บทความ)", t: "text" },
    { n: "target", l: "กลุ่มเป้าหมาย", t: "text" },
    { n: "channels", l: "ช่องทางเผยแพร่", t: "text" },
    { n: "owner", l: "ผู้รับผิดชอบ", t: "text" },
  ],
  promo_request: [
    { n: "campaign", l: "แคมเปญ/โพสต์ที่ต้องการโปรโมท", t: "text" },
    { n: "channels", l: "ช่องทางโฆษณา (FB/TikTok/YouTube)", t: "text" },
    { n: "budget", l: "งบประมาณ (บาท)", t: "number" },
    { n: "period", l: "ระยะเวลาโปรโมท", t: "text" },
    { n: "target", l: "กลุ่มเป้าหมาย", t: "text" },
    { n: "kpi", l: "เป้าหมาย/KPI", t: "text" },
  ],
  event_request: [
    { n: "event_name", l: "ชื่อกิจกรรม", t: "text" },
    { n: "place", l: "สถานที่จัด", t: "text" },
    { n: "attendees", l: "จำนวนผู้เข้าร่วม (คน)", t: "number" },
    { n: "budget", l: "งบประมาณ (บาท)", t: "number" },
    { n: "owner", l: "ผู้รับผิดชอบ", t: "text" },
  ],
  // ===== เอกสารกลุ่มจ้างงาน (Freelance) =====
  job_order: [
    { n: "employer", l: "ผู้ว่าจ้าง", t: "text" },
    { n: "scope", l: "ขอบเขตงานที่จ้าง", t: "text" },
    { n: "deadline", l: "กำหนดส่งงาน", t: "text" },
    { n: "channel", l: "สถานที่/ช่องทางส่งมอบ", t: "text" },
  ],
  job_confirm: [
    { n: "position", l: "ตำแหน่ง/งานที่จ้าง", t: "text" },
    { n: "wage", l: "อัตราค่าจ้าง (บาท)", t: "number" },
    { n: "start_date", l: "วันเริ่มงาน", t: "text" },
    { n: "condition", l: "เงื่อนไขการจ้าง", t: "text" },
  ],
  employment_contract: [
    { n: "position", l: "ตำแหน่ง/หน้าที่", t: "text" },
    { n: "period", l: "ระยะเวลาสัญญา", t: "text" },
    { n: "duty", l: "ขอบเขตหน้าที่ความรับผิดชอบ", t: "text" },
    { n: "pay_term", l: "เงื่อนไขการจ่ายค่าจ้าง", t: "text" },
  ],
  job_change: [
    { n: "current_job", l: "งานเดิม/ข้อตกลงเดิม", t: "text" },
    { n: "change_to", l: "สิ่งที่ขอเปลี่ยนแปลง", t: "text" },
    { n: "reason", l: "เหตุผล", t: "text" },
    { n: "effect", l: "ผลกระทบ (เวลา/ค่าจ้าง)", t: "text" },
  ],
};
function parseMeta(d) {
  try { const m = typeof d.meta === "string" ? JSON.parse(d.meta || "{}") : (d.meta || {}); return m && typeof m === "object" ? m : {}; }
  catch (e) { return {}; }
}
const DOC_STATUS = { draft: "ร่าง", pending: "รออนุมัติ", approved: "อนุมัติ", paid: "ชำระแล้ว", rejected: "ปฏิเสธ", done: "เสร็จสิ้น" };
function docStatusCls(st) { return ["paid", "approved", "done"].includes(st) ? "lv-approved" : st === "rejected" ? "lv-rejected" : "lv-pending"; }

const DOC_ICON = { quotation: "fa-file-invoice", invoice: "fa-file-invoice-dollar", receipt: "fa-receipt", loan_contract: "fa-hand-holding-dollar", expense_claim: "fa-money-bill-transfer", payment_voucher: "fa-money-check-dollar", asset: "fa-building-columns", job_order: "fa-file-signature", job_confirm: "fa-file-circle-check", employment_contract: "fa-file-contract", job_change: "fa-file-pen" };
function createButtons(types) {
  return '<div class="doc-create doc-create-cards">' + types.map((t) => {
    const ic = DOC_ICON[t] || "fa-file-lines";
    const onclick = t === "asset" ? "openAssetModal()"
      : t === "loan_contract" ? "openLoanModal()"
      : "openDocModal('" + DOC_MODULE_OF(t) + "','" + t + "')";
    return '<button class="doc-create-card" onclick="' + onclick + '"><span class="dcc-ic"><i class="fa-solid ' + ic + '"></i></span><span class="dcc-label">' + DOC_TYPES[t].label + '</span><span class="dcc-plus"><i class="fa-solid fa-plus"></i> สร้าง</span></button>';
  }).join("") + '</div>';
}
function DOC_MODULE_OF(t) { return MKT_TYPES.includes(t) ? "marketing" : "finance"; }

function docTableHTML(docs) {
  const rows = docs.map((d) => {
    const money = DOC_TYPES[d.doc_type] && DOC_TYPES[d.doc_type].money;
    return '<tr><td><b>' + esc(d.doc_no) + '</b></td><td>' + (DOC_TYPES[d.doc_type] ? DOC_TYPES[d.doc_type].label : d.doc_type) + '</td>' +
      '<td>' + (showOrgTag() ? orgBadge(d.org) + ' ' : '') + esc(d.title || "-") + '</td><td>' + esc(d.party || "-") + '</td>' +
      '<td style="text-align:right">' + (money ? fmt(d.amount) + " ฿" : "-") + '</td>' +
      '<td>' + esc(d.doc_date || "-") + '</td>' +
      '<td><span class="leave-pill ' + docStatusCls(d.status) + '"' + (d.status === "rejected" && parseMeta(d).reject_reason ? ' title="เหตุผล: ' + esc(parseMeta(d).reject_reason) + '"' : '') + '>' + (DOC_STATUS[d.status] || d.status) + '</span></td>' +
      '<td style="white-space:nowrap">' +
      '<button class="btn btn-ghost" onclick="printDoc(' + d.id + ')" title="พิมพ์เอกสาร"><i class="fa-solid fa-print"></i></button> ' +
      (canApproveDoc(d) ? (
        (d.status !== "approved" && d.status !== "paid" ? '<button class="btn btn-approve" onclick="approveDoc(' + d.id + ')" title="อนุมัติบิลนี้"><i class="fa-solid fa-check"></i></button> ' : '') +
        (d.status !== "rejected" ? '<button class="btn btn-reject" onclick="rejectDoc(' + d.id + ')" title="ยกเลิก/ปฏิเสธ (ใส่เหตุผล)"><i class="fa-solid fa-ban"></i></button> ' : '')
      ) : '') +
      '<button class="btn btn-ghost" onclick="editDoc(' + d.id + ')" title="แก้ไข"><i class="fa-solid fa-pen"></i></button> ' +
      '<button class="btn btn-danger" onclick="delDoc(' + d.id + ')" title="ลบ"><i class="fa-solid fa-trash"></i></button></td></tr>';
  }).join("");
  return '<div class="card" style="margin-top:14px"><div class="table-wrap"><table class="data-table">' +
    '<thead><tr><th>เลขที่</th><th>ประเภท</th><th>เรื่อง</th><th>คู่ค้า/ลูกค้า</th><th style="text-align:right">จำนวนเงิน</th><th>วันที่</th><th>สถานะ</th><th>พิมพ์/จัดการ</th></tr></thead>' +
    '<tbody>' + (rows || '<tr><td colspan="8" class="empty">ยังไม่มีเอกสาร</td></tr>') + '</tbody></table></div></div>';
}

function renderFinance() {
  updateFinanceLabel();
  const finMgr = canManageFinance();
  // ผู้ที่ไม่ใช่ผู้จัดการการเงิน → เห็นเฉพาะแท็บ "ถ่ายใบเสร็จ"
  if (!finMgr) State.finSub = "receipt";
  const FREE = isFreelanceOrg();
  const FREE_TABS = ["income", "employ", "loan"];   // Freelance: รายรับ + จ้างงาน + สัญญาเงินกู้
  if (FREE && !FREE_TABS.includes(State.finSub)) State.finSub = "income";
  document.querySelectorAll("#fin-subtabs .subtab").forEach((b) => {
    const fin = b.dataset.fin;
    const isReceipt = fin === "receipt";
    const isMkt = fin === "mkt_ops" || fin === "mkt_report";
    let show;
    if (FREE) show = FREE_TABS.includes(fin);
    else show = (finMgr || isReceipt || isMkt) && fin !== "loan" && fin !== "employ";  // แท็บจ้างงาน/สัญญาเงินกู้เฉพาะ Freelance
    b.style.display = show ? "" : "none";
    b.onclick = () => { State.finSub = fin; renderFinance(); };
    b.classList.toggle("active", fin === State.finSub);
  });

  const fin = State.documents.filter((d) => d.module === "finance");
  // สถิติการเงิน (เฉพาะผู้จัดการการเงิน)
  if (finMgr) {
    const incomeSum = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
    const expenseSum = fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
    const pendingN = fin.filter((d) => d.status === "pending").length;
    $("#fin-stats").innerHTML = [
      { ic: "green", icon: "fa-arrow-down", n: fmt(incomeSum) + " ฿", label: "รายรับรวม (อนุมัติ/ชำระ)" },
      { ic: "amber", icon: "fa-arrow-up", n: fmt(expenseSum) + " ฿", label: "รายจ่ายรวม" },
      { ic: "blue", icon: "fa-scale-balanced", n: fmt(incomeSum - expenseSum) + " ฿", label: "คงเหลือสุทธิ (ไม่รวมงบลงทุน)" },
      { ic: "violet", icon: "fa-hourglass-half", n: pendingN, label: "เอกสารรออนุมัติ" },
    ].map((x) => '<div class="stat"><div class="stat-ic ' + x.ic + '"><i class="fa-solid ' + x.icon + '"></i></div><div class="stat-info"><b style="font-size:18px">' + x.n + '</b><span>' + x.label + '</span></div></div>').join("");
  } else {
    $("#fin-stats").innerHTML = "";
  }

  const panel = $("#fin-panel");
  if (State.finSub === "receipt") {
    panel.innerHTML = receiptTabHTML(fin, finMgr);
    bindReceiptTab();
  } else if (State.finSub === "income") {
    panel.innerHTML = createButtons(FREE ? INCOME_TYPES_FREE : INCOME_TYPES) + docTableHTML(fin.filter((d) => INCOME_TYPES.includes(d.doc_type)));
  } else if (State.finSub === "employ") {
    const emps = fin.filter((d) => EMPLOY_TYPES.includes(d.doc_type));
    panel.innerHTML =
      '<p class="soc-note">เอกสารกลุ่มจ้างงานสำหรับผู้ผลิตอิสระ — สร้าง/แก้ไข/พิมพ์เป็น A4 ได้</p>' +
      createButtons(EMPLOY_TYPES) + docTableHTML(emps);
  } else if (State.finSub === "loan") {
    const loans = fin.filter((d) => d.doc_type === "loan_contract");
    const total = loans.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    panel.innerHTML =
      '<div class="stat" style="max-width:380px;margin-bottom:14px"><div class="stat-ic amber"><i class="fa-solid fa-hand-holding-dollar"></i></div><div class="stat-info"><b style="font-size:18px">' + fmt(total) + ' ฿</b><span>ยอดสัญญาเงินกู้รวม (' + loans.length + ' ฉบับ)</span></div></div>' +
      '<p class="soc-note">บันทึกสัญญาเงินกู้ระหว่างผู้ให้กู้และผู้กู้ — พิมพ์เป็นเอกสาร A4 ได้</p>' +
      createButtons(LOAN_TYPES) + docTableHTML(loans);
  } else if (State.finSub === "expense") {
    panel.innerHTML = createButtons(EXPENSE_TYPES) + docTableHTML(fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type)));
  } else if (State.finSub === "payroll") {
    panel.innerHTML = renderPayroll();
  } else if (State.finSub === "asset") {
    const assets = fin.filter((d) => d.doc_type === "asset");
    const total = assets.reduce((s, d) => s + (d.amount || 0), 0);
    panel.innerHTML =
      '<div class="stat" style="max-width:360px;margin-bottom:14px"><div class="stat-ic blue"><i class="fa-solid fa-building-columns"></i></div><div class="stat-info"><b style="font-size:18px">' + fmt(total) + ' ฿</b><span>มูลค่าทรัพย์สินรวม (' + assets.length + ' รายการ)</span></div></div>' +
      '<p class="soc-note">บันทึกทรัพย์สิน/งบลงทุนขององค์กร (ไม่นำไปคำนวณรวมกับรายรับ-รายจ่ายประจำ)</p>' +
      createButtons(ASSET_TYPES) + docTableHTML(assets);
  } else if (State.finSub === "mkt_ops") {
    const mkt = State.documents.filter((d) => d.module === "marketing");
    panel.innerHTML = createButtons(MKT_TYPES) + docTableHTML(mkt);
  } else if (State.finSub === "mkt_report") {
    const mkt = State.documents.filter((d) => d.module === "marketing");
    const reports = mkt.filter((d) => d.doc_type === "campaign_report");
    const rows = reports.map((d) =>
      '<tr><td><b>' + esc(d.doc_no) + '</b></td><td>' + esc(d.title || "-") + '</td><td>' + esc(d.party || "-") + '</td><td>' + esc(d.doc_date || "-") + '</td><td>' + esc(d.detail || "-") + '</td></tr>').join("");
    panel.innerHTML = '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-chart-line"></i> รายงานผลแคมเปญ</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>เลขที่</th><th>แคมเปญ</th><th>ช่องทาง/ผู้เกี่ยวข้อง</th><th>วันที่</th><th>สรุปผล</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5" class="empty">ยังไม่มีรายงาน</td></tr>') + '</tbody></table></div></div>';
  } else if (State.finSub === "analysis") {
    panel.innerHTML = renderFinanceAnalysis(fin);
  } else {
    panel.innerHTML = renderFinanceReport(fin);
  }
}

// ===== แดชบอร์ดวิเคราะห์การเงิน (ตัด/รวมหมวดได้อิสระ + เปรียบเทียบพัฒนาการ) =====
window.toggleFinCat = function (t) {
  State.finExcl = State.finExcl || new Set(ASSET_TYPES);
  if (State.finExcl.has(t)) State.finExcl.delete(t); else State.finExcl.add(t);
  renderFinance();
};
function renderFinanceAnalysis(fin) {
  if (!State.finExcl) State.finExcl = new Set(ASSET_TYPES);
  const excl = State.finExcl;
  const paidOk = (d) => ["paid", "approved", "done"].includes(d.status);
  const label = (t) => (DOC_TYPES[t] && DOC_TYPES[t].label) || t;

  // ---- ตัวเลือกหมวด (ติ๊กเพื่อรวม/ตัดออก) ----
  const catChip = (t, kind) => {
    const on = !excl.has(t);
    const cnt = fin.filter((d) => d.doc_type === t && paidOk(d)).length;
    const col = kind === "income" ? "#16a34a" : kind === "expense" ? "#d97706" : "#7c3aed";
    return '<button type="button" class="fa-cat' + (on ? " on" : "") + '" style="--cc:' + col + '" onclick="toggleFinCat(\'' + t + '\')">' +
      '<i class="fa-solid ' + (on ? "fa-check" : "fa-xmark") + '"></i> ' + esc(label(t)) + ' <span>(' + cnt + ')</span></button>';
  };
  const chips =
    '<div class="fa-cat-group"><span class="fa-cat-h" style="color:#16a34a">รายรับ</span>' + INCOME_TYPES.map((t) => catChip(t, "income")).join("") + '</div>' +
    '<div class="fa-cat-group"><span class="fa-cat-h" style="color:#d97706">รายจ่าย</span>' + EXPENSE_TYPES.map((t) => catChip(t, "expense")).join("") + '</div>' +
    '<div class="fa-cat-group"><span class="fa-cat-h" style="color:#7c3aed">งบลงทุน/ทรัพย์สิน</span>' + ASSET_TYPES.map((t) => catChip(t, "asset")).join("") + '</div>';

  // ---- ข้อมูลตามหมวดที่เลือก ----
  const inc = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && paidOk(d) && !excl.has(d.doc_type));
  const exp = fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && paidOk(d) && !excl.has(d.doc_type));
  const asset = fin.filter((d) => ASSET_TYPES.includes(d.doc_type) && paidOk(d) && !excl.has(d.doc_type));
  const sInc = inc.reduce((x, d) => x + (Number(d.amount) || 0), 0);
  const sExp = exp.reduce((x, d) => x + (Number(d.amount) || 0), 0);
  const sAsset = asset.reduce((x, d) => x + (Number(d.amount) || 0), 0);
  const net = sInc - sExp;

  const stat = (ic, icon, n, label2) =>
    '<div class="stat"><div class="stat-ic ' + ic + '"><i class="fa-solid ' + icon + '"></i></div>' +
    '<div class="stat-info"><b style="font-size:18px">' + n + '</b><span>' + label2 + '</span></div></div>';

  // ---- แนวโน้มรายเดือน ----
  const byMonth = {};
  inc.forEach((d) => { const m = (d.doc_date || "").slice(0, 7); if (!m) return; (byMonth[m] = byMonth[m] || { i: 0, e: 0 }).i += Number(d.amount) || 0; });
  exp.forEach((d) => { const m = (d.doc_date || "").slice(0, 7); if (!m) return; (byMonth[m] = byMonth[m] || { i: 0, e: 0 }).e += Number(d.amount) || 0; });
  const months = Object.keys(byMonth).sort();
  const maxV = Math.max(1, ...months.map((m) => Math.max(byMonth[m].i, byMonth[m].e)));
  const monthTH = (m) => { const d = new Date(m + "-01T00:00:00"); return isNaN(d) ? m : d.toLocaleDateString("th-TH", { month: "short", year: "2-digit" }); };
  const trendRows = months.map((m) => {
    const g = byMonth[m], n = g.i - g.e;
    return '<div class="fa-mrow"><div class="fa-mlab">' + esc(monthTH(m)) + '</div>' +
      '<div class="fa-bars">' +
        '<div class="fa-bar in" style="width:' + Math.round(g.i / maxV * 100) + '%" title="รายรับ ' + fmt(g.i) + '"></div>' +
        '<div class="fa-bar ex" style="width:' + Math.round(g.e / maxV * 100) + '%" title="รายจ่าย ' + fmt(g.e) + '"></div>' +
      '</div>' +
      '<div class="fa-mnet" style="color:' + (n >= 0 ? "#16a34a" : "#dc2626") + '">' + (n >= 0 ? "+" : "") + fmt(Math.round(n)) + '</div></div>';
  }).join("") || '<div class="empty">ยังไม่มีข้อมูลรายเดือน</div>';

  // ---- เปรียบเทียบเดือนนี้ vs เดือนก่อน ----
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const curM = now.toISOString().slice(0, 7);
  const prevM = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 7);
  const g0 = byMonth[curM] || { i: 0, e: 0 }, g1 = byMonth[prevM] || { i: 0, e: 0 };
  const cmpRow = (name, a, b, good) => {
    const diff = a - b, pct = b ? Math.round(diff / b * 100) : (a ? 100 : 0);
    const up = diff >= 0;
    const col = (good === "up" ? up : !up) ? "#16a34a" : "#dc2626";
    return '<tr><td>' + name + '</td><td style="text-align:right">' + fmt(Math.round(b)) + '</td><td style="text-align:right">' + fmt(Math.round(a)) + '</td>' +
      '<td style="text-align:right;color:' + col + '"><b>' + (up ? "▲" : "▼") + " " + fmt(Math.abs(Math.round(diff))) + (b ? " (" + (up ? "+" : "") + pct + "%)" : "") + '</b></td></tr>';
  };

  // ---- แยกตามหมวด (เฉพาะที่เลือก) ----
  const byType = {};
  [...inc, ...exp, ...asset].forEach((d) => { const k = d.doc_type; byType[k] = byType[k] || { n: 0, a: 0 }; byType[k].n++; byType[k].a += Number(d.amount) || 0; });
  const typeRows = Object.keys(byType).sort((x, y) => byType[y].a - byType[x].a).map((k) =>
    '<tr><td>' + esc(label(k)) + '</td><td style="text-align:center">' + byType[k].n + '</td><td style="text-align:right">' + fmt(Math.round(byType[k].a)) + ' ฿</td></tr>').join("") || '<tr><td colspan="3" class="empty">-</td></tr>';

  return '<p class="soc-note">เลือกได้อิสระว่าจะรวมหรือตัดหมวดใดออกจากการวิเคราะห์ (เช่นตัด “งบลงทุน” เพื่อดูเฉพาะรายรับจริง) แล้วดูแดชบอร์ดเปรียบเทียบพัฒนาการ</p>' +
    '<div class="fa-cats">' + chips + '</div>' +
    '<div class="stat-grid" style="margin-top:14px">' +
      stat("green", "fa-arrow-down", fmt(Math.round(sInc)) + " ฿", "รายรับ (หมวดที่เลือก)") +
      stat("amber", "fa-arrow-up", fmt(Math.round(sExp)) + " ฿", "รายจ่าย (หมวดที่เลือก)") +
      stat("blue", "fa-scale-balanced", fmt(Math.round(net)) + " ฿", "สุทธิ (รับ−จ่าย ไม่รวมงบลงทุน)") +
      stat("violet", "fa-building-columns", fmt(Math.round(sAsset)) + " ฿", "งบลงทุน (แยก)") +
    '</div>' +
    '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-chart-column"></i> แนวโน้มรายเดือน (รายรับ/รายจ่าย/สุทธิ)</h3>' +
      '<div class="fa-legend"><span><i class="fa-bar-dot in"></i> รายรับ</span><span><i class="fa-bar-dot ex"></i> รายจ่าย</span></div>' +
      '<div class="fa-trend">' + trendRows + '</div></div>' +
    '<div class="analytics-grid" style="margin-top:14px">' +
      '<div class="card"><h3><i class="fa-solid fa-code-compare"></i> เปรียบเทียบเดือนนี้ vs เดือนก่อน</h3><div class="table-wrap">' +
        '<table class="data-table"><thead><tr><th></th><th style="text-align:right">เดือนก่อน</th><th style="text-align:right">เดือนนี้</th><th style="text-align:right">เปลี่ยนแปลง</th></tr></thead><tbody>' +
        cmpRow("รายรับ", g0.i, g1.i, "up") + cmpRow("รายจ่าย", g0.e, g1.e, "down") + cmpRow("สุทธิ", g0.i - g0.e, g1.i - g1.e, "up") +
        '</tbody></table></div></div>' +
      '<div class="card"><h3><i class="fa-solid fa-list"></i> แยกตามหมวด (ที่เลือก)</h3><div class="table-wrap">' +
        '<table class="data-table"><thead><tr><th>หมวด</th><th style="text-align:center">จำนวน</th><th style="text-align:right">มูลค่า</th></tr></thead><tbody>' + typeRows + '</tbody></table></div></div>' +
    '</div>';
}

// ===== แท็บถ่ายใบเสร็จ + AI =====
const EXPENSE_CATEGORIES = [
  "ค่าอาหารและเครื่องดื่ม", "ค่าเดินทาง/ค่าน้ำมัน", "ค่าที่พัก",
  "ค่าอุปกรณ์/เครื่องมือถ่ายทำ", "ค่าวัสดุสิ้นเปลือง", "ค่าเช่าสถานที่/อุปกรณ์",
  "ค่าสาธารณูปโภค (น้ำ/ไฟ/อินเทอร์เน็ต)", "ค่าจ้างทีมงาน/ฟรีแลนซ์", "ค่าโฆษณา/การตลาด",
  "ค่าซ่อมบำรุง", "ค่าใช้จ่ายสำนักงาน", "ค่าอบรม/สัมมนา", "ค่ารับรอง/ต้อนรับลูกค้า",
  "ภาษี/ค่าธรรมเนียม", "อื่นๆ",
];
function receiptTabHTML(fin, finMgr) {
  const catOpts = EXPENSE_CATEGORIES.map((c) => '<option>' + esc(c) + '</option>').join("");
  // ใบเสร็จล่าสุด (ทุกคนเห็นของตัวเอง / ผู้จัดการการเงินเห็นทั้งหมด)
  const myKey = norm((State.user && (State.user.name || State.user.email)) || "");
  let recs = fin.filter((d) => d.doc_type === "expense_claim" && d.receipt);
  if (!finMgr) recs = recs.filter((d) => norm(d.created_by) === myKey);
  const recRows = recs.slice(0, 30).map((d) => {
    const meta = parseMeta(d);
    return '<tr><td><img src="' + d.receipt + '" class="att-thumb" onclick="showReceiptImg(' + d.id + ')"></td>' +
      '<td><b>' + esc(d.doc_no) + '</b></td><td>' + esc(meta.category || "-") + '</td>' +
      '<td>' + esc(d.party || "-") + '</td><td style="text-align:right">' + fmt(d.amount) + ' ฿</td>' +
      '<td>' + esc(d.doc_date || "-") + '</td>' +
      '<td><span class="leave-pill ' + docStatusCls(d.status) + '">' + (DOC_STATUS[d.status] || d.status) + '</span></td>' +
      '<td><button class="btn btn-ghost" onclick="printDoc(' + d.id + ')" title="พิมพ์"><i class="fa-solid fa-print"></i></button></td></tr>';
  }).join("");
  return '<div class="card receipt-card">' +
    '<h3><i class="fa-solid fa-receipt"></i> ถ่ายใบเสร็จ → AI วิเคราะห์ → บันทึกค่าใช้จ่าย</h3>' +
    '<p class="receipt-note">ถ่ายหรืออัปโหลดภาพใบเสร็จ แล้วกด “วิเคราะห์ด้วย AI” ระบบจะกรอกร้านค้า/จำนวนเงิน/หมวดให้อัตโนมัติ ตรวจสอบแล้วบันทึกเข้าระบบการเงินได้ทันที (พนักงานทุกคนใช้ได้)</p>' +
    '<input type="file" accept="image/*" id="rct-input" style="display:none">' +
    '<div id="rct-box" class="att-selfie-box"><i class="fa-solid fa-camera"></i><span>แตะเพื่อถ่าย หรืออัปโหลดภาพใบเสร็จ</span></div>' +
    '<button id="rct-ai" class="btn btn-ghost" style="width:100%;margin:10px 0" disabled><i class="fa-solid fa-wand-magic-sparkles"></i> วิเคราะห์ด้วย AI</button>' +
    '<div class="receipt-form">' +
      '<div class="field"><label>หมวดค่าใช้จ่าย</label><select id="rct-cat" class="select">' + catOpts + '</select></div>' +
      '<div class="field"><label>จำนวนเงิน (บาท)</label><input id="rct-amount" type="number" min="0" step="0.01" value="0"></div>' +
      '<div class="field"><label>ร้านค้า/ผู้ขาย</label><input id="rct-party" type="text"></div>' +
      '<div class="field"><label>วันที่</label><input id="rct-date" type="date" value="' + todayStr() + '"></div>' +
      '<div class="field" style="grid-column:1/-1"><label>รายละเอียด/หมายเหตุ</label><input id="rct-note" type="text"></div>' +
    '</div>' +
    '<button id="rct-save" class="btn btn-primary" style="width:100%;margin-top:12px"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกเข้าระบบการเงิน</button>' +
    '</div>' +
    '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-clock-rotate-left"></i> ใบเสร็จล่าสุด' + (finMgr ? " (ทั้งองค์กร)" : " (ของฉัน)") + '</h3>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>ภาพ</th><th>เลขที่</th><th>หมวด</th><th>ร้านค้า</th><th style="text-align:right">จำนวนเงิน</th><th>วันที่</th><th>สถานะ</th><th></th></tr></thead>' +
      '<tbody>' + (recRows || '<tr><td colspan="8" class="empty">ยังไม่มีใบเสร็จ</td></tr>') + '</tbody></table></div></div>';
}
window.showReceiptImg = function (id) {
  const d = State.documents.find((x) => x.id === id); if (!d || !d.receipt) return;
  const el = document.createElement("div"); el.className = "selfie-lightbox"; el.onclick = () => el.remove();
  el.innerHTML = '<div class="selfie-lb-inner"><img src="' + d.receipt + '"/><div class="selfie-lb-meta">' + esc(d.doc_no) + ' · ' + esc(d.party || "") + ' · ' + fmt(d.amount) + ' ฿</div></div>';
  document.body.appendChild(el);
};
function bindReceiptTab() {
  const inp = document.getElementById("rct-input");
  const box = document.getElementById("rct-box");
  const aiBtn = document.getElementById("rct-ai");
  window._rctImg = null;
  if (box && inp) {
    box.onclick = () => inp.click();
    inp.onchange = (ev) => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 800; let w = img.width, h = img.height;
          if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
          else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
          const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          window._rctImg = cv.toDataURL("image/jpeg", 0.6);
          box.classList.add("has"); box.innerHTML = '<img src="' + window._rctImg + '"/>';
          if (aiBtn) aiBtn.disabled = false;
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    };
  }
  if (aiBtn) aiBtn.onclick = async () => {
    if (!window._rctImg) return;
    aiBtn.disabled = true; aiBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> AI กำลังอ่านใบเสร็จ...';
    try {
      const r = await api("/api/receipt-ai", "POST", { image: window._rctImg });
      const x = r.result || {};
      if (x.total) document.getElementById("rct-amount").value = x.total;
      if (x.vendor) document.getElementById("rct-party").value = x.vendor;
      if (x.date) document.getElementById("rct-date").value = x.date;
      if (x.category) { const sel = document.getElementById("rct-cat"); if ([...sel.options].some((o) => o.value === x.category)) sel.value = x.category; }
      if (x.items) document.getElementById("rct-note").value = x.items;
      toast("AI วิเคราะห์ใบเสร็จแล้ว ตรวจสอบ/แก้ไขก่อนบันทึก", "ok");
    } catch (err) {
      toast(err.message + " — กรอกข้อมูลเองได้", "warn");
    } finally {
      aiBtn.disabled = false; aiBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> วิเคราะห์ด้วย AI';
    }
  };
  const saveBtn = document.getElementById("rct-save");
  if (saveBtn) saveBtn.onclick = async () => {
    const amount = Number(document.getElementById("rct-amount").value) || 0;
    if (!window._rctImg) { toast("กรุณาถ่าย/อัปโหลดใบเสร็จก่อน", "warn"); return; }
    if (amount <= 0) { toast("กรุณาระบุจำนวนเงิน", "warn"); return; }
    saveBtn.disabled = true; saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...';
    try {
      await api("/api/expense-receipt", "POST", {
        category: document.getElementById("rct-cat").value,
        amount,
        party: document.getElementById("rct-party").value,
        doc_date: document.getElementById("rct-date").value,
        note: document.getElementById("rct-note").value,
        receipt: window._rctImg,
      });
      toast("บันทึกค่าใช้จ่ายเข้าระบบแล้ว", "ok");
      window._rctImg = null;
      State.documents = await api("/api/documents");
      renderFinance();
    } catch (err) {
      toast(err.message, "err");
      saveBtn.disabled = false; saveBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> บันทึกเข้าระบบการเงิน';
    }
  };
}

// จ่ายเงินเดือนได้เฉพาะวันศุกร์ (เวลาไทย) — ผู้บริหาร/ผู้ดูแลระบบจ่ายนอกกำหนดได้ (ยืนยันก่อน)
function bkkDate() { return new Date(Date.now() + 7 * 3600 * 1000); }
function isPayFriday() { return bkkDate().getUTCDay() === 5; }
function isPayWindow() { const d = bkkDate().getUTCDay(); return d === 5 || d === 6 || d === 0; } // ศุกร์–เสาร์–อาทิตย์
function payTimeStamp() { return bkkDate().toISOString().slice(0, 16).replace("T", " "); }
function canPayOffSchedule() { const u = State.user || {}; return State.isSuper || u.role === "executive" || u.role === "org_admin"; }
function payGuard() {
  if (isPayWindow()) return true;   // จ่ายได้ตั้งแต่วันศุกร์ถึงสุดสัปดาห์
  if (canPayOffSchedule()) return confirm("วันนี้ไม่อยู่ในช่วงจ่ายเงินเดือน (ศุกร์–อาทิตย์)\nคุณเป็นผู้บริหาร ต้องการจ่ายนอกกำหนดหรือไม่?");
  toast("จ่ายเงินเดือนได้ตั้งแต่วันศุกร์ถึงวันอาทิตย์เท่านั้น", "warn");
  return false;
}
function payrollMonth() { return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7); }
// งวดจ่ายเงินเดือน = รายสัปดาห์ อ้างอิง "วันศุกร์" ของสัปดาห์นั้น (จ่ายใหม่ได้ทุกศุกร์)
function payWeekId() {
  const d = bkkDate();
  const back = (d.getUTCDay() - 5 + 7) % 7;   // ย้อนไปวันศุกร์ล่าสุด (ศุกร์=0)
  const fri = new Date(d.getTime() - back * 86400000);
  return fri.toISOString().slice(0, 10);       // YYYY-MM-DD ของวันศุกร์งวดนั้น
}
function payWeekLabel() {
  const d = new Date(payWeekId() + "T00:00:00");
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
}
function payrollTag(e, m) { return "payroll:" + e.id + ":" + (m || payWeekId()); }
function payrollIsPaid(e, m) { return (State.documents || []).some((d) => d.doc_type === "payment_voucher" && (d.detail || "").indexOf(payrollTag(e, m)) >= 0); }
function payrollPaidDoc(e, m) { return (State.documents || []).find((d) => d.doc_type === "payment_voucher" && (d.detail || "").indexOf(payrollTag(e, m)) >= 0) || null; }
function renderPayroll() {
  const month = payWeekId();
  const monthTH = "งวดวันศุกร์ที่ " + payWeekLabel();
  const emps = State.employees.filter((e) => e.status === "active" || !e.status);
  const totalAll = emps.reduce((s, e) => s + (Number(e.salary) || 0), 0);
  const paidCount = emps.filter((e) => payrollIsPaid(e, month)).length;
  const rows = emps.map((e) => {
    const paid = payrollIsPaid(e, month);
    return '<tr><td><b>' + esc(e.name) + '</b><div class="emp-pos">' + esc(HR_DEPT[e.dept] || e.dept) + '</div></td>' +
      '<td style="text-align:right">' + fmt(e.salary) + ' ฿</td>' +
      '<td>' + (paid ? '<span class="leave-pill lv-approved">จ่ายแล้ว</span>' + (function(){ var d = payrollPaidDoc(e, month); var tm = d && (d.detail || "").split("@")[1]; return tm ? '<div class="emp-pos">' + esc(tm) + ' น.</div>' : ""; })() : '<span class="leave-pill lv-pending">ยังไม่จ่าย</span>') + '</td>' +
      '<td>' + (paid ? '-' : (Number(e.salary) > 0 ? '<button class="btn btn-primary" onclick="payOne(\'' + esc(e.id) + '\')"><i class="fa-solid fa-baht-sign"></i> จ่ายเงินเดือน</button>' : '<span style="color:var(--muted)">ยังไม่ตั้งเงินเดือน</span>')) + '</td></tr>';
  }).join("") || '<tr><td colspan="4" class="empty">ยังไม่มีพนักงาน</td></tr>';
  return '<div class="stat" style="max-width:460px;margin-bottom:12px"><div class="stat-ic amber"><i class="fa-solid fa-money-check-dollar"></i></div><div class="stat-info"><b style="font-size:18px">' + fmt(totalAll) + ' ฿</b><span>ยอดเงินเดือนรวม ' + esc(monthTH) + ' · จ่ายแล้ว ' + paidCount + '/' + emps.length + ' คน</span></div></div>' +
    '<p class="soc-note">จ่ายเงินเดือนตามข้อมูลเงินเดือนของพนักงานแต่ละคน — บันทึกเป็นใบสำคัญจ่าย (รายจ่าย) พร้อมเวลาจ่ายจริงอัตโนมัติ · ' + (isPayWindow() ? '<b style="color:#16a34a">อยู่ในช่วงจ่ายเงินเดือน (ศุกร์–อาทิตย์) จ่ายได้</b>' : '<b style="color:#d97706">จ่ายได้ตั้งแต่วันศุกร์ถึงวันอาทิตย์</b>') + '</p>' +
    '<div class="doc-create"><button class="btn btn-primary" onclick="payAll()"><i class="fa-solid fa-baht-sign"></i> จ่ายเงินเดือนทั้งหมด (ที่ยังไม่จ่าย)</button></div>' +
    '<div class="card" style="margin-top:12px"><div class="table-wrap"><table class="data-table"><thead><tr><th>พนักงาน</th><th style="text-align:right">เงินเดือน</th><th>สถานะ</th><th>จ่าย</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
}
async function paySalary(e, month) {
  const ts = payTimeStamp();
  await api("/api/documents", "POST", {
    module: "finance", doc_type: "payment_voucher", prefix: "PV",
    title: "เงินเดือน " + e.name + " (งวด " + month + ")", party: e.name, amount: Number(e.salary) || 0,
    doc_date: new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10),
    status: "paid", detail: payrollTag(e, month) + "@" + ts, note: "จ่ายเมื่อ " + ts + " น.", items: "[]", vat: 0,
  });
}
window.payOne = async function (empId) {
  const e = State.employees.find((x) => x.id === empId); if (!e) return;
  if (!(Number(e.salary) > 0)) return toast("พนักงานนี้ยังไม่ได้ตั้งเงินเดือน", "warn");
  if (!payGuard()) return;
  const month = payWeekId();
  if (!confirm("จ่ายเงินเดือน " + e.name + " จำนวน " + fmt(e.salary) + " ฿ (" + month + ") ?")) return;
  try { await paySalary(e, month); toast("จ่ายเงินเดือนแล้ว", "ok"); State.documents = await api("/api/documents"); renderFinance(); }
  catch (err) { toast(err.message, "err"); }
};
window.payAll = async function () {
  if (!payGuard()) return;
  const month = payWeekId();
  const todo = State.employees.filter((e) => (e.status === "active" || !e.status) && Number(e.salary) > 0 && !payrollIsPaid(e, month));
  if (!todo.length) return toast("จ่ายเงินเดือนครบทุกคนแล้วเดือนนี้", "ok");
  const sum = todo.reduce((s, e) => s + (Number(e.salary) || 0), 0);
  if (!confirm("จ่ายเงินเดือน " + todo.length + " คน รวม " + fmt(sum) + " ฿ (" + month + ") ?")) return;
  try { for (const e of todo) await paySalary(e, month); toast("จ่ายเงินเดือนครบ " + todo.length + " คนแล้ว", "ok"); State.documents = await api("/api/documents"); renderFinance(); }
  catch (err) { toast(err.message, "err"); }
};
function renderFinanceReport(fin) {
  // รายงานรายรับประจำวัน
  const inc = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && ["paid", "approved", "done"].includes(d.status));
  const byDate = {};
  inc.forEach((d) => { const k = d.doc_date || "ไม่ระบุ"; byDate[k] = (byDate[k] || 0) + (d.amount || 0); });
  const dates = Object.keys(byDate).sort().reverse();
  const dailyRows = dates.map((k) => '<tr><td>' + esc(k) + '</td><td style="text-align:right">' + fmt(byDate[k]) + ' ฿</td></tr>').join("");
  // AR Aging (ใบแจ้งหนี้ที่ยังไม่ชำระ)
  const today = new Date();
  const buckets = { "0-30": [0, 0], "31-60": [0, 0], "61-90": [0, 0], "90+": [0, 0] };
  fin.filter((d) => d.doc_type === "invoice" && !["paid", "rejected"].includes(d.status)).forEach((d) => {
    const base = d.due_date || d.doc_date;
    const age = base ? Math.floor((today - new Date(base)) / 86400000) : 0;
    const key = age <= 30 ? "0-30" : age <= 60 ? "31-60" : age <= 90 ? "61-90" : "90+";
    buckets[key][0]++; buckets[key][1] += (d.amount || 0);
  });
  const arRows = Object.keys(buckets).map((k) => '<tr><td>' + k + ' วัน</td><td>' + buckets[k][0] + ' ใบ</td><td style="text-align:right">' + fmt(buckets[k][1]) + ' ฿</td></tr>').join("");
  return '<div class="analytics-grid">' +
    '<div class="card"><h3><i class="fa-solid fa-calendar-day"></i> รายงานรายรับประจำวัน</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>วันที่</th><th style="text-align:right">รายรับ</th></tr></thead><tbody>' + (dailyRows || '<tr><td colspan="2" class="empty">ยังไม่มีข้อมูล</td></tr>') + '</tbody></table></div></div>' +
    '<div class="card"><h3><i class="fa-solid fa-hourglass-half"></i> รายงานลูกหนี้ (AR Aging)</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>อายุหนี้</th><th>จำนวน</th><th style="text-align:right">ยอดค้าง</th></tr></thead><tbody>' + arRows + '</tbody></table></div></div>' +
    '</div>';
}

function renderMarketing() {
  document.querySelectorAll("#mkt-subtabs .subtab").forEach((b) => {
    b.onclick = () => { State.mktSub = b.dataset.mkt; renderMarketing(); };
    b.classList.toggle("active", b.dataset.mkt === State.mktSub);
  });
  const mkt = State.documents.filter((d) => d.module === "marketing");
  const panel = $("#mkt-panel");
  if (State.mktSub === "ops") {
    panel.innerHTML = createButtons(MKT_TYPES) + docTableHTML(mkt);
  } else {
    const reports = mkt.filter((d) => d.doc_type === "campaign_report");
    const rows = reports.map((d) =>
      '<tr><td><b>' + esc(d.doc_no) + '</b></td><td>' + esc(d.title || "-") + '</td><td>' + esc(d.party || "-") + '</td><td>' + esc(d.doc_date || "-") + '</td><td>' + esc(d.detail || "-") + '</td></tr>').join("");
    panel.innerHTML = '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-chart-line"></i> รายงานผลแคมเปญ</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>เลขที่</th><th>แคมเปญ</th><th>ช่องทาง/ผู้เกี่ยวข้อง</th><th>วันที่</th><th>สรุปผล</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5" class="empty">ยังไม่มีรายงาน</td></tr>') + '</tbody></table></div></div>';
  }
}

function parseItems(d) {
  try { const a = typeof d.items === "string" ? JSON.parse(d.items || "[]") : (d.items || []); return Array.isArray(a) ? a : []; }
  catch (e) { return []; }
}
function docItemRow(it) {
  it = it || { d: "", q: 1, p: 0 };
  return '<tr>' +
    '<td><input class="di-d" type="text" value="' + esc(it.d || "") + '" placeholder="รายละเอียดรายการ"></td>' +
    '<td><input class="di-q" type="number" min="0" step="1" value="' + (it.q != null ? it.q : 1) + '" oninput="docCalcTotal()"></td>' +
    '<td><input class="di-p" type="number" min="0" step="0.01" value="' + (it.p != null ? it.p : 0) + '" oninput="docCalcTotal()"></td>' +
    '<td class="di-line" style="text-align:right">0</td>' +
    '<td><button type="button" class="btn btn-danger di-del" onclick="docDelItem(this)"><i class="fa-solid fa-xmark"></i></button></td></tr>';
}
window.docAddItem = function () {
  const body = document.getElementById("doc-items-body");
  if (!body) return;
  body.insertAdjacentHTML("beforeend", docItemRow());
  docCalcTotal();
};
window.docDelItem = function (btn) {
  const tr = btn.closest("tr"); if (tr) tr.remove(); docCalcTotal();
};
window.docCalcTotal = function () {
  let sub = 0;
  document.querySelectorAll("#doc-items-body tr").forEach((tr) => {
    const q = Number(tr.querySelector(".di-q").value) || 0;
    const pr = Number(tr.querySelector(".di-p").value) || 0;
    const line = q * pr;
    tr.querySelector(".di-line").textContent = fmt(Math.round(line * 100) / 100);
    sub += line;
  });
  const vat = document.getElementById("doc-vat") && document.getElementById("doc-vat").checked;
  const total = Math.round((vat ? sub * 1.07 : sub) * 100) / 100;
  const box = document.getElementById("doc-total-box");
  if (box) box.innerHTML =
    'รวมเป็นเงิน: <b>' + fmt(Math.round(sub * 100) / 100) + ' ฿</b>' +
    (vat ? ' · VAT 7%: <b>' + fmt(Math.round(sub * 0.07 * 100) / 100) + ' ฿</b>' : '') +
    ' · <span style="color:var(--primary)">รวมทั้งสิ้น: <b>' + fmt(total) + ' ฿</b></span>';
  const amt = document.getElementById("doc-amount"); if (amt) amt.value = total;
};

window.openDocModal = function (module, type, doc) {
  const cfg = DOC_TYPES[type] || { label: type, prefix: "DOC", money: true };
  const d = doc || { title: "", party: "", amount: 0, doc_date: todayStr(), due_date: "", status: "draft", detail: "", items: "", vat: 0 };
  let items = parseItems(d);
  if (cfg.money && !items.length) {
    items = doc && d.amount ? [{ d: d.title || "", q: 1, p: d.amount }] : [{ d: "", q: 1, p: 0 }];
  }
  const metaFields = DOC_FIELDS[type] || null;
  const metaVal = parseMeta(d);
  let html =
    field("ชื่อเรื่อง/รายการ", "title", "text", d.title, "required") +
    field("คู่ค้า/ลูกค้า/ผู้เกี่ยวข้อง", "party", "text", d.party);
  if (metaFields) html += metaFields.map((f) => field(f.l, "m_" + f.n, f.t || "text", metaVal[f.n] != null ? metaVal[f.n] : "")).join("");
  if (cfg.money) {
    html +=
      '<div class="field"><label>รายการสินค้า/บริการ</label>' +
        '<div class="table-wrap"><table class="doc-items"><thead><tr><th>รายละเอียด</th><th style="width:64px">จำนวน</th><th style="width:100px">ราคา/หน่วย</th><th style="width:90px;text-align:right">รวม</th><th style="width:40px"></th></tr></thead>' +
        '<tbody id="doc-items-body">' + items.map(docItemRow).join("") + '</tbody></table></div>' +
        '<button type="button" class="btn btn-ghost" style="margin-top:8px" onclick="docAddItem()"><i class="fa-solid fa-plus"></i> เพิ่มรายการ</button>' +
      '</div>' +
      '<label class="doc-vat"><input type="checkbox" id="doc-vat" name="vat" value="1" ' + (Number(d.vat) ? "checked" : "") + ' onchange="docCalcTotal()"> รวมภาษีมูลค่าเพิ่ม (VAT 7%)</label>' +
      '<div class="doc-total" id="doc-total-box"></div>' +
      '<input type="hidden" name="amount" id="doc-amount" value="' + (d.amount || 0) + '">';
  }
  html +=
    field("วันที่เอกสาร", "doc_date", "date", d.doc_date) +
    field("วันครบกำหนด/วันจัดงาน", "due_date", "date", d.due_date) +
    selectField("สถานะ", "status", Object.keys(DOC_STATUS).map((k) => ({ v: k, t: DOC_STATUS[k] })), d.status) +
    '<div class="field"><label>รายละเอียด/หมายเหตุ</label><textarea name="detail" rows="3">' + esc(d.detail || "") + '</textarea></div>';

  openModal((doc ? "แก้ไข: " : "สร้าง: ") + cfg.label, html, async (fd) => {
    const p = Object.fromEntries(fd.entries());
    if (metaFields) {
      const meta = {};
      metaFields.forEach((f) => { meta[f.n] = fd.get("m_" + f.n) || ""; delete p["m_" + f.n]; });
      p.meta = JSON.stringify(meta);
    }
    if (cfg.money) {
      const rows = [...document.querySelectorAll("#doc-items-body tr")].map((tr) => ({
        d: tr.querySelector(".di-d").value,
        q: Number(tr.querySelector(".di-q").value) || 0,
        p: Number(tr.querySelector(".di-p").value) || 0,
      })).filter((r) => r.d || r.q || r.p);
      p.items = JSON.stringify(rows);
      p.vat = document.getElementById("doc-vat") && document.getElementById("doc-vat").checked ? 1 : 0;
    }
    if (doc) { await api("/api/documents", "PUT", { ...p, id: doc.id }); toast("บันทึกเอกสารแล้ว"); }
    else { await api("/api/documents", "POST", { ...p, module, doc_type: type, prefix: cfg.prefix }); toast("สร้างเอกสารแล้ว"); }
    State.documents = await api("/api/documents");
    renderFinance();   // เอกสารรวมอยู่ในหน้า "เอกสาร" (finance view) แล้ว
  });
  if (cfg.money) docCalcTotal();
};
window.editDoc = function (id) {
  const d = State.documents.find((x) => x.id === id); if (!d) return;
  if (d.doc_type === "asset") return openAssetModal(d);
  if (d.doc_type === "loan_contract") return openLoanModal(d);
  openDocModal(d.module, d.doc_type, d);
};
// ===== ฟอร์มสัญญาเงินกู้ (ผู้ให้กู้/ผู้กู้/ดอกเบี้ย/งวด) =====
window.openLoanModal = function (doc) {
  let meta = {}; if (doc) { try { meta = JSON.parse(doc.meta || "{}"); } catch (e) { meta = {}; } }
  const d = doc || { title: "", party: "", amount: 0, doc_date: todayStr(), due_date: "", status: "approved", detail: "" };
  const html =
    field("ผู้ให้กู้", "lender", "text", meta.lender || "", "required") +
    field("ผู้กู้", "party", "text", d.party, "required") +
    '<div class="field"><label>จำนวนเงินกู้ (บาท)</label>' +
      '<input type="number" name="amount" min="0" step="0.01" inputmode="decimal" value="' + (d.amount || 0) + '" required></div>' +
    field("อัตราดอกเบี้ย (% ต่อปี)", "interest", "number", meta.interest || 0) +
    field("จำนวนงวดผ่อน", "installments", "number", meta.installments || 0) +
    field("วันเริ่มสัญญา", "doc_date", "date", d.doc_date) +
    field("กำหนดชำระคืน", "due_date", "date", d.due_date) +
    selectField("สถานะ", "status", Object.keys(DOC_STATUS).map((k) => ({ v: k, t: DOC_STATUS[k] })), d.status) +
    '<div class="field"><label>รายละเอียด/เงื่อนไขการชำระ</label><textarea name="detail" rows="3">' + esc(d.detail || "") + '</textarea></div>';
  openModal((doc ? "แก้ไข" : "เพิ่ม") + "สัญญาเงินกู้", html, async (fd) => {
    const p = Object.fromEntries(fd.entries());
    p.amount = Number(p.amount) || 0;
    p.meta = JSON.stringify({ lender: p.lender || "", interest: Number(p.interest) || 0, installments: Number(p.installments) || 0 });
    p.title = "สัญญาเงินกู้ — " + (p.party || "");
    p.items = "[]"; p.vat = 0;
    delete p.lender; delete p.interest; delete p.installments;
    if (doc) { await api("/api/documents", "PUT", { ...p, id: doc.id }); toast("บันทึกสัญญาเงินกู้แล้ว"); }
    else { await api("/api/documents", "POST", { ...p, module: "finance", doc_type: "loan_contract", prefix: "LN" }); toast("เพิ่มสัญญาเงินกู้แล้ว"); }
    State.documents = await api("/api/documents"); renderFinance();
  });
};
// ===== ฟอร์มงบลงทุน/ทรัพย์สิน (กรอกจำนวนเงินเป็นตัวเลขตรง ๆ ไม่มีรายการสินค้า/VAT) =====
window.openAssetModal = function (doc) {
  const d = doc || { title: "", party: "", amount: 0, doc_date: todayStr(), status: "approved", detail: "" };
  const html =
    field("ชื่อทรัพย์สิน/รายการงบลงทุน", "title", "text", d.title, "required") +
    '<div class="field"><label>มูลค่า / งบลงทุน (บาท)</label>' +
      '<input type="number" name="amount" min="0" step="0.01" inputmode="decimal" value="' + (d.amount || 0) + '" required></div>' +
    field("ประเภททรัพย์สิน (เช่น อุปกรณ์ / ยานพาหนะ / อาคาร)", "party", "text", d.party) +
    field("วันที่ได้มา", "doc_date", "date", d.doc_date) +
    selectField("สถานะ", "status", Object.keys(DOC_STATUS).map((k) => ({ v: k, t: DOC_STATUS[k] })), d.status) +
    '<div class="field"><label>รายละเอียด/หมายเหตุ</label><textarea name="detail" rows="3">' + esc(d.detail || "") + '</textarea></div>';
  openModal((doc ? "แก้ไข" : "เพิ่ม") + "ทรัพย์สิน / งบลงทุน", html, async (fd) => {
    const p = Object.fromEntries(fd.entries());
    p.amount = Number(p.amount) || 0;
    p.items = "[]"; p.vat = 0;
    if (doc) { await api("/api/documents", "PUT", { ...p, id: doc.id }); toast("บันทึกทรัพย์สินแล้ว"); }
    else { await api("/api/documents", "POST", { ...p, module: "finance", doc_type: "asset", prefix: "AST" }); toast("เพิ่มทรัพย์สินแล้ว"); }
    State.documents = await api("/api/documents"); renderFinance();
  });
};
// ===== อนุมัติ / ปฏิเสธบิล (เฉพาะหัวหน้าฝ่ายของโมดูล + ผู้บริหาร) =====
function canApproveDoc(d) {
  const u = State.user || {};
  if (State.isSuper || isFreelanceOrg() || u.role === "executive" || u.role === "org_admin") return true;
  if (u.role === "head" && u.dept === d.module) return true;
  return false;
}
function docPayload(d) {
  return {
    id: d.id, title: d.title || "", party: d.party || "", amount: d.amount || 0,
    doc_date: d.doc_date || "", due_date: d.due_date || "", detail: d.detail || "",
    items: (typeof d.items === "string" ? d.items : JSON.stringify(d.items || [])),
    vat: d.vat ? 1 : 0,
  }; // ไม่ส่ง receipt → เซิร์ฟเวอร์ COALESCE คงภาพเดิมไว้
}
async function reloadDocs(module) {
  State.documents = await api("/api/documents");
  renderFinance();   // เอกสารทุกโมดูลรวมในหน้า "เอกสาร"
}
window.approveDoc = async function (id) {
  const d = State.documents.find((x) => x.id === id); if (!d) return;
  if (!confirm("อนุมัติบิล " + (d.doc_no || "") + " (" + fmt(d.amount) + " ฿) ?")) return;
  const meta = parseMeta(d);
  meta.approved_by = (State.user.name || State.user.email || "");
  meta.approved_at = todayStr();
  delete meta.reject_reason; delete meta.rejected_by; delete meta.rejected_at;
  try {
    await api("/api/documents", "PUT", { ...docPayload(d), status: "approved", meta: JSON.stringify(meta) });
    toast("อนุมัติบิลแล้ว", "ok");
    await reloadDocs(d.module);
  } catch (err) { toast(err.message, "err"); }
};
window.rejectDoc = function (id) {
  const d = State.documents.find((x) => x.id === id); if (!d) return;
  const html = '<div class="field"><label>เหตุผลที่ยกเลิก/ปฏิเสธบิล ' + esc(d.doc_no || "") + '</label>' +
    '<textarea name="reason" rows="3" placeholder="เช่น เอกสารไม่ครบ / จำนวนเงินไม่ถูกต้อง / ไม่อยู่ในงบ" required></textarea></div>';
  openModal("ยกเลิก/ปฏิเสธบิล", html, async (fd) => {
    const reason = (fd.get("reason") || "").trim();
    if (!reason) throw new Error("กรุณาระบุเหตุผล");
    const meta = parseMeta(d);
    meta.reject_reason = reason;
    meta.rejected_by = (State.user.name || State.user.email || "");
    meta.rejected_at = todayStr();
    await api("/api/documents", "PUT", { ...docPayload(d), status: "rejected", meta: JSON.stringify(meta) });
    toast("ยกเลิก/ปฏิเสธบิลแล้ว", "ok");
    await reloadDocs(d.module);
  });
};
window.delDoc = async function (id) {
  if (!confirm("ลบเอกสารนี้?")) return;
  try {
    await api("/api/documents", "DELETE", { id }); toast("ลบเอกสารแล้ว");
    State.documents = await api("/api/documents");
    renderFinance();   // เอกสารทุกโมดูลรวมในหน้า "เอกสาร"
  } catch (err) { toast(err.message, "err"); }
};

// ================= ถ่ายใบเสร็จ → บันทึกค่าใช้จ่าย =================
window.openReceiptModal = function () {
  window._receiptImg = null;
  const html =
    '<div class="field"><label>ภาพใบเสร็จ <span style="color:var(--amber)">(จำเป็น)</span></label>' +
      '<input type="file" accept="image/*" id="rc-input" style="display:none">' +
      '<div id="rc-box" class="att-selfie-box"><i class="fa-solid fa-camera"></i><span>แตะเพื่อถ่าย หรืออัปโหลดภาพใบเสร็จ</span></div>' +
    '</div>' +
    field("ร้านค้า/ผู้ขาย", "party", "text", "") +
    field("รายการ/หมายเหตุ", "title", "text", "") +
    field("จำนวนเงิน (บาท)", "amount", "number", 0, "required") +
    field("วันที่", "doc_date", "date", todayStr());
  openModal("ถ่ายใบเสร็จ — บันทึกค่าใช้จ่าย", html, async (fd) => {
    if (!window._receiptImg) throw new Error("กรุณาถ่าย/อัปโหลดภาพใบเสร็จก่อน");
    const p = Object.fromEntries(fd.entries());
    const amount = Number(p.amount) || 0;
    await api("/api/documents", "POST", {
      module: "finance", doc_type: "expense_claim", prefix: "EX",
      title: p.title || "ค่าใช้จ่าย", party: p.party || "", doc_date: p.doc_date || todayStr(),
      status: "pending", vat: 0,
      items: JSON.stringify([{ d: p.title || "ค่าใช้จ่าย", q: 1, p: amount }]),
      receipt: window._receiptImg, detail: "บันทึกจากการถ่ายใบเสร็จ",
    });
    toast("บันทึกค่าใช้จ่ายจากใบเสร็จแล้ว", "ok");
    window._receiptImg = null;
    State.documents = await api("/api/documents");
    State.finSub = "expense"; renderFinance();
  });
  const inp = document.getElementById("rc-input");
  const box = document.getElementById("rc-box");
  if (box && inp) {
    box.onclick = () => inp.click();
    inp.addEventListener("change", (ev) => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 700; let w = img.width, h = img.height;
          if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
          else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
          const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          window._receiptImg = cv.toDataURL("image/jpeg", 0.6);
          box.classList.add("has"); box.innerHTML = '<img src="' + window._receiptImg + '"/>';
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
  }
};

// ================= พิมพ์เอกสาร (Print) =================
const COMPANY = {
  name: "Intelligent local media startUP",
  th: "สื่อท้องถิ่นอัจฉริยะ startUP",
  addr: "องค์กรสื่อท้องถิ่นอัจฉริยะ",
  tax: "เลขประจำตัวผู้เสียภาษี: —",
  contact: "โทร: — · อีเมล: —",
};
// ชื่อองค์กรบนเอกสารพิมพ์ = ชื่อองค์กรปัจจุบัน (ถ้าไม่มีใช้ชื่อระบบ)
function coName() { return (State.orgName && State.orgName.trim()) || COMPANY.name; }
const DOC_EN = {
  quotation: "QUOTATION", invoice: "INVOICE", receipt: "RECEIPT", tax_invoice: "TAX INVOICE",
  pr: "PURCHASE REQUISITION", po: "PURCHASE ORDER", gr: "GOODS RECEIPT NOTE",
  payment_voucher: "PAYMENT VOUCHER", expense_claim: "EXPENSE CLAIM",
  media_request: "MEDIA REQUEST FORM", promo_request: "PROMOTION REQUEST", event_request: "EVENT REQUEST", campaign_report: "CAMPAIGN REPORT",
};

function bahtText(amount) {
  amount = Math.round((Number(amount) || 0) * 100) / 100;
  const baht = Math.floor(amount);
  const satang = Math.round((amount - baht) * 100);
  const num = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
  const unit = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
  function readGroup(str) {
    let r = ""; const len = str.length;
    for (let i = 0; i < len; i++) {
      const dgt = +str[i]; const pos = len - 1 - i;
      if (dgt === 0) continue;
      if (pos === 0 && dgt === 1 && len > 1) r += "เอ็ด";
      else if (pos === 1 && dgt === 2) r += "ยี่" + unit[1];
      else if (pos === 1 && dgt === 1) r += unit[1];
      else r += num[dgt] + unit[pos];
    }
    return r;
  }
  function readNumber(n) {
    n = String(+n);
    if (n === "0") return "ศูนย์";
    const groups = [];
    while (n.length > 6) { groups.push(n.slice(-6)); n = n.slice(0, -6); }
    groups.push(n);
    let out = "";
    for (let i = groups.length - 1; i >= 0; i--) {
      const v = +groups[i];
      if (v > 0) out += readGroup(String(v));
      if (i > 0) out += "ล้าน";
    }
    return out;
  }
  let text = readNumber(String(baht)) + "บาท";
  text += satang > 0 ? readNumber(String(satang)) + "สตางค์" : "ถ้วน";
  return text;
}

window.closeDocPrint = function () { const el = document.getElementById("doc-print"); if (el) el.remove(); };

window.printDoc = function (id) {
  const d = State.documents.find((x) => x.id === id); if (!d) return;
  const cfg = DOC_TYPES[d.doc_type] || { label: d.doc_type, money: true };
  const en = DOC_EN[d.doc_type] || "";
  let items = parseItems(d);
  const isMoney = cfg.money;
  if (isMoney && !items.length && d.amount) items = [{ d: d.title || "-", q: 1, p: d.amount }];
  const sub = items.reduce((s, it) => s + (Number(it.q) || 0) * (Number(it.p) || 0), 0);
  const hasVat = Number(d.vat) === 1;
  const vatAmt = hasVat ? Math.round(sub * 0.07 * 100) / 100 : 0;
  const total = Math.round((sub + vatAmt) * 100) / 100 || (Number(d.amount) || 0);

  const itemRows = items.length
    ? items.map((it, i) =>
        '<tr><td style="text-align:center">' + (i + 1) + '</td><td>' + esc(it.d || "-") + '</td>' +
        '<td style="text-align:center">' + (it.q != null ? it.q : "-") + '</td>' +
        '<td style="text-align:right">' + fmt(Number(it.p) || 0) + '</td>' +
        '<td style="text-align:right">' + fmt(Math.round((Number(it.q) || 0) * (Number(it.p) || 0) * 100) / 100) + '</td></tr>').join("")
    : '<tr><td colspan="5" style="text-align:center;color:#888">' + esc(d.title || "-") + '</td></tr>';

  const meta = parseMeta(d);
  const metaFields = DOC_FIELDS[d.doc_type];
  let bodyBlock;
  if (isMoney) {
    bodyBlock = '<table class="dp-items"><thead><tr><th style="width:40px">ลำดับ</th><th>รายละเอียด</th><th style="width:70px">จำนวน</th><th style="width:100px">ราคา/หน่วย</th><th style="width:110px">จำนวนเงิน (฿)</th></tr></thead>' +
      '<tbody>' + itemRows + '</tbody></table>' +
      '<div class="dp-totals"><table>' +
        '<tr><td>รวมเป็นเงิน</td><td>' + fmt(Math.round(sub * 100) / 100) + ' ฿</td></tr>' +
        (hasVat ? '<tr><td>ภาษีมูลค่าเพิ่ม 7%</td><td>' + fmt(vatAmt) + ' ฿</td></tr>' : '') +
        '<tr class="grand"><td>จำนวนเงินรวมทั้งสิ้น</td><td>' + fmt(total) + ' ฿</td></tr>' +
      '</table></div>' +
      '<div class="dp-bahttext">(' + bahtText(total) + ')</div>';
  } else if (metaFields) {
    bodyBlock = '<table class="dp-form">' + metaFields.map((f) => {
      let v = meta[f.n]; if (f.t === "number" && v) v = fmt(Number(v)) + (f.n === "budget" ? " ฿" : "");
      return '<tr><th>' + esc(f.l) + '</th><td>' + esc(v || "-") + '</td></tr>';
    }).join("") + '</table>' +
    (d.detail ? '<div class="dp-detailbox"><b>รายละเอียดเพิ่มเติม:</b> ' + esc(d.detail) + '</div>' : '');
  } else {
    bodyBlock = '<div class="dp-detailbox">' + esc(d.detail || "รายละเอียด: -") + '</div>';
  }

  const html =
    '<div class="dp-toolbar no-print"><button class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> พิมพ์ / บันทึก PDF</button>' +
    '<button class="btn btn-ghost" onclick="closeDocPrint()">ปิด</button></div>' +
    '<div class="dp-sheet"><div class="dp-paper">' +
      '<div class="dp-head">' +
        '<div class="dp-co"><div class="dp-co-name">' + esc(coName()) + '</div>' +
          '<div class="dp-co-sub">' + esc(COMPANY.th) + '</div>' +
          '<div class="dp-co-sub">' + esc(COMPANY.addr) + '</div>' +
          '<div class="dp-co-sub">' + esc(COMPANY.tax) + ' · ' + esc(COMPANY.contact) + '</div>' +
        '</div>' +
        '<div class="dp-title"><div class="dp-title-th">' + esc(cfg.label) + '</div>' +
          (en ? '<div class="dp-title-en">' + en + '</div>' : '') + '</div>' +
      '</div>' +
      '<div class="dp-meta">' +
        '<div><b>คู่ค้า/ลูกค้า:</b> ' + esc(d.party || "-") + '<br><b>เรื่อง:</b> ' + esc(d.title || "-") + '</div>' +
        '<div style="text-align:right"><b>เลขที่:</b> ' + esc(d.doc_no) + '<br><b>วันที่:</b> ' + esc(d.doc_date || "-") +
          (d.due_date ? '<br><b>ครบกำหนด/วันที่จัด:</b> ' + esc(d.due_date) : '') +
          '<br><b>สถานะ:</b> ' + (DOC_STATUS[d.status] || d.status) + (meta.reject_reason && d.status === "rejected" ? '<br><b>เหตุผลที่ปฏิเสธ:</b> ' + esc(meta.reject_reason) + (meta.rejected_by ? ' (' + esc(meta.rejected_by) + ')' : '') : (meta.approved_by && d.status === "approved" ? '<br><b>ผู้อนุมัติ:</b> ' + esc(meta.approved_by) : '')) + '</div>' +
      '</div>' +
      bodyBlock +
      (d.receipt ? '<div class="dp-receipt"><div class="dp-receipt-cap">ภาพใบเสร็จแนบ</div><img src="' + d.receipt + '"></div>' : '') +
      (d.detail && isMoney ? '<div class="dp-note"><b>หมายเหตุ:</b> ' + esc(d.detail) + '</div>' : '') +
      '<div class="dp-sign">' +
        '<div><div class="dp-sign-line"></div>ผู้จัดทำเอกสาร</div>' +
        '<div><div class="dp-sign-line"></div>ผู้มีอำนาจอนุมัติ</div>' +
        (['receipt', 'payment_voucher'].includes(d.doc_type) ? '<div><div class="dp-sign-line"></div>ผู้รับเงิน</div>' : '') +
      '</div>' +
      '<div class="dp-foot">ออกโดยระบบ ' + esc(coName()) + ' · พิมพ์เมื่อ ' + new Date().toLocaleString("th-TH") + '</div>' +
    '</div></div>';

  closeDocPrint();
  const wrap = document.createElement("div");
  wrap.id = "doc-print";
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
};

// ================= รายงานละเอียดรายฝ่าย (หัวหน้า / ผู้บริหารองค์กร / ผู้บริหารสูงสุด เท่านั้น) =================
function canPrintReport() {
  const u = State.user || {};
  const role = String(u.role || "").toLowerCase().trim();
  return !!(State.isSuper || isFreelanceOrg() || role === "head" || role === "executive" || role === "org_admin");
}
// แสดง/ซ่อนปุ่มพิมพ์รายงานตามสิทธิ์ (เรียกทุกครั้งที่เปลี่ยนหน้า)
function syncReportButtons() {
  const ok = canPrintReport();
  document.querySelectorAll(".rep-btn").forEach((b) => b.classList.toggle("hidden", !ok));
  const eq = document.getElementById("btn-equip-report");
  if (eq) eq.style.display = ok ? "" : "none";
}
const REPORT_KIND = {
  hr:        { t: "รายงานบุคคล (HR)",            en: "HR REPORT" },
  finance:   { t: "รายงานการเงิน",                en: "FINANCE REPORT" },
  marketing: { t: "รายงานการตลาด",                en: "MARKETING REPORT" },
  equipment: { t: "รายงานทรัพย์สิน & ห้องปฏิบัติการ", en: "ASSET & LAB REPORT" },
  tasks:     { t: "รายงานงานผลิต (Operations)",   en: "OPERATIONS REPORT" },
  social:    { t: "รายงานโซเชียล & คอนเทนต์",      en: "SOCIAL REPORT" },
  ai:        { t: "รายงานวิเคราะห์คอนเทนต์ด้วย AI", en: "AI CONTENT ANALYSIS REPORT" },
};
window.openDeptReport = function (kind) {
  if (!canPrintReport()) return toast("เฉพาะหัวหน้าฝ่าย ผู้บริหารองค์กร และผู้บริหารสูงสุดเท่านั้นที่พิมพ์รายงานได้", "warn");
  const now = new Date();
  const _u = State.user || {};
  const _lock = null;  // หัวหน้าฝ่ายพิมพ์รายงานได้เต็มองค์กรเหมือนผู้บริหาร (จำกัดที่ระดับองค์กรอยู่แล้ว)
  const deptPick = (kind === "tasks")
    ? selectField("เลือกแผนก", "dept",
        (_lock ? [] : [{ v: "__all__", t: "ทุกแผนก" }]).concat(
          Object.keys(DEPT_LABEL).map((d) => ({ v: d, t: DEPT_LABEL[d] }))), _lock || "__all__")
    : "";
  const platPick = (kind === "ai" || kind === "social")
    ? selectField("แพลตฟอร์ม", "plat", [
        { v: "__all__", t: "ทุกแพลตฟอร์ม (รวม)" },
        { v: "fb", t: "Facebook" }, { v: "ig", t: "Instagram" },
        { v: "tt", t: "TikTok" }, { v: "yt", t: "YouTube" }, { v: "other", t: "อื่น ๆ" },
      ], "__all__")
    : "";
  const orgPick = ((kind === "ai" || kind === "social") && State.isSuper && !State.org && State.orgNames && Object.keys(State.orgNames).length)
    ? selectField("เลือกองค์กร", "org", [{ v: "__all__", t: "ทุกองค์กร (รวม)" }].concat(
        Object.keys(State.orgNames).map((c) => ({ v: c, t: State.orgNames[c] || c }))), "__all__")
    : "";
  const html =
    orgPick + deptPick + platPick +
    selectField("ช่วงเวลา", "preset", [
      { v: "week", t: "สัปดาห์นี้" }, { v: "lastweek", t: "สัปดาห์ที่แล้ว" },
      { v: "month", t: "เดือนนี้" }, { v: "lastmonth", t: "เดือนที่แล้ว" },
      { v: "year", t: "ปีนี้" }, { v: "custom", t: "กำหนดเอง" },
    ], kind === "ai" ? "week" : "month") +
    field("ตั้งแต่วันที่", "from", "date", monthStart(now)) +
    field("ถึงวันที่", "to", "date", todayStr());
  openModal("พิมพ์" + (REPORT_KIND[kind] ? REPORT_KIND[kind].t : "รายงาน"), html, async (fd) => {
    const dp = fd.get("dept"); const pl = fd.get("plat"); const og = fd.get("org");
    printDeptReport(kind, fd.get("from"), fd.get("to"), (dp && dp !== "__all__") ? dp : null, (pl && pl !== "__all__") ? pl : null, (og && og !== "__all__") ? og : null);
  });
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]');
  const tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "week") { const w = _weekRange(n); f = w.from; t = w.to; }
    else if (sel.value === "lastweek") { const lw = _weekRange(new Date(n.getTime() - 7 * 86400000)); f = lw.from; t = lw.to; }
    else if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "lastmonth") { const lm = new Date(n.getFullYear(), n.getMonth() - 1, 1); f = monthStart(lm); const d = new Date(monthStart(n)); d.setDate(d.getDate() - 1); t = d.toISOString().slice(0, 10); }
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
  // ตั้งค่าเริ่มต้นให้ตรง preset เริ่มต้น
  if (sel) sel.dispatchEvent(new Event("change"));
};

// ช่วงสัปดาห์ (จันทร์–อาทิตย์) ของวันที่กำหนด
function _weekRange(d) {
  const x = new Date(d); const dow = (x.getDay() + 6) % 7; // จันทร์=0
  const mon = new Date(x.getTime() - dow * 86400000);
  const sun = new Date(mon.getTime() + 6 * 86400000);
  return { from: mon.toISOString().slice(0, 10), to: sun.toISOString().slice(0, 10) };
}

// ตารางช่วยสร้างรายงาน
function _rtable(heads, rows, empty) {
  if (!rows.length) return '<div class="rp-empty">' + esc(empty || "ไม่มีข้อมูลในช่วงเวลานี้") + '</div>';
  return '<table class="dp-items"><thead><tr>' + heads.map((h) => '<th' + (h.a ? ' style="text-align:' + h.a + '"' : '') + '>' + esc(h.t) + '</th>').join("") + '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((c, i) => '<td' + (heads[i] && heads[i].a ? ' style="text-align:' + heads[i].a + '"' : '') + '>' + c + '</td>').join("") + '</tr>').join("") +
    '</tbody></table>';
}
function _rkpi(label, val, color) {
  return '<div class="rp-kpi"><div class="rp-kpi-v" style="color:' + (color || "#1f2a44") + '">' + val + '</div><div class="rp-kpi-l">' + esc(label) + '</div></div>';
}

window.printDeptReport = function (kind, from, to, deptFilter, platFilter, orgFilter) {
  if (!canPrintReport()) return toast("ไม่มีสิทธิ์พิมพ์รายงาน", "warn");
  from = from || "0000-01-01"; to = to || "9999-12-31";
  const inR = (ds) => ds && String(ds).slice(0, 10) >= from && String(ds).slice(0, 10) <= to;
  const K = REPORT_KIND[kind] || { t: "รายงาน", en: "REPORT" };
  // หัวหน้าฝ่าย → เห็นเฉพาะฝ่ายตน (ยกเว้นผู้บริหาร/super)
  const u = State.user || {};
  const scopeDept = null;  // หัวหน้าฝ่ายเห็นข้อมูลรายงานเต็มองค์กร (เหมือนผู้บริหาร)
  const _repOrg = orgFilter || State.org || "";              // org ที่รายงานนี้ครอบคลุม (ว่าง = รวมทุกองค์กร)
  const inOrg = (r) => !_repOrg || norm(r && r.org) === norm(_repOrg);  // กันข้อมูลข้ามองค์กรปนกัน
  let kpis = "", body = "";

  if (kind === "hr") {
    let emps = _arr(State.employees).filter(inOrg);
    if (scopeDept) emps = emps.filter((e) => norm(e.dept) === scopeDept);
    if (deptFilter) emps = emps.filter((e) => (e.dept || "other") === deptFilter);
    const ids = new Set(emps.map((e) => e.id));
    const att = _arr(State.attendance).filter((a) => inOrg(a) && inR(a.work_date) && (!scopeDept || ids.has(a.emp_id)));
    const lv = _arr(State.leave).filter((l) => inOrg(l) && inR(l.start_date) && (!scopeDept || ids.has(l.emp_id)));
    const late = att.filter((a) => a.check_in && a.check_in > "09:00").length;
    const checkedIn = new Set(att.filter((a) => a.check_in).map((a) => a.emp_id)).size;   // จำนวนคนที่เช็คอิน (รวมมาสาย)
    const totalH = att.reduce((x, a) => x + (Number(a.hours) || 0), 0);
    kpis = _rkpi("พนักงานทั้งหมด", emps.length + " คน") + _rkpi("เช็คอินแล้ว", checkedIn + "/" + emps.length + " คน", "#2563eb") +
           _rkpi("มาสาย", late + " ครั้ง", late ? "#dc2626" : "#16a34a") + _rkpi("ชั่วโมงรวม", hoursText(totalH), "#7c3aed");
    // สรุปตามฝ่าย
    const byDept = {};
    emps.forEach((e) => { const d = e.dept || "-"; byDept[d] = (byDept[d] || 0) + 1; });
    // รายบุคคล
    const perEmp = emps.map((e) => {
      const my = att.filter((a) => a.emp_id === e.id);
      const myLate = my.filter((a) => a.check_in && a.check_in > "09:00").length;
      const myH = my.reduce((x, a) => x + (Number(a.hours) || 0), 0);
      const myLv = lv.filter((l) => l.emp_id === e.id).reduce((x, l) => x + (Number(l.days) || 0), 0);
      return [ '<b>' + esc(e.name) + '</b>', esc(HR_DEPT[e.dept] || e.dept || "-"), esc(e.position || "-"),
               my.length + '', myLate + '', hoursText(myH), myLv + '' ];
    });
    body =
      '<h3 class="rp-h">จำนวนพนักงานตามฝ่าย</h3>' +
      _rtable([{t:"ฝ่าย"},{t:"จำนวน (คน)",a:"right"}], Object.keys(byDept).map((d) => [esc(HR_DEPT[d] || d), byDept[d] + ""]), "ไม่มีพนักงาน") +
      '<h3 class="rp-h">สรุปรายบุคคล (ลงเวลา / สาย / ชั่วโมง / วันลา)</h3>' +
      _rtable([{t:"พนักงาน"},{t:"ฝ่าย"},{t:"ตำแหน่ง"},{t:"ลงเวลา",a:"center"},{t:"สาย",a:"center"},{t:"ชั่วโมงรวม",a:"right"},{t:"วันลา",a:"center"}], perEmp) +
      '<h3 class="rp-h">รายการลาในช่วงเวลา</h3>' +
      _rtable([{t:"พนักงาน"},{t:"ประเภท"},{t:"ช่วงวันที่"},{t:"วัน",a:"center"},{t:"สถานะ"}],
        lv.map((l) => [esc(l.emp_name || "-"), esc(l.leave_type || "-"), esc(l.start_date) + " - " + esc(l.end_date), (l.days || 0) + "", esc(l.status || "-")]));
  }

  else if (kind === "finance") {
    const fin = _arr(State.documents).filter((d) => inOrg(d) && d.module === "finance" && inR(d.doc_date));
    const paidOk = (d) => ["paid", "approved", "done"].includes(d.status);
    const inc = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && paidOk(d));
    const exp = fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && paidOk(d));
    const sInc = inc.reduce((x, d) => x + (Number(d.amount) || 0), 0);
    const sExp = exp.reduce((x, d) => x + (Number(d.amount) || 0), 0);
    const pend = fin.filter((d) => d.status === "pending");
    kpis = _rkpi("รายรับรวม", fmt(Math.round(sInc)) + " ฿", "#16a34a") + _rkpi("รายจ่ายรวม", fmt(Math.round(sExp)) + " ฿", "#d97706") +
           _rkpi("กำไรสุทธิ (ไม่รวมงบลงทุน)", fmt(Math.round(sInc - sExp)) + " ฿", sInc - sExp >= 0 ? "#2563eb" : "#dc2626") + _rkpi("รออนุมัติ", pend.length + " ฉบับ", pend.length ? "#d97706" : "#16a34a");
    const byType = {};
    fin.forEach((d) => { const k = d.doc_type || "-"; byType[k] = byType[k] || { n: 0, a: 0 }; byType[k].n++; byType[k].a += Number(d.amount) || 0; });
    const docRow = (d) => [esc(d.doc_no || "-"), esc((DOC_TYPES[d.doc_type] && DOC_TYPES[d.doc_type].label) || d.doc_type), esc(d.doc_date || "-"),
                           esc(d.title || "-"), esc(d.party || "-"), fmt(Math.round(Number(d.amount) || 0)), esc(d.status || "-")];
    const H = [{t:"เลขที่"},{t:"ประเภท"},{t:"วันที่"},{t:"รายการ"},{t:"คู่ค้า"},{t:"จำนวนเงิน",a:"right"},{t:"สถานะ"}];
    body =
      '<h3 class="rp-h">สรุปตามประเภทเอกสาร</h3>' +
      _rtable([{t:"ประเภท"},{t:"จำนวน",a:"center"},{t:"มูลค่ารวม",a:"right"}],
        Object.keys(byType).map((k) => [esc((DOC_TYPES[k] && DOC_TYPES[k].label) || k), byType[k].n + "", fmt(Math.round(byType[k].a)) + " ฿"])) +
      '<h3 class="rp-h">รายรับ (' + inc.length + ' รายการ)</h3>' + _rtable(H, inc.map(docRow)) +
      '<h3 class="rp-h">รายจ่าย (' + exp.length + ' รายการ)</h3>' + _rtable(H, exp.map(docRow)) +
      '<h3 class="rp-h">เอกสารรออนุมัติ (' + pend.length + ' รายการ)</h3>' + _rtable(H, pend.map(docRow), "ไม่มีเอกสารค้างอนุมัติ");
  }

  else if (kind === "marketing") {
    const mkt = _arr(State.documents).filter((d) => inOrg(d) && d.module === "marketing" && inR(d.doc_date));
    const camps = _arr(State.campaigns).filter(inOrg);
    const views = camps.reduce((x, c) => x + (Number(c.total_views) || 0), 0);
    const pend = mkt.filter((d) => d.status === "pending");
    kpis = _rkpi("แคมเปญทั้งหมด", camps.length + "") + _rkpi("ยอดวิวรวม", fmt(views), "#2563eb") +
           _rkpi("เอกสารการตลาด", mkt.length + " ฉบับ", "#7c3aed") + _rkpi("รออนุมัติ", pend.length + "", pend.length ? "#d97706" : "#16a34a");
    body =
      '<h3 class="rp-h">ผลแคมเปญ</h3>' +
      _rtable([{t:"แคมเปญ"},{t:"ช่องทาง"},{t:"ยอดวิว",a:"right"},{t:"สถานะ"}],
        camps.map((c) => [esc(c.name || c.id), esc(c.channel || "-"), fmt(Number(c.total_views) || 0), esc(c.status || "-")])) +
      '<h3 class="rp-h">เอกสาร/คำขอฝ่ายการตลาด</h3>' +
      _rtable([{t:"เลขที่"},{t:"ประเภท"},{t:"วันที่"},{t:"เรื่อง"},{t:"ผู้เกี่ยวข้อง"},{t:"สถานะ"}],
        mkt.map((d) => [esc(d.doc_no || "-"), esc((DOC_TYPES[d.doc_type] && DOC_TYPES[d.doc_type].label) || d.doc_type), esc(d.doc_date || "-"), esc(d.title || "-"), esc(d.party || "-"), esc(d.status || "-")]));
  }

  else if (kind === "equipment") {
    const eq = _arr(State.equipment).filter(inOrg);
    const bk = _arr(State.bookings).filter((b) => inOrg(b) && inR(b.start_date));
    const mt = _arr(State.maintenance).filter((m) => inOrg(m) && inR(m.report_date || m.created_at));
    const avail = eq.filter((e) => e.status === "Available").length;
    const inuse = eq.filter((e) => e.status === "In-Use").length;
    const value = eq.reduce((x, e) => x + (Number(e.price) || 0), 0);
    kpis = _rkpi("อุปกรณ์ทั้งหมด", eq.length + " ชิ้น") + _rkpi("พร้อมใช้", avail + "", "#16a34a") +
           _rkpi("กำลังใช้งาน", inuse + "", "#2563eb") + _rkpi("มูลค่ารวม", fmt(Math.round(value)) + " ฿", "#7c3aed");
    body =
      '<h3 class="rp-h">รายการอุปกรณ์</h3>' +
      _rtable([{t:"รหัส"},{t:"ชื่ออุปกรณ์"},{t:"ประเภท"},{t:"สถานะ"},{t:"กำหนดคืน"}],
        eq.map((e) => [esc(e.id || "-"), esc(e.name || "-"), esc(e.category || "-"), esc(e.status || "-"), esc(e.due_date || "-")])) +
      '<h3 class="rp-h">การจองในช่วงเวลา</h3>' +
      _rtable([{t:"อุปกรณ์"},{t:"ผู้จอง"},{t:"ตั้งแต่"},{t:"ถึง"},{t:"สถานะ"}],
        bk.map((b) => { const e = eq.find((x) => x.id === b.equipment_id); return [esc(e ? e.name : b.equipment_id), esc(b.booking_user || "-"), esc(b.start_date || "-"), esc(b.end_date || "-"), esc(b.status || "-")]; })) +
      '<h3 class="rp-h">งานซ่อมบำรุง</h3>' +
      _rtable([{t:"อุปกรณ์"},{t:"อาการ/รายละเอียด"},{t:"วันที่แจ้ง"},{t:"สถานะ"}],
        mt.map((m) => [esc(m.equipment_name || m.equipment_id || "-"), esc(m.issue || m.detail || "-"), esc(m.report_date || "-"), esc(m.status || "-")]), "ไม่มีงานซ่อมบำรุง");
  }

  else if (kind === "tasks") {
    let tk = _arr(State.tasks).filter(inOrg);
    if (scopeDept) tk = tk.filter((t) => norm(t.dept) === scopeDept);
    if (deptFilter) tk = tk.filter((t) => (t.dept || "") === deptFilter);
    const inPeriod = tk.filter((t) => inR(t.created_at) || inR(t.due_date) || inR(t.done_at));
    const done = inPeriod.filter((t) => t.status === "done");
    const overdue = inPeriod.filter((t) => t.status !== "done" && t.due_date && t.due_date < todayStr());
    kpis = _rkpi("งานทั้งหมด", inPeriod.length + "") + _rkpi("เสร็จสิ้น", done.length + "", "#16a34a") +
           _rkpi("เกินกำหนด", overdue.length + "", overdue.length ? "#dc2626" : "#16a34a") +
           _rkpi("อัตราสำเร็จ", (inPeriod.length ? Math.round(done.length * 100 / inPeriod.length) : 0) + "%", "#2563eb");
    const byStatus = {};
    inPeriod.forEach((t) => { const k = t.status || "-"; byStatus[k] = (byStatus[k] || 0) + 1; });
    const stLabel = (k) => { const c = STATUS_COL.find((x) => x.key === k); return c ? c.label : k; };
    const row = (t) => [ '<b>' + esc(t.title) + '</b>', esc(DEPT_LABEL[t.dept] || t.dept || "-"), esc(t.assignee || "-"),
                         esc(stLabel(t.status)), esc(taskTime(t.created_at) || "-"), esc(t.due_date || "-"), esc(taskTime(t.done_at) || "-") ];
    const H = [{t:"งาน"},{t:"แผนก"},{t:"ผู้รับผิดชอบ"},{t:"สถานะ"},{t:"เวลาสั่งงาน"},{t:"กำหนดส่ง"},{t:"เวลาเสร็จ"}];
    body =
      '<h3 class="rp-h">สรุปตามสถานะ</h3>' +
      _rtable([{t:"สถานะ"},{t:"จำนวน",a:"right"}], Object.keys(byStatus).map((k) => [esc(stLabel(k)), byStatus[k] + ""])) +
      '<h3 class="rp-h">รายการงานทั้งหมด</h3>' + _rtable(H, inPeriod.map(row)) +
      '<h3 class="rp-h">งานเกินกำหนด</h3>' + _rtable(H, overdue.map(row), "ไม่มีงานเกินกำหนด");
  }

  else if (kind === "ai") {
    const an = _arr(State.analyses).filter((a) => inR(a.created_at) && (!platFilter || a.platform === platFilter) && (!orgFilter || norm(a.org) === norm(orgFilter)))
      .sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    const n = an.length;
    const avgScore = n ? Math.round(an.reduce((x, a) => x + (Number(a.overall_score) || 0), 0) / n) : 0;
    const avgEr = n ? Math.round(an.reduce((x, a) => x + (Number(a.engagement_rate) || 0), 0) / n * 100) / 100 : 0;
    const sentArr = an.map((a) => a.result && a.result.sentiment && Number(a.result.sentiment.positive)).filter((v) => v || v === 0);
    const avgSent = sentArr.length ? Math.round(sentArr.reduce((x, v) => x + v, 0) / sentArr.length) : 0;
    const vpArr = an.map((a) => (a.vp && (a.vp.items || a.vp.scores)) ? Math.round(Number(a.vp.total) || 0) : null).filter((v) => v !== null);
    const avgVp = vpArr.length ? Math.round(vpArr.reduce((x, v) => x + v, 0) / vpArr.length) : null;
    kpis = _rkpi("โพสต์ที่วิเคราะห์", n + " โพสต์") +
           _rkpi("คะแนนเฉลี่ย", avgScore + "/100", avgScore >= 70 ? "#16a34a" : avgScore >= 40 ? "#d97706" : "#dc2626") +
           _rkpi("VP Score เฉลี่ย", avgVp === null ? "-" : avgVp + "%", avgVp === null ? "#64748b" : avgVp >= 70 ? "#16a34a" : avgVp >= 50 ? "#d97706" : "#dc2626") +
           _rkpi("ER เฉลี่ย", avgEr + "%", "#2563eb");

    // สรุปตามแพลตฟอร์ม
    const byP = {};
    an.forEach((a) => { const k = a.platform || "-"; byP[k] = byP[k] || { n: 0, sc: 0, er: 0 }; byP[k].n++; byP[k].sc += Number(a.overall_score) || 0; byP[k].er += Number(a.engagement_rate) || 0; });

    // ตารางรวม
    const listRows = an.map((a) => {
      const st = a.result && a.result.sentiment;
      return [ esc((a.created_at || "").replace("T", " ").slice(0, 16)),
        esc((typeof PLATFORM_LABEL !== "undefined" && PLATFORM_LABEL[a.platform]) || (PLAT_LABEL && PLAT_LABEL[a.platform]) || a.platform || "-"),
        '<span style="word-break:break-all;font-size:10.5px">' + esc(a.url || "-") + '</span>',
        '<b>' + (Number(a.overall_score) || 0) + '</b>',
        a.vp && a.vp.total !== undefined ? (Math.round(Number(a.vp.total) || 0) + "%") : "-",
        (Number(a.engagement_rate) || 0) + "%",
        st ? (Number(st.positive) || 0) + "%" : "-" ];
    });

    // รายละเอียดเชิงลึกรายโพสต์ (จุดแข็ง/ควรปรับ/คำแนะนำ)
    const ul = (arr) => Array.isArray(arr) && arr.length ? '<ul style="margin:4px 0 0 16px;padding:0">' + arr.map((x) => '<li>' + esc(x) + '</li>').join("") + '</ul>' : '<span style="color:#94a3b8">-</span>';
    const detail = an.map((a, i) => {
      const r = a.result || {};
      const st = r.sentiment || {};
      return '<div class="ai-rep-item">' +
        '<div class="ai-rep-head"><b>' + (i + 1) + '. ' + esc((typeof PLATFORM_LABEL !== "undefined" && PLATFORM_LABEL[a.platform]) || a.platform || "-") + '</b>' +
          ' <span style="color:#64748b">· คะแนน ' + (Number(a.overall_score) || 0) + '/100 · ER ' + (Number(a.engagement_rate) || 0) + '% · ' + esc((a.created_at || "").replace("T", " ").slice(0, 16)) + '</span></div>' +
        '<div class="ai-rep-url">' + esc(a.url || "-") + '</div>' +
        (r.summary ? '<p style="margin:6px 0">' + esc(r.summary) + '</p>' : "") +
        (a.vp && Array.isArray(a.vp.items) && a.vp.items.length
          ? '<div style="margin:6px 0;font-size:11px"><b>VP Score ' + Math.round(Number(a.vp.total) || 0) + '%:</b> ' +
              a.vp.items.map((it) => esc(it.name) + " " + it.score + (it.weight ? "(w" + it.weight + ")" : "")).join(" · ") + '</div>'
          : "") +
        '<table class="dp-form" style="margin-top:6px">' +
          (r.vp_insight ? '<tr><th>วิเคราะห์คุณค่า (VP)</th><td colspan="3">' + esc(r.vp_insight) + '</td></tr>' : "") +
          (r.metrics_insight ? '<tr><th>อ่านสถิติ</th><td colspan="3">' + esc(r.metrics_insight) + '</td></tr>' : "") +
          (r.audience_fit ? '<tr><th>ตรงกลุ่มเป้าหมาย</th><td colspan="3">' + esc(r.audience_fit) + '</td></tr>' : "") +
          '<tr><th>จุดแข็ง</th><td colspan="3">' + ul(r.strengths) + '</td></tr>' +
          '<tr><th>จุดที่ควรปรับ</th><td colspan="3">' + ul(r.weaknesses) + '</td></tr>' +
          '<tr><th>คำแนะนำ</th><td colspan="3">' + ul(r.recommendations) + '</td></tr>' +
          '<tr><th>ความรู้สึกผู้ชม</th><td colspan="3">บวก ' + (Number(st.positive) || 0) + '% · กลาง ' + (Number(st.neutral) || 0) + '% · ลบ ' + (Number(st.negative) || 0) + '%</td></tr>' +
        '</table></div>';
    }).join("") || '<div class="rp-empty">ยังไม่มีผลวิเคราะห์ในช่วงเวลานี้</div>';

    body =
      '<h3 class="rp-h">สรุปตามแพลตฟอร์ม</h3>' +
      _rtable([{t:"แพลตฟอร์ม"},{t:"จำนวนโพสต์",a:"center"},{t:"คะแนนเฉลี่ย",a:"center"},{t:"ER เฉลี่ย",a:"right"}],
        Object.keys(byP).map((k) => [ esc((typeof PLATFORM_LABEL !== "undefined" && PLATFORM_LABEL[k]) || k),
          byP[k].n + "", Math.round(byP[k].sc / byP[k].n) + "", (Math.round(byP[k].er / byP[k].n * 100) / 100) + "%" ])) +
      '<h3 class="rp-h">รายการวิเคราะห์ทั้งหมด (' + n + ')</h3>' +
      _rtable([{t:"เวลา"},{t:"แพลตฟอร์ม"},{t:"URL"},{t:"คะแนน",a:"center"},{t:"VP",a:"center"},{t:"ER",a:"center"},{t:"บวก",a:"center"}], listRows) +
      '<h3 class="rp-h">ผลวิเคราะห์เชิงลึกรายโพสต์</h3>' + detail;
  }

  else { // social
    const an = _arr(State.analyses).filter((a) => inR(a.created_at) && (!platFilter || a.platform === platFilter) && (!orgFilter || norm(a.org) === norm(orgFilter)));
    const mv = (a, k) => Number((a.metrics || {})[k]) || 0;
    const totV = an.reduce((x, a) => x + mv(a, "views"), 0);
    const totL = an.reduce((x, a) => x + mv(a, "likes"), 0);
    const avgEr = an.length ? (an.reduce((x, a) => x + (Number(a.engagement_rate) || 0), 0) / an.length) : 0;
    kpis = _rkpi("โพสต์ที่วิเคราะห์", an.length + "") + _rkpi("ยอดวิวรวม", fmt(totV), "#2563eb") +
           _rkpi("ไลก์รวม", fmt(totL), "#7c3aed") + _rkpi("ER เฉลี่ย", (Math.round(avgEr * 100) / 100) + "%", "#16a34a");
    body = '<h3 class="rp-h">ผลวิเคราะห์คอนเทนต์</h3>' +
      _rtable([{t:"วันที่"},{t:"แพลตฟอร์ม"},{t:"ยอดวิว",a:"right"},{t:"ไลก์",a:"right"},{t:"คอมเมนต์",a:"right"},{t:"แชร์",a:"right"},{t:"ER",a:"right"}],
        an.map((a) => [esc((a.created_at || "").slice(0, 10)), esc((PLAT_LABEL && PLAT_LABEL[a.platform]) || a.platform || "-"),
          fmt(mv(a, "views")), fmt(mv(a, "likes")), fmt(mv(a, "comments")), fmt(mv(a, "shares")), (Number(a.engagement_rate) || 0) + "%"]));
  }

  let scopeNote = scopeDept ? ' · ขอบเขต: ฝ่าย ' + esc(DEPT_LABEL[u.dept] || HR_DEPT[u.dept] || u.dept) : "";
  if (deptFilter) scopeNote += ' · เฉพาะฝ่าย/แผนก: ' + esc(HR_DEPT[deptFilter] || DEPT_LABEL[deptFilter] || deptFilter);
  if (platFilter) scopeNote += ' · เฉพาะแพลตฟอร์ม: ' + esc((PLAT_LABEL && PLAT_LABEL[platFilter]) || platFilter);
  if (orgFilter) scopeNote += ' · เฉพาะองค์กร: ' + esc(orgLabel(orgFilter));
  const html =
    '<div class="dp-toolbar no-print"><button class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> พิมพ์ / บันทึก PDF</button>' +
    '<button class="btn btn-ghost" onclick="closeDocPrint()">ปิด</button></div>' +
    '<div class="dp-sheet"><div class="dp-paper">' +
      '<div class="dp-head"><div class="dp-co"><div class="dp-co-name">' + esc(coName()) + '</div><div class="dp-co-sub">' + esc(COMPANY.th) + '</div></div>' +
        '<div class="dp-title"><div class="dp-title-th">' + esc(K.t) + '</div><div class="dp-title-en">' + esc(K.en) + '</div></div></div>' +
      '<div class="dp-meta"><div><b>ช่วงเวลา:</b> ' + esc(from) + ' ถึง ' + esc(to) + scopeNote + '</div>' +
        '<div style="text-align:right"><b>พิมพ์เมื่อ:</b> ' + new Date().toLocaleString("th-TH") + '<br><b>โดย:</b> ' + esc((State.user && (State.user.name || State.user.email)) || "-") + '</div></div>' +
      '<div class="rp-kpis">' + kpis + '</div>' +
      body +
      '<div class="dp-sign"><div><div class="dp-sign-line"></div>ผู้จัดทำรายงาน</div><div><div class="dp-sign-line"></div>ผู้บริหาร</div></div>' +
      '<div class="dp-foot">รายงานนี้สร้างโดยระบบ ' + esc(coName()) + '</div>' +
    '</div></div>';

  closeDocPrint();
  const wrap = document.createElement("div");
  wrap.id = "doc-print";
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
};

// ---------- แท็บ "รายงานสรุปรวม" ในหน้า HR ----------
function renderHRSummary() {
  const box = document.getElementById("hr-report-panel");
  if (!box) return;
  if (!canPrintReport()) { box.innerHTML = '<div class="empty">เฉพาะหัวหน้าฝ่าย ผู้บริหารองค์กร และผู้บริหารสูงสุดเท่านั้น</div>'; return; }
  const emps = _hrScopeList();
  const ids = new Set(emps.map((e) => e.id));
  const att = _arr(State.attendance).filter((a) => ids.has(a.emp_id));
  const lv = _arr(State.leave).filter((l) => ids.has(l.emp_id));
  const late = att.filter((a) => a.check_in && a.check_in > "09:00").length;
  const totalH = att.reduce((x, a) => x + (Number(a.hours) || 0), 0);
  const pendLv = lv.filter((l) => l.status === "pending").length;
  const showSalary = canEditHR();
  const payroll = emps.reduce((x, e) => x + (Number(e.salary) || 0), 0);

  // สรุปตามฝ่าย
  const byDept = {};
  emps.forEach((e) => {
    const d = e.dept || "other";
    byDept[d] = byDept[d] || { n: 0, salary: 0, late: 0, hours: 0, leave: 0 };
    byDept[d].n++; byDept[d].salary += Number(e.salary) || 0;
    const my = att.filter((a) => a.emp_id === e.id);
    byDept[d].hours += my.reduce((x, a) => x + (Number(a.hours) || 0), 0);
    byDept[d].late += my.filter((a) => a.check_in && a.check_in > "09:00").length;
    byDept[d].leave += lv.filter((l) => l.emp_id === e.id).reduce((x, l) => x + (Number(l.days) || 0), 0);
  });

  // อันดับพนักงานตามคะแนนรวม
  const ranked = emps.map((e) => {
    const M = computeMetrics(e);
    const overall = Math.round((M[0] + M[1] + M[2] + M[3] + M[4] + M[5] + M[6] + M[7]) / 8);
    const my = att.filter((a) => a.emp_id === e.id);
    return { e, overall, risk: M[9], days: new Set(my.map((a) => a.work_date)).size,
             late: my.filter((a) => a.check_in && a.check_in > "09:00").length,
             hours: my.reduce((x, a) => x + (Number(a.hours) || 0), 0) };
  }).sort((a, b) => b.overall - a.overall);

  const stat = (ic, icon, n, label) =>
    '<div class="stat"><div class="stat-ic ' + ic + '"><i class="fa-solid ' + icon + '"></i></div>' +
    '<div class="stat-info"><b style="font-size:20px">' + n + '</b><span>' + label + '</span></div></div>';

  const deptRows = Object.keys(byDept).map((d) => {
    const g = byDept[d];
    return '<tr style="border-left:4px solid ' + (DEPT_COLOR[d] || "#94a3b8") + '">' +
      '<td><b>' + esc(HR_DEPT[d] || d) + '</b></td><td style="text-align:center">' + g.n + '</td>' +
      '<td style="text-align:right">' + hoursText(g.hours) + '</td>' +
      '<td style="text-align:center">' + (g.late ? '<b style="color:#dc2626">' + g.late + '</b>' : '0') + '</td>' +
      '<td style="text-align:center">' + g.leave + '</td>' +
      (showSalary ? '<td style="text-align:right">' + fmt(g.salary) + ' ฿</td>' : '') + '</tr>';
  }).join("") || '<tr><td colspan="6" class="empty">ไม่มีข้อมูล</td></tr>';

  const rankRows = ranked.map((r, i) => {
    const c = r.overall >= 70 ? "#16a34a" : r.overall >= 50 ? "#d97706" : "#dc2626";
    return '<tr><td style="text-align:center">' + (i + 1) + '</td>' +
      '<td><b>' + esc(r.e.name) + '</b><div class="emp-pos">' + esc(HR_DEPT[r.e.dept] || r.e.dept || "-") + '</div></td>' +
      '<td style="text-align:center"><b style="color:' + c + '">' + r.overall + '</b></td>' +
      '<td style="text-align:center">' + r.days + '</td>' +
      '<td style="text-align:center">' + (r.late ? '<b style="color:#dc2626">' + r.late + '</b>' : '0') + '</td>' +
      '<td style="text-align:right">' + hoursText(r.hours) + '</td>' +
      '<td style="text-align:center">' + (r.risk > 60 ? '<span class="leave-pill lv-rejected">เสี่ยงสูง</span>' : r.risk > 40 ? '<span class="leave-pill lv-pending">เฝ้าระวัง</span>' : '<span class="leave-pill lv-approved">ปกติ</span>') + '</td>' +
      '<td style="text-align:center"><button class="btn btn-ghost" onclick="openEmpReport(\'' + esc(r.e.id) + '\')"><i class="fa-solid fa-file-arrow-down"></i> รายงาน</button></td></tr>';
  }).join("") || '<tr><td colspan="8" class="empty">ไม่มีพนักงาน</td></tr>';

  box.innerHTML =
    '<div class="stat-grid">' +
      stat("blue", "fa-users", emps.length, "พนักงานทั้งหมด") +
      stat("violet", "fa-clock", hoursText(totalH), "ชั่วโมงทำงานรวม") +
      stat("amber", "fa-user-clock", late, "มาสาย (ครั้ง)") +
      stat("green", "fa-plane-departure", pendLv, "คำขอลารออนุมัติ") +
      (showSalary ? stat("blue", "fa-money-check-dollar", fmt(payroll) + " ฿", "ยอดเงินเดือนรวม") : "") +
    '</div>' +
    '<div class="doc-create" style="margin:14px 0">' +
      '<button class="btn btn-primary" onclick="openHRReport()"><i class="fa-solid fa-file-arrow-down"></i> พิมพ์รายงาน (ภาพรวม / รายบุคคล)</button>' +
      '<button class="btn btn-ghost" onclick="printDeptReport(\'hr\', \'2000-01-01\', \'2999-12-31\')"><i class="fa-solid fa-print"></i> พิมพ์สรุปรวมทั้งหมด</button>' +
    '</div>' +
    '<div class="card"><h3><i class="fa-solid fa-layer-group"></i> สรุปตามฝ่าย</h3><div class="table-wrap">' +
      '<table class="data-table"><thead><tr><th>ฝ่าย</th><th style="text-align:center">คน</th><th style="text-align:right">ชั่วโมงรวม</th><th style="text-align:center">สาย</th><th style="text-align:center">วันลา</th>' +
      (showSalary ? '<th style="text-align:right">เงินเดือนรวม</th>' : '') + '</tr></thead><tbody>' + deptRows + '</tbody></table></div></div>' +
    '<div class="card" style="margin-top:14px"><h3><i class="fa-solid fa-ranking-star"></i> อันดับผลงานรายบุคคล</h3><div class="table-wrap">' +
      '<table class="data-table"><thead><tr><th style="text-align:center">#</th><th>พนักงาน</th><th style="text-align:center">คะแนนรวม</th><th style="text-align:center">วันทำงาน</th><th style="text-align:center">สาย</th><th style="text-align:right">ชั่วโมงรวม</th><th style="text-align:center">ความเสี่ยงลาออก</th><th></th></tr></thead><tbody>' +
      rankRows + '</tbody></table></div></div>';
}

// ---------- รายงาน HR: เลือกทั้งฝ่าย หรือ เจาะรายบุคคล ----------
function _hrScopeList() {
  const u = State.user || {};
  let emps = _arr(State.employees);
  // หัวหน้าฝ่ายเห็นพนักงานทั้งองค์กรในรายงาน (เหมือนผู้บริหาร)
  return emps;
}
window.openHRReport = function () {
  if (!canPrintReport()) return toast("เฉพาะหัวหน้าฝ่าย ผู้บริหารองค์กร และผู้บริหารสูงสุดเท่านั้นที่พิมพ์รายงานได้", "warn");
  const now = new Date();
  const emps = _hrScopeList().slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "th"));
  const u = State.user || {};
  const lockDept = null;   // หัวหน้าฝ่ายเลือกได้ทุกฝ่ายในรายงาน (เหมือนผู้บริหาร)
  // ฝ่ายที่เลือกได้ = ฝ่ายที่มีพนักงานจริงในขอบเขต
  const deptSet = [];
  emps.forEach((e) => { const d = e.dept || "other"; if (deptSet.indexOf(d) < 0) deptSet.push(d); });
  const deptOpts = (lockDept ? [] : [{ v: "__all__", t: "ทุกฝ่าย" }]).concat(
    deptSet.map((d) => ({ v: d, t: (HR_DEPT[d] || d) + " (" + emps.filter((e) => (e.dept || "other") === d).length + " คน)" })));
  const empOpts = (list) => [{ v: "__all__", t: "ภาพรวม (ทั้งฝ่ายที่เลือก)" }].concat(
    list.map((e) => ({ v: e.id, t: e.name + " — " + (HR_DEPT[e.dept] || e.dept || "-") })));
  const html =
    selectField("เลือกฝ่าย", "dept", deptOpts, lockDept || "__all__") +
    selectField("รูปแบบรายงาน", "emp", empOpts(emps), "__all__") +
    selectField("ช่วงเวลา", "preset", [
      { v: "month", t: "เดือนนี้" }, { v: "lastmonth", t: "เดือนที่แล้ว" },
      { v: "year", t: "ปีนี้" }, { v: "all", t: "ทั้งหมด" }, { v: "custom", t: "กำหนดเอง" },
    ], "month") +
    field("ตั้งแต่วันที่", "from", "date", monthStart(now)) +
    field("ถึงวันที่", "to", "date", todayStr());
  openModal("พิมพ์รายงานบุคคล (HR)", html, async (fd) => {
    const who = fd.get("emp");
    const dp = fd.get("dept");
    if (who === "__all__") printDeptReport("hr", fd.get("from"), fd.get("to"), dp === "__all__" ? null : dp);
    else printEmployeeReport(who, fd.get("from"), fd.get("to"));
  });
  // เปลี่ยนฝ่าย → กรองรายชื่อพนักงานในช่อง "รูปแบบรายงาน" อัตโนมัติ
  const dSel = document.querySelector('#modal-form select[name="dept"]');
  const eSel = document.querySelector('#modal-form select[name="emp"]');
  if (dSel && eSel) dSel.addEventListener("change", () => {
    const list = dSel.value === "__all__" ? emps : emps.filter((e) => (e.dept || "other") === dSel.value);
    eSel.innerHTML = empOpts(list).map((o) => '<option value="' + esc(o.v) + '">' + esc(o.t) + '</option>').join("");
  });
  if (lockDept && dSel) dSel.dispatchEvent(new Event("change"));
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]');
  const tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "lastmonth") { const lm = new Date(n.getFullYear(), n.getMonth() - 1, 1); f = monthStart(lm); const d = new Date(monthStart(n)); d.setDate(d.getDate() - 1); t = d.toISOString().slice(0, 10); }
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else if (sel.value === "all") { f = "2000-01-01"; t = "2999-12-31"; }
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
};
// เปิดรายงานรายบุคคลตรงจากการ์ดพนักงาน
window.openEmpReport = function (empId) {
  if (!canPrintReport()) return toast("ไม่มีสิทธิ์พิมพ์รายงาน", "warn");
  const e = empById(empId); if (!e) return;
  const now = new Date();
  const html =
    selectField("ช่วงเวลา", "preset", [
      { v: "month", t: "เดือนนี้" }, { v: "lastmonth", t: "เดือนที่แล้ว" },
      { v: "year", t: "ปีนี้" }, { v: "all", t: "ทั้งหมด" }, { v: "custom", t: "กำหนดเอง" },
    ], "month") +
    field("ตั้งแต่วันที่", "from", "date", monthStart(now)) +
    field("ถึงวันที่", "to", "date", todayStr());
  openModal("รายงานรายบุคคล: " + e.name, html, async (fd) => {
    printEmployeeReport(empId, fd.get("from"), fd.get("to"));
  });
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]');
  const tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "lastmonth") { const lm = new Date(n.getFullYear(), n.getMonth() - 1, 1); f = monthStart(lm); const d = new Date(monthStart(n)); d.setDate(d.getDate() - 1); t = d.toISOString().slice(0, 10); }
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else if (sel.value === "all") { f = "2000-01-01"; t = "2999-12-31"; }
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
};

// ---------- รายงานเจาะลึกรายบุคคล ----------
window.printEmployeeReport = function (empId, from, to) {
  if (!canPrintReport()) return toast("ไม่มีสิทธิ์พิมพ์รายงาน", "warn");
  const e = empById(empId);
  if (!e) return toast("ไม่พบข้อมูลพนักงาน", "err");
  from = from || "0000-01-01"; to = to || "9999-12-31";
  const inR = (ds) => ds && String(ds).slice(0, 10) >= from && String(ds).slice(0, 10) <= to;

  const att = _arr(State.attendance).filter((a) => a.emp_id === e.id && inR(a.work_date))
    .sort((a, b) => String(a.work_date).localeCompare(String(b.work_date)));
  const lv = _arr(State.leave).filter((l) => l.emp_id === e.id && inR(l.start_date))
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  const tk = _arr(State.tasks).filter((t) => norm(t.assignee) === norm(e.name));
  const tkIn = tk.filter((t) => inR(t.created_at) || inR(t.due_date) || inR(t.done_at));
  const pv = _arr(State.documents).filter((d) => d.doc_type === "payment_voucher" && (d.detail || "").indexOf("payroll:" + e.id + ":") >= 0 && inR(d.doc_date));

  const days = new Set(att.map((a) => a.work_date)).size;
  const late = att.filter((a) => a.check_in && a.check_in > "09:00");
  const totalH = att.reduce((x, a) => x + (Number(a.hours) || 0), 0);
  const avgH = days ? totalH / days : 0;
  const leaveDays = lv.reduce((x, l) => x + (Number(l.days) || 0), 0);
  const doneN = tkIn.filter((t) => t.status === "done").length;
  const M = computeMetrics(e);
  const overall = Math.round((M[0] + M[1] + M[2] + M[3] + M[4] + M[5] + M[6] + M[7]) / 8);
  const showSalary = canEditHR();

  const kpis =
    _rkpi("วันที่มาทำงาน", days + " วัน", "#2563eb") +
    _rkpi("ชั่วโมงรวม", hoursText(totalH), "#7c3aed") +
    _rkpi("มาสาย", late.length + " ครั้ง", late.length ? "#dc2626" : "#16a34a") +
    _rkpi("คะแนนรวม", overall + "/100", overall >= 70 ? "#16a34a" : overall >= 50 ? "#d97706" : "#dc2626");

  const profile =
    '<table class="dp-form">' +
      '<tr><th>ชื่อ-สกุล</th><td>' + esc(e.name) + '</td><th>รหัสพนักงาน</th><td>' + esc(e.id) + '</td></tr>' +
      '<tr><th>ตำแหน่ง</th><td>' + esc(e.position || "-") + '</td><th>ฝ่าย</th><td>' + esc(HR_DEPT[e.dept] || e.dept || "-") +
        ((e.depts || "").split(",").filter(Boolean).length ? " (+ " + esc(e.depts.split(",").filter(Boolean).map((d) => HR_DEPT[d] || d).join(", ")) + ")" : "") + '</td></tr>' +
      '<tr><th>อีเมล</th><td>' + esc(e.email || "-") + '</td><th>โทรศัพท์</th><td>' + esc(e.phone || "-") + '</td></tr>' +
      '<tr><th>วันเริ่มงาน</th><td>' + esc(e.start_date || "-") + '</td><th>ประเภทการจ้าง</th><td>' + esc(EMP_TYPE[e.employment_type] || e.employment_type || "-") + '</td></tr>' +
      '<tr><th>โควตาลา</th><td>' + (e.leave_quota || 0) + ' วัน/ปี · ใช้ไป ' + leaveDays + ' วัน</td>' +
        '<th>เงินเดือน</th><td>' + (showSalary ? fmt(e.salary) + ' ฿ ' + (e.employment_type === "freelance" ? "/วัน" : "/เดือน") : "— (ปกปิด)") + '</td></tr>' +
    '</table>';

  const attRows = att.map((a) => [
    esc(a.work_date), esc(a.check_in || "-"), esc(a.check_out || "-"), hoursText(a.hours),
    (a.check_in && a.check_in > "09:00") ? '<b style="color:#dc2626">สาย</b>' : 'ปกติ',
    esc([a.site, a.weather, a.device].filter(Boolean).join(" · ") || "-"),
  ]);
  const lvRows = lv.map((l) => [esc(l.start_date), esc(l.end_date), esc(LEAVE_TYPE[l.leave_type] || l.leave_type || "-"),
    (l.days || 0) + "", esc(l.reason || "-"), esc(LEAVE_STATUS[l.status] || l.status || "-")]);
  const tkRows = tkIn.map((t) => [ '<b>' + esc(t.title) + '</b>', esc(DEPT_LABEL[t.dept] || t.dept || "-"),
    esc((STATUS_COL.find((x) => x.key === t.status) || {}).label || t.status || "-"),
    esc(taskTime(t.created_at) || "-"), esc(t.due_date || "-"), esc(taskTime(t.done_at) || "-") ]);
  const mRows = METRICS.map((m, i) => {
    const v = M[i];
    const good = m.key === "turnover" ? v <= 50 : v >= 70;
    const warn = m.key === "turnover" ? v <= 70 : v >= 50;
    return [ esc(m.label), esc(m.full), '<b style="color:' + (good ? "#16a34a" : warn ? "#d97706" : "#dc2626") + '">' + v + '</b>',
      '<div style="background:#e2e8f0;border-radius:6px;height:9px;width:120px"><div style="background:' + (good ? "#16a34a" : warn ? "#d97706" : "#dc2626") + ';height:9px;border-radius:6px;width:' + v + '%"></div></div>' ];
  });
  const pvRows = pv.map((d) => [esc(d.doc_no || "-"), esc(d.doc_date || "-"), esc((d.detail || "").split("@")[1] || "-"),
    fmt(Math.round(Number(d.amount) || 0)) + " ฿", esc(d.status || "-")]);

  const body =
    '<h3 class="rp-h">ข้อมูลพนักงาน</h3>' + profile +
    '<h3 class="rp-h">สรุปการทำงานในช่วงเวลา</h3>' +
    '<table class="dp-form">' +
      '<tr><th>วันที่มาทำงาน</th><td>' + days + ' วัน</td><th>ชั่วโมงรวม</th><td>' + hoursText(totalH) + '</td></tr>' +
      '<tr><th>ชั่วโมงเฉลี่ย/วัน</th><td>' + hoursText(avgH) + '</td><th>มาสาย</th><td>' + late.length + ' ครั้ง</td></tr>' +
      '<tr><th>วันลา</th><td>' + leaveDays + ' วัน (' + lv.length + ' คำขอ)</td><th>งานที่รับผิดชอบ</th><td>' + tkIn.length + ' งาน · เสร็จ ' + doneN + ' งาน</td></tr>' +
    '</table>' +
    '<h3 class="rp-h">บันทึกลงเวลารายวัน (' + att.length + ' รายการ)</h3>' +
    _rtable([{t:"วันที่"},{t:"เข้า"},{t:"ออก"},{t:"รวมเวลา"},{t:"สถานะ"},{t:"สถานที่ · อากาศ · อุปกรณ์"}], attRows, "ไม่มีบันทึกลงเวลาในช่วงนี้") +
    '<h3 class="rp-h">ประวัติการลา</h3>' +
    _rtable([{t:"ตั้งแต่"},{t:"ถึง"},{t:"ประเภท"},{t:"วัน",a:"center"},{t:"เหตุผล"},{t:"สถานะ"}], lvRows, "ไม่มีการลาในช่วงนี้") +
    '<h3 class="rp-h">งานที่รับผิดชอบ</h3>' +
    _rtable([{t:"งาน"},{t:"แผนก"},{t:"สถานะ"},{t:"เวลาสั่งงาน"},{t:"กำหนดส่ง"},{t:"เวลาเสร็จ"}], tkRows, "ไม่มีงานในช่วงนี้") +
    '<h3 class="rp-h">ผลประเมินอัตโนมัติ 10 ด้าน (จากข้อมูลการทำงานจริง)</h3>' +
    _rtable([{t:"ด้าน"},{t:"รายละเอียด"},{t:"คะแนน",a:"center"},{t:"ระดับ"}], mRows) +
    (showSalary ? '<h3 class="rp-h">ประวัติการจ่ายเงินเดือน</h3>' +
      _rtable([{t:"เลขที่"},{t:"วันที่จ่าย"},{t:"เวลาจ่าย"},{t:"จำนวนเงิน",a:"right"},{t:"สถานะ"}], pvRows, "ยังไม่มีการจ่ายเงินเดือนในช่วงนี้") : "");

  const html =
    '<div class="dp-toolbar no-print"><button class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> พิมพ์ / บันทึก PDF</button>' +
    '<button class="btn btn-ghost" onclick="closeDocPrint()">ปิด</button></div>' +
    '<div class="dp-sheet"><div class="dp-paper">' +
      '<div class="dp-head"><div class="dp-co"><div class="dp-co-name">' + esc(coName()) + '</div><div class="dp-co-sub">' + esc(COMPANY.th) + '</div></div>' +
        '<div class="dp-title"><div class="dp-title-th">รายงานรายบุคคล</div><div class="dp-title-en">EMPLOYEE REPORT</div></div></div>' +
      '<div class="dp-meta"><div><b>พนักงาน:</b> ' + esc(e.name) + ' · <b>ช่วงเวลา:</b> ' + esc(from) + ' ถึง ' + esc(to) + '</div>' +
        '<div style="text-align:right"><b>พิมพ์เมื่อ:</b> ' + new Date().toLocaleString("th-TH") + '<br><b>โดย:</b> ' + esc((State.user && (State.user.name || State.user.email)) || "-") + '</div></div>' +
      '<div class="rp-kpis">' + kpis + '</div>' +
      body +
      '<div class="dp-sign"><div><div class="dp-sign-line"></div>หัวหน้าฝ่าย</div><div><div class="dp-sign-line"></div>ผู้บริหาร</div></div>' +
      '<div class="dp-foot">รายงานนี้สร้างโดยระบบ ' + esc(coName()) + ' — ข้อมูลคำนวณจากบันทึกการทำงานจริง</div>' +
    '</div></div>';

  closeDocPrint();
  const wrap = document.createElement("div");
  wrap.id = "doc-print";
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
};

// ================= พิมพ์รายงานสรุป (เลือกช่วงวันที่) =================
function monthStart(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }
window.openReportModal = function () {
  const now = new Date();
  const from = monthStart(now), to = todayStr();
  const html =
    selectField("ช่วงเวลา", "preset", [
      { v: "month", t: "เดือนนี้" }, { v: "lastmonth", t: "เดือนที่แล้ว" },
      { v: "year", t: "ปีนี้" }, { v: "custom", t: "กำหนดเอง" },
    ], "month") +
    field("ตั้งแต่วันที่", "from", "date", from) +
    field("ถึงวันที่", "to", "date", to);
  openModal("พิมพ์รายงานสรุปองค์กร", html, async (fd) => {
    printReport(fd.get("from"), fd.get("to"));
  });
  // เปลี่ยน preset → เติมวันที่อัตโนมัติ
  const sel = document.querySelector('#modal-form select[name="preset"]');
  const fEl = document.querySelector('#modal-form input[name="from"]');
  const tEl = document.querySelector('#modal-form input[name="to"]');
  if (sel) sel.addEventListener("change", () => {
    const n = new Date(); let f = "", t = todayStr();
    if (sel.value === "month") f = monthStart(n);
    else if (sel.value === "lastmonth") { const lm = new Date(n.getFullYear(), n.getMonth() - 1, 1); f = monthStart(lm); t = monthStart(n); const d = new Date(t); d.setDate(d.getDate() - 1); t = d.toISOString().slice(0, 10); }
    else if (sel.value === "year") f = n.getFullYear() + "-01-01";
    else return;
    if (fEl) fEl.value = f; if (tEl) tEl.value = t;
  });
};

window.printReport = function (from, to) {
  from = from || "0000-01-01"; to = to || "9999-12-31";
  const inRange = (ds) => ds && ds >= from && ds <= to;
  const _O = State.org || "";                       // องค์กรที่กำลังดู (ว่าง = super admin ดูรวมทุกองค์กร)
  const inOrg = (r) => !_O || norm(r && r.org) === norm(_O);  // กรองให้เหลือเฉพาะองค์กรนี้
  const fin = State.documents.filter((d) => inOrg(d) && d.module === "finance" && inRange(d.doc_date));
  const done = ["paid", "approved", "done"];
  const income = fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && done.includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
  const expense = fin.filter((d) => EXPENSE_TYPES.includes(d.doc_type) && done.includes(d.status)).reduce((s, d) => s + (d.amount || 0), 0);
  const net = income - expense;

  // สรุปตามประเภทเอกสาร
  const byType = {};
  fin.forEach((d) => { const k = d.doc_type; if (!byType[k]) byType[k] = { n: 0, amt: 0 }; byType[k].n++; byType[k].amt += (d.amount || 0); });
  const typeRows = Object.keys(byType).map((k) =>
    '<tr><td>' + (DOC_TYPES[k] ? DOC_TYPES[k].label : k) + '</td><td style="text-align:center">' + byType[k].n + '</td><td style="text-align:right">' + fmt(Math.round(byType[k].amt)) + ' ฿</td></tr>').join("") || '<tr><td colspan="3" style="text-align:center;color:#888">ไม่มีเอกสารในช่วงนี้</td></tr>';

  // รายรับรายวัน
  const byDate = {};
  fin.filter((d) => INCOME_TYPES.includes(d.doc_type) && done.includes(d.status)).forEach((d) => { byDate[d.doc_date] = (byDate[d.doc_date] || 0) + (d.amount || 0); });
  const dayRows = Object.keys(byDate).sort().map((k) => '<tr><td>' + esc(k) + '</td><td style="text-align:right">' + fmt(Math.round(byDate[k])) + ' ฿</td></tr>').join("") || '<tr><td colspan="2" style="text-align:center;color:#888">-</td></tr>';

  // HR ในช่วง
  const att = State.attendance.filter((a) => inOrg(a) && inRange(a.work_date));
  const lateN = att.filter((a) => a.check_in && a.check_in > "09:00").length;
  const leaveN = State.leave.filter((l) => inOrg(l) && (inRange(l.start_date) || inRange(l.end_date))).length;
  const tasksDone = State.tasks.filter((t) => inOrg(t) && t.status === "done").length;

  const kpi = (label, val, color) => '<div class="rp-kpi"><div class="rp-kpi-v" style="color:' + (color || "#1f2a44") + '">' + val + '</div><div class="rp-kpi-l">' + label + '</div></div>';

  const html =
    '<div class="dp-toolbar no-print"><button class="btn btn-primary" onclick="window.print()"><i class="fa-solid fa-print"></i> พิมพ์ / บันทึก PDF</button>' +
    '<button class="btn btn-ghost" onclick="closeDocPrint()">ปิด</button></div>' +
    '<div class="dp-sheet"><div class="dp-paper">' +
      '<div class="dp-head"><div class="dp-co"><div class="dp-co-name">' + esc(coName()) + '</div><div class="dp-co-sub">' + esc(COMPANY.th) + '</div></div>' +
        '<div class="dp-title"><div class="dp-title-th">รายงานสรุปองค์กร</div><div class="dp-title-en">SUMMARY REPORT</div></div></div>' +
      '<div class="dp-meta"><div><b>ช่วงเวลา:</b> ' + esc(from) + ' ถึง ' + esc(to) + '</div><div style="text-align:right"><b>พิมพ์เมื่อ:</b> ' + new Date().toLocaleString("th-TH") + '</div></div>' +
      '<div class="rp-kpis">' +
        kpi("รายรับรวม", fmt(Math.round(income)) + " ฿", "#16a34a") +
        kpi("รายจ่ายรวม", fmt(Math.round(expense)) + " ฿", "#d97706") +
        kpi("กำไรสุทธิ (ไม่รวมงบลงทุน)", fmt(Math.round(net)) + " ฿", net >= 0 ? "#2563eb" : "#dc2626") +
        kpi("เอกสารการเงิน", fin.length + " ฉบับ") +
      '</div>' +
      '<h3 class="rp-h">สรุปเอกสารตามประเภท</h3>' +
      '<table class="dp-items"><thead><tr><th>ประเภทเอกสาร</th><th style="width:90px;text-align:center">จำนวน</th><th style="width:140px;text-align:right">มูลค่ารวม</th></tr></thead><tbody>' + typeRows + '</tbody></table>' +
      '<div class="rp-2col">' +
        '<div><h3 class="rp-h">รายรับประจำวัน</h3><table class="dp-items"><thead><tr><th>วันที่</th><th style="text-align:right">รายรับ</th></tr></thead><tbody>' + dayRows + '</tbody></table></div>' +
        '<div><h3 class="rp-h">สรุป HR / งาน</h3><table class="dp-form">' +
          '<tr><th>เช็คอินแล้ว (คน)</th><td>' + new Set(att.filter((a) => a.check_in).map((a) => a.emp_id)).size + ' คน · ' + att.length + ' ครั้ง</td></tr>' +
          '<tr><th>มาสาย</th><td>' + lateN + ' ครั้ง</td></tr>' +
          '<tr><th>คำขอลา</th><td>' + leaveN + ' รายการ</td></tr>' +
          '<tr><th>งานที่เสร็จสิ้น (สะสม)</th><td>' + tasksDone + ' งาน</td></tr>' +
        '</table></div>' +
      '</div>' +
      '<div class="dp-sign"><div><div class="dp-sign-line"></div>ผู้จัดทำรายงาน</div><div><div class="dp-sign-line"></div>ผู้บริหาร</div></div>' +
      '<div class="dp-foot">รายงานนี้สร้างโดยระบบ ' + esc(coName()) + '</div>' +
    '</div></div>';

  closeDocPrint();
  const wrap = document.createElement("div");
  wrap.id = "doc-print";
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
};
