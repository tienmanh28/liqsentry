# Đo oracle Chainlink ETH/USD: Sepolia (tham chiếu mainnet), 12/2026 (P7-3a, S2)

Tài liệu số liệu, KHÔNG phải đặc tả; nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`. Đây là self-review/đo của cùng họ mô hình
(không phải review độc lập). Trạng thái đề xuất: PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Cách đo

- Ngày đo: 2026-12-02. Chỉ đọc (`eth_call`, `eth_getBlockByNumber`, `eth_chainId`, `eth_getCode`) tới RPC công khai; không ký, không gửi giao dịch.
  URL RPC không được ghi vào tài liệu, log hay file kết quả.
- Feed: proxy Chainlink ETH/USD trên Sepolia và (tham chiếu) trên Ethereum mainnet. Địa chỉ, nguồn và kiểm tra on-chain nằm ở
  `docs/deploy/sepolia-sources.md` (mục 1 và 2b); tài liệu này cố ý không lặp lại địa chỉ.
- Công cụ: `services/indexer/scripts/measure-oracle.ts` (I/O: `latestRoundData` rồi `getRoundData` lùi dần trong cùng phase) và
  `services/indexer/scripts/oracle-stats.ts` (tính toán thuần, có unit test dữ liệu giả `services/indexer/test/unit/oracle-stats.test.ts`).
  Dùng `viem` sẵn có, không thêm dependency.
- Mẫu: N = 2000 round gần nhất trong phase hiện tại (round mới nhất + 1999 round trước), 1999 khoảng cách và 1999 độ nhảy.
  Percentile theo nearest-rank (không nội suy). "Vượt ngưỡng" luôn là nghiêm ngặt (`>`). Một độ nhảy là
  |giá_i − giá_(i−1)| / giá_(i−1) tính bằng bps.
- Lệnh (thay `<proxy>` bằng địa chỉ trong `docs/deploy/sepolia-sources.md`, URL lấy từ biến môi trường):
  `node scripts/measure-oracle.ts --network sepolia --feed <proxy> --heartbeat 3600 --rounds 2000` (chạy trong `services/indexer`;
  `--network mainnet` cho feed tham chiếu).
- Cột "tỷ lệ THỜI GIAN feed già hơn ngưỡng" = tổng phần vượt ngưỡng của các khoảng cách chia tổng thời gian quan sát: đó là phần
  thời gian mà một `maxAge` bằng ngưỡng sẽ làm swap bị chặn (fail-closed).

## 2. Kết quả: Sepolia ETH/USD (feed sẽ dùng ở P7-3b)

Feed: ETH / USD (version 4); chain id 11155111; heartbeat công bố 3600 s.
Đọc lúc block 12256515 (timestamp 1796211912); round mới nhất cách block đó 2532 s.

Rounds lấy được: **2000** / 2000 yêu cầu (phase 1, decimals 8); 1999 khoảng cách, 1999 độ nhảy hợp lệ (0 cặp bị bỏ vì answer <= 0).
Khoảng thời gian phủ: 2026-09-16T23:09:00Z → 2026-12-02T11:03:00Z (UTC).

**Khoảng cách giữa hai lần cập nhật** (giây; heartbeat công bố = 3600 s)

| median | p95 | max | khoảng cách âm |
|---:|---:|---:|---:|
| 3624 | 3672 | 3708 | 0 |

| ngưỡng | tỷ lệ khoảng cách vượt ngưỡng | tỷ lệ THỜI GIAN feed già hơn ngưỡng |
|---|---:|---:|
| 1 × heartbeat (3600 s) | 82.79 % | 0.84 % |
| 2 × heartbeat (7200 s) | 0.00 % | 0.00 % |

**Độ nhảy giữa hai round liên tiếp** (bps; 1 bps = 0,01 %)

| p50 | p95 | p99 | max | tỷ lệ > 50 bps (biên tier fee 10 → 30 bps) |
|---:|---:|---:|---:|---:|
| 26.67 | 114.61 | 141.48 | 254.44 | 29.56 % |

| M (bps) | số round có \|Δ\| > M | tỷ lệ |
|---:|---:|---:|
| 50 | 591 | 29.56 % |
| 100 | 335 | 16.76 % |
| 150 | 8 | 0.40 % |
| 200 | 1 | 0.05 % |
| 300 | 0 | 0.00 % |
| 500 | 0 | 0.00 % |

**Dịch chuyển giá tuyệt đối trong cửa sổ 24 giờ** (bps; so mỗi round với round gần nhất cũ hơn ≥ 24 h; đây là mức một pool KHÔNG được kéo giá sẽ lệch dần so với oracle)

| số mẫu | p50 | p95 | max | tỷ lệ > 200 bps |
|---:|---:|---:|---:|---:|
| 1973 | 152.93 | 631.11 | 1170.64 | 39.33 % |

**10 round mới nhất** (mới → cũ)

| round (trong phase) | updatedAt (UTC) | answer (USD) | gap tới round trước (s) | Δ (bps) |
|---:|---|---:|---:|---:|
| 38105 | 2026-12-02T11:03:00Z | 1665.8509 | 3636 | 8.42 |
| 38104 | 2026-12-02T10:02:24Z | 1664.4500 | 3612 | 68.54 |
| 38103 | 2026-12-02T09:02:12Z | 1675.9361 | 3636 | 46.76 |
| 38102 | 2026-12-02T08:01:36Z | 1683.8100 | 2172 | 120.75 |
| 38101 | 2026-12-02T07:25:24Z | 1663.7200 | 3624 | 20.02 |
| 38100 | 2026-12-02T06:25:00Z | 1667.0570 | 3636 | 23.37 |
| 38099 | 2026-12-02T05:24:24Z | 1670.9628 | 3624 | 19.03 |
| 38098 | 2026-12-02T04:24:00Z | 1674.1493 | 2616 | 100.27 |
| 38097 | 2026-12-02T03:40:24Z | 1657.5300 | 3612 | 23.20 |
| 38096 | 2026-12-02T02:40:12Z | 1661.3850 | 3648 | 6.29 |

**10 round cũ nhất trong mẫu** (cũ → mới; gap/Δ của dòng đầu để trống vì round trước nằm ngoài mẫu)

| round (trong phase) | updatedAt (UTC) | answer (USD) | gap tới round trước (s) | Δ (bps) |
|---:|---|---:|---:|---:|
| 36106 | 2026-09-16T23:09:00Z | 2393.1700 | - | - |
| 36107 | 2026-09-16T23:42:00Z | 2419.3039 | 1980 | 109.20 |
| 36108 | 2026-09-17T00:42:36Z | 2422.1913 | 3636 | 11.93 |
| 36109 | 2026-09-17T01:43:00Z | 2431.1100 | 3624 | 36.82 |
| 36110 | 2026-09-17T02:43:36Z | 2430.5178 | 3636 | 2.44 |
| 36111 | 2026-09-17T03:44:00Z | 2434.7033 | 3624 | 17.22 |
| 36112 | 2026-09-17T04:44:36Z | 2433.4850 | 3636 | 5.00 |
| 36113 | 2026-09-17T05:45:00Z | 2436.7371 | 3624 | 13.36 |
| 36114 | 2026-09-17T06:46:36Z | 2442.9589 | 3696 | 25.53 |
| 36115 | 2026-09-17T07:47:00Z | 2445.6992 | 3624 | 11.22 |

## 3. Kết quả: Ethereum mainnet ETH/USD (chỉ tham chiếu, KHÔNG dùng để deploy)

Feed: ETH / USD (version 6); chain id 1; heartbeat công bố 3600 s.
Đọc lúc block 26542224 (timestamp 1796211959); round mới nhất cách block đó 1284 s.

Rounds lấy được: **2000** / 2000 yêu cầu (phase 7, decimals 8); 1999 khoảng cách, 1999 độ nhảy hợp lệ (0 cặp bị bỏ vì answer <= 0).
Khoảng thời gian phủ: 2026-10-15T12:41:11Z → 2026-12-02T11:24:35Z (UTC).

**Khoảng cách giữa hai lần cập nhật** (giây; heartbeat công bố = 3600 s)

| median | p95 | max | khoảng cách âm |
|---:|---:|---:|---:|
| 2040 | 3636 | 3696 | 0 |

| ngưỡng | tỷ lệ khoảng cách vượt ngưỡng | tỷ lệ THỜI GIAN feed già hơn ngưỡng |
|---|---:|---:|
| 1 × heartbeat (3600 s) | 33.77 % | 0.43 % |
| 2 × heartbeat (7200 s) | 0.00 % | 0.00 % |

**Độ nhảy giữa hai round liên tiếp** (bps; 1 bps = 0,01 %)

| p50 | p95 | p99 | max | tỷ lệ > 50 bps (biên tier fee 10 → 30 bps) |
|---:|---:|---:|---:|---:|
| 51.58 | 73.58 | 100.98 | 331.87 | 64.28 % |

| M (bps) | số round có \|Δ\| > M | tỷ lệ |
|---:|---:|---:|
| 50 | 1285 | 64.28 % |
| 100 | 20 | 1.00 % |
| 150 | 2 | 0.10 % |
| 200 | 1 | 0.05 % |
| 300 | 1 | 0.05 % |
| 500 | 0 | 0.00 % |

**Dịch chuyển giá tuyệt đối trong cửa sổ 24 giờ** (bps; so mỗi round với round gần nhất cũ hơn ≥ 24 h; đây là mức một pool KHÔNG được kéo giá sẽ lệch dần so với oracle)

| số mẫu | p50 | p95 | max | tỷ lệ > 200 bps |
|---:|---:|---:|---:|---:|
| 1956 | 191.27 | 806.98 | 1119.24 | 48.88 % |

**10 round mới nhất** (mới → cũ)

| round (trong phase) | updatedAt (UTC) | answer (USD) | gap tới round trước (s) | Δ (bps) |
|---:|---|---:|---:|---:|
| 36658 | 2026-12-02T11:24:35Z | 1673.4277 | 2376 | 55.40 |
| 36657 | 2026-12-02T10:44:59Z | 1664.2085 | 3612 | 4.32 |
| 36656 | 2026-12-02T09:44:47Z | 1664.9270 | 3120 | 63.22 |
| 36655 | 2026-12-02T08:52:47Z | 1675.5200 | 2484 | 59.36 |
| 36654 | 2026-12-02T08:11:23Z | 1685.5254 | 492 | 50.42 |
| 36653 | 2026-12-02T08:03:11Z | 1694.0669 | 48 | 55.34 |
| 36652 | 2026-12-02T08:02:23Z | 1684.7440 | 948 | 69.30 |
| 36651 | 2026-12-02T07:46:35Z | 1673.1491 | 1380 | 56.52 |
| 36650 | 2026-12-02T07:23:35Z | 1663.7454 | 3612 | 27.36 |
| 36649 | 2026-12-02T06:23:23Z | 1668.3100 | 3636 | 19.96 |

**10 round cũ nhất trong mẫu** (cũ → mới; gap/Δ của dòng đầu để trống vì round trước nằm ngoài mẫu)

| round (trong phase) | updatedAt (UTC) | answer (USD) | gap tới round trước (s) | Δ (bps) |
|---:|---|---:|---:|---:|
| 34659 | 2026-10-15T12:41:11Z | 2362.2605 | - | - |
| 34660 | 2026-10-15T12:51:11Z | 2349.8343 | 600 | 52.60 |
| 34661 | 2026-10-15T13:31:11Z | 2337.7667 | 2400 | 51.35 |
| 34662 | 2026-10-15T13:41:11Z | 2349.8822 | 600 | 51.82 |
| 34663 | 2026-10-15T13:51:11Z | 2335.0620 | 600 | 63.07 |
| 34664 | 2026-10-15T13:55:35Z | 2322.1638 | 264 | 55.24 |
| 34665 | 2026-10-15T13:56:11Z | 2334.2100 | 36 | 51.87 |
| 34666 | 2026-10-15T14:04:23Z | 2346.2643 | 492 | 51.64 |
| 34667 | 2026-10-15T14:06:35Z | 2358.3700 | 132 | 51.60 |
| 34668 | 2026-10-15T14:10:35Z | 2376.6200 | 240 | 77.38 |

## 4. Khuyến nghị có điều kiện cho Owner (chưa phải quyết định)

**maxAge = 2 × heartbeat = 7200 s.**

- Sepolia: khoảng cách lớn nhất quan sát được 3708 s (1,03 × heartbeat); 0 trong 1999 khoảng cách vượt 7200 s, nên 7200 s còn dư
  khoảng 3500 s so với mức xấu nhất đã thấy. Mainnet tương tự (lớn nhất 3696 s, 0 khoảng cách vượt 2 × heartbeat).
- KHÔNG nên dùng maxAge = 1 × heartbeat (3600 s): 82,79 % khoảng cách trên Sepolia dài hơn 3600 s vì độ trễ cập nhật điển hình
  vài chục giây (median 3624 s), nên feed vẫn bình thường nhưng "già hơn 3600 s" trong khoảng 0,84 % thời gian quan sát
  (mainnet: 0,43 %). Hook sẽ chặn swap vô cớ mỗi giờ một lúc ngắn.
- Điều kiện: số trên chỉ đúng với mẫu này (Sepolia 16/09 → 02/12/2026, mainnet 15/10 → 02/12/2026) và heartbeat công bố 3600 s
  (heartbeat/deviation chưa xác nhận qua trang `data.chain.link`, xem `docs/deploy/sepolia-sources.md`). Feed testnet có thể ngừng
  cập nhật ngoài cửa sổ này; đó là TH-018, hook vẫn fail-closed. maxAge của adapter là TRẦN (hiệu lực = min(maxAge hook, maxAge
  adapter)); ở P7-3b hai giá trị phải đặt BẰNG NHAU (= 7200 nếu Owner đồng ý).
- Đánh đổi: maxAge dài hơn nghĩa là oracle có thể cũ tới 2 giờ khi hook so độ lệch; đổi lại ít chặn nhầm. Đó là quyết định của Owner.

**M = 200 bps (giữ mặc định, chờ Owner xem số).** *Cập nhật P7-F5a (16/12/2026): **ĐÃ CHỐT**, Owner giữ M = 200 bps (18/11/2026, dòng TH-024 của `THREAT-MODEL.md` mục 6); hook Sepolia deploy với M = 200 (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`). Câu "chờ Owner" ở dưới là trạng thái lúc đo. TH-024 thì vẫn mở.*

