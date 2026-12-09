# OPPO Experience & Service Store Bạc Liêu — Sales & Inventory Dashboard

Dashboard quản trị bán hàng, điểm KPI, tồn kho, đánh giá nhân sự, tra cứu khuyến mãi và **Trợ lý AI Gemini** — tích hợp sẵn **Supabase Auth (Protected Routes + RLS)**, đồng bộ dữ liệu đa thiết bị và triển khai tự động lên **GitHub Pages**.

---

## Tính năng chính

1. **Báo cáo KPI, bán hàng & tồn kho chuẩn hóa:**
   - Lọc đơn `Hiệu lực`, đồng bộ bộ lọc ngày trên toàn giao diện, thống nhất quy tắc doanh thu bán lẻ giữa `Center SO` và `GCSM SO`.
   - Upload trực tiếp file **Tồn kho Center (.csv/.xlsx)** (hỗ trợ cả file xuất `Storage_*.csv` lẫn bảng chuẩn hóa), trình quản lý **Rule.csv** và **Sao lưu / Khôi phục JSON**.
2. **Supabase Auth, Protected Routes & Đồng bộ Cloud trọn bộ:**
   - Bảo vệ tuyến đường (`#overview`, `#sales`, `#transactions`, `#promotions`, `#management`) bằng đăng nhập Email/Mật khẩu qua **Supabase Auth** (`getUser()` xác thực phía máy chủ).
   - Phân quyền database-level qua bảng `public.store_members` (`admin` được ghi/cấu hình; `viewer` chỉ xem báo cáo) + **Row Level Security (RLS)** bảo vệ bảng `public.dashboard_state`.
   - Đồng bộ Realtime đủ 4 nhóm dữ liệu: **Đơn hàng (`data`), Target tháng (`targets`), Tồn kho (`inventory`) và Quy tắc tính điểm (`rules`)**, kèm nút **Kiểm tra kết nối / Tải từ Cloud / Đẩy lên Cloud ngay**.
   - Hỗ trợ chế độ Offline (`LocalStorage`) + khóa PIN cục bộ khi chưa cấu hình Supabase.
3. **Trợ lý AI Vận Hành Cửa Hàng (Gemini Interactions API):**
   - Dùng `gemini-4-hydrogen` (cùng tùy chọn `gemini-4-argon`, `gemini-4-neon`, `gemini-3.5-flash-lite`) qua `@google/genai` Interactions API (streaming + hội thoại nhiều lượt).
   - Tự động đọc KPI, hụt Target, chi tiết model tồn kho, xếp hạng nhân sự và khuyến mãi đang lọc; có sẵn 4 nút tác vụ nhanh (**Phân tích hụt Target**, **Chiến lược đẩy bán tồn kho**, **Coaching nhân sự**, **Viết báo cáo Zalo**).
   - Gemini API Key chỉ lưu cục bộ trên trình duyệt của người dùng (không đồng bộ Supabase, không xuất trong file backup JSON).

---

## Cấu trúc thư mục

- `index.html`: Giao diện 5 tab, Auth Gate (`#authGateView`) và khung cài đặt Supabase + Gemini AI.
- `supabase-setup.sql`: Script SQL chuẩn (bảng `store_members`, `dashboard_state`, RLS và Realtime).
- `.github/workflows/deploy-pages.yml` & `.nojekyll`: Tự động deploy lên GitHub Pages khi push nhánh `main`.
- `assets/config.js`: Cấu hình cửa hàng, Supabase URL / Publishable Key và chế độ Protected Routes.
- `assets/supabase-auth.js`: Quản lý đăng nhập Supabase Auth, xác thực `getUser()`, kiểm tra vai trò và Route Guard.
- `assets/supabase-sync.js`: Đồng bộ Realtime 4 nhóm dữ liệu lên Supabase Cloud.
- `assets/gemini-copilot.js`: Trợ lý AI Gemini (Interactions API streaming + stateful).
- `assets/store.js`, `assets/rule-engine.js`, `assets/admin-lock.js`, `assets/app.js`, `assets/phone-promotions.js`, `assets/promotions.js`.

---

## Bước 1: Đưa web lên tên miền online (GitHub Pages — miễn phí)

Với tài khoản GitHub **`https://github.com/diepnhuy90-spec`**:

1. Mở **GitHub Desktop** → chọn repository `oppo-store-dashboard`.
2. Nhập Commit summary (ví dụ: `Add Supabase Auth, cloud sync, Gemini AI & GitHub Pages`) → bấm **Commit to main**.
3. Bấm **Publish repository** (tên `oppo-store-dashboard`, bỏ tick *Keep this code private* để dùng GitHub Pages miễn phí) → **Publish Repository**.
4. Mở `https://github.com/diepnhuy90-spec/oppo-store-dashboard/settings/pages`:
   - Mục **Build and deployment → Source**: chọn **GitHub Actions** (đã có sẵn file `.github/workflows/deploy-pages.yml`).
5. Đợi ~1 phút, web sẽ chạy online tại:
   - **`https://diepnhuy90-spec.github.io/oppo-store-dashboard/`**

*(Tùy chọn gắn tên miền riêng như `kpi.tenmiencuaban.vn`: vào **Settings → Pages → Custom domain**, nhập tên miền và trỏ bản ghi `CNAME` DNS về `diepnhuy90-spec.github.io`.)*

---

## Bước 2: Thiết lập Supabase Auth & Lưu trữ dữ liệu online

1. Tạo project miễn phí tại [supabase.com](https://supabase.com) (khuyến nghị chọn Region **Singapore** cho tốc độ tốt tại Việt Nam).
2. Mở **SQL Editor → New query**, dán toàn bộ nội dung file `supabase-setup.sql` và bấm **Run**.
3. Mở **Authentication → Users → Add user** để tạo tài khoản Admin (ví dụ `diepnhuy90@gmail.com`, đặt mật khẩu và tick *Auto Confirm User*).
4. Chạy lại câu lệnh cấp quyền Admin trong **SQL Editor**:
   ```sql
   INSERT INTO public.store_members (user_id, email, role)
   SELECT id, email, 'admin'
   FROM auth.users
   WHERE lower(email) = lower('diepnhuy90@gmail.com')
   ON CONFLICT (user_id) DO UPDATE SET role = 'admin', email = EXCLUDED.email;
   ```
   *(Để cấp quyền chỉ xem cho nhân viên, đổi `'admin'` thành `'viewer'`.)*
5. Mở **Settings → API Keys** lấy:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable Key** (`sb_publishable_...` — **tuyệt đối không dùng Secret / `service_role` key**)
6. Điền 2 giá trị trên vào `assets/config.js` (`supabaseUrl`, `supabasePublishableKey`) rồi Commit & Push lên GitHub (nhờ vậy mọi thiết bị mở tên miền đều tự kết nối vào đúng Supabase và hiển thị màn hình đăng nhập bảo vệ).
7. Mở **Authentication → URL Configuration**: thêm `https://diepnhuy90-spec.github.io/oppo-store-dashboard/` vào **Site URL** và **Redirect URLs**.

---

## Bước 3: Bật Trợ lý AI Gemini (tùy chọn)

1. Lấy API Key tại [Google AI Studio](https://aistudio.google.com/apikey).
2. Bấm nút **Trợ lý AI** ở góc dưới bên phải Dashboard (hoặc vào tab **Quản lý dữ liệu & Cài đặt → Trợ Lý AI Cửa Hàng**) và dán API Key.
3. API Key chỉ lưu cục bộ trên trình duyệt của bạn, không bao giờ gửi lên GitHub hay Supabase.
