# THIẾT KẾ & KẾ HOẠCH TRIỂN KHAI TÍNH NĂNG SỔ GHI NỢ 1-1, HỒ SƠ TÀI KHOẢN THANH TOÁN (NHẬN & CHUYỂN TIỀN), QUÉT QR & THÔNG BÁO ĐẨY P2P

> **Tài liệu đặc tả kỹ thuật và lộ trình thực thi hoàn chỉnh**: Tích hợp Sổ ghi nợ cá nhân 1-1 (Sổ nợ thủ công + P2P hai chiều), Hồ sơ tài khoản thanh toán đa năng (Tài khoản NHẬN tiền mặc định vs. Tài khoản CHUYỂN tiền mặc định), Quét QR hóa đơn / nợ và Hệ thống thông báo đẩy (In-app Notification & Web Push nhắc nợ).

---

## 💡 TRIẾT LÝ THIẾT KẾ: VÌ CON NGƯỜI, ĐƠN GIẢN & TRỰC QUAN (HUMAN-FIRST DESIGN)

> **"FlowPocket là ứng dụng gắn kết giữa người với người. Tiền bạc là chuyện nhạy cảm, nên ứng dụng phải thật đơn giản, trực quan, tinh tế và không mang cảm giác đòi nợ nặng nề."**

1. **Nguyên tắc 3 giây (3-Second Rule):**
   - Muốn ghi một khoản nợ: Mở app $\rightarrow$ Nhập tên người vay $\rightarrow$ Nhập số tiền $\rightarrow$ Bấm Lưu (Xong trong 3 giây). Không bắt người dùng khai báo form phức tạp.
2. **Giao diện như một cuốn sổ tay thân thuộc:**
   - Chỉ gồm 2 màu trực quan dễ hiểu:
     - 🟢 **Màu xanh lá:** "Người ta nợ mình" (Tiền sắp về).
     - 🔴 **Màu cam/đỏ dịu:** "Mình nợ người ta" (Tiền cần trả).
   - Không dùng thuật ngữ kế toán khô khan (như *Accounts Receivable / Payable / Debit / Credit*), mà dùng ngôn ngữ đời thường: **"Cần đòi"** và **"Cần trả"**.
3. **Nhắc nợ lịch sự, văn minh (Không gây khó xử):**
   - Link gửi qua Zalo hay thông báo đẩy được thiết kế như một **thiệp cảm ơn / tóm tắt ăn uống vui vẻ**: *"Hôm nay ăn lẩu vui quá! Duy đã thanh toán trước 250k, bạn quét mã QR này để gửi lại Duy nhé!"*.
   - Có mã VietQR sẵn $\rightarrow$ Người nhận bấm 1 chạm là trả xong ngay, không bị ngại, không sứt mẻ tình cảm bạn bè.
4. **Không ép người khác cài app:**
   - Bạn ghi nợ cho ai thì đó là quyền của bạn. Người kia không có app vẫn xem được qua link web nhẹ tênh, quét QR trả tiền như bình thường.

---

## 1. TỔNG QUAN CÁC TRỤ CỘT TÍNH NĂNG MỚI

