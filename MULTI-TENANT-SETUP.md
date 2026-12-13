# ตั้งค่า Multi-tenant — องค์กร A/B/C/D ในแอปเดียว (ไม่ต้อง deploy เพิ่ม)

แอปรองรับหลายองค์กรในโปรเจกต์เดียว โดยแยกข้อมูลด้วย **subdomain**
เช่น a.yourdomain.com = องค์กร A, b.yourdomain.com = องค์กร B ...
ข้อมูลของแต่ละองค์กร (พนักงาน/งาน/เอกสาร/อุปกรณ์/การเงิน) **แยกกันสมบูรณ์**

## หลักการ
- ผู้ใช้ล็อกอินผ่าน subdomain ไหน → ถูกจัดเข้าองค์กรนั้นอัตโนมัติ (สถานะรออนุมัติ)
- ทุก API กรองข้อมูลตามองค์กรของผู้ใช้ (แยกเด็ดขาด)
- **Super admin** (ตั้งใน SUPER_ADMINS) มีเมนู “จัดการองค์กร” สร้างองค์กร + ย้าย/อนุมัติผู้ใช้ข้ามองค์กรได้
- โดเมนหลัก (ไม่มี subdomain เช่น yourdomain.com / shotth.pages.dev) = องค์กรฐาน (ข้อมูลเดิมทั้งหมดอยู่ที่นี่)

## ขั้นตอน (ทำครั้งเดียว บนโปรเจกต์เดิม)

### 1) ตั้ง Super admin แล้ว deploy
เพิ่มใน `wrangler.toml` [vars]:
```
SUPER_ADMINS = "you@gmail.com"
```
แล้ว deploy:
```
npx wrangler pages deploy public --project-name shotth
```
> คอลัมน์ org ในทุกตารางจะถูกเพิ่มให้อัตโนมัติเมื่อเริ่มใช้งาน (ไม่ต้องรัน migration)
> ถ้าต้องการรันเองก็ได้:  `npx wrangler d1 execute <DB_NAME> --remote --file=./tenant_migration.sql`

### 2) ผูก subdomain a/b/c/d เข้าโปรเจกต์เดียว
Cloudflare Dashboard → Workers & Pages → เลือกโปรเจกต์ → **Custom domains** → Add:
- `a.yourdomain.com`, `b.yourdomain.com`, `c.yourdomain.com`, `d.yourdomain.com`
(โดเมนต้องอยู่ใน Cloudflare) — ทั้ง 4 ชี้มาที่โปรเจกต์เดียวกัน

### 3) เพิ่มทุก subdomain ใน Google OAuth
Google Cloud Console → Credentials → OAuth Client → **Authorized JavaScript origins** เพิ่ม:
```
https://a.yourdomain.com
https://b.yourdomain.com
https://c.yourdomain.com
https://d.yourdomain.com
```
(ใช้ Client ID เดิมได้ แค่เพิ่ม origins)

### 4) สร้างองค์กรในแอป
ล็อกอินด้วยอีเมล Super admin (บนโดเมนหลัก) → เมนู **จัดการองค์กร** → เพิ่มองค์กร:
| รหัส (subdomain) | ชื่อองค์กร |
|---|---|
| a | องค์กร A |
| b | องค์กร B |
| c | องค์กร C |
| d | องค์กร D |

### 5) เพิ่มผู้ดูแลของแต่ละองค์กร (เลือกทางใดทางหนึ่ง)
- **ทางลัด:** ใส่อีเมลผู้บริหารแต่ละองค์กรใน `ADMIN_EMAILS` (คั่นด้วย ,) แล้วให้เขาล็อกอินผ่าน subdomain ของตัวเอง → เป็น executive+active ขององค์กรนั้นทันที
- **หรือ:** ให้เขาล็อกอินผ่าน subdomain (สถานะรออนุมัติ) แล้ว Super admin ไปที่ “จัดการองค์กร → ผู้ใช้ทั้งหมด” ตั้งองค์กร/บทบาท/สถานะ = ใช้งาน

### เสร็จแล้ว
แต่ละองค์กรเข้าใช้ผ่าน subdomain ของตัวเอง เห็นเฉพาะข้อมูลตัวเอง ผู้บริหารในองค์กรจัดการคน/งาน/เอกสารของตัวเองได้ตามปกติ

## หมายเหตุ
- อัปเดตโค้ดครั้งเดียว = อัปเดตครบทุกองค์กร
- ทดสอบก่อนมี custom domain: Super admin ตั้ง `?_org=a` ต่อท้าย URL เพื่อจำลองเข้าองค์กร a ได้ (เฉพาะ super admin)
- ความปลอดภัย: ผู้ใช้ทั่วไปเห็นเฉพาะข้อมูลองค์กรตัวเองเสมอ แม้เปลี่ยน subdomain ระบบยึดองค์กรจากบัญชีผู้ใช้
