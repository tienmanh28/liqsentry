# LIQSENTRY — MASTER SPECIFICATION

**Tài liệu nguồn duy nhất (Single Source of Truth)** · **Phiên bản nội dung: 2.3-DRAFT** · **Ngày cập nhật: 13/11/2026**  
**Tên file cố định:** `LIQSENTRY_MASTER_SPEC.md`  
**Project workspace đã kiểm tra:** `/home/tienm/blockchain/liqsentry`  
**Trạng thái:** Thiết kế đang hoàn thiện; **chưa phê duyệt G0A/G0B**, chưa có bằng chứng triển khai code.

> **QUY TẮC QUẢN LÝ TÀI LIỆU:** LiqSentry chỉ duy trì **một file đặc tả này**. Mỗi nhiệm vụ thiết kế P0-02, P0-03… cập nhật **đúng phần tương ứng trong file** (theo diff, version/changelog). **Không tạo thêm** `PRODUCT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `THREAT_MODEL.md`, các file ADR riêng, v.v. Tài liệu cũ All-in-One v2.0 và bản PRD riêng được thay thế bằng nội dung hợp nhất này, không cần giữ trong thư mục dự án sau khi đã kiểm tra bản mới. Mã nguồn, CI YAML, `README.md`, `.env.example`, test và bằng chứng chạy tự động là **artifact kỹ thuật**, không phải bản đặc tả song song.

## 0. Document Control — đọc trước khi thực hiện

### 0.1 Thứ tự ưu tiên và phạm vi quyền

1. **Chỉ thị mới nhất của Owner** và giới hạn an toàn luôn có hiệu lực cao nhất.
2. **Quyết định Owner đã ghi `APPROVED` trong §11 / ADR ở §8** mới là quyết định ràng buộc về kiến trúc và bảo mật.
3. Các chương Blueprint, PRD, UX, Work Package dưới đây là **đề xuất kỹ thuật**; nội dung `DRAFT` không tự cấp quyền triển khai.
4. Nội dung lịch sử hoặc mô tả cách làm của bản gốc bị thay thế bởi chính sách **một file** trong §0. Không dùng đường dẫn file đặc tả cũ làm căn cứ yêu cầu agent tạo thêm file.
5. Nếu yêu cầu mâu thuẫn, ghi `OPEN/NEEDS_OWNER_DECISION`; không lặng lẽ chọn một phương án rồi nói đã duyệt.

**Mọi tác vụ chỉ được làm trong phạm vi Owner vừa giao.** Có Master Spec không đồng nghĩa được phép code, init Git, cài dependency, ký, broadcast, deploy, push hay merge.

### 0.2 Cách dùng cho Codex và Claude

- Mở và đọc duy nhất `LIQSENTRY_MASTER_SPEC.md` (đầy đủ các chương liên quan đến task).
- Nhận Task ID riêng từ Owner, xác minh workspace và Git state trước khi làm.
- Khi được phép viết tài liệu, **chỉ sửa các phần Master Spec được giao**; cập nhật log §0.4 và decision status §11; không tạo Markdown đặc tả khác.
- Codex/Claude **luân phiên triển khai và review** theo giao nhiệm vụ; không AI nào mặc định là trưởng nhóm, không giả vờ đã xem báo cáo từ AI kia.
- Không để hai agent sửa cùng một file đồng thời. Dùng patch/diff và Owner xử lý trình tự nếu cùng muốn cập nhật Master Spec.
- Tests/receipts/logs phải là bằng chứng thật, không suy diễn từ lời báo cáo.

### 0.3 Bảng mục lục tài liệu hiện tại

| Chương | Nội dung | Tình trạng |
|---|---|---|
| **§1** | Tầm nhìn, phạm vi, kiến trúc baseline và 8 phase | Baseline DRAFT từ Blueprint v1.0 |
| **§2** | Product Requirements P0-02: personas, FR-001..022, NFR, journeys, acceptance | **Đã hợp nhất — DRAFT, chờ Owner duyệt** |
| **§3** | Frontend & UX, route, wireframe, state machine, FE-AC-01..15 | DRAFT; chưa có code UI |
| **§4** | Phase 0 Work Package: P0-01..P0-10, G0A/G0B | DRAFT; các đường dẫn tài liệu gốc chỉ là tên lịch sử |
| **§5** | Team workflow, engineering guardrails | Đề xuất làm quy tắc vận hành |
| **§6** | P0-03 — System Architecture and Trust Boundaries | **PASS_CANDIDATE ở mức thiết kế — chờ Owner review; decisions còn OPEN** |
| **§7** | P0-04 — Threat Model, Known Limitations, Adversarial Test Plan | **PASS_CANDIDATE ở mức thiết kế — chờ Owner review; chưa executable tests** |
| **§8** | P0-05 — ADR 0001..0005 | PENDING Owner / TODO |
| **§9** | P0-07 — API, Database, Indexer Model | Chưa đặc tả chi tiết / TODO |
| **§10** | P0-08 — Test Strategy & Traceability | Chưa đặc tả chi tiết / TODO |
| **§11** | Decision Register & Phase Status | Mở, chưa được phê duyệt |
| **§12** | Thông tin lưu trữ P0-01 và nguồn tham khảo | P0-01 có hai báo cáo độc lập; chưa có Owner sign-off |

### 0.4 Change Log

| Ngày | Version | Nội dung thay đổi | Sign-off |
|---|---|---|---|
| 12–13/11/2026 | v1.0→v2.0 | Blueprint + FE/UX + Phase 0 workpack, đã gộp vào file All-in-One 1.167 dòng | Baseline DRAFT |
| 13/11/2026 | **v2.1-DRAFT** | Hợp nhất nội dung P0-02 PRD vào cùng **một Master Spec**, làm rõ chính sách không tạo file đặc tả riêng; ghi nhận P0-01 đã có hai báo cáo | **Chưa Owner sign-off** |
| 13/11/2026 | **v2.2-DRAFT** | P0-03: bổ sung §6 architecture, source snapshots, contract/approval/swap/LP/TradeGuard/indexer/FE contracts, sáu Mermaid diagrams, FR traceability và architectural risks; cập nhật §0/§11. Giữ nguyên PRD, tám phase và decision history | **PASS_CANDIDATE / Owner review pending; chưa G0A/G0B** |
| 13/11/2026 | **v2.3-DRAFT** | P0-04: thay placeholder §7 bằng asset/actor/boundary model, 48 threats, 37 adversarial scenarios (36 baseline + 1 conditional), severity/evidence rubric, ba phản ví dụ định lượng, A/B analysis, assumptions/limitations, security traceability và SEC-O queue; cập nhật header/§0/§11 metadata. Giữ nguyên nội dung P0-02/P0-03 và ADR history | **PASS_CANDIDATE / Owner review pending; application tests NOT RUN; chưa G0A/G0B** |

### 0.5 Các vấn đề quan trọng đang mở

- `beforeSwap` chỉ kiểm tra trước giao dịch, không tự bảo đảm giá sau swap nằm trong ngưỡng. Thêm `afterSwap` chỉ là đề xuất cần xác minh kỹ thuật, ADR, Owner approval.
- `Permit2` allowance cho luồng Router/PositionManager phải xác minh exact spender, expiration, signer, cap với release được pin.
- Oracle trên Sepolia, mock/Chainlink, `maxAge`, `maxDeviationBps` và giả định `MockUSDC = 1 USD` chưa được chốt; không quảng bá token mock như USD thật.
- Fee policy 10/30/60 bps, tính theo hướng hay không, phải có phân tích kinh tế và test.
- `token0/token1` do thứ tự địa chỉ quyết định; `sqrtPriceX96`, decimals và rounding phải chuẩn hóa chính xác.
- P0-03 đã đề xuất event/attribution/reorg, LP slippage và lifecycle/error boundaries tại §6; approval và chi tiết API/DB/test executable vẫn OPEN cho nhiệm vụ tương ứng.
- Đã có exact source snapshots theo SHA tại §6.1; chưa có approved dependency lockfile/build, deployment ABI/address verification, frontend implementation hoặc CI evidence.
- P0-04 threat/scenario handoff tại §7 đã được thiết kế; mitigations chưa có executable evidence. SEC-O01..09 liên kết existing ARC/Owner/ADR decisions, không đóng hoặc tự phê duyệt quyết định nào.
- Counterexamples về overshoot, fee/recovery sensitivity và MockUSDC basis tại §7.7 là phân tích định lượng, không là on-chain test/audit/profitability proof. Known Limitations ở §7.2 vẫn là giới hạn bắt buộc công bố.

---

---

## 1. Product Blueprint — phạm vi và 8 phase

> Baseline nguyên lý; các lựa chọn được đánh dấu là đề xuất cho đến khi Owner phê duyệt.

### 1. Tầm nhìn sản phẩm

LiqSentry là ứng dụng DEX **có thể giao dịch thật trên môi trường test**, dựa trên hạ tầng Uniswap v4, tích hợp:

1. **Swap:** single-hop WETH ↔ MockUSDC, cả exact-input và exact-output; quote, price impact, slippage limit, deadline, trạng thái giao dịch.
2. **Liquidity:** tạo pool demo có hook, mint LP position (v4 PositionManager), tăng/giảm thanh khoản, collect fees, xem vị thế theo khoảng giá.
3. **TradeGuard:** một Uniswap v4 `beforeSwap` hook viết riêng để kiểm tra oracle validity, kiểm soát hành vi khi giá lệch lớn, và áp dụng **deviation-adaptive LP fee** theo quy tắc công khai.
4. **Auditability:** lịch sử swap/LP, các metrics có nguồn gốc rõ, tx hash, chain ID, trạng thái xác minh, log và dashboard.
5. **Security Lab:** mô phỏng lỗi oracle / sai hướng giao dịch / price deviation / slippage trong môi trường Anvil cô lập và đối chiếu kết quả test.

**Không tuyên bố:** “MEV-proof”, “anti-sandwich 100%”, “oracle chống thao túng tuyệt đối”, “audited”, hay “production ready”. Các tuyên bố về security chỉ được phép mô tả bằng test + giả định + giới hạn cụ thể.

#### Người dùng và use cases
- Trader: kết nối ví, kiểm tra quote và guard status, swap, xem receipt và history.
- Liquidity provider: mở, theo dõi, điều chỉnh, đóng LP position và thu phí.
- Reviewer/nhà tuyển dụng: tái hiện cùng một fixture, đọc code/test/evidence và thấy vì sao giao dịch được chấp nhận hoặc bị từ chối.

#### Thước đo hoàn thành v1
- **8/8 phase đạt PASS** dựa trên bằng chứng lưu lại và Owner sign-off.
- Có thể tự dựng môi trường từ README trên máy sạch, sử dụng mock token; local E2E có ít nhất một hành trình swap và một hành trình LP.
- Trên Sepolia, trình diễn ít nhất một swap thành công, một giao dịch bị guard từ chối, và một vòng đời LP (nếu có hạ tầng testnet phù hợp); tx thật phải trích block explorer.
- Không có lỗi Critical/High chưa xử lý trong phạm vi đã công bố; tồn tại `§7.2 (Known Limitations) của Master Spec`.
- Owner giải thích được luồng `UniversalRouter -> PoolManager -> LiqSentryHook`, tính toán fee, giả định oracle và một adversarial test mà không lệ thuộc AI.

---

### 2. Ranh giới phạm vi / cân bằng độ khó với TrustLaunch

#### IN-SCOPE v1 — phải làm
- Một blockchain local Anvil (trong suốt quá trình), một blockchain demo public Ethereum Sepolia ở phase cuối.
- Một **pool v4 custom hook** duy nhất, cặp WETH / MockUSDC với 18 / 6 decimals. Dùng giá/oracle mô phỏng với lời cảnh báo rõ ràng cho token mock.
- Swap exact-input + exact-output, **single-hop**; approvals với phạm vi tối thiểu cần thiết (Permit2 nếu được tích hợp/kiểm thử đúng; không bắt buộc signature permit phức tạp trong v1).
- LP concentrated liquidity: mint position, increase, decrease, collect; hiển thị tokenId, tick range và trạng thái in/out of range.
- 1 hook `beforeSwap`: oracle freshness/validity + cơ chế direction-aware guard + fee override (không sử dụng return-delta permissions).
- Frontend React + TypeScript + wagmi + viem, UX lỗi minh bạch, không tự động ký.
- Indexer đơn giản, đọc on-chain events, hỗ trợ replay/dedup/reorg tối thiểu và hiển thị data source.
- Security tests + Security Lab chạy local, GitHub Actions, tài liệu/ADR/PR.

#### OUT-OF-SCOPE v1 — không âm thầm thêm
- Tự viết bản sao đầy đủ Uniswap v4 hoặc phát triển một AMM production mới.
- Multi-hop routing, limit orders, cross-chain, flash loans, MEV relay/private mempool, arbitrary token listing, permissionless pool factory UI.
- DAO/governance token, staking, yield farming, NFT marketplace, tokenomics, referrals.
- Production mainnet deployment, quản lý tiền thật, đăng ký thương hiệu, chứng nhận audit.
- AI trading signals/AI quyết định mức phí (không có lợi ích đã chứng minh; tăng rủi ro).

#### Phần học thêm có giới hạn
`labs/amm-math` chỉ là **sandbox mô hình `x*y=k`**: swap formula + fee + rounding + fuzz tests, không deploy, không tích hợp vào main DEX. Mục đích là chứng minh tự hiểu nền tảng AMM, tuyệt đối không biến thành dự án DEX thứ hai.

---

### 3. Kiến trúc chuẩn (tránh vibe coding)

```text
User Wallet (MetaMask / EIP-1193)
     |
React/Vite/TypeScript + wagmi/viem
     |---- readonly calls: StateView / Quoter / chain client
     |---- execute swaps: Uniswap Universal Router (+ Permit2 allowance, khi dùng)
     |---- manage LP: v4 PositionManager
     |
Uniswap v4 PoolManager ---- LiqSentryHook (beforeSwap only)
                                     |
                              PriceOracleAdapter
                           (Mock local/testnet v1)
     |
Ethereum logs / receipts
     |
Event indexer (Node.js/TS/PostgreSQL) -> API -> UI History / Analytics

