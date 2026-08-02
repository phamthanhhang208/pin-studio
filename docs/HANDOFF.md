# Pin Studio — handoff cho Claude Code

Công cụ cá nhân: thả 1–5 ảnh → Gemini viết title/description/alt text và chọn board → xem trước, sửa → đăng pin.

**Mục tiêu là pin công khai, ai cũng thấy.** Điều này quyết định toàn bộ thứ tự ưu tiên bên dưới — đọc §1 trước khi làm gì.

Prototype UI đã xong (`pin-studio.jsx`), có hai lớp mock cần thay.

---

## 1. Ràng buộc chi phối mọi thứ

Pinterest API chỉ cho pin hiện công khai khi app đạt **Standard access**. Ở mức mặc định (Trial), pin tạo qua API là sandbox entity — chỉ chủ app nhìn thấy, không lên feed, không search ra. Cả hai mức đều miễn phí; khác nhau ở duyệt thủ công, không phải tiền.

Hệ quả cho kế hoạch:

- **Standard access là critical path**, và duyệt có thể mất hàng tuần.
- **Nhưng không nộp hồ sơ được nếu chưa có OAuth + tạo pin chạy thật** — video demo bắt buộc phải quay hai thứ đó. Nên OAuth phải build TRƯỚC, không phải sau.
- Toàn bộ giai đoạn build sẽ chạy ở Trial, pin ra sandbox. Đó là bình thường. Code ở hai tier giống hệt nhau, khi duyệt xong pin tự thành public mà không phải sửa dòng nào.
- Trong lúc chờ duyệt, cần pin public gấp thì copy nội dung ra đăng tay.

---

## 2. Thứ tự làm

### Track A — OAuth + tạo pin thật (làm TRƯỚC TIÊN, vì hồ sơ cần nó)

Không nộp được hồ sơ Standard nếu chưa có luồng này chạy thật — reviewer đòi thấy OAuth và một call `POST /v5/pins` thực tế. Đây là vòng luẩn quẩn của Pinterest: phải build xong mới xin được quyền, mà chưa có quyền thì pin vẫn sandbox. Cứ build, sandbox vẫn quay video được.

- [ ] Đăng ký app ở developers.pinterest.com, lấy `app_id` + `app_secret`, khai redirect URI
- [ ] Worker tối thiểu (Cloudflare): `/oauth/callback` (đổi code lấy token), `/token/refresh`. Token trong KV
- [ ] Màn Connect thật: consent → redirect → đổi token → `GET /v5/user_account`
- [ ] `GET /v5/boards` để lấy board list thật
- [ ] `POST /v5/pins` với `multiple_image_base64`, log rõ response 201 + pin ID ra UI
- [ ] Thay `mockPinterest` bằng fetch thật (xem §4)

Ở giai đoạn này pin sẽ ra sandbox. Đúng như thiết kế, không phải bug.

### Track B — nộp hồ sơ Standard (ngay khi Track A chạy được)

Việc của người, nhưng nó chặn mọi thứ còn lại nên ghi ở đây.

Cần: business account · app đã đăng ký · privacy policy có URL công khai · video demo.

Video quay **một mạch không cắt**, đủ 4 bước:

1. Bấm connect trong app → màn hình consent của Pinterest
2. Redirect về app kèm authorization code
3. Đổi code lấy access token (quay terminal hoặc DevTools network đều được)
4. Gọi `POST /v5/pins` tới `api.pinterest.com`, thấy rõ response 201 + pin ID

Pin ra sandbox vẫn được — reviewer cần thấy *call thật*, không cần thấy pin public. **Tuyệt đối không quay bản mock.**

Hai lý do bị từ chối phổ biến nhất: video không cho thấy phần tích hợp Pinterest, và video không quay trọn luồng OAuth.

Duyệt có thể mất hàng tuần. Trong lúc chờ thì làm Track C.

### Track C — hoàn thiện app (song song với lúc chờ duyệt)

- [ ] Scaffold Vite + React + TypeScript
- [ ] Port `pin-studio.jsx`, tách component: `Home`, `Compose`, `Preview`, `BoardPicker`
- [ ] CSS trong `<style>` → CSS Modules hoặc Tailwind, giữ nguyên token ở §5
- [ ] Gemini thật: xoá `MOCK_DRAFTS` + `mockGemini`, bỏ nhánh ternary trong `generate()`. Giữ nguyên `responseSchema`
- [ ] Persist: key Gemini + board list → localStorage; bản nháp có ảnh base64 → **IndexedDB** (localStorage sẽ vỡ quota)
- [ ] Bắt 401 → refresh token → retry đúng 1 lần
- [ ] PWA manifest + service worker. `share_target` cho Android; iOS Safari không hỗ trợ, fallback file picker
- [ ] Nút phụ "Copy nội dung" trên mỗi card — để đăng tay khi cần pin public gấp trong lúc chờ duyệt

Khi email duyệt về: không phải sửa gì cả. Pin tự chuyển từ sandbox sang public.

### Track D — sau khi đã có Standard, nếu vẫn còn muốn

- [ ] Hẹn giờ: hàng đợi + Cron Trigger trên Worker, ảnh chờ đăng lưu R2

