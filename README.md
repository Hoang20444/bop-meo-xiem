# Bộp! — Cốc Cốc Bạn Thân

Ứng dụng PWA tối giản phong cách **Sổ Phác Thảo Indie Zine (bút sáp ấm & giấy kem)** để hai người bạn thân gửi những tiếng gõ vui tai cho nhau cùng **bé mèo vẽ tay 360°** sống động ngay trên trình duyệt — **không cần tải app phụ, không cần đăng ký tài khoản rườm rà**.

## Tính năng chính

- **Bé mèo vẽ tay 360° tự do dạo chơi**:
  - Di chuyển tự do toàn màn hình `(X, Y)` với góc xoay 360° mượt mà (24 góc + chu kỳ bước đi 12 frame), tự né nút bấm/thanh điều hướng.
  - Rig 2D tách khớp với **14 biểu cảm vẽ tay** (nháy mắt, cười, ngạc nhiên, ngái ngủ, khó ở, thẹn thùng, nhấc lên lo lắng, đang rơi, chóng mặt `@ @`, chạm đất mochi...).
  - **Kéo thả kiểu Shimeji**: nhấc bổng có độ cao, lắc con lắc đàn hồi theo vận tốc, rắc sao lấp lánh, thả rơi có trọng lực và phản ứng bóng thoại tùy tốc độ ném.
  - **Tương tác trực tiếp**: vuốt đầu (rừ rừ), chọc bụng (xoay 360°), chọc đuôi (hứ!), gõ phím laptop đập tay kiểu Bongo Cat.
- **Engine âm thanh Web Audio phòng thu ấm áp**:
  - Chuỗi xử lý `Highpass 95 Hz → WaveShaper tanh (4× oversample) → Lowpass 7.8 kHz → Compressor → Reverb` giúp êm tai trên tai nghe và rõ nét trên loa điện thoại.
  - Tổng hợp âm hữu cơ theo thang **Ngũ cung Trưởng (`C5–C6`)**, pink noise 7 tầng, bội âm gỗ maple/kalimba/chuông đồng, tiếng meo 2 formant quét động và tiếng rừ rừ `25 Hz` theo nhịp thở.
  - Pan âm thanh stereo theo vị trí mèo trên màn hình và tiếng gõ phím PBT riêng cho Bongo Cat.
- **Phòng bí mật 2 người & đồng bộ Realtime**:
  - Tạo phòng riêng (`/r/meo-...`), nhập lại mã phòng ngay từ trang chủ hoặc quay lại sổ gần đây tự động.
  - Chạm 1 lần gõ ngay, bấm liên tiếp (tối đa 6 nhịp) giữ nguyên đúng nhịp gõ, nhấn giữ nạp lực để gửi tín hiệu **siêu to**.
  - Nhật ký mini 3 dòng gần nhất (bấm để nghe lại đúng nhịp), hỗ trợ **Web Push** màn hình khóa trên Android, PC và **iPhone/iPad (iOS 16.4+)** khi *Thêm vào Màn hình chính*.

## Chạy trên máy

```bash
npm install
cp .env.example .env.local
# Điền các biến Supabase & VAPID (hoặc để trống để chạy ở chế độ nội bộ)
npm run dev
```

Mở `http://localhost:3000`:
- Bấm **"Mở cuốn sổ riêng cho 2 đứa"** để tạo phòng mới.
- Hoặc chọn **"Đã có mã phòng? Nhập mã vào ngay"** để dán mã (`meo-...`) hoặc toàn bộ link phòng.

## Triển khai miễn phí (Supabase + Vercel)

### 1. Thiết lập Supabase
1. Tạo project mới tại [supabase.com](https://supabase.com).
2. Vào **SQL Editor → New query**, dán nội dung file [`supabase/schema.sql`](./supabase/schema.sql) và bấm **Run**.
   - RLS được bật mặc định trên toàn bộ bảng; mọi đọc/ghi đều đi qua Next.js Route Handlers bằng `SUPABASE_SERVICE_ROLE_KEY`.
3. Vào **Settings → API**, lấy 3 biến môi trường:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(chỉ đặt ở phía server/Vercel, tuyệt đối không gắn tiền tố `NEXT_PUBLIC_`)*

### 2. Tạo VAPID keys cho Web Push
```bash
npx web-push generate-vapid-keys
```
Điền:
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT=mailto:email-cua-ban@gmail.com`

### 3. Deploy lên Vercel
1. Import repository [`Hoang20444/bop-meo-xiem`](https://github.com/Hoang20444/bop-meo-xiem) vào [vercel.com](https://vercel.com).
2. Thêm đầy đủ các biến môi trường theo mẫu [`.env.example`](./.env.example), gồm `NEXT_PUBLIC_APP_URL=https://ten-mien-cua-ban.vercel.app`.
3. Deploy xong, mở web → tạo phòng → chép link `/r/meo-...` gửi cho bạn thân!

### Lưu ý khi dùng trên iPhone (iOS)
1. Mở link bằng **Safari** → bấm **Chia sẻ (↗)** → **"Thêm vào Màn hình chính"**.
2. Mở app từ icon **Bộp!** ngoài màn hình chính → vào **⚙️ Cài đặt** → bấm **"Bật chuông báo nền"**.
3. Khi màn hình khóa, thông báo dùng âm mặc định của iOS; ngay khi chạm vào thông báo, bé mèo sẽ nhảy ra và phát lại đúng nhịp gõ!

## Kiểm tra chất lượng mã nguồn

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Cấu trúc chính

```text
src/
  app/
    api/               # Route Handlers (rooms, knocks, push subscribe)
    r/[code]/page.tsx  # Phòng tương tác 2 người
    page.tsx           # Trang chủ (tạo phòng, quay lại sổ gần đây, nhập mã)
  components/
    CanvasBongoCat.tsx # Engine mèo 360° roaming, kéo thả Shimeji & biểu cảm
    BoopButton.tsx     # Nút gõ cảm ứng đa nhịp & nạp lực
    KindSelector.tsx   # 4 tem âm thanh (Cốc cốc, Méo gọi, Vỗ vai, Chuông)
    RoomExperience.tsx # Đồng bộ Realtime, bong bóng chat & Web Push
    SettingsDialog.tsx # Chia sẻ link, đổi biệt danh, chuông báo & SFX
  lib/
    soundEngine.ts     # Web Audio API tổng hợp âm thanh hữu cơ
    localStore.ts      # Bộ lưu dự phòng nội bộ khi chưa gắn Supabase
    pushServer.ts      # Gửi Web Push (tương thích cả iOS 18.4+ Declarative)
supabase/
  schema.sql           # Schema Postgres & bật RLS đầy đủ
public/
  assets/cat/          # Sprite gốc, rig 2D 14 biểu cảm & 48 frame 360°/walk
  sw.js                # Service Worker cho PWA & Web Push
  manifest.webmanifest # Cấu hình cài đặt PWA
```
