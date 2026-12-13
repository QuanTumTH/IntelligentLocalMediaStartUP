---
name: shotth-enterprise
description: ดูแล พัฒนา และแก้ปัญหาระบบ ShotTH Enterprise (Cloudflare Pages + Pages Functions + D1 + Google Sign-in + Gemini) แบบหลายองค์กร ใช้เมื่อผู้ใช้พูดถึง ShotTH, shotth.pages.dev, องค์กร Time Young / Freelance (RUB JOB+OOFU) / HŌME PRODUCTION, การสำรองข้อมูล D1, รีเซ็ตรหัสผ่าน Freelance, รวม/แยกองค์กร, รายงานการเงิน, dashboard สรุปผล หรือแก้บั๊กหน้าเว็บ/ล็อกอิน
---

# ShotTH Enterprise — คู่มือดูแลระบบ

## สถาปัตยกรรม
- Frontend: `public/index.html`, `public/app.js` (ไฟล์เดียว ~4,700 บรรทัด), `public/styles.css`, `public/_headers`
- Backend: `functions/api/*.js` (Pages Functions) + `functions/_shared/auth.js` (JWT HS256, PBKDF2), `functions/_shared/trash.js` (soft delete)
- DB: Cloudflare D1 ชื่อ `shotth_enterprise` binding `DB` — schema ใน `schema-all.sql`
- AI: Google Gemini (วิเคราะห์คอนเทนต์ / อ่านภาพ Insights / อ่านใบเสร็จ)
- แผน: Cloudflare Workers Paid (5 USD/เดือน) — แผนฟรีเคยโควตา D1 read เต็ม

## Multi-tenant
- ทุกตารางมีคอลัมน์ `org`: `a`=Time Young, `b`=Freelance (RUB JOB+OOFU รวมกัน 28 ส.ค. 2569), `d`=HŌME PRODUCTION (`c` ยุบแล้ว)
- super admin: `users.org='a/b/c/d'` หรืออยู่ใน `ADMIN_EMAILS`/`SUPER_ADMINS` → middleware ให้ `data.isSuper`, `data.allOrg`
- ฝั่งหน้าเว็บ: `State.org`, `isFreelanceOrg()` = `State.org==="b"`
- **ทุกรายงาน/ตัวนับต้องกรองด้วย org** (เคยมีบั๊กรายงานการเงินนับซ้ำ 3 เท่า)

## การล็อกอิน
- org `b` (Freelance): อีเมล+รหัสผ่านเท่านั้น รหัสเริ่มต้น `1234` บังคับเปลี่ยนครั้งแรก, บล็อก Google; สร้างบัญชีอัตโนมัติจากตาราง `employees` ถ้ามีอีเมลตรง
- org อื่น: Google Sign-in เท่านั้น (เบราว์เซอร์ในแอป LINE/Facebook ใช้ไม่ได้ ต้องเปิด Chrome/Safari)
- `mustChange` ใช้เฉพาะ org = `'b'` พอดี (ไม่รวม super admin)

## งานดูแลที่ทำบ่อย (ผู้ใช้รันเองบนเครื่อง — sandbox ไม่มีสิทธิ์ Cloudflare)
```bash
# สำรองข้อมูลก่อนแตะฐานข้อมูลทุกครั้ง
npx wrangler d1 export shotth_enterprise --remote --output=backup-YYYY-MM-DD.sql

# รีเซ็ตรหัสผ่าน Freelance (กลับเป็น 1234) — ยกเว้นคนที่เปลี่ยนแล้ว
npx wrangler d1 execute shotth_enterprise --remote --command "UPDATE users SET password_hash='', must_change_pw=1 WHERE org='b' AND must_change_pw=1"

# deploy
npx wrangler pages deploy public
```
- หลังแก้ไฟล์หน้าเว็บ ต้องเพิ่มเลข cache-busting `?v=YYYYMMDDx` ใน `index.html` (มือถือแคชหนัก)
- อย่าใส่ migration ใน `_middleware.js` (รันทุก request = กินโควตา D1)

## วิเคราะห์ข้อมูลจาก backup
- ไฟล์ .sql ใหญ่ (~110 MB): โหลดด้วย Python `sqlite3.connect(':memory:').executescript(...)` (ไม่มี sqlite3 CLI)
- ใช้ backup ก่อนรวมองค์กร (`backup-2026-08-28-before-merge.sql`) ถ้าต้องการแยก RUB JOB/OOFU
- งบลงทุนที่จัดประเภทใหม่ (ยังไม่แก้ใน DB จริง): RC-0006, QT-0001, RC-0010, RC-0013

## กฎความปลอดภัยของข้อมูล
- ห้ามแตะฐานข้อมูลโดยไม่มี backup
- ห้าม commit `backup-*.sql`, `exports_*`, `dashboard_*.html`, `wrangler.toml` ขึ้น GitHub (ดู `.gitignore`)
- ลบข้อมูลใช้ soft delete (`trash`) เสมอ
