-- ============================================================================
-- OPPO Store Dashboard v2 — Phân Quyền Đa Tài Khoản, Chống Ghi Đè & Target Riêng
-- Chạy toàn bộ script này trong Supabase Dashboard -> SQL Editor -> New query
-- ============================================================================

-- 1. Schema nội bộ (không expose qua Data API) chứa hàm kiểm tra quyền RLS an toàn
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

-- 2. Bảng thành viên & phân quyền theo từng tài khoản
--    - admin  : Quản trị toàn cửa hàng, duyệt/đổi quyền nhân sự, ghi dữ liệu chung & sửa Target mọi tài khoản
--    - staff  : Người dùng có không gian dữ liệu riêng & Target riêng (không ghi đè người khác), xem chỉ-đọc dữ liệu chung
--    - viewer : Chỉ xem dữ liệu chung cửa hàng & xem Target cá nhân của mình (không được ghi)
--    - pending: Tài khoản mới đăng ký, chờ Admin duyệt quyền (chưa xem được dữ liệu cửa hàng)
CREATE TABLE IF NOT EXISTS public.store_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'pending' CHECK (role IN ('admin', 'staff', 'viewer', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.store_members
  ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';

-- Nâng cấp constraint role an toàn nếu bảng đã tồn tại từ bản v1
DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'store_members'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.store_members DROP CONSTRAINT %I', con_name);
  END LOOP;
  ALTER TABLE public.store_members
    ADD CONSTRAINT store_members_role_check CHECK (role IN ('admin', 'staff', 'viewer', 'pending'));
END
$$;

CREATE INDEX IF NOT EXISTS store_members_role_idx ON public.store_members (role);

-- Hàm helper trong private schema (tránh đệ quy RLS trên store_members, khóa search_path = '')
CREATE OR REPLACE FUNCTION private.is_store_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.store_members
    WHERE user_id = (SELECT auth.uid())
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION private.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.store_members
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('admin', 'staff', 'viewer')
  );
$$;

CREATE OR REPLACE FUNCTION private.can_write_personal()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.store_members
    WHERE user_id = (SELECT auth.uid())
      AND role IN ('admin', 'staff')
  );
$$;

REVOKE ALL ON FUNCTION private.is_store_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_member() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_write_personal() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_store_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_active_member() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_write_personal() TO authenticated;

-- Trigger tự động thêm tài khoản mới đăng ký vào store_members với trạng thái 'pending' (chờ Admin duyệt)
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.store_members (user_id, email, display_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), 'Thành viên'),
    'pending'
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_store_member ON auth.users;
CREATE TRIGGER on_auth_user_created_store_member
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_auth_user();

-- Đồng bộ ngược những tài khoản auth.users hiện có nhưng chưa nằm trong store_members
INSERT INTO public.store_members (user_id, email, display_name, role)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''), 'Thành viên'),
  'pending'
FROM auth.users u
LEFT JOIN public.store_members m ON m.user_id = u.id
WHERE m.user_id IS NULL;

-- RLS cho public.store_members
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.store_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.store_members TO authenticated;

DROP POLICY IF EXISTS "store_members_read_own" ON public.store_members;
DROP POLICY IF EXISTS "store_members_select_own_or_admin" ON public.store_members;
CREATE POLICY "store_members_select_own_or_admin"
  ON public.store_members
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR (SELECT private.is_store_admin())
  );

DROP POLICY IF EXISTS "store_members_admin_update" ON public.store_members;
CREATE POLICY "store_members_admin_update"
  ON public.store_members
  FOR UPDATE
  TO authenticated
  USING ((SELECT private.is_store_admin()))
  WITH CHECK ((SELECT private.is_store_admin()));

DROP POLICY IF EXISTS "store_members_admin_delete" ON public.store_members;
CREATE POLICY "store_members_admin_delete"
  ON public.store_members
  FOR DELETE
  TO authenticated
  USING (
    (SELECT private.is_store_admin())
    AND user_id <> (SELECT auth.uid())
  );

