# INCIDENT 06–07/12/2026 — worker hosted kẹt `DEGRADED` (`receipts_missing`), và những gì P7-6a đã sửa

Nhật ký sự cố ngắn, viết sau khi sửa. Self-review của model, không phải review độc lập. Nguồn: nhật ký của Owner (06–07/12/2026), log trong `docs/evidence/p7/`, `P76A-REPORT.md` (ngoài repo, `~/liqsentry-clean-checks/p7/p7-6/`).
Số đo gốc của sự cố nằm ở `docs/evidence/p7/incident-2026-12-06-measurements.md` (Owner đo, ghi trong phiên review; từ máy của Owner trừ khi ghi "Render"). Dưới đây, "số đo A–D" là các mục của file đó. Chỗ ghi "nhật ký của Owner" là kết luận Owner chuyển lại mà file số đo không có số cho nó.

## 1. Triệu chứng
- Worker trên Render (một dịch vụ free, hai tiến trình) không đạt `READY`: kẹt ở `DEGRADED` (ngày 06/12/2026).
- Log lỗi của bản P7-5 **thiếu chi tiết**: chỉ có `errorClass`, không có method, block hay nguyên nhân. Việc tìm nguyên nhân vì thế phải thử từng giả thuyết (mục 2).
- Ngoài ra, `/v1/sync` có thể báo `lag 0 blocks` trong khi trạng thái là `DEGRADED` (xem log smoke ngày 04/12 trong `~/liqsentry-clean-checks/smoke-hosted-full-1.log`: `sync DEGRADED` cùng `lag 0 blocks`), tức là con số lag có thể làm người đọc yên tâm sai. (Nguyên nhân `DEGRADED` của log ngày 04/12 không được xác định trong tài liệu này; log chỉ dùng để chứng minh lag 0 xuất hiện cùng `DEGRADED`.)

## 2. Giả thuyết đã thử và LOẠI TRỪ
Kết luận ở cột giữa là của Owner; cột Ghi chú đối chiếu với số đo trong `docs/evidence/p7/incident-2026-12-06-measurements.md`. Đó là số đo thủ công, một lần, mẫu nhỏ, phần lớn từ máy của Owner (Việt Nam), không phải từ Render; chỉ mục D là quan sát trên Render.

| Giả thuyết | Kết luận (theo nhật ký của Owner) | Ghi chú |
|---|---|---|
| `eth_getLogs` dải rộng bị RPC từ chối | Loại trừ như nguyên nhân gốc | Trên Render, đặt `LIQSENTRY_MAX_LOG_RANGE=1000` mà `indexed` vẫn đứng ở 12264553 qua 17 mẫu (số đo D). Dải rộng đúng là chậm với publicnode từ máy Owner (A: ~1 s ở 1.000 block, ~17 s ở 10.000, hơn 60 s ở 18.000) nên vẫn giữ 1000 như biện pháp an toàn |
| Quá nhiều header mỗi pass | Loại trừ như nguyên nhân gốc | Với `LIQSENTRY_MAX_RANGE=100` `indexed` cũng đứng yên qua 15 mẫu, lỗi vẫn `rpc_error` (D); hạ xuống 10 thì lỗi đổi thành `receipts_missing` (D). `LIQSENTRY_MAX_RANGE` về sau là biến tốc độ (10 → 100 block/pass: ~3,8 → ~8 block/s, mục 4; mỗi số là MỘT lần đo, không phải benchmark), không phải biến sửa lỗi |
| publicnode chỉ chậm | Loại trừ: lỗi là thiếu dữ liệu, không phải chậm (mục 3) | Trên Render: `receipts_missing`, không phải lỗi quá thời gian (D). Từ máy Owner, `eth_getBlockReceipts` của publicnode mất 0,31 đến 0,82 s mỗi block, 125 đến 529 KB (B), nên đó không phải số đo của Render. Bằng chứng gián tiếp: đổi RPC thì worker bắt kịp (mục 4) |

Điều chưa biết: **vì sao** publicnode trả thiếu receipts cho IP của Render. Có thể là giới hạn theo IP/gói hoặc chính sách nhà cung cấp; **không có bằng chứng** nên không khẳng định. Chưa so sánh có hệ thống với cùng RPC từ mạng khác; số đo B và C từ máy Owner cho thấy cùng method theo block hash trả đủ receipts cho 10 block đã thử, nên chênh lệch giữa máy Owner và Render là một quan sát, chưa phải một lời giải thích.

## 3. Nguyên nhân gốc
Quan sát trên Render (số đo D): với `LIQSENTRY_MAX_RANGE=10`, log worker lúc 23:56:37 ngày 06/12 ghi `errorClass receipts_missing` ở pass i:1 ngay sau khi khởi động, với RPC `https://ethereum-sepolia-rpc.publicnode.com`. Từ máy Owner, cùng method theo block hash trả mảng receipts đầy đủ (B, C). Kiểm toàn vẹn của `crossCheck` (`services/indexer/src/ingest/chain-fetch.ts`) thấy mảng receipts không có và ném `IntegrityError receipts_missing`; đó là hành vi **đúng** của kiểm fail-closed (worker từ chối ghi dữ liệu không đối chiếu được), nên worker kẹt `DEGRADED` thay vì ghi sai.

