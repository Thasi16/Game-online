# Nguồn và giấy phép tài nguyên 3D

Mọi tài nguyên trong thư mục này đều dùng giấy phép **CC0 1.0** (phạm vi công cộng, không cần ghi công,
dùng được cho mọi mục đích). Dù vậy vẫn ghi rõ nguồn để tiện tra cứu.

| Tệp | Tài nguyên gốc | Tác giả | Nguồn | Giấy phép | Đã chỉnh sửa |
| --- | --- | --- | --- | --- | --- |
| `chess_set.glb` | Chess Set | Riley Queen | https://polyhaven.com/a/chess_set | CC0 1.0 | Giữ bàn + 1 quân mỗi loại, ảnh vân thu về 512 px (bàn 1024 px) dạng WebP, nén lưới bằng Meshopt |
| `tex/oak_diff.webp`, `tex/oak_rough.webp` | Oak Veneer 01 | Jenelle van Heerden | https://polyhaven.com/a/oak_veneer_01 | CC0 1.0 | Thu nhỏ, đổi sang WebP |
| `tex/dark_wood_diff.webp` | Dark Wood | Dario Barresi, Dimitrios Savva, Rico Cilliers | https://polyhaven.com/a/dark_wood | CC0 1.0 | Thu nhỏ, đổi sang WebP |
| `tex/leather_diff.webp`, `tex/leather_nor.webp` | Brown Leather | Rob Tuytel | https://polyhaven.com/a/brown_leather | CC0 1.0 | Thu nhỏ, đổi sang WebP |
| `tex/fleece_detail.webp`, `tex/fleece_nor.webp`, `tex/fleece_rough.webp` | Polar Fleece | colormass, Rico Cilliers | https://polyhaven.com/a/polar_fleece | CC0 1.0 | Thu nhỏ, chuyển ảnh màu sang xám để nhuộm xanh làm nỉ |
| `apartment.exr` | HDRI "apartment" (ảnh gốc từ Poly Haven, bản 512 px nén DWAB) | Poly Haven | gói npm `@pmndrs/assets` 1.7.0 (`hdri/apartment.exr`), https://github.com/pmndrs/assets | CC0 1.0 | Giải mã base64 ra tệp .exr |

Lá bài, chip, chữ trên quân cờ tướng, nhãn tên và bộ quân cờ vua ở mức đồ họa thấp được vẽ bằng mã
(canvas / hình tiện tròn) trong `src/ui/three/`, không dùng tài nguyên ngoài.