-- 3. Bảng dữ liệu Dashboard tách theo từng không gian (shared vs personal) + chống ghi đè bằng version
CREATE TABLE IF NOT EXISTS public.dashboard_state (
  id text PRIMARY KEY,
  scope text NOT NULL DEFAULT 'shared' CHECK (scope IN ('shared', 'personal')),
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  version bigint NOT NULL DEFAULT 1,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  inventory jsonb NOT NULL DEFAULT '{}'::jsonb,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  client_id text
);

ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'shared';
ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 1;
ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS inventory jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.dashboard_state
  ADD COLUMN IF NOT EXISTS rules jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Ràng buộc tính nhất quán: personal bắt buộc có owner_id và id = 'user:' || owner_id; shared có owner_id IS NULL
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dashboard_state_scope_owner_check'
  ) THEN
    ALTER TABLE public.dashboard_state
      ADD CONSTRAINT dashboard_state_scope_owner_check CHECK (
        (scope = 'shared' AND owner_id IS NULL)
        OR (scope = 'personal' AND owner_id IS NOT NULL AND id = ('user:' || owner_id::text))
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS dashboard_state_owner_id_idx ON public.dashboard_state (owner_id);
CREATE INDEX IF NOT EXISTS dashboard_state_scope_idx ON public.dashboard_state (scope);

ALTER TABLE public.dashboard_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dashboard_state_public_read" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_insert" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_public_update" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_member_select" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_admin_insert" ON public.dashboard_state;
DROP POLICY IF EXISTS "dashboard_state_admin_update" ON public.dashboard_state;

REVOKE ALL ON TABLE public.dashboard_state FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.dashboard_state TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dashboard_state TO authenticated;

-- Đọc:
--   * Khách công khai chưa đăng nhập (anon): chỉ được đọc duy nhất dòng dữ liệu chung cửa hàng (id = 'main', scope = 'shared')
--   * Dữ liệu chung (scope = 'shared'): mọi thành viên đã duyệt (admin/staff/viewer)
--   * Dữ liệu cá nhân (scope = 'personal'): chính chủ sở hữu HOẶC admin giám sát
DROP POLICY IF EXISTS "dashboard_state_anon_read_shared" ON public.dashboard_state;
CREATE POLICY "dashboard_state_anon_read_shared"
  ON public.dashboard_state
  FOR SELECT
  TO anon
  USING (scope = 'shared' AND owner_id IS NULL AND id = 'main');

-- RPC công khai chỉ-đọc theo khu vực (KHÔNG lộ email / mật khẩu / store_members)
CREATE OR REPLACE FUNCTION public.list_public_regions()
RETURNS TABLE (
  id text,
  scope text,
  region_name text,
  shop_name text,
  brand_code text,
  version bigint,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    ds.id,
    ds.scope,
    COALESCE(
      NULLIF(trim(ds.data->'meta'->>'regionName'), ''),
      NULLIF(trim(sm.display_name), ''),
      CASE WHEN ds.id = 'main' THEN 'Bạc Liêu' ELSE 'Khu vực khác' END
    ) AS region_name,
    COALESCE(
      NULLIF(trim(ds.data->'meta'->>'shopName'), ''),
      CASE WHEN ds.id = 'main' THEN 'OPPO Experience & Service Store Bạc Liêu' ELSE COALESCE(NULLIF(trim(sm.display_name), ''), ds.id) END
    ) AS shop_name,
    COALESCE(NULLIF(trim(ds.data->'meta'->>'brandCode'), ''), 'VN001002') AS brand_code,
    ds.version,
    ds.updated_at
  FROM public.dashboard_state ds
  LEFT JOIN public.store_members sm ON sm.user_id = ds.owner_id
  WHERE ds.id = 'main'
     OR (
       ds.scope = 'personal'
       AND ds.owner_id IS NOT NULL
       AND (
         jsonb_array_length(COALESCE(ds.data->'centerRecords', '[]'::jsonb)) > 0
         OR jsonb_array_length(COALESCE(ds.data->'gcsmRecords', '[]'::jsonb)) > 0
         OR COALESCE(NULLIF(trim(ds.data->'meta'->>'regionName'), ''), '') <> ''
         OR COALESCE(NULLIF(trim(ds.data->'meta'->>'shopName'), ''), '') <> ''
       )
     )
  ORDER BY CASE WHEN ds.id = 'main' THEN 0 ELSE 1 END, region_name ASC, ds.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.list_public_regions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_regions() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_region_state(target_id text DEFAULT 'main')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.dashboard_state%ROWTYPE;
  v_targets jsonb;
  v_personal_targets jsonb;
BEGIN
  IF target_id IS NULL OR length(trim(target_id)) = 0 THEN
    target_id := 'main';
  END IF;

  SELECT * INTO v_row
  FROM public.dashboard_state
  WHERE id = target_id AND scope IN ('shared', 'personal')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_targets := COALESCE(v_row.targets, '{}'::jsonb);

  IF v_row.scope = 'personal' AND v_row.owner_id IS NOT NULL THEN
    SELECT jsonb_object_agg(ut.month_key, ut.targets)
    INTO v_personal_targets
    FROM public.user_targets ut
    WHERE ut.user_id = v_row.owner_id;

    IF v_personal_targets IS NOT NULL THEN
      v_targets := v_targets || v_personal_targets;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'scope', v_row.scope,
    'version', v_row.version,
    'data', v_row.data,
    'targets', v_targets,
    'inventory', COALESCE(v_row.inventory, '{}'::jsonb),
    'rules', COALESCE(v_row.rules, '[]'::jsonb),
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_region_state(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_region_state(text) TO anon, authenticated;

CREATE POLICY "dashboard_state_select_scoped"
  ON public.dashboard_state
  FOR SELECT
  TO authenticated
  USING (
    (scope = 'shared' AND (SELECT private.is_active_member()))
    OR (scope = 'personal' AND owner_id = (SELECT auth.uid()) AND (SELECT private.is_active_member()))
    OR (SELECT private.is_store_admin())
  );

-- Tạo mới:
--   * Dữ liệu chung: chỉ admin
--   * Dữ liệu cá nhân: chỉ chính chủ (admin/staff) — KHÔNG thể tạo thay người khác
CREATE POLICY "dashboard_state_insert_scoped"
  ON public.dashboard_state
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (scope = 'shared' AND owner_id IS NULL AND (SELECT private.is_store_admin()))
    OR (scope = 'personal' AND owner_id = (SELECT auth.uid()) AND id = ('user:' || (SELECT auth.uid())::text) AND (SELECT private.can_write_personal()))
  );

-- Cập nhật (có đủ USING & WITH CHECK):
--   * Dữ liệu chung: chỉ admin
--   * Dữ liệu cá nhân: chỉ chính chủ (admin/staff) — tuyệt đối không ghi đè dữ liệu tài khoản khác
CREATE POLICY "dashboard_state_update_scoped"
  ON public.dashboard_state
  FOR UPDATE
  TO authenticated
  USING (
    (scope = 'shared' AND owner_id IS NULL AND (SELECT private.is_store_admin()))
    OR (scope = 'personal' AND owner_id = (SELECT auth.uid()) AND (SELECT private.can_write_personal()))
  )
  WITH CHECK (
    (scope = 'shared' AND owner_id IS NULL AND (SELECT private.is_store_admin()))
    OR (scope = 'personal' AND owner_id = (SELECT auth.uid()) AND id = ('user:' || (SELECT auth.uid())::text) AND (SELECT private.can_write_personal()))
  );

DROP POLICY IF EXISTS "dashboard_state_delete_scoped" ON public.dashboard_state;
CREATE POLICY "dashboard_state_delete_scoped"
  ON public.dashboard_state
  FOR DELETE
  TO authenticated
  USING (
    scope = 'personal'
    AND owner_id IS NOT NULL
    AND (
      (owner_id = (SELECT auth.uid()) AND (SELECT private.can_write_personal()))
      OR (SELECT private.is_store_admin())
    )
  );

-- 4. Bảng Target tháng riêng cho từng tài khoản (mỗi nhân sự có 1 Target riêng theo tháng YYYY-MM)
CREATE TABLE IF NOT EXISTS public.user_targets (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  PRIMARY KEY (user_id, month_key)
);

CREATE INDEX IF NOT EXISTS user_targets_month_key_idx ON public.user_targets (month_key);

ALTER TABLE public.user_targets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_targets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_targets TO authenticated;

DROP POLICY IF EXISTS "user_targets_select" ON public.user_targets;
CREATE POLICY "user_targets_select"
  ON public.user_targets
  FOR SELECT
  TO authenticated
  USING (
    ((SELECT auth.uid()) = user_id AND (SELECT private.is_active_member()))
    OR (SELECT private.is_store_admin())
  );

DROP POLICY IF EXISTS "user_targets_insert" ON public.user_targets;
CREATE POLICY "user_targets_insert"
  ON public.user_targets
  FOR INSERT
  TO authenticated
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND (SELECT private.can_write_personal()))
    OR (SELECT private.is_store_admin())
  );

