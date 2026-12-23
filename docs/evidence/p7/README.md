# docs/evidence/p7 — bằng chứng đã làm sạch của P7

Mỗi file `*-2026-12-0N.txt` tự mô tả ở dòng đầu (P7-3, P7-4). Hai file dưới đây thêm ở P7-6b và cùng một loại: **log chạy trên hosting thật, chỉ GET**.
Chúng là ảnh chụp tại thời điểm ghi, KHÔNG phải trạng thái hiện tại: các số `indexed`/`head`/`lag` bên trong chỉ đúng vào giờ chạy.

| File | Là gì | Chạy lúc (giờ máy của Owner, 07/12/2026) | Commit đang chạy trên Render |
|---|---|---|---|
| `smoke-hosted-full-2.log` | Smoke đầy đủ có web: 29 PASS, 0 FAIL, 0 WARN (CORS, CSP, header, SPA fallback, route dữ liệu, `/v1/sync` READY lag 0 tại block 12288625) | 07/12/2026 (tệp được ghi lúc 19:17) | `e8d3813` (merge PR #15, sau P7-6a) |
| `cold-start-p76.log` | 3 lần chạy liên tiếp, đo giờ bằng `time`: lần 1 (19:40) là một **khởi động nguội**: API trả lời đầu tiên sau 28,6 s, `STALE` (nhịp tim 472 s) rồi hai phút sau `READY` lag 0; lần 2 (19:42) và 3 (19:44) là dịch vụ đã thức (0,5 s, 0,4 s), **không phải** khởi động nguội | 07/12/2026 19:40, 19:42, 19:44 | `e8d3813` |

- **Lệnh:** `node scripts/smoke-hosted.ts --api https://liqsentry-api.onrender.com --web https://liqsentry.pages.dev` (cwd `services/indexer`, mục 8 của `docs/deploy/RUNBOOK-P7-5-HOSTING.md`). Với `cold-start-p76.log`, định dạng log (`summary:`, `real/user/sys`) cho thấy lệnh trên được bọc trong `time` và chạy 3 lần; dòng lệnh chính xác không được ghi trong chính log.
- **GET-only**: script không gửi POST, không ký, không broadcast, không cần khóa hay URL bí mật.
- **Không có bí mật**: chỉ có ba URL công khai (`liqsentry-api.onrender.com`, `liqsentry.pages.dev`, `ethereum-sepolia-rpc.publicnode.com`, tên RPC mà trình duyệt dùng), số block, mã deployment ngắn (`d-` + 8 hex). Đã quét: không chuỗi hex dài ≥ 40, không `postgres`, không `user:pass@`, không từ khóa key/secret/token/password.
- **Cỡ mẫu:** khởi động nguội chỉ có MỘT mẫu trong `cold-start-p76.log` (cộng một mẫu 39,7 s ngày 06/12/2026, ghi ở mục D của `incident-2026-12-06-measurements.md`). Không dùng để hứa một thời gian thức.
- `incident-2026-12-06-measurements.md` khác loại với hai log trên: số đo thủ công của Owner về sự cố 06–07/12/2026, chép từ phiên review, không phải log chạy lại được. Phần lớn đo từ máy của Owner (Việt Nam); chỉ mục D là quan sát trên Render. Mẫu nhỏ, không phải benchmark.
- Hai log này đo bản deploy `e8d3813`; chúng không nói gì về bản sau đó và không phải bằng chứng "an toàn" hay review độc lập.
- `swap-blocked-2026-12-12-block-12322853.png` khác loại với các file trên: ảnh chụp web hosted ngày 12/12/2026, hook trả lời `WorseningSwapBlocked` tại block 12322853 (lệch 333 bps). Đây là kết quả một `eth_call`, không phải giao dịch đã mined. Trước P7-D8 file này là `docs/images/04-swap-blocked-expert.png`; README tính lại 333 bps từ hai tham số trong ảnh.
