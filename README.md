# ShotTH Enterprise

ระบบบริหารจัดการองค์กรสื่อท้องถิ่น — เข้าสู่ระบบด้วยบัญชี Google แล้วใช้เครื่องมือบริหาร 4 โมดูล: แดชบอร์ดภาพรวม, กระดานงาน (Kanban), อุปกรณ์และการจอง, และการวิเคราะห์โซเชียล/แคมเปญ

สร้างบน **Cloudflare Pages + Functions + D1 (SQLite)** โดยออกแบบความปลอดภัยให้ถูกต้องตั้งแต่ต้น: การยืนยันตัวตนตรวจสอบฝั่งเซิร์ฟเวอร์, ไม่เก็บรหัสผ่าน (ใช้ Google ทั้งหมด), session เป็น JWT ใน HttpOnly cookie และทุก API มีการตรวจสิทธิ์

---

## โครงสร้างโปรเจกต์

```
ShotTH-Enterprise/
├─ public/                 # ไฟล์หน้าเว็บ (static)
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
├─ functions/              # Cloudflare Pages Functions (backend)
│  ├─ _shared/auth.js      # JWT + ตรวจ Google + คุกกี้ + สิทธิ์
│  └─ api/
│     ├─ _middleware.js    # ยามเฝ้าประตูทุก /api/*
│     ├─ config.js         # ค่าตั้งสาธารณะ
│     ├─ auth/login.js     # เข้าสู่ระบบ (ตรวจ Google + ออก session)
│     ├─ auth/me.js        # ข้อมูลผู้ใช้ปัจจุบัน
│     ├─ auth/logout.js    # ออกจากระบบ
│     ├─ tasks.js          # งาน (Kanban)
│     ├─ equipment.js      # อุปกรณ์
│     ├─ bookings.js       # การจอง
│     ├─ campaigns.js      # แคมเปญ
│     └─ social-posts.js   # ยอดวิวต่อแพลตฟอร์ม
├─ schema.sql              # โครงสร้างฐานข้อมูล + ข้อมูลตัวอย่าง
├─ wrangler.toml           # ตั้งค่า Cloudflare
└─ package.json
```

---

## ขั้นตอนติดตั้ง (ทำครั้งเดียว)

### 0) ติดตั้งเครื่องมือ
```bash
npm install
npm install -g wrangler        # ถ้ายังไม่มี
wrangler login                 # เข้าสู่ระบบบัญชี Cloudflare
```

### 1) สร้าง Google OAuth Client ID
1. เข้า https://console.cloud.google.com/apis/credentials
2. สร้างโปรเจกต์ (หรือเลือกที่มีอยู่) → **Create Credentials → OAuth client ID**
3. หากถูกขอ ให้ตั้งค่า **OAuth consent screen** (User type: External, ใส่ชื่อแอป/อีเมล)
4. Application type: **Web application**
5. **Authorized JavaScript origins** ใส่โดเมนที่จะใช้งาน เช่น
   - `http://localhost:8788` (สำหรับทดสอบเครื่อง)
   - `https://shotth-enterprise.pages.dev` (โดเมนจริงหลัง deploy)
6. กด Create แล้วคัดลอก **Client ID** (รูปแบบ `xxxxx.apps.googleusercontent.com`)

> หมายเหตุ: ระบบนี้ใช้ Google Identity Services (ปุ่ม Sign in with Google) จึงไม่จำเป็นต้องตั้ง redirect URI — ใช้แค่ **JavaScript origins** ให้ตรงกับโดเมนจริงเท่านั้น

### 2) สร้างฐานข้อมูล D1
```bash
wrangler d1 create shotth_enterprise
```
นำค่า **database_id** ที่ได้ไปวางใน `wrangler.toml` (บรรทัด `database_id`)

จากนั้นสร้างตารางและข้อมูลตัวอย่าง:
```bash
# โหมดทดสอบในเครื่อง
npm run db:init
# โหมดฐานข้อมูลจริงบน Cloudflare
npm run db:init:remote
```

