<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Plugin mở rộng cục bộ cho Antigravity 2.0</strong></p>
  <p>13 ngôn ngữ giao diện, thống kê ngữ cảnh và mức sử dụng, chuyển đổi nhiều tài khoản, ước tính hạn mức, proxy không cần TUN, đồng bộ đa thiết bị, hỗ trợ SSH và WSL2, tác nhân phụ mô hình bên thứ ba</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <strong>Tiếng Việt</strong> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#ảnh-chụp-màn-hình">Ảnh chụp màn hình</a> |
    <a href="#tính-năng">Tính năng</a> |
    <a href="#stable-và-beta">Stable và Beta</a> |
    <a href="#cài-đặt">Cài đặt</a> |
    <a href="#cấu-hình">Cấu hình</a> |
    <a href="#lịch-sử-phiên-bản">Lịch sử phiên bản</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Không gian làm việc Agy Powertools" width="100%" />
</p>

> Gắn vào Antigravity 2.0 thông qua giao diện gỡ lỗi cục bộ và đọc cơ sở dữ liệu phiên cùng tệp nhật ký cục bộ ở chế độ chỉ đọc. Plugin không sửa đổi tệp cài đặt của ứng dụng và không mở trang web bên ngoài.

---

## Ảnh chụp màn hình

<table>
  <tr>
    <th width="50%">Chỉ báo khung nhập, hạn mức vòng kép &amp; thanh Git</th>
    <th width="50%">Tiến độ, hạn mức &amp; tác nhân phụ trong Tổng quan</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Cửa sổ bật lên ngữ cảnh, tốc độ, hạn mức và thanh Git ở khung nhập" width="100%" />
      <p>Xem phân tách ngữ cảnh, đường cong kép tốc độ gần đây và tỷ lệ trúng cache, cùng hạn mức 5 giờ và theo tuần (kèm mốc nhịp độ 7 ngày ở bản Beta) cạnh khung nhập, với thanh nhánh Git tùy chọn phía trên ô nhập (Beta).</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Tiến độ tác vụ, hạn mức và tác nhân phụ trong bảng Tổng quan" width="100%" />
      <p>Hiển thị thanh tiến độ từng bước trực tiếp, danh sách kiểm tra công việc, số lượt gọi công cụ, hạn mức tài khoản hiện tại và các tác nhân phụ liên kết trong bảng Tổng quan bên phải, hỗ trợ ghim trên cửa sổ hẹp.</p>
    </td>
  </tr>
  <tr>
    <th>Tổng quan sử dụng (Giao diện Sáng)</th>
    <th>Tổng quan sử dụng (Giao diện Tối)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Tổng quan sử dụng ở giao diện sáng" width="100%" />
      <p>Tổng hợp số yêu cầu, token, tỷ lệ trúng cache, chi phí ước tính, biểu đồ nhiệt hoạt động và tình trạng mô hình cho chu kỳ hạn mức tuần hiện tại, kèm bộ lọc theo tài khoản và nguồn.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Tổng quan sử dụng ở giao diện tối" width="100%" />
      <p>Tự động đồng bộ theo giao diện sáng và tối của ứng dụng, so sánh tỷ trọng token, tỷ trọng chi phí, tỷ lệ trúng cache và thời gian phản hồi token đầu tiên giữa các mô hình.</p>
    </td>
  </tr>
  <tr>
    <th>Sự kiện yêu cầu &amp; Bộ lọc nguồn</th>
    <th>Chuyển đổi nhiều tài khoản, Đếm ngược &amp; Biểu đồ tiêu hao (Mặc định tắt)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="Sự kiện yêu cầu và bộ lọc nguồn" width="100%" />
      <p>Lọc từng yêu cầu theo tài khoản, nguồn, mô hình, cuộc trò chuyện và kết quả, đánh dấu các lần rớt cache trong khoảng ngắn, nén ngữ cảnh và mô hình phản hồi thực tế (Beta).</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Chuyển đổi nhiều tài khoản và biểu đồ tiêu hao hạn mức" width="100%" />
      <p>Lưu trữ và chuyển đổi nhiều tài khoản Google cục bộ qua kho chứng thực của hệ điều hành, hiển thị hạn mức 5 giờ và theo tuần, bộ đếm ngược đặt lại và biểu đồ tiêu hao cục bộ (Beta).</p>
    </td>
  </tr>
  <tr>
    <th>Cài đặt phân nhóm, 13 ngôn ngữ &amp; Giao diện tùy chỉnh</th>
    <th>Tùy chọn tài khoản, Proxy không cần TUN &amp; Kiểm soát cập nhật</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Cài đặt phân nhóm và chủ đề CSS tùy chỉnh" width="100%" />
      <p>Sáu tab phân loại có tìm kiếm xuyên tab, 13 ngôn ngữ giao diện, phông chữ và độ đậm cục bộ, bố cục thu gọn, tô màu bong bóng tin nhắn người dùng và quản lý CSS tùy chỉnh nhiều chủ đề.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Tùy chọn tài khoản và cài đặt proxy không cần TUN" width="100%" />
      <p>Định tuyến Antigravity qua proxy HTTP hoặc SOCKS5 mà không cần TUN toàn hệ thống, hỗ trợ tự động phát hiện proxy cục bộ, kiểm tra kết nối và lối tắt mở trực tiếp trên Windows.</p>
    </td>
  </tr>
  <tr>
    <th>AI nâng cao &amp; Tác nhân phụ bên ngoài (Beta, mặc định tắt)</th>
    <th>Đồng bộ đa thiết bị, WebDAV &amp; Kênh cập nhật</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Tính năng AI nâng cao và bộ chọn mô hình nhiều cột" width="100%" />
      <p>Bao gồm dịch quá trình suy nghĩ, tự động dịch tiêu đề, dự đoán ý định trong khung nhập, cải thiện lời nhắc và các tác nhân phụ qua MCP dùng Codex cục bộ, Claude Code CLI hoặc mô hình tùy chỉnh.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Đồng bộ hệ thống và chuyển kênh cập nhật" width="100%" />
      <p>Tổng hợp mức sử dụng giữa nhiều thiết bị qua thư mục dùng chung hoặc SSH, đồng bộ cài đặt không nhạy cảm qua WebDAV (Beta) và chuyển đổi kênh cập nhật giữa Stable và Beta trong mục Giới thiệu.</p>
    </td>
  </tr>
</table>

---

## Tính năng

