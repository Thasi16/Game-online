# Cờ Tướng & Cờ Vua Online

Website chơi cờ tướng và cờ vua (trang đầu cho chọn loại cờ): tạo phòng online (mã phòng + link mời), người chơi / người xem, chat,
đồng hồ, vào lại khi mất kết nối. Vẫn chơi được hai người trên một máy.

## Chạy thử trên máy

```bash
npm install
npm run dev      # mở http://localhost:5173
npm test         # chạy kiểm thử bộ máy luật
npm run build    # build ra thư mục dist/
```

## Phòng online (Firebase Realtime Database)

- Không cần đăng nhập: mỗi trình duyệt được Firebase cấp một mã ẩn danh, người chơi chỉ nhập tên.
- Cấu hình web của dự án Firebase nằm trong `src/online/config.ts` (không phải bí mật).
  Có thể ghi đè bằng biến môi trường `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
  `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
- Luật truy cập cơ sở dữ liệu: `database.rules.json` (dán vào Firebase Console → Realtime Database → Rules).
- Firebase cần bật: Realtime Database và Authentication → Anonymous.

Luật phòng:

- Vào phòng thì chọn ngồi Đỏ, Đen, ngẫu nhiên, hoặc chỉ xem. Tối đa 2 người chơi; đủ 2 người là ván bắt đầu.
- Đồng hồ: tổng thời gian mỗi bên + giới hạn mỗi nước + (tuỳ chọn) cộng giờ sau mỗi nước. Hết giờ là thua.
- Cầu hòa, xin đi lại (đối thủ phải đồng ý), xin thua.
- Người chơi mất kết nối có 60 giây để quay lại (tải lại trang là vào lại được), quá thì xử thua.
- Hết ván: hai ghế trống, ai bấm chơi trước thì được ngồi, còn lại xem.
- Mọi người rời phòng thì phòng bị xoá. Phòng mà mọi người tắt trình duyệt luôn (không bấm "Rời phòng")
  sẽ được dọn khi có người mở trang chủ (không có máy chủ riêng).
- Không có máy chủ riêng nên trình duyệt của người chơi tự kiểm tra nước đi bằng bộ máy luật; đủ cho bản demo,
  nhưng người rành kỹ thuật vẫn có thể gian lận.

Chạy thử với Firebase giả lập trên máy (cần Java 21+; `firebase emulators:start` cho database đòi Java 25 nên chạy file jar trực tiếp):

```bash
java -jar ~/.cache/firebase/emulators/firebase-database-emulator-*.jar --port 9000   # sau khi chạy `npx firebase setup:emulators:database`
npx firebase emulators:start --only auth --project demo-co-tuong
curl -X PUT -H "Authorization: Bearer owner" --data-binary @database.rules.json "http://127.0.0.1:9000/.settings/rules.json?ns=demo-co-tuong"
VITE_FIREBASE_EMULATOR=1 npm run dev
```

## Đưa lên Vercel

Vào Vercel, chọn "Add New Project", import repo này. Vercel tự nhận ra đây là dự án Vite
(Build Command `npm run build`, Output Directory `dist`), không cần cấu hình thêm.

## Luật kết thúc ván

- Bên đến lượt không còn nước đi hợp lệ thì thua (bị chiếu bí hoặc bị vây hết nước).
- Thế cờ lặp lại 3 lần: nếu chỉ một bên nước nào cũng chiếu thì bên đó thua (chiếu dai); nếu chỉ một bên
  nước nào cũng đuổi bắt một quân (không được bảo vệ) thì bên đó thua (đuổi dai); còn lại xử hòa.
- 60 nước mỗi bên không ăn quân nào: hòa.
- Cả hai bên không còn Xe, Mã, Pháo, Tốt: hòa.
- Xin thua, hoặc hai bên đồng ý hòa.

Ván đang chơi được lưu trong trình duyệt (localStorage), tải lại trang vẫn còn.

## Luật cờ vua

Luật FIDE: nhập thành, bắt Tốt qua đường, phong cấp (chọn Hậu / Xe / Tượng / Mã), chiếu hết, hết nước (hòa).
Các luật hòa được áp dụng tự động, không cần đòi: lặp lại thế cờ 3 lần, 50 nước không ăn quân và không đi Tốt,
không đủ quân chiếu hết. Ngoài ra có cầu hòa, xin thua, đi lại như cờ tướng.

## Cấu trúc

- `src/engine/`: bộ máy luật, không phụ thuộc giao diện (dùng lại được cho phòng online sau này).
  - `moves.ts`: sinh nước đi, kiểm tra chiếu, lộ mặt tướng.
  - `game.ts`: trạng thái ván, đi quân, chiếu bí / hết nước, lịch sử, dựng lại ván từ danh sách nước.
  - `notation.ts`: ký hiệu nước đi tiếng Việt (vd "Pháo 2 bình 5").
- `src/chess/engine.ts`: bộ máy luật cờ vua (kiểm thử bằng perft so với số liệu chuẩn).
- `src/online/`: phòng online, dùng chung cho cả hai loại cờ (`settings.game` = `xiangqi` | `chess`; ghế `r` là bên đi trước: Đỏ / Trắng).
  - `table.ts`: luật bàn chơi (ghế, đi quân, đồng hồ, cầu hòa, xin đi lại, hết giờ, mất kết nối), hàm thuần có kiểm thử.
  - `room.ts`: đọc / ghi Firebase (tạo phòng, vào / rời phòng, transaction bàn chơi, chat, dọn phòng bỏ hoang).
- `src/cards/`: luật Poker, Blackjack, Sâm Lốc; `table.ts` là bàn bài chung, `equity.ts` tính % thắng poker (chạy trong Web Worker), `log.ts` viết nhật ký ván.
- `src/ui/`: giao diện React (trang chủ, sảnh, phòng online, chơi một máy). `chess/`: phần riêng của cờ vua; `cards/`: bàn bài; `three/`: cảnh 3D.
  - Mỗi trò có màu riêng, khai báo ở đầu `styles.css` theo `[data-game=…]`.
  - 3D chỉ bật trên màn hình laptop / máy bàn có chuột (`can3D` trong `view3d.tsx`); điện thoại, máy tính bảng luôn dùng 2D.

## Lộ trình

1. Bàn cờ + luật, chơi trên một máy (xong).
2. Phòng online qua Firebase Realtime Database: mã phòng, người chơi / người xem, chat, đồng hồ, vào lại trong 60 giây (xong).
3. Chế độ cờ úp.
4. Cờ vua: chơi một máy và phòng online (xong).