Hệ sinh thái tương tác tài chính cá nhân của FlowPocket được mở rộng toàn diện theo 4 khối:

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                           HỆ SINH THÁI TÀI CHÍNH & NỢ FLOWPOCKET                        │
├─────────────────────────┬───────────────────────────────┬───────────────────────────────┤
│ 1. HỒ SƠ THANH TOÁN     │ 2. SỔ GHI NỢ 1-1              │ 3. QUÉT QR & THÔNG BÁO        │
│  - STK NHẬN mặc định    │  - Sổ nợ thủ công (người ngoài)│  - Quét QR hóa đơn & QR nợ    │
│  - STK CHUYỂN mặc định  │  - Nợ P2P hai chiều cộng đồng │  - Chuông thông báo In-app    │
│  - Ẩn/hiện STK công khai│  - Link xem công khai (/p/..) │  - Web Push nổi nhắc nợ 1-chạm│
└─────────────────────────┴───────────────────────────────┴───────────────────────────────┘
```

1. **Hồ sơ Tài khoản Thanh toán (Nhận tiền & Chuyển tiền):**
   - **Tài khoản NHẬN tiền mặc định (`is_default_payout`):** Dùng để sinh mã VietQR khi người khác hoặc bạn bè cần chuyển trả tiền/trả nợ cho bạn.
   - **Tài khoản CHUYỂN tiền mặc định (`is_default_spending`):** Dùng để ưu tiên trừ tiền và mở deep-link app ngân hàng tương ứng khi bạn là người đi trả nợ hoặc ghi nhận chi tiêu.
   - **Tùy chọn hiển thị công khai (`is_public_visible`):** Cho phép bạn quyết định tài khoản nào được xuất hiện trên Profile cá nhân (`/u/@username`).
2. **Sổ Ghi Nợ 1-1 (Manual & P2P Debt Ledger):**
   - Quản lý các khoản cho vay (`LENT`) và đi vay (`BORROWED`) độc lập mà không cần tạo nhóm.
   - Hỗ trợ cả người ngoài chưa có FlowPocket (qua danh bạ thủ công) và người dùng nội bộ FlowPocket (đồng bộ 2 chiều).
3. **Quét mã QR thông minh (QR Scanner Integration):**
   - Quét mã QR thanh toán hoặc hóa đơn chi tiêu $\rightarrow$ Trích xuất STK, số tiền, nội dung $\rightarrow$ Chọn trừ trực tiếp vào "Tài khoản Chuyển tiền mặc định" hoặc tạo khoản nợ tương ứng.
4. **Hệ thống Thông báo Đẩy (In-app & Push Notifications):**
   - Chuông thông báo trong app khi có người ghi nợ bạn hoặc xác nhận đã trả tiền.
   - Nút **"Bắn thông báo nhắc nợ"**: Chủ nợ chỉ cần bấm nút $\rightarrow$ Bắn Web Push Notification nổi lên màn hình điện thoại của con nợ.

---

## 2. KIẾN TRÚC NGHIỆP VỤ & LUỒNG TƯƠNG TÁC (WORKFLOWS)

### 2.1. Luồng Cặp đôi: Tài khoản Nhận tiền vs. Tài khoản Chuyển tiền
```mermaid
flowchart LR
    subgraph Wallets["Thiết lập Ví / Tài khoản ngân hàng"]
        W1["Tài khoản A (MB Bank)"]
        W2["Tài khoản B (Vietcombank)"]
        W3["Ví Tiền mặt"]
    end

    W1 -.->|"Set mặc định"| Payout["Tài khoản NHẬN TIỀN (Default Payout)"]
    W2 -.->|"Set mặc định"| Spending["Tài khoản CHUYỂN TIỀN (Default Spending)"]

    Payout ==>|"Khi người khác nợ bạn"| GenQR["Tự động sinh mã VietQR của TK A để người khác quét trả"]
    Spending ==>|"Khi bạn đi trả nợ / Quét QR"| AutoPay["Tự động chọn TK B để trừ tiền & Mở App VCB"]
```

### 2.2. Luồng Quét QR hóa đơn / Trả nợ
```mermaid
flowchart TD
    ScanBtn["Bấm 'Quét QR'"] --> Camera["Camera đọc mã VietQR bất kỳ"]
    Camera --> Detect{"Mã QR là gì?"}
    
    Detect -->|"1. QR Trả nợ của bạn bè"| DebtPay["Khớp với khoản nợ tương ứng"]
    DebtPay --> QuickPay["Ưu tiên dùng 'TK Chuyển tiền mặc định' $\rightarrow$ Mở App Bank $\rightarrow$ Gạch nợ"]

    Detect -->|"2. QR Hóa đơn quán ăn / Mua sắm"| CreateExpense["Form tạo chi tiêu"]
    CreateExpense --> SplitOption{"Tùy chọn tạo nợ?"}
    SplitOption -->|"Tự trả một mình"| DirectSave["Trừ vào ví chi tiêu"]
    SplitOption -->|"Chia tiền / Cho mượn"| NewPeerDebt["Lưu chi tiêu + Tự động tạo bản ghi nợ 1-1"]
