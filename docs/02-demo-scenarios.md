# Kịch bản Trình diễn (Demo) & Đối chứng Bộ Mẫu Đúng / Sai

**Môn học:** Công nghệ Phần mềm  
**Đề tài:** Hệ thống Quản lý Hóa đơn Điện tử & Đối soát 3 Chiều Tự động (`PO – GRN – Invoice`)  
**Bộ dữ liệu đối chứng:** `qa/pdf-samples/` (**24 tệp PDF** chia thành 4 nhóm đúng/sai)

---

## Phần 1: Chuẩn bị & Khởi động hệ thống trước khi trình bày

### 1.1. Khởi động Backend + Database + Frontend
Mở terminal tại thư mục gốc dự án `Digital-Invoice-Management`:
```bash
docker compose up -d --build
npm install
npm run dev
```
Sau đó mở trình duyệt truy cập:
- **Giao diện Web (Frontend):** `http://localhost:5173`
- **Tài liệu API (Swagger UI):** `http://localhost:8000/docs`

### 1.2. Đặt lại dữ liệu Demo sạch trước khi thuyết trình
Mỗi khi cần reset dữ liệu giao dịch về trạng thái chuẩn trước buổi demo:
```bash
# Chạy qua container Backend (khuyến nghị)
docker compose exec api python /srv/qa/scripts/seed_demo_data.py --reset --fix-seed-buyer

# Hoặc chạy trực tiếp bằng Python trên máy
python3 qa/scripts/seed_demo_data.py --reset --fix-seed-buyer
```

### 1.3. Bảng 6 Tài khoản Demo (Mật khẩu chung: `Matkhau@123`)
| Tài khoản | Vai trò (`vai_tro`) | Màn hình dùng để demo |
| :--- | :--- | :--- |
| `thukho` | Thủ kho (`THU_KHO`) | Vào **Phiếu nhập kho (GRN)** để tải lên các mẫu phiếu kho Đúng/Sai |
| `ketoan` | Kế toán AP (`KE_TOAN_AP`) | Vào **Hóa đơn**, **Đối soát 3 chiều**, **Tranh chấp & Ngoại lệ**, **Báo cáo** |
| `quanly` | Quản lý / KTT (`QUAN_LY`) | Vào **Tranh chấp & Ngoại lệ** để Duyệt/Từ chối lệch lớn, xem **Tổng quan** |
| `muahang` | Mua hàng (`MUA_HANG`) | Vào **Đơn đặt hàng (PO)** xem danh sách `PO-2026-101..105` & **Nhà cung cấp** |
| `admin` | Quản trị (`QUAN_TRI`) | Vào **Quản trị & Phân quyền** xem **Audit Log bất biến**, **Thông tin công ty** |
| `tester` | Toàn quyền (`TOAN_QUYEN`) | Demo xuyên suốt toàn bộ quy trình mà không cần chuyển đổi tài khoản |

### 1.4. Dữ liệu nền đã nạp sẵn trong DB (`PO-2026-101` đến `PO-2026-105`)
- **Đơn vị mua hàng (`/company`):** `CÔNG TY CỔ PHẦN BÁNH VIỆT NAM` — MST: **`0108666888`**
- **Cấu hình dung sai mặc định:** Dung sai đơn giá **`2%`**, Ngưỡng lệch lớn **`5%`** hoặc **`5.000.000 ₫`**, Hạn mức duyệt **`10.000.000 ₫`**.
- **5 Đơn đặt hàng (PO) độc lập cho từng kịch bản:**
  1. `PO-2026-101` (NCC Á Châu, Hàng hóa): 200 Bao Bột mì (`350.000 ₫`) + 30 Hộp Bơ lạt (`1.000.000 ₫`) = `100.000.000 ₫` *(chưa có GRN)*.
  2. `PO-2026-102` (NCC Nam Việt, Hàng hóa): 1.000 Cái Hộp giấy (`100.000 ₫`) = `100.000.000 ₫` *(chưa có GRN)*.
  3. `PO-2026-103` (NCC Á Châu, Hàng hóa, **có đặt cọc `20.000.000 ₫`**): 100 Hộp Bơ lạt (`1.000.000 ₫`) — *đã có sẵn `GRN-2026-103` đủ 100*.
  4. `PO-2026-104` (NCC Đông Dương, **Dịch vụ `DICH_VU`**): 1 Gói Bảo trì lò nướng (`50.000.000 ₫`) — *không cần GRN*.
  5. `PO-2026-105` (NCC Á Châu, Hàng hóa): 100 Hộp Bơ lạt (`1.000.000 ₫`) — *đã có sẵn `GRN-2026-105` đủ 100*.

---

## Phần 2: 6 Kịch bản Demo đối chứng Đúng vs. Sai (~7 phút)