Security Lab: isolated Anvil + reproducible fixtures + no real funds
```

#### Nguồn code và ownership
| Thành phần | Cách làm | Trách nhiệm |
|---|---|---|
| PoolManager / Universal Router / PositionManager / Permit2 | Dùng chính thức từ Uniswap, pin version/commit | AI + Owner đọc tài liệu và xác minh địa chỉ/version |
| `LiqSentryHook.sol` | **Tự triển khai** dựa trên interfaces chuẩn | Owner nắm toàn bộ logic; Codex hỗ trợ code; Claude audit-review |
| `PriceOracleAdapter.sol` | Tự triển khai (interface rõ; mock test fixture) | Owner nắm assumptions/precision |
| `DeviationFeePolicy` | Logic thuần/pure, test độc lập | Owner tự viết ít nhất một test định lượng |
| Web UI, indexer, CI | Custom implementation | Codex implement, Claude review, Owner nghiệm thu |

#### API/service decisions
- Frontend chỉ build calldata giao dịch, ví giữ private key; server **không giữ token hoặc ví của người dùng**.
- Backend chỉ index/trả dữ liệu công khai; **không là authority** để cấp phép thực thi swap.
- Contract, chain state và tx receipt là source of truth. Indexer có thể lag, phải hiển thị `indexedBlock` / tình trạng đồng bộ.
- Pin dependencies bằng lockfile, Solidity compiler theo tương thích Uniswap v4 (không mặc định nâng version chỉ để “mới”).

---

### 4. Đặc tả TradeGuard (phần tạo khác biệt)

#### 4.1 Giả định và ranh giới bảo mật
- Pool demo sử dụng **MockUSDC không có bảo chứng 1 USD**. Oracle ETH/USD và giả định 1 MockUSDC = 1 USD **chỉ là fixture minh họa**. Không được quảng bá rằng oracle kiểm soát được giá trị kinh tế thực của token mock.
- Trước khi tính đến token thật, phải xác nhận source giá đáng tin của **cả hai tài sản**, decimals và heartbeat trên **đúng chain**.
- Chainlink Data Feed chỉ cung cấp dữ liệu theo các round cập nhật; phải kiểm tra `answer > 0`, `updatedAt != 0`, không ở tương lai, age <= `maxAge`, cấu hình decimals chuẩn. Không giả định oracle luôn mới.
- So sánh giá yêu cầu normalize decimals của hai token (WETH=18, MockUSDC=6) và decimals oracle; sử dụng full-precision `mulDiv` / fixed-point để tránh overflow, loss of precision, đặc biệt khi thao tác `sqrtPriceX96`.
- Không dùng spot price của chính pool làm **nguồn sự thật duy nhất** để quyết định nó có an toàn không.
- Chỉ pool đúng `PoolKey` / pair đã cấu hình mới được hook xử lý; unknown pool bị reject. Hook phải xác minh caller đúng `PoolManager` theo interface/base hook.

#### 4.2 Oracle sanity checks — normative
- `BAD_PRICE`: oracle answer <= 0 => reject swap.
- `STALE_PRICE`: timestamp ngoài `maxAge` => reject swap.
- `FUTURE_TIMESTAMP` hoặc `NO_TIMESTAMP` => reject swap.
- `UNSUPPORTED_POOL` => reject swap.
- Invalid decimals, wrong quote orientation hoặc overflow => reject swap có lý do chính xác; không silent fallback sang giá 0 hoặc default không an toàn.
- **LP operations KHÔNG phụ thuộc trạng thái oracle**. Khi feed stale vẫn phải giảm/rút thanh khoản (và collect fees theo semantics protocol); kiểm thử điều này.

#### 4.3 Direction-aware divergence guard — normative
- Đo `deviationBps` giữa **giá spot pool trước swap** và giá oracle tham chiếu; `maxDeviationBps` là tham số cấu hình bất biến trong bản đầu.
- Khi `deviationBps <= maxDeviationBps`: cho phép swap nếu các check khác hợp lệ.
- Khi `deviationBps > maxDeviationBps`:
  - Nếu hướng giao dịch có xu hướng **đưa giá về gần giá tham chiếu**: cho phép (vẫn phải tuân thủ slippage + router safety).
  - Nếu hướng giao dịch có xu hướng **đẩy giá xa tham chiếu**: revert bằng custom error.
- **CẢNH BÁO:** hướng giao dịch không đảm bảo giá sau swap vẫn nằm trong ngưỡng; có thể overshoot. V1 chỉ chứng minh chặn trường hợp `beforeSwap` cụ thể, không hứa giới hạn post-swap. Nếu muốn giới hạn sau swap phải thêm `afterSwap` với spec + review + test riêng (ADR), không giả định tự động.
- Kiểm tra kỹ `zeroForOne` và định nghĩa `sqrtPriceX96` theo **currency1/currency0**; viết test cho cả hai hướng.
- Guard chỉ áp dụng với pool được phép, không có cơ chế arbitrary asset listing.

#### 4.4 Deviation-adaptive LP fee — normative
- V1 điều chỉnh **LP fee** bằng v4 dynamic fee override trong `beforeSwap`. Đây là fee theo **độ lệch với oracle**, **không phải** volatility estimator / market prediction.
- Fee example cho fixture: deviation <= 50 bps => **10 bps**; (50, 200] bps => **30 bps**; > 200 bps => **60 bps**. Các tham số cần chuẩn hóa đúng đơn vị `uint24` fee units của Uniswap v4 (1 bps = 100 units).
- Nếu giao dịch có hướng giảm sai lệch lớn, chính sách có thể ưu đãi lower-tier fee để không làm tê liệt arbitrage. Phải quy định cụ thể trong ADR/logic/test **trước khi code**.
- Không có hook token custody / delta accounting / tùy tiện thu protocol fee. Chỉ có LP fee override; **không yêu cầu** `beforeSwapReturnDelta` hay `afterSwapReturnDelta`.
- Dynamic fee là tính chất của pool được chọn lúc khởi tạo; hook permission flags phải khớp địa chỉ triển khai (CREATE2/HookMiner), test giá trị bits và PoolKey.
- Must-test: cả ba threshold boundaries (49/50/51, 199/200/201 bps), fee 10/30/60 bps, price-improving vs price-worsening, decimals, rounding, integer overflow, stale oracle. Một mức giá có thể bị thao túng trong pool; tài liệu phải đánh giá kinh tế việc tính fee theo độ lệch.

#### 4.5 Operational boundary
- V1 ưu tiên immutable parameters / không có emergency admin key có thể giữ tiền. Nếu cần thay đổi tham số, phải thiết kế giao thức governance/timelock riêng qua ADR; không tự ý thêm `onlyOwner` có quyền đổi oracle đột ngột.
- Pool key/hook bất biến khi pool đã tạo: không hứa nâng cấp hook trực tiếp cho pool cũ.
- Không hiển thị “Safe” hoặc điểm an toàn tuyệt đối. UI chỉ hiển thị “oracle fresh / stale”, “deviation x bps”, “trade restriction reason”, “quote refreshed at block ...”.

---

### 5. Frontend: hành trình bắt buộc và UX

#### Màn hình tối thiểu
1. **Swap:** connect/disconnect wallet, network badge, token selector 2 token, amount, balance, exact input/output toggle, quote/impact/fee/slippage/min received or max input/deadline, approve, execute, status (pending/success/reverted), explorer link.
2. **Pool / Liquidity:** xem pool WETH/MockUSDC, giá/tick, liquidity, mint LP position với tick range preset, increase/decrease/collect và trạng thái NFT/tokenId.
3. **History & Analytics:** recent swaps, LP actions, volume/fees (phải ghi phương pháp tính), indexed block, link transaction.
4. **TradeGuard Panel:** oracle status, deviation tier, fee tier, lý do cảnh báo/chặn.
5. **Security Lab:** các scenario local, có expected vs actual và test output; tách hoàn toàn khỏi signing UI.

#### UX acceptance rules
- Trạng thái wrong-chain / no-wallet / insufficient-balance / allowance-needed đều có xử lý rõ.
- Số tiền tính bằng bigint/fixed-point; không dùng JS floating point để tạo calldata.
- Không default unlimited approval nếu không có giải thích; approve cần rõ spender, token, giới hạn, revoke path/documentation.
- Quote lấy từ đường đọc hợp lệ (Quoter/StateView hoặc mô hình tương đương đã kiểm chứng); không tự tính `x*y=k` để báo giá cho concentrated liquidity v4.
- Quote được đánh dấu stale khi pool state thay đổi hoặc vượt TTL; phải refresh trước khi ký.
- Display transaction source local/testnet; không fake hashes và không đánh đồng mock simulation với on-chain confirmed.

---

### 6. Phases, deliverables và acceptance gates

**Quy tắc chung:** Phase chỉ `PASS` khi (a) đủ chức năng; (b) chạy check/negative test; (c) lưu evidence; (d) Claude review có kết luận; (e) Owner approve. Nếu thiếu: `PARTIAL` hoặc `BLOCKED`, tuyệt đối không tự gắn PASS.

#### PHASE 0 — Design Freeze & Repo Foundation
**Mục tiêu:** Chốt phạm vi, mô hình threat và chuẩn vận hành trước khi code.

**Xây dựng:**
- `§2 (PRD) của Master Spec`: use cases; in/out of scope; Definition of Done.
- `§6 (Architecture) của Master Spec`: boundaries, call flow, keys, data dependencies.
- `§7 (Threat Model) của Master Spec`: actors, trust assumptions, oracle failures, sandwich/slippage, price manipulation, replay, compromised frontend, indexer reorg.
- `§8 (ADR Register) của Master Spec / 0001-uniswap-v4-vs-own-amm.md`, `0002-oracle-and-guard-policy.md`, `0003-fee-policy.md`.
- Monorepo skeleton (`apps/web`, `contracts`, `services/indexer`, `labs/amm-math`), pinned lockfiles, Foundry/TS config, lint/typecheck/CI smoke workflow.
- `LIQSENTRY_MASTER_SPEC.md` §5: AI roles, approval boundaries, ownership, evidence (không tạo file agent policy riêng).

**PASS khi:** các sơ đồ, acceptance matrix, threat scenarios có chủ sở hữu; `forge build`, `typecheck`, `lint` và skeleton CI đều PASS; không có deploy/broadcast; Owner duyệt 3 ADR.

**FAIL/BLOCKED khi:** thiếu chính sách oracle hoặc không xác định semantics fee/permission bits.

#### PHASE 1 — AMM Fundamentals Lab (chỉ lab, không production)
**Mục tiêu:** Chứng minh tư duy AMM thay vì chỉ gọi Uniswap API.

**Xây dựng:**
- Mô-đun toán constant-product `x*y=k` với phí; quote exact-input; mô phỏng thay đổi reserves và rounding (độc lập với v4).
- `labs/amm-math/README.md` giải thích formula, ảnh hưởng liquidity và price impact, giới hạn của mô hình v2.
- Unit + fuzz: zero reserves, zero input, extreme ratios, rounding, invariant nondecreasing `k` theo mô hình fee, và phép toán không underflow/overflow.

**PASS khi:** test đạt; Owner giải thích được `amountOut`, khác biệt fee vs price impact và vì sao không dùng công thức v2 cho v4 LP.

**Không mở rộng:** không viết factory/pair/router v2 hoàn chỉnh và không deploy lab.

#### PHASE 2 — Uniswap v4 Local Swap Backbone
**Mục tiêu:** Tạo và giao dịch một pool **baseline v4 không hook** trên Anvil, kiểm chứng router/quote/allowance.

**Xây dựng:**
- Local deploy/integration với official v4 core/periphery + WETH / MockUSDC 18/6; seed deterministic balances.
- Script tạo pool (currency sorting đúng, dynamic fee strategy sẽ áp dụng vào pool hooked ở Phase 4); baseline pool dùng để hiểu integration.
- Swap single-hop exact-input & exact-output qua Universal Router, quote và receipt, approve/Permit2 (nếu chọn theo ADR), token balance diff.
- Error decoding và documentation `how to reproduce`.

**PASS khi:** test hai hướng swap, exact input/output, insufficient allowance, slippage min/max, deadline expired, wrong pool/currency, amount=0; script fresh local run lặp lại được; tất cả receipt/decimals được kiểm tra.

**Không mở rộng:** không triển khai custom swap router hoặc mainnet.

#### PHASE 3 — Concentrated Liquidity Lifecycle
**Mục tiêu:** LP v4 thực sự hoạt động, không chỉ hiển thị một con số.

**Xây dựng:**
- Dùng PositionManager để mint NFT LP, chọn tick range hợp lệ, increase/decrease và collect.
- Read position ownership/tokenId/tickLower/tickUpper/liquidity, normalize token units, rounding.
- 2 LP addresses, 2 range presets; thay đổi giá qua swaps và chứng minh in-range/out-of-range.

**PASS khi:** end-to-end cycle `mint -> swap -> increase -> decrease -> collect` thành công; quyền sở hữu NFT được kiểm tra; người không có quyền không thể điều chỉnh position; nhánh out-of-range được test; balance không âm / không có token bị giữ ngoài dự tính ở app contracts.

**Ghi chú:** Phase 3 chạy trên baseline pool; hooked pool ở Phase 4 phải tái chạy các luồng LP để xác nhận tương thích.

#### PHASE 4 — LiqSentryHook + PriceOracleAdapter (signature feature)
**Mục tiêu:** Triển khai pool **mới** gắn hook và policy minh bạch.

**Xây dựng:**
- `LiqSentryHook.sol` và `MockPriceOracleAdapter.sol`, `FeePolicy.sol` (có thể làm thư viện).
- `beforeSwap` hook: oracle validity, oracle/pool price deviation, allowed direction, dynamic fee override.
- Tạo **hooked pool mới** với dynamic fee flag và hook permissions hợp lệ; không gắn hook retroactively vào baseline pool.
- Custom errors, events nếu phù hợp, docs ghi oracle giả định local.
- So sánh before/after swap, kiểm tra fee executed và balances; LP lifecycle trên hooked pool.

**PASS khi:**
- Tất cả các case oracle stale / zero / negative / future / unsupported pool revert đúng custom error.
- `deviation > threshold` + worsening direction bị reject; improving direction được cho qua trong phạm vi quy tắc; threshold fee boundaries PASS.
- Cả hai hướng `zeroForOne`; 18/6 decimals; exact-input và exact-output; multi-swap cùng tx chỉ yêu cầu nếu supported, không tự claim.
- Oracle stale không khóa đường giảm LP/collect; hook không giữ tài sản; không dùng return-delta perms.
- Có ít nhất 1 fuzz và 1 invariant nhóm guard; security review xem threat model, admin surfaces, CREATE2 flags, rounding.

**BLOCKED khi:** không giải thích được hướng giá, normalize units, oracle assumptions hoặc hook permission bits.

#### PHASE 5 — Web3 Frontend & UX Integration
**Mục tiêu:** Người dùng ngoài repo có thể tự thao tác từ UI.

**Xây dựng:**
- React/Vite/TS/Tailwind, wagmi/viem; 4 trang Swap, Liquidity, History shell, Guard Panel.
- Exact input/output, amount parsing bigint, quote refresh, fee/slippage/price impact rõ, wallet state và receipt link.
- LP mint/increase/decrease/collect, whitelist token local, allowance/rejection handling.
- UI cảnh báo oracle test fixture và hạn chế “not audited / testnet only”.

**PASS khi:** Playwright chạy local với ví thử nghiệm qua môi trường E2E phù hợp (hoặc fixture có ghi rõ mock boundary): connect -> approve -> swap -> receipt, mint -> modify -> collect. UI hiển thị custom error và xử lý offline/wrong-chain/rejected signature; không có silent success khi tx revert.

**Không được:** gọi UI mock thành “live confirmed”; tự ý export/import seed phrase thật.

#### PHASE 6 — Indexer, Analytics & Security Lab
**Mục tiêu:** Dashboard có bằng chứng on-chain và demo được attack scenarios.

**Xây dựng:**
- Node.js/TS + PostgreSQL indexer cho swap/LP logs theo chain ID / Pool ID; replay-safe, dedup by `(chainId, transactionHash, logIndex)`; rollback khi reorg trong cửa sổ đã định (configurable confirmation depth).
- Data API + UI history; các số liệu volume/fees/tổng LP phải ghi `methodology` và giới hạn, không claim TVL USD nếu không có price source đáng tin.
- Security Lab local: 4 scenario (normal swap, stale oracle, price-worsening blocked, improving swap allowed) + 1 scenario slippage revert.
- Script chạy Anvil cô lập, evidence test + tx receipts + state deltas.

**PASS khi:** restart indexer không duplicate; replay from genesis/checkpoint được; xử lý simulated reorg hoặc test mock reorg; API không trả sai pool; Security Lab có expected-vs-actual, mọi scenario tái lập được trên máy sạch; đủ test negative case.

**Không được:** chạy attack harness trên mainnet/testnet RPC công khai hoặc sử dụng ví thật.

#### PHASE 7 — Security Hardening, CI & Sepolia Demo
**Mục tiêu:** Hoàn thiện portfolio mức nghiêm túc, demo testnet có chứng cứ.

**Xây dựng:**
- CI: `forge fmt --check`, `forge build`, `forge test -vvv`, fuzz/invariants, Slither (với xử lý false positive), `pnpm lint`, `pnpm typecheck`, `pnpm test`, Playwright E2E, indexer integration tests.
- Review threat model, known limitations, pinned dependencies, licenses, contract verification, project README and architecture diagrams.
- Sepolia deployment plan: chain ID, RPC, bytecode hash, versions, expected CREATE2 hook address, funding/gas cap, exact tx list, owner checklist, dry-run first.
- **Chỉ sau Owner approval cụ thể:** deploy hook, tạo hooked pool, seed tài sản test, swap/LP demo; lưu tx hashes + explorer links + verified source.
- Portfolio docs: walkthrough 3–5 phút, 3 technical deep-dives (fee policy, oracle risk, indexer replay), `AI_ASSISTANCE.md` và interview notes.

**PASS khi:** green CI on protected branch/PR; không Critical/High unresolved trong phạm vi tự review; full reproduction từ README; 3 testnet evidences (successful swap, guard rejection, LP lifecycle); explorer links thật, gas receipts thật; Owner demo và tự trả lời được ít nhất 8/10 câu hỏi phỏng vấn chuẩn đã liệt kê.

**BLOCKED khi:** yêu cầu owner ký mà chưa phê duyệt; thiếu RPC/testnet gas; audit findings chưa xử lý; failed CI. Nếu testnet bị hạn chế, báo `PARTIAL` với local proofs, không ghi PASS giả.

---

### 7. Test & Security Matrix (chuẩn tối thiểu)

| ID | Thành phần | Positive | Negative / adversarial | Bằng chứng |
|---|---|---|---|---|
| SW-01 | Exact input | 2 hướng swap success | minOut vượt thực tế => revert | Token balance delta / receipt |
| SW-02 | Exact output | nhận đủ output | maxIn quá thấp => revert | Balance + quote consistency |
| SW-03 | Router safety | deadline hợp lệ | expired deadline, insufficient allowance | Revert selector |
| LP-01 | NFT position | mint/increase/decrease/collect | unauthorized position modification | Owner/tokenId/liquidity state |
| LP-02 | Tick range | in-range and out-of-range | invalid tick spacing / reversed ticks | Validated revert |
| OR-01 | Oracle | positive recent valid value | 0, negative, stale, future, invalid decimals | Custom error tests |
| GD-01 | Guard | within deviation allow | worse-direction beyond limit reject | Before state & error |
| GD-02 | Recovery | improving-direction beyond limit allow | wrong `zeroForOne` assumptions | Both directional tests |
| FE-01 | Fee override | 3 tiers applied | at every boundary + invalid fee | Actual executed fee evidence |
| SEC-01 | State & funds | no hook custody | unauthorized writes, bad pool, rounding extremes | Fuzz/invariant + static scan |
| IDX-01 | Indexer | chain events appear correctly | duplicate/restart/reorg | DB constraints/replay tests |
| UI-01 | UI | full swap and LP paths | chain wrong, reject signature, stale quote, reverted tx | E2E transcript |

#### Invariants nên viết (chỉ xác nhận sau khi formalize)
- Hook không trực tiếp custody ERC-20 / native ETH sau normal paths (trừ trường hợp bắt buộc của protocol đã được giải thích).
- LP position luôn gắn với owner được PositionManager xác nhận; app không thể thực thi thay owner không có ủy quyền.
- Mọi swap khi oracle invalid bị reject đối với **hooked pool**.
- Fee override luôn nằm trong 3 tier đã thiết kế; không tạo negative hoặc overflow fee.
- Giao dịch revert không làm đổi balances/state on-chain (atomicity).
- Indexer read model idempotent sau replay.

**Lưu ý:** Không biến những phát biểu không đúng thành invariant. Viết proof hoặc counterexample rồi mới khẳng định. Ví dụ `k` không phải bất biến đơn giản của concentrated liquidity v4.

---

### 8. Agent workflow: Owner / Codex / Claude / ChatGPT

#### Vai trò và nguyên tắc
- **Owner (người dùng)**: Product Owner + Tech Lead. Duyệt ADR, chọn phạm vi, xác nhận PASS, duyệt các thay đổi Git/chain nhạy cảm. Phải đọc/hiểu các phần core.
- **ChatGPT**: Architect/Mentor — phản biện và sửa spec, thiết kế acceptance & interview questions; không làm authority on-chain.
- **Codex**: Implementation Engineer — đề xuất kế hoạch và PR nhỏ, tự chạy test và tạo evidence; không tự ý mở rộng scope.
- **Claude**: Independent Reviewer — đọc diff/requirements/test outputs, tìm bugs, viết repro & review; review độc lập không chỉ đọc báo cáo do Codex tự chấm.

#### Quy trình mỗi phase (bắt buộc)
1. Owner giao **một phase** hoặc một subtask có ID; Agent đọc blueprint + repo state (`pwd`, `git status`, HEAD, remote).
2. Codex lập plan gồm files change, risks, test matrix, non-goals; nếu thay đổi kiến trúc phải có ADR chờ Owner.
3. Tạo branch riêng `feat/pN-short-name` từ baseline được duyệt, không commit lên main trực tiếp.
4. Implement nhỏ, format/lint/unit/integration test; lưu command/output and report; không giả lập logs.
5. Claude review diff và ít nhất một case đối nghịch; phân loại Critical/High/Medium/Low với line location, severity rationale.
6. Codex sửa issue; chạy test lại và ghi resolution.
7. Owner kiểm tra test/evidence, hỏi hiểu biết, quyết định `PASS`, `PARTIAL`, `BLOCKED` hoặc `FAIL`.
8. Chỉ với sự cho phép của Owner mới push, mở PR, merge hoặc deploy; không coi việc “review PASS” là quyền merge.

#### Evidence bundle chuẩn
Mỗi phase có `docs/evidence/P<N>/` gồm:
- `CHECKPOINT.md` — date, branch, exact HEAD SHA, scope, completed/incomplete, blockers.
- `COMMANDS.md` — câu lệnh/phiên bản, exit status và output vị trí log.
- `TEST-RESULTS.md` — test paths, summary, negative cases, limitations.
- `REVIEW.md` — Claude findings / resolutions; link PR hoặc diff.
- `OWNER-DECISION.md` — Owner disposition, thời điểm, PASS/PARTIAL/BLOCKED/FAIL.
- `SEPOLIA-RECEIPTS.md` — **chỉ** tạo khi có transaction thật, chain ID và explorer links.

#### Bắt buộc phân biệt trạng thái
- `PASS`: hoàn chỉnh, có bằng chứng và được Owner chấp thuận.
- `PARTIAL`: có kết quả nhưng chưa đạt toàn bộ AC.
- `BLOCKED`: thiếu dependency/permission/RPC/oracle source đáng tin.
- `FAIL`: AC bị vi phạm.
- `SKIPPED`: có lý do cụ thể và Owner đồng ý bỏ/đổi phạm vi.

---

### 9. Repo đề xuất

```text
liqsentry/
├── README.md
├── pnpm-lock.yaml
├── apps/
│   └── web/                  # Vite/React/TS, wagmi, viem
├── contracts/
│   ├── src/
│   │   ├── LiqSentryHook.sol
│   │   ├── oracle/
│   │   └── libraries/
│   ├── test/                 # unit, fuzz, invariant, integration
│   ├── script/
│   └── foundry.toml
├── services/
│   └── indexer/              # Node/TS/Postgres
├── labs/
│   └── amm-math/             # pure learning sandbox, not production
├── e2e/                      # Playwright
├── LIQSENTRY_MASTER_SPEC.md   # single source of truth, including ADR & limitations
├── docs/
│   └── evidence/           # logs/receipts/screenshots, KHÔNG phải spec bổ sung
└── .github/workflows/ci.yml
```

#### Công nghệ v1
- **Contracts:** Solidity compiler version tương thích v4 pinned, Foundry, Uniswap v4-core & v4-periphery, OpenZeppelin utilities chọn lọc; Slither.
- **Frontend:** React, TypeScript, Vite, Tailwind, wagmi, viem, TanStack Query.
- **Data:** Node.js / TypeScript, PostgreSQL; `ethers` không cần dùng song song với viem khi không có lý do.
- **Testing:** Forge unit/fuzz/invariant, integration on Anvil, Playwright, GitHub Actions.
- **Networks:** Anvil first; Ethereum Sepolia demo last; no mainnet.

Không tự động chạy `npm install latest` hoặc sửa compiler/solidity spec khi chưa đánh giá breaking changes. Mọi external dependency phải pin và ghi license. Nhớ kiểm tra deployment addresses theo chain **ngay trước khi deploy** thay vì hardcode dữ liệu cũ.

---

### 10. Definition of Done, STOP conditions & change control

#### Global Definition of Done
- Functional AC thực thi đúng trên môi trường đã khai báo (local / Sepolia).
- Unit, integration, fuzz/invariant và E2E tương ứng phase đều PASS; `git status`/HEAD/branch được ghi.
- Lỗi nghiêm trọng được sửa hoặc ghi BLOCKED; không bỏ test chỉ để CI xanh.
- Người khác clone repo, dựng local bằng hướng dẫn và tái hiện được case core.
- Documented assumptions, limitations, risks và dependencies; PR nhỏ và dễ audit.
- Owner hiểu code và giải thích được security guarantee **và cả những gì dự án không bảo đảm**.

#### STOP ngay khi
- Agent cần private key/seed phrase hoặc phải ký/broadcast/deploy/merge vượt quyền.
- Có deviation từ spec ảnh hưởng tài sản, hooks, permissions, fee policy, chain, token selection.
- Có test đỏ chưa tìm được lý do; oracle source không hợp lệ; security finding Critical/High; dấu hiệu secret rò rỉ.
- Có yêu cầu tiêu tiền testnet vượt cap do Owner duyệt; account/network khác với manifest; không thể xác minh exact tx.

#### Change control
Bất kỳ thay đổi về pool/token/chain, oracle adapter, guard direction logic, fee thresholds, safety guarantees, hooks permissions, token custody hoặc ký/broadcast đều cần:
1. ADR mới nêu option + tradeoff + migration + security impact.
2. Test update với expected results.
3. Claude review.
4. Owner approve bằng lời rõ ràng **trước khi triển khai**.

---

### 11. Interview readiness checklist

Owner phải tự trả lời (không tra AI ngay trong buổi mock interview):
1. Constant-product v2 khác concentrated-liquidity v4 như thế nào?
2. Vì sao dùng Universal Router + PositionManager thay vì gọi PoolManager trực tiếp?
3. `beforeSwap` và hook permission bits/CREATE2 hoạt động thế nào?
4. Làm sao normalize `sqrtPriceX96` và decimals 18/6?
5. Oracle mới/cũ ảnh hưởng giao dịch, LP withdrawal thế nào?
6. Khi giá pool lệch oracle, vì sao không chặn cả hai hướng arbitrage?
7. Fee override dựa trên lệch giá có thể bị khai thác thế nào?
8. Exact-input/exact-output khác nhau về limit bảo vệ người dùng ra sao?
9. Reorg có thể khiến indexer đếm trùng volume thế nào?
10. Nêu một test mà Claude/Codex từng bỏ sót và cách Owner phát hiện hoặc tự sửa.

---

### 12. References (kiểm chứng ngày 2026-11-12)
- Uniswap v4 Hooks: https://developers.uniswap.org/docs/protocols/v4/concepts/hooks
- Uniswap v4 Security Framework: https://developers.uniswap.org/docs/protocols/v4/security
- Uniswap v4 Dynamic Fees: https://developers.uniswap.org/docs/protocols/v4/concepts/dynamic-fees
- Uniswap v4 Swapping: https://developers.uniswap.org/docs/protocols/v4/guides/swapping/swapping
- Uniswap Universal Router: https://developers.uniswap.org/docs/protocols/universal-router/overview
- Uniswap v4 Deployments: https://developers.uniswap.org/docs/protocols/v4/deployments
- Chainlink Data Feeds: https://docs.chain.link/data-feeds/overview

---

### 13. Final owner acceptance form (dùng cho từng phase)

```text
Project: LiqSentry
Phase / task ID:
Target baseline HEAD:
Implemented HEAD:
Scope approved:
Changed files:
Tests and exact commands:
Positive cases:
Negative/adversarial cases:
Known limitations:
Unresolved findings (severity):
Claude review verdict:
Evidence links/paths:
On-chain actions performed? (Y/N + chain + hashes):
Owner disposition: PASS / PARTIAL / BLOCKED / FAIL
Owner approval date:
Next permitted action:
```

**Chú thích:** Đặc tả này ưu tiên kiểm chứng chất lượng hơn số lượng features. Nếu điều kiện kinh tế của oracle giả định không chứng minh được trên Sepolia, dừng ở claim “testnet demonstration with mock pricing”, không được tuyên bố protected trading với token thật.

---

## 2. P0-02 — Product Requirements

> Nội dung PRD đã được nhập đầy đủ từ bản DRAFT; mọi FR/NFR là proposed acceptance, không phải bằng chứng triển khai.

### 1. Executive product brief

**LiqSentry** — *A Security-Aware Decentralized Exchange*. Một DEX demo non-custodial tích hợp **Uniswap v4** trên Anvil và Ethereum Sepolia, với **một pool sản phẩm** WETH/MockUSDC (18/6 decimals), giao diện swap + concentrated liquidity, và **TradeGuard hook tự phát triển** giúp minh bạch giới hạn giá, sự hợp lệ của oracle và chính sách phí LP.

**Product differentiation:** Không phải clone giao diện Uniswap hay AMM production tự viết. Tập trung vào behavior được kiểm chứng, nguồn dữ liệu có xuất xứ, demo những tình huống tấn công trên mạng **local** và khả năng trình bày quyết định kỹ thuật trong phỏng vấn.

**Success criterion:** Người xem tự dựng môi trường local, hoàn thành hành trình swap và LP bằng on-chain execution, hiểu vì sao giao dịch được thực thi / từ chối, tra lại evidence và nhìn thấy giới hạn thật sự của TradeGuard. Sepolia là demo mock assets, không phải chứng nhận an toàn mainnet.

### 2. Personas, jobs-to-be-done

| Persona | Công việc thực tế | Quan tâm chính | Không được đánh lừa họ bằng |
|---|---|---|---|
| **PER-TRADER** | Kết nối ví, so sánh quote, thực hiện exact-in/out WETH ↔ MockUSDC, xem lịch sử | Token spend/output, fees, deadline, receipt, lỗi rõ ràng | Quote cũ, nhãn “safe”, giá USD giả, success giả |
| **PER-LP** | Mint LP NFT với tick range, tăng/giảm liquidity, thu phí, xem ownership | Min/max token limits, sở hữu position, thao tác rút khi oracle stale | Position giả, phí ước tính không căn cứ, chặn exit do oracle |
| **PER-REVIEWER** | Kiểm tra source/test/ADR, chạy security scenarios tái lập | Evidence đúng chain/block/commit; threat model | Demo giả, kết quả claim đã audit, số liệu thiếu nguồn |

### 3. Phạm vi sản phẩm và ranh giới

#### 3.1 MUST — v1

- **Mạng:** local Anvil (mặc định phát triển/CI); public Ethereum Sepolia (chỉ sau Owner approval tại P7).
- **Tài sản:** WETH 18 decimals + **MockUSDC 6 decimals**; token mock không được xem là USD thật; một hooked pool sản phẩm. Phase 2/3 có thể dựng **pool không hook** riêng phục vụ integration baseline.
- **Swap:** single-hop exact-input và exact-output; quote có block/time context; deadline, slippage limits, allowance đúng spender; receipt-based reconciliation.
- **LP:** PositionManager mint/increase/decrease/collect với tick range hợp lệ và spend/receive bounds; hiển thị đúng tokenId/owner.
- **Guard:** policy minh bạch (oracle fail-closed cho swap, direction-aware guard theo design baseline, fee tier override). **Phương án afterSwap đang OPEN**, không giả định đã có bảo đảm giá hậu giao dịch.
- **Web3 FE:** React/TypeScript, wagmi/viem; 7 chức năng/màn hình theo UX spec, trạng thái lỗi/loading/pending, responsive và accessibility.
- **History / Analytics:** nguồn dữ liệu on-chain/indexer rõ ràng, eventual consistency, reorg/replay/dedup. Không tính USD-denominated volume bằng mock-token assumption.
- **Security Lab:** chỉ đọc evidence / chạy fixture local cách ly; tuyệt đối không ký giao dịch bằng ví người dùng trên UI của Lab.
- **Engineering:** tests + CI và evidence logs và các mục ADR/limitations trong Master Spec, sign-off từng phase; Owner có thể giải thích core decisions.

#### 3.2 OUT-OF-SCOPE — v1

- Mainnet real funds, production/audited claims, trading bots, arbitrary listings, multi-hop, limit orders, cross-chain, private mempool/MEV relay.
- Custom production router, self-built Uniswap v4 clone, DAO/staking/yield farming/NFT marketplace.
- Signature-based complex Permit2 permit flow, AI trading predictions, mô hình volume USD dựa trên MockUSDC=1 USD, PnL/lifetime fees không có accounting chứng minh.
- Quản lý khóa riêng hoặc ký giao dịch ở backend; admin override tùy ý vô hiệu hóa guard.

### 4. Information architecture (bảy màn hình chức năng)

| Route (PROPOSED; đối chiếu FE spec ở P0-06) | Persona | Nội dung bản đầu | Phase nghiệm thu chính |
|---|---|---|---|
| `/swap` | Trader | token input/output, quote, limits, approval, signing, receipt | P5 |
| `/liquidity` | LP | position list, ownership, range, state | P5 |
| `/liquidity/new` | LP | mint range, max spends, review | P5 |
| `/liquidity/:tokenId` | LP | increase, decrease, collect, history theo khả năng nguồn dữ liệu | P5; richer history P6 |
| `/activity` | Trader/LP | tx history, indexer lag, chain link | P6 |
| `/guard` | Trader/Reviewer | source, freshness, deviation, predicted decision, caveats | P5; historical stats P6 |
| `/lab` | Reviewer | read-only scenarios, reproducible evidence | P6 |

**404 / unknown route** là trạng thái điều hướng hỗ trợ, không phải chức năng thứ tám. Không ép toàn bộ 7 màn hình E2E ở P5: Activity/Security Lab phụ thuộc P6.

### 5. Functional requirements + measurable acceptance

> Mỗi FR có **Given / When / Then** và negative case. Test ID là **đề xuất**, chưa có file test hoặc CI đã chạy. Tests có thể thuộc phase sau, không báo PASS ở Phase 0.

#### 5.1 Network, wallet, dữ liệu nguồn

**FR-001 — Wallet & chain selection** · Persona: TRADER, LP · Phase: **P5**  
**MUST:** FE connect/disconnect EIP-1193 wallet; phân biệt Anvil `31337` và Sepolia `11155111`; xác minh network đúng manifest được duyệt.  
**AC:** Given wallet trên đúng chain, when connect, then hiển thị account/chain và enable bước đọc; khi chuyển account/chain, huỷ quote, spender allowance snapshot và review calldata cũ.  
**NEG:** Wrong chain, mất kết nối, connector từ chối → không tạo yêu cầu ký swap/LP.  
**Tests:** UI-001, UI-002, UI-015.

**FR-002 — Amounts/precision/tokens** · Persona: TRADER, LP · Phase: **P2 (math), P5 (UI)**  
**MUST:** Hiển thị rõ WETH(18)/MockUSDC(6); giá trị raw dùng `bigint` / integer, không dùng floating point để tạo calldata.  
**AC:** Parse/format các lượng hợp lệ không làm sai raw units; khi đổi hướng token vẫn đúng token addresses / decimal metadata từ manifest.  
**NEG:** decimals sai, địa chỉ sai chain, nhập âm/NaN/precision quá dài → ngăn ký và báo lý do.  
**Tests:** SW-DEC-001, UI-003.

**FR-003 — Quote source and freshness** · Persona: TRADER · Phase: **P2, P5**  
**MUST:** Lấy quote từ cơ chế tương thích **pool/hook version đã pin**, kèm block/time/route/mode; phân biệt estimate và kết quả thực thi.  
**AC:** Given cùng PoolKey và chain, when valid amount + quote thành công, then thấy `estimatedIn/Out`, quote block và dấu hiệu trạng thái `ready`. Quote bị invalidated khi thay amount/token/mode/chain/account và theo policy freshness được duyệt.  
**NEG:** RPC lỗi, pool thiếu liquidity, quote stale, Quoter revert → disable swap; không giả làm quote từ AMM lab.  
**Tests:** SW-QUO-001, UI-007.

#### 5.2 Swap & approval

**FR-004 — Exact-input single-hop** · Persona: TRADER · Phase: **P2, P5**  
**MUST:** Người dùng cố định input, review `amountOutMinimum`, fee dự kiến, deadline, spender và route.  
**AC:** Given pool đã seed và allowance hợp lệ, when ký swap exact-input, then on-chain receipt success và balance delta phù hợp với amountIn và `amountOut ≥ minimum`; UI chỉ báo confirmed sau receipt.  
**NEG:** `amountOutMinimum` vượt lượng thực nhận → revert/không báo success; user cancel → không có hash.  
**Tests:** SW-01, UI-004, UI-008.

**FR-005 — Exact-output single-hop** · Persona: TRADER · Phase: **P2, P5**  
**MUST:** Người dùng cố định lượng token muốn nhận và xác định `amountInMaximum`; refresh quote khi cần.  
**AC:** Sau receipt success, output tối thiểu đúng mục tiêu exact-output theo semantics router; thực chi `≤ maxIn`.  
**NEG:** allowance / balance / liquidity không đủ, maxIn thấp → fail-closed, không hiện nhận token nếu thực tế không nhận.  
**Tests:** SW-02, UI-005.

**FR-006 — ERC-20 / Permit2 approval** · Persona: TRADER, LP · Phase: **P2, P3, P5**  
**MUST:** Khai báo đầy đủ spender và policy approval theo đường thanh toán chuẩn v4 đã pin; baseline chọn **hai tầng ERC-20 → Permit2 → Router/PositionManager** nếu source xác nhận. Chỉ dùng allowance on-chain cho v1, chưa yêu cầu signature permit.  
**AC:** Wallet chỉ được đề nghị approval cần thiết, hiển thị token/spender/amount/expiration của từng lớp; khi approve thành công phải đọc lại allowances trước bước tiếp.  
**NEG:** Spender sai, allowance tầng 1/tầng 2 thiếu hoặc hết hạn, user cancel ở bước approve 1/2 → không chuyển thẳng sang ký swap.  
**Tests:** SW-APR-001..004, FE-AC-06.  
**OPEN:** chính sách cap/revoke và confirmation copy thuộc ADR-0004.

**FR-007 — Slippage & deadline** · Persona: TRADER, LP · Phase: **P2, P3, P5**  
**MUST:** Swap có enforced deadline và integer minOut/maxIn; LP có amount0/1 bounds theo action; user nhìn thấy các giới hạn trước khi ký.  
**AC:** Inputs và calldata bounds phải khớp review, khi vượt limit runtime giao dịch revert.  
**NEG:** deadline quá hạn, tolerance ngoài phạm vi, nguồn quote cũ hoặc LP quote thay đổi giá → không âm thầm tự nới limit.  
**Tests:** SW-03, LP-SLIP-001.  
**PROPOSED FE defaults:** slippage 50 bps, deadline 20 phút; chưa final.

**FR-008 — Transaction lifecycle** · Persona: TRADER, LP · Phase: **P5**  
**MUST:** Quản lý review → approval(s) → signing → broadcast → receipt → history refresh; bind với chain/account/tx hash.  
**AC:** Receipt successful mới confirmed; rejected signature → cancelled không hash; sau khi đã broadcast vẫn theo dõi tx dù user đổi network/account; trạng thái replacement/cancel/drop được hiển thị khi xác minh được.  
**NEG:** receipt status 0, wrong-chain receipt, wrapped error unknown, dropped/replaced → không treo pending vô hạn hoặc tạo lịch sử success giả.  
**Tests:** UI-TX-001..006, FE-AC-08/09/15.

#### 5.3 Liquidity management

**FR-009 — Mint LP NFT** · Persona: LP · Phase: **P3, P5**  
**MUST:** Chọn tick range hợp lệ cho pool, ước tính lượng token và hai mức spend tối đa, mint qua PositionManager, lưu tokenId đúng chain.  
**AC:** Receipt success, PositionManager xác nhận owner/tokenId/liquidity và token deltas nằm trong bound.  
**NEG:** tick không theo spacing, lower ≥ upper, spending cap vi phạm, allowance sai → revert/disable.  
**Tests:** LP-01, LP-02, FE-AC-10.

**FR-010 — Increase / decrease / close** · Persona: LP · Phase: **P3, P5**  
**MUST:** Quản lý liquidity với max spend (increase) / min receive (decrease), kiểm tra on-chain owner/approved operator, không dựa vào FE permission.  
**AC:** Chỉ owner hoặc authorized operator thực hiện; liquidity thay đổi và token balance/position re-read đúng.  
**NEG:** người không có quyền, slippage vượt bound, position không tồn tại → fail đúng; **oracle stale vẫn cho phép exit** nếu protocol/other conditions hợp lệ.  
**Tests:** LP-OWN-001, LP-EXIT-001, FE-AC-10.

**FR-011 — Collect accrued fees** · Persona: LP · Phase: **P3, P5**  
**MUST:** UI có thao tác thu phí, nhưng mapping ra **action thực có trong PositionManager v4 pin**; không mặc định có ABI `collect()` riêng.  
**AC:** Receipt thành công, token deltas sau collect và ownership được xác minh; phân biệt amount principal và fees khi nguồn số liệu cho phép.  
**NEG:** không có quyền / pool chưa sẵn / oracle stale → unauthorized bị từ chối; oracle stale **không được tự tạo khóa chức năng collect**.  
**Tests:** LP-FEE-001..003.  
**OPEN:** phí `fee owed` tính thế nào phải chứng minh qua source v4 và ADR/data model; không ước lượng số bịa.

#### 5.4 TradeGuard

**FR-012 — Oracle validity guard** · Persona: TRADER, REVIEWER · Phase: **P4, P5**  
**MUST:** Hook liên kết pool hợp lệ, từ chối swap khi oracle answer ≤0, timestamp không hợp lệ/quá hạn, decimals/orientation không tương thích hoặc feed lỗi.  
**AC:** Mỗi failure có custom error có thể test và preview phản ánh đúng nguồn; một feed valid/recent với pool đúng cho phép đi tới policy check tiếp theo.  
**NEG:** oracle stale/negative/future/zero, unsupported PoolKey hoặc direct callback không đúng caller → reject; **LP exit unaffected**.  
**Tests:** OR-01, GD-POOL-001, LP-EXIT-STALE-001.

**FR-013 — Direction/deviation policy** · Persona: TRADER, REVIEWER · Phase: **P4, P5**  
**MUST:** Định nghĩa giá tham chiếu, `currency0/1`, decimals, bps, rounding, `zeroForOne`, improving/worsening bằng công thức có unit tests.  
**AC:** Case trước swap vượt deviation cho phép improving, chặn worsening theo baseline; cả hai token order đều được test. **Không được diễn giải thành post-swap bounded nếu chưa có afterSwap đã duyệt và test.**  
**NEG:** Sai thứ tự token, overflow, boundary bps, overshoot trước/sau swap → test phản ví dụ và ghi giới hạn.  
**Tests:** GD-01, GD-02, GD-BOUNDARY-001.  
**OPEN:** `afterSwap` có được bổ sung hay giữ beforeSwap-only phụ thuộc ADR + evidence.

**FR-014 — Adaptive LP fee** · Persona: TRADER, LP · Phase: **P4, P5**  
**MUST:** Fee là **deviation-adaptive fee** minh bạch, không quảng bá là volatility model; fee thực thi phải được xác nhận qua on-chain semantics, không chỉ hiển thị dự đoán từ UI.  
**AC:** Chọn tier theo bảng đã phê duyệt; test đúng ranh giới và `OVERRIDE_FEE_FLAG` trong mọi path được phép.  
**NEG:** fee tier bị lệch rounding; quá threshold / oracle invalid / manipulation làm fee không đúng policy → test hoặc ghi residual risk.  
**Tests:** FE-01, FEE-BOUNDARY-001.  
**OPEN:** policy direction-aware hoặc không; thresholds 50/200 bps và phí 10/30/60 bps đang chỉ là baseline proposal.

**FR-015 — Guard preview vs execution** · Persona: TRADER, REVIEWER · Phase: **P5**  
**MUST:** Preview không phải bảo đảm kết quả runtime; phải hiển thị nguồn oracle, source block, freshness và trạng thái `predictedAllow / predictedBlock / unavailable`.  
**AC:** Preview được invalidate khi state thay đổi; runtime receipt và custom error mới quyết định; màn hình luôn có disclaimer testnet/mock/unaudited.  
**NEG:** preview predictedAllow nhưng swap revert → báo revert thực, không giữ nhãn “guard passed”; indexer lag không làm sai guard preview.  
**Tests:** FE-AC-11, UI-GUARD-001..003.

#### 5.5 Analytics & security evidence

**FR-016 — On-chain activity and provenance** · Persona: TRADER, LP, REVIEWER · Phase: **P6**  
**MUST:** List swap, LP-related activity và tx status theo source có thể chứng minh; luôn có `chainId`, `poolId`, tx hash, block, source/finality/sync watermark.  
**AC:** Cùng chain data, history khớp log/receipt thuộc supported pool; phân biệt `sender`, `tx.from`, NFT owner, recipient và unknown attribution.  
**NEG:** no logs for reverted tx, router là event sender, LP NFT transfer, smart-wallet transaction → không gán sai người dùng hoặc tự tạo failed event.  
**Tests:** IDX-ATTR-001..004, FE-AC-12.

**FR-017 — Indexer replay/reorg/idempotence** · Persona: REVIEWER · Phase: **P6**  
**MUST:** Cơ chế sync có checkpoint, blockHash/canonical status, atomic DB commit, replay, rollback/resync sau reorg; API công khai eventual consistency.  
**AC:** duplicate event không tăng metric; restart không bỏ log; reorg được phát hiện và canonical read model được xây lại; UI hiển thị indexedBlock và lag.  
**NEG:** crash giữa batch, deep reorg, reset Anvil, tx re-inclusion → không coi unique key đơn thuần là đủ.  
**Tests:** IDX-01, IDX-REORG-001..003.  
**OPEN:** confirmation depth, rollback window theo P0-D07.

**FR-018 — Security Lab** · Persona: REVIEWER · Phase: **P6**  
**MUST:** ≥5 kịch bản local, deterministic fixtures, evidence từ Anvil/test không yêu cầu kết nối ví thật; trình bày expected vs actual và command tái hiện.  
**AC:** Mỗi scenario có ID, setup, pre-state, action, expected result, observed result, commit hash, local log/receipt nếu có.  
**NEG:** fixture thiếu, test FAIL, evidence không khớp commit → không hiển thị PASS; không có nút ký real wallet.  
**Tests:** LAB-01..05, FE-AC-13.

**FR-019 — Analytics integrity and non-claims** · Persona: ALL · Phase: **P6**  
**MUST:** Không suy giá USD từ MockUSDC; không gắn `SAFE`, `MEV-proof`, `AUDITED`. Price impact/PnL/lifetime fees không định lượng khi chưa có model valid.  
**AC:** Khi source không đủ, UI hiển thị `unavailable`/`unknown` và nói rõ vì sao; không bịa USD/APY.  
**NEG:** oracle unavailable, missing fee-growth accounting, indexer lag → không dùng số placeholder như sự thật.  
**Tests:** UI-DATA-001..003.

#### 5.6 Engineering & deployment

**FR-020 — Reproducible AMM fundamentals lab** · Persona: REVIEWER/OWNER · Phase: **P1**  
**MUST:** Constant-product model riêng có swap/fee/rounding và fuzz tests; không sử dụng model lab để tính quote v4.  
**AC:** Có test expected outputs từ toán độc lập; Owner tự giải thích được công thức và trường hợp biên.  
**NEG:** zero reserve, overflow, invalid amount/rounding được test; code lab không deploy như một DEX production.  
**Tests:** LAB-MATH-001..004.

**FR-021 — Engineering quality and traceability** · Persona: REVIEWER/OWNER · Phase: **P0–P7**  
**MUST:** Mỗi task/phase có plan, implementation (nếu phase yêu cầu), actual test logs, findings, Owner disposition. Phân biệt local / remote CI, mock / on-chain, pending / confirmed.  
**AC:** Reviewer độc lập tái hiện được local tests từ pinned dependencies và setup docs, đối chiếu FR → test/evidence; không có Critical/High chưa resolve khi chốt release P7.  
**NEG:** CI chưa chạy, test flaky, missing fixture, security finding unresolved → ghi PARTIAL/BLOCKED, không PASS giả.  
**Tests:** ENG-001..005.

**FR-022 — Safe testnet demonstration** · Persona: REVIEWER/OWNER · Phase: **P7**  
**MUST:** Owner duyệt network/address/fee cap/exact actions; hợp đồng verified nếu khả thi; chứng minh ít nhất swap success và LP lifecycle trên Sepolia với assets demo.  
**AC:** Mỗi receipt thật có chainId/hash/block/status, contract/PoolKey/manifest, token balance delta đúng. Negative guard demo có proof hợp lệ với nhãn loại evidence (`eth_call` vs reverted tx).  
**NEG:** gas cap vượt, manifest mismatch, oracle invalid, receipt ambiguous → STOP; không deploy mainnet.  
**Tests:** DEP-001..004.  
**OPEN:** yêu cầu rejected transaction thật hay local-revert + contextual eth_call thuộc P0-D06.

### 6. End-to-end journeys (acceptance walkthrough)

#### J-TR-01 — Trader exact-input success

1. Vào `/swap`, kết nối wallet đúng chain manifest.
2. Nhập amount WETH (18) và chọn MockUSDC (6); đọc quote và block/time.
3. Kiểm tra source/age oracle và guard preview **không có nhãn bảo đảm**.
4. Kiểm tra hai lớp approval thực tế của route, thực hiện từng lớp nếu thiếu; **re-quote** sau approval.
5. Review `amountOutMinimum`, deadline, fee, recipient/payer, chain, spenders.
6. Ký swap; theo dõi hash/receipt trên đúng chain.
7. Xem output và realized deltas; lịch sử indexer có thể đến sau, UI nói rõ lag.

**PASS:** receipt=success, output/bounds đúng, UI không claim khi chưa có receipt. **NEG:** user cancel, stale oracle, allowance expired, max slippage, wrong chain.

#### J-TR-02 — Trader exact-output success/failure

1. Nhập lượng MockUSDC muốn nhận, lấy quote `estimatedIn`.
2. Xác nhận `amountInMaximum` và expected/actual spend.
3. Ký; nhận đủ exact-output theo router semantics với spend `≤ maxIn`.

**PASS:** balance deltas/receipt đối chiếu. **NEG:** insufficient liquidity, insufficient maxIn, unknown wrapped revert.

#### J-LP-01 — LP creates and exits despite stale oracle

1. Vào `/liquidity/new`, chọn valid tick range, kiểm tra amount0/1 maximum.
2. Thực hiện token approvals, mint LP NFT qua PositionManager, xem tokenId/owner/on-chain liquidity.
3. Swap để tạo position accounting behavior, sau đó tăng/giảm theo limits.
4. Làm stale oracle; khẳng định swap trên hooked pool bị chặn.
5. **Decrease / collect vẫn thực hiện được** nếu các điều kiện độc lập oracle hợp lệ.

**PASS:** từ receipt, PositionManager state, balances; **NEG:** invalid ticks, unauthorized owner, slippage limits, stale oracle.

#### J-RV-01 — Reviewer replicates rejection

1. Đọc README + THREAT_MODEL + KNOWN_LIMITATIONS, chọn kịch bản Security Lab có ID.
2. Reset Anvil, chạy fixture với block/timestamp và oracle parameter xác định.
3. Chạy positive và negative transaction/call; ghi expected vs actual error/fee.
4. Đối chiếu logs và trạng thái pre/post; lưu command, SHA, version và evidence.

**PASS:** có thể tái hiện từ clean setup; **NEG:** log không có/không khớp, mock data claim là mainnet protection.

### 7. Product-level non-functional requirements (NFR)

| NFR ID | Requirement | Verification / Phase |
|---|---|---|
| **NFR-01 Accuracy** | Raw amounts, decimals, bounds dùng integer; display không làm thay đổi calldata | unit/integration P2/P3/P5 |
| **NFR-02 Safety** | Không custody ở backend; không lưu seed/private key; không auto-sign; no unlimited approvals by default until Owner ADR | review/tests P0/P2/P5 |
| **NFR-03 UX Clarity** | Desktop 1440px/mobile 360px không tràn ngang; CTA/error/loading states rõ | Playwright/screenshots P5 |
| **NFR-04 Accessibility** | Form labels, keyboard, visible focus, error announcement; review WCAG intent | automated/manual P5 |
| **NFR-05 Observability** | Log errors không chứa secrets; exact chain/block/tx/evidence; sync lag visible | P5/P6 |
| **NFR-06 Determinism** | Anvil scripts/fixtures pin, tests reproducible; không cần remote RPC cho core CI | P2–P6 |
| **NFR-07 Data Correctness** | Reorg/replay reconciliation; not ascribing pool event sender to wallet by default | P6 |
| **NFR-08 Limitations** | Mock and guard security caveats always findable; no audit/mainnet claims | P0/P5/P7 |
| **NFR-09 Maintainability** | Pinned versions/lockfiles, test IDs mapped to FR IDs, small reviewed changes | P0–P7 |

**Chưa đặt mục tiêu latency/availability định lượng:** Chỉ đặt SLO sau khi có môi trường/đo đạc phù hợp; không bịa thông số.

### 8. Phase ownership / dependency map

| Phase | Product deliverable | Dependencies | Gate/evidence |
|---|---|---|---|
| **P0** | PRD, architecture, threats, ADR, FE/data/test specs; repo foundation sau G0A | Baseline DRAFT + Owner decisions | G0A docs; G0B local smoke/review |
| **P1** | AMM math lab | G0B | unit/fuzz + Owner walkthrough |
| **P2** | Unhooked v4 single-hop swaps on Anvil | P1, router/approval ADR | exact-in/out receipts + negative cases |
| **P3** | LP NFT lifecycle on Anvil | P2, LP limits | mint/increase/decrease/collect receipts |
| **P4** | Hooked pool, guard + fee policy | P3, oracle/fee ADR, tech spike if approved | oracle/guard/fee adversarial tests + LP exit regression |
| **P5** | Web3 FE executing swap/LP | P4, FE spec | FE-AC relevant to P5, on-chain local receipts |
| **P6** | Indexer API/Activity/Security Lab | P5, data contract | replay/reorg lab evidence; no fictitious metrics |
| **P7** | Security hardening, CI, Sepolia demo | P6, deployment approval | verified manifest, local+remote tests, Sepolia receipts |

### 9. Product acceptance and anti-vibe-code safeguards

- **P0-02 document acceptance:** (1) 3 personas, (2) 7 screens + phase mapping, (3) exact-in/out, full LP lifecycle, guard preview vs enforcement, indexer consistency, (4) every `FR-*` has phase, AC and negative, (5) in/out scope, (6) no unsupported security claims, (7) Owner review. This document is currently **DRAFT / not PASS**.
- **Global feature acceptance:** Product spec ⇢ task ⇢ code ⇢ actual test ⇢ reproduction evidence ⇢ Owner review. Do not collapse these into “AI said done”.
- **Owner competency proof:** Explain formula price direction/fee, choose one safety tradeoff, independently write or alter one relevant test, review a concrete PR diff.
- **Review scope:** AI reviewer checks specific diff and observed tests; doesn't claim unperformed external audit. If cross-review was intentionally skipped at P0-01, do not invent it in evidence.

### 10. Decision register — đề xuất, chưa duyệt

| ID | Current proposal | Needed before |
|---|---|---|
| **DEC-01 Branding** | Keep `LiqSentry` as project name; domain/trademark unverified | README/public launch |
| **DEC-02 Guard semantics** | Baseline `beforeSwap`; `afterSwap` is a candidate to validate via isolated technical spike and ADR | P0-05 / P4 |
| **DEC-03 Oracle Sepolia** | Prefer verified Chainlink ETH/USD adapter over a permissioned mock, assuming 1 MockUSDC=1 USD **only for demo**; local mock for tests | P0-05 / P7 |
| **DEC-04 Fees** | Baseline tiers 10/30/60 bps, direction policy OPEN; evaluate adverse arbitrage incentives | P0-05 / P4 |
| **DEC-05 Permit2** | Use official v4 flow with two on-chain allowance layers as needed; exact spender/caps/expiry from pinned contracts | P0-05 / P2 |
| **DEC-06 Token order/price** | Canonical currency0/1 ordering by address; full-precision math and explicit oracle normalization | P0-05 / P4 |
| **DEC-07 UI defaults** | Dark-first, Vietnamese, 50 bps slippage, 20 min deadline, stale quote policy proposed | P0-06 / P5 |
| **DEC-08 Indexer** | Canonical chain checks + confirmation depth/reorg window to be specified | P0-07 / P6 |
| **DEC-09 Testnet evidence** | Prefer truthful local negative receipts + `eth_call`; on-chain revert tx only by explicit approval | P0-05 / P7 |
| **DEC-10 Git/CI** | Docs-only Git init early is reasonable but separate Owner approval; no remote operations implied | P0-09 / G0B |
| **DEC-11 ADR convention** | Five ADRs in `§8 (ADR Register) của Master Spec / `; project blueprint inconsistencies to be resolved with change log | P0-05 |

### 11. Deliverables, next actions, and status

**Document produced:** `LIQSENTRY_P0-02_PRODUCT_REQUIREMENTS_v2.0_DRAFT.md` (this file).  
**P0-02 status:** `DRAFT_READY_FOR_OWNER_REVIEW` — chưa có file tại workspace người dùng, chưa ghi nhận Agent implementation hoặc sign-off.  
**Next recommended design:** P0-03 Architecture & Trust Boundaries; P0-04 Threat Model; P0-05 ADR decisions after evidence.  
**No actions performed:** Không truy cập workspace WSL của Owner; không cài dependency, không khởi tạo Git, không viết Solidity/FE, không push, không deploy, không ký giao dịch.

---

## 3. Frontend & UX Specification

> Mô tả UX trước code; không có ảnh/design asset hay frontend thực thi được nghiệm thu.

### A. Kết quả người dùng phải đạt

1. Trader kết nối ví đúng chain, xem hai token và số dư chính xác theo decimals, nhận quote từ Uniswap v4, hiểu giới hạn slippage/fee, thực hiện exact-input hoặc exact-output, xác minh kết quả từ receipt.
2. LP xem pool, tạo position trong tick range hợp lệ, tăng/giảm liquidity, thu phí và nhìn thấy trạng thái/ownership on-chain.
3. Reviewer xem được dashboard rủi ro dựa trên dữ liệu có nguồn gốc, history của indexer có báo độ trễ, và 5 kịch bản Security Lab local có expected/actual.
4. Khi action bị chặn hoặc thất bại, FE không hiển thị thành công giả, không nuốt lỗi, không dùng JS floating point cho calldata.

### B. Thông tin điều hướng (IA) và route

| ID | Route | Màn hình | Dữ liệu tối thiểu | Phụ thuộc |
|---|---|---|---|---|
| PG-01 | `/swap` | Swap | token balances, quoter result, PoolKey, fee/guard preview | Phase 2/4 |
| PG-02 | `/liquidity` | Pool & LP positions | pool/tick/liquidity, tokenIds, LP ownership | Phase 3 |
| PG-03 | `/liquidity/new` | Tạo LP position | range preset, ticks, liquidity quotes, spend preview | Phase 3 |
| PG-04 | `/liquidity/:tokenId` | Chi tiết/quản lý vị thế | owner, tick range, liquidity, fee owed, actions | Phase 3 |
| PG-05 | `/activity` | History & Analytics | swaps/LP logs, indexed block, chain & explorer | Phase 6 |
| PG-06 | `/guard` | TradeGuard Explorer | oracle freshness, deviation, policy tier, limitations | Phase 4 |
| PG-07 | `/lab` | Security Lab (read-only UI) | scenarios, expected/actual, recorded evidence | Phase 6 |
| PG-08 | `*` | 404 | liên kết về Swap | Phase 5 |

Không tạo tài khoản/email/password; ví là định danh giao dịch, không phải login custodial. Không có token search tự do ở v1 (chỉ WETH và MockUSDC đã cấu hình theo chain).

### C. Ngôn ngữ thiết kế (đề xuất, chưa duyệt)

- **Style:** tối giản, tối, chuyên nghiệp; ưu tiên readability và minh bạch kỹ thuật hơn animation.
- **Design tokens:** `background #0B1220`, `surface #111C2E`, `surfaceElevated #1A2A42`, `text #F1F5FB`, `muted #A4B5C9`, `primary #49D6BF`, `warning #F5BA5C`, `danger #FF7777`, `border #2A3B53`.
- Trạng thái không chỉ dựa vào màu sắc: luôn có icon/text (`Ready`, `Stale`, `Blocked`, `Unverified`, ...).
- Font: hệ thống hoặc font open-license đóng gói hợp lệ; không tải font tùy tiện. Các con số tài chính dùng `font-variant-numeric: tabular-nums`.
- Desktop: max-width 1200px; trang Swap khối chính ~560px + bảng Guard bên phải 320px; tablet có bố cục 1 cột; mobile 360px không scroll ngang.
- Chuẩn tối thiểu: WCAG 2.2 AA ở phần có tương tác; bàn phím Tab/Enter/Escape; focus visible; label/aria-live phù hợp, chạm ≥ 44×44px nếu có thể.
- Responsive test widths: 360, 390, 768, 1024, 1440px; hỗ trợ dark mode v1, không cần theme switch.

