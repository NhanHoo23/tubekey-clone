# TubeKey Clone — Tiện ích Website Tìm Từ Khóa Youtube

Bản clone học tập của [tubekey.vn](https://tubekey.vn/) (code viết lại sạch bằng phương pháp reverse-engineering).
React 18 + Vite + Tailwind.

**🌐 Bản public (BYOK):** https://nhanhoo23.github.io/tubekey-clone/ — người dùng tự nhập API key của mình qua nút **Cài đặt API** (key chỉ lưu trong localStorage của trình duyệt).

**🏠 Bản nội bộ (optional):** chạy trên máy riêng với key nướng sẵn — xem mục dưới.

## Tính năng (6 tab giống bản gốc)

| Tab | Chức năng |
|-----|-----------|
| **TÌM KÊNH & ĐÁNH GIÁ TỪ KHÓA** | Quét kênh theo từ khóa + 19 khu vực + filter sub/video/view; Deep Drill săn kênh nhỏ/mới trend; auto chuyển từ khóa đến khi đủ số kênh mục tiêu; bảng xếp hạng từ khóa AI (9 cột); xuất CSV |
| **PHÂN TÍCH KÊNH ĐỐI THỦ (SPY)** | Nhập link/ID kênh → 25 video mới nhất + VPH; báo cáo AI kết luận 🚀/🎯/⚠️/💀; lưu dự án SPY; xuất báo cáo |
| **THEO DÕI ĐỐI THỦ (TRACKING)** | Snapshot subs/views định kỳ; Tăng Sub/View/Ngày; thu nhập ước tính $; xuất CSV |
| **KIỂM TRA VIDEO** | Stats video + VPH + toàn bộ tags (copy 1 click) + phân tích AI |
| **KIỂM TRA KÊNH** | Stats kênh + sub/ngày + 12 video mới nhất + chuyển sang SPY/Tracking nhanh |
| **TÌM NGÁCH YOUTUBE** | 19 khu vực × 16 nhóm ngách; AI sinh 6 ngách tiềm năng; quét video/kênh thật; grid + gợi ý chủ đề; lịch sử nghiên cứu |

## Lấy API key (cho bản public)

1. **YouTube Data API key** — [Google Cloud Console](https://console.cloud.google.com/) → tạo project → Enable *YouTube Data API v3* → Credentials → Create API key. Tạo nhiều project để xoay quota (free 10.000 unit/ngày/project, reset ~14–15h VN).
2. **Gemini API key** — [Google AI Studio](https://aistudio.google.com/app/apikey) → Create API key (free 500 request/ngày với flash-lite).

## Chế độ nội bộ (internal mode)

```bash
cp .env.example .env.local   # rồi điền key thật vào .env.local
npm install
npm run dev                  # http://localhost:5173 — key đã nướng sẵn, ẩn UI Cài đặt API
```

- `.env.local` **không bao giờ được commit** (đã nằm trong .gitignore)
- Không có `.env.local` → app chạy BYOK với UI Cài đặt API hiển thị
- Key hết quota **tự reset hằng ngày** (giờ Pacific) và tự xoay vòng tròn trong app
- Serve cho team qua LAN: `npm run dev` rồi mở URL `Network` (http://192.168.x.x:5173) trên các máy cùng wifi

## Build & deploy

```bash
npm run build      # dist/ — build không chứa key nếu không có .env.local
npm run preview    # xem thử bản build
```

Deploy GitHub Pages tự động qua GitHub Actions (`.github/workflows/deploy.yml`) mỗi khi push vào `main`.

## Kiến trúc

```
src/
├── App.jsx / AppState.jsx        # shell + context (keys, toasts, video preview)
├── components/                   # Header, Tabs, Toasts, ApiSettingsModal, VideoPreviewModal
├── tabs/                          # 6 tab tính năng
├── lib/
│   ├── builtin-keys.js            # đọc key từ env (.env.local) — chế độ nội bộ
│   ├── sequentialKeys.js          # engine xoay key tròn (quota Pacific, cooldown 60s)
│   ├── gemini.js                  # client Gemini + preset thinking HIGH/MEDIUM/LOW
│   ├── youtube.js                 # wrapper YouTube Data API v3
│   └── store.js / format.js / config.js
└── styles/index.css               # hệ thống design vtw-*
```

## Ghi chú

- Project phục vụ học tập; không liên kết với tubekey.vn. Không sao chép code gốc — logic được viết lại dựa trên hành vi quan sát được.
