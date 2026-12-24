# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Số phiên bản theo [Semantic Versioning](https://semver.org/), áp dụng cho cả repo:

- **PATCH** (1.0.x): sửa lỗi, tài liệu, giao diện, cập nhật thư viện; không thêm tính năng.
- **MINOR** (1.x.0): thêm tính năng, cái cũ vẫn chạy như trước.
- **MAJOR** (x.0.0): triển khai lại contract (địa chỉ mới), hoặc đổi API hay SDK làm mã đang dùng phải sửa.

Thay đổi mới ghi vào `Unreleased`; khi phát hành thì chuyển xuống dưới số phiên bản. Một phiên bản đã phát hành thì không sửa nội dung nữa: có lỗi thì ra phiên bản mới.
Đây là nhật ký thay đổi, không phải đặc tả (nguồn sự thật: `LIQSENTRY_MASTER_SPEC.md`) và không tuyên bố điều gì về mức độ đáng tin của hệ thống.

## [Unreleased]

Chưa có thay đổi.

## [1.0.0] - 2026-12-24

Bản phát hành đầu tiên: gồm mọi thay đổi bên dưới. Chỉ chạy trên Sepolia testnet với token thử. Phát hành không đổi trạng thái review ghi ở từng mục: mới self-review, chưa có review độc lập, `Not audited.`

### Phiên bản
#### Changed
- `apps/web`, `packages/sdk`, `services/indexer`: `version` 0.1.0 → 1.0.0, từ nay ba gói dùng chung một số phiên bản. Không đổi thư viện hay mã chạy.
- `README.md`, `README.vi.md`: link tới bản phát hành mới nhất. `docs/releases/v1.0.0.md`: ghi chú phát hành. `AGENTS.md`: cách ra phiên bản mới.

### P7-E2 — số khối chậm đo theo chain hiện tại, và ba ảnh README cuối (24/12/2026; self-review; chưa Owner PASS)
#### Fixed
- Worker hỏi lại đỉnh chain trước mỗi lần ghi (`services/indexer/src/ingest/worker.ts`, `headNow`). Trước đó đỉnh chỉ đọc một lần lúc bắt đầu lượt chạy, nên cuối một lần đọc bù dài trang ghi "đã đồng bộ, chậm 0 khối" trong khi chain đã đi trước 49 khối (thấy trên bản hosted ngày 24/12/2026). Test mới: `services/indexer/test/anvil/live-head.anvil.ts`.
#### Changed
- `docs/images/` 05, 06 và 08 chụp lại ngày 24/12/2026; đủ 11 ảnh theo giao diện mới. `README.md`, `README.vi.md`: số block theo ảnh mới, thêm thời gian đọc bù đo thật sau một kỳ ngủ dài.
- `docs/deploy/RUNBOOK-P7-5-HOSTING.md`, `docs/deploy/INCIDENT-2026-12-23-rpc-rate-limit.md`: ghi lần chạy thật đầu tiên của RPC dự phòng.

### P7-E1 — RPC dự phòng và API không chết theo RPC (24/12/2026; self-review; chưa Owner PASS)
Sự cố đêm 23/12: Tenderly giới hạn máy chủ Render, trang Lịch sử ngừng rồi API không lên. Diễn biến và bằng chứng: `docs/deploy/INCIDENT-2026-12-23-rpc-rate-limit.md`. Thay đổi này mở lại rủi ro TM-NEW-03 đã chấp nhận ngày 16/12/2026.
#### Added
- Worker hosted có RPC dự phòng công khai (`services/indexer/src/bin/rpc-urls.ts`, đổi bằng `LIQSENTRY_RPC_FALLBACK_URLS`, tắt bằng `none`). Mỗi pass chỉ đọc một node; pass hỏng vì node thì pass sau sang node kế tiếp. Các kiểm tra toàn vẹn giữ nguyên. Log có thêm `rpc_switch`, `rpcNode`, `rpcNodes` (số thứ tự, không in URL).
#### Fixed
- Bản hosted vẫn mở API khi không RPC nào trả lời lúc khởi động (`init` thoát mã 4, log `init_skipped`), thay vì thoát và để người xem chờ mãi.
- Worker ghi `DEGRADED` kèm lý do khi RPC hỏng ngay lời gọi đầu của pass; trước đó không ghi gì nên API chỉ báo `STALE`. Không ghi đè `RESYNC_REQUIRED`.
- Web: trang Lịch sử không còn giữ "đã đồng bộ" khi API ngừng trả lời; sau một phút hiện "có thể đã cũ".
- Test mới: `rpc-fallback.test.ts`, `rpc-fallback.anvil.ts`, `hosted-rpc-down.anvil.ts` (indexer), `api-silent.spec.ts` (web).

### P7-D8 — ảnh README theo giao diện mới (24/12/2026; self-review; chưa Owner PASS)
#### Changed
- `docs/images/`: chụp lại 9 trên 11 ảnh từ https://liqsentry.pages.dev ngày 23/12/2026 (không ví, chỉ đọc), nén còn 256 màu. Bốn ảnh 01–04 chụp liền nhau ở hai block 12397140 và 12397141, độ lệch 224 bps, nên cảnh "được phép" và "bị chặn" cùng một giá.
- `README.md`, `README.vi.md`: số block, giá, độ lệch, câu chữ và mô tả menu theo ảnh mới; mục 3 giữ phép tính 333 bps ngày 12/12/2026 và thêm phép tính 224 bps cho ảnh 04 mới.
- Ảnh 04 cũ là bằng chứng được `THREAT-MODEL.md` (TM-NEW-11) và `docs/deploy/CHECKLIST-P7-4.md` dẫn, nên chuyển sang `docs/evidence/p7/swap-blocked-2026-12-12-block-12322853.png` thay vì ghi đè; hai tài liệu đó và `docs/evidence/p7/README.md` trỏ tới chỗ mới.
- Chưa làm: ảnh 05 và 06 (Lịch sử) còn màu cũ. Đêm 23/12 worker của bản hosted ngừng cập nhật lúc 23:27 (giờ Việt Nam) khi còn chậm khoảng 17.000 khối; nguyên nhân và cách sửa ở mục P7-E1.

