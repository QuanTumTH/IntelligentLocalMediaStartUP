-- ============================================================
-- รวมองค์กร OOFU Studio (c) เข้า RUB JOB (b) แล้วเปลี่ยนชื่อ b เป็น "Freelance"
-- a (Time Young) และ d (HŌME PRODUCTION) ไม่แตะ
-- สร้างเมื่อ 2026-08-28  ก่อนรันมี backup: backup-2026-08-28-before-merge.sql
-- ============================================================

-- 1) ย้ายข้อมูลทุกตารางจาก org='c' → org='b'
UPDATE users            SET org='b' WHERE org='c';
UPDATE employees        SET org='b' WHERE org='c';
UPDATE documents        SET org='b' WHERE org='c';
UPDATE tasks            SET org='b' WHERE org='c';
UPDATE attendance       SET org='b' WHERE org='c';
UPDATE leave_requests   SET org='b' WHERE org='c';
UPDATE equipment        SET org='b' WHERE org='c';
UPDATE bookings         SET org='b' WHERE org='c';
UPDATE campaigns        SET org='b' WHERE org='c';
UPDATE social_posts     SET org='b' WHERE org='c';
UPDATE content_analysis SET org='b' WHERE org='c';
UPDATE maintenance      SET org='b' WHERE org='c';

-- 2) เปลี่ยนชื่อองค์กร b เป็น Freelance
UPDATE orgs SET name='Freelance' WHERE code='b';

-- 3) ลบองค์กร c ออกจากรายชื่อ (ข้อมูลถูกย้ายไป b หมดแล้ว)
DELETE FROM orgs WHERE code='c';