```

### 2.3. Luồng Bắn thông báo nhắc nợ P2P
```mermaid
sequenceDiagram
    autonumber
    actor Creditor as Chủ nợ (A)
    participant Server as FlowPocket Server
    actor Debtor as Con nợ (B)
    
    Note over Creditor,Debtor: Khoản nợ 500k sắp đến hạn hoặc quá hạn
    Creditor->>Server: Bấm nút "Nhắc nợ" (POST /api/v1/debts/{id}/remind)
    Server->>Server: Kiểm tra Rate Limit (Tối đa 1 lần / ngày để tránh spam)
    Server->>Server: Lưu thông báo vào bảng `notifications` (In-app)
    Server-->>Debtor: Bắn Web Push Notification nổi lên màn hình điện thoại B
    Note over Debtor: "A vừa nhắc bạn thanh toán 500.000 đ..."
    Debtor->>Server: B mở thông báo -> Chuyển thẳng màn hình thanh toán VietQR
    Debtor->>Server: Thanh toán xong -> Bấm "Xác nhận đã trả"
    Server-->>Creditor: Bắn thông báo cho A: "B đã thanh toán 500k, hãy kiểm tra!"
```

---

## 3. LIÊN KẾT TÀI CHÍNH CÁ NHÂN & BÁO CÁO (AVAILABLE BALANCE VS. ESTIMATED NET ASSETS)

Khi đưa tính năng Sổ nợ 1-1 vào hệ thống, **Báo cáo và Banner tài sản cá nhân** sẽ được nâng cấp logic tính toán theo chuẩn kế toán cá nhân hiện đại:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        TỔNG QUAN TÀI SẢN FLOWPOCKET                     │
├────────────────────────────────────────────────────────────────────────┤
│ 1. TÀI SẢN KHẢ DỤNG (Available Balance):                                │
│    = Tổng số dư thực tế trong tất cả các ví (Tiền mặt, Bank, MoMo)     │
│    (Đây là số tiền bạn đang cầm chắc trong tay, có thể tiêu ngay)       │
├────────────────────────────────────────────────────────────────────────┤
│ 2. TỔNG NỢ CẦN THU (Receivables):                                      │
│    = Số tiền người khác đang nợ bạn (+ Phải thu)                       │
├────────────────────────────────────────────────────────────────────────┤
│ 3. TỔNG NỢ PHẢI TRẢ (Payables):                                        │
│    = Số tiền bạn đang nợ người khác (- Phải trả)                       │
├────────────────────────────────────────────────────────────────────────┤
│ 🌟 TỔNG TÀI SẢN ƯỚC TÍNH (ESTIMATED NET WORTH):                        │
│    = [Tài sản khả dụng] + [Nợ cần thu] - [Nợ phải trả]                 │
│    (Phản ánh chính xác 100% giá trị tài sản ròng thực tế của bạn)      │
└────────────────────────────────────────────────────────────────────────┘
```

### Cách hiển thị trực quan trên Banner cá nhân (`PersonalAssetBanner`):
- **Dòng chính to nhất:** **Tổng tài sản khả dụng** (Tiền tươi có thể tiêu ngay lập tức).
- **Hàng phụ ngay bên dưới (Thước đo Net Worth):**
  - 🟢 **Cho vay (+):** 1.500.000 đ
  - 🔴 **Đang nợ (-):** 500.000 đ
  - 💎 **Tài sản ròng ước tính:** `[Khả dụng + 1.000.000 đ]`
$\rightarrow$ Giúp người dùng vừa biết rõ mình còn bao nhiêu tiền để chi tiêu hôm nay, vừa biết được bức tranh tài chính tổng thể của mình trong tương lai khi các khoản nợ được tất toán!

---

## 4. THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA MỞ RỘNG)

Hệ thống sẽ bổ sung/nâng cấp các bảng sau:

