# SlideShare Downloader Pro (Chrome Extension)

**SlideShare Downloader** là tiện ích mở rộng dành cho Google Chrome, sử dụng Manifest V3.

Tiện ích hỗ trợ quét các slide trong tài liệu SlideShare đang mở, tải ảnh slide, tự động thử lại khi tải thất bại, lưu ảnh đã tải thành công vào IndexedDB và ghép các ảnh thành một file PDF ngay trên trình duyệt bằng Offscreen Document.

## 1. Cài đặt

1. Giải nén thư mục dự án vào một vị trí cố định trên máy tính.
2. Mở Google Chrome và truy cập `chrome://extensions`.
3. Bật **Developer mode (Chế độ dành cho nhà phát triển)** ở góc trên bên phải.
4. Nhấn **Load unpacked (Tải tiện ích đã giải nén)**.
5. Chọn thư mục dự án chứa file `manifest.json`.
6. Mở một trang tài liệu SlideShare và nhấn biểu tượng tiện ích trên thanh công cụ Chrome.
7. Nhấn **Quét và tải PDF** để bắt đầu.

**Lưu ý:** Giữ nguyên tab SlideShare trong suốt quá trình quét để tiện ích có thể cuộn trang và tải các slide chưa được hiển thị.

## 2. Tiếp tục tải (Resume)

Nếu quá trình tải ảnh bị gián đoạn, tiện ích sẽ giữ lại thông tin tác vụ và các ảnh đã tải thành công trong IndexedDB.

Để tiếp tục:

1. Mở lại tiện ích SlideShare Downloader Pro.
2. Nhấn **Tiếp tục tải**.
3. Tiện ích sẽ kiểm tra dữ liệu đã lưu và bỏ qua những ảnh đã tải thành công trước đó.
4. Tiếp tục tải các ảnh còn thiếu và thực hiện ghép PDF.

Tính năng này giúp hạn chế việc phải tải lại toàn bộ ảnh khi gặp sự cố trong quá trình tải xuống.

**Lưu ý:** Resume áp dụng cho các sự cố xảy ra sau khi hoàn thành bước quét slide. Nếu quá trình quét bị gián đoạn, bạn cần bắt đầu quét lại từ đầu.

## 3. Lịch sử tải xuống (History)

Tiện ích lưu lại tối đa **30 lần tải gần nhất**, bao gồm các tác vụ đã hoàn thành hoặc thất bại.

Thông tin lịch sử được lưu bằng `chrome.storage.local`.

Bạn có thể:
- Xem lại các lần tải gần đây.
- Kiểm tra trạng thái của từng tác vụ.
- Nhấn **Xóa lịch sử** để xóa dữ liệu lịch sử hiển thị trong tiện ích.

Việc xóa lịch sử không đồng nghĩa với xóa các ảnh đã lưu trong IndexedDB.

## 4. Cơ chế tải ảnh và tạo PDF

- **Quét slide:** Tiện ích tìm các phần tử ảnh slide trong DOM của trang SlideShare, thường có ID theo dạng `slide-image-0`, `slide-image-1`, ...
- **Tải ảnh:** Thu thập URL ảnh của từng slide và tải về.
- **Tự động thử lại (Retry):** Thử tải lại những ảnh gặp lỗi trong quá trình tải.
- **Lưu tạm:** Các ảnh tải thành công được lưu dưới dạng Blob trong IndexedDB.
- **Ghép PDF:** Sử dụng Offscreen Document để xử lý và tạo file PDF ngay trên trình duyệt.
- **Chất lượng ảnh:** Ưu tiên phiên bản 2048px nếu có trong thuộc tính `srcset`. Nếu không có, tiện ích sử dụng URL ảnh có độ phân giải lớn nhất mà trang cung cấp.

## 5. Những lưu ý và giới hạn

- Tiện ích chỉ xử lý các ảnh slide được hiển thị trong DOM của trang hiện tại và có ID phù hợp, chẳng hạn `slide-image-0`, `slide-image-1`, ...
- SlideShare có thể thay đổi cấu trúc HTML. Khi đó, bộ nhận diện slide có thể cần được cập nhật để tiếp tục hoạt động.
- Cần giữ tab tài liệu SlideShare mở trong quá trình quét. Tiện ích sẽ tự động cuộn trang để kích hoạt cơ chế tải ảnh lười (Lazy Loading).
- Tiện ích nhóm URL ảnh theo thành phần đầu tiên trong đường dẫn CDN và chọn nhóm có nhiều ảnh nhất nhằm hạn chế lấy nhầm ảnh từ tài liệu khác. Tuy nhiên, phương pháp này không đảm bảo chính xác tuyệt đối nếu SlideShare thay đổi cấu trúc URL CDN.
- Tính năng Resume chỉ hỗ trợ khôi phục quá trình tải ảnh và tạo PDF sau khi đã quét xong slide. Nếu bước quét bị gián đoạn, cần thực hiện quét lại.
- Bộ tạo PDF hiện yêu cầu ảnh slide ở định dạng JPEG.
- Tiện ích không vượt qua yêu cầu đăng nhập, tường phí, giới hạn tải xuống hoặc các cơ chế kiểm soát quyền truy cập khác.
- Chỉ sử dụng tiện ích với những tài liệu mà bạn có quyền truy cập và được phép tải xuống.
- Đối với tài liệu có số lượng slide lớn, việc tạo PDF có thể tiêu tốn nhiều RAM do cần xử lý dữ liệu ảnh. Nếu Chrome thiếu bộ nhớ, hãy chia tài liệu thành các phần nhỏ hơn hoặc sử dụng ảnh có độ phân giải thấp hơn.

## 6. Công nghệ sử dụng

| Công nghệ | Chức năng |
|---|---|
| Chrome Extension Manifest V3 | Nền tảng tiện ích mở rộng |
| JavaScript | Xử lý logic |
| HTML / CSS | Xây dựng giao diện |
| IndexedDB | Lưu trữ ảnh và dữ liệu tác vụ |
| chrome.storage.local | Lưu lịch sử tải xuống |
| Offscreen Document | Xử lý PDF trong nền |
| SlideShare CDN | Nguồn ảnh slide |

---

**SlideShare Downloader Pro**  
*Tiện ích hỗ trợ tải ảnh slide và chuyển đổi tài liệu SlideShare sang PDF ngay trên Google Chrome.*