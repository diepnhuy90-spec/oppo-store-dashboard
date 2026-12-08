-- ============================================================================
-- OPPO Store Dashboard — Supabase Auth, RLS & Full Cloud Sync Setup
-- Chạy toàn bộ script này trong Supabase Dashboard -> SQL Editor -> New query
-- ============================================================================

-- 1. Bảng phân quyền nhân sự cửa hàng (Authorization tách biệt, không dùng user_metadata)
CREATE TABLE IF NOT EXISTS public.store_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS store_members_role_idx ON public.store_members (role);

ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.store_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.store_members TO authenticated;

DROP POLICY IF EXISTS "store_members_read_own" ON public.store_members;
CREATE POLICY "store_members_read_own"
  ON public.store_members
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 2. Bảng lưu trạng thái Dashboard online (đơn hàng, Target, Tồn kho, Rule.csv)
CREATE TABLE IF NOT EXISTS public.dashboard_state (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  inventory jsonb NOT NULL DEFAULT '{}'::jsonb,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  client_id text
);

-- Nâng cấp an toàn nếu bảng dashboard_state đã tồn tại từ phiên bản trước
ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS inventory jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS rules jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.dashboard_state ENABLE ROW LEVEL SECURITY;

-- Xóa các policy mở công khai cũ (nếu có) trước khi áp dụng RLS bảo vệ theo Auth
DROP POLICY IF EXISTS "dashboard_state_public_read" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_insert" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_update" ON public.dashboard_state;

-- Nguyên tắc quyền tối thiểu: chỉ cấp SELECT/INSERT/UPDATE cho authenticated (không cấp DELETE)
REVOKE ALL ON TABLE public.dashboard_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.dashboard_state TO authenticated;

-- Chính sách đọc: mọi nhân sự đã đăng nhập và có trong store_members (admin hoặc viewer)
DROP POLICY IF EXISTS "dashboard_state_member_select" ON public.dashboard_state;
CREATE POLICY "dashboard_state_member_select"
  ON public.dashboard_state
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.store_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.role IN ('admin', 'viewer')
    )
  );

-- Chính sách tạo mới: chỉ admin cửa hàng
DROP POLICY IF EXISTS "dashboard_state_admin_insert" ON public.dashboard_state;
CREATE POLICY "dashboard_state_admin_insert"
  ON public.dashboard_state
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.store_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.role = 'admin'
    )
  );

-- Chính sách cập nhật: chỉ admin cửa hàng (có đủ cả USING và WITH CHECK)
DROP POLICY IF EXISTS "dashboard_state_admin_update" ON public.dashboard_state;
CREATE POLICY "dashboard_state_admin_update"
  ON public.dashboard_state
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.store_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.store_members m
      WHERE m.user_id = (SELECT auth.uid())
        AND m.role = 'admin'
    )
  );

-- 3. Bật Supabase Realtime cho bảng dashboard_state (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'dashboard_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dashboard_state;
  END IF;
END
$$;

-- ============================================================================
-- 4. CẤP QUYỀN ADMIN ĐẦU TIÊN (Chạy sau khi tạo tài khoản trong Authentication -> Users)
-- Thay 'diepnhuy90@gmail.com' bằng email bạn đã đăng ký trong Supabase Auth:
-- ============================================================================
-- INSERT INTO public.store_members (user_id, email, role)
-- SELECT id, email, 'admin'
-- FROM auth.users
-- WHERE lower(email) = lower('diepnhuy90@gmail.com')
-- ON CONFLICT (user_id) DO UPDATE SET role = 'admin', email = EXCLUDED.email;

-- Để thêm nhân viên chỉ được XEM báo cáo (không được Upload/Sửa/Reset):
-- INSERT INTO public.store_members (user_id, email, role)
-- SELECT id, email, 'viewer'
-- FROM auth.users
-- WHERE lower(email) = lower('nhanvien@example.com')
-- ON CONFLICT (user_id) DO UPDATE SET role = 'viewer', email = EXCLUDED.email;