## 4. Bằng chứng sửa
Đổi `LIQSENTRY_RPC_URL` của worker sang `https://sepolia.gateway.tenderly.co` (công khai, không khóa) → worker bắt kịp. Đo thật sau đó trên Render (số đo D; mỗi tốc độ là MỘT lần đo, không phải benchmark): ~3,8 block/s với 10 block/pass (indexed 12265203 → 12266283 trong 00:05:54 → 00:10:40); ~8 block/s với 100 block/pass (824 block trong khoảng 102 giây, 18:58:44 → 19:00:26 ngày 07/12); smoke đầy đủ ngày 07/12/2026: 29 PASS, 0 FAIL, 0 WARN, `READY` lag 0 (`docs/evidence/p7/smoke-hosted-full-2.log`).
Trên Render chỉ có hai quan sát: publicnode (worker ném `receipts_missing`) và Tenderly (worker bắt kịp). Ba RPC còn lại **chưa được thử từ Render**: Owner đo chúng bằng `curl` từ máy của mình (Việt Nam) lúc 23:58 ngày 06/12 (số đo C): `sepolia.drpc.org` (lỗi "chain is not available on free plan"), `1rpc.io/sepolia` (không hỗ trợ method), `rpc.sepolia.org` (HTTP 404). Bảng đầy đủ kèm nguồn đo: `RUNBOOK-P7-5-HOSTING.md` mục 5A. Web (trình duyệt) vẫn dùng publicnode vì không cần receipts.

## 5. Phát hiện phụ (không phải nguyên nhân gốc)
1. **Khóa chuỗi vs deploy.** Trước P7-6a, `init` lúc deploy cần khóa chuỗi; worker cũ đang bắt kịp giữ khóa nên deploy thất bại với `chain lock`.
2. **Worker nghỉ 0 ms khi chưa bắt kịp** (nhật ký của Owner): pass kế tiếp chạy ngay mà không chờ. Với một lỗi kéo dài, điều đó nghĩa là không có khoảng nghỉ giữa các lần thử; chưa đo xem nó tạo bao nhiêu lời gọi.
3. **Log lỗi thiếu chi tiết** (mục 1).
4. **`crossCheck` tuần tự chậm.** Receipts lấy nối tiếp từng block: 100 block mất 25,0 s trong phép đo chỉ-đọc của `P76A-REPORT.md` (RPC công khai đang cấu hình lúc đó; nay 5,2 s).
5. `/v1/sync` lag 0 giả khi `DEGRADED` (mục 1): lúc viết nhật ký này **chưa sửa** (cần đổi `src/api/*`, ngoài phạm vi P7-6a; phân tích ở `P76A-REPORT.md` §7(ii)). *Cập nhật P7-F5a (16/12/2026): **đã sửa** ở P7-6c-15, commit `9f5aaad` (LIM-16, TM-NEW-02): khi `DEGRADED`, `STALE` hoặc chưa thấy head, `/v1/sync` trả `lagBlocks: null` kèm `lagUnknownReason`, không bao giờ trả 0 (`services/indexer/src/api/meta.ts`). Test: `LIM-16 the incident: DEGRADED with observed_head frozen at the checkpoint is NOT lag 0: lag null, reason worker_degraded` (`services/indexer/test/unit/api-sync-lag.test.ts`) và `apps/web/test/sync-lag-unknown.test.ts`; cả hai xanh trên CI ngày 15/12/2026.*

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
- **Con số trấn an sai còn tệ hơn không có số** (lag 0 khi `DEGRADED`): lúc viết chưa sửa, đã ghi ở mục 5 và `RUNBOOK` mục 13. *Cập nhật P7-F5a: đã sửa ở `9f5aaad` (LIM-16), xem mục 5.*

## 8. Còn mở (P7-6c, quyết định của Owner)
RPC dự phòng/failover có ghim một node cho cả pass; sửa `/v1/sync` không báo lag 0 khi `DEGRADED`; số đo cold start nhiều mẫu hơn; thời gian bắt kịp sau kỳ ngủ dài vẫn là ước tính (~40 phút cho ~2,6 ngày, suy từ ~8 block/s), chưa quan sát.

*Cập nhật P7-F5a (16/12/2026), trạng thái từng ý:*
- *Sửa `/v1/sync` lag 0 khi `DEGRADED`: **ĐÃ ĐÓNG** ở `9f5aaad` (LIM-16), xem mục 5.*
- *RPC dự phòng/failover: **CHẤP NHẬN**, không làm (TM-NEW-03, `THREAT-MODEL.md` mục 6).* *Cập nhật P7-E1 (24/12/2026): rủi ro này đã xảy ra ngày 23/12/2026, nên RPC dự phòng **đã làm**, ghim một node cho cả pass đúng như ý trên; xem `INCIDENT-2026-12-23-rpc-rate-limit.md`.*
- *Thêm mẫu cold start và quan sát thời gian bắt kịp sau kỳ ngủ dài: **CHẤP NHẬN**, không làm (`THREAT-MODEL.md` mục 6, dòng INCIDENT §8).*