- Độ nhảy giữa hai round liên tiếp: Sepolia p99 = 141,48 bps, max 254,44 bps, 1/1999 round (0,05 %) vượt 200; mainnet p99 =
  100,98 bps, max 331,87 bps, 1/1999 (0,05 %) vượt 200. Nên M = 200 nằm trên p99 độ nhảy oracle của cả hai feed: một thị trường
  chạy bình thường hiếm khi tự làm độ lệch vượt M chỉ vì oracle cập nhật. M = 150 sẽ vượt ở 0,40 % round Sepolia; M = 100 ở 16,76 %.
- Biên tier fee 50 bps: 29,56 % độ nhảy Sepolia (64,28 % mainnet) vượt 50 bps, nghĩa là nếu pool bám oracle với độ trễ một round,
  tier 30 bps sẽ xuất hiện thường xuyên. Đây là dữ liệu cho phần hiệu chỉnh fee/tier của ADR-0003 (phần P7, vẫn PROPOSED), không phải kết luận.
- Phép đo này CHỈ đo độ nhảy của oracle. Nó KHÔNG đo kinh tế của sandwich hay của việc đẩy tier (TH-024 vẫn OPEN); M = 200 vẫn là
  mặc định chờ Owner.

**Cần script kéo giá ở P7-3b.** Sepolia không có arbitrageur: giá pool đứng yên khi ETH di chuyển. Dịch chuyển giá tuyệt đối trong
24 giờ trên Sepolia có median 152,93 bps, p95 631,11 bps, max 1170,64 bps, và 39,33 % cửa sổ 24 giờ vượt 200 bps. Một pool không
được kéo giá sẽ sớm lệch quá M so với oracle; swap worsening bị chặn đúng thiết kế, nhưng bản demo trông như "hỏng" nếu không có
bước đưa pool về gần oracle (script kéo giá, RUNBOOK R2-L3).

## 5. Giới hạn

- Feed testnet khác feed mainnet (nguồn cập nhật, độ thưa, thời gian ngừng); số mainnet chỉ để tham chiếu.
- Mẫu hữu hạn: 2000 round, cùng một phase; không bao gồm sự cố/ngừng feed ngoài cửa sổ này. "0 khoảng cách > 2 × heartbeat" nghĩa là
  không có trong mẫu, không phải bảo đảm.
- Phép đo là khoảng cách `updatedAt` và độ nhảy `answer` trên chuỗi; không đo độ lệch giữa giá pool và oracle, không đo chi phí hay lợi nhuận
  của tấn công, không đo MEV.
- 1 MockUSDC = 1 USD chỉ là giả định fixture (TH-020); feed ETH/USD không chứng minh điều đó.
- Dữ liệu thô (2000 dòng mỗi feed, JSON) nằm ngoài repo ở `~/liqsentry-clean-checks/p7/p7-3a/` (`s7-sepolia.json`, `s7-mainnet.json`); tài liệu này
  chỉ giữ 10 dòng mới nhất và 10 dòng cũ nhất mỗi feed.
