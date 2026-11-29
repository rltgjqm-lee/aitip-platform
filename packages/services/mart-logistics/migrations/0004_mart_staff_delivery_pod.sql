-- ============================================================================
-- AITIP Mart Logistics Migration 0004:
-- 1) mart_staff: 사원/어르신 사업단 D1 영속화 (계층형 UID: MRT-...-U001)
-- 2) orders: 배송 사원 배정(assigned_staff_*) 및 배송완료 증빙 사진 PoD(pod_media_id, pod_image_url, delivered_at)
-- ============================================================================

CREATE TABLE IF NOT EXISTS mart_staff (
  staff_id    TEXT PRIMARY KEY,
  mart_id     TEXT NOT NULL,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'PICKER',
  phone       TEXT,
  work_shift  TEXT,
  status      TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mart_staff_mart ON mart_staff(mart_id, status);

ALTER TABLE orders ADD COLUMN assigned_staff_id TEXT;
ALTER TABLE orders ADD COLUMN assigned_staff_name TEXT;
ALTER TABLE orders ADD COLUMN pod_media_id TEXT;
ALTER TABLE orders ADD COLUMN pod_image_url TEXT;
ALTER TABLE orders ADD COLUMN delivered_at INTEGER;
