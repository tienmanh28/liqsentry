# INCIDENT 06–07/12/2026 — worker hosted kẹt `DEGRADED` (`receipts_missing`), và những gì P7-6a đã sửa

Nhật ký sự cố ngắn, viết sau khi sửa. Self-review của model, không phải review độc lập. Nguồn: nhật ký của Owner (06–07/12/2026), log trong `docs/evidence/p7/`, `P76A-REPORT.md` (ngoài repo, `~/liqsentry-clean-checks/p7/p7-6/`).
Tài liệu này chép **kết luận** của các phép đo thử RPC mà Owner ghi trong nhật ký; số đo gốc của các lần thử đó nằm ở nhật ký của Owner, không nằm trong repo. Những chỗ dưới đây ghi "nhật ký của Owner" là chỗ như vậy.

## 1. Triệu chứng
- Worker trên Render (một dịch vụ free, hai tiến trình) không đạt `READY`: kẹt ở `DEGRADED` (ngày 06/12/2026).
- Log lỗi của bản P7-5 **thiếu chi tiết**: chỉ có `errorClass`, không có method, block hay nguyên nhân. Việc tìm nguyên nhân vì thế phải thử từng giả thuyết (mục 2).
- Ngoài ra, `/v1/sync` có thể báo `lag 0 blocks` trong khi trạng thái là `DEGRADED` (xem log smoke ngày 04/12 trong `~/liqsentry-clean-checks/smoke-hosted-full-1.log`: `sync DEGRADED` cùng `lag 0 blocks`), tức là con số lag có thể làm người đọc yên tâm sai. (Nguyên nhân `DEGRADED` của log ngày 04/12 không được xác định trong tài liệu này; log chỉ dùng để chứng minh lag 0 xuất hiện cùng `DEGRADED`.)

## 2. Giả thuyết đã thử và LOẠI TRỪ
Kết luận dưới đây lấy từ nhật ký của Owner như được chuyển cho phiên viết tài liệu này. **Số đo gốc của từng lần thử không nằm trong repo và phiên này không có chúng**, nên bảng chỉ ghi kết luận, không ghi con số nào ngoài mục 4. Nếu muốn giữ làm bằng chứng, Owner cần bổ sung số đo gốc (vào đây hoặc `docs/evidence/p7/`).

| Giả thuyết | Kết luận (theo nhật ký của Owner) | Ghi chú |
|---|---|---|
| `eth_getLogs` dải rộng bị RPC từ chối | Loại trừ như nguyên nhân gốc | Vẫn đặt `LIQSENTRY_MAX_LOG_RANGE=1000` như biện pháp an toàn |
| Quá nhiều header mỗi pass | Loại trừ như nguyên nhân gốc | `LIQSENTRY_MAX_RANGE` về sau là biến tốc độ (10 → 100 block/pass: ~3,8 → ~10 block/s, mục 4), không phải biến sửa lỗi |
| publicnode chỉ chậm | Loại trừ: lỗi là thiếu dữ liệu, không phải chậm (mục 3) | Bằng chứng gián tiếp: đổi RPC thì worker bắt kịp (mục 4) |

Điều chưa biết: **vì sao** publicnode trả thiếu receipts cho IP của Render. Có thể là giới hạn theo IP/gói hoặc chính sách nhà cung cấp; **không có bằng chứng** nên không khẳng định. Chưa so sánh có hệ thống với cùng RPC từ mạng khác.

## 3. Nguyên nhân gốc
Từ IP của Render, `https://ethereum-sepolia-rpc.publicnode.com` trả thiếu receipts cho `eth_getBlockReceipts` theo block hash với block cũ. Kiểm toàn vẹn của `crossCheck` (`services/indexer/src/ingest/chain-fetch.ts`) thấy mảng receipts không có và ném `IntegrityError receipts_missing`; đó là hành vi **đúng** của kiểm fail-closed (worker từ chối ghi dữ liệu không đối chiếu được), nên worker kẹt `DEGRADED` thay vì ghi sai.

## 4. Bằng chứng sửa
Đổi `LIQSENTRY_RPC_URL` của worker sang `https://sepolia.gateway.tenderly.co` (công khai, không khóa) → worker bắt kịp. Đo thật sau đó: ~3,8 block/s với 10 block/pass; ~10 block/s với 100 block/pass (824 block trong ~1 phút 40 giây); smoke đầy đủ ngày 07/12/2026: 29 PASS, 0 FAIL, 0 WARN, `READY` lag 0 (`docs/evidence/p7/smoke-hosted-full-2.log`).
Các RPC khác đã thử từ Render: `sepolia.drpc.org` ("free plan"), `1rpc.io/sepolia` (không hỗ trợ method), `rpc.sepolia.org` (404). Bảng đầy đủ: `RUNBOOK-P7-5-HOSTING.md` mục 5A. Web (trình duyệt) vẫn dùng publicnode vì không cần receipts.