### 3.1. Cập nhật bảng `personal_wallets` (Bổ sung cờ Nhận & Chuyển tiền mặc định)
- `is_default_payout`: `BOOLEAN` (Default `false`) — Đánh dấu tài khoản chính để **NHẬN tiền** khi người khác quét QR trả nợ hoặc gửi tiền.
- `is_default_spending`: `BOOLEAN` (Default `false`) — Đánh dấu tài khoản chính để **CHUYỂN tiền / CHI TIÊU** khi bạn quét QR thanh toán hoặc trả nợ cho người khác.
- `is_public_visible`: `BOOLEAN` (Default `true`) — Cho phép hiển thị trên trang profile cá nhân `/u/@username` để người khác tùy chọn chuyển khoản.

### 3.2. Cập nhật bảng `app_users` (Thêm trường nhận diện & Push Token)
- `username`: `VARCHAR(50)` (Unique, Nullable) — Dùng làm định danh trang cá nhân (VD: `@duynguyen`).
- `bio`: `TEXT` (Nullable) — Giới thiệu ngắn trên profile cá nhân.
- `push_subscription`: `JSONB` (Nullable) — Lưu Web Push Endpoint & Encryption Keys để bắn thông báo nổi tới trình duyệt/điện thoại.

### 3.3. Bảng mới: `peer_debts` (Khoản nợ 1-1)
- `id`: `UUID` (PK)
- `creator_user_id`: `UUID` (FK $\rightarrow$ `app_users.id`)
- `creditor_user_id`: `UUID` (Nullable, FK $\rightarrow$ `app_users.id` nếu là chủ nợ trong app)
- `debtor_user_id`: `UUID` (Nullable, FK $\rightarrow$ `app_users.id` nếu là con nợ trong app)
- `origin_transaction_id`: `UUID` (Nullable, FK $\rightarrow$ `wallet_transactions.id`) — **Liên kết hóa đơn gốc khi mua đồ hộ / tách chi tiêu** (VD: Hóa đơn 74k tách ra 57k cho Nam nợ).
- `counterparty_name`: `VARCHAR(100)` (Tên đối tác ngoài nếu chưa có tài khoản FlowPocket)
- `counterparty_phone`: `VARCHAR(20)` (SĐT đối tác)
- `amount`: `BIGINT` (Số tiền nợ ban đầu, VND)
- `remaining_amount`: `BIGINT` (Số tiền nợ còn lại sau những lần trả góp)
- `debt_type`: `VARCHAR(20)` (`LENT` - Tôi cho vay, `BORROWED` - Tôi đi vay)
- `status`: `VARCHAR(30)` (`PENDING_APPROVAL`, `ACTIVE`, `PARTIALLY_SETTLED`, `SETTLED`, `CANCELLED`)
- `description`: `TEXT` (Lý do vay nợ)
- `due_date`: `DATE` (Hạn trả nợ)
- `wallet_id`: `UUID` (FK $\rightarrow$ `personal_wallets.id`, ví bị trừ/cộng khi tạo nợ)
- `share_token`: `VARCHAR(64)` (Unique token truy cập public link)
- `last_reminded_at`: `TIMESTAMP WITH TIME ZONE` (Thời điểm bấm nhắc nợ gần nhất)
- `created_at`, `updated_at`: `TIMESTAMPTZ`

### 3.4. Bảng `wallet_transaction_splits` (Tách giao dịch thành nhiều Danh mục / Nợ)
Cho phép một hóa đơn lớn (lúc vội quẹt 1 lần) được phân rã thành nhiều mục nhỏ phản ánh đúng thực tế:
- `id`: `UUID` (PK)
- `parent_transaction_id`: `UUID` (FK $\rightarrow$ `wallet_transactions.id` ON DELETE CASCADE)
- `category_id`: `UUID` (FK $\rightarrow$ `categories.id` Nullable nếu tách thành nợ)
- `amount`: `BIGINT` (Số tiền của phần nhỏ này)
- `note`: `VARCHAR(255)` (Ghi chú phần nhỏ)
- `peer_debt_id`: `UUID` (Nullable, FK $\rightarrow$ `peer_debts.id` nếu phần này là mua hộ / cho nợ)
- `created_at`: `TIMESTAMPTZ`