- **13 ngôn ngữ giao diện**: Hỗ trợ tiếng Trung giản thể, tiếng Trung phồn thể, tiếng Anh, tiếng Pháp, tiếng Nhật, tiếng Hàn, tiếng Đức, tiếng Tây Ban Nha, tiếng Nga, tiếng Việt, tiếng Bồ Đào Nha (Brazil), tiếng Thổ Nhĩ Kỳ và tiếng Thái cho menu, hộp thoại, cài đặt và bảng Swarm mà không làm thay đổi nội dung trò chuyện hay khối mã; hỗ trợ tải lại nóng `custom-i18n.json`.
- **Chỉ báo ngữ cảnh, tốc độ và hạn mức**: Hiển thị phân tách danh mục ngữ cảnh, tỷ lệ tái sử dụng cache và số lần nén cạnh khung nhập, cùng đường cong kép thông lượng và tỷ lệ trúng cache, thời gian tới token đầu tiên và tùy chọn vòng hạn mức đồng tâm `5 giờ + Tuần` kèm quầng viền quanh khung nhập.
- **Bảng thống kê cục bộ và đồng bộ đa thiết bị**: Thêm trang `Powertools` ở thanh bên (và cửa sổ mở nhanh tùy chọn trên thanh tiêu đề) kết hợp mức sử dụng của ứng dụng máy tính và `agy` CLI, hỗ trợ 16 đơn vị tiền tệ theo tỷ giá trực tiếp cùng tùy chọn tổng hợp qua thư mục dùng chung hoặc SSH giữa nhiều thiết bị (không bao giờ đồng bộ nội dung trò chuyện).
- **Bố cục, tìm kiếm toàn văn và bảng Tổng quan**: Cung cấp khoảng cách thu gọn, tô màu bong bóng tin nhắn người dùng, chọn phông chữ cục bộ và CSS tùy chỉnh; mở rộng tìm kiếm gốc sang nội dung tin nhắn, khối mã và lệnh terminal; hiển thị tiến độ tác vụ, trạng thái tác nhân phụ và hạn mức trong Tổng quan cùng số tin chưa đọc trên thanh tác vụ khi hội thoại nền hoàn tất.
- **Thao tác phiên và trợ lý nhập liệu**: Tạo nhánh hội thoại mới từ bất kỳ phản hồi nào, sửa tin nhắn đã gửi tại chỗ, xuất cuộc trò chuyện ra Markdown, mở tệp trong trình soạn thảo ngoài kèm nhảy tới đúng dòng qua **Mở bằng >**, kéo thả thư mục để tạo dự án, tự chuyển tệp cục bộ lớn hơn 20 MB sang tham chiếu gốc và tùy chọn chuyển đoạn văn bản dài khi dán thành tệp đính kèm `.txt`.
- **Chuyển đổi nhiều tài khoản và proxy không cần TUN (mặc định tắt)**: Cô lập nhiều tài khoản Google cục bộ qua Windows Credential Manager, macOS Keychain hoặc Linux Secret Service kèm tùy chọn tự chuyển khi cạn hạn mức và chế độ chỉ hiển thị hai khung Gemini; định tuyến Antigravity qua HTTP hoặc SOCKS5 kèm tự động phát hiện proxy cục bộ, kiểm tra kết nối và ép HTTP/1.1.
- **Hỗ trợ SSH từ xa và WSL2**: Đọc phiên làm việc và dữ liệu thống kê từ xa trong cửa sổ SSH trên máy tính mà không cần cài thêm gì lên máy chủ; tự động xử lý kết nối xuyên hệ thống, cô lập thông tin đăng nhập và khởi chạy lại trong môi trường Windows + WSL2.
- **Tính năng AI thử nghiệm (mặc định tắt)**: Cung cấp dịch quá trình suy nghĩ (dùng bộ dịch miễn phí không cần đăng nhập tích hợp sẵn hoặc mô hình AI tùy chỉnh), tự động dịch tiêu đề hội thoại mới, dự đoán tiếp nối bằng phím `Tab`, nhà cung cấp tùy chỉnh 4 giao thức (OpenAI, OpenAI Responses, Anthropic, Gemini) và tác nhân phụ bên ngoài qua MCP dùng Codex cục bộ hoặc mô hình tùy chỉnh.

---

## Stable và Beta

Powertools duy trì hai kênh phát hành là **Ổn định (Stable)** và **Beta**, dùng chung cùng một bộ cài đặt cục bộ và dữ liệu lịch sử sử dụng.

| Hạng mục | Ổn định (Stable) | Beta |
| --- | --- | --- |
| Nhánh phiên bản | `v2.19.x` | `v2.20.0-beta.x` |
| Kênh mặc định | Bật sẵn khi cài mới | Chủ động chuyển trong Cài đặt |
| Nhịp phát hành | Ổn định hơn, tập trung vào bản sửa đã kiểm chứng và tương thích ứng dụng | Thường xuyên hơn, đưa tính năng mới ra sớm để hoàn thiện |
| Phù hợp cho | Công việc hằng ngày cần hành vi ổn định | Trải nghiệm sớm tính năng mới và đóng góp phản hồi |

### Cách chuyển kênh cập nhật

1. Mở **Powertools -> Cài đặt** và cuộn xuống mục **Giới thiệu** ở cuối bất kỳ tab cài đặt nào (chẳng hạn **Hệ thống** hoặc **Tài khoản & Proxy**).
2. Đổi **Kênh cập nhật** sang **Beta** hoặc **Ổn định (Stable)**, sau đó nhấn **Kiểm tra cập nhật** để cài đặt.
3. Khi chuyển từ Beta về Stable, plugin **không ép hạ phiên bản**. Bản dựng hiện tại sẽ được giữ nguyên cho tới khi có phiên bản Stable mới hơn được phát hành. Việc chuyển kênh giữ nguyên cài đặt, tài khoản đã lưu và lịch sử sử dụng cục bộ.

### Các tính năng hiện chỉ có trên v2.20 Beta

Những tính năng sau hiện có trong `v2.20.0-beta.x` và sẽ được đưa lên bản Stable sau khi kiểm chứng ổn định:

- **Không gian làm việc và xem trước ngoại tuyến**: Thanh trạng thái Git và chuyển nhánh phía trên khung nhập (mở thư mục làm việc, tìm và chuyển nhánh cục bộ, nhận diện worktree đang dùng, mặc định tắt); xem trước tài liệu Office ngoại tuyến cho `.xlsx`, `.csv`, `.tsv` và `.docx` (mặc định tắt); xem trước tệp HTML cục bộ trong trình duyệt tích hợp (mặc định tắt).
- **Trợ lý AI và tác nhân phụ bên ngoài**: Bổ sung backend **Claude Code CLI** cục bộ cho tác nhân phụ bên ngoài; bộ chọn nhiều cột hợp nhất cho nhà cung cấp, mô hình và mức độ suy luận; công cụ cải thiện lời nhắc trong khung nhập (mặc định `Alt+Shift+E`, hỗ trợ ghi phím tắt tùy chỉnh và khôi phục một chạm, mặc định tắt); tùy chọn ngôn ngữ đích dịch độc lập và lời nhắc dịch tiêu đề thanh bên tùy chỉnh.
- **Lập kế hoạch hạn mức và nguồn bổ sung**: Đường mốc nhịp độ hạn mức tuần 7 ngày và gợi ý hạn mức trung bình theo ngày; ảnh chụp hạn mức ngoại tuyến, ghi chú tài khoản và biểu đồ tiêu hao mở bằng một cú nhấp; cấu hình nguồn sử dụng bổ sung (bật/tắt riêng việc gộp `agy` CLI, đưa vào phiên T3 Code Antigravity ACP cục bộ và tùy chọn tính các mô hình kiểm tra an toàn); hiển thị mô hình phản hồi thực tế và biến thể định tuyến trong thống kê và sự kiện yêu cầu.
- **Chủ đề, đồng bộ và tùy chọn chi tiết**: Trình quản lý CSS tùy chỉnh nhiều chủ đề (4 mẫu tích hợp sẵn bao gồm `pixel-mascots`, tệp `.css` riêng từng chủ đề và nút khôi phục mẫu); đồng bộ WebDAV cho cài đặt không chứa bí mật, chủ đề CSS, từ điển tùy chỉnh và ghi chú tài khoản; giới hạn tốc độ khung hình hiệu ứng trên macOS (15 đến 60 FPS); tiền tố ngày tạo trên tiêu đề thanh bên, tự mở rộng khối suy nghĩ chính, tự thu gọn thẻ công cụ MCP; danh mục tiện ích đồng hành cộng đồng có kiểm tra cài đặt cục bộ.

---

## Tính năng vui (Nhưng đẹp mắt)

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Xem trước viền sáng khung nhập khi đang làm việc" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Xem trước viền sáng hội thoại đang chạy ở thanh bên" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="Xem trước quả cầu hạt 3D tiến độ tác vụ" width="100%" />
</p>

- **Viền sáng khung nhập khi đang làm việc (mặc định tắt)**: Sử dụng shader WebGL nhẹ chạy dọc viền khung nhập trong lúc agent xử lý và ngừng kết xuất khi rảnh, đi kèm 6 bảng màu và thanh chỉnh tốc độ `0.25x - 2.0x`.
- **Viền sáng hội thoại đang chạy ở thanh bên (mặc định tắt)**: Làm nổi bật các cuộc trò chuyện đang chạy ở thanh bên với 3 kiểu **Quét đáy**, **Xung sáng bên trong** hoặc **Hào quang bên ngoài**, chuyển sang màu hổ phách khi chờ phê duyệt.
- **Quả cầu tiến độ tác vụ 3D (có thể tắt riêng)**: Hiển thị quả cầu hạt 3D trong thẻ Tiến độ tác vụ ở bảng Tổng quan bên phải, biến đổi theo 5 trạng thái trực tiếp (Đang suy luận, Đang tìm kiếm, Đang xử lý, Đang soạn phản hồi và Đang kết nối) và tự tạm dừng khi cửa sổ mất tiêu điểm hoặc bị ẩn; có thể tắt riêng trong **Cài đặt -> Thống kê & Hội thoại** để chỉ giữ lại danh sách bước và thanh chấm tiến độ.

---

## Cài đặt

> Yêu cầu: Đã cài và mở Antigravity ít nhất một lần. Sử dụng Node.js cục bộ `>= 22.13` hoặc tự động chuyển sang `agy-node` đi kèm Antigravity. Không cần `npm install` hay quyền quản trị viên.

### Cách 1: Nhờ Agent tự động cài đặt (khuyến nghị)

Gửi lời nhắc sau cho Antigravity hoặc một coding agent cục bộ khác:

> Hãy cài đặt Agy Powertools từ https://github.com/WhiteBr1ck/agy-powertools . Đọc trước README_EN.md và docs/INSTALL_AGENT.md, sau đó chạy trình cài đặt thống nhất do dự án cung cấp bằng Node.js cục bộ hoặc runtime đi kèm của Antigravity. Giữ nguyên tất cả plugin khác, cài đặt tài khoản và lịch sử trò chuyện, không đóng cưỡng bức ứng dụng đang chạy. Kiểm tra phiên bản sau khi cài và nhắc tôi nếu cần khởi động lại ứng dụng.

Xem chi tiết tại [Hướng dẫn cài đặt cho Agent](INSTALL_AGENT.md).

### Cách 2: Cài đặt qua dòng lệnh

Tải và giải nén bản ZIP mới nhất từ [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) (hoặc clone kho lưu trữ này), rồi chạy:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

Cài đặt lại giữ nguyên cấu hình đã lưu và không đóng cưỡng bức Antigravity. Sau khi xong việc, hãy khởi động lại Antigravity; mục **Powertools** sẽ xuất hiện ở thanh bên trái. Trên macOS, mở ứng dụng gốc sẽ tự khởi chạy lại một lần kèm cờ gỡ lỗi khi cần, hoặc bạn có thể tạo ứng dụng khởi chạy trực tiếp tại `~/Applications/Antigravity (Powertools).app` trong Cài đặt (nếu ghim lên Dock, ứng dụng gốc có chữ ký sẽ mở thành một biểu tượng Dock riêng do cơ chế khớp Bundle ID của macOS; bạn có thể xóa trình khởi chạy bất kỳ lúc nào trong **Cài đặt -> Hệ thống** hoặc kéo vào Thùng rác).

### Cập nhật và gỡ cài đặt