### P7-D7 — hai lỗi ở trang Swap (23/12/2026; self-review; chưa Owner PASS)
#### Fixed
- Bấm "Lấy báo giá" có thể làm trắng cả trang. Trang hỏi số block mỗi 4 giây, còn báo giá đọc block mới nhất; khi một block ra giữa hai lần hỏi, báo giá mới hơn số block trang đang giữ, `quoteAge` của SDK ném `INVALID_INPUT` ngay lúc React vẽ màn hình và cả trang bị gỡ. Đo trên Anvil với block 12 giây: 5 trên 30 lần bấm trước khi sửa, 0 trên 30 sau khi sửa. Sửa ở web (`headForQuote`); luật của SDK và cách dựng giao dịch không đổi.
- Trên điện thoại, thông báo lỗi có chuỗi hex dài của swap bị chặn làm trang rộng hơn màn hình (dư 308 px ở bề rộng 390 px). `.err` nay ngắt được chuỗi dài.
- Test mới: `apps/web/test/quote-head.test.ts`, `apps/web/e2e/quote-new-block.spec.ts` (đỏ trước, xanh sau).

### P7-D6 — menu dạng ô trên điện thoại và máy tính bảng (23/12/2026; self-review; chưa Owner PASS)
#### Changed
- Web, màn hình từ 860 px trở xuống: menu thành lưới ô có nền, viền và bo góc; ô đang chọn tô `--color-nav-active` và viền màu nhấn. Máy tính bảng xếp một hàng; điện thoại (từ 600 px trở xuống) xếp ba ô trên, hai ô dưới, và nút Dễ hiểu/Chuyên sâu rộng hết hàng. Bỏ vạch thừa ở mép phải đầu trang.
- Mọi màn hình: nhãn tiếng Việt "Thanh khoản (Liquidity)" thành "Liquidity"; Lịch sử đứng trước Rủi ro & Hoạt động để hàng ba ô gồm các nhãn ngắn. Menu trên máy tính giữ nguyên kiểu.

### P7-SEC — Vite 8.3.4 → 8.3.8 (23/12/2026; self-review; chưa Owner PASS)
#### Security
- `apps/web`: nâng Vite lên 8.3.8 vì GHSA-p4f5-76q4-ffq7 (CVE-2026-140097, critical, vá từ 8.3.7): dev server mở ra mạng bằng `--host` hoặc `server.host` có thể bị chạy mã từ xa. Cấu hình của repo không rơi vào điều kiện đó (`apps/web/vite.config.ts` đặt `server` và `preview` ở `127.0.0.1`; bản hosted là file tĩnh). GitHub đếm thành hai cảnh báo, một cho `package.json` và một cho `package-lock.json`. Lockfile chỉ đổi mục `vite`; `npm audit` của `apps/web` về 0.
- `NOTICE`, `README.md`, `README.vi.md`: đổi số phiên bản. `LICENSE.md` của Vite 8.3.8 không còn liệt kê mã Apache-2.0 nên bỏ giấy phép đó khỏi dòng tương ứng ở `NOTICE`.

### P7-D5 — bảng màu xanh ngọc theo ảnh mẫu (23/12/2026; self-review; chưa Owner PASS)
#### Changed
- Web: chỉ đổi màu, theo ảnh mẫu Owner chọn; mã màu đo từ điểm ảnh của ảnh đó. `apps/web/src/styles/tokens.css`: nền `#001512`, thẻ `#012f22`, nút và ô nổi `#06392a`, viền `#064a36`, chữ `#ffffff`, chữ phụ `#a0c3ba`, màu nhấn và màu thành công `#1ff97f`, chữ trên nút chính `#000302`. Token mới: `--color-glow`, `--color-nav-active`, `--color-border-control`, `--color-sidebar-border`, `--glow-page`; bỏ `--shadow-nav-active`. Cảnh báo `#e5a33c` và thông tin `#8fb3d9` giữ nguyên; lỗi `#ef6a5e` → `#ff8577` để đạt AA trên `--color-surface-raised` mới.
- `apps/web/src/styles.css`: quầng sáng tĩnh ở đầu trang (một gradient CSS trong dải 260 px, không ảnh, không `filter`, không chuyển động); sidebar cùng nền với trang; mục nav đang chọn tô nền thay cho vạch trái; badge có nền mờ; viền nút phụ sáng hơn. Không đổi bố cục, HTML, chữ hiển thị, khoảng cách, bo góc hay cỡ chữ.
- `public/og.png` sinh lại, `public/favicon.svg` đổi màu, `apps/web/test/og-image.test.ts:59` đổi bốn mã màu theo bảng mới (cỡ chữ, bố cục, font giữ nguyên). `docs/design/TOKENS.md` cập nhật (88 token).
- Chưa làm: 11 ảnh trong `docs/images/` vẫn là giao diện bảng màu cũ.

### P7-FINAL — ghi nhận trạng thái dự án (17/12/2026; self-review; chưa Owner PASS)
#### Changed
- Master Spec (p7-202, vẫn 2.50-DRAFT): dòng `Trạng thái:` ở header lên P7, kèm lý do giữ DRAFT ((a) và (e) của §11.30 còn mở); PROJECT STATUS thêm checkpoint P7-FINAL: P0 đến P7 đã dựng, kiểm thử và triển khai lên Sepolia testnet; chưa mainnet, chưa dùng tiền thật; điều kiện (a) và (e) của §11.30 vẫn mở nên README giữ `Not audited.`. §11.34 thêm hai mục backlog, chưa sửa, không đổi code: CI-01 (`indexer.yml` kéo image postgres ẩn danh từ Docker Hub, không ghim registry, không retry) và CI-02 (thời lượng build lạnh trên CI chưa có con số so sánh được; số "14 đến 18 phút" giữ nguyên). AGENTS.md thêm mục trạng thái cho AI tiếp quản. §11.30 và THREAT-MODEL §9 không đổi.

### PR #34 — P7-FIX đã merge vào `main` (17/12/2026, `5481bc1`)
- Merge commit `5481bc1` gồm sáu commit p7-196..p7-201 ghi ở mục P7-FIX bên dưới. CI của PR #34: `ci.yml` xanh (run 49905742716, job `verify` 25m43s); `indexer.yml` trượt một lần vì Docker Hub từ chối kéo image postgres, chạy lại job thì xanh (2m49s; ghi ở Spec §11.34 mục 10, CI-01). Merge do Owner thực hiện. Phạm vi: xử lý 5 finding Low và ghi nhận Info của phiên rà soát self-review; §11.30 (a) và (e) vẫn mở.

