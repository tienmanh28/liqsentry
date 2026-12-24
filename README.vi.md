[English](README.md) · **Tiếng Việt**

# LiqSentry

LiqSentry là dự án học tập và portfolio: một lớp giao dịch và quản lý thanh khoản **minh bạch về
rủi ro**, xây trên các hợp đồng Uniswap v4 chính thức, kèm một hook (TradeGuard) kiểm từng swap
theo giá Chainlink trước khi swap chạy.

[![Foundry Lab and v4 integration](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/ci.yml)
[![Indexer (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer.yml)
[![Indexer Anvil + Security Lab (P6)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml/badge.svg?branch=main)](https://github.com/tienmanh28/liqsentry/actions/workflows/indexer-anvil.yml)

> [!WARNING]
> **Chỉ chạy trên Sepolia testnet. Không dùng cho production. Chưa được audit.**
> Token (MockWETH, MockUSDC) là token thử, không có giá trị. Mã nguồn mới chỉ được tự review,
> chưa có review độc lập. Bản demo chạy trên hosting miễn phí: lần tải đầu sau khi dịch vụ ngủ có
> thể mất vài chục giây (hai lần đo khởi động lạnh: 28,6 s và 39,7 s; runbook hosting cho phép tới
> 120 s). Sau một kỳ ngủ dài, trang Lịch sử còn phải đọc bù cho kịp chain (một lần đo: khoảng 18.300 khối trong
> khoảng 43 phút) và nói rõ điều đó trong lúc chờ; Swap và Thanh khoản đọc thẳng từ chain.

Đây là dự án portfolio, không phải dịch vụ được bảo trì. Bản demo trên Sepolia chạy trên hosting miễn
phí, có thể chậm, cũ hoặc ngừng chạy. Ai cũng mint được cả hai token demo và ai cũng đốt được mWETH ở
bất kỳ địa chỉ nào, nên pool có thể ở bất kỳ trạng thái nào. Không điều gì repo này khẳng định phụ thuộc
vào việc demo còn chạy: bốn hợp đồng dự án đã deploy được verify trên Sepolia Etherscan, các file bằng
chứng ghi lại đã đo gì và khi nào, và test chạy trên CI.

## Demo

- Web: https://liqsentry.pages.dev (Sepolia, chain 11155111; nối bằng ví thử)
- API chỉ đọc: https://liqsentry-api.onrender.com (ví dụ `/v1/health`, `/v1/sync`)
- Bản phát hành mới nhất: https://github.com/tienmanh28/liqsentry/releases/latest (thay đổi ghi ở [`CHANGELOG.md`](CHANGELOG.md))

<a id="tradeguard"></a>
## TradeGuard làm gì

- Trước mỗi swap, hook `LiqSentryHook` so giá spot của pool với giá Chainlink ETH/USD đọc qua `ChainlinkOracleAdapter`.
- Không có giá oracle, hoặc giá cũ hơn `maxAge` (7.200 s trên Sepolia), thì swap bị revert.
- Khi pool lệch khỏi oracle quá M = 200 bps, chỉ swap kéo giá về phía oracle được đi qua; swap đẩy giá lệch thêm bị revert với `WorseningSwapBlocked(poolPrice18, oraclePrice18)`.
- Mỗi swap được phép trả phí LP động: 10 bps nếu kéo giá về phía oracle; còn lại 10 hoặc 30 bps theo bậc độ lệch.
- Web hiện kết luận của hook trước khi bạn ký. Chế độ Dễ hiểu và Chuyên sâu chỉ đổi mức chi tiết, không bao giờ đổi phép kiểm hay cảnh báo.

| Swap được phép (Dễ hiểu) | Swap bị chặn (Dễ hiểu) |
|---|---|
| ![Form swap với kết luận "được phép" ở chế độ Dễ hiểu](docs/images/01-swap-allowed-easy.png) | ![Form swap với kết luận "bị chặn" ở chế độ Dễ hiểu](docs/images/03-swap-blocked-easy.png) |
| Bán 0,5 mWETH: hook cho swap này đi qua (kết luận lấy từ `eth_call` V4Quoter của đúng swap này tại block 12.397.140). | Bán 500 MockUSDC lấy mWETH: "Hook sẽ chặn swap này vì làm lệch thêm quá M. Swap ngược chiều vẫn có thể qua." (block 12.397.141) |

| Swap được phép (Chuyên sâu) | Swap bị chặn (Chuyên sâu) |
|---|---|
| ![Chế độ Chuyên sâu của swap được phép: oracle, giá pool, độ lệch, chiều và phí](docs/images/02-swap-allowed-expert.png) | ![Chế độ Chuyên sâu của swap bị chặn: lỗi hook WorseningSwapBlocked với hai tham số](docs/images/04-swap-blocked-expert.png) |
| Oracle 1.489,64 · pool 1.522,97 · lệch 224 bps · chiều improving · phí 10 bps (block 12.397.140). | `WorseningSwapBlocked`, selector `0xdbbb4541`; hai tham số là spot price18 và oracle price18 (kết quả từ một `eth_call` V4Quoter của đúng swap này tại block 12.397.141; không gửi giao dịch nào). |

Ảnh chụp ngày 23 và 24/12/2026.

## Cách hoạt động

```mermaid
flowchart LR
  U([Người dùng + ví]) --> W[Web]
  W --> S[SDK, viem]
  S -->|swap| UR[Universal Router]
  S -->|thanh khoản| PoM[PositionManager]
  UR --> PM[PoolManager]
  PoM --> PM
  PM -->|beforeSwap| H[LiqSentryHook]
  H --> A[ChainlinkOracleAdapter]
  A --> F[Feed Chainlink ETH/USD]
  PM -. event log .-> IW[Indexer worker]
  IW --> DB[(Postgres)]
  DB --> API[API chỉ đọc]
  API --> W
```

SDK dựng mọi giao dịch, web mô phỏng (simulate) giao dịch đó, rồi ví mới ký. Các hợp đồng Uniswap
v4 là bản chính thức, ghim phiên bản và không sửa. Indexer worker đọc event log vào Postgres; API
chỉ đọc trả lịch sử swap, thanh khoản và vị thế để web hiển thị.

## Bằng chứng bạn tự kiểm được

Chụp trên https://liqsentry.pages.dev, Sepolia chain 11155111, bằng ví thử. Giờ theo UTC.

### 1. Thanh khoản của một vị thế LP vào bao nhiêu, ra đúng bấy nhiêu, tới từng wei

![Lịch sử → Thanh khoản: sáu sự kiện thanh khoản của pool, năm sự kiện của NFT #43057](docs/images/05-lp-lifecycle.png)

| Thời điểm (UTC) | NFT | Sự kiện | Thay đổi thanh khoản | Tx |
|---|---|---|---:|---|
| 2026-12-03 11:47:24 | #42834 | thanh khoản ban đầu lúc deploy | 1.000.000.000.000.000.000 | `0xc51193d9…2e3c9c` |
| 2026-12-09 09:26:36 | #43057 | mở vị thế | 147.650.806.635.347 | `0x82c8f4f4…9cf3a6` |
| 2026-12-09 09:42:12 | #43057 | tăng | 44.295.241.990.604 | `0x90f4a567…389e69` |
| 2026-12-09 09:57:12 | #43057 | nhận phí | 0 | `0x1f566576…156d03` |
| 2026-12-09 10:02:48 | #43057 | rút 50% | −95.973.024.312.975 | `0x356455bf…b0ac9d` |
| 2026-12-09 10:07:00 | #43057 | đốt NFT | −95.973.024.312.976 | `0x8bfaa8d5…c47d03` |

Tổng nạp bằng tổng rút, đúng đến từng wei:

```
147.650.806.635.347  mở vị thế   09:26:36
 44.295.241.990.604  tăng        09:42:12
───────────────────
191.946.048.625.951

 95.973.024.312.975  rút 50%     10:02:48
 95.973.024.312.976  đốt NFT     10:07:00
───────────────────
191.946.048.625.951
```

### 2. Cột thanh khoản của bảng swap khớp bảng LP

![Lịch sử → Swap, đã đồng bộ, chậm 0 khối](docs/images/06-history-swaps.png)

| Swap (2026-12-09, UTC) | Thanh khoản pool ghi nhận | Giải thích |
|---|---:|---|
| 05:52:24 | 1.000.000.000.000.000.000 | Trước khi #43057 mở: chỉ có 1e18 thanh khoản ban đầu lúc deploy |
| 09:49:12 | 1.000.191.946.048.625.951 | = 1e18 + 191.946.048.625.951, đúng phần của #43057 sau khi mở và tăng |

Dữ liệu đồng bộ tới block 12.403.242, chậm 0 khối (24/12/2026).

### 3. Tính lại độ lệch 333 bps từ tham số của revert

Ngày 12/12/2026, tại block 12.322.853, hook trả lời một swap mô phỏng bằng lỗi `WorseningSwapBlocked` với hai tham số
`1522974696659658899566` (spot price18) và `1473958000910000000000` (oracle price18)
([ảnh chụp](docs/evidence/p7/swap-blocked-2026-12-12-block-12322853.png)):

```
1.522,974696659658899566 / 1.473,958000910 = 1,033255  →  332,6 bps  >  M = 200 bps
```

Hook làm tròn độ lệch lên (`deviationBps` trong `src/tradeguard/libraries/DeviationMath.sol:27-31`), nên giao diện hiện 333 bps.

Swap bị chặn ở [ảnh 04](#tradeguard) (23/12/2026, block 12.397.141) kiểm được theo cùng cách, với tham số oracle
`1489640821720000000000`; giao diện hiện 224 bps:

```
1.522,974696659658899566 / 1.489,640821720 = 1,022377  →  223,8 bps  >  M = 200 bps
```

## Thêm màn hình

| Trang Thanh khoản | Lab bằng chứng | Rủi ro & Hoạt động (Chuyên sâu) |
|---|---|---|
| ![Trang Thanh khoản: form mở vị thế với khoảng giá ±1% / ±5% / ±20% / Tùy chỉnh](docs/images/07-liquidity-page.png) | ![Trang Lab: TEST PASS 11/11 trên Anvil 31337](docs/images/08-lab-evidence.png) | ![Trang Rủi ro & Hoạt động ở chế độ Chuyên sâu với tín hiệu QUOTE_STALE](docs/images/09-risk-signals.png) |
| Mở vị thế với khoảng giá ±1%, ±5%, ±20% hoặc tự chọn. | 11/11 kịch bản Lab đạt; trang ghi rõ chạy trên Anvil 31337, không phải Sepolia. | Tín hiệu `QUOTE_STALE` kèm nguồn, điều kiện và gợi ý. |

## Địa chỉ trên Sepolia

| Hợp đồng | Địa chỉ |
|---|---|
| LiqSentryHook (TradeGuard) | `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` |
| ChainlinkOracleAdapter | `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` |
| MockWETH (mWETH, 18 decimals) | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` |
| MockUSDC (6 decimals) | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` |
| PoolManager (chính thức) | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` |
| PositionManager (chính thức) | `0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4` |
| Universal Router (chính thức) | `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` |
| Permit2 (chính thức) | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| StateView (chính thức) | `0xE1Dd9c3fA50EDB962E442f60DfBc432e24537E4C` |
| V4Quoter (chính thức) | `0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244` |
| Feed Chainlink ETH/USD | `0x694AA1769357215DE4FAC081bf1f309aDC325306` |

Tham số hook: M = 200 bps, `maxAge` 7.200 s, tick spacing 60; block deploy 12.262.775.
Nguồn: [`apps/web/deployments/sepolia.json`](apps/web/deployments/sepolia.json) và biên bản deploy
[`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`](docs/evidence/p7/sepolia-deploy-2026-12-03.txt).
Tra mọi địa chỉ trên https://sepolia.etherscan.io.

## Công nghệ

- **Hợp đồng:** Solidity 0.8.26 (Permit2 dùng 0.8.17), Foundry 1.7.1, Uniswap v4-core, v4-periphery, Universal Router và Permit2 bản chính thức (git submodule ghim phiên bản), Chainlink ETH/USD.
- **SDK:** TypeScript 6.0.3 (strict), viem 2.57.13.
- **Web:** React 19.3.1, Vite 8.3.8, Playwright 1.64.1; host trên Cloudflare Pages.
- **Indexer và API:** Node.js ≥ 22.18 (CI dùng 24.19.0), PostgreSQL 17 với pg 8.23.1; host trên Render (API và worker) và Neon (Postgres), gói miễn phí.
- **Công cụ:** bash và thư viện chuẩn Python 3 cho các bộ kiểm trên Anvil, GitHub Actions với action ghim theo SHA; mọi dependency npm ghim đúng phiên bản kèm lockfile.

## Test và CI

| Bộ test | Kết quả | Chạy ở đâu |
|---|---|---|
| Foundry: unit, fuzz, invariant | 405 đạt, 0 lỗi | CI trên `main` tại `45f4772`, 2026-12-16 |
| Unit test web | 359 đạt, 0 lỗi | CI trên `main` tại `45f4772`, 2026-12-16 |
| E2E trình duyệt web (Playwright) | 148 đạt | CI trên `main` tại `45f4772`, 2026-12-16 |
| Unit test SDK và test SDK trên Anvil | 140 và 4 đạt, 0 lỗi | CI trên `main` tại `45f4772`, 2026-12-16 |
| Unit test indexer | 316 đạt, 0 lỗi | CI trên `main` tại `45f4772`, 2026-12-16 |
| Test PostgreSQL, ABI và Anvil của indexer | 221, 3 và 127 đạt, 0 lỗi | CI trên `main` tại `45f4772`, 2026-12-16 |
| Security Lab (11 kịch bản tấn công) | 11/11 PASS | Anvil 31337 trong CI trên `main` tại `45f4772`, 2026-12-16; trang `/lab` hiện lần chạy 2026-11-25; không phải Sepolia |

Các run CI cho những con số này: Foundry Lab and v4 integration 49804527159 (bộ Foundry chạy hai lần
ở đó, lần hai với `--fuzz-runs 1024`; cả hai lần 405 đạt), Indexer 49804527373,
Indexer Anvil + Security Lab 49804527330.

Bộ test TradeGuard đã được kiểm bằng mutation testing: 7 mutant viết tay cho hook và phần toán của
nó, 6 bị giết, 1 tương đương (`LIQSENTRY_MASTER_SPEC.md` §11.30). Ba tệp test viết sau đó, mỗi tệp
đều được chứng minh là đỏ khi cấy lỗi rồi xanh trên mã thật: `apps/web/test/amount-parse-bound.test.ts`
(2 mutant), `packages/sdk/test/fee-growth-wrap.test.ts` (1) và `apps/web/test/sdk-high-risk-guard.test.ts`
(2); cả 5 đều bị bắt. 5 mutant này nằm ở web và SDK, không ở hook, và log của chúng nằm ngoài repo
này. Security Lab chạy 11 kịch bản trên
một node Anvil local mới, với oracle giả; trang `/lab` hiện báo cáo đó, không phải kết quả trên Sepolia.
Ba workflow sau các badge không phải lúc nào cũng chạy cả ba. Workflow Foundry (`ci.yml`) chạy ở mọi
lần push lên `main` và mọi pull request. Hai workflow indexer chỉ chạy khi lần push lên `main` hoặc pull
request đổi một file nằm trong bộ lọc `paths:` của chúng: `indexer.yml` theo dõi `services/indexer/`,
`packages/sdk/`, `apps/web/`, `infra/docker/` và chính file của nó; `indexer-anvil.yml` theo dõi
`services/indexer/`, các hợp đồng và cách build chúng (`src/`, `lib/`, `foundry.toml`, `remappings.txt`,
`.gitmodules`, `script/local/`, `script/ci/bootstrap.sh`, `script/ci/staged_build.sh`,
`test/integration/v4/helpers/`), các phần của `apps/web` và `packages/sdk` mà test của nó import,
`infra/docker/` và chính file của nó. Danh sách đầy đủ nằm dưới `paths:` trong từng file workflow. Ví dụ:
merge commit `238467e` chỉ đổi tài liệu, và chỉ workflow Foundry chạy trên commit đó. Cả ba workflow
cũng chạy tay được (`workflow_dispatch`). Mỗi workflow chạy gì có trong [`docs/RUNNING.md`](docs/RUNNING.md#ci) (tiếng Anh).

## Tình trạng bảo mật

Mã nguồn mới chỉ được review bởi cùng họ model AI đã viết ra nó. Chưa có review độc lập từ một họ
model khác. Chưa được audit. Phạm vi, tình trạng review và cách báo lỗi riêng tư có trong
[`SECURITY.md`](SECURITY.md); mối đe dọa, giả định và các giới hạn đã chấp nhận có trong
[`THREAT-MODEL.md`](THREAT-MODEL.md).

<a id="known-security-limitations-not-fixed-by-this-repo"></a>
## Giới hạn bảo mật đã biết (repo này không sửa)

- **Hook chỉ kiểm trước swap** (TH-021, TH-049, LIM-05): hook không thấy giá sau swap, nên một swap improving lớn có thể vượt quá giá oracle, và một giao dịch gồm nhiều swap có thể giao dịch một lượng làm lệch thêm vượt M hoặc né bậc phí 30 bps. Đây là thiết kế đã chấp nhận (ADR-0002); xem `src/tradeguard/LiqSentryHook.sol:43-46`.
- **Sandwich cùng chiều qua bậc phí** (TH-024, **OPEN**): kẻ tấn công không phải LP lãi +18,484787 MockUSDC trong fixture ADV-P4-02c (tái lập bằng `forge test --match-test test_ADV_P4_02c -vv`). Một lần review AI trước đó đo được tới 37,67 MockUSDC khi M = 200 bps bằng một proof of concept nằm ngoài repo này; không test nào ở đây in ra con số đó, và số đo được ghi trong Master Spec §8.3.
- **Sandwich trong mức slippage của người dùng** (TH-022): thanh khoản mỏng và mempool công khai cho phép sandwich trong mức chịu đựng của người dùng. Không có biện pháp nào ngoài giới hạn slippage; không có private relay.
- **LP nắm toàn bộ thanh khoản của pool có thể chặn một chiều** (A-07): LP đó có thể đẩy giá lệch khỏi oracle quá M = 200 bps và chặn một chiều swap của mọi người khác (một lần review AI trước đó đo được 216 bps bằng một proof of concept nằm ngoài repo này, ghi trong Master Spec §11.1; test trong repo này, ADV-P4-02b, chỉ kiểm rằng giá bị đẩy quá M); chiều kéo giá về phía oracle luôn đi qua. Đã chấp nhận cho bản demo Sepolia.
- **Hành vi của hợp đồng v4 chính thức mà ứng dụng phải tự xử lý** (có test tái hiện, không vá): operator được duyệt của một LP NFT rút được giá trị của nó về bất kỳ địa chỉ nhận nào (`test/integration/v4/V4PositionManager.t.sol:252`); `setApprovalForAll` gắn với chủ sở hữu nên có hiệu lực lại khi NFT quay về (`test/integration/v4/V4PositionAdversarial.t.sol:145`); chữ ký permit NFT chưa dùng có hiệu lực lại nếu NFT quay về người ký (`test/integration/v4/V4PositionPermit.t.sol:241`); mint vào một hợp đồng không quản lý được NFT có thể khóa vị thế (`test/integration/v4/V4PositionAdversarial.t.sol:381`); subscriber do operator cài có thể chặn thao tác LP của chủ sở hữu cho tới khi chủ unsubscribe (`test/integration/v4/V4PositionSubscriber.t.sol:242`).
- **Các guard về địa chỉ nhận và approval là kiểm tra off-chain, không phải bảo vệ on-chain** (LIM-06): hợp đồng nhận mọi thứ mà một bên được phép mã hóa, nên code gọi thẳng hợp đồng sẽ bỏ qua các guard này. Guard nằm trong SDK (`packages/sdk/src/recipient.ts`, `packages/sdk/src/approvals.ts`) và web (`apps/web/src/app/executor.ts`).

SDK và test chưa bao phủ: token thu phí khi chuyển (fee-on-transfer) và token rebasing; pool native ETH thì SDK từ chối (`packages/sdk/src/config.ts:26`; THREAT-MODEL.md mục 9).

## Trên điện thoại

| Swap ở 360 px | Lab ở 360 px |
|---|---|
| ![Trang Swap trên màn hình điện thoại rộng 360 px](docs/images/10-mobile-swap.png) | ![Trang Lab trên màn hình điện thoại rộng 360 px](docs/images/11-mobile-lab.png) |
| Menu thành hai hàng ô, các thẻ xếp dọc; không có thanh cuộn ngang. | Báo cáo Lab ở cùng độ rộng. |

## Chạy trên máy

Linux x86_64 có git, curl, Python 3, Node.js ≥ 22.18 và Foundry 1.7.1. Mọi lệnh dưới đây chạy trên
máy bạn hoặc một node Anvil local (chain 31337) và không ký gì trên mạng công khai.

Foundry phải đúng bản 1.7.1 (commit `4072e48`). Khi đã có trình cài `foundryup` của Foundry trên `PATH`,
`foundryup --install v1.7.1` cài bản đó và đặt nó làm `forge`, `cast`, `anvil` đang dùng (thay cho bản
bạn đang có; `foundryup --list` liệt kê các bản đã cài, `foundryup --use <phiên bản>` chuyển lại). Sau đó
`forge --version` phải in `Version: 1.7.1`. Nếu `forge`, `cast` hoặc `anvil` là bản khác, `bootstrap.sh`
dừng với exit 3. Đặt `P204_ALLOW_FOUNDRY_DRIFT=1` thì bỏ qua chỗ dừng đó, nhưng có giá: compiler Solidity
vẫn được ghim trong `.tools/`, còn `forge fmt`, trình chạy test, cheatcode và Anvil không còn là bản CI dùng,
nên kết quả đạt hay lỗi trên máy đó ít giá trị hơn, và số test có thể khác các số ở trên.

```bash
script/ci/bootstrap.sh                                          # submodule ghim, compiler có kiểm checksum
export FOUNDRY_OFFLINE=true FOUNDRY_SOLC=$PWD/.tools/solc-0.8.26
script/ci/staged_build.sh                                       # build giới hạn RAM, thời gian xem bên dưới
forge test                                                      # Foundry: unit, fuzz, invariant
(cd services/indexer && npm ci --ignore-scripts --no-audit --no-fund)  # Lab cần package của indexer
script/local/p6_lab_run.sh                                      # Security Lab, 11 kịch bản trên node Anvil mới
(cd apps/web && npm run devstack)                               # Anvil local + stack v4; rồi `npm run dev` trong apps/web
```

Build theo giai đoạn khi build lạnh mất khoảng 14 đến 18 phút trên máy giống các máy đã đo: 822 s trên
runner GitHub-hosted và 1.032 s trên một máy WSL2 khoảng 10 GB RAM (có chương trình khác đang chạy). Máy
nhỏ hơn hoặc bận hơn thì lâu hơn; các lần sau dùng lại `out/`.

Đừng chạy một lệnh `forge build` nguyên khối khi build lạnh: một job compiler có thể dùng hơn 3,8 GB RAM.
Kiểm tra đầy đủ (`script/ci/verify.sh`), các bộ test indexer, demo web local với ví, trang
`/activity` và `/lab`, security header và CI có trong [`docs/RUNNING.md`](docs/RUNNING.md) (tiếng Anh).

## Cấu trúc repo

```
.
├── apps/web/            web React (Vite), unit test và E2E Playwright
├── packages/sdk/        SDK TypeScript/viem: dựng giao dịch, read model, cờ rủi ro
├── services/indexer/    indexer worker Postgres, API chỉ đọc, Security Lab
├── src/
│   ├── tradeguard/      LiqSentryHook, oracle adapter, thư viện toán
│   └── lab/             lab học AMM constant-product
├── test/
│   ├── tradeguard/      test unit, fuzz, invariant, adversarial và vector tham chiếu của hook
│   ├── integration/     hợp đồng v4 chính thức: pool, thanh khoản, router, Permit2, LP NFT
│   ├── invariant/       invariant có trạng thái với ghost model
│   └── lab/             test lab AMM
├── script/
│   ├── ci/              bootstrap, staged build, verify đầy đủ
│   ├── local/           runner và bộ kiểm trên Anvil
│   └── sepolia/         script deploy, fork-check và re-pin cho Sepolia
├── scripts/             công cụ bằng chứng và re-pin
├── docs/
│   ├── deploy/          kế hoạch deploy và runbook
│   ├── evidence/        output lệnh và receipt đã ghi lại
│   ├── images/          ảnh chụp cho README
│   └── RUNNING.md       hướng dẫn chạy local và CI đầy đủ
├── infra/docker/        Postgres cho test
├── lib/                 submodule ghim phiên bản (Uniswap v4, Universal Router, …)
├── SECURITY.md
├── THREAT-MODEL.md
└── NOTICE
```

## Giấy phép

MIT cho code của repo ([`LICENSE`](LICENSE)), trừ các file mang SPDX khác (41 file Solidity là
AGPL-3.0-only); chi tiết ở [`NOTICE`](NOTICE). Các dependency giữ giấy phép riêng của chúng.
