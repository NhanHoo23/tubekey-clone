// Cấu hình chung của app — tương ứng app-config.php của bản gốc.

export const APP_CONFIG = Object.freeze({
  toolName: 'Tiện ích Website Tìm Từ Khóa Youtube',
  toolNameUpper: 'TIỆN ÍCH WEBSITE TÌM TỪ KHÓA YOUTUBE',
  brand: 'TubeKey Clone',
  supportEmail: 'support@example.com',
  guideUrl: '' // để trống: hiện thông báo "chưa cấu hình"
});

// Ngôn ngữ tìm kiếm (ISO 639-1) theo khu vực — dùng cho relevanceLanguage.
export const REGION_LANGUAGES = {
  VN: 'vi', US: 'en', GB: 'en', IN: 'hi', JP: 'ja', KR: 'ko', TH: 'th',
  ID: 'id', PH: 'en', MY: 'ms', SG: 'en', DE: 'de', FR: 'fr', RU: 'ru',
  BR: 'pt', MX: 'es', AU: 'en', CA: 'en', ES: 'es'
};

// 19 khu vực — giống danh sách gốc.
export const COUNTRIES = [
  { code: 'VN', name: 'Việt Nam' },
  { code: 'US', name: 'Hoa Kỳ (Mỹ)' },
  { code: 'GB', name: 'Vương quốc Anh' },
  { code: 'IN', name: 'Ấn Độ' },
  { code: 'JP', name: 'Nhật Bản' },
  { code: 'KR', name: 'Hàn Quốc' },
  { code: 'TH', name: 'Thái Lan' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'PH', name: 'Philippines' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'DE', name: 'Đức' },
  { code: 'FR', name: 'Pháp' },
  { code: 'RU', name: 'Nga' },
  { code: 'BR', name: 'Brazil' },
  { code: 'MX', name: 'Mexico' },
  { code: 'AU', name: 'Úc' },
  { code: 'CA', name: 'Canada' },
  { code: 'ES', name: 'Tây Ban Nha' }
];

// Ngôn ngữ + seed ngách theo khu vực (dùng cho AI sinh ngách).
export const REGION_PROFILES = {
  VN: { language: 'tiếng Việt', note: 'chỉ dùng từ khóa tiếng Việt tự nhiên tại Việt Nam', seed: 'ngách hot Việt Nam' },
  US: { language: 'English', note: 'US English only, no Vietnamese', seed: 'US trending niches' },
  GB: { language: 'British English', note: 'UK English only, no Vietnamese', seed: 'UK trending niches' },
  IN: { language: 'Hindi or Indian English', note: 'natural language used in India, no Vietnamese', seed: 'India trending niches' },
  JP: { language: '日本語', note: 'Japanese only, use Japanese search phrases', seed: '日本のトレンドニッチ' },
  KR: { language: '한국어', note: 'Korean only, use Hangul search phrases', seed: '한국 트렌드 니치' },
  TH: { language: 'ภาษาไทย', note: 'Thai only, use Thai search phrases', seed: 'เทรนด์ไทย' },
  ID: { language: 'Bahasa Indonesia', note: 'Indonesian only, no Vietnamese', seed: 'tren Indonesia' },
  PH: { language: 'English or Tagalog', note: 'Philippine English/Tagalog, no Vietnamese', seed: 'trending niches Philippines' },
  MY: { language: 'Bahasa Malaysia or English', note: 'Malaysian usage, no Vietnamese', seed: 'tren Malaysia' },
  SG: { language: 'English', note: 'Singapore English, no Vietnamese', seed: 'Singapore trending niches' },
  DE: { language: 'Deutsch', note: 'German only, no Vietnamese', seed: 'deutsche Trend-Nischen' },
  FR: { language: 'français', note: 'French only, no Vietnamese', seed: 'niches tendance France' },
  RU: { language: 'русский язык', note: 'Russian only, no Vietnamese', seed: 'трендовые ниши Россия' },
  BR: { language: 'português brasileiro', note: 'Brazilian Portuguese, no Vietnamese', seed: 'nichos em tendência Brasil' },
  MX: { language: 'español mexicano', note: 'Mexican Spanish, no Vietnamese', seed: 'nichos en tendencia México' },
  AU: { language: 'Australian English', note: 'Australian English, no Vietnamese', seed: 'Australia trending niches' },
  CA: { language: 'Canadian English', note: 'Canadian English, no Vietnamese', seed: 'Canada trending niches' },
  ES: { language: 'español de España', note: 'Castilian Spanish, no Vietnamese', seed: 'nichos en tendencia España' }
};