### P7-FIX — xử lý phát hiện của phiên audit P7 (17/12/2026; self-review; chưa Owner PASS)
Phiên audit P7 (16/12/2026) là self-review của Claude Code, không thỏa điều kiện (a) hay (e) của §11.30. Phạm vi audit: clone sạch theo README và docs/RUNNING.md, các khẳng định của README, hệ thống đang chạy trên Sepolia và hosting, mutant mới, thí nghiệm tắt optimizer. Kết quả: 0 Critical, 0 High, 5 Low (AUD-01..05), 12 Info (AUD-06..17). README vẫn ghi `Not audited.`.
#### Fixed
- SDK (p7-197, AUD-03): `planPermit2Approvals` gia hạn allowance Permit2 còn hạn nhưng hết trước deadline giao dịch (biên `min(ttl, txDeadlineSeconds)`, mặc định 300 s = deadline của web); trước đây chỉ gia hạn khi đã hết hạn, nên swap có thể revert `AllowanceExpired` (mất gas, không mất token). `packages/sdk/test/swap-approvals.test.ts` làm mạnh lên theo lệnh Owner.
- Tài liệu (p7-196, AUD-01, 02, 05, 06, 07, 09, 17): bảy chỗ sai hoặc nói quá ở README.md, README.vi.md, docs/RUNNING.md.
- Test (p7-198, AUD-04): guard FB4-D1 `apps/web/test/sdk-high-risk-guard.test.ts` quét mọi đuôi script Vite build được (.ts .tsx .mts .cts .js .jsx .mjs .cjs) và đỏ với đuôi lạ; trước đây chỉ .ts/.tsx nên một file .mts lọt.
#### Changed
- THREAT-MODEL.md và Master Spec v2.50-DRAFT (p7-199): AUD-08 (bậc 60 bps không đạt được khi M = 200), TM-NEW-10 ghi kết quả thí nghiệm tắt optimizer (hook vẫn chưa được loại trừ), sáu finding Info vào backlog §11.34. Không đổi Solidity.
- Repo GitHub (AUD-13, metadata repo, không thuộc gate nào): đã xử lý theo Owner. Owner tự thao tác trực tiếp trên GitHub, ngoài repo, ngày 17/12/2026: description và website https://liqsentry.pages.dev; 10 topics (solidity, uniswap-v4, foundry, ethereum, defi, chainlink, smart-contracts, typescript, web3, sepolia); ảnh social preview PNG 1200×630; bỏ tick Releases, Deployments, Packages ở sidebar. Ghi theo báo cáo của Owner; phiên ghi dòng này (p7-200) không có mạng nên không mở GitHub để xem lại.

### P7-F4 — vá lỗ hổng ws bằng overrides, giữ nguyên viem (self-review; chưa Owner PASS)
#### Security
- Phụ thuộc (p7-174): `ws` ghim 8.23.2 qua `overrides` trong package.json của apps/web, packages/sdk, services/indexer (GHSA-37g9-w4hg-h9qr, high, ws >=8.0.0 <8.23.0, kéo vào qua viem 2.57.13). viem giữ 2.57.13; mỗi lockfile chỉ đổi mục `node_modules/ws`; `npm audit` 0 lỗ hổng ở cả ba. Không mã nào ngoài test dựng WebSocket transport (THREAT-MODEL TM-NEW-05).
#### Changed
- THREAT-MODEL.md (p7-175): thêm TM-NEW-05.

### P7-D4 — bảng màu xanh NVIDIA (self-review; chưa Owner PASS)
#### Changed
- Web (p7-160, p7-161): chỉ đổi màu. `apps/web/src/styles/tokens.css` đổi giá trị 22 token màu sang bảng xanh `#76b900` (nền `#12150f`, thẻ `#191d16`, chữ `#eaeaea`, chữ phụ `#9b9b9b`, cảnh báo `#e5a33c`, lỗi `#ef6a5e` (p7-164), thông tin `#8fb3d9`); `--color-shadow` giữ nguyên. Màu thành công dùng chung mã với màu nhấn, cố ý, để chỉ có một sắc xanh. Thuật ngữ glossary gạch chân mang màu nhấn (`[data-testid^="term-"]`, Owner duyệt riêng); tooltip giữ chữ sáng. Không đổi bố cục, HTML, tên class, khoảng cách, bo góc, cỡ chữ hay chữ hiển thị; không thêm hiệu ứng. Tương phản WCAG của 6 màu chữ trên thẻ, nền trang và `--color-surface-raised` ≥ 4.94:1 (thấp nhất: đỏ trên surface-raised; chữ chính ≥ 12.51:1), chữ trên nút chính 7.83:1. `docs/design/TOKENS.md` cập nhật.
- Phụ lục P7-D4A (Owner quyết sau báo cáo D4):
  - p7-164: đỏ `--color-danger` `#e8524a` → `#ef6a5e` (nền/viền đỏ đổi RGB theo, giữ alpha). Đỏ cũ chỉ đạt 4.11:1 trên `--color-surface-raised`, nơi có cảnh báo đốt NFT không hoàn tác được; đỏ mới 4.94:1.
  - p7-165: thuật ngữ trong `.disclaimer`, `.banner-warn`, `.banner-bad` lấy màu của khối (`color: inherit; text-decoration-color: currentColor`), nên dòng cảnh báo chỉ một màu. Ở mọi chỗ khác, kể cả nhãn ô nhập, thuật ngữ vẫn màu nhấn.
  - p7-166: ảnh xem trước `public/og.png` sinh lại bằng bảng màu mới (`scripts/og-image.ts`); `public/favicon.svg` đổi 3 màu. `apps/web/test/og-image.test.ts:59` chỉ đổi bốn mã màu sang bảng mới (Owner cho phép; cỡ chữ, bố cục, font giữ nguyên). p7-162 (giữ og cũ) không còn hiệu lực.

