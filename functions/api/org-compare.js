// ============================================================
// /api/org-compare — สรุปข้อมูลรวมทุกองค์กร เพื่อเปรียบเทียบพัฒนาการ  [เฉพาะ super admin]
//   GET → [{ org, name, headcount, income, expense, net, tasksTotal, tasksDone,
//            contentCount, vpAvg, punctual, present }]
// ============================================================
import { jsonResponse } from "../_shared/auth.js";

async function safeAll(env, sql) {
  try { const r = await env.DB.prepare(sql).all(); return r.results || []; }
  catch (e) { return []; }
}

export async function onRequest(context) {
  const { env, data, request } = context;
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405);
  if (!data.isSuper) return jsonResponse({ error: "เฉพาะผู้ดูแลระบบสูงสุดเท่านั้น" }, 403);
  if (!env.DB) return jsonResponse({ error: "ยังไม่ได้เชื่อมต่อฐานข้อมูล D1" }, 500);

  try {
    const orgsRow = await safeAll(env, "SELECT code, name FROM orgs ORDER BY code");
    const nameByCode = {};
    orgsRow.forEach((o) => { nameByCode[o.code] = o.name; });

    const emps = await safeAll(env, "SELECT org, dept, status FROM employees");
    const docs = await safeAll(env, "SELECT org, module, doc_type, status, amount FROM documents WHERE module='finance'");
    const tasks = await safeAll(env, "SELECT org, status FROM tasks");
    const att = await safeAll(env, "SELECT org, emp_id, check_in FROM attendance");
    const analyses = await safeAll(env, "SELECT org, url, platform, content_type, overall_score, engagement_rate, vp_json, created_by, created_at FROM content_analysis ORDER BY id DESC");
    const aiLog = await safeAll(env, "SELECT org, type, detail, created_by, created_at FROM ai_usage ORDER BY id DESC");

    const INCOME = new Set(["quotation", "invoice", "receipt", "tax_invoice"]);
    const EXPENSE = new Set(["pr", "po", "gr", "payment_voucher", "expense_claim"]);
    const paidOk = (s) => s === "paid" || s === "approved" || s === "done";

    // รวบรวม code ทั้งหมดที่พบจริง (เผื่อไม่มีใน orgs)
    const codes = new Set(orgsRow.map((o) => o.code));
    [emps, docs, tasks, att, analyses].forEach((arr) => arr.forEach((r) => { if (r.org) codes.add(r.org); }));

    const rows = [...codes].filter(Boolean).map((code) => {
      const e = emps.filter((x) => x.org === code);
      const d = docs.filter((x) => x.org === code);
      const t = tasks.filter((x) => x.org === code);
      const a = att.filter((x) => x.org === code);
      const an = analyses.filter((x) => x.org === code);
      const other = aiLog.filter((x) => x.org === code && x.type !== "content");   // อ่านใบเสร็จ/Insights

      const income = d.filter((x) => INCOME.has(x.doc_type) && paidOk(x.status)).reduce((s, x) => s + (Number(x.amount) || 0), 0);
      const expense = d.filter((x) => EXPENSE.has(x.doc_type) && paidOk(x.status)).reduce((s, x) => s + (Number(x.amount) || 0), 0);
      const late = a.filter((x) => x.check_in && x.check_in > "09:00").length;
      const present = new Set(a.filter((x) => x.check_in).map((x) => x.emp_id)).size;
      const punctual = a.length ? Math.round((1 - late / a.length) * 100) : 100;
      let vpSum = 0, vpN = 0;
      an.forEach((x) => {
        try { const v = JSON.parse(x.vp_json || "null"); if (v && v.total !== undefined && v.total !== null) { vpSum += Number(v.total) || 0; vpN++; } } catch (er) {}
      });

      return {
        org: code,
        name: nameByCode[code] || code,
        headcount: e.length,
        income, expense, net: income - expense,
        tasksTotal: t.length,
        tasksDone: t.filter((x) => x.status === "done").length,
        contentCount: an.length,
        aiUses: an.length + other.length,                    // รวมทุกชนิด (วิเคราะห์คอนเทนต์ + อ่านใบเสร็จ + อ่านภาพ Insights)
        aiCost: Math.round((an.length + other.length) * 2 * 100) / 100,   // ประเมิน 2 บาท/ครั้ง
        aiByType: {
          content: an.length,
          receipt: other.filter((x) => x.type === "receipt").length,
          insight: other.filter((x) => x.type === "insight").length,
        },
        aiItems: [
          ...an.map((x) => {
            let vpTotal = null;
            try { const v = JSON.parse(x.vp_json || "null"); if (v && v.total !== undefined && v.total !== null) vpTotal = Number(v.total) || 0; } catch (er) {}
            return { kind: "content", url: x.url || "", platform: x.platform || "", content_type: x.content_type || "",
                     score: Number(x.overall_score) || 0, er: Number(x.engagement_rate) || 0,
                     vp: vpTotal, by: x.created_by || "", at: x.created_at || "" };
          }),
          ...other.map((x) => ({ kind: x.type, url: "", platform: "", content_type: x.detail || "",
                     score: null, er: null, vp: null, by: x.created_by || "", at: x.created_at || "" })),
        ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 500),
        vpAvg: vpN ? Math.round(vpSum / vpN) : null,
        punctual,
        present,
      };
    }).sort((x, y) => y.net - x.net);

    return jsonResponse(rows);
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}