// 16 nhóm ngách mẫu (seed keywords) — giống dữ liệu gốc.
export const NICHE_CATEGORIES = [
  { id: 'tech', label: 'CÔNG NGHỆ & AI', seeds: ['công cụ AI mới', 'hướng dẫn ChatGPT', 'ứng dụng AI', 'review điện thoại', 'mẹo iPhone', 'tự động hóa AI'] },
  { id: 'review', label: 'REVIEW SẢN PHẨM', seeds: ['unboxing sản phẩm', 'review đồ công nghệ', 'review mỹ phẩm', 'đồ gia dụng thông minh', 'sản phẩm viral', 'mua gì đáng tiền'] },
  { id: 'marketing', label: 'MARKETING & TRUYỀN THÔNG', seeds: ['xây kênh YouTube', 'SEO cơ bản', 'chạy quảng cáo', 'tăng trưởng TikTok', 'chiến lược nội dung'] },
  { id: 'sport', label: 'THỂ THAO & BÓNG ĐÁ', seeds: ['bóng đá hôm nay', 'highlight bóng đá', 'lịch thi đấu bóng đá', 'tin thể thao', 'bài tập thể lực'] },
  { id: 'cars', label: 'XE & CÔNG NGHỆ Ô TÔ', seeds: ['review xe máy', 'ô tô điện', 'kinh nghiệm mua xe', 'phụ kiện ô tô', 'bảo dưỡng xe', 'xe tiết kiệm xăng'] },
  { id: 'health', label: 'SỨC KHỎE & LÀM ĐẸP', seeds: ['giảm cân tại nhà', 'yoga tại nhà', 'skincare cơ bản', 'ăn sạch sống khỏe', 'bài tập giảm mỡ', 'chăm sóc tóc'] },
  { id: 'self', label: 'PHÁT TRIỂN BẢN THÂN', seeds: ['vượt qua trì hoãn', 'kỷ luật bản thân', 'thói quen thành công', 'quản lý thời gian', 'tư duy tích cực', 'năng suất cá nhân'] },
  { id: 'edu', label: 'GIÁO DỤC & HỌC TẬP', seeds: ['học tiếng Anh', 'mẹo học nhanh', 'từ vựng IELTS', 'tự học lập trình', 'ôn thi hiệu quả', 'kỹ năng ghi nhớ'] },
  { id: 'food', label: 'ẨM THỰC & NẤU ĂN', seeds: ['món ngon dễ làm', 'nấu ăn gia đình', 'công thức món chay', 'bữa sáng nhanh', 'món ăn healthy'] },
  { id: 'travel', label: 'DU LỊCH & KHÁM PHÁ', seeds: ['du lịch tự túc', 'địa điểm đẹp', 'du lịch tiết kiệm', 'ẩm thực địa phương', 'cắm trại cuối tuần'] },
  { id: 'fun', label: 'GIẢI TRÍ & HÀI HƯỚC', seeds: ['phim hài ngắn', 'tóm tắt phim', 'meme hài hước', 'thử thách vui', 'câu chuyện lạ'] },
  { id: 'pets', label: 'PETS & ĐỘNG VẬT', seeds: ['huấn luyện chó', 'chăm sóc mèo', 'thú cưng đáng yêu', 'thức ăn cho mèo', 'vlog chó mèo'] },
  { id: 'family', label: 'GIA ĐÌNH & ĐỜI SỐNG', seeds: ['mẹo dọn nhà', 'nuôi dạy con', 'tài chính gia đình', 'trang trí nhà nhỏ', 'mẹo nhà bếp', 'đời sống tối giản'] },
  { id: 'art', label: 'NGHỆ THUẬT & SÁNG TẠO', seeds: ['vẽ tranh dễ', 'thiết kế Canva', 'chụp ảnh điện thoại', 'guitar cơ bản', 'ý tưởng sáng tạo'] },
  { id: 'finance', label: 'TÀI CHÍNH & KIẾM TIỀN', seeds: ['kiếm tiền online', 'quản lý tài chính', 'đầu tư cho người mới', 'tiết kiệm tiền'] },
  { id: 'game', label: 'GAME & ESPORT', seeds: ['game mobile hay', 'guide game hot', 'esports Việt Nam', 'setup chơi game', 'game offline miễn phí'] }
];

export const PUBLISHED_OPTIONS = [
  { value: 'any', label: 'Toàn thời gian' },
  { value: 'today', label: 'Hôm nay' },
  { value: 'week', label: 'Tuần này' },
  { value: 'month', label: 'Tháng này' },
  { value: 'year', label: 'Năm nay' }
];

// Các model Gemini mặc định đưa vào select (id hiển thị do người dùng tự chỉnh).
export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', name: '3.5 Flash-Lite — mặc định, tiết kiệm' },
  { id: 'gemini-3-flash-preview', name: '3 Flash Preview — mới, cân bằng' },
  { id: 'gemini-2.5-flash', name: '2.5 Flash — ổn định' },
  { id: 'gemini-2.5-pro', name: '2.5 Pro — phân tích sâu' },
  { id: 'gemini-flash-latest', name: 'Flash Latest — luôn bản mới nhất' }
];