### P7-D1 — dọn design token trước khi đổi bảng màu (self-review; chưa Owner PASS)
#### Changed
- Web (p7-151..p7-158, gồm phụ lục D1A và D1B): `apps/web/src/styles/tokens.css` từ 106 còn 84 token; có đổi pixel, không đổi bố cục, mã màu, HTML, tên class hay chữ. Viền trạng thái còn hai mức alpha (0.4; 0.55 chỉ cho nút nguy hiểm), nền mờ 0.1 cho cả bốn trạng thái. Cỡ chữ từ 16 token (rem và px) còn sáu bậc `rem` 12/13/14/15/17/19 px (`--font-size-xs..xl`) cùng `--font-size-mono`; mọi token cũ lấy bậc gần nhất (p7-156). Độ đậm 650 gộp vào 600; bỏ `--font-sans-label`. Khoảng cách dùng `px` theo nhịp 4 px (bỏ 7/9/14/18 px, một thụt lề danh sách 20 px); `--indexer-space-1..4` gộp vào `--space-xs/md/xl/2xl` và `--banner-padding` gộp vào `--box-padding`, cùng giá trị (p7-157). Giữ `--touch-target: 44px` và các giá trị lẻ có lý do hình học: `--checkbox-offset` 3px, `--term-underline-offset` 3px, vạch nav 3px, hình học `.rangebar*`, và `--stacked-cell-padding: 3px 0` (p7-158): padding dọc của ô bảng xếp chồng dưới 480 px là hình học bảng dày, 1 px nhân với số ô (/lab có 292 ô) nên không áp nhịp 4. `docs/design/TOKENS.md` cập nhật. Chiều cao 360 px vi Dễ hiểu, mọi trang không cao hơn main `161d66b`: Thanh khoản 3925 → 3887, Swap 2658 → 2634, Rủi ro 1703 → 1665, /activity 5371 → 5308, /lab 24254 → 23985 px.

### P7-D3B — khoảng giá tùy chỉnh: tick là nguồn sự thật (self-review; chưa Owner PASS)
#### Fixed
- Web (p7-147): sửa bug, không chỉ sửa hiển thị. Khi đổi Chuyên sâu ↔ Dễ hiểu, tick đã làm tròn trước đây được ghi thành chuỗi giá vào ô nhập rồi đọc lại để tính tick; với giá < 1e-6 chuỗi `toPrecision(12)` ở dạng mũ, bị `parsePositivePrice` từ chối nên khoảng thành `PRICE_INVALID`. Nay chuỗi chỉ được dẫn xuất từ tick đã giải và tick được giữ lại (`apps/web/src/features/liquidity/customRangeText.ts`, `pinnedLower`/`pinnedUpper` trong `resolveCustomRange`); chuỗi dẫn xuất không bao giờ bị đọc lại. Giá người dùng gõ vẫn làm tròn ra ngoài (lower floor, upper ceil). Probe 467 khoảng: 0 khoảng đổi tick.
#### Changed
- Web (p7-148): ô giá sau khi đổi chế độ hiện 6 chữ số có nghĩa, không dạng mũ (trước: 12). Chỉ là hiển thị; tick và calldata không đổi. `fmtApprox` chưa đổi vì `apps/web/test/ux-lp-risk.test.ts:102` khóa dạng mũ (test không sửa).

### P7-D2-C — rút tooltip glossary và câu giải thích rủi ro (self-review; chưa Owner PASS)
#### Changed
- Web (p7-141, p7-142): 31/32 tooltip glossary ngắn lại (VI 876 -> 489 từ; tên thuật ngữ giữ tiếng Anh; `max-deviation` giữ nguyên vì cả chuỗi bị test khóa; `oracle` 28 từ vì phải giữ nguyên văn câu MockUSDC và nguồn Sepolia/Chainlink). 11 câu `risk.easy.*` còn ≤ 18 từ VI, giữ mức cảnh báo (operator/địa chỉ được approve có thể rút; "không phải khoản lỗ"; subscriber có thể chặn); `risk.todo.*` không đổi. Không xóa key hay mục glossary, không sửa test.
- Web (p7-144, phụ lục D2-C1): tooltip `deviation` lấy lại "1 bps = 0,01%" (19 từ); `oracle` lấy lại "tạm" trong "Guard tạm coi MockUSDC ≈ 1 USD" (29 từ). 4 câu `guard.easy.*` ngắn lại: ALLOWED 17, BLOCKED 18 (giữ "Hook sẽ chặn swap này", chiều ngược có thể qua), OTHER_REVERT 18, ORACLE_FAIL_CLOSED 22 (giữ "mọi swap trong pool bị chặn tới khi có giá hợp lệ" và "rút thanh khoản, thu phí không bị chặn"). `guard.easy.NO_AMOUNT`, `guard.limits*` không đổi.
- Web (p7-145, phụ lục D2-C2): bỏ "khớp" (thuật ngữ order book, sai với AMM) khỏi chữ nói về thực thi giao dịch: `guard.easy.ALLOWED` "trước khi giao dịch vào block" (20 từ), tooltip `deadline` "Vào block sau hạn này thì hợp đồng từ chối" (15), tooltip `quote` "trước khi giao dịch vào block" (16), `lp.slip.warn` "dễ thực thi" (EN "can execute"). `guard.easy.ORACLE_FAIL_CLOSED` viết hoa "MỌI"/"EVERY". Các chỗ "không khớp" còn lại mang nghĩa không trùng (cấu hình, chuỗi, kỳ vọng), giữ nguyên.

### P7-D2-B — xếp tầng thông tin Dễ hiểu / Chuyên sâu (self-review; chưa Owner PASS)
#### Changed
- Web (p7-134..p7-136): chế độ Dễ hiểu hiện ít hơn Chuyên sâu; không ẩn cảnh báo, miễn trừ hay nguồn dữ liệu nào, không xóa key, không đổi calldata hay kiểm tra an toàn. Thanh khoản: dòng phủ quét chỉ hiện kết luận (đủ/chưa đủ), khoảng block và lý do bỏ qua từng NFT ở Chuyên sâu. Swap: các bước bấm nút gập trong `swap-steps-fold`, nhãn `swap.slippageTol` = "Slippage". Rủi ro: nguồn và block gộp một dòng `flag-provenance-<code>` (`risk.kv.provenance`). Lịch sử: tuổi dữ liệu, revision và chữ "chưa có" ở Chuyên sâu; gợi ý máy chủ ngủ gập với câu ngắn `idx.coldstart.short`. Key mới: `fold.swapSteps`, `risk.kv.provenance`, `idx.coldstart.short`.
- Không áp dụng (test không sửa): ẩn dòng thanh khoản ở Dễ hiểu (`apps/web/e2e/mvp.spec.ts:123`, `ux-lp-height.spec.ts:46`); đưa độ trễ đồng bộ sang Chuyên sâu (`activity.spec.ts:73`); gập phần giới hạn trang Lab (p7-137; `lab.spec.ts:21`, `:38`), nên không thêm `lab.limits.summary`; câu Permit2 của Swap để ngoài fold (`ux.spec.ts:209`).
- Owner rút lại (p7-139): giới hạn lớp bảo vệ `guard.limits.easy` không gập, hiện thẳng ở Dễ hiểu như trước, theo quy ước của `apps/web/src/components/Fold.tsx` (cảnh báo bắt buộc không đặt trong Fold); không thêm key `fold.guardLimits`.

