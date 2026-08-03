# Pin Studio

Công cụ cá nhân: thả 1–5 ảnh → Gemini viết title/description/alt text và chọn board → xem trước, sửa → đăng pin lên Pinterest.

Kế hoạch gốc nằm ở [`docs/HANDOFF.md`](docs/HANDOFF.md). **Đọc §1 của nó trước** — pin chỉ công khai khi app đạt Standard access; trước đó mọi pin tạo qua API là sandbox (chỉ chủ app thấy). Code hai tier giống hệt nhau, được duyệt là pin tự public, không sửa gì.

## Cấu trúc

```
web/     PWA Vite + React + TypeScript — toàn bộ UI, gọi Gemini trực tiếp (bring-your-own-key)
worker/  Cloudflare Worker — giữ app_secret: /oauth/start, /oauth/callback, /token/refresh (KV),
         và proxy /api/v5/* sang api.pinterest.com
docs/    HANDOFF.md — kế hoạch + các quyết định đã chốt
```

**Vì sao có proxy `/api/v5/*`:** `api.pinterest.com` không mở CORS cho trình duyệt, nên browser không gọi thẳng được. Worker chuyển tiếp nguyên văn (path, body, Bearer token của client giữ nguyên 1-1 với endpoint v5) và chỉ thêm CORS header. Đây là điểm duy nhất lệch so với handoff §2 Track A ("thay mockPinterest bằng fetch thật") — fetch vẫn thật, chỉ đi qua worker.

## Trạng thái so với handoff

| Track | Trạng thái |
|---|---|
| A — OAuth + tạo pin thật | **Code xong.** Còn việc của người: đăng ký app Pinterest + deploy worker (dưới đây) |
| B — nộp hồ sơ Standard | Việc của người — checklist + kịch bản video ở dưới |
| C — hoàn thiện app | **Xong:** scaffold, tách component, CSS Modules + token §5, Gemini thật (không còn mock nào), localStorage + IndexedDB, 401→refresh→retry 1 lần, PWA + share_target Android, nút Copy nội dung |
| D — hẹn giờ đăng | Chưa làm — chỉ làm sau khi có Standard |

Ghi chú: repo này không có `pin-studio.jsx` (prototype không được commit vào đây), nên app được dựng lại từ spec trong handoff thay vì port. Không có lớp mock nào — mọi call là thật ngay từ đầu, đúng yêu cầu video demo "tuyệt đối không quay bản mock".

## Setup

### 1. Đăng ký app Pinterest

1. Tài khoản Pinterest **business** → [developers.pinterest.com](https://developers.pinterest.com) → tạo app, lấy `app_id` + `app_secret`.
2. Khai redirect URI: `https://<worker-của-bạn>.workers.dev/oauth/callback` (điền sau khi deploy worker cũng được, nhưng phải khớp tuyệt đối).

### 2. Deploy worker

```bash
cd worker
npm install
npx wrangler kv namespace create TOKENS   # điền id trả về vào wrangler.toml
npx wrangler secret put PINTEREST_APP_SECRET
# sửa wrangler.toml: PINTEREST_APP_ID, APP_URL (origin của web app), KV id
npm run deploy
```

Worker giữ `refresh_token` trong KV; client chỉ cầm `access_token` ngắn hạn + một session id ngẫu nhiên. Access token hết hạn → app tự gọi `/token/refresh` (đúng 1 lần rồi mới báo lỗi).

### 3. Chạy / deploy web

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # ra dist/ — deploy lên Cloudflare Pages hoặc host tĩnh bất kỳ
```

Deploy xong nhớ trỏ `APP_URL` trong `wrangler.toml` về origin thật rồi deploy lại worker.

### 4. Cấu hình trong app

- **Worker URL** — nhập ngay ở màn kết nối đầu tiên (hoặc sửa sau trong panel ⚙ trên header): `https://<worker>.workers.dev`
- **Gemini API key** — dán vào ô 🔑 trên header. Lấy ở Google AI Studio, **bắt buộc khoá HTTP referrer** cho key (thêm origin của app); key nằm ở client nên lộ được. Gemini báo 403 = referrer chưa được cho phép, không phải key sai.
- **Gemini model** — trong panel ⚙, mặc định `gemini-2.5-flash`.

Bấm **Kết nối Pinterest** → consent → quay về app là dùng được. Chưa deploy worker thì chọn "Dùng không kết nối" — vẫn soạn nháp và copy nội dung được. Pin tạo qua API lúc này là **sandbox** — đúng thiết kế, không phải bug.

Flow soạn pin: **Post mới** → thả 1–5 ảnh vào slot + ghi chú cho Gemini → **Viết nội dung** → màn Xem trước để sửa và chốt board → **Lưu vào danh sách** → về Home bấm **Đăng pin này** trên từng card.

## Track B — nộp hồ sơ Standard access

Cần đủ: business account · app đã đăng ký · **privacy policy có URL công khai** · video demo.

Video quay **một mạch không cắt**, đủ 4 bước — app đã bố trí sẵn chỗ để quay:

1. Bấm **Kết nối Pinterest** trong app → màn consent của Pinterest.
2. Redirect về app kèm authorization code (thanh URL hiện `/oauth/callback?code=…` trước khi nhảy về app).
3. Đổi code lấy access token — mở terminal chạy `npx wrangler tail` trước khi quay: worker log `oauth: đổi code lấy token OK` đúng lúc đổi. (DevTools Network tab của trang callback cũng được.)
4. Đăng một pin (nút **Đăng pin này** trên card) — toast in rõ **`POST /v5/pins → 201 · pin …`**, card chuyển sang tab Đã đăng với chip `201` + pin id, và `wrangler tail` log `POST https://api.pinterest.com/v5/pins → 201`.

Pin ra sandbox vẫn hợp lệ — reviewer cần thấy call thật, không cần pin public. Hai lý do rớt phổ biến nhất: video không cho thấy phần tích hợp Pinterest, và không quay trọn luồng OAuth.

Trong lúc chờ duyệt, cần pin public gấp: nút **Copy nội dung** trên mỗi card/màn soạn → dán vào pinterest.com đăng tay.

## Những bẫy đã xử trong code

- Ảnh resize trước khi gửi: 1024px/JPEG 0.85 cho Gemini, 2048px/0.9 cho Pinterest (`web/src/lib/images.ts`).
- `link` rỗng → bỏ hẳn key khỏi body `POST /v5/pins`, không gửi `link: ""`.
- Board mới chỉ tạo lúc bấm Đăng pin: `POST /boards` → lấy `board_id` → `POST /pins`.
- Nháp (có ảnh Blob) nằm trong IndexedDB; localStorage chỉ giữ key/cài đặt/phiên. Safari xoá localStorage sau ~7 ngày nếu chưa Add to Home Screen.
- Board list cache localStorage có TTL 24h — guideline Pinterest không cho trữ dữ liệu API lâu dài.
- 1 ảnh → `image_base64`, 2–5 ảnh → `multiple_image_base64` (carousel).
- `share_target` chỉ có trên Android (sau khi Add to Home Screen); iOS dùng file picker như thường.
- Không có nhánh code nào theo tier Trial/Standard.