#### Wireframe desktop: Swap

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ ◈ LiqSentry       Swap    Liquidity    Activity    Guard    Lab  [Connect]  │
├─────────────────────────────────────────────────────────────────────────────┤
│ TESTNET / DEMO — Token mock; không phải USD thật; chưa audit              │
│                                                                             │
│   ┌───────────────────────────────────────┐ ┌───────────────────────────┐   │
│   │ Swap  [Exact In | Exact Out]          │ │ TradeGuard • PREVIEW      │   │
│   │ Pay                                   │ │ Oracle: fresh / stale     │   │
│   │ [ WETH ▼ ]              [ 0.1000 ]    │ │ Reference age: ...        │   │
│   │ Balance: 1.2345                       │ │ Deviation: ... bps        │   │
│   │                  [⇅ reverse pair]     │ │ LP fee tier: ...          │   │
│   │ Receive                               │ │ Guard: ALLOW / REJECT     │   │
│   │ [ MockUSDC ▼ ]           [ 300.0 ]    │ │ Not a guarantee of price │   │
│   │ Balance: 500.00                       │ └───────────────────────────┘   │
│   │ Quote @ block #...  Updated ...       │                                 │
│   │ Slippage 0.5% [settings]              │                                 │
│   │ Fee ... / price impact ...            │                                 │
│   │ Minimum received ... / deadline ...   │                                 │
│   │ [Review swap]                         │                                 │
│   └───────────────────────────────────────┘                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### Wireframe mobile

```text
┌──────────────────────────┐
│ ◈ LiqSentry  [Wallet] [≡]│
│ TESTNET · MOCK           │
│ Swap                     │
│ ┌──────────────────────┐ │
│ │Pay          WETH      │ │
│ │0.1                   │ │
│ │Balance ...           │ │
│ │↕                     │ │
│ │Receive      MockUSDC │ │
│ │...                   │ │
│ │Slippage / fee / min  │ │
│ │[Review swap]         │ │
│ └──────────────────────┘ │
│ [▼ TradeGuard preview]   │
└──────────────────────────┘
```

Không dùng chart giá để che nội dung giao dịch. Nếu thêm chart ở phase sau, chart phải có nhãn nguồn dữ liệu và không được ảnh hưởng tính đúng đắn của quote.

### D. Thành phần reusable + trách nhiệm

| Component | Contract giao tiếp tối thiểu | Nguyên tắc |
|---|---|---|
| `AppShell`, `NetworkBanner` | mode, chainId, status | Demo/testnet banner luôn hiện |
| `WalletConnectButton` | connect/disconnect, account, chainId | Không yêu cầu private key |
| `TokenAmountField` | raw decimal string, token decimals, balance | Validate bằng string/bigint; không `Number()` vào calldata |
| `TokenPairSelector` | fixed allowlist | Không cho arbitrary address trong v1 |
| `SwapModeSwitch` | `exactIn|exactOut` | Hai mode không dùng nhầm min/max |
| `SwapQuoteCard` | quote, blockNumber, quoteTime, fee, limit | Hiển thị `estimated` không phải guaranteed |
| `GuardStatusCard` | oracle age, deviation, fee tier, preview verdict | Luôn ghi preview != execution guarantee |
| `SwapReviewDialog` | raw amounts, spender, deadline, fee, slippage | Yêu cầu người dùng xác nhận, không auto-sign |
| `TransactionStatus` | chainId, txHash, receipt, confirmations | Không thành công trước receipt success |
| `PoolSummary` | poolId, current tick, price ratio, token order | Decimal/price orientation chính xác |
| `RangePresetSelector` | valid ticks aligned tickSpacing | Chưa đủ dữ liệu thì disable submit |
| `LPPositionCard` | tokenId, owner, liquidity, range | Action chỉ khi ví có quyền |
| `IndexerSyncBadge` | lastIndexedBlock, chainHead, confirmations | Không nhận data lag là realtime |
| `ScenarioResult` | fixtureID, actual/expected, logs | Security Lab không có nút live wallet-sign |

#### FE folder proposal (không bắt buộc implement trong Phase 0)

```text
apps/web/src/
  app/          # routes, app shell, providers, error boundaries
  features/
    wallet/     # connection, wrong-network states
    swap/       # quote, review, approvals, transactions
    liquidity/  # positions, ranges, mutations
    guard/      # informational on-chain read model
    activity/   # indexer queries
    lab/        # read-only security demonstration
  shared/
    ui/         # reusable accessible primitives
    chain/      # addresses, ABIs, public/wallet client wrappers
    lib/        # BigInt parsing, formatting, units, errors
    config/     # deployment manifests by chain
  test/
```

Dependency rule: `shared/` không import `features/`; service chỉ cung cấp dữ liệu; component không tự tính giá on-chain bằng float.

### E. Chuẩn dữ liệu FE (type-level; chưa phải code ABI)

```ts
// Conceptual interfaces only, validated against contract ABI when available.
type Address = `0x${string}`;
type ChainId = 31337 | 11155111; // v1: Anvil + Sepolia
type TokenAmount = { token: Address; decimals: number; raw: bigint; display: string };
type QuoteStatus = 'idle' | 'loading' | 'ready' | 'stale' | 'unavailable' | 'error';
type SwapMode = 'exactInput' | 'exactOutput';
type TxStatus = 'idle' | 'awaitingApproval' | 'awaitingSignature' | 'submitted' | 'confirming' | 'confirmed' | 'reverted' | 'cancelled' | 'failed';
type GuardPreview = {
  sourceBlock: bigint;
  observationTimestamp: number;
  oracleFreshness: 'fresh' | 'stale' | 'unknown';
  deviationBps: bigint | null;
  feeBps: bigint | null;
  directionAssessment: 'improving' | 'worsening' | 'withinLimit' | 'unknown';
  verdict: 'predictedAllow' | 'predictedBlock' | 'unavailable';
};
```

Quy tắc: `raw bigint` chỉ serialize ở API boundary bằng decimal **string** (JSON không hỗ trợ native bigint). Tránh `toNumber()`/JS float cho lượng token, tick, giá on-chain hoặc giới hạn calldata. Display decimal có thể rounding cho người đọc, không được dùng display quay ngược vào giao dịch.

### F. Exact Input / Exact Output và giới hạn

- **Exact Input:** người dùng cố định `amountIn`, quote `estimatedOut`; `amountOutMinimum = floor(estimatedOut × (10_000 - slippageBps)/10_000)` theo integer, kiểm tra > 0.
- **Exact Output:** người dùng cố định `amountOut`, quote `estimatedIn`; `amountInMaximum = ceil(estimatedIn × (10_000 + slippageBps)/10_000)` theo integer, kiểm tra đủ balance/allowance.
- Hai công thức trên là **UI limit policy dự thảo**, cần validate với SDK/router encoding, fee and rounding semantics của version pinned; không thay thế router/Quoter contract semantics.
- Giá/fee/guard preview phải được lấy từ cùng cấu hình PoolKey và chain; không trộn block khác nhau mà không đánh dấu stale. Thời điểm quote/time và block number phải xuất hiện.
- Default slippage: `0.5% (50 bps)`; presets `0.1% / 0.5% / 1%`; custom trong `[0.1%, 5%]`; > 1% hiển thị high-risk warning. Validate numeric input, không cho NaN/âm/0.
- Default deadline `20 phút`; presets 5/20/60 phút. Ghi `deadline` trên review; contract/router deadline phải được thực thi.
- Quote invalidation: account/chain/token/mode/amount/route/slippage change; new chain block or elapsed >= 20s thì đánh dấu `stale` và re-quote. Đây là **policy FE đề xuất**; execution vẫn có thể revert do biến động sau khi ký.
- Không cố tính output v4 bằng công thức `x*y=k` của lab; sử dụng Quoter/tương đương đã test với hook và current pool state.
- Giá trị `price impact` cần phân biệt **model-based estimate** và **realized execution price**. Nếu không định nghĩa/mô phỏng đáng tin ở Phase 2, ẩn price impact và ghi `Not available`, không hiển thị số ước lượng bịa đặt.

### G. State machines và user journeys

#### SWAP-UX-01 — exact-input success

`No wallet -> Connected -> Correct chain -> Amount valid -> Quote ready -> Allowance check -> (Approve if needed) -> Review -> User signs -> Hash submitted -> Receipt success -> Refresh balances/history`.

**PASS** khi final amounts được tính từ receipt/balance delta phù hợp; mọi khâu có loading state và disabled double-submit. `allowance` và `spender` phải được giải thích rõ trong modal approve (router/Permit2 tùy manifest thực tế).

#### SWAP-UX-02 — exact-output success

Như SWAP-UX-01 nhưng nhận đúng `amountOut`, xác nhận max input và thực chi; revert khi maxIn không đáp ứng. Nếu quoter/route chưa hỗ trợ exact-output, hiển thị `Unavailable`, không giả lập tính năng.

#### SWAP-UX-03 — user rejects signature

Wallet trả về từ chối ký. UI chuyển `cancelled`, không tạo hash, không cộng transaction history hoặc giữ loading vô hạn. Nút retry có thể dùng sau khi refresh quote.

#### SWAP-UX-04 — custom hook revert

Giải mã `custom error selector` được khai báo từ ABI pinned. Hiển thị message cụ thể về `oracle stale`, `invalid oracle`, `price-worsening blocked`, **không** chuyển `confirmed`. Nếu lỗi không nhận diện: hiển thị `Transaction failed; inspect explorer` + details kỹ thuật expandable.

#### SWAP-UX-05 — account / network changed mid-review

Huỷ trạng thái review, invalidate quote/allowance, bắt buộc re-quote theo đúng chain và account mới; không ký calldata của network trước.

#### SWAP-UX-06 — wrong chain/offline/insufficient balance

Disable submit và giải thích cách sửa; offline thì read-only cached history có timestamp nhưng không claim live.

#### LP-UX-01 — mint position

`Connected -> Pool ready -> Pick range preset -> Tick alignment validation -> Token estimates -> Approve -> Review -> Sign -> Receipt -> Position tokenId read -> Position detail`.

Phải hiển thị 2 token maximum spend, tickLower/tickUpper, điều kiện out-of-range. Không khẳng định “số dư LP = NFT” chỉ vì nhận tokenId; cần đọc PositionManager.

#### LP-UX-02 — manage position

`Owner verified on-chain -> Increase / Decrease / Collect -> Review -> Sign -> Receipt -> Re-read ownership+liquidity+owed fees`. Người không sở hữu vị thế: read-only; contract vẫn phải enforce quyền, không dựa vào FE.

#### LAB-UX-01 — readonly demo

Kịch bản có ID, input fixture, expected action, actual result, test command, log hash/commit. Không có nút ký bằng ví đang kết nối. **Không** gắn nhãn security audit.

### H. UX states và copy bắt buộc

| Code | Trigger | Copy tiếng Việt | Trạng thái action |
|---|---|---|---|
| UX-001 | wallet chưa kết nối | `Kết nối ví để giao dịch.` | disable swap |
| UX-002 | wrong chain | `Sai mạng. Hãy chuyển về mạng đã cấu hình.` | disable swap |
| UX-003 | amount <= 0 / invalid | `Số lượng không hợp lệ.` | disable |
| UX-004 | insufficient balance | `Số dư không đủ, bao gồm lượng cần cho phí mạng.` | disable hoặc cảnh báo riêng gas |
| UX-005 | quote stale | `Báo giá đã cũ. Hãy cập nhật trước khi ký.` | require refresh |
| UX-006 | oracle stale | `Oracle chưa cập nhật theo ngưỡng kiểm tra. Giao dịch có thể bị chặn.` | no promise allow |
| UX-007 | guard predicted reject | `Giao dịch dự kiến không thỏa chính sách TradeGuard.` | disable review khi có thể xác định chắc, vẫn xác nhận on-chain |
| UX-008 | approval needed | `Cần cấp quyền sử dụng token cho spender đã hiển thị.` | approval CTA |
| UX-009 | rejected signature | `Bạn đã hủy yêu cầu ký.` | reset pending |
| UX-010 | submitted | `Đã gửi giao dịch. Đang chờ xác nhận trên blockchain.` | prevent duplicate |
| UX-011 | receipt reverted | `Giao dịch thất bại trên blockchain. Token swap không được thực hiện.` | show explorer/details |
| UX-012 | indexer lag | `Dữ liệu lịch sử đang cập nhật (đến block #...).` | historical badge |
| UX-013 | demo disclaimer | `TESTNET / TOKEN MÔ PHỎNG / CHƯA KIỂM TOÁN BẢO MẬT` | always visible |

UI không hiển thị `Safe`, `MEV-proof`, `Protected 100%`. “Predicted allow” chỉ là mô phỏng read-only; hook runtime mới là nguồn quyết định thực thi.

### I. FE acceptance matrix (mỗi case có evidence)

| AC ID | Given / When / Then | Evidence cần |
|---|---|---|
| FE-AC-01 | 360px/1440px không tràn ngang; nav/trade usable | 2 screenshots + Playwright viewport tests |
| FE-AC-02 | Connect/disconnect, wrong chain được giải thích | E2E wallet stub + integration test |
| FE-AC-03 | Nhập amount 18/6 decimals chuyển raw chính xác | unit test input/parsing; no float code |
| FE-AC-04 | Exact-input thành công trên local Anvil | Anvil receipt + recorded E2E |
| FE-AC-05 | Exact-output thành công trên local Anvil | Anvil receipt + recorded E2E |
| FE-AC-06 | Approve yêu cầu spender+amount rõ ràng, không unlimited mặc định | screenshot + execution test |
| FE-AC-07 | Quote thay đổi pool state bị stale và refresh | integration/E2E case |
| FE-AC-08 | User rejects signature => cancelled, không hash | Playwright negative test |
| FE-AC-09 | Guard revert => đúng error, không display success | on-chain negative case + UI test |
| FE-AC-10 | LP mint/increase/decrease/collect + owner guard | receipt suite + E2E |
| FE-AC-11 | Guard panel hiển thị data source, age, verdict preview | screenshot + mocked oracle negative tests |
| FE-AC-12 | History chỉ nhận indexer data và hiển thị sync lag | API test + indexer replay test |
| FE-AC-13 | Lab không có signing/custody | source audit + E2E no-sign guard |
| FE-AC-14 | Keyboard/focus/labels/error announcement đáp ứng tiêu chí | accessibility review + automated checks |
| FE-AC-15 | Cấu hình chain mismatch làm giao dịch bị disable | integration test changing chain/account |

Gắn evidence `docs/evidence/P5/` và reference test file/commit; những case integration cần contract chưa xây phải để `BLOCKED_BY_P2/P3/P4`, không tự đánh PASS nhờ mock.

### J. Cổng thiết kế FE của Phase 0 (không nhầm với implement Phase 5)

**Phase 0 FE design = PASS** nếu Owner duyệt IA/routes, two wireframes, design tokens, component contracts, swap/LP state diagrams, lỗi/copy và FE-AC-01..15; có review chuyên môn về đổi chain, quote stale, bigint, mock oracle limits; tất cả điểm còn mở có ADR/Owner decision.

**Phase 5 implementation = PASS** khi chạy thật những AC được gắn `Phase 5`, có test, commit, reviewer evidence, Owner sign-off. Screenshot mockup / storybook không thay thế receipt Anvil.

### K. Quyết định còn CHỜ Owner duyệt

- FE-D01: giao diện dark-only ở v1; palette trong mục C.
- FE-D02: default slippage 0.5%, custom max 5%, deadline default 20 phút.
- FE-D03: Quote stale khi có block mới hoặc sau 20 giây (có thể quá bảo thủ ở mạng nhanh; điều chỉnh qua đo đạc, không tự nới lỏng khi không có test).
- FE-D04: tiếng Việt mặc định, thuật ngữ kỹ thuật giữ tiếng Anh; internationalization ngoài phạm vi v1.
- FE-D05: price-impact nếu chưa có thuật toán kiểm chứng thì ghi unavailable, không bịa estimate.

**Tình trạng:** tài liệu thiết kế; chưa có code FE/ảnh mockup thực tế/Playwright results. Cần Owner approve trước khi đặt làm nguyên tắc sản phẩm.

---

## 4. Phase 0 Work Package

> Bảng nhiệm vụ bản đầu; **quy tắc một Master Spec tại §0 ghi đè mọi output path tài liệu lịch sử**. G0A/G0B chưa được duyệt.

### 0. Sự thật trạng thái

- Tại thời điểm cập nhật Master Spec: **P0-01 đã có báo cáo đánh giá độc lập của hai agent**, P0-02 đã có PRD DRAFT; chưa có bằng chứng `forge build`, test, PR, audit hoặc deploy cho LiqSentry.
- Không suy đoán repo LiqSentry đã được tạo hoặc thư mục nằm ở đâu. Codex **phải xác minh workspace trực tiếp** trước khi tạo/sửa file.
- Phase 0 có **hai cổng**: G0A = kiến trúc/tài liệu đã được Owner duyệt; G0B = skeleton + smoke CI có evidence và Owner duyệt.
- Phải làm theo thứ tự G0A trước G0B. Khi Owner chưa cấp quyền tạo repo/chạy lệnh, agent chỉ phân tích read-only và đề xuất file changes.

### 1. Khóa phạm vi v1

| Đặc điểm | Phạm vi |
|---|---|
| Protocol | Uniswap v4 official pinned versions (không rebuild core) |
| Pool demo chính | Một hooked pool WETH/MockUSDC (18/6 decimals); Anvil trước, Sepolia sau |
| Baseline local | Một unhooked v4 pool phục vụ Phase 2/3, **không** là DEX sản phẩm chính |
| Hook riêng | `beforeSwap` only, oracle validity, deviation direction, dynamic LP fee |
| Swap | Single-hop, exact input + exact output |
| LP | Mint/increase/decrease/collect trên PositionManager |
| FE | React/Vite/TS/wagmi/viem; 7 màn hình chức năng + 404 |
| Data | Indexer Node/TS/Postgres với confirmations/reorg semantics |
| Testing | Foundry + Anvil + Playwright + CI + Security Lab local |
| Out | Multi-hop, limit order, cross-chain, staking, mainnet, funds thật, custody |

Đây là **phạm vi đề xuất**, Owner giữ quyền sửa và phê duyệt. Không đổi token/chain/fee oracle ngầm định.

### 2. Các task Phase 0

#### P0-01 — Repository & baseline inspection (READ-ONLY)

**Input:** đường dẫn repository do Owner chỉ định, 2 tài liệu v1 và spec FE.  
**Codex:** đọc `pwd`, `git status --short`, `git branch --show-current`, `git rev-parse HEAD`, `git remote -v`; xác nhận không ở TrustLaunch, không ở repo khác; kiểm tra liệu có untracked changes. Đọc toàn bộ file specs.  
**Output:** báo cáo trong chat; trạng thái/kết luận ghi vào §12 của Master Spec khi được phép. Không tạo file đặc tả riêng.  
**AC:** nêu chính xác thư mục/repo/branch/HEAD, trạng thái clean/dirty, rủi ro và những tài liệu thiếu; chưa sửa, chưa fetch, chưa push, chưa deploy.  
**BLOCKED khi:** repo chưa có, workspace không rõ, đang ở TrustLaunch, HEAD không thể xác định đối với repo được kỳ vọng đã init. Với repo chưa `git init`, nêu `NO_REPOSITORY`, đề xuất lệnh tạo repo và chờ Owner.

#### P0-02 — Product Requirements + Scope Matrix

**Đầu ra (theo chính sách một file):** cập nhật **§2 (PRD)** trong Master Spec.  
**Yêu cầu:** 3 personas (trader/LP/reviewer); 7 functional screens; 2 swap modes; LP lifecycle; guard preview vs on-chain enforcement; analytics/indexer eventual consistency; non-goals; in-scope/out-of-scope; user journeys; metrics hoàn thành.  
**AC:** mỗi chức năng gắn ID `FR-*`, measurable acceptance/negative case, dependency Phase ID; không có câu “bảo mật tuyệt đối”; không thêm features ngoài blueprint.  
**Claude review:** tìm yêu cầu mơ hồ, trường hợp thất bại chưa ghi, yêu cầu ảnh hưởng tài sản mà thiếu chi tiết.

#### P0-03 — Architecture + Trust Boundaries

**Đầu ra (theo chính sách một file):** cập nhật **§6 (Architecture)** trong Master Spec, kèm sơ đồ Mermaid hoặc ASCII.  
**Bắt buộc mô tả:** User wallet -> FE -> Router/PositionManager -> PoolManager/Hook -> OracleAdapter; Quoter/read path; event -> Indexer -> API -> FE; lab isolated Anvil.  
**AC:** ghi rõ contract nào do Uniswap cung cấp, code nào custom, trust/authority của từng nguồn, source-of-truth on-chain, trạng thái pending/indexed, chainId/PoolKey/address pinning, wallet signing boundaries, reset khi chain/account đổi.  
**Claude review:** mô tả được 1 swap exact input, 1 exact output, 1 LP mint và 1 oracle-stale failure end-to-end.

#### P0-04 — Security / Threat Model

**Đầu ra (theo chính sách một file):** cập nhật **§7 (Threat Model & Known Limitations)** trong Master Spec.  
**Yêu cầu:** phân loại threats (oracle giả lập, giá bị thao túng, sandwich/slippage, reentrancy surface, wrong token/chain, allowance/Permit2, broken frontend, stale quote, malicious RPC, indexer lag/reorg, compromised dependency).  
**AC:** mỗi threat `TH-*` có actor, asset, trust assumption, failure scenario, mitigation, residual risk, linked test ID; LP withdrawal/collect không phụ thuộc oracle; Security Lab demo chỉ local; từ chối claims production audit.  
**Claude review:** đưa ít nhất 3 counterexamples, đặc biệt price-improving trade overshoot, dynamic-fee manipulation và mockUSDC depeg/no-real-USDC value.

#### P0-05 — ADRs: chốt quyết định khó trước code

**Đầu ra (theo chính sách một file):**
- `ADR-0001 — v4-integration-vs-own-amm`: official protocol + pure AMM lab; tradeoffs.
- `ADR-0002 — pool-oracle-direction-guard`: token0/token1 ordering, `sqrtPriceX96` normalization, `zeroForOne`, oracle fail-closed cho **swaps only**, hướng improving/worsening, overshoot limitation, threshold `maxDeviationBps` chờ Owner.
- `ADR-0003 — deviation-fee-policy`: 10/30/60 bps tiers, exact boundary definitions, dynamic fee override bit, deterministic rule; v1 **đề xuất** fee tiers không phụ thuộc trade direction (giảm độ phức tạp và tránh policy chưa xác định).
- `ADR-0004 — approval-and-router`: Universal Router, Permit2/ERC20 allowance, token approval spender exact; không unlimited mặc định.
- `ADR-0005 — chain-oracle-fixture-and-manifest`: Anvil & Sepolia plan; mock oracle limits; immutable settings; version pinning; address manifest verification.

**AC:** mỗi ADR có Context / Options / Decision (PROPOSED) / Consequences / Security impact / Alternatives rejected / Required tests / Owner disposition; không mã hóa một default chưa duyệt như sự thật đã quyết định.  
**Claude review:** verify semantics theo docs pinned (specially Hook permissions, fee units, Router calldata, decimals/PoolKey); nếu không xác minh được thì `BLOCKED`.

#### P0-06 — Frontend Design Freeze

**Codex input:** `§3 (Frontend/UX) của Master Spec`.  
**Output:** cập nhật §3 (Frontend/UX và FE-AC Matrix) trong Master Spec (sau Owner duyệt).  
**AC:** IA/routes, wireframes, typography/colors, responsive, components, quote/Tx state machines, empty/loading/error/cancelled/reverted cases; FE-AC-01..15 có owners/test levels; bigint, quote stale, wrong chain, mock/testnet warnings; không dựng hình/ảnh với thông số bịa ra.  
**Claude review:** mô phỏng review của FE lead và UX accessibility reviewer, phát hiện thiếu case cản trở ký sai tx.

#### P0-07 — API & Data Design (DESIGN ONLY)

**Đầu ra (theo chính sách một file):** `§9 (Data/API) của Master Spec` + `§9 (Indexer Model) của Master Spec`.  
**Design constraints:**
- Chỉ query dữ liệu công khai; backend không lưu private key, không dùng DB để cho phép giao dịch.
- Các read API đề xuất `GET /v1/health`, `/v1/pools/:poolId`, `/v1/activity?address=&cursor=`, `/v1/positions/:owner`, `/v1/guard/:poolId` chỉ **là thiết kế**, phải xác thực feasibility on-chain + indexer prior to commit.
- JSON amount raw dưới dạng **decimal string**, timestamps UTC ISO8601, `chainId`, `poolId`, tx hash, `indexedBlock`, `finalityDepth`, dữ liệu chưa chắc chắn có trạng thái `pending/reorged/confirmed`.
- Table đề xuất: `indexed_blocks`, `chain_events`, `swap_events`, `lp_events`, `sync_cursors`, unique key `(chainId, txHash, logIndex)` (nếu event identity cần blockHash, nêu logic reorg mapping).
- Migration rules, confirmation threshold, backfill/replay, filter theo chain/pool, delete/mark orphaned logs on reorg. Không ghi volume USD khi mock token không có tỷ giá thực.

**AC:** tất cả endpoint có mẫu request/response/error (conceptual), cursor pagination, validation, nguồn dữ liệu, trạng thái unavailable/stale; schema PostgreSQL logical diagram; hai case replay and reorg; không claim đã chạy API.

#### P0-08 — Test Strategy & Traceability

**Đầu ra (theo chính sách một file):** `§10 (Test Strategy) của Master Spec`, `§10 (Traceability) của Master Spec`.  
**AC:** mỗi `FR-*`, `TH-*`, `FE-AC-*` liên kết với ít nhất một test ID hoặc `BLOCKED/TO_BUILD_IN_Pn`, phân biệt unit/integration/fuzz/invariant/E2E; đề xuất Anvil deterministic fixture and oracle manipulation cases; không đặt target coverage % mơ hồ như thay thế chất lượng.

#### P0-09 — Repo Skeleton + Smoke Checks (CHỈ SAU G0A)

**Đầu ra:** scaffolding theo §6 của Master Spec đã được Owner duyệt, `.github/workflows/ci.yml`, config, lockfile pinned, README hướng dẫn chạy, log kiểm thử trong `docs/evidence/P0/`. Quy định agent nằm ở §5 của Master Spec, **không tạo `AGENTS.md` như một đặc tả song song**, trừ khi Owner sau này yêu cầu.  
**AC:** `forge --version`, `node --version`, package manager, `forge fmt --check` (nếu đã có files), `forge build`, TS `typecheck`, `lint` và test smoke chạy thực sự; CI config review và có run evidence nếu Owner cho push.  
**Quan trọng:** khi chưa có remote/CI cloud, ghi `LOCAL_PASS / REMOTE_CI_PENDING`, **không** được claim CI xanh. Không `git init`, `npm install`, clone vào workspace chưa xác minh khi chưa được Owner cấp quyền.

#### P0-10 — Independent Review + Owner Disposition

**Reviewer output:** findings Critical/High/Medium/Low và ít nhất 3 adversarial cases trong chat; ghi review/disposition vào §11 của Master Spec khi Owner cho phép. Evidence máy có thể nằm ở `docs/evidence/P0/`, không cần một file spec review rời.  
**Đầu ra (theo chính sách một file):** xử lý findings, báo changed files, actual command logs, reports.  
**Owner:** quyết định `G0A APPROVED/BLOCKED`, sau đó `G0B PASS/PARTIAL/BLOCKED/FAIL`.  
**AC:** tất cả ADR chốt trạng thái, không High/Critical unresolved, Owner giải thích được fee tier, direction guard, oracle fake-pricing limitation, và sự khác nhau giữa frontend mock vs chain execution.

### 3. Traceability map Phase 0 -> Phase 7

| Phase | Dependency | Exit evidence dự kiến | Không được claim trước |
|---|---|---|---|
| P0 | Scope/ADR/FE/API/threats review | approved docs, smoke logs | chưa có thực thi |
| P1 | P0 | AMM lab math test + Owner walkthrough | chưa chứng minh v4 math |
| P2 | P1 | Anvil swaps, quote, allowance tests | chưa chứng minh hook |
| P3 | P2 | LP NFT lifecycle receipts | chưa chứng minh hooked pool |
| P4 | P3 | Hook tests, price guard, fee tiers, hooked LP receipts | chưa claim MEV-proof |
| P5 | P4 | Wallet->swap/LP UI E2E & accessibility | no live receipt => partial |
| P6 | P5 | indexer restart/reorg, API tests, lab receipts | không tự gọi verified USD volume |
| P7 | P6 | tests/security review, signed testnet manifest & receipts | testnet ≠ mainnet-ready |

Phases có thể được thực hiện song song **chỉ khi dependency đã được ghi rõ và Owner duyệt**, không tự bẻ đường đi để nhanh hơn.

### 4. G0A/G0B acceptance checklist (máy + con người)

#### G0A — Document Design Freeze

- [ ] P0-02 PRD yêu cầu/cases có ID rõ.
- [ ] P0-03 Architecture có call flows & trust boundaries.
- [ ] P0-04 threat model không bỏ sót oracle fail-closed và LP exit.
- [ ] P0-05 ADR 0001..0005 được Owner chấp thuận hoặc có exception cụ thể.
- [ ] P0-06 FE IA/wireframes/copy/15 AC được duyệt.
- [ ] P0-07 API/DB schema draft đủ phân biệt nguồn dữ liệu và reorg.
- [ ] P0-08 traceability matrix gắn được tests với requirements.
- [ ] Claude review tài liệu với ít nhất 3 counterexamples.
- [ ] Owner ghi rõ `G0A=APPROVED`.

#### G0B — Foundation Scaffold

- [ ] Workspace chính xác, không đụng TrustLaunch hoặc repo đang STOP.
- [ ] Skeleton theo thiết kế, dependency/compiler pin.
- [ ] Local smoke checks chạy và log có exit codes thật.
- [ ] CI YAML viết + review; CI cloud nếu chưa chạy phải ghi pending.
- [ ] `git diff`, `git status`, HEAD và danh sách touched files được báo.
- [ ] Claude review; findings có resolution.
- [ ] Owner ghi rõ `G0B=PASS` mới mở Phase 1.

### 5. Các thay đổi cần quyết định (Owner queue)

1. **P0-D01 — App name:** LiqSentry; chưa coi tên miền/trademark đã được xác minh pháp lý.
2. **P0-D02 — FE style:** dark palette, VN default, desktop+mobile wireframes theo FE spec.
3. **P0-D03 — Slippage/Deadline:** default 50 bps / 20 min; max custom 500 bps; confirm UI.
4. **P0-D04 — Oracle config:** mock feed, heartbeat/maxAge, threshold `maxDeviationBps`, decimals policy. **Chưa chốt giá trị maxAge, maxDeviation trong v1**.
5. **P0-D05 — Fee policy:** exact 10/30/60 bps tiers, independent of direction (suggested v1), validation on chain.
6. **P0-D06 — Sepolia guard reject evidence:** không bắt buộc phí gas cho reverted tx chỉ để có hash; cho phép `eth_call` evidence kèm block context + local reverted tx; Owner phải sửa tiêu chí P7 baseline nếu chọn. Tuyệt đối không dùng kết quả eth_call như bằng chứng “confirmed transaction”.
7. **P0-D07 — Indexer:** confirmations, reorg window, query limitations/approach before implement.

### 6. Những điều agent không được làm

Không đọc/hỏi seed phrase hoặc private key. Không tự ký, broadcast, deploy, chi tiền, push, merge, xóa/di chuyển worktree, đổi chain, thay secrets, nâng quyền. Không thay đổi contract source code của TrustLaunch. Không tuyên bố `PASS` khi chưa thực thi lệnh. Không fake explorer links, test outputs, CI runs. Không chuyển Phase 1 khi G0B chưa có Owner approval.

### 7. Output contract cho từng task

```text
Project / Task ID / Assigned scope:
Repo path / Git branch / exact HEAD / local state:
Inputs reviewed (exact files + versions):
Proposed architecture / touched files:
Actual changes (or NONE):
Commands run + exit codes (or NOT RUN):
AC table: PASS | PARTIAL | BLOCKED | FAIL | NOT STARTED
Adversarial/negative scenarios covered:
Outstanding decisions / security limitations:
Claude findings + dispositions (if reviewed):
Owner approvals needed:
Next permitted single action:
```

**Kết luận:** Phase 0 work package là đặc tả nhiệm vụ. P0-01 đã có hai báo cáo audit (Owner sign-off còn pending); P0-02 đã thiết kế DRAFT; các tác vụ implement/repo/CI/test chưa có evidence được xác minh trong Master Spec.

---

## 5. AI Team Working Agreement

> **Thay đổi từ baseline:** Codex/Claude làm việc ngang hàng, có thể thay phiên implement và review theo task; chỉ thị Owner mới nhất có hiệu lực cao nhất.

### Lệnh đầu tiên

Bạn là kỹ sư hỗ trợ, không phải Project Owner. Đọc `§1 (Product Blueprint) của Master Spec` từ đầu đến cuối trước khi hành động.

**Đừng bắt đầu implement ngay khi nhận tài liệu này.** Trước tiên:
1. Đọc `pwd`, `git status --short`, `git branch --show-current`, `git rev-parse HEAD`, git remotes; xác định đúng workspace.
2. Đọc blueprint, README, ADR, current phase checkpoint. Nếu thiếu: `BLOCKED` và nêu thiếu gì.
3. Chỉ hỏi Owner phê duyệt **Phase 0** và danh sách thay đổi cụ thể nếu chưa có yêu cầu triển khai.
4. Lập đề xuất thay đổi: goals, touched files, success criteria, risks, tests, STOP conditions.

### Giới hạn quyền
- Không dùng private key / seed phrase; không đòi key để “test nhanh”.
- Không tự ký, gửi transaction, deploy lên chain, thay đổi RPC/chain, tiêu tiền, push, merge, xóa dữ liệu hoặc nâng quyền.
- Không claim audited, production-ready, MEV-proof, secure 100%.
- Không thêm tính năng OUT-OF-SCOPE hoặc đổi oracle/fee policy/hook permission nếu chưa có ADR + Owner approval.
- Không bỏ/sửa test chỉ để xanh CI hoặc dựng synthetic logs/tx hashes.

### Dev workflow
- Mỗi phase 1 branch, PR/diff nhỏ, có tests + report + review độc lập + Owner approval.
- Codex hoặc Claude triển khai theo nhiệm vụ; agent còn lại review code/diff/test và chỉ ra counterexamples.
- Khi chưa được Owner duyệt, output là **plan + proposed changes** hoặc **local-only changes** trong phạm vi được giao, không hành động remote.
- Nếu claim PASS, phải trỏ đến log/commit/evidence thật và minh bạch phần chưa hoàn thành.

### Output format cho mỗi lần agent trả lời

```text
1. Phase / Task ID:
2. Current git HEAD + workspace:
3. What changed / what not changed:
4. Commands executed (exit status):
5. Acceptance criteria PASS/PARTIAL/BLOCKED/FAIL từng mục:
6. Security risks / assumptions / tests missing:
7. Claude review findings (if already reviewed):
8. STOP conditions / approvals needed:
9. One precise next step:
```

### Điểm bắt buộc để tránh vibe coding
- Mọi logic core (decimal normalization, `zeroForOne`, hook fee override, oracle freshness, slippage) phải được giải thích bằng lý do và test.
- Không được chép nguyên ví dụ tutorial mà không phân biệt mục tiêu production vs learning.
- Chủ dự án phải tự walkthrough được call flow và sửa được một lỗi có test chứng minh.

---

## 6. P0-03 — System Architecture & Trust Boundaries

**Design revision:** P0-03 / v2.2-DRAFT / 13/11/2026. **Trạng thái:** `PASS_CANDIDATE / OWNER_REVIEW_PENDING` ở mức thiết kế; chưa phải Owner sign-off, G0A, implementation hoặc security audit.

