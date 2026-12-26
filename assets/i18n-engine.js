/**
 * Full-Page Trilingual I18n Engine (VI / EN / ZH) for OPPO Store Dashboard.
 * - Dịch toàn bộ giao diện tĩnh (index.html) lẫn nội dung render động (KPI, Bảng nhân sự, Đơn hàng,
 *   KPI Kỹ thuật, Khuyến mãi, Quản lý dữ liệu, Đăng nhập, Trợ lý AI, Toast, Modal).
 * - Ghi nhớ văn bản gốc tiếng Việt bằng WeakMap để chuyển đổi qua lại VI <-> EN <-> ZH không bị lệch.
 * - Tự động theo dõi thay đổi DOM bằng MutationObserver (chống lặp vô hạn) và lưu ngôn ngữ vào LocalStorage.
 */
(function () {
  const LANG_STORAGE_KEY = 'oppo_ui_lang_v1';
  let currentLang = 'vi';
  let isApplying = false;
  let observer = null;
  let pendingNodes = new Set();
  let flushScheduled = false;

  const origTextMap = new WeakMap();
  const origAttrMap = new WeakMap();

  // Từ điển khớp chính xác (VI -> [EN, ZH])
  const EXACT_PHRASES = {
    // Tabs & Navigation
    'Tổng quan điều hành': ['Executive Overview', '运营总览'],
    'Phân tích bán hàng': ['Sales Analytics', '销售分析'],
    'Đối soát đơn hàng': ['Order Reconciliation', '订单对账'],
    'KPI Kỹ thuật & TAT': ['Tech KPI & TAT', '技术 KPI 与 TAT'],
    'Tiện ích khuyến mãi': ['Promotions', '促销工具'],
    'Quản lý dữ liệu': ['Data Management', '数据管理'],
    'Hướng dẫn sử dụng': ['User Guide', '使用指南'],
    'Thao tác nhanh': ['Quick Actions', '快捷操作'],
    'Tải lên Center SO': ['Upload Center SO', '上传 Center SO'],
    'Tải lên GCSM SO': ['Upload GCSM SO', '上传 GCSM SO'],
    'Trợ lý AI Gemini': ['Gemini AI Copilot', 'Gemini AI 助手'],
    'Trợ lý AI': ['AI Copilot', 'AI 助手'],
    'Bảng điều khiển': ['Dashboard', '控制面板'],

    // Topbar, Auth & Banner
    'Đăng nhập': ['Sign in', '登录'],
    'Đăng xuất': ['Sign out', '退出登录'],
    'Đăng ký': ['Sign up', '注册'],
    'Đăng nhập Admin': ['Admin Sign In', '管理员登录'],
    'Đăng nhập Dashboard Cửa Hàng': ['Store Dashboard Sign In', '门店仪表盘登录'],
    'Quay lại Xem Báo Cáo': ['Back to Reports', '返回查看报表'],
    'Chỉ xem': ['View only', '仅查看'],
    'Chỉ đọc': ['Read only', '只读'],
    'Mở tự do': ['Unlocked', '自由访问'],
    'Kết nối Cloud': ['Cloud Connected', '云端已连接'],
    'Đổi khu vực': ['Change Region', '切换区域'],
    'Chia sẻ link xem': ['Share View Link', '分享查看链接'],
    'Đồng bộ Supabase': ['Supabase Synced', 'Supabase 已同步'],
    'Dữ liệu công khai (Snapshot)': ['Public Snapshot', '公开快照数据'],
    'Đã lưu trên trình duyệt': ['Saved in Browser', '已保存至浏览器'],
    'Dữ liệu Demo kiểm thử': ['Demo Test Data', '演示测试数据'],
    'Khởi tạo trống (sẵn sàng nạp file)': ['Empty (Ready to Upload)', '空白初始化（待上传）'],
    'Chưa có dữ liệu upload': ['No uploaded data yet', '暂无上传数据'],
    'Khởi tạo mới': ['Newly initialized', '新初始化'],
    'Giáng Sinh 2026 • Merry Christmas': ['Christmas 2026 • Merry Christmas', '2026 圣诞季 • Merry Christmas'],
    'Noel': ['Xmas', '圣诞'],
    'Tiêu chuẩn': ['Standard', '标准'],
    'Giáng Sinh': ['Christmas', '圣诞主题'],

    // Workspace & Filter Bar
    'Không gian dữ liệu:': ['Workspace:', '数据空间：'],
    'Khu vực đang xem:': ['Viewing Region:', '当前查看区域：'],
    'Cập nhật mới nhất': ['Refresh Live Data', '刷新最新数据'],
    'Trực tiếp': ['Live', '实时'],
    'Bản chụp dự phòng': ['Fallback Snapshot', '备用快照'],
    'OPPO Bạc Liêu (Cửa hàng chính)': ['OPPO Bac Lieu (Main Store)', 'OPPO 薄寮（主门店）'],
    'Mức Độ Hoàn Thành Target Shop & Từng Nhân Viên': ['Shop & Staff Target Completion', '门店及员工目标达成率'],
    'Bấm vào từng thẻ để xem đồng hồ đo chi tiết': ['Click any card to inspect its completion gauge', '点击任意卡片查看仪表盘详情'],
    'Phân Bổ Mức Độ Hoàn Thành': ['Completion Tier Distribution', '目标达成层级分布'],
    'Tổng Quan Kết Quả Thực Hiện': ['Performance Overview', '总体执行结果'],
    'Thời gian đo lường': ['Measurement Period', '统计周期'],
    'Khoảng thời gian đã đo': ['Elapsed Duration', '已统计时长'],
    'Thực hiện / Kế hoạch': ['Actual / Plan', '实际 / 计划'],
    'Mức độ thực hiện': ['Completion Rate', '完成进度'],
    'Chỉ tiêu toàn cửa hàng': ['Store-wide KPI Target', '全店 KPI 目标'],
    'Không gian dữ liệu': ['Workspace', '数据空间'],
    'Target đang áp dụng:': ['Active Target:', '当前目标：'],
    'Target đang áp dụng': ['Active Target', '当前目标'],
    'Dữ liệu chung toàn cửa hàng (Ghi)': ['Store Shared Data (Write)', '门店共享数据（可写）'],
    'Dữ liệu chung cửa hàng (Chỉ xem)': ['Store Shared Data (View only)', '门店共享数据（仅查看）'],
    'Dữ liệu chung cửa hàng (Chỉ đọc)': ['Store Shared Data (Read only)', '门店共享数据（只读）'],
    'Xem dữ liệu chung cửa hàng (Chỉ đọc)': ['View Store Shared Data (Read only)', '查看门店共享数据（只读）'],
    'Target chung cửa hàng': ['Store Shared Target', '门店共同目标'],
    'Target chung toàn cửa hàng': ['Store-wide Shared Target', '全店共同目标'],
    'Target riêng của tôi': ['My Personal Target', '我的个人目标'],
    'Target riêng của tài khoản': ['Account Personal Target', '账号个人目标'],
    'Chỉ đọc (Chống ghi đè)': ['Read-only (Overwrite Protected)', '只读（防覆盖）'],
    'Đang ghi độc lập': ['Independent Write', '独立写入中'],
    'Từ ngày': ['From date', '开始日期'],
    'Đến ngày': ['To date', '结束日期'],
    'Nhân viên': ['Staff', '员工'],
    'Tất cả nhân viên': ['All staff', '全部员工'],
    'Xóa bộ lọc': ['Clear filters', '清除筛选'],
    'Hôm nay': ['Today', '今天'],
    '7 ngày': ['7 days', '近 7 天'],
    'Tháng này': ['This month', '本月'],
    'Tất cả': ['All', '全部'],
    'Khoảng ngày áp dụng toàn trang; lọc nhân viên áp dụng cho các bảng & biểu đồ xu hướng chi tiết.': [
      'Date range applies page-wide; staff filter applies to detailed tables & trend charts.',
      '日期范围适用于全页；员工筛选适用于明细表和趋势图。'
    ],

    // KPI Cards & Badges
    'TỔNG ĐIỂM HOÀN THÀNH': ['TOTAL KPI POINTS', '总完成积分'],
    'ĐIỂM BÁN PHONE': ['PHONE KPI POINTS', '手机销售积分'],
    'DOANH THU BÁN LẺ GHI NHẬN': ['RECORDED RETAIL REVENUE', '已计入零售营业额'],
    'TỒN KHO HIỆN TẠI': ['CURRENT INVENTORY', '当前库存'],
    'Chưa nạp': ['Not loaded', '未导入'],
    'Nạp tồn kho →': ['Load inventory →', '导入库存 →'],
    'Bấm để nạp file Tồn kho Center (.csv / .xlsx)': ['Click to load Center Inventory (.csv / .xlsx)', '点击导入 Center 库存文件 (.csv / .xlsx)'],
    'Đang chạy': ['In progress', '进行中'],
    'Cần tăng tốc': ['Needs boost', '需加速'],
    'Vượt chỉ tiêu': ['Target exceeded', '超额完成'],
    'Đạt mục tiêu': ['Target met', '达成目标'],
    'Cận đích': ['Near target', '接近目标'],
    'Theo bộ lọc ngày': ['By date filter', '按日期筛选'],
    'Xu hướng Điểm KPI / ngày': ['Daily KPI Points Trend', '每日 KPI 积分趋势'],
    'Xu hướng Doanh thu / ngày': ['Daily Revenue Trend', '每日营业额趋势'],
    'Nhịp đơn Center SO': ['Center SO Daily Pace', 'Center SO 每日节奏'],
    'Nhịp đơn Dịch vụ GCSM': ['GCSM Service Daily Pace', 'GCSM 服务每日节奏'],

    // Category names
    'Tổng Điểm': ['Total Points', '总积分'],
    'Tai Nghe': ['Earbuds', '耳机'],
    'Ốp Lưng': ['Phone Cases', '手机壳'],
    'MDCL (Miếng dán)': ['Screen Film (MDCL)', '钢化膜/贴膜'],
    'MDCL (Miếng dán có phí)': ['Paid Screen Film (MDCL)', '付费贴膜 (MDCL)'],
    'Sạc Dự Phòng': ['Power Bank', '充电宝'],
    'Sạc dự phòng': ['Power Bank', '充电宝'],
    'Phụ kiện': ['Accessories', '配件'],
    'PHỤ KIỆN': ['ACCESSORIES', '配件'],

    // Overview Charts & Sections
    'Tiến Độ Hoàn Thành Điểm Theo Nhóm Hàng': ['KPI Points Progress by Category', '各品类积分达成进度'],
    'Tự động tổng hợp kết quả Center SO và GCSM SO theo bộ lọc.': [
      'Automatically aggregates Center SO and GCSM SO results by active filters.',
      '按当前筛选条件自动汇总 Center SO 与 GCSM SO 业绩。'
    ],
    'Điểm số quy đổi theo từng nhóm sản phẩm': ['Converted points by product category', '按产品品类换算的积分'],
    'Tổng hợp từ dữ liệu bán hàng thực tế Center SO & GCSM SO': [
      'Aggregated from actual Center SO & GCSM SO sales data',
      '汇总自 Center SO 与 GCSM SO 实际销售数据'
    ],
    'Vượt Target (> 100%)': ['Over Target (> 100%)', '超额完成 (> 100%)'],
    'Cận đích (80-99%)': ['Near Target (80-99%)', '接近目标 (80-99%)'],
    'Cần đẩy mạnh (<80%)': ['Needs Push (<80%)', '需冲刺 (<80%)'],
    'Biểu Đồ Xu Hướng & Tiến Độ Target Động': ['Dynamic Trend & Target Pace Chart', '动态趋势与目标进度图'],
    'Đối chiếu lũy kế thực tế với đường mục tiêu chuẩn & dữ liệu cùng kỳ T-1': [
      'Compare actual cumulative pace against target benchmark & prior month (T-1)',
      '将实际累计进度与标准目标线及上月同期 (T-1) 对比'
    ],
    'Lũy kế Target': ['Cumulative Target', '累计目标'],
    'Theo ngày': ['Daily', '按日'],
    'Theo Thứ': ['By Weekday', '按星期'],
    'Nhịp Chạy & Dự Báo Tháng': ['Run Rate & Monthly Forecast', '达成节奏与月度预测'],
    'Xu Hướng Đóng Góp Nhân Sự Theo Ngày': ['Daily Staff Contribution Trend', '员工每日贡献趋势'],
    'Theo dõi nhịp bán hàng mỗi ngày của Top 5 nhân viên (hoặc nhân viên đang lọc)': [
      'Track daily sales momentum of Top 5 staff (or filtered employee)',
      '追踪前 5 名员工（或当前筛选员工）的每日销售节奏'
    ],
    'So Sánh Cùng Thời Điểm Tháng Trước (Số Lượng & Doanh Thu)': [
      'Month-over-Month Same-Period Comparison (Qty & Revenue)',
      '上月同期对比（销量与营业额）'
    ],
    'So Sánh Cùng Thời Điểm Tháng Trước': ['Same-Period MoM Comparison', '上月同期对比'],
    'Cùng thời điểm tháng trước (MTD)': ['Same period last month (MTD)', '上月同期 (MTD)'],
    'So với toàn bộ tháng trước': ['vs Full previous month', '对比上月全月'],
    'Chưa có dữ liệu tháng trước (T-1).': ['No previous month (T-1) data yet.', '暂无上月 (T-1) 对比数据。'],
    'Chưa có dữ liệu T-1': ['No T-1 data', '暂无 T-1 数据'],
    'Chưa nạp dữ liệu tháng trước': ['Previous month not loaded', '未导入上月数据'],
    'Biểu Đồ Đối Chiếu Nhóm Hàng': ['Category Comparison Chart', '品类对比图表'],
    'Chi Tiết Tăng Trưởng Theo Nhóm Hàng': ['Growth Details by Category', '各品类增长明细'],
    'Top Sản Phẩm / Model Biến Động Mạnh Nhất So Với Tháng Trước': [
      'Top Products / Models with Biggest MoM Change',
      '环比变动最大产品 / 机型 TOP'
    ],
    'Sắp xếp theo mức chênh lệch doanh thu': ['Sorted by revenue variance', '按营业额差额排序'],
    'SL Tháng này': ['This Month Qty', '本月销量'],
    'DT Tháng này': ['This Month Rev', '本月营业额'],

    // Commission Table & Policy Section
    'Doanh Số, Điểm & Hoa Hồng Nhân Sự (Chính sách 30K / 40K)': [
      'Staff Sales, Points & Commission (30K / 40K Policy)',
      '员工销量、积分与提成（30K / 40K 政策）'
    ],
    '30.000đ/điểm (≤100% Target) • 40.000đ/điểm (>100% phần vượt) • Cộng gộp tất cả nhóm SP • Xếp theo thời gian bán thực tế': [
      '30,000 VND/pt (≤100% Target) • 40,000 VND/pt (>100% excess) • All categories combined • Ordered by actual completion time',
      '30,000 盾/分（≤100% 目标）• 40,000 盾/分（>100% 超额部分）• 全品类合并 • 按实际成交时间排序'
    ],
    'Xuất Excel Hoa Hồng': ['Export Commission Excel', '导出提成 Excel'],
    'Cấu hình 30K/40K & Vai trò': ['30K/40K Rules & Roles', '30K/40K 规则与角色配置'],
    'Quy tắc đang chạy:': ['Active policy:', '当前规则：'],
    'Nhân viên & Vai trò': ['Staff & Role', '员工与角色'],
    'Target / Lũy kế': ['Target / Cum.', '目标 / 累计'],
    'Điểm 30K / 40K': ['30K / 40K Pts', '30K / 40K 积分'],
    'Điểm (30K/40K)': ['Points (30K/40K)', '积分 (30K/40K)'],
    'Doanh thu': ['Revenue', '营业额'],
    'Độc lập / Phối hợp': ['Solo / Co-sell', '独立 / 协作'],
    'Độc lập / PH': ['Solo / Co-sell', '独立 / 协作'],
    'Hoa hồng (VNĐ)': ['Commission (VND)', '提成 (VND)'],
    'Chi tiết đơn': ['Order Details', '订单明细'],
    'Tỷ trọng': ['Share', '占比'],
    'Chưa có dữ liệu giao dịch phù hợp': ['No matching transactions found', '暂无符合条件的交易数据'],
    'Chưa có Target → tạm 30K': ['No target yet → temp 30K', '暂无目标 → 暂按 30K'],
    'Chính Sách Hoa Hồng Theo Điểm Số (30K / 40K • Phối Hợp 60/40)': [
      'Points-Based Sales Commission Policy (30K / 40K • 60/40 Co-sell)',
      '积分制销售提成政策（30K / 40K • 60/40 协作分成）'
    ],
    'Cơ cấu CX tại cửa hàng (Mục 6)': ['Store CX Setup (Section 6)', '门店 CX 配置（第 6 条）'],
    'Cửa hàng CÓ CX (CHT luôn cố định 30K/đ)': ['Store HAS CX (Manager fixed 30K/pt)', '门店有 CX（店长固定 30K/分）'],
    'Không có CX (CHT tính 30K/40K theo Target cửa hàng)': ['No CX (Manager uses store target 30K/40K)', '无 CX（店长按门店目标 30K/40K）'],
    'Phạm vi đơn GCSM SO': ['GCSM SO Scope', 'GCSM SO 计提范围'],
    'Target tổng điểm cửa hàng (tất cả nhóm SP)': ['Store Total Points Target (all categories)', '门店总积分目标（全品类）'],
    'Lưu chính sách & Tính lại': ['Save Policy & Recalculate', '保存政策并重算'],
    'Lưu nhân sự': ['Save Staff', '保存员工'],
    'Lấy Target từ Tài khoản': ['Load Account Targets', '读取账号目标'],
    'Cửa hàng CÓ CX (CHT 30K cố định)': ['Store HAS CX (Manager fixed 30K)', '有 CX 门店（店长固定 30K）'],
    'Cửa hàng KHÔNG CX (CHT 30K/40K theo CH)': ['No-CX Store (Manager 30K/40K by store)', '无 CX 门店（店长按门店 30K/40K）'],

    // Alerts, Insights & Inventory
    'Cảnh Báo & Đề Xuất Hành Động': ['Alerts & Action Plan', '预警与行动建议'],
    'Cảnh Báo Quản Lý': ['Management Alerts', '管理预警'],
    'Phân tích sâu bằng AI': ['Deep AI Analysis', 'AI 深度分析'],
    'Soạn báo cáo Zalo bằng AI': ['Draft Zalo Report with AI', 'AI 生成 Zalo 汇报'],
    'Tự động cập nhật': ['Auto-updated', '自动更新'],
    'Phân tích tự động theo tiến độ Target và dữ liệu bán hàng hiện tại.': [
      'Automated analysis based on current Target pace and sales data.',
      '根据当前目标进度与销售数据自动分析。'
    ],
    'Chiến Lược Bán Hàng & Quản Trị Tồn Kho': ['Sales Strategy & Inventory Management', '销售策略与库存管理'],
    'Nạp / Cập nhật tồn kho': ['Load / Update Inventory', '导入 / 更新库存'],
    'Model tồn kho': ['Inventory Models', '库存机型'],
    'Tên sản phẩm / Model': ['Product / Model Name', '产品 / 机型名称'],
    'Tên sản phẩm': ['Product Name', '产品名称'],
    'Sản phẩm / Model': ['Product / Model', '产品 / 机型'],
    'Hạng mục': ['Category', '品类'],
    'Loại': ['Type', '类型'],
    'Tồn hiện tại': ['Current Stock', '当前库存'],
    'Tổng tồn hiện tại': ['Total Current Stock', '当前总库存'],
    'Đã bán (lọc)': ['Sold (filtered)', '已售（筛选）'],

    // Sales Analytics Tab
    'Biểu Đồ So Sánh Target & Thực Đạt': ['Target vs Actual Comparison Chart', '目标 vs 实际达成对比图'],
    'So sánh Điểm thực tế đạt được so với Target tháng từng danh mục': [
      'Compare actual points achieved against monthly target per category',
      '对比各品类实际达成积分与月度目标'
    ],
    'Xu Hướng Doanh Thu & Điểm Bán Theo Ngày': ['Daily Revenue & Sales Points Trend', '每日营业额与销售积分趋势'],
    'Cơ Cấu Điểm Đạt Được': ['Score Breakdown', '积分构成'],
    'Tỷ trọng đóng góp điểm theo danh mục': ['Points contribution share by category', '各品类积分贡献占比'],
    'Top 10 Sản Phẩm / Model Bán Chạy Nhất': ['Top 10 Best-Selling Products / Models', '热销产品 / 机型 TOP 10'],
    'Xếp hạng theo tổng điểm đóng góp và số lượng xuất bán': [
      'Ranked by total points contributed and units sold',
      '按总贡献积分与销量排名'
    ],
    'Chi Tiết Doanh Số Theo Sản Phẩm': ['Sales Details by Product', '按产品销售明细'],
    'Số lượng (SL) & Doanh thu bán lẻ': ['Quantity & Retail Revenue', '数量与零售营业额'],
    'Số lượng': ['Quantity', '数量'],
    'Tổng điểm': ['Total Points', '总积分'],
    'Điểm KPI': ['KPI Points', 'KPI 积分'],
    'Điểm': ['Points', '积分'],

    // Transactions Tab
    'Tra Cứu & Phân Chia Phối Hợp Từng Đơn Hàng': ['Order Lookup & Co-Sell Split', '订单查询与协作分成'],
    'Tổng hợp hai nguồn, có lọc ngày và nhân viên': ['Combined Center SO & GCSM SO with date and staff filters', '汇总双数据源，支持按日期与员工筛选'],
    'Tất cả nguồn (Center SO + GCSM SO)': ['All Sources (Center SO + GCSM SO)', '全部来源 (Center SO + GCSM SO)'],
    'Center SO (Bán máy & IoT)': ['Center SO (Phones & IoT)', 'Center SO（手机与 IoT）'],
    'GCSM SO (Service & Phụ kiện)': ['GCSM SO (Service & Accessories)', 'GCSM SO（服务与配件）'],
    'Tất cả nhóm hàng': ['All Categories', '全部品类'],
    'Tất cả chế độ hoa hồng': ['All Commission Modes', '全部提成模式'],
    'Bán độc lập (100%)': ['Solo Sale (100%)', '独立销售 (100%)'],
    'Phối hợp KTV (60/40)': ['Co-sell with Tech (60/40)', '与技师协作 (60/40)'],
    'Phối hợp KTV (60% / 40%)': ['Co-sell with Tech (60% / 40%)', '与技师协作 (60% / 40%)'],
    'Phối hợp CX / CHT + KTV': ['CX / Manager + Tech Co-sell', 'CX / 店长 + 技师协作'],
    'Hỗ trợ CH khác': ['Cross-Store Support', '跨店支援'],
    'Hỗ trợ cửa hàng khác': ['Cross-Store Support', '跨店支援'],
    'Loại trừ / 0đ hoa hồng': ['Excluded / 0 VND Comm.', '不计提 / 0 盾提成'],
    'Loại trừ vật tư HM': ['Exclude After-Sales Material', '排除售后物料'],
    'Có phần vượt Target (40K/đ)': ['Has Over-Target Pts (40K/pt)', '含超额积分 (40K/分)'],
    'Nhóm hàng': ['Category', '品类'],
    'Sát nhịp Target': ['On Target Pace', '紧跟目标节奏'],
    'Tự tính KPI-SC & KPI-KT từ dữ liệu gốc': ['Auto-calculate KPI-SC & KPI-KT from raw files', '从原始数据自动计算 KPI-SC 与 KPI-KT'],
    'Lũy kế thực tế': ['Actual Cumulative', '实际累计'],
    'Thời gian': ['Time', '时间'],
    'Nguồn': ['Source', '来源'],
    'Mã đơn hàng': ['Order No.', '订单号'],
    'NV chính': ['Primary Staff', '主销售'],
    'Chế độ / KTV phối hợp': ['Mode / Co-sell Tech', '模式 / 协作技师'],
    'Lũy kế tháng': ['Monthly Cum.', '月度累计'],
    'Hoa hồng đơn': ['Order Comm.', '单笔提成'],
    'Xuất Excel': ['Export Excel', '导出 Excel'],
    'Không có giao dịch nào phù hợp bộ lọc.': ['No transactions match the active filters.', '没有符合筛选条件的交易。'],
    'Mỗi trang hiển thị tối đa 200 giao dịch mới nhất khớp bộ lọc': [
      'Displays up to 200 most recent matching transactions per page',
      '每页最多显示 200 条最新匹配交易'
    ],

    // Tech KPI & TAT Tab
    'Trung Tâm Tự Tính KPI Kỹ Thuật, Năng Suất & TAT': ['Tech KPI, Productivity & TAT Center', '技术 KPI、人效与 TAT 自动计算中心'],
    'Tháng báo cáo': ['Report Month', '报告月份'],
    'Các tháng đã lưu': ['Saved Months', '已保存月份'],
    '— Tháng đã lưu —': ['— Saved Months —', '— 已保存月份 —'],
    'Mã cửa hàng (SC Code) tính KPI': ['Service Center Code (SC Code)', '服务中心代码 (SC Code)'],
    'Xem mẫu T11': ['Load Nov Sample', '查看 11 月示例'],
    'Lấy từ GCSM SO': ['Import from GCSM SO', '从 GCSM SO 导入'],
    'Xóa tháng': ['Clear Month', '清除本月'],
    'Chọn file Excel': ['Choose Excel Files', '选择 Excel 文件'],
    'Bấm chọn hoặc kéo thả 1 hay nhiều file Excel / CSV (.xlsx, .xls, .csv) vào đây': [
      'Click or drag & drop one or more Excel / CSV files (.xlsx, .xls, .csv) here',
      '点击或拖拽一个或多个 Excel / CSV 文件 (.xlsx, .xls, .csv) 到此处'
    ],
    'Chưa nạp dữ liệu tháng này': ['No data loaded for this month', '本月尚未导入数据'],
    'Chưa nạp file KPI Kỹ thuật cho tháng này': ['No Tech KPI file loaded for this month', '本月尚未导入技术 KPI 文件'],
    'Chưa nạp dữ liệu': ['No data loaded', '暂无数据'],
    'Copy báo cáo gửi Zalo': ['Copy Report for Zalo', '复制 Zalo 汇报'],
    'Biểu Đồ Tỷ Lệ Đạt Các Chỉ Số Kỹ Thuật & Chất Lượng': ['Tech & Quality KPI Achievement Chart', '技术与质量指标达成率图表'],
    'Bảng Kết Quả KPI-KT (Kỹ Thuật Viên Tại SC & Toàn Quốc)': ['KPI-KT Results (SC Technicians & Nationwide)', 'KPI-KT 结果表（本站及全国技师）'],
    'Máy Tính TCNLKT & Mô Phỏng Cải Thiện': ['TCNLKT Calculator & Improvement Simulator', 'TCNLKT 计算器与提升模拟'],
    'Lưu TCNLKT': ['Save TCNLKT', '保存 TCNLKT'],
    'Soi Lỗi Chi Tiết Từng Phiếu & Bảng Xếp Hạng SC': ['Ticket Error Audit & SC Leaderboard', '工单异常排查与 SC 排名'],

    // Promotions Tab
    'Tra Cứu Khuyến Mãi & Cơ Hội Bán Hàng': ['Promotions & Sales Opportunities Lookup', '促销政策与销售机会查询'],
    'Tra cứu giá bán lẻ, ưu đãi mua kèm, quà tặng Điện thoại & IoT T12 (hỗ trợ nạp CSV mới).': [
      'Look up retail prices, bundle discounts & gifts for Dec Phones & IoT (supports custom CSV).',
      '查询 12 月手机与 IoT 零售价、组合优惠及赠品（支持导入新 CSV）。'
    ],
    'Khuyến mãi Điện thoại': ['Phone Promotions', '手机促销'],
    'Khuyến mãi IoT & Phụ kiện': ['IoT & Accessories Promotions', 'IoT 与配件促销'],

    // Management Tab
    'Điều Chỉnh Target Tháng': ['Monthly Target Configuration', '月度目标调整'],
    'Tháng áp dụng': ['Target Month', '适用月份'],
    'Target tháng đang chọn': ['Selected Month Target', '所选月份目标'],
    'Lưu Target': ['Save Target', '保存目标'],
    'Khôi phục gốc': ['Reset Default', '恢复默认'],
    'Xuất Báo Cáo & Sao Lưu': ['Reports Export & Backup', '报表导出与备份'],
    'Xuất báo cáo Excel theo ngày': ['Export Daily Excel Report', '导出每日 Excel 报表'],
    'Xuất Excel ngày': ['Export Daily Excel', '导出日报 Excel'],
    'Dữ liệu Tháng trước (T-1) để so sánh cùng thời điểm': ['Previous Month (T-1) Data for Same-Period Comparison', '上月 (T-1) 同期对比数据'],
    'Upload Center SO T-1': ['Upload Center SO T-1', '上传上月 Center SO'],
    'Upload GCSM SO T-1': ['Upload GCSM SO T-1', '上传上月 GCSM SO'],
    'Xóa dữ liệu T-1': ['Clear T-1 Data', '清除 T-1 数据'],
    'Xóa T-1': ['Clear T-1', '清除 T-1'],
    'Sao lưu & Khôi phục toàn bộ dự án (JSON)': ['Full Project Backup & Restore (JSON)', '全项目备份与恢复 (JSON)'],
    'Tải file sao lưu (.json)': ['Download Backup (.json)', '下载备份文件 (.json)'],
    'Tải bản công khai (public-snapshot.json)': ['Download Public Snapshot (public-snapshot.json)', '下载公开快照 (public-snapshot.json)'],
    'Khôi phục từ .json': ['Restore from .json', '从 .json 恢复'],
    'Quản Lý Tồn Kho Trực Tiếp': ['Direct Inventory Management', '直接库存管理'],
    'Nạp trực tiếp file CSV/Excel tồn kho từ máy của bạn (lưu trong trình duyệt & đồng bộ Cloud).': [
      'Upload inventory CSV/Excel directly from your device (saved locally & synced to Cloud).',
      '直接从本地导入库存 CSV/Excel 文件（本地保存并同步至云端）。'
    ],
    'Chưa nạp file tồn kho.': ['No inventory file loaded.', '尚未导入库存文件。'],
    'File Tồn kho Center (.csv / .xlsx)': ['Center Inventory File (.csv / .xlsx)', 'Center 库存文件 (.csv / .xlsx)'],
    'Tải từ URL GitHub đã cấu hình (nếu có)': ['Fetch from configured GitHub URL (if any)', '从已配置的 GitHub URL 加载（如有）'],
    'Quy Tắc Tính Điểm (Rule.csv)': ['Scoring Rules (Rule.csv)', '积分规则 (Rule.csv)'],
    'Thêm, sửa, xóa hoặc nạp lại Rule.csv. Thay đổi sẽ tính lại điểm cho đơn hàng hiện có.': [
      'Add, edit, delete or reload Rule.csv. Changes recalculate points for existing orders.',
      '新增、编辑、删除或重载 Rule.csv，更改将自动重算现有订单积分。'
    ],
    'Lưu Rule': ['Save Rule', '保存规则'],
    'Nạp Rule.csv': ['Load Rule.csv', '导入 Rule.csv'],
    'Tải Rule.csv': ['Download Rule.csv', '下载 Rule.csv'],
    'Mặc định': ['Default', '默认'],
    'Nhóm': ['Group', '分组'],
    'Thao tác': ['Action', '操作'],
    'Xóa': ['Delete', '删除'],
    'Hủy': ['Cancel', '取消'],
    'Quản Lý Tài Khoản, Phân Quyền & Target Riêng': ['Account Management, Roles & Personal Targets', '账号管理、权限与个人目标'],
    'Tải lại danh sách': ['Refresh List', '刷新列表'],
    'Tên hiển thị': ['Display Name', '显示名称'],
    'Email tài khoản': ['Account Email', '账号邮箱'],
    'Phân quyền': ['Role', '角色权限'],
    'Chức danh': ['Title / Role', '职位'],
    'Target điểm tháng': ['Monthly Points Target', '月度积分目标'],
    'Lưu Trữ Online & Bảo Mật Tuyến Đường (Supabase Auth + Realtime)': [
      'Cloud Storage & Route Security (Supabase Auth + Realtime)',
      '云端同步与路由安全（Supabase Auth + Realtime）'
    ],
    'Kiểm tra kết nối': ['Test Connection', '测试连接'],
    'Tải từ Cloud': ['Pull from Cloud', '从云端拉取'],
    'Đẩy lên Cloud ngay': ['Push to Cloud Now', '立即推送至云端'],
    'Copy SQL mở xem công khai': ['Copy Public Read SQL', '复制公开查看 SQL'],
    'Copy SQL thiết lập': ['Copy Setup SQL', '复制初始化 SQL'],
    'Copy SQL kích hoạt': ['Copy Activation SQL', '复制激活 SQL'],
    'Cấu Hình Hệ Thống, Bảo Mật PIN & Supabase Riêng': ['System Settings, PIN Lock & Custom Supabase', '系统配置、PIN 锁与自定义 Supabase'],
    'Lưu Cài Đặt Hệ Thống': ['Save System Settings', '保存系统设置'],
    'Bắt buộc đăng nhập Supabase Auth để xem toàn bộ Dashboard (Protected Routes)': [
      'Require Supabase Auth sign-in to view entire Dashboard (Protected Routes)',
      '强制登录 Supabase Auth 才能查看全部仪表盘（受保护路由）'
    ],
    'Bật khóa mã PIN cục bộ (dùng khi chưa kết nối Supabase Auth)': [
      'Enable local PIN lock (used when Supabase Auth is not connected)',
      '启用本地 PIN 锁（未连接 Supabase Auth 时生效）'
    ],
    'Tên Khu Vực & Cửa Hàng Theo Tài Khoản': ['Region & Store Name by Account', '按账号自定义区域与门店名称'],
    'Đổi Tên Khu Vực / Cửa Hàng': ['Edit Region / Store Name', '修改区域 / 门店名称'],
    'Lưu khu vực': ['Save Region', '保存区域'],
    'Lưu Tên Khu Vực': ['Save Region Name', '保存区域名称'],
    'Lưu Cấu Hình AI': ['Save AI Config', '保存 AI 配置'],
    'Xóa Key cục bộ': ['Clear Local Key', '清除本地密钥'],
    'Mở Trợ lý AI': ['Open AI Copilot', '打开 AI 助手'],
    'Trợ Lý AI Cửa Hàng — Gemini API (Interactions API)': ['Store AI Copilot — Gemini API (Interactions API)', '门店 AI 助手 — Gemini API'],

    // Theme Settings Drawer
    'Cài đặt giao diện': ['Theme Settings', '界面设置'],
    'Chế độ màu': ['Color Mode', '颜色模式'],
    'Tự động': ['Auto', '自动'],
    'Tối': ['Dark', '深色'],
    'Sáng': ['Light', '浅色'],
    'Chủ đề mùa lễ hội': ['Seasonal Theme', '节日主题'],
    'Màu chủ đạo': ['Theme Color', '主题配色'],
    'Mặc định (Xanh)': ['Default (Blue)', '默认蓝'],
    'OPPO Xanh lá': ['OPPO Emerald', 'OPPO 翠绿'],
    'Tím Royal': ['Royal Purple', '皇家紫'],
    'Xanh Đại dương': ['Ocean Cyan', '海洋青'],
    'Hồng Ruby': ['Ruby Pink', '宝石红'],
    'Kiểu thanh bên (Sidebar)': ['Sidebar Style', '侧边栏样式'],
    'Mở rộng': ['Expanded', '展开'],
    'Thu gọn': ['Mini', '收起'],
    'Khôi phục giao diện mặc định': ['Reset Default Theme', '恢复默认界面'],

    // Guide Tab Headings
    '1. Tổng Quan 7 Khu Vực Chức Năng': ['1. Overview of 7 Functional Modules', '1. 七大功能模块总览'],
    '2. Nạp Center SO, GCSM SO & So Sánh T-1': ['2. Loading Center SO, GCSM SO & T-1 Comparison', '2. 导入 Center SO、GCSM SO 与上月对比'],
    '3. Đa Tài Khoản Supabase, Chống Ghi Đè & Target Riêng': [
      '3. Multi-Account Supabase, Overwrite Protection & Personal Targets',
      '3. Supabase 多账号、防覆盖与个人目标'
    ],
    '4. Giao Diện Hope UI, Đa Ngôn Ngữ & Trợ Lý AI': [
      '4. Hope UI Theme, Multi-Language & AI Copilot',
      '4. Hope UI 主题、多语言与 AI 助手'
    ],

    // Delete member modal
    'Xác Nhận Xóa Tài Khoản': ['Confirm Account Deletion', '确认删除账号'],
    'Thao tác vĩnh viễn • Không thể hoàn tác': ['Permanent action • Cannot be undone', '永久操作 • 无法撤销'],
    'Xóa vĩnh viễn tài khoản': ['Permanently Delete Account', '永久删除账号'],

    // Common Placeholders
    'Tìm nhanh đơn hàng, sản phẩm, nhân viên...': ['Quick search orders, products, staff...', '快速搜索订单、产品、员工...'],
    'Tìm nhanh model trong Rule...': ['Quick search model in rules...', '快速搜索规则机型...'],
    'Tên Model / Sản phẩm...': ['Model / Product name...', '机型 / 产品名称...'],
    'Nhóm (VD: PHONE)': ['Group (e.g. PHONE)', '分组（如 PHONE）'],
    'Tìm theo mã đơn, sản phẩm, nhân viên...': ['Search by order no., product, staff...', '按订单号、产品、员工搜索...'],
    'Tìm sản phẩm tồn kho...': ['Search inventory products...', '搜索库存产品...'],
    'Tên khu vực (VD: Cà Mau, Sóc Trăng...)': ['Region name (e.g. Ca Mau, Soc Trang...)', '区域名称（如金瓯、朔庄...）'],
    'Tên khu vực của bạn (VD: Cà Mau, Sóc Trăng, Cần Thơ...)': ['Your region name (e.g. Ca Mau, Soc Trang, Can Tho...)', '您的区域名称（如金瓯、朔庄、芹苴...）']
  };

  // Quy tắc dịch mẫu động (Regex -> hàm trả về [en, zh])
  const PATTERN_RULES = [
    [
      /^Đạt\s+([\d.,]+%)\s+chỉ tiêu tháng$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} of monthly target` : `已达成月度目标 ${m[1]}`)
    ],
    [
      /^Hoàn thành\s+([\d.,]+%)\s*•\s*A7 Pro:\s*(\d+)\s*máy$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} achieved • A7 Pro: ${m[2]} units` : `完成 ${m[1]} • A7 Pro：${m[2]} 台`)
    ],
    [
      /^(\d+)\s+giao dịch GCSM SO hoàn tất\s*•\s*(\d+)\s+đơn Center SO hiệu lực$/i,
      (m, lang) =>
        lang === 'en'
          ? `${m[1]} completed GCSM SO • ${m[2]} valid Center SO`
          : `${m[1]} 笔已完成 GCSM SO • ${m[2]} 笔有效 Center SO`
    ],
    [
      /^(\d+)\s+giao dịch GCSM SO\s*•\s*(\d+)\s+đơn Center SO$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} GCSM SO • ${m[2]} Center SO` : `${m[1]} 笔 GCSM SO • ${m[2]} 笔 Center SO`)
    ],
    [
      /^Trực tiếp\s*•\s*v(\d+)$/i,
      (m, lang) => (lang === 'en' ? `Live • v${m[1]}` : `实时 • v${m[1]}`)
    ],
    [
      /^Trực tiếp theo khu vực(.*)$/i,
      (m, lang) => {
        const tail = m[1].replace(/\(Chỉ xem\)/i, lang === 'en' ? '(View only)' : '（仅查看）');
        return lang === 'en' ? `Live by region${tail}` : `区域实时数据${tail}`;
      }
    ],
    [
      /^Bản công khai đã nhúng(.*)$/i,
      (m, lang) => {
        const tail = m[1].replace(/\(Chỉ xem\)/i, lang === 'en' ? '(View only)' : '（仅查看）');
        return lang === 'en' ? `Embedded public snapshot${tail}` : `内置公开快照${tail}`;
      }
    ],
    [
      /^Cloud đã đồng bộ(.*)$/i,
      (m, lang) => {
        const tail = m[1].replace(/\(Chỉ đọc\)/i, lang === 'en' ? '(Read only)' : '（只读）');
        return lang === 'en' ? `Cloud synced${tail}` : `云端已同步${tail}`;
      }
    ],
    [
      /^Đã lưu Cloud(.*)$/i,
      (m, lang) => (lang === 'en' ? `Saved to Cloud${m[1]}` : `已保存至云端${m[1]}`)
    ],
    [
      /^Đang ghi an toàn\s*\(([^)]+)\)$/i,
      (m, lang) => (lang === 'en' ? `Safe write (${m[1]})` : `安全写入 (${m[1]})`)
    ],
    [
      /^Cập nhật\s+(.+)$/i,
      (m, lang) => (lang === 'en' ? `Updated ${m[1]}` : `更新于 ${m[1]}`)
    ],
    [
      /^(\d+)\s+SP$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} units` : `${m[1]} 件`)
    ],
    [
      /^(\d+)\s+model\s*•\s*Retailer\s+([\d.,]+)$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} models • Retailer ${m[2]}` : `${m[1]} 款机型 • 零售 ${m[2]}`)
    ],
    [
      /^Tổng hoa hồng:\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Total commission: ${m[1]}` : `总提成：${m[1]}`)
    ],
    [
      /^Xem\s+(\d+)\s+đơn$/i,
      (m, lang) => (lang === 'en' ? `View ${m[1]} orders` : `查看 ${m[1]} 单`)
    ],
    [
      /^ĐL:\s*(\d+)(?:\s*•\s*PH:\s*(\d+))?$/i,
      (m, lang) => {
        if (m[2]) return lang === 'en' ? `Solo: ${m[1]} • Co: ${m[2]}` : `独立：${m[1]} • 协作：${m[2]}`;
        return lang === 'en' ? `Solo: ${m[1]}` : `独立：${m[1]}`;
      }
    ],
    [
      /^Tính HH:\s*([\d.,]+)đ$/i,
      (m, lang) => (lang === 'en' ? `Comm pts: ${m[1]}` : `计提分：${m[1]} 分`)
    ],
    [
      /^([\d.,]+)đ\s*\((30K|40K)\)$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} pts (${m[2]})` : `${m[1]} 分 (${m[2]})`)
    ],
    [
      /^([\d.,]+)\s+điểm$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} pts` : `${m[1]} 分`)
    ],
    [
      /^([\d.,]+)\s+đơn$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} orders` : `${m[1]} 单`)
    ],
    [
      /^(\d+)\s+quy tắc$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} rules` : `${m[1]} 条规则`)
    ],
    [
      /^(\d+)\s+nhân sự$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} staff` : `${m[1]} 名员工`)
    ],
    [
      /^(\d+)\s+chờ duyệt$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} pending` : `${m[1]} 待审批`)
    ],
    [
      /^(\d+)\s+dòng$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} rows` : `${m[1]} 行`)
    ],
    [
      /^Hiển thị\s+(\d+)\s*\/\s*(\d+)\s+giao dịch phù hợp$/i,
      (m, lang) => (lang === 'en' ? `Showing ${m[1]} / ${m[2]} matching orders` : `显示 ${m[1]} / ${m[2]} 条匹配订单`)
    ],
    [
      /^Hiển thị\s+(\d+)\s+giao dịch$/i,
      (m, lang) => (lang === 'en' ? `Showing ${m[1]} orders` : `显示 ${m[1]} 条交易`)
    ],
    [
      /^Target CH:\s*([\d.,]+)\s*\/\s*([\d.,]+)đ$/i,
      (m, lang) => (lang === 'en' ? `Store Target: ${m[1]} / ${m[2]} pts` : `门店目标：${m[1]} / ${m[2]} 分`)
    ],
    [
      /^Khu vực\s*•\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Region • ${m[1]}` : `区域 • ${m[1]}`)
    ],
    [
      /^Còn thiếu\s+([\d.,]+)\s*đ(?:iểm)?$/i,
      (m, lang) => (lang === 'en' ? `${m[1]} pts remaining` : `距目标还差 ${m[1]} 分`)
    ],
    [
      /^Vượt\s+([\d.,]+)\s*đ(?:iểm)?$/i,
      (m, lang) => (lang === 'en' ? `+${m[1]} pts over target` : `超出目标 ${m[1]} 分`)
    ],
    [
      /^Mục tiêu:\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Target: ${m[1]}` : `目标：${m[1]}`)
    ],
    [
      /^Thực đạt:\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Actual: ${m[1]}` : `实际达成：${m[1]}`)
    ],
    [
      /^Không gian riêng\s*\(([^)]+)\)$/i,
      (m, lang) => (lang === 'en' ? `Personal Space (${m[1]})` : `个人空间（${m[1]}）`)
    ],
    [
      /^Giám sát:\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Inspecting: ${m[1]}` : `查看中：${m[1]}`)
    ],
    [
      /^Center SO\s*\+\s*MDCL.*$/i,
      (m, lang) =>
        lang === 'en'
          ? 'Center SO + GCSM MDCL (excl. Cases/After-sales)'
          : 'Center SO + GCSM 贴膜（不含手机壳/售后物料）'
    ],
    [
      /^Center SO\s*\+\s*OPPO Care.*$/i,
      (m, lang) =>
        lang === 'en'
          ? 'Center SO + GCSM OPPO Care / Power Bank'
          : 'Center SO + GCSM OPPO Care / 充电宝'
    ],
    [
      /^File gần nhất:\s*(.+)$/i,
      (m, lang) => (lang === 'en' ? `Latest file: ${m[1]}` : `最新文件：${m[1]}`)
    ],
    [
      /^Tiến độ tổng điểm đạt\s+([\d.,]+%)(.*)$/i,
      (m, lang) => (lang === 'en' ? `Total score progress at ${m[1]}${m[2]}` : `总积分进度已达 ${m[1]}${m[2]}`)
    ],
    [
      /^Chỉ tính Center SO.*$/i,
      (m, lang) =>
        lang === 'en'
          ? 'Center SO only (excl. GCSM after-sales)'
          : '仅计 Center SO（不含 GCSM 售后）'
    ]
  ];

  // Cụm từ thay thế theo ranh giới cho các đoạn dài/mô tả còn lại (VI -> [EN, ZH])
  const INLINE_TERMS = [
    ['Tổng quan điều hành', 'Executive Overview', '运营总览'],
    ['Phân tích bán hàng', 'Sales Analytics', '销售分析'],
    ['Đối soát đơn hàng', 'Order Reconciliation', '订单对账'],
    ['KPI Kỹ thuật & TAT', 'Tech KPI & TAT', '技术 KPI 与 TAT'],
    ['Tiện ích khuyến mãi', 'Promotions', '促销工具'],
    ['Quản lý dữ liệu', 'Data Management', '数据管理'],
    ['Hướng dẫn sử dụng', 'User Guide', '使用指南'],
    ['Không gian dữ liệu', 'Workspace', '数据空间'],
    ['Target chung cửa hàng', 'Store Shared Target', '门店共同目标'],
    ['Target cá nhân', 'Personal Target', '个人目标'],
    ['Dữ liệu chung toàn cửa hàng', 'Store Shared Data', '门店共享数据'],
    ['Dữ liệu cục bộ', 'Local Data', '本地数据'],
    ['Chỉ xem công khai', 'Public View Only', '公开仅查看'],
    ['Chỉ xem', 'View only', '仅查看'],
    ['Chỉ đọc', 'Read only', '只读'],
    ['Hoa hồng', 'Commission', '提成'],
    ['Doanh thu', 'Revenue', '营业额'],
    ['Tồn kho', 'Inventory', '库存'],
    ['Nhân viên', 'Staff', '员工'],
    ['Sản phẩm', 'Product', '产品'],
    ['Tháng trước', 'Last Month', '上月'],
    ['Tháng này', 'This Month', '本月'],
    ['Chưa nạp', 'Not loaded', '未导入'],
    ['Hiệu lực', 'Valid', '有效'],
    ['Hoàn tất', 'Completed', '已完成'],
    ['Độc lập', 'Solo', '独立'],
    ['Phối hợp', 'Co-sell', '协作']
  ];

  function translateString(raw, lang) {
    if (!raw || lang === 'vi') return raw;
    const trimmed = raw.trim();
    if (!trimmed) return raw;
    // Bỏ qua chuỗi không chứa ký tự chữ cái hoặc hoàn toàn là số/ký hiệu
    if (!/[A-Za-zÀ-ỹ]/.test(trimmed)) return raw;

    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    const normalized = trimmed.replace(/\s+/g, ' ');
    const idx = lang === 'en' ? 0 : 1;

    // 1. Khớp chính xác
    if (EXACT_PHRASES[normalized]) {
      return `${lead}${EXACT_PHRASES[normalized][idx]}${trail}`;
    }

    // 2. Khớp mẫu động
    for (let i = 0; i < PATTERN_RULES.length; i++) {
      const [re, fn] = PATTERN_RULES[i];
      const m = normalized.match(re);
      if (m) {
        return `${lead}${fn(m, lang)}${trail}`;
      }
    }

    // 3. Nếu còn dấu tiếng Việt, thay thế các cụm từ phổ biến trong câu ngắn/nhãn phụ
    if (/[À-ỹà-ỹ]/.test(normalized) && normalized.length <= 160) {
      let out = normalized;
      let changed = false;
      for (let i = 0; i < INLINE_TERMS.length; i++) {
        const [vi, en, zh] = INLINE_TERMS[i];
        if (out.includes(vi)) {
          out = out.split(vi).join(lang === 'en' ? en : zh);
          changed = true;
        }
      }
      if (changed) return `${lead}${out}${trail}`;
    }

    return raw;
  }

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'PRE' || tag === 'CODE') {
      return true;
    }
    if (el.hasAttribute('data-no-i18n') || el.closest('[data-no-i18n], #langDropdownMenu')) {
      return true;
    }
    return false;
  }

  function translateTextNode(node, lang) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || shouldSkipElement(parent)) return;
    // Bỏ qua các thẻ có data-i18n (đã được setOppoLanguage xử lý trực tiếp)
    if (parent.hasAttribute('data-i18n')) return;

    const currentVal = node.nodeValue || '';
    if (!currentVal.trim()) return;

    let orig = origTextMap.get(node);
    if (orig === undefined) {
      orig = currentVal;
      origTextMap.set(node, orig);
    } else if (lang === 'vi' && currentVal !== orig) {
      // Nếu app vừa ghi đè text mới tiếng Việt khác bản cũ -> cập nhật gốc
      if (/[À-ỹà-ỹ]/.test(currentVal)) {
        orig = currentVal;
        origTextMap.set(node, orig);
      }
    } else if (lang !== 'vi') {
      // Nếu app vừa render lại text tiếng Việt mới vào text node này -> cập nhật gốc
      const expectedPrev = translateString(orig, currentLang);
      if (currentVal !== expectedPrev && /[À-ỹà-ỹ]/.test(currentVal)) {
        orig = currentVal;
        origTextMap.set(node, orig);
      }
    }

    const nextVal = lang === 'vi' ? orig : translateString(orig, lang);
    if (node.nodeValue !== nextVal) {
      node.nodeValue = nextVal;
    }
  }

  function translateElementAttrs(el, lang) {
    if (!el || el.nodeType !== 1 || shouldSkipElement(el)) return;
    const attrs = ['placeholder', 'title', 'aria-label'];
    let saved = origAttrMap.get(el);
    attrs.forEach((attr) => {
      if (attr === 'placeholder' && el.hasAttribute('data-i18n-placeholder')) return;
      if (!el.hasAttribute(attr)) return;
      const cur = el.getAttribute(attr) || '';
      if (!cur.trim()) return;
      if (!saved) {
        saved = {};
        origAttrMap.set(el, saved);
      }
      if (saved[attr] === undefined) {
        saved[attr] = cur;
      } else if (lang !== 'vi' && /[À-ỹà-ỹ]/.test(cur)) {
        const expected = translateString(saved[attr], currentLang);
        if (cur !== expected) saved[attr] = cur;
      }
      const next = lang === 'vi' ? saved[attr] : translateString(saved[attr], lang);
      if (cur !== next) el.setAttribute(attr, next);
    });
  }

  function translateTree(root, lang = currentLang) {
    if (!root) return;
    const prevApplying = isApplying;
    isApplying = true;
    try {
      if (root.nodeType === 3) {
        translateTextNode(root, lang);
        return;
      }
      if (root.nodeType === 1) {
        if (shouldSkipElement(root)) return;
        translateElementAttrs(root, lang);
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
      let n = walker.nextNode();
      while (n) {
        if (n.nodeType === 1) {
          if (!shouldSkipElement(n)) translateElementAttrs(n, lang);
        } else if (n.nodeType === 3) {
          translateTextNode(n, lang);
        }
        n = walker.nextNode();
      }
    } finally {
      isApplying = prevApplying;
    }
  }

  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    const run = () => {
      flushScheduled = false;
      if (currentLang === 'vi' || !pendingNodes.size) {
        pendingNodes.clear();
        return;
      }
      const batch = Array.from(pendingNodes);
      pendingNodes.clear();
      batch.forEach((node) => {
        if (node && document.contains(node)) {
          translateTree(node, currentLang);
        }
      });
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  }

  function startObserver() {
    if (observer || typeof MutationObserver === 'undefined' || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (isApplying || currentLang === 'vi') return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData' && m.target) {
          pendingNodes.add(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((node) => {
            if (node.nodeType === 1 || node.nodeType === 3) pendingNodes.add(node);
          });
        }
      }
      if (pendingNodes.size) scheduleFlush();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function loadSavedLang() {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'zh' || saved === 'vi') return saved;
    } catch (e) { /* ignore */ }
    return 'vi';
  }

  function saveLang(lang) {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch (e) { /* ignore */ }
  }

  function applyLanguage(lang, options = {}) {
    const code = lang === 'en' || lang === 'zh' ? lang : 'vi';
    currentLang = code;
    if (options.persist !== false) saveLang(code);
    if (document.body) {
      startObserver();
      translateTree(document.body, code);
    }
    return code;
  }

  window.OppoI18n = {
    getLang: () => currentLang,
    loadSavedLang,
    applyLanguage,
    translateString,
    translateTree
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();
