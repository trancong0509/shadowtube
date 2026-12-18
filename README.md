# ShadowTube — YouTube Shadowing & Dictation Studio

Web luyện **Shadowing** (bắt chước phát âm) và **Nghe - Viết chính tả** nhúng trực tiếp video YouTube.

## Tính năng nổi bật
- Nhúng mọi link YouTube → tự động tải phụ đề theo mốc thời gian, tách cụm từ Bunsetsu + **Furigana** (tiếng Nhật) và dịch tiếng Việt.
- Hỗ trợ nhập/xuất file `.SRT` / `.VTT` thủ công.
- Trình phát gọn gàng không thanh điều khiển YouTube rối mắt, giữ nguyên khung hình thực khi tạm dừng.
- **Tự ngắt câu** (`P`), **Lặp vô hạn 1 câu** (`L`), phát lại câu (`R`), tốc độ `0.5x–1.5x`, **Ẩn video** (`V`), thu âm đối chiếu giọng nói (`G`).
- Bấm vào từng chữ/cụm từ để **dịch nghĩa tiếng Việt tức thì** kèm phiên âm, thể nguyên mẫu và nút phát âm 🔊.
- **Nền tối / Nền sáng** (`N`), hỗ trợ cài như ứng dụng độc lập (PWA) trên iPad & điện thoại.
- Lưu trữ bền vững qua `localStorage` kèm tính năng **Sao lưu / Khôi phục `.json`** (tương thích hoàn toàn với Vercel Free).

## Deploy miễn phí trên Vercel
1. Đẩy kho mã nguồn này lên GitHub.
2. Vào [Vercel](https://vercel.com/new) → **Import Git Repository** → bấm **Deploy** (`vercel.json` và `api/index.py` đã cấu hình sẵn).

## Chạy cục bộ
```bash
pip install -r requirements.txt
uvicorn backend.main:app --host 0.0.0.0 --port 8765
```
