# INCIDENT 23–24/12/2026 — RPC giới hạn máy chủ hosted, trang Lịch sử ngừng rồi API không lên

Nhật ký sự cố, viết sau khi tìm ra nguyên nhân. Self-review của model, không phải review độc lập. Giờ trong bài là giờ Việt Nam (UTC+7).
Nguồn: output script chụp ảnh README chạy trên máy Owner (hỏi web mỗi 5 giây), log Render do Owner chụp màn hình, lệnh kiểm RPC chạy từ máy Owner, và test cục bộ. Bản đang chạy trên Render lúc đó là `e8d3813`.

## 1. Diễn biến
| Giờ | Quan sát | Nguồn |
|---|---|---|
| 22:41 ngày 23/12 | Dịch vụ vừa thức sau kỳ ngủ dài: `CATCHING_UP`, chậm 40028 khối | script |
| 22:41–23:26 | Đọc bù đều tới chậm 17128 khối: 22 900 khối trong 45 phút, khoảng 8,5 khối/giây (một lần đo) | script |
| 23:27:07 | Web hiện `degraded` | script |
| 23:28:07 | Web hiện `stale` và giữ nguyên tới khi script dừng khoảng 03:28 | script |
| 04:31–04:46 ngày 24/12 | Dịch vụ thức lại nhưng không lên: `init` lỗi `RpcError`, `kind: rate_limited`, ba lần rồi `init_failed`; Render khởi động lại; lặp lại. Người gọi API chờ 150 giây không nhận được byte nào | log Render, `curl` |
| 04:50 | Từ máy Owner, cùng RPC Tenderly trả lời bình thường, đủ 147/147 receipts của block 12380000 | lệnh kiểm |

## 2. Nguyên nhân
RPC duy nhất của worker (`https://sepolia.gateway.tenderly.co`, công khai, không khóa) giới hạn địa chỉ của Render. Đã chứng minh cho lúc 04:31–04:46 (log ghi `rate_limited`). Cho lúc 23:27 thì **suy ra**, chưa có dòng log: cùng RPC, đang đọc bù liên tục, và hành vi khớp với thử nghiệm ở mục 3. Không biết ngưỡng hay thời gian giới hạn của Tenderly.

Đây đúng là rủi ro TM-NEW-03 (một nhà cung cấp, không failover), được chấp nhận ngày 16/12/2026.

## 3. Ba lỗi của chính ta làm sự cố nặng hơn
1. **RPC hỏng thì mất luôn API.** `init` cần RPC, chạy trước khi mở cổng, và lỗi ba lần là thoát. Dữ liệu cũ vẫn nằm nguyên trong database mà không ai đọc được.
2. **Worker gặp lỗi mà không ghi lại.** Lời gọi đầu tiên của mỗi pass là `verifyChain`; hỏng ở đó thì `runOnce` trả `DEGRADED` nhưng chưa biết namespace nên không ghi `sync_state`. API chỉ còn thấy nhịp tim cũ và báo `STALE`, tức là "worker im lặng", trong khi worker vẫn đang thử lại. Tái hiện cục bộ với HTTP 429, 503 và 403.
3. **Web làm dữ liệu cũ trông như mới.** Mỗi lần hỏi `/v1/sync` thất bại vẫn đặt lại tuổi của câu trả lời cũ. Nếu API chết lúc đang "đã đồng bộ" thì chữ đó giữ mãi. Vì lỗi này, chữ `stale` sau 23:28 không chứng minh được API còn sống.

## 4. Đã sửa (P7-E1)
- **RPC dự phòng, mỗi pass một node.** Danh sách công khai không khóa ở `services/indexer/src/bin/rpc-urls.ts`: Tenderly, `sepolia.drpc.org`, publicnode; đổi bằng `LIQSENTRY_RPC_FALLBACK_URLS`. Pass hỏng vì node thì pass **sau** đọc từ node kế tiếp (`src/ingest/rpc-pool.ts`). Không pass nào trộn câu trả lời của hai node, và node mới phải qua đúng các kiểm cũ: `verifyChain`, chuỗi `parentHash`, log đối chiếu receipts và bloom. Không nới kiểm tra toàn vẹn nào.
- **API mở cả khi không RPC nào trả lời.** `init` thoát mã 4, launcher ghi `init_skipped` rồi chạy tiếp. Sai chain, sai hash hay database không vào được vẫn dừng như cũ.
- **Worker ghi `DEGRADED` kèm lý do** khi hỏng ngay lời gọi đầu; không bao giờ ghi đè `RESYNC_REQUIRED`.
- **Web** chỉ tính lại tuổi khi có câu trả lời mới.

Test mới: `services/indexer/test/unit/rpc-fallback.test.ts`, `services/indexer/test/anvil/rpc-fallback.anvil.ts`, `services/indexer/test/anvil/hosted-rpc-down.anvil.ts` (diễn lại đêm 24/12: mọi RPC trả 429 lúc khởi động), `apps/web/e2e/api-silent.spec.ts`. Trên mã cũ, 7 trên 8 test Anvil và test web đỏ; test còn lại canh `RESYNC_REQUIRED` và đỏ khi cố ý bỏ điều kiện đó.

## 5. Chạy thật sau khi sửa (24/12/2026, bản `f8231f5`)
Nguồn: log Render và output script do Owner gửi. Một lần chạy, không phải benchmark.
- 13:47 deploy (56 giây). 13:48:29 pass đầu vẫn `rpc_rate_limited`, HTTP 429: Tenderly còn giới hạn Render sau hơn 14 giờ. Cùng giây đó `rpc_switch` từ 0 sang 1. API đã mở từ 13:48:13.
- 13:55:13 chậm 18149 khối; 14:38 đã đồng bộ: khoảng 18 300 khối trong khoảng 43 phút.
- Trong lúc đó web hiện `degraded` năm lần, mỗi lần 40 giây đến 2 phút rồi tự chạy tiếp. Đêm trước một lần như vậy là dừng hẳn.
- Phát hiện thêm: khi lần đọc bù kết thúc, trang ghi "chậm 0 khối" ở khối 12401544 trong khi chain đã ở 12401593. Worker chỉ hỏi đỉnh chain một lần lúc bắt đầu lượt chạy, nên lượt dài so với con số cũ. Sửa ở P7-E2: hỏi lại trước mỗi lần ghi (`services/indexer/src/ingest/worker.ts`, hàm `headNow`; test `services/indexer/test/anvil/live-head.anvil.ts`).

## 6. Còn mở
- Chưa có log cho biết `sepolia.drpc.org` và publicnode mỗi bên phục vụ được bao nhiêu từ Render (publicnode từng thiếu receipts, sự cố 06/12). Nếu cả ba cùng hỏng, dữ liệu cũ đi và trang nói rõ như vậy.
- Thêm node là thêm bên phải tin (AS-4): một node nói dối nhất quán vẫn không bị phát hiện.
- Đọc bù sau kỳ ngủ dài vẫn tốn nhiều lời gọi; chưa giảm số lời gọi mỗi khối.
- Quét logs của bảng LP trên web vẫn chỉ có một RPC.
