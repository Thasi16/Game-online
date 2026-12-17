# Cờ Tướng Online

Website chơi cờ tướng. Hiện tại (bước 1): chơi hai người trên cùng một máy, đủ luật.

## Chạy thử trên máy

```bash
npm install
npm run dev      # mở http://localhost:5173
npm test         # chạy kiểm thử bộ máy luật
npm run build    # build ra thư mục dist/
```

## Đưa lên Vercel

Vào Vercel, chọn "Add New Project", import repo này. Vercel tự nhận ra đây là dự án Vite
(Build Command `npm run build`, Output Directory `dist`), không cần cấu hình thêm.

## Luật kết thúc ván

- Bên đến lượt không còn nước đi hợp lệ thì thua (bị chiếu bí hoặc bị vây hết nước).
- Thế cờ lặp lại 3 lần: nếu chỉ một bên nước nào cũng chiếu thì bên đó thua (chiếu dai), còn lại xử hòa.
- 60 nước mỗi bên không ăn quân nào: hòa.
- Cả hai bên không còn Xe, Mã, Pháo, Tốt: hòa.
- Xin thua, hoặc hai bên đồng ý hòa.
- Chưa có luật "đuổi dai" (đuổi bắt một quân liên tục).

Ván đang chơi được lưu trong trình duyệt (localStorage), tải lại trang vẫn còn.

## Cấu trúc

- `src/engine/`: bộ máy luật, không phụ thuộc giao diện (dùng lại được cho phòng online sau này).
  - `moves.ts`: sinh nước đi, kiểm tra chiếu, lộ mặt tướng.
  - `game.ts`: trạng thái ván, đi quân, chiếu bí / hết nước, lịch sử, dựng lại ván từ danh sách nước.
  - `notation.ts`: ký hiệu nước đi tiếng Việt (vd "Pháo 2 bình 5").
- `src/ui/`: giao diện React (bàn cờ SVG, quân bị ăn, đánh dấu nước vừa đi).

## Lộ trình

1. Bàn cờ + luật, chơi trên một máy (xong).
2. Phòng online qua Firebase Realtime Database: mã phòng, người chơi / người xem, chat, đồng hồ, vào lại trong 60 giây.
3. Chế độ cờ úp.