### 6.1 Scope, evidence levels và immutable source references

Chương này liên kết FR-001..022/NFR-01..09 ở §2 với integration contracts của §3. Chỉ thiết kế P0-03; §7/§8/§9/§10 vẫn là task pending, chưa được hoàn thành bằng việc bổ sung kiến trúc này.

- **VERIFIED:** đã trực tiếp đọc public source/documentation tại snapshot dẫn chiếu; chỉ xác nhận semantics quan sát được. Không có build, deployed-bytecode hoặc test verification.
- **PROPOSED:** phương án LiqSentry để review, chưa tự trở thành quyết định Owner.
- **OPEN DECISION:** cần chốt trước implementation liên quan; không tự đưa giá trị minh họa vào cấu hình.
- **TO_BUILD_IN_Pn / NOT RUN:** tất cả application tests dự kiến trong chương này chưa chạy.

**VERIFIED về dependency graph, PROPOSED cho implementation:**

| Thành phần | Snapshot tham chiếu đã đọc | Bằng chứng |
|---|---|---|
| Universal Router | Release `2.1.2`; `802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` | [Release](https://github.com/Uniswap/universal-router/releases/tag/2.1.2), [source](https://github.com/Uniswap/universal-router/tree/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3) |
| v4-periphery | `545a5d2a87228167edde48f3b9eda122d1e3c4d6` | [Submodule của Router snapshot](https://github.com/Uniswap/universal-router/tree/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/lib/v4-periphery) |
| v4-core | `59d3ecf53afa9264a16bba0e38f4c5d2231f80bc` | [Submodule của periphery snapshot](https://github.com/Uniswap/v4-periphery/tree/545a5d2a87228167edde48f3b9eda122d1e3c4d6/lib/v4-core) |
| Permit2 | `cc56ad0f3439c502c246fc5cfcc3db92bb8b7219` | [Submodule của Router snapshot](https://github.com/Uniswap/universal-router/tree/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/lib/permit2) |
| Compiler/EVM | Source configs dùng Solidity `0.8.26`, EVM `cancun` | [Router config](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/foundry.toml), [periphery config](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/foundry.toml) |

**OPEN ARC-D01:** dependency/toolchain choice phải được Owner duyệt ở ADR-0005 trước install/build có quyền riêng. Submodule graph chưa chứng minh build thành công. Không dùng `main` như pin; không coi các release có cùng ABI. Chưa xác minh SDK versions, lockfiles, bytecode hoặc constructor dependencies trên Sepolia. Địa chỉ phải đối chiếu [official deployments](https://developers.uniswap.org/docs/protocols/v4/deployments) và exact source/ABI thực dùng, không ghép Router mới với PosM/Quoter cũ chỉ vì cùng chain.

| Source ID | Exact source đã đọc | Nội dung đối chiếu |
|---|---|---|
| SRC-CORE | [IPoolManager](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/interfaces/IPoolManager.sol), [PoolManager](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/PoolManager.sol), [Pool](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/Pool.sol) | Unlock, deltas, settlement, swaps/LP và logs |
| SRC-HOOK | [Hooks](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/Hooks.sol), [LPFeeLibrary](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/LPFeeLibrary.sol) | Permission/address bits, wrapped errors, dynamic/override fee |
| SRC-ROUTER | [UniversalRouter](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/UniversalRouter.sol), [V4Router](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/V4Router.sol), [IV4Router](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/interfaces/IV4Router.sol) | Deadline, command failure, amount bounds, exact-output fill và tuple fields |
| SRC-PAY | [V4SwapRouter](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v4/V4SwapRouter.sol), [DeltaResolver](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/base/DeltaResolver.sol), [AllowanceTransfer](https://github.com/Uniswap/permit2/blob/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/src/AllowanceTransfer.sol) | Payer, actual debt/credit, exact settlement, Permit2 amount/expiration |
| SRC-LP | [PositionManager](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/PositionManager.sol), [Actions](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/libraries/Actions.sol), [Position](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/Position.sol) | NFT authorization, principal/fees, tokenId salt, collect/empty position |
| SRC-READ | [V4Quoter](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/lens/V4Quoter.sol), [StateView](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/lens/StateView.sol) | Simulation, slot0, position liquidity/fee growth |
| SRC-ORACLE | [Chainlink API](https://docs.chain.link/data-feeds/api-reference) | Answer, decimals, updatedAt; feed/config chưa chọn |
| SRC-CLIENT | [viem simulation](https://viem.sh/docs/contract/simulateContract), [receipt/replacement](https://viem.sh/docs/actions/public/waitForTransactionReceipt) | Client observation, không phải finality hoặc execution guarantee |
| SRC-REORG | [Geth subscriptions](https://geth.ethereum.org/docs/interacting-with-geth/rpc/pubsub) | Removed/repeated logs, subscription limitations |

### 6.2 Overall System Architecture và authority boundaries — PROPOSED

```mermaid
flowchart LR
    W["User wallet"] -->|"account and signatures"| FE["React TypeScript - wagmi viem"]
    FE -->|"reviewed signing request"| W
    W -->|"execute with deadline"| UR["Universal Router"]
    W -->|"modifyLiquidities"| POSM["PositionManager"]
    W -->|"approve spender allowance"| P2["Permit2"]
    W -->|"approve Permit2"| TOK["WETH and MockUSDC"]
    FE -->|"eth_call"| Q["V4Quoter"]
    FE -->|"same-block reads"| SV["StateView"]
    Q -->|"simulated unlock and swap"| PM["PoolManager"]
    SV -->|"read state"| PM
    UR -->|"unlock swap settle take"| PM
    POSM -->|"unlock modify settle take"| PM
    UR -->|"authorized transfer"| P2
    POSM -->|"authorized transfer"| P2
    P2 -->|"transferFrom user to manager"| TOK
    TOK -->|"settled assets"| PM
    PM -->|"beforeSwap"| HK["LiqSentryHook"]
    HK -->|"validated read"| OA["PriceOracleAdapter"]
    OA --> OF["Local mock or Sepolia feed"]
    PM -->|"pool logs"| IX["Node TypeScript indexer"]
    POSM -->|"NFT and position logs"| IX
    IX -->|"atomic projections and cursor"| DB["PostgreSQL"]
    DB --> API["Read-only REST API"]
    API -->|"provenance and watermark"| FE
    LAB["Isolated Anvil Security Lab"] -.->|"recorded local evidence"| FE
```

| Boundary | Authority / source of truth | Rule |
|---|---|---|
| Wallet–FE | Wallet giữ key và chấp thuận chữ ký; FE chuẩn bị request | Không auto-sign; chain/account/calldata phải khớp review |
| FE–RPC | RPC cung cấp chain state/receipt | Bind chain/block/hash/manifest; RPC sai là residual trust risk, UI không là trustless verifier |
| Router/PosM–PoolManager | Official contracts xử lý unlock, math và settlement | Dùng standard periphery, không viết custom production router hoặc thanh toán thay protocol |
| PoolManager–Hook | Configured manager được gọi callback | Full PoolKey checks; không whitelist chỉ Router làm Quoter bị chặn |
| Hook–Oracle | Source/adapter là trust dependency của swaps | Fail-closed nếu invalid/revert; direct LP exit không phụ thuộc oracle |
| Chain–Indexer/API | Canonical chain có authority, DB là read model | Lag/reorg/provenance rõ; API không ký, giữ key hoặc authorize giao dịch |
| Lab–App | Fixture và evidence thuộc local revision/environment | Lab UI không có wallet-sign path; không chạy attack harness trên public chain |
| Owner–configuration | Owner duyệt architecture/config/chain actions | DRAFT không cấp quyền deploy, upgrade hoặc admin override |

App hỗ trợ một pool không có nghĩa protocol cấm người khác gọi pool, tạo pool khác dùng cùng hook hoặc tạo direct-core LP positions. UI allowlist không là global access control.

### 6.3 Component responsibilities và integration contracts

Custom interface names là conceptual design, chưa phải ABI/code. Official ABI sinh từ exact source được chọn; không chép một tuple tutorial khác release.

| ID / component | Origin / responsibility | Dependencies; input → output | Call flow |
|---|---|---|---|
| C01 PoolManager | Uniswap singleton: pool state/assets, concentrated liquidity, flash accounting | PoolKey, swap/modify/init params → deltas, fees, ticks, logs | Router/PosM unlock → callback → swap/modify → settle/take; manager gọi hook |
| C02 Universal Router | Uniswap: command/action execution cho single-hop swap | C01/C04; encoded params/deadline → receipt và token transfers | Wallet → execute → V4Router → C01; Permit2 kéo ERC-20 từ payer vào manager |
| C03 PositionManager | Uniswap: NFT LP lifecycle, action batching | C01/C04; tokenId/ticks/L/bounds/deadline → NFT/liquidity/token changes | Wallet → modifyLiquidities → manager.modifyLiquidity → settle/take/close currency |
| C04 Permit2 | Uniswap: owner-token-spender allowances có amount/expiry | Token approval + allowance nội bộ → authorized transfer hoặc failure | Wallet đặt cả hai lớp; Router/PosM tiêu allowance riêng |
| C05 LiqSentryHook | Custom: oracle validation, direction guard, LP fee override | Immutable manager/pair/spacing/adapter/policy; callback → selector, zero hook delta, flagged fee | Manager → beforeSwap → C06/C07; không có swap-for-user hoặc token transfer entry point |
| C06 PriceOracleAdapter | Custom: source boundary và normalized reference | Configured feed/decimals/orientation → O18, updatedAt, source identity hoặc error | Hook/read client → view → local mock hoặc proposed Chainlink proxy |
| C07 Dynamic Fee Policy | Custom pure library/logic: deterministic tier | Valid deviation + approved thresholds → raw LP fee units | Hook gọi nội bộ; không admin, custody hoặc mutable storage |
| C08 PoolKey/PoolId | Uniswap types + app manifest: exact pool identity | Sorted currencies, fee, spacing, hook → PoolId; chain/manager bổ sung identity | FE/Quoter/Router/manager/indexer dùng cùng manifest |
| C09 WETH | Verified standard WETH implementation; 18-decimal ERC-20 | Balance/allowance → transfers | V1 dùng WETH ERC-20; native wrap UI chưa bổ sung |
| C10 MockUSDC | Demo token, custom fixture dùng thư viện chuẩn; 6 decimals | Environment-specific mint policy, balances/allowances → transfers | Không rebasing/fee-on-transfer; không bảo chứng USD |
| C11 V4Quoter | Uniswap: simulated amount quote | C01, PoolKey/mode/amount/hookData → estimate/gas hoặc revert | FE eth_call tới hàm non-view; simulated swap/revert không broadcast |
| C12 StateView | Uniswap: pool/position reads | C01, PoolId/position key → sqrtPrice/tick/L/fee growth | Same-block eth_call; không thay Quoter hoặc external oracle |

| Component | Access / revert or unavailable cases | Security risk / phase tests |
|---|---|---|
| C01 | Permissionless APIs chịu lock/callback/settlement rules; wrong currencies/ticks, uninitialized pool, zero amount, unsettled deltas → revert | Wrong manager/accounting; SW-01/02/03, LP-01/02 tại P2/P3; P4 regression |
| C02 | Deadline/command/ABI/bounds/fill/allowance failure → revert; payer cần authority spend | Allow-revert hoặc payer/recipient sai; SW-03, SW-APR-001..004, SW-02 tại P2/P5 |
| C03 | Modify/burn cần owner/approved operator; invalid NFT/range/limits; empty-position zero poke → revert | LP slippage/salt/deprecated actions; LP-OWN-001, LP-SLIP-001, LP-FEE-001..003 tại P3/P4 |
| C04 | Owner đặt allowance của mình; spender dùng permission còn hạn và đủ amount | Wrong spender, unlimited defaults, unsafe casts; SW-APR-001..004 tại P2/P3/P5 |
| C05 | only configured manager + full supported key; bad oracle/domain/direction → custom error | Callback/pool bypass, wrong flags; GD-POOL-001, OR-01, GD-01/02, FEE-BOUNDARY-001 tại P4 |
| C06 | Read-only adapter immutable source config; mock setter theo fixture access policy; invalid answer/time/decimals/call → reject | Source compromise/staleness/MockUSDC assumption; OR-01, LP-EXIT-STALE-001 tại P4/P7 |
| C07 | Pure; config validation chặn invalid tier/threshold trước use | Rounding/manipulated spot; FE-01, FEE-BOUNDARY-001 và economic scenarios tại P4 |
| C08 | Mọi key/address phải khớp chain/manager/manifest | Baseline/hooked pool confusion, initialization race; SW-DEC-001, GD-POOL-001, DEP-001..004 tại P2/P4/P7 |
| C09/C10 | Standard token permissions; balance/allowance thiếu → fail; mock mint authority được công bố | Wrong token/decimals/code, arbitrary mint ảnh hưởng demo; token fixture checks và SW-DEC-001 tại P2/P7 |
| C11 | Public simulation; pool/oracle invalid → unavailable | Quote không tự chứng minh exact-output fill hoặc exact-input consumption; SW-QUO-001 + Router simulation tại P2/P4 |
| C12 | Public read; wrong/empty pool hoặc mixed snapshot → app unavailable | Stored fee không phải executed override; core position owner không phải NFT owner; LP-FEE-001..003, UI-GUARD-001..003 tại P3/P5 |

### 6.4 PoolKey, manifest và deterministic deployment — PROPOSED

`PoolKey=(currency0,currency1,fee,tickSpacing,hooks)`; currency0<currency1 theo giá trị địa chỉ. `PoolId=keccak256(abi.encode(PoolKey))` với đúng static tuple. App/DB identity là `(chainId,poolManagerAddress,poolId)` vì PoolId không tự chứa chain hoặc manager.

- P2/P3 dùng unhooked baseline riêng; P4 tạo pool sản phẩm mới. Product PoolKey có hook address, explicit tickSpacing và `fee=0x800000` đúng DYNAMIC_FEE_FLAG, không OR thêm tier.
- Expected key của hook xây từ configured pair/spacing/dynamic flag và `address(this)`; không đưa expected PoolId chứa chính hook address vào constructor theo cách tạo vòng init-code hash.
- Manifest chứa chain/deploymentId/config revision, source/ABI digests, compiler/EVM/build settings, addresses và code hashes/constructor links của manager/router/PosM/Permit2/Quoter/StateView/tokens/feed, decimals, full PoolKeys/IDs, deployment blocks, initial price và CREATE2 deployer/salt/init-code hash.
- Bootstrap tương lai: deterministic local fixture deploy dependencies/tokens/feed → adapter → mine/deploy hook → derive PoolKey/Id → initialize → seed qua PosM → record state/balances/NFTs. Pin Anvil hardfork hỗ trợ Cancun/transient storage; core CI không cần public RPC.
- CREATE2 address phụ thuộc deployer, salt, init code và constructor args. beforeSwap-only cần `uint160(hook) AND 0x3fff = 0x0080`; thêm afterSwap là `0x00c0`. Không bật return-delta flags. Base-hook/helper package và deployment script còn cần chọn/review.
- Initialization là permissionless; beforeSwap-only không gate initialize/donate/LP hoặc mọi unknown pool. Phát hiện existing state ngoài manifest thì dừng; runtime LP bounds vẫn bắt buộc. Preflight không loại bỏ initialization front-running; bảo vệ bootstrap atomic mạnh hơn cần review riêng.
- FE kiểm tra chain, code presence, expected manager/Permit2 links khi có getters; API không cung cấp authority thay manifest. Mismatch → không ký.
- Chưa có addresses/salt/transaction LiqSentry thật; local/Sepolia deployment chỉ ở task có quyền; P7 cần exact actions/gas cap Owner duyệt.

### 6.5 Shared request, amounts, approvals và quote boundary — PROPOSED

Request snapshot gồm chain/deployment/config digest, account, full PoolKey/PoolId, tokenIn/out, mode, exact raw amount, slippage, quote block/hash/time, requestId, payer/recipient và deadline. Quote/allowance/review cache keys chứa fields ảnh hưởng kết quả; bỏ late response của requestId cũ.

Raw token amounts/prices dùng bigint/integer, display không quay lại thành calldata. Proposed app cap `0<exactAmount,maxIn≤2^127−1` phù hợp signed deltas/Quoter casts; quote results và uint128/uint160 casts đều range-check, không silently truncate. Cap là OPEN ARC-D02.

Với B=10_000, s=slippageBps:
```text
exact-input minOut = floor(quotedOut × (B−s) / B), minOut > 0
exact-output maxIn = ceil(quotedIn × (B+s) / B)
deadline = reviewed source-block timestamp + selected duration
```

Defaults/ranges/TTL trong §3 vẫn PROPOSED. Enforce Unix-seconds deadline ở contract; source block quá cũ hoặc gần expiry thì refresh/review, không tự đổi request đã ký.

| Approval layer | Transaction target/function | Spender/cap/expiry |
|---|---|---|
| ERC-20 → Permit2 | Token.approve(Permit2,cap) | Owner là wallet; spender chính xác Permit2; ERC-20 allowance không có expiration mặc định |
| Permit2 → swap | Permit2.approve(token,Router,cap,expiration) | Router từ manifest; không phải PoolManager; cap theo maximum reviewed input |
| Permit2 → LP | Permit2.approve(token,PosM,cap,expiration) | Allowance riêng từng token/PosM; mint/increase có thể cần cả hai tokens |

Đọc token.allowance và Permit2.allowance(owner,token,spender). V1 dùng approvals on-chain, không signature permit phức tạp. ERC-20 allowance cho Permit2 dùng chung với các Permit2 spenders của token, allowance nội bộ riêng từng spender. Proposed cap là maximum spend đã review; không unlimited mặc định; expiry đủ bao phủ flow/deadline nhưng số cụ thể còn OPEN ARC-D04. UI mô tả revoke riêng từng lớp, không gọi revoke một lớp là thu hồi mọi quyền.

Mỗi approval là transaction riêng: review/sign/hash/receipt; thành công của approval không đồng nghĩa swap thành công. Sau mỗi receipt re-read; sau toàn bộ approvals re-quote và simulate đúng Router request. Nếu cap thiếu sau refresh thì yêu cầu approval bổ sung có review, không tự nâng quyền.

Quote dùng V4Quoter qua eth_call trên đúng chain/block/key; StateView và oracle preview cùng block. Quoter gas estimate chưa bao gồm đầy đủ Router/approval/settlement gas. Stored slot0.lpFee không chứng minh per-swap fee override.

Quoter snapshot trả amount estimate nhưng không tự chứng minh full exact-output fill. Khi allowances sẵn, simulateContract/eth_call **đúng Router request**, account, payer, limits và deadline; source Router có V4ExactOutputUnfilled. Simulation thành công vẫn có thể bị state changes sau ký làm transaction revert. RPC/quote lỗi → unavailable, không dùng x*y=k lab làm fallback.

### 6.6 Swap execution: exact-input và exact-output

**VERIFIED source semantics, PROPOSED payment policy:** dùng `UniversalRouter.execute(commands,inputs,deadline)`; một V4_SWAP command không allow-revert. Không expose arbitrary commands, OPEN_DELTA sentinel hoặc hookData do người dùng cung cấp.

| Mode | Actions trong V4_SWAP | Payer/recipient và postconditions |
|---|---|---|
| Exact-input | SWAP_EXACT_IN_SINGLE → SETTLE(input,amountIn,true) → TAKE_ALL(output,minOut) | Wallet caller là payer/recipient; exact amountIn được settle; output≥minOut; mọi manager delta phải về 0 |
| Exact-output | SWAP_EXACT_OUT_SINGLE → SETTLE_ALL(input,maxIn) → TAKE_ALL(output,amountOut) | Chỉ trả actual input debt; actual input≤maxIn và actual output≥requested; không chuyển toàn maxIn rồi giữ tiền dư |

**Exact-input consumption policy PROPOSED:** FR-004 cố định lượng bán. SETTLE_ALL chỉ thanh toán actual debt và có thể chấp nhận partial input khi swap chạm giới hạn liquidity/price. Đề xuất dùng standard SETTLE với explicit amountIn và payerIsUser=true; trong single-hop, zero-return-delta plan không có action tiêu/trả credit input, nếu swap tiêu thiếu thì over-settlement để lại positive delta và PoolManager.unlock revert CurrencyNotSettled. Đây là lập luận từ SRC-CORE/SRC-PAY, **chưa có executable proof**; cần SW-01 partial-consumption regression trước chấp thuận. Không thêm custom router. Nếu Owner chọn budget/partial-input semantics thì phải ghi rõ thay đổi acceptance ở ARC-D04 trước triển khai.

Single-swap ABI của snapshot gồm full PoolKey, zeroForOne, exact amount, bound, `minHopPriceX36`, hookData; không dùng tuple cũ thiếu field. Proposed request đặt minHopPriceX36=0 explicit, bảo vệ bằng minOut/maxIn; hookData rỗng. Không tự coi per-hop field này là post-swap oracle bound.

Tại PoolManager: amountSpecified âm cho exact-input, dương cho exact-output; zeroForOne=true luôn là input currency0 → output currency1. App dùng official encoding, không đảo direction theo dấu mode.

Sơ đồ exact-input dưới đây là happy path; quote/simulation lỗi thì dừng trước signing, oracle/guard failure thì abort execution trước settlement. Sơ đồ exact-output thể hiện riêng các nhánh lỗi runtime.

**Exact-input:** validate wallet/network/manifest → parse amount/balance và ETH gas budget → quote → minOut → kiểm tra hai allowance layers → approvals nếu cần → fresh quote + full Router simulation → review request → wallet ký/broadcast → hash submitted → runtime hook/Router checks → receipt chain gốc → kiểm tra actual transfers/output/bounds → refresh và reconcile history.

```mermaid
sequenceDiagram
    participant UI as Frontend
    participant W as Wallet
    participant Q as V4Quoter
    participant T as ERC20
    participant P2 as Permit2
    participant R as UniversalRouter
    participant PM as PoolManager
    participant H as LiqSentryHook
    participant O as OracleAdapter
    participant RPC as ChainRPC
    UI->>Q: eth_call exact-input quote at block B
    Q-->>UI: estimatedOut or error
    opt ERC20 allowance missing
        UI->>W: Review approval to Permit2
        W->>T: approve Permit2 with cap
        UI->>RPC: Wait receipt and re-read allowance
    end
    opt Permit2 allowance missing or expired
        UI->>W: Review Router cap and expiry
        W->>P2: approve token for Router
        UI->>RPC: Wait receipt and re-read allowance
    end
    UI->>Q: Fresh quote after approvals
    UI->>R: eth_call full Router request
    R-->>UI: Simulation result or revert
    UI->>W: Review minOut and request signing
    W->>R: Broadcast execute with deadline
    W-->>UI: Submitted hash
    R->>PM: unlock
    PM->>R: unlockCallback
    R->>PM: swap exact-input
    PM->>H: beforeSwap
    H->>O: Validate reference
    O-->>H: Price and timestamp or revert
    H-->>PM: Selector, zero delta, fee override
    PM-->>R: Swap delta
    R->>P2: Transfer explicit amountIn to PM
    P2->>T: transferFrom payer to PM
    R->>PM: Settle exact input and take output
    Note over R,PM: Any remaining currency delta makes unlock revert
    UI->>RPC: Read canonical receipt on original chain
    RPC-->>UI: Status logs and block context
```

**Exact-output:** parse target output → estimate input → ceil maxIn → balance/allowances theo maxIn → approvals → re-quote/simulate → review → execute. Nếu price limit/liquidity exhaustion khiến pool trả thiếu output, Router snapshot có fill check và revert; input≤maxIn một mình không đủ. Allowance chưa tiêu vẫn tồn tại tới expiry/revoke, không phải tiền hoàn từ Router.

```mermaid
sequenceDiagram
    participant UI as Frontend
    participant W as Wallet
    participant Q as V4Quoter
    participant R as UniversalRouter
    participant PM as PoolManager
    participant H as LiqSentryHook
    participant P2 as Permit2
    participant RPC as ChainRPC
    UI->>Q: eth_call exact-output estimate
    Q-->>UI: estimatedIn
    Note over UI,W: Compute ceil maxIn and complete both allowance layers
    UI->>Q: Fresh quote after approvals
    UI->>R: Simulate exact Router request
    R-->>UI: Fill and bound result or revert
    UI->>W: Review output maxIn and deadline
    W->>R: Broadcast exact-output request
    W-->>UI: Submitted hash
    R->>PM: unlock
    PM->>R: unlockCallback
    R->>PM: swap positive amountSpecified
    PM->>H: beforeSwap oracle direction and fee
    alt Oracle or guard failure
        H-->>PM: Revert
        Note over R,PM: Failure propagates and reverts the transaction
        UI->>RPC: Read reverted receipt
    else Valid callback
        H-->>PM: Selector zero delta and fee override
        PM-->>R: Actual input and output delta
        alt Short output or excessive input
            Note over R,PM: Router bounds failure reverts the transaction
            UI->>RPC: Read reverted receipt
        else Full fill within maxIn
            R->>P2: Transfer actual input from payer to PM
            R->>PM: Settle debt and take output to caller
            UI->>RPC: Read success receipt and verify transfers
        end
    end
    Note over UI,RPC: Quote or simulation does not guarantee mined result
```

**Revert paths:** wrong ABI/pool/amount, deadline expired, token allowance/balance thiếu, Permit2 hết hạn, minOut/maxIn violation, insufficient full fill/input consumption, bad oracle/domain/direction, unresolved deltas. Wrong chain/manifest và thiếu ETH gas phải ngăn ở FE trước request; user reject không có hash. Hash không phải receipt.

**Verification:** receipt success đúng chain/to/request; supported-pool Swap log, settlement transfers và recipient/limits đúng. Isolated local fixture đối chiếu pre/post balances. Public balanceOf ở block N−1/N chứa mọi transaction trong block, không tự là per-transaction delta: dùng receipt-scoped transfers, nếu chưa đủ thì amounts unknown. Revert hoàn tác execution state, không hoàn gas/nonce hoặc approvals đã mined ở transaction trước.

### 6.7 Concentrated liquidity, LP lifecycle và accounting

NFT biểu diễn L trong range [tickLower,tickUpper); không phải số dư token hoặc giá trị USD. Ngoài range có thể chỉ còn một token. Pool active liquidity không phải tổng TVL hoặc tổng L của mọi NFT.

Với a=sqrt(lower price), b=sqrt(upper price), p=sqrt(current price), tất cả theo raw currency1/currency0 và a<b, công thức lý tưởng trước rounding:
```text
p≤a:      amount0=L×(b−a)/(a×b); amount1=0
a<p<b:    amount0=L×(b−p)/(p×b); amount1=L×(p−a)
p≥b:      amount0=0;            amount1=L×(b−a)
```

Amounts là raw currency0/1, normalize decimals sau. Dùng standard TickMath/SqrtPriceMath và [LiquidityAmounts](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/libraries/LiquidityAmounts.sol), không float. Từ budgets tính L rounding xuống; amount cần trả cho explicit L rounding lên theo core; principal out theo rounding của release.

Ticks: lower<upper, chia hết cho positive spacing, trong usable TickMath bounds. Negative tick alignment dùng mathematical floor/ceil đúng dấu, không truncation giả floor. Presets §3 không thay runtime checks.

Range UI hiển thị canonical MockUSDC/WETH. Khi WETH là currency1, phép nghịch đảo đổi thứ tự hai price endpoints; đổi nhãn price range nhưng không đảo tickLower/tickUpper gửi PosM. In/out-of-range dùng current tick từ slot0 và điều kiện tickLower≤tick<tickUpper, không so rounded display price.

| Operation | Proposed actions qua modifyLiquidities với deadline | Authority/bounds/result |
|---|---|---|
| Mint | MINT_POSITION(full key,ticks,explicit L,max0,max1,owner); SETTLE_PAIR | Owner/payer mặc định wallet caller; token approvals cho PosM; receipt+Transfer mint+chain read xác nhận tokenId/owner/L |
| Increase | INCREASE_LIQUIDITY(tokenId,explicit deltaL,max0,max1); CLOSE_CURRENCY(currency0); CLOSE_CURRENCY(currency1) | Owner/approved operator; principal max checks; mỗi currency net debt được trả, net credit được lấy về caller |
| Decrease | DECREASE_LIQUIDITY(tokenId,deltaL,min0,min1); TAKE_PAIR | deltaL≤L, authorized caller; minima trên principal, fees không được che principal slippage |
| Collect | DECREASE_LIQUIDITY(tokenId,0,0,0); TAKE_PAIR | L>0 và quyền hợp lệ; không giả định có COLLECT command hoặc collect() ABI |
| Close | BURN_POSITION(tokenId,min0,min1); TAKE_PAIR | Rút L còn lại, realize fees, burn NFT; UI review rõ burn và verify ownerOf không còn NFT |

**Net settlement quan trọng:** increase có thể nhận ròng một token nếu accrued fees lớn hơn principal cần thêm. SETTLE_PAIR giả định debt và có thể DeltaNotNegative khi net credit; CLOSE_CURRENCY tại SRC-LP xử lý cả hai dấu. Helper này lấy/trả với wallet caller, không arbitrary recipient. V1 proposed payer/recipient là caller; nếu caller là approved operator thì UI phải mô tả beneficiary này rõ, không tự gọi caller là NFT owner. Operator CTA/copy còn OPEN ARC-D05. Các action TAKE_PAIR dùng recipient caller được review.

Không dùng MINT_POSITION_FROM_DELTAS/INCREASE_LIQUIDITY_FROM_DELTAS: snapshot đánh dấu deprecated vì thiếu minimum-liquidity protection. Zero-liquidity collect trên empty position có thể CannotUpdateEmptyPosition; UI không hứa thành công. Full decrease đã realize/settle fees, không bịa v3 tokensOwed còn lại.

**LP slippage PROPOSED:** cùng-block estimate của explicit L; max_i=ceil(required_i×(B+sLP)/B) cho mint/increase; min_i=floor(principalOut_i×(B−sLP)/B) cho decrease/close. Zero component không biến thành unlimited. sLP/defaults và rounding fixtures còn OPEN; không tự coi swap tolerance là LP policy được duyệt.

```mermaid
flowchart TD
    A["Read manifest pool and wallet"] --> B["Choose mint or existing tokenId"]
    B --> C["Validate ticks or owner and operator"]
    C --> D["Read L and quote integer principal bounds"]
    D --> E["Complete approvals and refresh estimates"]
    E --> F["Review action beneficiary and deadline"]
    F --> G["PosM checks authority and performs selected liquidity action"]
    G --> V["Enforce principal min or max bounds"]
    V --> K{"Selected operation"}
    K -->|"Mint"| S["SETTLE_PAIR"]
    K -->|"Increase"| N["CLOSE_CURRENCY for both tokens"]
    K -->|"Decrease collect or close"| T["TAKE_PAIR to caller"]
    S --> Z["Verify receipt NFT lifecycle L and transfers"]
    N --> Z
    T --> Z
    Z --> Q["Refresh chain state and reconcile history"]
    O["Oracle stale"] -.->|"does not gate direct LP operation"| G
```

**Core vs NFT identity VERIFIED:** core owner là PosM address; salt=bytes32(tokenId); core position key=keccak256(abi.encodePacked(PosM,tickLower,tickUpper,salt)). NFT owner=PosM.ownerOf(tokenId), khác core owner; hai NFT cùng range vẫn khác salt. On-chain operator permission có thể đổi giữa review/execution; FE/DB không cấp quyền thay contract.

Fee estimate tại một canonical block: đọc L và fee growth của đúng core position:
```text
deltaGrowth_i=(feeGrowthInside_i−feeGrowthInsideLast_i) mod 2^256
uncollected_i=floor(L×deltaGrowth_i/2^128)
```

Modular subtraction bám core; không làm checked subtraction sai ở legitimate wrap. Modify realizes fees vào deltas; core ModifyLiquidity event không chứa đủ principal/fees. Không lấy global growth×current L làm lifetime fees khi L/ownership đã đổi. Invalidate fee view sau swap/modify; thiếu state/source → unavailable.

Không giả định ERC-721 có enumeration/tokensOfOwner. P5 có thể scan Transfer từ deployment block/known receipts rồi verify owner/pool; RPC scan giới hạn thì nêu coverage. P6 indexer backfill inventory trong scope manager/pool; chuyển/burn NFT cập nhật lịch sử, không gán lịch sử cũ cho current owner.

Direct decrease/collect/close không gọi oracle, guard hoặc API authorization; stale oracle không là điều kiện reject. NFT rights, liquidity, bounds, deadline và token rules vẫn áp dụng. Zap/rebalance chứa swap leg có thể revert toàn transaction, nhưng nằm ngoài v1.

### 6.8 TradeGuard: math, permissions, alternatives và security limits

#### 6.8.1 Canonical price, decimals và arithmetic domain — PROPOSED

Canonical price P là **MockUSDC cho một WETH**. ETH/USD chỉ là reference dưới giả định demo MockUSDC=1 USD; không phải bảo chứng kinh tế token mock. S=sqrtPriceX96, Q=2^96; d0/d1 là decimals:
```text
rawRatio1Per0 = S²/Q²
humanPrice1Per0 = (S²/Q²) × 10^(d0−d1)
P = humanPrice1Per0      nếu currency0=WETH
P = 1/humanPrice1Per0    nếu currency1=WETH
P18 = floor(P×10^18)
O18 = floor(oracleAnswer×10^18/10^oracleDecimals)
```

Square uint160 có thể cần 320 bits. Không làm S*S bằng uint256 trên toàn TickMath domain rồi hy vọng mulDiv sửa overflow đã xảy ra. **ARC-D02 đề xuất bounded domain** dễ giải thích cho cặp 18/6:
```text
require S protocol-valid and S≤2^128−1
R=S*S                                            // exact uint256 in this domain
currency0=WETH: P18=mulDiv(R,10^30,2^192)
currency1=WETH: P18=mulDiv(2^192,10^30,R)
require 1≤P18,O18≤P_MAX, P_MAX=2^192−1
require 0≤expectedOracleDecimals≤18 and observed decimals match
require 1≤M=maxDeviationBps≤10_000
```

mulDiv là full-precision floor từ official math library; đây là công thức thiết kế, chưa code/test. Oracle signed answer phải >0 trước cast; kiểm tra answer≤floor(P_MAX×10^oracleDecimals/10^18) trước normalize. Không hardcode feed decimals=8; expected decimals/orientation lấy từ approved config.

Miền này **không bao phủ toàn TickMath**. Giá pool ngoài domain bị reject, kể cả direction phục hồi; actor đẩy pool ra domain có thể gây swap DoS. LP exits vẫn không phụ thuộc domain/oracle. Owner cần duyệt liveness tradeoff hoặc giao thiết kế full-domain math trước P4; chưa coi cap này ACCEPTED. Canonical quantization nhỏ hơn một đơn vị 10^-18; threshold policy được định nghĩa trên P18/O18 integer, không trên display.

#### 6.8.2 Deviation và improving direction — PROPOSED

Đặt delta=abs(P18−O18), B=10_000:
```text
deviationBpsDisplay=floor(delta×B/O18)
withinLimit=(delta×B≤M×O18)
```

Dùng cross-products để so threshold, không dùng displayed bps đã floor. Miền P_MAX bảo đảm các cross-products dưới uint256. Fee threshold 50/200 bps cũng so delta×B với 50×O18 / 200×O18.

| Token ordering | zeroForOne | Canonical P đi | Improving khi |
|---|---|---|---|
| c0=WETH, c1=MockUSDC | true: bán WETH | giảm | P18>O18 |
| c0=WETH, c1=MockUSDC | false: mua WETH | tăng | P18<O18 |
| c0=MockUSDC, c1=WETH | true: mua WETH | tăng | P18<O18 |
| c0=MockUSDC, c1=WETH | false: bán WETH | giảm | P18>O18 |

Bảng áp dụng cả exact-input/output; không đổi direction theo dấu amountSpecified. P18=O18 thuộc withinLimit. Baseline policy A: valid oracle + withinLimit → allow; ngoài M chỉ cho improving; worsening → explicit revert. Improving chỉ là hướng ban đầu, không chứng minh post-price/deviation tốt hơn.

#### 6.8.3 Oracle, PoolKey và callback authority

Order: only configured PoolManager → full supported PoolKey → reference validity → normalized spot/reference domain → direction → fee override. Key kiểm tra cả currencies, spacing, dynamic flag, hooks=address(this), không chỉ pair. Callback sender parameter có thể là Router/Quoter/periphery khác, không tự là trader wallet; actual msg.sender phải manager.

Reference checks: answer>0; updatedAt!=0; updatedAt≤block.timestamp; age≤maxAge; observed decimals/orientation/source khớp approved config. Check future trước timestamp subtraction. Read revert/malformed data → explicit fail-closed error, không fallback về 0/default/pool spot. Chainlink answeredInRound không tự được thêm như điều kiện universal vì interface hiện đánh dấu trường đó deprecated; adapter bám feed/version thực chọn.

Local mock có deterministic answer/time/reset trong isolated fixture; setter authority phải nêu rõ. Sepolia ưu tiên **đánh giá** Chainlink ETH/USD proxy theo PRD DEC-03; permissioned mock là alternative với updater trust công khai. maxAge/M/feed address/heartbeat/source bounds/setter policy vẫn OPEN ARC-D03. Không thêm admin đổi oracle/fee/threshold hoặc bypass guard sau deploy. Immutable adapter address không xóa trust vào source/proxy operators.

#### 6.8.4 Dynamic LP fee và economic risks

VERIFIED tại SRC-HOOK: dynamic PoolKey.fee là 0x800000; override fee cần 0x400000; beforeSwap return đúng selector, zero BeforeSwapDelta và flagged uint24 LP fee. Dynamic stored LP fee khởi đầu 0 trong source, nên thiếu override bit không là fallback an toàn.

PROPOSED ARC-D07: ≤50 bps →10 bps; (50,200]→30 bps; >200→60 bps, độc lập direction. Raw units 1000/3000/6000 (1 bps=100 units); return bitwise OR với 0x400000. Tiers và M độc lập; rejected swap không có executed fee. Không thêm stored-fee mutation/admin route cạnh tranh policy.

Phí cao khi lệch lớn có thể làm arbitrage recovery chậm hoặc không có lãi; discount improving có thể hỗ trợ recovery nhưng thêm branches và giảm fee. Actor có thể giao dịch trước để đổi pre-state tier; cần đo manipulation cost, fees/gas, inventory exposure và price path. Chưa chứng minh attack có lợi nhuận hoặc được ngăn hoàn toàn.

[ProtocolFeeLibrary snapshot](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/ProtocolFeeLibrary.sol) kết hợp directional protocol p và LP fee l (units 10^-6):
`totalFee=p+l−floor(p×l/1_000_000)`. Swap.fee là total fee; chỉ bằng LP override khi p=0. Không dùng total event fee×volume làm LP revenue mà bỏ protocol component/tick rounding.

#### 6.8.5 Before-only so với beforeSwap + afterSwap

| Tiêu chí | A: beforeSwap only — khuyến nghị PROPOSED | B: beforeSwap+afterSwap — OPEN |
|---|---|---|
| Protection | Oracle validity, pre-state direction, LP fee; không post-price bound | Có thể reject bằng post-state predicate sau core swap |
| Formula | withinLimit hoặc improving direction ở §6.8.2 | B1: D_after≤M luôn; B2: nếu D_before≤M thì D_after≤M, ngoài M yêu cầu D_after<D_before |
| Recovery | Có thể overshoot oracle | B1 có thể khóa gradual recovery; B2 cho recovery nhưng không bảo đảm post-deviation≤M khi khởi đầu ngoài M |
| Gas | Một hook callback/reference/state path | Thêm callback/state read/context; chưa benchmark, không bịa gas savings |
| Complexity | Ít trạng thái, unit/fuzz/invariant rõ | Phải formalize pre/post reference sample, context cleanup/reentrancy/multiple swaps và Quoter parity |
| Exact-in/out | Standard Router limits/settlement; outcome vẫn có thể revert | Thêm post-check có thể rollback cả swap/settlement, cần tests cả hai modes |
| Liquidity | Direct LP operations không gọi swap hook | Swap-only permissions vẫn không gate direct LP; composite LP+swap có thể rollback |
| Deployment | Low permission bits 0x0080 | Low bits 0x00c0; đổi variant cần hook/pool identity mới |

D_before/D_after ở B là rational deviation theo **cùng reference sample**, không displayed bps đã floor. Nếu chọn B cần ADR-0002, technical spike được giao riêng, context lifetime/cleanup và test results; không tự chọn B1/B2 hoặc sửa permission flags ở P0-03. B cũng không bảo vệ mọi state change do LP/donate/oracle updates hay transaction tiếp theo.

Khuyến nghị A cho v1 và công bố giới hạn. Counterexample lý luận: giá trước 1,10×oracle giảm quá tới 0,80×oracle có hướng ban đầu improving nhưng deviation cuối 20% lớn hơn 10%. Đây không phải executed test. Slippage limits của trader và direction guard không phải bảo đảm chống sandwich/MEV hoặc hard oracle band.

#### 6.8.6 Errors, security events và callback result

Custom error semantics PROPOSED, signatures cần ABI review P4: OnlyPoolManager, UnsupportedPool, OracleReadFailed, BadOraclePrice, NoOracleTimestamp, FutureOracleTimestamp, StaleOraclePrice, OracleDecimalsMismatch, PriceDomainUnsupported, WorseningSwapBlocked, InvalidFeeConfiguration. Constructor/config validation phải reject sai cấu hình, không fallback lặng lẽ.

Optional GuardEvaluated event: poolId, source/updatedAt, pre-swap S/P18/O18, deviation display, direction và selected LP units. Đây là pre-state telemetry, không thay receipt/Swap event. Revert xóa emitted events của failed execution; Quoter eth_call không persist logs. Không thể đếm guard rejects toàn chain chỉ từ hook logs; rejection evidence là error/call/receipt có context. Event schema/gas còn OPEN ARC-D06.

Verification P4 dự kiến: 49/50/51 và 199/200/201 bps cùng fractional boundaries; M−epsilon/M/M+epsilon; hai token orders × hai directions × hai modes; S/domain extremes, invalid timestamps/decimals và direct caller/unsupported key. Unit/fuzz/invariant phải dùng approved domain và zero-return-delta assumptions; không lấy improving→post-deviation giảm làm invariant của phương án A. Tất cả NOT RUN.

```mermaid
flowchart TD
    A["beforeSwap"] --> B{"Configured manager caller?"}
    B -->|"No"| X["Explicit revert"]
    B -->|"Yes"| C{"Full supported PoolKey?"}
    C -->|"No"| X
    C -->|"Yes"| D{"Oracle value time decimals and source valid?"}
    D -->|"No"| X
    D -->|"Yes"| E{"Pool and reference inside math domain?"}
    E -->|"No"| X
    E -->|"Yes"| F["Compute P18 O18 and delta"]
    F --> G{"delta times B at most M times O18?"}
    G -->|"Yes"| J["Select approved LP fee"]
    G -->|"No"| I{"Initial direction improving?"}
    I -->|"No"| X
    I -->|"Yes"| J
    J --> K["Return selector zero delta and override fee"]
    K --> L["Core swap then Router bounds and settlement"]
    N["Direct LP operation"] -.->|"no oracle or swap hook gate"| P["Standard PosM checks"]
```

### 6.9 Backend/indexer: canonical data và read-only API — PROPOSED

Node.js/TypeScript có worker đọc RPC/ghi PostgreSQL và REST API chỉ đọc DB/RPC. V1 có thể chung process/repository, không cần message broker/microservices. Backend không có wallet client, private key, approve/send endpoint hoặc authority thực thi swap/LP.

| Event/read source | Data có thể chứng minh | Không được mặc định suy ra |
|---|---|---|
| PoolManager Initialize/Swap/ModifyLiquidity cho supported PoolId | Key, ordered deltas, resulting sqrtPrice/tick/L, total fee, ticks/liquidity delta/salt | Swap.sender là trader; ModifyLiquidity.sender là NFT owner; mọi LP principal/fee amounts |
| PosM Transfer/ModifyPosition ở candidate snapshot | Mint/transfer/burn/tokenId, operator và association khi event có field | Mọi NFT Transfer là liquidity change; current owner sở hữu lịch sử cũ |
| ERC-20 logs, receipt và transaction | Receipt status/block/gas, tx.from, receipt-scoped transfers | tx.from luôn là beneficiary của smart wallet; token logs tự chứng minh đầy đủ trade attribution |
| StateView/PosM ở block hash | Current owner/range/L, fee growth snapshot | Lifetime fees hoặc intra-block state từ end-of-block call |
| Optional guard logs / Lab evidence | Pre-state telemetry hoặc local expected/actual có revision | Persisted failed-swap logs hoặc confirmed Sepolia rejection từ eth_call |

Attribution tách eventSender, transactionFrom, ownerAtEvent, operator, recipient, candidateWallet và attributionMethod/confidence (verified/derived/unknown). EOA happy path chỉ label verified khi request/transfer/event mapping đủ. Address filter phải nói match role nào và coverage; không gán “trader” bằng tx.from một cách universal.

**Worker algorithm:**

1. Validate chainId/deploymentId/manifest/manager/code. Bắt đầu từ earliest relevant deployment block hoặc verified checkpoint; chainId 31337 không tự phân biệt Anvil sessions/reset.
2. Đọc head H và indexing target H−C theo confirmation delay C riêng từng môi trường, còn OPEN. Không gọi C confirmations là consensus finality.
3. Poll bounded getLogs ranges + headers; subscription chỉ đánh thức worker vì có thể mất thông báo. Validate block hashes/parent links/emitter/PoolId; receipts/state enrichment phải gắn block context.
4. Một PostgreSQL transaction chứa block/raw-event insertion, canonical projection/ownership/metrics updates và cursor height/hash/config revision; commit cùng nhau. Crash trước commit → retry cả batch, không cursor-ahead-of-events.
5. Raw observation identity proposed `(chainId,blockHash,logIndex)` vì logIndex là vị trí trong block; lưu txHash/transactionIndex/emitter/deploymentId. Projection chỉ dùng canonical observations. Unique chain/txHash/logIndex một mình không giải quyết orphan/re-inclusion.
6. Parent/checkpoint mismatch hoặc head regression → tìm common ancestor trong W; atomically mark orphaned, rewind cursor và rollback/rebuild projections; tăng dataset revision, replay branch mới theo block/transaction/log order.
7. Deep reorg vượt W, unknown ancestor hoặc config mismatch → pause normal serving/indexing, status needsResync; rebuild từ verified checkpoint/deployment start. Không trả “fresh” khi aggregates chưa reconciled.

C/W/retention/batch sizes, SQL schema/indexes/migrations và API JSON thuộc P0-07 tại §9. P0-03 chỉ định architectural consistency contract. W không là lời hứa xử lý mọi reorg tự động.

```mermaid
flowchart LR
    RPC["RPC headers logs receipts"] --> V["Validate chain deployment and block links"]
    V --> C{"Checkpoint parent matches?"}
    C -->|"Yes"| TX["PostgreSQL transaction"]
    TX --> RAW["Dedup raw observations"]
    RAW --> PROJ["Canonical activity ownership metrics"]
    PROJ --> CUR["Commit projections and cursor together"]
    CUR --> API["GET API with consistent watermark"]
    API --> UI["History and sync lag"]
    C -->|"No"| ANC["Find ancestor within W"]
    ANC --> RB["Atomic orphan rollback and rewind"]
    RB --> REPLAY["Replay canonical branch"]
    REPLAY --> TX
    ANC -->|"Beyond W or unknown"| STOP["Needs resync - API stale or unavailable"]
    STOP --> REC["Rebuild from verified checkpoint"]
    REC --> V
```

| Conceptual endpoint giữ từ Work Package | Source/result boundary |
|---|---|
| GET /v1/health | Worker state, head/indexed height+hash, target, lag, config/dataset revision, needsResync |
| GET /v1/pools/:poolId | Supported pool snapshot/metrics; chainId bắt buộc, manager từ manifest; methodology từng metric |
| GET /v1/activity?address=&cursor= | Canonical events/activity, attributionMethod, exact address-match policy và scope |
| GET /v1/positions/:owner | Indexed NFT candidates; chain revalidation khi chuẩn bị action, DB không cấp authorization |
| GET /v1/guard/:poolId | Read-only cached/on-chain reference với source block/age; không dùng làm permission execution |

Responses cần chainId/deploymentId/manager, poolId khi áp dụng, source/indexed block number+hash, observedHead, confirmation policy, dataset revision, generatedAt UTC, status và provenance. Raw amounts/prices/bigint/block numbers serialize decimal strings. Health/lag cho biết dữ liệu tới đâu.

Rows và watermark cùng một DB snapshot; không ghép metric tại I với badge I+1. Pagination cursor bind chain/pool scope, dataset revision, asOf block hash và ordering key; reorg làm snapshot không hợp lệ → explicit stale/invalid cursor + refresh, không silent tiếp trang trên dataset khác. Error JSON/validation limits sẽ đặc tả ở P0-07, chưa có API implementation.

Receipt có thể đến trước indexer: FE receipt panel/local submitted jobs riêng với indexed history. Khi event indexed thì reconcile theo chain/manager/transaction/event identity; không append synthetic success event vào DB. Logs không cho toàn bộ failed transactions/guard rejections; global rejection-rate metric unavailable nếu thiếu nguồn.

Token-denominated volume phải nêu token/decimals, tránh đếm cả input và output như cùng một volume. LP fees tách protocol component, rounding và methodology; không USD TVL/APY/PnL/lifetime fees từ MockUSDC assumption. Active L, NFT count của supported manager và pool token balances là các đại lượng khác nhau; direct-core LP có thể ngoài NFT inventory.

### 6.10 Frontend integration contract và transaction lifecycle — PROPOSED

Giữ React/TypeScript/wagmi/viem và UI §3. Các use* dưới đây là conceptual app adapters, không tuyên bố tên SDK API đã pin. Components không tự encode arbitrary calldata; chain/domain layer giữ integer math, ABI và approved manifest.

| UI component / route | Hook/service boundary | Contract/API → result | FR / phase |
|---|---|---|---|
| AppShell, NetworkBanner, WalletConnectButton | useWalletSession + manifest validation | Wallet state + chainId/code/link reads → ready/wrongChain/offline | FR-001, P5 |
| TokenAmountField, TokenPairSelector, SwapModeSwitch | parser + supported-pair adapter | Manifest/balanceOf → exact bigint amount/mode/errors | FR-002, P2/P5 |
| SwapQuoteCard | useSwapQuote(request snapshot) | Quoter simulation + same-block StateView → estimate/identity/stale/error | FR-003/004/005, P2/P4/P5 |
| Approval review/CTA | useApprovalPlan | Token/Permit2 allowances, per-step wallet tx → receipts and remaining permissions | FR-006, P2/P3/P5 |
| SwapReviewDialog | request builder + full simulation | Router.execute with deadline → simulated result/revert, then reviewed wallet request | FR-004/005/007, P5 |
| TransactionStatus | useTransactionJob(chain/from/nonce/request/hash) | Original-chain receipt/replacement observation → lifecycle and verification status | FR-008, P5 |
| PoolSummary, RangePresetSelector | usePoolSnapshot + integer LP quote | StateView/TickMath/LiquidityAmounts → ranges/L/principal bounds | FR-009/010, P3/P5 |
| LPPositionCard/detail | usePosition + permission + liquidity request | PosM.ownerOf/getApproved/isApprovedForAll/getPoolAndPositionInfo/getPositionLiquidity; modifyLiquidities → receipt/updated state | FR-009/010/011, P3/P5 |
| Fee owed view | usePositionFees | Same-block PosM identity + StateView growth → estimate with block or unavailable | FR-011/019, P3/P5/P6 |
| GuardStatusCard /guard | useGuardPreview | Adapter + StateView + matching policy → predictedAllow/predictedBlock/unavailable | FR-012..015, P4/P5 |
| IndexerSyncBadge /activity / LP history | useIndexedActivity/useIndexerStatus | Read API → canonical history/attribution/watermark/lag | FR-016/017/019, P6 |
| ScenarioResult /lab | read-only evidence adapter | Fixture/revision/recorded outputs → expected/actual/source; không wallet client | FR-018, P6 |

| State | Meaning / transition rule |
|---|---|
| draft / quoting / review | Chưa có signing; quote/account/chain/config đổi → invalidate review và late response |
| awaitingApproval1 / awaitingApproval2 | Mỗi lớp thiếu có review/sign/hash/receipt riêng; hủy một bước không chuyển sang swap |
| awaitingSignature | Wallet đang hỏi request cụ thể; reject → cancelledBeforeBroadcast, không hash |
| submitted / pending | Hash có, receipt chưa có; không success/indexed event |
| confirmed | Receipt success đúng chain/to/request; amount/NFT verification status và confirmation count hiển thị riêng |
| reverted | Receipt status=0, token action không thực hiện; gas có thể đã tiêu; decoder không đổi thành success |
| replaced / repriced | Giữ original/replacement hashes; chỉ tiếp tục cùng intent khi to/data/value phù hợp; khác intent cần xác minh |
| cancelled | Trước broadcast là user reject; sau broadcast chỉ label cancel khi có bằng chứng replacement/cancellation |
| unknown / droppedSuspected / failed | RPC/timeout chưa đủ kết luận; thoát loading vô hạn nhưng cho resume checking; timeout không chứng minh dropped |
| reorged | Receipt block không canonical → hạ confirmations/result và re-observe, không giữ final-success cũ |

Account/network đổi trước ký hủy review/allowance snapshot; sau broadcast job tiếp tục dùng public client chain gốc, không tự ký lại. Disable double-submit theo request/nonce context. Refresh balances, allowances, positions và quote sau receipts liên quan; indexer lag không sửa kết luận chain receipt.

Decode nested Router/PoolManager/Hook errors bằng ABI pinned; unknown giữ nhãn unknown/raw expandable detail. Receipt không bảo đảm có revert payload; simulation/replay cùng block chỉ là evidence bổ sung, không claim exact intra-block reconstruction khi không có source. UI confirmation count và cancellation copy còn OPEN.

§3.TxStatus là conceptual subset cũ; bảng này bổ sung integration states để P0-06 review, không thiết kế lại visual. FE-AC-12 chỉ áp dụng indexed history; local pending/receipt panel được label là nguồn khác. P5 có integration shell, Activity/Lab hoàn thiện ở P6.

### 6.11 Architectural risks — chưa phải P0-04 threat model

Severity là ảnh hưởng tiềm năng nếu implementation/config sai; chưa có Critical exploit được chứng minh vì chưa có code LiqSentry.

| Risk / severity | Failure | Mitigation / residual risk / phase |
|---|---|---|
| AR-01 HIGH | Release/ABI/address không cùng graph; thiếu ABI field | §6.1/6.4 pin+code/link verification; build/deployed code chưa xác minh; P0-05/P2/P7 |
| AR-02 HIGH | Decimals/direction/square overflow; domain chặn recovery | §6.8 formulas/caps/both-order tests; out-of-domain liveness OPEN; P4 |
| AR-03 HIGH | Quote bị coi như full fill/full input consumption | §6.5/6.6 Router simulation, runtime bounds/delta closure; chưa executed proof và state có thể đổi; P2/P5 |
| AR-04 HIGH | Sai spender/cap/expiry hoặc lingering approval | §6.5 two layers/re-read/revoke; compromised FE/wallet vẫn là risk; P2/P3/P5 |
| AR-05 HIGH | Oracle invalid/stale/compromised, mock updater tùy ý | §6.8 swap fail-closed/immutable config/declared trust; no MockUSDC backing; P4/P7 |
| AR-06 HIGH | Callback/pool bypass, wrong permission/address bits | §6.4/6.8 manager/full-key/mask; CREATE2 thực tế chưa có evidence; P4 |
| AR-07 HIGH | LP principal slippage, sai owner/operator/beneficiary, net-credit settlement sai | §6.7 explicit L/bounds/CLOSE_CURRENCY; state thay đổi vẫn có thể revert; P3/P5 |
| AR-08 MEDIUM | Overshoot, fee manipulation/cản arbitrage | §6.8 A/B tradeoff; chưa economic/post-bound proof; P4 |
| AR-09 MEDIUM | Gán event sender thành trader hoặc current growth thành lifetime income | §6.7/6.9 provenance/unknown/methodology; coverage phụ thuộc source; P6 |
| AR-10 MEDIUM | Reorg/crash/reset gây duplicate/skip/wrong aggregates | §6.9 atomic cursor/rollback/replay; deep reorg needsResync; P6 |
| AR-11 MEDIUM | Lifecycle/receipt/replacement sai chain hoặc success giả | §6.10 bound jobs/decoder/unknown; RPC trust còn; P5 |
| AR-12 MEDIUM | Initialization front-running hoặc UI allowlist bị coi là global authority | §6.2/6.4 preflight+runtime limits; không exclusive pool ownership claim; P2/P4/P7 |

Future properties phải có tiền điều kiện: oracle invalid rejects hooked swaps, không gate direct LP exit; allowed callback zero hook delta; fee thuộc approved set; unauthorized NFT changes fail; atomicity loại gas/nonce/earlier approvals. Unsolicited token transfer không được làm invariant “hook balance luôn bằng 0”.

### 6.12 Traceability: FR → architecture → phase → risk → planned verification

Tất cả test IDs là **TO_BUILD_IN_Pn / NOT RUN**, không phải kết quả P0-03. IDs kế thừa §2; executable strategy thuộc P0-08.

| FR | Design coverage | Phase | Risk | Planned acceptance / test |
|---|---|---|---|---|
| FR-001 | C08; §6.2/6.10 session/job | P5 | AR-01/11 | UI-001/002/015: wrong-chain không ký, old-chain tx được theo dõi |
| FR-002 | C08/09/10; §6.5 amounts | P2/P5 | AR-02 | SW-DEC-001, UI-003: 18/6 parsing, bounds/casts |
| FR-003 | C11/12; §6.5 quote | P2/P5 | AR-01/03 | SW-QUO-001, UI-007: stale/race/hooked parity |
| FR-004 | C01/02/04; §6.6 exact-in | P2/P5 | AR-03/04 | SW-01, UI-004: hai hướng, full input policy, partial-consumption revert, minOut |
| FR-005 | C01/02/11; §6.6 exact-out | P2/P5 | AR-03 | SW-02, UI-005: full fill, maxIn, insufficient liquidity |
| FR-006 | C04/09/10; §6.5 approvals | P2/P3/P5 | AR-04 | SW-APR-001..004, FE-AC-06: từng lớp/cap/expiry/cancel/revoke |
| FR-007 | C02/03; §6.5/6.7 limits | P2/P3/P5 | AR-03/07 | SW-03, LP-SLIP-001: enforced deadline/min/max |
| FR-008 | §6.10 lifecycle | P5 | AR-11 | UI-TX-001..006, FE-AC-08/09/15: replacement, unknown, account/chain |
| FR-009 | C03/08; §6.7 mint | P3/P5 | AR-07 | LP-01/02, FE-AC-10: ticks, NFT owner/L/spends |
| FR-010 | C03; §6.7 modify/close | P3/P5 | AR-07 | LP-OWN-001, LP-EXIT-001: authorization, burn, stale exit |
| FR-011 | C03/12; §6.7 fees | P3/P5 | AR-07/09 | LP-FEE-001..003: collect, empty NFT, growth, net-credit increase |
| FR-012 | C05/06; §6.8 validity | P4/P5 | AR-05/06 | OR-01, GD-POOL-001, LP-EXIT-STALE-001 |
| FR-013 | C05; §6.8 math/direction | P4/P5 | AR-02/08 | GD-01/02, GD-BOUNDARY-001: two orders/modes, equality/fractions/overshoot |
| FR-014 | C05/07; §6.8 fee | P4/P5 | AR-06/08 | FE-01, FEE-BOUNDARY-001: override units/bits, actual fee/protocol component |
| FR-015 | C06/11/12; §6.10 preview | P5 | AR-05/11 | UI-GUARD-001..003, FE-AC-11: preview allow/runtime reject |
| FR-016 | §6.9 attribution | P6 | AR-09 | IDX-ATTR-001..004, FE-AC-12: Router/PosM sender, smart wallet, transfer/burn |
| FR-017 | §6.9 atomic worker | P6 | AR-10 | IDX-01, IDX-REORG-001..003: replay/crash/reinclusion/deep reorg/reset |
| FR-018 | §6.2 Lab + §6.9 evidence | P6 | AR-05/08 | LAB-01..05, FE-AC-13: five local scenarios, no signing |
| FR-019 | §6.7/6.9 metrics | P6 | AR-09/10 | UI-DATA-001..003: unavailable/unknown, no false USD/lifetime fees |
| FR-020 | §1 lab boundary + §6.2 | P1 | AR-03 | LAB-MATH-001..004: independent math lab, không dùng làm v4 quote |
| FR-021 | §6.1/6.11/6.15 evidence | P0–P7 | AR-01..12 | ENG-001..005: exact revisions/logs, independent review/Owner |
| FR-022 | §6.4 manifest + §6.15 | P7 | AR-01/05/12 | DEP-001..004: authorized actions, real chain/receipts, evidence type |

NFR mapping: 01→§6.5/6.7/6.8; 02→§6.2/6.5; 03/04→visual/accessibility §3 và integration §6.10; 05→§6.9/6.10; 06→§6.4; 07→§6.9; 08→§6.8/6.11; 09→§6.1/6.12/6.15. Không bịa latency SLO hoặc gas benchmark.

FE-AC-01/02/03/14 tiếp tục §3; 04/05/06/07/08/09/10/11/15 theo flows §6.5–6.10 tại P5; 12/13 cần P6. Mock UI/history/Lab không thay receipt hoặc indexer evidence thật.

### 6.13 PRD consistency và design acceptance

| Baseline/PRD drift | Disposition P0-03 |
|---|---|
| §1 before-only vs FR-013/DEC-02 afterSwap OPEN | §6.8.5 phân tích A/B, khuyến nghị A; không tự đổi permissions |
| §1 improving fee discount vs §4 direction-independent proposal | §6.8.4 giữ choice OPEN, không silent discount |
| §1 Permit2 “nếu dùng” vs FR-006 two-layer flow | §6.5 mô tả actual payment path của source snapshot; không bỏ Permit2 khi Router/PosM cần |
| FR-004 fixed input vs Router có thể partial consumption | §6.6 proposed exact SETTLE/net-zero plan; cần proof/Owner decision trước P2 |
| §3 TxStatus subset vs FR-008 replacement/unknown | §6.10 bổ sung integration states để P0-06 review |
| §3 LP owner-only copy vs FR-010 approved operator | Contract auth theo chain; operator CTA/beneficiary còn OPEN, DB không cấp quyền |
| §3 FE evidence gộp P5 vs §2 Activity/Lab P6 | P5 receipt/shell tách indexed history; P6 nghiệm thu integration phần phụ thuộc |
| §1 Phase 0 ba ADR vs §4 G0A năm | OPEN alignment, khuyến nghị năm ADR đã liệt kê §8 |
| §1 P7 rejected tx thật vs FR-022/P0-D06 contextual eth_call | Evidence choice vẫn OPEN; không gọi simulation là confirmed rejection |
| §2.11 tên PRD cũ / chưa có workspace | Provenance lịch sử lúc PRD được tạo; nội dung hiện có trong §2. Giữ nguyên PRD; current checkpoint ở §11 |
| §5 thiếu HEAD/README→BLOCKED vs current design authorization | Owner cho phép P0-03 documentation-only; NO_REPOSITORY không chặn thiết kế, không mở Git/build quyền |
| §1 atomicity/no-custody invariant quá rộng | §6.11 ghi tiền điều kiện để P0-08 formalize; chưa test PASS |

Giữ nguyên FR/NFR, phases, wireframes và decision history. Mâu thuẫn/giới hạn được ghi rõ, không sửa acceptance để tự chấm PASS. P0-02 vẫn DRAFT chờ Owner, không được ghi thành approved vì đã có architecture.

| P0-03 AC | Coverage | Design self-check |
|---|---|---|
| A03-01 Component responsibilities/origin/deps/I-O/calls/access/reverts/risks/tests | §6.3 | COVERED, review pending |
| A03-02 Swap/LP end-to-end | §6.5/6.6/6.7 | COVERED, chưa executable |
| A03-03 Authority/trust boundaries | §6.2/6.4/6.8/6.9 | COVERED, residual trust công bố |
| A03-04 FE/BE/SC interface consistency | §6.5/6.9/6.10 | COVERED, final ABI/SDK/JSON schemas pending |
| A03-05 Important security risks | §6.11 | COVERED, chưa P0-04 threat model |
| A03-06 OPEN decisions explicit | §6.14/§11.1 | COVERED, không Owner approval |
| A03-07 No hidden serious PRD conflict | §6.12/6.13 | COVERED, drift có disposition |
| A03-08 Handoff usable by Engineering Partner | §6.1/6.12/6.15 | COVERED, independent review chưa có |

### 6.14 Open technical decisions — không thực hiện P0-05

ARC-D* là architecture queue liên kết Owner register/ADR placeholders; không ADR nào được ACCEPTED trong task này.

| ID / liên kết | Recommended PROPOSED option | Tradeoff / cần chốt |
|---|---|---|
| ARC-D01 / P0-D09 / ADR-0005 | Đánh giá source graph §6.1, Solidity 0.8.26/Cancun | Bộ khác cần re-validate; build/deployed-code proof thiếu; trước implementation |
| ARC-D02 / ADR-0002 | Canonical P18, bounded-domain mulDiv, signed-compatible app amount cap | Full-domain recovery phức tạp hơn; domain có liveness DoS; amount cap trước P2, price math trước P4 |
| ARC-D03 / P0-D04 / ADR-0002/0005 | Immutable config, local mock, đánh giá Chainlink Sepolia theo PRD | maxAge/M/decimals/feed bounds/address/updater policy chưa chọn; trước G0A/P4/P7 tương ứng |
| ARC-D04 / ADR-0004 | Two on-chain approval layers, maximum-reviewed cap/expiry; proposed exact-input full-consumption settlement | Nhiều approvals/re-quotes; expiry/revoke copy và partial-input policy phải chốt/prove trước P2/P5 |
| ARC-D05 / FR-007/009..011 | Explicit L/principal bounds, increase CLOSE_CURRENCY, collect zero decrease, close burn | sLP/range presets/operator-beneficiary UX cần chốt; trước P3/P5 |
| ARC-D06 / ADR-0002 | BeforeSwap-only zero delta, optional pre-state telemetry | AfterSwap B1/B2 thêm guarantee có điều kiện/gas/context tests; schema/gas chưa đo; trước P4 |
| ARC-D07 / P0-D05 / ADR-0003 | 10/30/60 bps không direction discount, cross-product boundaries | Recovery incentives/manipulation chưa economic proof; trước P4 |
| ARC-D08 / P0-D07 / DEC-08 | Atomic canonical indexer, C/W, needsResync, revision-bound cursor | C/W/retention/attribution/metrics/schema cần P0-07; trước P6 |
| ARC-D09 / P0-D03 / FE-D03 | Defaults/TTL vẫn proposal; states §6.10, impact unavailable nếu chưa valid | Confirmation count/cancel copy/rounding cần P0-06; không redesign UI |
| ARC-D10 / P0-D06/08 / DEC-09/10/11 | Giữ separate permission và evidence/gate alignment | Git init/spike/cloud CI/testnet actions cần task riêng; không mở bởi P0-03 |

### 6.15 Handoff và exit boundaries

Engineering Partner tiếp theo đọc §2/§3/§6/§11, đối chiếu source snapshots; review ưu tiên: hai token orders×hai modes, partial-input/exact-output failure, LP net-credit increase/empty collect, stale-oracle exit, fee/protocol accounting, reorg và unknown attribution. Reviewer chưa gửi nội dung thì review pending, không giả vờ đồng thuận.

Deliverable là §6 cùng version/changelog/checkpoint. Sáu Mermaid diagrams mô tả flows, không phải execution evidence. P0-03 chỉ đề xuất PASS_CANDIDATE ở mức thiết kế; Owner disposition, P0-02 approval, ADR decisions và G0A/G0B riêng biệt. Blocking choices phải đóng trước implementation liên quan.

Không tự lấp §7/§8/§9/§10 để coi P0-04/05/07/08 đã thực hiện. Chưa build, application tests, gas measurement, dependencies, deployment, signed transactions hoặc remote writes. Sau báo cáo dừng và chờ Owner review/giao task.

## 7. P0-04 — Threat Modeling & Security Design

**Design revision:** P0-04 / v2.3-DRAFT / 13/11/2026. **Trạng thái:** `PASS_CANDIDATE / OWNER_REVIEW_PENDING`, chỉ ở mức thiết kế. Threats mô tả failure có điều kiện, không phải danh sách lỗ hổng đã tìm thấy trong code LiqSentry. Mọi security policy/financial behavior/permission/architecture mới trong chương này là **PROPOSED/OPEN**; baseline §2/§6 và decision history giữ nguyên. Chưa phê duyệt G0A/G0B, chưa thực hiện P0-05/implementation.

### 7.1 Scope, evidence và cách đánh giá rủi ro

Đã đọc toàn bộ Master Spec v2.2-DRAFT, đặc biệt FR-001..022, C01..C12 và §6.4–6.14. Workspace có một file đặc tả, chưa application code; `.git` tồn tại như thư mục mount chỉ đọc nhưng không là Git repository hợp lệ (`git` exit 128). Version/số dòng và trạng thái app/Git khớp checkpoint 2.095 dòng được Owner cung cấp; chưa có checksum checkpoint do Owner cung cấp để đối chiếu toàn bộ nội dung trước phiên này. Baseline SHA-256 trước sửa: `000030b9ec4db07b7e7cf43ef0a9a2933a22608b177976a1c84b94e4140cbdd1`.

Phạm vi phân tích: standard WETH/MockUSDC ERC-20, một supported hooked PoolKey, official Router/PosM/Permit2, custom hook/adapter/fee logic, FE và read-only indexer. Kẻ tấn công được gọi protocol trực tiếp và có thể gom nhiều swaps trong một transaction dù UI chỉ tạo một single-hop swap. Không mặc định UI allowlist ngăn hoạt động ngoài UI. Malicious token/flash liquidity/smart wallet chỉ là fixture đối nghịch local khi cần, không bổ sung tính năng sản phẩm.

**Evidence status của threat:** `VERIFIED` = cơ chế upstream hoặc phản ví dụ có nguồn/tính toán trực tiếp; chỉ xác minh phát biểu đó. `INFERRED` = failure path suy ra từ kiến trúc và tiền điều kiện. `UNVERIFIED` = giả thuyết implementation/integration cần code/test. Một row VERIFIED **không** xác nhận LiqSentry có exploit hoặc mitigation đã chạy. Tất cả application tests ở §7 là **TO_BUILD_IN_Pn / NOT RUN**, kể cả row VERIFIED. Evidence ID E0 tại §7.9 là yêu cầu tương lai, chưa là artifact hiện có.

**Nguồn kiểm tra lại ngày 13/11/2026**, giữ exact snapshots §6.1; không chọn dependency mới:

| Evidence ID | Nguồn trực tiếp | Phạm vi VERIFIED; giới hạn |
|---|---|---|
| S-CORE | [PoolManager](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/PoolManager.sol) | unlock yêu cầu toàn bộ deltas settled; swap/modify cần unlocked; Swap.sender là immediate caller, không mặc định wallet |
| S-HOOK | [Hooks](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/Hooks.sol) | address bits, selector/return length, wrapped errors, noSelfCall; không tự enforce onlyManager trong custom hook |
| S-FEE | [LPFeeLibrary](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/LPFeeLibrary.sol), [ProtocolFeeLibrary](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/ProtocolFeeLibrary.sol), [ProtocolFees](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/ProtocolFees.sol) | dynamic=0x800000, override=0x400000, initial stored LP fee=0; protocol-fee composition/authority không là custom hook admin |
| S-UR | [UniversalRouter](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/UniversalRouter.sol) | deadline overload và overload không deadline cùng tồn tại; command allow-revert có điều kiện; không dùng executeSigned trong v1 |
| S-V4R | [V4Router](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/V4Router.sol), [DeltaResolver](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/base/DeltaResolver.sol) | exact-output unfilled check; debt/credit/payment actions; không chứng minh proposed exact-input plan đã chạy |
| S-P2 | [AllowanceTransfer](https://github.com/Uniswap/permit2/blob/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/src/AllowanceTransfer.sol), [Allowance helper](https://github.com/Uniswap/permit2/blob/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/src/libraries/Allowance.sol) | allowances tách owner/token/spender, uint160 cap, uint48 expiry, lockdown và nonce riêng; expiry=0 lưu block.timestamp; ERC-20 allowance là lớp khác |
| S-POS | [PositionManager](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/PositionManager.sol) | owner/operator checks, principal slippage, net-credit CLOSE_CURRENCY; from-deltas actions được source đánh dấu deprecated |
| S-OR | [Chainlink API](https://docs.chain.link/data-feeds/api-reference) | signed answer, decimals, updatedAt; answeredInRound deprecated. Source interface không bảo đảm giá đúng hoặc chọn feed cho dự án |
| S-LOG | [Geth subscriptions](https://geth.ethereum.org/docs/interacting-with-geth/rpc/pubsub) | subscription có thể mất thông báo; reorg có removed/repeated logs. Header chain từ một RPC vẫn có thể giả/thiếu |
| S-WAL | [EIP-1193](https://eips.ethereum.org/EIPS/eip-1193), [viem receipts](https://viem.sh/docs/actions/public/waitForTransactionReceipt) | chain/accounts events, receipt/replacement observations; SDK dự án chưa pin, confirmations không là consensus finality |
| S-TRANS | [EIP-1153](https://eips.ethereum.org/EIPS/eip-1153) | transient state sống suốt transaction, revert theo call frame; cleanup cần cho các lần gọi tiếp trong cùng transaction |
| S-LAB | [Anvil reference](https://www.getfoundry.sh/reference/anvil/anvil) | local node/mining/hardfork controls; binary/version/RPC support thực tế phải pin/kiểm tra ở task implementation |

**Risk rubric:** impact đánh giá theo quyền/tài sản nếu áp dụng với token có giá trị, nhưng fixture hiện chỉ demo. `HIGH`: có thể chiếm token/NFT, vượt signed financial bounds, bypass guard chính hoặc khóa exit kéo dài với tiền điều kiện khả thi. `MEDIUM`: swap availability, tổn thất trong tolerance đã ký, sai history/analytics hoặc điều kiện hạn chế hơn; `LOW`: evidence/UX degradation hoặc surface bị loại khỏi flow. `CRITICAL` chỉ dùng nếu có bằng chứng path loss quy mô hệ thống, khả thi, không cần quyền đặc biệt; chưa có row nào đủ căn cứ. Severity là **inherent design risk trước mitigation**, không tự hạ severity chỉ vì có planned test. Likelihood/feasibility là định tính: `DỄ` = giao dịch/quyền công khai; `ĐK` = cần implementation sai hoặc điều kiện thị trường; `ĐẶC QUYỀN` = cần chiếm source/service/key; không bịa xác suất.

### 7.2 Known Limitations

| Limitation ID | Giới hạn phải công bố | Threat / planned test |
|---|---|---|
| LIM-01 | **Không audited, không production-ready**. Đọc source/self-review không thay audit; official contracts chỉ tin trong version/threat model đã pin | TH-013/015/047; ADV-007/008/035 |
| LIM-02 | **Không MEV-proof, không sandwich-proof**. Guard không bảo đảm ordering, inclusion hoặc execution ngoài tolerance người dùng | TH-021/022/024; ADV-017/019 |
| LIM-03 | **Không risk-free, không guaranteed profitable**. LP inventory, adverse selection, phí/gas và oracle basis risk tồn tại | TH-020/022/024/028/048; ADV-004/019/021 |
| LIM-04 | **Không oracle-independent**. Fresh/positive không có nghĩa đúng; fail-closed có thể ngừng swaps. MockUSDC không là stablecoin được bảo chứng | TH-017..020/031; ADV-001..004/023 |
| LIM-05 | Before-only không có hard post-price bound; bounded math có thể ngăn recovery; afterSwap vẫn OPEN | TH-016/021/025; ADV-016/017/037 |
| LIM-06 | RPC/FE/wallet/source compromise vẫn có residual risk; chain binding và simulation không tạo trustless verifier | TH-001/019/036/040/045/047; ADV-009/027/031/035 |
| LIM-07 | Indexer chỉ là read model, **không là nguồn sự thật cuối cùng của tài sản**. DB-derived identity/metrics có thể unknown, lag hoặc reorg | TH-032..039; ADV-024..030 |
| LIM-08 | Testnet/local test không chứng minh mainnet safety/profit; Lab không ký ví người dùng, không chạy attack trên Sepolia/mainnet | TH-046; ADV-036 |
| LIM-09 | Revert rollback execution token/position state, vẫn tiêu gas/nonce; approvals đã mined ở transaction khác vẫn còn | TH-002/007/010/043/044; ADV-010/012/033/034 |

Các câu cấm ở §1/§2/§3 giữ nguyên. UI/portfolio chỉ mô tả predicate, environment, evidence và giới hạn đã kiểm tra; không chuyển nhãn fresh/confirmed thành bảo đảm an toàn hoặc lợi nhuận.

### 7.3 Assets, actors và trust boundaries

#### 7.3.1 Assets at risk

| Asset ID | Tài sản/trạng thái cần bảo vệ | Authority và thuộc tính cần giữ |
|---|---|---|
| A01 | ERC-20 balances, input/output settlement, principal/fees | Canonical token/manager state; chỉ trả đúng debt, đúng recipient, không chi vượt signed cap |
| A02 | LP NFT ownership/approvals/tokenId/range/liquidity | PosM/ERC-721 trên chain; owner/operator đúng thời điểm thực thi, không dựa DB |
| A03 | Pool liquidity/price/tick/fee accounting | PoolManager; LP L không phải token balance/TVL; giá có thể biến động hợp lệ |
| A04 | Swap/LP amount limits, deadline, payer/recipient | Signed calldata + runtime protocol checks; quote/preview không thay bounds |
| A05 | ERC-20 và Permit2 allowances, expiry, nonce nếu có permit | Hai permission layers riêng; bounded authority, revoke đúng phạm vi |
| A06 | Oracle price/units/orientation/source/timestamp | Configured adapter/source; kiểm validity không tự chứng minh economic truth |
| A07 | Hook policy, PoolKey, deployment bits/config/source digests | Reviewed immutable config và exact bytecode/source; không arbitrary admin override |
| A08 | Transaction authenticity, reviewed intent, receipt identity | Wallet signature + original-chain inclusion; hash tự nó chưa chứng minh success |
| A09 | Blockchain event history/canonical hashes/provenance | Canonical chain, theo trust vào node; reverted logs không persist |
| A10 | Indexer consistency/cursor/projections/API snapshots | Rebuildable DB read model; atomicity, determinism, idempotence, truthful lag |
| A11 | Wallet identity/chain/account/deployment binding | Wallet session + manifest; account change không đổi job đã broadcast |

#### 7.3.2 Threat actors và quyền thực tế

| Actor ID | Actor / capabilities | Không được mặc định |
|---|---|---|
| T01 | Người dùng thông thường: ký sai, retry, chuyển account/chain, sửa input | Hiểu spender/fee units hoặc quote luôn còn mới |
| T02 | Malicious trader: gọi Router/core trực tiếp, chọn size/direction/limits, batch nhiều swaps | UI single-hop là hạn chế toàn protocol; có quyền ký thay victim |
| T03 | Malicious LP: thêm/rút vốn của mình, chọn range, làm mỏng active liquidity | Có quyền sửa NFT người khác hoặc đọc DB là có authorization |
| T04 | MEV searcher: quan sát pending tx, sắp xếp/gửi front/back legs trong local fixture | Mọi sandwich có lời hoặc guard ngăn toàn bộ MEV |
| T05 | Oracle manipulator: tác động source hoặc chiếm updater; tạo giá sai nhưng fresh | Chỉ cần swap pool là sửa được external feed độc lập |
| T06 | Pool-price manipulator: vốn tự có/flash liquidity local, thin liquidity/tick paths | Flash loan tạo lợi nhuận vô điều kiện hoặc bỏ qua fee/repayment |
| T07 | Compromised RPC: che/giả headers/logs/receipts, delay hoặc trả mixed blocks | eth_chainId/codehash từ cùng node là xác minh độc lập |
| T08 | Compromised FE/dependency/host: thay manifest/calldata/spender, spoof review | Biết private key hoặc vượt signature người dùng chưa cấp |
| T09 | Malicious/compromised token: false/no-return, fees, rebasing, callbacks, metadata độc hại | Token này được hỗ trợ v1; fixture đối nghịch không là token listing |
| T10 | Indexer/API attacker: request injection/resource exhaustion, cache/DB poisoning nếu chiếm service | API có quyền authorize hoặc chi token/NFT |
| T11 | Privileged oracle updater **nếu dùng mock/source có setter**: ghi answer/time, dừng cập nhật | Immutable adapter loại bỏ quyền source/proxy hoặc đã có updater Sepolia được chọn |
| T12 | Upstream protocol-fee controller/owner: quyền cấu hình protocol fee theo official contracts, hợp lệ hoặc bị chiếm | Đây là custom LiqSentry admin hoặc immutable hook freeze được quyền upstream |

#### 7.3.3 Boundary model

| Boundary ID | Ranh giới | Dữ liệu có authority trong phạm vi nào | Dữ liệu cần kiểm chứng / failure handling |
|---|---|---|---|
| B01 | Wallet ↔ FE | Wallet giữ key và chấp thuận request cụ thể | chain/account/to/value/data/spender/recipient so với review; signature không chứng minh calldata tốt; session change → invalidate |
| B02 | FE ↔ RPC | Node là nguồn quan sát state/inclusion dưới giả định node đúng | block number/hash, chain, code/links, receipt/request identity; mismatch/unavailable → ngừng signing, job cũ vẫn theo chain gốc |
| B03 | FE ↔ API | API chỉ trả read model có watermark/provenance | Validate schema/scope/revision/age/amount strings; không lấy API position/quote làm authorization, re-read chain trước action |
| B04 | Router/PosM ↔ PoolManager | Pinned contracts enforce action bounds/unlock/deltas | Exact ABI, payment plan, deadline overload, no allow-revert, caller/payer; simulation không thay runtime checks |
| B05 | PoolManager ↔ Hook | **msg.sender** phải immutable configured manager | Full key và selector/zero delta/fee flag; callback sender field không là wallet; manager lock không là mutex chặn mọi nested operation |
| B06 | Hook ↔ Oracle Adapter/source | Chỉ read approved immutable adapter/config | positive price, source/decimals/orientation/time/domain, malformed/revert fail-closed; validity không chứng minh giá đúng; direct LP không đọc oracle |
| B07 | Blockchain events ↔ Indexer | Canonical emitter/log/receipt là facts theo block | Chain/manager/pool/event ABI/hash/order, removed/re-included logs, coverage; Swap.sender không suy trader |
| B08 | Indexer ↔ Database | DB là projection có thể rebuild, không financial authority | Atomic raw/projection/cursor, uniqueness canonical observations, rollback/replay; crash hoặc deep reorg → stale/needsResync |
| B09 | Local Anvil ↔ Sepolia | Fixture evidence chỉ cho đúng environment/revision | ChainId + deployment/session identity + addresses, source và evidence labels; không chuyển state/key/attack endpoint local sang public |
| B10 | Source/build/manifest ↔ runtime contracts/FE | Exact reviewed source graph/build artifacts mới là reference | Compare ABI/code/config/constructor links; trusted frontend cùng bị chiếm có thể giả luôn checks; release provenance còn cần review |

**Facts vs derived:** canonical receipt.status/log payload/emitter/blockHash là chain-observed facts tại block; candidateWallet, ownerAtEvent từ reconstructed ordering, volume, LP fee estimates và aggregate histories là derived và cần methodology/confidence. End-of-block owner/balance không tự chứng minh intra-block ownerAtEvent hoặc per-tx delta. Unknown attribution/amount là kết quả hợp lệ.

### 7.4 Mitigation contracts — PROPOSED, chưa Owner phê duyệt

IDs M01..M12 gom requirements để tránh lặp. Đây là mitigation design dựa trên baseline, không tự bổ sung quyền admin hoặc đổi tài chính đã chốt.

| ID | Mitigation / observable obligation | Component / design link |
|---|---|---|
| M01 | Bind immutable request snapshot với session/chain/manifest/full key, exact amounts/mode/payer/recipient/to/data/value/deadline; discard late responses, re-quote/simulate sau approvals | C02/03/08/11/12; §6.4–6.6/6.10 |
| M02 | Read cả hai allowance layers/token/spender; finite reviewed cap, checked casts, expiry; review từng approval/revoke và đọc lại. Không auto-retry/auto-increase; signature permit ngoài flow | C04/09/10; §6.5; cap/expiry/race UX OPEN ARC-D04 |
| M03 | Deadline overload, atomic V4_SWAP không allow-revert; amount min/max, exact-out full fill, proposed exact-in explicit SETTLE, debt/credit zero khi unlock kết thúc; receipt/delta reconciliation | C01/02/04; §6.6; consumption proof OPEN |
| M04 | Configured-manager-only callbacks, full key checks, address mask/CREATE2/code/constructor validation, zero return delta, no arbitrary calls/manager actions trong hook; không hiểu unlocked là reentrancy guard | C05/08; §6.4/6.8 |
| M05 | Adapter view read; signed price/time/source/decimals/orientation/domain sanity; revert/malformed fail-closed cho swaps; mock authority công khai, không thêm mutable emergency bypass | C05/06; §6.8.3; source/age/M/updater OPEN |
| M06 | Full-precision integer math, checked cast, both-order/direction/mode test matrix; rational cross-product boundaries; explicit bounded-domain liveness limitation | C05/07/08/09/10; §6.5/6.8.1–2; ARC-D02 OPEN |
| M07 | Deterministic approved LP tiers/units/override bit trên mọi allowed path; verify actual total/protocol/LP fees; document overshoot/MEV/incentives và benchmark alternatives trước policy change | C05/07; §6.8.4–5; ARC-D06/07 OPEN |
| M08 | PosM owner/operator runtime checks, explicit L/principal bounds/tick math, beneficiary review, CLOSE_CURRENCY khi net credit; direct exit/collect không phụ thuộc oracle/UI API | C03/12; §6.7; LP/operator policy OPEN |
| M09 | Canonical block-hash observations; verify emitter/key/ordered logs, atomic DB raw+projection+cursor; dedup/reorg rollback/replay/reset; deep reorg pause/resync; revision-bound pagination | §6.9; C/W/schema OPEN ARC-D08/P0-07 |
| M10 | Preserve eventSender/tx.from/operator/recipient/NFT owner roles + provenance/confidence; truthful stale/unknown/unavailable, no invented USD/APY/PnL/lifetime fees | §6.7/6.9; attribution/metrics method OPEN |
| M11 | Original-chain tx jobs track nonce/hashes/replacement intent/receipt canonicality; bounded wait→unknown, recursive error decode; successful receipt và verified effect là fields riêng | §6.10; confirmation/SDK/copy OPEN ARC-D09 |
| M12 | Allowlisted tokens/verified manifest, validated text/JSON/API inputs, parameterized DB, bounded queries, escaped metadata, reviewed dependency/build/release provenance; isolated local Lab | C08/09/10 và FE/API/build; deployment controls tại §6.4; không tự cấu hình máy ở P0-04 |

### 7.5 Threat Register

Mỗi row đủ component/asset/actor/preconditions/scenario/impact/feasibility/severity/mitigation/residual/test/phase/evidence. A/T/M IDs định nghĩa tại §7.3–7.4; `ADV-*` vừa là scenario ID vừa là required adversarial test ID tại §7.9, liên kết với test IDs cũ qua §7.10. Phase là lúc phải có executable proof; P7 tái kiểm nhóm có security impact. **Không row nào là accepted residual risk của Owner.**

#### 7.5.1 Approvals, swaps và token boundary

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-001 | C04/FE | A01/A05 | T01/T08 | Wrong manifest/request được ký | Approve attacker thay Permit2/Router/PosM; nhầm hai tầng | Token bị spender độc hại tiêu trong cap | ĐK: cần chữ ký/quyền có sẵn | HIGH | M01/M02/M12 | Compromised FE có thể giả cả review | ADV-009/035 | P2/P3/P5 | INFERRED |
| TH-002 | C04/tokens/FE | A01/A05 | T02/T08 | Allowance còn tồn tại; spender có quyền chi | Unlimited hoặc tăng allowance; tiêu cap cũ trước cập nhật, revoke một lớp rồi tưởng xong | Tăng exposure; approval cũ còn hiệu lực dù swap fail | ĐK: spender đã có quyền; không chỉ thấy pending là rút được | HIGH | M02: cap/re-read; token cần zero-first có sequence riêng | Revoke không hồi tố; other spenders/pending signed permits riêng | ADV-010 | P2/P3/P5 | INFERRED |
| TH-003 | C04/encoder | A04/A05 | T01/T02 | Thiếu lớp, sai spender hoặc expiry/cast | ERC-20 đủ nhưng Permit2 thiếu/hết hạn; uint160/uint48 truncate | Revert/DoS hoặc cap/expiry khác review | DỄ tạo case; loss cần encoder sai | MEDIUM | M02/M06; test equality expiry | Timestamp inclusion có thể trễ | ADV-009 | P2/P3/P5 | VERIFIED: S-P2 checks; app chưa verify |
| TH-004 | Signature paths | A05/A08 | T08 | Chỉ nếu thêm permit/executeSigned ngoài baseline | Domain/nonce/deadline/spender không bind, signature replay | Unauthorized spend nếu mở path sai | V1 không dùng; conditional extension | LOW | M02/M12: flow không tạo typed permit/signed routes; future ADR + replay tests | Người dùng có thể ký độc lập ở app khác; không claim đã thu hồi signature | ADV-010/035 | P5; signature extension cần task riêng | UNVERIFIED: excluded path |
| TH-005 | C09/C10/settlement | A01/A03 | T09 | Token/config bị thay hoặc fixture adversarial | false/no-return, fee-on-transfer/rebase/blacklist/callback phá balance assumptions | Unsettled/revert; token bị khóa hoặc sai received amount nếu tin logs mù quáng | ĐK: v1 chỉ standard tokens | HIGH | M03/M04/M12; reject unsupported config, exact balance checks local | SafeTransfer không làm FOT/rebase an toàn; token authority vẫn là trust | ADV-008/011 | P2/P4/P7 | INFERRED |
| TH-006 | C02/03 payer/recipient | A01/A04/A08 | T01/T08 | Builder/caller role sai | payerIsUser false, TAKE sai beneficiary, operator bị gọi là owner | Tiền đến sai ví hoặc transaction fail | ĐK: calldata/role confusion | HIGH | M01/M03/M08; compare decoded request với intent | Authorized operator thực sự có quyền; victim ký sai vẫn có risk | ADV-015/020 | P2/P3/P5 | UNVERIFIED |
| TH-007 | C02/03/quote | A01/A04 | T02/T04 | Price đổi, limit quá rộng hoặc overload sai | Stale quote sau approval, minOut/maxIn sai, deadline chỉ UI | Execution ngoài ý định hoặc stale transaction vẫn chạy | DỄ biến động; vượt bounds cần builder/check sai | HIGH | M01/M03/M06; enforce deadline overload runtime | Loss trong signed tolerance và gas vẫn có | ADV-012/021/032 | P2/P3/P5 | VERIFIED: S-UR overloads; integration chưa verify |
| TH-008 | C02 exact-in | A01/A04 | T03/T06 | Liquidity exhausted/price endpoint; partial debt | SETTLE_ALL chấp nhận partial input nhưng UI claim fixed-input | Actual input khác FR-004; quote/fees misleading | ĐK: thin pool/plan khác §6.6 | MEDIUM | M03: prove explicit SETTLE + no input-credit consumer → revert nếu thiếu | Proof chưa chạy; thay semantics phải ARC-D04/Owner | ADV-013 | P2/P4 | INFERRED |
| TH-009 | C02 exact-out | A01/A04 | T03/T06 | Liquidity không đủ/full-fill check khác version | Quote trả estimate, output thiếu nhưng settle trong maxIn | Mua thiếu lượng yêu cầu nếu integration không atomic | DỄ dựng fixture; pinned Router có check | HIGH | M03 + exact Router simulation; verify requested output và actual debt | Quoter không chứng minh execution; source khác phải revalidate | ADV-014 | P2/P4/P5 | VERIFIED: S-V4R full-fill check; tests chưa chạy |
| TH-010 | C02/FE | A01/A08 | T01/T08 | Command allow-revert hoặc receipt chỉ top-level | Swap command fail nhưng optional command/outer transaction success | Success giả, balances/history sai, có thể còn funds ở intermediate | ĐK: encoder/integration sai | MEDIUM | M03/M11: no allow-revert; verify intended effect, không chỉ status | Calls từ ngoài UI có thể khác plan | ADV-015/034 | P2/P5 | VERIFIED: S-UR conditional command failure |
| TH-011 | Amount parser/ABI | A01/A04 | T01/T08 | Float/cast/decimals trust sai | 18/6 nhầm units, rounding max xuống, overflow/truncation | Signed amount/limit sai hàng bậc độ lớn | ĐK: parser/encoder sai, inputs công khai | HIGH | M01/M06/M12: bigint, integer floor/ceil, range checks | Display truncation có thể khiến user hiểu sai | ADV-016/030 | P2/P3/P5 | UNVERIFIED |

#### 7.5.2 Hook, oracle và economic policy

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-012 | C05 callback | A06/A07 | T02/T09 | Custom access check thiếu hoặc confused sender | Gọi direct callback; whitelist sender field sai; hook tự gọi manager khiến noSelfCall skip | Bypass policy/state corruption nếu custom hook mở path | DỄ direct call; bypass cần implementation sai | HIGH | M04: actual msg.sender=manager, hook không manager-action entry points | Configured manager/code compromise ngoài check | ADV-005/008 | P4 | VERIFIED: S-HOOK noSelfCall; custom access chưa verify |
| TH-013 | C05 deployment | A07 | T01/T08 | Sai salt/initcode/constructor/flags | Address không gọi beforeSwap hoặc vô tình bật delta permissions | Guard không chạy/khác accounting hoặc deployment unusable | ĐK: deployment/config sai | HIGH | M04/M12: calculate CREATE2 và exact mask 0x0080; constructor validation | Source/build/address checks chưa có deployed proof | ADV-007 | P4/P7 | VERIFIED: S-HOOK bits; deployment chưa verify |
| TH-014 | C05/C08 | A03/A07 | T02/T03 | Hook check chỉ token pair | Khác spacing/fee/hook/manager hoặc currency order, unknown pool cùng hook | Policy nhầm pool; uninitialized unsupported pool gây confusion | DỄ gọi/init key khác | HIGH | M04: full key + immutable manager; verify manifest | before-only không gate LP/init/donate của unknown pools | ADV-006 | P4 | INFERRED |
| TH-015 | C01/C05/oracle | A01/A07 | T02/T09 | Tin unlocked là global reentrancy mutex; external calls/state | Nested operations/context overwrite khi unlock đang mở | Accounting/context sai nếu custom state không reentrant-safe | ĐK: callback/control transfer và implementation sai | HIGH | M04/M05: minimal stateless hook, oracle STATICCALL; audit call graph; optional after context stack | Official callback composition vẫn cần regression, không chỉ modifier | ADV-008/037 | P4 | VERIFIED: S-CORE unlocked model; custom safety chưa verify |
| TH-016 | C05/06 math | A06/A07 | T02/T01 | Ordering/decimal/sign/square sai | Invert P, đảo zeroForOne theo mode, S*S overflow hoặc display-bps floor cho policy | Chặn recovery/cho worsening, fee sai hoặc DoS | DỄ extreme inputs; exploit cần math sai | HIGH | M06: independent rational reference, both orders/modes | Accepted bounded domain không cover toàn TickMath | ADV-016/018 | P4 | UNVERIFIED |
| TH-017 | C06 oracle validity | A06/A07 | T05/T11 | Source trả invalid/malformed | answer 0/âm, timestamp 0/future, decimals/orientation mismatch | Invalid giá được dùng nếu cast/check sai; bypass hoặc DoS | DỄ mock; public source cần lỗi/quyền | HIGH | M05/M06: validate trước normalize/subtraction, typed fail-closed | Fresh positive wrong value vẫn qua sanity | ADV-002/003 | P4 | INFERRED: interface S-OR, adapter chưa có |
| TH-018 | C06 liveness | A04/A06 | T05/T11 | Feed ngừng update, revert hoặc returndata hỏng | Stale/revert fallback về spot/default hoặc block swaps vô thời hạn | Bypass nếu fallback; fail-closed đúng gây swap outage | DỄ fixture; outage nguồn thực khả thi | MEDIUM | M05/M08: reject swaps, keep direct LP exit, unavailable preview | Fail-closed cố ý hy sinh swap availability | ADV-001/003/023 | P4/P5 | INFERRED |
| TH-019 | Feed/updater/proxy | A03/A06/A07 | T05/T11 | Updater/source/proxy bị chiếm quyền hoặc config sai | Ghi giá dương/fresh có lợi attacker, ngừng cập nhật tùy ý | TradeGuard bảo vệ theo reference sai; adverse execution | ĐẶC QUYỀN; chưa chọn source/updater | HIGH | M05/M12: declare authority/basis/immutable config; production-like bounds cần ADR | Sanity checks không ngăn authenticated false price; proxy vẫn mutable upstream | ADV-004/035 | P4/P7 | INFERRED |
| TH-020 | MockUSDC/reference | A01/A06 | T03/T11 | Oracle ETH/USD nhưng quote token không USD thật | Mock mint/depeg làm price basis khác 1 USD, feed vẫn fresh | False safety/valuation; drain demo inventory dưới reference sai | DỄ với mock mint; không cần feed hack | MEDIUM | M05/M10: label assumption, no real USD/protected-value claims | Không thể tạo economic backing bằng test | ADV-004/029 | P4/P5/P6 | INFERRED; CE-03 định lượng |
| TH-021 | BeforeSwap policy | A03/A04 | T02/T06 | Valid oracle; size đủ lớn và liquidity/range phù hợp | Hướng initially improving vượt oracle hoặc từ within band đi xa | Post-deviation lớn hơn M/D_before, trái claim nếu quảng bá hard band | DỄ fixture; cần đủ amount/limits | MEDIUM | M07: truthful before-only limitation; B1/B2 chỉ OPEN | Baseline vẫn cho overshoot; slippage không tự là oracle band | ADV-017/037 | P4 | VERIFIED: CE-01 toán; EVM NOT RUN |
| TH-022 | Pool liquidity/MEV | A01/A03 | T03/T04/T06 | Thin liquidity/mempool visibility, victim tolerance đủ | Spot manipulation, local flash-funded front/victim/back, LP liquidity withdrawal | Adverse selection/loss trong bounds; fee tier/pre-guard bị tác động | ĐK: vốn/order/impact/repayment/gas; không mọi path có lời | MEDIUM | M01/M03/M07; constrain user bounds, compare executable economics | Không ordering/private-mempool guarantee; afterSwap cũng không loại mọi sandwich | ADV-019 | P4/P6 | INFERRED |
| TH-023 | C05/C07 fee | A01/A03/A07 | T02/T06 | Price gần boundary hoặc encoder/flag sai | Floor 50.5 thành 50, bps nhầm raw units, thiếu override flag | Phí sai; LP fee có thể về stored 0 hoặc tx revert | DỄ boundary; bug path chưa verify | MEDIUM | M06/M07: exact cross-products + OR flag, actual fee/protocol split | Spot có thể bị chuyển tier hợp lệ | ADV-018 | P4 | VERIFIED: S-FEE fallback; custom policy UNVERIFIED |
| TH-024 | Fee incentives | A01/A03 | T04/T06 | Tier phụ thuộc pre-spot; size/gas/inventory thuận lợi | Manipulate tier, improving trade chịu 60bps; recovery ít lợi hơn | Slower recovery/adverse LP economics, không guaranteed profit | ĐK: phải đo net PnL, vốn, repayments | MEDIUM | M07: deterministic policy, adversarial PnL sweep; discount option OPEN | Policy không có convergence/profit proof; tiers độc lập M | ADV-019 | P4/P6 | INFERRED; CE-02 sensitivity |
| TH-025 | C05 bounded math | A03/A07 | T02/T06 | Accepted domain cap; pool bị đẩy ra domain | Swap từ state trong domain đi tới S vượt cap, lần sau kể cả improving bị reject | Persistent swap DoS; owner không có emergency bypass | ĐK: reachability cần vốn/ticks test | MEDIUM | M06/M07/M08: test reachable endpoints, disclose liveness; full-domain design OPEN | LP exit không khôi phục spot; domain cap chưa approved | ADV-016/017 | P4 | INFERRED |

#### 7.5.3 Liquidity lifecycle

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-026 | C03/NFT/FE | A01/A02 | T02/T03/T08 | FE/DB ownership stale hoặc hiểu operator sai | Unauthorized modify/collect/burn; approved operator nhận proceeds nhưng UI claim owner | NFT/liquidity bị đổi hoặc beneficiary sai nếu auth/integration lỗi | DỄ direct attempts; loss cần quyền/bug | HIGH | M08/M10: on-chain auth, operator/beneficiary explicit; transfer/revoke races | Valid operator có quyền; UI không thay protocol semantics | ADV-020 | P3/P4/P5 | VERIFIED: S-POS auth; app chưa verify |
| TH-027 | C03/range math | A02/A04 | T01/T08 | Negative ticks/order/spacing rounded sai | Misaligned/reversed/out-of-range ticks hoặc đảo display endpoints vào ABI | Revert hoặc mint position khác intent | ĐK: builder sai | MEDIUM | M06/M08: floor/ceil đúng dấu, usable ticks, raw tick review | Out-of-range inventory risk vẫn hợp lệ | ADV-021 | P3/P5 | UNVERIFIED |
| TH-028 | C03 LP slippage | A01/A02/A04 | T03/T04/T06 | Price đổi giữa estimate và modify, dùng from-deltas/net bounds | Mint ít L, principal loss bị fees che; min/max0/1 không enforce | LP chịu financial result ngoài signed bounds | ĐK: action/bounds sai; manipulation công khai | HIGH | M08: explicit L, principal-only bounds, không deprecated actions | Loss trong tolerance/inventory risk; LP sLP chưa chốt | ADV-021 | P3/P4/P5 | VERIFIED: S-POS principal checks/deprecation |
| TH-029 | C03/12 accounting | A01/A02/A10 | T01/T10 | Sai salt/core owner, L đổi hoặc growth wrap | L*globalGrowth thành lifetime fees, gộp principal/fees/protocol fee | Misleading income/withdraw quote hoặc accounting revert | ĐK: implementation/math sai | MEDIUM | M06/M08/M10: position salt/tokenId, modulo growth, source methodology | Historical fee attribution có thể unavailable | ADV-022/029 | P3/P6 | INFERRED |
| TH-030 | C03 settlement/exit | A01/A02 | T01/T09 | Accrued fees lớn hơn increase principal hoặc L=0 | SETTLE_PAIR gặp net credit; collect empty NFT; take/close currency sai | Exit/modify fail hoặc funds/delta unresolved nếu sai plan | DỄ deterministic fixture | MEDIUM | M03/M08: CLOSE_CURRENCY tăng, actual debt/credit, correct empty/burn semantics | Token blacklisting/independent bounds vẫn chặn exit | ADV-022/011 | P3/P4 | VERIFIED: S-POS/S-V4R; app NOT RUN |
| TH-031 | C05/06/FE LP path | A01/A02 | T05/T11 | Oracle unavailable và FE/shared guard gate LP | Giảm/rút/collect bị điều kiện oracle hoặc swap simulation gate | LP assets khóa trong outage nếu không có direct path | ĐK: shared gate bug | HIGH | M05/M08: direct LP không oracle/adapter calls, exit UI độc lập preview | Protocol/token/auth/deadline failures vẫn hợp lệ; không guaranteed withdrawal mọi lúc | ADV-023 | P4/P5 | UNVERIFIED |

#### 7.5.4 Indexer, API và data provenance

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-032 | Indexer/raw events | A09/A10 | T07/T10 | Duplicate delivery/restart/backfill overlap | Insert/projection đếm lại cùng canonical event | Volume/ownership/fees/history duplicate | DỄ replay | MEDIUM | M09: dedup raw observation và projection idempotent | Unique key không tự giải reorg | ADV-024 | P6 | VERIFIED: S-LOG repeat; app NOT RUN |
| TH-033 | Attribution | A02/A09/A10/A11 | T02/T10 | Tin sender/tx.from/current owner như wallet identity | Router Swap.sender, smart-wallet bundler, NFT transfer cùng block bị gán sai | False wallet history/position attribution | DỄ standard periphery/smart wallet | MEDIUM | M10: roles riêng, ownerAtEvent đủ evidence hoặc unknown | Direct-core LP/mixed calls có coverage hạn chế | ADV-028 | P6 | VERIFIED: S-CORE sender; derived identity chưa verify |
| TH-034 | Canonical chain/DB | A09/A10 | T07/T10 | Reorg/re-inclusion hoặc Anvil reset | Orphaned rows còn metrics, rollback thiếu NFT/cursor; tx/log key đổi | Phantom assets/history, double counting/skip | DỄ local; depth public không giả định | MEDIUM | M09: ancestor + atomic rollback/rebuild, deployment/session ID, deep needsResync | C/W chưa chốt; one-RPC canonical view có trust | ADV-025 | P6 | VERIFIED: S-LOG reorg; recovery UNVERIFIED |
| TH-035 | Worker/DB cursor | A09/A10 | T10 | Crash, shuffled RPC logs, cursor-ahead hoặc restart | Commit cursor trước events/projections, sort sai tx/log order | Permanent gaps/wrong balances/ownership projection | DỄ fault injection | MEDIUM | M09: single DB transaction, canonical order, deterministic replay | Valid-looking omitted logs cần nguồn độc lập/coverage reconciliation | ADV-026 | P6 | INFERRED |
| TH-036 | RPC boundary | A04/A08/A09/A10 | T07 | RPC chậm/sai/thiếu hoặc sources disagree | Fake receipt/quote, getLogs omission, headers/log hashes khác | UI false success, stale signing/history | ĐẶC QUYỀN service; delays thường gặp | MEDIUM | M01/M09/M11/M12: context validation, unavailable on mismatch; trusted independent source review | Same RPC giả toàn bộ view qua được checks; không proof completeness/trustlessness | ADV-027/034 | P5/P6 | INFERRED |
| TH-037 | API snapshots/cursors | A09/A10 | T07/T10 | Lag/reorg giữa page requests hoặc rows/badge khác snapshot | Cursor sai scope/revision, unstable ordering, stale data label fresh | Missing/duplicate pages, misleading current positions | DỄ mutation/pagination | MEDIUM | M09/M10: watermark cùng snapshot, bound cursor/asOf, stale cursor error | Eventual consistency được công bố, không realtime guarantee | ADV-029 | P6 | INFERRED |
| TH-038 | API/DB/metadata/UI | A10/A11 | T09/T10 | Untrusted query/token text/JSON | SQL injection, XSS metadata, huge ranges/cursor/limit gây DoS | Data/host compromise hoặc read API unavailable | DỄ input; impact cao hơn cần service code lỗi | MEDIUM | M12: strict typed allowlist/length/range, SQL params, escaped text, query budgets | Malicious hosted FE vẫn TH-045; capacity chưa benchmark | ADV-030 | P5/P6 | UNVERIFIED |
| TH-039 | Analytics/evidence UI | A09/A10 | T08/T10 | Incomplete price/fee/identity methodology | MockUSD TVL/APY, total fee thành LP fee, failed hook log/reject-rate giả | Misleading financial/security claims | DỄ display mistake/poisoned API | MEDIUM | M10: source/methodology, token units, unavailable/unknown | Valid methodology vẫn có lag/market basis risk | ADV-029/034 | P5/P6 | INFERRED |

#### 7.5.5 Frontend, wallet, deployment và supply chain

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-040 | Wallet/session/FE | A01/A08/A11 | T01/T08 | Account/chain đổi trong quote/approval/review/sign | Request cũ ký trên account/chain khác; receipt bị đọc chain mới | Sai token/spender/caller hoặc false state | DỄ wallet event | HIGH | M01/M11: invalidate trước ký; recheck khi wallet trả; old job original-chain | Wallet prompt đã mở không thể luôn bị FE hủy; request mismatch → track/flag, không auto-resign | ADV-031 | P5 | VERIFIED: S-WAL events; app UNVERIFIED |
| TH-041 | Manifest/bootstrap | A01/A03/A07/A11 | T02/T08 | Wrong address/code/links hoặc pool init permissionless | Same chainId Anvil reset, baseline pool thay hooked, attacker init trước seed | Signed spend vào contract sai hoặc initial price bất lợi | ĐK: config sai/init race | HIGH | M01/M04/M12: validate full deployment/key/existing state + runtime bounds; atomic bootstrap chỉ OPEN | Preflight không loại race; UI allowlist không exclusive pool ownership | ADV-006/035 | P2/P4/P7 | INFERRED |
| TH-042 | Async quote/approval | A04/A05/A08 | T01/T04/T07 | Approval mined sau state/request change | Late quote overwrite, old simulation/tolerance reused, cap thiếu sau refresh | Stale signing/revert, silently wider amount nếu auto-adjust | DỄ async race | MEDIUM | M01/M02: requestId, invalidate snapshots, fresh quote/full simulate, explicit cap review | State có thể đổi sau signing | ADV-032 | P5 | UNVERIFIED |
| TH-043 | Tx lifecycle | A08/A09/A11 | T01/T07 | Nonce replacement/drop/reorg hoặc network đổi | Success gán old hash, cancellation đoán từ timeout, orphan receipt giữ confirmed | False success/lost pending visibility/double-submit | DỄ local manual mining | MEDIUM | M11: intent compare, hash lineage, unknown/dropSuspected, original-chain job, canonical checks | Một source không chứng minh dropped/finality; confirmation count OPEN | ADV-033 | P5 | VERIFIED: S-WAL receipt/replacement; app NOT RUN |
| TH-044 | Error/receipt decoder | A04/A08/A10 | T07/T08 | Nested Router/Hook errors hoặc receipt thiếu revert data | Nuốt wrapped custom error, status=0 thành success, eth_call thành receipt | Misleading result/retry/sign request | DỄ failed transactions | MEDIUM | M03/M11: decode ABI wrappers, preserve unknown; verify status+intent+effect | Replay ở end-block không tái tạo mọi intra-block error | ADV-034/015 | P4/P5 | VERIFIED: S-HOOK/S-UR wrappers; FE NOT RUN |
| TH-045 | FE build/host/dependency | A01/A05/A08 | T08 | Package/build/hosting bị chiếm | Calldata/spender/recipient thay sau review, fake banners/manifest/hash checks | User ký theft/large approvals trong quyền cấp | ĐẶC QUYỀN pipeline/host; không cần contract bug | HIGH | M01/M02/M12: pinned reviewed releases, provenance, reduced dependencies, wallet review | FE tự kiểm chính nó không là independent defense; wallet/user trust còn | ADV-035 | P5/P7 | INFERRED |
| TH-046 | Security Lab/evidence | A08/A09 | T01/T08 | Env endpoint/fixture/evidence labels không tách | Attack script nhắm public RPC hoặc Lab UI gọi wallet sign; testnet proof giả | Unauthorized actions/evidence invalid | ĐK: env wiring sai | LOW | M12: local-only runner/no wallet Lab, explicit environment/revision labels | Local mock success không chứng minh public-chain protection | ADV-036 | P6 | UNVERIFIED |
| TH-047 | Upstream/build graph | A01/A07 | T08 | ABI/source/deployment mismatch hoặc dependency exploit | Mix Router mới với periphery cũ, unreviewed helper/additional command surfaces | Bounds/callback/payment behavior khác model | ĐK: dependency/config compromise | HIGH | M04/M12: exact source graph + ABI/code/config verification và regression | Pin không loại upstream vulnerabilities/admin/source trust; build chưa có | ADV-007/035 | P2/P4/P7 | INFERRED |
| TH-048 | Protocol fee authority | A01/A03/A04 | T12 | PoolManager protocol fee thay trong quyền upstream | UI cho total fee=LP tier; quote cũ thiếu protocol component | Actual costs/incentives khác preview; user vẫn cần min/max | ĐK: upstream config; không phải hook admin | MEDIUM | M01/M03/M07/M10: read/label total vs LP/protocol, runtime limits | Immutable hook không freeze protocol/source economics | ADV-018/019 | P4/P5/P7 | INFERRED: S-FEE authority/composition |

### 7.6 Security design implications cho smart contracts

**Approvals/signatures (TH-001..005):** token.approve chỉ cấp ERC-20 allowance cho Permit2; Permit2.approve cấp amount/expiry riêng cho Router hoặc PosM. ERC-20 đủ không làm Permit2 đủ, Router đủ không làm PosM đủ. ERC-20 allowance thường không expiry; Permit2 expiry check dùng block timestamp và source cho phép dùng tại timestamp bằng expiration. Expiry integer 0 có semantics helper riêng, không dùng như “forever”. Không silently cast uint256→uint160/uint48. Unlimited uint160 của Permit2 không giảm amount trong source; v1 không default unlimited.

Revoke phải nói rõ token/chain/spender/lớp: zero ERC-20→Permit2 dừng transfer qua lớp đó nhưng internal allowances vẫn lưu; zero Permit2 spender không xóa ERC-20/other spenders. Re-enable lớp một có thể kích hoạt lại quyền còn ở lớp hai. Allowance race chỉ cho spender có authority/call path đã cấp, không cho mọi mempool observer tự rút. Zero-first khi token yêu cầu và re-read giúp giảm risk, không bảo đảm chặn spend đã mined trước revoke. Outstanding signed permits nếu từng có cần invalidation nonce tương ứng, approval(0)/lockdown không tự vô hiệu mọi chữ ký; v1 không phát sinh permit/executeSigned nên không giả báo replay-suite đã kiểm chứng. Không hứa hỗ trợ mọi ERC-20; no-return safe transfer có thể hoạt động với standard library, false/revert phải fail, FOT/rebase/blacklist không được coi tương thích chỉ vì call success.

**Swap execution (TH-006..011):** đúng overload có deadline là một điều kiện riêng với amount bounds; transaction ký một overload không deadline không tự được bảo vệ bởi countdown UI. Payer/recipient phải là caller theo request được review; arbitrary TAKE/OPEN_DELTA/allow-revert không thuộc builder v1. Exact-output cần full fill **và** actual input≤maxIn; allowance còn lại không là “refund” từ router. Exact-input full-consumption plan §6.6 còn cần ADV-013 chứng minh: over-settle partial debt để lại credit không được TAKE input sẽ làm unlock revert. Nếu test bác bỏ, báo design finding/ARC-D04, không thêm custom router hay sửa FR âm thầm.

Receipt top-level success là điều kiện cần nhưng phải reconcile intended pool/request/recipient/token transfers. Trong isolated fixture so pre/post balances; với public receipt, không suy per-tx balance chỉ bằng balanceOf cuối hai blocks. Revert không giữ failed Swap/GuardEvaluated logs; earlier approval transactions/gas/nonce không rollback. Fee-on-transfer có thể làm transfer event không chứng minh actual received; allowlisted standard tokens là tiền điều kiện của balance assertions.

**Hook authority và reentrancy (TH-012..016):** manager gọi hook trong unlock; manager còn unlocked không có nghĩa mọi reentrant swap/modify đã bị cấm. Configured manager-only phải kiểm actual msg.sender trước full key/oracle/math; sender argument có thể Router hoặc Quoter. Không whitelist riêng Router làm Quoter unusable; không tin hookData do caller cấp như signed identity/reference. S-HOOK có skip callback khi action caller là chính hook (`noSelfCall`); vì vậy custom hook không được có arbitrary-call hoặc manager-swap proxy path, oracle dùng read-only interface/STATICCALL. Test direct, nested và self-call assumptions qua fixture; không gắn tên “reentrancy” rồi kết luận có exploit.

Address mask exact 0x0080 áp dụng variant before-only. Helper constructor validation, init-code hash gồm args, salt/deployer và deployed bytecode/immutable links phải cùng cấu hình; mined salt cũ không dùng sau đổi constructor. Dynamic flag phải bằng sentinel 0x800000, không OR tier; selector/zero delta/flagged fee được kiểm riêng. Unsupported key có thể initialized vì before-only không gate initialize/LP; điều cần enforce là unsupported **swap callback** bị reject và app không quảng bá unknown pool được bảo vệ toàn lifecycle.

**LP authority/settlement (TH-026..031):** PosM core-position owner là PosM và salt tokenId; NFT owner/operator/beneficiary là ba vai trò khác nhau. Runtime auth thắng mọi stale UI/DB decision. Token allowances không thay ERC-721 authorization. Explicit L và max/min principal ở §6.7 tránh fee credit che principal slippage; không dùng deprecated from-deltas. Increase có net credit phải CLOSE_CURRENCY hai token, không ép SETTLE_PAIR. Collect zero decrease trên L>0 và empty/burn behaviors phải test riêng. Direct decrease/collect/close không oracle call; FE cũng không được yêu cầu oracle preview thành công trước exit. Oracle independence không bảo đảm exit khi token blacklist, owner sai, bounds/deadline fail hoặc source protocol lỗi.

### 7.7 Economic security và TradeGuard alternatives

#### 7.7.1 Reference validity, pool manipulation và ba phản ví dụ

External source kiểm answer/time/units/source theo M05, không dùng chính spot của pool làm oracle duy nhất. Permissioned mock updater biết cả price/time có thể tạo answer dương/fresh sai; immutable adapter không vô hiệu quyền source/proxy. Chainlink ETH/USD là reference dưới **giả định fixture** MockUSDC=1 USD, không chứng minh tỷ giá thật của cặp. Không tự thêm circuit breaker/admin/secondary feed vì đó là thay policy cần ADR.

**CE-01 — improving overshoot định lượng (TH-021):** đặt oracle O=3.000 MockUSDC/WETH, illustrative M=500 bps (chưa cấu hình thật), P_before=3.300 → D_before=1.000 bps. Trong một concentrated-liquidity range đủ rộng, không cross initialized tick, dùng virtual reserves theo constant L: x=100 WETH, y=330.000 MockUSDC, k_virtual=x*y=33.000.000. Đây là biểu diễn virtual reserves của **một range**, không dùng lab v2 làm Quoter v4 và không khẳng định global xy=k cho v4.

```text
P_after=2.400
x_after=sqrt(33.000.000/2.400)=117,2603939956
y_after=sqrt(33.000.000*2.400)=281.424,9455894
effective input=17,2603939956 WETH
output=48.575,0544106 MockUSDC
gross input với LP fee 60 bps, protocol fee=0: 17,3645814845 WETH
D_after=abs(2.400−3.000)/3.000*10.000=2.000 bps > D_before > M
```

Ban đầu bán WETH làm P giảm nên before-only cho improving; size đưa giá qua oracle tới lệch gấp đôi. Exact-input với minOut phù hợp hoặc exact-output tương ứng trong maxIn vẫn có thể settle; user bounds không tự ngăn oracle overshoot. Một nhánh khác bắt đầu P=O cũng được allow trong band rồi đi ra ngoài M. Các số trên đã tính bằng Decimal cho kiểm tra lý luận P0-04, **chưa chạy EVM**; ADV-017 phải dựng range/18-6 ordering và integer fee rounding rồi chứng minh actual post-price vi phạm claim giả định. Không dùng lượng x/y làm actual reserves của toàn singleton.

**CE-02 — fee boundary và recovery incentives (TH-023/024/048):** O=3.000, P=3.015,15 cho deviation=50,5 bps. Display floor=50 nhưng rational threshold đã vượt 50; proposed tier phải là 30 bps (3.000 raw), không 10. Attacker có thể dịch pre-spot qua boundary để đổi **đúng rule**; đây khác lỗi rounding. Khả năng có lời phải tính toàn front/victim/back legs, LP ownership, fees, gas, funding/flash repayment và inventory mark theo independent reference.

Một candidate recovery ở P=2.939,7 (201 bps dưới O) mua 1 WETH, xấp xỉ marginal price/không impact, protocol fee=0: cost ở 60 bps ≈2.957,4447, surplus bán ở O≈42,5553 MockUSDC. Nếu illustrative gas/funding cost G=45 MockUSDC, net≈−2,4447; cùng candidate với hypothetical 10 bps cost≈2.942,6426, net≈12,3574. Price impact làm cost cao hơn; G chỉ là đơn vị fixture, không tuyên bố USD thật. Ví dụ chứng minh fee có thể loại một recovery candidate, **không** chứng minh mọi size arbitrage bị khóa hoặc đề xuất discount đã được duyệt. M/max fee thresholds độc lập; fee 60 bps cũng áp dụng improving ở direction-independent proposal. ADV-019 phải sweep size/liquidity/tier/gas và báo cả path không có lợi nhuận; không cherry-pick “attack profitable”.

**CE-03 — mock basis failure (TH-020):** ETH thật=3.000 USD, nhưng quote token giả định market value=0,50 USD/MockUSDC thì tỷ giá kinh tế là 6.000 MockUSDC/WETH. Pool P=3.000 và adapter O=3.000 cho deviation 0, feed fresh, trong khi một WETH được quote chỉ 1.500 USD theo giả định này. Guard có thể pass toàn sanity mà không bảo vệ economic value. Thay con số 0,50 bằng arbitrary mock mint cũng không tạo backing. ADV-004 xác nhận limitation/label, không “sửa” bằng hardcode/mock feed thứ hai rồi claim an toàn.

Spot manipulation cần inventory/funding và liquidity path. Flash liquidity chỉ tạm cấp vốn, phải repay kể cả fees; không tự sửa oracle external. Sandwich có thể xảy ra wholly within M hoặc các legs initially improving và victim vẫn trong tolerance. Malicious LP có thể rút active L làm cùng amount impact lớn hơn. Cả before và after variants không kiểm soát ordering/inclusion/toàn thị trường.

#### 7.7.2 Before-only A so với afterSwap B — OPEN, không chuyển kiến trúc

| Variant | Predicate và guarantee có điều kiện | Failure/liveness tradeoff |
|---|---|---|
| A baseline | §6.8.2: oracle valid và within-limit hoặc initially improving; chọn fee từ pre-state | CE-01 hợp lệ; không invariant D_after≤M hoặc D_after<D_before |
| B1 PROPOSED | Snapshot O_before và require abs(P_after−O_before)*10.000≤M*O_before | Hard band trên mỗi successful swap ở approved domain; có thể chặn gradual recovery từ ngoài band vì mỗi step phải về band ngay |
| B2 PROPOSED | Nếu pre within band thì post within band; nếu pre outside thì abs(P_after−O_before)<abs(P_before−O_before) | Cho gradual recovery, vẫn có thể outside band và có thể cross oracle nếu deviation giảm; không guarantee post≤M cho mọi initial state |

Nếu Owner chọn nghiên cứu B, technical spike riêng cần giải quyết đủ các điều sau trước đổi ADR-0002/permissions:

1. **State/post-condition:** đọc slot0 S_before trong beforeSwap và S_after **sau core swap** trong afterSwap cùng PoolId; normalize theo cùng approved domain. Lưu O18, oracle timestamp/source/round nếu feed cung cấp, P_before hoặc exact delta, M/config revision và context association. Không lấy callback amountDelta/average fill price làm post spot, không floor displayed bps để so predicate. Với B2 cùng O nên so integer deltas, không cần chia.
2. **Oracle snapshot:** kiểm validity ở beforeSwap, lưu sample riêng từng invocation và dùng lại ở afterSwap; không re-read thành O_after làm denominator/reference thay trong nửa check. block.timestamp không tiến trong một tx, nhưng mock/source có thể đổi giữa các swaps; mỗi cặp before/after phải self-consistent. Snapshot ngăn inconsistent comparison, không khắc phục oracle đã sai.
3. **Context/transient:** before và after là hai call frames, memory cục bộ không tồn tại qua callback. Có thể dùng namespaced EIP-1153 stack (hook/PoolId/depth/sequence) hoặc persistent context có cleanup; chọn cụ thể OPEN. Không dùng sender field/tx.origin/blockNumber làm unique swap ID; caller có thể swap cùng key nhiều lần. Validate matching pop, xóa context khi success; transient tự reset cuối tx **không đủ** cho swap tiếp trong cùng tx. Reverted subcall unwind context theo frame; test catch-revert/retry và không để stale context.
4. **Nested/multi-swap:** callbacks phải chỉ manager, context phải chịu nested composition hoặc reject nested theo **policy đề xuất cần ADR**, không tự thêm global lock. Transaction có hai swaps cùng pool/khác pool, oracle đổi giữa swaps, return order và second-swap revert đều phải kiểm. Supported app single-hop không xóa arbitrary direct-caller threat surface; benchmark Quoter path với cùng context logic.
5. **Revert/settlement:** post-condition fail sau core swap rollback cả swap state, fee growth và emitted logs của reverted call/transaction; nếu Router command không allow-revert như app, toàn transaction revert. External caller có thể catch failed subcall, không được claim mọi caller đều rollback toàn outer tx. Gas/nonce và earlier approvals không refund. Post-check nằm trước final debt/credit settlement, không thay runtime settlement limits.
6. **Permissions/deployment:** before+after mask 0x00c0; vẫn zero BeforeSwapDelta/zero after delta và **không return-delta flags**. Validate selector/return ABI. Đổi bytecode/permissions → hook address/PoolKey mới, không retrofit pool cũ. Không bật LP hooks vì afterSwap.
7. **Exact-input/output:** cả hai modes có thể revert do post-check dù minOut/maxIn hợp lệ; full-fill/full-consumption checks vẫn cần. Test hai orders×directions×modes, partial fills, range exhaustion và Quoter/full Router parity. Không clip amount tự động, đổi mode hoặc silently widen limits.
8. **Gas/testability:** thêm callback, slot0 read, context writes/reads/cleanup và error data. Đo paired gas ở cùng fixtures/modes/tick paths, cả success/revert; chưa có số gas tổng thể. ADV-037 conditional kiểm B1/B2 độc lập; policy chưa chọn là lý do không có expected production guarantee, không coi absence of afterSwap là bug.

Khuyến nghị review vẫn **giữ A làm baseline với limitation công khai**, B1/B2 là alternatives cần Owner quyết định sau evidence. P0-04 không chọn B, không viết spike/code, không chỉnh §6 hoặc permission flags.

### 7.8 Indexer và frontend failure contracts — PROPOSED

**Indexer (TH-032..039):** validation emitter/PoolId/schema tách khỏi attribution. Sắp theo blockNumber/transactionIndex/logIndex trước project; raw observation bound deployment/session và blockHash, canonical projection dedup chỉ canonical rows. Một DB transaction commit raw blocks/events, ownership/metrics và cursor height/hash/revision cùng nhau; inject crash trước/giữa/sau commit để chứng minh retry không skip/double count. Reorg common-ancestor rollback **cả** raw canonical flag, projections/metrics, NFT transfer/burn inventory và cursor; replay branch mới bao gồm same-tx re-inclusion với logIndex thay đổi. Quá W/không ancestor/reset không rõ → needsResync, không serve fresh aggregates; rebuild từ verified deployment/checkpoint. C/W không tự chốt tại task này.

Poll header+bounded getLogs và block-linked receipts; subscriptions chỉ wakeup. Hash/parent consistency không chứng minh RPC đã trả đủ logs: bỏ log nhưng header vẫn đúng cần independent observation/reconciliation để phát hiện; nếu một nguồn duy nhất cố ý giả toàn view vẫn residual risk. API trả rows/watermark cùng snapshot, cursor bind scope/datasetRevision/asOfHash/order; reorg invalidate cursor, không tiếp tục trang silent. Parameterize DB queries, strict chain/pool/address/hash/decimal-string/cursor/limit validation, finite query ranges/timeouts và escaped token metadata. API không giữ key/sign/approve endpoint; stale DB không thể cấp NFT quyền mới. Unknown/unavailable metrics được giữ nguyên thay vì placeholder tài chính.

**Frontend/wallet (TH-040..045):** không redesign UI §3. Các transition dưới đây tinh chỉnh contract §6.10 để P0-06 review, chưa thay type/API code:

| Trigger / from state | Transition và action bắt buộc | Observable negative criterion |
|---|---|---|
| draft/quoting/review, chain/account/config/amount/mode change | invalidate quote/allowance/review/requestId → new quoting hoặc wrongChain; đọc lại session ngay trước wallet request | Không tạo signing request từ stale snapshot; late response không overwrite |
| approval submitted → successful receipt | Re-read đúng layer/owner/spender trên original chain; xong toàn approvals → re-quote + full Router simulation + review | Approval success không chuyển swap confirmed; quote/cap đổi không auto tăng quyền |
| awaitingSignature, wallet change/reject | Reject → cancelledBeforeBroadcast không hash; session mismatch → invalidate, nếu ví đã broadcast thì lưu job actual chain/request và flag mismatch | FE không hứa luôn đóng được wallet prompt; không tự ký lại |
| submitted/pending, account/network đổi | Giữ job (original chain, from, nonce, to,data,value, hashes); tiếp tục public-client observation trên chain gốc | Không đổi receipt client theo active wallet rồi gán success |
| pending, speed-up/replacement/cancel | Liên kết original/replacement hash; same to/data/value và intent mới được tiếp tục same job; different intent/cancel phải xác minh inclusion | Không coi receipt của replacement khác intent là swap success |
| timeout/not found/RPC inconsistent | unknown hoặc droppedSuspected, cho resume checking; disable blind duplicate submit | Timeout không đủ kết luận dropped/cancelled; không auto-rebroadcast |
| receipt status=0 hoặc command effect thiếu | reverted/verificationFailed; recursive ABI decoder wrapper/raw unknown; refresh actual chain balances/permissions | Không success/toast nhận tokens từ simulation/hash hoặc event đã reverted |
| receipt status=success và expected request/effects verified | confirmed với confirmation count/verification fields riêng; refresh balances/NFT/allowances; history pending-indexer | Không suy amounts từ unrelated block balance diff; confirmation depth chưa finality guarantee |
| receipt block orphaned/head regression | reorged → re-observe hashes/nonce, retract success-derived UI fields; reconcile indexer revision | Không giữ confirmed result từ noncanonical receipt |

Token symbol/name/URI/API errors là untrusted text, không inject HTML; raw calldata amounts dùng bigint checked range và decimal strings ở JSON. Compromised FE có thể thay cả checks lẫn review, vì vậy pin/review build provenance và ví hiển thị intent vẫn là trust dependency; không gọi simulation/manifest same-origin là bảo đảm chống supply-chain attack. Multi-RPC comparison chỉ hữu ích khi nguồn độc lập và không giải trust tuyệt đối; không tự thêm dịch vụ/hạ tầng mới.

### 7.9 Adversarial Test Plan — TO_BUILD / NOT RUN

**Harness tương lai:** Foundry unit/fuzz/invariant dùng mocks và official contracts pinned; Anvil integration trên loopback 31337 với Cancun, deterministic block/time/tokens/pool/ranges/LP balances. Không fork/call public RPC để chạy attack. Off-chain cases dùng cùng Anvil receipts/logs cộng worker/PostgreSQL test instance, EIP-1193 stub/Playwright hoặc RPC fault proxy local. Một Foundry test không chứng minh FE/indexer behavior; phải chạy harness đúng lớp. RPC controls/mining/reorg APIs và binary versions phải được kiểm trước triển khai; scenario dưới đây là design recipe, không phải lệnh/receipts đã chạy.

**E0 — required evidence chung mỗi scenario:** exact source/build/config/fixture revision, test/scenario ID + linked threats, environment/chain/deployment session, seed và raw pre-state; command/tool versions/exit status; actual-vs-expected assertions; trace/revert payload hoặc local receipt/hash/blockHash/status khi có tx; raw post-state và relevant balance/NFT/delta/log/DB/UI diffs. Fuzz lưu seed/counterexample; DB fault lưu failpoint/commit boundary; UI lưu provider requests/state transitions. Gas/nonce/previous approval transactions tách khỏi execution rollback assertions. Thiếu executable result/evidence không thể là PASS. Foundry simulated call/revert không được gọi mined receipt; no-sign checks có evidence **không có request**, không bịa tx hash.

Fixture oracle ví dụ O=3.000, M=500 bps, maxAge=3.600s, tiers 50/200 và 10/30/60 bps chỉ phục vụ deterministic tests; **không phê duyệt config thật**. Implementation dùng Owner-approved parameters khi đã chốt và lưu config digest. “Không đổi balances” dưới đây là token/NFT/liquidity/app execution state đối với **transaction revert**; không bao gồm gas/nonce/earlier txs.

#### 7.9.1 Contract, oracle và economic scenarios

| Scenario ID | Linked Threat ID | Initial state | Attacker capabilities | Attack actions | Expected behavior / PASS-FAIL | Invariants/assertions | Test type | Target phase | Required evidence |
|---|---|---|---|---|---|---|---|---|---|
| ADV-001 — stale | TH-018 | Hooked pool có L; oracle answer dương, age=maxAge | T11 điều khiển fixture time | Swap ở age=maxAge, rồi warp thêm 1s; repeat feed không cập nhật | PASS: equality valid đi tiếp policy, quá 1s reject stale; FAIL nếu stale swap success/fallback | Actual hook error đúng lớp; failed swap không đổi execution state | Foundry unit + Anvil integration | P4 | E0 + block/updatedAt/age và nested error |
| ADV-002 — bad price | TH-017 | Cùng valid key/time/decimals; answer valid positive control | T11 setter local | Set answer=0, −1 và signed minimum; thử cả exact-in/out | PASS: mọi nonpositive reject trước unsigned cast; control hợp lệ qua validity; FAIL nếu wrap thành giá lớn | Không overflow panic che semantic error ở invalid answer; no settlement | Unit/fuzz + integration | P4 | E0 + signed raw input/error selectors |
| ADV-003 — time/units/read failure | TH-017/018 | Feed valid control, approved decimals/source | T11/T09 mock adapter lỗi | updatedAt=0, future 1s, mismatch decimals, wrong orientation/config, revert/malformed return; valid boundary control | PASS: reject từng invalid config/read/value với reason đúng; preview unavailable; FAIL nếu fallback price/spot hoặc future underflow được chấp nhận | Không unsafe subtraction/cast; adapter config invalid reject deploy/use theo approved design; direct LP riêng ADV-023 | Unit/fuzz + integration | P4/P5 | E0 + raw returndata/config and preview state |
| ADV-004 — authenticated wrong reference | TH-019/020 | Fresh positive feed, pool P=3.000, demo labels | T11 setter; T05 giả market basis local | Unauthorized setter attempt; authorized updater ghi fresh false price; model quote token 0,50 như CE-03, mint mock nếu fixture cho | PASS: setter đúng quyền; test **chứng minh sanity có thể pass giá sai** và labels không claim backing; FAIL nếu quảng bá value protected hoặc unauthorized setter success trái policy | Contract pass sanity không là test failure nếu reference sai nhưng valid; economic basis output=6.000 và limitation visible | Foundry authority integration + model/UI assertions | P4/P5/P6 | E0 + actual setter authority, source/market assumptions, CE-03 outputs |
| ADV-005 — callback caller | TH-012 | Supported key và valid feed | T02 EOA, fake manager, Router/Quoter addresses | Gọi direct beforeSwap; fake sender argument=real manager; rồi actual manager calls qua Router/Quoter | PASS: mọi nonmanager caller reject; actual manager không reject chỉ vì sender là Quoter; FAIL nếu spoof sender đủ quyền | Access check trước oracle calls; zero hook delta và đúng selector khi allowed | Unit + Anvil integration | P4 | E0 + caller/sender matrix + oracle call counts |
| ADV-006 — full PoolKey | TH-014/041 | Supported sorted dynamic key initialized | T02 tạo key/pool khác | Mutate currency, spacing, static fee/dynamic+tier, hook; reversed/equal currency; thử second manager và unknown initialized pool | PASS: app rejects manifest mismatch, unsupported swap callback reject; core may reject invalid ordering trước hook; FAIL nếu pair-only check chấp nhận key sai | Không claim unknown initialize/LP bị hook gate; expected-error layer xác định trước case | Unit/fuzz + integration | P2/P4 | E0 + encoded full key/PoolId/manager and actual revert layer |
| ADV-007 — address/permissions | TH-013/047 | Approved initcode/args/deployer và before-only permissions | T01/T08 thay artifact/salt/args | Tính expected CREATE2; đổi một input; deploy candidate wrong mask trong fixture; inspect flags/constructor links và call path | PASS: correct mask=0x0080, mismatch bị helper/deployment validation reject; actual swap calls before once; FAIL nếu app accepts wrong bits/delta flags/code | Không bật after/delta flags; constructor/base-hook helper test phải cùng package approved | Unit + local deployment integration | P4/P7 | E0 + initcode digest/salt/deployer/address/mask/bytecode và call trace |
| ADV-008 — unlock/reentrancy assumptions | TH-005/012/015 | Standard pool control; malicious token/adapter/caller fixture riêng | T02/T09 có callback fixture | Direct swap khi locked; nested unlock khi unlocked; nested manager operation qua adversarial callback; adapter cố state write; inspect hook không manager-action proxy | PASS: core lock violations reject; stateless hook maintains key/fee/zero-delta rules qua reachable nested ops; STATICCALL mutation fails; FAIL nếu bypass/context corruption/unsettled success | **Không assert mọi nested swap đều revert**; classify permitted core composition vs forbidden custom authority; successful unlock zero deltas | Foundry integration/fuzz/invariant | P4 | E0 + call graph, lock/caller context, delta trace, target scope của token fixtures |
| ADV-009 — allowance layers | TH-001/003 | Finite balances; route spender từ manifest | T01 chọn approval target/amount; local time | Layer1 only, layer2 only, wrong token/spender, cap=need−1/need; expiry=t và t+1; overflow uint160/48 ở builder | PASS: invalid plan không ký; runtime missing/expired fail; exact sufficient control success; FAIL nếu layer/spender/cast bị lẫn | PosM/Router allowances riêng; timestamp=expiry usable theo source, expiry+1 reject; read lại receipt từng lớp | Foundry/Anvil + FE builder integration | P2/P3/P5 | E0 + cả allowance tuples trước/sau và wallet requests |
| ADV-010 — revoke/race/signature exclusion | TH-002/004 | Layer1=100, layer2=60 ở arbitrary approved-spender fixture, app route finite | T02 fixture spender chỉ tiêu quyền đã có | Spend 60 trước replacement allowance 80; revoke layer2 only, revoke layer1 only rồi re-enable; check signer requests v1 | PASS: evidence cho risk total spend 140 nếu update sai; proposed app tránh silent top-up và mô tả từng quyền còn lại; no typed permit/executeSigned request; FAIL nếu UI claim revoke toàn bộ hoặc âm thầm tăng cap | Không coi arbitrary approved-spender fixture là exploit Router thật; spend trước revoke không rollback; signature replay extension NOT_IN_V1 | Integration + UI request audit | P2/P3/P5 | E0 + ordered allowances/spends/revoke receipts, remaining rights và no-signature-path evidence |
| ADV-011 — token behavior | TH-005/030 | Standard WETH/MockUSDC controls; adversarial isolated token pools | T09 false/no-return/FOT/rebase/blacklist token mock | Transfer/settle với từng mock; đổi allowlisted address/code/decimals trong manifest | PASS: standard flow correct; unsupported config prevented; false/revert fails atomically; no-return judged by pinned library, không mặc định fail; FAIL nếu FOT/rebase được claim supported từ call success | App không list arbitrary token; no stranded unexpected delta; blacklist exit failure được báo token cause, không oracle | Foundry integration + manifest validation | P2/P4/P7 | E0 + actual transferred balances so với events, behavior labels |
| ADV-012 — runtime bounds/deadline | TH-007 | Quote Q tại B; funded and approved; reviewed bounds | T04 trade đổi price, T01 delay mining | Move price vượt minOut/maxIn, expiry+1, equality deadline; decode execute overload; valid controls | PASS: violated bounds/deadline revert; equality deadline qua time check; đúng overload; FAIL nếu countdown UI là check duy nhất hoặc auto widen | Failed swap atomic; signed values khớp review; cannot assert mere quote staleness always runtime revert | Integration/fuzz | P2/P4/P5 | E0 + exact ABI selector/calldata, timestamps/quotes/limits |
| ADV-013 — exact-input partial | TH-008 | Finite L/range, no credit input trước swap; amountIn vượt khả năng consume | T03 rút L; T02 chọn amount lớn | Compare SETTLE_ALL control với §6.6 explicit SETTLE amountIn, TAKE_ALL output và không input-credit consumer | PASS: control chứng minh partial reachable; proposed fixed-input plan revert khi consumption thiếu, success case consume đúng full input; FAIL nếu app success partial hoặc test chưa tạo partial state | No unresolved delta on successful unlock; test failure mở ARC-D04, không đổi FR-004 | Pinned Router/core integration | P2/P4 | E0 + actual swap input/debt/settled amount, credit/delta và CurrencyNotSettled path |
| ADV-014 — exact-output settlement | TH-009 | Requested output, maxIn; sufficient balances/allowances control, finite L | T03 làm hết L; T02 request lớn | Full fill trong maxIn; maxIn−1 case; request > deliverable, compare Quoter estimate và actual Router; both directions | PASS: full output và actual debt≤maxIn khi success; insufficient output reject V4ExactOutputUnfilled; FAIL nếu success nhận thiếu hoặc thu toàn maxIn bất kể debt | Recipient output≥requested, no router retained residual, zero deltas; allowance leftover khác refund | Unit/Anvil integration | P2/P4/P5 | E0 + receipt-scoped transfers/balances, requested/actual output and actual spend |
| ADV-015 — command atomicity/payer | TH-006/010/044 | Valid v1 request, standard caller, no prefunded Router balance | T08 mutate command/action in builder test | Flip allow-revert; use no-deadline overload, payer=false, arbitrary recipient/TAKE; execute generic failing optional command control ngoài app plan | PASS: v1 builder rejects mutations; app runtime failure not success; generic Router control có thể outer-success nhưng no expected swap được verifier phát hiện; FAIL nếu status alone đủ success | Recipient/payer/request hashes match; zero delta và actual effect required; control không giả v4 command allow-revert luôn catch mọi revert | Integration + calldata/receipt verification | P2/P5 | E0 + decoded command bytes/action tuples và generic-control trace |
| ADV-016 — math/order/domain | TH-011/016/025 | Hai token address order fixtures, 18/6, approved domain; independent rational model | T02 arbitrary amounts/prices; T01 bad strings | 2 orders×2 directions×2 modes; large S/answer, S=cap±1, P/O quantization, negative/NaN/overprecision strings, maxIn ceil/minOut floor and checked casts | PASS: direction/price/units match independent model; unsupported domain/input reject explicitly; FAIL nếu inverse/order/sign sai, overflow/truncation hoặc float calldata | Compare threshold cross-products exactly; LP exit still possible outside math domain; domain liveness documented | Unit/fuzz/invariant + builder integration | P2/P3/P4/P5 | E0 + exact rational expected values, seeded boundaries, normalization and calldata raw units |
| ADV-017 — before-only overshoot | TH-021/025 | CE-01 valid O, broad active range, enough input; variant A mask; other branch start P=O | T02 funded trader chọn size/mode/slippage | Move 3.300→near 2.400 using virtual-reserve-derived size; repeat exact-output and both order fixtures; search domain endpoint reachability | PASS: actual initially-improving success có D_after>D_before, within-band start có thể end>M; record reachable domain lock or reachability limit; FAIL nếu test/UX claim A guarantees post band hoặc setup không đạt overshoot | CE là expected limitation witness, **không** assert improving implies smaller final deviation; balances/bounds vẫn đúng | Foundry/Anvil adversarial integration | P4 | E0 + actual S/P/O/pre/post deviation, liquidity/ticks/size/raw rounding, domain reachability trace |
| ADV-018 — fee boundaries/flags | TH-016/023/048 | O=3.000; dynamic pool stored LP fee=0, protocol fee=0 control | T02 move pre-spot; fixture configure protocol fee | 49/50/51, 199/200/201bps và ±fraction/1 raw normalized unit; CE-02 50.5bps; mutants missing flag/wrong units; repeat nonzero directional protocol fee | PASS: approved rational tiers 1.000/3.000/6.000 raw OR 0x400000 mọi allowed path; missing-flag mutant exposes fallback; total fee matches protocol composition; FAIL nếu display-floor tier hoặc event total bị gọi LP tier | Rejected swap không executed fee; both directions/modes; masks tách fee sentinel/hook bits | Unit/fuzz + integration/mutation control | P4 | E0 + expected/returned override, actual Swap.fee/protocol config, independent fee calculation |
| ADV-019 — manipulation/recovery/MEV | TH-022/024/048 | Resettable thin/deep L fixtures, fresh independent oracle, tiers và victim min/max | T03 own L removal, T04 ordered tx, T06 funded/local repayable flash fixture nếu cần | Sweep front/victim/back sizes qua boundaries; victim wholly within M; compare no attack; recovery candidate CE-02 với G variation | PASS: runtime bounds hold và observed fees match policy; record net PnL including every leg/fees/gas/funding/repayment/LP revenue share, cả negative cases; FAIL nếu claim MEV-proof hoặc count gross profit as net | Một feasible adverse outcome là witness limitation; **không yêu cầu** mọi setup profitable; no unsupported no-arbitrage/convergence invariant | Anvil ordered integration + economic sensitivity | P4/P6 | E0 + full path/inventory deltas và methodology/reference/G; flash action chỉ local, never product feature |

#### 7.9.2 Liquidity và off-chain integrity scenarios

| Scenario ID | Linked Threat ID | Initial state | Attacker capabilities | Attack actions | Expected behavior / PASS-FAIL | Invariants/assertions | Test type | Target phase | Required evidence |
|---|---|---|---|---|---|---|---|---|---|
| ADV-020 — LP authorization | TH-006/026 | Alice owns NFT; Bob unapproved; approved operator control; two NFTs same range khác salt | T03 gọi PosM trực tiếp, transfer/revoke authorization hợp lệ | Bob increase/decrease/collect/burn; approved operator path; Alice transfer hoặc revoke sau review; read DB cố trả owner cũ | PASS: unauthorized runtime NotApproved, authorized path beneficiary đúng calldata/caller; stale FE không cấp quyền; FAIL nếu token allowance/DB đủ sửa NFT | NFT owner≠core owner≠operator; no change unauthorized; owner/salt verified | Foundry/Anvil + FE integration | P3/P4/P5 | E0 + ownership/approvals, salt, beneficiary và balances trước/sau |
| ADV-021 — LP range/slippage | TH-007/027/028 | Explicit L, aligned negative/positive ranges, principal quotes và accrued fees | T04 price move; T01 invalid presets | reversed/misaligned/min-max ticks, inverse displayed endpoints; move price before mint/increase/decrease/burn; fees đủ che principal shortfall; deprecated action builder mutation | PASS: invalid range/action rejected; explicit L và principal min/max hold or tx revert; deadline enforced; FAIL nếu net fees che slippage hoặc minted L thiếu silently | lower<upper/alignment/usable domain; rejected path no token/NFT/L change; independent principal calculation | Unit/fuzz + integration | P3/P4/P5 | E0 + signed L/ticks/bounds vs actual principal/fees and action IDs |
| ADV-022 — fee/settlement/withdrawal | TH-029/030 | Two NFT salts cùng range, nonzero L và fee growth; net-credit increase fixture; empty/burn cases | T01 modify legitimate positions; T03 generate fee swaps | Collect zero decrease; increase với fees>principal; partial/full decrease/burn; simulate growth wrap in arithmetic harness | PASS: correct per-position fee accounting và both-sign close; no extra residual at app/Router; empty collect failure đúng source; FAIL nếu DeltaNotNegative trên supported increase hoặc invented tokensOwed/lifetime fees | Compare core growth modulo 2^256 với independent amount; fee/principal tách; unsolicited hook token balance không làm false invariant | Foundry integration + unit/fuzz math | P3/P4 | E0 + growth/salts/L/history, actual principal/fee/delta/recipient and empty errors |
| ADV-023 — exit during oracle failure | TH-018/031 | Hooked NFT L>0, accrued fees, correct owner/bounds/deadline; oracle initially valid | T11 stale/revert/invalid adapter fixture | Make oracle stale, zero, revert; swaps must fail; directly decrease, collect separate nonempty branch, close; FE LP exit under unavailable preview | PASS: swap rejects, each otherwise-valid direct LP action success với **0 oracle calls**; FE exit usable; FAIL nếu oracle/shared swap preview gate exit | Correct auth/liquidity/minima/token rules still apply; no swap leg in exit; full decrease realizes fees không fake subsequent empty collect success | Foundry/Anvil + FE E2E | P4/P5 | E0 + paired failed-swap/success-exit traces, oracle call counter, NFT/balance transitions |
| ADV-024 — duplicate/replay | TH-032 | Canonical Anvil blocks with swaps/LP/NFT transfers; DB empty then indexed | T07 duplicate/out-of-order delivery; worker restart | Deliver same observations twice, overlapping backfill, restart/replay from checkpoint and deployment | PASS: raw canonical set/projections/metrics/cursor match clean once-only replay exactly; FAIL if count/L/owner duplicates | Deterministic projection checksum and unique canonical observation identity | Indexer/Postgres integration on Anvil | P6 | E0 + input logs order/count, DB canonical rows/checksums/cursor snapshots |
| ADV-025 — reorg/orphan/deep reset | TH-034 | Snapshot S before branch A; index swap/LP transfer/burn then cursor A | Local node controller, không public network attacker | Revert snapshot, mine branch B with different block hashes; re-include same tx if valid with changed log index; depth>W, disconnect missing removed notice, fresh Anvil session same chainId | PASS: orphan effects removed/rebuilt and new branch equals clean replay; >W/unknown/reset → needsResync before fresh serving; FAIL if orphan balance/owner/volume or stale cursor persists | Rollback raw canonical flags + all projections + cursor atomically; dataset revision invalidates pages | Anvil branch-switch simulation + DB fault integration | P6 | E0 + ancestor/branch header/log fixtures, W/C config, full projection diffs; label simulation không consensus attack |
| ADV-026 — cursor/crash/order | TH-035 | Several tx/logs same block incl NFT transfer then modify; DB checkpoint before batch | T10 process kill/failpoints; T07 shuffle payload | Crash after raw insert, projection, cursor update, before commit, immediately after commit; restart, reverse log delivery and bounded-batch boundaries | PASS: precommit no partial visibility, postcommit once-only state, restart same as sorted clean replay; FAIL if cursor skips event/projection or ownerAtEvent follows arrival order | Transaction all-or-nothing; block/tx/log ordering stable; gaps not hidden by cursor advance | DB integration/fault injection on Anvil | P6 | E0 + failpoint names, commit visibility, ordered event IDs and projection checksum |
| ADV-027 — inconsistent/omitted RPC | TH-036 | Honest local Anvil source and fault proxy; expected block/log corpus known | T07 alter/omit/delay responses | Mix header/log blockHashes, fake chainId/receipt, duplicate ranges, drop one log while keep valid headers; disagree with independent local source | PASS: inconsistent fields/delays → unavailable/stale/retry, known omission detected by cross-source/corpus; FAIL if silently labelled verified complete despite evidence disagreement | State explicitly that single internally consistent lying RPC **cannot** be proven honest by these checks; no trustless completeness claim | Local RPC fault-proxy + worker/FE integration | P5/P6 | E0 + actual proxy faults, honest corpus, detection/missed-case limitations |
| ADV-028 — attribution/identity | TH-033 | Router swaps, PosM LP, local smart-wallet executor/bundler fixture, transfer NFT twice within block | T02 execute multiple calls/recipient paths; T10 address filters | Index by pool event sender, tx.from, operator, recipient, NFT owner; same-block owner transitions; unsupported direct-core position | PASS: preserve roles, verified mapping only with evidence, ambiguous wallet/ownerAtEvent=unknown; FAIL if Swap.sender always trader/tx.from always beneficiary/current owner owns past | Emitters/PoolId verified; address filter explains matched role and coverage | Anvil event corpus + indexer integration | P6 | E0 + request/receipt/source-role mappings and derived confidence/methodology |
| ADV-029 — pagination/metrics/staleness | TH-020/029/037/039 | Multi-page canonical dataset at revision R, valid watermark, mocked incomplete fee/price data | T07 lag/reorg; T10 tamper cursor/scope | Insert new blocks between pages; reorg asOfHash; page request wrong chain/pool/revision; fee source missing, MockUSDC USD valuations requested | PASS: consistent asOf pages or explicit stale cursor; lag honest; no fabricated USD/APY/PnL/lifetime/rejection metrics; FAIL if badge/rows snapshots disagree or double-count trade legs | Stable ordering and no duplicate/skip in same snapshot; raw facts distinct derived fields; receipt facts can precede indexed history | API/DB integration + UI fixture | P6 | E0 + page IDs/cursors/revision/watermark, expected token-unit methodology and unavailable outputs |
| ADV-030 — injection/unsafe metadata | TH-011/038 | Read API/DB fixture and two-token UI; local token metadata response override | T09/T10 untrusted strings/requests | SQL/control payloads, invalid address/hash/chain/decimal string, huge limit/range/cursor, HTML/script/bidi/oversized symbol, JSON bigint precision boundary | PASS: invalid requests controlled error/query bounds, SQL params preserve data; text rendered safely, amounts exact; FAIL if script executes/data mutated/unbounded query or number truncation | Request cannot authorize/sign; no HTML injection; valid large raw JSON stays decimal string | API validation/fuzz + Playwright on local fixture | P5/P6 | E0 + payload corpus, response/errors, SQL query behavior and DOM/no-script assertions |

#### 7.9.3 Wallet, lifecycle, build và conditional afterSwap scenarios

| Scenario ID | Linked Threat ID | Initial state | Attacker capabilities | Attack actions | Expected behavior / PASS-FAIL | Invariants/assertions | Test type | Target phase | Required evidence |
|---|---|---|---|---|---|---|---|---|---|
| ADV-031 — wallet chain/account switch | TH-040 | Quote/review/approval snapshots và EIP-1193 provider stub connected Anvil; second local identity | T01 switch account/chain tại mỗi async boundary | Emit accountsChanged/chainChanged trước sign, khi prompt mở, sau broadcast; second-chain responses are mocks, no Sepolia calls | PASS: trước ký invalidate, wrongChain disable; already-broadcast job theo original chain, mismatched prompt return flagged; FAIL if old calldata silently signed/re-signed for new session | Provider requests include reviewed chain/from/to/data; no auto-resign; late promises cannot replace current context | Playwright/EIP-1193 + Anvil integration | P5 | E0 + ordered provider events/requests, job chain/hash and state transcript |
| ADV-032 — approval/quote race | TH-007/042 | Approval pending; quote request q1 then q2 with different amounts/modes | T07 delay response; T04 change price during mining | Return q1 after q2; mine approvals, mutate route/slippage/account, make fresh cap insufficient; cancel one approval | PASS: q1 ignored, allowances re-read, fresh quote/full simulation/review required; cap change explicit approval; cancellation stops flow; FAIL if stale review/sign or auto cap increase | Each approval hash separate from swap; late simulation/requestId cannot validate new intent | Unit async race + Playwright/Anvil | P5 | E0 + request IDs, quote blocks, caps, approval receipts and signing count |
| ADV-033 — replacement/cancel/drop/reorg | TH-043 | Anvil no automining; submitted tx with saved from/nonce/to/data/value | T01 fee replacement/cancel, local node drop/reorg controls | Same-intent speed-up, same-nonce different data, self-transfer cancel, drop pending then timeout, success receipt then snapshot branch switch; wallet active chain change | PASS: hash lineage/intent correct, only same intent verified effect is swap success; cancel proven by mined replacement; timeout=unknown/dropSuspected; orphan receipt→reorged/reobserve; FAIL if old hash/fake timeout yields success/cancel | Original-chain job persistent, no blind duplicate send, confirmations/effect separate | Anvil manual mining + lifecycle E2E | P5 | E0 + nonce-slot txs/receipts/headers, replacement callbacks and UI state timeline |
| ADV-034 — receipt/error truthfulness | TH-010/036/039/044 | Known successful and reverted local receipts; nested Hook/Router error ABI fixtures | T07 RPC error/missing payload, T08 fake top-level label | Trigger stale/worsening via Router; unknown wrapper/truncated data; status0/no payload; simulate-only result; outer-success/no intended effect control | PASS: known decoded with context, unknown preserved; no effect/status0/simulation/hash-only never success; no persisted failed Guard log; FAIL if misleading toast/history/reject-rate | Receipt status and tx intent/effect checked; end-of-block replay labelled supplementary, not exact error reconstruction | Decoder unit + Anvil/Playwright | P4/P5/P6 | E0 + raw nested bytes/selectors, actual receipt/log absence, UI notification and source labels |
| ADV-035 — compromised manifest/build | TH-001/004/019/041/045/047 | Approved artifact/manifest digest fixture, actual linked deployed local dependencies | T08 substitute address/ABI/constructor/config/asset bundle; T02 init target first | Wrong Permit2/router/feed links/code, old ABI missing fields; replace full key with baseline; front-run initialize local; mutate recipient after review; request typed permits/signed route | PASS: legitimate validation/build-review boundary detects mismatches or stops on preexisting wrong init; builder only approved tx paths and exact frozen intent; FAIL if accepted digest links/wrong spender/hidden route; full compromised-origin limitation acknowledged | Honest-client mutation tests **không** chứng minh resist arbitrary compromised FE; wallet independent review remains; runtime bounds guard init races | Local deployment + manifest/builder tests; release artifact review | P2/P4/P5/P7 | E0 + exact source/ABI/code/config/constructor digests, initial state, decoded tx and explicit residual trust report |
| ADV-036 — Lab isolation | TH-046 | Local fixture runner spec và read-only Lab route; no wallet client in Lab adapter | T01/T08 change environment/metadata | Pass public endpoint/chainId to runner in config-only negative test; click all Lab actions with sign-method spy; stale/wrong revision evidence | PASS: refuse attack execution before network/tx when endpoint not isolated approved local, zero sign/send calls from Lab UI, evidence accurately labels local/failed/unrun; FAIL if broadcast attempted or fake PASS | No real network probes/attacks; RPC must match local session/manifest, not chainId alone; resettable fixture | Config/unit + Playwright no-sign test | P6 | E0 + runner endpoint validation, wallet spy=0, fixture/evidence revision and expected-vs-actual panels |
| ADV-037 — afterSwap alternatives, CONDITIONAL | TH-015/021 | Separate **Owner-authorized future spike**, A/B1/B2 configs and approved domain; no code in P0-04 | T02 batch/nest/catch-revert; T11 change mock oracle giữa swaps | CE-01 for A/B1/B2, gradual recovery outside band, two same-key swaps/other key, second failure caught or propagated, context cleanup, same sample per pair, exact-in/out Quoter parity | PASS for chosen spike policy: A exposes limitation; B1 enforces band, B2 conditional improvement; same-pair snapshot and empty context after each successful pair; FAIL if context leaks/cross sample/wrong branch/rollback; production guarantee remains OPEN | B1 may reject gradual recovery, B2 may remain outside M; zero deltas/flags, failed subcall rollback but outer catch semantics respected | Future unit/fuzz/invariant/integration + paired gas benchmark | P4 only if ARC-D06/B approved for spike | E0 + per-pair sample/context trace, pre/post predicates, callback mask/new pool ID, per-mode gas; currently CONDITIONAL/NOT RUN |

**Invariant candidates có tiền điều kiện:** invalid oracle rejects hooked swaps; unsupported caller/key không được vào policy; allowed callback returns zero hook delta và approved flagged LP fee; unauthorized LP action không đổi position; successful unlock zero deltas; canonical replay deterministic. Hook không cố ý custody/transfer funds nhưng unsolicited transfer không được biến thành test “hook balance luôn 0”. Không đặt improving→post-deviation giảm, global concentrated-liquidity xy=k, guaranteed profitable recovery hoặc mọi reentrant operation reject làm invariant. B predicates chỉ trở thành invariant nếu Owner chọn B và test chứng minh.

### 7.10 Traceability và acceptance evidence

Các grouped FR IDs dưới đây tham chiếu §2, component IDs tham chiếu §6.3, M IDs tham chiếu §7.4. `ADV-*` là security test namespace mới, không thay thế các SW/LP/OR/GD/IDX/UI acceptance IDs trước. P0-08 vẫn phải thiết kế full executable test suite; chương này chỉ cung cấp security handoff có mapping.

| Functional requirement | Architecture component | Threat | Mitigation | Planned adversarial test / existing acceptance test | Phase |
|---|---|---|---|---|---|
| FR-001 | C08; session/jobs §6.10 | TH-040/041/043 | M01/M11/M12 | ADV-031/033/035; UI-001/002/015, FE-AC-15 | P5 |
| FR-002 | C08/09/10; amounts §6.5 | TH-005/011/016 | M06/M12 | ADV-011/016/030; SW-DEC-001, UI-003 | P2/P5 |
| FR-003 | C11/12; quote §6.5 | TH-007/009/036/042 | M01/M03/M11 | ADV-012/014/027/032; SW-QUO-001, UI-007 | P2/P4/P5 |
| FR-004 | C01/02/04; exact-in §6.6 | TH-006..008/010 | M01/M03/M06 | ADV-012/013/015; SW-01, UI-004 | P2/P4/P5 |
| FR-005 | C01/02/04; exact-out §6.6 | TH-006/007/009 | M01/M03 | ADV-012/014/015; SW-02, UI-005 | P2/P4/P5 |
| FR-006 | C04/09/10; approval §6.5 | TH-001..005 | M02/M06/M12 | ADV-009/010/011/035; SW-APR-001..004, FE-AC-06 | P2/P3/P5 |
| FR-007 | C02/03; amount/deadline §6.5–6.7 | TH-007/011/028 | M01/M03/M08 | ADV-012/016/021; SW-03, LP-SLIP-001 | P2/P3/P5 |
| FR-008 | Jobs/errors §6.10 | TH-010/040/042..044 | M01/M11 | ADV-031..034/015; UI-TX-001..006, FE-AC-08/09/15 | P5 |
| FR-009 | C03/08; mint §6.7 | TH-026..028/041 | M01/M08/M12 | ADV-020/021/035; LP-01/02, FE-AC-10 | P3/P4/P5 |
| FR-010 | C03; modify/close §6.7 | TH-026/028/030/031 | M03/M08 | ADV-020..023; LP-OWN-001, LP-EXIT-001 | P3/P4/P5 |
| FR-011 | C03/12; fee accounting §6.7 | TH-026/029..031 | M06/M08/M10 | ADV-020/022/023/029; LP-FEE-001..003 | P3/P4/P5/P6 |
| FR-012 | C05/06/08; validity §6.8.3 | TH-012..019/031 | M04/M05/M06/M08 | ADV-001..008/016/023; OR-01, GD-POOL-001, LP-EXIT-STALE-001 | P4/P5 |
| FR-013 | C05/06; guard §6.8.1–5 | TH-016/020..022/025 | M05/M06/M07 | ADV-004/016/017/019, conditional ADV-037; GD-01/02, GD-BOUNDARY-001 | P4/P5 |
| FR-014 | C05/07; fee §6.8.4 | TH-022..024/048 | M03/M06/M07 | ADV-018/019; FE-01, FEE-BOUNDARY-001 | P4/P5 |
| FR-015 | C06/11/12; preview §6.10 | TH-017..021/036/042/044 | M01/M05/M10/M11 | ADV-003/004/017/027/032/034; UI-GUARD-001..003, FE-AC-11 | P5 |
| FR-016 | Event/attribution §6.9 | TH-032..039 | M09/M10/M12 | ADV-024..030; IDX-ATTR-001..004, FE-AC-12 | P6 |
| FR-017 | Worker/DB §6.9 | TH-032/034..037 | M09 | ADV-024..027/029; IDX-01, IDX-REORG-001..003 | P6 |
| FR-018 | Local Lab §6.2/6.9 | TH-017/018/021..024/046 | M05/M07/M12 | ADV-001/002/012/017/019/036; LAB-01..05, FE-AC-13 | P6 |
| FR-019 | Accounting/analytics §6.7/6.9 | TH-020/029/033/037/039/048 | M07/M09/M10 | ADV-004/018/022/028/029/034; UI-DATA-001..003 | P5/P6 |
| FR-020 | Pure math Lab separation §1/§6.2 | TH-011/016/047 | M06/M12 | ADV-016/035 source-boundary review; LAB-MATH-001..004 remain independent unit/fuzz suite at P1 | P1; integration P2/P4 |
| FR-021 | Source/evidence §6.1/6.15 | TH-004/013/045..047 | M04/M12 | ADV-007/010/035/036; ENG-001..005, all future E0 bundles | P0–P7 |
| FR-022 | Manifest/deployment §6.4 | TH-013/019/020/041/045..048 | M01/M04/M05/M07/M12 | ADV-004/007/018/035/036 local rehearsal; DEP-001..004 separately authorized P7 demo, never public attack test | P7 |

NFR security mapping: NFR-01→M03/M06/M08/ADV-012..022; 02→M01/M02/M12/ADV-009/010/031/035/036; 05→M09/M10/M11/ADV-024..034; 06→E0/S-LAB/local deterministic fixtures; 07→M09/M10/ADV-024..029; 08→§7.2/CE-01..03/ADV-004/017/019/029/036; 09→M12/ADV-007/035. NFR-03/04 visual/accessibility acceptance giữ §3/FE-AC; không tự nhận đã implement/test ở P0-04.

**Coverage disposition:** 48 threat definitions có ≥1 ADV test link; 37 scenario definitions gồm 36 baseline và 1 conditional spike. Mọi HIGH có planned executable test; chưa có app mitigation nào được chứng minh tại P0-04. Signature domain/replay execution của permit/executeSigned **không trong v1**; ADV-010/035 kiểm absence of app path, không giả thay replay suite. Updater/source compromise resistance ở mức economic truth, arbitrary compromised FE và RPC completeness không thể chứng minh bằng finite local suite; ADV-004/027/035 tái hiện boundary/limitation, residual risk phải được Owner disposition. AfterSwap ADV-037 NOT RUN vì option chưa chọn và spike chưa được giao; các baseline threats vẫn có tests không phụ thuộc B.

| P0-04 acceptance ID | Design evidence | Disposition |
|---|---|---|
| A04-01 Đọc kiến trúc và actual workspace | §7.1/§11.4, pre-edit lines/hash, no app/Git reality | COVERED; không build evidence |
| A04-02 Asset/actor/trust-boundary model | §7.3: A01..A11, T01..T12, B01..B10 | COVERED |
| A04-03 Main contract/economic/BE/FE surfaces | §7.5–7.8, 48 threats; prerequisites/impact cụ thể | COVERED; implementation UNVERIFIED |
| A04-04 Severity/evidence/mitigation/residual | Risk rubric §7.1, full register §7.5, M01..M12 | COVERED; không accepted risks/audit |
| A04-05 ≥15 reproducible adversarial scenarios | §7.9 ADV-001..037: setup/capability/actions/expected/assertion/type/phase/evidence | COVERED design; all NOT RUN |
| A04-06 Economics/before-vs-after/limitations | §7.2/7.7: CE-01..03, B1/B2/context/rollback/gas/permissions | COVERED; no profitability/MEV proof |
| A04-07 Requirement→threat→test→phase | §7.10 full FR mapping, all threats linked | COVERED security handoff; P0-08 vẫn pending |
| A04-08 Scope/document integrity | §11.4 + reported hashes/structural checks; only §7 and header/§0/§11 metadata changes | Document checks riêng, không application tests |
| A04-09 Owner/independent disposition | §7.11/§11.2; open architecture/policies explicit | OWNER_REVIEW_PENDING; chưa independent review mới |

**Self-assessment:** design deliverable đủ điều kiện **PASS_CANDIDATE**, không là PASS/Owner acceptance, không đóng P7 High/Critical gate. Doc checks chỉ xác nhận structural/traceability integrity; không chứng minh contract/indexer/FE safety.

### 7.11 Security Assumptions và open decisions

**Security Assumptions:**

1. Official Uniswap components được tin **chỉ trong exact pinned graph, build/runtime config và threat model được review**; source pin không là security warranty và upstream protocol-fee/source powers phải công bố (TH-013/015/047/048; ADV-007/008/018/035).
2. Tokens v1 là standard allowlisted WETH/MockUSDC với reviewed bytecode/decimals/mint authority; MockUSDC không stablecoin thật, không có backing 1 USD. Malicious tokens không được hỗ trợ chỉ vì call success (TH-005/020; ADV-004/011).
3. Oracle có thể sai, stale, ngừng update hoặc revert; positive/fresh/immutable adapter không là price correctness. Config/source/updater/proxy trust phải được Owner chốt; không thêm admin bypass (TH-017..020/031; ADV-001..004/023).
4. RPC có thể không đáng tin cậy; canonical facts ở đây là observation theo block và giả định node/network đúng. Một source thống nhất giả toàn view không được tự coi verified independent evidence (TH-036; ADV-027/034).
5. Ví giữ private key; người dùng chịu trách nhiệm chữ ký/approval họ chấp thuận. App vẫn phải encode/review/track đúng intent và không dùng trách nhiệm người dùng để biện minh cho bug. Smart wallet/bundler khác EOA identity (TH-001/006/033/040/045; ADV-009/015/028/031/035).
6. Runtime official checks enforce authorization/settlement theo pinned contracts; API/DB/FE permissions không cấp quyền thay chain. Reorg/confirmation policies không phải absolute finality (TH-026/032..037/043; ADV-020/024..029/033).
7. Core CI/Lab tương lai chạy isolated deterministic Anvil, không private keys thật hoặc public attack transactions. Testnet không chứng minh mainnet safety hoặc guaranteed profitability; chưa có test suite nào chạy trong P0-04 (TH-046/047; ADV-035/036).

**Open security decisions / findings chưa resolve:** tất cả rows OPEN/PROPOSED, Owner là decision authority. “Finding” dưới đây là design risk/proof gap, không exploit đã xác nhận. Không viết/nâng trạng thái ADR tại §8 trong task này.

| Security queue ID | Finding / đề xuất cần review | Existing decision / threat / test | Closure evidence trước implementation/release |
|---|---|---|---|
| SEC-O01 | Before-only residual overshoot; chọn A limitation hay spike B1/B2, context design và permissions | ARC-D06/DEC-02/ADR-0002; TH-015/021; ADV-017/037 | Owner chọn policy; nếu B cần approved spike và post-predicate/context/gas/regression evidence trước P4 |
| SEC-O02 | Bounded-domain liveness và full-precision price/cast/amount limits | ARC-D02/DEC-06/ADR-0002; TH-011/016/025; ADV-016/017 | Chốt domain/caps và reachable-outage tradeoff; independent arithmetic/fuzz chứng minh trước P2/P4 |
| SEC-O03 | Feed/pair basis/maxAge/M/decimals/bounds/updater/mock authority chưa chọn | ARC-D03/P0-D04/DEC-03/ADR-0002/0005; TH-017..020/031; ADV-001..004/023 | Config/source/authority document + validity/LP independence tests; không pretend resolve economic backing |
| SEC-O04 | Exact-input full consumption chưa executed proof; approval caps/expiry/revoke/race policy | ARC-D04/DEC-05/ADR-0004; TH-001..004/008; ADV-009/010/013 | Owner policy + pinned Router payment/allowance tests trước P2/P5; test fail phải reopen design, không silently đổi FR |
| SEC-O05 | LP sLP/principal bounds, operator beneficiary, fees/net-credit/empty collect UX | ARC-D05/FR-007/009..011; TH-026..031; ADV-020..023 | Approved semantics và lifecycle/control tests trước P3/P5; oracle fail không gate exits |
| SEC-O06 | Fee tiers/direction, protocol component và recovery economics chưa proven | ARC-D07/P0-D05/DEC-04/ADR-0003; TH-022..024/048; ADV-018/019 | Policy Owner duyệt + actual fee tests + full-path sensitivity evidence trước P4; no convergence/profit claim |
| SEC-O07 | C/W, raw/projection schema, attribution/query/cursor coverage, reset recovery | ARC-D08/P0-D07/DEC-08; TH-032..039; ADV-024..030 | P0-07 thiết kế riêng và P6 replay/crash/reorg/SQL/API proofs; no DB asset authority |
| SEC-O08 | FE TTL/confirmation/cancel/unknown states, EIP-1193 + SDK versions và release trust | ARC-D09/FE-D02/03; TH-036/040/042..045; ADV-027/031..035 | P0-06 review và P5 actual provider/receipt tests; pin SDK/release workflow trước sử dụng |
| SEC-O09 | Toolchain/source graph/build/deployment code, initializer race, gate/evidence mismatch | ARC-D01/10/P0-D06/08/09/ADR-0005; TH-013/041/046/047; ADV-007/035/036 | Owner source/build/action choice; local compatibility evidence, separate P7 exact-action authorization; chưa Git/scaffold/deploy |

**Vị trí mâu thuẫn cần Owner disposition, không sửa baseline:** §6.13 đã ghi before-only/afterSwap, improving-discount/direction-independent fee, FR-004 partial-consumption, owner/operator copy, ba-vs-năm ADR và rejected-tx-vs-eth_call evidence. P0-04 bổ sung quantitative/attack/test evidence ở §7.7/7.9, không thay §1/§2/§3/§4/§6/§8 để tự giải quyết. §6.1/6.15 và §2.11 chứa checkpoint/next-task statements lịch sử P0-03/P0-02; trạng thái hiện tại theo §11.2/11.4, không rewrite history thành Owner approval.

**Handoff/stop:** Owner review P0-04 và SEC-O queue; next recommended task là **P0-05 — ADR design/decisions** sau Owner giao việc (các quyết định FE/data giữ đúng task P0-06/P0-07). P0-04 dừng ở tài liệu này, không tự mở spike/code/tests/scaffold/CI/Git/deploy hoặc giao việc cho reviewer khác; independent review chưa có thì ghi pending.

## 8. P0-05 — Architecture Decision Records (PENDING OWNER)

Tất cả ADR sẽ được viết **ngay trong §8** (không có file ADR rời):

| ADR | Decision area | State |
|---|---|---|
| ADR-0001 | Official v4 integration vs educational AMM lab | PROPOSED |
| ADR-0002 | PoolKey, oracle, price normalization, guard semantics | PENDING VALIDATION |
| ADR-0003 | Dynamic fee tiers/direction/incentives | PENDING VALIDATION |
| ADR-0004 | Universal Router / PositionManager / Permit2 approvals | PENDING VALIDATION |
| ADR-0005 | Anvil/Sepolia, feed adapter, CREATE2, dependencies, manifests | PENDING VALIDATION |

**Mẫu mỗi ADR:** Context · Options · Proposed Decision · Pros/Cons · Security Impact · Test Evidence Needed · Owner Approval · Date/Version. Không tuyên bố `ACCEPTED` nếu Owner chưa chấp thuận. Technical spike cần quyền thực thi riêng và có thể tạo code/test dùng để xác minh, không phải một tài liệu đặc tả riêng.

## 9. P0-07 — API / Database / Indexer Contract (PENDING DESIGN)

**Trạng thái:** `NOT SPECIFIED / NOT APPROVED`.

Đặc tả endpoint (URI, filters, request, response, error, pagination, staleness, source), JSON raw amounts decimal strings, schema/indexes, event mapping đúng nguồn, tx sender khác wallet trader, LP NFT owner/operator, duplicate event, canonical blocks and rollback, Anvil reset/replay và deep-reorg recovery. Các API chỉ là read model; DB không có quyền giao dịch. Không bịa USD metrics với MockUSDC.

**Exit:** schemas có fixture, provenance của từng trường, failure scenarios và Owner acceptance.

## 10. P0-08 — Test Strategy & Requirements Traceability (PENDING DESIGN)

**Trạng thái:** `NOT SPECIFIED / NOT APPROVED`.

Định nghĩa ma trận `FR-* → TH-* / FE-AC-* → TEST-* → Phase → Evidence` và test levels (Foundry unit/fuzz/invariant, Anvil integration, Playwright E2E, static analysis, replay/reorg). Các test chưa chạy phải ghi `TO_BUILD_IN_Pn` hoặc `NOT_RUN`, không ghi PASS.

**Exit:** tất cả yêu cầu có test mapping hoặc lý do hoãn được Owner duyệt.

## 11. Decision Register & Current Project Status

### 11.1 Quyết định đang chờ Owner

| ID | Nội dung | Trạng thái |
|---|---|---|
| DOC-01 | Dùng **duy nhất `LIQSENTRY_MASTER_SPEC.md`** làm đặc tả xuyên suốt | Owner yêu cầu; quy tắc quản lý tài liệu có hiệu lực |
| P0-D01 | Tên thương hiệu LiqSentry, tên miền/trademark | PROPOSED |
| P0-D02 | Phong cách FE, ngôn ngữ, tokens | PROPOSED |
| P0-D03 | Default slippage, deadline, quote expiry | PROPOSED |
| P0-D04 | Oracle mock/Chainlink, age/deviation, access policy | PENDING |
| P0-D05 | Dynamic fees; trước/sau swap; permission flags | PENDING |
| P0-D06 | Local `eth_call` vs Sepolia revert tx evidence | PENDING |
| P0-D07 | Confirmations, canonical chain, rollback window | PENDING |
| P0-D08 | Git init sớm/docs-only, remote CI G0B | PENDING |
| P0-D09 | Official dependency version pin / Permit2 path | PENDING |
| ARC-D01 | Source graph/compiler/EVM tại §6.1; liên kết P0-D09/ADR-0005 | PROPOSED / chưa build hoặc Owner duyệt |
| ARC-D02 | Canonical price/domain/math và app amount cap §6.5/6.8 | OPEN / ADR-0002 |
| ARC-D03 | Oracle address/age/deviation/decimals/bounds/updater §6.8 | OPEN / P0-D04 |
| ARC-D04 | Approval cap/expiry/revoke và exact-input consumption/settlement §6.5/6.6 | OPEN / ADR-0004; cần executable proof |
| ARC-D05 | LP bounds, net-credit increase, operator/beneficiary và close/collect §6.7 | OPEN / P3/P5 |
| ARC-D06 | Before-only vs afterSwap, permissions và optional event §6.8 | OPEN / ADR-0002 |
| ARC-D07 | Fee tiers/direction/incentives §6.8.4 | OPEN / P0-D05/ADR-0003 |
| ARC-D08 | C/W, canonical DB/cursor/attribution/metrics §6.9 | OPEN / P0-D07/P0-07 |
| ARC-D09 | UI defaults/TTL/confirmation/lifecycle copy §6.10 | OPEN / P0-06 |
| ARC-D10 | Gate/evidence alignment và permissions cho Git/spike/remote/on-chain | OPEN / không cấp quyền bởi P0-03 |
| SEC-O01..09 | P0-04 security proof/decision queue §7.11; liên kết các ARC/Owner/ADR IDs hiện có, không tạo policy đã duyệt | OPEN / PROPOSED; chờ Owner disposition và tests ở phase liên quan |

### 11.2 Checkpoint thực tế (cập nhật P0-04 ngày 13/11/2026)

Workspace/Git đã được Codex kiểm tra lại trực tiếp trong P0-04; các nhận định lịch sử về P0-01 giữ theo báo cáo do Owner chuyển, không tuyên bố đã đọc review Claude mới. P0-03/P0-04 là design candidates, không là Owner sign-off.

| Mốc | Trạng thái | Căn cứ |
|---|---|---|
| P0-01 | Hai agent **báo tự đánh giá PASS**, Owner sign-off chưa xác nhận | Codex & Claude Technical Reports 13/11/2026 |
| P0-02 | **DRAFT CONTENT INTEGRATED**, chưa Owner sign-off | PRD tích hợp tại §2 |
| P0-03 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức thiết kế | §6: source snapshots, six diagrams, component/flow boundaries và traceability; chưa executable proof |
| P0-04 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức thiết kế | §7: 48 threats, 37 scenarios, security model/limitations/assumptions và traceability; application tests NOT RUN |
| P0-05..P0-08 | NOT STARTED / DESIGN PENDING | Threat-model handoff không thay ADR/FE/API/full test strategy work packages |
| P0-09 / P0-10 | NOT EXECUTED | Chờ gate, quyền công việc |
| G0A | NOT APPROVED | Chưa có sign-off |
| G0B | NOT APPROVED | Chưa có skeleton/CI evidence |
| Git repository | **NO_REPOSITORY**, kiểm tra lại trực tiếp P0-04 | .git mount không có repository metadata hợp lệ; git status/branch/rev-parse/remote exit 128; HEAD/branch/remotes N/A; không git init |
| On-chain deployments / application tests | NONE VERIFIED | Không có application receipts/build/CI logs; P0-04 chỉ public source reads, phân tích và document checks |
| Phase 0 | IN PROGRESS | P0-01 audit, P0-02 DRAFT, P0-03/P0-04 design candidates; G0A/G0B chưa duyệt |
| Phase 1 | NOT STARTED | Chưa có AMM lab implementation/tests |
| Phase 2 | NOT STARTED | Chưa có v4 backbone/deployment/receipt |
| Phase 3 | NOT STARTED | Chưa có LP implementation/tests |
| Phase 4 | NOT STARTED | Chưa có custom hook/oracle implementation/tests |
| Phase 5 | NOT STARTED | Chưa có frontend implementation/E2E |
| Phase 6 | NOT STARTED | Chưa có indexer/API/Lab implementation |
| Phase 7 | NOT STARTED | Chưa hardening/CI/Sepolia execution |

### 11.3 P0-03 workspace/evidence record

- Input Master Spec: **2.1-DRAFT, 1.416 dòng**, SHA-256 `9d174e7e580f3a80b93d4348bbfbb88476cc9d8d79f48183861d330bace63443`; đã đọc toàn bộ trước sửa.
- Output: **2.2-DRAFT**; chỉ §0/header metadata, §6 và §11 được cập nhật. §2 Product Requirements được giữ nguyên; không sửa history/approved decisions hoặc tạo đặc tả khác.
- Git: exit 128 với `fatal: not a git repository (or any of the parent directories): .git`; không gọi workspace là clean/dirty khi không có repository hợp lệ.
- Sources: public documentation và exact upstream commits §6.1; không có local dependency installation, build, RPC transaction hoặc deployed-code verification.
- Application tests/CI/gas benchmarks: **NOT RUN**; document checks và checksum sau sửa được báo trong task report, không giả thành test ứng dụng.
- Files modified: **LIQSENTRY_MASTER_SPEC.md only**; không backup/scaffold/new specification. Remote reads có; remote writes/sign/broadcast/deploy không có.
- Owner disposition/independent review: **PENDING**. Task tiếp theo chưa được tự thực hiện; chờ Owner review/giao quyền rõ.

### 11.4 P0-04 workspace/evidence record

- Input đã đọc toàn bộ: **2.2-DRAFT, 2.095 dòng**, SHA-256 `000030b9ec4db07b7e7cf43ef0a9a2933a22608b177976a1c84b94e4140cbdd1`; actual workspace khớp checkpoint được cung cấp. Một file specification, chưa app source/dependencies; hidden directories mount chỉ đọc không là implementation/Git history.
- Output: **2.3-DRAFT**; thay §7 P0-04 placeholder; chỉ thêm/chỉnh header, §0 và §11 metadata tương ứng. Các sections §1..§6/§8..§10/§12 được bảo toàn byte-for-byte bằng pre/post section SHA-256; P0-02/P0-03 và ADR history không sửa.
- Design artifacts ngay trong §7: A01..A11, T01..T12, B01..B10, M01..M12; TH-001..048; ADV-001..037 (ADV-037 conditional future spike); CE-01..03; LIM-01..09; SEC-O01..09. Evidence labels không là application verification; tests đều **NOT RUN / TO_BUILD_IN_Pn**.
- Read-only workspace/Git commands thực thi: pwd, ls/rg/sed, wc/sha256sum; git status/branch/rev-parse/remote đều exit 128 (NO_REPOSITORY). Không gọi clean/dirty/HEAD giả, không init Git. Public GitHub/source/docs reads có, không remote writes.
- Actual P0-04 checks: Python stdlib tính Decimal cho CE-01/02, SHA/ID/traceability/preservation checks và markdown-it parser có sẵn để kiểm cấu trúc; không cài dependencies, compiler, Foundry/Anvil process, application unit/integration/fuzz/E2E, build, gas benchmark hoặc CI. §7 không có unmatched fence/table-width/inline-backtick issue. Một formatting warning **có sẵn** ngoài scope: §3.D SwapModeSwitch chứa pipe chưa escape trong inline code. Section SHA-256 chứng minh đoạn này không bị P0-04 thay đổi; ghi nhận để P0-06 sửa, không tự sửa PRD/FE. Kết quả/cuối cùng line count và SHA-256 toàn file báo trong task report; không ghi self-referential final checksum vào chính file.
- Files modified: **LIQSENTRY_MASTER_SPEC.md only**. Không tạo specification/backup/scaffold/dependency hoặc evidence bundle trong workspace. Temporary validation metadata ngoài workspace chỉ chứa checksums/check logic, không là đặc tả song song.
- Remote/on-chain actions: public source reads only; không gọi chain RPC, không deploy/ký/gửi transaction/public attack, không commit/push/PR/merge, không thay cấu hình máy hoặc động chạm dự án khác.
- Owner/independent review **PENDING**; P0-04 **PASS_CANDIDATE** ở mức thiết kế, Phase 0 IN PROGRESS, G0A/G0B NOT APPROVED. SEC-O queue unresolved; next recommended **P0-05** chỉ sau Owner review/giao task, không tự thực hiện.

## 12. P0-01 Audit Context & References

Ngày 13/11/2026, Codex và Claude đọc file All-in-One v2.0 (1.167 dòng) và đánh giá độc lập P0-01. Các finding quan trọng: sai số và đảo chiều giá do decimals/order, Permit2 two-layer approvals, giới hạn kiểm tra giá trước swap, mock oracle staleness, fee incentives, LP slippage, Router command semantics, fee accounting & event attribution, reorg consistency, FE transaction replacement/wrapped errors, drift giữa phase gates/ADR paths. Đây là **review inputs**, không thay thế xác minh trên source/version và test thật.

**Tài liệu nguồn đối chiếu kỹ thuật trước khi implement:**

- [Uniswap v4 hooks](https://developers.uniswap.org/docs/protocols/v4/concepts/hooks)
- [Uniswap v4 dynamic fees](https://developers.uniswap.org/docs/protocols/v4/concepts/dynamic-fees)
- [Uniswap v4 swap guides](https://developers.uniswap.org/docs/protocols/v4/guides/swapping/swapping)
- [Uniswap v4 position manager](https://developers.uniswap.org/docs/protocols/v4/guides/position-manager)
- [Uniswap Permit2](https://docs.uniswap.org/contracts/permit2/overview)
- [Chainlink Data Feed API](https://docs.chain.link/data-feeds/api-reference)

**Trạng thái kết luận:** Đây là **một tài liệu Master duy nhất**, đã có P0-02 PRD trong nội dung; còn cần bổ sung thiết kế các bước tiếp theo **trực tiếp vào cùng file**, không tạo thêm đặc tả. Không có quyền tự code/deploy chỉ vì Master Spec được cập nhật.