- **Cập nhật trong ứng dụng**: Vào **Powertools -> Cài đặt -> Giới thiệu -> Kiểm tra cập nhật** rồi nhấn **Cài đặt bản cập nhật**. Gói cập nhật được kiểm tra SHA-256 và tự động hoàn tác nếu khởi động gặp lỗi.
- **Gỡ cài đặt**: Chạy `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) hoặc `sh ./uninstall.sh` (macOS / Linux / WSL2). Thêm `--keep-settings` để giữ lại cấu hình cá nhân. Lịch sử trò chuyện gốc, tài khoản và các plugin khác không bị ảnh hưởng.

---

## Cấu hình

Tất cả tùy chọn áp dụng trực tiếp trên 6 tab phân loại trong **Powertools -> Cài đặt**, hỗ trợ tìm kiếm xuyên tab, đặt lại từng mục, xuất/nhập JSON và khôi phục mặc định toàn bộ.

<details>
<summary><strong>Mở rộng toàn bộ cài đặt, biến môi trường và đường dẫn</strong></summary>

### Chung

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Bật Powertools | Bật | Công tắc tổng; tạm dừng các phần mở rộng giao diện nhưng vẫn giữ cấu hình đã lưu |
| Ngôn ngữ | Theo hệ thống | Chọn một trong 13 ngôn ngữ giao diện |
| Phông chữ và độ đậm cục bộ | Theo ứng dụng | Tìm phông cục bộ và đặt phông cùng độ đậm cho giao diện và mã nguồn (terminal giữ mặc định) |
| Bố cục thu gọn | Bật | Thu gọn chiều cao dòng, khoảng cách khối và hàng công cụ mà vẫn giữ cỡ chữ gốc |
| Tô màu bong bóng tin nhắn người dùng | Tắt | Thêm màu nền và viền cho tin nhắn người dùng với bảng màu sẵn, màu tùy chỉnh và mức độ pha trộn |
| CSS tùy chỉnh | Tắt | Tải lại nóng tệp `custom.css` cục bộ; bản Beta bổ sung trình quản lý nhiều chủ đề với 4 mẫu tích hợp |
| Tổng quan nhanh trên thanh tiêu đề | Tắt | Thêm nút ở góc trên bên phải để mở cửa sổ bật lên Powertools ngay trên hội thoại đang mở |

### Hiệu ứng & Thanh bên

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Tốc độ khung hình hiệu ứng (Beta) | Theo màn hình | Giới hạn tốc độ kết xuất chỉ báo trạng thái và quả cầu 3D ở 15, 24, 30, 45 hoặc 60 FPS trên macOS |
| Viền sáng khung nhập khi đang làm việc | Tắt | Hiệu ứng viền sáng chạy quanh khung nhập khi xử lý với 6 bảng màu và thanh tốc độ |
| Quầng hạn mức khung nhập | Tắt | Vẽ hạn mức còn lại dọc viền khung nhập kèm tùy chọn chu kỳ và tông màu |
| Viền sáng cho hội thoại đang chạy ở thanh bên | Tắt | Hiệu ứng quét hoặc xung quanh các hội thoại đang chạy ở thanh bên (chuyển màu hổ phách khi chờ duyệt) |
| Hiển thị ngày tạo trong tiêu đề thanh bên (Beta) | Tắt | Thêm tiền tố ngày tạo `MM-DD` màu dịu mà không thay đổi tiêu đề đã lưu |
| Nhóm hội thoại đang chạy ở thanh bên | Tắt | Ghim các hội thoại đang chạy, tác nhân phụ và mục chờ phê duyệt lên đầu thanh bên |
| Số hội thoại mỗi dự án | `Mặc định (6)` | Điều chỉnh số cuộc trò chuyện hiển thị cho mỗi dự án (`Mặc định (6)`, `1-10` hoặc `Hiện tất cả`) |
| Huy hiệu chưa đọc trên thanh tác vụ | Bật | Hiển thị số `(N)` chưa đọc trên tiêu đề cửa sổ khi hội thoại chạy nền hoàn tất |
| Luôn hiện mục lục / Giữ mở Tổng quan | Bật | Giữ thanh điều hướng lượt luôn hiển thị và bảo toàn trạng thái bảng Tổng quan khi chuyển hội thoại |
| Ghim Tổng quan trong cửa sổ hẹp | Tắt | Giữ bảng Tổng quan gắn bên phải khi cửa sổ hẹp (cũng có thể bật/tắt bằng nút ghim trên Tổng quan) |
| Thanh worktree và nhánh trên khung nhập (Beta) | Tắt | Hiển thị đường dẫn không gian làm việc và bộ chuyển nhánh Git cục bộ có tìm kiếm phía trên khung nhập |

### Thống kê & Hội thoại

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Gộp nguồn sử dụng bên ngoài | Bật CLI / còn lại tắt | Gộp mức dùng `agy` CLI; bản Beta thêm công tắc CLI riêng, T3 Code ACP cục bộ và mô hình kiểm tra an toàn |
| Cơ sở chi phí / Đơn vị token / Tiền tệ | Tiêu chuẩn / `K/M/B` / `USD` | Chọn bảng giá tiêu chuẩn/khuyến mãi, đơn vị rút gọn quốc tế hoặc tiếng Trung và 16 loại tiền tệ theo tỷ giá trực tiếp |
| Vòng ngữ cảnh / Tốc độ và thống kê | Bật | Phân tách ngữ cảnh và đồng hồ tốc độ với kiểu màu ngữ nghĩa, màu trầm hoặc chỉ biểu tượng |
| Chỉ báo hạn mức khung nhập | Tắt | Hiển thị hạn mức `Tự động`, `5 giờ`, `Tuần` hoặc vòng kép đồng tâm `5 giờ + Tuần` cạnh vòng ngữ cảnh |
| Tiến độ tác vụ / Hạn mức trong Tổng quan | Bật / Tắt | Quả cầu 3D (bật/tắt riêng được), thanh tiến độ 20 chấm, danh sách bước và hạn mức tài khoản hoặc Codex |
| Thống kê tác nhân phụ / Thời lượng lượt / Chân trang | Bật / Bật / Tắt | Mức dùng từng tác nhân phụ, tiêu đề thời lượng lượt (nhấn để xem công cụ) và thống kê cuối mỗi phản hồi |
| Cập nhật theo giai đoạn / Tìm và đọc song song | Tắt / Tắt | Báo tiến độ ngắn rồi thu gọn khi hoàn tất; tùy chọn gợi ý gộp các lượt tìm kiếm và đọc tệp |
| Tự động mở rộng khối suy nghĩ (Beta) | Tắt | Giữ khối suy nghĩ ở hội thoại chính ở trạng thái mở trong khi tôn trọng thao tác thu gọn thủ công |
| Tự động thu gọn thẻ công cụ MCP (Beta) | Tắt | Thu gọn thẻ công cụ MCP đã xong (hoặc mặc định) mà không ẩn thẻ đang chạy, chờ duyệt hoặc gặp lỗi |
| Tìm kiếm toàn văn trong hộp tìm kiếm gốc | Bật | Tìm trong nội dung tin nhắn, khối mã và lệnh terminal ngay trong cửa sổ tìm kiếm gốc |
| Phân nhánh / Sửa / Xuất / Menu tệp | Bật | Phân nhánh phiên, sửa tin nhắn tại chỗ, xuất Markdown, **Mở bằng >** và phân tích lệnh `ssh` khi dán |
| Tự đính kèm văn bản dài khi dán | Tắt | Chuyển văn bản thuần vượt ngưỡng (`1K-8K` ký tự) thành tệp đính kèm `.txt` riêng cho phiên |
| Xem trước Office (Beta) | Tắt | Xem trước ngoại tuyến `.xlsx`, `.csv`, `.tsv` và `.docx` với tìm kiếm, trang tính và mục lục |
| Xem trước HTML cục bộ (Beta) | Tắt | Mở tệp `.html` / `.htm` cục bộ trong trình duyệt tích hợp qua mã thông báo loopback ngẫu nhiên |
| Kéo thả thư mục vào thanh bên | Bật | Kéo thư mục cục bộ vào thanh bên để tạo hoặc mở dự án |

### Tài khoản & Proxy

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Bật chuyển đổi nhiều tài khoản | Tắt | Chủ động bật kèm lưu ý rủi ro; bộ chuyển ở thanh bên, tùy chọn ẩn hạn mức Claude/GPT và tự động chuyển |
| Proxy riêng cho ứng dụng (không cần TUN) | Tắt | Proxy HTTP / SOCKS5 / HTTPS hỗ trợ tự phát hiện, kiểm tra kết nối, ép HTTP/1.1 và lối tắt mở trực tiếp |

### Hệ thống

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Tự khởi chạy lại / Ứng dụng mở trực tiếp trên macOS | Bật / Tùy chọn | Tự khởi chạy lại một lần kèm cờ gỡ lỗi khi khởi động nguội, hoặc tạo trình khởi chạy trong `~/Applications` |
| Mục tiêu ngữ cảnh (Thử nghiệm) | `Mặc định` | Chọn `Mặc định`, `256K`, `500K` hoặc `1M` (`Mặc định` giữ nguyên hành vi gốc) |
| Đồng bộ mức sử dụng đa thiết bị | Tắt | Tổng hợp thống kê qua thư mục dùng chung hoặc SSH (không đồng bộ nội dung trò chuyện) kèm xuất an toàn quyền riêng tư |
| Đồng bộ WebDAV (Beta) | Tắt | Đồng bộ cài đặt không bí mật, chủ đề CSS, từ điển tùy chỉnh và ghi chú tài khoản mà không tải lên thông tin xác thực |
| Sao lưu và đặt lại cài đặt | - | Xuất/nhập tệp JSON cấu hình (không gồm thông tin bí mật) hoặc khôi phục mặc định |
| Kênh cập nhật | `Ổn định (Stable)` | Chuyển đổi giữa Stable và Beta trong Giới thiệu mà không ép hạ phiên bản |

### Nâng cao (Beta)

| Cài đặt | Mặc định | Mô tả |
| --- | --- | --- |
| Dịch quá trình suy nghĩ / Tóm tắt hoạt động | Tắt | Dịch khối suy nghĩ và tóm tắt bước bằng bộ dịch miễn phí tích hợp hoặc mô hình AI tùy chỉnh; bản Beta hỗ trợ ngôn ngữ đích độc lập |
| Tự động dịch tiêu đề hội thoại mới | Tắt | Dịch tại chỗ tiêu đề tự sinh không thuộc ngôn ngữ đích; bản Beta hỗ trợ lời nhắc tùy chỉnh |
| Dự đoán ý định khung nhập | Tắt | Gợi ý tiếp nối nội tuyến bằng phím `Tab` khi khung nhập trống và đang rảnh |
| Cải thiện lời nhắc khung nhập (Beta) | Tắt | Nhấn `Alt+Shift+E` (tùy chỉnh được phím tắt) để viết lại bản nháp dựa trên ngữ cảnh dự án kèm khôi phục một chạm |
| Tác nhân phụ (Powertools) | Tắt | Giao tác vụ kho mã cục bộ qua MCP cho Codex cục bộ, Claude Code CLI (Beta) hoặc mô hình tùy chỉnh |
| Nhà cung cấp tùy chỉnh và bộ chọn mô hình | - | Cấu hình nhà cung cấp OpenAI, OpenAI Responses, Anthropic và Gemini với bộ chọn nhiều cột thống nhất |

### Biến môi trường & đường dẫn

| Tên / Đường dẫn | Mô tả |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Thư mục dữ liệu người dùng Antigravity tùy chỉnh cho hồ sơ tách biệt |
| `ANTIGRAVITY_CLI_DATA_DIR` | Thư mục dữ liệu `agy` CLI tùy chỉnh (mặc định `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Đường dẫn chỉ định tới `DevToolsActivePort` (cũng hỗ trợ `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Tệp plugin và tập lệnh thực thi đã cài đặt |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Cài đặt đã lưu, siêu dữ liệu tài khoản, lịch sử hạn mức và bộ nhớ đệm bảng giá |

</details>

---

## Tiện ích cộng đồng

Các tiện ích dưới đây do tác giả cộng đồng duy trì và phát hành độc lập, không nằm trong gói phát hành chính thức của Powertools. Chúng chạy song song với Powertools theo ranh giới đã thống nhất; hướng dẫn cài đặt, phạm vi tương thích và báo lỗi thuộc về kho lưu trữ của từng dự án. Hãy tự kiểm tra mã nguồn bên thứ ba trước khi cài đặt.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (bởi [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Tái sử dụng cấu hình nhà cung cấp tùy chỉnh của Powertools để đưa mô hình bên thứ ba vào bộ chọn mô hình gốc cho hội thoại chính và gọi công cụ.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (bởi [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Hiển thị số dư CU của Google Colab và mức dùng RAM/GPU ngay trong Antigravity, hỗ trợ giữ kết nối nền và tự động xếp hàng.

**Phát triển tiện ích đồng hành**: Xem chi tiết tại [Hướng dẫn phát triển plugin đồng hành](COMPANION_PLUGINS.md). Tiện ích mới cần tuân theo quy ước đặt tên thư mục và ID `agy-powertools-mods-<slug>`, cài song song trong `~/.gemini/config/plugins/` mà không sửa tệp của Powertools, gắn thuộc tính `data-agy-ext-root` cho nút DOM gốc được chèn vào và chỉ đọc các biến CSS chủ đề cùng siêu dữ liệu nhà cung cấp dùng chung. Sau khi hoàn tất, bạn có thể mở pull request thêm mục vào `plugins/registry.json` để xuất hiện trong danh mục Cài đặt.

---

## Lịch sử phiên bản

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Tính năng mới**
- **subagents** Tích hợp sẵn cơ chế tự động đánh thức gốc không cần thăm dò qua kênh tin nhắn chính thức của Antigravity khi subagent nền hoàn tất, kèm xác thực chủ sở hữu `PreToolUse`, gom lô `external_wait_workers`, chống trùng lặp khi đóng và dự phòng tự động (#437)
- **usage** Hợp nhất nguồn Antigravity ACP ngoài vào một công tắc duy nhất tự động phát hiện ứng dụng cục bộ (T3 Code, Orca, Zed, OpenCode, v.v., kèm quét tiến trình và thư mục tùy chỉnh thu gọn), hỗ trợ bật tắt từng nguồn và đọc email đăng nhập ngoại tuyến để tính vào hạn mức từng tài khoản Google

**Sửa lỗi và cải thiện**
- **ui** Tinh gọn mục nguồn bổ sung còn 3 công tắc tách biệt kèm tự động chuyển đổi cấu hình T3 Code / Orca cũ, đồng thời gỡ bỏ tính năng tìm kiếm `sessionSearch` trùng lặp đã có sẵn trong Antigravity 2.38.0

### v2.20.0-beta.20

**Tính năng mới**
- **accounts** Thêm công tắc ẩn danh tài khoản (**Cài đặt -> Tài khoản & Hạn mức**) để che email và tên trên thanh bên, bảng chuyển tài khoản, thông báo tự chuyển và màn hình tổng quan; tinh chỉnh nhận diện gói Google AI Ultra 5x / 20x (PR #433)
- **subagents** Mặc định khóa mô hình và mức suy luận đã cấu hình cho subagent ngoài, thêm tùy chọn cho phép phiên chính ghi đè trong **Cài đặt -> Nâng cao -> Subagent**, đồng thời gọn hóa nhãn `Codex CLI` và `Claude Code` trong bộ chọn mô hình (#422)
- **updates** Tự động chuyển sang `releases.atom` không cần token khi kiểm tra cập nhật Beta gặp giới hạn `403 / 429` của GitHub API (#430)

**Sửa lỗi và cải thiện**
- **perf** Thu gọn tải `/state` và tải lười chi tiết công cụ theo từng lượt (PR #425); duyệt capabilities một lượt, bảo vệ bộ đệm DB hoạt động và tự phục hồi Boundary (PR #429); bỏ quét i18n trên portal, giữ thuộc tính nhanh V8 cho compact decode và gỡ gắn kết QuickPopover khi đóng (PR #423)
- **sidebar** Đồng bộ các dòng phụ `/btw` với chế độ giữ mục đã đọc, xóa từng mục và nút xóa mục đã đọc (#442)
- **explorer** Chuyển mở thư mục tệp trên Windows, macOS và Linux sang kênh Electron gốc `revealInFilePicker`, loại bỏ nguy cơ cảnh báo nhầm từ PowerShell P/Invoke (#427)
- **macos** Sửa lỗi chuyển nhiều tài khoản và tự khởi động lại trên macOS 15.2 arm64 bằng BSD `ps -axww` và cơ chế double-fork (#432)
- **ui** Sửa lỗi React #310 do gọi `useId` sau nhánh trả về sớm trong `GeminiSparkleIcon` (#436), tách biểu ngữ nổi khỏi vùng kéo `/onboarding` (#441), củng cố điểm neo thanh bên để cùng tồn tại với `antigravity-pulse` (#434) và đưa nút cải thiện prompt ra khỏi vỏ nút chính gốc (PR #424)
- **conversations** Sửa tham số vị trí RPC cho `updateConversationAnnotations` và xóa hội thoại (#440), đồng thời trì hoãn chốt bỏ qua tóm tắt tạm để tránh vòng lặp dịch lại (#438 / PR #439)
- **subagents** Sửa đo tốc độ giải mã luồng của subagent bằng cách loại trừ thời gian công cụ cục bộ của Codex (PR #428) và giữ nguyên ký tự xuống dòng CRLF / LF cho `edit_file` Direct API trên Windows (#435)

### v2.20.0-beta.19

**Tính năng mới**
- **context** Bổ sung công tắc tùy chọn **Đổi giới hạn ngữ cảnh theo phiên** (**Cài đặt -> Hệ thống & Cập nhật -> Ngữ cảnh (Thử nghiệm)**, mặc định tắt), hiển thị bộ chọn `Chung / 256K / 500K / 1M` trong cửa sổ vòng ngữ cảnh và cách ly chặt theo `cascadeId` để không ảnh hưởng Swarm nền (#417)
- **subagents** Ra mắt Giao thức Bộ điều hợp Tác nhân phụ Đồng hành v1 (`subagent-adapter.json` qua NDJSON stdio) giúp plugin cộng đồng kết nối Cursor CLI, Aider, OpenCode hoặc agent cục bộ khác vào Tác nhân phụ và MCP chính thức; tuyệt đối không tự dò hay chạy cho đến khi người dùng bật tin cậy trong **Plugin cho Powertools** (xem `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Bổ sung nguồn thống kê Orca ACP chỉ đọc (**Cài đặt -> Tổng quan & Mức dùng**, mặc định tắt) cùng giải mã workspace protobuf field-7 và sửa lỗi gán nguồn bản lưu ngoài mồ côi (PR #413)

**Sửa lỗi và cải thiện**
- **windows** Gia cố trình cập nhật trên Windows: tách tiến trình nền để đóng ngay cửa sổ `cmd.exe` đen, tránh bị Antigravity 2.38+ `taskkill /T` ngắt nhầm bằng cơ chế double-fork, kiểm tra sớm Node >= 22.13 và tự lùi sang phương án kế tiếp khi lỗi (PR #418)
- **settings** Giữ chỗ cố định cho nút khôi phục mặc định của từng nhóm cài đặt để giao diện không còn bị giật nhảy khi bật tắt tùy chọn

### v2.20.0-beta.18

**Sửa lỗi**
- **overview** Sửa lỗi thứ tự React Hooks (lỗi `#310`, màn hình trắng) khi khởi động lạnh trang Tổng quan và Sử dụng theo dự án từ `v2.20.0-beta.17` (#412, PR #410, PR #419)
- **subagents** Sửa vòng lặp tự xóa bộ nhớ đệm chữ ký khi vượt 400 tác tử con và tình trạng quá tải bộ nhớ đệm Sidecar trong hội thoại Swarm dài (PR #411)
- **accounts** Tự động cách ly khe thông tin đăng nhập bị lẫn sau khi chuyển tài khoản trễ, chặn xung đột email ngoài và JWT, đồng thời làm rõ nút thành **Dùng tài khoản hiện tại** (#405)
- **progress** Xóa trạng thái `running` tồn đọng sau khi khởi động lại và đánh dấu hoàn tất trên đĩa cho các lượt `notify_user` chặn (#389)
- **i18n** Cho phép `custom-i18n.json` ghi đè mục tiếng Trung tích hợp và tinh chỉnh thuật ngữ Git (`Local Checkout`, `Worktree`, `Diff`) (#409)

**Cải thiện giao diện**
- **sidebar** Đồng bộ phông chữ, màu chữ, lề ngang, mũi tên bên phải và khoảng cách không viền của nhóm Chưa đọc / Đang chạy với thanh bên gốc (#416)
- **progress** Thu gọn mặc định chuỗi gọi công cụ trong thẻ tiến độ ngay cả khi không có danh sách tác vụ, có thể bấm để mở rộng (PR #415)
- **composer** Gỡ bỏ giới hạn chiều rộng cố định của thanh Git trên ô nhập và chuyển sang bố cục `flex-wrap` như gốc (PR #414)
- **events** Giữ nguyên nhãn nguồn `App`, `CLI` và `T3 Code` trong Tổng quan và Sự kiện yêu cầu mà không dịch nhầm

### v2.20.0-beta.17

**Tính năng mới**
- **overview** Thêm các dòng con thu gọn để so sánh biến thể định tuyến trong bảng thống kê mô hình và lọc chính xác sang Sự kiện yêu cầu (#392, PR #402)
- **composer** Thêm nút làm mới nội tuyến cho dự đoán nhập liệu ngay cạnh Tab khi có gợi ý và ở góc trên bên phải khi ô nhập trống, tự ẩn ngay khi bắt đầu gõ (PR #404)
- **plugins** Đưa Antigravity Windows Tray vào danh mục tiện ích đồng hành (PR #400)

**Sửa lỗi và cải tiến**
- **proxy** Sửa lỗi proxy độc lập không cần TUN trên Windows ngừng hoạt động sau khi nâng cấp lên Antigravity v2.38 (#399)
- **ssh** Sửa lỗi lưu lượng SSH tăng cao liên tục khi phát trực tuyến hội thoại dài và cửa sổ truy vấn hạn mức từ xa bị thiếu (#398, PR #407)
- **dashboard** Giảm dung lượng truyền tải bảng thống kê và tăng tốc lọc bảng Sự kiện yêu cầu khi lịch sử lớn (#387, PR #401)
- **composer** Che thông tin nhạy cảm trước khi cắt ngắn ngữ cảnh dự đoán và tách bộ nhớ đệm theo từng điểm cuối cùng khóa API (PR #404)

### v2.20.0-beta.16

**Bản địa hóa và phân biệt menu**
- Bản địa hóa các mục menu con Fork gốc của Antigravity v2.38 (`Fork in Current Folder`, `Fork in New Git Worktree` và chú giải) trên cả 13 ngôn ngữ giao diện.
- Gắn nhãn các thao tác phân nhánh riêng của Powertools trong menu chuột phải thanh bên và cuối mỗi phản hồi thành **Fork hội thoại (Powertools)** và **Tạo Branch sang hội thoại mới (Powertools)** để phân biệt với mục Fork gốc, đồng thời cập nhật mô tả trong Cài đặt về khả năng hỗ trợ hội thoại có tác nhân phụ và tự động đánh số tiêu đề nhánh.

**Tài liệu và ghi chú phát hành trong ứng dụng**
- Bổ sung hỗ trợ ghi chú phát hành tiếng Thái (`docs/README_TH.md`) trong **Cài đặt -> Giới thiệu**, làm mới ảnh chụp màn hình thực tế trên cả 13 hướng dẫn ngôn ngữ, đồng thời bổ sung hướng dẫn Stable và Beta cùng liên kết Hướng dẫn phát triển plugin đồng hành.

<details>
<summary>Các bản Beta trước đó (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15**: Chuyển trình cập nhật Windows sang tập lệnh batch tĩnh giảm cảnh báo nhầm từ phần mềm diệt virus (#382, #396); sửa gỡ cài đặt khi thư mục bị khóa và **Mở bằng** (#394); giảm CPU nhàn rỗi khi dịch tiêu đề (#388), truyền dữ liệu theo khối (#387), khôi phục chú giải dàn ý (#390), thêm đếm ngược chuyển nhanh, ẩn hạn mức Claude / GPT (#393) và theo dõi biến thể định tuyến ở 13 ngôn ngữ (PR #391).
- **v2.20.0-beta.14**: Tắt mặc định báo cáo giai đoạn, tìm kiếm song song và giới hạn ngữ cảnh cho lần cài mới; thêm Claude Code CLI cục bộ (PR #372), thanh nhánh Git (PR #380), thống kê T3 Code ACP (PR #335), ảnh chụp hạn mức ngoại tuyến (#375), danh mục tiện ích đồng hành và xuất Markdown (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Thêm đồng bộ WebDAV giai đoạn 1 cho cài đặt không chứa bí mật, chủ đề, từ điển và ghi chú tài khoản (PR #331), bộ chọn mô hình và mức độ suy luận nhiều cột thống nhất, tùy chọn theo dõi mô hình kiểm tra an toàn (#332), lời nhắc dịch tiêu đề tùy chỉnh (PR #329) và lời chào trang chủ 13 ngôn ngữ (PR #333); thích ứng với bố cục thanh bên Antigravity v2.38.0 và thêm nút khôi phục Sidecar (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Cải thiện cô lập tiến trình cập nhật nóng trên Windows kèm tự động hoàn tác khi gián đoạn (#319); chuyển truy vấn chứng thực Windows khỏi luồng chính (#318); giảm lưu lượng đồng bộ SSH khi rảnh (#324); thêm huy hiệu hạn mức Codex cục bộ tùy chọn trong Tổng quan (#316); cập nhật nhóm theo dõi ở thanh bên với cỡ chữ gốc, giữ mục đã đọc và dòng con `/btw` (#315, #317, #321); thêm mẫu chủ đề CSS `pixel-mascots` tích hợp (#322).
- **v2.20.0-beta.11**: Gia cố xác minh tài khoản đang hoạt động và trì hoãn chuyển tài khoản trên macOS tới khi thoát ứng dụng (PR #300); nối nhóm theo dõi thanh bên vào menu chuột phải gốc (PR #302); thêm tham số ảnh và chế độ tạm thời cho tác nhân phụ Codex (#307); cải thiện dự đoán ở hội thoại dài (#306) và dịch tiêu đề (#304).
- **v2.20.0-beta.10**: Sửa lỗi lệch màu chế độ tối trong các chủ đề CSS tích hợp (#298); đồng bộ chế độ nhiều tài khoản với email đăng nhập thực tế kèm cảnh báo lệch chứng thực (PR #296); thêm phát hiện đứt luồng chỉ đọc và thông báo im lặng 90 giây (#297); sửa lỗi cắt xén cửa sổ nổi không viền trên Linux X11 (PR #236).
- **v2.20.0-beta.9**: Thêm vạch mốc nhịp độ hạn mức tuần 7 ngày cục bộ (#285); thêm xuất phiên Markdown một chạm (#282); thêm phím tắt tùy chỉnh cho cải thiện lời nhắc (#292); thêm mức tốc độ Codex (PR #295); giữ nguyên mục lục hội thoại gốc trên cửa sổ hẹp (#280).
- **v2.20.0-beta.8**: Mở rộng cửa sổ bật lên ngữ cảnh và tốc độ ở khung nhập với danh mục con thu gọn được, phân vị TTFT và tóm tắt thử lại (#264); thêm lọc chéo ở Tổng quan, liên kết đi sâu và thẻ phân bổ đặt cạnh nhau (#275).
- **v2.20.0-beta.7**: Tách dịch tóm tắt hoạt động thành công tắc riêng (#271); gia cố bộ nhớ đệm dịch và xem nguyên bản khi di chuột (#266 - #270); cải thiện nhóm kết nối proxy, xử lý dán bảng tạm cỡ lớn (1-32 MiB, PR #265), ghi bộ nhớ đệm thống kê và theo dõi `/btw` nền.
- **v2.20.0-beta.6**: Sửa lỗi nhận diện nhầm SSH từ xa trên cửa sổ cục bộ trong Xem trước Office, xem trước HTML và cải thiện lời nhắc (PR #251); thêm chọn nhóm hạn mức kích hoạt tự chuyển tài khoản (#250); thêm đường nền toàn chu vi cho quầng hạn mức khung nhập (#254).
- **v2.20.0-beta.5**: Cải thiện hiệu năng Xem trước Office với bảng tính và tài liệu lớn (#245); bổ sung phân tích nhật ký gia tăng, phân vị TTFT và tùy chọn nhóm hạn mức dùng chung cho đồng bộ đa thiết bị (#234, #237, PR #239).
- **v2.20.0-beta.4**: Nâng cấp chọn mô hình tác nhân phụ thành bộ chọn suy luận 3 cột (#228); thêm xem trước HTML cục bộ trong trình duyệt tích hợp (#233), đường xu hướng tỷ lệ trúng cache (PR #230), ngôn ngữ đích dịch riêng (PR #221) và giới hạn FPS hiệu ứng trên macOS (PR #226).
- **v2.20.0-beta.3**: Tự chuyển tệp cục bộ lớn hơn 20 MB khi dán thành tham chiếu gốc (PR #211); thêm tự mở rộng khối suy nghĩ, tự thu gọn thẻ công cụ MCP (#218) và tiền tố ngày tạo trên tiêu đề thanh bên (PR #216).
- **v2.20.0-beta.2**: Gắn nhãn nguồn sử dụng `App` và `CLI` (#208); thêm nhập mã OAuth thủ công dự phòng khi đăng nhập tài khoản (#195); thêm cải thiện lời nhắc khung nhập (PR #196) và xem trước Office ngoại tuyến (PR #164).
- **v2.20.0-beta.1**: Ra mắt trình quản lý CSS tùy chỉnh nhiều chủ đề với các mẫu Default, Warm paper và Morandi mineral, tệp riêng từng chủ đề và khôi phục mẫu.

</details>

<details>
<summary>Các bản Stable trước đó (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Bổ sung tiếng Thái là ngôn ngữ giao diện thứ 13 và mở rộng tỷ giá trực tiếp lên 16 loại tiền tệ toàn cầu (PR #232); siết chặt chính sách thăm dò hạn mức nền (#231); sửa cài đặt dưới PowerShell ConstrainedLanguage và xác minh cập nhật trên Windows (#210, PR #213); cải thiện khởi chạy tác nhân phụ bất đồng bộ và theo dõi mô hình chưa định giá (#182, #183).
- **v2.19.0 - v2.19.2**: Thêm chuyển kênh Stable/Beta, trình sửa CSS tùy chỉnh (#184), tự động dịch tiêu đề (PR #175), phân bổ mức dùng theo dự án, hỗ trợ nhiều tài khoản qua SSH trên Linux (#170), nhóm theo dõi hội thoại đang chạy ở thanh bên và lối tắt mở trực tiếp trên Windows (#168).
- **v2.18.0**: Ra mắt tác nhân phụ bên ngoài (Powertools) giao tác vụ kho mã cục bộ qua MCP cho OpenAI Codex cục bộ hoặc nhà cung cấp tùy chỉnh với khung gắn cố định và không gian làm việc toàn màn hình.
- **v2.17.0 - v2.17.3**: Thêm dịch quá trình suy nghĩ, dự đoán ý định khung nhập, nhà cung cấp tùy chỉnh 4 giao thức, đồng bộ mức sử dụng đa thiết bị, tự phát hiện proxy cục bộ, đính kèm `.txt` khi dán văn bản dài, chỉ báo hạn mức vòng kép, quả cầu tiến độ 3D và hạch toán nén ngữ cảnh.
- **v2.15.0 - v2.16.14**: Sắp xếp lại Cài đặt thành các tab tìm kiếm được; gộp mức dùng `agy` CLI; thêm viền sáng khung nhập và thanh bên, tổng quan nhanh trên thanh tiêu đề, tìm kiếm toàn văn trong hộp tìm kiếm gốc, menu **Mở bằng >** động và 9 ngôn ngữ giao diện bổ sung.
- **v2.10.0 - v2.14.3**: Bổ sung tương thích Antigravity 2.32 - 2.35, chuyển đổi nhiều tài khoản, proxy không cần TUN, thống kê SSH từ xa, hỗ trợ WSL2, cập nhật trong ứng dụng có xác minh, phân nhánh phiên và sửa tin nhắn tại chỗ.

</details>

---

## Giấy phép và liên kết

- **Giấy phép**: [MIT License](../LICENSE)
- **Báo lỗi**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (vui lòng kèm hệ điều hành, phiên bản Antigravity và phiên bản plugin)
- **Cộng đồng**: [LINUX DO](https://linux.do/)