### Kịch bản 1: Kiểm tra Phân quyền RBAC & Nhập kho (GRN Đúng vs GRN Sai)
1. Tại màn hình Đăng nhập, thử nhập sai mật khẩu → Hệ thống từ chối (`401 Unauthorized`).
2. Đăng nhập **`thukho`** (`Matkhau@123`):
   - **Thử truy cập trái phép (RBAC):** Truy cập `http://localhost:5173/users` → Hệ thống chặn ngay và báo *"Không có quyền truy cập"*.
3. Quay lại **Phiếu nhập kho (GRN)** → Bấm **`⇪ Tải Phiếu kho lên`**:
   - **Mẫu SAI 1 (`qa/pdf-samples/02-grn-invalid/GRN_SAI_01_SaiCongTyBenMua_MST.pdf`):** Đọc ra `CÔNG TY TNHH THỰC PHẨM ĐÔNG ĐÔ (MST: 0309998887)` và gắn nhãn đỏ **`✕ Sai thông tin công ty`** ngay khi xem trước.
   - **Mẫu SAI 2 (`qa/pdf-samples/02-grn-invalid/GRN_SAI_02_VuotSoLuongDatPO_TriggerChan.pdf`):** Số lượng `1.200` vượt quá `1.000` đặt trên `PO-2026-102` → Trigger `BR-09` trong PostgreSQL từ chối (`422`).
   - **Mẫu SAI 3 (`qa/pdf-samples/02-grn-invalid/GRN_SAI_04_LapChoPODichVu_TriggerChan.pdf`):** Lập cho PO dịch vụ (`PO-2026-104`) → Trigger `BR-08` chặn không cho lập phiếu kho.
   - **Mẫu ĐÚNG (`qa/pdf-samples/01-grn-valid/GRN_DUNG_01_NhapDu_PO101.pdf`):** Đọc chính xác `GRN-2026-101`, `PO-2026-101`, khớp hồ sơ công ty, 2 loại sản phẩm (`SKU-BM01: 200`, `SKU-BO02: 30`) → Lưu thành công với trạng thái **`Đủ hàng`**.

### Kịch bản 2: Upload Hóa đơn — Bắt lỗi File giả mạo, Nhầm loại chứng từ & Sai Công ty
Đăng nhập **`ketoan`** → vào **Hóa đơn** → bấm **`⇪ Tải Hóa đơn lên`**:
1. **`qa/pdf-samples/04-invoice-invalid/HD_SAI_11_GiaMaoDoiDuoi_FakePDF.pdf`** *(file văn bản đổi đuôi `.pdf`)* → Báo lỗi đỏ chặn ngay (`415`).
2. **`qa/pdf-samples/04-invoice-invalid/HD_SAI_10_FileHongCauTruc_Corrupted.pdf`** → Báo lỗi an toàn (`422: Không đọc được PDF`).
3. **`qa/pdf-samples/04-invoice-invalid/HD_SAI_08_NhamFile_TaiPhieuKhoVaoMucHoaDon.pdf`** → Cảnh báo vàng nhận diện nhầm loại chứng từ `GRN`.
4. **`qa/pdf-samples/04-invoice-invalid/HD_SAI_09_ThieuTruongBatBuoc_KhongCoBangHang_UC07.pdf`** → Liệt kê các trường thiếu để Kế toán chuyển sang nhập thủ công.
5. **`qa/pdf-samples/04-invoice-invalid/HD_SAI_04_SaiThongTinCongTyBenMua_SaiMST_PO101.pdf`** → Gắn nhãn đỏ **`✕ Sai đơn vị mua hàng`** vì MST bên mua khác `0108666888`.

### Kịch bản 3: Đối chứng các Hóa đơn ĐÚNG (Khớp tuyệt đối, Trong dung sai + Trừ cọc, PO Dịch vụ, Tên viết tắt)
Vẫn ở tài khoản `ketoan`:
1. Tải & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_01_KhopTuyetDoi_3Chieu_PO101.pdf`** (`00015801`, `110.000.000 ₫`).
2. Tải & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_02_LechNhoTrongDungSai_1.5Pct_TruCoc_PO103.pdf`** (`00015802`, đơn giá tăng `+1,5% ≤ 2%` và trừ đúng tiền cọc `20.000.000 ₫`).
3. Tải & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_04_PODichVu_DoiSoat2Chieu_PO104.pdf`** (`00038901`, `PO-2026-104` dịch vụ đối soát 2 chiều).
4. Tải & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_05_VietTatTenCongTy_VanKhop_PO001.pdf`** (`HD-2026-0458`, hóa đơn ghi tắt `"Cty CP Bánh VN"` vẫn khớp chuẩn hóa).
5. Sang **Đối soát 3 chiều** → Bấm **`⇄ Chạy đối soát`** trên 4 hóa đơn trên → Tất cả đạt **`Khớp (MATCHED)`** 6/6 bước! Bấm **`✓ Hoàn tất đối soát`** cho `00015801` → Chuyển sang **`Đã đối soát (RECONCILED)`** và khóa cứng.

