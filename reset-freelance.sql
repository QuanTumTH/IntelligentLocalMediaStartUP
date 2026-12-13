-- ============================================================
-- ล้างข้อมูลองค์กร Freelance (org 'b') ให้เหมือนเริ่มใหม่
--   เก็บไว้เฉพาะ "บุคคล": employees (การ์ด HR) + users (บัญชีล็อกอิน)
--   ลบข้อมูลปฏิบัติงานอื่นทั้งหมดของ org b
--   ตั้งพนักงาน org b ทุกคนเป็นตำแหน่งเดียว: ผู้ผลิตอิสระ (freelance, ไม่มีสังกัดฝ่าย)
--   *** ลบเฉพาะ org='b' เท่านั้น — Time Young (a) และ HŌME (d) ไม่แตะ ***
-- สร้าง 2026-08-28 · ทำ backup ก่อนรันแล้ว
-- ============================================================

DELETE FROM tasks            WHERE org='b';
DELETE FROM documents        WHERE org='b';
DELETE FROM campaigns        WHERE org='b';
DELETE FROM social_posts     WHERE org='b';
DELETE FROM content_analysis WHERE org='b';
DELETE FROM bookings         WHERE org='b';
DELETE FROM maintenance      WHERE org='b';
DELETE FROM equipment        WHERE org='b';
DELETE FROM attendance       WHERE org='b';
DELETE FROM leave_requests   WHERE org='b';

-- เก็บ "คน" ไว้ แต่รีเซ็ตให้เป็นผู้ผลิตอิสระทั้งหมด
UPDATE employees
   SET position='ผู้ผลิตอิสระ', employment_type='freelance', dept='', depts='', salary=0
 WHERE org='b';