### P7-D2-A — bớt chữ trên màn hình web (self-review; chưa Owner PASS)
#### Changed
- Web (p7-129): xóa 5 key i18n không dùng (`lp.slip.send`, `idx.col.kind`, `prefs.modeHint.easy`, `prefs.modeHint.expert`, `swap.opLabel`) và `risk.easyIntro` (lặp ý `risk.intro`) cùng chỗ gọi; trang Thanh khoản khi chưa nối ví chỉ hiện `lp.noWallet`; nhãn cột Gas ở Lịch sử (Chuyên sâu) có chú giải `gas`. Việc bỏ dòng slippage khỏi tóm tắt Swap ở chế độ Dễ hiểu đã được hoàn lại ở G3 (p7-131) vì `apps/web/e2e/ux-swap-slippage.spec.ts:65` yêu cầu báo giá hiện % slippage ở cả hai chế độ; test không sửa.
- Web (p7-130): rút gọn 29 chuỗi dài (VI và EN), giữ nguyên placeholder, mọi cụm test khóa và mọi cảnh báo/miễn trừ (giới hạn hook TRƯỚC swap, sandwich cùng chiều, mô phỏng không bảo đảm, không hoàn tác được, không phải khoản lỗ, không phải bằng chứng tấn công, không có điểm tổng hợp). STRINGS: 5934 → 5139 từ VI, 4882 → 4290 từ EN, câu VI >15 từ 104 → 74. Không đổi CSS, bố cục, calldata hay logic chế độ. Phụ lục D2-A1 (p7-132): `lab.intro` lấy lại ý "kể cả khi bạn xem bản Sepolia" và "không chạy lại kịch bản" (26 từ VI, 26 từ EN); bỏ câu "Tên kịch bản giữ tiếng Anh".

### P7-6c-16 — fixture web khớp hợp đồng API sau LIM-16 (self-review; chưa Owner PASS)
#### Fixed
- Test (p7-127): fixture `metaFixture` (`meta.worker`) và `syncFixture` trong `apps/web/test/fixtures/api.ts` có thêm `lagUnknownReason: null`, như API thật luôn gửi (chuỗi lý do khi lag không xác định, `null` khi biết lag). Sửa lỗi CI của `services/indexer/test/db/web-contract.pg.ts` (khóa lệch ở `health`, `sync`, `notFound`). Test so hợp đồng vẫn so khóa chặt; schema web vẫn nhận API cũ thiếu trường này (`apps/web/test/sync-lag-unknown.test.ts` nay xóa khóa một cách tường minh). Không đổi hành vi API hay web.

### P7-6c-15 — LIM-15, LIM-16, form Swap, thử lại lỗi RPC tạm thời (self-review; chưa Owner PASS)
#### Fixed
- LIM-15 (p7-122, `5b78c4b`): `readPositions` của SDK bỏ qua vị thế thuộc pool mà SDK từ chối (ví dụ pool native ETH) và trả chúng trong `skipped`; lỗi khác vẫn làm hỏng lượt quét. Bảng LP hiện một dòng "Bỏ qua N vị thế…" thay vì lỗi cả bảng; thao tác trực tiếp trên pool đó vẫn bị chặn. Test `packages/sdk/test/position-scan.test.ts`, `apps/web/test/lp-skip-unsupported.test.ts` (đỏ trước, xanh sau); mutant 7/7 bị bắt.
- LIM-16 (p7-123, `9f5aaad`): `/v1/sync` chỉ tin `observed_head` khi worker `SYNCING`, còn tươi và checkpoint canonical; mọi trạng thái khác (gồm `DEGRADED`) trả `lagBlocks: null` kèm `lagUnknownReason`, không còn ra lag 0. Web hiện "Độ trễ: chưa xác định" / "Lag: unknown"; smoke hosted in `lag unknown (<lý do>)`. Test `services/indexer/test/unit/api-sync-lag.test.ts`, `smoke-hosted.test.ts`, `apps/web/test/sync-lag-unknown.test.ts`, e2e activity; mutant 8/8. `services/indexer/test/db/api-routes-pos.pg.ts` đã sửa nhưng chưa chạy cục bộ (không có docker), CI sẽ chạy.
- Form Swap (p7-124, `d6c74cf`): state form chuyển lên `App` (`apps/web/src/features/swap/swapForm.ts`) nên số đã nhập không mất khi đổi tab hay nối ví; đảo chiều xóa số lượng (số của token này vô nghĩa với token kia). Test `apps/web/test/swap-form.test.ts`, `apps/web/e2e/ux-swap-form.spec.ts`; mutant unit 4/4, e2e 3/3.
- Lỗi RPC tạm thời (p7-125, `4f27707`): client đọc của web chỉ thử lại lỗi -32001/-32000 "block/header not found" (tối đa 3 lần), lỗi khác không thử lại; quote/preview vẫn ghim đúng block. Test `apps/web/test/rpc-transient-retry.test.ts` (server JSON-RPC thật); mutant 7/7.
#### Changed
- Tài liệu (G5): `LIQSENTRY_MASTER_SPEC.md` §7.2 LIM-15/LIM-16 và câu tóm tắt §11.36 sang ĐÃ LÀM; `THREAT-MODEL.md` TM-NEW-01, TM-NEW-02, mục 7 (bài 2 và 4), dòng Native-ETH; `docs/deploy/RUNBOOK-P7-5-HOSTING.md` mục 11 điểm 5 và dòng "lag 0 nhưng DEGRADED" ở mục 13 (Owner duyệt) khớp hành vi mới.
- Kiểm cuối G5: SDK 138/138, indexer 316/316, web 342/342, typecheck 0 cả ba; Playwright đầy đủ trên bản build có G4: 148 passed; hygiene PASS. `test:pg` chưa chạy (không có docker).

