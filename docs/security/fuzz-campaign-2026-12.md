# Chiến dịch fuzz/invariant dài bằng Foundry (P7-3a, p7-20) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là kết quả chạy của cùng họ mô hình đã viết mã (self-review), **không phải review độc lập**. Fuzz không chứng minh mã đúng:
"không có counterexample" nghĩa là các lần chạy dưới đây không tìm thấy phản ví dụ, không phải bằng chứng không có lỗi.
Trạng thái tối đa của gate P7-3a là PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Chạy cái gì, vì sao Foundry

- Gate dự kiến dùng Echidna/Medusa nếu có. Trên máy này `echidna`, `medusa` đều **không có** (`command -v` không thấy); không cài thêm
  (chưa được Owner duyệt). Thay bằng chính bộ fuzz/invariant của Foundry 1.7.1 chạy ở cấu hình dài. Đây là **thay thế**, không phải so sánh tương đương:
  Foundry không cung cấp phủ corpus/shrinking giống Echidna/Medusa và tài liệu này không nói gì về việc hai công cụ kia sẽ thấy gì.
- Phạm vi: toàn bộ `forge test` (44 suite, 405 test: baseline 356 + 49 test mới của adapter), không chọn lọc, không bỏ test nào.
  Trong đó có 21 lượt `testFuzz_*` (20 tên) và 17 lượt `invariant_*` (8 tên; một số tên xuất hiện ở nhiều suite).

## 2. Cấu hình

`foundry.toml` **không bị sửa**. Giá trị chiến dịch đi qua biến môi trường `FOUNDRY_*`; `fail_on_revert = true` của repo vẫn hiệu lực.

| Thông số | Mặc định của repo (`foundry.toml`) | Chiến dịch |
|---|---|---|
| `fuzz.runs` | 256 | 100 000 |
| `invariant.runs` | 128 | 3 000 |
| `invariant.depth` | 32 | 100 |
| `fuzz.seed` | một seed cố định (…09) | 3 seed: `0x20261202`, `0x20261203`, `0x20261204` |
| thư mục lưu phản ví dụ | trong `cache/` của repo | ngoài repo, rỗng lúc bắt đầu (`~/liqsentry-clean-checks/p7/p7-3a/fuzz-failures/{fuzz,invariant}`) |

Mỗi seed chạy một lần `nice -n 10 forge test`; không có seed mới nào được bắt đầu sau 50 phút (ngân sách 3000 s). Kế hoạch có 5 seed;
seed `0x20261205` và `0x20261206` **không chạy** vì hết ngân sách (`budget reached before seed 0x20261205`). Không có lỗi nào dẫn tới việc dừng sớm.

## 3. Kết quả (đo từ log, `s9_extract.py` đọc `s9-seed-*.log`)

| Seed | Suite | Test pass/fail | Thời gian (s) | Lượt invariant | Lời gọi invariant | Revert | Lượt testFuzz | Tổng run testFuzz |
|---|---|---|---|---|---|---|---|---|
| `0x20261202` | 44 | 405 / 0 | 1157 | 17 | 5 100 000 | 0 | 21 | 2 100 000 |
| `0x20261203` | 44 | 405 / 0 | 1327 | 17 | 5 100 000 | 0 | 21 | 2 100 000 |
| `0x20261204` | 44 | 405 / 0 | 1158 | 17 | 5 100 000 | 0 | 21 | 2 100 000 |
| **Tổng** | | **405 / 0 mỗi seed** | 3641 | 51 | **15 300 000** | **0** | 63 | **6 300 000** |

- Mã thoát của cả ba lần chạy: 0. Số dòng `[FAIL` trong ba log: 0. Thư mục lưu phản ví dụ: **0 file** sau khi xong.
- Mỗi lượt invariant: 3000 run × độ sâu 100 = 300 000 lời gọi, 0 revert (đúng với `fail_on_revert = true`).
- Không có counterexample, không có PoC cần giữ.

## 4. Mã nguồn lúc chạy

- Header của chiến dịch ghi `repo_head=4aa75d9` (HEAD lúc bắt đầu, 11:51:03Z). 81 giây sau, commit `7a62b0f` (p7-21, chỉ thêm `docs/deploy/oracle-adapter.md`)
  được tạo trong lúc seed đầu đang chạy; các seed sau chạy ở HEAD `7a62b0f`. Commit p7-19 (tài liệu Slither) được tạo SAU khi chiến dịch kết thúc.
- `git diff --stat 4aa75d9 7a62b0f -- src test foundry.toml lib` **rỗng**: mã Solidity, test, cấu hình Foundry và `lib/` giống hệt nhau giữa các HEAD đó.
  Vì vậy kết quả áp dụng cho cùng một mã Solidity, nhưng cần nói đúng: seed đầu bắt đầu ở `4aa75d9`, không phải ở HEAD cuối.
- Chiến dịch chạy trước khi merge `origin/main` (PR #10, chỉ chạm `services/indexer/**` và `docs/evidence/p7/**`, không có file Solidity).
  Việc chứng minh Solidity không đổi qua merge nằm trong báo cáo cuối của gate, không phải ở đây.

## 5. Giới hạn

- 3 seed không phải mọi trạng thái: mỗi invariant có 900 000 lời gọi (3 seed × 300 000), một phần rất nhỏ của không gian trạng thái. Kết quả sạch là bằng chứng
  hỗ trợ, không phải bằng chứng đầy đủ.
- Chỉ kiểm các thuộc tính mà bộ invariant/fuzz hiện có đã phát biểu (hook không giữ token, phí chỉ thuộc 3 bậc, oracle lỗi chặn mọi swap, rút thanh khoản không bị chặn, …).
  Thuộc tính chưa được viết thì không được kiểm.
- Oracle trong fuzz là mock hoặc feed giả (kể cả khi có bytecode `ChainlinkOracleAdapter` thật); không có phép đo nào chạm mạng thật.
  Sepolia thật không có arbitrageur và có thể ngừng cập nhật; fuzz không mô phỏng hai điều đó.
- Các file phản ví dụ cũ trong `cache/invariant/failures/` (ngày 15-17/11) **không** được dùng bởi chiến dịch này: thư mục lưu của chiến dịch là thư mục riêng, rỗng, ngoài repo.
  `cache/` bị `.gitignore`; không file nào trong đó được sửa hay xoá.
- Phân loại và đọc kết quả do cùng họ mô hình thực hiện, chưa qua người đọc độc lập.

## 6. Nơi lưu bằng chứng (ngoài repo)

`~/liqsentry-clean-checks/p7/p7-3a/`: `s9-campaign-header.txt`, `s9-campaign-status.txt`, `s9-seed-0x20261202.log`, `s9-seed-0x20261203.log`, `s9-seed-0x20261204.log`, `fuzz-failures/`.
Tái lập một seed: cùng HEAD Solidity, `FOUNDRY_FUZZ_SEED`, `FOUNDRY_FUZZ_RUNS=100000`, `FOUNDRY_INVARIANT_RUNS=3000`, `FOUNDRY_INVARIANT_DEPTH=100`, rồi `forge test`
(sau khi `script/ci/staged_build.sh` đã dựng cache; không chạy `forge build` nguyên khối khi build lạnh).