DROP POLICY IF EXISTS "user_targets_update" ON public.user_targets;
CREATE POLICY "user_targets_update"
  ON public.user_targets
  FOR UPDATE
  TO authenticated
  USING (
    ((SELECT auth.uid()) = user_id AND (SELECT private.can_write_personal()))
    OR (SELECT private.is_store_admin())
  )
  WITH CHECK (
    ((SELECT auth.uid()) = user_id AND (SELECT private.can_write_personal()))
    OR (SELECT private.is_store_admin())
  );

DROP POLICY IF EXISTS "user_targets_delete" ON public.user_targets;
CREATE POLICY "user_targets_delete"
  ON public.user_targets
  FOR DELETE
  TO authenticated
  USING (
    ((SELECT auth.uid()) = user_id AND (SELECT private.can_write_personal()))
    OR (SELECT private.is_store_admin())
  );

-- 5. RPC an toàn để Admin xóa tài khoản (xóa dữ liệu riêng, thu hồi phiên và xóa khỏi auth.users)
CREATE OR REPLACE FUNCTION private.delete_store_member_by_admin(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_target_email text;
  v_target_role text;
  v_admin_count int;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Phiên đăng nhập không hợp lệ.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.store_members
    WHERE user_id = v_caller_id
      AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Chỉ tài khoản Admin mới có quyền xóa tài khoản.' USING ERRCODE = '42501';
  END IF;

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Thiếu mã tài khoản cần xóa.' USING ERRCODE = '22023';
  END IF;

  IF target_user_id = v_caller_id THEN
    RAISE EXCEPTION 'Không thể tự xóa tài khoản Admin đang đăng nhập.' USING ERRCODE = '42501';
  END IF;

  SELECT email, role INTO v_target_email, v_target_role
  FROM public.store_members
  WHERE user_id = target_user_id;

  IF v_target_role = 'admin' THEN
    SELECT count(*)::int INTO v_admin_count
    FROM public.store_members
    WHERE role = 'admin';
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'Không thể xóa tài khoản Admin cuối cùng của cửa hàng.' USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.user_targets WHERE user_id = target_user_id;
  DELETE FROM public.dashboard_state WHERE scope = 'personal' AND owner_id = target_user_id;
  DELETE FROM public.store_members WHERE user_id = target_user_id;
  DELETE FROM auth.sessions WHERE user_id = target_user_id;
  DELETE FROM auth.users WHERE id = target_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_user_id', target_user_id,
    'email', COALESCE(v_target_email, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION private.delete_store_member_by_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.delete_store_member_by_admin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_member(target_user_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.delete_store_member_by_admin(target_user_id);
$$;

REVOKE ALL ON FUNCTION public.admin_delete_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_member(uuid) TO authenticated;

-- 6. Bật Supabase Realtime cho dashboard_state, user_targets và store_members (idempotent)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['dashboard_state', 'user_targets', 'store_members'] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END
$$;