### P7-6c-12 — Master Spec v2.48-DRAFT (Claude soạn theo chỉ thị Owner; chưa Owner sign-off)
#### Changed
- `LIQSENTRY_MASTER_SPEC.md` B1: A-07 CHẤP NHẬN (Owner 03/12/2026; giả định kẻ tấn công là LP giữ 100% thanh khoản, `docs/deploy/RUNBOOK-R2-L3.md:102-104`); hosted CI: `verify.sh` gồm WP-1..WP-3 nên mọi lần chạy `ci.yml` đều phủ; `datasetRevision` chỉ đổi khi thay dữ liệu đã phục vụ (reorg/rewind), swap mới chỉ nối thêm.
- B2: P0-D06 chốt: bằng chứng chính cho swap bị chặn là `eth_call` tại một block, không phải giao dịch revert on-chain; LIM-13, TH-034, TH-035, §9.12.3: R-01 được phát hiện, không ngăn chặn; slippage FE-D02 và EI-09 khớp `apps/web/src/lib/slippage.ts`.
- B3: §7.2 thêm LIM-15..LIM-18 (vị thế pool không hỗ trợ làm hỏng bảng LP và `/v1/sync` lag 0 khi `DEGRADED`: Owner duyệt sửa 10/12/2026, chưa làm; RPC công khai không như nhau, đã chuyển sang Tenderly gateway; hosting miễn phí ngủ, kèm số đo); §11.36 trỏ tới `THREAT-MODEL.md`, `SECURITY.md`, `NOTICE`, `LICENSE`, `docs/design/TOKENS.md` và ghi điều kiện (a) của §11.30 (review độc lập khác họ mô hình) vẫn OPEN.
- P7-6c-13: vá 4 chỗ tài liệu lạc hậu so với code: hosted CI cho P4/P5 (§11.30–11.34) ghi rõ `verify.sh` gồm P4, SDK và web nên mọi lần chạy `ci.yml` đều phủ; LIM-13: ràng buộc 31337 ở DB đã có (migration 0015, `LQ007`), owner/superuser vẫn vượt được; A-07 trong `docs/deploy/RUNBOOK-R2-L3.md` và `THREAT-MODEL.md` §6 khớp Spec (CHẤP NHẬN 03/12/2026); §11.1 đổi tiêu đề thành sổ quyết định đã quyết và đang chờ.
- P7-6c-14: `THREAT-MODEL.md` trích dẫn Master Spec theo §mục và mã (25 trích dẫn trên 17 dòng, không còn số dòng); TM-NEW-01/02 và mục 7 trỏ tới LIM-15/LIM-16 (Owner duyệt sửa 10/12/2026, chưa làm); §9.12.3 và §11.35: ràng buộc 31337 ở DB không còn hoãn (migration 0015, `LQ007`), owner/superuser vẫn tắt được trigger; §11.23/§11.24: P3 hosted NOT_RUN lúc ghi, nay `verify.sh` gồm suite P3 và `p302_run.sh` nên mọi lần chạy `ci.yml` đều phủ; dòng lịch sử v2.48 thêm P7-6c-13/14.

### P7-6c-11 — THREAT-MODEL.md: truy test đã có cho các threat Open
#### Changed
- `THREAT-MODEL.md`: 10 trong 11 mã Open có dòng ở mục 5 dẫn tới test đã có (TH-008/023/030 có bằng chứng; TH-011/027/029/033/039/042/046 phủ một phần, phần hở ghi rõ); TH-005 vẫn Open; không viết test mới.

### P7-6c-10 — THREAT-MODEL.md: lý do cho 13 threat chưa phân tích
#### Changed
- `THREAT-MODEL.md` mục 8: bảng lý do cho 13 TH chưa phân tích (005/008/009/011/023/027/029/030/033/039/042/046/048), mỗi mã một loại lý do (11 "Open", 2 "Upstream"); dòng TH-046 và TH-048 ở mục 5 trỏ về bảng này.

### P7-6c-9 — THREAT-MODEL.md
#### Added
- `THREAT-MODEL.md` (tiếng Anh, cho người review kỹ thuật; self-review, không phải review độc lập): phạm vi, tài sản, tác nhân và ranh giới tin cậy, 7 giả định kèm hệ quả nếu sai, 46 dòng mối đe dọa theo 5 thành phần (dùng lại ID TH/LIM/A/R2 của Master Spec; 4 mục mới TM-NEW-01..04 có lý do), giới hạn đã chấp nhận, bài học vận hành thật, ngoài phạm vi, điều cần có trước mainnet. Mỗi biện pháp trích `file:dòng` hoặc tên test, nếu không thì ghi "claimed, not verified". Ghi rõ lệch trạng thái A-07 (Master Spec vẫn "CHỜ OWNER"); Master Spec không bị sửa.
#### Changed
- `SECURITY.md`: câu "threat model sẽ thêm sau" thành liên kết tới `THREAT-MODEL.md`.
- `apps/web/test/root-docs-claims.test.ts` quét thêm `THREAT-MODEL.md` (đỏ trước khi sửa, xanh 4/4 sau; 2/2 mutant bị bắt).

### P7-6c-8 — LICENSE thuần MIT, test từ cấm quét thêm SECURITY.md và NOTICE
#### Changed
- `LICENSE` bỏ đoạn thêm sau `---`, chỉ còn văn bản MIT chuẩn (để công cụ nhận diện giấy phép của GitHub đọc đúng); ý "file ghi SPDX khác theo giấy phép ghi ở dòng đó" nay nằm ở đoạn đầu `NOTICE`; `apps/web/test/root-docs-claims.test.ts` quét thêm `SECURITY.md` và `NOTICE`, danh sách từ cấm và ngoại lệ "not audited" giữ nguyên (p7-104).

### P7-6c-7 — SPDX theo giấy phép của phụ thuộc
#### Changed
- 41 file .sol trong `script/` và `test/` (import trực tiếp hoặc qua file dự án khác code AGPL-3.0-only của solmate, đa số kèm GPL) đổi dòng SPDX `MIT` -> `AGPL-3.0-only`, không đổi gì khác; 3 file đã deploy lên Sepolia (LiqSentryHook, ChainlinkOracleAdapter, MockUSDC) giữ nguyên để mã nguồn khớp bytecode; `LICENSE` thêm một đoạn nói MIT không áp dụng cho file ghi SPDX khác; `NOTICE` liệt kê 41 file và giải thích vì sao MockUSDC (kế thừa ERC20 AGPL của solmate) vẫn ghi MIT; README mục "License" thành "Licensing" (p7-103).