## 5. Phát hiện phụ (không phải nguyên nhân gốc)
1. **Khóa chuỗi vs deploy.** Trước P7-6a, `init` lúc deploy cần khóa chuỗi; worker cũ đang bắt kịp giữ khóa nên deploy thất bại với `chain lock`.
2. **Worker nghỉ 0 ms khi chưa bắt kịp** (nhật ký của Owner): pass kế tiếp chạy ngay mà không chờ. Với một lỗi kéo dài, điều đó nghĩa là không có khoảng nghỉ giữa các lần thử; chưa đo xem nó tạo bao nhiêu lời gọi.
3. **Log lỗi thiếu chi tiết** (mục 1).
4. **`crossCheck` tuần tự chậm.** Receipts lấy nối tiếp từng block: 100 block mất 25,0 s trong phép đo chỉ-đọc của `P76A-REPORT.md` (RPC công khai đang cấu hình lúc đó; nay 5,2 s).
5. `/v1/sync` lag 0 giả khi `DEGRADED` (mục 1): **chưa sửa** (cần đổi `src/api/*`, ngoài phạm vi P7-6a; phân tích ở `P76A-REPORT.md` §7(ii)).

## 6. Đã làm ở P7-6a (PR #15, merge `e8d3813`)
- **p7-48** log `pass` lỗi có `method`, `kind`, `httpStatus`/`rpcCode`, `blockNumber`, `detail` (URL bị thay, ≤ 200 ký tự).
- **p7-49** `crossCheck` lấy receipts song song, trần 8 (`RECEIPTS_CONCURRENCY`), kiểm vẫn theo thứ tự block; đo thật 100 block: 25,0 s → 5,2 s (4,85×).
- **p7-50** `init` chờ khóa chuỗi (~5 phút, 5→10→20→30 s); **p7-51** `init` đường nhanh: trả ready không cần khóa khi namespace đã có, đầy đủ, khớp hoàn toàn.
- **Review độc lập** (cùng họ mô hình) tìm **F1 (High): `crossCheck` song song giữ mọi phản hồi receipts → với heap 96 MB của worker hosted có thể OOM** → đã sửa (p7-52, test heap 96 MB), cùng F5 (lọc `detail` rộng hơn, p7-53), F2 (thứ tự bloom, p7-54); review của Owner thêm A7 (p7-55: `sanitizeDetail` bình phương trên chuỗi dài, cắt đầu vào 1000 ký tự).
- Sau P7-6a: deploy thật `e8d3813` mất 59,6 giây; trong lúc chuyển bản worker mới báo `LOCK_HELD` vài pass rồi nhận khóa (bình thường).

## 7. Bài học (không nhận công sai)
- **Lỗi nằm ở giả định của chính ta.** P7-5 coi mọi RPC công khai là như nhau và dùng một RPC cho cả web lẫn worker mà chưa thử `eth_getBlockReceipts` từ chính hosting. Chỉ chạy thật mới lộ ra; "đã kiểm cục bộ" không chứng minh được điều này (cùng bài học với sự cố gas P7-4).
- **Log lỗi thiếu chi tiết biến một sự cố một-dòng thành cuộc thử-từng-giả-thuyết nhiều giờ.** Mọi đường lỗi của worker nên ghi method/block/nguyên nhân từ đầu.
- **Phiên viết mã tự review bỏ sót một lỗi High (F1, OOM).** Nó chỉ lộ ra khi review khác phiên. Review đó vẫn **cùng họ mô hình**: điều kiện (a) về review độc lập thật sự vẫn **mở**.
- **Blueprint `render.yaml` được viết và test mà chưa từng chạy**; Render free từ chối nó (`maxShutdownDelaySeconds`). Test chỉ kiểm file khớp mã, không kiểm Render chấp nhận.
- **Con số trấn an sai còn tệ hơn không có số** (lag 0 khi `DEGRADED`): chưa sửa, đã ghi ở mục 5 và `RUNBOOK` mục 13.

## 8. Còn mở (P7-6c, quyết định của Owner)
RPC dự phòng/failover có ghim một node cho cả pass; sửa `/v1/sync` không báo lag 0 khi `DEGRADED`; số đo cold start nhiều mẫu hơn; thời gian bắt kịp sau kỳ ngủ dài vẫn là ước tính (~30 phút cho ~2,6 ngày), chưa quan sát.