### 3) ใส่ค่าตั้งใน `wrangler.toml`
- `GOOGLE_CLIENT_ID` = Client ID จากข้อ 1
- `ADMIN_EMAILS` = อีเมลผู้บริหาร (ได้บทบาท executive อัตโนมัติ) — ตั้งค่าไว้แล้วเป็น `app.productions.th@gmail.com`
- (ทางเลือก) จำกัดผู้เข้าใช้ด้วย `ALLOWED_DOMAIN` หรือ `ALLOWED_EMAILS`

### 4) ตั้งค่าลับ SESSION_SECRET
สร้างสตริงสุ่มยาว ๆ (เช่นจาก `openssl rand -base64 32`) แล้วตั้งเป็น secret:
```bash
wrangler pages secret put SESSION_SECRET
# วางค่าที่สุ่มมา แล้ว Enter
```

---

## รันทดสอบในเครื่อง
```bash
npm run dev
```
เปิด http://localhost:8788 → ควรเห็นหน้าเข้าสู่ระบบ พร้อมปุ่ม Sign in with Google

> เคล็ดลับ: เพิ่ม `http://localhost:8788` ใน Authorized JavaScript origins ของ Google ด้วย ไม่งั้นปุ่มจะขึ้น error

---

## Deploy ขึ้นจริง
```bash
npm run deploy
```
ได้โดเมน `https://shotth-enterprise.pages.dev` แล้วอย่าลืม:
1. เพิ่มโดเมนจริงใน Authorized JavaScript origins ของ Google
2. ตั้ง `SESSION_SECRET` ในฝั่ง production (`wrangler pages secret put SESSION_SECRET`)
3. ตั้ง vars (GOOGLE_CLIENT_ID ฯลฯ) ให้ครบ — ตั้งใน Dashboard ของ Pages ก็ได้ (Settings → Environment variables)

---

## ระบบสิทธิ์ (Roles)
- **executive (ผู้บริหาร)** / **head (หัวหน้า)** — เพิ่ม/แก้/ลบได้ทุกอย่าง
- **staff (ทีมงาน)** — เพิ่ม/แก้ได้ แต่ลบไม่ได้

ผู้ใช้ใหม่ที่ล็อกอินครั้งแรกจะได้บทบาท `staff` โดยอัตโนมัติ (ยกเว้นอีเมลใน `ADMIN_EMAILS` จะเป็น `executive`).
ปรับบทบาท/แผนกของสมาชิกได้โดยแก้ตาราง `users` ใน D1 โดยตรง เช่น:
```bash
wrangler d1 execute shotth_enterprise --remote --command "UPDATE users SET role='head', dept='editing' WHERE email='someone@gmail.com'"
```

---

## สรุปจุดเด่นด้านความปลอดภัย (เทียบกับระบบ ShotTH เดิม)
| ประเด็น | ระบบเดิม | ShotTH Enterprise |
|---|---|---|
| การยืนยันตัวตน | ตรวจฝั่งเบราว์เซอร์ | ตรวจ Google + session ฝั่งเซิร์ฟเวอร์ |
| รหัสผ่าน | เก็บแบบ plaintext | ไม่เก็บเลย (ใช้ Google) |
| API | ไม่มีการตรวจสิทธิ์ | ทุกเส้นทางผ่าน middleware |
| บทบาท | แก้ได้ใน localStorage | บังคับใช้ฝั่งเซิร์ฟเวอร์ |
| CORS | เปิดกว้าง (*) | จำกัดเฉพาะ origin เดียวกัน |

---

## แนวทางต่อยอด (ถัดไป)
- โมดูลการเงิน (รายรับ-รายจ่าย/ใบเสนอราคา) และ CRM ลูกค้า
- เชื่อม API แพลตฟอร์มจริง (Meta/YouTube/TikTok) ดึง engagement อัตโนมัติ
- แจ้งเตือนผ่าน LINE/อีเมล และคลังไฟล์ส่งมอบบน Google Drive
