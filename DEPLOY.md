# คู่มือ Deploy — ShotTH Enterprise → โปรเจกต์ `shotth`

## 🆕 อัปเดตล่าสุด: ระบบลงทะเบียน + อนุมัติสิทธิ์ (แก้ปัญหาคนอื่นเข้าไม่ได้)
เดิมระบบบล็อกทุกคนยกเว้นอีเมลใน ADMIN_EMAILS — แก้แล้ว ตอนนี้:
- **ใครก็ลงทะเบียนด้วย Google ได้** → ระบบสร้างบัญชีสถานะ **"รออนุมัติ"** (ยังเข้าใช้งานไม่ได้)
- ผู้สมัครเห็นหน้า **"รอการอนุมัติ"** + ปุ่มตรวจสอบสถานะ
- **คุณ (ผู้บริหาร) อนุมัติที่:** บุคคล (HR) → แท็บ **"คำขอ/สิทธิ์"** → เลือกบทบาท+แผนก → กด **อนุมัติ** (หรือ **ระงับ**)
- พอได้รับอนุมัติ ผู้สมัครกด "ตรวจสอบสถานะอีกครั้ง" ก็เข้าใช้งานได้ทันที

> ไม่ต้องแก้ฐานข้อมูล — ใช้คอลัมน์เดิม redeploy คำสั่งเดียวพอ:
```powershell
cd C:\Users\User\Desktop\Jason\ShotTH-Enterprise
npx wrangler pages deploy public --project-name shotth
```

### อยากจำกัดให้เฉพาะคนในองค์กรลงทะเบียนได้?
ตั้งใน Dashboard → Pages → shotth → Settings → Variables:
- `ALLOWED_DOMAIN` = เช่น `up.ac.th` (อนุญาตเฉพาะอีเมลโดเมนนี้), หรือ
- `ALLOWED_EMAILS` = รายชื่ออีเมลคั่นด้วยจุลภาค
- ถ้าไม่ตั้ง = เปิดให้ใครก็ลงทะเบียนได้ (แต่ยังต้องผ่านการอนุมัติอยู่ดี)

---


## 🆕 อัปเดตล่าสุด: ระบบลงเวลาเข้า-ออกงานด้วยมือถือ (self-service)
ในแท็บ **บุคคล (HR) → ลงเวลา** มีการ์ด "ลงเวลาของฉัน": นาฬิกาเรียลไทม์ + ปุ่มใหญ่
**เช็คอิน/เช็คเอาท์** จับเวลาจริง พร้อม **บันทึกพิกัด GPS** และ **สแกน QR ที่ออฟฟิศ**
(การยืนยัน GPS/QR เป็นการ "บันทึกสถานะ" ไม่บล็อกการลงเวลา หัวหน้าเห็นว่าใครลงในพื้นที่/ยืนยัน QR)

**คอลัมน์ GPS/QR เพิ่มในตาราง attendance บน D1 ให้แล้ว** เหลือ redeploy:
```powershell
cd C:\Users\User\Desktop\Jason\ShotTH-Enterprise
npx wrangler pages deploy public --project-name shotth
```

### การผูกบัญชี Google กับพนักงาน (เพื่อให้ลงเวลาเองได้)
พนักงานจะลงเวลาเองได้เมื่ออีเมล Google ที่ล็อกอินตรงกับข้อมูลพนักงาน — ตั้งได้ 2 ทาง:
- ในแอป: **บุคคล (HR) → พนักงาน → แก้ไข** → กรอกช่อง "อีเมลบัญชี Google (สำหรับลงเวลาเอง)"
- หรือผ่าน D1: `UPDATE employees SET user_email='someone@gmail.com' WHERE id='EMP-002';`

> บัญชีผู้บริหาร/หัวหน้าที่ยังไม่ผูกพนักงาน จะเห็น "ตัวเลือกพนักงาน" เพื่อลงเวลาแทน/ทดสอบได้