### 3.5. Cơ chế Quản lý Danh mục Tự do (User-defined Categories — KHÔNG DÙNG TAG RÁC)
- **1 Khái niệm duy nhất:** Hợp nhất toàn bộ nhãn dán, ngữ cảnh vào **Danh mục (Categories)** để người dùng không bị "quá tải thông tin" (Cognitive Overload).
- **Quyền tự chủ 100%:**
  - Bấm **"+ Thêm danh mục"** ngay trên form nhập chi tiêu (VD: gõ *"Nuôi mèo"*, *"Đám cưới"*, *"Sửa xe"*... là xong).
  - Có thể đổi tên, đổi icon bất kỳ lúc nào.
  - Sửa danh mục của bất kỳ giao dịch nào trong lịch sử dễ dàng.
  - **Xóa danh mục an toàn:** Khi xóa một danh mục đã phát sinh chi tiêu trong quá khứ, các giao dịch cũ tự động chuyển về danh mục *"Chi tiêu khác"* mà không làm mất tiền hay lệch báo cáo.

### 3.6. Bảng mới: `notifications` (Hệ thống thông báo nội bộ & Đẩy)
- `id`: `UUID` (PK)
- `recipient_user_id`: `UUID` (FK $\rightarrow$ `app_users.id` - Người nhận thông báo)
- `sender_user_id`: `UUID` (Nullable - Người gửi, ví dụ chủ nợ nhắc)
- `notification_type`: `VARCHAR(50)` (`DEBT_REMINDER`, `DEBT_REQUEST`, `DEBT_SETTLED`, `GROUP_EXPENSE`)
- `title`: `VARCHAR(200)`
- `body`: `TEXT`
- `link_url`: `VARCHAR(255)` (Link chuyển hướng khi click)
- `is_read`: `BOOLEAN` (Default `false`)
- `created_at`: `TIMESTAMPTZ`

---

## 5. BẢNG PHÂN BỔ THỨ TỰ ƯU TIÊN VÀ KẾ HOẠCH NÊN LÀM TỪ ĐÂU

Chiến lược phân tầng hợp lý nhất: **Làm từ nền tảng thiết lập tài khoản & Quét QR $\rightarrow$ Nghiệp vụ sổ nợ độc lập $\rightarrow$ Thông báo đẩy & Kết nối 2 chiều.**

```mermaid
graph TD
    P1["GIAI ĐOẠN 1 (Ưu tiên số 1):<br>Hồ sơ Profile thanh toán, Cặp STK Nhận/Chuyển & Nâng cấp Quét QR"] --> P2["GIAI ĐOẠN 2 (Ưu tiên số 2):<br>Sổ nợ thủ công 1-1 & Link VietQR công khai"]
    P2 --> P3["GIAI ĐOẠN 3 (Ưu tiên số 3):<br>Hệ thống Thông báo (In-app + Web Push) & Nút Nhắc nợ"]
    P3 --> P4["GIAI ĐOẠN 4 (Ưu tiên số 4):<br>Kết nối nợ P2P 2 chiều trong cộng đồng FlowPocket"]
```

### Chi tiết kế hoạch từng giai đoạn:

| Thứ tự | Giai đoạn | Tên công việc & Lý do nên làm trước | Kết quả đầu ra (Deliverables) | Thời gian dự kiến |
| :---: | :--- | :--- | :--- | :---: |
| **1** | **Giai đoạn 1** | **Hồ sơ Profile thanh toán, Cặp STK Nhận/Chuyển & Tích hợp Quét QR**<br>*(Lý do: Thiết lập hạ tầng tài khoản gốc. Khi người dùng quét QR thì hệ thống biết lấy STK chuyển tiền nào, và khi người khác trả nợ thì biết lấy STK nhận tiền nào)* | 1. Thêm cờ `is_default_payout`, `is_default_spending`, `is_public_visible` vào `personal_wallets`.<br>2. Thêm `username` vào `app_users`.<br>3. UI Cài đặt Ví: Nút chọn "Tài khoản nhận tiền mặc định", "Tài khoản chi tiêu mặc định" & Bật/tắt công khai.<br>4. Trang public profile `/u/[username]` hiển thị thông tin ngân hàng kèm mã QR nhận tiền.<br>5. Nâng cấp Scanner: Quét QR tự động chọn ví chuyển tiền mặc định. | 2 ngày |
| **2** | **Giai đoạn 2** | **Sổ nợ cá nhân 1-1 & Link nhắc nợ công khai (Core MVP)**<br>*(Lý do: Giải quyết ngay nhu cầu ghi nợ độc lập của bạn mà không phụ thuộc vào người khác có app hay không)* | 1. Migration bảng `peer_debts` & `peer_debt_settlements`.<br>2. Backend CRUD API nợ thủ công (Tôi cho vay / Tôi đi vay) + liên kết trừ/cộng tiền ví cá nhân.<br>3. Tab mới **"Sổ nợ 1-1"** trên giao diện: Quản lý 2 tab "Cần thu" và "Cần trả".<br>4. Route công khai `/p/debts/[token]` hiển thị thiệp nợ + VietQR động lấy từ STK nhận mặc định của chủ nợ.<br>5. Nút copy link / chia sẻ nhanh qua Zalo, Messenger. | 2.5 - 3 ngày |
| **3** | **Giai đoạn 3** | **Hệ thống Thông báo Đẩy (In-app & Web Push) & Nút "Nhắc nợ"**<br>*(Lý do: Giúp kết nối tương tác người dùng, gửi thông báo nhắc nợ nổi lên màn hình điện thoại)* | 1. Bảng `notifications` + API danh sách thông báo & đánh dấu đã đọc.<br>2. Component chuông thông báo (Notification Bell) trên Header app.<br>3. Tích hợp Service Worker & Web Push API (cho phép điện thoại nhận thông báo nổi khi khoá máy).<br>4. Nút **"Bắn thông báo nhắc nợ"** trên từng khoản nợ (có kiểm tra giới hạn 1 lần/ngày). | 2 - 2.5 ngày |
| **4** | **Giai đoạn 4** | **Kết nối nợ P2P hai chiều trong cộng đồng FlowPocket**<br>*(Lý do: Hoàn thiện tính năng khi cả 2 bên đều có tài khoản)* | 1. API tìm kiếm bạn bè theo Email / Username.<br>2. Khi A ghi nợ B $\rightarrow$ Tự động bắn thông báo cho B xác nhận (`PENDING_APPROVAL`).<br>3. B bấm Đồng ý $\rightarrow$ Khoản nợ xuất hiện ở mục "Cần trả" của B và "Cần thu" của A.<br>4. B bấm trả nợ qua VietQR $\rightarrow$ Cả 2 bên tự động đồng bộ gạch nợ thành `SETTLED`. | 2 ngày |

---

## 6. TỔNG KẾT VÀ BƯỚC ĐI TIẾP THEO

- Toàn bộ thiết kế trên đảm bảo:
  1. **Tính khép kín:** Người dùng có cả tài khoản chuyển đi và tài khoản nhận về, quét QR tự động kích hoạt ví tương ứng.
  2. **Tính độc lập:** Dù bạn dùng để ghi nợ người ngoài hay người trong FlowPocket đều mượt mà.
  3. **Tính kế thừa:** Tận dụng lại 100% bộ giải pháp VietQR đa ngân hàng (Shinhan, MB, VCB...) mà chúng ta vừa hoàn thiện.
  4. **Không phá vỡ kiến trúc:** Cơ sở dữ liệu và API được tổ chức theo modular monolith, bảo vệ toàn vẹn logic kế toán chi tiêu nhóm hiện tại.

Khi bạn sẵn sàng triển khai, chúng ta sẽ bắt đầu ngay từ **Giai đoạn 1: Bổ sung cặp cờ STK Nhận/Chuyển mặc định, Profile cá nhân & Tích hợp Quét QR**.