### Kịch bản 4: Giao hàng & Thanh toán Lũy kế nhiều đợt (`PARTIAL` → Chốt Đợt 1 `55tr` → Giao Đợt 2 nâng lên `110tr`)
1. Bằng `thukho`: Upload & lưu **`qa/pdf-samples/01-grn-valid/GRN_DUNG_02_NhapMotPhan_CoHangLoi_PO102.pdf`** (nhận 600, **đạt 500**, từ chối 100 hỏng) → Trạng thái **`Nhập một phần (PARTIAL)`**, mức tiền cần thanh toán theo kho đạt (gồm VAT 10%) = **`55.000.000 ₫`**.
2. Bằng `ketoan`:
   - Upload & lưu **`qa/pdf-samples/04-invoice-invalid/HD_SAI_03_KhaiKhongSoLuong_VuotNhapKho_PO102.pdf`** (đòi 600 hộp) → Đối soát báo **`Lệch (MISMATCH)`** ở bước `(c)`.
   - Upload & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_03_GiaoMotPhan_Partial_PO102.pdf`** (`00024601` — đòi đúng 500 hộp đạt = **`55.000.000 ₫`**) → Đối soát ra **`Khớp một phần (PARTIAL)`**; có thể bấm **`✓ Hoàn tất đối soát đợt`** để chốt thanh toán `55.000.000 ₫` cho 500 sản phẩm đợt 1.
3. Bằng `thukho`: Upload & lưu **`qa/pdf-samples/01-grn-valid/GRN_DUNG_03_NhapBoSungDot2_DuHang_PO102.pdf`** (nhập bổ sung 500 hộp đạt còn lại) → `PO-2026-102` đóng (`CLOSED`), **Mức tiền cần thanh toán theo thực nhận kho tự động tăng lên `110.000.000 ₫`** (báo còn cần thanh toán bổ sung `55.000.000 ₫` cho đợt 2).
4. Bằng `ketoan`: Upload & lưu **`qa/pdf-samples/03-invoice-valid/HD_DUNG_03B_GiaoBoSungDot2_PO102.pdf`** (`00024602` — 500 hộp đợt 2 = **`55.000.000 ₫`**) rồi chạy đối soát → Tự động đạt **`Khớp (MATCHED)`**, cập nhật **Lũy kế thanh toán toàn PO = `110.000.000 ₫ / 110.000.000 ₫`** (Đợt 1: `55.000.000 ₫` + Đợt 2: `55.000.000 ₫`, còn thiếu `0 ₫`).

### Kịch bản 5: Xử lý Sai lệch Lớn, Tranh chấp & Duyệt Ngoại lệ giữa Kế toán ↔ Quản lý
1. Bằng `ketoan`: Upload & lưu **`qa/pdf-samples/04-invoice-invalid/HD_SAI_01_LechDonGia_6Pct_TrinhDuyetNgoaiLe_PO105.pdf`** (`00015901`, đơn giá tăng `+6%` → lệch `6.000.000 ₫`).
2. Sang **Đối soát 3 chiều** → Bấm **`⇄ Chạy đối soát`** → Hệ thống báo **`Lệch`** kèm cảnh báo **`⚠️ Đánh dấu LỆCH LỚN — Tổng tiền lệch: 6.000.000 ₫`**.
3. Sang **Tranh chấp & Ngoại lệ**: Mở hồ sơ tranh chấp (`OPEN`) và bấm **`Gửi duyệt ngoại lệ`** *(nếu dùng mẫu `HD_SAI_02` lệch `15.000.000 ₫` > hạn mức `10.000.000 ₫`, Trigger `TR-08` sẽ chặn `422`)*.
4. Đăng nhập **`quanly`** → Vào **Tranh chấp & Ngoại lệ** → Nhập ghi chú phê duyệt bắt buộc → Bấm **`✓ Duyệt`** → Hóa đơn chuyển sang **`Đã đối soát (Ngoại lệ)` (`RECONCILED`)**, tranh chấp chuyển sang **`Đã xử lý (RESOLVED)`**.

### Kịch bản 6: Tổng quan Dashboard, Xuất Báo cáo Excel & Audit Trail Bất biến
1. Bằng `quanly`: Mở **Tổng quan** xem biểu đồ tức thời; mở **Báo cáo & Thống kê** → Bấm **`↓ Xuất file Excel (.xlsx)`**.
2. Bằng `admin`: Mở **Quản trị & Phân quyền** → Xem **Audit Log** ghi nhận đầy đủ `INSERT / UPDATE / UPLOAD`, ẩn `mat_khau_bam`, và được bảo vệ bởi Trigger `tr_bao_ve_audit_log`.
