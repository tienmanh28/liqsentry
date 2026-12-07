Nguồn: đo bởi Owner, ghi trong phiên review; từ máy của Owner trừ khi ghi Render.

# Số đo gốc của sự cố worker hosted 06–07/12/2026
Nguồn: đo bởi Owner (Lê Tiến Mạnh), ghi trong phiên review; giờ Việt Nam. Từ máy của Owner (Việt Nam) trừ khi ghi "Render". Không có bí mật. Đây là số đo thủ công, một lần, mẫu nhỏ; không phải benchmark.

## A. eth_getLogs theo độ rộng khoảng block (publicnode, từ máy Owner, 06/12)
- 1.000 block: khoảng 1 giây
- 5.000 block: khoảng 8 giây
- 10.000 block: khoảng 17 giây
- 18.000 block: hơn 60 giây (quá thời gian chờ)

## B. eth_getBlockReceipts (publicnode, từ máy Owner, 06/12), block 12264554 đến 12264563
| block | bytes | giây |
|---|---|---|
| 12264554 | 125021 | 0,56 |
| 12264555 | 528942 | 0,59 |
| 12264556 | 389804 | 0,60 |
| 12264557 | 369296 | 0,47 |
| 12264558 | 307554 | 0,57 |
| 12264559 | 289626 | 0,31 |
| 12264560 | 361684 | 0,53 |
| 12264561 | 411332 | 0,48 |
| 12264562 | 351881 | 0,50 |
| 12264563 | 512173 | 0,82 |
Gọi bằng block hash cho cùng 10 block: cả 10 đều trả mảng receipts đầy đủ.

## C. Các RPC công khai Sepolia, eth_getBlockReceipts theo block hash (curl từ máy Owner, 23:58 ngày 06/12)
- ethereum-sepolia-rpc.publicnode.com: có mảng receipts
- sepolia.gateway.tenderly.co: có mảng receipts
- sepolia.drpc.org: lỗi "chain is not available on free plan"
- 1rpc.io/sepolia: lỗi "Method eth_getBlockReceipts n..." (không hỗ trợ method; thông báo bị cắt trong log của Owner)
- rpc.sepolia.org: HTTP 404

## D. Quan sát trên Render (worker hosted)
- LIQSENTRY_MAX_LOG_RANGE=1000: 17 mẫu từ 23:31:24 đến 23:36:52 ngày 06/12; indexed 12264553 không đổi; status DEGRADED, lastErrorClass rpc_error.
- LIQSENTRY_MAX_RANGE=100: 15 mẫu từ 23:44:57 đến 23:49:45; indexed không đổi; rpc_error.
- LIQSENTRY_MAX_RANGE=10: log worker lúc 23:56:37 ghi errorClass "receipts_missing", pass i:1 ngay sau khi khởi động.
- Đổi LIQSENTRY_RPC_URL sang sepolia.gateway.tenderly.co (deploy lúc 00:00 ngày 07/12): 00:05:54 CATCHING_UP indexed 12265203 lag 18280; 00:10:40 indexed 12266283 lag 17200; lastErrorClass None; khoảng 3,8 block/giây (MAX_RANGE=10).
- Deploy lúc 00:22 và 00:30 ngày 07/12: init_retry lần 1 và 2 rồi thoát status 1, lỗi "a worker pass holds the chain lock".
- Deploy e8d3813 lúc 14:47 ngày 07/12: 59,6 giây, Live; worker mới báo status LOCK_HELD vài pass đầu rồi nhận khóa.
- 07/12 từ 18:58:44 đến 19:00:26 (MAX_RANGE=100): indexed 12287714 → 12288538 (824 block) trong khoảng 102 giây, rồi READY lag 0.
- Cold start (smoke-hosted, dòng wake-up): 28,6 giây (19:40 ngày 07/12, sau khoảng 20 phút không có traffic); 39,7 giây (06/12, sau khoảng 2 ngày ngủ).