### P7-6c-6 — LICENSE, NOTICE, SECURITY.md
#### Added
- `LICENSE`: MIT cho code do dự án viết, năm 2026, chủ sở hữu "LiqSentry contributors" (quyết định D4 của Owner, p7-99).
- `NOTICE`: từng dependency với giấy phép đọc từ chính file giấy phép trong repo, commit ghim/phiên bản và đường dẫn file đã đọc: 10 submodule Solidity đã checkout, 12 submodule lồng chưa checkout ("not determined, needs checking"), các dependency npm trực tiếp của apps/web, packages/sdk, services/indexer. Ghi rõ phần không phải MIT/Apache/BSD: BUSL-1.1 (một phần Uniswap v4 Core, Change Date sớm hơn giữa 2027-06-15 và ngày ghi ở ENS rồi sang MIT; v3 Core, 2023-04-01 rồi sang GPL-2.0-or-later), GPL-2.0/3.0 (UniversalRouter, v2 Core, v3 Core, v3 Periphery), AGPL-3.0-only (solmate, gồm hai token test trên Sepolia), UNLICENSED (test contract của v4 Core mà 3 script biên dịch kèm), MPL-2.0 (lightningcss qua vite). Không phải tư vấn pháp lý (p7-100).
- `SECURITY.md`: phạm vi chỉ Sepolia testnet và token test, bốn địa chỉ hợp đồng dự án đã deploy (lấy từ `apps/web/deployments/sepolia.json`), chưa audit, chỉ self-review và review bằng AI cùng họ mô hình, báo lỗ hổng qua GitHub private vulnerability reporting, không SLA, không bug bounty (p7-101).
#### Changed
- README: mục License trỏ tới `LICENSE` và `NOTICE` thay cho câu "No license has been chosen"; thêm mục "Reporting a vulnerability" trỏ tới `SECURITY.md` (p7-102).

### P7-6c-5 — design tokens gom về một file, giao diện không đổi
#### Changed
- Web: mọi màu, phông, cỡ chữ, độ đậm, khoảng cách, kích thước, bo góc, viền, vòng focus, bóng đổ và độ mờ của `apps/web` nay là biến CSS trong một file `apps/web/src/styles/tokens.css` (106 token: màu 27, chữ 29, khoảng cách 35, kích thước 4, bo góc 5, viền/focus 3, bóng 2, độ mờ 1; chưa có chuyển động), nạp đầu tiên trong `main.tsx`; `styles.css` và `styles-indexer.css` chỉ dùng `var()`, giữ nguyên tên class, thứ tự rule và cấu trúc HTML (p7-95, p7-96). Bảng tra: `docs/design/TOKENS.md` (p7-98).
- Không giá trị hiển thị nào đổi: CSS sau khi thay mọi `var()` giống từng ký tự bản bb10f84; computed style của 26 984 phần tử (96 trạng thái: 320/360/768/1440 x vi/en x Dễ hiểu/Chuyên sâu x Swap, Thanh khoản, Rủi ro, Lịch sử) và 96/96 ảnh chụp giống bản gốc (p7-97). Các giá trị lạ (alpha viền 0.35/0.4/0.45/0.5, mười cỡ chữ 0.72–0.92rem, độ đậm 650, hai danh sách phông sans...) giữ nguyên, ghi trong TOKENS.md.

### P7-6c-4 — tràn mép, nhãn dài, chữ không thống nhất trên web
#### Fixed
- Web: thẻ vị thế không còn phần tử nào lòi ra ngoài mép ở 320/360 px: dòng "Thêm thanh khoản" được xuống dòng (`inline-wrap`, hai nhãn giữ chung một nhóm nên chỉ nút xuống dưới), đầu thẻ `.pos-head` được xuống dòng; trước đó nút lòi 8,98 px ở 360 en, 48,98 px ở 320 en (có cuộn ngang), huy hiệu khoảng giá lòi 31 px ở 320 vi; không đổi màu, phông, cỡ chữ, bo góc hay khoảng cách (p7-91).
- Web: nhãn hai ô thêm vào vị thế ngắn lại: "Thêm tối đa {token}" / "Add up to {token}" (khóa `lp.act.addTo`, p7-90).
- Web: /activity ghi số khác 0 quá nhỏ cùng dạng với chỗ khác: `< 0.000001 WETH`, `> -0.000001 WETH` (trước không có dấu cách); dòng "Phí chưa nhận" hiện tối đa min(8, decimals) chữ số cho từng token (trước 8 cho token0 và 6 cho token1, không theo token) (p7-92).

### P7-6c-3 — ba chỗ hiển thị sai hoặc dễ nhầm trên web
#### Fixed
- Web: dòng nguồn giá của khối "Kiểm tra trước swap" theo network: bản Sepolia ghi ChainlinkOracleAdapter đọc feed Chainlink ETH/USD trên Sepolia (testnet), giả định 1 MockUSDC = 1 USD; bản local vẫn ghi oracle mock (khóa `guard.src.oracle.sepolia`, p7-86).
- Web: số lượng token khác 0 nhưng nhỏ hơn mức hiển thị hiện `< 0.000001` (theo số chữ số đang hiện) thay vì `0`, ví dụ phí chưa nhận 95 954 606 205 wei mWETH; đúng 0 vẫn là `0` (`fmt`, p7-87).
- Web: hai ô "Thêm thanh khoản" của thẻ vị thế có nhãn nhìn thấy, gắn với ô bằng `htmlFor`/`id`: "Thêm vào vị thế này: tối đa {token}" / "Add to this position: max {token}"; chữ mờ không còn là nhãn duy nhất (p7-88).

