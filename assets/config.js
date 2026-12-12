/**
 * Cấu hình mặc định cho Store KPI & Sales Dashboard.
 * Bạn có thể chỉnh trực tiếp tại đây hoặc thay đổi ngay trên giao diện (Tab Quản Lý Dữ Liệu).
 */
window.STORE_DEFAULT_CONFIG = {
  shopName: 'OPPO Experience & Service Store Bạc Liêu',
  subtitle: 'Sales, KPI & Inventory Management Dashboard',
  brandCode: 'VN001002',
  // Tùy chọn: điền link Raw GitHub nếu bạn muốn tự động tải Rule.csv / Tồn kho từ repo riêng của bạn.
  // Để trống nếu bạn upload file trực tiếp trên giao diện web.
  remoteRuleCsvUrl: '',
  remoteInventoryUrl: '',
  remoteAgedInventoryUrl: '',
  // Tùy chọn: điền thông tin Supabase project của riêng bạn để đồng bộ đa thiết bị & bật Supabase Auth.
  // Lưu ý: CHỈ dùng Publishable Key (sb_publishable_...) hoặc Anon Key, TUYỆT ĐỐI KHÔNG dùng Secret / service_role key.
  supabaseUrl: 'https://pxnzewkwaapjulqabhey.supabase.co',
  supabasePublishableKey: 'sb_publishable_SXQGDYFt3xz-aMhA9PdujA_fPZQKsSV',
  supabaseAnonKey: 'sb_publishable_SXQGDYFt3xz-aMhA9PdujA_fPZQKsSV',
  supabaseTable: 'dashboard_state',
  supabaseRowId: 'main',
  // Bảo vệ tuyến đường bằng Supabase Auth (chỉ có hiệu lực khi đã cấu hình supabaseUrl + Key):
  // - true: Bắt buộc đăng nhập để xem toàn bộ Dashboard (#overview, #sales, #transactions, #promotions, #management).
  // - false: Cho phép khách mở link xem báo cáo chung công khai (Chỉ xem), chỉ bắt buộc đăng nhập Admin/Staff để sửa/tải file.
  requireAuthForAllRoutes: false,
  // Cấu hình Gemini API (tùy chọn): API Key KHÔNG lưu ở đây — chỉ nhập trên trình duyệt (LocalStorage/SessionStorage).
  geminiModel: 'gemini-4-hydrogen',
  geminiProxyUrl: '',
  // Mã PIN mặc định để mở khóa quyền Quản trị khi chạy chế độ cục bộ chưa bật Supabase Auth.
  // Có thể bật/đổi trong tab Quản Lý Dữ Liệu -> Bảo mật & Đồng bộ.
  defaultAdminPin: '1234',
  requirePinForAdmin: false,
  // Target mặc định theo từng tháng (YYYY-MM)
  defaultMonthlyTargets: {
    '2026-12': {
      TOTAL: 417,
      PHONE: 178,
      'TAI NGHE': 33,
      PAD: 16,
      'ỐP LƯNG': 24,
      'OPPO CARE': 48,
      MDCL: 93,
      'SẠC DỰ PHÒNG': 9,
      WATCH: 16
    }
  }
};