Không làm scheduler ở client. Service worker không có background execution đáng tin trên mobile; Periodic Background Sync chỉ có trên Chrome, không có trên iOS, và trình duyệt tự quyết lúc nào chạy. Hẹn giờ client-only chỉ nổ khi app đang mở.

---

## 3. Sự thật về Pinterest API (đã kiểm chứng)

- **Tạo pin:** `POST https://api.pinterest.com/v5/pins`
- **Body:** `board_id` (bắt buộc), `title` (≤100), `description` (≤800), `alt_text` (≤500), `link` (tuỳ chọn, ≤2048), `media_source`
- **`media_source.source_type`:** `image_url` | `image_base64` | `multiple_image_urls` | `multiple_image_base64` (carousel 2–5 ảnh) | `video_id`
- **Board:** `POST /v5/boards`, `GET /v5/boards`. Trần tài khoản: 2.000 board, 200.000 pin
- **Scope:** `boards:read`, `boards:write`, `pins:read`, `pins:write`, `user_accounts:read`
- **Không có endpoint search toàn sàn.** Search chỉ tìm trong nội dung của chính user

⚠️ `link` rỗng thì **bỏ hẳn key khỏi body**, đừng gửi `link: ""` — dễ ăn 400.

⚠️ Code ở Trial và Standard **giống hệt nhau**. Đừng viết nhánh riêng theo tier.

### Quyết định đã chốt, không đề xuất lại

| Quyết định | Lý do |
|---|---|
| 1 post = tối đa 5 ảnh | Giới hạn cứng của carousel |
| Không có field `tags` | API v5 không có. Keyword nằm trong title + description + alt_text |
| Description là văn xuôi có keyword, không liệt kê, không hashtag | Pinterest đọc description như văn bản search |
| Không scrape, không Playwright | Vi phạm ToS, rủi ro khoá account |
| Gemini gọi thẳng từ client, key do user nhập | Bring-your-own-key, không dựng backend cho LLM |

---

## 4. Hai lớp mock

**`mockPinterest`** — thay ở Track A. Object có `exchangeToken`, `getUserAccount`, `listBoards`, `createBoard`, `createPin`; mỗi method map 1-1 với một endpoint v5 và có comment endpoint tương ứng. Thay thân hàm, không đụng component.

**`mockGemini` + `MOCK_DRAFTS`** — xoá ở Track C. 5 bản nháp mẫu xoay vòng; bản thứ 4 trả `is_new_board: true` để test nhánh đề xuất board mới. Dùng mấy đoạn description này làm chuẩn giọng văn khi tinh chỉnh prompt trong `buildPrompt`.

`auth.tier` và nút toggle Trial/Standard chỉ để demo. **Bỏ khi làm thật** — tier là thuộc tính của app, không phải state của UI.

---

## 5. Design token

```
--ink    #16191B   chữ chính
--ground #DDE2DA   nền trang (sage grey)
--card   #FBFBF9   nền thẻ
--line   #C6CEC3   viền
--plum   #4A2C46   nhấn phụ, badge board, đổ bóng nút
--cobalt #2743C4   nhấn chính, CTA, focus ring
--muted  #6E766C   chữ phụ
--warn   #B4451F   lỗi, vượt giới hạn ký tự
```

Font: **Bricolage Grotesque** (tiêu đề) · **Inter** (thân) · **JetBrains Mono** (số, nhãn, mã)

Giữ: đổ bóng cứng `3px 3px 0 var(--plum)` ở nút chính, dải ảnh dạng contact sheet, thanh đếm ký tự chuyển đỏ khi vượt 92% giới hạn.

Tối thiểu: responsive xuống 360px, focus ring nhìn thấy được, tôn trọng `prefers-reduced-motion`.

---

## 6. Bẫy đã gặp

- **Resize ảnh trước khi gửi Gemini.** Ảnh điện thoại 4–5MB, base64 phình thêm 33%. Đã có `fileToResizedBase64` (1024px, JPEG 0.85)
- **Key Gemini ở client là lộ được.** Chấp nhận với tool cá nhân, nhưng phải khoá HTTP referrer trong Google AI Studio
- **Safari xoá localStorage sau ~7 ngày** nếu chưa Add to Home Screen
- **Guideline Pinterest cấm lưu trữ dữ liệu API** ngoài mục đích phân tích campaign — cân nhắc trước khi cache board list lâu dài
- **Board mới chỉ tạo lúc submit**, không phải lúc lưu nháp. Thứ tự: `POST /boards` → lấy `board_id` → `POST /pins`
- **Gemini báo 403** thường là referrer restriction, không phải key sai

---

## 7. Ngoài phạm vi

Đã cân nhắc và loại:

- Repin/curate tự động từ Pinterest — không có search API; scrape thì vi phạm ToS
- Tự tìm "URL gốc" của ảnh bất kỳ — không suy ra được từ pixel. Cần luồng này thì làm Chrome extension riêng (`contextMenus` cho sẵn `srcUrl` + `pageUrl`)
- Video pin — luồng upload nhiều bước qua `/v5/media`
- Đa người dùng — tool một người
