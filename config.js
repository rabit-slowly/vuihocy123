// =============================================================
// CẤU HÌNH - chỉ cần sửa 2 dòng đầu sau khi tạo dự án Supabase
// Supabase > Project Settings > API (hoặc API Keys)
// =============================================================
window.APP_CONFIG = {
  SUPABASE_URL: 'https://orxidbrjzkqtujvicsju.supabase.co',     // Project URL
  SUPABASE_ANON_KEY: 'sb_publishable_vgNdpDZSoqT9_ADbo3ksrw_UEBctNxW', // anon / publishable key (KHÔNG dùng service_role)

  SITE_NAME: 'Vui Học Y 123',
  // Dung lượng tối đa mỗi video (MB). Gói Supabase miễn phí cho tối đa 50 MB/tệp.
  // Nếu nâng cấp gói trả phí thì tăng số này và tăng giới hạn trong Supabase > Storage > Settings.
  MAX_VIDEO_MB: 50,
  MAX_FILE_MB: 50,
};