### P7-6c-2 — link preview (Open Graph) và `<html lang>`
#### Added
- Web: build hosted ghi bộ thẻ xem trước (`description`, `og:*`, `twitter:*`) vào `index.html` tĩnh, tiếng Việt, nói rõ Sepolia testnet + token giả + chưa được audit; `og:url`/`og:image` tuyệt đối trên `LIQSENTRY_WEB_SITE_URL` (mặc định `https://liqsentry.pages.dev`); build dừng nếu thẻ có lời khẳng định bị cấm; build local không có thẻ (p7-70).
- Web: `public/og.png` (1200x630, 48 kB), sinh bằng `npm run og-image` (Chromium của Playwright, trang tự chứa); chưa phải ảnh chụp màn hình thật, chặng SHOWCASE sẽ thay (p7-71).
- Indexer: `smoke-hosted.ts` có dòng `WEB link preview` (og:title, og:description, og:image https tuyệt đối, twitter:card) (p7-72).
- Indexer: `smoke-hosted.ts` có dòng `WEB og:image served`: GET đúng URL của `og:image`, cần 200, `image/png`, 0 < kích thước < 300 kB (p7-73).
#### Fixed
- Web: `<html lang="vi">` ở `index.html` tĩnh (trước là `en` dù nội dung mặc định tiếng Việt); đổi ngôn ngữ vẫn cập nhật `lang` lúc chạy (p7-69).
#### Changed
- Web (P7-6c-2c): thẻ chia sẻ `og:title`/`og:description`/`og:image:alt`/`twitter:title`/`twitter:description` sang tiếng Anh (chuỗi `en` sẵn có), thêm `og:locale` `vi_VN` + `og:locale:alternate` `en_US`, `<html lang>` và `description` giữ tiếng Việt; `og.png` sinh lại bằng tiếng Anh, cùng bố cục; `brand.sub`/`brand.sub.sepolia` bản en bỏ "safety-first" (nay "… · risk transparency", như bản vi); test chặn từ khẳng định an toàn trong mọi chuỗi giao diện vi/en (p7-75..p7-77).
- Web/docs (P7-6c-2d): `og:locale` nay là `en_US` (ngôn ngữ của chính các thẻ og), `og:locale:alternate` là `vi_VN`; `<html lang>`, `description`, `<title>` vẫn tiếng Việt (p7-79). README dòng 3 "safety-first" -> "risk-transparent", test chặn từ khẳng định an toàn trong README*/CONTRIBUTING*/docs/README* ở gốc (p7-80). Dòng mô tả của `og.png` bớt một chữ ("push the price" -> "push price") để không còn "oracle." rơi xuống dòng riêng; test render kiểm dòng đó chỉ một hàng (p7-81).

### P7-6c-1 — bảng LP của bản hosted không còn phụ thuộc lịch sử đã bị prune
#### Fixed
- Web: lỗi SDK hiện một lần dạng `CODE: thông điệp`, kèm nguyên nhân ngắn (ví dụ `RPC: pruned history unavailable (4444)`), không còn lặp mã và không in URL/body của request (p7-64).
- Web: bảng LP (quét `eth_getLogs` từ block deployment) dùng RPC riêng `LIQSENTRY_WEB_LOGS_RPC_URL` của build Pages, mặc định `https://sepolia.gateway.tenderly.co` (công khai, không khóa), vì publicnode trả lỗi 4444 cho block cũ. Mọi đọc khác vẫn dùng `LIQSENTRY_WEB_RPC_URL`. CSP `connect-src` thêm đúng origin đó; build local không đổi (p7-65).
- Indexer: `smoke-hosted.ts` đòi `connect-src` đúng 4 mục `'self' <API> <RPC> https://sepolia.gateway.tenderly.co` (trước đây 3, nên FAIL với bản build mới); vẫn so khớp chặt (P7-6c-1b, p7-67).

### P7-6b — dọn phần hosting sau lần chạy thật 06–07/12/2026
#### Changed
- `render.yaml`: bỏ `maxShutdownDelaySeconds` (Render free từ chối); đầu file nói rõ Blueprint chưa chạy thật và đường đã kiểm chứng là tạo dịch vụ bằng tay. Test `render-blueprint` khớp (p7-56).
- `docs/deploy/RUNBOOK-P7-5-HOSTING.md`: viết lại theo sự thật đã đo: Cách B (tay) là đường đã chạy, RPC worker phải hỗ trợ `eth_getBlockReceipts` (bảng RPC kèm nguồn đo), `LIQSENTRY_MAX_RANGE`/`LIQSENTRY_MAX_LOG_RANGE`, tốc độ bắt kịp và khởi động nguội (mẫu nhỏ), vòng curl chỉ-GET tự dừng khi READY, cách đọc log deploy, bảng triệu chứng → xử lý, rollback cơ bản, mục "đã/chưa chứng minh" (p7-56).
- Web: tiêu đề tab của bản hosted là "LiqSentry — bản demo Sepolia (token giả)" / "LiqSentry — Sepolia testnet demo (mock tokens)" (đặt lúc chạy); glossary `oracle`/`gas` và `lab.intro` nói rõ bản nào, chain nào (p7-57).
#### Added
- `docs/evidence/p7/`: log smoke hosted (29 PASS) và log cold start kèm README (p7-58).
- `docs/deploy/INCIDENT-2026-12-06-hosted-worker.md`: nhật ký sự cố worker `receipts_missing` (p7-58).
- B5 (p7-59..p7-61, sau review của Owner): glossary `oracle` nói MockUSDC là token giả, không giá trị, không neo giá; `<title>` tĩnh của bản hosted là tiêu đề Sepolia; đính chính INCIDENT/RUNBOOK (drpc/1rpc/rpc.sepolia.org đo từ máy Owner, không phải từ Render; tốc độ 100 block/pass là ~8 chứ không phải ~10 block/s) và thêm số đo gốc `docs/evidence/p7/incident-2026-12-06-measurements.md`.

### P7-6a — indexer/worker hosted chịu lỗi tốt hơn (PR #15, merge `e8d3813`)
#### Added
- Log `pass` lỗi có `method`, `kind`, `httpStatus`/`rpcCode`, `blockNumber`, `detail` đã lọc URL (p7-48).
- `init` đường nhanh: trả ready không cần khóa chuỗi khi namespace đã có, đầy đủ và khớp (p7-51).
#### Changed
- `crossCheck` lấy `eth_getBlockReceipts` song song, trần 8; kiểm vẫn theo thứ tự block (100 block: 25,0 s → 5,2 s đo thật) (p7-49).
- `init` chờ khóa chuỗi ~5 phút (5→10→20→30 s) thay vì thất bại ngay (p7-50).
#### Fixed
- `crossCheck` giữ mọi phản hồi receipts đến hết lô (nguy cơ OOM với heap 96 MB) (p7-52, review F1, High).
- Bloom hỏng không còn thắng lỗi của block sớm hơn (p7-54, F2); lọc `detail` rộng hơn (p7-53, F5); `sanitizeDetail` cắt đầu vào ở 1000 ký tự, không còn bình phương trên chuỗi dài (p7-55).

[Unreleased]: https://github.com/tienmanh28/liqsentry/compare/v1.0.0...main
[1.0.0]: https://github.com/tienmanh28/liqsentry/releases/tag/v1.0.0
