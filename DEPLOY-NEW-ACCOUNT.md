# คู่มือ Deploy — Intelligent local media startUP (บัญชี Cloudflare ใหม่ + หลายโดเมน)

เว็บแอปนี้ทำงานบน **Cloudflare Pages + Functions + D1 (ฐานข้อมูล) + Google OAuth**
ไม่มีเซิร์ฟเวอร์แยก ไม่มีค่าใช้จ่ายพื้นฐาน (ใช้ฟรีทีเออร์ Cloudflare ได้)

---

## เลือกรูปแบบก่อน (สำคัญ)

**แบบ A — 4 องค์กรแยกกัน (แนะนำสำหรับ 4 โดเมนคนละเจ้า)**
สร้าง **4 โปรเจกต์ Pages** แต่ละอันมี **D1 ของตัวเอง** และ **โดเมนของตัวเอง**
→ ข้อมูลแยกกันสมบูรณ์ (พนักงาน/งาน/เอกสารของแต่ละโดเมนไม่ปนกัน)
→ ทำตามขั้นตอนด้านล่าง **ซ้ำ 4 รอบ** (เปลี่ยนชื่อโปรเจกต์/DB/โดเมนในแต่ละรอบ)

**แบบ B — แอปเดียว 4 โดเมนชี้มาที่เดียว (ข้อมูลชุดเดียวกัน)**
สร้าง **1 โปรเจกต์** แล้วผูก **4 Custom domain** เข้าโปรเจกต์เดียว
→ ทั้ง 4 โดเมนเห็นข้อมูลชุดเดียวกัน
→ ทำขั้นตอนด้านล่าง **รอบเดียว** แล้วเพิ่มโดเมนในข้อ 7

> ส่วนใหญ่ที่ต้องการ "ใช้กับ 4 domain" แบบแยกลูกค้า = เลือก **แบบ A**

---

## เตรียมเครื่อง (ครั้งเดียว)
1. ติดตั้ง Node.js (LTS) จาก https://nodejs.org
2. เปิด Terminal/PowerShell ที่โฟลเดอร์นี้
3. เข้าสู่ระบบบัญชี Cloudflare ใหม่:
   ```
   npx wrangler login
   ```

---

## ขั้นตอนต่อ 1 โปรเจกต์ (แบบ A ทำซ้ำ 4 รอบ)

### 1) ตั้งชื่อโปรเจกต์/ฐานข้อมูล
เลือกชื่อไม่ซ้ำ เช่น รอบที่ 1: PROJECT=`startup-1`, DB=`startup_db_1`

### 2) สร้างฐานข้อมูล D1
```
npx wrangler d1 create startup_db_1
```
จะได้ `database_id = "xxxxxxxx-...."` — **คัดลอกไว้**

### 3) ตั้งค่า wrangler.toml
คัดลอก `wrangler.toml.template` เป็น `wrangler.toml` แล้วแก้:
- `name` = `startup-1`
- `database_name` = `startup_db_1`
- `database_id` = ค่าที่ได้จากข้อ 2
- `GOOGLE_CLIENT_ID` = (ดูข้อ 6)
- `ADMIN_EMAILS` = อีเมลผู้บริหารเริ่มต้นของโดเมนนี้

### 4) สร้างตารางในฐานข้อมูล
```
npx wrangler d1 execute startup_db_1 --remote --file=./schema-all.sql
```