### (ทางเลือก) ตั้งค่าพิกัดออฟฟิศ + โทเค็น QR — ผ่าน Dashboard → Pages → shotth → Settings → Variables
- `OFFICE_QR_TOKEN` = ข้อความสำหรับ QR ที่ติดออฟฟิศ (ค่าเริ่มต้น `SHOTTH-OFFICE-CHECKIN`)
- `OFFICE_LAT`, `OFFICE_LNG` = พิกัดออฟฟิศ, `OFFICE_RADIUS_M` = รัศมี (เมตร, ค่าเริ่มต้น 250)
- ถ้าไม่ตั้งพิกัด ระบบจะบันทึกพิกัดไว้เฉย ๆ โดยถือว่า "อยู่ในพื้นที่" (ไม่บังคับ)

> หมายเหตุ: GPS และกล้องสแกน QR ทำงานบน **https** (โดเมน pages.dev รองรับ) และต้องกด "อนุญาต" ตำแหน่ง/กล้องบนมือถือ
> QR สำหรับติดออฟฟิศ: หัวหน้าเปิดแท็บลงเวลาจะเห็นการ์ด QR พร้อมพิมพ์

---


## 🆕 อัปเดตล่าสุด: เมนู "วิเคราะห์ด้วย AI" (Gemini)
ใส่ URL สื่อที่เผยแพร่ + กรอกสถิติ (reach/view/like/comment/share ฯลฯ) → AI วิเคราะห์ ให้คะแนน
จุดแข็ง/จุดอ่อน ความตรงกลุ่มเป้าหมาย และคำแนะนำพัฒนาเนื้อหา + เก็บประวัติทุกครั้งลงฐานข้อมูล

**ตาราง content_analysis บน D1 สร้างให้แล้ว** เหลือ 2 ขั้น: ขอ Gemini key + redeploy

### ขั้น A — ขอ Gemini API key (ฟรี)
1. เข้า **https://aistudio.google.com/app/apikey** (ล็อกอินด้วย Google บัญชีเดิม)
2. กด **"Create API key"** → เลือกโปรเจกต์ (หรือสร้างใหม่) → คัดลอกคีย์ที่ได้ (ขึ้นต้นด้วย `AIza...`)

### ขั้น B — ตั้งคีย์เป็น secret + redeploy (PowerShell ในโฟลเดอร์ ShotTH-Enterprise)
```powershell
cd C:\Users\User\Desktop\Jason\ShotTH-Enterprise
npx wrangler pages secret put GEMINI_API_KEY --project-name shotth
#   ➜ วางคีย์ AIza... ที่คัดลอกมา แล้ว Enter
npx wrangler pages deploy public --project-name shotth
```
รีเฟรช https://shotth.pages.dev → เมนู **"วิเคราะห์ด้วย AI"** จะใช้งานได้
(ถ้ายังไม่ตั้งคีย์ ระบบจะแจ้งเตือนให้ตั้งคีย์ก่อน — เมนูอื่นใช้ได้ปกติ)

> รุ่นโมเดลเริ่มต้น: `gemini-2.0-flash` (เปลี่ยนได้ด้วย var `GEMINI_MODEL` ถ้าต้องการ)

---


## 🆕 อัปเดตล่าสุด: เพิ่มโมดูล HR (บุคคล)
เพิ่มเมนู **"บุคคล (HR)"** แล้ว — มี 3 ส่วน: ทำเนียบพนักงาน, การลา (ยื่น/อนุมัติ), ลงเวลา/Timesheet
พร้อมระบบความเป็นส่วนตัว (เงินเดือน/เลขบัญชี/ประกันสังคม เห็นเฉพาะหัวหน้า/ผู้บริหาร)

**ตาราง HR บน D1 สร้าง + ใส่ข้อมูลตัวอย่างให้แล้ว** (พนักงาน 7, การลา 3, ลงเวลา 2)
เหลือแค่ push โค้ดใหม่ขึ้นไป — เปิด PowerShell ในโฟลเดอร์โปรเจกต์ แล้วรัน **คำสั่งเดียว**:

```powershell
cd C:\Users\User\Desktop\Jason\ShotTH-Enterprise
npx wrangler pages deploy public --project-name shotth
```

เสร็จแล้วรีเฟรช https://shotth.pages.dev → จะเห็นเมนู "บุคคล (HR)" เพิ่มขึ้นมา
(ไม่ต้องตั้ง secret หรือสร้าง DB ใหม่ ทำไว้หมดแล้ว)

---


## ✅ สิ่งที่ทำให้เสร็จแล้ว (ผ่านเบราว์เซอร์)
- **Google OAuth**: ตั้ง Client ID + Authorized JavaScript origins ครบ
  (`http://localhost:8788`, `https://shotth.pages.dev`, `https://bcastudio.pages.dev`, `https://shotth-enterprise.pages.dev`)
- **ใส่ค่าใน `wrangler.toml` แล้ว**: `GOOGLE_CLIENT_ID`, `ADMIN_EMAILS`, ชื่อโปรเจกต์ `shotth`, และ `database_id`
- **สร้างฐานข้อมูล D1 `shotth_enterprise`** (id: `4b9a437d-efec-440a-b142-94ac21205247`)
- **สร้างตารางครบ 6 ตาราง + ใส่ข้อมูลตัวอย่างแล้ว**
  (tasks 8, equipment 7, bookings 2, campaigns 3, social_posts 12; ตาราง users จะเติมเองตอนล็อกอินครั้งแรก)

## ⏭️ เหลือ 3 ขั้นที่คุณรันเอง (เปิด PowerShell)

```powershell
cd C:\Users\User\Desktop\Jason\ShotTH-Enterprise

# 1) ติดตั้ง + ล็อกอิน Cloudflare (เปิดเบราว์เซอร์ให้กดอนุมัติ)
npm install
npx wrangler login

# 2) ตั้งค่าลับ SESSION_SECRET
#    สุ่มค่าก่อน (คัดลอกผลลัพธ์ไว้):
powershell -Command "[Convert]::ToBase64String((1..32 | %{Get-Random -Maximum 256}))"
#    ตั้ง secret (ระบบจะถามให้วางค่า แล้ว Enter):
npx wrangler pages secret put SESSION_SECRET --project-name shotth

# 3) Deploy ขึ้นโปรเจกต์ shotth
npx wrangler pages deploy public --project-name shotth
```

เสร็จแล้วเปิด **https://shotth.pages.dev** → กดปุ่ม “Sign in with Google”
อีเมล `app.productions.th@gmail.com` จะได้สิทธิ์ผู้บริหาร (executive) อัตโนมัติ

> หมายเหตุ: ฐานข้อมูล/ตาราง/ข้อมูลตัวอย่าง **ทำให้แล้ว ไม่ต้องรัน schema ซ้ำ**
> ถ้าอยากล้างข้อมูลตัวอย่างทิ้ง ใช้ D1 Console ในแดชบอร์ดลบเอาได้

---

## ถ้าเจอปัญหา

**`DB is not defined` หรือ API error 500**
ไป Dashboard → Workers & Pages → **shotth** → Settings → Bindings →
เพิ่ม D1 binding: Variable name = `DB`, Database = `shotth_enterprise` แล้ว deploy ใหม่
(ปกติ `wrangler.toml` ตั้งให้อัตโนมัติอยู่แล้ว)

**ปุ่ม Google error / ล็อกอินไม่ได้**
- เปิดผ่าน https://shotth.pages.dev ให้ตรงกับ origin ที่ตั้งไว้
- การตั้งค่า Google อาจใช้เวลา 5 นาที–ไม่กี่ชั่วโมงจึงมีผล

**ปรับบทบาท/แผนกสมาชิก** (ผ่าน D1 Console หรือ CLI)
```sql
UPDATE users SET role='head', dept='editing' WHERE email='someone@gmail.com';
```

**จำกัดให้เข้าเฉพาะองค์กร**
แก้ `wrangler.toml` → ตั้ง `ALLOWED_DOMAIN` หรือ `ALLOWED_EMAILS` แล้ว deploy ใหม่