### 5) ตั้งค่าลับ (secrets)
```
npx wrangler pages secret put SESSION_SECRET --project-name startup-1
```
ใส่สตริงสุ่มยาว ๆ (เช่น เปิด https://www.random.org/strings/ หรือพิมพ์มั่ว 40+ ตัว)
ถ้าจะใช้ AI (วิเคราะห์คอนเทนต์/อ่านใบเสร็จ):
```
npx wrangler pages secret put GEMINI_API_KEY --project-name startup-1
```
(ขอคีย์ที่ https://aistudio.google.com/apikey)

### 6) ตั้งค่า Google OAuth (ให้ล็อกอินได้)
ที่ https://console.cloud.google.com → APIs & Services → Credentials
- สร้าง (หรือใช้ตัวเดิม) **OAuth 2.0 Client ID** ประเภท **Web application**
- **Authorized JavaScript origins** ใส่โดเมนของโปรเจกต์นี้ เช่น
  - `https://startup-1.pages.dev`
  - `https://โดเมนจริงของคุณ.com`  (ถ้ามี custom domain)
- คัดลอก **Client ID** ไปใส่ใน `wrangler.toml` (`GOOGLE_CLIENT_ID`)
> ใช้ Client ID เดียวกับหลายโดเมนได้ แค่เพิ่มทุกโดเมนใน Authorized origins

### 7) Deploy + ผูกโดเมน
```
npx wrangler pages deploy public --project-name startup-1
```
จากนั้นใน Cloudflare Dashboard → Workers & Pages → เลือกโปรเจกต์ → **Custom domains** → Add domain
(โดเมนต้องอยู่ใน Cloudflare หรือชี้ DNS มาที่ Cloudflare)

### 8) เข้าใช้งาน
เปิดโดเมน → ล็อกอินด้วย Google → อีเมลใน `ADMIN_EMAILS` จะเป็นผู้บริหารทันที
คนอื่นล็อกอินจะเป็นสถานะ "รออนุมัติ" → ผู้บริหารไปที่ HR › สิทธิ์ เพื่ออนุมัติ+กำหนดบทบาท/แผนก

---

## ทำซ้ำสำหรับโดเมนที่ 2, 3, 4 (แบบ A)
เปลี่ยนเป็น `startup-2/startup_db_2`, `startup-3/startup_db_3`, `startup-4/startup_db_4`
แต่ละรอบ: ตั้ง `wrangler.toml` ใหม่ → สร้าง D1 ใหม่ → schema → secrets → deploy → custom domain → เพิ่ม origin ใน Google OAuth

> เคล็ดลับ: ทำสำเนาโฟลเดอร์นี้ 4 ชุด (แต่ละชุดมี `wrangler.toml` ของตัวเอง) จะจัดการง่ายกว่า

---

## บทบาทผู้ใช้ในระบบ
- **executive (ผู้บริหาร)** — เห็น/จัดการทุกอย่าง, อนุมัติซ่อมอุปกรณ์, เพิ่ม/ลบอุปกรณ์
- **head (หัวหน้าฝ่าย)** — จัดการงาน/เอกสารเฉพาะแผนกตน (finance/marketing/creative/...) 
- **staff (ทีมงาน)** — เห็นข้อมูลของตัวเอง, ลงเวลา, ถ่ายใบเสร็จ, จองอุปกรณ์ (รออนุมัติ)

## ตัวแปรทั้งหมด
| ชื่อ | ที่ตั้ง | จำเป็น | หมายเหตุ |
|---|---|---|---|
| GOOGLE_CLIENT_ID | wrangler.toml [vars] | ✅ | สำหรับล็อกอิน Google |
| ADMIN_EMAILS | wrangler.toml [vars] | ✅ | อีเมลผู้บริหารเริ่มต้น (คั่นด้วย ,) |
| ALLOWED_DOMAIN / ALLOWED_EMAILS | wrangler.toml [vars] | ไม่ | จำกัดคนสมัคร (เว้นว่าง = ใครก็สมัครได้ รออนุมัติ) |
| SESSION_SECRET | secret | ✅ | สตริงสุ่มยาว ๆ เซ็น session |
| GEMINI_API_KEY | secret | ไม่ | ถ้าใช้ AI |
| OFFICE_LAT / OFFICE_LNG / OFFICE_RADIUS_M | [vars] | ไม่ | บังคับพิกัดลงเวลา (เว้นว่าง = ไม่บังคับ) |
| OFFICE_QR_TOKEN | [vars] | ไม่ | โทเค็น QR เช็คอิน (ค่าเริ่มต้นมีให้แล้ว) |

## แก้ปัญหาที่พบบ่อย
- **ล็อกอินขึ้น error 400/redirect_uri** → ยังไม่ได้เพิ่มโดเมนใน Authorized JavaScript origins (ข้อ 6)
- **disallowed_useragent** → เปิดจากเบราว์เซอร์ในแอป (Line/FB) — เปิดด้วย Chrome/Safari จริง
- **AI ใช้ไม่ได้ 429** → โควตา Gemini ฟรีเต็ม รอ 1 นาที หรือเปิด billing ในโปรเจกต์ของคีย์
- **ตารางไม่ครบ** → รัน schema-all.sql ซ้ำ (ปลอดภัย เป็น IF NOT EXISTS)
