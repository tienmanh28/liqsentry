# LIQSENTRY — MASTER SPECIFICATION

**Tài liệu nguồn duy nhất (Single Source of Truth)** · **Phiên bản nội dung: 2.50-DRAFT** · **Ngày cập nhật: 17/12/2026**\
**Tên file cố định:** `LIQSENTRY_MASTER_SPEC.md`  
**Project workspace đã kiểm tra:** `/home/tienm/blockchain/liqsentry`  
**Trạng thái:** **P7 (checkpoint P7-FINAL, 17/12/2026; merge PR #34 `5481bc1`): P0 đến P7 đã dựng, kiểm thử và triển khai lên Sepolia testnet; chưa triển khai mainnet, chưa dùng tiền thật; điều kiện (a) và (e) của §11.30 vẫn MỞ (xem PROJECT STATUS).** Phiên bản 2.50 giữ hậu tố DRAFT vì điều kiện (a) và (e) của §11.30 vẫn mở. Trước đó: **P6 PASS (Owner, 02/12/2026; Anvil local; merge PR #7 `f32b38f`; §11.35, v2.47)** — review độc lập đều cùng họ mô hình nên điều kiện (a) của §11.30 chưa thỏa; FB-5: quyết định Owner 02/12/2026 về slippage, rủi ro HIGH ở web, A-02/R2-L3, I-02, FB4-N2/FB4-D1 và giới hạn đã biết (§11.35); A-07 CHẤP NHẬN (Owner chốt 03/12/2026, giả định kẻ tấn công là LP giữ 100% thanh khoản; `docs/deploy/RUNBOOK-R2-L3.md:102-104`; §11.1, v2.48); **P4 TradeGuard PASS (Owner, 18/11/2026; Anvil local)** kèm 4 điều kiện trước P7 (§11.30); ADR-0002/0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 vẫn PROPOSED (§11.30, v2.37); bốn quyết định Owner 18/11 cho câu hỏi Prompt G ghi ở §11.30 (v2.38); P5 IN PROGRESS — gate UX phần 1 (§3.M, v2.39); deadline swap mặc định 300 s (5 phút) do Owner quyết 18/11/2026 (v2.40); Owner PASS “P5 UX Phần 1+2” 18/11/2026 — chỉ lớp hiển thị trên Anvil local, kèm 7 việc tồn đọng (§11.31, v2.41); Owner chọn phương án A cho P5 Phase 2 (TradeGuard trong UI) 19/11/2026 — SDK thêm allowlist pool có hook TÙY CHỌN, cộng thêm, tương thích ngược; thêm điều kiện (e) trước P7 (§11.32, v2.42); **Owner PASS P5 (giao diện UX: Swap, Thanh khoản, Rủi ro & Hoạt động, hai chế độ Dễ hiểu/Chuyên sâu, VI/EN, TradeGuard UI) 19/11/2026 — chỉ Anvil local, kèm backlog và việc trước P7 (§11.34, v2.44)**. Phase 3 hosted CI PASS on PR #2 (ac0a2cd; OPEN, not merged, not Owner-accepted, no independent review). WP-1 SDK + WP-2 read model/quoter/risk flags PASS_CANDIDATE locally (§11.26, §11.27): clean checkout of df93888 PASS (208/0/0 ×2, P2-03, P3-02, SDK 47 unit + 2 Anvil); Hosted CI cho WP-1..WP-3: `verify.sh` gồm WP-1..WP-3 nên mọi lần chạy `ci.yml` đều phủ; số liệu từng lần ở tab Actions (v2.48; ghi "NOT_RUN" trước đây đã lỗi thời).

> **QUY TẮC QUẢN LÝ TÀI LIỆU:** LiqSentry chỉ duy trì **một file đặc tả này**. Mỗi nhiệm vụ thiết kế P0-02, P0-03… cập nhật **đúng phần tương ứng trong file** (theo diff, version/changelog). **Không tạo thêm** `PRODUCT_REQUIREMENTS.md`, `ARCHITECTURE.md`, `THREAT_MODEL.md`, các file ADR riêng, v.v. Tài liệu cũ All-in-One v2.0 và bản PRD riêng được thay thế bằng nội dung hợp nhất này, không cần giữ trong thư mục dự án sau khi đã kiểm tra bản mới. Mã nguồn, CI YAML, `README.md`, `.env.example`, test và bằng chứng chạy tự động là **artifact kỹ thuật**, không phải bản đặc tả song song.

## PROJECT STATUS & AI HANDOFF

**Checkpoint P7-FINAL — 17/12/2026 / 2.50-DRAFT** (Claude soạn theo chỉ thị Owner; tự review, không phải review độc lập; trạng thái cao nhất đề xuất: PASS_CANDIDATE, chưa Owner sign-off). `main` = `5481bc1` (merge PR #34).
- P0 đến P7 đã dựng, kiểm thử, và triển khai lên Sepolia testnet.
- Chưa triển khai mainnet, chưa dùng tiền thật.
- Phiên rà soát 17/12/2026 (giờ Việt Nam; 16/12/2026 theo UTC, ngày ghi ở CHANGELOG và §11.34) là self-review cùng họ model với tác giả: 0 Critical, 0 High, 5 Low, 12 Info. Năm mục Low đã xử lý ở PR #34.
- Điều kiện (a) và (e) của §11.30 vẫn MỞ: chưa có review độc lập khác họ model, chưa có audit chuyên nghiệp. Vì vậy repo vẫn ghi "Not audited.".
- Backlog còn mở: AUD-10, 11, 12, 14, 15, 16, CI-01, CI-02 (§11.34 mục 4–11).

**Checkpoint P7-F6 — 16/12/2026 / 2.49-DRAFT** (Claude soạn theo chỉ thị Owner; tự review, không phải review độc lập; trạng thái cao nhất đề xuất: PASS_CANDIDATE, chưa Owner sign-off). `main` = `45f4772` (merge PR #32). **§11.1:** 33 dòng, 27 đã quyết, 6 còn mở toàn bộ hay một phần. Ba dòng ở tầng CẦN CHO MAINNET (ARC-D04, ARC-D05, ARC-D07), vì testnet chỉ có token mock và chưa có thanh khoản hay oracle thật: chính sách approval, chính sách LP và kinh tế fee chỉ quyết được khi có tiền thật. Ba dòng ở tầng MỞ DO CHỌN (SEC-O01..09, FE-D01..09, A08-01..05): dự án không tự đóng mục bảo mật hay review dependency bằng self-review (cùng lý do giữ §11.30 (a)), và Owner hoãn walkthrough Lab (A08-05). **Kiểm tra P7-F6 G4.1** (local tại nhánh `docs/p7-final`, chỉ khác `45f4772` ở README, README.vi và docs/RUNNING.md): web typecheck PASS, web unit 359/359, Playwright 148/148; SDK typecheck PASS, SDK unit 140/140; indexer typecheck PASS, indexer unit 316/316; bốn doc guard 18/18; hygiene PASS. Indexer PostgreSQL và Anvil KHÔNG chạy local (máy không có Docker); trên CI `main` `45f4772` (run 49804527373, 49804527330): PostgreSQL 221/221, ABI 3/3, Anvil 127/127, Security Lab 11/11. Foundry không chạy local (rủi ro hết RAM); trên CI: 405 passed, 0 failed, hai lần (mặc định và `--fuzz-runs 1024`) ở run 49799498359 (PR #32) và 49804527159 (push `main` `45f4772`). Bước còn lại là một lần review toàn bộ trong một phiên mới; review đó VẪN là self-review (cùng họ mô hình với tác giả), nên §11.30 (a) và (e) giữ nguyên, mở; việc ghi dự án sang trạng thái kết thúc chờ sau lần review đó, và khi ghi sẽ ghi kèm việc §11.30 (a) và (e) vẫn mở.

**Checkpoint P4 PASS — 18/11/2026 / 2.36-DRAFT** (Owner qua chat: P4 = PASS trên Anvil local kèm 4 điều kiện trước P7 ở §11.30; ADR-0002 §8.2 và ADR-0003 Option B ACCEPTED — v2.37: chỉ phạm vi P4/Anvil, phần P7 vẫn PROPOSED; P5 NOT STARTED, bước kế = gate UX P5). Trước đó: **Checkpoint P4 start — 16/11/2026 / 2.28-DRAFT (Claude; Owner prompt 16/11 = Option A': Phase 4 TradeGuard trước, WP-4 draft giữ trong `git stash` "wp4-draft-2026-11-16" (chưa merge, chưa verify); branch `feat/p4-tradeguard` từ fbf7980; trạng thái thật theo audit 16/11 ở §11.2. Trước đó: Checkpoint WP-3 — 15/11/2026 / 2.27-DRAFT (Claude; WP-3 §11.28 = React web MVP on local Anvil, commits d33b2e2/b2f5bb4/56a4852 + spec commit on `feat/wp3-react-webapp`, local only, hosted CI NOT_RUN, Codex review NOT_STARTED; WP-2 §11.27, WP-1 §11.26, P3-04 §11.25, Phase 3 §11.20–§11.24)** Remote `origin` = PRIVATE github.com/tienmanh28/liqsentry; P2-05 PR#1 MERGED/main=cc788250, CI43532361749 SUCCESS. P3-00 (9926f8d), P3-01 (604e1a8), P3-01R (459bc44), P3-02 (6482dcd) và P3-03 local commits chưa push (push/PR chờ Owner phê duyệt riêng); hosted CI cho P3 NOT_RUN. Codex independent review của P3-01/P3-01R: NOT_STARTED (P3-01R là Claude self-verification, không phải independent review). Một lệnh tái lập: `script/ci/bootstrap.sh && script/ci/verify.sh` (Linux x86_64, Foundry 1.7.1; runner tự chọn port loopback trống). Trước `forge test` phải chạy `FOUNDRY_PROFILE=permit2 forge build` (cần `.tools/solc-0.8.17` sha256-verified, §11.15). Đọc mục này trước; sau đó kiểm repository và các section liên quan.
Đây là shared project knowledge base cho Codex/Claude, không bộ nhớ chat và không thay Owner approval.

### Project identity

- **Project:** LiqSentry — DEX tích hợp Uniswap v4, lớp kiểm tra giao dịch TradeGuard và quản lý concentrated liquidity.
- **Mission:** demo có thể tái lập, giao dịch test thật ở phase được giao, giải thích được math/security/integration bằng evidence.
- **Users:** trader, liquidity provider, reviewer/Owner; personas và measurable requirements tại §2.
- **Objective:** hoàn thành tám phase bằng code/tests/review/Owner disposition; tài liệu alone không hoàn thành sản phẩm.
- **v1:** một product hooked pool WETH18/MockUSDC6; single-hop exact-in/out; LP NFT; guard; FE; indexer; local Lab.
- **Networks:** isolated Anvil trước; Sepolia cuối sau exact-action approval. Không mainnet/real funds/custodial signer.
- **Out-of-scope:** arbitrary listing/multi-hop/cross-chain, custom production AMM/router, DAO/yield farm và trading bot.
- **AMM x*y=k:** laboratory độc lập ở P1 để học/kiểm chứng; không engine hoặc quote fallback của Uniswap v4.
- **Priorities:** exact accounting, minimal authority, reproducibility, truthful provenance/unknown states, small reviewable changes.

### Architecture snapshot — Lab và limited official v4 foundation proof

| Layer | Design snapshot | Evidence boundary |
|---|---|---|
| Official contracts | Pinned PoolManager/Permit2/UniversalRouter + PositionManager/PositionDescriptor | P3-00 new official LP NFTs/mint/increase/decrease/collect/transfer/burn PASS in Foundry EVM; P2-03 seeded positions remain separate/locked; §11.20 |
| Custom contracts | LiqSentryHook + oracle adapter + deviation-adaptive LP fee, WETH/MockUSDC fixture | Chưa source/artifacts/deployment; A/B/domain/feed/fee policy vẫn OPEN |
| Frontend | React/TS/Vite, viem, wallet, swap/LP, original-chain transaction jobs | Dependency candidates §3.L.1; chưa app/typecheck/browser/E2E *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04. Câu "chưa app/typecheck/browser/E2E" là ảnh chụp trước WP-3: app, typecheck và E2E đã có từ §11.28 và §11.34.)* |
| Backend | Node/TS/PostgreSQL, canonical indexer, read-only API, generation rebuild/reorg | Logical schema/routes §9; chưa DB/service/indexing runtime |
| Learning Lab | Math + mock custody/swap/internal LP shares/add/remove + independent stateful model | P1-04 local unit/fuzz/invariants PASS, Low return-data fix; test-only; §11.12 |

### Progress and implementation truth

| Task | Current evidence-backed status | Locate |
|---|---|---|
| P0-01 Initial Audit | Hai báo cáo AI do Owner chuyển; Owner sign-off chưa xác nhận | §12/§11.2 |
| P0-02 Product Requirements | DRAFT integrated; FR-001..022/NFR, chưa Owner-approved | §2 |
| P0-03 Architecture | PASS_CANDIDATE design, chưa implementation proof | §6 |
| P0-04 Threat Model | PASS_CANDIDATE design; 48 threats/37 adversarial scenarios, NOT RUN | §7 |
| P0-05 ADR | Năm ADR PROPOSED, Owner disposition OPEN | §8 |
| P0-06 Frontend Engineering | PASS_CANDIDATE design; 44 planned scenarios, NOT RUN | §3.L |
| P0-07 Backend/Indexer | PASS_CANDIDATE design; 32 planned scenarios, NOT RUN | §9 |
| P0-08 Readiness | Shared handoff/readiness/kickoff design candidate; Owner review pending | §10 |
| P0-09 Foundation | PASS_CANDIDATE Lab foundation/smoke; Owner review pending | §11.8 |
| P1-01 Math baseline | PASS_CANDIDATE pure math; preserved with smoke | §11.9 |
| P1-02 Swap package | PASS_CANDIDATE stateful Lab swap/accounting;44 tests preserved | §11.10 |
| P1-03 Liquidity package | PASS_CANDIDATE LP shares/add/remove;71 tests preserved | §11.11 |
| P1-04 Lab review | PASS_CANDIDATE;80 tests preserved incl3 stateful fixtures | §11.12 |
| P2-00 Foundation | PASS_CANDIDATE official v4 initialize/state/ordering;12 tests preserved | §11.13 |
| P2-01 Liquidity/settlement | PASS_CANDIDATE official v4 liquidity, exact-input, settlement negatives;22 tests preserved | §11.14 |
| P2-02 Router/Permit2 | PASS_CANDIDATE official UniversalRouter+Permit2 exact-in/out;32 tests preserved | §11.15 |
| P2-03 Anvil receipts | PASS_CANDIDATE local Anvil broadcast + receipts, guarded seeder;3 tests preserved | §11.16 |
| P2-04 CI readiness | LOCAL_READINESS_PASS_CANDIDATE; hosted CI NOT_RUN | §11.17 |
| P2-05 Stage A | Preflight READY_FOR_OWNER_APPROVAL (approved by Owner) | §11.18 |
| P2-05 Stage B | PRIVATE publication/first hosted CI PASS | §11.19 |
| P2-05 Stages C/D | PR#1 merged cc788250; main synchronized; post-merge CI43532361749 SUCCESS | §11.20 baseline record |
| P3-00 | Official PosM/LP NFT lifecycle PASS_CANDIDATE;26 new+149 preserved=175 local tests PASS | §11.20 |
| P3-01 | Adversarial multi-actor/operator/permit/receiver/malformed-batch tests + stateful LP NFT invariant handler + cross-tick/boundary stress PASS_CANDIDATE;22 new+175 preserved=197 local tests PASS | §11.21 |
| P3-01R | R1 coverage gates, R3 two-pool ledgers + pool-local solvency, R4 independent single-step fee oracle (stateful + deterministic), S1 subscriber adversarial tests, P301-T2 helper fix;11 new+197 preserved=208 local tests PASS | §11.22 |
| P3-02 | Official PosM/Descriptor/Permit2/Router deployed on a fresh local Anvil; mint→increase→swaps→collect→transfer→decrease→burn with mined receipts, events, historical state, independent ledger/fee oracle; 9 mined-reverted negatives with rollback + 2 precheck blocks; runner in verify.sh | §11.23 |
| P3-03 | Phase 3 release readiness: changeset review, CI coverage (P3-02 runs inside verify.sh), clean checkout + byte-identical artifacts, README, unambiguous receipt counters, PR plan | §11.24 |
| P3-04 | PR #2 (phase3/lp-nft-lifecycle @ ac0a2cd → main) hosted CI PASS: push run 43695153050 + PR run 43695183365 | §11.25 |
| WP-1 | packages/sdk: TypeScript/viem transaction SDK (swap/LP builders, Permit2/NFT approval planning, recipient policy, simulation, typed errors), unit + Anvil integration, wired into bootstrap/verify/ci.yml | §11.26 |
| WP-2 Current package | SDK read model (pool/position, exact price ratios, range status), ERC-721 event index + owner discovery, official V4Quoter quotes → WP-1 builders → simulation, evidence-labelled risk flags; Anvil E2E both currency orders; clean checkout PASS | §11.27 |

- **DESIGNED:** requirements, architecture, threats, ADR recommendations, FE/BE contracts và planned tests.
- **IMPLEMENTED:** P1 Lab; P3-02 local Anvil LP lifecycle runner (script/local/p302_*); official v4/Router/Permit2 tests + P2-03 local Anvil flow; P3-00 new official PositionManager LP NFTs with full local lifecycle and official descriptor; P3-01 test-only adversarial suites + stateful handler over the same official stack (no src change). No custom hook/oracle/dynamic fee/frontend LP/public app.
- **TESTED:** P3-03 clean checkout (fresh clone + fresh HOME) bootstrap/verify PASS; P3-02 Anvil = 74 mined receipts (24 setup + 41 runner MINED_SUCCESS + 9 expected MINED_REVERTED) + 1 in-run PRECHECK_BLOCKED + wrong-chain precheck; + P2-03 Anvil; P3-01R bootstrap.sh/verify.sh PASS:208/0/0 default+fuzz1024, all197 prior tests preserved; 3 P1 + 2 P3 invariant fixtures128×32 PASS/0 reverts; separate P3-01R campaigns128×32 and256×64 both WETH orders PASS with R1 gates armed; 15/15 non-equivalent mutants killed; existing P2-03 Anvil52 success+6 expected reverts PASS. No hosted P3 run.
- **OWNER_APPROVED:** explicit P2-00 limited official dependency/build/initialize/test/local commit P2-01 local liquidity/settlement and P2-02 local UniversalRouter/Permit2 integration P2-03 local Anvil broadcast/receipts (Lab policy A), P2-04 reproducibility/CI readiness, P2-05 PR#1 merge and P3-00 Foundry LP NFT/source-test/local commit AUTHORIZED; chưa full Phase2/Phase1 Owner acceptance/G0A/G0B/five production ADR acceptance.
- **DEPLOYED:** official stack incl. PosM/descriptor on DISPOSABLE local Anvil nodes only (P2-03, P3-02 runners, recreated per run). No public/Sepolia/mainnet deployment, DB/API runtime.
- Transaction state machine đã thiết kế không đồng nghĩa orchestration đã viết; scenario count không test PASS count.
- Python arithmetic không Foundry unit/fuzz/integration hoặc chain receipt; source read không bytecode/runtime verification.

### Roadmap — P1/P2 acceptance OPEN; P3 limited integration Lab

| Phase | Deliverable | Gate before execution |
|---|---|---|
| P1 | AMM Fundamentals Lab final engineering PASS_CANDIDATE | P1-04 evidence §11.12; Owner walkthrough/sign-off pending; no auto Phase2 |
| P2 | P2-00..P2-03 PASS_CANDIDATE: initialization, liquidity/settlement, official Router+Permit2 exact-in/out, local Anvil receipts | Task-scoped authorizations only; full Phase2 acceptance = Owner decision |
| P3 | P3-00 lifecycle + P3-01/P3-01R hardening (Foundry) + P3-02 local Anvil LP receipts PASS_CANDIDATE | Scoped tasks only; Owner review, Codex review of P3-01, full Phase3 acceptance and P3-02 assignment pending |
| P4 | TradeGuard/oracle/fee — **PASS (Owner 18/11/2026, Anvil local; §11.30)** | P3 + policy decisions và hook proof; 4 điều kiện còn mở phải xong trước P7 (§11.30) |
| P5 | Frontend implementation — **PASS (Owner, 19/11/2026; Anvil local; §11.34, v2.44)**; trước đó PASS_CANDIDATE (§11.33, v2.43) và IN PROGRESS — Owner PASS “P5 UX Phần 1+2” 18/11/2026 (chỉ lớp hiển thị, Anvil local; 7 việc tồn đọng ở §11.31, v2.41); gate UX phần 1 (v2.39; §3.M, FE-AC-16..19; trước đó NOT STARTED 18/11/2026) | P4 + approved FE policy/real local receipts |
| P6 | Indexer/analytics/Security Lab — **PASS (Owner, 02/12/2026; Anvil local; merge PR #7, `f32b38f`; §11.35, v2.47)**; trước đó PASS_CANDIDATE (§9.12, §10.7) | P5 + canonical/replay/API/Lab evidence; review độc lập đều cùng họ mô hình nên điều kiện (a) của §11.30 chưa thỏa |
| P7 | Hardening + approved Sepolia evidence | Prior phase/review gates + exact public actions/gas approval + 4 điều kiện của P4 (§11.30) |

### Decisions and security

- ADR-0001..0005: **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**; mỗi ADR có mục "Thực tế đã dựng (P7-F5E, 16/12/2026)" ghi chỗ lệch (§8.1.1, §8.2.6, §8.3.6, §8.4.4, §8.5.4); hạn Permit2 600 s (ADR-0004): Owner giữ, CHẤP NHẬN CÓ LÝ DO (P7-F5F G1, 16/12/2026; §8.4.4 dòng 1). AI không tự ACCEPT/REJECT; registry §11.1 và §8.9 giữ authority. *(Trước đó: "All ADR-0001..0005 **PROPOSED**".)*
- Owner queue trước Lab/environment: A08-01..05 §10.3; technical recommendations không tự là approval.
- Later-phase decisions giữ OPEN: guard A/B, bounded-domain liveness, oracle authority/age, fees, settlement/Permit2, LP, C/W, Sepolia.
- **G0A NOT APPROVED**; G0A_DESIGN_PASS_CANDIDATE. P0-09_AUTHORIZED → G0B_EVIDENCE_IN_PROGRESS → lab-only G0B_PASS_CANDIDATE. **G0B: ĐÃ ĐÓNG, bị thay thế (Owner 16/12/2026, P7-F5E)**: G0B là cổng của giai đoạn lập kế hoạch (skeleton + smoke CI + Owner duyệt trước Phase 1, checklist "G0B — Foundation Scaffold"); sau đó P4 PASS 18/11/2026, P5 PASS 19/11/2026, P6 PASS 02/12/2026 và deploy Sepolia 03/12/2026 đã diễn ra, nên không còn cổng G0B nào để duyệt riêng. Không có lần Owner ghi `G0B=PASS`. *(Trước đó: `G0B_OWNER_APPROVED=false`, review pending; xem §11.1 P0-D08.)*
- beforeSwap-only không post-price guarantee; bounded math có swap liveness risk; afterSwap chưa selected.
- MockUSDC không USD-backed; fresh oracle không đảm bảo economic truth; không USD/APR/PnL giả.
- Direct LP exit không phụ thuộc oracle preview; runtime auth/token/bounds/RPC vẫn cần hợp lệ.
- Hash/Quoter/indexer row không trade success; original-chain receipt/effect/canonicality xử lý riêng.
- Two allowance layers tách cap/expiry/spender; no automatic signing/resubmission, no backend keys.
- Critical proof gaps: P2 Router and P3-00/P3-01 PosM principal/net-credit/fees/auth/permits/receivers/stateful/cross-tick exercised locally; production policies still OPEN. Remaining: fee-on-transfer/rebasing tokens, native-ETH pools, hook callbacks, exact MULTI-step fee oracle (single-step is now independent, §11.22), reorg/replay.
- No audited/production-ready/MEV-proof/security-profit guarantee; limitations §7.2 vẫn bắt buộc.

### Engineering evidence and Git checkpoint

- Latest verified **baseline trước P3-00:** `cc7882504295ab99f1ab9c3bc6b9e523203502c2` (P2-05 Stage D merge commit; PR#1 head248950d preserved, post-merge CI43532361749 SUCCESS).
- Verified P3-00 entry branch main/HEAD cc788250=CURRENT remote main, working tree CLEAN; origin=https://github.com/tienmanh28/liqsentry.git, PRIVATE, active account tienmanh28.
- This work branch `feat/wp2-position-read-model` (LOCAL ONLY, parent a0e37e9ae29019819b48ae2c8e287c57fd550bae = WP-1 head on `feat/wp1-viem-transaction-sdk`); HEAD/working tree mutable, kiểm lại bằng Git khi nhận việc; không tự push/PR/merge.
- Không nhúng current-file checksum hoặc hash commit đang tạo; exact completed commit/checksum ở final report/Git history.
- Prior actual math: P0-05 reported20.103 assertions, P0-06 reported6.028; records §11.5/6, không tái gọi chúng runtime tests.
- P0-07 actual checks: Markdown/preservation/scenario/type-range/Git; record §11.7; failed edit/cleanup recovery đã công khai.
- P2-05 baseline hosted CI43532361749 PASS on cc788250; P3-00 local bootstrap/verify PASS175/0/0; P3-01 local bootstrap/verify PASS197/0/0; P3-01R PASS208/0/0; P3-02 verify (208/0/0 + Anvil P3-02) PASS; hosted P3 NOT_RUN until separately authorized push/actual run.
- Next recommendation: Codex independent review (PR #2, WP-1, WP-2); Owner decisions (Phase 3 merge, push of SDK branches for hosted CI — check runner memory first, §11.27); then WP-3 minimal local web UI on top of the SDK.
- P3-00/P2 staged authorizations không approve G0A/G0B/production ADR/Phase1/full Phase2/Phase3/license; independent review/price-impact API remain OPEN.

### Codex/Claude receive → execute → handoff

1. Đọc handoff này, xác minh cwd/branch/HEAD/status/remotes/checksum; dirty hoặc checkpoint mismatch phải xác định nguồn trước sửa.
2. Đọc latest Master các section liên quan, actual component code và test/CI evidence; không cần private chat của AI kia.
3. Xác định task ID/files/permissions/Owner-approved decisions và OPEN blockers; nói rõ scope trước edits.
4. Chỉ implement task được giao, kiểm test phù hợp; không tự approve gate/scope hoặc push/merge/deploy.
5. Không đồng thời sửa cùng worktree/Master trên cùng branch. Branch/worktree song song chỉ khi Owner cho phép.
6. Nếu có reviewer, chuyển exact base/head/diff/evidence/findings; không tự giao Claude hoặc tuyên bố independent review chưa có.
7. Kết thúc: inspect diff, phân biệt PASS/FAIL/BLOCKED/NOT RUN, update technical sections và handoff này khi facts đổi.
8. Local commit chỉ khi được cấp; báo exact commit/files/tests/blockers/unfinished work, rồi dừng task kế tiếp.
9. Bằng chứng ưu tiên: actual repo/source/receipts/test outputs/CI runs và Owner decision, không narrative AI mạnh hơn repository.
10. Không cleanup/delete/reset để tiện; dùng narrow edits + preservation checks, không mất lịch sử/nội dung cũ.

### Navigation — read references, không duplicate chapters

| Topic | Master section | Purpose |
|---|---|---|
| Product requirements | §2 | FR/NFR/personas/scope |
| Architecture | §6 | Components/calls/trust boundaries |
| Frontend UX/engineering | §3/§3.L | Screens/wallet/approval/transaction/LP/tests |
| Threat model | §7 | TH/ADV/limitations/evidence |
| ADR | §8 | Source graph/math/policy/proof dependencies |
| Backend/indexer | §9 | Events/DB/canonical recovery/read-only API |
| Readiness/testing/kickoff | §10 | Gates/decision queue/reference map/first task |
| Roadmap/work package | §1/§4 | Phase order and acceptance |
| Open decisions/current evidence | §11 | Owner authority/checkpoints |
| Initial audit context | §12 | Historical inputs, not fresh runtime proof |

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
- `AGENTS.md`/`CLAUDE.md` ở gốc repo là file con trỏ mỏng cho AI, không phải đặc tả song song: chỉ chứa quy tắc, lệnh và điều cấm, trỏ về Master Spec; không chứa trạng thái. Trạng thái nằm ở `~/liqsentry-clean-checks/HANDOFF.md`. Mâu thuẫn thì Master Spec thắng. (Owner, 17/11/2026)

### 0.3 Bảng mục lục tài liệu hiện tại

| Chương | Nội dung | Tình trạng |
|---|---|---|
| **§1** | Tầm nhìn, phạm vi, kiến trúc baseline và 8 phase | Baseline DRAFT từ Blueprint v1.0 |
| **§2** | Product Requirements P0-02: personas, FR-001..022, NFR, journeys, acceptance | **Đã hợp nhất — DRAFT, chờ Owner duyệt** |
| **§3** | Frontend & UX; P0-06 engineering/transaction handoff tại §3.L; chế độ hiển thị Dễ hiểu/Chuyên sâu §3.M (v2.39); FE-AC-01..19 | **PASS_CANDIDATE design / Owner review pending; 44 scenarios NOT RUN; chưa code UI** |
| **§4** | Phase 0 Work Package: P0-01..P0-10, G0A/G0B | DRAFT; các đường dẫn tài liệu gốc chỉ là tên lịch sử |
| **§5** | Team workflow, engineering guardrails | Đề xuất làm quy tắc vận hành |
| **§6** | P0-03 — System Architecture and Trust Boundaries | **PASS_CANDIDATE ở mức thiết kế — chờ Owner review; decisions còn OPEN** |
| **§7** | P0-04 — Threat Model, Known Limitations, Adversarial Test Plan | **PASS_CANDIDATE ở mức thiết kế — chờ Owner review; chưa executable tests** |
| **§8** | P0-05 — ADR 0001..0005 và implementation readiness | **PASS_CANDIDATE thiết kế; cả năm ADR PROPOSED, Owner decisions OPEN; chưa build/runtime proof** |
| **§9** | P0-07 — Backend, canonical indexer, PostgreSQL, read-only API | PASS_CANDIDATE design / Owner review pending; 32 scenarios NOT RUN |
| **§10** | P0-08 — Final readiness, shared AI handoff, traceability pointers và Lab kickoff | PASS_CANDIDATE design; gates/Owner review pending |
| **§11** | Decision Register & Phase Status | Mở, chưa được phê duyệt |
| **§12** | Thông tin lưu trữ P0-01 và nguồn tham khảo | P0-01 có hai báo cáo độc lập; chưa có Owner sign-off |

### 0.4 Change Log

| Ngày | Version | Nội dung thay đổi | Sign-off |
|---|---|---|---|
| 12–13/11/2026 | v1.0→v2.0 | Blueprint + FE/UX + Phase 0 workpack, đã gộp vào file All-in-One 1.167 dòng | Baseline DRAFT |
| 13/11/2026 | **v2.1-DRAFT** | Hợp nhất nội dung P0-02 PRD vào cùng **một Master Spec**, làm rõ chính sách không tạo file đặc tả riêng; ghi nhận P0-01 đã có hai báo cáo | **Chưa Owner sign-off** |
| 13/11/2026 | **v2.2-DRAFT** | P0-03: bổ sung §6 architecture, source snapshots, contract/approval/swap/LP/TradeGuard/indexer/FE contracts, sáu Mermaid diagrams, FR traceability và architectural risks; cập nhật §0/§11. Giữ nguyên PRD, tám phase và decision history | **PASS_CANDIDATE / Owner review pending; chưa G0A/G0B** |
| 13/11/2026 | **v2.3-DRAFT** | P0-04: thay placeholder §7 bằng asset/actor/boundary model, 48 threats, 37 adversarial scenarios (36 baseline + 1 conditional), severity/evidence rubric, ba phản ví dụ định lượng, A/B analysis, assumptions/limitations, security traceability và SEC-O queue; cập nhật header/§0/§11 metadata. Giữ nguyên nội dung P0-02/P0-03 và ADR history | **PASS_CANDIDATE / Owner review pending; application tests NOT RUN; chưa G0A/G0B** |
| 13/11/2026 | **v2.4-DRAFT** | P0-05: tích hợp năm ADR PROPOSED tại §8, source compatibility/profile matrix, exact math/domain/boundary vectors, A/B guard và A/B/C fee analysis, Router/approval/settlement invariants, conceptual manifest và toàn bộ security/FR/FE/decision mappings; readiness bảy phases. Tạo local baseline Git checkpoint theo quyền task; cập nhật §0/§11, sửa duy nhất pipe escape cũ ở bảng §3.D | **PASS_CANDIDATE design / Owner review pending; no ADR ACCEPTED; no dependency/build/deploy; G0A/G0B chưa approved** |
| 13/11/2026 | **v2.5-DRAFT** | P0-06: bổ sung §3.L frontend engineering/transaction UX, official dependency candidates/peer constraints, 8 existing route mappings, exact-in/out, two-layer approval/15-state tx lifecycle, LP/precision/errors/cache, 44 meaningful test scenarios, readiness/handoff và Owner queue. Bảo toàn §3.A..K và P0-02..05; cập nhật header/§0/§11, local documentation branch/commit theo quyền task | **PASS_CANDIDATE design / Owner review pending; all application tests NOT RUN; no ADR ACCEPTED; no scaffold/install/runtime/deploy; G0A/G0B chưa approved** |
| 13/11/2026 | **v2.6-DRAFT** | P0-07: thay §9 placeholder bằng components/events/identity/sync/reorg/schema/projections/API/FE/security/operations, 32 scenarios và handoff; giữ nguyên §1..8/§10/§12, cập nhật §0/§11 và local docs checkpoint | PASS_CANDIDATE design; Owner decisions OPEN, no runtime proof |
| 13/11/2026 | **v2.7-DRAFT** | P0-08: front PROJECT STATUS & AI HANDOFF, §10 readiness/traceability/gates, Group A/B decisions và scoped Lab foundation/kickoff; §0/§11 metadata. No code/install/cleanup, previous technical sections preserved | PASS_CANDIDATE / Owner review pending; G0A/G0B NOT APPROVED |
| 13/11/2026 | **v2.8-DRAFT** | P0-09: root Foundry scaffold, pure bounded-reserve smoke contract, 5 tests/fuzz, checksum-verified local Solc and pinned local CI; handoff/§11 updated, no Phase1 or production integration | PASS_CANDIDATE; local smoke PASS, GitHub CI NOT RUN, G0A/G0B Owner approval pending |
| 13/11/2026 | **v2.9-DRAFT** | P1-01: bounded pure ConstantProductMath/quote/reserve transition, 13 new tests, preserved5 smoke; handoff/§11.9 evidence and numerical proof. No token custody/LP/production integration | PASS_CANDIDATE; local fmt/build/unit/fuzz PASS, Owner/CI-hosted pending |
| 13/11/2026 | **v2.10-DRAFT** | P1-02 test-only ConstantProductPool, two mock ERC20s/adversarial fixtures, one-time bootstrap, exact-input swaps/accounting/security tests;26 new tests +18 preserved; handoff/§11.10 | PASS_CANDIDATE; local tests PASS; no LP redemption, no production/hosted CI proof |
| 13/11/2026 | **v2.11-DRAFT** | P1-03 bootstrap ownership/internal LP ledger/add/remove,27 new tests +44 preserved; handoff/§11.11 | PASS_CANDIDATE Lab; Owner review pending; no production/hosted CI |
| 13/11/2026 | **v2.12-DRAFT** | P1-04 independent handler/model,3 fee fixtures,6 security tests,Low malformed-bool error fix,gas/review/final handoff §11.12 | PASS_CANDIDATE Lab engineering; Phase1 Owner acceptance OPEN |
| 14/11/2026 | **v2.13-DRAFT** | P2-00 pinned official graph, isolated v4 IR compilation, real PoolManager/StateView initialization,12 integration tests+80 preserved; handoff/§11.13 | PASS_CANDIDATE limited foundation; no v4 swap/LP/full Phase2 acceptance |
| 14/11/2026 | **v2.14-DRAFT** | P2-01 (Claude handoff from Codex): real official PoolManager liquidity, exact-input WETH↔MockUSDC both orderings, explicit sync/transfer/settle/take probe + rejected settlement modes, independent reference + Python golden vectors, 22 integration tests +92 preserved; handoff/§11.2/§11.14 | PASS_CANDIDATE local test EVM; no Router/Permit2/LP NFT/exact-output/full Phase2 acceptance |
| 14/11/2026 | **v2.15-DRAFT** | P2-02: pinned official UniversalRouter 2.1.2 (+v2/v3-core npm-verified sources), Permit2 built with checksum-verified solc 0.8.17 (canonical bytecode reproduced), V4_SWAP exact-in/out both orderings/directions, slippage/deadline/two-layer approvals/signed permits/SignatureTransfer, P201-O1..O3 dispositions, 32 tests +114 preserved; handoff/§11.2/§11.15 | PASS_CANDIDATE local test EVM; partial-fill policy/ADR-0004 Owner OPEN; no PosM/public deployment |
| 14/11/2026 | **v2.16-DRAFT** | P2-03: fresh local Anvil (own node, busy-port STOP, unlocked dev accounts, no keys), Foundry broadcast of official stack + guarded Lab seeder, 32 flow tx + 6 mined-reverted negatives verified by receipts/historical state/bytecode, Lab policy A on-chain, wrong-chain/recipient pre-broadcast rejection, CI step; handoff/§11.2/§11.16 | PASS_CANDIDATE local only; ADR-0004/Phase2 acceptance Owner OPEN |
| 14/11/2026 | **v2.17-DRAFT** | P2-04: two clean checkouts (fresh HOME, Git-history clones), byte-identical artifacts, script/ci/bootstrap.sh + verify.sh, runner free-port selection, CI hardened (45 min, concurrency, fuzz-1024, gates), history secret scan, license inventory, Phase 2 acceptance matrix; handoff/§11.2/§11.17 | LOCAL_READINESS_PASS_CANDIDATE; hosted CI NOT_RUN; Phase2 NOT OWNER_ACCEPTED |
| 14/11/2026 | **v2.18-DRAFT** | P2-05 Stage A: local publication preflight — refs/history/privacy classification, license inventory at pins (BUSL parameters), CI readiness incl. pinned action inputs, read-only gh status, Stage B plan + Owner approval gate; handoff/§11.2/§11.18 | READY_FOR_OWNER_APPROVAL; no remote/push; hosted CI NOT_RUN |
| 14/11/2026 | **v2.19-DRAFT** | P2-05 Stage B (Owner-approved): PRIVATE repo tienmanh28/liqsentry created empty, origin added, exactly 0eb9f2cd pushed to main, first hosted run 43530469624 SUCCESS with log evidence; handoff/§11.2/§11.19. This record is local-only (not pushed) | HOSTED_CI_PASS; Phase2 NOT OWNER_ACCEPTED |
| 14/11/2026 | **v2.20-DRAFT** | P3-00 official PosM/descriptor LP NFT lifecycle,26 tests +149 preserved, local bootstrap/verify/gas; record Stage C/D baseline without rewriting history; handoff/§11.20 | PASS_CANDIDATE local only; hosted P3 CI NOT_RUN; no phase/ADR/license acceptance |
| 15/11/2026 | **v2.21-DRAFT** | P3-01 (Claude): adversarial multi-actor/operator/ERC721-permit/receiver/malformed-batch tests, stateful LP NFT handler (12 actions, ghost model, 8 invariants), exact tick-boundary landings, cross-tick fee/liquidity stress, mutation sanity;22 tests +175 preserved; findings P301-F1..F7, PROPOSED policy P301-P1..P6; handoff/§11.21 | PASS_CANDIDATE local only; hosted P3 CI NOT_RUN; Codex review NOT_STARTED; no phase/ADR/license acceptance |
| 15/11/2026 | **v2.22-DRAFT** | P3-01R (Claude self-verification): R1 coverage gates, R3 second funded/traded pool + per-pool ledgers (INV7a/b/c), R4 V4ReferenceMath single-step fee oracle (INV9 + deterministic exact-in/exact-out/reached-target/zero-L/fault-model tests), S1 subscriber DoS/recovery/gas/reentrancy tests, P301-T2 fix, mutation evidence;11 tests +197 preserved; handoff/§11.22 | PASS_CANDIDATE local only; Codex review NOT_STARTED; hosted P3 CI NOT_RUN |
| 15/11/2026 | **v2.23-DRAFT** | P3-02 (Claude): fresh local Anvil official LP NFT lifecycle with per-step mined receipts/events/historical state, independent principal + single-step fee oracle + pool ledger, 9 mined-reverted negatives with rollback, precheck guards, verifier fault probes, verify.sh step; architecture/product/hiring review + 3 proposed work packages; handoff/§11.23 | PASS_CANDIDATE local only; Codex review NOT_STARTED; hosted P3 CI NOT_RUN |
| 15/11/2026 | **v2.24-DRAFT** | P3-03 (Claude): Phase 3 changeset/privacy review, CI coverage proof (P3-02 inside verify.sh/ci.yml), README, receipt counter breakdown (countsDetail) and wording fix, clean checkout + artifact reproducibility, SDK risk backlog, PR plan; handoff/§11.24 | READY_FOR_PR_APPROVAL (local); hosted P3 CI NOT_RUN; no remote write |
| 15/11/2026 | **v2.25-DRAFT** | P3-04 hosted CI evidence for PR #2 recorded (§11.25); WP-1 TypeScript/viem SDK WP1-A + WP1-B implemented and verified locally (§11.26) | Phase 3 hosted CI PASS ≠ Owner acceptance ≠ audit; PR #2 not merged |
| 15/11/2026 | **v2.26-DRAFT** | WP-2 (Claude): read model, event index, official V4Quoter flow, risk flags, Anvil E2E both orders, clean checkout after a WSL memory incident (staged cold build); handoff/§11.27 | PASS_CANDIDATE local only; SDK hosted CI NOT_RUN; Codex review NOT_STARTED |
| 15/11/2026 | **v2.27-DRAFT** | WP-3 (Claude): React/Vite web MVP in apps/web on the SDK (wallet, swap via V4Quoter, LP dashboard + mint/increase/decrease/collect/burn, 11-state tx machine, risk panel, session activity), local Anvil devstack, 10 unit + 7 Playwright browser E2E, staged memory-bounded build in verify.sh/ci.yml (prepared locally), README; clean checkout PASS; handoff/§11.28 | PASS_CANDIDATE local only; hosted CI NOT_RUN; Codex review NOT_STARTED; not production-ready, not audited |
| 16/11/2026 | **v2.28-DRAFT** | G2 (Claude): đối chiếu spec với audit 16/11 — §11.2 bảng Phase/Git cập nhật theo bằng chứng (P1–P3 PASS_CANDIDATE, P4 IN_PROGRESS, P5/P6/P7 PARTIAL); §11.1 thêm quyết định thứ tự roadmap Option A' (nguồn: prompt Owner 16/11), tham số P4 PROPOSED (granted for implementation) và các lệch NEEDS_OWNER_DECISION (layout repo, stack FE) | Docs only; không đổi ADR/G0A/G0B; không PASS |
| 16/11/2026 | **v2.29-DRAFT** | P4-00 (Claude): semantics hook/fee/direction xác minh trên source đã pin với file:dòng (§8.2.4 ADR-0002, §8.3.4 ADR-0003); ghi chú §7.5.2 + TH-049 (router khóa price limit); không mâu thuẫn với §6.8 | Source-only; ADR vẫn PROPOSED; code/test P4 NOT_RUN |
| 16/11/2026 | **v2.30-DRAFT** | P4-01..P4-05 (Claude): PriceMath/DeviationMath/FeePolicy, IPriceOracle + MockPriceOracleAdapter, LiqSentryHook (beforeSwap only), hooked-pool LP lifecycle + invariants + local Anvil receipts, adversarial witnesses; §6.8.7 implementation map, §7.5.2 P4-05 evidence + claim sản phẩm, §8.2.5/§8.3.5 kết quả thực thi, §10.6 traceability, §11.2/§11.29 checkpoint; clean checkout cf0d300 PASS (288/0/0 ×2) | PASS_CANDIDATE (engineering, local); ADR-0002/0003 vẫn PROPOSED; không push/hosted CI; chưa review độc lập |
| 17/11/2026 | **v2.31-DRAFT** | docs-00: Owner duyệt `AGENTS.md`/`CLAUDE.md` ở gốc repo là file con trỏ mỏng cho AI (không phải đặc tả song song), trạng thái nằm ở `~/liqsentry-clean-checks/HANDOFF.md`; thêm một dòng vào §0.2. Không đổi nội dung kỹ thuật | **Owner duyệt 17/11/2026** |
| 17/11/2026 | **v2.32-DRAFT** | docs-01: ghi quyết định Owner 17/11 — ADR-0002 §8.2.2 cập nhật (equality thuộc within, đường saturate ngoài miền, init+mint nguyên tử p4-10); ADR-0003 Recommended Option đổi A → B (improving = 10 bps, giữ tier 60 bps làm dự phòng khi M > 200); §7.5.2 TH-025 MITIGATED (residual), TH-024 OPEN kèm số đo ADV-P4-02c, F-03 (SDK allowlist) đã sửa p4-11, số overshoot TH-049 cập nhật sau F-02; §11.1 P0-D05/DEC-04. Bằng chứng: `86ec5c3`..`b0bc8d3`, `~/liqsentry-clean-checks/{p4-fixes,p4-b,docs-01}/`. Chỉ tài liệu, không đổi code | Owner duyệt qua chat 17/11/2026; P4 vẫn PASS_CANDIDATE |
| 17/11/2026 | **v2.33-DRAFT** | docs-02: đồng bộ fee theo Option B (improving = 10 bps mọi độ lệch, p4-13 `b0bc8d3`) ở §2.10 DEC-04, §4 P0-D05, §6.14 ARC-D07, §8.9 ADR-0003; gắn nhãn “bản ghi lịch sử, trước F-02, p4-13” cho §8.3.5 và §11.29 (không viết lại). Chỉ tài liệu, không đổi code | ADR-0003 vẫn PROPOSED; P4 vẫn PASS_CANDIDATE |
| 18/11/2026 | **v2.34-DRAFT** | docs-03: xử lý review lần 2 (Claude, cùng họ model, `~/liqsentry-clean-checks/review2-20261117-2307.md`) theo quyết định Owner 18/11 — R2-L1/R2-L2 (nhiều swap trong một tx né chặn worsening ngoài M và tier 30 bps) CHẤP NHẬN là giới hạn đã biết của P4, ghi vào TH-049 + claim §7.5.2; bảng sandwich đo được (M=100/200/không M/pool lệch +500 bps; policy A đo trực tiếp +7,690113) ghi vào TH-024 và §8.3, GIỮ M=200; R2-L3 (front-run initialize làm PoolKey kẹt giá xấu) là điều kiện bắt buộc trước P7 (cần RUNBOOK phục hồi, ba phương án chưa quyết) ở §8.2.2/TH-025/§11.1; sửa chữ cũ R2-I2 (§6.8.1, §6.8.4, §6.8.7, §6.13, §7.7 CE-02, ghi chú cuối §7, P0-05 ADR-0003, bảng ADR register); §11.2 ghi nhận review lần 2. Chỉ tài liệu, không đổi code | Owner quyết định qua chat 18/11/2026; ADR-0002/0003 vẫn PROPOSED; P4 vẫn PASS_CANDIDATE |
| 18/11/2026 | **v2.36-DRAFT** | docs-06: ghi quyết định Owner 18/11 (OWN-D18-02) — P4 TradeGuard **PASS** (Anvil local) kèm 4 điều kiện trước P7 (§11.30: review khác họ model cho p4-08..p4-15; RUNBOOK R2-L3/OWN-D18-01; TH-024 OPEN, M=200, đo chặn nhầm với oracle thật ở P7; đào salt hook sau khi đóng băng source); ADR-0002 (§8.2, gồm §8.2.2) và ADR-0003 (Option B) → **ACCEPTED**; R2-I1 ghi ở §8.2.2 (giữ code, không test ghim); kết quả mutation đầy đủ (R1, R2, R3, R4, R6, B3 killed; R5 tương đương) ở §11.30; P5 = NOT STARTED; cập nhật header, roadmap, §0.5, các câu trạng thái ADR-0003 hiện hành (§2.10, §4, §6.8.4, §6.13, §6.14, §8.9), bảng ADR register, §11.1, §11.2. Bản ghi lịch sử (dòng §0.4 cũ, §8.2.4/§8.2.5, §8.3.4/§8.3.5, §11.29) giữ nguyên. Chỉ tài liệu, không đổi code. Không có bản v2.35 trong repo | **Owner quyết định qua chat 18/11/2026** |
| 18/11/2026 | **v2.37-DRAFT** | docs-08: thu hẹp phạm vi ACCEPTED của ADR-0002/0003 theo quyết định Owner 18/11/2026 — ACCEPTED chỉ cho phạm vi P4/Anvil (Anvil local, MockOracle, TradeGuard beforeSwap, saturate, init+mint nguyên tử, fee Option B); phần P7 vẫn PROPOSED: ADR-0002 — nguồn oracle Chainlink trên Sepolia (source/decimals/orientation/provenance), giá trị `maxAge`/`maxDeviationBps` thật cho testnet, M tối ưu khi có oracle thật (đo chặn nhầm); ADR-0003 — hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật). Sửa header, checkpoint, §0.5, các câu trạng thái ADR-0003 hiện hành (§2.10, §4 ×2, §6.8.4, §6.13, §6.14, §8.9, §11.1 P0-D05), bảng ADR register, dòng Status §8.2/§8.3, §11.1 OWN-D18-02, §11.2 Phase 4, §11.30. Bản ghi lịch sử giữ nguyên. Chỉ tài liệu | **Owner quyết định qua chat 18/11/2026** |
| 18/11/2026 | **v2.38-DRAFT** | docs-09: ghi bốn quyết định Owner 18/11/2026 trả lời câu hỏi của Prompt G — (1) guard chỉ `beforeSwap` và R2-L1/R2-L2 là giới hạn ĐÃ CHẤP NHẬN, phải xác nhận lại ở cổng P7 trước mọi tuyên bố công khai; `afterSwap` vẫn chỉ là ứng viên (DEC-02), chưa quyết; (2) init+mint nguyên tử ngoài script Anvil và RUNBOOK R2-L3 (phương án i/ii/iii) là phần P7 còn PROPOSED (giữ như docs-08); (3) tier 60 bps dự phòng khi M > 200 thuộc “hiệu chỉnh fee cho môi trường thật” của P7, code giữ nguyên; (4) đào salt hook (điều kiện d) KHÔNG gắn vào ADR nào, là mục trong checklist deploy P7 (bước vận hành, sau khi đóng băng source). Sửa header, §0.5, DEC-02 (§2.10), TH-049, dòng Status ADR-0003, ghi chú tier 60 (§8.3), §11.1 P0-D05/OWN-D18-02, §11.30. Chỉ tài liệu, không đổi code | **Owner quyết định qua chat 18/11/2026** |
| 18/11/2026 | **v2.39-DRAFT** | docs-10: ghi quyết định giao diện Owner 18/11/2026 — §3.M mới “Chế độ hiển thị Dễ hiểu / Chuyên sâu” (nguyên tắc bất biến: chỉ đổi hiển thị, không đổi calldata/giới hạn slippage-deadline/kiểm tra an toàn/cảnh báo; bảng so sánh hai chế độ; Vietnamese-first + nút EN; bốn trạng thái ví; glossary 18 mục; khung “Bảo vệ” chừa chỗ, pool devstack chưa gắn hook; lệch đã biết deadline code 300 s vs 20 phút đề xuất); FE-AC-16..19 mới (calldata không đổi theo chế độ, glossary + tooltip bàn phím/cảm ứng, bốn trạng thái ví, không tràn ngang 360/768/1440 cả hai chế độ), FE-AC-01..15 giữ nguyên; DEC-07, P0-D02 (§4, §11.1), §0.3, roadmap, §11.1 OWN-D18-02, §11.2 Phase 5 = IN PROGRESS — gate UX phần 1, §11.30. Chỉ tài liệu | **Owner quyết định qua chat 18/11/2026** |
| 18/11/2026 | **v2.40-DRAFT** | docs-11: ghi quyết định Owner 18/11/2026 — deadline swap mặc định GIỮ **300 s (5 phút)** như code (`DEFAULT_TTL_SECONDS`), thay đề xuất 20 phút. Sửa header, FR-007 “FE defaults”, DEC-07 (§2.10), §3.F (deadline/preset), FE-D02, bảng P0-06 FE-D02/P0-D03, §3.M (đoạn “Lệch đã biết” → “Deadline (đã quyết)”), P0-D03 (§4), bảng ARC-D09/FE-D02, §11.1 P0-D03. Ghi chú: đổi deadline là đổi calldata nên cần Owner duyệt. Slippage mặc định vẫn PROPOSED. Bản ghi lịch sử (dòng §0.4 cũ) giữ nguyên. Chỉ tài liệu, không đổi code | **Owner quyết định qua chat 18/11/2026** |
| 18/11/2026 | **v2.41-DRAFT** | docs-12: ghi Owner PASS “P5 UX Phần 1+2” 18/11/2026. PHẠM VI: lớp hiển thị hai chế độ Dễ hiểu/Chuyên sâu + VI/EN trên Anvil local (Swap, Liquidity, Risk & Activity). KHÔNG gồm: ví thật, axe/screen reader, review độc lập, dữ liệu TradeGuard thật. Thêm §11.31 (7 việc tồn đọng), sửa header, dòng P5 §1 roadmap. Chỉ tài liệu, không đổi code | **Owner quyết định qua chat 18/11/2026** |
| 19/11/2026 | **v2.42-DRAFT** | docs-13: ghi quyết định Owner 19/11/2026 cho P5 Phase 2 — chọn **phương án A** (không B, không C): SDK thêm tham số TÙY CHỌN `allowedHookedPools` cho các hàm đọc pool/vị thế, quote, swap, mint, increase/decrease/collect/burn và truyền vào `validatePoolKey` (commit sdk-01). Thêm §11.32, thêm điều kiện (e) “review độc lập cho thay đổi allowlist SDK” vào danh sách trước P7 ở §11.30, sửa header. Chỉ tài liệu | **Owner quyết định qua chat 19/11/2026** |
| 19/11/2026 | **v2.43-DRAFT** | docs-14: ghi Owner PASS P5 Phase 2 (TradeGuard trong UI, 19/11/2026); P5 = PASS_CANDIDATE sau Phase 3a/3b (§11.33); việc còn lại cho Owner; ghi chú hai file SDK > 300 dòng cho P7. Chỉ sửa file này. |
| 19/11/2026 | **v2.44-DRAFT** | docs-16: ghi quyết định Owner 19/11/2026 (lệnh trực tiếp) — PASS P5 (giao diện UX: Swap, Thanh khoản, Rủi ro & Hoạt động, hai chế độ Dễ hiểu/Chuyên sâu, VI/EN, TradeGuard UI) trên Anvil local, dựa trên test tự động (unit 113/113, e2e 55/55, verify.sh PASS), test ví thật MetaMask 4/4, lỗi hạn chót kiểm chứng trên ví thật, Lighthouse Accessibility 6/6. Thêm §11.34 (phạm vi, KHÔNG nằm trong PASS, backlog, việc trước P7); chuyển P5 PASS_CANDIDATE → PASS ở header, roadmap §1, §11.2, §11.33, §3.M. Chỉ tài liệu, không đổi code | **Owner quyết định (lệnh trực tiếp) 19/11/2026** |
| 26/11/2026 | **v2.45-DRAFT** | docs-17: ghi hiện trạng P6 (indexer, API chỉ-đọc, Security Lab, `/activity`, `/lab`) trên nhánh `feat/p6-indexer`, Anvil local. Thêm §9.12 (as built: thành phần, lệch so với §9.1..§9.11, rủi ro/giới hạn đã biết) và §10.7 (truy vết yêu cầu → test, số test hiện tại). Hai lệch lớn (không projection generation, cursor không ký, swap bị chặn = unavailable) và C=0/W=64 là quyết định QĐ-3/QĐ-4 của Owner ngày 20/11/2026; tên route khác §9.7, vài con số vận hành và bộ phụ thuộc là lựa chọn khi cài đặt, ghi lại để Owner biết, KHÔNG phải thiết kế mới; §9.1..§9.11 giữ nguyên. Mọi mục P6 chỉ ở mức PASS_CANDIDATE (tự review, không độc lập; chưa Owner PASS; chưa push; job `indexer-anvil.yml` chưa chạy trên GitHub; chưa đo Lighthouse). Bảng trạng thái §11.2 (dòng Phase 6) chưa đổi: cập nhật khi Owner quyết định. Chỉ tài liệu, không đổi code | PASS_CANDIDATE; Owner review pending |
| 26/11/2026 | **v2.46-DRAFT** | docs-18 (P6 FB-1): ghi 8 bản sửa finding review B1/B2 (commit `p6-84`..`p6-91`, nhánh `feat/p6-indexer`): B2-01 `/v1/positions` đọc theo block của cursor; B1-02 `cas_checkpoint` từ chối LQ004/LQ005/LQ006; B1-03 writer chỉ INSERT `sync_state(ns)`; B2-02 cursor ngoài int4/int8 → 400; B1-01 `head_regressed` chỉ khi head KHÔNG tăng trong K = 3 poll; B1-04 `audit_log`; B1-05 chặn TRUNCATE; B2-03 header bảo mật cho 431/400 thô. Mọi thay đổi DB nằm trong migration mới 0013 (0001..0012 giữ nguyên). Sửa §7.5.4 (ghi chú FB-1), §9.12.1, §9.12.3, §10.7 (số test mới). Chỉ phần P6; §9.1..§9.11 giữ nguyên. Chỉ tài liệu | PASS_CANDIDATE (tự review, không độc lập); Owner review pending |
| 26/11/2026 | **v2.46-DRAFT (bổ sung FB-2)** | docs P6 FB-2 (chỉ §0.4 và §8.7.1; số phiên bản ở header giữ nguyên): truy vết các bản sửa SDK/test của review A2/A (commit `p6-93`..`p6-100`): TH-042 chụp tham số swap một lần (A2-01/02); TH-006 hook là recipient bị cấm (A2-05); TH-001 quoter kiểm mặc định (A2-03), Permit2 chỉ ràng qua `PositionManager.permit2()` — Permit2 của UniversalRouter là `internal immutable`, không ràng được (D2/A-06), test Anvil Permit2 sai (A-05/D3); TH-016 vector ghost độc lập (A-01). CI: push chỉ trên main, concurrency theo head_ref, path filter (B2-04/05). Không sửa hook, không đổi trạng thái threat | **PASS_CANDIDATE (Claude, tự review — không phải review độc lập); Owner review pending** |
| 02/12/2026 | **v2.47-DRAFT** | docs FB-5 (pp7-13): ghi quyết định Owner 02/12/2026 (Owner duyệt bằng prompt FB-5): (1) **P6 = PASS** (Owner; merge PR #7 `f32b38f`; Anvil local) — header, roadmap §1, §11.2; review độc lập đều cùng họ mô hình nên điều kiện (a) §11.30 chưa thỏa; (2) slippage ghi theo code (Swap 0,1–5%, Liquidity 0,05–5%, mặc định 0,5%, cấm 0, > 1% cảnh báo, > 5% từ chối; không có preset trong code) — FR-007, DEC-07, §3.F, FE-D02, P0-D03 (§4, §11.1), LP slippage; (3) xử lý rủi ro HIGH ở web (§3.F); (4) A-02/R2-L3 chọn (ii) dạng vận hành, giới hạn đã chấp nhận — §8.2.2, §11.30 (b), §11.1 OWN-D18-01, LIM-10; (5) I-02 ranh giới tin cậy hook–adapter — LIM-11; (6) FB4-N2 ngoài phạm vi (CSP ở P7), FB4-D1 hoãn P7 — LIM-14; (7) giới hạn đã biết khác — LIM-12/13, §9.12.3; (8) A-07 **chờ Owner** (§11.1). Ghi FB4-N1 (pp7-11/12) ở §7.5.4. Thêm §11.35. Chỉ tài liệu, không đổi code | **Owner quyết định (prompt FB-5) 02/12/2026**; ghi bởi Claude, tự review — không phải review độc lập |
| 10/12/2026 | **v2.48-DRAFT** | docs P7-6c-12 (Owner giao): B1 — A-07 CHẤP NHẬN (Owner chốt 03/12/2026; giả định kẻ tấn công là LP giữ 100% thanh khoản; `docs/deploy/RUNBOOK-R2-L3.md:102-104`) ở header, §11.1, §11.35; hosted CI WP-1..WP-3: `verify.sh` gồm WP-1..WP-3 nên mọi lần chạy `ci.yml` đều phủ (header, §11.2, §11.26–§11.28); `datasetRevision` chỉ tăng khi thay thế hồi tố dữ liệu đã phục vụ (reorg/rewind), swap mới append-only không tăng (§7.9.2 ADV-029, §9.7, §9.12). B2 — P0-D06 chốt: bằng chứng chính cho “swap bị chặn” là `eth_call` tại một block, không phải tx revert on-chain (§1 Phase 7, FR-022, Owner queue mục 6, §6.13, §8.5.3, §11.1); LIM-13, TH-034, TH-035, §9.12.3: R-01 phát hiện, không ngăn chặn (migration 0014); slippage FE-D02 (L.14) và EI-09 khớp code (Swap 0,1–5%, Liquidity 0,05–5%). B3 — §7.2 thêm LIM-15..LIM-18 (bốn phát hiện vận hành); §11.36 mới: trỏ tới THREAT-MODEL.md, SECURITY.md, NOTICE, LICENSE, docs/design/TOKENS.md; điều kiện (a) §11.30 vẫn OPEN nên không tài liệu nào dùng “audited” để mô tả dự án. P7-6c-13 — hosted CI cho P4/P5 (§11.30–11.34): NOT_RUN lúc ghi, nay `verify.sh` gồm P4, SDK, web nên mọi lần chạy `ci.yml` đều phủ; LIM-13: ràng buộc 31337 ở DB đã có (migration 0015, `LQ007`); §11.1 đổi tiêu đề thành sổ quyết định đã quyết và đang chờ. P7-6c-14 — §9.12.3 và §11.35: ràng buộc 31337 ở DB không còn hoãn (owner/superuser vẫn tắt được trigger); §11.23/§11.24: P3 hosted NOT_RUN lúc ghi, nay `verify.sh` gồm suite P3 và `p302_run.sh` | Claude soạn theo chỉ thị Owner; chưa Owner sign-off |
| 16/12/2026 | **v2.49-DRAFT** | P7-F5 → P7-F6 (Owner giao từng gói): §11.1 đối chiếu và đóng dần theo quyết định Owner (P7-F5a..F5G: ADR-0001..0005 ACCEPTED AS BUILT, mục "Thực tế đã dựng" ở §8.x, B07/ARC-D08/ARC-D09/P0-D07 ACCEPTED AS BUILT cho testnet, A08-01..04 đóng, rà known bug solc) còn 33 dòng: 27 đã quyết, 6 mở; P7-F6: số liệu README/RUNNING theo CI `main` `45f4772`, đoạn vòng đời ở README, PROJECT STATUS mốc P7-F6; §11.30 (a) và (e) giữ mở, không đổi chữ | Claude soạn theo chỉ thị Owner; tự review — không phải review độc lập; chưa Owner sign-off |
| 17/12/2026 | **v2.50-DRAFT** | P7-FIX (Owner giao, xử lý phiên audit P7 16/12/2026 — self-review của Claude Code, không thỏa điều kiện (a) hay (e) của §11.30): G2 (AUD-03) chỉ cập nhật số dòng `approvals.ts` ở §8.4.4; G4: AUD-08 ghi ở §8.3 (đoạn tier 60 bps) và ở các dòng mô tả “10/30/60” như ba mức thu được khi M = 200 (DEC-04, bảng ADR, §8.3.6, OWN-D16-02, tham số P4); sáu finding Info (AUD-10, 15, 16, 11, 14, 12) vào backlog §11.34 mục 4–9. §11.30 (a) và (e) giữ mở, không đổi chữ. Không đổi code Solidity | Claude soạn theo chỉ thị Owner; tự review — không phải review độc lập; chưa Owner sign-off |
| 17/12/2026 | **v2.50-DRAFT (bổ sung G6)** | P7-FIX G6 (p7-200, Owner giao; số phiên bản ở header giữ nguyên): trong Spec chỉ đổi §11.30 (a): thay câu “KHÔNG được đóng.” bằng điều kiện đóng theo Owner 17/12/2026 (một bản review độc lập do một họ model khác, hoặc một đơn vị audit chuyên nghiệp, thực hiện; báo cáo ghi vào repo kèm ngày và phạm vi; self-review của Claude Code không đóng được). (a) vẫn GIỮ MỞ; (b), (c), (d), (e) không đổi chữ nào. Ngoài Spec: CHANGELOG ghi AUD-13 đã xử lý theo Owner (thao tác trên GitHub ngoài repo, 17/12/2026; phiên này không có mạng nên không xem lại); thời gian build lạnh 14–18 phút ở AGENTS.md, `docs/deploy/CHECKLIST-P7-4.md` và comment `.github/workflows/indexer-anvil.yml`. Không đổi code | Claude soạn theo chỉ thị Owner; tự review — không phải review độc lập; chưa Owner sign-off |
| 17/12/2026 | **v2.50-DRAFT (bổ sung G7)** | P7-FIX G7 (p7-201, Owner giao; số phiên bản ở header giữ nguyên): trong Spec chỉ đổi §11.30 (e): thay câu “KHÔNG được đóng.” bằng điều kiện đóng riêng của (e) theo Owner 17/12/2026 (một bản review độc lập thay đổi allowlist SDK sdk-01 `6797d10` do một họ model khác, hoặc một đơn vị audit chuyên nghiệp, thực hiện; báo cáo ghi vào repo kèm ngày và phạm vi, phạm vi phải gồm sdk-01; self-review của Claude Code không đóng được). (a) và (e) vẫn GIỮ MỞ; (a), (b), (c), (d) không đổi chữ nào. Ngoài Spec: THREAT-MODEL §9 bỏ câu “they must not be closed”, trỏ sang §11.30 cho điều kiện đóng, không chép lại. Không đổi code | Claude soạn theo chỉ thị Owner; tự review — không phải review độc lập; chưa Owner sign-off |
| 17/12/2026 | **v2.50-DRAFT (bổ sung P7-FINAL)** | P7-FINAL (p7-202, Owner giao; số phiên bản ở header giữ nguyên): dòng `Trạng thái:` ở header lên P7 (P0 đến P7 đã dựng, kiểm thử và triển khai lên Sepolia testnet; chưa mainnet, chưa dùng tiền thật), kèm một câu nói vì sao vẫn DRAFT: (a) và (e) của §11.30 còn mở; PROJECT STATUS thêm checkpoint P7-FINAL (`main` `5481bc1`, merge PR #34); §11.34 thêm mục 10 CI-01 (`indexer.yml` kéo image postgres ẩn danh từ Docker Hub) và mục 11 CI-02 (thời lượng build lạnh trên CI chưa có con số so sánh được; "14 đến 18 phút" giữ nguyên), cả hai chưa sửa, không đổi code. §11.30 và THREAT-MODEL §9 không đổi chữ nào; (a) và (e) vẫn GIỮ MỞ. Ngoài Spec: CHANGELOG, AGENTS.md. Không đổi code | Claude soạn theo chỉ thị Owner; tự review — không phải review độc lập; chưa Owner sign-off |

### 0.5 Các vấn đề quan trọng đang mở

- `beforeSwap` chỉ kiểm tra trước giao dịch, không tự bảo đảm giá sau swap nằm trong ngưỡng. Thêm `afterSwap` chỉ là đề xuất cần xác minh kỹ thuật, ADR, Owner approval. *(v2.38, Owner 18/11/2026: guard chỉ `beforeSwap` và R2-L1/R2-L2 là giới hạn ĐÃ CHẤP NHẬN của P4; phải xác nhận lại ở cổng P7 trước mọi tuyên bố công khai; `afterSwap` vẫn chỉ là ứng viên (DEC-02), chưa quyết — §11.30.)*
- `Permit2` allowance cho luồng Router/PositionManager phải xác minh exact spender, expiration, signer, cap với release được pin.
- Oracle trên Sepolia, mock/Chainlink, `maxAge`, `maxDeviationBps` và giả định `MockUSDC = 1 USD` chưa được chốt; không quảng bá token mock như USD thật. *(P7-F5a, Owner 16/12/2026: ĐÃ ĐÓNG. Deploy Sepolia 03/12/2026 dùng feed Chainlink ETH/USD thật qua `ChainlinkOracleAdapter`, `maxAge` 7200 s, M = 200 bps (Owner giữ 18/11/2026), xem `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`; MockUSDC vẫn là token mock, API pool không trả số USD (TH-039 trong `THREAT-MODEL.md`).)*
- Fee policy 10/30/60 bps, tính theo hướng hay không, phải có phân tích kinh tế và test. *(v2.37: ADR-0003 Option B ACCEPTED 18/11/2026 chỉ phạm vi P4/Anvil, phần P7 (hiệu chỉnh fee cho môi trường thật) vẫn PROPOSED; kinh tế TH-024 vẫn OPEN, điều kiện trước P7 §11.30.)*
- `token0/token1` do thứ tự địa chỉ quyết định; `sqrtPriceX96`, decimals và rounding phải chuẩn hóa chính xác.
- P0-03 đã đề xuất event/attribution/reorg, LP slippage và lifecycle/error boundaries tại §6; approval và chi tiết API/DB/test executable vẫn OPEN cho nhiệm vụ tương ứng.
- Đã có exact source snapshots theo SHA tại §6.1; chưa có approved dependency lockfile/build, deployment ABI/address verification, frontend implementation hoặc CI evidence. *(P7-F5a, Owner 16/12/2026: ĐÃ ĐÓNG. Lockfile npm ở `apps/web`, `packages/sdk`, `services/indexer`; build có giới hạn RAM `script/ci/staged_build.sh`; địa chỉ và bytecode Sepolia đã verify (Etherscan "Pass - Verified" và kiểm H3 khớp digest đóng băng, `docs/evidence/p7/sepolia-checks-2026-12-03.txt`); frontend ở `apps/web`; CI ở `.github/workflows/ci.yml`, ví dụ run 49634445420: 405 test Foundry PASS.)*
- P0-04 threat/scenario handoff tại §7 đã được thiết kế; mitigations chưa có executable evidence. *(P7-F5a, Owner 16/12/2026: ĐÃ ĐÓNG cho phần "chưa có executable evidence": `THREAT-MODEL.md` mục 5 dẫn test cho từng biện pháp; dòng nào chỉ được bao phủ một phần thì ghi ở mục 5.6 của file đó.)* SEC-O01..09 liên kết existing ARC/Owner/ADR decisions, không đóng hoặc tự phê duyệt quyết định nào.
- Counterexamples về overshoot, fee/recovery sensitivity và MockUSDC basis tại §7.7 là phân tích định lượng, không là on-chain test/audit/profitability proof. Known Limitations ở §7.2 vẫn là giới hạn bắt buộc công bố.
- P0-05 tại §8 đã cụ thể hóa recommendations và experiments, không đóng các lựa chọn trên: graph/profile/runtime mapping, bounded-domain liveness, M/maxAge/feed, A/B guard, fee economics, fixed-input proof, approvals và LP/FE/data defaults vẫn Owner/implementation queue. Git docs-only được cấp riêng trong task P0-05; không mở quyền scaffold/spike/code/deploy.

- P0-06 §3.L đã thiết kế frontend engineering/transaction UX và 44 scenarios; dependency candidates chỉ source/peer checked, Query/tool patches/SDKs/build/browser/runtime chưa verified. FE-D01..09 và related ARC/SEC/ADR vẫn OPEN/PROPOSED; P0-07/P0-08 được cập nhật theo current §9/§10; không có FE implementation/E2E. *(P7-F5a, Owner 16/12/2026: phần "không có FE implementation/E2E" ĐÃ ĐÓNG: frontend `apps/web`, E2E Playwright `apps/web/e2e/`, P5 PASS ở §11.34. Trạng thái từng dòng FE-D/ARC/SEC/ADR thuộc §11.1, đối chiếu riêng ở F5b; dòng này không đổi chúng.)*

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
- Frontend React + TypeScript + viem, UX lỗi minh bạch, không tự động ký. *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)*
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
React/Vite/TypeScript + viem   (P7-F5D: không wagmi, xem §11.28)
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
- React/Vite/TS, viem; 4 trang Swap, Liquidity, History shell, Guard Panel. *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)*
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

**PASS khi:** green CI on protected branch/PR; không Critical/High unresolved trong phạm vi tự review; full reproduction từ README; 3 testnet evidences (successful swap, guard rejection, LP lifecycle); explorer links thật, gas receipts thật cho successful swap và LP lifecycle; guard rejection: bằng chứng chính là `eth_call` tại một block xác định, KHÔNG phải giao dịch revert thật on-chain (P0-D06, v2.48); Owner demo và tự trả lời được ít nhất 8/10 câu hỏi phỏng vấn chuẩn đã liệt kê.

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
│   └── web/                  # Vite/React/TS, viem (P7-F5D: không wagmi, §11.28)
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
- **Frontend:** React, TypeScript, Vite, viem. *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)*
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
- **Web3 FE:** React/TypeScript, viem *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)*; 7 chức năng/màn hình theo UX spec, trạng thái lỗi/loading/pending, responsive và accessibility.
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
**FE defaults:** slippage mặc định 0,5% (50 bps); Swap 0,1–5% (10–500 bps), Liquidity 0,05–5% (5–500 bps); cấm 0; > 1% cảnh báo; > 5% từ chối; tối đa 2 chữ số thập phân — ghi theo code `apps/web/src/lib/slippage.ts` (Owner 02/12/2026, v2.47, §11.35); SDK chặn cứng > 10% (`MAX_SLIPPAGE_BPS`); deadline **5 phút (300 s)** — Owner quyết định 18/11/2026 (v2.40), khớp code `DEFAULT_TTL_SECONDS`; đổi deadline là đổi calldata nên cần Owner duyệt.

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
**P0-D06 (đã chốt, v2.48; chỉ thị Owner P7-6c-12, 10/12/2026):** bằng chứng chính cho “swap bị chặn” là `eth_call` tại một block xác định (from/to/data/value, block number hoặc hash, revert bytes), KHÔNG phải giao dịch revert thật on-chain. Mọi phần trình bày (README, demo, slide, phỏng vấn) phải mô tả đúng như vậy: không gọi là “giao dịch bị từ chối on-chain” hay “confirmed rejection”, không gắn hash giao dịch cho lần bị chặn.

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
| **DEC-02 Guard semantics** | Baseline `beforeSwap`; `afterSwap` is a candidate to validate via isolated technical spike and ADR. *v2.38 (Owner 18/11/2026): beforeSwap-only và R2-L1/R2-L2 là giới hạn ĐÃ CHẤP NHẬN, phải xác nhận lại ở cổng P7 trước mọi tuyên bố công khai; `afterSwap` vẫn là ứng viên, chưa quyết (§11.30)* | P0-05 / P4 |
| **DEC-03 Oracle Sepolia** | Prefer verified Chainlink ETH/USD adapter over a permissioned mock, assuming 1 MockUSDC=1 USD **only for demo**; local mock for tests | P0-05 / P7 |
| **DEC-04 Fees** | Tiers 10/30/60 bps áp cho swap worsening (với M = 200 bậc 60 bps không đạt được, AUD-08, §8.3); swap improving trả 10 bps ở mọi độ lệch (ADR-0003 Option B, Owner quyết định 17/11/2026, p4-13 `b0bc8d3`; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED); evaluate adverse arbitrage incentives (TH-024 OPEN) | P0-05 / P4 |
| **DEC-05 Permit2** | Use official v4 flow with two on-chain allowance layers as needed; exact spender/caps/expiry from pinned contracts | P0-05 / P2 |
| **DEC-06 Token order/price** | Canonical currency0/1 ordering by address; full-precision math and explicit oracle normalization | P0-05 / P4 |
| **DEC-07 UI defaults** | Dark-first, Vietnamese, 50 bps slippage, deadline 5 phút (300 s; Owner 18/11/2026, v2.40 — đổi deadline là đổi calldata nên cần Owner duyệt), stale quote policy proposed. *v2.39 (Owner 18/11/2026): Vietnamese-first + nút EN; một công tắc chế độ hiển thị Dễ hiểu (mặc định lần đầu) / Chuyên sâu, chỉ đổi hiển thị, không đổi calldata/kiểm tra/cảnh báo (§3.M). Slippage (v2.47, Owner 02/12/2026, theo code, §11.35): mặc định 0,5% (50 bps); Swap 0,1–5% (10–500 bps), Liquidity 0,05–5% (5–500 bps); cấm 0; > 1% cảnh báo; > 5% từ chối; tối đa 2 chữ số thập phân; deadline 300 s đã được Owner quyết 18/11/2026 (v2.40, §3.M)* | P0-06 / P5 |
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
| `SwapModeSwitch` | `exactIn\|exactOut` | Hai mode không dùng nhầm min/max |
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
- Default slippage: `0.5% (50 bps)`; custom Swap trong `[0.1%, 5%]`, Liquidity trong `[0.05%, 5%]`; > 1% hiển thị cảnh báo; > 5% bị từ chối; tối đa 2 chữ số thập phân. Validate numeric input, không cho NaN/âm/0. *v2.47 (Owner 02/12/2026, §11.35): ghi theo code `apps/web/src/lib/slippage.ts` (`SWAP_SLIPPAGE_MIN_BPS = 10`, `LP_SLIPPAGE_MIN_BPS = 5`, `SLIPPAGE_WARN_BPS = 100`, `SLIPPAGE_MAX_BPS = 500`); code chỉ có ô nhập và nút về mặc định, KHÔNG có nút preset `0.1% / 0.5% / 1%` của bản đề xuất cũ. SDK chặn cứng > 10% (`packages/sdk/src/constants.ts` `MAX_SLIPPAGE_BPS`); SDK chỉ nhận 0 khi caller bật cờ min-zero tường minh, web không bật.*
- **Rủi ro HIGH ở web (v2.47, Owner 02/12/2026, §11.35; R2-01, pp7-08 `14e4d0c`):** plan có mức HIGH hiện banner đỏ; nút gửi bị khóa tới khi người dùng tick xác nhận. Khóa xác nhận gắn với calldata từng bước (chainId, from, to, data, value), tài khoản, mức và danh sách cảnh báo (mã hóa JSON có tag phiên bản); preview, báo giá hay tài khoản mới làm mất xác nhận. Executor từ chối gửi khi thiếu xác nhận khớp (`RISK_NOT_CONFIRMED`, không gửi gì tới ví). Mức không rõ được coi là HIGH (fail closed, `apps/web/src/lib/planRisk.ts`). Hiện không luồng web nào tạo plan HIGH, nên chỉ có test đơn vị (`risk-ack-binding`, `risk-confirm`), không có e2e.
- Default deadline `5 phút (300 s)` (Owner 18/11/2026, v2.40; đổi deadline là đổi calldata nên cần Owner duyệt); preset khác chưa có trong code, mọi preset/giá trị khác cần Owner duyệt riêng. Ghi `deadline` trên review; contract/router deadline phải được thực thi.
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
| FE-AC-16 | Chế độ hiển thị (Dễ hiểu/Chuyên sâu) và ngôn ngữ không đổi calldata: cùng input → cùng giao dịch (from/to/data/value, cùng calldata hash) ở cả hai chế độ (§3.M) | Playwright trên Anvil local (giao dịch thật gửi tới ví test) + unit test mã dựng giao dịch không phụ thuộc chế độ |
| FE-AC-17 | Glossary đầy đủ (mọi key dùng trong UI có trong glossary, mỗi mục có tên EN và giải thích VI ≤ 2 câu); tooltip mở/đóng được bằng bàn phím (focus, Escape) và cảm ứng (chạm, chạm ra ngoài) | unit test glossary + Playwright bàn phím/chạm |
| FE-AC-18 | Bốn trạng thái ví (chưa có ví / đang kết nối / đã kết nối / sai chain) hiển thị chữ và hành động rõ; đang kết nối có thể hủy, không kẹt | Playwright với ví test (kể cả ví không trả lời) |
| FE-AC-19 | Không tràn ngang ở 360/768/1440 px cho cả hai chế độ (trang Swap ở phần 1) | Playwright viewport test + ảnh chụp ngoài repo |

Gắn evidence `docs/evidence/P5/` và reference test file/commit; những case integration cần contract chưa xây phải để `BLOCKED_BY_P2/P3/P4`, không tự đánh PASS nhờ mock.

### J. Cổng thiết kế FE của Phase 0 (không nhầm với implement Phase 5)

**Phase 0 FE design = PASS** nếu Owner duyệt IA/routes, two wireframes, design tokens, component contracts, swap/LP state diagrams, lỗi/copy và FE-AC-01..15; có review chuyên môn về đổi chain, quote stale, bigint, mock oracle limits; tất cả điểm còn mở có ADR/Owner decision.

**Phase 5 implementation = PASS** khi chạy thật những AC được gắn `Phase 5`, có test, commit, reviewer evidence, Owner sign-off. Screenshot mockup / storybook không thay thế receipt Anvil.

### K. Quyết định còn CHỜ Owner duyệt

- FE-D01: giao diện dark-only ở v1; palette trong mục C.
- FE-D02: default slippage 0.5%, custom Swap 0,1–5% / Liquidity 0,05–5%, cấm 0, > 1% cảnh báo (v2.47, Owner 02/12/2026, theo code `apps/web/src/lib/slippage.ts`), deadline default 5 phút (300 s; Owner 18/11/2026, v2.40 — đổi deadline là đổi calldata nên cần Owner duyệt).
- FE-D03: Quote stale khi có block mới hoặc sau 20 giây (có thể quá bảo thủ ở mạng nhanh; điều chỉnh qua đo đạc, không tự nới lỏng khi không có test).
- FE-D04: tiếng Việt mặc định, thuật ngữ kỹ thuật giữ tiếng Anh; internationalization ngoài phạm vi v1.
- FE-D05: price-impact nếu chưa có thuật toán kiểm chứng thì ghi unavailable, không bịa estimate.

**Tình trạng:** tài liệu thiết kế; chưa có code FE/ảnh mockup thực tế/Playwright results. Cần Owner approve trước khi đặt làm nguyên tắc sản phẩm.

### L. P0-06 — Frontend Engineering & Transaction UX

**Design revision:** P0-06 / v2.5-DRAFT / 13/11/2026. **Assessment:** `PASS_CANDIDATE / OWNER_REVIEW_PENDING` sau document validation; chỉ là design acceptance. §3.A..K, PRD §2, architecture §6, threats §7 và năm ADR **PROPOSED** §8 được bảo toàn. Chương bổ sung này là implementation handoff của UX hiện có, không PRD mới, không cấp quyền scaffold/install/code/spike/deploy. G0A/G0B chưa được duyệt; independent review chưa có. Tất cả scenarios P06-FE bên dưới **TO_BUILD_IN_Pn / NOT RUN**.

#### L.1 Evidence, dependency candidates và compatibility boundary

Preflight khớp checkpoint: workspace `/home/tienm/blockchain/liqsentry`; branch `docs/p0-05-architecture-decisions`, HEAD `a8f10ffcc670e6b382fe1d76782a7e6bf24a7f25`, clean, no remote; Master **2.4-DRAFT / 3.145 dòng**, SHA-256 `820116c951d2cf5a13004bcbe35b9aaf4087514ad327de3944b8d07b61f9377a`. Đã đọc toàn bộ trước sửa. Nhánh P0-06 từ đúng HEAD, không reset/rewrite. Initial branch write gặp read-only `.git` mount; sandbox escalation cho đúng local action được chấp thuận, sau đó tạo nhánh thành công. Không có application source/ABI artifacts/lockfile để chứng minh build compatibility.

**Kiểm tra official sources ngày 13/11/2026:** metadata ở tag cụ thể là SOURCE_VERIFIED cho constraints quan sát được; live docs là DOC_VERIFIED và có thể khác release candidate. Các version dưới đây là **research/compatibility candidates**, không approved dependency lock, không kết luận version đó không có vulnerability. Không chọn tự động `latest`; trước install phải chốt exact patch/transitive graph/integrity/license/known issues và chạy P06-SP01 bằng task riêng.

| Source ID / dependency | Candidate | Official evidence / lý do và giới hạn |
|---|---|---|
| P06-S01 React + ReactDOM | **18.3.1 + 18.3.1**; type packages cùng major, patch cần pin | [React metadata](https://github.com/facebook/react/blob/v18.3.1/packages/react/package.json), [ReactDOM peer](https://github.com/facebook/react/blob/v18.3.1/packages/react-dom/package.json): DOM yêu cầu React ^18.3.1. SPA hiện không cần React 19/RSC; tránh thêm migration khi chưa có yêu cầu |
| P06-S02 wagmi | **2.19.5**; core source trong tag là **2.22.1**, không ép bằng version React package | [React package](https://github.com/wevm/wagmi/blob/wagmi%402.19.5/packages/react/package.json), [core package](https://github.com/wevm/wagmi/blob/wagmi%402.19.5/packages/core/package.json): React ≥18, viem 2.x, Query ≥5, TS ≥5.0.4. Workspace dependencies cần kiểm published resolution/lock; chưa xác minh toàn connectors graph |
| P06-S03 viem | **2.38.5** source candidate | [Tagged source](https://github.com/wevm/viem/tree/viem%402.38.5), [receipt implementation](https://github.com/wevm/viem/blob/viem%402.38.5/src/actions/public/waitForTransactionReceipt.ts), [parseUnits](https://github.com/wevm/viem/blob/viem%402.38.5/src/utils/unit/parseUnits.ts). Chọn 2.x khớp peer; published tarball/integrity chưa đọc được. Root repo engines phục vụ upstream development, không tự suy đó là consumer engine |
| P06-S04 TanStack Query | **5.x**, exact patch **OPEN / P06-SP01** | [Official React installation](https://tanstack.com/query/v5/docs/framework/react/installation) xác nhận React ≥18; P06-S02 yêu cầu Query 5. Cần cho wagmi React query hooks và một cache async chung; không thêm cache server-state thứ hai. Không xác minh được exact patch metadata qua browser nên không ghi patch giả |
| P06-S05 TypeScript | **5.9.3**, strict; target **ES2022**, bundler module resolution candidate | [Tagged metadata](https://github.com/microsoft/TypeScript/blob/v5.9.3/package.json). Đáp ứng peer S02; const ABI inference/typecheck với viem vẫn cần spike. Không coi Vite transpilation là typecheck |
| P06-S06 Vite + React plugin | **7.2.2 + @vitejs/plugin-react 5.1.1** | [Vite metadata](https://github.com/vitejs/vite/blob/v7.2.2/packages/vite/package.json), [plugin metadata](https://github.com/vitejs/vite-plugin-react/blob/plugin-react%405.1.1/packages/plugin-react/package.json): Node ^20.19.0 hoặc ≥22.12.0; plugin chấp nhận Vite ^7. Node candidate **22.x, ≥22.12.0**, exact supported security patch/package-manager pin OPEN; không dùng Node máy hiện tại làm approved toolchain |
| P06-S07 Tailwind CSS + Vite plugin | **4.1.17 + @tailwindcss/vite 4.1.17** | [CSS metadata](https://github.com/tailwindlabs/tailwindcss/blob/v4.1.17/packages/tailwindcss/package.json), [plugin metadata](https://github.com/tailwindlabs/tailwindcss/blob/v4.1.17/packages/%40tailwindcss-vite/package.json): Vite ^5.2/^6/^7. [Browser requirements](https://tailwindcss.com/docs/compatibility): v4 core cần Chrome 111/Safari 16.4/Firefox 128; browser matrix phải chốt/test với Vite/BigInt/wallet, không chỉ CSS |

[Wagmi live installation](https://wagmi.sh/react/installation) và [live TS guidance](https://wagmi.sh/react/typescript) đã ở v3 tại lần đọc; không dùng tên hooks v3 hoặc TS requirement mới để gán semantics cho tag v2.19.5. Runtime adapter dùng API của installed candidate sau typecheck. [Viem simulation docs](https://viem.sh/docs/contract/simulateContract) giải thích read-only simulation; tagged source S03 mới quyết định tham số replacement/timeout của release. Không đưa option `replacement` từ live receipt docs vào 2.38.5 khi tagged parameter type không có field đó.

Không cần ethers song song, global Redux cho on-chain cache, custom wallet kit, arbitrary connector SDK, hoặc AMM SDK chỉ để tạo quote. Injected EIP-1193 connector là baseline candidate; WalletConnect/project keys/extra chains chỉ bổ sung khi có use case và review. Router/PosM encoding có thể dùng viem với exact official tuple đã review; Uniswap SDK encoder nếu dùng phải pin/review riêng, chứng minh tương thích `minHopPriceX36`/actions ở ADR-0004. **Không có SDK package version nào được coi VERIFIED ở P0-06**. Routing library/test runner patches cũng phải được chọn khi scaffold có quyền; route contract không phụ thuộc lựa chọn đó.

*(P7-F5D, 16/12/2026: bảng và đoạn trên là ứng viên dependency P0-06 ngày 13/11/2026, giữ làm hồ sơ. Web đã ship không dùng wagmi, TanStack Query hay Tailwind, nên `WagmiProvider`/`QueryClientProvider` ở L.2 cũng chỉ là thiết kế ứng viên; stack thật ở §11.28 và `apps/web/package.json` (OWN-D16-04).)*

#### L.2 Module boundaries, providers và security authority

Giữ folder proposal §3.D; dưới đây là trách nhiệm cụ thể, chưa tạo files. Feature UI → application orchestration → shared domain/chain adapters; shared không import features; pure domain không import React, wallet hoặc API client.

| Boundary dự kiến | Trách nhiệm / input → output | Không được làm |
|---|---|---|
| `app/`, `shared/config/` | Validate build/public config + approved manifest §8.5.3; routes, AppShell, WagmiProvider và QueryClientProvider với singleton instances; explicit read chain | Không chứa secret; mọi VITE env là public. API/env không được tự thay contract address, chain hoặc policy |
| `features/wallet/` | Connection/reconnection, selected account/chain, session generation; EIP-1193 changes → invalidate review | Không lưu key/seed; backend không có wallet client/signer. Không auto switch chain hoặc mở signing khi reconnect |
| `shared/chain/manifest`, clients | Validate chain/session/code/links/key; immutable public client mỗi original chain/deployment, wallet client chỉ khi user action | Không chọn receipt client theo wallet active network; chainId đơn lẻ không phân biệt Anvil reset |
| `shared/chain/abi`, adapters | Future generated const ABIs, typed read/simulate/encode/decode; token/Permit2/Router/PosM/Quoter/StateView/oracle adapters | Không bịa custom hook ABI/collect ABI; không components encode arbitrary bytes hoặc dùng `as any` che tuple mismatch |
| `shared/lib/amounts`, domain | Strict string parsing, bigint units/bounds, rational price/tick/LP math, typed errors; deterministic input → result | Không Number token accounting, display → calldata, x*y=k lab → v4 quote |
| `features/swap/quote` | Snapshot + Quoter/StateView/oracle observations → bound estimate/freshness; dedup/abort/request generation | Không backend quote làm execution authority; không coi Quoter là full-fill/execution proof |
| `shared/chain/approvals` | Per-token/per-spender two-layer read, sequential approval jobs, cap/expiry/revoke explanation | Không cache cũ làm authority, unlimited default, tự tăng quyền hoặc tạo permit signature v1 |
| `shared/chain/transactions` | Intent builder, simulation/review binding, one explicit wallet request, durable public job metadata, receipt/effect/canonicality observers | Không mutation auto-retry/resubmit; component mount/effect, Query retry hay StrictMode không được gửi tx |
| `features/liquidity/` | Pool/range/position DTO, verified ownership, action plan, fee/principal estimates; reuse approval/job engine | Không swap/oracle preview gate direct exit; API ownership không cấp quyền |
| `features/activity/`, portfolio adapter | P5 verified local receipt/NFT inventory; P6 API schema validation + watermark/cursor/provenance | Không ERC-721 enumeration giả; không gọi local pending jobs là indexed history |
| `features/guard/`, `features/lab/` | Guard read-only preview; Lab recorded local evidence, expected/actual/commit display | Lab không import signing/orchestration entry point hoặc có live-run transaction CTA |
| `shared/ui/`, error boundary | Accessible fields/dialog/status, neutral errors, source labels; nhận view models có status | Không swallow domain failure thành empty/success; rendering error không làm mất pending-job observer |

```mermaid
flowchart LR
    UI["Existing screens and accessible components"] --> APP["Intent and transaction coordinator"]
    APP --> DOM["Pure bigint domain and typed adapters"]
    DOM --> RPC["Manifest-bound public clients"]
    APP --> WAL["Wallet request after explicit review"]
    RPC --> OBS["Original-chain receipt and effect observer"]
    OBS --> UI
    API["Read-only API with provenance - P6"] --> CACHE["Validated Query cache"]
    RPC --> CACHE
    CACHE --> UI
    LAB["Recorded local Lab evidence - P6"] --> UI
```

Query chỉ quản lý asynchronous read data; reducer/coordinator quản lý intent, approval steps và transaction job. Không dùng `isSuccess` của write mutation làm trade success. Abort/cancel read không đảm bảo remote đã dừng, nên reducer vẫn kiểm generation/digest trước nhận response. Double-submit lock lấy **đồng bộ trước** async wallet call, theo session+intent+operation; giữ khóa khi broadcast outcome unknown. Nhiều tab có thể dùng advisory broadcast/Web Locks sau spike, không tuyên bố lock FE ngăn mọi duplicate từ ví/app khác.

#### L.3 Data contracts và source-of-truth separation

Đây là app-level record requirements, **không ABI hoặc JSON API đã triển khai**. Addresses/hashes validate runtime bằng viem và allowlist, branded types sau validation; TypeScript template strings không tự kiểm checksum/length/code. Bigints JSON thành canonical base-10 strings; chainId/tick/decimals có thể là safe bounded integer types tại SDK boundary, không giá/token integer qua float.

| Data class | Authority / required provenance | Cache/usage rule |
|---|---|---|
| On-chain source of truth | Token balances/allowances, PosM owner/operator/L, manager pool state, receipt/logs tại canonical block | Protocol runtime enforce; client nhận chúng qua RPC có trust assumption. Contract/receipt thắng API và local intent |
| RPC-derived state | Quote/simulation/guard preview, computed growth/price, confirmation count; chain/block number+hash/time, method/source | Là observation/derivation, không authority mới. Mixed block hoặc RPC mismatch → stale/unavailable |
| Indexer-derived data | Inventory candidates, activity/metrics/attribution, dataset revision/indexedBlock+hash/head/methodology | Eventual consistency; re-read chain trước tài chính/auth; không nguồn success độc lập |
| Cached frontend data | Last observation, fetchedAt monotonic age, status, request key/revision | Cache không nâng freshness/authority; offline hiển thị timestamp/source, disable new dependent signing |
| User-entered intent | Raw decimal string/mode/range/slippage/deadline/beneficiary | Chưa là state chain/quote; giữ input khi error, clear derived validity khi thay đổi |

| Conceptual record | Required fields / invariant |
|---|---|
| `DeploymentContext` | chainId, environment, genesis/session fingerprint, deploymentId, manifest/schema/config/ABI digests, manager và complete PoolKey/PoolId; verified readiness hoặc typed reason unavailable |
| `WalletSession` | account, connector identity, walletChainId, connection state, generation; account/network/config change tăng generation dù account string quay lại giá trị cũ |
| `IntentSnapshot` | intentId/revision/digest, deployment context, session generation, caller/payer/recipient, action/mode, token addresses/exact raw amount hoặc tokenId/ticks/deltaL, slippage/bounds, **absolute deadline + anchor**; không trộn field của revision khác |
| `QuoteObservation` | requestId, intent digest, amount estimate(s), Quoter/PoolKey, block number/hash/timestamp, observedAt, fee/impact provenance hoặc unavailable reason, expiry/freshness; `estimated` luôn tách `settled` |
| `ApprovalObservation` | chain/deployment/block context, owner/token, layer, approved spender/transaction target, required cap, observed amount, expiration hoặc none, validity và last approval/revoke job refs |
| `ExecutionReview` | intent/quote/allowance observations, decoded command/action summary, to/data/value digest, limits/deadline, gas estimate/time, simulation context/result; thay bất kỳ field liên quan → invalid |
| `TransactionJob` | jobId, operation (approval1/approval2/revoke/swap/LP), original context/from, submitted-at/head, intent and expected-call digest, expected to/data/value, known nonce và hashes lineage; hash/nonce có thể **unknown** nếu wallet response mất; receipt/effect verification/finality/indexer status là fields riêng |
| `SettledResult` | canonical receipt identity/status, matched request/pool/emitter, actual token effects với evidence refs hoặc unknown, NFT/L changes, receipt confirmations; không copy quote sang actual |
| `PortfolioSnapshot` | supported manager/pool, owner/tokenIds verified tại block, discovery method/range coverage, L/ranges, principal/fees estimates tách; partial/unknown không đồng nghĩa zero positions |
| `IndexerEnvelope` | chain/deployment/manager/pool scope, rows cùng watermark, indexedBlock/hash, observedHead, datasetRevision/asOfHash, sync/finality policy, provenance/generatedAt; wire schema/endpoints/cursors **P0-07 pending** |

Job metadata khôi phục sau reload có thể lưu local public fields/hash/digest, schema/version và retention policy còn FE-D08; không raw signed tx/permit/secret RPC URL/private key. App phải validate lại context/chain sau restore, resume **observation only**. Mất metadata không được tự dựng success; người dùng có thể xem hash explorer hoặc resume checking. Theo dõi job không có nghĩa vẫn yêu cầu connected wallet.

#### L.4 Screen-to-engineering mapping — giữ IDs/routes/visual §3.A..K

Hai bảng sau là một mapping theo PG ID; không thêm màn hình. Read-only = không có wallet request, dữ liệu vẫn mang provenance; mở dialog review/status trong màn hình sẵn có không tạo route mới.

| Screen ID / goal / phase | Components hiện có và data requirements | Contract/API dependencies | Transaction capability / read-only |
|---|---|---|---|
| PG-01 `/swap`: bán/mua exact amount; **P5** | AmountField/Pair/Mode, QuoteCard, GuardCard, ApprovalSteps, ReviewDialog, TransactionStatus; balances/gas, quote/block, fee/impact, bounds/deadline, L1/L2 | C08/09/10/11/12 + C02/C04; C05/06 preview P4; API không bắt buộc | Approve/revoke/swap sau validation; disconnected/wrong chain vẫn xem pool/demo context, quote chỉ nếu adapter hỗ trợ read không account; không ký |
| PG-02 `/liquidity`: tìm pool/vị thế; **P5** | PoolSummary, LPPositionCard, discovery coverage, owner/L/range/fees snapshot | StateView/PosM + receipt/Transfer scan P5; indexed candidates **P6** | Navigate New/Detail; list không tự mutation. Disconnected xem pool, không gán ownership hoặc đưa zero thay missing inventory |
| PG-03 `/liquidity/new`: tạo LP NFT; **P5** | RangePresetSelector/AmountFields, ticks/price orientation, explicit L/principal max0/max1, approvals/review/status | Initialized supported pool, TickMath-compatible math/PosM/Permit2, token balances | Mint position qua PosM; không permissionless pool factory/init UI. Chưa initialized: thông báo fixture/deployment chưa sẵn, không tự initialize |
| PG-04 `/liquidity/:tokenId`: quản lý/thoát; **P5**, richer history **P6** | Owner/operator/beneficiary, tick/L, principal vs fees, amount estimates, action review/status | PosM authorization/identity, StateView growth, tokens/Permit2 nếu spend; API lịch sử optional P6 | Increase/decrease/collect/close theo §L.8; invalid owner/operator policy → view only. Oracle/API outage không tự disable direct exit |
| PG-05 `/activity`: xem indexed evidence; **P6** | Activity rows, filters/cursor, source/finality/sync badges, explorer; wallet match roles/coverage | P0-07 validated read API + §6.9 canonical indexer | Read-only. P5 chỉ shell nói chưa có indexer; local receipt panel PG-01/04 riêng, không synthetic history |
| PG-06 `/guard`: hiểu preview/policy/limits; **P5**, historical stats **P6** | GuardStatusCard, oracle source/u/age/block, canonical price/deviation/LP tier/protocol split, limitations | C05/06/12 cùng block và manifest policy; historical API P6 | Read-only, không admin setter/recovery trade CTA. Preview không authorize swap và không gắn SAFE |
| PG-07 `/lab`: đối chiếu scenarios; **P6** | ScenarioResult, fixture/commit/environment/expected/actual/commands/log refs, unknown/failed/unrun | Recorded isolated Anvil evidence FR-018/ADV-036; không wallet client | Read-only evidence, không auto-run dangerous tx hoặc wallet sign. Runner không nối vào product UI |
| PG-08 `*`: phục hồi điều hướng; **P5** | 404 + liên kết Swap, active pending-job indicator nếu có | App router only | Read-only; unknown route/tokenId string không được encode thành tx |

| Screen | Loading / empty | Error | Measurable acceptance / references |
|---|---|---|---|
| PG-01 | Skeleton quote/balance từng vùng, CTA disable; empty input/zero balance có copy riêng | Invalid amount, wrong network, quote/oracle/RPC/allowance/lifecycle errors §L.10 | Raw review=calldata, two modes đúng limits, receipt/effect mới success, no duplicate; FR-001..008/015; FE-AC-02..09/11/15 |
| PG-02 | Loading discovery khác không có NFT; zero verified positions → New link; partial scan luôn báo coverage | RPC limit/ownership/read failure hiển thị partial/unavailable, retry read | Không fake enumeration/TVL/APR; mỗi detail revalidate owner/pool; FR-009..011/019; FE-AC-10 |
| PG-03 | Loading pool/range/estimates; chưa pool/L không khả dụng → explain fixture not ready | Ticks/spacing/domain/balance/caps/simulation reject tại field+summary | Mint receipt + correct NFT owner/L/ticks + spend bounds; FR-002/006/007/009; FE-AC-03/06/10 |
| PG-04 | Skeleton identity trước actions; L=0 là empty position có semantics riêng, burned/nonexistent khác zero L | Authorization race, principal bounds, unavailable accounting, collect empty; không fallback thành owner | Auth và beneficiary đúng, net-credit increase, principal minima, burn proof, exit oracle outage; FR-010/011/012; FE-AC-10 |
| PG-05 | Loading page, empty **indexed scope** nêu watermark; không kết luận không có pending tx | Indexer lag/needsResync/offline/stale cursor → badge và refresh snapshot | Rows/watermark cùng revision, no double count/false identity, receipt chưa indexed được label; FR-016/017/019; FE-AC-12 |
| PG-06 | Loading source; unavailable không phải 0 bps/fresh; no history trước P6 | Invalid source/time/domain/RPC → unavailable với last observed context | Source/age/preview visible, actual total fee không nhầm LP fee, limitations luôn findable; FR-012..015/019; FE-AC-11 |
| PG-07 | Loading evidence; missing/unrun → NOT RUN, không PASS | Fixture/commit mismatch và failed output giữ rõ trạng thái | ≥5 local scenarios có expected/actual/commit; sign/send request count=0; FR-018/021; FE-AC-13 |
| PG-08 | Không cần financial skeleton; unknown link có đường quay lại | Router rendering boundary có retry navigation | Không mất job đã submitted khi đổi route; NFR-03/04; FE-AC-01/14 |

Mọi PG dùng banner UX-013, 360/390/768/1024/1440px, keyboard/focus/labels/error announcement §3.C/H/I. Approval/review dialog giữ focus trap/return focus/Escape khi chưa ký; đóng dialog không hủy transaction đã gửi. `aria-live=polite` cho status, assertive cho blocking form error; tránh announcement mỗi poll. Full amount/spender/chain/deadline có thể mở rộng/copy, không chỉ nhãn rút gọn; source technical details ở disclosure không cản user review giới hạn tài chính.

#### L.5 Swap orchestration — exact-input và exact-output

**Entry invariant:** chỉ một supported single-hop pool của manifest; WETH ERC-20 và MockUSDC, `value=0`, caller=payer=recipient theo ADR-0004 proposal. Không ETH wrap UI/arbitrary recipient/commands/permit extension. P2/P4 source/runtime proofs P05-T09/10/11 là dependency bắt buộc của thực thi, không được fake bằng quote/mock success.

| Step | Exact-input engineering action / observable gate |
|---|---|
| EI-01 | Giữ input dạng string; strict parse §L.9, amountIn>0/cap, WETH18/MockUSDC6 từ validated manifest; lỗi không tạo quote/sign |
| EI-02 | Capture session/deployment generation; validate wallet chain, full key/code/links và token decimals; manifest mismatch block financial signing |
| EI-03 | Read token balance cùng context, ETH gas balance riêng; đủ amountIn không đồng nghĩa đủ native gas. `Max` chỉ theo raw ERC-20 balance, không trừ gas bằng token units |
| EI-04 | Chọn PoolKey/zeroForOne từ token address ordering; no routing search, no baseline-key substitution; uninitialized/unsupported → unavailable |
| EI-05 | Debounce/issue Quoter eth_call tại block B; read StateView/guard context cùng B; requestId/digest phải còn current khi trả về |
| EI-06 | Validate quote raw outputs/casts, freshness/canonical block; pool/quote errors dừng, không fallback lab curve |
| EI-07 | Display estimated input/output; predicted LP tier và total/protocol fee tách, gas estimate riêng; executed fee unknown trước receipt. Không cộng phí lần hai vào quote đã bao gồm phí |
| EI-08 | Price impact theo rational model bên dưới, có source/method; chưa kiểm chứng → unavailable, không 0% |
| EI-09 | User chọn slippage/duration theo policy đã chốt theo code (v2.48: Swap 0,1–5%, Liquidity 0,05–5%, `apps/web/src/lib/slippage.ts`; deadline 300 s); compute minOut=floor(quotedOut×(10000−s)/10000)>0, deadline anchored absolute từ block time; review không dùng rounded display |
| EI-10 | Read L1 token.allowance(owner,Permit2), L2 Permit2.allowance(owner,token,Router): amount và expiration; cap=amountIn cho proposal hiện tại |
| EI-11 | Thiếu quyền → explain từng lớp/token/spender/cap/expiry/exposure/revoke; submit từng tx chỉ qua explicit review. Không dùng PoolManager làm spender |
| EI-12 | Mỗi approval wait original-chain receipt+canonicality và read-back đúng allowance; reverted/replaced/unknown không nhảy sang swap. Giữ approved permission đã mined ngay cả khi user dừng flow |
| EI-13 | Sau approvals re-read balance/L1/L2/session; **fresh quote** và recalc bounds, giữ absolute deadline đã review. Thay limit hoặc cap cần user review mới; không auto top-up/extend |
| EI-14 | Simulate **full exact Router execute** với account/to/data/value/deadline/bounds của intent; gas estimate của Router khác Quoter gas và approvals. Revert decode/unknown → không ký |
| EI-15 | Render review: exact amountIn, estimatedOut/minOut, spender layers, recipient, chain/pool, fee/gas estimates, slippage/deadline, quote block/age và limitations; bind simulation/review digest |
| EI-16 | Ngay trước wallet request kiểm generation, latest observed block/quote/allowances/expiry và gas; stale → invalidate/requote/simulate/review. Lấy submit lock; wallet sign/send **một lần** theo user action |
| EI-17 | Prompt mở: SIGNATURE_REQUESTED, chưa có hash chưa SUBMITTED. Reject explicit → CANCELLED; session đổi thì cảnh báo prompt cũ, không hứa app đóng được prompt; nếu vẫn broadcast phải track actual request |
| EI-18 | Hash → SUBMITTED/PENDING với original chain/from/request/known nonce, explorer link; verify returned tx khi đọc được. Timeout sau send → ambiguous/unknown, không tự gửi lại |
| EI-19 | Receipt success+canonical block+intended call/effects verified mới trade success: fixed input consumption, output≥minOut và đúng beneficiary; hash, approval hoặc simulation không đủ. Amount thiếu attribution → actual unknown |
| EI-20 | Refresh balances/allowances/pool/positions/fees/quote; riêng job hiển thị receipt/finality/indexer sync. P5 không chờ API; P6 reconcile indexed rows theo canonical identity, không chèn success/failed swap giả |

**Exact-output (EO-01..08)** dùng cùng EI validation/lifecycle với khác biệt bắt buộc:

1. **EO-01:** input field là requested output raw>0, validate output decimals/cap; không parse thành tokenIn units khi đảo pair/mode.
2. **EO-02:** Quoter estimatedIn chỉ là estimate; `maxIn=ceil(estimatedIn×(10000+s)/10000)` bằng integer; range-check cả maxIn. Balance/allowances phải đủ **maxIn**, dù estimate thấp hơn.
3. **EO-03:** L1/L2 approval caps theo maxIn; re-quote sau approval có thể làm maxIn tăng: nếu vượt cap thì trở lại approval review, không giảm output hoặc nới quyền tự động. Existing larger cap được hiển thị là exposure còn lại.
4. **EO-04:** Review requested output, estimated input và maximum input là ba giá trị riêng. Full Router simulation phải kiểm full-fill, không dùng successful Quoter call làm chứng cứ fill.
5. **EO-05:** Encoder giữ plan ADR-0004 `SWAP_EXACT_OUT_SINGLE → SETTLE_ALL(input,maxIn) → TAKE_ALL(output,target)`, no allow-revert, deadline overload. Runtime short output phải revert; cần P05-T10 trên graph thực.
6. **EO-06:** Semantics hiện đề xuất chỉ pull actual input debt: `unusedBudget=maxIn−actualSpent` là **ngân sách chưa tiêu**, không token refund. Không transfer toàn maxIn trong flow này. Nếu một future plan pre-fund/sweep có refund thì phải đổi ADR, trace recipient và verify refund riêng trước hỗ trợ; v1 không tự thêm.
7. **EO-07:** Sau canonical receipt verify actualSpent≤maxIn và actualReceived≥target theo source semantics; không copy estimatedIn/target sang actual. Standard zero-delta fixture kỳ vọng target đúng, assertion full-fill dùng ≥ theo ADR-0004; excess không bị ẩn nếu có evidence.
8. **EO-08:** Refresh permissions đã tiêu/expiry, actual balances và indexed status riêng; leftover allowance không được gọi là token được hoàn. Failed tx không đổi token execution state nhưng gas/nonce/earlier approvals vẫn còn.

**Price-impact contract (FE-D05 / REQUIRES_SPIKE P06-SP02):** reference là same-block **pool mid price** theo ADR-0002 orientation, không ETH/USD oracle và không post-swap spot. Với quoted raw in I/out O và decimals di/do, mid human out-per-in rational r=n/d, ratio `execution/mid=(O×10^di×d)/(I×10^do×n)`. Candidate signed adverse impact bps=`ceil((1−ratio)×10000)` cho tỷ lệ adverse dương; favorable hiển thị signed relation theo math, không clamp giấu. Định nghĩa candidate này **bao gồm fee**, phải ghi rõ; price movement loại fee hoặc terminal spot change là metric khác, không thay label. Exact-out dùng estimatedIn và targetOut; adapter cần chứng minh full quote trước đưa estimate đáng tin. Chưa verify fee/tick/quote parity thì cả metric và fee token amount unavailable; không disable LP exit chỉ vì thiếu impact. Swap quote/raw limits vẫn dựa Quoter/runtime bounds, không dựa impact model.

#### L.6 Approval state machine — hai lớp độc lập và hiệu lực hiện tại

L1 `(chain,deployment,owner,token,Permit2)` và L2 `(chain,deployment,owner,token,Router|PosM)` là records riêng; LP có thể có hai token×hai layers. ERC-20 amount không có expiration mặc định; Permit2 amount **uint160** và expiration **uint48 Unix seconds** là hai điều kiện độc lập. NFT operator authorization là quyền khác, không suy từ token allowance.

`ApprovalStepStatus` dưới đây là trạng thái xử lý/quan sát; `effectiveValidity=SUFFICIENT|INSUFFICIENT|EXPIRED|UNKNOWN` được tính lại từ canonical chain read với required cap và deadline. **CONFIRMED lịch sử của tx không chứng minh quyền hiện còn đủ.** Existing sufficient read cũng có thể CONFIRMED với evidenceKind=read, không bịa approval receipt. UNKNOWN/expired/insufficient luôn ngăn bước spend mới.

| State | Enter / source | UI / next transition |
|---|---|---|
| NOT_REQUIRED | Action không cần token spend, token component max=0, hoặc approval layer không thuộc selected verified plan | `Không cần cấp quyền cho thao tác này`; không wallet request. Layer thật đang đủ dùng CONFIRMED/read, không giấu existing exposure |
| REQUIRED | Fresh read thiếu cap; không còn quote/cap binding hợp lệ phải validate lại trước prompt | `Cần cấp quyền [token] cho [spender] tối đa [cap]`; user review → SIGNATURE_REQUIRED hoặc PENDING khi đã có hash |
| SIGNATURE_REQUIRED | Wallet confirmation chưa có hash cho on-chain approval tx; purpose=approvalTransaction | `Xác nhận giao dịch cấp quyền trong ví`; reject→REQUIRED+cancelled job. Đây **không** EIP-712 permit; v1 không tạo permit signatures. Nếu future permit purpose được thêm cần ADR/replay suite riêng |
| PENDING | Approval/revoke hash submitted, chờ original-chain receipt | `Đang chờ xác nhận cấp/thu hồi quyền`; block next spend; replacement/unknown theo §L.7; không gửi layer kế tiếp song song |
| CONFIRMED | Canonical receipt success **và read-back** hoặc fresh existing allowance read đủ | `Quyền hiện đủ tại block #B`; chỉ chuyển tiếp sau kiểm cả layers/session/quote; re-read có thể sang REQUIRED/EXPIRED/REVOKED/UNKNOWN |
| REVERTED | Approval job canonical receipt status0 | `Cấp quyền thất bại; giao dịch swap chưa gửi`; read lại existing allowance trước retry có review, không assume=0 |
| EXPIRED | L2 observation time>expiration hoặc không còn đủ review horizon theo approved expiry policy | `Quyền Permit2 hết hạn/cần làm mới thời hạn`; refresh/review intent+new approval. Equality vẫn runtime usable, không promise sẽ mined kịp |
| REVOKED | Verified zero allowance và revoke evidence cho đúng layer; external zero không biết nguyên nhân thì REQUIRED/observedZero | `Đã thu hồi lớp [L1/L2] tại block #B`; hiển thị quyền lớp khác còn lại, không toàn-system revoked |
| UNKNOWN | RPC/read/manifest/session/canonicality mismatch hoặc send outcome chưa xác định | `Chưa xác minh được quyền`; retry read/original-chain observation, tuyệt đối không assume allowance đủ |

**Transitions:** fresh read → REQUIRED/CONFIRMED/EXPIRED/NOT_REQUIRED; REQUIRED → SIGNATURE_REQUIRED → PENDING → CONFIRMED hoặc REVERTED; PENDING có unknown/replacement/reorg theo job machine; bất kỳ current observation nào bị session/config invalidated → UNKNOWN, rồi re-read. Revoke cũng là job có explicit review/hash/receipt; REVOKED chỉ sau xác minh. Approved receipt reorged → UNKNOWN và observer tiếp tục, không giữ quyền hợp lệ từ orphaned block.

**Spend gate:** ngay trước simulation/sign, fresh L1/L2 cho đúng owner/token/spender, amounts≥reviewed cap và L2 còn hiệu lực theo approved review horizon. Proposal ARC-D04 expiration=absolute deadline; expiry/confirmation timing cần Owner disposition, không tự thêm unlimited/safety buffer. Với external revoke sau read, simulation/runtime có thể reject; FE không thể bảo đảm không race. Nếu user revoke L1 rồi re-enable, L2 cũ còn hạn có thể hoạt động lại: review phải nói rõ.

| Incident | Required recovery / user explanation |
|---|---|
| Đổi account hoặc chain sau approval | Invalidate current plan/session; pending approval job tiếp tục chain/owner gốc. Ví mới đọc lại cả layers, không inherit quyền ví cũ |
| Approval replacement | Same intent chỉ khi to/data/value/token/spender/cap/expiry khớp; đọc receipt replacement và allowance. Different intent/cancel không chuyển sang swap |
| Revoke từ app khác / cap đã tiêu | New block/review/receipt invalidates allowance; đọc lại. Đủ lần trước không đủ lần này; no auto top-up |
| Quote stale khi approval pending | Giữ approval job độc lập; sau receipt re-quote/simulate/review; cap mới thiếu thì approval review mới, deadline không tự kéo dài |
| Spender/target khác manifest | INVALID_SPENDER/MANIFEST_MISMATCH; chặn cả approval và execution, không cho API/error text override address |
| Metadata không đáng tin / decimals mismatch | Symbol/name render escaped, bounded text; token address/chain là identity, decimals phải khớp 18/6 manifest+read. Không sign nếu mismatch |
| Existing amount lớn / revoke race | Hiển thị observed exposure riêng required cap, giảm/revoke là giao dịch riêng. Proposed nonzero update dùng revoke-to-zero/read/set; spend trước revoke không hồi tố |

Approval UI mô tả **“Cho phép Permit2 sử dụng token”** (L1) rồi **“Cho phép Router/PositionManager sử dụng tối đa … qua Permit2 đến …”** (L2). Hiển thị chain, token address, tx target, approved spender, cap raw/full display, expiry/none, gas và path thu hồi. Revoke controls nằm approval disclosure trên màn hình hiện có; không tạo trang permissions mới. `Approval thành công` luôn kèm `Swap/LP chưa thực hiện` cho tới job tài chính riêng thành công.

#### L.7 Transaction lifecycle, receipts, recovery và reorg

`TxFlowState` là view aggregate cho intent; mỗi approval/revoke/swap/LP có `TransactionJob` riêng dùng cùng receipt observer. Approval aggregate không che trạng thái từng tx. VALIDATING/QUOTING/READY_TO_SIGN chỉ là pre-broadcast; submission outcome có thể unknown **không hash**, vì wallet/RPC có thể gửi rồi mất response.

| State | Enter / source and transition | User-facing message | Retry / recovery policy |
|---|---|---|---|
| IDLE | Chưa intent hợp lệ, reset hoặc preflight error đã trả về | `Nhập thông tin để tiếp tục` + typed field error nếu có | Sửa input → VALIDATING; không tự send |
| VALIDATING | User intent/session change; manifest/amount/balance/auth reads | `Đang kiểm tra ví và dữ liệu` | Read retry có giới hạn; invalid→IDLE+error; valid→QUOTING |
| QUOTING | Quoter/LP estimate + bound calculation đang chạy | `Đang cập nhật ước tính` | Only latest request; error→IDLE+error; fresh→APPROVAL_REQUIRED hoặc simulation/review READY_TO_SIGN |
| APPROVAL_REQUIRED | Current spend gate thiếu một layer | `Cần cấp quyền token trước khi giao dịch` | Explicit approval review; reject không gửi swap; stale→VALIDATING/QUOTING |
| APPROVAL_PENDING | Có approval job đang wallet request/submitted/pending; xem substate riêng | `Đang chờ cấp quyền; swap chưa gửi` | Receipt/read-back mỗi step; xong→VALIDATING→QUOTING, không skip fresh simulation/review |
| READY_TO_SIGN | Fresh observations, approved policy, full-request simulation và user review bound cùng digest | `Kiểm tra giới hạn rồi xác nhận trong ví` | Any input/account/chain/block/TTL/expiry change→invalidate→VALIDATING/QUOTING; click explicit→SIGNATURE_REQUESTED |
| SIGNATURE_REQUESTED | Wallet request đang mở; known original session/request frozen | `Đang chờ bạn xác nhận trong ví` | Reject explicit→CANCELLED; hash→SUBMITTED; disconnect/timeout ambiguous→DROPPED_OR_UNKNOWN. Không auto re-open prompt |
| SUBMITTED | Wallet trả hash của actual send, job bound original context | `Đã gửi, chưa xác nhận trên blockchain` | Persist public job; read tx/from/nonce/call identity khi có; start observer→PENDING; mismatch flag verification unknown |
| PENDING | Known hash/nonce chưa có canonical receipt hoặc cần inclusion observations | `Đang chờ xác nhận trên [mạng gốc]` | Poll/read retry bounded; network/account change không đổi job client; receipt→CONFIRMED/REVERTED hoặc verification unknown; timeout→DROPPED_OR_UNKNOWN |
| CONFIRMED | Canonical receipt status success và intended-call/effect verification VERIFIED; amounts verified khi evidence đủ | `Đã xác nhận trên blockchain — N xác nhận` + amounts/provenance | Refresh reads; separate policy/finality/indexed states; canonical mismatch→REORGED. Không tự gửi lại action đã thành công |
| REVERTED | Canonical receipt status0 của financial job | `Giao dịch thất bại trên blockchain; phí mạng có thể đã tiêu` | Decode reason nếu có; permissions trước đó còn. User sửa/re-quote/simulate/review tạo **intent mới**, không replay mù |
| REPLACED | Canonical same-from/nonce replacement được quan sát; store both hashes | `Giao dịch đã được thay thế` + explorer lineage | Same to/input/value+intent→theo replacement result (success/revert); different intent→job gốc REPLACED/effect not executed, không trade success; unknown relationship giữ unknown |
| CANCELLED | Explicit reject trước broadcast hoặc canonical cancellation replacement đã verify | `Bạn đã hủy yêu cầu ký` hoặc `Giao dịch hủy đã được xác nhận` | Cancellation requested nhưng chưa mined vẫn pending/unknown; new user intent chỉ sau outcome clarified, fresh review |
| DROPPED_OR_UNKNOWN | Timeout/not found, send response mất, nonce slot chưa rõ hoặc receipt success thiếu intent/effect proof | `Chưa xác định kết quả; kiểm tra lại trước khi gửi giao dịch mới` | Resume original-chain checking; hash optional, nonce **chưa biết** không tự đoán từ next pending nonce. Không kết luận dropped từ timeout; không auto resubmit |
| REORGED | Receipt blockHash không còn canonical, head regression hoặc branch replaced | `Xác nhận trước không còn trên nhánh hiện tại; đang kiểm tra lại` | Retract success/actual projections/confirmations; re-observe hashes/nonce original chain→PENDING/CONFIRMED/REVERTED/REPLACED/UNKNOWN; không tự broadcast |

Chuẩn hóa state liệt kê **15 tên** trên bao phủ toàn semantics yêu cầu; §3.E subset cũ được map: awaitingApproval→APPROVAL_REQUIRED/PENDING; awaitingSignature→SIGNATURE_REQUESTED; confirming→PENDING; failed→typed preflight error hoặc DROPPED_OR_UNKNOWN tùy đã có khả năng broadcast. Không map RPC timeout thành REVERTED. REPLACED có thể là transient lineage event với same-intent hoặc terminal original-job outcome nếu khác intent; observer replacement vẫn độc lập.

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> VALIDATING
    VALIDATING --> QUOTING
    QUOTING --> APPROVAL_REQUIRED
    APPROVAL_REQUIRED --> APPROVAL_PENDING
    APPROVAL_PENDING --> VALIDATING
    QUOTING --> READY_TO_SIGN
    READY_TO_SIGN --> QUOTING: stale or changed review
    READY_TO_SIGN --> SIGNATURE_REQUESTED: explicit confirmation
    SIGNATURE_REQUESTED --> CANCELLED: explicit rejection
    SIGNATURE_REQUESTED --> SUBMITTED: hash returned
    SIGNATURE_REQUESTED --> DROPPED_OR_UNKNOWN: ambiguous send
    SUBMITTED --> PENDING
    PENDING --> CONFIRMED: canonical receipt and verified effect
    PENDING --> REVERTED: receipt status zero
    PENDING --> REPLACED: mined same nonce
    REPLACED --> CANCELLED: verified cancellation
    REPLACED --> CONFIRMED: same intent verified success
    REPLACED --> REVERTED: same intent reverted
    REPLACED --> REORGED: orphaned replacement receipt
    PENDING --> DROPPED_OR_UNKNOWN: bounded wait or uncertain effect
    DROPPED_OR_UNKNOWN --> PENDING: resume observation
    CONFIRMED --> REORGED: orphaned block
    REVERTED --> REORGED: orphaned block
    CANCELLED --> REORGED: orphaned cancellation receipt
    REORGED --> PENDING
```

Diagram là happy/recovery edges, bảng định nghĩa thêm validation/read errors, unknown và session invalidation; không tự auto-sign theo edge. REFRESH_QUOTE là read-side event, không transaction mới. Trong wallet prompt, nếu block/quote hết fresh thì FE báo điều đó và không tạo request mới; calldata đã gửi ví không sửa được. Nếu ví broadcast thì track actual request với signed runtime min/max/deadline; không tuyên bố có thể revoke chữ ký đã gửi. Runtime bounds mới enforce khi mined; pre-sign simulation không guarantee.

**Receipt verification contract:** (1) đúng original chain/deployment và canonical block number/hash; (2) actual tx from/to/input/value/nonce khớp frozen call hoặc verified same-intent replacement; (3) receipt.status=success; (4) pool/emitter/token transfers/NFT action phù hợp supported plan và recipient; (5) enforce amount/L/NFT postconditions theo evidence có được. Status success thiếu proof thì panel chỉ ghi `Receipt thành công; kết quả thao tác chưa xác minh`, effect=UNKNOWN/FAILED, aggregate DROPPED_OR_UNKNOWN; **không success toast swap/LP**. Receipt amount evidence thiếu nhưng intended action đã verified có thể show confirmed action với actual amounts=unknown; không điền quote vào chỗ trống. Public chain không lấy balanceOf cuối N−1/N làm per-tx delta; isolated local fixture mới có controlled pre/post assertions.

**Replacement detector:** viem 2.38.5 `onReplaced` hỗ trợ repriced/replaced/cancelled nhưng cần original transaction được quan sát để tìm from/nonce; nếu node quên hash trước lần read thì SDK không phải universal recovery. Save actual nonce khi đọc được, dùng bounded original-chain block/nonce investigation từ submission head nếu cần; không có standard RPC đảm bảo lookup nonce slot mọi node. Library reason là hint, app so full to/input/value/identity và canonical receipt trước label. Fee-only speed-up giữ intent, khác calldata/cap/recipient/deadline không giữ. Request gửi từ smart wallet không được auto gán tx.from=beneficiary; unsupported signing semantics → unavailable/explicit spike.

**Confirmation/finality:** source candidate SDK default 1 confirmation là inclusion observation, **không Owner policy**. FE proposal: hiển thị observed inclusion N≥1 với verification ngay, badge `đang chờ policy confirmations` cho đến C_FE của approved manifest; finality label chỉ khi chain/RPC supports finalized tag và ancestry được xác minh, không gọi C_FE consensus finality. C_FE/local-vs-Sepolia, reorg watch horizon và job retention còn FE-D07/P0-D07; thiếu policy không tự dùng SDK default để bật financial signing. Reorg watcher độc lập promise waitForReceipt đã resolve, so receipt blockHash với canonical header sau head/focus/reconnect và trước dùng result; polling interval C/TTL là proposal §L.11.

**Retries:** chỉ reads/simulation được bounded retry theo freshness và generation, không user-rejection/config/decoded deterministic revert. Mọi wallet send/approve/revoke/swap/LP mutation có automatic retry=false; sau send ambiguity khóa repeat action cho cùng unresolved intent, cho người dùng resume/check explorer. Không auto resubmit kể cả hết deadline hoặc wallet báo transaction not found: tx cũ có thể đã thực thi. Resume không cần reconnect/sign. Native gas và nonce đã tiêu ở reverted tx không rollback; approvals trước còn tồn tại. Không có automatic backend transaction recovery. Không tự gửi speed-up/cancel; nếu người dùng dùng chức năng trong ví, app chỉ quan sát và giải thích outcome; hủy đã requested không đồng nghĩa cancellation mined.

#### L.8 Liquidity engineering — principal, fees, NFT và exit

Read snapshot phải chứa manager/pool/tokenId, NFT owner/approved address/isApprovedForAll, core owner=PosM và salt=tokenId, tick range/current tick/L. NFT owner, authorized operator, caller/payer và beneficiary là fields riêng. Baseline recommendation ở ADR-0004 là **owner-only financial CTA** cho v1; operator đọc được quyền nhưng CTA disabled với explanation cho tới Owner chốt ARC-D05. Protocol vẫn cho operator hợp lệ, integration tests phải kiểm runtime và caller beneficiary; UI restriction không sửa contract auth.

| Existing action | Required preflight / estimates | Exact integration handoff / review | Receipt/effect acceptance |
|---|---|---|---|
| Create/Add Liquidity (mint NFT) | Supported initialized pool, valid aligned ticks, explicit L từ budgets (round down); required0/1 và max0/1; balances/gas, per-token L1/L2 PosM | `MINT_POSITION` + `SETTLE_PAIR` qua modifyLiquidities có deadline theo §6.7/§8.4; show range, L, max0/1, NFT owner/caller, estimates. Không có UI create pool | Mint Transfer từ verified PosM + actual tokenId/owner/range/L read, spends≤max_i; không tokenId giả từ pre-read next counter |
| Increase | Revalidate owner/operator policy/L; same-block explicit deltaL, principal max_i, owed-fee estimate separate; approvals nếu spend | `INCREASE_LIQUIDITY` + `CLOSE_CURRENCY` từng token; hiển thị principal cần thêm và possible net credit do phí; no deprecated from-deltas | L tăng đúng; principal cap đúng theo runtime; net debt **hoặc credit** settle đúng caller. Không gọi nhận fee credit là âm token spend bị lỗi |
| Decrease | 0<deltaL≤current L; principalOut estimates, min0/1 theo sLP; deadline/auth | `DECREASE_LIQUIDITY` + `TAKE_PAIR`; % liquidity là rational của L, round deltaL down; 100% dùng exact current L. Không cần token allowance nếu không spend | L giảm; received settlement gồm principal+realized fees khi có; principal minima enforce riêng, fees không che shortfall |
| Collect Fees | L>0, authorized caller, accrued fee estimate có source hoặc unknown; no fictitious owed token state | Zero-liquidity `DECREASE_LIQUIDITY(tokenId,0,0,0)` + `TAKE_PAIR` theo pinned source; no invented `collect()` ABI. Fee zero có thể no proceeds, không guaranteed income | Canonical receipt, growth/transfer evidence, actual fees nếu đủ source; L không đổi. Empty L=0 collect disabled với reason/source; không fake subsequent collect sau full decrease |
| Close Position | Current L/auth, remaining principal minima, review burn NFT và beneficiary; L=0 dùng source-supported empty burn simulation | `BURN_POSITION` + `TAKE_PAIR`; full withdraw khác close vì burn mất NFT. Không tự burn khi user chỉ chọn full decrease | Receipt+burn Transfer và canonical ownerOf behavior/nonexistence, L/settlement verified; revert ownerOf một mình do RPC failure không chứng minh burned |

**Range contract:** ticks protocol int24 nhưng usable TickMath bounds chặt hơn; spacing lấy từ PoolKey đã validate, không fee tier lookup v3. `lower<upper`, mỗi tick divisible by positive spacing và trong usable min/max. Canonical display MockUSDC/WETH theo ADR-0002; khi WETH=c1 phải invert **và đổi thứ tự price endpoints**, không đảo lower/upper gửi contract. Current slot0 tick cho membership `lower≤tick<upper`; displayed rounded price không quyết định active. Price input→tick conversion dùng bigint rational/TickMath-equivalent được differential-test, không Math.log/Number để encode financial range. Snap lower xuống và upper lên theo **raw tick orientation**; nếu inverse canonical prices, map endpoints trước, sau đó align ticks. Show both requested/snapped range và yêu cầu review, không silent snapping.

Negative example spacing=60: floorAligned(−1)=−60, ceilAligned(−1)=0; range raw [−121,119] snap outward [−180,120]; range [−120,120) chứa tick119, không chứa tick120. Usable tick extreme phải derive từ library snapshot và spacing, không dùng ±887272 chưa align. Out-of-range position có thể single-token deposit; required component=0 dẫn max=0 và NOT_REQUIRED token approval, không unlimited. Zero budget/zero resulting L → disable mint/increase, khác pool unavailable.

**LP bounds:** same-block explicit-L quote, required amounts core round up; `max_i=ceil(required_i×(10000+sLP)/10000)`; exit `min_i=floor(principalOut_i×(10000−sLP)/10000)`. Đối với token có user budget, budget là hard cap: chọn L sao cho reviewed max_i≤budget_i, hoặc báo giảm L/đổi budget, không tự nâng budget để đủ slippage cushion. max=0 vẫn zero; min=0 cho zero component cần copy đúng, không đổi cả hai minimums về0 để tránh revert. sLP/default/presets còn ARC-D05/FE-D06, không tự reuse swap default50bps. Deadline anchor/approval/re-quote/simulate/review giống §L.5; price/L/ownership đổi invalidates plan. Full PosM call simulation vẫn cần dù không oracle.

**Accounting:** principal mark-to-current-token estimate khác liquidity L; accrued fees từ per-position growth modulo2^256 và L theo §6.7, không v3 tokensOwed/global growth×current L. Settlement actual token transfers có thể gộp principal và phí; nếu không có intra-operation evidence để tách thì hiển thị combined settled amount và components unknown, không gán toàn received thành fees. `fee owed estimate @ block B` khác realized/lifetime fees; active pool L không TVL/NFT holdings. Không APR/APY/PnL/USD nếu methodology/source chưa trustworthy.

**Exit independence (TH-031):** decrease/collect/close validation không import swap eligibility, guard preview hoặc price-impact service; oracle invalid/stale/revert/domain failure chỉ làm cảnh báo reference unavailable. Range/raw principal calculations từ pool state và PosM vẫn độc lập reference. API down/indexer lag không là exit auth dependency; user có tokenId vẫn đọc direct chain. RPC/pool math/auth/token/deadline/slippage failures vẫn có thể chặn tx và phải nói đúng lý do. Không composite swap/zap/rebalance leg v1. P4/P5 evidence bắt buộc trace **0 oracle calls** cho otherwise-valid direct exits khi paired swap bị oracle reject.

#### L.9 Numeric precision, rounding và independent expected vectors

Token accounting, L, sqrtPriceX96, growth, price rational numerator/denominator, slippage multiplication và calldata amounts là bigint/integer. JS Number chỉ được dùng cho bounded nonfinancial SDK fields (decimals, chainId, tick int24, nonce khi SDK type yêu cầu và đã safe-integer check), thời gian UI/viewport; không token amount/price intermediate. Tick chuyển type chỉ sau exact math và range-check; không dùng float để derive tick. Fixed-point/rational model theo **ADR-0002 §8.2**, không hardcode raw 18/6 ratio thành human price.

**Input pipeline:** editable raw string có thể empty/unfinished; khi validate để quote/review, trim outer ASCII whitespace, chấp nhận digits với optional `.` và ≥1 fractional digit; không sign, exponent, dấu `+`/`−`, NaN/Infinity, hex, comma/group separator hoặc hidden unicode. Hiển thị helper dấu thập phân `.`; không đoán `1,234` là 1.234 hay1234. Fraction length≤validated decimals **kể cả trailing zeros**, cap string length theo amount-domain, normalized whole leading zeros; sau đó convert exact bigint hoặc gọi parseUnits trên string đã strict-validate. P06-S03 parseUnits có rounding cho dư decimals nên **không dùng riêng utility này để reject precision**. Quoted/balance/API integers validate decimal-string syntax và bounds trước bigint, không đi qua Number/JSON numeric amount. Standard WETH18/MockUSDC6 bắt buộc match manifest+read; không hỗ trợ arbitrary metadata decimals.

**Rounding contract:** financial amount input không làm tròn; sai precision là field error. Positive ceilDiv(n,d)=(n+d−1)/d với bigint,d>0; floor cho minOut/exit minima/budget-derived L, ceil cho maxIn/add maxima/required debit. Actual settled raw giữ nguyên; compact formatting không mutate domain value. Receive/balance summary round down; maximum debit khi rút gọn round up và luôn có full exact amount ở review/copy; tránh display `0` cho nonzero. Percent/bps dùng rational/fixed-point, không `toFixed` trên float. Signed price-impact rounding phải có explicit adverse convention, không reuse positive ceilDiv cho signed numerator. Zero là dữ liệu hợp lệ nhưng missing/error luôn null/status, không `0` placeholder.

| Vector ID | Input / operation | Expected exact result / display contract |
|---|---|---|
| NV-01 | Parse `0.1` WETH, d=18 | raw `100000000000000000`; format exact `0.1` |
| NV-02 | Parse `1.234567` MockUSDC, d=6 | raw `1234567`; `1.2345678` và `1.0000000` reject excess precision, không round |
| NV-03 | Parse `0.000000000000000001` WETH | raw `1`; compact 6-place view `<0.000001 WETH`, full `0.000000000000000001`, không zero |
| NV-04 | Parse `9007199254.740993` MockUSDC | raw `9007199254740993` (>2^53−1), JSON `"9007199254740993"`, roundtrip không mất1 |
| NV-05 | Parse `0`, `0.000000` d6; malformed `-1`, `1e3`, `1,2`, `.5`, `NaN`, unfinished `1.` | Zero raw=0, balance hiển thị0; required trade amount disable. Malformed reject trước parse; empty/unfinished giữ editing state, không quote/sign |
| NV-06 | QuoteOut=1000001, s=50 bps | minOut=`995000` raw; output1raw làm minOut0 thì reject trade/refresh amount, không coi zero minimum an toàn |
| NV-07 | QuoteIn=1000001, s=50 bps | maxIn=`1005002` raw (ceil); balance/allowance1005001 thiếu1 thì block |
| NV-08 | Proposed raw cap=2^127−1; format d18 | `170141183460469231731687303715884105727` raw → `170141183460469231731.687303715884105727`; cap+1 reject builder trước cast. Cap policy vẫn ARC-D02 OPEN |
| NV-09 | WETH=c0, S=4339505179874779489431522; c1-order S=1446501726624926496477173928747177 | Cả hai P18=`3000000000000000000000` bằng formulas §8.2.1; human P=3000 MockUSDC/WETH, không USD. Inverse display price không đổi zeroForOne mapping |
| NV-10 | Oracle A=300000000000,dO=8; decimal/source mismatch | O18=`3000000000000000000000`; mismatch unavailable/reject, không assume dO8 từ symbol |
| NV-11 | p=1000,l=3000 raw fee units | total=`3997` raw=`39.97 bps`=`0.3997%`; l riêng=`30 bps`. Estimate token fee không được gọi exact revenue chỉ bằng volume×rate |
| NV-12 | Growth delta wrap: last=2^256−5,current=3,L=2^128 | modular delta=8; uncollected estimate=8raw; no checked-negative growth bug |
| NV-13 | Spacing60/tick−1; lower−120/upper120,current120 | floorAligned−60,ceilAligned0; current120 out-of-range, current−120 in-range |
| NV-14 | Same-block mid3000 MockUSDC/WETH; quote1WETH→2991MockUSDC | Fee-inclusive adverse impact estimate=30bps (0.3%); reference oracle không thay pool mid. Chưa SP02 validated thì unavailable |
| NV-15 | Small/large view: raw123456789 d6; maximum spend compact2dp | exact `123.456789`; receive summary `123.45`, maximum debit summary `123.46`; full review/copy `123.456789`, calldata raw unchanged |

NV vectors có independent stdlib check ở P0-06 cho arithmetic/design consistency; không chứng minh TS parser/formatting, ABI hoặc EVM implementation. Ratio/inversion/fee math reuse §8.2/§8.3; range/LP principal parity còn SP02/P05-T13. USD estimates v1 unavailable vì không trustworthy price basis cho MockUSDC; mock fixture display không USD mark. Network gas estimate hiển thị ETH/gwei theo units rõ, gas actual từ receipt gasUsed×effectiveGasPrice, không subtract khỏi ERC-20 input hoặc đoán USD. Zero fees earned không phải promise future return.

#### L.10 Typed errors, observable UX và frontend security

`FrontendError` conceptual discriminated union: `code`, `stage` (input/read/quote/approval/simulation/wallet/submission/receipt/reconciliation/indexer), `operation`, optional `approvalLayer`, `retryKind` (edit/revalidate/readOnly/observeOnly/none), chain/deployment/intent/job/hash/block context, decoded selector/ABI ref nếu đã verified và sanitized raw detail ref. Message do app mapping, không render HTML từ provider/API. `outcome` và `reason` độc lập: REVERTED receipt có thể reason UNKNOWN; error string tự nó không là receipt. Chỉ EIP-1193 explicit user-rejection phù hợp stage mới CANCELLED trước broadcast; network/provider disconnect không đủ.

| Error code | Evidence / source | User-visible behavior và recovery |
|---|---|---|
| USER_REJECTED_SIGNATURE | Wallet explicit rejection của current request, chưa broadcast evidence | `Bạn đã hủy yêu cầu ký`; clear prompt state, không hash/history row giả; new click cần revalidation |
| WRONG_NETWORK / WALLET_DISCONNECTED | Session/EIP-1193 event/current chain check | NetworkBanner, disable financial request, explicit connect/switch action; original-chain jobs vẫn observer |
| INVALID_AMOUNT / PRECISION_EXCEEDED | Strict parser/range validation §L.9 | Field error nêu token/decimals/allowed syntax; giữ user input, no quote/sign |
| TOKEN_METADATA_MISMATCH / MANIFEST_MISMATCH | Config/chain/code/decimals/key/link mismatch | Disable new signing, show configured vs observed identity qua details; không fallback address hoặc trust API |
| INSUFFICIENT_BALANCE / INSUFFICIENT_GAS | Context-bound ERC-20/native reads và gas estimate | Show available vs required token cap hoặc ETH gas, không nhầm WETH=gas; refresh balances trước retry |
| INSUFFICIENT_ALLOWANCE / ALLOWANCE_EXPIRED | Fresh L1/L2 read hoặc decoded pinned error | Show missing **layer/token/spender/amount/time**; về approval review, không auto increase hoặc coi L1 đủ là đủ cả hai |
| INVALID_SPENDER | Frozen approval/encoder target khác approved manifest role | Blocking error trước wallet; cần config/source resolution, không user override arbitrary spender |
| QUOTE_EXPIRED / STALE_OBSERVATION | Block/hash/TTL/generation/request mismatch | `Báo giá đã cũ`; disable review/sign, refresh và resimulate; không âm thầm đổi signed limits |
| DEADLINE_EXPIRED | Absolute deadline/block time hoặc decoded runtime deadline error | Intent/review mới nếu user muốn; không tự extend deadline/Permit2 expiry |
| SLIPPAGE_EXCEEDED | Exact Router/PosM bound error decode qua pinned ABI | `Kết quả vượt giới hạn đã chọn`; show reviewed limit, keep receipt state nếu mined, re-quote; không auto nới tolerance |
| EXACT_OUTPUT_UNFILLED / INPUT_CONSUMPTION_UNVERIFIED | Verified full-fill error hoặc P2 proof chưa có | Không trình bày Quoter success là execution-ready; unavailable/revert theo evidence, không đổi mode/amount tự động |
| ORACLE_STALE / ORACLE_INVALID / ORACLE_UNAVAILABLE | Verified adapter/hook ABI/source-bound read/decode | Swap blocked/unavailable theo predicate; show source/u/age nếu có; **direct LP exit không gate** |
| PRICE_GUARD_TRIGGERED / PRICE_DOMAIN_UNSUPPORTED | Known pinned hook decode, policy context | Giải thích predicted/runtime distinction và initial direction/domain limit; không khẳng định price guaranteed safe hoặc post-band |
| UNSUPPORTED_POOL_KEY | Full key validation hoặc known contract error | Disable execution với pool identity, không reroute sang unhooked baseline |
| ROUTER_EXECUTION_REVERT / UNKNOWN_CONTRACT_REVERT | Canonical receipt0 hoặc simulation error; selector/inner payload có/không | Reverted khi receipt0; decoded inner reason nếu known. Không đoán “do slippage/oracle” từ message chung; UNKNOWN + raw details/explorer/check support |
| POSITION_AUTHORIZATION_FAILED / POSITION_UNAVAILABLE | PosM owner/operator reads/runtime error | Read-only actions, owner/caller roles explicit, refresh after transfer/revoke; token allowance không thay NFT rights |
| RPC_TIMEOUT / RPC_INCONSISTENT | Read transport timeout/mixed chain/hash; send timeout phải stage riêng | Read failure→stale/unavailable+bounded read retry; post-send→DROPPED_OR_UNKNOWN+observe only. Không timeout=cancel/drop/revert |
| INDEXER_LAG / INDEXER_UNAVAILABLE / STALE_CURSOR | API watermark/status/revision validation | Indexed history badge/error, refresh snapshot/cursor; token balances/auth và receipt success không bị API đổi |
| TRANSACTION_REPLACED / TRANSACTION_CANCELLED | Original-chain nonce/hash lineage/canonical replacement receipt | Link hashes, compare intent; cancel khác user reject pre-broadcast. SDK callback một mình chưa trade success |
| TRANSACTION_REORGED / EFFECT_UNKNOWN | Canonical header mismatch hoặc success receipt thiếu verified intent/effect | Retract final UI results, observe/reconcile original chain, no auto resubmit; no invented settled amount |

Decoder đi qua viem BaseError causes/known ContractFunctionRevertedError, Router/PoolManager/Hook wrappers với bounded depth/bytes; match selector+parameter layout từ exact ABI registry, không chỉ tên. Source chưa compile custom error thì unavailable decoder branch, không tự tạo error signatures. Receipt0 thường thiếu revert bytes; historical eth_call/replay có thể cung cấp **supplementary** reason nhưng end-of-block state không phải exact intra-block failure. Missing/truncated/unknown bytes giữ `reason=UNKNOWN`, show tx/chain/block và cách kiểm explorer/trace; không giả có failed event. Telemetry không ghi private keys, signed payload, raw provider secret URL; symbol/token URI/provider error/API strings là untrusted bounded escaped text. Explorer URL chỉ từ chain config với validated hash, không theo API-provided arbitrary link. Backend/API không sign/approve, guard/Lab không có quyền gửi tx.

React error boundary báo render failure và giữ route/status recovery; không clear job store hoặc refetch bằng mutation. Build/host bị chiếm vẫn là TH-045 residual: client tự kiểm manifest không tạo independent security boundary. P06 tests chỉ kiểm honest-client invariant và negative fixtures, không tuyên bố chống mọi compromised frontend.

#### L.11 Data/cache consistency và refresh policy — PROPOSED

Query keys luôn có chain/deployment/session/config/ABI revision; pool reads thêm manager/PoolId/full key digest; wallet reads thêm normalized account/token/spender; position thêm PosM/tokenId; quote thêm intent digest/request generation/mode/exact raw/slippage/deadline. Bigint trong key phải canonical string hoặc hash function có bigint support đã test, không mặc định JSON.stringify(bigint). Không reuse cache giữa Anvil reset hay accounts có cùng displayed prefix.

Read cohort: capture block B number/hash/time; mọi StateView/oracle/allowance/auth/balance read dùng cùng B khi protocol cho phép. Nếu RPC chỉ hỗ trợ blockNumber, kiểm header hash trước/sau để phát hiện reorg; không gọi mixed blocks coherent. Quoter non-view chạy eth_call/simulate tại B, **không write**; không đưa vào generic multicall view batch một cách mù quáng. Multicall nếu có trong manifest phải verified và từng result error không biến thành zero/default. Failed one required read làm cohort unavailable. Cross-cohort combine phải gắn stale reason/re-validate trước signing.

| Data / trigger | Proposed TTL/refresh / invalidation | Safety boundary / decision owner |
|---|---|---|
| Pool/guard/balances/position/growth | Read current B; refresh khi new observed block, receipt liên quan, focus/reconnect; candidate cache staleTime=0, key cohort by block | Cache retention khác freshness; same-block reference validity vẫn kiểm block timestamp. Không mọi cached data tự thành ready vì ít giây |
| Swap quote/LP execution estimates | Giữ FE-D03: stale ở **new block hoặc age≥20s**, whichever first; input/request/session/config/slippage/deadline đổi invalidate ngay | Timer dùng monotonic elapsed, source chain block time cho expiry. Đây proposal, không tự nới khi chậm; SP01 đo UX trên Anvil/manual mining; Owner FE-D03 |
| Allowances/authorization | Display snapshot theo block; re-read ngay trước approval/execution simulation/sign và sau receipt/revoke/ownership transfer/new block | Không positive-authority TTL từ frontend; race sau read vẫn runtime check. Oracle unavailable không invalidate quyền exit độc lập |
| Receipt/pending observers | Candidate RPC head polling Anvil1s/Sepolia4s; new head triggers receipt/canonical checks; observer chạy ngoài route wallet UI | Poll cadence là cost/UX proposal, không finality. Timeout candidate180s hiển thị UNKNOWN và resume; không “dropped after180s”. FE-D07/09 |
| Read failures | Candidate request timeout10s, tối đa2 transient retries có backoff1s/2s và jitter; deterministic revert/schema/config/rejection không retry | Query/library default retries phải override explicit; retry cùng generation, no stale result publish. Wallet mutations retry=false bất kể defaults |
| API indexed data (P6) | Candidate visible refresh10s/focus; stale badge theo actual indexedBlock/hash/head/policy/status, không TTL một mình | API availability/health nêu source snapshot; C_IDX/W/revision invalidation do P0-07/Owner, không P0-06 tự chốt |
| Lab recorded evidence | Cache theo artifact/fixture/commit digest; mismatch/unrun/FAIL không PASS, không giao dịch để refresh | P6 immutable evidence display, verify source/environment/revision |
| Reorg/head regression/session reset | Invalidate orphan-derived quotes/receipts/fees/positions/history cursor; new deployment/session generation, replay observations | ChainId/hash/count không đủ distinguish reset. Deep/inconsistent case unknown/needsResync, không chọn response thuận lợi |

Không cần broad invalidation mỗi render. Approval receipt → đúng allowance layer+balance/gas và invalidate execution review; swap receipt → balances/L1/L2/pool/guard/fee estimates/quote và pending-indexer marker; LP receipt → owner/NFT discovery/L/ranges/fee growth/balances/allowances; burn/transfer → inventory và auth; failed receipt → balances/gas/nonce/permissions re-read vì gas/earlier approvals hoặc concurrent tx có thể đổi, không optimistic token rollback giả. Dirty form intent tách Query data nên refetch không ghi đè user input.

**Session changes:** trước ký cancel queries + increase generation + clear review/allowance validity, giữ public pool cache đúng scope; account disconnect che owned views nhưng không xóa pending original job. Reconnect (kể cả cùng account) validate manifest/chain/head and restored job/schema, re-read balances/allowances/auth, quote/simulation/review mới; không auto-resume wallet prompt hoặc auto-approve. Active wallet chain đổi không thay public client của jobs đã gửi. Late q1 sau q2, old simulation và old allowance receipt chỉ update original job/context, không current plan khác.

**Receipt vs history:** `receiptStatus`, `effectVerification`, `confirmations/finalityStatus`, `indexedStatus` là fields độc lập. Successful local job có thể `pendingIndex`; API lag không làm pending receipt thành confirmed, và row indexed không đủ chứng minh live result. P5 chỉ receipt panel/shell; P6 merge display bằng chain+deployment+manager+txHash+canonical event identity, không append pseudo chain events. P0-07 phải quyết định event identity/attribution/cursor wire schema; UI chấp nhận UNKNOWN attribution, stale cursor reset snapshot và remove orphan rows theo datasetRevision. Head<indexedBlock/hash disagreement phải unavailable/needsResync, không lag=0 bằng clamp che lỗi. Metric thiếu trustworthy price/fee source thì unavailable, không0.

#### L.12 Frontend test plan — 44 meaningful scenarios, NOT RUN

`P06-FE-*` bổ sung executable frontend acceptance recipes, không thay ADV/P05-T hoặc tự làm full P0-08 strategy. **F0 evidence chung mỗi row:** test ID + FR/threat/phase, exact frontend/test/manifest/ABI/fixture versions/digests, environment/deployment/session và seed, command/exit status, initial/action/actual assertions; provider request count/payload digest, UI state/error/source labels và screenshot/trace khi component/E2E; RPC block/hash/reads, raw receipt/log/token/NFT effects nếu có real local tx. No-sign scenarios dùng spy count=0, không bịa hash. Mocked wallet/API receipts phải label mock; integration evidence cần actual isolated Anvil receipts và pinned contracts để satisfy financial AC. Các rows chưa có files/harness/results.

Unit=U (pure domain/reducer), Component=C, Integration=I (adapters + isolated Anvil khi tài chính), Mocked-wallet=MW (EIP-1193 faults/events), Playwright=E2E. Một row đa lớp chỉ PASS từng layer đã chạy, không suy mock PASS là mined execution. Target P5 có dependency proof P2/P3/P4; P6 rows không bắt buộc UI P5 giả lập history/Lab. Priorities: **P1 mandatory before financial UI acceptance** rows01..35/40..43; **P2 P6 integration** rows36..39/44; không dùng ưu tiên để skip NFR/accessibility.

| Test ID | Linked FR | Linked threat | Initial state | Action | Expected result | Layer | Target phase | Required evidence ngoài F0 |
|---|---|---|---|---|---|---|---|---|
| P06-FE-001 | FR-001/008 | TH-040 | Wallet disconnected, supported pool readable | Open Swap and click financial CTA | Pool/source readable; connect guidance; zero sign/send requests; no fake owned balance | C/MW/E2E | P5 | Disabled CTA/UX-001, provider calls=0 |
| P06-FE-002 | FR-001 | TH-040/041 | Wallet chain khác manifest | Review swap/LP then explicit switch rejected | Wrong-network badge; no financial request; no automatic chain switch | MW/E2E | P5 | wallet event/request log, UX-002 |
| P06-FE-003 | FR-001/006/008 | TH-040/042 | Account A, quote/review và approval pending | Switch to B; deliver A allowance/quote late | Current review invalid; B re-read layers; A job tracked separately, no A calldata signed as B | U/MW/I/E2E | P5 | Generations, original job chain/from, ignored stale response |
| P06-FE-004 | FR-001/008 | TH-040/043 | Pending local swap A hash | Switch active wallet chain and disconnect | Observe original-chain receipt without wallet; no wrong-chain success or second send | MW/I/E2E | P5 | Original RPC client identity/hash/receipt timeline |
| P06-FE-005 | FR-002/007 | TH-011 | Validated WETH18/MockUSDC6, form empty | Enter NV-01..08 incl >2^53 and malformed/overprecision | Exact raw/cap/bounds, errors before parse; zero/unfinished no sign; no silent parseUnits rounding | U/C | P2 math/P5 UI | Independent expected vectors/raw review/calldata match |
| P06-FE-006 | FR-002/021 | TH-005/038/041 | Manifest valid; metadata/RPC payload can mutate | Wrong decimals/address/code; script/bidi/huge symbol text | Mismatch blocks signing; untrusted text bounded/escaped, no script effect; address identity visible | U/C/MW | P5 | Payload/DOM/no-sign assertions, full address disclosure |
| P06-FE-007 | FR-003/007 | TH-007/042 | q1 in flight; q2 later with different mode/amount | Resolve q2 then q1; change block/time at20s | q1 ignored; quote stale at block or20s equality; sign gate invalid; latest digest only | U/C/I | P5 | Fake clock plus block/hash/generation timeline |
| P06-FE-008 | FR-006 | TH-001/003 | L1 absent, L2 sufficient, finite cap | Review and approve L1 | Target=token, spender=Permit2, correct cap; receipt alone not enough until read-back; no swap success | MW/I/E2E | P2/P5 | Actual approve receipt/L1 read and decoded provider params |
| P06-FE-009 | FR-006 | TH-001/003 | L1 sufficient; Router L2 absent; PosM allowance exists | Approve swap L2 | Permit2 target, Router spender, amount/expiration exact; PosM allowance does not authorize Router | MW/I/E2E | P2/P5 | Both L2 tuples, receipt/read-back, displayed expiry |
| P06-FE-010 | FR-006/007 | TH-003/042 | L2 cap sufficient, expiration=t | Simulate time t then t+1; approval pending beyond deadline | Equality runtime valid; expired fail; stale horizon needs new review/deadline, no auto extend | U/I/MW | P2/P5 | Controlled block timestamps, checked uint160/48 and errors |
| P06-FE-011 | FR-006/008 | TH-002/042 | L1/L2 approvals separate jobs | Reject or mine-revert step2 | Swap never sent; step1 still exists; existing rights read back; retry explicit | MW/I/E2E | P5 | Ordered receipts, rejection count, swap send=0 |
| P06-FE-012 | FR-006 | TH-002/003 | Both layers sufficient at B | Revoke layer2 from other fixture call then re-enable L1 | Fresh spend check sees zero/revoke; no stale authorization; copy says layer2/other rights remain | I/MW/E2E | P2/P5 | Allowances/revoke receipts, no auto cap increase |
| P06-FE-013 | FR-006/021 | TH-001/004/045 | Proposed approval snapshot | Mutate spender/target/cap after review; inspect all sign paths | Digest mismatch blocks, no unlimited default or typed permit/executeSigned path; insufficient review cannot send | U/MW | P5 | Mutation corpus, sign-method spy and decoded request |
| P06-FE-014 | FR-003/006/007 | TH-007/042 | Exact-out approval pending with old maxIn | Move price, mine approval, refresh needs larger cap | Re-quote/full simulation/review; insufficient cap returns approval-required, no silent top-up/limit extension | U/I/E2E | P5 | Old/new quotes, caps, deadlines and request counts |
| P06-FE-015 | FR-004/007/008 | TH-006/007/010 | Seeded/approved pinned pool both token-order fixtures | Exact-input both directions using reviewed minOut | Actual full input and output≥minOut, correct caller/pool, canonical receipt+effects before success | I/E2E | P2/P4 proof; P5 UI | Real receipts/transfer/delta assertions; FE-AC-04 |
| P06-FE-016 | FR-004 | TH-008/010 | Reachable partial-consumption fixture P05-T09 | Execute fixed-input explicit SETTLE vs partial budget control | Proposed fixed-input path reverts; UI never claims sold full input from quote. Missing proof keeps feature unavailable | I/E2E | P2/P4/P5 | Consumption/debt/credit trace, real CurrencyNotSettled path |
| P06-FE-017 | FR-005/007/008 | TH-006/009 | Seeded pool enough output, approved maxIn | Exact-output both directions | Output≥target, actualSpent≤maxIn/actual debt; unused budget not refund; actual differs estimate allowed | I/E2E | P2/P4 proof; P5 UI | Receipt-scoped amounts, remaining allowances; FE-AC-05 |
| P06-FE-018 | FR-005 | TH-009 | Thin pool Quoter estimate available | Request unfillable exact output | Full Router simulation/runtime full-fill rejects; no wallet send if simulation fails, no short-fill success | I/MW | P2/P4/P5 | Quoter-vs-Router result, V4ExactOutputUnfilled evidence |
| P06-FE-019 | FR-004/005/007 | TH-007/011 | Balance=maxIn−1 or gas too low, quote valid | Review exact-out; repeat exact-in insufficient ETH | Token cap or native gas deficiency explained separately; no sign; raw one-unit precision retained | U/C/MW/I | P5 | Raw balance/cap/gas context and request count=0 |
| P06-FE-020 | FR-007/008 | TH-007/028 | Approved reviewed swap/LP limits | Move pool beyond min/max and mine; deadline equality/+1 | Violated limits/time revert, no success; equality deadline passes time predicate only; no auto widening | I/E2E | P2/P3/P4/P5 | Signed selectors/bounds/timestamps and receipts |
| P06-FE-021 | FR-012/015 | TH-017/018/044 | Valid preview/simulation, submitted tx with mining paused | Make oracle stale/invalid after broadcast, then mine; compare unknown nested bytes | Known ABI/trace maps oracle reason when evidence exists; receipt0 never success; absent/unknown bytes keep UNKNOWN, not guessed stale | U/I/E2E | P4/P5 | Controlled mining/order, nested raw errors, receipt/log absence, UI copy |
| P06-FE-022 | FR-013/014/015 | TH-016/021/023/048 | Both orders, known canonical price/fees | Switch mode/direction; fractional50.5bps and nonzero protocol p | Direction independent mode; exact boundary tier, total vs LP distinct; no post-price guarantee; unverified impact unavailable | U/C/I | P4/P5 | NV-09..14 and actual fee/protocol fixture evidence |
| P06-FE-023 | FR-012/013/015 | TH-014/018/044 | Valid supported pool positive control | Use unsupported PoolKey or worsening outside M | Block/revert đúng source, preview vs runtime labels; no baseline reroute or fake guard pass | U/I/E2E | P4/P5 | Full keys/zeroForOne/nested decoded errors |
| P06-FE-024 | FR-008 | TH-040/044 | READY_TO_SIGN current intent | Wallet explicitly rejects swap; separate disconnect fault | Reject→CANCELLED no hash; disconnect ambiguous not falsely cancelled; no automatic retry/sign prompt | MW/E2E | P5 | Stage/error codes, sign/send counts, no history event |
| P06-FE-025 | FR-008/021 | TH-010/043/044 | Delayed wallet response, controllable mining | Double-click/StrictMode mount, hash-only response, then success receipt with effect missing | At most one app send; hash/pending/receipt-only no trade success; effect missing UNKNOWN | U/MW/I/E2E | P5 | Lock timing and success-toast negative assertions |
| P06-FE-026 | FR-008 | TH-043 | Pending tx known nonce/call, manual mining | Fee-only speed-up same intent | Preserve hash lineage, verify replacement call+canonical receipt+effects; actual replacement hash displayed | I/E2E | P5 | Original/repriced tx/receipts and same to/input/value assertions |
| P06-FE-027 | FR-008 | TH-043 | Pending swap with known nonce | Mine same-nonce different calldata; separate self-transfer cancel branch | Original REPLACED not swap success; canonical cancel→CANCELLED; requested unmined cancel stays pending | I/MW/E2E | P5 | Both nonce-slot receipts, intent comparison and UI timeline |
| P06-FE-028 | FR-008 | TH-036/043 | Send possibly broadcast but response/hash lost; other branch node forgets hash | Timeout, resume/reload while observer lacks original nonce | UNKNOWN no blind resend, optional explorer/check; SDK limitation explicit, don't guess nonce/outcome | MW/I/E2E | P5 | Fault proxy events, persisted job fields, total sends=1 |
| P06-FE-029 | FR-008/017 | TH-034/043 | Canonical success receipt+verified effect shown | Local snapshot branch switch removes receipt; then reinclude | REORGED retract amounts/confirmations, observe original chain, reconfirm only new canonical receipt, no resend | I/E2E | P5; indexed reconciliation P6 | Branch headers/hash ancestry and UI before/after |
| P06-FE-030 | FR-009/007 | TH-027/028 | Initialized pool, budgets, spacing60 | Enter inverse price range/negative misaligned ticks; mint valid snapped range | Show requested/snapped bounds, review alignment, explicit L/max≤budgets; actual NFT owner/ticks/L and capped spends verified | U/I/E2E | P3/P5 | Tick math vectors and real mint receipt/PosM reads |
| P06-FE-031 | FR-010/011 | TH-028/030 | Nonempty NFT with accrued fees>increase principal | Increase explicit deltaL using two CLOSE_CURRENCY | Net credit supported, principal maxima enforced, L rises; receipt/UI separate principal/fees/net settlement | I/E2E | P3/P4/P5 | PosM action bytes, both-sign deltas/transfers and state |
| P06-FE-032 | FR-010/007 | TH-026/028 | Owned L>0, principal estimate+fees | Partial then100% decrease at min bounds | DeltaL exact; fees cannot mask principal limit failure; zero L NFT distinct from burned, token minima checked | U/I/E2E | P3/P4/P5 | Controlled principal/fees, signed minima, L/NFT receipts |
| P06-FE-033 | FR-011/010 | TH-029/030 | Nonempty NFT and separate zero-L/burn fixture | Collect then close; attempt collect empty | Zero-decrease collect keeps L, no fake collect ABI; empty control unavailable/reverts as source; close burns verified NFT | I/E2E | P3/P4/P5 | Growth/salt/settled amounts, burn Transfer and ownerOf proof |
| P06-FE-034 | FR-010/011 | TH-006/026 | A owner, B unapproved; operator control | Transfer/revoke after review, then modify; inspect owner-only UI and protocol operator branch | Unauthorized rejected, read-only stale owner, operator proceeds caller explicit; API/token allowance cannot grant auth | MW/I/E2E | P3/P5 | Auth reads/transfer ordering, beneficiary deltas and no-sign |
| P06-FE-035 | FR-010/011/012 | TH-018/031 | Otherwise-valid direct exit, API down | Make oracle stale/zero/revert; compare swap vs decrease/collect/close independent fixtures | Swap fails; each direct exit usable/success with0 oracle calls; no shared preview gate or fake empty collect | I/E2E | P4/P5 | Paired traces, no oracle dependency, actual NFT/balances |
| P06-FE-036 | FR-016/017 | TH-032/037/039 | Receipt confirmed atB; indexer only B−k | Open Activity and wait for indexing/replay duplicate | Receipt independent; badge watermark/lag honest; indexed row reconciles once, no fake pending chain event | C/I/E2E | P6 | API snapshot vs receipt/row IDs and duplicate counts |
| P06-FE-037 | FR-016/017/019 | TH-033/034/037 | Multi-page snapshotR with ambiguous actor roles | Reorg/invalidate cursor between pages, NFT transfer same block | Refresh snapshot/no skip duplicate, orphan removed, unknown roles not assigned to wallet; scope/coverage visible | I/E2E | P6 | Revision/asOf/cursor/watermark and attribution fixtures |
| P06-FE-038 | FR-018/021 | TH-046 | Read-only Lab evidence with scenario IDs | Click every control, inject missing/FAIL/wrong-commit evidence | No sign/send path; no false PASS, local/environment/expected-vs-actual clear; ≥5 scenarios | C/MW/E2E | P6 | Signing spy=0, evidence digest/commit and rendered labels |
| P06-FE-039 | FR-019/011/014 | TH-020/029/039/048 | Missing trustworthy price/fee/history sources | Request display USD/APR/PnL/lifetime fees and total fee as LP | Unavailable with reason; no placeholderUSD/APR/fee split fabricated, valid raw token numbers preserved | U/C/E2E | P5 applicable displays; full analytics P6 | NV-11/12, methodology/null/zero distinction |
| P06-FE-040 | FR-003/008 | TH-036/042/043 | RPC timeout/mixed block/hash and offline | Refetch, reconnect same account, restore unresolved job | Bounded read retries, stale signing blocked, no wrong cohort, original job observation resumes no wallet prompt | U/MW/I/E2E | P5 | Request retry counts/context, restored generation/job timeline |
| P06-FE-041 | FR-021; NFR-03/04 | TH-040/044 | Keyboard/mobile + loading/error/review/status cases | Traverse Tab/Enter/Escape at360/390/768/1024/1440px | Visible focus/labels/announcements, usable controls/no overflow; close modal never cancels submitted job | C/E2E + manual a11y | P5 | Viewports/screenshots/focus transcript, automated+manual findings |
| P06-FE-042 | FR-002/003/007/021 | TH-011/016/047 | Future exact ABI/generated types and installed candidates | Roundtrip encode/decode tuples/bounds; mutate missing minHopPriceX36 and unsafe numbers | Typecheck/decoder agreement, bad layout/casts rejected, NV parity independent of SDK; no runtime mock substituted for build | U/I + compile checks | P2/P3 artifacts; P5 adapters | Exact ABI/source digest, compiler/typecheck output, calldata roundtrip |
| P06-FE-043 | FR-008/016/021 | TH-010/039/044 | Mock receipts and actual local receipts both available | Simulate only, hash only, receipt0/no data, outer-success/no intended effect | Each source labelled, unknown decoded honestly, no fake swap success/failed log; mock E2E cannot satisfy real financial AC | U/C/I/E2E | P5/P6 | Evidence-kind labels, actual logs, success request/effect assertions |
| P06-FE-044 | FR-016/017/018/021 | TH-037/046 | P5 shell; P6 API/Lab unavailable | Navigate all existing routes and inspect lazy modules | P5 no fabricated Activity/Lab; P6 failed API distinct empty, Lab read-only import boundary; route404 preserves observer | C/E2E + import review | P5 shell/P6 integration | Route/phase matrix, absent wallet dependency in Lab, API failure UI |

FE-AC mapping/engineering ownership giữ15 criteria: **FE engineering** owns01/02/03/07/08/11/14/15 (C/MW/E2E + math03 U), **FE + contract integration** owns04/05/06/09/10 (I/real local receipt + E2E), **FE + data/indexer** owns12 và **FE + local evidence harness** owns13 (I/E2E P6). Reviewer độc lập kiểm actual results, Owner quyết định nghiệm thu; không gán người chưa được giao review là đã review. Concrete links: AC01/14→041; AC02/15→001..004/040; AC03→005/042; AC04→015/016/020; AC05→017..020; AC06→008..014; AC07→007/014; AC08→024; AC09→021/023/043; AC10→030..035; AC11→021..023/039; AC12→036/037/043/044; AC13→038/044. Threat links là frontend surface coverage, không close toàn threat register.

#### L.13 Implementation handoff — artifacts, sequence và readiness

**ABI requirements:** chỉ registry từ exact compiled/source-verified approved graph, future artifact generation task có quyền; chưa tồn tại generated ABI files. Mỗi artifact có source/commit/compiler/profile/ABI digest/runtime mapping; custom hook/adapter errors/events **future P4 compile artifacts**, không chốt selector từ tên conceptual. ERC-20/ERC-721 standards cũng phải khớp tokens/PosM thực dùng, không tự thêm enumeration. Requirements sau tham chiếu source đã đối chiếu ở §6.1/§8, không phát minh ABI mới.

| Contract role | Required integration surface / artifact check |
|---|---|
| WETH/MockUSDC | balanceOf/decimals/allowance/approve/Transfer + metadata read nếu dùng; standard behavior/source/18/6 verified, value0 flow |
| Permit2 | allowance(owner,token,spender), on-chain approve(token,spender,uint160 amount,uint48 expiration), revoke/lockdown nếu chọn đúng ABI; L1/L2 tách, no typed permit path |
| Universal Router | Exact deadline execute overload, one V4_SWAP; tuple/action definitions/minHopPriceX36 và nested errors từ approved D5-S01/02; encode/decode roundtrip, no optional commands |
| PosM | modifyLiquidities with deadline; ownerOf/getApproved/isApprovedForAll/getPoolAndPositionInfo/getPositionLiquidity + Transfer/action/error artifacts đúng source; no collect()/tokensOfOwner assumption |
| Quoter / StateView | Exact quoteExactInputSingle/quoteExactOutputSingle tuple and return shape, non-view via eth_call; same manager getSlot0/position/growth surface đúng pinned layout |
| Hook / OracleAdapter | Future compiled validity/direction/domain errors and actual read interface/event schema; optional GuardEvaluated chưa guaranteed. Registry decoder không invent ABI khi chưa compile |
| PoolManager | Actual Swap/Initialize/ModifyLiquidity/error ABI dùng verify pool/effect; hash full key/manager/chain and logs provenance, không identity wallet từ sender |

**Adapter contracts (app-level):** `getDeploymentContext` validate→ready/error; `readCohort` return all observations atB hoặc typed unavailable; `getQuote(intent,cohort)` return bound estimate; `getApprovalPlan` return per-token layers/exposure; `buildExecution` returns frozen typed call+decoded review+expected effects; `simulateExecution` returns result/error/context; `requestWalletExecution` chỉ explicit user callback once; `observeJob` yields lifecycle+receipt+effect/canonicality; `discoverPositions` returns verified inventory+coverage; `fetchIndexedActivity` validates deferred envelope. Tên là conceptual interfaces, không tuyên bố SDK exports. SDK numerical boundary chuyển JSBI/bigint nếu có phải decimal-string exact roundtrip; không JSBI.toNumber cho raw amounts.

| Integration order / status | Concrete scope / prerequisite | Proof trước nghiệm thu |
|---|---|---|
| 1 — READY_TO_IMPLEMENT **design scope only** | Pure parser/formatters/error DTOs/request generation/reducer/accessible primitives theo §L.2/3/9/10; execution vẫn chờ authorized scaffold/G0A/G0B | Unit vector/reducer tests005/007/025/042; no wallet send from render/effect |
| 2 — REQUIRES_SPIKE P06-SP01 | Approved dependency graph/Query patch/Node+package-manager/test/router/type pins; strict TS ABI inference, Vite/Tailwind build/BigInt/browser+wallet compatibility | Install/build/typecheck only khi task riêng cấp quyền; no current build proof, no auto latest |
| 3 — DEPENDS_ON_PHASE_2_OR_3 | Approved manifest/ABI/clients, actual Router quotes/settlement/approvals (P2), PosM lifecycle/growth/bounds (P3) | P05-T01/02/08..13 và P06-FE-008..020/030..034; fixed-input consumption và exact-out fill **must prove** |
| 4 — REQUIRES_OWNER_DECISION | Financial defaults/approval policy/LP tolerance/operator beneficiary/confirmation policy; source/guard/fees ADRs vẫn PROPOSED | Owner disposition §L.14; không emit real signing config từ unapproved numbers |
| 5 — REQUIRES_SPIKE P06-SP02 | Quote fee/impact/coherent-block adapter, exact tick/range/LP budget rounding và receipt-scoped effect attribution; SDK encoder nếu chọn | Independent vectors vs P2/P3/P4 actual traces, partial/refund/no-effect/net-credit controls; otherwise metrics unavailable |
| 6 — DEPENDS_ON_PHASE_2_OR_3 + P4 | Connect provider/read-only shell→quotes/allowance reviews→job observer→Swap→LP→Guard integration; P4 ABI/runtime fixture/approved policy | P5 relevant FE-AC actual Anvil/E2E + a11y; mocked wallet component tests only one evidence layer |
| 7 — DEFERRED_TO_PHASE_6 | Activity API/indexer/cursor/provenance analytics, full Lab evidence, historical positions; schemas P0-07 and full strategy P0-08 chưa thiết kế | FE-AC-12/13, P06-FE-036..038/044, §7 ADV-024..030/036; P5 shell không là completion |

**Known blockers**: no actual app/dependencies/build; no compiled/custom ABI/deployed runtime manifest; ADR-0001..0005 still PROPOSED, amount/domain/feed/guard/fee/approvals/LP decisions OPEN; P05-T09 fixed-input proof và P05-T10 full-output/debt tests chưa chạy; no P2/P3/P4 fixtures; no accepted FE defaults/confirmation/indexer schema. Chúng không chặn documentation PASS_CANDIDATE nhưng chặn implementation/financial acceptance tại boundary tương ứng. SP01/SP02 là future testable work, **không được thực hiện trong P0-06**. Không yêu cầu chốt toàn P6 để làm unit components, nhưng quyền code/gates vẫn riêng.

#### L.14 Owner decisions — recommendations giữ OPEN

Không tự chuyển PROPOSED thành ACCEPTED. Bảng gom existing FE/ARC/SEC/P0 IDs; FE-D06..09 là frontend-specific follow-up của cùng queue, không ADR/security policy mới đã chấp thuận.

| Decision ID / liên kết | Concrete recommendation để review | Trạng thái / closure trước |
|---|---|---|
| FE-D01/04, P0-D02 | Giữ palette/dark-only/VN/default routes và responsive/a11y §3.C; modern browser matrix P06-S07+build | PROPOSED / Owner trước P5 design freeze; browser compatibility cần SP01 |
| FE-D02, P0-D03, ARC-D09 | Swap50bps default, presets10/50/100, custom10..500bps/warn>100 *(v2.48: chốt theo code `apps/web/src/lib/slippage.ts`: Swap 0,1–5% (10–500 bps), Liquidity 0,05–5% (5–500 bps), cảnh báo > 1%, không có nút preset; §3.F, P0-D03)*; deadline 5 phút (300 s, Owner 18/11/2026, v2.40; đổi deadline là đổi calldata nên cần Owner duyệt) giữ §3.F; absolute anchor không auto extend | Slippage: DECIDED theo code (Owner 02/12/2026, v2.47; v2.48 sửa dòng này cho khớp, do implementation chốt); deadline: DECIDED (Owner 18/11/2026) |
| FE-D03, ARC-D09, SEC-O08 | New block hoặc20s stale, pre-sign coherent revalidation; quote after approvals; debounce candidate300ms là UX cost option, không freshness authority | OPEN / Owner + SP01 measured request/UX behavior; không tự loosen TTL |
| FE-D05, ARC-D09 | Fee-inclusive impact candidate §L.5; unverifiable→unavailable; no USD/APR fabricated | OPEN / SP02 method evidence trước display metric; no financial signing phụ thuộc optional impact |
| FE-D06, ARC-D05, SEC-O05 | LP explicit L/principal max/min, sLP/default/presets **chưa chọn**, owner-only CTA proposal; tick presets phải đúng key/spacing, user review snapped range | OPEN / Owner trước P3/P5 policy; protocol operator tests vẫn required |
| ARC-D04, SEC-O04, ADR-0004 | Finite caps max reviewed spend, expiry=deadline candidate, zero-first/re-read/nonzero review, two revoke layers; signing purpose v1 chỉ on-chain tx | OPEN / Owner policy + P05-T08..11 before P2/P5; no implicit permit scope |
| FE-D07, P0-D07, ARC-D09/08, SEC-O07/08 | Observed inclusion vs C_FE vs consensus-finality vs C_IDX tách; confirmation counts/watch horizon per environment **chưa chọn** | OPEN / Owner trước execution config; P0-07 mới thiết kế C_IDX/W/read API |
| FE-D08, ARC-D09, SEC-O08 | Public pending-job restore schema/retention/privacy per chain/deployment; persisted hash/intent digest only, no signed secrets; no auto send | OPEN / Owner + lifecycle spike/tests before persistence bật P5 |
| FE-D09, P0-D09, ARC-D01/09, SEC-O08/09 | Candidates §L.1; Query/Node/tool/test/router exact patches/integrity/support/security review còn thiếu; poll/read-timeout/retry proposals §L.11 | OPEN / Owner selected graph + P06-SP01; compatibility peer match không security/build proof |
| ADR-0002/0003/0005, ARC-D02/03/06/07, SEC-O01..03/06 | Giữ canonical conventions/LP exit independence, A/B guard/feed/domain/fee numeric config vẫn §8 queue | PROPOSED/OPEN, không P0-06 tự duyệt; ABI/runtime depends P4 |

Không cần Owner cho từng chỉnh tài liệu trong task đã giao; các lựa chọn trên được chuẩn bị để review, **không xin và suy approval trong lúc viết**. P0-06 không tự chạy P0-07/P0-08/P0-09/P0-10 hoặc delegate independent review.

#### L.15 Design acceptance và interview evidence boundary

| P0-06 acceptance | Coverage / result ở mức thiết kế |
|---|---|
| A06-01 Architecture/responsibilities/5 data classes | §L.1..3; typed/source/security boundaries; READY_TO_IMPLEMENT qualifiers rõ |
| A06-02 Preserve UX/screens/phases | §3.A..K unchanged; PG-01..08 mapping §L.4, Activity/Lab P6 |
| A06-03 Exact-in/out end-to-end | EI-01..20/EO-01..08 §L.5; estimate/actual/full-fill/spend/refund semantics và proof dependencies |
| A06-04 Approval machine | §L.6 all9 states, current validity vs historical job, two layers/revoke/races; không signature permit extension |
| A06-05 Transaction lifecycle | §L.7 all15 states, original chain, unknown/replacement/reorg, success/effect/finality tách, no auto resubmit |
| A06-06 LP workflows | §L.8 five actions, NFT/operator/beneficiary/fees/principal/tick/slippage; oracle-independent direct exit |
| A06-07 Precision | §L.9 fifteen independent vectors linked ADR-0002, strict overprecision handling, bigint/rounding/format/zero/large/unit constraints |
| A06-08 Typed errors/security | §L.10 stage/outcome/reason, observable recovery, nested unknown, metadata/signer boundaries |
| A06-09 Cache/source consistency | §L.11 block/hash/generation/TTL/reconnect/reorg/receipt-vs-indexed policy; proposed numeric config remains OPEN |
| A06-10 Meaningful tests/traceability | §L.12 **44** scenarios đầy đủ9 fields + F0; FR/threat/FE-AC/phase linked; all TO_BUILD/NOT RUN |
| A06-11 Handoff/readiness | §L.13 future artifact/SDK/app adapters, integration order, SP01/SP02/blockers và required readiness labels |
| A06-12 Decision integrity | §L.14 giữ OPEN/PROPOSED, no financial/security/architecture self-approval; G0A/G0B/Owner acceptance riêng |
| A06-13 One file/Git/scope | §11.6 actual record + final report checks; no app/source install/on-chain/remote action; checksum/HEAD report after final commit |

Owner có thể dùng P06-FE-014/017/028/029/035 làm walkthrough phỏng vấn: giải thích approval xong phải quote lại, unused allowance khác refund, vì sao send timeout chưa biết tx đã mined, reorg phải rút success, và LP exit vẫn hoạt động khi feed hỏng. Đến P5/P6 phải mở provider timeline/decoded calldata/real receipt/trace đúng fixture để chứng minh, không chỉ đọc diagram hoặc screenshot mock. P0-06 chưa có demonstration/application evidence; design candidate không là frontend implementation acceptance, security review hoặc Owner PASS. Dừng tại P0-06 sau report/local commit.

### M. Chế độ hiển thị Dễ hiểu / Chuyên sâu (P5 UX phần 1 — Owner 18/11/2026)

**Quyết định (Owner, qua chat 18/11/2026; OWN-D18-02 + Prompt UX P5):** đầu trang có **một** công tắc hai chế độ hiển thị — **Dễ hiểu** (giải thích rõ cho người mới) và **Chuyên sâu** (cho người đã biết DeFi). Lần đầu mở trang: **Dễ hiểu**. Giao diện **Vietnamese-first**, có nút chuyển **EN** (nội dung EN = nội dung tiếng Anh hiện có). Chế độ và ngôn ngữ được ghi nhớ trong `localStorage` của trình duyệt (mọi đọc/ghi bọc `try/catch`; khi trình duyệt chặn storage, trang vẫn chạy với mặc định). Không đổi route.

**Nguyên tắc bất biến (vi phạm = dừng):**
1. Chế độ và ngôn ngữ **chỉ đổi cách hiển thị** (nhãn, giải thích, mức chi tiết). **Không đổi:** calldata, giới hạn slippage/deadline (minOut/maxIn, deadline, hạn Permit2), mọi kiểm tra an toàn (chain, account, deployment, quote stale, số dư, mô phỏng), thông báo lỗi/cảnh báo. Mã dựng giao dịch (`apps/web/src/app/**`, `packages/sdk`) không được phụ thuộc vào trạng thái chế độ/ngôn ngữ.
2. Cảnh báo rủi ro hiện **đầy đủ ở cả hai chế độ**. "Dễ hiểu" chỉ được **thêm** giải thích; không được bớt, ẩn hay làm nhẹ rủi ro. "Chuyên sâu" chỉ được **thêm** số liệu thô.
3. Không claim quá mức: giữ ý các dòng hiện có ("Local Anvil only · not audited · not production", "a passing simulation is not a guarantee of success", "no aggregate score"); bản tiếng Việt dịch đúng ý, không viết "an toàn", "chống MEV", "đã audit" (cùng nguyên tắc §3.H).
4. Thuật ngữ chuyên ngành giữ tiếng Anh, kèm giải thích tiếng Việt qua glossary.
5. Khung "Bảo vệ" (TradeGuard) ở trang Swap chỉ là chỗ chừa sẵn: pool của devstack local **chưa gắn hook**, nên UI ghi trung thực "Môi trường này chưa có pool gắn TradeGuard" và không hiển thị verdict/độ lệch giả. Nối dữ liệu TradeGuard thuộc gate sau.

**So sánh hai chế độ (trang Swap, phần 1):**

| Thành phần | Dễ hiểu | Chuyên sâu |
|---|---|---|
| Nhãn hai token | "Bạn bán / Bạn nhận" | "Bạn trả / Bạn nhận" (EN: "You pay / You receive") |
| Kiểu nhập | "Tôi nhập số lượng muốn BÁN" / "Tôi nhập số lượng muốn NHẬN" | `Exact in` / `Exact out` (kèm ký hiệu token) |
| Slippage | "Mức trượt giá tối đa (Slippage)" + giải thích | "Max slippage (%)" |
| Tóm tắt | Một câu: "Bạn bán tối đa X …, nhận tối thiểu Y …; giao dịch hết hạn sau N phút" — X/Y/N lấy từ đúng giới hạn sẽ ghi vào giao dịch | Bảng số: quoted, minOut/maxIn |
| Các bước | 1 Duyệt token (Approval, 0–2 giao dịch) → 2 Xác nhận swap, kèm giải thích vì sao có 2 bước (Permit2) | Danh sách bước như nhau, không giải thích |
| Số liệu thô | Không bắt buộc | raw amounts (base units), minOut/maxIn raw, deadline (unix timestamp), spender (Universal Router qua Permit2), calldata thu gọn + hash |
| Cảnh báo/lỗi | Đầy đủ + giải thích | Đầy đủ |
| Tooltip thuật ngữ | Có (component `Term`) | Có |

**Ngôn ngữ:** mặc định `vi`; nút EN đổi toàn bộ chuỗi đã i18n; thuộc tính `lang` của trang đổi theo. i18n tối giản tự viết (không thêm thư viện). Chuỗi chưa dịch phải hiện bản EN, không để trống.

**Trạng thái ví (4 trạng thái bắt buộc, cả hai chế độ):**

| Trạng thái | Chữ hiển thị (VI) | Hành động |
|---|---|---|
| Chưa có ví | "Chưa kết nối ví" — biến thể: không phát hiện tiện ích ví / có tiện ích nhưng chưa kết nối | Nút "Kết nối ví" (nếu có tiện ích) hoặc hướng dẫn cài ví; nút giao dịch disable kèm lý do |
| Đang kết nối | "Đang chờ ví xác nhận…" | Nút "Hủy" để quay lại; có giới hạn thời gian chờ, hết hạn thì báo rõ |
| Đã kết nối | Địa chỉ rút gọn + chain | "Ngắt kết nối" |
| Sai chain | "Ví đang ở chain N, cần chain 31337" | "Chuyển mạng" (chỉ khi người dùng bấm); giao dịch bị chặn |

**Glossary (từ điển thuật ngữ) — nguồn: `apps/web/src/i18n/glossary.ts`, giải thích VI tối đa 2 câu; tooltip mở bằng hover, focus bàn phím và chạm (chạm ra ngoài hoặc Escape để đóng), có `aria-describedby`:**

| Key | Tên (EN) | Giải thích (VI) |
|---|---|---|
| slippage | Slippage | Mức chênh lệch giá tối đa bạn chấp nhận giữa lúc báo giá và lúc giao dịch được khớp. Nếu giá đi xa hơn mức này, hợp đồng từ chối giao dịch. |
| exact-in | Exact input | Bạn cố định số lượng token BÁN ra. Số token nhận về là ước tính, có mức tối thiểu (minOut). |
| exact-out | Exact output | Bạn cố định số lượng token muốn NHẬN. Số token phải trả là ước tính, có mức tối đa (maxIn). |
| min-max | minOut / maxIn | Giới hạn được ghi vào giao dịch: nhận ít nhất minOut hoặc trả nhiều nhất maxIn. Hợp đồng kiểm tra giới hạn này và từ chối (revert) nếu bị vượt. |
| deadline | Deadline | Thời điểm sau đó giao dịch hết hiệu lực. Nếu được khớp trễ hơn, hợp đồng từ chối giao dịch. |
| permit2 | Permit2 | Hợp đồng chuẩn của Uniswap để quản lý quyền dùng token. Bạn duyệt token cho Permit2, rồi Permit2 cấp cho router một hạn mức có số lượng và thời hạn cụ thể. |
| allowance | Allowance / approval | Quyền bạn cho một địa chỉ khác (spender) dùng token của bạn tới một hạn mức. Ứng dụng này chỉ xin đúng số lượng cần, không xin vô hạn. |
| pool | Pool | Kho thanh khoản chứa hai token để đổi qua lại. Giá trong pool thay đổi sau mỗi giao dịch. |
| tick-range | Tick / range | Tick là các mốc giá rời rạc của Uniswap v4; range là khoảng giá giữa hai tick. Thanh khoản của LP chỉ được dùng khi giá nằm trong range. |
| liquidity | Liquidity | Lượng token mà nhà cung cấp thanh khoản (LP) gửi vào pool để người khác swap. LP nhận phí giao dịch và chịu rủi ro khi giá biến động. |
| lp-nft | LP NFT | NFT đại diện cho một vị thế thanh khoản. Ai giữ NFT thì có quyền quản lý vị thế đó. |
| fee-tier | Fee tier | Mức phí người swap trả cho LP, tính theo bps hoặc %. Với pool gắn TradeGuard, phí có thể đổi theo độ lệch giá. |
| oracle | Oracle | Nguồn giá tham chiếu bên ngoài pool. Ở môi trường local này oracle là bản mô phỏng (mock), không phải giá thị trường thật. |
| tradeguard | TradeGuard | Hook của LiqSentry so giá pool với oracle TRƯỚC mỗi swap, có thể chặn swap hoặc đổi phí. Nó không kiểm tra giá sau swap và không bảo đảm giao dịch có lợi. |
| deviation | Deviation (bps) | Độ lệch giữa giá pool và giá oracle, tính bằng basis point (1 bps = 0,01%). Độ lệch càng lớn thì phí càng cao, và swap làm lệch thêm quá ngưỡng sẽ bị chặn. |
| gas | Gas | Phí mạng trả để xử lý giao dịch, tính bằng ETH. Trên Anvil local, ETH chỉ là tiền thử nghiệm. |
| simulation | Simulation | Chạy thử giao dịch (không gửi) để phát hiện lỗi trước khi ký. Mô phỏng thành công không bảo đảm giao dịch thật sẽ thành công. |
| anvil | Anvil / chain 31337 | Anvil là blockchain thử nghiệm chạy trên máy của bạn; 31337 là mã chain của nó. Token và giao dịch ở đây không có giá trị thật. |

Có thể thêm mục (ví dụ quote, spender, calldata, receipt) khi UI dùng; mọi key dùng trong UI phải có trong glossary (kiểm bằng unit test, FE-AC-17).

**Deadline (đã quyết — Owner 18/11/2026, v2.40):** deadline swap GIỮ **300 s (5 phút)** như code (`apps/web/src/app/swap.ts` `DEFAULT_TTL_SECONDS`); DEC-07/FE-D02/P0-D03 đã sửa theo (trước v2.40 ghi đề xuất 20 phút). Câu tóm tắt hiển thị đúng giá trị code đang dùng. Ghi chú: đổi deadline là đổi calldata nên mọi thay đổi cần Owner duyệt, không làm trong gate UX.

**Tiêu chí nghiệm thu mới:** FE-AC-16..19 (§3.I). **Trạng thái:** IN PROGRESS — P5 gate UX phần 1 (trang Swap + hạ tầng). Phần 2 (Liquidity, Risk & Activity, mở rộng glossary) chưa làm. *(Cập nhật v2.44: phần 1, phần 2 và Phase 2/3 đã xong; P5 = PASS theo Owner 19/11/2026 — §11.34.)*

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
| FE | React/Vite/TS/viem; 7 màn hình chức năng + 404 *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)* |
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
- `ADR-0003 — deviation-fee-policy`: 10/30/60 bps tiers, exact boundary definitions, dynamic fee override bit, deterministic rule; v1 **đề xuất** fee tiers không phụ thuộc trade direction (giảm độ phức tạp và tránh policy chưa xác định). *(v2.34: đề xuất P0-05 này đã được thay — Owner chọn ADR-0003 Option B 17/11/2026: swap improving trả 10 bps ở mọi độ lệch, p4-13 `b0bc8d3`; xem §8.3. ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED.)*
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
2. **P0-D02 — FE style:** dark palette, VN default, desktop+mobile wireframes theo FE spec. *(v2.39: ngôn ngữ và chế độ hiển thị đã có quyết định Owner 18/11/2026 — §3.M; palette/tokens vẫn PROPOSED.)*
3. **P0-D03 — Slippage/Deadline:** default 50 bps (v2.47, Owner 02/12/2026, theo code, §11.35) / deadline 5 phút = 300 s (Owner 18/11/2026, v2.40; đổi deadline là đổi calldata nên cần Owner duyệt); custom Swap 10–500 bps, Liquidity 5–500 bps, cấm 0, > 100 bps cảnh báo (v2.47, theo code); confirm UI.
4. **P0-D04 — Oracle config:** mock feed, heartbeat/maxAge, threshold `maxDeviationBps`, decimals policy. **Chưa chốt giá trị maxAge, maxDeviation trong v1**. *(P7-F5D, 16/12/2026: câu in đậm là ghi chép cũ. Owner ĐÃ ĐÓNG 16/12/2026 (§0.5): Chainlink ETH/USD, `maxAge` 7200 s, `maxDeviationBps` 200; xem dòng P0-D04 ở §11.1.)*
5. **P0-D05 — Fee policy:** exact 10/30/60 bps tiers cho swap worsening; swap improving = 10 bps ở mọi độ lệch (ADR-0003 Option B, Owner quyết định 17/11/2026, p4-13 `b0bc8d3`; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED), validation on chain.
6. **P0-D06 — Sepolia guard reject evidence (đã chốt, v2.48; chỉ thị Owner P7-6c-12, 10/12/2026):** bằng chứng chính cho “swap bị chặn” là `eth_call` tại một block xác định (kèm block context và revert bytes), KHÔNG phải giao dịch revert thật on-chain; không trả phí gas cho reverted tx chỉ để có hash. Tiêu chí P7 (§1 PASS khi, FR-022) đã sửa theo. Tuyệt đối không dùng kết quả eth_call như bằng chứng “confirmed transaction”; mọi phần trình bày phải mô tả đúng loại bằng chứng này.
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
    W["User wallet"] -->|"account and signatures"| FE["React TypeScript - viem"]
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

**LP slippage** (v2.47, Owner 02/12/2026, theo code `apps/web/src/lib/slippage.ts`: mặc định 0,5%, 0,05–5%, cấm 0, > 1% cảnh báo, > 5% từ chối; §11.35): cùng-block estimate của explicit L; max_i=ceil(required_i×(B+sLP)/B) cho mint/increase; min_i=floor(principalOut_i×(B−sLP)/B) cho decrease/close. Zero component không biến thành unlimited. sLP/defaults: xem v2.47 ở đầu đoạn; rounding fixtures còn OPEN; không tự coi swap tolerance là LP policy được duyệt.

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

Miền này **không bao phủ toàn TickMath**. Giá pool ngoài domain bị reject, kể cả direction phục hồi; actor đẩy pool ra domain có thể gây swap DoS. *(v2.34: câu trên là thiết kế P0-03; hành vi hiện hành là đường saturate do Owner duyệt 17/11/2026 — spot ngoài miền được coi là lệch bão hòa, swap improving được phép với 10 bps, worsening revert `WorseningSwapBlocked`, mép không chắc chắn fail-closed `PriceDomainUnsupported`; p4-09 `100113b`, p4-13 `b0bc8d3`; xem §8.2.2 mục 2.)* LP exits vẫn không phụ thuộc domain/oracle. Owner cần duyệt liveness tradeoff hoặc giao thiết kế full-domain math trước P4; chưa coi cap này ACCEPTED. Canonical quantization nhỏ hơn một đơn vị 10^-18; threshold policy được định nghĩa trên P18/O18 integer, không trên display.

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

ARC-D07 hiện hành (ADR-0003 Option B, Owner chọn 17/11/2026, p4-13 `b0bc8d3`; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED): swap initially improving trả 10 bps ở **mọi** độ lệch (kể cả đường saturate); swap worsening hoặc tại P18=O18 trả tier ≤50 bps →10 bps; (50,200]→30 bps; >200→60 bps (với M=200 tier 60 không còn đường tới). Bản đề xuất P0-03 “tier độc lập direction” đã được thay. Một tx nhiều swap có thể né tier 30 bps (R2-L2, giới hạn đã biết, TH-049). Raw units 1000/3000/6000 (1 bps=100 units); return bitwise OR với 0x400000. Tiers và M độc lập; rejected swap không có executed fee. Không thêm stored-fee mutation/admin route cạnh tranh policy.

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

Optional GuardEvaluated event: poolId, source/updatedAt, pre-swap S/P18/O18, deviation display, direction và selected LP units. Đây là pre-state telemetry, không thay receipt/Swap event. Revert xóa emitted events của failed execution; Quoter eth_call không persist logs. Không thể đếm guard rejects toàn chain chỉ từ hook logs; rejection evidence là error/call/receipt có context. Event schema/gas còn OPEN ARC-D06. *(P7-F5E G1, 16/12/2026: ARC-D06 DECIDED; event này không được dựng, `src/tradeguard/LiqSentryHook.sol` không khai báo event nào; xem §11.1 ARC-D06.)*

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

#### 6.8.7 P4 implementation map — IMPLEMENTED (local, PASS_CANDIDATE, chưa review độc lập)

| Thành phần | File | Vai trò / quyết định chính |
|---|---|---|
| PriceMath | `src/tradeguard/libraries/PriceMath.sol` | P18 từ `sqrtPriceX96` cho cả hai thứ tự, scale `10^(18+dW−dQ)` một lần (không floor sớm); range-check S ≤ 2^128−1 **trước** khi bình phương; `FullMath.mulDiv` floor; O18 = answer×10^(18−d) với bound kiểm trước phép nhân |
| DeviationMath | `src/tradeguard/libraries/DeviationMath.sol` | `deviationBps` làm tròn **lên** (ceil): với ngưỡng nguyên T, `ceil(x) ≤ T ⇔ x ≤ T`, nên tương đương chính xác cross-product §6.8.2; `decreasesCanonical = (wethIsCurrency0 == zeroForOne)` |
| FeePolicy | `src/tradeguard/libraries/FeePolicy.sol` | `feeForSwap(ceilBps, improving)` (p4-13, Option B): improving → 1000 pips; còn lại `feeFor(ceilBps)` → 1000/3000/6000 pips; flag `0x400000` do hook OR, không nằm trong fee |
| IPriceOracle / MockPriceOracleAdapter | `src/tradeguard/interfaces/IPriceOracle.sol`, `src/tradeguard/oracle/MockPriceOracleAdapter.sol` | Round kiểu Chainlink do **một updater immutable** ghi (LOCAL only); đọc = validate theo thứ tự answer>0 → updatedAt≠0 → không future → age ≤ maxAge → decimals khớp → bound → normalize; mọi lỗi là custom error, không giá mặc định |
| LiqSentryHook | `src/tradeguard/LiqSentryHook.sol` | Tự implement `IHooks` (không có BaseHook ở periphery đã pin); `beforeSwap` là `view`; thứ tự: caller=PoolManager → full PoolKey → oracle → domain → hướng → fee `| OVERRIDE_FEE_FLAG`; 8 callback còn lại revert `HookNotImplemented`; constructor validate tham số, orientation oracle, và đúng bit 0x0080 qua `Hooks.validateHookPermissions`; tham số `sender` **bị bỏ qua có chủ ý** (qua UniversalRouter nó là router, không phải ví trader) |
| Triển khai | `test/tradeguard/helpers/TradeGuardFixture.sol`, `script/local/P4TradeGuardLocal.s.sol` | Salt CREATE2 đào bằng `HookMiner` (chỉ có ở `lib/v4-periphery/test/shared`); số vòng đào phụ thuộc initcode (đổi khi source/metadata đổi) — ghi lại ở §11.29 |

```text
Trader ──execute(V4_SWAP)──► UniversalRouter ──unlock──► PoolManager.swap(key, params)
                                                    │  msg.sender của swap = UniversalRouter
                                                    ▼
                         LiqSentryHook.beforeSwap(sender=Router, key, params)  [view, không giữ token]
                           1 msg.sender == PoolManager ?            else NotPoolManager
                           2 key == supportedKey() ?                else UnsupportedPool
                           3 oracle.latestPrice18(maxAge)           else lỗi oracle (fail-closed)
                           4 P18 = PriceMath(slot0.sqrtPriceX96)     else PriceDomainUnsupported
                           5 within(M) || improving(zeroForOne) ?   else WorseningSwapBlocked(P18,O18)
                           6 return (selector, 0, fee | 0x400000)   fee = tier(ceil deviation TRƯỚC swap)
                                                    ▼
                         core swap (giá sau swap KHÔNG được hook kiểm) → Swap event (fee thực thi)
LP: PositionManager.modifyLiquidities ─► PoolManager.modifyLiquidity  (hook không có bit LP ⇒ không gọi oracle)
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

Giữ React/TypeScript/viem và UI §3. *(P7-F5D, 16/12/2026: stack thật là React + TypeScript + Vite + viem, không wagmi, Tailwind hay TanStack Query: §11.28, `apps/web/package.json`; OWN-D16-04.)* Các use* dưới đây là conceptual app adapters, không tuyên bố tên SDK API đã pin. Components không tự encode arbitrary calldata; chain/domain layer giữ integer math, ABI và approved manifest.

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

Decode nested Router/PoolManager/Hook errors bằng ABI pinned; unknown giữ nhãn unknown/raw expandable detail. Receipt không bảo đảm có revert payload; simulation/replay cùng block chỉ là evidence bổ sung, không claim exact intra-block reconstruction khi không có source. UI confirmation count và cancellation copy còn OPEN. *(P7-F5G G1, 16/12/2026: cả hai đã đóng ở §11.1 ARC-D09: số xác nhận ACCEPTED AS BUILT cho testnet (P7-F5F G1, P0-D07); chữ hủy/lỗi ACCEPTED AS BUILT (Owner 16/12/2026). "Cancelled" đang dựng chỉ là từ chối trước broadcast; app không tự gửi hủy sau broadcast.)*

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
| §1 improving fee discount vs §4 direction-independent proposal | §6.8.4 giữ choice OPEN, không silent discount. *(v2.34: đã giải quyết — Owner chọn ADR-0003 Option B 17/11/2026, improving 10 bps mọi độ lệch, p4-13 `b0bc8d3`; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED; §6.8.4/§8.3.)* |
| §1 Permit2 “nếu dùng” vs FR-006 two-layer flow | §6.5 mô tả actual payment path của source snapshot; không bỏ Permit2 khi Router/PosM cần |
| FR-004 fixed input vs Router có thể partial consumption | §6.6 proposed exact SETTLE/net-zero plan; cần proof/Owner decision trước P2 |
| §3 TxStatus subset vs FR-008 replacement/unknown | §6.10 bổ sung integration states để P0-06 review |
| §3 LP owner-only copy vs FR-010 approved operator | Contract auth theo chain; operator CTA/beneficiary còn OPEN, DB không cấp quyền |
| §3 FE evidence gộp P5 vs §2 Activity/Lab P6 | P5 receipt/shell tách indexed history; P6 nghiệm thu integration phần phụ thuộc |
| §1 Phase 0 ba ADR vs §4 G0A năm | OPEN alignment, khuyến nghị năm ADR đã liệt kê §8 |
| §1 P7 rejected tx thật vs FR-022/P0-D06 contextual eth_call | Đã chốt (v2.48, P0-D06): bằng chứng chính là `eth_call` tại một block, không phải tx revert on-chain; §1 và FR-022 đã sửa; không gọi simulation là confirmed rejection |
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
| ARC-D07 / P0-D05 / ADR-0003 | Option B (Owner 17/11/2026, p4-13 `b0bc8d3`): improving = 10 bps mọi độ lệch, worsening theo tier 10/30/60 bps (với M = 200 bậc 60 bps không đạt được, AUD-08, §8.3), cross-product boundaries; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED | Recovery incentives/manipulation chưa economic proof (TH-024 OPEN: sandwich cùng hướng) |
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
| LIM-10 | *(v2.47, Owner 02/12/2026)* A-02/R2-L3: pool có hook có thể bị khởi tạo hoặc dời giá trước khi LP nạp thanh khoản. Biện pháp là vận hành (init+mint một tx; kéo về giá oracle rồi nạp trong một tx; UI cảnh báo pool lệch/thanh khoản mỏng). Dời giá pool có thanh khoản của người khác vẫn làm được, chi phí tăng theo thanh khoản; PoC không mô phỏng MEV | TH-049; §8.2.2 R2-L3; pp7-06 |
| LIM-11 | *(v2.47)* I-02: hook KHÔNG tự kiểm `updatedAt`; hook tin adapter oracle. Mọi adapter phải qua suite độ tươi oracle (pp7-05 `eda350e`); phải xem lại nếu có nhiều adapter | TH-017..019; §8.2.2 |
| LIM-12 | *(v2.47)* Permit2 của UniversalRouter là `internal immutable`, SDK/web không ràng buộc được (chỉ ràng qua `PositionManager.permit2()`); quoter giả trả đúng `poolManager()` vẫn lọt kiểm tra mặc định | TH-001/003; §8.7.1 (FB-2) |
| LIM-13 | *(v2.47)* Indexer: owner/superuser của DB vượt mọi trigger/guard; nhóm "writer bị chiếm" (R-01 giả `reorg_log` để giấu block canonical, resurrection) hoãn sang P7 cùng DB-hardening (cảnh báo `audit_log`, ràng buộc 31337 ở DB). *(v2.48)* R-01 từ P7-2 (`services/indexer/db/migrations/0014_reorg_log_audit.sql`, commit `a1595b4`) là **phát hiện, không ngăn chặn**: dòng `reorg_log` giả vẫn được ghi, nhưng để lại `audit_log` kind `reorg_unexplained` và một dòng `canonical_flip` cho mỗi block bị giấu (`services/indexer/test/db/guards-p7.pg.ts:51`); rewind thật làm bằng tay qua `cas_checkpoint` không bị audit, chỉ lộ ra qua `datasetRevision` mới (`:91`); `audit_log` chỉ được đọc bằng `services/indexer/scripts/audit-check.ts` (chạy tay, exit 1 khi có dòng mới), chưa có cảnh báo tự động; resurrection và owner/superuser vẫn không bị chặn. *(v2.48, P7-6c-13)* Ràng buộc 31337 ở DB **không còn hoãn**: migration `services/indexer/db/migrations/0015_head_regressed_chain.sql` (commit `61c06ef`, đã trên `main`) là trigger BEFORE INSERT trên `reorg_log`, từ chối dòng `reason = 'head_regressed'` ở namespace không thuộc chain 31337 bằng lỗi `LQ007`, với mọi role kể cả owner, và cả transaction `store.rewind` rollback theo (`services/indexer/test/db/guards-p7.pg.ts:201`, `:214`). Phạm vi: chỉ lý do `head_regressed`; dòng `reason = 'reorg'` vẫn được nhận (R-01 ở trên vẫn chỉ phát hiện). Còn lại là giới hạn: owner/superuser vẫn tắt hoặc xóa được trigger này như mọi trigger khác | TH-034/035; §9.12.3 |
| LIM-14 | *(v2.47)* SDK: prototype pollution (FB4-N2) nằm ngoài phạm vi — cần chạy JS trong trang; biện pháp là CSP ở P7. Xác nhận HIGH hai lần và tick bị xóa mỗi block trên chain thật (FB4-D1) hoãn sang P7 *(P7-F5c: FB4-D1 ĐÓNG, không áp dụng — không luồng web nào tạo plan HIGH; §11.35. P7-F5B, 16/12/2026: khẳng định này được test `apps/web/test/sdk-high-risk-guard.test.ts` ghim)* | TH-045; §11.35 |
| LIM-15 | *(v2.48)* Web/SDK: một vị thế thuộc pool không hỗ trợ (`currency0 = address(0)`, pool native ETH; ví dụ token 42956) làm SDK từ chối pool đó (đúng thiết kế, `packages/sdk/src/config.ts:26`, `README.md#known-security-limitations-not-fixed-by-this-repo`, mục "Known security limitations (not fixed by this repo)") và **cả bảng LP** của ví đó báo lỗi, kể cả vị thế được hỗ trợ. Bản sửa SDK (bỏ qua vị thế không hỗ trợ, kèm cảnh báo) **Owner ĐÃ DUYỆT 10/12/2026**. Trạng thái: **ĐÃ LÀM** (P7-6c-15, commit `5b78c4b`): `readPositions` bỏ qua vị thế có pool bị SDK từ chối và trả danh sách `skipped`; bảng LP hiện một dòng "Bỏ qua N vị thế…" thay vì lỗi cả bảng; thao tác trực tiếp trên pool đó vẫn bị chặn. Test: `packages/sdk/test/position-scan.test.ts`, `apps/web/test/lp-skip-unsupported.test.ts`. Self-review, chưa Owner PASS | — (không có TH tương ứng); `THREAT-MODEL.md` §7 mục 2 (TM-NEW-01) |
| LIM-16 | *(v2.48)* API: `/v1/sync` có thể báo lag 0 khi trạng thái là `DEGRADED`, vì `observed_head` đông cứng lúc lỗi (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:48`; `docs/deploy/RUNBOOK-P7-5-HOSTING.md:308` trước P7-6c-15 dặn đừng tin `lagBlocks` khi `DEGRADED`). Bản sửa **Owner ĐÃ DUYỆT 10/12/2026**. Trạng thái: **ĐÃ LÀM** (P7-6c-15, commit `9f5aaad`): `observed_head` chỉ được tin khi worker `SYNCING`, còn tươi và checkpoint canonical; mọi trạng thái khác (gồm `DEGRADED`) trả `lagBlocks: null` kèm `lagUnknownReason`, không còn ra 0; web hiện "Độ trễ: chưa xác định"; smoke in lý do. Test: `services/indexer/test/unit/api-sync-lag.test.ts`, `services/indexer/test/unit/smoke-hosted.test.ts`, `apps/web/test/sync-lag-unknown.test.ts`; `services/indexer/test/db/api-routes-pos.pg.ts` đã cập nhật nhưng chưa chạy cục bộ (không có docker). Self-review, chưa Owner PASS | TH-037 (dữ liệu cũ bị gắn nhãn tươi); `THREAT-MODEL.md` §7 mục 4 (TM-NEW-02) |
| LIM-17 | *(v2.48)* RPC công khai không như nhau: publicnode không trả dữ liệu `eth_getBlockReceipts` cho worker trên Render (worker kẹt `DEGRADED`, `receipts_missing`, fail-closed đúng thiết kế; `docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:23`), và với lịch sử đã prune trả **HTTP 200 kèm lỗi JSON-RPC 4444** cho lần quét `eth_getLogs` của bảng LP (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:187`). Đã xử lý: worker (`docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:26`) và lần quét log của web (`RUNBOOK-P7-5-HOSTING.md:188`) chuyển sang Tenderly gateway. Còn lại: một nhà cung cấp đã kiểm, giới hạn tốc độ chưa biết, không có failover (`RUNBOOK-P7-5-HOSTING.md:189`, `:284`) | TH-036; `THREAT-MODEL.md` §7 mục 1 |
| LIM-18 | *(v2.48)* Hosting miễn phí ngủ: Render free ngủ sau 15 phút không có lưu lượng, worker chỉ chạy khi dịch vụ thức, Neon free ngủ sau 5 phút (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:224`, `:86`), nên dữ liệu có thể cũ. Số đo thật (mẫu nhỏ, không phải benchmark): thức dậy 39,7 s (06/12/2026) và 28,6 s (07/12/2026); bắt kịp ~3,8 block/s với 10 block/pass và ~8 block/s với 100 block/pass (824 block trong ~102 s), mỗi cấu hình một lần đo (`docs/deploy/RUNBOOK-P7-5-HOSTING.md:226-228`; `docs/deploy/INCIDENT-2026-12-06-hosted-worker.md:26`); ~40 phút cho ~19 000 block là phép nhân, chưa đo. Trong lúc bắt kịp `/v1/sync` báo `CATCHING_UP`/`STALE` (`RUNBOOK-P7-5-HOSTING.md:229`) | TH-037; `THREAT-MODEL.md` §7 mục 3 |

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
| TH-024 | Fee incentives | A01/A03 | T04/T06 | Tier phụ thuộc pre-spot; size/gas/inventory thuận lợi | (A cũ) manipulate tier, improving trade chịu 60bps. (B, v2.32) improving luôn 10 bps; front-run đẩy tier để nạn nhân **cùng hướng** (worsening) trả 30 bps, back-run improving trả 10 bps — sandwich cùng hướng | Adverse LP/trader economics; trong fixture ADV-P4-02c kẻ tấn công (không phải LP) lãi +18,484787 MockUSDC, trong đó F-02 đóng góp 10,736328 (§8.3) | ĐK: phải đo net PnL, vốn, repayments | MEDIUM | M07: deterministic policy, adversarial PnL sweep; ADR-0003 Option B (Owner chọn 17/11/2026) | MEV sandwich chung của AMM; không có convergence/profit proof; tiers độc lập M. **v2.34 — đã đo (review lần 2, nạn nhân bán 1 WETH, một fixture; bảng ở §8.3):** lãi tối đa kẻ tấn công khi pool bắt đầu đúng giá oracle: M=100 → 18,88; M=200 → 37,67; không M → 84–175 (theo slippage nạn nhân); pool lệch sẵn +500 bps có lợi cho nạn nhân (M=200) → 117,92 MockUSDC. M là cần gạt thật nhưng chỉ khi pool bắt đầu đúng giá oracle; Owner GIỮ M=200 mặc định (18/11/2026); chi phí chặn nhầm của M nhỏ hơn **chưa đo** (TODO P7, oracle thật) | ADV-019 | P4/P6 | **OPEN**; EXECUTED_FOUNDRY một fixture (`b0bc8d3`, `docs-01/adv-p4-02-vv.log`; review lần 2 `rv2/p1-poc-run2.log`); CE-02 sensitivity |
| TH-025 | C05 bounded math | A03/A07 | T02/T06 | Accepted domain cap; pool bị đẩy ra domain | Swap từ state trong domain đi tới S vượt cap, lần sau kể cả improving bị reject | (Trước p4-09) persistent swap DoS; owner không có emergency bypass | DỄ trên pool mỏng/rỗng (PoC p4-08) | MEDIUM | M06/M07/M08 + đường saturate (ADR-0002 §8.2.2 cập nhật 17/11: improving 10 bps, worsening `WorseningSwapBlocked`, mép không chắc chắn → `PriceDomainUnsupported`) + init+mint nguyên tử trên Anvil (p4-10) | Pool mỏng vẫn bị đẩy ra mép miền được, nhưng phục hồi được bằng swap improving; init+mint nguyên tử chỉ có trong script Anvil. **v2.34 (R2-L3):** front-run `initialize` ở giá xấu làm tx init+mint của LP revert an toàn (p4-14) nhưng PoolKey duy nhất của hook kẹt ở giá kẻ tấn công với L=0; RUNBOOK phục hồi là **điều kiện bắt buộc trước P7** (chưa viết, chưa code; phương án ở §8.2.2 mục 3) | ADV-016/017; `test/tradeguard/poc/` | P4 | INFERRED → EXECUTED (PoC p4-08 `86ec5c3`, 8/8 đỏ có chủ đích `p4-fixes/gate1-poc-before-fix.log`) → **MITIGATED** (p4-09 `100113b`: 8/8 PoC xanh `p4-fixes/gate2-poc-after-fix.log`; p4-10 `1d0f816`: `p4-fixes/gate3-p4_run.log`) |

**P4-00 verification note (16/11/2026, source-only, tests NOT_RUN):** TH-012/013/014/016/021/023 đã được đối chiếu với source đã pin tại §8.2.4 (caller check phải tự viết; flags exact theo HookMiner; full PoolKey gồm `fee = 0x800000`; hướng theo `zeroForOne` cho cả exact-in/out; post-price không quan sát được trong `beforeSwap`). Bổ sung:

| Threat ID | Component | Asset | Actor | Preconditions | Attack scenario | Impact | Likelihood/feasibility | Severity | Mitigation | Residual risk | Required test ID | Target phase | Evidence status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TH-049 | Router + beforeSwap A | A01/A03 | T02/T03/T06 | Swap đi qua UniversalRouter/V4Router; guard A chỉ thấy pre-state | `V4Router._swap` đặt price limit MIN+1/MAX−1 nên một swap "improving" lớn có thể vượt qua oracle tới phía bên kia; trader chỉ có `amountOutMinimum/amountInMaximum`, không có giới hạn giá | Post-deviation > M dù guard cho phép; không phải bypass oracle validity | DỄ với size đủ lớn | MEDIUM | Công bố giới hạn; test overshoot P4-05; B (afterSwap) chỉ khi Owner đổi ADR | Còn nguyên với phương án A. **v2.34 — cùng lớp (hook chỉ kiểm trước TỪNG swap), Owner CHẤP NHẬN 18/11/2026 là giới hạn đã biết của P4:** (R2-L1) một tx UniversalRouter `V4_SWAP` nhiều swap — mua lùi (improving, 10 bps) vào trong M rồi bán — khớp được lệnh worsening khi pool đã lệch > M: PoC 4f pool −300 bps, bán thẳng 5 WETH revert `WorseningSwapBlocked`, tx gộp (mua lùi 6.000 MockUSDC) khớp, pool kết thúc −560 bps; (R2-L2) cùng cách né tier 30 bps của lệnh worsening: PoC 4g pool −150 bps, tách lệnh lợi hơn bán thẳng +0,467588 / +45,685939 / +143,122379 MockUSDC với X = 2/10/30 WETH (LP mất phần chênh). Bằng chứng: review lần 2 (Claude, cùng họ model) `~/liqsentry-clean-checks/rv2/p1-poc-run2.log`, PoC ngoài repo `rv2/poc/RV2Economics.t.sol`, một fixture. Sửa tận gốc cần afterSwap/post-check (DEC-02, ADR-0002 B) — **hoãn**, không làm ở P4. **v2.38 (Owner 18/11/2026):** giới hạn ĐÃ CHẤP NHẬN; phải xác nhận lại ở cổng P7 trước mọi tuyên bố công khai; afterSwap vẫn chỉ là ứng viên | P4-05-OVERSHOOT | P4 | VERIFIED_AGAINST_SOURCE `peri/V4Router.sol:205-211`; test EXECUTED (Foundry) tại P4-05 bên dưới |

**P4-05 adversarial evidence (16/11/2026, Claude, Foundry EVM; chưa có review độc lập).** File `test/tradeguard/TradeGuardAdversarial.t.sol`; fixture WETH(18)/MockUSDC(6), L=2e16 trong range P2, M=200 bps, maxAge=3600 s, oracle 18 decimals. Test xanh ở đây nghĩa là **giới hạn có thật và tái hiện được**, không phải đã được giảm thiểu.

| Threat | Test ID (hàm) | Kết quả đo được | Residual risk | Evidence status |
|---|---|---|---|---|
| TH-021, TH-049 | ADV-P4-01 `test_ADV_P4_01_overshoot_improvingSwapEndsBeyondM_onOtherSide_bothOrders`; ADV-P4-01b `test_ADV_P4_01b_TH049_tightestSlippageLimitDoesNotBoundPostPrice` | Pool cao hơn oracle **+301 bps**; bán 20 WETH (improving) kết thúc **−741 bps** phía bên kia, cả hai thứ tự token (v2.32: số đo lại tại `b0bc8d3`, phí improving 10 bps theo F-02, `~/liqsentry-clean-checks/docs-01/adv-p4-01-vv.log`; bản 16/11 với phí 60 bps là −737 bps); swap bán tiếp bị chặn `WorseningSwapBlocked`. Với `amountOutMinimum` = đúng output (chặt nhất có thể) swap vẫn overshoot; `exactOut+1` revert vì **output**, không vì giá | Nguyên vẹn dưới phương án A; chỉ công bố giới hạn. B (afterSwap) chỉ khi Owner đổi ADR-0002 | EXECUTED_FOUNDRY (limitation witness) |
| TH-024 | ADV-P4-02 `test_ADV_P4_02_feeTierManipulation_improvingVictimKeeps10bps_withNumbers` (tên trước p4-13: `..._frontRunRaisesVictimFee_withNumbers`); ADV-P4-02b `test_ADV_P4_02b_pushBeyondM_blocksOtherTradersDirection_withCost`; ADV-P4-02c `test_ADV_P4_02c_F02_sameDirectionVictim_paysTier_attackerBackRunAt10bps_numbers` | Front-run bán 1,8 WETH đẩy giá ~−98 bps. Bản 16/11 (policy A): phí nạn nhân (mua WETH 3.000 MockUSDC) từ 10 lên 30 bps = +6,000000 MockUSDC, kẻ tấn công lỗ 40,149525. **Từ p4-13 (B):** nạn nhân mua WETH là improving nên giữ **10 bps**; kẻ tấn công **không phải LP** lỗ ròng **40,208223 MockUSDC** (định giá theo oracle; `docs-01/adv-p4-02-vv.log`). **ADV-P4-02c:** nạn nhân cùng hướng (bán WETH) trả 30 bps, back-run improving trả 10 bps → kẻ tấn công lãi **+18,484787 MockUSDC** (chi tiết §8.3). Đẩy 4 WETH ra ngoài M chặn mọi lệnh bán WETH của người khác; chi phí mark-to-oracle ngay sau cú đẩy **141,770496 MockUSDC** (chưa đo round-trip). Bất kỳ ai mua vào (improving) đều gỡ chặn | Biến thể kẻ tấn công **là LP** (thu lại một phần phí) chưa mô hình; không có chứng minh lời/lỗ tổng quát. TH-024 vẫn OPEN | EXECUTED_FOUNDRY (một fixture, không tổng quát) |
| TH-016, TH-017 | ADV-P4-03 `test_ADV_P4_03_wrongOrientation_wouldInvertDeviation_andIsRejected`; ADV-P4-03b `..._wrongOracleDecimals_wouldScaleBy1e10_andFailsClosed`; ADV-P4-03c `..._tokenOrderMirror_sameDecisionDifferentZeroForOne` | Đảo orientation trên cùng S cho độ lệch >10^6 bps và chặn sai chiều; hook **suy ra** thứ tự từ địa chỉ và revert `OracleOrientationMismatch` với oracle đảo cặp. Feed 8 decimals khi cấu hình 18 → `OracleDecimalsMismatch` (swap fail-closed) thay vì lệch 10^10 lần. Hai thứ tự: cùng quyết định dù `zeroForOne` của "bán WETH" khác nhau | Giá **fresh nhưng sai** vẫn qua; token khai `decimals()` sai không bị phát hiện | EXECUTED_FOUNDRY |
| TH-020 | ADV-P4-04 `test_ADV_P4_04_mockUsdcIsFreelyMintable_noUsdBacking` | Bất kỳ ai mint được MockUSDC; 6 decimals không phải tuyên bố USD | Toàn bộ "giá USD" là giả định demo | EXECUTED_FOUNDRY |

**DOCS-01 bổ sung (17/11/2026, Claude; chưa review độc lập) — F-03 (SDK allowlist, Low; liên quan TH-014):** trước p4-11, `createHookedPoolKey` tự đưa tham số `hook` của chính nó vào allowlist, nên mọi địa chỉ có bit thấp `0x0080` đều qua. **Đã sửa ở p4-11 `08ed23e`:** allowlist là `allowedHookedPools` gồm PoolKey đầy đủ 5 trường từ manifest đã verify; hooked key phải khớp một entry trên cả 5 trường (cùng identity mà `LiqSentryHook._isSupported` kiểm on-chain). Probe bypass 12/12 trên code cũ → 0/12 sau sửa (`p4-b/g1a-probe-before.log`, `p4-b/g1a-probe-after.log`); SDK test (`p4-b/g1a-sdk-test.log`) và Anvil (`p4-b/g1a-sdk-anvil.log`). Trạng thái: FIXED (PASS_CANDIDATE, local). Mô tả G10 ở §11.29 là trạng thái trước p4-11.

**Claim sản phẩm được phép (TradeGuard v1, phương án A guard + ADR-0003 Option B fee):** "Trước mỗi swap trên pool có hook, TradeGuard kiểm tra oracle hợp lệ và còn mới; nếu giá pool đã lệch oracle quá M, chỉ cho swap theo hướng ban đầu kéo giá về phía oracle; phí LP chọn theo giá **trước** swap: swap kéo giá về phía oracle trả 10 bps, swap còn lại trả bậc theo độ lệch." **Không được claim:** giới hạn giá sau swap, chống overshoot, MEV-proof, sandwich-proof (xem ADV-P4-02c), bảo vệ giá trị USD, audited, production-ready; “swap worsening bị chặn khi lệch > M” ở mức **giao dịch** (claim chỉ đúng theo từng swap — một tx nhiều swap né được, R2-L1/TH-049). Qua UniversalRouter trader chỉ đặt được giới hạn **lượng** (`amountOutMinimum`/`amountInMaximum`), không đặt được giới hạn **giá** (TH-049, đo được +301 → −741 bps tại `b0bc8d3`).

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
| TH-034 | Canonical chain/DB | A09/A10 | T07/T10 | Reorg/re-inclusion hoặc Anvil reset | Orphaned rows còn metrics, rollback thiếu NFT/cursor; tx/log key đổi | Phantom assets/history, double counting/skip | DỄ local; depth public không giả định | MEDIUM | M09: ancestor + atomic rollback/rebuild, deployment/session ID, deep needsResync | C/W chưa chốt; one-RPC canonical view có trust; *(v2.48)* writer bị chiếm giả `reorg_log` để giấu block: **phát hiện, không ngăn chặn** (`audit_log`, migration 0014; LIM-13) | ADV-025 | P6 | VERIFIED: S-LOG reorg; recovery UNVERIFIED |
| TH-035 | Worker/DB cursor | A09/A10 | T10 | Crash, shuffled RPC logs, cursor-ahead hoặc restart | Commit cursor trước events/projections, sort sai tx/log order | Permanent gaps/wrong balances/ownership projection | DỄ fault injection | MEDIUM | M09: single DB transaction, canonical order, deterministic replay | Valid-looking omitted logs cần nguồn độc lập/coverage reconciliation; *(v2.48)* writer bị chiếm ghi `reorg_log` không khớp checkpoint: **phát hiện, không ngăn chặn** (`audit_log`, migration 0014; LIM-13) | ADV-026 | P6 | INFERRED |
| TH-036 | RPC boundary | A04/A08/A09/A10 | T07 | RPC chậm/sai/thiếu hoặc sources disagree | Fake receipt/quote, getLogs omission, headers/log hashes khác | UI false success, stale signing/history | ĐẶC QUYỀN service; delays thường gặp | MEDIUM | M01/M09/M11/M12: context validation, unavailable on mismatch; trusted independent source review | Same RPC giả toàn bộ view qua được checks; không proof completeness/trustlessness | ADV-027/034 | P5/P6 | INFERRED |
| TH-037 | API snapshots/cursors | A09/A10 | T07/T10 | Lag/reorg giữa page requests hoặc rows/badge khác snapshot | Cursor sai scope/revision, unstable ordering, stale data label fresh | Missing/duplicate pages, misleading current positions | DỄ mutation/pagination | MEDIUM | M09/M10: watermark cùng snapshot, bound cursor/asOf, stale cursor error | Eventual consistency được công bố, không realtime guarantee | ADV-029 | P6 | INFERRED |
| TH-038 | API/DB/metadata/UI | A10/A11 | T09/T10 | Untrusted query/token text/JSON | SQL injection, XSS metadata, huge ranges/cursor/limit gây DoS | Data/host compromise hoặc read API unavailable | DỄ input; impact cao hơn cần service code lỗi | MEDIUM | M12: strict typed allowlist/length/range, SQL params, escaped text, query budgets | Malicious hosted FE vẫn TH-045; capacity chưa benchmark | ADV-030 | P5/P6 | UNVERIFIED |
| TH-039 | Analytics/evidence UI | A09/A10 | T08/T10 | Incomplete price/fee/identity methodology | MockUSD TVL/APY, total fee thành LP fee, failed hook log/reject-rate giả | Misleading financial/security claims | DỄ display mistake/poisoned API | MEDIUM | M10: source/methodology, token units, unavailable/unknown | Valid methodology vẫn có lag/market basis risk | ADV-029/034 | P5/P6 | INFERRED |

**P6 FB-1 (26/11/2026, Claude, tự review — KHÔNG phải review độc lập; PASS_CANDIDATE).** Sửa 8 finding của review B1/B2; chi tiết và test ở §9.12/§10.7. TH-034/035 (canonical/checkpoint): `cas_checkpoint` từ chối cùng revision mà checkpoint đi xuống/ngang (LQ004), block đích không canonical (LQ005), namespace không active (LQ006); writer chỉ INSERT `sync_state(ns)`; `head_regressed` (chỉ chain 31337) chỉ rewind sau K = 3 poll `node_behind` mà head của node KHÔNG tăng — node chậm đang đuổi kịp không còn bị coi là `evm_revert`. TH-034 (che giấu dữ liệu): `audit_log` append-only ghi mọi lần lật `blocks.canonical` mà transaction của chính nó không giải thích (không có `reorg_log` / không dời checkpoint) và mọi lần rời `RESYNC_REQUIRED`; TRUNCATE bảng append-only = LQ002 kể cả với owner. TH-037/038 (API): cursor có `tx_index`/`log_index` ngoài int4 hoặc `asOfHeight` ngoài int8 = 400 `INVALID_INPUT` (trước đó 500); trang `/v1/positions` đọc theo block của cursor; câu trả lời 431/400 thô của `node:http` có đủ header bảo mật. **Giới hạn còn lại (chấp nhận cho P6 local, chờ Owner):** owner bảng hoặc superuser vẫn vượt được mọi trigger (`session_replication_role = replica`, `DISABLE TRIGGER`, `DROP TRIGGER`) — có test giữ giới hạn này hiển thị; writer sửa `sync_state` trong cùng transaction có thể hồi sinh (FALSE → TRUE) block ≤ checkpoint mà không có dòng audit (không thêm quyền so với INSERT block canonical sẵn có). Cột trạng thái TH-034..038 không đổi.

**P6 FB-5 (02/12/2026, Claude, tự review — KHÔNG phải review độc lập; PASS_CANDIDATE) — FB4-N1, TH-037/038:** một DB có thể chứa nhiều chain (mỗi chain một namespace ACTIVE) và các view `v_*` hiện mọi namespace ACTIVE. Trước pp7-11, các route pools, pool detail, swaps, liquidity, guard, activity, tx đọc view không lọc `ns` (chỉ positions/history đã lọc), nên một chain thứ hai làm trùng dòng hoặc sai số (ví dụ pools 2 → 8 dòng, guard trả giá oracle của chain khác, tx chỉ có ở chain khác 404 → 200). Sửa: pp7-11 `7b950ff` — một helper `services/indexer/src/api/routes/ns.ts` (`nsScope(...).rel(view)` = view đã lọc ns bằng bind parameter, `pmJoin`) cho mọi route; không migration, không thêm quyền `api_reader`. Rào chắn: pp7-12 `c66a067` — `test/db/api-ns-guard.pg.ts` lấy danh sách bảng/view có cột `ns` từ `information_schema` và quét tĩnh mọi chuỗi SQL của `src/api`, `src/db`; 8 đột biến (bỏ lọc ở activity, swaps, guard, history, missing(), helper, né helper) đều đỏ. Giới hạn: quét theo literal; không phủ `src/ingest` (role writer).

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

*(v2.34: ví dụ dưới đây viết cho policy A cũ, tier độc lập direction. Dưới ADR-0003 Option B hiện hành, candidate recovery này là swap improving nên trả 10 bps — tức nhánh “hypothetical 10 bps”.)* Một candidate recovery ở P=2.939,7 (201 bps dưới O) mua 1 WETH, xấp xỉ marginal price/không impact, protocol fee=0: cost ở 60 bps ≈2.957,4447, surplus bán ở O≈42,5553 MockUSDC. Nếu illustrative gas/funding cost G=45 MockUSDC, net≈−2,4447; cùng candidate với hypothetical 10 bps cost≈2.942,6426, net≈12,3574. Price impact làm cost cao hơn; G chỉ là đơn vị fixture, không tuyên bố USD thật. Ví dụ chứng minh fee có thể loại một recovery candidate, **không** chứng minh mọi size arbitrage bị khóa hoặc đề xuất discount đã được duyệt. M/max fee thresholds độc lập; fee 60 bps cũng áp dụng improving ở direction-independent proposal. ADV-019 phải sweep size/liquidity/tier/gas và báo cả path không có lợi nhuận; không cherry-pick “attack profitable”.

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
| ADV-029 — pagination/metrics/staleness | TH-020/029/037/039 | Multi-page canonical dataset at revision R, valid watermark, mocked incomplete fee/price data | T07 lag/reorg; T10 tamper cursor/scope | Insert new blocks between pages; reorg asOfHash; page request wrong chain/pool/revision; fee source missing, MockUSDC USD valuations requested | PASS: consistent asOf pages (new blocks are append-only and keep revision R) or, only after reorg/rewind, explicit stale cursor; lag honest; no fabricated USD/APY/PnL/lifetime/rejection metrics; FAIL if badge/rows snapshots disagree or double-count trade legs | Stable ordering and no duplicate/skip in same snapshot; raw facts distinct derived fields; receipt facts can precede indexed history | API/DB integration + UI fixture | P6 | E0 + page IDs/cursors/revision/watermark, expected token-unit methodology and unavailable outputs |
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

**Vị trí mâu thuẫn cần Owner disposition, không sửa baseline:** §6.13 đã ghi before-only/afterSwap, improving-discount/direction-independent fee (v2.34: mục fee đã được Owner giải quyết 17/11/2026 = ADR-0003 Option B, §8.3), FR-004 partial-consumption, owner/operator copy, ba-vs-năm ADR và rejected-tx-vs-eth_call evidence. P0-04 bổ sung quantitative/attack/test evidence ở §7.7/7.9, không thay §1/§2/§3/§4/§6/§8 để tự giải quyết. §6.1/6.15 và §2.11 chứa checkpoint/next-task statements lịch sử P0-03/P0-02; trạng thái hiện tại theo §11.2/11.4, không rewrite history thành Owner approval.

**Handoff/stop:** Owner review P0-04 và SEC-O queue; next recommended task là **P0-05 — ADR design/decisions** sau Owner giao việc (các quyết định FE/data giữ đúng task P0-06/P0-07). P0-04 dừng ở tài liệu này, không tự mở spike/code/tests/scaffold/CI/Git/deploy hoặc giao việc cho reviewer khác; independent review chưa có thì ghi pending.

## 8. P0-05 — Architecture Decisions & Implementation Readiness

**Design revision:** P0-05 / v2.4-DRAFT / 13/11/2026. Năm ADR là **PROPOSED**, Owner disposition **OPEN**; không có ADR ACCEPTED/REJECTED. P0-05 chuẩn bị freeze để Owner review, **chưa là technical design freeze đã phê duyệt**, G0A/G0B hoặc implementation PASS. Chỉ thị P0-05 cấp quyền Git cục bộ và sửa tài liệu; không cấp quyền dependencies, spike/code, build stack hoặc deployment.

Chương này cụ thể hóa §6/§7, không thay FR hoặc tự đóng ARC-D/SEC-O. Khi có khác biệt giữa mô tả baseline và đề xuất mới, áp dụng decision queue §8.9/§11; trước Owner approval vẫn là đề xuất. Các checkpoint/next-task statements trong §2/§6/§7 là lịch sử của nhiệm vụ tương ứng.

| Decision ID | Decision area | Recommended Option | Status | Owner Approval Required |
|---|---|---|---|---|
| ADR-0001 | Uniswap v4 Integration Strategy (§8.1) | Official stack theo một source graph; AMM lab độc lập | PROPOSED | YES — source/toolchain/build/deployment strategy |
| ADR-0002 | Pool, Oracle & Price Guard (§8.2) | Canonical integer price, bounded domain, beforeSwap-only A | **ACCEPTED** (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (nguồn oracle Chainlink trên Sepolia (source/decimals/orientation/provenance), giá trị `maxAge`/`maxDeviationBps` thật cho testnet, M tối ưu khi có oracle thật (đo chặn nhầm)) vẫn PROPOSED; trước 18/11: PROPOSED | YES — domain/liveness, M, oracle config, guarantee/permissions |
| ADR-0003 | Dynamic Fee Policy (§8.3) | B (Owner chọn 17/11/2026, p4-13 `b0bc8d3`): improving 10 bps mọi độ lệch; worsening 10/30/60 bps theo pre-deviation (với M = 200 bậc 60 bps không đạt được, AUD-08, §8.3). Trước v2.32: A, không direction discount | **ACCEPTED** (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED; trước 18/11: PROPOSED | YES — economic/LP fee policy |
| ADR-0004 | Router, Settlement & Approvals (§8.4) | Official Router; fixed-input fail-on-partial; two finite approval layers | PROPOSED | YES — spending/settlement/expiry/recipient policy |
| ADR-0005 | Chain, Oracle Fixtures & Deployment Manifest (§8.5) | Isolated Anvil; verified Sepolia integration, immutable adapter config | PROPOSED | YES — environment, source trust, manifest, exact future actions |

**Evidence vocabulary:** SOURCE_VERIFIED = đã đọc đúng official source snapshot, không là build/security proof. DOC_VERIFIED = nội dung trang chính thức tại ngày đọc, có thể đổi. MATH_CHECKED = tính toán integer/rational độc lập bằng Python stdlib trong P0-05, không EVM. BUILD_VERIFIED / RUNTIME_VERIFIED hiện **NONE**. UNVERIFIED = chưa có chứng cứ phù hợp; thí nghiệm cần làm có ID P05-T tại §8.6, đều **NOT RUN**. Không biến một source comment, release note hoặc ADR recommendation thành application test PASS.

### 8.1 ADR-0001 — Uniswap v4 Integration Strategy

**Decision ID:** ADR-0001. **Status:** **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**: chấp nhận đúng như đã dựng; chỗ lệch ở §8.1.1. *(Dòng Status trước 16/12/2026, giữ làm lịch sử: "**Status:** PROPOSED. **Owner Approval Required:** YES; chưa có approval.")*

**Context:** FR-003..014/020/021 đòi exact-in/out, concentrated LP, hook và auditability với chiều sâu ở integration/security. §6.1 đã có source snapshots nhưng chưa dependency installation, lockfile hoặc successful build.

**Problem Statement:** chọn một graph tái lập được, đủ Router/PosM/quote/state/payment, không ghép các release theo tên “latest” hoặc giả định Sepolia đã chạy cùng source.

**Constraints:** một pool sản phẩm WETH/MockUSDC; official core/periphery; không custom production router/AMM; Cancun/transient storage; pin compiler, optimizer từng artifact và recursive gitlinks; không install/build/deploy trong P0-05.

**Options & tradeoffs:**

| Option | Ưu điểm | Nhược điểm / Complexity & Maintainability |
|---|---|---|
| A — official stack theo graph Router 2.1.2 | Source/ABI/payment semantics có thể truy nguyên; tập trung vào hook, UX và tests có giá trị | Nhiều constructor links, npm/remapping/gitlinks và profile khác nhau; phải review upstream trust và build từng artifact |
| B — tự chọn latest của mỗi repo/package | Dễ bắt đầu từ docs mới | ABI/compile/deployed-code có thể lệch; “latest” không tái lập; chưa có lý do chứng minh hơn A |
| C — custom router hoặc AMM production | Toàn quyền surface/API | Phải tự chứng minh unlock, payer, deltas, slippage, NFT/math; tăng asset risk và scope, không cần thiết khi A đáp ứng |

**Recommended Option:** A; C không được khuyến nghị, chưa gán trạng thái REJECTED thay Owner. Pure constant-product lab FR-020 vẫn ở P1, không cung cấp quote/settlement cho DEX.

**Exact Technical Semantics — dependency compatibility matrix:** source đã được đọc lại trong P0-05; các hàng “cùng graph” chỉ là structural compatibility candidate. D5-S01..D5-S12 dưới đây là source definitions; URL commit của từng hàng là pin, không tên branch.

| Source ID / Component | Candidate version / exact pin | Compatibility evidence / constraint | Build/runtime state |
|---|---|---|---|
| D5-S01 Universal Router | Release [2.1.2](https://github.com/Uniswap/universal-router/releases/tag/2.1.2), commit `802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` | [Git tree](https://api.github.com/repos/Uniswap/universal-router/git/trees/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3?recursive=1) pin periphery/Permit2; release tag khác package.json version 2.1.0, không suy npm 2.1.2 tương đương | SOURCE_VERIFIED; NOT BUILT |
| D5-S02 v4-periphery | `545a5d2a87228167edde48f3b9eda122d1e3c4d6` | [Git tree](https://api.github.com/repos/Uniswap/v4-periphery/git/trees/545a5d2a87228167edde48f3b9eda122d1e3c4d6?recursive=1) là gitlink của D5-S01, pin cùng core/Permit2; có exact-output fill check và minHopPriceX36 | SOURCE_VERIFIED; NOT BUILT |
| D5-S03 v4-core / PoolManager | `59d3ecf53afa9264a16bba0e38f4c5d2231f80bc` | Gitlink từ D5-S02; [PoolManager](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/PoolManager.sol), Hooks/TickMath/FullMath cùng snapshot | SOURCE_VERIFIED; NOT BUILT |
| D5-S04 Permit2 | `cc56ad0f3439c502c246fc5cfcc3db92bb8b7219` | Cả Router và periphery trỏ cùng gitlink; [AllowanceTransfer](https://github.com/Uniswap/permit2/blob/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/src/AllowanceTransfer.sol) | SOURCE_VERIFIED; NOT BUILT |
| D5-S05 PositionManager | [src/PositionManager.sol](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/PositionManager.sol) tại D5-S02 | Constructor: manager, Permit2, unsubscribeGasLimit, descriptor, WETH9; principal limits, NFT auth, same core | SOURCE_VERIFIED; local deployment UNVERIFIED |
| D5-S06 V4Quoter | [src/lens/V4Quoter.sol](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/lens/V4Quoter.sol) tại D5-S02 | Constructor manager; simulated swap/revert, exact-out quote không tự enforce đủ output | SOURCE_VERIFIED; Router/quote parity UNVERIFIED |
| D5-S07 StateView | [src/lens/StateView.sol](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/lens/StateView.sol) tại D5-S02 | Cùng manager/storage layout; đọc slot0/position growth, không là oracle hoặc Quoter | SOURCE_VERIFIED; runtime layout UNVERIFIED |
| D5-S08 WETH9 boundary | Local candidate: Solmate [src/tokens/WETH.sol](https://github.com/transmissions11/solmate/blob/8d910d876f51c3b2585c9109409d601f600e68e1/src/tokens/WETH.sol), pin `8d910d876f51c3b2585c9109409d601f600e68e1` từ Router graph | 18 decimals, deposit/withdraw/ERC-20, tương thích IWETH9 cần test; tên source là WETH, **không byte-identical canonical WETH9**. Sepolia WETH9 là contract riêng ở §8.5 | Source candidate verified; ABI/behavior/runtime/Owner choice UNVERIFIED |
| D5-S09 Solidity / EVM / profiles | Solidity [0.8.26](https://github.com/argotorg/solidity/releases/tag/v0.8.26); EVM `cancun`; viaIR=true | [Router foundry.toml](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/foundry.toml): default 4444 runs, Router 3000, PosM 30000; bytecode_hash=none | Config SOURCE_VERIFIED; compiler binary digest/known-bugs assessment/build UNVERIFIED |
| D5-S10 Foundry / Anvil | [v1.4.3](https://github.com/foundry-rs/foundry/releases/tag/v1.4.3), commit `fa9f934bdac4bcf57e694e852a61997dda90668a` | [Router CI pin](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/.github/workflows/forge.yml) dùng v1.4.3; dùng cùng release cho forge/cast/anvil, không nightly | Tag/source mapping verified; binary checksum/capability NOT VERIFIED/NOT INSTALLED |
| D5-S11 Supporting graph | Router gitlinks: solmate `8d910d876f51c3b2585c9109409d601f600e68e1`, v3-periphery `b325bb0905d922ae61fcc7df85ee802e8df5e96c`, forge-std `1de6eecf821de7fe2c908cc48d3ab3dced20717f`; [package.json](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/package.json) pins OZ 5.0.2/v2-core 1.0.1/v3-core 1.0.0 | Cần recursive graph, yarn.lock integrity, license/remapping collision review; không biến CI install instructions thành quyền install hiện tại | Top-level edges verified; toàn bộ transitive closure/security NOT VERIFIED |
| D5-S12 Deployment helpers | Periphery [test/shared/HookMiner.sol](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/test/shared/HookMiner.sol) tại D5-S02 | Chỉ off-chain/script helper candidate; nằm trong test tree, không mặc định production dependency/BaseHook package | Source read; helper/base-hook/deployer security review và bytecode UNVERIFIED |

Periphery standalone [foundry.toml](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/foundry.toml) có default 44.444.444 runs, PosM 500, descriptor 1; **khác Router profile PosM 30000**. Không merge configs mù quáng. Proposed local build dùng Router graph/profile cho Router và PosM; các artifact khác có explicit per-artifact compiler input/profile digest; cần P05-T01 chứng minh kích thước, link và reproducibility. Release note báo Router 24.380 bytes ở 3000 runs, **không phải số đo của LiqSentry**; vượt EIP-170 phải dừng, không tăng Anvil code-size-limit để giả PASS.

**Anvil full-stack plan, chưa thực thi:** loopback 31337, explicit Cancun và fresh session → compile graph đã duyệt → deploy Permit2, wrapped token, MockUSDC → PoolManager(initialOwner công khai), descriptor nếu dùng metadata → PosM và Quoter/StateView cùng manager → official UniversalRouter với toàn bộ RouterParameters → baseline pool P2/P3 → adapter/hook/new dynamic PoolKey P4. Unsupported v2/v3/migration/bridge constructor fields phải được phân loại dùng verified official targets hoặc official UnsupportedProtocol stub đã review; không tùy tiện zero address. Không expose các commands đó trên builder. Descriptor/notification config là auxiliary dependency cần pin/review, chưa được chọn hoặc coi full graph build-ready. Wrapped-token preparation nằm fixture, UI v1 chỉ giao dịch ERC-20 WETH, tx.value=0.

**Sepolia plan:** ưu tiên tái sử dụng official deployments **sau** runtime/source/link/ABI validation, rồi deploy chỉ demo token/adapter/hook/auxiliary components cần thiết. Nếu PosM/Quoter đang chạy khác D5-S02, chọn official matching verified deployments hoặc deploy candidate periphery gắn cùng manager với quyền riêng; không giả cùng release. Nếu phải deploy full official stack riêng, đó là phương án thay thế cần manifest/action/gas approval mới. Không dùng Router mới với ABI cũ thiếu minHopPriceX36; không coi địa chỉ trên docs là build proof.

**Security Implications:** tin upstream cho math/accounting/auth trong graph đã review, vẫn có protocol-fee owner/source/FE trust. FullMath/TickMath/StateLibrary/TransientStateLibrary, SafeTransfer/SafeCast, Solmate WETH/ERC20, OZ utilities, BaseHook/HookMiner/CREATE2 deployer và any SDK encoder chỉ sử dụng sau exact-file/version/license/security review, known-issue assessment và regression tests. Không thêm thư viện hook bên thứ ba chỉ vì tutorial; không kế thừa test harness vào production. Không claim audited từ việc đọc source/audit filenames.

**Required Tests:** P05-T01/02/09/10/11/13/14/18; build-size, recursive remappings, tuple/selector roundtrip và fresh Anvil deployment phải thành công trước feature integration. **Dependencies:** ARC-D01/10, SEC-O09, ADR-0004/0005; Owner chọn source/profile và giao riêng compatibility experiment.

**Residual Risks:** upstream bugs/admin power, auxiliary/transitive graph chưa review, compiler known bugs, deployed-source drift, old ABI encoding; reproducible build không chứng minh an toàn. Các dependency hiện là **source candidates**, không dependency lock đã kiểm chứng.

#### 8.1.1 Thực tế đã dựng (P7-F5E, 16/12/2026)

Owner chấp nhận ADR-0001 **đúng như đã dựng** (ACCEPTED AS BUILT, Owner 16/12/2026). Văn bản ADR phía trên giữ nguyên, không viết lại; mục này liệt kê từng chỗ cái đang chạy khác với điều ADR nói. Nguồn: các dòng LỆCH của bảng đối chiếu F5D-ADR-COMPARE (ngoài repo, `~/liqsentry-clean-checks/p7/p7-f/F5D-ADR-COMPARE.md`, P7-F5D G4), mỗi dòng đã kiểm lại trên repo ở P7-F5E (`~/liqsentry-clean-checks/p7/p7-f/f5e/g4-reverify.log`). Cách xử lý, dùng chung cho §8.1.1, §8.2.6, §8.3.6, §8.4.4 và §8.5.4: **VĂN BẢN CŨ** = ADR viết trước, thực tế đổi sau, chấp nhận thực tế; **ĐÃ GHI Ở CHỖ KHÁC** = chỗ thiếu đã có dòng ghi ở `THREAT-MODEL.md` hoặc mục "cần cho mainnet", dẫn tới đó; **CHẤP NHẬN CÓ LÝ DO** = lệch có chủ ý, lý do ghi ngay tại dòng.

| # | ADR nói | Thực tế (file:dòng hoặc commit) | Xử lý |
|---|---|---|---|
| 1 | Build local dùng profile Router cho Router và PositionManager (Router 3000 runs, PositionManager 30000) cùng profile riêng cho từng artifact (D5-S09 và đoạn sau bảng ở trên) | `foundry.toml:12-13`, `:19-26`: `optimizer_runs = 200` cho mọi đường dẫn, gồm `lib/universal-router/**` và `lib/v4-periphery/**`; `docs/deploy/freeze-manifest.md:18` ghi optimizer 200 runs. Chỉ ảnh hưởng build local: trên Sepolia dự án dùng lại bytecode Uniswap chính thức đã có, không build lại | VĂN BẢN CŨ |
| 2 | Foundry v1.4.3, cùng một release cho forge/cast/anvil (D5-S10) | `script/ci/bootstrap.sh:11-12`: `FOUNDRY_VERSION=1.7.1`, commit `4072e48`; `docs/deploy/freeze-manifest.md:16`: forge/anvil/cast 1.7.1 | VĂN BẢN CŨ |
| 3 | Sepolia: chỉ dùng lại hợp đồng Uniswap đã có **sau khi** kiểm runtime/source/link/ABI | Getter đã đối chiếu chéo (`docs/deploy/sepolia-sources.md:47-52`), nhưng "bytecode/source verify chưa so với repo Uniswap" (`docs/deploy/sepolia-sources.md:80-81`) | ĐÃ GHI Ở CHỖ KHÁC: `THREAT-MODEL.md` AS-3 (giả định các địa chỉ Uniswap cấu hình là hợp đồng chính thức) |

Ghi thêm (không phải dòng LỆCH): hai rủi ro còn lại của ADR này, "compiler known bugs" và "auxiliary/transitive graph chưa review", nay có dòng riêng `THREAT-MODEL.md` TM-NEW-10 (P7-F5E G2): đã ghim solc, Foundry, submodule và lockfile; chưa có rà soát known bug của solc 0.8.26/0.8.17 và chưa kiểm provenance từng dependency.

### 8.2 ADR-0002 — Pool, Oracle & Price Guard

**Decision ID:** ADR-0002. **Status:** **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** cho toàn ADR, gồm phần P7 đúng như đã dựng trên Sepolia; chỗ lệch ở §8.2.6. *(Dòng Status trước 16/12/2026, giữ làm lịch sử:)* **ACCEPTED** (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (decimals/orientation/provenance của feed, M tối ưu khi có oracle thật (đo chặn nhầm); init+mint nguyên tử ngoài script Anvil; RUNBOOK R2-L3 và phương án (i)/(ii)/(iii)) vẫn PROPOSED (thu hẹp theo Owner 18/11/2026, v2.37). *(P7-F5D, 16/12/2026: nguồn oracle Chainlink trên Sepolia và giá trị `maxAge`/`maxDeviationBps` thật cho testnet đã được bỏ khỏi danh sách PROPOSED này vì Owner ĐÃ ĐÓNG 16/12/2026 (§0.5, dòng P0-D04 ở §11.1): Chainlink ETH/USD qua `ChainlinkOracleAdapter`, `maxAge` 7200 s, `maxDeviationBps` 200. Phần còn lại của danh sách giữ nguyên.)* Phạm vi P4 = Anvil local 31337, `MockPriceOracleAdapter`, TradeGuard chỉ `beforeSwap` (A), ngưỡng equality, saturate, init+mint nguyên tử trong `script/local/P4TradeGuardLocal.s.sol`; M=200 bps/maxAge=3600 s chỉ là tham số fixture P4. Đúng nội dung đã ghi ở docs-01/docs-02/docs-03 (gồm bản cập nhật §8.2.2: ngưỡng equality, đường saturate, init+mint nguyên tử, R2-L3; R2-I1 ở §8.2.2). Điều kiện còn mở trước P7: §11.30 (RUNBOOK R2-L3, TH-024 và đo chặn nhầm với oracle thật). Bằng chứng: commit `86ec5c3`..`275d83d` trên `feat/p4-tradeguard`, review lần 1/2 (`~/liqsentry-clean-checks/review-p4-20261117-0438.md`, `~/liqsentry-clean-checks/review2-20261117-2307.md`, Claude, cùng họ model), mutation `~/liqsentry-clean-checks/p4-e/`. Trước 18/11: PROPOSED (bản cập nhật §8.2.2 Owner duyệt 17/11/2026). **Owner Approval Required:** YES — đã có cho phạm vi P4 (18/11/2026); phần P7 cần Owner duyệt riêng; mọi thay đổi sau (bounded-domain DoS, M/maxAge, nguồn giá, A/B) cần Owner duyệt lại.

**Context:** FR-002/012/013/015 và TH-011..021/025/031 cần định nghĩa units, direction và guarantee có thể kiểm. §6.8 là baseline; §7.7 đã có overshoot counterexample.

**Problem Statement:** tránh currency inversion/overflow/rounding làm guard sai, đồng thời chọn guarantee tương xứng scope và liveness.

**Constraints:** WETH=18, MockUSDC=6; standard ERC-20; canonical price MockUSDC/WETH; integer accounting; immutable policy/source address; zero hook delta; direct LP không phụ thuộc oracle. M chưa Owner chọn, examples M=500 và maxAge=3600s là fixtures.

**Options & tradeoffs / Complexity & Maintainability:** price math gồm bounded exact square như §6.8.1 (ít primitive, dễ differential-test, mất full-domain recovery), hoặc thiết kế multi-limb/full-domain ratio (cover nhiều S hơn nhưng cần formal rounding/overflow proof mới). Guard A/B dưới đây độc lập lựa chọn math; thêm afterSwap không sửa domain liveness một cách tự động.

**Recommended Option:** bounded integer math + A beforeSwap-only, công bố residual overshoot và yêu cầu Owner chấp nhận domain liveness. Nếu hard post-band là yêu cầu sản phẩm, A không đáp ứng; phải chọn B1/B2 sau authorized spike, không âm thầm thêm afterSwap.

#### 8.2.1 Exact Technical Semantics — identity và canonical math

PoolKey static tuple `(Currency currency0,Currency currency1,uint24 fee,int24 tickSpacing,IHooks hooks)`: hai địa chỉ khác nhau/nonzero trong allowlist, so sánh giá trị unsigned uint160 để currency0<currency1. Product key fee=`0x800000` **chính xác**, spacing candidate=60 chỉ là đề xuất để có fixture concentrated LP, hooks=address(this). Baseline unhooked pool fee candidate=3000, hook=0, key/ID riêng; không dùng dynamic fee với zero hook.

PoolId=keccak256(abi.encode(key)), **không abi.encodePacked**; static ABI là 5 words/160 bytes. Identity đầy đủ=(chainId,PoolManager,PoolId,deployment revision). Hook kiểm cả 5 fields sau actual msg.sender=immutable manager; khác bất kỳ field → UnsupportedPool, trước oracle read. Expected key dựng từ immutables và address(this), không truyền self-dependent PoolId vào constructor gây vòng CREATE2 hash. Before-only không gate initialize/LP/donate của unsupported pools; chỉ unsupported swap callback bị reject.

Đặt Q=2^96, S=sqrtPriceX96, r=S²/Q² là **raw currency1/raw currency0**. Với d0/d1:

`H1per0=r×10^(d0−d1)`; canonical `P=H1per0` nếu c0=WETH, `P=1/H1per0` nếu c1=WETH. P là MockUSDC cho một WETH, không là USD. F=10^18, C=10^30:

`R=S²; P18=floor(R×C/2^192)` nếu c0=WETH; `P18=floor(2^192×C/R)` nếu c1=WETH.

Dùng [FullMath.mulDiv](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/FullMath.sol) cho multiplication/division 512-bit rồi floor; **S phải range-check trước S*S**. Không chuyển sang tick để thay spot precision, không tính ratio integer trước rồi mới nhân decimals. Chuẩn oracle signed answer A với dO: check A>0 trước cast, dO observed=expected và 0≤dO≤18, orientation/source khớp; `O18=A×10^(18−dO)` (exact trong miền này), không assume mọi feed có 8 decimals. dO>18 bị reject config, không silently truncate. Trước nhân, require `A≤floor(P_MAX/10^(18−dO))`.

**Arithmetic domain đề xuất:** `4295128739≤S<1461446703485210103287273052203988822378723970342` theo [TickMath](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/TickMath.sol), thêm `S≤2^128−1`, `1≤P18,O18≤P_MAX=2^192−1`, `1≤M≤10000`. R<(2^256); cross-products delta×10000 và M×O18 <2^206; exact uint256 comparison không overflow. Trong miền S này, cả hai mulDiv quotients fit uint256; vẫn kiểm P_MAX/zero sau normalize. App raw exact amounts/limits/quote results ≤2^127−1, nonzero khi field yêu cầu, checked uint128/uint160/int128 conversions; LP L còn chịu protocol bounds riêng.

Domain không có nghĩa mọi S protocol-valid được chấp nhận. S=MIN_SQRT_PRICE cho c0=WETH → P18=0; c1=WETH → P18>P_MAX: cả hai reject PriceDomainUnsupported. S=2^128−1: c0 P18=18446744073709551615999999999999999999891579782751, c1 P18=54210108624; S=2^128 reject **trước square** dù display price gần hệt. O18=0/P_MAX+1, amount cap+1 hoặc cast overflow → explicit domain/input error, không panic/fallback/default price. Giá nhỏ lượng tử hóa xuống zero không được giao dịch.

Một swap bắt đầu trong domain có thể đưa post-state ra ngoài domain vì A không post-check. Swap sau kể cả recovery bị reject; LP exits không reset spot nên có thể cần pool mới. Đây là risk TH-025, chưa được Owner chấp thuận. Không gọi “bounded math” là bảo đảm bounded post-price. *(v2.32: hành vi “swap sau kể cả recovery bị reject” đã được thay bằng đường saturate do Owner duyệt 17/11/2026 — xem “Cập nhật Owner duyệt 17/11/2026” cuối §8.2.2.)*

Initializer target rational P=a/b>0 (human): c0=WETH chọn `S=floor(sqrt(a×Q²/(b×10^12)))`; c1=WETH chọn `S=floor(sqrt(b×10^12×Q²/a))`. Tính integer sqrt trên exact rational bằng big integers, rồi read-back actual P18/tick và kiểm target tolerance. Floor S bias canonical P xuống ở order đầu, lên ở order nghịch đảo; không ép actual P18 bằng target bằng assertion sai.

#### 8.2.2 Deviation, rounding, freshness và direction

Với B=10000, delta=abs(P18−O18):

`D_exact=delta×B/O18` (rational); `D_display=floor(delta×B/O18)`; `within=(delta×B≤M×O18)`.

Equality thuộc within. Không dùng D_display≤M cho quyết định; khi M+epsilon bị floor về M vẫn phải outside. Sai số canonical floor <10^-18 MockUSDC/WETH mỗi giá; policy được định nghĩa **trên P18/O18**, không giá thực liên tục hoặc display. Hướng tại P18=O18 là within, không “improving”.

| Token0 / token1 | zeroForOne | Input → output | Canonical P hướng ban đầu | Improving khi |
|---|---|---|---|---|
| WETH / MockUSDC | true | WETH → MockUSDC | giảm | P18>O18 |
| WETH / MockUSDC | false | MockUSDC → WETH | tăng | P18<O18 |
| MockUSDC / WETH | true | MockUSDC → WETH | tăng | P18<O18 |
| MockUSDC / WETH | false | WETH → MockUSDC | giảm | P18>O18 |

Tương đương `decreasesCanonical=(currency0==WETH ? zeroForOne : !zeroForOne)`; improving=(P18>O18 AND decreasesCanonical) OR (P18<O18 AND NOT decreasesCanonical). Áp dụng cả exact-input/output; amountSpecified âm/dương không đảo bảng. A allow khi within OR improving, sau tất cả oracle/domain checks; outside+worsening revert WorseningSwapBlocked. Hướng này mô tả tác động marginal ban đầu, không guarantee D_after<D_before.

Freshness: lấy t=block.timestamp, u=updatedAt, age=t−u **chỉ sau** kiểm u!=0 và u≤t. Valid khi read/ABI đúng, A>0, source/decimals/orientation/domain đúng, `0≤age≤maxAge`. maxAge>0 immutable; age=maxAge hợp lệ, maxAge+1 stale. Revert/malformed/negative/future/zero timestamp → typed error hoặc wrapped OracleReadFailed, không dùng last-good/default/pool spot. Source fresh nhưng sai vẫn có thể qua checks. Chainlink roundId/source identity lưu provenance; answeredInRound deprecated, không thêm predicate universal không được chứng minh cho feed.

**Numerical vectors — MATH_CHECKED, không EVM:** O18=3000×10^18, M=500; ±1 là một đơn vị P18 (10^-18 human), không một raw token unit. Vectors giá ở bảng là input của policy math; fixtures EVM phải derive lại từ actual S.

| Case | P / input | D_display / exact relation | Expected policy A khi oracle valid |
|---|---|---|---|
| Equal | P18=3000×10^18 | 0 bps | Cả hai direction được phép |
| Pool cao | P18=3300×10^18 | 1000 bps>M | Bán WETH initially improving allow; mua WETH reject |
| Pool thấp | P18=2700×10^18 | 1000 bps>M | Mua WETH initially improving allow; bán WETH reject |
| Threshold trên/dưới | P18=3150×10^18 hoặc 2850×10^18 | 500 bps=M | Cả hai direction allow |
| Sát ngưỡng dưới | P18=3150×10^18−1 | display=499; exact<500 | Within allow |
| Sát ngưỡng trên | P18=3150×10^18+1 | display=500 nhưng exact>500 | Chỉ initially improving allow |
| Fractional fee boundary | P=3015,15 | display=50; exact=50,5 | Within M; fee ADR-0003 là 30 bps |
| Oracle stale | t=100000,u=96399,maxAge=3600 | age=3601 | Reject stale; u=96400 equality qua freshness |
| Oracle invalid | A=0/−1 hoặc u=0/100001; t=100000 | Không định nghĩa deviation hợp lệ | Reject trước normalize/subtract; không có executed fee |
| Decimal normalization | A=300000000000,dO=8 | O18=3000000000000000000000 | 1 WETH raw=10^18; 3000 MockUSDC raw=3000000000; không đem rawRatio so trực tiếp O18 |
| Extreme values | S=MIN, S=cap/cap+1, O18=P_MAX/P_MAX+1 | Theo miền §8.2.1 | Domain-reject đúng thứ tự; valid cross-products ≤206 bits |

Ví dụ S **đã chọn để normalized P18 bằng 3000×10^18**: c0=WETH S=4339505179874779489431522; c1=WETH S=1446501726624926496477173928747177. Python integer check cho hai order cùng kết quả; raw ratios tương ứng xấp xỉ 3×10^-9 và 333333333,333…, human H1per0 là 3000 và 1/3000. Đây không phải lời khẳng định mọi floor-initializer đều ra đúng normalized target.

**Cập nhật Owner duyệt 17/11/2026 (docs-01, qua chat).** Ba điểm dưới đây được Owner duyệt để ghi vào ADR-0002. Phần còn lại của ADR-0002 (A/B, M, maxAge, nguồn giá) giữ trạng thái ở §8.2. Bằng chứng là commit trên `feat/p4-tradeguard` (local, chưa push) và log trong `~/liqsentry-clean-checks/`; mọi kết quả là Foundry EVM hoặc Anvil 31337, do Claude tạo, chưa có review độc lập.

1. **Ngưỡng guard.** Giữ `within=(delta×B≤M×O18)`; equality thuộc within; swap worsening chỉ bị chặn khi `delta×B>M×O18`. Bằng chứng: p4-12 `296e620`. Bản tham chiếu Python sinh 32 vector biên tại M=200 bps (ceil 199 / đúng 200 / 201 / 200 + 1 đơn vị P18; pool trên/dưới oracle; hai thứ tự token; hai hướng), chạy qua live hook ở exact-in và exact-out trong `test/tradeguard/TradeGuardBoundaryM.t.sol` (3/3 PASS, `p4-b/g1b-boundary-test.log`). Vì pool fixture không đạt được equality chính xác với oracle nguyên, test dùng pool S gần nhất đạt `delta×B==M×O18`. Mutation: `<=`→`<` làm 5 test đỏ, so sánh floor 9 đỏ, biên tier `<=200`→`<` 9 đỏ (`p4-b/mut-B1.log`, `mut-B2.log`, `mut-B3.log`).
2. **Đường saturate khi giá spot ngoài miền toán (§8.2.1).** Thay cho “swap sau kể cả recovery bị reject”: khi spot nằm ngoài miền §8.2.1 (S ngoài `[MIN_SQRT_PRICE, 2^128−1]`, hoặc P18 = 0 hay > P_MAX; `src/tradeguard/libraries/PriceMath.sol:63-73`), độ lệch được coi là bão hòa (vượt M và mọi tier). Swap improving (về phía oracle) được phép với phí improving **10 bps** (1000 pips), thay cho “top tier 60 bps” của bản đề xuất p4-09. Swap worsening revert `WorseningSwapBlocked`. Phía ngoài miền chỉ được dùng khi oracle nằm **chắc chắn phía trong** mép miền; ngược lại fail-closed `PriceDomainUnsupported`. Bằng chứng: p4-09 `100113b` (`PriceMath.canonicalPrice18Saturating`/`outsideBounds`, `DeviationMath.decide`; 8 PoC TH-025 của p4-08 chuyển xanh `p4-fixes/gate2-poc-after-fix.log`; `forge test` 304/0 `p4-fixes/gate2-forge-test.log`; mutation S1/S2/S3/S5 bị bắt, S4 tương đương `p4-fixes/mut-S*.log`) và p4-13 `b0bc8d3` (`src/tradeguard/libraries/DeviationMath.sol:109` trả `FeePolicy.feeForSwap(type(uint256).max, true)` = 1000 pips; `forge test` 319/0 `p4-b/g2-forge-test.log`).
3. **Init + mint nguyên tử cho pool sản phẩm.** p4-10 `1d0f816`: LP gửi **một** tx `PositionManager.multicall([initializePool, modifyLiquidities(MINT_POSITION, SETTLE_PAIR)])`; maxima của mint = principal chính xác ở giá dự định. Hệ quả đã chứng minh bằng receipt Anvil (`p4-fixes/gate3-p4_run.log`: `P4_VERIFY: PASS`, 21 setup receipts, 16 verifier tx, 2 mined-reverted; `p4-fixes/gate3-report.json`): đúng một receipt khởi tạo pool hooked, gửi từ LP tới PosM, và chính receipt đó chứa `Initialize` (logIndex 0), `ModifyLiquidity` và mint LP NFT (logIndex 2) ở block 20. Vì vậy trong luồng này không có tx nào xen giữa initialize và lần mint đầu (cửa sổ “pool rỗng” của PoC p4-08 không còn). **Đã kiểm bằng test Foundry (p4-14, `test/tradeguard/TradeGuardInitFrontRun.t.sol`, log `~/liqsentry-clean-checks/p4-c/g2-frontrun-test.log`):** attacker initialize trước cùng PoolKey ở giá khác (3300/2700 trong dải, 9000/1000 ngoài dải, cả hai thứ tự token) thì tx `multicall([initializePool, MINT_POSITION + SETTLE_PAIR])` của LP revert với đúng `SlippageCheck.MaximumAmountExceeded(maximumAmount, amountRequested)` (`0x31e30ad0`); số dư LP, pool, `nextTokenId` không đổi, liquidity 0. Đối chứng dương: không ai initialize trước thì cùng tx thành công, LP trả đúng maxima. Giới hạn: maxima làm tròn lên nên giá lệch ±1 đơn vị sqrtPrice vẫn mint được (tương đối ≤ ~3e-13 theo mô hình `p4-c/g2-rounding-window.log`); fuzz 2×256 run xác nhận tx chỉ không revert khi giá cách giá dự định ≤ 1e-9 (tương đối, sqrtPrice). **Phạm vi:** hiện chỉ áp dụng cho script Anvil `script/local/P4TradeGuardLocal.s.sol`; hook on-chain không ép thứ tự này, mọi triển khai khác (kể cả Sepolia) phải tự làm init+mint nguyên tử.

**R2-I1 — nhánh `S < MIN_SQRT_PRICE` của `PriceMath.canonicalPrice18Saturating` (Owner quyết định 18/11/2026, qua chat).** Giữ nguyên code (`src/tradeguard/libraries/PriceMath.sol:64-65`). Nhánh này **không tới được qua hook** (v4-core: `Pool.initialize` revert khi S < MIN qua `TickMath.getTickAtSqrtPrice`, `TickMath.sol:127-128`; `Pool.swap` yêu cầu `sqrtPriceLimitX96 > MIN_SQRT_PRICE`, `Pool.sol:328-329`; `PoolManager.swap` kiểm `checkPoolInitialized` trước `beforeSwap`, `PoolManager.sol:196`), nên S mà hook đọc từ slot0 luôn ≥ MIN. **Hành vi khi gọi trực tiếp thư viện với S < MIN không được bảo đảm**; không thêm test ghim hành vi này. Mutant R5 (đổi nhánh) sống và được xếp là tương đương ở mức hệ thống (§11.30).

**Rủi ro còn lại R2-L3 — front-run `initialize` (review lần 2; Owner quyết định 18/11/2026, qua chat).** Init+mint nguyên tử chỉ bảo vệ **tiền** của LP: kẻ tấn công initialize trước ở giá xấu thì tx LP revert (p4-14), nhưng PoolKey duy nhất mà hook phục vụ (`LiqSentryHook.supportedKey`, `src/tradeguard/LiqSentryHook.sol:117-126`) bị kẹt ở giá kẻ tấn công với L=0 (`test/tradeguard/TradeGuardInitFrontRun.t.sol:127-128`); swap qua router trên pool rỗng chạy tới limit ghim MIN+1/MAX−1 (PoC review lần 2 `rv2/p1-poc-run2.log`, test 1b), không về được giá dự định. Chi phí kẻ tấn công: 1 tx, lặp lại được trên mạng có mempool công khai. **Điều kiện bắt buộc trước P7:** phải có RUNBOOK phục hồi — **chưa viết, chưa làm code, đường phục hồi chưa PoC**. Phương án để Owner chọn sau (CHƯA quyết, không làm ở P4):
   - (i) PoolKey mới: deploy hook instance mới (salt mới) hoặc tickSpacing khác. Lưu ý: hook hiện chỉ nhận đúng một PoolKey với `tickSpacing` immutable, nên đổi tickSpacing cũng cần hook instance mới (đọc code, chưa test).
   - (ii) Seed thanh khoản ở giá xấu rồi để arbitrage kéo giá về (các swap kéo về là improving, trả 10 bps theo ADR-0003 Option B).
   - (iii) Ứng viên ADR tương lai: `beforeInitialize` kiểm giá khởi tạo với oracle — cần thêm permission bit, đổi địa chỉ hook (đào salt lại), test, SDK. Chưa quyết, không làm.

   **Đã quyết (Owner 02/12/2026, FB-5, v2.47; A-02/R2-L3, OWN-D18-01): phương án (ii) dạng vận hành.** Tạo pool và nạp thanh khoản trong CÙNG một giao dịch (init+mint nguyên tử, p4-10). Nếu pool đã bị khởi tạo ở giá sai: kéo giá về giá oracle rồi nạp thanh khoản, cũng trong một giao dịch. UI cảnh báo LP khi pool lệch oracle hoặc thanh khoản mỏng. Bằng chứng: PoC pp7-06 `f6df763` (`test/tradeguard/poc/TradeGuardA02Repin.poc.t.sol`, 4 test): kéo lại giá pool rỗng tốn khoảng 36k gas và 0 token; bụi thanh khoản của kẻ tấn công không chặn được việc phục hồi; dời giá pool có thanh khoản của người khác tốn theo L (khoảng 5 USDC ở L = 1e12, khoảng 99,6k USDC ở L của fixture). **Giới hạn ĐÃ CHẤP NHẬN:** kịch bản dời giá pool đang có thanh khoản của người khác vẫn tồn tại, chi phí tăng theo thanh khoản; PoC không mô phỏng MEV. Không chọn (iii) vì phải đổi hook đã review; (i) là phương án dự phòng.

#### 8.2.3 BeforeSwap-only A vs beforeSwap+afterSwap B

| Tiêu chí | A — khuyến nghị PROPOSED | B — alternatives OPEN |
|---|---|---|
| Post-swap deviation | Không giới hạn; CE-01/ADV-017 là expected limitation witness | B1 require delta_after×B≤M×O_before. B2: pre within→post within; pre outside→delta_after<delta_before, cùng O_before |
| Atomic revert | Oracle/direction failure trước core; Router failure sau core vẫn rollback call | Post-check sau core có thể rollback price/ticks/fee growth/logs; gas/nonce và earlier approvals không rollback |
| Multi-swap transactions | Stateless: đọc pre-state/reference riêng từng swap; không guarantee cuối batch | Lưu sample/context từng invocation; context stack/cleanup, cùng key nhiều lần/nested/catch-retry bắt buộc; không dùng một global slot theo sender |
| Hook permissions | Low bits AND 0x3fff =0x0080 | =0x00c0; zero before/after delta, không return-delta flags; hook/pool mới |
| Gas | Một callback + oracle/state reads | Thêm callback, post-state read và context; chưa đo, không có gas claim |
| LP withdrawal | Direct PosM exits/collect không gọi oracle/swap hook | Cũng độc lập oracle nếu chỉ swap permissions; composite chứa swap có thể revert |
| Exact-input/output | Standard fill/consumption/limits ở ADR-0004 | Thêm post-failure cho cả hai modes dù user limits thỏa; không silently clip amount |
| Composability | Không whitelist Router; Quoter/direct periphery có thể dùng manager | Callback ordering source-confirmed; behavior của context với Quoter/nested integrations UNVERIFIED → P05-T05/ADV-037 |
| DoS / recovery | Stale/domain outage; overshoot có thể đi ra domain | B1 chặn gradual recovery không về band ngay; B2 cho cải thiện dần nhưng không hard post-band từ outside; stale/domain vẫn gây outage |

Source-confirmed tại D5-S03: core thực hiện swap rồi afterSwap trước final caller-delta accounting; after-callback revert lan lên call. App một V4_SWAP không catch/allow-revert nên failure rollback transaction. Arbitrary external caller có thể catch failed subcall: không claim mọi outer transaction đều revert. EVM rollback/context/gas trên graph LiqSentry vẫn **UNVERIFIED runtime**.

Nếu Owner chọn B, lưu O18/u/source/round, P_before/delta/config và invocation association từ before đến after; lấy slot0 post của đúng PoolId. Memory không tồn tại qua hai callbacks; chọn namespaced transient stack hoặc reviewed persistent cleanup trong spike. Transient reset cuối tx không đủ cho swap sau cùng tx. Không re-read oracle giữa before/after của một swap; mỗi cặp dùng cùng sample, swap tiếp có thể sample mới. B không bảo vệ oracle update/LP changes sau swap hoặc MEV ngoài predicate. Chi tiết context implementation chưa chọn, không là DESIGN_READY.

**Security Implications:** full-key/caller trước external read; minimal stateless A, oracle read-only/STATICCALL, không arbitrary manager/action proxy để tránh noSelfCall bypass. Không bật LP permissions/admin bypass. **Required Tests:** P05-T03/04/05/13/15, ADV-001..008/016/017/023; ADV-037 conditional chỉ khi B được giao.

**Dependencies:** ADR-0001/0003/0005, ARC-D02/03/06, SEC-O01..03. **Residual Risks:** quantization, domain swap lock, incorrect-but-fresh source, mock basis, overshoot/MEV, callback integration chưa executable. Không threat nào được đóng chỉ nhờ các công thức này.

#### 8.2.4 P4-00 — VERIFIED_AGAINST_SOURCE (v4-core 59d3ecf53afa9264a16bba0e38f4c5d2231f80bc; v4-periphery 545a5d2a87228167edde48f3b9eda122d1e3c4d6; universal-router 802fe4c18f47300e0f183e2a42e9146ec2ea9fc3)

Kiểm tra đọc source 16/11/2026 (Claude, chưa có review độc lập; chưa có code/test hook). Đường dẫn rút gọn: `core/` = `lib/v4-periphery/lib/v4-core/src/`, `peri/` = `lib/v4-periphery/src/`, `ur/` = `lib/universal-router/contracts/`.

| # | Khẳng định | Dẫn chiếu | Kết quả so với §6.8 |
|---|---|---|---|
| 1 | Quyền hook nằm ở 14 bit thấp của địa chỉ: `BEFORE_SWAP_FLAG = 1<<7` (0x0080), `BEFORE_SWAP_RETURNS_DELTA_FLAG = 1<<3`, `ALL_HOOK_MASK = (1<<14)-1`; `hasPermission` = `uint160(address(self)) & flag != 0` | `core/libraries/Hooks.sol:27,38,44,337-339` | Khớp (§6.8.5 "low bits 0x0080") |
| 1b | `initialize` reject hook address không hợp lệ: return-delta bit cần bit action tương ứng; hook ≠ 0 phải có ≥1 flag hoặc dynamic fee | `core/PoolManager.sol:126`; `core/libraries/Hooks.sol:109-127` | Khớp |
| 1c | Không có `BaseHook` trong v4-periphery đã pin; `HookMiner` chỉ có ở `test/shared` (CREATE2: `keccak256(0xFF, deployer, salt, keccak256(initcode+args))`, yêu cầu `addr & ALL_HOOK_MASK == flags` **chính xác** và chưa có code) | `lib/v4-periphery/test/shared/HookMiner.sol:10,23-41,48-56` | Mới: hook phải tự implement `IHooks` (không base có sẵn) |
| 2 | Chữ ký `beforeSwap(address sender, PoolKey, SwapParams, bytes hookData) returns (bytes4, BeforeSwapDelta, uint24)`; manager yêu cầu returndata đúng 96 byte | `core/interfaces/IHooks.sol:103-105`; `core/libraries/Hooks.sol:256-259` | Khớp |
| 2b | `lpFeeOverride` chỉ được đọc khi `key.fee == DYNAMIC_FEE_FLAG (0x800000)`; chỉ áp dụng nếu có `OVERRIDE_FEE_FLAG (0x400000)`, rồi bỏ flag và validate ≤ `MAX_LP_FEE = 1_000_000`; pool dynamic khởi tạo stored LP fee = 0 | `core/libraries/Hooks.sol:263`; `core/libraries/Pool.sol:303-305`; `core/libraries/LPFeeLibrary.sol:15,19,25,51-54,61-62,75` | Khớp; hệ quả: thiếu override bit ⇒ swap chạy với fee 0 (§6.8.4) |
| 2c | Đơn vị fee là pips (10^-6): 1 bps = 100; `swapFee = lpFee` khi protocol fee = 0, ngược lại `calculateSwapFee`; event `Swap(..., uint24 fee)` phát `swapFee` (tổng) | `core/libraries/Pool.sol:301-307`; `core/PoolManager.sol:241-250`; `core/interfaces/IPoolManager.sol:91-100` | Khớp (§6.8.4) |
| 3 | Hook nhận `sender = msg.sender` của `PoolManager.swap` (library chạy trong context manager); manager bỏ qua hook nếu chính hook gọi (`msg.sender == address(self)`) | `core/libraries/Hooks.sol:253,256`; `core/PoolManager.sol:202` | Khớp (§6.8.3) |
| 3b | Qua UniversalRouter: `Dispatcher` V4_SWAP → `BaseActionsRouter._executeActions` → `poolManager.unlock` → `SafeCallback.unlockCallback` (`onlyPoolManager`) → `V4Router._swap` → `poolManager.swap` ⇒ `sender` = **địa chỉ UniversalRouter**, không phải ví trader | `ur/base/Dispatcher.sol:273-275`; `peri/base/BaseActionsRouter.sol:25-26`; `peri/base/SafeCallback.sol:15-16`; `peri/V4Router.sol:205` | Khớp (§6.8.3: sender không là trader) |
| 3c | Không có `onlyPoolManager` sẵn cho hook; mẫu tham chiếu trong periphery: `if (msg.sender != address(poolManager)) revert NotPoolManager()` | `peri/base/ImmutableState.sol:14-20` | Hook phải tự kiểm tra caller |
| 4 | `sqrtPriceX96 = sqrt(1.0001^tick)·2^96` = sqrt của giá **currency1/currency0** (đơn vị raw) | `core/libraries/TickMath.sol:52-55` | Khớp (§6.8.1) |
| 4b | `zeroForOne = true` yêu cầu `sqrtPriceLimitX96 < sqrtPrice hiện tại` ⇒ giá currency1/currency0 **giảm**; `false` ⇒ **tăng** | `core/libraries/Pool.sol:322-338` | Khớp bảng hướng §6.8.2 |
| 5 | `amountSpecified < 0` = exact-input, `> 0` = exact-output; kiểm tra price limit/hướng chỉ dùng `zeroForOne`, không dùng dấu amount | `core/types/PoolOperation.sol:20-25`; `core/libraries/Pool.sol:311-314,322-338` | Khớp (§6.8.2 "không đổi direction theo dấu amountSpecified") |
| 6 | `beforeSwap` chạy trước `Pool.swap` và chỉ thấy pre-state; không có post-price trong callback; V4Router đặt cứng `sqrtPriceLimitX96` = MIN+1 / MAX−1 nên trader không giới hạn được giá cuối qua router | `core/PoolManager.sol:202-216`; `peri/V4Router.sol:205-211` | Khớp §6.8.5 (không post-bound); phát hiện mới TH-049 |

Kết luận P4-00: **không có mâu thuẫn** giữa source đã pin và §6.8/ADR-0002 → không STOP. Trạng thái ADR-0002 giữ **PROPOSED**; tham số làm việc theo OWN-D16-02. *(P7-F5D, 16/12/2026: ghi chép lịch sử, viết trước 18/11/2026. Trạng thái hiện hành ở dòng Status đầu §8.2: ACCEPTED phạm vi P4/Anvil (Owner 18/11/2026), phần P7 PROPOSED.)*

#### 8.2.5 P4-01..P4-05 — EXECUTED (Foundry EVM + local Anvil; Claude; chưa review độc lập)

- **Toán (P4-01):** vector cố định sinh bởi bản tham chiếu Python `fractions` độc lập (`test/tradeguard/reference/tradeguard_reference.py`, CI chạy `--check`) khớp thư viện: 27 vector giá (gồm hai giá trị biên S=2^128−1 đã ghi ở §8.2.1), 11 vector oracle, 37 vector độ lệch/phí/hướng. Fuzz kiểm **định nghĩa floor** bằng phép nhân 512-bit viết riêng trong test (không dùng FullMath).
- **Hook (P4-03):** ma trận 2 thứ tự × 2 hướng × exact-in/out qua UniversalRouter + Permit2 thật; fee thực thi đọc từ event `Swap`; ±1 đơn vị P18 tại 50 và 200 bps; mọi lỗi oracle trong cả hai thứ tự và hai mode. Revert mà trader thấy là `WrappedError(hook, beforeSwap.selector, reason, HookCallFailed)` **không** bọc `ExecutionFailed` vì V4_SWAP gọi `_executeActions` trực tiếp (`ur/base/Dispatcher.sol:273-275`).
- **Lifecycle/invariant (P4-04):** xem §10.6. **Adversarial (P4-05):** §7.5.2 — overshoot +301 → −737 bps xác nhận giới hạn phương án A.
- Không có mâu thuẫn mới với §6.8/§8.2.4. **Status ADR-0002: PROPOSED** (A/B, M, maxAge, domain cap TH-025 vẫn chờ Owner). *(P7-F5D, 16/12/2026: ghi chép lịch sử, viết trước 18/11/2026. Trạng thái hiện hành ở dòng Status đầu §8.2: ACCEPTED phạm vi P4/Anvil (Owner 18/11/2026), phần P7 PROPOSED.)*

#### 8.2.6 Thực tế đã dựng (P7-F5E, 16/12/2026)

Owner chấp nhận ADR-0002 **đúng như đã dựng** (ACCEPTED AS BUILT, Owner 16/12/2026), gồm cả phần P7 đã chạy trên Sepolia. Văn bản và dòng Status cũ phía trên giữ nguyên làm lịch sử. Cái đang chạy: hook `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` chỉ cờ `beforeSwap` (địa chỉ & 0x3FFF = 0x0080) và adapter `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`); adapter đọc Chainlink ETH/USD, decimals 8, `maxAge` 7200 s, M = 200 bps (`docs/deploy/deploy-plan-sepolia.md:32-33`; P0-D04 ở §11.1); pool được khởi tạo và nạp thanh khoản trong một giao dịch (`docs/deploy/deploy-plan-sepolia.md:22`). Cách xử lý: xem chú giải ở §8.1.1.

| # | ADR nói | Thực tế (file:dòng hoặc commit) | Xử lý |
|---|---|---|---|
| 1 | M chỉnh khi có oracle thật, bằng cách **đo chặn nhầm** (dòng Status ở trên; §11.30 (c)) | `docs/measurements/oracle-sepolia-2026-12.md:49-56` chỉ đo độ nhảy giữa hai round oracle liên tiếp (M = 200: 1 trên 1999 round); file tự ghi là không đo độ lệch giữa giá pool và oracle, không đo chặn nhầm trên pool (`:186-187`, `:199-200`). M = 200 là quyết định Owner (P0-D04), không phải kết quả đo chặn nhầm | ĐÃ GHI Ở CHỖ KHÁC: §11.30 (c); `THREAT-MODEL.md` §6 dòng TH-024 ("the cost of a smaller M (false blocks) is not measured") và §9 dòng "Close or re-decide TH-024" |

Ghi thêm (không phải dòng LỆCH): dòng Status ở trên còn liệt kê "RUNBOOK R2-L3 và phương án (i)/(ii)/(iii)" là PROPOSED; Owner đã chọn phương án (ii) dạng vận hành ngày 02/12/2026 (OWN-D18-01 ở §11.1; đoạn "Đã quyết" ở §8.2.2; §11.30 (b)).

### 8.3 ADR-0003 — Dynamic Fee Policy

**Decision ID:** ADR-0003. **Status:** **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** cho toàn ADR, gồm phần P7 đúng như đã dựng trên Sepolia; chỗ lệch ở §8.3.6. *(Dòng Status trước 16/12/2026, giữ làm lịch sử:)* **ACCEPTED** (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật), gồm việc dùng tier 60 bps dự phòng khi M > 200 — v2.38) vẫn PROPOSED (thu hẹp theo Owner 18/11/2026, v2.37). Option **B** (Owner chọn 17/11/2026, p4-13 `b0bc8d3`): improving 10 bps mọi độ lệch, worsening 10/30/60 bps theo pre-deviation, đúng nội dung docs-01/docs-02/docs-03. TH-024 (sandwich cùng hướng) vẫn OPEN, là điều kiện trước P7 (§11.30). Bằng chứng: p4-13 `b0bc8d3`, mutation F1–F8 (`~/liqsentry-clean-checks/p4-b/mut-F*.log`), R1/B3 (`~/liqsentry-clean-checks/p4-e/`), review lần 1/2. Trước 18/11: PROPOSED. **Owner Approval Required:** YES — đã có cho phạm vi P4 (18/11/2026); phần P7 cần Owner duyệt riêng; phí là quyết định kinh tế, không được agent tự phê duyệt; mọi thay đổi sau cần Owner duyệt lại.

**Context:** FR-014 và TH-022..024/048; §6.8.4/§7.7.1 đã nêu fee boundary, manipulation và recovery sensitivity. Đây là **deviation-adaptive LP fee**, không volatility prediction: không đo time series/variance/realized volatility.

**Problem Statement:** chọn deterministic policy có units/boundaries rõ, không làm phức tạp delta accounting hoặc hứa arbitrage tự phục hồi.

**Constraints:** chỉ LP fee override trong beforeSwap của dynamic pool; không hook custody/return deltas, protocol fee riêng, không mutable fee admin; dùng **pre-swap** normalized P18/O18 của ADR-0002.

**Options & tradeoffs:**

| Option | Exact candidate rule | Ưu điểm | Nhược điểm / Complexity & Maintainability |
|---|---|---|---|
| A — deviation-only tiers | ≤50 bps:10; (50,200]:30; >200:60 bps, mọi direction được guard cho phép | Ít branches, phản ánh đúng thông tin đang đo, audit/differential tests rõ | Improving cũng trả 60 khi lệch lớn; có thể giảm động lực recovery; pre-spot bị thao túng |
| B — deviation + direction | Nếu initially improving và delta×B>50×O18 thì discount về 10 bps; trường hợp khác theo A | Có thể làm một số recovery trades kinh tế hơn | Initial direction không chứng minh net improvement; overshoot/chia lệnh hưởng discount, nhiều branch/mode/order tests; LP fee giảm, chưa có economic proof |
| C — constant LP fee | 30 bps mọi allowed swap, vẫn có thể trả override trên dynamic pool để so sánh | Tối giản, không tier gaming, control tốt cho economic tests | Không có adaptive behavior FR-014; chọn làm sản phẩm phải Owner đổi phạm vi/AC |

**Recommended Option (v2.32, Owner chọn qua chat 17/11/2026): B.** Khuyến nghị A cũ (v2.4–v2.31: “A vì units/rule chính xác, surface nhỏ, dễ kiểm thử; B chưa chứng minh lợi ích ròng”) được thay thế. Chọn B **không** phải tuyên bố B tối ưu lợi nhuận, chống sandwich hay an toàn hơn A trong mọi trường hợp; C vẫn chỉ là experimental control, không âm thầm bỏ FR-014.

**Quy tắc B đã triển khai (p4-13 `b0bc8d3`, F-02):**

| Swap được guard cho phép | LP fee |
|---|---|
| Initially improving (theo bảng hướng §8.2.2), ở **mọi** độ lệch, kể cả đường saturate ngoài miền | 10 bps = 1000 pips |
| Worsening hoặc tại P18=O18, khi within M | Bảng tier hiện hành bên dưới: `delta×B≤50×O18` → 10 bps; `50×O18<delta×B≤200×O18` → 30 bps; `delta×B>200×O18` → 60 bps |
| Worsening khi `delta×B>M×O18` | Không có fee: revert `WorseningSwapBlocked` (ADR-0002) |

Tương đương dòng B ở bảng Options (với `delta×B≤50×O18` thì tier đã là 10 bps). Code: `FeePolicy.feeForSwap` (`src/tradeguard/libraries/FeePolicy.sol:25-28`); hook vẫn chỉ một lối ra `fee | OVERRIDE_FEE_FLAG`. Bằng chứng: Python reference cập nhật trước, vectors MATCH (`p4-b/g2-vectors-check.log`); `forge test` 319/0 (`p4-b/g2-forge-test.log`); mutation F1–F8 đều bị bắt (`p4-b/mut-F1.log`..`mut-F8.log`); `p4_run.sh` PASS (`p4-b/g2-p4_run.log`).

**Giới hạn đã biết (R2-L2, Owner chấp nhận 18/11/2026, TH-049):** tier worsening chỉ áp cho trader không tách lệnh — trong một tx, “mua lùi improving (10 bps) rồi bán” cho cả hai chân 10 bps; sửa tận gốc cần afterSwap/post-check, hoãn.

**Tier 60 bps — giữ trong code làm dự phòng khi triển khai với M > 200 (Owner 17/11/2026).** Với M=200 hiện tại, không còn đường nào dùng tới 60 bps: worsening chỉ được phép khi D≤200 (tier ≤30), improving và saturate trả 10. Mutant F5 (`FEE_HIGH` 6000→5000) chỉ bị 5 test pure trong `test/tradeguard/TradeGuardMath.t.sol` bắt; không test hook/invariant/adversarial nào đỏ (`p4-b/mut-F5.log`). Không thiết kế lại ngưỡng. *v2.38 (Owner 18/11/2026): tier 60 bps dự phòng khi M > 200 thuộc “hiệu chỉnh fee cho môi trường thật” của P7 (phần ADR-0003 còn PROPOSED); code giữ nguyên.* *v2.50 (P7-FIX G4, 17/12/2026; phiên audit P7 16/12/2026, AUD-08, Info): ghi nhận lại — với M = 200, `FEE_HIGH` (`src/tradeguard/libraries/FeePolicy.sol:25`, nhánh `:39`) là code chết về kinh tế; nhánh tồn tại cho cấu hình M > 200; mọi chỗ ghi “10/30/60” trong Spec được hiểu là bảng policy, không phải ba mức phí thu được khi M = 200. Không đổi Solidity.*

**Rủi ro sandwich cùng hướng (TH-024 vẫn OPEN), số đo `ADV-P4-02c`** — `test_ADV_P4_02c_F02_sameDirectionVictim_paysTier_attackerBackRunAt10bps_numbers`, một fixture Foundry (WETH=currency0, M=200, oracle = giá pool ban đầu), chạy lại tại `b0bc8d3` với `-vv`: `~/liqsentry-clean-checks/docs-01/adv-p4-02-vv.log`. Kẻ tấn công (không phải LP) bán 1,8 WETH trước (10 bps); nạn nhân bán 1 WETH cùng hướng (worsening) trả **30 bps** thay vì 10 (thêm 0,002 WETH); kẻ tấn công mua lại bằng 5.368,164081 MockUSDC ở độ lệch 152 bps, là swap improving nên trả **10 bps** (policy A sẽ là 30). Kết quả: kẻ tấn công lãi **+18,484787 MockUSDC** (định giá theo oracle); phần F-02 đóng góp (phí back-run tiết kiệm so với A) **10,736328 MockUSDC**. Dưới policy A, **đo trực tiếp** (v2.34, review lần 2, PoC 4a: dùng `vm.mockCall` chỉ đổi phí back-run thành tier của pre-state sau khi hook thật đã cho phép swap đó): kẻ tấn công lãi **+7,690113 MockUSDC** (thay cho ước lượng bằng phép trừ ≈ +7,7 của v2.32); review lần 2 dựng lại độc lập ra đúng +18,484787 (`~/liqsentry-clean-checks/rv2/p1-poc-run2.log`). Đây là MEV sandwich chung của AMM, tier phí chỉ làm biên lợi nhuận thay đổi; không claim MEV-proof hoặc sandwich-proof. Chưa mô hình kẻ tấn công là LP, gas, hay slippage của nạn nhân.

**Thí nghiệm M (v2.34, đã đo — thay TODO “M=100 vs 200” của v2.32).** Review lần 2 (Claude, cùng họ model; PoC ngoài repo `~/liqsentry-clean-checks/rv2/poc/RV2Economics.t.sol`, 11/11 PASS, log `rv2/p1-poc-run2.log`). Fixture `TradeGuardFixture` (WETH=currency0, cùng LIQ và dải), nạn nhân bán 1 WETH exact-in với `amountOutMinimum = quote×(1−tol)`; kẻ tấn công (không phải LP) bán trước f WETH rồi mua lại; quét f, định giá theo oracle, bỏ qua gas/vốn:

| Kịch bản (M = tham số guard) | Lãi tối đa kẻ tấn công (MockUSDC) | Ràng buộc chặn | Dòng log |
|---|---|---|---|
| Pool bắt đầu đúng giá oracle, M=100 | 18,882308 | M (tol ≥ 200 bps) | `4i.M100.t200/t500/t1000` |
| Pool bắt đầu đúng giá oracle, **M=200 (mặc định)** | 37,671167 | M (tol ≥ 500 bps) | `4b.atO.t500/t1000` |
| Pool bắt đầu đúng giá oracle, không M (M=10000) | 84,290311 (tol 5%) / 174,964958 (tol 10%) | slippage nạn nhân | `4h.M10000.t500/t1000` |
| Pool lệch sẵn +500 bps có lợi cho nạn nhân, M=200 | 117,920134 (tol 10%) | M | `4c.above500.t1000` |
| ADV-P4-02c (front 1,8 WETH, minOut 0), M=200 | 18,484787 (Option B); 7,690113 (policy A, đo trực tiếp) | — (một điểm, không phải tối đa) | `4a.F02`, `4a.policyA` |

**Kết luận (Owner 18/11/2026):** M là cần gạt thật lên trần sandwich, nhưng **chỉ khi pool bắt đầu đúng giá oracle**; khi pool đã lệch sẵn về phía có lợi cho nạn nhân, trần là (độ lệch ban đầu + M + impact của nạn nhân). **GIỮ M=200 mặc định.** Chi phí chặn nhầm (swap hợp lệ bị chặn) của M nhỏ hơn **chưa đo**. **TODO (P7, oracle thật):** đo chi phí chặn nhầm của M nhỏ hơn trước khi đổi M. Giới hạn của bảng: một fixture, WETH=currency0, nạn nhân exact-in; chưa đo WETH=currency1, exact-out, kẻ tấn công là LP thật, gas.

**Exact Technical Semantics:** B=10000, delta=abs(P18−O18), đã validity/domain checks. Chọn l:

| Condition trên integer cross-products | LP bps | Raw LP units (10^-6) | beforeSwap fee return |
|---|---|---|---|
| delta×B≤50×O18 | 10 | 1000 | 0x4003e8 |
| 50×O18<delta×B≤200×O18 | 30 | 3000 | 0x400bb8 |
| delta×B>200×O18 | 60 | 6000 | 0x401770 |

1 bps=100 raw units; 100%=1000000 raw. Product PoolKey.fee=0x800000 (DYNAMIC_FEE_FLAG); callback returns correct IHooks.beforeSwap selector, zero BeforeSwapDelta và `l OR 0x400000` (OVERRIDE_FEE_FLAG). Không OR tier vào PoolKey, không OR dynamic flag vào override return, không nhầm hook-address permissions với fee bits. [LPFeeLibrary](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/LPFeeLibrary.sol) xác nhận dynamic stored LP fee ban đầu 0; mọi allowed path phải override, missing bit không được coi fallback 30 bps. Không thêm updateDynamicLPFee entry point cạnh tranh policy.

Rounding policy: **không floor deviation trước tier selection**; equality 50 ở low tier, equality 200 ở middle tier, +1 normalized unit có thể đổi tier. O=3000: P=3015 cho 10, P=3015+10^-18 cho 30; P=3060 cho 30, P=3060+10^-18 cho 60; mirrored lower prices cùng tier. 49/50/51 và 199/200/201 bps, fractional 50,5/200,5, hai orders×directions×modes đều required. Rejected swap không có executed fee hoặc persisted success log.

Gọi D_before là deviation của actual pre-spot; l chỉ được chọn từ D_before, không dùng quote cached hoặc D_after. Một trade within M đi ra ngoài M vẫn giữ pre-tier của invocation; initially improving có overshoot vẫn trả phí của pre-state (dưới B: 10 bps; dưới A cũ: tier). Fee của swap tiếp đọc pre-state mới; không retrospective fee/refund. Muốn tính post-price fee cần design khác và return-delta/economic review riêng, không thuộc v1.

M guard threshold và 50/200 fee thresholds độc lập. Ví dụ M=100: tại D=201 chỉ initially improving được swap và trả 10 dưới B (60 dưới A cũ); worsening reject. Tier 60 chỉ còn đường tới khi M>200 (worsening within M với D>200). Tại D=M equality mọi direction qua direction check, nhưng fee vẫn theo tiers. Oracle invalid/stale/domain-invalid luôn reject trước fee, không dùng high fee để thay validity check.

[ProtocolFeeLibrary](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/ProtocolFeeLibrary.sol): với directional protocol p và LP l cùng đơn vị 10^-6, `f_total=p+l−floor(p×l/1000000)`. Ví dụ p=1000,l=3000 → total=3997=39,97 bps. Swap.fee là total; slot0.lpFee là stored fee, cả hai không tự là selected LP override evidence. Protocol-fee controller/owner thuộc upstream, immutable hook không freeze quyền đó.

Token fee rounding theo [SwapMath](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/libraries/SwapMath.sol), không nhân volume×bps rồi gọi là exact LP revenue: mỗi step exact-in net budget=floor(grossRemaining×(10^6−f_total)/10^6); khi step chạm target, fee=ceil(netInput×f_total/(10^6−f_total)); khi dùng hết remainder, fee=grossRemaining−netInput. Exact-out step fee cũng round up theo net input; tick crossing/protocol split còn có integer rounding của core. Tiers chỉ 1000/3000/6000, không chọn 100% fee (exact-output không hỗ trợ). P05-T06 phải đối chiếu actual deltas/fee growth/protocol config, không chỉ UI hoặc optional GuardEvaluated.

**Security Implications / economics:** actor có thể trả phí/impact để di chuyển pre-spot qua tier trước victim, chia swaps, rút/thêm L của mình hoặc nhận một phần LP fees. Fee-adaptive không loại sandwich/MEV; threshold discontinuity tạo incentive cần đo. Same-tx swaps được đánh giá từng invocation; không tier dựa tx.origin hoặc cached first trade. Fail-closed bảo vệ việc dùng reference hợp lệ theo predicate, hy sinh swap liveness; positive/fresh false reference vẫn qua.

**Economic recovery test model:** so A/B/C trên cùng funded fixtures, reference và ranges; sweep size, 49/50/51/199/200/201, M±epsilon, thin/deep L, directional protocol p, gas/funding cost. Net inventory PnL đánh dấu theo independent reference, cộng/tách mọi leg, LP share, gas, flash repayment nếu fixture dùng; không double-count fee trong deltas rồi trừ lại. Báo cả net âm; oracle+direction không bảo đảm có profitable arbitrage. CE-02 là sensitivity witness, không profitability proof hoặc tiêu chí “mọi attack phải lỗ”.

**Required Tests:** P05-T03/05/06/07; ADV-018/019, FE-01/FEE-BOUNDARY-001. **Dependencies:** ADR-0001/0002/0004/0005, ARC-D07, SEC-O06; Owner duyệt tiers và tradeoff recovery trước P4.

**Residual Risks:** authenticated wrong reference, legitimate tier gaming, adverse LP selection, protocol-fee changes, recovery không có lợi nhuận, unmeasured gas/economics. Policy/testability DESIGN_READY ở mức công thức, behavioral/economic proof **UNVERIFIED**.

#### 8.3.4 P4-00 — VERIFIED_AGAINST_SOURCE (ADR-0003 fee mechanics; v4-core 59d3ecf53afa9264a16bba0e38f4c5d2231f80bc)

- Fee tiers OWN-D16-02 đổi sang pips: 10 bps = 1000, 30 bps = 3000, 60 bps = 6000; hook trả `fee | 0x400000` (`core/libraries/LPFeeLibrary.sol:19,61-62,75`).
- Pool hooked phải dùng `key.fee = 0x800000`, nếu không manager bỏ qua `lpFeeOverride` (`core/libraries/Hooks.sol:263`); stored LP fee của pool dynamic = 0 nên **mọi** nhánh cho phép swap phải trả override (`LPFeeLibrary.sol:51-54`).
- Fee thực thi kiểm chứng bằng `Swap.fee` (`PoolManager.sol:241-250`); bằng LP override chỉ khi protocol fee = 0 (`Pool.sol:307`) — Anvil fixture không bật protocol fee (cần assert trong test).
- Chưa có code/test; kinh tế phí (TH-024) vẫn OPEN. ADR-0003 giữ **PROPOSED**.

#### 8.3.5 P4 — EXECUTED (fee mechanics) (bản ghi lịch sử, trước F-02, p4-13)

- Mọi nhánh cho phép swap trả `fee | 0x400000`; fee thực thi trong event `Swap` ∈ {1000, 3000, 6000} và bằng tier mô hình (unit + invariant (a)); fixture assert `protocolFee = 0` nên `Swap.fee` = LP override. Đột biến bỏ `OVERRIDE_FEE_FLAG` làm 7/16 test hook và 4/10 invariant đỏ (fee thực thi về 0 — đúng §8.3.4).
- Ranh giới: 50,5 bps → 30 bps (ceil), 50 bps + 1 đơn vị P18 → 30 bps, 200 bps + 1 → 60 bps.
- Kinh tế (TH-024) chỉ có một fixture đo được (§7.5.2 ADV-P4-02); **ADR-0003 vẫn PROPOSED**.

#### 8.3.6 Thực tế đã dựng (P7-F5E, 16/12/2026)

Owner chấp nhận ADR-0003 **đúng như đã dựng** (ACCEPTED AS BUILT, Owner 16/12/2026), gồm cả phần P7. Văn bản và dòng Status cũ phía trên giữ nguyên làm lịch sử. Cái đang chạy trên Sepolia: Option B như P4 (improving 10 bps; worsening 10/30/60 bps theo độ lệch trước swap; M = 200 nên bậc 60 bps không đạt được, AUD-08) trong hook build từ source đóng băng `216b3ff` (`docs/deploy/freeze-manifest.md`). Cách xử lý: xem chú giải ở §8.1.1.

| # | ADR nói | Thực tế (file:dòng hoặc commit) | Xử lý |
|---|---|---|---|
| 1 | Phần P7: hiệu chỉnh fee/tier với oracle và thanh khoản thật (kinh tế TH-024), gồm tier 60 bps dự phòng khi M > 200 (dòng Status ở trên) | Repo không có lần hiệu chỉnh nào. File đo chỉ có số liệu độ nhảy oracle cho biên tier (29,56 % round vượt 50 bps, `docs/measurements/oracle-sepolia-2026-12.md:47`) và tự ghi đó là "dữ liệu ..., không phải kết luận" (`:184-185`); TH-024 vẫn OPEN | ĐÃ GHI Ở CHỖ KHÁC: §11.30 (c); `THREAT-MODEL.md` TH-024 (§5.1 và §6) và §9 dòng "Close or re-decide TH-024" |

### 8.4 ADR-0004 — Router, Settlement & Approvals

**Decision ID:** ADR-0004. **Status:** **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**: chấp nhận đúng như đã dựng; chỗ lệch ở §8.4.4; hạn Permit2 600 s (dòng 1) Owner giữ, CHẤP NHẬN CÓ LÝ DO (P7-F5F G1, 16/12/2026). *(Trước P7-F5F: "trong đó hạn Permit2 600 s là chỗ lệch còn chờ Owner".)* *(Dòng Status trước 16/12/2026, giữ làm lịch sử: "**Status:** PROPOSED. **Owner Approval Required:** YES — full-consumption semantics, finite cap/expiry/revoke và payer/recipient.")*

**Context:** FR-004..011/015, TH-001..011/026..031/040..045 và ARC-D04/05. §6.6 đã suy luận fixed-input plan nhưng chưa có executable proof; v4 không có standalone collect() như v3.

**Problem Statement:** giải thích được từng approval và actual spend/receive, không giả receipt success/quote là proof full fill hoặc đúng beneficiary.

**Constraints:** official Router/PosM, single-hop, một caller payer/recipient, ERC-20 WETH/MockUSDC, no native ETH swap, no arbitrary command/hookData/signed permit/executeSigned; không custom Router để vá assumption chưa test.

**Options & tradeoffs / Complexity & Maintainability:** A dùng một official V4_SWAP với explicit fixed-input SETTLE hoặc exact-output actual-debt SETTLE_ALL (rõ FR, cần partial-liquidity test); B dùng SETTLE_ALL cho exact-input budget/partial consumption (đơn giản nhưng khác fixed-input FR-004, cần đổi AC/copy); C custom wrapper/router (thêm custody/access/callback surface, chưa cần). **Recommended Option:** A, với P05-T09 bắt buộc; nếu proof fail thì reopen ADR/FR/Owner decision, không tự chuyển sang B/C.

#### 8.4.1 Exact Technical Semantics — request và payment plan

Builder chỉ tạo `UniversalRouter.execute(bytes commands,bytes[] inputs,uint256 deadline)`, deadline overload; commands một byte `0x10` (V4_SWAP), inputs.length=1, tx.value=0. inputs[0]=abi.encode(bytes actions,bytes[] params); mỗi action có đúng một ABI-encoded params theo D5-S02. `hookData=0x`, `minHopPriceX36=0` explicit, standard minOut/maxIn vẫn enforced. Caller là wallet account thực gọi Router, không dùng tx.origin; v1 UI payer=recipient=caller, không hỗ trợ arbitrary third-party recipient.

| Mode | Single-swap tuple theo IV4Router D5-S02 | Actions bytes / exact params | Success obligations |
|---|---|---|---|
| Exact-input | (full key,zeroForOne,uint128 amountIn,uint128 amountOutMinimum,uint256 minHopPriceX36,bytes hookData) | `0x060b0f`: SWAP_EXACT_IN_SINGLE(tuple); SETTLE(input,amountIn,true); TAKE_ALL(output,minOut) | Actual input=amountIn; actual output≥minOut; recipient caller; no input-credit consumer |
| Exact-output | (full key,zeroForOne,uint128 amountOut,uint128 amountInMaximum,uint256 minHopPriceX36,bytes hookData) | `0x080c0f`: SWAP_EXACT_OUT_SINGLE(tuple); SETTLE_ALL(input,maxIn); TAKE_ALL(output,amountOut) | Actual output≥requested và actual input≤maxIn; thanh toán actual debt, không transfer toàn maxIn |

Source: [IV4Router](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/interfaces/IV4Router.sol), [V4Router](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/V4Router.sol), [Actions](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/libraries/Actions.sol), [DeltaResolver](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/base/DeltaResolver.sol), [V4SwapRouter payment](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/modules/uniswap/v4/V4SwapRouter.sol). Amount>0 và ≤2^127−1, input/output/bounds cast checked; OPEN_DELTA=0 không được user dùng như exact amount; CONTRACT_BALANCE sentinel không thuộc plan. minOut/maxIn theo floor/ceil ở §6.5, không round display.

At core, exact-in amountSpecified=−amountIn; exact-out=+amountOut, zeroForOne=input c0→c1 cho cả hai modes. Official V4Router tự đặt protocol sqrt price endpoint (MIN+1 hoặc MAX−1), **không có user sqrtPriceLimit field** trong tuple này. minHopPriceX36 là realized hop price limit nếu dùng, không oracle post-spot bound; v1 chưa dùng.

**Fixed-input proof obligation:** starting Router manager deltas=0, một swap, no hook deltas, standard tokens. Core có thể consume c<amountIn khi hết liquidity/đến endpoint. Explicit SETTLE chuyển đúng amountIn sau sync, tạo input credit amountIn−c; plan chỉ TAKE_ALL output, không consume/clear credit input. PoolManager.unlock kiểm NonzeroDeltaCount rồi revert CurrencyNotSettled. Full input case c=amountIn đóng deltas bình thường. Lập luận **SOURCE_INFERRED, RUNTIME_UNVERIFIED**; P05-T09 phải dựng partial consumption thật, compare SETTLE_ALL control và trace credit/revert. Không lấy “test amount lớn” nhưng vẫn full consume làm proof. Không có arbitrary extra action/prefunded delta che credit.

**Exact-output proof obligation:** D5-S02 _swapExactOutputSingle kiểm amountOutActual≥amountOut, nếu thiếu revert V4ExactOutputUnfilled; kiểm actual input≤maxIn. TAKE_ALL còn kiểm credit≥target. Standard zero-delta pool kỳ vọng output đúng target; postcondition dùng ≥ theo official contract semantics (hook có thể over-deliver ở extension, không trong custom v1). Quoter _quoteExactOutputSingle lấy input estimate từ delta mà không full-fill predicate như Router: successful quote chưa đủ. Sau approvals simulate đúng execute request/from/value/deadline/limits; runtime có thể đổi state và revert. Không approve maxIn rồi coi allowance chưa tiêu là token “refund”.

**Deadline:** Unix seconds từ reviewed source-block time+duration (§6.5); runtime reject khi block.timestamp>deadline, equality cho qua time check. Đề xuất lưu deadlineAnchorBlock/time của intent ban đầu: re-quote lấy block mới nhưng giữ absolute deadline đã review nếu còn hợp lệ; không tự re-anchor/extend chỉ vì quote refreshed. Nếu cần deadline mới, tạo intent/review mới và kiểm lại expiry/caps. Không dùng overload execute không deadline, không tự tăng deadline hoặc min/max sau review. Mỗi quote/review bind chain/account/manifest/full key/mode/raw amounts/payer/recipient/limits/deadline/requestId và block number/hash/time. Source-block đổi hoặc TTL policy §3/FE-D03 vượt → invalidate/requote trước ký; sau approval re-read, fresh quote + full request simulation + review. TTL/default duration/slippage vẫn Owner queue P0-06, không tự duyệt bằng ADR này.

**Command failure:** FLAG_ALLOW_REVERT=0x80 phải tắt, commands=0x10 chứ không 0x90. [Dispatcher](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/contracts/base/Dispatcher.sol) gọi V4 _executeActions nội bộ; không mọi revert được chuyển thành success=false để flag catch. Generic low-level optional command hoặc execute-sub-plan có semantics khác. Không claim chỉ bật bit là mọi failed V4_SWAP đều được catch. Builder không expose flags/subplans; adversarial outer-success/no-effect control phải dùng reachable source path riêng, không giả control không thực thi được. Mọi failure ở plan v1 propagate; verify intended effect ngoài receipt.status.

#### 8.4.2 Two approval layers, expiry và revoke

| Layer | Transaction target / approved spender | Sufficient condition tại runtime | Khi thiếu |
|---|---|---|---|
| L1 ERC-20 | token.approve(Permit2,cap1); spender **Permit2** | token.allowance(owner,Permit2)≥actual spend; wallet balance đủ | TransferFrom fail dù Permit2 internal allowance đủ |
| L2 swap | Permit2.approve(token,UniversalRouter,cap2,expiration) | Internal (owner,token,Router) amount≥actual spend và block.timestamp≤expiration | Permit2 reject insufficient/expired dù L1 đủ |
| L2 LP | Permit2.approve(token,PositionManager,cap2,expiration) cho mỗi input token | Spender/token riêng, không dùng allowance Router để trả PosM | Mint/increase fail đúng layer; token allowance không thay NFT approval |

Proposed cap của mỗi layer là **maximum reviewed spend**: exact-in=amountIn; exact-out=maxIn; LP=max_i cho từng token. Không mặc định unlimited uint256 ERC-20/uint160 Permit2. L1 được chia sẻ giữa mọi Permit2 spender; nếu đã tồn tại allowance lớn hơn, UI hiển thị existing exposure và lựa chọn giảm/revoke riêng, không giả cap đã được giảm bởi review. Khi cần đặt/tăng nonzero cap, ưu tiên explicit revoke-to-zero + receipt/re-read rồi set reviewed cap, không silent top-up; spend đã mined trước revoke không hồi tố. WETH/MockUSDC được test standard approve semantics, không hứa mọi zero-first token tương thích.

**Expiration candidate:** L2 expiration=reviewed swap/LP deadline, checked uint48, phải còn tương lai khi approve; sau approvals nếu gần/hết hạn → fresh intent/deadline và review approval mới khi cần, không tự extend. Đây là finite policy được đề xuất, Owner còn phải duyệt UX cost. L1 ERC-20 không có expiry; L2 hết hạn không xóa L1 hoặc internal amount. Theo [Allowance helper](https://github.com/Uniswap/permit2/blob/cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/src/libraries/Allowance.sol), expiration=0 lưu block.timestamp, **không “forever”**. Timestamp equality còn dùng được; expiry+1 fail. Unlimited Permit2 amount không decrement trong source, vì vậy zero/tiny trade không chứng minh exposure nhỏ.

**Revoke:** Permit2.approve(token,spender,0,explicit expiration) hoặc lockdown đúng token/spender → zero L2 amount, không thu hồi other spenders/L1. token.approve(Permit2,0) → zero L1, internal L2 vẫn lưu và có thể sống lại nếu re-enable L1 trước expiry. UI hiển thị cả hai allowances còn lại, chain/token/spender/expiry và receipts. Không claim revoke cả hệ thống; outstanding signed permits ở app khác có nonce/replay semantics riêng. V1 không tạo typed permit/signature route; absence-of-path tests không là permit replay audit.

Mỗi approval/revoke là tx riêng review/sign/hash/receipt; thiếu L1/L2 phải được phát hiện trước swap prompt và vẫn test runtime thiếu quyền. Approval rejection/revert dừng flow; transaction swap fail không rollback approvals đã mined. Không gửi approval tới PoolManager/hook/tokenOut hoặc Router thay Permit2 ở L1. Payer=false/arbitrary recipient bị builder reject; receipt-scoped effect verification phải phát hiện mutation vượt client checks.

**LP settlement integration:** giữ §6.7: mint explicit L+SETTLE_PAIR, increase explicit L+CLOSE_CURRENCY cả hai currencies để xử lý net credit, decrease/zero-decrease collect+TAKE_PAIR, close=BURN_POSITION+TAKE_PAIR; modifyLiquidities có deadline. Không dùng from-deltas deprecated actions, không giả có collect ABI. Recipient mặc định caller; v1 UI đề xuất owner-only CTA để không gây nhầm operator-beneficiary, **protocol vẫn cho approved operator** và tests phải cover; mở operator UI là ARC-D05/Owner choice, không đổi contract auth.

#### 8.4.3 Settlement invariants và test matrix

Các invariant có tiền điều kiện một plan được builder hỗ trợ, standard allowlisted tokens, correct manager/key, zero hook deltas; không xét unsolicited Router/hook transfers là app custody.

| Invariant | Observable assertion / evidence |
|---|---|
| Successful unlock closes all currency deltas | Router/PosM delta trace và core NonzeroDeltaCount=0; failed unsettled plan revert |
| Exact-input đúng financial intent | User input balance giảm amountIn, output recipient tăng ≥minOut; partial consumed plan fail, no retained credit |
| Exact-output đủ nhận / cap | Recipient output≥target, payer spend≤maxIn và đúng actual debt; không pull toàn maxIn |
| Đúng beneficiary / no unexpected intermediate funds | Request caller/payer/recipient khớp decoded calldata và transfers; app operation không làm tăng residual Router/hook balances ngoài explained protocol flows |
| Runtime limits / atomicity | Vi phạm deadline/min/max/auth/oracle → execution token/NFT/pool state rollback; gas/nonce/earlier approvals tách riêng |
| Approval truth | L1/L2 read-back sau receipt; success swap không xóa lời nhắc lingering allowances; no unlimited mặc định |

| Test family | Matrix / expected outcomes | Required proof |
|---|---|---|
| P05-T08 approvals | L1-only/L2-only/neither/both; cap need−1/need; wrong token/spender; expiry−1/equality/+1; cap/cast overflow; revoke/reactivate/race | Exact allowance tuples, ordered receipts, builder no-sign và runtime failures; SW-APR-001..004/ADV-009/010 |
| P05-T09 fixed-input | Hai orders×hai directions; full liquidity success, partial debt control và explicit SETTLE failure, minOut violation | Actual consumption/debt/settled credit và CurrencyNotSettled; SW-01/ADV-013 |
| P05-T10 exact-output | Full target/cap success; maxIn thấp, insufficient L/endpoint, Quoter partial estimate vs Router reject | Actual recipient/spend, V4ExactOutputUnfilled, zero deltas; SW-02/ADV-014 |
| P05-T11 command/deadline | Deadline equality/+1; wrong overload/0x90/payer=false/wrong recipient rejected builder; reachable generic optional-command control ngoài v1 | Calldata/trace/effect truth; SW-03/ADV-012/015 |
| P05-T12 receipt/lifecycle | Hash-only, status0, missing payload, wrong chain, replacement same/different intent, cancel/drop/timeout, reorg | Original-chain nonce/hash lineage, actual effects, unknown giữ nguyên; ADV-031..034 |
| P05-T13 LP | Auth/operator beneficiary, principal bounds, net-credit increase, nonempty/empty collect, both salts, stale oracle exits | NFT/L/principal/fee/token deltas và oracle-call count=0 trên direct exits; ADV-020..023 |

**Transaction receipts / actual amounts:** trước broadcast lưu job (original chain,deployment,from,nonce,to,data,value,intent digest,hash lineage). Sau broadcast theo dõi chain gốc dù wallet đổi; speed-up chỉ cùng intent nếu to/data/value và decoded effect khớp, different-intent mined replacement không là swap success. Cancel chỉ khi evidence, timeout→unknown/droppedSuspected, không auto-resend. Receipt status=success, canonical block và intended effect verification là fields riêng; confirmation count không là absolute finality.

Local isolated tx kiểm pre/post balances; public chain dùng receipt-scoped standard token transfers + supported-pool Swap delta + verified request/payer/recipient, nhận định amount unknown nếu không đủ attribution. Không dùng balanceOf cuối N−1/N để gọi per-tx delta trong block nhiều tx. Reverted receipt không bảo đảm có revert payload; nested errors decode bằng pinned ABI, unknown/raw giữ lại. Simulation/hash/approval success không là swap confirmed. Indexer history cập nhật sau, không tạo synthetic failed hook logs.

**Security Implications:** finite authority giảm exposure nhưng không chống compromised FE/wallet/spender hoàn toàn; ERC-20/Permit2 race tồn tại, front-end tự kiểm không là independent trust root. **Required Tests:** P05-T08..13/15, existing FR/FE/ADV IDs ở §8.7. **Dependencies:** ADR-0001/0002/0005, ARC-D04/05/09, SEC-O04/05/08.

**Residual Risks:** fixed-input proof chưa chạy, source/version drift, allowance expiry inclusion races, signed tolerance loss, operator authority, lying RPC/compromised UI, transaction observation unknown. Không đánh dấu settlement IMPLEMENTATION_READY trước P05-T09/10/11 trên exact graph.

#### 8.4.4 Thực tế đã dựng (P7-F5E, 16/12/2026)

Owner chấp nhận ADR-0004 **đúng như đã dựng** (ACCEPTED AS BUILT, Owner 16/12/2026). Văn bản ADR phía trên giữ nguyên. Cái đang chạy: SDK lập kế hoạch approval hai lớp với số lượng chính xác (`packages/sdk/src/approvals.ts:108`, `:129`); unlimited chỉ khi người gọi đưa lý do (`:101-103`), và web không bao giờ đưa (`apps/web/test/sdk-high-risk-guard.test.ts`); spender lớp Permit2 là UniversalRouter (swap) hoặc PositionManager (LP) của deployment. Cách xử lý: xem chú giải ở §8.1.1. Dòng 1 trước đây dùng cách xử lý riêng theo kết luận G3 của P7-F5E (CHỖ LỆCH CHỜ OWNER); ở P7-F5F G1 (16/12/2026) Owner đã quyết, nay là CHẤP NHẬN CÓ LÝ DO như các dòng khác.

| # | ADR nói | Thực tế (file:dòng hoặc commit) | Xử lý |
|---|---|---|---|
| 1 | Hạn Permit2 lớp L2 = deadline swap/LP đã review (§8.4.2, "Expiration candidate") | Hạn Permit2 = now + **600 s** (`packages/sdk/src/approvals.ts:97`, `:130`); web không truyền hạn nên dùng mặc định (`apps/web/src/app/swap.ts:73`, `apps/web/src/app/positions.ts:93`); deadline swap/LP = now + **300 s** (`apps/web/src/lib/chainTime.ts:15`, `:58`). Allowance còn sống khoảng 300 s sau deadline của chính giao dịch | CHẤP NHẬN CÓ LÝ DO (Owner 16/12/2026, P7-F5F G1). Lý do của Owner, nguyên văn: "Giữ hạn Permit2 600 s. Lý do: ADR-0004 ghi 'expiry = deadline' là ứng viên CHƯA DUYỆT (§8.4.2 ghi rõ Owner còn phải duyệt UX cost), nên code không vi phạm chính sách đã duyệt mà hiện thực một lựa chọn khác, cũng chưa duyệt. Rủi ro có cận: số lượng chính xác, spender là Permit2 và UniversalRouter/PositionManager chính thức chỉ kéo token của chính người gửi giao dịch, và phần dư là khoảng 300 giây. Đổi thời hạn approval vào lúc đóng dự án là sửa mã không cấp bách. Quyết định đúng đắn cho việc này thuộc ARC-D04, tầng CẦN CHO MAINNET, nơi chính sách approval được quyết cùng review độc lập." Không sửa code; rủi ro ở `THREAT-MODEL.md` TM-NEW-08 và mục 6 của file đó; chính sách approval cho mainnet ở dòng ARC-D04 (§11.1). *(Trước P7-F5F, nhãn và ghi chú: **CHỖ LỆCH CHỜ OWNER** (P7-F5E G3, kết luận (b)): con số 600 s có ghi ở nhiều nơi (JSDoc `packages/sdk/src/approvals.ts:71` "short Permit2 expiration"; commit `b7915ce`, `449217b`; bản ghi WP-1 ở §11.26), nhưng không bản ghi nào nêu lý do để nó dài hơn deadline hay khác ADR này. Không sửa code. Rủi ro ở `THREAT-MODEL.md` TM-NEW-08; câu hỏi theo dõi ở dòng ARC-D04 (§11.1).)* |
| 2 | Khi phải đặt hay tăng cap: ưu tiên revoke về 0 + đọc lại, rồi mới đặt cap đã review; không top-up âm thầm (§8.4.2) | Khi allowance hiện tại thiếu, SDK gọi thẳng `approve(số chính xác)` (`packages/sdk/src/approvals.ts:107-114` lớp ERC-20, `:121-141` lớp Permit2), không có bước về 0 trước | CHẤP NHẬN CÓ LÝ DO. Lý do của Owner (16/12/2026, P7-F5F G1): agent viết lý do này ở P7-F5E, Owner xác nhận và nhận làm lý do của mình. ADR viết "ưu tiên", không bắt buộc; `approve` của ERC-20 và của Permit2 đều **ghi đè** giá trị, không cộng dồn, nên không có top-up âm thầm; rủi ro mà bước về 0 chặn (spender tiêu allowance cũ trong lúc đổi) cần một spender xấu, còn spender ở đây là Permit2 (lớp ERC-20) và UniversalRouter/PositionManager chính thức (lớp Permit2), chỉ kéo token của chính người gửi giao dịch (`lib/v4-periphery/src/base/BaseActionsRouter.sol:73`); token demo là solmate ERC20, không đòi về 0 trước. Với token thật không chuẩn phải xem lại (dòng ARC-D04, tầng CẦN CHO MAINNET). Token không chuẩn kiểu bắt phải đưa allowance về 0 trước mới cho đổi thì cách ghi đè thẳng này hỏng. Đó chính là lý do ARC-D04 nằm ở tầng CẦN CHO MAINNET. *(Trước P7-F5F, câu mở của ô: "Lý do do agent rút từ code (Owner chấp nhận ADR như đã dựng, chưa ghi lời riêng cho dòng này)".)* |
| 3 | Thu hồi: UI hiển thị cả hai allowance còn lại và cho thu hồi (§8.4.2) | SDK có `planPermit2Revoke` (`packages/sdk/src/approvals.ts:154`), nhưng không file nào dưới `apps/web/src` gọi nó và web không hiển thị allowance hiện có | ĐÃ GHI Ở CHỖ KHÁC: `THREAT-MODEL.md` TM-NEW-07 (người dùng phải thu hồi ngoài app; UI đóng băng theo quyết định Owner) |

### 8.5 ADR-0005 — Chain, Oracle Fixtures & Deployment Manifest

**Decision ID:** ADR-0005. **Status:** **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**: chấp nhận đúng như đã dựng; chỗ lệch, MockWETH và lý do mint công khai ở §8.5.4. *(Dòng Status trước 16/12/2026, giữ làm lịch sử: "**Status:** PROPOSED. **Owner Approval Required:** YES — nguồn/authority/config, deployment strategy, funding/gas cap và từng future action. P0-05 không cấp quyền chain execution.")*

**Context:** FR-001/012/018/021/022, ARC-D01/03/10 và SEC-O03/09. Environment/address/source confusion có thể làm một thiết kế đúng giao dịch vào stack khác. TH-019/020 không được giải quyết bằng hardcode MockUSDC=USD.

**Problem Statement:** tái lập local, chọn Sepolia stack có bằng chứng, giữ oracle failure explicit và deployment manifest kiểm được; không admin âm thầm đổi oracle/policy của pool đang tồn tại.

**Constraints:** Anvil 31337 trước, Ethereum Sepolia 11155111 sau; không mainnet/real funds, không public attack harness, không private keys trong backend/manifest; không deployment files/transactions trong P0-05.

**Options & tradeoffs:**

| Option | Ưu điểm | Nhược điểm / Complexity & Maintainability |
|---|---|---|
| A — deterministic local mock; Sepolia Chainlink adapter sau verification | Local không phụ thuộc RPC ngoài, điều khiển time/error cases; public reference bớt quyền mock updater của dự án | Feed stale/false/upstream proxy trust; ETH/USD vẫn chỉ fixture reference cho MockUSDC; cần kiểm official source/runtime/heartbeat |
| B — permissioned mock cả Sepolia | Giá/timestamp demo có thể chủ động, ít phụ thuộc heartbeat | Updater có thể tạo giá dương/fresh sai; phải công khai authority, không gọi protection/value proof; Owner phải chọn rõ |
| C — reuse địa chỉ từ tutorial/docs mà không verify | Ít việc ban đầu | Wrong chain/version/code/constructor links không được phát hiện; không đủ điều kiện triển khai |

**Recommended Option:** A; B là alternative khi feed không phù hợp, phải Owner disposition mới dùng. Nếu thiếu validated source/config thì Sepolia **BLOCKED**, không silent fallback A→B. C không khuyến nghị. Không sửa/đổi oracle sau deploy để “cứu” demo.

#### 8.5.1 Exact Technical Semantics — environments và oracle

**Local Anvil candidate:** Foundry/Anvil v1.4.3, explicit Cancun, chainId=31337, chỉ bind loopback; fresh deploymentId/session identity và deterministic timestamp/block/seed/ranges/balances. Không public fork cần cho core CI. Proposed startup arguments để kiểm ở task sau: `anvil --host 127.0.0.1 --chain-id 31337 --hardfork cancun`, **NOT RUN**, binary support phải kiểm qua --help/version và capability probe. Không disable code-size limit. Local fixture keys là disposable/test-only; không đưa private keys/seed phrase vào manifest hoặc yêu cầu người dùng cung cấp key.

Local deploy graph ADR-0001; tất cả constructor manager/Permit2/WETH/descriptor links phải chỉ cùng instance. P2/P3 baseline static unhooked key, P4 product dynamic hooked key tách ID. Mỗi reset Anvil tạo revision/session mới dù chainId/address có thể lặp; cache, allowance snapshots, NFT inventory, indexer cursor bị invalidated theo deployment identity.

**MockUSDC:** 6 decimals, standard ERC-20, không transfer tax/rebase/blacklist trong supported fixture; tên/symbol/banner ghi rõ MockUSDC/DEMO. Local harness cấp deterministic balances; Sepolia đề xuất fixed initial supply/allocation do Owner chọn trong manifest, không unrestricted mint route sau deploy. Đây là **PROPOSED asset policy**, chưa token implementation. Supply/allocations/code/license phải được review trước deploy. Mock token không được gọi USDC thật, không backing/peg/redemption. WETH boundary local theo D5-S08; Sepolia cần verified WETH9 18 decimals/deposit/withdraw/ERC-20, không suy source từ symbol.

**Local oracle mock:** setter chỉ authorized isolated test harness; lưu raw signed answer, decimals/orientation, updatedAt và source identity; time warp/stale/malformed/revert fixtures riêng. Setter authority/test reset là capability của harness, không production admin interface. Không dùng mock scenario để chứng minh resistance với privileged source compromise.

**Sepolia source proposal:** Chainlink ETH/USD proxy là candidate, immutable adapter giữ feed proxy address, expected chain/deployment provenance, decimals/orientation, maxAge và price-domain config; hook giữ immutable adapter/M/fee policy/full supported key. ChainId/address verification trước deploy/use; số M=500,maxAge=3600 của local vectors không tự là public config. Cần đọc expected decimals, heartbeat/deviation trigger, current aggregator/type/version, latest answer/u và observed stale periods để Owner chọn maxAge theo tolerated age; không assume heartbeat bảo đảm update. Application-enforced positive/max-age/domain checks độc lập source minAnswer/maxAnswer. Round/source data chỉ provenance, freshness không tạo correctness.

Adapter không có setOracle/setAdapter/setMaxAge/setM/upgrade/bypass role. Thay cấu hình cần adapter/hook và PoolKey mới, Owner review/migration plan; không rewrite source của pool cũ. Immutable proxy address vẫn tin Chainlink proxy/source operators có thể đổi aggregator: ghi quyền và observed aggregator trong manifest, monitor change và dừng new signing để review khi phát hiện; proxy codehash một mình không freeze underlying source. Direct LP exit vẫn qua standard runtime checks, không cần feed/preview/RPC API của dự án hoạt động; RPC/wallet/token/protocol failures riêng vẫn có thể cản giao dịch.

**Fail-closed boundary:** invalid/stale/reverting/malformed feed → swaps reject, guard preview unavailable, no fallback/default/last-good/pool-spot source. Nó không ngăn fresh false price, không chống được MockUSDC basis/mint economics, không bảo đảm swaps luôn khả dụng và không là assurance về ETH/USD→MockUSDC exchange value. Không buộc swap preview thành công trước decrease/collect/close. Gas grief từ read/source là residual risk phải test, không thêm emergency admin để bypass.

#### 8.5.2 Sepolia address candidates và bytecode verification

Chỉ **DOC_VERIFIED** ngày 13/11/2026 từ [official Uniswap deployments](https://developers.uniswap.org/docs/protocols/v4/deployments), [Router pinned Sepolia parameters](https://github.com/Uniswap/universal-router/blob/802fe4c18f47300e0f183e2a42e9146ec2ea9fc3/script/deployParameters/DeploySepolia.s.sol) và [Chainlink API example](https://docs.chain.link/data-feeds/api-reference). Bảng là research candidates trong Master, **không deployment manifest đã tạo/approved**; P0-05 không gọi chain RPC hoặc xác minh runtime.

| Component / Sepolia chainId=11155111 | Documented candidate address | Cần chứng minh trước sử dụng |
|---|---|---|
| PoolManager | 0xE03A1074c86CFeDd5C142C4F04F1a1536e203543 | Code/source/storage ABI, protocol-fee owner/controller/state |
| Universal Router **2.1.2** | 0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3 | Exact source/build/size và manager/Permit2/PosM/WETH links; không dùng địa chỉ Router unversioned hoặc 2.1.1 thay thế |
| PositionManager | 0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4 | Deployed revision/ABI có đúng D5-S02 không; manager/Permit2/WETH/descriptor/notification links |
| V4Quoter | 0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244 | Revision/manager/ABI/quote behavior; docs address không chứng minh fill-check semantics |
| StateView | 0xe1dd9c3fa50edb962e442f60dfbc432e24537e4c | Source/layout/manager/getSlot0 parity |
| Permit2 | 0x000000000022D473030F116dDEE9F6B43aC78BA3 | Runtime/source version và allowance semantics trên chain này |
| WETH9 | 0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14 | Verified deployed source, 18 decimals và actual WETH9 behavior; không phải local Solmate bytecode |
| Chainlink ETH/USD proxy | 0x694AA1769357215DE4FAC081bf1f309aDC325306 | Feed/source/aggregator identity, decimals, heartbeat/age/type/version, read access; không chứng minh MockUSDC=1 USD |

Trước P7: eth_chainId từ RPC và wallet phải đúng; getCode nonempty tại cùng canonical block/hash, compare runtime keccak256 với artifact/source/build đã review (đã xử lý immutable/link references đúng). Lưu ABI digest, init/creation/runtime hashes riêng; compiler/profile/metadata khác cho bytecode khác, không strip bytes để “match” tùy ý. Với reused contracts, explorer verified source/constructor args + official release mapping + independent trusted RPC observation khi có thể; unknown mapping → UNVERIFIED/BLOCKED, không ghép ABI source mới vào runtime cũ. Code presence/getter links một mình không chứng minh semantic equivalence hoặc RPC honesty.

Reused official contracts có thể build bằng revision/profile khác graph local. Phải chọn/review exact runtime graph cho Sepolia rồi chạy regression/simulation tương ứng; nếu mismatch chưa giải được, chuẩn bị matching official self-deployment thay vì custom router. Read-only preflight không loại init front-run hoặc price move sau review; initialize/seed steps cần kiểm existing slot0/key và runtime LP principal bounds. Wrong existing pool state → STOP; không overwrite initialized pool. Atomic bootstrap là future option cần review, không giả deployer sở hữu độc quyền pool.

#### 8.5.3 Manifest model — conceptual fields, chưa tạo file thực tế

Các field bắt buộc dưới đây là schema requirements cho task triển khai được giao sau. Unknown required field phải ghi UNVERIFIED/missing và block signing, không dùng zero-address/hash hoặc dummy tx làm evidence.

| Field group | Required fields / types | Validation criteria |
|---|---|---|
| Identity | schemaVersion, deploymentId, environment, chainId, network genesis/session fingerprint, revision, generatedAt UTC, approvedSpecVersion, Owner disposition reference | ChainId 31337/11155111 đúng mode; local session reset không reuse cache/cursor; provenance thật |
| Source/toolchain | repo URLs, exact commit/gitlinks, lockfile/integrity digests, licenses, compiler full version/binary digest, Foundry release/commit/binary digest, EVM, per-artifact optimizer/viaIR/metadata/remappings | Không floating tag/main/latest; recursive closure và compiler input/output tái lập; known-issue review recorded |
| Artifact/contract | role, address, sourceRef/path, ABI digest, creation/init-code keccak256, expected/observed runtime keccak256, immutable/library link values, constructor args, bytecode length | Hash algorithm ghi rõ (source SHA-256 khác runtime keccak256); ABI/getters/code/links cùng manager/Permit2/WETH graph, size limits enforced |
| Administrative trust | PoolManager owner/protocol controller/config; feed proxy+aggregator/type/version/authority; mock supply/updater policy; immutable hook/adapter config | Không hidden replace-oracle/admin bypass; upstream mutable powers công khai; ownership/config source có block context |
| Tokens | WETH/MockUSDC addresses, expected/observed decimals, code/source, mock label, supply/allocation/mint authority | 18/6 đúng, pair sorted, standard behavior đã test, không USDC/USD-backing claim |
| Pools | baseline/product roles, full five-field PoolKey, PoolId, manager, chainId, spacing/fee/hook, init S/tick, initialized block/hash, seed position IDs/ranges/L/bounds | Recompute exact ABI hash; no key collision/confusion; read-back initialized state, salt/owner NFT association |
| Oracle/policy | adapter/source/quote orientation, expected decimals, maxAge, M, P_MAX/S cap, tiers/raw units/flags, fixture assumptions, heartbeat provenance, observation round/answer/u/block | Constructor config digest=reviewed config; validity/domain math ADR-0002; no silent fallback/defaults |
| CREATE2 | actual deployer address+codehash/source, salt bytes32, creationCodeHash, encoded constructor args, initCodeHash, expected/observed hook address, permission mask | Expected address=last20(keccak256(0xff ‖ deployer ‖ salt ‖ initCodeHash)); exact low bits 0x0080 for A, 0x00c0 only if B approved |
| Actions/limits | exact deployment/init/approval/seed/swap/LP transactions or call plan, from/to/value/calldata digest, nonce policy, per-tx+aggregate gas/funding cap, deadlines/financial bounds | Owner-approved chain/action list trước sign/broadcast; no blanket unlimited funding/approval |
| Observations/evidence | tx hash, canonical block number/hash/tx index, receipt status/gas, verified-source URLs, read-call context/return/error, actual token/NFT changes, simulation/receipt distinction | Pending/simulation/revert tx/local fixture labels đúng; noncanonical receipt phải retract; no fabricated fields |
| RPC/operations | public endpoint identity without secrets, observed chain/head/hash/time, retry/timeout state, confirmation policy, independent-source provenance if used | Mixed chain/block/code → unavailable/STOP; no secret URL tokens in logs, no auto-resend/broadcast fallback |

**Hook CREATE2:** initCodeHash bao gồm creation bytecode+abi.encode(constructor args), actual deployment mechanism/deployer phải khớp phép tính; đổi compiler/config/args làm salt/address cũ mất hiệu lực. Không dùng factory/deployer giả định mà chưa getCode/source-check. Kiểm permission mask toàn bộ 14 low bits, constructor calls Hooks.validateHookPermissions với permissions dự định, onlyManager và actual callback trace; không chỉ nhìn suffix “có bit before”. App A zero-delta, không other flags; expected PoolKey derive sau biết hook address. HookMiner trong test tree là helper candidate phải security review, không bằng chứng deployment đã diễn ra.

**RPC failure handling:** read timeout/rate-limit/revert → bounded retries có trạng thái stale/unavailable, block new signing phụ thuộc dữ liệu đó, giữ job đã broadcast trên chain gốc. Sources khác chain/hash/config → STOP/reconcile, không lấy response thuận lợi. Không biết tx mined → tra nonce/hash lineage/receipt, không tự broadcast lại hoặc đổi RPC chain. Một dishonest but internally consistent RPC vẫn residual trust; independent source chỉ hữu ích nếu thật sự độc lập.

**Deployment evidence / negative proof:** local đã được giao sau này phải có actual failed-transaction trace/receipt hoặc labelled Foundry revert, state rollback và positive controls. Sepolia guard rejection ưu tiên contextual eth_call/full Router simulation với from/to/data/value/blockHash và actual revert bytes + local runtime proof; **không yêu cầu broadcast giao dịch thất bại chỉ để có hash**. Public positive swap/LP evidence cần actual canonical receipts/token effects sau action approval. Đây là đề xuất alignment P0-D06/DEC-09: Owner vẫn cần sửa/accept exception cho §1 P7 wording “rejected tx thật”, không gắn eth_call nhãn confirmed transaction. *(v2.48: đã chốt — `eth_call` tại một block là bằng chứng chính; §1 Phase 7, FR-022, Owner queue mục 6.)*

**Security Implications:** immutable configuration tránh project admin âm thầm thay oracle, nhưng giữ upstream proxy/protocol powers và source/RPC/FE trust; failure đúng vẫn có thể làm swaps outage. **Required Tests:** P05-T01/02/04/13/14/15/18, DEP-001..004, ADV-004/007/011/023/027/035/036; local release rehearsal trước deployment.

**Dependencies:** ADR-0001..0004, Owner source/M/maxAge/supply/profile choices, validated RPC/feed/runtime graph, G0A/G0B và P7 exact-action authorization. **Residual Risks:** stale/incorrect feed, mock basis, runtime drift, initialize race, counterparty/upstream authority, RPC deception, Sepolia outage/gas. Chưa có deployed LiqSentry addresses, manifest file, ABI artifacts, salt hoặc on-chain proof.

#### 8.5.4 Thực tế đã dựng (P7-F5E, 16/12/2026)

Owner chấp nhận ADR-0005 **đúng như đã dựng** (ACCEPTED AS BUILT, Owner 16/12/2026). Văn bản ADR phía trên giữ nguyên, kể cả bảng ứng viên §8.5.2 còn ghi WETH9. Cái đang chạy: Owner tự ký deploy ba đợt A/B/C ngày 03/12/2026 (11/11 giao dịch thành công, `docs/evidence/p7/sepolia-deploy-2026-12-03.txt:76`) từ source đóng băng ở `216b3ff`. Cách xử lý: xem chú giải ở §8.1.1.

**Hợp đồng do dự án deploy trên Sepolia** (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt:14-17`):

| Hợp đồng | Địa chỉ | Ghi chú |
|---|---|---|
| MockWETH | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` | solmate `MockERC20`, 18 decimals; xem đoạn MockWETH bên dưới |
| MockUSDC | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` | `test/integration/v4/helpers/MockUSDC.sol`, 6 decimals |
| ChainlinkOracleAdapter | `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` | đọc Chainlink ETH/USD |
| LiqSentryHook | `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` | chỉ `beforeSwap` (0x0080) |

**MockWETH.** Token "WETH" của pool demo không phải WETH9 mà là `MockERC20` của thư viện solmate, tên "MockWETH DEMO", ký hiệu `mWETH`, 18 decimals (`script/sepolia/DeploySepolia.s.sol:556`; `docs/deploy/deploy-plan-sepolia.md:30`), địa chỉ `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8`. **Đây không phải mã của dự án**: mã nằm trong solmate được ghim qua submodule (`lib/v4-periphery/lib/v4-core/lib/solmate/src/test/utils/mocks/MockERC20.sol`, remapping `remappings.txt:4`). Nó không có `deposit`/`withdraw` và không được bảo chứng bằng ETH; `mint` và `burn` đều công khai, không kiểm quyền (`MockERC20.sol:13-19`). Lý do dùng nó thay WETH9, theo kế hoạch deploy: "WETH giả dùng `MockERC20` có sẵn trong thư viện solmate đã được ghim (không viết token mới) vì `WETH` của solmate trong fixture cần ETH thật để `deposit`." (`docs/deploy/deploy-plan-sepolia.md:36`), cùng với "Thanh khoản lớn (token giả miễn phí) để kéo giá tốn kém" (`docs/deploy/deploy-plan-sepolia.md:23`). Hook nhận MockWETH làm tham số `weth` (`docs/deploy/deploy-plan-sepolia.md:33`), nên phép so với giá Chainlink ETH/USD dựa trên quy ước 1 mWETH = 1 ETH, cùng loại với quy ước 1 MockUSDC = 1 USD (`THREAT-MODEL.md` AS-1, TH-020).

| # | ADR nói | Thực tế (file:dòng hoặc commit) | Xử lý |
|---|---|---|---|
| 1 | Anvil local: Foundry v1.4.3, cờ `--hardfork cancun` rõ ràng, chainId 31337, chỉ loopback (§8.5.1) | `script/local/p4_run.sh:54` `anvil --host "$HOST" --port "$PORT" --chain-id 31337 --silent`: loopback và 31337 đúng; không runner nào dưới `script/local/` truyền `--hardfork`; Foundry 1.7.1 (`script/ci/bootstrap.sh:11`). Chỉ ảnh hưởng chạy local | VĂN BẢN CŨ |
| 2 | MockUSDC trên Sepolia: tổng cung cố định do Owner chọn, **không** còn đường mint tự do sau deploy (asset policy PROPOSED, §8.5.1) | `test/integration/v4/helpers/MockUSDC.sol:8-10`: `mint` công khai, không kiểm quyền; MockWETH cũng vậy (`MockERC20.sol:13-15`; `docs/deploy/deploy-plan-sepolia.md:30` "`mint` công khai, không chủ sở hữu") | CHẤP NHẬN CÓ LÝ DO: lý do Owner, nguyên văn ở đoạn "Mint công khai" ngay dưới bảng; rủi ro ở `THREAT-MODEL.md` TM-NEW-11 |
| 3 | WETH Sepolia: WETH9 đã verify `0xfFf9…6B14`, không dùng bytecode Solmate local (§8.5.1, §8.5.2) | Deploy MockWETH (solmate `MockERC20`); WETH9 không được dùng (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt:14`) | CHẤP NHẬN CÓ LÝ DO: lý do ở `docs/deploy/deploy-plan-sepolia.md:36`, chép trong đoạn MockWETH ở trên |
| 4 | Ghi aggregator quan sát được vào manifest và **theo dõi** việc đổi aggregator; dừng ký mới khi đổi (§8.5.1) | Aggregator ghi một lần (`docs/deploy/sepolia-sources.md:17`, khớp `proxy.aggregator()` on-chain lúc kiểm); không có theo dõi đổi aggregator trong `services/` hay `docs/deploy/` | ĐÃ GHI Ở CHỖ KHÁC: niềm tin vào chủ proxy ở `docs/deploy/oracle-adapter.md:41` và `THREAT-MODEL.md` B06 (LIM-04); `THREAT-MODEL.md` §9 dòng "Monitoring and alerting" ghi việc theo dõi là chưa thiết kế. Hai nơi này không gọi đích danh việc đổi aggregator |
| 5 | Trước P7: so keccak256 runtime của hợp đồng dùng lại với artifact đã review (§8.5.2) | "bytecode/source verify chưa so với repo Uniswap" (`docs/deploy/sepolia-sources.md:80-81`); hook và adapter thì đã verify (`THREAT-MODEL.md` AS-5); chỗ thiếu chỉ ở hợp đồng Uniswap dùng lại | ĐÃ GHI Ở CHỖ KHÁC: `THREAT-MODEL.md` AS-3 |
| 6 | Manifest có đủ trường identity, toolchain, artifact, admin trust, tokens, pools, oracle, CREATE2, actions, observations, RPC (§8.5.3) | `manifest-A/B/C.json` nằm **ngoài repo** (`~/liqsentry-clean-checks/p7/p7-4/deploy/`), chưa mở để đối chiếu từng trường | **KHÔNG KIỂM ĐƯỢC** (giữ nguyên, P7-F5E G4.4): file nằm ngoài repo |

**Mint công khai — lý do Owner (nguyên văn, 16/12/2026, P7-F5E):** "MockUSDC và MockWETH để mint công khai là cố ý: đây là token demo trên testnet, ai vào thử dự án cũng phải lấy được token. Hệ quả phải nói thẳng: bất kỳ ai cũng mint được và đẩy giá pool đi, nên giá pool demo không phải giá thị trường. Chính điều đó làm nên bằng chứng tốt nhất của dự án — hôm 12/12/2026 pool trôi tới 333 bps một cách tự nhiên và TradeGuard chặn một giao dịch thật (docs/images/04-swap-blocked-expert.png). Sửa chuyện này phải deploy lại token, tạo pool mới, và vô hiệu toàn bộ địa chỉ đã verify, freeze-manifest cùng mọi bằng chứng deploy. Không làm."

*Ghi chú đối chiếu của agent (P7-F5E):* bằng chứng trong repo cho "TradeGuard chặn một giao dịch thật" là lỗi `WorseningSwapBlocked` của hook trên trạng thái Sepolia thật ở block 12 322 853, kèm hai tham số giá (README, mục "The 333 bps deviation, recomputed from the revert arguments"; `docs/deploy/CHECKLIST-P7-4.md:540`, ghi cả việc pool tự lệch 333 bps mà không cần kéo giá). Repo không có hash hay receipt của một giao dịch bị revert đã mined.

**Phát hiện mới ở P7-F5E (ngoài các dòng LỆCH; Owner CHẤP NHẬN 16/12/2026, P7-F5F G1):** `MockERC20` của solmate còn có `burn(address from, uint256 value)` công khai, không kiểm quyền, không cần allowance (`MockERC20.sol:17-19`). Ai cũng đốt được mWETH của bất kỳ địa chỉ nào, kể cả số mWETH PoolManager đang giữ cho pool; khi đó swap trả ra mWETH và rút LP phần mWETH sẽ revert cho tới khi có người mint bù cho PoolManager (mint công khai nên bù được, không tốn token). MockUSDC không có `burn`. Rủi ro ghi ở `THREAT-MODEL.md` TM-NEW-12. Owner CHẤP NHẬN (16/12/2026, P7-F5F G1). Lý do của Owner, nguyên văn: "Chấp nhận. Token demo không có giá trị, và mint công khai nên ai cũng mint bù cho PoolManager được, miễn phí. Gốc rễ đáng ghi hơn bản thân rủi ro: MockERC20 của solmate nằm trong thư mục test của thư viện, nó là mock dùng cho test, mà mock viết cho test thì không có kiểm soát truy cập vì test không cần. Dự án đem một mock test deploy lên testnet công khai. Sửa tận gốc phải deploy lại token và pool, vô hiệu mọi địa chỉ đã verify và toàn bộ freeze-manifest. Không làm." Cách bù số dư cho PoolManager khi pool demo trục trặc: `docs/RUNNING.md`, mục "Sepolia demo: restoring the PoolManager's token balance" (không đưa vào README). *(Trước P7-F5F: "Mục này **không** ghi việc đó là đã chấp nhận: chấp nhận hay xử lý là quyết định của Owner.")*

### 8.6 Required implementation experiments/tests — NOT RUN

P05-T là **test family / evidence contract**, không test files đã tồn tại. IDs SW/LP/OR/GD/FE/IDX/UI/LAB/DEP/ENG ở §1/§2 và ADV ở §7 giữ nguyên. Tất cả P05-T là TO_BUILD_IN_Pn, actual application result=NOT RUN; MATH_CHECKED của vector không thay Foundry differential/fuzz. Mỗi future result phải có E0 (§7.9), exact graph/build/fixture và test revision, expected/actual, exit code và raw traces; missing evidence không PASS.

| Test family ID | Required assertions / negative control | Phase / blocking evidence |
|---|---|---|
| P05-T01 | Recursive source/lock/remapping/compiler-input review; clean reproducible build, correct per-artifact profiles, bytecode size≤EIP-170 và init-code limits; no unlimited local size workaround | Authorized compatibility experiment trước P2 feature integration; NOT RUN |
| P05-T02 | Deploy full official graph local, constructor/getter links, WETH9 compatibility, actual CREATE2 deployer/initcode/mask/selector/zero delta; wrong bits/args control | P2/P4; release rehearsal P7; NOT RUN |
| P05-T03 | Independent Fraction/bigint reference cho both-order S→P18/O18, sqrt initializer bias, min/max/zero/overflow/cast, P_MAX và amount caps; threshold ±1 normalized unit | P2 math, P4 hook, P5 parser parity; NOT RUN |
| P05-T04 | Feed positive/zero/negative, age equality/+1, timestamp zero/future, decimals/source/orientation mismatch, malformed/revert, false-but-fresh source limitation | P4; adapter source checks P7; NOT RUN |
| P05-T05 | 2 orders×2 directions×2 swap modes, within/outside/equality, supported key/caller, nested/composed swaps, overshoot/endpoint liveness; optional B context/sample/cleanup/gas | P4; ADV-037 conditional B only; NOT RUN |
| P05-T06 | Actual LP override raw/flag every allowed path, missing-flag mutant, fractional/equal boundaries, protocol component and per-step integer fee/growth reconciliation | P4; regression P7; NOT RUN |
| P05-T07 | Reproducible A/B/C fee sensitivity, recovery/front-victim-back/LP-withdrawal paths, all fees/funding/gas/inventory/protocol split; negative PnL controls | P4/P6 local; no required profitable attack or convergence assertion; NOT RUN |
| P05-T08 | Two-layer cap/spender/token/expiry/casts/revoke/reactivation/race, each receipt/read-back, absence of typed permit/executeSigned, no silent unlimited/top-up | P2/P3/P5; NOT RUN |
| P05-T09 | Reachable partial exact-input with SETTLE_ALL control vs explicit SETTLE credit/CurrencyNotSettled; full input success, actual recipient/minOut | P2, hooked P4 regression; proof before fixed-input feature accepted; NOT RUN |
| P05-T10 | Full exact-output, maxIn violation, thin/empty L/endpoint shortfall, Quoter estimate vs V4ExactOutputUnfilled, pay actual debt/zero residual | P2/P4/P5; NOT RUN |
| P05-T11 | Exact tuple/selectors/action bytes/limits/deadline equality/+1, no-deadline overload/allow-revert/payer/recipient mutations, reachable outer-success/no-effect control | P2/P4/P5; NOT RUN |
| P05-T12 | Original-chain lifecycle, signed-intent binding, replacement/cancel/drop/timeout/reorg, receipt scope/error wrappers/unknown, verified actual effects | P5/P6; NOT RUN |
| P05-T13 | Explicit LP L/principal bounds/ticks/negative alignment/NFT salts/auth/operator beneficiary, net-credit increase, collect/empty/burn, direct exits with 0 oracle calls during failure/domain outage | P3, hooked P4 and FE P5 regression; NOT RUN |
| P05-T14 | Manifest schema/config/code/ABI/source/link/chain/session mismatch, init-race controls, RPC faults, artifact/source verification, contextual eth_call vs receipt labels | P2/P4/P5; exact authorized deployment evidence P7; NOT RUN |
| P05-T15 | FE integer parity/requote/races, chain/account/session invalidation, no false preview/success; Lab no-sign and local-only endpoint validation; preserve FE visual/accessibility AC | P5/P6; NOT RUN |
| P05-T16 | Canonical event/attribution/DB/cursor/reorg/reset/replay/query/metrics contracts từ §6.9/§7, không coi ADR là schema hoàn chỉnh | P0-07/P0-08 design còn pending, implementation P6; NOT RUN |
| P05-T17 | Independent pure AMM lab formula/fee/rounding/zero/extremes/fuzz; code lab không route/quote/deploy production | P1, theo LAB-MATH-001..004; NOT RUN |
| P05-T18 | Static/call-graph/admin/source/license/known-issue review, reproduction và independent review của exact release; no custody/backend signing/bypass; mọi High/Critical có disposition trước deployment | P2..P7 theo component; not an external audit; NOT RUN |

### 8.7 Security Traceability — coverage không phải mitigation proof

**Disposition chung mọi hàng:** DESIGN_COVERAGE_ONLY / IMPLEMENTATION_PROOF_REQUIRED. “Addressed by ADR” chỉ nghĩa có policy/requirement cụ thể để triển khai và test; **0/48 threats closed**, 0 ADV executable PASS trong P0-05. UPSTREAM_TRUST = dựa trên upstream source/runtime đã review, LiqSentry vẫn phải prove integration; không có quyền sửa official protocol để tự đóng threat. Deferred FE/data/UI requirements không bị miễn chỉ vì không thuộc code ADR.

#### 8.7.1 Toàn bộ 48 threats → ADR → adversarial proof

| Threat ID | ADR coverage | Existing scenarios | Responsibility / outstanding proof |
|---|---|---|---|
| TH-001 | ADR-0004/0005 | ADV-009/035 | App approval/builder/manifest; P05-T08/14/15; compromised FE residual. **P6 FB-2 (26/11/2026):** `verifyDeployment` ràng Permit2 CHỈ qua `PositionManager.permit2()` (test Anvil p6-97: bản sao Permit2 cùng bytecode ở địa chỉ khác bị từ chối); Permit2 của UniversalRouter là `internal immutable`, không có getter → KHÔNG ràng buộc được bằng đọc on-chain, vẫn là residual (review A2 D2/A-06). Quoter được kiểm mặc định (code + `poolManager()`, p6-95); contract giả trả đúng `poolManager()` vẫn qua |
| TH-002 | ADR-0004 | ADV-010 | App cap/revoke/race; P05-T08; spend đã có quyền không hồi tố |
| TH-003 | ADR-0001/0004 | ADV-009 | UPSTREAM_TRUST Permit2 check + app casts/expiry; P05-T08 |
| TH-004 | ADR-0004/0005 | ADV-010/035 | V1 excluded signature paths, prove absence P05-T08/15; future replay extension chưa covered |
| TH-005 | ADR-0001/0004/0005 | ADV-008/011 | Token/upstream transfer trust + allowlist/actual deltas; P05-T02/13/18 |
| TH-006 | ADR-0004 | ADV-015/020 | App payer/recipient/operator mapping; P05-T11/13. **P6 FB-2:** hook của pool là recipient bị cấm cho swap/mint/decrease/collect/burn, kể cả khi đã xác nhận (A2-05, p6-94) |
| TH-007 | ADR-0004 | ADV-012/021/032 | UPSTREAM_TRUST runtime limits + app overload/bounds/races; P05-T11/13/15 |
| TH-008 | ADR-0004 | ADV-013 | Fixed-input SOURCE_INFERRED; required P05-T09, chưa runtime proof |
| TH-009 | ADR-0001/0004 | ADV-014 | UPSTREAM_TRUST Router full-fill; app graph/actual target P05-T10 |
| TH-010 | ADR-0004 | ADV-015/034 | UPSTREAM_TRUST command semantics + builder/effect verification P05-T11/12 |
| TH-011 | ADR-0002/0004 | ADV-016/030 | App integer parser/domain/casts/JSON; P05-T03/15/16 |
| TH-012 | ADR-0002/0005 | ADV-005/008 | Custom manager-only/key/call graph; noSelfCall upstream assumption, P05-T05/18 |
| TH-013 | ADR-0001/0002/0005 | ADV-007 | UPSTREAM_TRUST bits/selector + custom deployment; P05-T02/14 |
| TH-014 | ADR-0002/0005 | ADV-006 | Full supported key/manager; no initialize/LP guarantee, P05-T05/14 |
| TH-015 | ADR-0001/0002 | ADV-008/037 | UPSTREAM_TRUST unlock model; custom stateless/nested safety P05-T05/18; B conditional |
| TH-016 | ADR-0002/0003 | ADV-016/018 | Custom math/direction/quantization; P05-T03/05/06. **P6 FB-2:** 240 vector độc lập (BigInt hữu tỉ chính xác, ngoài mã hook) so với `beforeSwap` thật và bản sao ghost model (A-01, p6-96); không sửa hook |
| TH-017 | ADR-0002/0005 | ADV-002/003 | Custom adapter validity/order/error handling; P05-T04 |
| TH-018 | ADR-0002/0005 | ADV-001/003/023 | Intentional fail-closed outage; P05-T04/13/15; liveness risk còn |
| TH-019 | ADR-0002/0005 | ADV-004/035 | Source/updater/proxy TRUST, P05-T04/14/18 limitation witness; không thể prove giá luôn đúng |
| TH-020 | ADR-0002/0003/0005 | ADV-004/029 | Mock basis limitation/labels P05-T04/15/16; no backing proof possible |
| TH-021 | ADR-0002 | ADV-017/037 | A residual overshoot, MATH_CHECKED không EVM; P05-T05; B cần quyết định/spike |
| TH-022 | ADR-0002/0003/0004 | ADV-019 | Adverse liquidity/MEV trong tolerance, P05-T07; không mitigation toàn MEV |
| TH-023 | ADR-0002/0003 | ADV-018 | UPSTREAM_TRUST fee flags + custom tiers; P05-T03/06 |
| TH-024 | ADR-0003 | ADV-019 | Economic manipulation/recovery residual; P05-T07, no convergence guarantee |
| TH-025 | ADR-0002/0005 | ADV-016/017 | Bounded-domain swap DoS; reachability/liveness P05-T03/05, Owner risk choice |
| TH-026 | ADR-0004 | ADV-020 | UPSTREAM_TRUST PosM auth + beneficiary/UI P05-T13/15 |
| TH-027 | ADR-0002/0004 | ADV-021 | App tick/order/alignment/principal quote; P05-T03/13 |
| TH-028 | ADR-0001/0004 | ADV-021 | UPSTREAM_TRUST principal bounds/nondeprecated actions + encoding P05-T13 |
| TH-029 | ADR-0003/0004 | ADV-022/029 | Fee growth/salt/history derived accounting P05-T06/13/16 |
| TH-030 | ADR-0004 | ADV-022/011 | UPSTREAM_TRUST debt/credit handling + LP plan P05-T13, empty collect limitation |
| TH-031 | ADR-0002/0004/0005 | ADV-023 | Custom hook + FE exit independence P05-T04/13/15, 0 oracle calls |
| TH-032 | ADR-0005; §6.9/§9 | ADV-024 | App data contract deferred P0-07/P6, P05-T16; ADR không implement dedup |
| TH-033 | ADR-0004/0005; §6.9/§9 | ADV-028 | UPSTREAM event roles + app attribution P05-T12/16; unknown hợp lệ |
| TH-034 | ADR-0005; §6.9/§9 | ADV-025 | Canonical source trust + app rollback/session-reset P05-T16; C/W OPEN |
| TH-035 | ADR-0005; §6.9/§9 | ADV-026 | App atomic DB/order/cursor P05-T16; chỉ code/fault injection mới kiểm được |
| TH-036 | ADR-0004/0005 | ADV-027/034 | RPC residual + context/unavailable P05-T12/14/16; no trustless completeness |
| TH-037 | ADR-0005; §6.9/§9 | ADV-029 | App snapshot/cursor/lag P05-T16; schema deferred P0-07 |
| TH-038 | ADR-0004/0005; §9 | ADV-030 | App parser/metadata/query/SQL P05-T15/16/18; code-only proof |
| TH-039 | ADR-0003/0004/0005 | ADV-029/034 | Derived metrics/evidence honesty P05-T06/12/15/16; no USD/reject-rate invention |
| TH-040 | ADR-0004/0005 | ADV-031 | Wallet boundary + app session/job P05-T12/15; prompt cancel limitation |
| TH-041 | ADR-0001/0002/0005 | ADV-006/035 | UPSTREAM permissionless init + manifest/seed/runtime bounds P05-T02/13/14 |
| TH-042 | ADR-0004 | ADV-032 | App async quote/approval race P05-T08/15. **P6 FB-2:** `prepareExact*Swap`/`buildExact*Single` đọc tham số một lần và dựng plan từ quote đã kiểm (A2-01 Medium có điều kiện, A2-02; p6-93) |
| TH-043 | ADR-0004/0005 | ADV-033 | Chain observation trust + app nonce/hash/canonicality P05-T12 |
| TH-044 | ADR-0004 | ADV-034/015 | UPSTREAM wrappers + app decode/receipt truth P05-T11/12 |
| TH-045 | ADR-0001/0004/0005 | ADV-035 | App release/build trust P05-T14/15/18; arbitrary compromised origin residual |
| TH-046 | ADR-0005 | ADV-036 | App isolated Lab/no-sign/evidence labels P05-T15; P6 code proof |
| TH-047 | ADR-0001/0005 | ADV-007/035 | UPSTREAM_TRUST exact graph/security + app artifact/runtime verification P05-T01/02/14/18 |
| TH-048 | ADR-0001/0003/0005 | ADV-018/019 | UPSTREAM protocol fee authority residual; app total/LP display and bounds P05-T06/07/15 |

#### 8.7.2 Toàn bộ 37 adversarial scenarios — giữ expected outcomes ở §7.9

Không sao chép setup/expected của §7.9, không đổi limitation witness thành test “attack phải thất bại”. Mọi hàng baseline NOT RUN; conditional ADV-037 không bị coi là mandatory production feature khi A được chọn.

| Scenario ID | ADR linkage | Test families / implementation phase |
|---|---|---|
| ADV-001 | ADR-0002/0005 | P05-T04, P4 |
| ADV-002 | ADR-0002/0005 | P05-T04, P4 |
| ADV-003 | ADR-0002/0005 | P05-T04/15, P4/P5 |
| ADV-004 | ADR-0002/0003/0005 | P05-T04/07/15/16, P4/P5/P6 |
| ADV-005 | ADR-0002 | P05-T05/18, P4 |
| ADV-006 | ADR-0002/0005 | P05-T05/14, P2/P4 |
| ADV-007 | ADR-0001/0002/0005 | P05-T01/02/14, P4/P7 |
| ADV-008 | ADR-0001/0002/0004 | P05-T05/13/18, P4 |
| ADV-009 | ADR-0004 | P05-T08/15, P2/P3/P5 |
| ADV-010 | ADR-0004 | P05-T08/15, P2/P3/P5 |
| ADV-011 | ADR-0001/0004/0005 | P05-T02/13/14/18, P2/P4/P7 |
| ADV-012 | ADR-0004 | P05-T11/15, P2/P4/P5 |
| ADV-013 | ADR-0004 | P05-T09, P2/P4 |
| ADV-014 | ADR-0001/0004 | P05-T10, P2/P4/P5 |
| ADV-015 | ADR-0004 | P05-T11/12/15, P2/P5 |
| ADV-016 | ADR-0002/0004 | P05-T03/05/15, P2/P3/P4/P5 |
| ADV-017 | ADR-0002 | P05-T03/05, P4 |
| ADV-018 | ADR-0002/0003 | P05-T03/06, P4 |
| ADV-019 | ADR-0002/0003/0004 | P05-T07, P4/P6 |
| ADV-020 | ADR-0004 | P05-T13/15, P3/P4/P5 |
| ADV-021 | ADR-0002/0004 | P05-T03/11/13, P3/P4/P5 |
| ADV-022 | ADR-0003/0004 | P05-T06/13, P3/P4 |
| ADV-023 | ADR-0002/0004/0005 | P05-T04/13/15, P4/P5 |
| ADV-024 | ADR-0005; §9 handoff | P05-T16, P6 |
| ADV-025 | ADR-0005; §9 handoff | P05-T14/16, P6 |
| ADV-026 | ADR-0005; §9 handoff | P05-T16, P6 |
| ADV-027 | ADR-0004/0005 | P05-T12/14/16, P5/P6 |
| ADV-028 | ADR-0004/0005 | P05-T12/13/16, P6 |
| ADV-029 | ADR-0003/0004/0005 | P05-T06/13/16, P6 |
| ADV-030 | ADR-0002/0004/0005 | P05-T03/15/16, P5/P6 |
| ADV-031 | ADR-0004/0005 | P05-T12/15, P5 |
| ADV-032 | ADR-0004 | P05-T08/15, P5 |
| ADV-033 | ADR-0004/0005 | P05-T12, P5 |
| ADV-034 | ADR-0004 | P05-T11/12/15/16, P4/P5/P6 |
| ADV-035 | ADR-0001/0004/0005 | P05-T01/02/08/14/15/18, P2/P4/P5/P7 |
| ADV-036 | ADR-0005 | P05-T14/15, P6 |
| ADV-037 | ADR-0002; B conditional | P05-T05 authorized B spike only; NOT RUN / NOT AUTHORIZED by P0-05 |

#### 8.7.3 Toàn bộ 22 FR và existing FE acceptance criteria

| FR ID | ADR / component coverage | Required test / phase | Existing FE criteria preserved |
|---|---|---|---|
| FR-001 | ADR-0004/0005, C08/session | P05-T12/14/15, P5 | FE-AC-02/15 |
| FR-002 | ADR-0002/0004, C08/09/10 | P05-T03/15, P2/P5 | FE-AC-03 |
| FR-003 | ADR-0001/0004, C11/12 | P05-T09/10/14/15, P2/P4/P5 | FE-AC-07 |
| FR-004 | ADR-0004, C01/02/04 | P05-T09/11/15, P2/P4/P5 | FE-AC-04 |
| FR-005 | ADR-0004, C01/02/04/11 | P05-T10/11/15, P2/P4/P5 | FE-AC-05 |
| FR-006 | ADR-0004, C04/09/10 | P05-T08/15, P2/P3/P5 | FE-AC-06 |
| FR-007 | ADR-0004, C02/03 | P05-T03/11/13/15, P2/P3/P5 | FE-AC-04/05/10; defaults vẫn OPEN |
| FR-008 | ADR-0004, tx jobs | P05-T12/15, P5 | FE-AC-08/09/15 |
| FR-009 | ADR-0001/0004, C03/08 | P05-T02/13/15, P3/P5 | FE-AC-10 |
| FR-010 | ADR-0004, C03 | P05-T13/15, P3/P4/P5 | FE-AC-10 |
| FR-011 | ADR-0003/0004, C03/12 | P05-T06/13/16, P3/P4/P5/P6 | FE-AC-10 |
| FR-012 | ADR-0002/0005, C05/06/08 | P05-T04/05/13/15, P4/P5 | FE-AC-09/11 |
| FR-013 | ADR-0002, C05 | P05-T03/05/15, P4/P5 | FE-AC-11 |
| FR-014 | ADR-0003, C05/07 | P05-T06/07/15, P4/P5 | FE-AC-11 |
| FR-015 | ADR-0002/0004/0005, preview | P05-T04/12/15, P5 | FE-AC-09/11 |
| FR-016 | ADR-0004/0005, §6.9/§9 data handoff | P05-T12/16, P6 | FE-AC-12 |
| FR-017 | ADR-0005, §6.9/§9 data handoff | P05-T14/16, P6 | FE-AC-12 |
| FR-018 | ADR-0005, isolated Lab | P05-T07/14/15, P6 | FE-AC-13 |
| FR-019 | ADR-0002/0003/0004/0005, accounting/claims | P05-T06/13/15/16, P5/P6 | FE-AC-11/12 |
| FR-020 | ADR-0001, pure AMM lab | P05-T17, P1 | Không thay v4 FE quote bằng lab |
| FR-021 | ADR-0001..0005, evidence/release | P05-T01/18 và suite theo phase | FE-AC-01/14 visual/accessibility giữ nguyên §3, phải có P5 evidence |
| FR-022 | ADR-0001/0005, deployment | P05-T02/14/18, P7 | FE-AC-15; contextual negative proof không là receipt |

Tất cả FE-AC-01..15 có linkage; P0-06 vẫn phải duyệt IA/copy/TTL/defaults, P5/P6 phải chạy AC ở đúng lớp. P0-05 chỉ sửa lỗi escape pipe ở §3.D, không đổi nghiệp vụ FE, slippage/TTL hoặc FR.

#### 8.7.4 ARC-D và SEC-O decision-group coverage

| Existing decision ID | ADR / handoff | Closure evidence / disposition vẫn cần |
|---|---|---|
| ARC-D01 | ADR-0001/0005 | Owner chọn graph/profile/toolchain; P05-T01/02/18; PROPOSED/OPEN |
| ARC-D02 | ADR-0002/0004 | Owner domain/caps/liveness; P05-T03/05; OPEN |
| ARC-D03 | ADR-0002/0005 | Feed/M/maxAge/decimals/bounds/authority chọn theo environment; P05-T04/14; OPEN |
| ARC-D04 | ADR-0004 | Owner fixed-input/cap/expiry/revoke + P05-T08..11; OPEN |
| ARC-D05 | ADR-0004, §6.7 | LP tolerance/range/operator-beneficiary choice + P05-T13; OPEN, không tự freeze LP defaults |
| ARC-D06 | ADR-0002 | Owner A limitation hoặc B spike; callback permissions/context/event schema/gas; P05-T05; OPEN |
| ARC-D07 | ADR-0003 | Owner fee policy + executed fee/economic P05-T06/07; OPEN |
| ARC-D08 | ADR-0005, §9/P0-07 | C/W/schema/attribution/cursor/metrics vẫn task riêng; P05-T16; OPEN |
| ARC-D09 | ADR-0004/0005, §3/P0-06 | Defaults/TTL/SDK/confirmations/cancel/error copy/accessibility; P05-T12/15; OPEN |
| ARC-D10 | ADR-0001/0005, §8.9 | Git docs-only được task P0-05 cấp riêng; G0A/G0B/remote/spike/deploy vẫn chưa cấp; OPEN phần còn lại |
| SEC-O01 | ADR-0002 | Accept residual A hoặc authorize B experiment/context; ADV-017/037, P05-T05; OPEN |
| SEC-O02 | ADR-0002/0004 | Domain/cast/amount caps/endpoint liveness; ADV-016/017, P05-T03/05; OPEN |
| SEC-O03 | ADR-0002/0005 | Source/basis/age/M/updater trust + LP independence; ADV-001..004/023; OPEN |
| SEC-O04 | ADR-0004 | Fixed-input actual consumption, both approvals/revoke/expiry; ADV-009/010/013; OPEN |
| SEC-O05 | ADR-0004 | Principal bounds/operator fees/net-credit/collect/exit P05-T13; OPEN |
| SEC-O06 | ADR-0003 | Economic choice/runtime fees/protocol component P05-T06/07; OPEN |
| SEC-O07 | ADR-0005, §9/P0-07 | Event/DB/cursor/reorg/query/coverage proof P05-T16; OPEN |
| SEC-O08 | ADR-0004/0005, P0-06 | Actual provider/receipt/UI tests P05-T12/15, exact SDK pins chưa chọn; OPEN |
| SEC-O09 | ADR-0001/0005 | Graph/build/code/initializer/Lab/evidence gates P05-T01/02/14/18; local Git checkpoint không resolve các proof gap này; OPEN |

### 8.8 Implementation Readiness — decision → evidence

**DESIGN_READY** = mô tả trong phạm vi đó chính xác/testable, không tự cấp quyền code hoặc chứng minh runtime. **EXPERIMENT_REQUIRED** = core assumption còn cần executable experiment. **OWNER_DECISION_REQUIRED** = policy/asset/security/scope chưa duyệt. **BLOCKED** = dependency/gate/evidence bắt buộc hiện chưa có. Nhiều trạng thái có thể cùng đúng; không rút gọn EXPERIMENT_REQUIRED thành READY chỉ vì có source. Evidence “required” là tương lai, không artifact đã tạo.

| Decision | Component | Dependency | Required Test | Implementation Phase | Evidence hiện có / còn thiếu | Readiness |
|---|---|---|---|---|---|---|
| ADR-0001 lab separation | Pure AMM fundamentals | §1 P1/FR-020, G0B | P05-T17 | P1 | Scope/formula contract có; lab/test chưa có | DESIGN_READY cho design scope; execution BLOCKED G0B |
| ADR-0001 source graph/profile | C01/02/03/04 + toolchain | D5-S01..12, full transitive closure/descriptor/config | P05-T01/02/18 | Authorized compatibility work → P2 | Source/gitlinks/config đã đọc; no build/lock/binary/size proof | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0002 price/order/domain | C05/06/08, integer parser | Approved caps/M/domain, FullMath/TickMath | P05-T03/05 | P2 math / P4 hook | MATH_CHECKED vectors; Solidity differential/fuzz/reachability thiếu | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0002 oracle/guard A | C05/06 | Approved source/age/decimals/M, actual callback graph | P05-T04/05/13 | P4 | Formula/source coverage; no hook/adapter/proof | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0002 B alternative | C05 pre/post context | Owner B spike, exact context design/new flags | P05-T05 + ADV-037 | P4 only if authorized | Predicate alternatives; no context implementation/gas/parity | BLOCKED — option not selected, no spike authorization |
| ADR-0003 tiers/economics | C05/07 | Approved A/B/C, normalized pre-state, protocol component | P05-T06/07 | P4/P6 | Units/boundaries MATH_CHECKED/source; actual fee/economics thiếu | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0004 fixed-input | C01/02/04 | Exact pinned Router plan / partial-L fixture | P05-T09/11 | P2, hooked P4 | Source-inferred credit/revert, no executable witness | EXPERIMENT_REQUIRED + OWNER_DECISION_REQUIRED |
| ADR-0004 exact-output | C02/11 | Full-fill Router revision vs deployed ABI, actual-debt settlement | P05-T10/11 | P2/P4 | Source check verified, quote not fill proof; no integration result | EXPERIMENT_REQUIRED |
| ADR-0004 approvals | C04/09/10 / FE | Cap/expiry/revoke Owner choice, existing exposure UX | P05-T08/15 | P2/P3/P5 | Exact layers specified, no execution/UX tests | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0004 LP | C03/12 | ARC-D05 tolerance/operator beneficiary, source/runtime | P05-T13 | P3/P4/P5 | §6.7 semantics/source, no principal/net-credit/exit proof | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED |
| ADR-0004 FE lifecycle | FE/session/jobs | P0-06 decisions, pinned SDKs, P2..P4 receipts | P05-T12/15 | P5 | Integration contract; no SDK pins/UI/E2E | BLOCKED dependencies + OWNER_DECISION_REQUIRED |
| ADR-0005 data handoff | Indexer/API/Lab | P0-07/P0-08 schemas/C/W, canonical fixtures | P05-T14/15/16 | P6 | Architecture/threats/IDs; schemas/code/tests thiếu | BLOCKED P0-07/P0-08 and prior phases |
| ADR-0005 local/Sepolia | Full graph, adapter/hook/manifest | Approved config/runtime/address graph, exact actions/gas | P05-T01/02/04/13/14/18 | P2 local / P7 public | Source/doc candidates; no deployment/manifest/receipts | BLOCKED release prerequisites; OWNER_DECISION_REQUIRED |

| Phase | Readiness trong phạm vi thiết kế | Missing proof / decision trước phase | Execution gate hiện tại |
|---|---|---|---|
| Phase 1 — AMM Fundamentals | DESIGN_READY về separation/formula/test scope | G0B, assigned task, P05-T17 implementation | BLOCKED — G0B NOT APPROVED |
| Phase 2 — Local Swap | EXPERIMENT_REQUIRED | Owner graph/profiles/token/spacing/cap/approval choice; P05-T01/02/08..11 | BLOCKED — G0A/G0B/P1 và authorization chưa có |
| Phase 3 — Liquidity | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED | ARC-D05, explicit L/principal bounds/operator beneficiary; P05-T13 | BLOCKED — P2 not implemented/proven |
| Phase 4 — TradeGuard | OWNER_DECISION_REQUIRED + EXPERIMENT_REQUIRED | Domain/M/age/source/A-vs-B/tiers/permissions, P05-T03..07/13 | BLOCKED — P3, approved policy và executable proof thiếu |
| Phase 5 — Frontend | OWNER_DECISION_REQUIRED | P0-06 freeze, SDK pins, actual Router/PosM/guard fixtures, P05-T12/15; FE-AC-01..11/14/15 | BLOCKED — P4 and FE approval thiếu |
| Phase 6 — Indexer/Security Lab | BLOCKED design dependencies | P0-07/P0-08, C/W/schema/provenance, replay/reorg/no-sign P05-T14..16; FE-AC-12/13 | BLOCKED — P5 và data contracts thiếu |
| Phase 7 — Sepolia/Hardening | BLOCKED source/runtime/action prerequisites | All local release tests/review, actual feed/runtime graph/manifest/config, separate exact-action approval P05-T14/18 | BLOCKED — prior phases/G0A/G0B/Owner deploy authorization |

**Trước khi viết code:** Owner disposition của design/ADR liên quan và G0A phải rõ; G0B hoặc compatibility experiment phải được giao riêng, không suy từ P0-05. Trước feature integration phải có selected graph/toolchain/build profiles và code-size/link proof; trước P2 financial flow acceptance phải prove fixed-input/fully-filled output/payment plan bằng experiment được giao. Không dùng no-code restriction của task này để bỏ proof hoặc tự cấp quyền spike.

Trước custom hook phải chốt bounded-domain liveness/A-or-B/M/maxAge/feed authority/tiers và unsupported-key/caller semantics; trước FE/data phải hoàn thành P0-06/P0-07/P0-08 tương ứng. Các lựa chọn LP tolerance, FE TTL/slippage/confirmations, indexer C/W, supply allocations và public feed maxAge còn OPEN, không tự đặt default là approved. Không có nghĩa mọi quyết định P6 phải chốt để viết lab P1; phải đóng đúng dependency của phase được giao và giữ G0A/G0B.

**Tests bắt buộc trước deployment:** local release rehearsal trên exact runtime-compatible graph; P05-T01/02/03/04/05/06/08/09/10/11/13/14/18, economic limitation evidence P05-T07 và FE/Lab/data tests P05-T12/15/16 nếu nằm release scope. Deployment ở đây gồm bootstrap local phục vụ experiment (tests chạy trong authorized harness) và public P7 (mọi release gate applicable phải qua trước broadcast); không đòi P5/P6 E2E đã có trước lần deploy local để chạy test. B conditional cần thêm ADV-037 nếu chọn B. Mỗi failing check phải fix/reopen decision, không sửa AC để tự PASS; không public attack/failed tx bắt buộc.

### 8.9 Owner Decision Queue và P0-05 acceptance

Owner approval phải nêu option/config/residual risk/phase áp dụng; có thể chấp thuận một ADR nhưng giữ public config BLOCKED. Không dùng một câu nghiệm thu tài liệu để suy approval funding, deployment hoặc release. Queue sau gom existing IDs, không tạo policy đã duyệt:

| Existing queue | Concrete recommended proposal để Owner review | Cần quyết định trước |
|---|---|---|
| ADR-0001 / ARC-D01 / P0-D09 | Official Router 2.1.2 graph; Solidity 0.8.26/Cancun/Foundry v1.4.3; per-artifact profiles và helper/descriptor/transitive review; authorize compatibility work riêng nếu muốn | Dependency install/build/scaffold |
| ADR-0002 / ARC-D02/06 / SEC-O01/02 | Bounded S/P domain + amount cap, A before-only với overshoot/domain-outage residual; B chỉ sau spike | Math/guard implementation; không tự mở hard-band scope |
| ADR-0002/0005 / ARC-D03 / P0-D04 / SEC-O03 | Local mock fixtures M=500/maxAge=3600; candidate spacing=60, baseline fee=3000; Sepolia source/M/age/heartbeat/authority chọn sau verification | Pool/config implementation và public deployment tương ứng |
| ADR-0003 / ARC-D07 / P0-D05 / SEC-O06 | B (Owner chọn 17/11/2026, p4-13 `b0bc8d3`): improving = 10 bps mọi độ lệch; worsening theo tier 10/30/60 bps (với M = 200 bậc 60 bps không đạt được, AUD-08, §8.3), thresholds 50/200 trên exact pre-deviation; accept economic residual sau evidence. ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED | Fee implementation/acceptance |
| ADR-0004 / ARC-D04 / SEC-O04 | Fixed-input explicit SETTLE fail-on-partial; actual-debt exact-out; finite max-reviewed caps, expiry=deadline, explicit revoke/review | P2 financial plan; P05-T09 proof không được miễn |
| ARC-D05 / SEC-O05 | Giữ §6.7 principal/net-credit/collect; proposed owner-only UI CTA, approved operators vẫn protocol tests; sLP/range presets chưa chọn | P3/P5 |
| ARC-D09 / SEC-O08 / FE-D02/03 | P0-06 chốt TTL/defaults/SDKs/confirmations/cancel/unknown copy; ADR không tự duyệt 50 bps/20s; deadline 5 phút (300 s) do Owner quyết 18/11/2026 (v2.40) | P5 |
| ARC-D08 / SEC-O07 / P0-D07 | P0-07/P0-08 chốt data schemas/C/W/coverage và full test strategy | P6 |
| ADR-0005 / ARC-D10 / P0-D06 / DEC-09/11 | Năm ADR cho G0A (baseline §1 nói ba); public negative contextual eth_call+local proof, không mandatory failed broadcast; preserve positive Sepolia receipts | G0A/P7 acceptance alignment; chưa sửa FR/phase baseline |
| ADR-0005 / SEC-O09 / P0-D08 | Local Git docs-only đã được task P0-05 cấp và thực hiện; không cấp remote/CI/spike/code/deploy. Chọn WETH implementation, mock supply/allocations, feed/runtime graph/manifest/exact actions+gas sau evidence | Relevant implementation/deployment task riêng |

| P0-05 quality gate | Concrete acceptance / design evidence | Assessment boundary |
|---|---|---|
| A05-01 | Đúng input 2.3-DRAFT/2524 lines/SHA; đọc toàn Master, workspace/.git/identity verified, baseline local commit trước sửa | Actual workspace/Git evidence §11.5 |
| A05-02 | Năm ADR §8.1..8.5 đủ Context/Problem/Constraints/Options/tradeoffs/Security/Complexity/Recommended/Exact Semantics/Tests/Dependencies/Residual/Status/Owner approval | PROPOSED, no accepted ADR |
| A05-03 | Both-order canonical math, numerical/domain/boundary/freshness/direction formulas §8.2 | MATH_CHECKED design vectors, not contract proof |
| A05-04 | Source/version graph/profile matrix §8.1 và official address candidates §8.5 | Source/docs verified; binary/build/runtime UNVERIFIED |
| A05-05 | A/B guard, A/B/C fees, settlement/approvals/manifest semantics và gaps explicit | Runtime/economic experiments NOT RUN |
| A05-06 | 48 threats/37 ADV/22 FR/10 ARC-D/9 SEC-O/15 FE criteria linked §8.7 | Coverage không close threats hoặc Owner queue |
| A05-07 | Decision→component→dependency→test→phase→evidence và 7 phase readiness §8.8 | Không có product implementation READY/PASS |
| A05-08 | Required tests §8.6, settlement matrix/invariants §8.4, pre-deploy gates và Owner queue | Testable criteria, future suite thiếu code/evidence |
| A05-09 | Bảo toàn §1/§2/§4..§7/§9/§10/§12, §3 chỉ pipe escape; Markdown/tables/fences/Mermaid references/canonical ID checks | Actual document validation và diff, không full Mermaid rendering claim |
| A05-10 | Chỉ Master Spec và necessary local Git metadata thay đổi; local commits, no remote writes/on-chain actions | Actual post-check report; không tự P0-06 |

**P0-05 assessment:** PASS_CANDIDATE cho ADR/readiness **design deliverable** sau document validation; Owner/independent review pending. Build, executable security/financial tests, verified runtime graph và implementation acceptance vẫn thiếu; design freeze chưa Owner phê duyệt. Dừng sau báo cáo, chờ Owner nghiệm thu/quyết định, không thực hiện task tiếp theo.

## 9. P0-07 — Backend, Blockchain Indexer & Read-only API

**Revision:** P0-07 / **2.6-DRAFT** / 13/11/2026. **PASS_CANDIDATE design / OWNER_REVIEW_PENDING**, không runtime verified. Chương này cụ thể hóa §6.9, TH-032..039 và §3.L; không thay PRD, ADR hoặc FE policy. Một Node.js service với worker/API modules và PostgreSQL, một configured environment Anvil hoặc Sepolia mỗi instance, một supported product PoolKey; không distributed microservices/multi-chain routing. Backend không signer/custody/sign/send endpoint. Toàn bộ P07-T scenarios **TO_BUILD_IN_P6 / NOT RUN**.

### 9.1 Components và boundaries

Các component IDs là module boundaries trong `services/indexer` tương lai, chưa tạo source. Output luôn có deployment/block context. Test IDs ở §9.10; dependencies nội bộ là thứ tự gọi, không services riêng.

| Component | Responsibility; input → output; dependencies | Failure/security boundary → recovery; tests |
|---|---|---|
| B01 Network Configuration | Approved chain/environment/RPC policy → immutable validated context | Wrong chain/reset → stop, không auto switch; T01/02/20 |
| B02 Manifest Loader | §8.5.3 artifact/address/ABI/start blocks → indexed contracts/full key; depends B01 | Wrong code/ABI/key/start → blocked startup; API không override; T03/04 |
| B03 Chain RPC Client | B01 endpoints + bounded requests → headers/logs/receipts/reads | Timeout/429/inconsistent source → bounded retry hoặc DEGRADED, no signing; T09/10/21 |
| B04 Block Synchronizer | Manifest/checkpoint/head → ordered contiguous work batches; B02/03 | Missing blocks/head regression → no checkpoint advance, reconcile; T01/08/11 |
| B05 Log Fetcher | Addresses/topics/from/to → complete bounded candidate corpus; B03 | Limit/truncation/missing response IDs → split/retry/quarantine; T08/09/22 |
| B06 Event Decoder | Raw emitter/topics/data + exact ABI digest → typed event/error; B02 | Unexpected emitter/shape/overflow → quarantine block, not silently skip relevant event; T03/04 |
| B07 Canonical Chain Tracker | Headers/parent links → canonical membership/ancestry; B03/DB | Same-height hash change → B08; T14/15/16 |
| B08 Reorg Detector | New branch/checkpoint/retained hashes → common ancestor/recovery plan | Unknown/deep ancestor → RESYNC_REQUIRED; no guessed branch; T14..17/21 |
| B09 Event Processor | Sorted typed events + receipts → facts/role associations; B06/07 | Ambiguous joins → UNKNOWN; malformed source → quarantine; T06/07/18/19 |
| B10 Projection Engine | Canonical facts + version → deterministic positions/activity/metrics | Duplicate/mismatched L/owner → rebuild or degraded, no fake totals; T05/17/23 |
| B11 PostgreSQL Persistence | B09/10 mutations + block coverage → atomic commit/checkpoint | Single writer lock, FK/check constraints; rollback failed transaction/reconnect; T12/13/24 |
| B12 API Server | Strict scoped GET queries → snapshot envelope/cursor/error; B11 | SQL injection/query budget/schema error → controlled response; no write authority; T25..28 |
| B13 Health/Sync Monitoring | Worker/DB/RPC observations → liveness/readiness/lag/error metrics | No secret URLs; unavailable head ≠ lag0; T29/30/32 |

One worker per deployment obtains PostgreSQL session advisory lock on a dedicated connection; reconnect loses lock, stop writes and reacquire/re-read checkpoint before processing. Transaction row lock/CAS checkpoint prevents stale batch commits. API uses separate read-only DB role/pool; writer restricted to its schema, migrations future separate operator role. No Kafka/Redis/Kubernetes required.

### 9.2 Verified event sources and limitations

**SOURCE_VERIFIED on 13/11/2026**, not deployed ABI/runtime verified: official [IPoolManager at core pin](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/src/interfaces/IPoolManager.sol), [IPositionManager at periphery pin](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/interfaces/IPositionManager.sol), [PositionManager emission paths](https://github.com/Uniswap/v4-periphery/blob/545a5d2a87228167edde48f3b9eda122d1e3c4d6/src/PositionManager.sol). P0-05 graph retained. ERC-721 signatures/topics are [standard verified](https://eips.ethereum.org/EIPS/eip-721); exact inherited artifact/emission behavior still requires compiled ABI+P3 fixture. Custom hook telemetry remains future artifact, never invented here.

Signatures below use canonical ABI types (PoolId=bytes32, Currency/IHooks=address); topic0=keccak256(signature), nonanonymous. Numeric topic hashes must be generated/roundtripped from future verified ABI, not copied from unrelated release.

| Source / signature | Indexed fields after topic0 | Data fields / association / interpretation |
|---|---|---|
| PoolManager `Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)` | id,currency0,currency1 | fee,tickSpacing,hooks,sqrtPriceX96,tick; recompute full PoolKey/Id and match approved product |
| PoolManager `Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)` | id,sender | amount0,amount1,post sqrtPriceX96,active liquidity,tick,total fee; sender immediate caller, not wallet; fee not necessarily LP override |
| PoolManager `ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)` | id,sender | lower,upper,deltaL,salt; sender typically PosM, not NFT owner; no principal/fee token amounts |
| PoolManager `Donate(bytes32,address,uint256,uint256)` | id,sender | amount0,amount1; changes fee-growth context, never swap volume or ordinary LP fee revenue proof |
| PosM `ModifyPosition(bytes32,address,int24,int24,int256,bytes32)` | id,sender | lower,upper,deltaL,salt; source emits locker via msgSender after manager modify; caller can be contract/operator, not automatically NFT owner or beneficiary |
| PosM ERC-721 `Transfer(address,address,uint256)` | from,to,tokenId | Mint from zero, burn to zero, otherwise ownership change; emitter distinguishes ERC-20 Transfer; tokenId topic mandatory |
| PosM ERC-721 `Approval(address,address,uint256)` | owner,approved,tokenId | Optional informational auth history, not asset transfer; transfer clears token approval per standard |
| PosM ERC-721 `ApprovalForAll(address,address,bool)` | owner,operator | approved bool in data; informational, must re-read runtime auth before FE mutation |
| Allowlisted token ERC-20 `Transfer(address,address,uint256)` | from,to | value in data, receipt-scoped settlement evidence; same topic0 as NFT Transfer but different indexed layout/emitter; no universal trade attribution |

Pool events filter emitter+id; PosM Transfer has no poolId: discover tokenIds across configured PosM from deployment start, correlate salt=bytes32(tokenId), validate full key/range via source-consistent reads. Nonproduct positions are discovery-only then excluded, not automatically product positions. Missing archive read cannot become poolId guess. All relevant receipt logs ordered by blockNumber/transactionIndex/logIndex; core event and PosM mirror are **two facts for one operation**, do not sum both deltaL. Multiple modifies/swaps per receipt require occurrence-level association; same ranges alone insufficient.

Successful receipt/log membership establishes facts under RPC trust. Failed receipts have no persisted execution logs; global failed/rejected trade counts unsupported. GuardEvaluated proposed in §6.8 is NOT an existing event; no dependency on it. Indexer does not count Quoter eth_call outputs as events.

### 9.3 Identity, idempotency and transaction attribution

Database namespace D=(chainId,genesis/session fingerprint,deploymentId,manifest revision). Network chainId alone insufficient for Anvil reset. Event occurrence key **(D,blockHash,logIndex)**; retain txHash,txIndex,blockNumber,emitter,topics/data. Ethereum logIndex is block-wide, so emitter not needed in PK but must match payload on duplicate. Duplicate same key/different payload → inconsistency, stop/quarantine; never ON CONFLICT overwrite. Transaction identity=(D,txHash); inclusion=(D,blockHash,txHash), separate because same tx may reappear in another block/logIndex. Block membership=(D,height,hash), at most one canonical hash per height via partial unique constraint.

Projection key=(projectionGeneration,occurrenceKey); unique for each normalized event. Reappearance creates new occurrence, old retained orphaned and excluded. Reorg changes datasetRevision; API rows identify occurrence, not txHash alone. Pool key includes D,manager,poolId. PosM NFT key=(D,PosM,tokenId); core key=(manager,poolId,PosM,ticks,salt), not NFT owner.

Role record stores role/address nullable, evidence occurrence/receipt/read/call digest, method and VERIFIED/DERIVED/UNKNOWN. Preserve eventSender,transactionFrom,locker/operator,NFT ownerAtEvent,recipient/beneficiary separately. tx.from is initiator at transaction layer, can be smart wallet/bundler. Actual beneficiary requires supported decoded request+receipt-scoped transfer mapping; ambiguous multi-action net transfers → UNKNOWN/UNATTRIBUTED. No user-submitted intent is verified chain fact.

NFT inventory: replay all relevant Transfer in order from deployment; mint records owner, transfer verifies previous owner when known, burn ends ownership interval. Missing prefix means ownerAtEvent unknown; historical end-of-block ownerOf validates only end-state, not earlier owner in same block. Mint pool/range mapping may need full receipt+PosM reads before burn; if mint+burn same block deletes read state, use unique verified core/PosM salt/key correlation; unresolved remains unknown. OwnerOf revert with missing RPC proof is not burn proof. Increase/decrease/collect do not transfer NFT; zero delta is poke/collect candidate, classify `COLLECT` only with supported decoded action evidence. Empty burn may emit Transfer without ModifyPosition; do not require mirror for every burn. Core direct LP not owned by PosM remains non-NFT liquidity, no fabricated tokenId.

Approval events optional history; FE never authorizes from DB. Operator relation at execution must be reconstructed in order or read current on-chain for new actions. Caller beneficiary under §8.4 proposed UI is caller, not necessarily owner; external calls may use different recipients, preserve unknown rather than applying app restriction globally.

### 9.4 Synchronization algorithm and bounded policies

1. Validate approved manifest, chainId/genesis/session, expected manager/PosM/token code/links/ABI digests/start blocks; runtime drift→BLOCKED_CONFIG. No automatic new deployment adoption.
2. Connect DB, acquire writer lock, validate schema/projection/config generation, load committed checkpoint (height/hash/coverage/revision). Initial start S=min relevant deployments; need anchor header S−1 when S>0; store genesis anchor for S=0. Contracts only decoded at/after their individual start.
3. Read head H/hash and confirmation policy C_IDX. Target=max admissible height H−C_IDX; if below S wait. C_IDX is lag policy, not consensus finality; missing approved policy blocks normal ready status.
4. Before each batch verify checkpoint hash/ancestry and head regression; invoke reorg procedure if mismatch. Capture parent-linked headers for bounded [I+1,min(target,I+B)]. Include empty blocks; coverage is required even with no matching logs.
5. Fetch per-contract bounded getLogs queries, correlate JSON-RPC batch response IDs, not array position. No partial block commit. Sort/dedup full candidate set; validate hashes/heights/tx ordering/emitter/topic layout/id/numeric bounds. Fetch relevant receipts/transactions and verify receipt block/hash/log membership/status; relevant missing receipt stalls block.
6. Limits/timeouts cause split block range/address filters; failed half never marks whole range complete. At one-block overflow require receipt-based supported retrieval or explicit DEGRADED, not skip. Valid-looking omitted logs cannot always be detected from a single RPC: compare known receipt corpora/independent approved source, retain completeness trust limitation. Header consistency alone not proof logs complete.
7. Decode known relevant events; unknown relevant signature after ABI change quarantines block. Unrelated known topics/emitter/pools intentionally excluded with coverage policy recorded. Never silently discard malformed supported-pool data.
8. Recheck branch headers at end; perform RPC outside short DB transaction. BEGIN; lock checkpoint row, require expected height/hash/revision; insert immutable headers/inclusions/raw events, normalized facts, projections/coverage and checkpoint atomically. Commit only contiguous complete blocks; no checkpoint ahead of decoder/required enrichment.
9. Commit failure→rollback entire batch. If commit acknowledgement lost, reconnect/re-read checkpoint/occurrence uniqueness before retry; not assume either success/failure. CAS rejects work derived from stale generation. Replay deterministic sorted facts and integer math, no wall-clock-dependent model values.
10. Continue catch-up with bounded concurrency, then poll heads/live; subscription only wakes polling. On restart validate checkpoint canonicality before continuing; never use subscription as durable cursor.

**PROPOSED operational candidates, Owner B07-D02 approval pending:** B=500 blocks initial, halve on provider limit to1, grow after10 successful batches up to2000; 2 concurrent RPC fetches with ordered commit, max10k logs/response and bounded byte budget (candidate8MiB), no unbounded queue. If cap reached treat response possibly truncated and split, not complete. Request timeout10s; maximum5 transient attempts, exponential1/2/4/8/16s capped30s with jitter; respect bounded Retry-After for429. Exhaustion→DEGRADED with resume timer, preserve cursor. Invalid ABI/config/deterministic decoding errors no transient retries. Poll local1s/Sepolia4s candidates, configurable validated limits. Live caught-up means checkpoint reached target at observed head, not zero confirmations/finality.

### 9.5 Reorganization, reconstruction and invariants

Retain headers/raw canonical and orphaned observations; W rollback/recovery window, C_IDX, pruning and watch horizon **OPEN P0-D07/ARC-D08/SEC-O07**. Detect checkpoint hash mismatch, parent mismatch, removed-log hints or head regression. Cross-RPC disagreement pauses selection; failover only approved same-chain source after checkpoint/branch agreement, never choose longest/convenient response blindly.

**Shallow recovery:** stop normal commits; mark sync REORG_RECOVERING, increment datasetRevision and freeze normal read readiness. Walk new branch parents/backward hash queries and retained canonical heights within W, verify shared ancestor A by hash/height/parent, not height alone. Unknown ancestor→RESYNC_REQUIRED. Maintain affected scope **all projections**, not just swaps: ownership/approvals/L/metrics/pool summary/coverage/checkpoint and receipt enrichments.

Recommended v1 rollback uses deterministic rebuild into **new projection generation** from retained canonical raw facts through A, then replay branch B. Durable recovery job stores old generation/ancestor/new branch fingerprint/build progress; staging generation is never normal API-visible. Atomic DB transaction marks old suffix observations orphaned, sets canonical membership/checkpoint to A and revision/status; raw orphan evidence retained. Canonical suffix replay batches insert new raw observations + staging projections/checkpoint coverage together. Active API stays503 RESYNCING while recovery active; explicitly requested diagnostic stale snapshot may be shown labelled stale, never fresh wallet inventory. Recheck branch at replay boundaries; new reorg discards/restarts staging generation from verified ancestor. After full rebuild/replay and invariant checksum, atomically publish generation/read watermark and READY/CATCHING_UP status. Prior generation retired after cursor/retention policy permits. This favors correctness for one demo pool over complex inverse-delta undo.

Crash before rollback commit leaves original DB transaction untouched but durable sync state still prevents serving fresh while suspected divergence unresolved; startup always checks canonicality before readiness. Crash after rollback or during replay resumes durable recovery generation/checkpoint, API not ready. Crash around publish reads active-generation pointer on restart; no half-swapped projections. No RPC inside DB transaction. Rebuild canonical input prefix must be complete; raw prefix pruned/missing means rebuild from validated start/archive source into separate dataset, not partial replay presented complete.

**Deep reorg/reset:** if A outside W, missing raw prefix, manifest/session mismatch or finalized ancestry disagreement, enter RESYNC_REQUIRED, API data503, retain evidence/last cursor. Operator verifies trusted chain/deployment and selects full backfill from S or a hash/config/projection-version-verified snapshot. New dataset staged; atomic promotion after comparison/invariants; never auto DELETE live database or silently replace Anvil session. Reset with same addresses/chainId requires new deployment identity. Finalized-tag checkpoint only labelled finalized if supported and observed ancestry verified; counts C_IDX alone not consensus finality. No absolute reorg-resistance claim.

| Invariant | Observable check / tests |
|---|---|
| INV-I01 canonical only | Every published projection occurrence joins canonical block+active generation; orphan count in projection=0; T14..17 |
| INV-I02 volume exactly once | One Swap occurrence contributes one signed token-leg pair; duplicates/mirror LP events add0 extra; T05/07/23 |
| INV-I03 liquidity exactly once | Core ModifyLiquidity chosen authoritative delta, mirror only enrichment; each key unique; T06/17 |
| INV-I04 committed contiguous cursor | Checkpoint≤fully committed coverage and projection watermark; all heights S..I covered; T11..13/22 |
| INV-I05 restart/replay deterministic | Same canonical input/config/projection version gives same sorted facts/read-model digest excluding ingest timestamps/revision IDs; T11/17/24 |
| INV-I06 snapshot coherent | Rows/generation/watermark/revision/asOf read within one DB snapshot; no stale cursor continuation after reorg; T25/26 |

### 9.6 PostgreSQL logical schema — no migration SQL

[PostgreSQL17 numeric documentation](https://www.postgresql.org/docs/17/datatype-numeric.html) verifies exact NUMERIC and signed64-bit BIGINT bounds. Candidate PostgreSQL17.x, exact supported security patch/container digest still OPEN. U256=`NUMERIC(78,0)` with explicit finite integer range0..2^256−1; I256 same precision with −2^255..2^255−1 check. Reject NaN/infinity/fraction/exponent at application ingress **before** SQL scale coercion can round; DB range checks reject nonfinite/out-of-domain too. NUMERIC78 alone is not uint256 constraint. Larger summed counters use unconstrained finite integer NUMERIC with explicit storage/query bounds or checked wider precision, not U256 if aggregate can exceed it. Node DB driver returns NUMERIC/BIGINT strings, never global parseFloat parser. JSON raw numeric values decimal strings.

Addresses=BYTEA exactly20 bytes, hash/topic/salt=BYTEA exactly32; normalized hex at API boundary; arbitrary TEXT not identity key. TEXT for bounded labels/decoded failure reasons/cursor text, not sortable token amounts. Block height/time-seconds/chainId v1 use nonnegative BIGINT (only31337/11155111 allowed); indexes INTEGER≥0, ticks INTEGER constrained int24+protocol domain, booleans BOOL. Block timestamp raw seconds retained; API UTC ISO8601 from validated value, observed time TIMESTAMPTZ separate. Pool prices/raw deltas U256/I256 narrowed to ABI widths during decode. All D/generation composite FKs prevent cross-network joins.

| Table / purpose | PK; FK | Important columns / constraints / indexes | Update/rebuild behavior |
|---|---|---|---|
| networks: namespace | D surrogate; unique(chainId,session,deployment,manifestRevision) | chain/genesis/config hashes/start, environment; no secrets | Immutable identity; changed deployment gets new D |
| indexed_contracts | (D,role,address); FK networks | ABI/code/source digest,startBlock,manager links; idx(D,address) | Validated immutable config, never API-edit |
| blocks | (D,hash); FK networks | height,parentHash,timestamp,canonical,coverage; unique(D,height) WHERE canonical; idx(D,height) | Preserve orphan headers; change membership atomic |
| transactions | (D,txHash); FK networks | from,to,nonce,value,inputDigest; immutable payload conflicts reject | Optional relevant tx metadata only; no global mempool index |
| tx_inclusions | (D,blockHash,txHash); FK blocks/transactions | txIndex,status,gas; unique(D,blockHash,txIndex) | Branch-specific receipt observations; canonical via block join |
| raw_logs | (D,blockHash,logIndex); FK tx inclusion | txHash/txIndex,emitter,topics,data,decodeVersion/status; idx(D,emitter,blockHash), txHash lookup | Immutable bytes; occurrence conflict unequal payload stops; no deletion for dedup |
| pools | (G,D,manager,poolId); FK generation | full key,init occurrence,S/tick/L,last occurrence; key hash check | Rebuilt from Initialize/supported observations; end-block snapshots labelled |
| swap_events | (G,D,blockHash,logIndex); FK raw_logs/generation | poolId,sender,amount0/1,S/L/tick/totalFee; idx(G,pool,height DESC,txIndex DESC,logIndex DESC) | Canonical normalization once; no fees/USD invented |
| liquidity_events | same occurrence PK; FK raw_logs/generation | poolId,coreOwner,ticks,salt,deltaL,mirrorRef/classification/confidence | Only core delta contributes; PosM mirror correlation optional |
| lp_positions | (G,D,PosM,tokenId); FK generation | poolId nullable,owner nullable,L,ticks,status,verificationBlock,coverage/confidence; idx(G,owner,tokenId) | Current read model, tombstone burn; unknown owner/pool explicit |
| nft_ownership_history | (G,D,blockHash,logIndex); FK raw_logs | PosM,tokenId,from,to; idx(G,PosM,tokenId,height,txIndex,logIndex), idx(G,to) | Replay intervals incl mint/burn, no rewrite old ownership to current owner |
| role_associations | (G,occurrence,role,ordinal); FK normalized/raw occurrence | address nullable,method,confidence,evidenceRef; idx(G,address,role,occurrence) | Unknown retained; derivation version invalidates stale attribution |
| approval_observations | (G,occurrence); FK raw_logs | NFT/token/operator role,values,scope | Optional informational, never transaction authorization |
| volume_buckets | (G,D,poolId,token,bucketStart,methodVersion) | inbound/outbound raw sums,count; unique bucket key, numeric overflow guards | Rebuilt from swaps; no LP mirror/donation volume, no two-leg double count |
| indexer_checkpoints | (D,stream); FK blocks(D,hash) | height/hash,coverage,config/projectionVersion,revision; CAS old tuple | Updated same tx as facts+projections/coverage; stream one ordered pipeline |
| sync_state | D; FK networks | status/head/indexed/target,lastSuccess,lastError/retry,revision,activeG,recoveryId | Transactionally read with envelope; restart checks readiness anew |
| projection_generations | (D,G); FK networks | version/config/input digest,builtThrough/hash,status,active publication | One activeG per D, staging/recovery durable; old generations retained per policy |
| recovery_jobs | (D,recoveryId); FK generations | ancestor/old/newG,branch fingerprint,progress,status | Resume/restart durable; promotion atomic |

G abbreviates generation within D. Canonical membership checked at promotion and by serving active generation only; FK alone cannot enforce temporal canonicality, worker invariant checks required. Raw data append-only except controlled canonical/coverage metadata in blocks. Migrations future additive/versioned with clean replay comparison; incompatible projection version builds new generation, never reinterpret old facts under same version. No migration files created.

### 9.7 Read models, API envelope and pagination

Facts: raw logs/canonical receipt/ordered Transfer; derived: normalized roles/positions/token-unit volume; approximations: fee-growth/principal estimates at labelled block only; unsupported: trustworthy USD TVL/volume, APR/APY/PnL/lifetime LP earnings, global reject rate. Swap deltas use pinned caller balance-delta convention: negative caller leg is token input, positive is output; validate against receipt/standard zero-return-delta fixture before publishing volume methodology. Degenerate/unsupported sign pattern → unclassified, no absolute-value double-count. Aggregate per token/address/decimals and time window using chain timestamp; expose input-only volume by token, optional output totals separately, never sum WETH+USDC or both legs as one volume. Total Swap fee not proven LP fee revenue. Donation distinct from swap earnings.

Pool summary: full identity, latest indexed price/tick/activeL snapshot and source; activeL not TVL. Positions/history scoped supported PosM and pool, coverage partial if discovery unavailable; current owner not historical trader. Recent transactions group existing indexed occurrences by tx inclusion, not new events; failed/pending transactions missing from this API by design. Fee estimate unavailable unless StateView per-position growth source stored with exact observation block and methodology §6.7; otherwise null, not0.

**API v1 read-only**; environment configured server-side, `chainId`+`deploymentId` required on data routes, manager resolved manifest. Reject unknown chain/pool/PosM, no arbitrary RPC proxy. Existing §6.9 route shapes retained; additional nested collections support actual PG-02/04/05 needs, no new product screens.

| Method / route | Queries / response data (all inside envelope) |
|---|---|
| GET `/v1/health` | no wallet input; minimal liveness process status, readiness link; no internal DB/RPC credentials |
| GET `/v1/sync` | chainId,deploymentId; status,observedHead/target/indexed heights+hashes,lagBlocks nullable,C_IDX,W policy refs,revision,lastSuccess/errorClass |
| GET `/v1/pools/:poolId` | scope; manager,key,initialized,current indexed S/tick/L,price ratio/source; aggregate methods/window optional allowlisted |
| GET `/v1/pools/:poolId/swaps` | scope,limit,cursor,from/to validated bounded time window; list Swap rows raw deltas/fee/roles/evidence |
| GET `/v1/pools/:poolId/liquidity` | scope,limit,cursor; core delta rows + mirror/classification/attribution confidence |
| GET `/v1/positions/:owner` | scope,limit,cursor; verified owner inventory candidates + coverage, each PosM/tokenId/pool/range/L/block; FE chain revalidation required |
| GET `/v1/position/:tokenId` | scope, configured PosM; position/tombstone/unknown fields and provenance; nonexistent vs incomplete index distinct |
| GET `/v1/position/:tokenId/history` | scope,limit,cursor; ordered modifications/ownership records with ownerAtEvent confidence |
| GET `/v1/activity` | scope,address optional,role optional allowlisted,limit,cursor; occurrence list/explicit matchRoles; address filter not universal trader identity |
| GET `/v1/transactions/:txHash` | scope; canonical indexed inclusions/events, receipt observation if stored; not wallet live confirmation service |
| GET `/v1/guard/:poolId` | scope; cached indexed observation only if source exists, otherwise unavailable; no execution permission or invented telemetry |

Envelope conceptual response shape: `{apiVersion:"1",data:objectOrArray,page:{nextCursor:nullOrString},meta:{chainId:decimalString,deploymentId,manager,poolId:nullOrHash,datasetRevision:decimalString,projectionVersion,asOf:{number:decimalString,hash},indexedThrough:{number:decimalString,hash},observedHead:{number:decimalString,hash}|null,generatedAt:UTC_ISO8601,syncStatus,source:"canonical-indexer",coverage,confirmationPolicy:{depth:decimalString,meaning:"indexing-delay"},consensusFinality:"unknown|observed-finalized",methodology:object}}`. Alternatives indicated in this prose are schema unions, not literal production JSON. Raw amounts, blocks, tokenId, prices, counts potentially large serialize decimal strings. Nullable values carry reason/confidence, not dummy0/hash. Same metadata snapshot as rows, not a later health call. Example empty caught-up list: data=[],nextCursor=null,coverage=completeThroughAsOf; this does not assert no pending wallet transactions. Actual address/hash fixtures supplied by future Anvil manifest; no fake live sample.

Error shape: `{error:{code,message,requestId,retryable,details:{field?,reason?}},meta:{apiVersion,chainId?,deploymentId?,datasetRevision?,syncStatus}}`; sanitized. 400 INVALID_INPUT/CURSOR_SCOPE_MISMATCH,404 UNSUPPORTED_RESOURCE or verified NOT_FOUND,409 STALE_CURSOR/REVISION_CHANGED,429 RATE_LIMITED with Retry-After,503 RESYNC_REQUIRED/RPC_UNAVAILABLE/INDEX_INCOMPLETE/NOT_READY,500 INTERNAL. No stack/SQL/secret URL. Unknown position under incomplete coverage gives503/incomplete, not404. No stale finance data silently200 fresh; explicitly requested stale diagnostics include stale=true/asOf and never READY.

**Keyset pagination:** descending (blockNumber,transactionIndex,logIndex) for occurrences; position inventory key tokenId with fixed asOf materialized generation/snapshot rather than mutable current owner table. First request captures repeatable-read snapshot envelope, fixes asOf hash/height and filter digest. Subsequent cursor contains version,D,manager/pool/owner/roles/filter digest,G,datasetRevision,asOf hash,last tuple,expiry; opaque bounded base64url + server HMAC integrity candidate (API secret only, no blockchain key). Validate all fields/types and scope; sign does not authorize financial action. Append blocks (new swaps and other new facts) do not increment datasetRevision, so old asOf stays usable while canonical/retained; ONLY retroactive replacement of served data (reorg/rewind, including the projection rebuild it triggers) increments revision, 409 forces restart. A config/deployment change opens a new namespace D (§9.3) instead of incrementing revision (v2.48). Queries restrict height≤asOf and same G; historical owner inventory reconstructed from intervals at asOf or retained immutable inventory snapshot, not current owner filtered by old cursor. No cross-page transaction held open. Cursor expiry/retention policy OPEN; unavailable historical snapshot→409 not silently new dataset. Limits candidate default25,max100; indexed stable tie ordering; total counts optional unavailable to avoid unbounded scans.

### 9.8 Frontend integration and traceability

| UI / P0-06 link | Source/cache/invalidation | Loading/error/stale/reorg/session rules |
|---|---|---|
| PG-01 Swap/TransactionStatus §3.L.5/7 | Live RPC quote/receipt; indexed tx/activity supplementary | No API gate for execution or success; receipt pendingIndex separate, later match D/tx/canonical occurrence, no synthetic success |
| PG-02 portfolio/PG-04 detail §3.L.8 | positions API candidates+coverage; chain owner/auth/L before action | API fail distinct empty; oracle/API down not gate direct exit; account changes clear owned view/cursor, keep original job |
| PG-04 history | position history asOf/revision | Loading partial/unavailable labels; NFT transfer/burn invalidates ownership history snapshot and FE auth; unknown associations stay unknown |
| PG-05 Activity FE-AC-12 | scoped keyset rows/meta from one snapshot; candidate10s/focus refresh §3.L.11 | 409 restart pages, reorg retract orphan rows, lag/indexed watermark visible; chain/deployment change uses new query key |
| PG-06 Guard | RPC source preview primary; cached API stats optional | Indexed old freshness cannot authorize swap; missing telemetry not zero rejects; preview/confirmed separate |
| PG-07 Lab FE-AC-13 | Recorded local fixture/commit evidence, no wallet/API mutation | No auto attack runner; missing/failed/unrun evidence not PASS |

Full FR mapping without restating requirements: FR-001/002→B01/02 and §9.6 exact scope/types (T02/03/28); FR-003..008→read-only boundary, no quote/sign authority, receipt separation §9.7/8 (T30/32), execution proofs remain P2/P5; FR-009..011→positions/ownership/correlation §9.3/6 (T18/19/31), runtime auth/min/max P3/P5; FR-012..015→optional observation/nonclaims, no substitute hook policy §9.2/7 (T04/32), guard proof P4; FR-016/017→§9.2..7 all canonical/indexer tests; FR-018→§9.8 isolated evidence T32/P6; FR-019→§9.7 methodology T23/32; FR-020→no lab math as v4 data model (T32), independent P1 suite unaffected; FR-021→F7 evidence/replay/versions all tests; FR-022→manifest/runtime/authorized public actions prerequisites T02/03, no deployment in task. §6 C01/03/08/12 boundaries retained; ADR-0001/0004/0005 source/runtime/recipient trust and ADR-0002/0003 canonical price/fee conventions inherited. ADV-024..030/P05-T16/P06-FE-036..044 link to T05/14..32; FE-AC-12/13 P6, FE-AC-10/15 chain revalidation P5. No FR/security mitigation proven by these design mappings.

### 9.9 Security and operations

TH-032/035 dedup/atomic cursor: INV-I02..05; TH-033 roles: §9.3 UNKNOWN; TH-034 reorg: generation recovery; TH-036 malicious RPC: chain/hash/emitter/receipt validation and approved independent source comparison; internally consistent lying source or omitted unknown events still residual risk, no trustless completeness claim. TH-037 coherent snapshot/revision cursors; TH-038 parameterized SQL, strict address/hash/uint/cursor/time/limit inputs, allowlisted sort/filter identifiers, request byte/query time/rate/concurrency budgets; TH-039 honest metrics. TH-041/047 manifest/ABI/code mismatch blocks startup; TH-045 build provenance/dependency lock review; TH-046 local fixtures only. No existing Critical exploit has been established by this task; severity/register §7 unchanged.

Service never loads private keys/seed phrase or user signer; RPC credentials and restricted DB password only via environment/secret store, redacted structured logs. Cursor HMAC key optional secret with scoped rotation/expiry; not blockchain signing key. API role read-only, worker role DML, future migrations operator separate. CORS explicit approved origins, GET only, no wallet login required for public reads; request IDs and address text escaped in UI. Health public minimal, detailed metrics internal. No user-supplied URL/file path/SQL fragment; no introspection/raw RPC proxy.

PROPOSED operations B07-D02: DB statement timeout5s, API body/header/cursor limits and per-client rate60 reads/minute candidate with burst10; connection pool bounded worker2/API5, tune with measurements not SLO promise. Fetch/receipt enrichment queue bounded, checkpoints each fully committed batch; catch-up yield so API not starved. Graceful shutdown stops scheduling, finishes current bounded DB transaction or rolls it back, releases writer lock, closes pool; abrupt shutdown recovered from committed checkpoint. Structured logs D/G/revision,range,block hash,attempt,latency,classification,requestId; no raw secrets. Monitor observed head age, indexed/target lag (null when unknown), oldest unprocessed block, last commit/error/quarantine/reorg/rebuild progress, DB pool pressure/RPC429. Liveness process-only; readiness requires DB, config/ABI valid, initial canonical validation and coverage policy, not simply HTTP200. DEGRADED/RESYNC_REQUIRED makes data readiness false. Backups preserve raw/config/checkpoint consistency and verify restore+replay checksum in isolated DB; no production destructive test. Pruning, rate caps, lag thresholds and backup retention remain OPEN, no capacity claims.

Dependency candidates: Node22.x supported security patch to pin after [official release lifecycle](https://nodejs.org/en/about/previous-releases) check; TS5.9.3 and viem2.38.5 research candidates inherited §3.L.1, PostgreSQL17.x exact patch/image digest OPEN. Fastify5.x candidate with [official LTS/Node compatibility](https://fastify.dev/docs/latest/Reference/LTS/) reviewed at documentation level; node-postgres driver/query tooling exact patches, schema validator and test harness require compatibility/security/license spike B07-SP01 before install. Plain parameterized SQL adapters preferred, ORM not needed for v1. No package installed; no dependency graph/DB binary/runtime compatibility verified.

### 9.10 Backend test scenarios — 32 recipes, NOT RUN

**F7 required evidence every row:** exact code/test/ABI/source/manifest/schema/projection versions, D/environment/fixture/seed; command/version/exit status, ordered input headers/logs/RPC faults, expected-vs-actual assertions, canonical input and sorted projection checksums, before/after checkpoint/revision/generation/DB state. Integration adds real local Anvil receipts/branch hashes and PostgreSQL transactions/failpoints; API tests raw requests/envelopes/cursors/errors, FE tests source-labelled UI/provider transcript. Mock fault responses identified as mock; missing evidence never PASS. All target **P6**, contract corpus depends P2/P3/P4; no public chain attacks. IDs below abbreviate P07-Tnnn as Tnnn only in explanations above (T01 means P07-T001).

| Test ID | Component | FR | Threat | Initial state | Fault/action | Expected result | Invariant | Layer | Phase | Required evidence |
|---|---|---|---|---|---|---|---|---|---|---|
| P07-T001 — Initial sync | B04 | FR-016/017 | TH-035 | Fresh DB; deployment S | Index empty and event blocks | Contiguous correct checkpoint and projections | INV-I04/I05 | Integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T002 — Wrong chain | B01 | FR-001/017 | TH-041 | Approved local manifest | Return Sepolia chainId | Startup blocked before writes | INV-scope | Unit/RPC fault | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T003 — Wrong emitter | B02/06 | FR-016/022 | TH-041/047 | Valid pool corpus | Substitute address/code | Reject spoof logs/config; no asset rows | INV-scope | Integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T004 — ABI mismatch | B06 | FR-016/021 | TH-047 | Exact pinned logs | Change topics/data widths/schema | Quarantine relevant block; no advance | INV-I04 | Decoder unit | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T005 — Duplicate delivery | B05/11 | FR-017 | TH-032 | One indexed batch | Deliver identical logs twice | Facts/metrics unchanged; conflicting duplicate fails | INV-I02 | DB integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T006 — Multi LP events | B09 | FR-010/016 | TH-035 | Several modifies in one tx | Shuffle core/mirror delivery | Ordered operations once, mirrors not double L | INV-I03 | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T007 — Multiple swaps | B09/10 | FR-016/019 | TH-032/033 | Two swaps same tx | Index both distinct logIndices | Two occurrences and token-leg volumes, not one tx event | INV-I02 | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T008 — Out of order | B03/04 | FR-017 | TH-035 | Concurrent range RPC | Reverse response IDs/order | Correlate IDs then sort/commit contiguous | INV-I04 | RPC fault/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T009 — Timeout | B03 | FR-017 | TH-036 | Checkpoint I | Timeout halfway batch | Bounded retries; cursor unchanged, degraded after budget | INV-I04 | RPC fault | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T010 — Rate limit | B03 | FR-017 | TH-036 | Catch-up batch | 429 with Retry-After | Bounded backoff/split, no request storm | INV-bounded | RPC fault | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T011 — Restart | B04/11 | FR-017 | TH-035 | Committed I | Restart worker | Validate I hash then resume, same read model | INV-I05 | Integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T012 — Precommit crash | B11 | FR-017 | TH-035 | I committed | Kill after facts/projection/cursor updates before commit | All uncommitted effects absent; replay once | INV-I04 | DB failpoint | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T013 — Postcommit crash | B11 | FR-017 | TH-035 | Batch committed ack lost | Kill before local acknowledgement | Re-read committed checkpoint, no duplicate | INV-I02/I04 | DB failpoint | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T014 — Shallow reorg | B08 | FR-017 | TH-034 | Branch A indexed | Mine alternate B within W | Orphans excluded all projections, replay exact | INV-I01/I05 | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T015 — Deep reorg | B08 | FR-017 | TH-034 | Ancestor beyond W | Replace branch deeply | RESYNC_REQUIRED/data503, staged rebuild only | INV-I01 | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T016 — Reappearing tx | B07/09 | FR-016/017 | TH-034 | Tx on orphan branch | Reinclude tx with changed logIndex | Old occurrence orphan, new contributes once | INV-I01/I02 | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T017 — Replay equivalence | B10 | FR-017/021 | TH-035 | Canonical corpus available | Rebuild clean generation | Same normalized deterministic digest | INV-I05 | DB integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T018 — Wrong attribution | B09 | FR-016 | TH-033 | Router/smart-wallet/operator corpus | Filter address by sender | Preserve roles, ambiguous beneficiary UNKNOWN | INV-roles | Integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T019 — NFT transfer | B09 | FR-010/016 | TH-026/033 | Owner A mint | Transfer A→B twice same block, modify/burn | Ordered ownerAtEvent; old history not reassigned | INV-roles | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T020 — Anvil reset | B01/08 | FR-001/017 | TH-041 | Same chainId/addresses reused | Reset session/genesis context | Pause; explicit new D, no old cache/cursor reuse | INV-scope | Integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T021 — RPC disagreement | B03/08 | FR-017 | TH-036 | Two approved sources | Different checkpoint/header hashes | DEGRADED, no convenient-source branch selection | INV-I01 | RPC fault | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T022 — Missing/truncated data | B05 | FR-017 | TH-036 | Known receipt/log corpus | Omit range response/log; hit cap; missing header | Incomplete coverage stalls/splits; known omission detected, single-source limit disclosed | INV-I04 | RPC fault | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T023 — Volume correctness | B10 | FR-019 | TH-039/048 | 18/6 deltas, donation, protocol fee | Aggregate by token/window | Input-only per token; no donation/double-leg/USD/LP revenue fiction | INV-I02 | Unit/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T024 — Rollback crash | B08/11 | FR-017 | TH-034/035 | Recovery staging active | Crash rollback/replay/publish boundaries | Restart only complete generation, API not fresh mid recovery | INV-I01/I05 | DB failpoint | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T025 — Stable pagination | B12 | FR-016/017 | TH-037 | First page at asOf | Append blocks/change current owner | Next pages use fixed asOf inventory and tuples | INV-I06 | API/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T026 — Reorg cursor | B12 | FR-017 | TH-034/037 | Cursor revision R | Reorg then continue or mutate scope | 409 restart; no mixed dataset pages | INV-I06 | API/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T027 — API validation | B12 | FR-016 | TH-038 | Read-only API | SQL/XSS/huge cursor/limit/bad chain payloads | 400/429 bounded, no SQL/data mutation or secret leak | INV-bounded | API fuzz | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T028 — Numeric boundaries | B06/11 | FR-002/019 | TH-011/038 | Exact integer schema | U256 max/+1,I256 edges,>2^53,fraction/NaN | Exact string roundtrip or reject before coercion | INV-precision | Unit/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T029 — Lag/health | B13 | FR-017/019 | TH-037/039 | Indexer behind/unknown head | RPC down/slow worker | Truthful watermark/nullable lag/readiness, not fresh0 | INV-I06 | API integration | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T030 — FE reconciliation | B12 | FR-008/016 | TH-043/044 | Receipt verified before indexing | Lag then replay/index/reorg | Receipt independent; canonical indexed occurrence once, retract orphan | INV-I01/I06 | FE/API E2E | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T031 — Unknown owner/empty burn | B09 | FR-010/011/016 | TH-026/033 | Missing prefix/read unavailable; zero-L NFT | Observe modify or burn without mirror | Unknown owner not fabricated; burn via verified Transfer; no required delta | INV-roles | Anvil/DB | P6 | F7 + fault/receipt/DB/API assertions of this row |
| P07-T032 — Nonclaims/no signer | B12/13 | FR-012/018/019/021 | TH-039/045/046 | No hook telemetry; Lab evidence fixtures | Query guard/reject/fees; inspect endpoints/imports | Unavailable metrics; no sign/send endpoint/key, failed evidence not PASS | INV-authority | API/FE review | P6 | F7 + fault/receipt/DB/API assertions of this row |

### 9.11 Implementation handoff and Owner queue

**DESIGN_READY:** B01..13 boundaries, event occurrence identity, typed logical schema, canonical/recovery algorithms, read-only routes/envelope, keyset cursor semantics and32 test recipes. This means design testable, not execution authorization/runtime PASS. **REQUIRES_SPIKE B07-SP01:** dependency pins/driver exact numeric serialization/PostgreSQL isolation+CAS+advisory-lock recovery and repeatable replay/cursor fixtures; B07-SP02: PosM/core/mint/transfer/burn correlation including same-block deletion, archive-read availability, RPC completeness/limits and source failover. No spike performed here.

**DEPENDS_ON_CONTRACT_IMPLEMENTATION:** compiled approved ABIs/runtime code/link manifest/start blocks, P2/P3 receipts and position accounting, P4 custom hook telemetry if approved. Optional telemetry absence does not block basic history. **OWNER_DECISION_REQUIRED:** B07-D01=C_IDX/W/finality/retention/reorg watch/pruning/backfill/archive policy (existing P0-D07/ARC-D08/SEC-O07); B07-D02=batch/retry/query/rate/lag/resource limits; B07-D03=exact dependency/toolchain/DB version patches and credential/readiness hosting policy; B07-D04=attribution coverage/metrics methodology/cursor expiry/HMAC/retained snapshot policy. All **OPEN**, related five ADRs remain PROPOSED. No arbitrary privileged chain credentials added.

**DEFERRED:** production HA/distributed worker coordination beyond single writer, broad multi-chain/token support, profit/fee-income analytics without verified data, global pending/failed transaction tracking. P0-08 full strategy remains separate task. Integration order after authorization: validated manifest/types → schema constraints/atomic persistence → raw headers/logs/checkpoint → decoder/core facts → reorg/replay generation tests → NFT roles/projections → bounded GET API/cursors → P6 FE reconciliation/Lab/observability. Test T05/12..17/24 before treating indexer as reliable; T18/19/23/25..32 before UI financial/history claims. Required deployment prerequisites: G0A/G0B and phase task authorization, approved runtime manifest, isolated Anvil/PostgreSQL fixtures, startup probes/restore rehearsal, local security review; public P7 actions require separate exact approval.

P0-07 covers design acceptance criteria through §9.1..11, not indexing already operational. No application/backend/migrations/dependencies created; no application build/tests/CI/DB process/chain RPC/signed transaction executed. Document/source verification and local Git evidence recorded §11.7/final report. Independent review and Owner sign-off pending; stop at P0-07, no P0-08 execution.

### 9.12 As built — P6 indexer, read-only API and Security Lab (local Anvil, PASS_CANDIDATE)

**Status:** PASS_CANDIDATE, self-review only (not an independent review), not pushed, not Owner-approved. This section records what exists on branch `feat/p6-indexer` after gates G1..G8. §9.1..§9.11 stay the design record and are not rewritten; where the build differs from them, §9.12.2 says so. Scope: chain 31337 (local Anvil), the web devstack deployment, one TradeGuard pool, a mock oracle. No Sepolia, no real oracle, no real RPC provider, no production hosting. Evidence (commands and counts): §10.7.

**9.12.1 What exists**

| Part | As built (path) |
|---|---|
| Event ABI | Generated from the forge artifacts (`services/indexer/src/chain/event-abi.generated.ts`); a drift test fails until `npm run gen:abi` is run again. |
| Database | PostgreSQL 17 (Docker, image pinned by digest in `infra/docker/compose.indexer.yml`), schema `indexer`: 13 forward-only migrations (`db/migrations/0001..0013`, SHA-256 checksums, one transaction per file; 0013 = FB-1 guards), 16 tables (incl. the owner-only `audit_log`) and 18 `v_*` views. Roles `indexer_writer` (insert facts, flip `canonical`, compare-and-set the checkpoint), `api_reader` (SELECT on the views and one pure function), `indexer_definer` (owner of the SECURITY DEFINER functions, each with a pinned `search_path`); all NOLOGIN, passwords are set out of band, never in the repo. |
| Facts | Append-only. Same key and same content is a no-op, same key and different content is SQLSTATE `LQ001`, UPDATE/DELETE of a fact (or any change of a block other than its `canonical` flag) is `LQ002`; so is TRUNCATE of an append-only table, for the owner too (0013). The checkpoint moves only through `cas_checkpoint(...)`, which (0013) also refuses a same-revision move down or sideways (`LQ004`), a stored non-canonical target (`LQ005`) and a non-active namespace (`LQ006`); the writer may INSERT only `sync_state(ns)`. `audit_log` (append-only, written only by SECURITY DEFINER triggers, closed to the writer and API roles) records every `canonical` flip that its own transaction does not explain and every departure from `RESYNC_REQUIRED`. Views show the canonical blocks of the active namespace only. |
| Worker | `src/bin/worker.ts` and `src/ingest/*`: three `eth_getLogs` filters (PoolManager scoped to the manifest PoolIds, PositionManager, oracles), bounded batches, receipt cross-check against `logsBloom`, a typed error class per failure, nothing written before a block is complete. A refusal about SIZE is bisected; a rate limit is waited out a bounded number of times (never bisected). |
| Reorg | Parent-hash link check, common ancestor within W = 64, blocks above it flagged `canonical = false` (never deleted), `dataset_revision` + 1, all in ONE transaction, every reorg written to `reorg_log`. Deeper than W, or no ancestor: `RESYNC_REQUIRED`. A node that is only behind our checkpoint is `node_behind` (nothing orphaned, revision unchanged). New blocks and swaps are append-only and leave `dataset_revision` unchanged (`services/indexer/src/ingest/store.ts:134`); only a rewind of served data increments it (`services/indexer/src/ingest/store.ts:201`) (v2.48). On chain 31337 only, K = 3 `node_behind` polls in which the node head did NOT rise are read as an Anvil `evm_revert` (`reason = head_regressed`); a rising head (slow node catching up) starts the count over (FB-1 B1-01). `src/bin/retire-namespace.ts --confirm` (writer role only) retires a namespace that needs it and opens a new one; nothing is deleted. |
| Read-only API | `src/bin/api.ts` and `src/api/*`: `node:http`, only `pg` as database dependency, role `api_reader`, every request in ONE `REPEATABLE READ READ ONLY` snapshot (`/v1/positions` pages are also read as of the cursor block, FB-1 B2-01), 12 GET routes (`/v1/health`, `/v1/sync`, `/v1/pools`, `/v1/pools/:poolId`, `.../swaps`, `.../liquidity`, `.../guard`, `/v1/positions`, `/v1/positions/:tokenId`, `.../history`, `/v1/activity`, `/v1/tx/:txHash`). Every body carries `meta` (chain, deployment, as-of block, dataset revision, sync status, worker age, methodology); lag is never reported as 0; "not found" is answered only when the index is complete. Fixed error shape with no SQL, path or stack; a cursor whose indexes do not fit int4 or whose height does not fit int8 is 400 `INVALID_INPUT` (FB-1 B2-02); the raw 431/400 answers of `node:http` carry the same security headers as every other answer (FB-1 B2-03). One CORS origin (default the web dev server `http://127.0.0.1:5317`), per-TCP-peer token bucket (60/min, burst 10). It never calls a node and holds no key. |
| Web | `apps/web` routes `/activity` (reads the API through a strict client: unknown keys are refused, 409/429/503/offline are separate states) and `/lab` (reads ONE sanitized static snapshot, `apps/web/public/lab-snapshot.json`, no API route). Display modes (Dễ hiểu / Chuyên sâu) and VI/EN never change calldata, safety checks or warnings (§3.M). |
| Security Lab | `services/indexer/lab/*`, run by `script/local/p6_lab_run.sh`: its own Anvil, real UniversalRouter / PositionManager transactions through ONE sender that refuses anything but a loopback chain-31337 node, scenarios L01..L11, evidence `liqsentry.lab.evidence/1` with `expected` (written in the scenario) against `actual` (read from the chain) per check. Exit 0 all PASS, 1 a scenario FAIL, 2 the Lab could not run. |
| CI | `.github/workflows/indexer.yml` (typecheck, unit, PostgreSQL tests) and `.github/workflows/indexer-anvil.yml` (cold staged build, `test:abi`, `test:anvil`, Lab, sanitized snapshot as a 7-day artifact). `script/ci/verify.sh` was not changed. |

**9.12.2 Differences from §9.1..§9.11 (as built; this record does not change the design)**

1. **No projection generations (§9.5, §9.6).** `projection_generations`, `recovery_jobs`, `volume_buckets`, `role_associations` and `approval_observations` do not exist. The read model is VIEWs over append-only facts plus the `canonical` flag and namespaces (Owner QĐ-3, 2026-11-20). A reorg is repaired in place in one transaction, so there is no staging generation and no visible `REORG_RECOVERING` / `RESYNCING` state between two commits; the reorg-recovery sentences of §9.5 about a staged rebuild and an active-generation pointer are therefore not built.
2. **Cursor (§9.7).** Keyset cursor bound to the route, the filters and `datasetRevision`, but NOT signed (no HMAC, QĐ-3) and without an expiry; a revision change gives 409 `STALE_CURSOR`, another route or filter gives 400 `CURSOR_SCOPE_MISMATCH`. It proves scope, not identity.
3. **Route shapes (§9.7).** `/v1/positions?owner=` (not `/v1/positions/:owner`), `/v1/positions/:tokenId` and `.../history` (not `/v1/position/...`), `/v1/tx/:txHash` (not `/v1/transactions/...`), `/v1/pools/:poolId/guard` (not `/v1/guard/:poolId`); `/v1/pools` (list) is added.
4. **Blocked swaps and deviation (§9.2, §9.7).** Reported as `unavailable`: a reverted swap leaves no log and the hook emits no event. The only evidence of blocking is the Lab.
5. **Dependencies (§9.9 candidates).** Node 24 with native TypeScript type stripping, `node:http` instead of Fastify, `pg` 8.23.1 and `viem` 2.57.13 pinned exactly, hand-written input validation; PostgreSQL 17.12. The candidates (Node 22, Fastify 5, viem 2.38.5) were not used.
6. **Operational numbers (§9.4, §9.9 candidates).** C_IDX = 0 and W = 64 on Anvil (Owner QĐ-4; Sepolia C = 12, W = 256 is a P7 decision, not made here). *(P7-F5F G1, 16/12/2026: that P7 decision is now made. For the Sepolia testnet the Owner accepted the values as built: C = 0 in effect, since the worker has no confirmation setting, and W = 64. The candidate C = 12, W = 256 was not adopted. Reason verbatim in §11.1, row P0-D07.)* Rate-limit retries: N = 4 (1, 2, 4, 8 s, `Retry-After` honoured, cap 30 s), configurable; network/5xx errors keep the 5-try rule. API statement timeout 3 s (candidate 5 s). `parent_hash_mismatch` is `DEGRADED` with bounded retries, not an immediate reorg procedure.
7. **No lab-evidence API route (§9.8 PG-07).** `/lab` shows a recorded, sanitized snapshot of one Lab run on a clean commit, not a live runner.

**9.12.3 Known P6 risks and limits (accepted for local P6; none is fixed here)**

- The rate limit keys on the TCP peer and ignores `X-Forwarded-For`; behind a reverse proxy all clients would share one bucket. Deferred to P7 (hosting topology).
- FB-1 (B1-04/B1-05) guards hold against the writer and API roles and against mistakes, NOT against the table owner or a superuser (`session_replication_role = replica`, `DISABLE TRIGGER`, `DROP TRIGGER`; a test keeps this visible). A writer that also updates `sync_state` in the same transaction can revive a block at or below the checkpoint without an `audit_log` row (nothing beyond its existing INSERT on canonical blocks). `audit_log` is read by the owner only; nothing alerts on it yet.
- *(v2.47, FB-5)* The "compromised writer" group (review R-01: a writer forging `reorg_log` to hide canonical blocks; block resurrection) is deferred to P7 together with DB hardening (alerting on `audit_log`, a DB-level 31337 constraint; *v2.48, P7-6c-14: the 31337 constraint is now at DB level, see the next bullet*). *(v2.48)* Since P7-2, migration `0014_reorg_log_audit.sql` (`a1595b4`) makes R-01 **detected, not prevented**: an unbacked `reorg_log` row is still written, but it leaves an `audit_log` row (`reorg_unexplained`) plus one `canonical_flip` row per hidden block (`services/indexer/test/db/guards-p7.pg.ts:51`); a real rewind done by hand through `cas_checkpoint` is not audited and shows only as a new `datasetRevision` (`:91`). `services/indexer/scripts/audit-check.ts` is a manual check (exit 1 on new rows), not an alert. Resurrection and the owner/superuser bypass are still not prevented. FB4-N1 (routes not filtering the served namespace) is fixed in pp7-11 `7b950ff` with a structural guard test in pp7-12 `c66a067` (§7.5.4, §11.35).
- `head_regressed` being limited to chain 31337 (and, since FB-1, to a head that did not rise for K = 3 polls) is enforced in worker code only; a DB-level CHECK/trigger is a P7 hardening item. A chain-31337 fork (Hardhat, `anvil --fork-url`) is indistinguishable from a local Anvil and is rewound by the same rule. *(v2.48, P7-6c-14)* The chain-31337 part is no longer worker-only: since P7-2, migration `services/indexer/db/migrations/0015_head_regressed_chain.sql` (commit `61c06ef`) is a BEFORE INSERT trigger on `reorg_log` that refuses a `head_regressed` row in a namespace whose chain is not 31337 with `LQ007`, for every role including the owner, and the whole `store.rewind` transaction rolls back (`services/indexer/test/db/guards-p7.pg.ts:201`, `:214`). The K = 3 polls rule stays in worker code only. The owner or a superuser can still disable or drop the trigger, like every other trigger (LIM-13).
- Blocked swaps, stale-oracle rejections and deviation cannot be indexed (point 4 above); the dashboard must not claim them.
- Lab verdicts are TEST verdicts on one fixture (mock oracle, one pool, small liquidity). They are not a safety proof, not an MEV-proof claim, and say nothing about a real oracle or network. Numbers cited in `limits` (ADV-P4-02b/02c, about 19 bps) are quoted from earlier Owner-reviewed records and are not re-measured. The web snapshot comes from one commit and is refreshed by hand (`p6_lab_run.sh`, then `apps/web/scripts/lab-snapshot.ts`).
- Log completeness from a single RPC cannot be proven (§9.4 point 6 stands); P6 has no second source. Header consistency is not proof that no log was omitted.
- Web and API must be deployed together: the strict web schema refuses unknown keys, so an API that adds a field breaks an older web build; `test/db/web-contract.pg.ts` is the early warning.
- `.github/workflows/indexer-anvil.yml` has never run on GitHub (it was replayed step by step on the dev box with a warm `out/`; not checked with actionlint). No Lighthouse accessibility measurement exists yet for `/activity` and `/lab` (an Owner manual step). No independent review by another AI family has been done; a same-family self-review does not count as one.

## 10. P0-08 — Final Readiness, Shared AI Handoff & Implementation Kickoff

**2.7-DRAFT / 13/11/2026; PASS_CANDIDATE design, OWNER_REVIEW_PENDING.** Assignment P0-08 hiện tại kết hợp shared context/readiness/kickoff; không scaffold/code/Phase1. Old §4 P0-08 test-strategy brief giữ làm historical requirement: compact traceability dưới đây không tự claim full executable test implementation/coverage đã đạt. Không viết lại §2..9.

### 10.1 Phase 0 acceptance matrix and traceability

| Task | Deliverable/design status | Evidence | Unverified assumptions/open blockers | Required Owner disposition |
|---|---|---|---|---|
| P0-01 | Audit reported, sign-off pending | §12/§11.2 supplied reports | Reports không independent current runtime audit | Accept findings/scope |
| P0-02 | PRD DRAFT integrated | §2 FR-001..022/NFR | Chưa implemented/product accepted | Approve scope/AC |
| P0-03 | Architecture PASS_CANDIDATE | §6 sources/flows/traceability | Graph/runtime/config và financial proofs missing | Approve relevant boundaries |
| P0-04 | Security PASS_CANDIDATE | §7 48TH/37ADV/limitations | Mitigation/economic proofs NOT RUN, residuals chưa accepted | Review assumptions/risks |
| P0-05 | ADR design PASS_CANDIDATE | §8 five PROPOSED ADR + P05-T01..18 | No approved lock/build/runtime/ADR acceptance | Phase-scoped decision §10.3 |
| P0-06 | FE design PASS_CANDIDATE | §3.L 44 scenarios/FE-AC mapping | No app/SDK/receipt/E2E; defaults OPEN | Review UX/policy before P5 |
| P0-07 | BE design PASS_CANDIDATE | §9 32 scenarios/schema/API | No DB/replay/service; C/W/pins OPEN | Review data/policy before P6 |
| P0-08 | Handoff/readiness/kickoff PASS_CANDIDATE | Front handoff + §10 + document/Git checks | No code/Foundry/CI/independent review | Owner accept package and scoped next action |

Traceability pointers (all tests **TO_BUILD/NOT RUN**, not redundant new suites): FR-001/002→§3.L.12 FE001..006/040/042, TH-011/040/041; FR-003..008→FE007..029/043 and P05-T08..12, TH-001..011/042..044; FR-009..011→FE030..035/P05-T13, TH-026..031; FR-012..015→ADV001..008/016..019 and FE021..023, TH-012..025/048; FR-016/017→P07-T001..031/ADV024..030, TH-032..038; FR-018/019→P07-T023/032 + FE036..039/044, TH-020/029/039/046; FR-020→P05-T17/LAB-MATH-001..004 + §10.4; FR-021→E0/F0/F7 and gate evidence; FR-022→DEP-001..004/P05-T14/18, TH-013/019/041/047. Prefix FE means P06-FE, ADV means ADV-, tables in origin sections remain canonical. NFR01..09 map §6.12/§7.10; FE-AC01..15 map §3.L.12; all48 threats/all37ADV map §8.7. No missing executable evidence được gọi PASS bởi pointer coverage.

### 10.2 G0A vs G0B — no automatic approval

- **G0A design coverage:** PASS_CANDIDATE for Owner review of §2..10; architecture/assumptions/test references sufficiently concrete to prepare scoped work. **G0A approval remains NOT APPROVED**: ADRs/PRD policies/independent review and Owner sign-off missing.
- Material unresolved choices are disclosed §6.13/§8.9: before-only vs after, three-vs-five ADR wording, fixed-input proof, operator beneficiary and public rejection evidence. No newly established fatal contradiction blocking documentation; these are blockers before corresponding implementation acceptance.
- §4 G0A currently asks all five ADR dispositions; Group B deferral below cannot silently waive that gate. Owner must explicitly approve staged design freeze for Lab-only work (record scope/exception/deferred decisions), or complete full gate first. AI does neither.
- **READY_TO_START_G0B_WORK** is a scoped planning recommendation conditional on Group A + required G0A disposition + explicit coding task; not current permission to execute. Repo docs/history exist, toolchain/scaffold/build/tests/repro environment/workflow do not.
- **G0B_ACCEPTED = false / NOT APPROVED.** Obtain authorized install/pins → isolated Foundry lab scaffold/smoke → actual fmt/build/unit/fuzz/invariant logs → independent review → Owner disposition. No remote CI claim without actual run; workflow plan/local checks alone insufficient for cloud CI PASS.
- G0B baseline monorepo brief §4 broader than Lab-only first task: record accepted staged scope if Owner chooses; incomplete FE/indexer scaffold cannot be called full G0B accepted without explicit exception. Phase1 remains blocked until applicable G0B acceptance.

### 10.3 Owner decision queue — Group A now, Group B later

All A08 decisions **OPEN / OWNER_APPROVAL_REQUIRED**, no inferred acceptance from this documentation task. Recommendations optimize small surface, maintainability, testability and Owner explanation; production-policy choices require later proofs.

| Group A ID | Recommended option / rationale | Risk / required evidence | Approval |
|---|---|---|---|
| A08-01 Scope/gate | Pure AMM Lab separate from v4; approve staged G0A/G0B scope explicitly or finish full gates; linked ADR-0001/ARC-D10 | Confusing lab with production or bypassing gates; signed scope/exception/deferred list in §11 required | OPEN |
| A08-02 Toolchain | Evaluate existing Foundry v1.4.3/Solidity0.8.26 candidate §8.1 as Lab baseline; exact binary/integrity/license/known-issue check, deterministic profiles; no latest/nightly default | Candidate not runtime proof; approve install paths/commands/network and pins first; capture version/digest/build evidence | OPEN |
| A08-03 Code/install authority | Permit only P0-09 paths §10.5 and required minimal forge-std pin; no full Uniswap/FE/DB dependencies for smoke Lab | Supply-chain/init scripts; reviewed source/integrity/transitive/license and narrow local install authorization; no real keys | OPEN |
| A08-04 Git/CI | Local feature branches/commits; CI workflow design below, creation only when approved; remote/push/PR separate later | Local green mislabelled remote CI; actual command logs + workflow review, remote CI pending until authorized run | OPEN |
| A08-05 Acceptance | Exact independent vectors, negative/boundary/fuzz/state invariants, deterministic seeds, review + Owner walkthrough; no unexplained failing test | Tests mirroring implementation miss bugs; reference math/seed/counterexample/exit logs and Owner explanation required | OPEN |

Group B phase-timed references only: before P2 ADR-0001/0004 source graph/Router full-consumption/full-fill/Permit2 caps/expiry; before P3 ARC-D05 LP limits/operators; before P4 ADR-0002/0003/0005 A/B/domain/oracle authority/maxAge/M/fees; before P5 FE-D01..09 including C_FE; before P6 B07-D01..04 C_IDX/W/recovery/cursor/metrics; before P7 exact runtime/feed/manifest/gas/public actions and P0-D06. Prefer official stack/minimal stateless hook/finite authority proposals §8, but do not force choices before experiment evidence. All remain PROPOSED/OPEN. Lab fee fixture is separate from TradeGuard fee policy.

### 10.4 Phase1 AMM Fundamentals kickoff — model only, PROPOSED

Minimal future layout: `labs/amm-math/foundry.toml`, `src/ConstantProductMath.sol`, `src/AMMAccountingModel.sol`, `test/ConstantProductMath.t.sol`, `test/AMMAccountingModel.t.sol`, `test/AMMInvariant.t.sol` + handler; root `.github/workflows/amm-lab.yml` only if approved. Scripts unnecessary initially; no ERC20/router/factory/deployment/server/UI. Source paths are planned artifacts, no files created here.

Lab is noncustodial arithmetic/accounting harness; virtual reserves R0/R1, total shares T and per-actor shares, not transferable production LP token. User assignment asks add/remove/share modules; these remain scoped educational accounting, no token custody/production feature. Bounded proposed domain each reserve/share/input ≤2^128−1, checked preconditions and intermediate products; arithmetic helpers use sufficiently wide exact integers with explicit overflow rejection. Limits/fee model Owner A08-01/05 confirmation before implementation, not protocol caps.

| Module | Exact candidate behavior / rounding | Verification obligation |
|---|---|---|
| Reserves/init | Both positive or both zero with T0; initialize T=floor(sqrt(R0×R1)), shares assigned virtual actor; no minimum locked liquidity in pure model | Reject one-sided/zero-share init; disclose not production mint design |
| Swap/fees | B=10000,0≤f<B fixture; effective=floor(grossIn×(B−f)/B); out=floor(Rout×effective/(Rin+effective)); newRin=Rin+grossIn,newRout=Rout−out | gross/effective/out>0,cap/bounds valid; fees retained input reserve, no double subtraction; fee fixture not ADR-0003 |
| Add liquidity | T>0: minted=min(floor(budget0×T/R0),floor(budget1×T/R1)); actual_i=ceil(minted×Ri/T); unused budgets stay virtual actor | minted>0; actual_i≤budget_i; explicit minimum shares; no automatic donation of surplus |
| Remove/LP shares | 0<burn≤actorShares; out_i=floor(Ri×burn/T); update reserves and T; full last burn returns all reserves, resets empty | Sum actor shares=T; no unauthorized burn; rounding dust stays remaining reserves, no free shares |
| Slippage/impact | Swap out≥minOut enforced; add minShares and remove token minima; optional deadline only if model explicitly timestamp-bound | No auto widening; pre/post accounting atomic on failure. Average out-per-in vs pre-mid as rational, fee-inclusive label |
| Invariants | k=R0×R1 nondecreasing only across valid swaps with retained fees, **not across LP withdrawals**; shares conservation; reserves/actor inventory reconcile | Stateful handler classifies operations, ghost ledger exact, no unconditional global k invariant; model not v4 invariant |

Concrete independent vectors (raw equal-unit fixture, f=30bps): R0=R1=1000000,gross10000 → effective9970,out9871,new reserves1010000/990129,k=1000030290000; use exact multiplication in test reference, never rounded decimal assertion. Add at R0=R1=1000,T1000,budgets100/120 → minted100,actual100/100,unused0/20. Burn250 of T1000 at reserves1000/2000 →250/500. Invalid precision/zero/cap/insufficient shares/minOut failures must preserve model state.

Unit: independent integer/rational expected output/fee/add/remove; boundaries:0/1,empty/extreme caps,fee0/B−1/B,one-unit rounding; negative:minOut too high/invalid shares/div0/cast/overflow; fuzz valid bounded domain with reproducible seed and exact inequalities; stateful invariant sequence init/add/swap/remove using multiple virtual actors, ghost conservation and last-burn/reset. Reserve units documented, decimals formatting separate, no x*y=k model used for v4 quote. Owner must independently derive one vector and explain k qualification before P1 acceptance.

CI plan only: checkout and Foundry action pinned by reviewed commit, tool/binary/source versions fixed; isolated fmt→build→unit/boundary→fuzz/invariants, bounded runs/depth/timeouts, seed/counterexample logs archived without secrets. Candidate CI fuzz256/invariant64×depth32 to tune after measured local run; not approved targets, never pass by weakening a failing property. No network RPC/deploy step, no private key secret; read-only job permissions. CI creation/run separately approved A08-04; local evidence remains valid but REMOTE_CI_PENDING when no remote.

### 10.5 First coding task — P0-09 G0B Lab Foundation & Smoke (NOT STARTED)

- **Exact scope:** after A08/gate/task approval, create minimal isolated Foundry lab configuration and deterministic smoke/reference tests; prove tooling only. No AMM feature, Uniswap stack, Solidity deployment, FE/DB or Phase1 execution in this foundation task.
- **Planned files:** `labs/amm-math/foundry.toml`, `labs/amm-math/test/Smoke.t.sol`; minimal pinned forge-std dependency/lock metadata only if approved; optional workflow path above only with A08-04 permission. Master updates for actual versions/evidence/handoff; no parallel spec files.
- **Commands planned / NOT RUN:** `forge --version`, `forge fmt --check --root labs/amm-math`, `forge build --root labs/amm-math`, `forge test --root labs/amm-math -vv`; use approved CI profile flags only after config exists. Record binary digests/compiler/profile and exact commands/exit status; don't run stale tutorial commands blindly.
- **Smoke tests:** independent arithmetic known vector + fuzz arithmetic bound and trivial stateful fixture sufficient to prove harness invocation, clearly **not** AMM security/feature acceptance; keep scope small and no implementation-mirroring tests.
- **AC:** exact authorized paths/pins, reproducible clean local build/test/fmt logs, no unexplained failure, scoped diff/local checkpoint, independent review and Owner disposition for applicable G0B; CI cloud pending if absent. Green smoke alone not full G0B acceptance.
- **STOP:** unknown existing files/checkpoint, required install/source write outside scope, unverified dependency integrity, failing build/property, need key/broadcast/remote or missing gate approval; preserve work and report, no cleanup/reset.
- **After foundation only:** Owner may assign **P1-01 — Constant-product Math Baseline**, limited Math.sol and unit/boundary/fuzz vectors; virtual accounting/add/remove/invariant handler delivered in subsequent assigned slices. No automatic chaining tasks.
- **P1 milestone DoD:** compile/fmt+required unit/boundary/negative/fuzz/stateful invariant PASS with actual evidence, no unresolved failures/material findings, review exact diff, local commit, updated Master/handoff, Owner walkthrough/sign-off. No deploy needed for pure Lab.

P0-08 self-assessment covers handoff fields/protocol, eight-task matrix, separate gates, Group A/B, scoped kickoff/first task, preservation and local checkpoint. It does not close five ADRs or authorize code. Final checks/commit recorded in task report; G0A/G0B still NOT APPROVED; stop for Owner review.

### 10.6 Phase 4 traceability — requirement → test (P4, local evidence)

| Yêu cầu (OWN-D16-02 / §6.8) | Test (file :: hàm) | Kết quả |
|---|---|---|
| Chuẩn hoá P18 hai thứ tự, decimals 18/6, không overflow | `TradeGuardMath.t.sol` :: `test_vectors_price_*`, `testFuzz_price_isExactFloorOfDefinition`, `test_price_domainEdges_bothOrders` | PASS |
| Làm tròn rõ ràng, biên 49/50/51 và 199/200/201 | `TradeGuardMath.t.sol` :: `test_fee_49_50_51_*`, `test_fee_199_200_201_*`, `testFuzz_deviation_ceilEquivalentToCrossProduct` | PASS |
| Oracle typed errors, không giá mặc định | `MockPriceOracleAdapter.t.sol` (20 test, mỗi lỗi một test âm + một test dương) | PASS |
| Chỉ bit beforeSwap, không return-delta | `LiqSentryHook.t.sol` :: `test_hookAddress_encodesExactlyBeforeSwap_bothOrders`, `test_constructor_unminedAddress_*` | PASS |
| onlyPoolManager, UnsupportedPool | `test_directCall_beforeSwap_revertsNotPoolManager`, `test_unsupportedPool_sameHookOtherKeys_swapReverts` | PASS |
| Guard theo hướng (2 thứ tự × 2 hướng × 2 mode) | `test_withinLimit_allOrdersDirectionsModes_*`, `test_guardOutsideLimit_matrix_*` | PASS |
| Fee thực thi từ event Swap | `test_feeTiers_*`, `test_feeTierBoundary_50bps_*`, `test_guardAndTierBoundary_200bps_*`, invariant (a) | PASS |
| Oracle stale/invalid chặn swap, không chặn decrease/collect/burn | `TradeGuardLifecycle.t.sol` :: `test_staleOracle_blocksSwap_butDecreaseCollectBurnSucceed_bothOrders`, `test_invalidOracle_everyKind_neverBlocksLpExitOrEntry`; invariant (c), (e); Anvil `p4_run.sh` | PASS |
| Lifecycle LP trên hooked pool + unauthorized | `test_lifecycle_mintSwapIncreaseDecreaseCollectBurn_hookedPool_bothOrders`, `test_unauthorized_*_onHookedPool` | PASS |
| Hook không giữ token; revert nguyên tử | invariant (b), (d); `test_hookHoldsNoTokens_afterSwapsBothOrders` | PASS |
| Đường thật UR + Permit2, receipt thật | `script/local/p4_run.sh` → `out-p4/report.json` (WETH=currency0 only) | PASS |
| Giới hạn được chứng minh (overshoot, TH-049, phí, decimals, MockUSDC) | `TradeGuardAdversarial.t.sol` (8 test) | PASS = giới hạn tái hiện được |

Invariant: 2 contract (hai thứ tự) × 5 invariant × 128 run × 32 depth, handler có ghost model (oracle round, P18 độc lập, tier), cổng coverage sau 32 run. Chưa có: kinh tế với kẻ tấn công là LP, gas benchmark, Anvil cho thứ tự WETH=currency1, review độc lập.

### 10.7 Phase 6 traceability — requirement → test (P6, local evidence, PASS_CANDIDATE)

Số test hiện tại (nhánh `feat/p6-indexer` sau FB-1, HEAD `c5c0842`, Anvil local, chain 31337): indexer unit 171, ABI 3, PostgreSQL 154, Anvil 120 (trước FB-1: 168 / 3 / 143 / 119); web unit 201; Lab 11/11; `script/ci/verify.sh` PASS; Playwright 102 (42 test mới ở G7 cho `/activity` và `/lab`, fake API trên cổng 8787, không Docker); forge 333. Mọi dòng dưới đây là **PASS_CANDIDATE**: tự review cùng họ mô hình (KHÔNG phải review độc lập), chưa có Owner PASS. Log chạy nằm ngoài repo ở `~/liqsentry-clean-checks/p6/`. Đường dẫn test tính từ `services/indexer/` trừ khi ghi `apps/web/`.

| Yêu cầu (FR-016..019, NFR-05..07, §9.12) | Test (file) | Kết quả |
|---|---|---|
| Fact append-only; cùng khóa khác nội dung = `LQ001`, sửa/xóa = `LQ002`; view chỉ thấy block canonical của namespace đang dùng; checkpoint chỉ qua CAS | `test/db/schema.pg.ts`, `test/db/store.pg.ts`, `test/db/api-views.pg.ts` | PASS_CANDIDATE |
| Hai vai DB: `api_reader` chỉ SELECT view, `indexer_writer` chỉ ghi fact; kiểm toán SECURITY DEFINER (`search_path` ghim); migration forward-only có checksum | `test/db/roles.pg.ts`, `test/db/definer.pg.ts`, `test/db/fixture-roles.pg.ts`, `test/db/migrate.pg.ts`, `test/db/config-tables.pg.ts` | PASS_CANDIDATE |
| ABI event lấy từ artifact forge, không viết tay; giải mã 7 event; tokenId lấy từ `salt`/`Transfer.id`, không từ topic1 | `test/abi/event-abi.test.ts`, `test/unit/decode.test.ts`, `test/unit/token-id.test.ts` | PASS_CANDIDATE |
| Ingest tiến trên Anvil thật + PostgreSQL thật: ba bộ lọc `eth_getLogs`, chia đôi range khi node từ chối vì KÍCH THƯỚC, rate limit chờ rồi hỏi lại (không chia đôi) | `test/anvil/ingest.anvil.ts`, `test/anvil/getlogs-spike.anvil.ts`, `test/anvil/bisect.anvil.ts`, `test/anvil/rate-limit.anvil.ts`, `test/unit/rpc.test.ts`, `test/unit/rpc-rate-limit.test.ts`, `test/unit/rate-limit-wording.test.ts`, `test/unit/rpc-abort.test.ts` | PASS_CANDIDATE |
| Node lỗi hoặc nói dối: không ghi nửa block, lỗi có kiểu, checkpoint đứng yên | `test/anvil/ingest-faults.anvil.ts`, `test/unit/config.test.ts`, `test/unit/bloom.test.ts` | PASS_CANDIDATE |
| Reorg (FR-017, INV-I04/I05): tổ tiên chung trong W = 64, orphan không xóa, `dataset_revision` + 1 trong MỘT transaction, `reorg_log`; fuzz seed cố định (slow node, chain ngắn lại) | `test/anvil/reorg.anvil.ts`, `test/db/rewind.pg.ts`, `test/db/reorg-retire.pg.ts`, `test/anvil/reorg-fuzz.anvil.ts`, `test/unit/chain-link.test.ts`, `test/anvil/reorg-spike.anvil.ts` | PASS_CANDIDATE |
| Node chậm KHÔNG phải reorg (`node_behind`); `head_regressed` chỉ chain 31337 sau K = 3 poll liên tiếp mà head của node KHÔNG tăng; node chậm đang đuổi kịp không bị rewind (FB-1 B1-01) | `test/anvil/node-behind.anvil.ts` | PASS_CANDIDATE |
| Vòng lặp worker, dừng sạch theo tín hiệu, `RESYNC_REQUIRED`, `retire-namespace --confirm` (chỉ vai writer, chỉ khi cần) | `test/unit/loop.test.ts`, `test/anvil/loop.anvil.ts`, `test/anvil/bin-worker.anvil.ts`, `test/anvil/retire.anvil.ts` | PASS_CANDIDATE |
| API chỉ-đọc: 12 route GET, mỗi request một snapshot `REPEATABLE READ READ ONLY`, `meta` đủ (tuổi worker, lag không bao giờ 0), "không thấy" chỉ khi index đầy đủ | `test/db/api-db.pg.ts`, `test/db/api-routes-pools.pg.ts`, `test/db/api-routes-pos.pg.ts`, `test/db/api-routes-time.pg.ts`, `test/unit/api-meta.test.ts`, `test/anvil/api-e2e.anvil.ts` | PASS_CANDIDATE |
| API dưới đầu vào độc hại: kiểm đầu vào một module + fuzz seed cố định, giới hạn kích thước/thời gian, CORS một origin (mặc định cổng web 5317), rate limit theo TCP peer, lỗi không lộ SQL/đường dẫn/stack | `test/db/api-http-bad.pg.ts`, `test/unit/api-validate.test.ts`, `test/unit/api-http.test.ts`, `test/unit/api-ratelimit.test.ts`, `test/unit/api-errors.test.ts`, `test/unit/api-origin.test.ts` | PASS_CANDIDATE |
| Cursor keyset gắn route, bộ lọc và `datasetRevision` (409 `STALE_CURSOR`, 400 `CURSOR_SCOPE_MISMATCH`); không ký (QĐ-3) | `test/unit/api-cursor.test.ts`, `test/db/api-routes-pos.pg.ts` | PASS_CANDIDATE |
| FB-1 B2-01/B2-02/B2-03: trang `/v1/positions` đọc theo block của cursor (Transfer/mint/đổi thanh khoản giữa hai trang không làm mất, lặp hay chen token); cursor ngoài int4/int8 = 400, fuzz 20000 cursor seed 20261126; 431/400 thô có đủ header bảo mật | `test/db/api-positions-asof.pg.ts`, `test/unit/api-cursor.test.ts`, `test/db/api-http-bad.pg.ts`, `test/unit/api-http.test.ts` | PASS_CANDIDATE |
| FB-1 B1-02..B1-05 (migration 0013): `cas_checkpoint` LQ004/LQ005/LQ006; writer chỉ INSERT `sync_state(ns)`; `audit_log` (lật `canonical` không được giải thích, rời `RESYNC_REQUIRED`; luồng reorg của worker không ghi dòng nào); TRUNCATE = LQ002 kể cả owner; giới hạn owner/superuser với replica role có test riêng | `test/db/guards-fb1.pg.ts`, `test/db/definer.pg.ts`, `test/db/schema.pg.ts` | PASS_CANDIDATE |
| Indexer không ký/gửi, API không với tới node; sender duy nhất của Lab chỉ nhận node loopback chain 31337 | `test/unit/no-signing.test.ts`, `test/unit/lab-send.test.ts` | PASS_CANDIDATE |
| Security Lab L01..L11 (FR-018): `expected` viết trong kịch bản so với `actual` đọc từ chain; chạy lại cho cùng kết quả; báo FAIL khi thế giới hoặc kỳ vọng sai; exit 0/1/2 | `test/anvil/lab.anvil.ts`, `test/anvil/lab-faults.anvil.ts`, `test/anvil/lab-cli.anvil.ts`, `test/unit/lab-cli.test.ts`, `test/unit/lab-evidence.test.ts`, `script/local/p6_lab_run.sh` | PASS_CANDIDATE (verdict của fixture, không phải chứng minh an toàn) |
| `/lab` chỉ hiển thị snapshot đã làm sạch (bỏ command, RPC, tài khoản, hash biên nhận; từ chối cây bẩn); không nút ký/gửi; không câu "an toàn tuyệt đối" | `apps/web/test/lab-snapshot.test.ts`, `apps/web/e2e/lab.spec.ts` | PASS_CANDIDATE |
| `/activity` (FR-016/017/019): client strict từ chối khóa lạ, trạng thái 409/429/503/offline riêng, node chậm ≠ lỗi dữ liệu, paging keyset theo snapshot, không số liệu giả | `apps/web/test/api-schema.test.ts`, `apps/web/test/api-client.test.ts`, `apps/web/test/api-paging.test.ts`, `apps/web/test/api-status.test.ts`, `apps/web/test/activity-model.test.ts`, `apps/web/test/route.test.ts`, `apps/web/e2e/activity.spec.ts`, `apps/web/e2e/activity-ux.spec.ts` | PASS_CANDIDATE |
| API thật khớp schema strict và fixture của web (mọi route, cả 404/400/409); đổi tên một khóa fixture thì test đỏ | `test/db/web-contract.pg.ts` (18 test) | PASS_CANDIDATE |
| CI: `indexer.yml` (typecheck, unit, PostgreSQL) và `indexer-anvil.yml` (build lạnh theo bước, `test:abi`, `test:anvil`, Lab, snapshot làm sạch); `script/ci/verify.sh` không đổi | `.github/workflows/indexer.yml`, `.github/workflows/indexer-anvil.yml` | `indexer-anvil.yml` CHƯA chạy trên GitHub: chỉ replay từng bước trên máy dev (out/ có sẵn), chưa kiểm bằng actionlint |

**Chưa có / ngoài phạm vi P6 hiện tại:** chạy hai workflow trên GitHub; Lighthouse Accessibility cho `/activity` và `/lab` (bước tay của Owner, Easy/Expert × VI/EN); review độc lập bằng họ AI khác; ràng buộc DB cho `head_regressed` và rate limit sau reverse proxy (P7); oracle thật, nhiều pool, Sepolia; chỉ số "swap bị chặn" (không thể lập chỉ mục, §9.12.2 mục 4).

## 11. Decision Register & Current Project Status

### 11.1 Sổ quyết định Owner (đã quyết và đang chờ)

**Ba tầng cho dòng còn mở** *(P7-F5D, 16/12/2026)*. **MỞ DO CHỌN**: dự án cố ý để mở, kèm lý do. **CẦN CHO MAINNET**: bản demo testnet chạy được mà không cần đóng, nhưng phải đóng trước khi có tiền thật. **CHỜ OWNER QUYẾT**: cần một quyết định Owner, ghi rõ là quyết định gì. Một dòng mở có lý do là điều dự án giữ có chủ đích, cùng tinh thần với §11.30 (a) và (e) và câu `Not audited.` trong README, không phải việc bị quên. Bảng "Dòng còn mở" ngay sau bảng chính ghi lý do, tầng và việc để đóng của từng dòng; nó chỉ mô tả, không đóng dòng nào.

Bảng gồm cả dòng đã quyết lẫn dòng còn chờ; cột Trạng thái cho biết dòng nào thuộc loại nào (DECIDED/CHẤP NHẬN/Owner quyết định… là đã quyết; PENDING/OPEN/PROPOSED/NEEDS_OWNER_DECISION là còn chờ). *(v2.48, P7-6c-13: chỉ đổi tiêu đề và thêm câu này; nội dung các dòng giữ nguyên.)*

**ACCEPTED AS BUILT** *(P7-F5D, 16/12/2026)*: Owner đã nghiệm thu hành vi được giao qua một phase PASS hoặc qua việc duyệt deploy, nên quyết định nằm trong phần giao đó được chấp nhận ĐÚNG NHƯ ĐÃ DỰNG. Nó KHÔNG có nghĩa là lý do thiết kế đã được review độc lập, và KHÔNG làm yếu §11.30 (a) hay (e). Mỗi dòng mang trạng thái này phải dẫn phase PASS hoặc bằng chứng deploy cụ thể, kèm ngày. Một dòng chỉ được giao một phần thì ghi rõ phần nào ACCEPTED AS BUILT, phần nào còn mở. **NGOÀI PHẠM VI** là quyết định Owner không làm việc đó trong dự án này, kèm lý do. Cả hai là trạng thái đã quyết.

| ID | Nội dung | Trạng thái |
|---|---|---|
| DOC-01 | Dùng **duy nhất `LIQSENTRY_MASTER_SPEC.md`** làm đặc tả xuyên suốt | Owner yêu cầu; quy tắc quản lý tài liệu có hiệu lực |
| P0-D01 | Tên thương hiệu LiqSentry, tên miền/trademark | **NGOÀI PHẠM VI (Owner 16/12/2026, P7-F5D).** Lý do của Owner: "Đây là dự án portfolio chạy trên subdomain miễn phí, không dùng thương mại. Xác minh tên miền và trademark là điều kiện cần nếu sau này dùng tên này để kinh doanh, không phải việc của bản demo testnet." *(Trước đó: PROPOSED.)* |
| P0-D02 | Phong cách FE, ngôn ngữ, tokens | Ngôn ngữ + chế độ hiển thị: **Owner quyết định 18/11/2026** (Vietnamese-first + nút EN; công tắc Dễ hiểu/Chuyên sâu, mặc định Dễ hiểu; §3.M, v2.39). Palette/tokens: **ACCEPTED AS BUILT (Owner 12/12/2026, xác nhận lại 16/12/2026, P7-F5E)**: bảng màu P7-D4 (`apps/web/src/styles/tokens.css`, `docs/design/TOKENS.md`) vào `main` qua merge PR #28 (`4052059`, 12/12/2026); Owner xem trang chạy thật sau merge. Không có commit nào đổi `tokens.css` hay `TOKENS.md` sau `4052059`. Dòng P7-D4 "chưa Owner PASS" trong `CHANGELOG.md` là log đã đóng, giữ nguyên chữ. *(Trước đó: Palette/tokens: PROPOSED.)* |
| P0-D03 | Default slippage, deadline, quote expiry | Slippage: DECIDED theo code (Owner 02/12/2026, v2.47, §11.35): mặc định 0,5% (50 bps); Swap 0,1–5% (10–500 bps), Liquidity 0,05–5% (5–500 bps); cấm 0; > 1% cảnh báo; > 5% từ chối; tối đa 2 chữ số thập phân; SDK chặn cứng > 10%. Deadline 300 s: DECIDED (Owner 18/11/2026, v2.40). Quote expiry: 60 s theo đồng hồ trình duyệt (p5fix-07), **Owner CHẤP NHẬN 16/12/2026** (§11.34 backlog mục 3; lý do ở `THREAT-MODEL.md` mục 6). *(P7-F5D, 16/12/2026: trước đó ô này ghi "Quote expiry: PROPOSED", lệch §11.34.)* |
| P0-D04 | Oracle mock/Chainlink, age/deviation, access policy | **ĐÃ ĐÓNG (Owner 16/12/2026, P7-F5a, §0.5):** feed Chainlink ETH/USD thật qua `ChainlinkOracleAdapter`, `maxAge` 7200 s, `maxDeviationBps` 200 (M = 200 bps, Owner giữ 18/11/2026); adapter không có hàm admin (test `test_adminSelectors_absent_noFallback` trong `test/tradeguard/ChainlinkOracleAdapter.t.sol`); bằng chứng `docs/evidence/p7/sepolia-deploy-2026-12-03.txt` mục 2. *(P7-F5D, 16/12/2026: trước đó ô này ghi PENDING, lệch §0.5.)* |
| P0-D05 / DEC-04 | Dynamic fees; trước/sau swap; permission flags. DEC-04 (§2.10, “direction policy OPEN”) được giải quyết cùng mục này | **Owner quyết định qua chat 17/11/2026:** fee theo ADR-0003 Option B (improving 10 bps mọi độ lệch, worsening theo tier 10/30/60, worsening > M bị chặn), triển khai p4-13 `b0bc8d3`; tier 60 bps giữ làm dự phòng khi M > 200 (v2.38: thuộc hiệu chỉnh fee môi trường thật của P7; code giữ nguyên); chưa đổi M (200). Permission flags giữ beforeSwap-only. Kinh tế TH-024 vẫn OPEN; ADR-0003 ACCEPTED (Owner 18/11/2026) — phạm vi P4/Anvil; phần P7 (hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật)) vẫn PROPOSED; P4 PASS (Owner 18/11/2026, điều kiện trước P7 §11.30) |
| P0-D06 | Local `eth_call` vs Sepolia revert tx evidence | DECIDED (v2.48; chỉ thị Owner P7-6c-12, 10/12/2026): bằng chứng chính là `eth_call` tại một block, không phải tx revert on-chain; FR-022 |
| P0-D07 | Confirmations, canonical chain, rollback window | **ACCEPTED AS BUILT cho testnet (Owner 16/12/2026, P7-F5F G1).** Indexer: C hiệu dụng = 0 (worker không có tham số độ sâu xác nhận; mỗi lượt đọc `eth_blockNumber` và ghi tới đầu chuỗi, `services/indexer/src/ingest/worker.ts:131-137`), W = 64 (`worker.ts:55`, `:88`); reorg sâu tới W tua lại với `canonical = false` và revision + 1 (`worker.ts:127`; test `services/indexer/test/db/rewind.pg.ts:43`), sâu hơn W là `RESYNC_REQUIRED` (`worker.ts:128`). Lý do của Owner, nguyên văn: "Chấp nhận C hiệu dụng = 0 và W = 64 cho bản demo testnet. Lý do: indexer chỉ phục vụ hiển thị lịch sử và hoạt động; kế hoạch swap và LP đọc số dư cùng allowance từ RPC chứ không từ indexer, nên một dòng indexer sai không đổi calldata; reorg sâu tới W được tua lại tự động với canonical = false và revision + 1, có test ở services/indexer/test/db/rewind.pg.ts. Worker không có tham số độ sâu xác nhận, nên thêm độ trễ phải sửa mã worker: đó là việc cần cho mainnet, không phải việc của bản demo. Spec §9.4 thiết kế worker chờ lùi C_IDX block sau đầu chuỗi còn worker đã dựng thì không — chỗ lệch này ghi ở TM-NEW-06." Web: chờ mặc định một xác nhận của viem (`apps/web/src/app/executor.ts:133` không truyền `confirmations`); chỉ CONFIRMED khi receipt có status success (`:134`); thiếu receipt là UNKNOWN, không tự gửi lại (`:143`). Lý do của Owner, nguyên văn: "Chấp nhận mặc định một xác nhận của viem cho bản demo testnet. Lý do: app chỉ coi là xong khi có receipt đã mine với status success, không bao giờ chỉ dựa vào hash; thiếu receipt thì trạng thái là UNKNOWN và app không bao giờ tự gửi lại. Trên testnet không có giá trị thật, chờ thêm block chỉ làm người thử demo đợi lâu hơn mà không đổi được gì. Một bản mainnet phải chọn số xác nhận cụ thể." Giá trị đang chạy trên host không ghi trong repo: `render.yaml` không đặt `LIQSENTRY_WINDOW`, nên W = 64 là mặc định của code. Việc cho mainnet (thêm độ sâu xác nhận vào worker, chọn số xác nhận cụ thể cho web) ghi ở `THREAT-MODEL.md` mục 9 và hai dòng TM-NEW-06, TM-NEW-09; dòng này không còn ở bảng dòng còn mở. *(Trước đó: PENDING.)* |
| P0-D08 | Local docs Git checkpoint, remote CI G0B | TASK-SCOPED AUTHORIZED: P0-05..08 được cấp riêng local docs branch/commit. Remote, scaffold và CI **đã có**: scaffold Foundry từ P0-09 (v2.8, §0.4); Owner cấp quyền tạo repo GitHub và push, CI hosted chạy lần đầu ở §11.19 (HOSTED_CI_PASS); từ đó CI chạy trên mọi PR (`.github/workflows/`). **G0B: ĐÃ ĐÓNG, bị thay thế (Owner 16/12/2026, P7-F5E).** G0B là cổng của giai đoạn lập kế hoạch (skeleton + smoke CI + Owner duyệt trước Phase 1); từ đó P4 PASS 18/11/2026, P5 PASS 19/11/2026, P6 PASS 02/12/2026 và deploy Sepolia 03/12/2026 đã diễn ra. PROJECT STATUS mục Decisions and security sửa theo. *(Trước đó: G0B: Owner chưa duyệt (`G0B_OWNER_APPROVED=false`), vẫn PENDING.)* *(P7-F5D, 16/12/2026: trước đó ô này ghi "remote/scaffold/CI/G0B vẫn PENDING", lệch §11.19.)* |
| P0-D09 | Official dependency version pin / Permit2 path | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** qua deploy Sepolia 03/12/2026: Owner ký cả ba đợt A/B/C bằng ví của mình (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`, 11/11 tx thành công) từ source đóng băng ở `216b3ff` (`docs/deploy/freeze-manifest.md`: forge 1.7.1, solc 0.8.26, optimizer 200 runs); mã hook và adapter khớp digest sha256 đóng băng (`docs/evidence/p7/sepolia-checks-2026-12-03.txt`). Chỗ lệch giữa ADR-0001/0005 và cái đang chạy: §8.1.1, §8.5.4 (P7-F5E G4). *(Trước đó: PENDING.)* |
| ARC-D01 | Source graph/compiler/EVM tại §6.1/§8.1; liên kết P0-D09/ADR-0001/0005 | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**, cùng bằng chứng với P0-D09: source graph, compiler và EVM đã build, đóng băng ở `216b3ff` (`docs/deploy/freeze-manifest.md`) và deploy Sepolia 03/12/2026, Owner ký ba đợt A/B/C; digest mã hook và adapter khớp. Chỗ lệch giữa ADR-0001 và cái đang chạy: §8.1.1 (P7-F5E G4). *(Trước đó: PROPOSED / chưa build hoặc Owner duyệt.)* |
| ARC-D02 | Canonical price/domain/math và app amount cap §6.5/6.8 | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** theo ADR-0002: quy ước giá/domain/math ACCEPTED cho P4 từ 18/11/2026; phần P7 chấp nhận đúng như đã dựng trên Sepolia (Chainlink ETH/USD qua adapter, decimals 8, `maxAge` 7200 s, M = 200 bps); chỗ lệch (M chưa được đo chặn nhầm) ở §8.2.6. *(Trước đó: OPEN / ADR-0002.)* |
| ARC-D03 | Oracle address/age/deviation/decimals/bounds/updater §6.8 | **ĐÃ ĐÓNG cùng P0-D04 (Owner 16/12/2026, P7-F5E).** Oracle là feed Chainlink ETH/USD qua `ChainlinkOracleAdapter`, `maxAge` 7200 s, M = 200 bps (P0-D04); dự án không giữ updater nào: Chainlink tự cập nhật feed, và adapter không có hàm admin (`test_adminSelectors_absent_noFallback` trong `test/tradeguard/ChainlinkOracleAdapter.t.sol`). Phần decimals/provenance của feed đi theo phần P7 của ADR-0002 (dòng ARC-D02). *(Trước đó: OPEN / P0-D04.)* |
| ARC-D04 | Approval cap/expiry/revoke và exact-input consumption/settlement §6.5/6.6 | **ACCEPTED AS BUILT cho testnet (Owner 16/12/2026, P7-F5E)** theo ADR-0004 (§8.4.4). **Vẫn mở cho mainnet**: hạn Permit2 600 s dài hơn deadline 300 s: Owner giữ cho testnet, CHẤP NHẬN CÓ LÝ DO (16/12/2026, P7-F5F G1; lý do nguyên văn ở §8.4.4 dòng 1; `THREAT-MODEL.md` TM-NEW-08), chính sách hạn cho mainnet quyết ở dòng này cùng review độc lập; web không có đường thu hồi (TM-NEW-07); không về 0 trước khi đặt cap: cách ghi đè thẳng hỏng với token không chuẩn bắt về 0 trước (lý do Owner, §8.4.4 dòng 2, P7-F5F G1); chưa có review độc lập (§11.30 (a), (e)). *(Trước đó: OPEN / ADR-0004; cần executable proof.)* |
| ARC-D05 | LP bounds, net-credit increase, operator/beneficiary và close/collect §6.7 | **ACCEPTED AS BUILT cho testnet (Owner 16/12/2026, P7-F5E)** theo ADR-0004 (§8.4.4) và P5 PASS 19/11/2026. **Vẫn mở cho mainnet**: chính sách operator/người nhận của vị thế LP chưa được Owner chọn cho tiền thật. *(Trước đó: OPEN / P3/P5.)* |
| ARC-D06 | Before-only vs afterSwap, permissions và optional event §6.8 | **DECIDED (Owner 16/12/2026, P7-F5E): chỉ `beforeSwap`.** Bằng chứng: ADR-0002 ACCEPTED 18/11/2026 ("TradeGuard chỉ `beforeSwap`", dòng Status §8.2); P0-D05 "Permission flags giữ beforeSwap-only"; §11.30 mục 1; hook Sepolia `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` có địa chỉ & 0x3FFF = 0x0080, chỉ cờ beforeSwap (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`). Event tùy chọn của §6.8.6 không được dựng: `src/tradeguard/LiqSentryHook.sol` không khai báo event nào; ghi nhận đúng như đã dựng. *(Trước đó: OPEN / ADR-0002.)* |
| ARC-D07 | Fee tiers/direction/incentives §6.8.4 | **ACCEPTED AS BUILT cho testnet (Owner 16/12/2026, P7-F5E)** theo ADR-0003 (§8.3.6): Option B chạy trên Sepolia. **Vẫn mở cho mainnet**: chưa hiệu chỉnh fee với thanh khoản thật; TH-024 OPEN (§11.30 (c)). *(Trước đó: OPEN / P0-D05/ADR-0003.)* |
| ARC-D08 | C/W, canonical DB/cursor/attribution/metrics §6.9/§9 | OPEN / P0-07 design candidate; B07-D01..04 await Owner. *(P7-F5D, 16/12/2026: **một phần ACCEPTED AS BUILT** qua P6 Owner PASS 02/12/2026 (§11.35, merge PR #7 `f32b38f`, Anvil 31337): canonical DB là VIEW trên fact chỉ-thêm + cờ `canonical` (Owner QĐ-3, §9.12.2 mục 1), cursor keyset không ký, không hết hạn (QĐ-3, §9.12.2 mục 2), C_IDX = 0 và W = 64 trên Anvil (Owner QĐ-4, §9.12.2 mục 6). **Còn mở:** C/W cho Sepolia (§9.12.2 mục 6 ghi là quyết định P7, chưa làm; repo không ghi giá trị đang chạy trên host) và phương pháp attribution/metrics; xem B07-D01, B07-D04.)* *(P7-F5F G1, 16/12/2026: **ĐÃ ĐÓNG**. C/W cho Sepolia ACCEPTED AS BUILT cho testnet (Owner 16/12/2026): C hiệu dụng = 0, W = 64; lý do nguyên văn ở dòng P0-D07. Phương pháp attribution/metrics còn mở và được theo dõi ở dòng B07-D01..04 (B07-D04), nên dòng này không còn phần riêng nào mở.)* |
| ARC-D09 | UI defaults/TTL/SDK/confirmation/lifecycle copy §6.10 và §3.L | **ĐÃ ĐÓNG: ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5G G1)**; ghi chú cuối ô. *(Trước đó: OPEN / P0-06 design candidate; Owner choices và executable proof vẫn pending.)* *(P7-F5D, 16/12/2026: riêng phần **confirmation** là **ACCEPTED AS BUILT trên Anvil** qua P5 Owner PASS 19/11/2026 (§11.34, HEAD `655d29e`): giao dịch chỉ CONFIRMED khi có receipt đã mine với status success (`apps/web/src/app/txMachine.ts`, chú thích đầu file); xác nhận rủi ro HIGH là quyết định Owner 02/12/2026 (§11.35). **Còn mở:** số confirmation cho Sepolia (P0-D07, FE-D07). Phần defaults/TTL/SDK/lifecycle của dòng này không đổi ở P7-F5D.)* *(P7-F5F G1, 16/12/2026: số confirmation cho Sepolia **ACCEPTED AS BUILT cho testnet** (Owner 16/12/2026): mặc định một xác nhận của viem; lý do nguyên văn ở dòng P0-D07. Defaults đã quyết (P0-D03), SDK đã quyết (OWN-D16-04). Owner giao đóng ARC-D09, nhưng lý do Owner chỉ nói về số xác nhận; phần lifecycle copy (cancel/error copy/accessibility, §6.10) chưa có lời Owner, nên phần đó **giữ mở, chờ Owner**: P5 PASS (§11.34) có phủ phần đó không.)* *(P7-F5G G1, 16/12/2026: phần lifecycle copy (cancel/error copy/accessibility, §6.10) **ACCEPTED AS BUILT (Owner 16/12/2026)**. Lý do Owner, nguyên văn: "Phủ bởi hai lần nghiệm thu. P5 PASS 19/11/2026 nghiệm thu frontend, gồm cả chữ hủy và chữ lỗi đang chạy. Phần tương phản và accessibility được đo ở P7-D, và ngày 12/12/2026 tôi xem trang thật rồi chốt giao diện. Hai lần đó phủ trọn phần copy của dòng này." Đối chiếu repo ở `354e03b`. **Chữ hủy:** chữ "hủy" đang chạy là từ chối trong ví TRƯỚC khi gửi: `tx.REJECTED` "Đã từ chối trong ví — không có gì được gửi" / "Rejected in the wallet — nothing was sent" (`apps/web/src/i18n/strings.ts:215-229`, cùng `tx.UNKNOWN` dặn không gửi lại mù quáng); app không có hủy hay tăng tốc sau broadcast (§3.L.7: "Không tự gửi speed-up/cancel"), nút `wallet.cancel` (`strings.ts:98`) là hủy kết nối ví, không phải hủy giao dịch. **Chữ lỗi:** `wallet.err.*` VI/EN (`strings.ts:106-117`), `apps/web/src/i18n/strings-guard-errors.ts`; có ở HEAD P5 `655d29e` (p5fix-03 `9bf79fc`, p5fix-06 `ffb84c4`). **Test:** `apps/web/test/wallet-errors.test.ts:11`, `apps/web/test/app.test.ts:37-51`, `:182-233`, `apps/web/e2e/wallet-errors.spec.ts`, `apps/web/e2e/known-errors.spec.ts`. **Accessibility, chỉ có đúng chừng này trong repo:** Lighthouse Accessibility 6/6 trang ở P5 PASS, chạy khi CHƯA kết nối ví (§11.34); số đo tương phản P7-D4A trong `docs/design/TOKENS.md:39` (đỏ 4.94:1 trên `#232820`, 5.61:1, 6.05:1) và `CHANGELOG.md:16`; vài test tên truy cập/aria (`apps/web/test/lp-add-labels.test.ts:41-49`, `apps/web/e2e/activity-ux.spec.ts:74`, `:84-85`, `:112`); Owner xem trang thật 12/12/2026 ghi ở dòng P0-D02. Script và log đo tương phản nằm NGOÀI repo (`~/liqsentry-clean-checks/p7/p7-d/`); Lighthouse khi đã kết nối ví chưa chạy (hạng mục backlog Owner chấp nhận ở P7-F5a). Không có kiểm tra WCAG đầy đủ hay review accessibility độc lập; câu "phủ trọn" đúng cho phần copy, phần accessibility dựa vào đúng các bằng chứng vừa kể. **ARC-D09 đóng trọn.**)* |
| ARC-D10 | Gate/evidence alignment và permissions cho Git/spike/remote/on-chain | **ĐÃ ĐÓNG (Owner 16/12/2026, P7-F5E)**: tiền đề của dòng (quyền của P0-05..08 chỉ là local docs Git) đã được thay bằng mô hình cấp quyền theo từng task trong `AGENTS.md` mục "Điều cấm"; code, push (§11.19) và deploy Sepolia 03/12/2026 đều được cấp riêng theo task. *(Trước đó: OPEN; tasks P0-05..08 cấp riêng local docs Git, không mở spike/code/remote/on-chain hoặc G0A/G0B.)* |
| SEC-O01..09 | P0-04 security proof/decision queue §7.11; liên kết các ARC/Owner/ADR IDs hiện có, không tạo policy đã duyệt | OPEN / PROPOSED; chờ Owner disposition và tests ở phase liên quan |
| ADR-0001..0005 | Năm proposed technical decisions và Owner queue §8.1..8.9, traceability §8.7/readiness §8.8 | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** cả năm ADR. Mỗi ADR có mục "Thực tế đã dựng (P7-F5E, 16/12/2026)" liệt kê từng chỗ lệch và cách xử lý: ADR-0001 §8.1.1, ADR-0002 §8.2.6, ADR-0003 §8.3.6, ADR-0004 §8.4.4, ADR-0005 §8.5.4; văn bản ADR gốc giữ nguyên. Hạn Permit2 600 s so với "hạn = deadline" của ADR-0004: Owner giữ 600 s, CHẤP NHẬN CÓ LÝ DO (16/12/2026, P7-F5F G1, §8.4.4 dòng 1); chính sách cho mainnet ở dòng ARC-D04. *(Trước P7-F5F: "Một chỗ lệch còn chờ Owner: hạn Permit2 600 s so với "hạn = deadline" của ADR-0004, theo dõi ở dòng ARC-D04.")* Chưa có ADR nào REJECTED. *(Trước P7-F5E G4, ô này ghi: ADR-0001 PROPOSED; ADR-0002 ACCEPTED (Owner 18/11/2026) phạm vi P4/Anvil, phần P7 PROPOSED; ADR-0003 như ADR-0002; ADR-0004 PROPOSED; ADR-0005 PROPOSED.)* |
| FE-D01..09 | Existing visual/default/freshness/impact choices và LP/confirmation/job persistence/dependency follow-up §3.K/§3.L.14 | PROPOSED / OPEN; Owner chưa duyệt. *(P7-F5D, 16/12/2026, đối chiếu ACCEPTED AS BUILT: **một phần ACCEPTED AS BUILT** qua P5 Owner PASS 19/11/2026 (§11.34, HEAD `655d29e`, Anvil 31337). FE-D02: đã DECIDED (P0-D03). FE-D03: dựng là stale sau 3 block hoặc 60 s (`QUOTE_LIMITS` trong `apps/web/src/app/swap.ts`, p5fix-07 `21250b9`; đồng hồ trình duyệt Owner CHẤP NHẬN 16/12/2026), không phải đề xuất 20 s của §3.K. FE-D04: tiếng Việt mặc định + nút EN (Owner quyết 18/11/2026, P0-D02; VI/EN nằm trong P5 PASS). FE-D06: slippage LP mặc định 0,5%, 0,05–5% (P0-D03), preset dải giá ±1%/±5%/±20% + tự nhập, mặc định ±5% (`apps/web/src/features/liquidity/MintForm.tsx`). FE-D08: web không lưu job đang chờ; `localStorage` chỉ giữ chế độ hiển thị và ngôn ngữ (`apps/web/src/i18n/prefs.ts`). FE-D05: web không hiện con số price impact nào, nên không có số bịa; nhãn "unavailable" không được dựng vì không có ô đó. **Còn mở:** FE-D01 (dark-only là as built: `apps/web/index.html` có `color-scheme` dark; palette đang chạy là P7-D4, CHANGELOG ghi "chưa Owner PASS", xem P0-D02); FE-D07 (as built trên Anvil như ARC-D09; số confirmation Sepolia mở theo P0-D07); FE-D09 (as built: pin chính xác + lockfile, chỉ React, react-dom, viem trong `dependencies` của `apps/web/package.json`, §11.28; review bảo mật dependency chưa có).)* *(P7-F5D, 16/12/2026: bỏ câu "no executable FE proof", sai từ WP-3/P5: web có test `node --test` (`apps/web/test/`) và e2e Playwright (`apps/web/e2e/`), P5 Owner PASS 19/11/2026 ở §11.34. Trạng thái quyết định không đổi.)* *(P7-F5E G1, 16/12/2026: phần palette của FE-D01 **ACCEPTED AS BUILT** cùng P0-D02 (Owner 12/12/2026, xác nhận lại 16/12/2026); dark-only như đã dựng. Còn mở: FE-D07 và FE-D09.)* *(P7-F5F G1, 16/12/2026: FE-D07 **ACCEPTED AS BUILT cho testnet** (Owner 16/12/2026): một xác nhận, mặc định của viem; lý do nguyên văn ở dòng P0-D07. Còn mở: FE-D09 (review bảo mật dependency, đi cùng review độc lập của §11.30 (a)).)* |
| B07-D01..04 | Confirmation/recovery/retention, operational bounds, dependency pins và attribution/cursor policy §9.11 | **ĐÃ ĐÓNG: ACCEPTED AS BUILT cho testnet (Owner 16/12/2026, P7-F5G G2)**; ghi chú cuối ô. *(Trước đó: OPEN / OWNER_DECISION_REQUIRED.)* *(P7-F5D, 16/12/2026, đối chiếu ACCEPTED AS BUILT: **một phần ACCEPTED AS BUILT** qua P6 Owner PASS 02/12/2026 (§11.35, merge PR #7 `f32b38f`, Anvil 31337); số liệu dựng ở §9.12.2. B07-D01: C_IDX = 0, W = 64 trên Anvil (Owner QĐ-4), block bị reorg đánh `canonical = false`, không xóa (§9.12.1). B07-D02: retry rate-limit N = 4 (1, 2, 4, 8 s, trần 30 s), statement timeout API 3 s, rate 60/phút burst 10, pool 5 (§9.12.2 mục 6, `services/indexer/README.md`). B07-D03: Node 24, `pg` 8.23.1, `viem` 2.57.13 pin chính xác, PostgreSQL 17.12 (§9.12.2 mục 5). B07-D04: cursor keyset gắn route, bộ lọc và `datasetRevision`, không ký, không hết hạn (Owner QĐ-3, §9.12.2 mục 2). **Còn mở:** C/W, retention, pruning và backfill cho Sepolia (§9.12.2 mục 6: quyết định P7, chưa làm; repo không ghi giá trị đang chạy trên host); `LIQSENTRY_TRUSTED_PROXY_HOPS` trên Render ("quyết định mở", `docs/deploy/RUNBOOK-P7-5-HOSTING.md`); chính sách credential/hosting Render + Neon (P7 chưa có Owner PASS); phương pháp attribution/metrics (swap bị chặn là `unavailable`, §9.12.2 mục 4).)* *(P7-F5D, 16/12/2026: bỏ câu "no runtime proof", sai từ P6: indexer có test chạy với Postgres và Anvil (`services/indexer/test/`), P6 Owner PASS 02/12/2026 ở §11.35, và chạy hosted cho Sepolia (`docs/deploy/RUNBOOK-P7-5-HOSTING.md`). Trạng thái quyết định không đổi.)* *(P7-F5F G1, 16/12/2026: phần C/W cho Sepolia (B07-D01) **ACCEPTED AS BUILT cho testnet** (Owner 16/12/2026): C hiệu dụng = 0, W = 64; lý do nguyên văn ở dòng P0-D07. Còn mở: retention, pruning và backfill cho Sepolia; `LIQSENTRY_TRUSTED_PROXY_HOPS` trên Render; chính sách credential/hosting Render + Neon; phương pháp attribution/metrics.)* *(P7-F5G G2, 16/12/2026: bốn phần còn lại **ACCEPTED AS BUILT cho testnet (Owner 16/12/2026)**; dòng đóng trọn. Đối chiếu repo ở `867b333`. **(1) Retention, pruning, backfill.** Lý do Owner, nguyên văn: "Không có chính sách retention. Database ở gói miễn phí sẽ đầy dần theo thời gian. Đây là bản demo portfolio, không phải dịch vụ được vận hành, nên chấp nhận. Một bản mainnet cần chính sách retention và backfill thật." Repo: khớp, và chặt hơn: 0 kết quả `retention|prune|backfill` trong `services/indexer/src`, `db`, `scripts`; các bảng sự kiện và `audit_log` là append-only, trigger từ chối UPDATE/DELETE theo dòng và TRUNCATE theo câu lệnh (`services/indexer/db/migrations/0013_fb1_guards.sql:88`, `:129-144`), nên không vai ứng dụng nào xóa được dòng. "Backfill" đang dựng chỉ là worker chạy bù từ checkpoint sau khi ngủ (`docs/deploy/RUNBOOK-P7-5-HOSTING.md` mục 9); RPC công khai có thể đã cắt lịch sử (4444, `THREAT-MODEL.md` TM-NEW-03). **(2) `LIQSENTRY_TRUSTED_PROXY_HOPS`.** Lý do Owner, nguyên văn: "Chấp nhận giá trị đang chạy. Rate limit của API nằm trong bộ nhớ và chỉ có một instance đọc-only phục vụ (TH-038), nên độ chính xác của IP sau proxy gần như không đổi được gì. Một bản mainnet cần rate limit ở biên, và khi đó số proxy hop mới quan trọng." Repo: giá trị gửi lên là `0` (`render.yaml:42-43`; mặc định `services/indexer/src/hosted/plan.ts:155-162`; RUNBOOK mục 9); giá trị thật trên host không có trong repo vì dịch vụ Render được tạo bằng tay (đầu `render.yaml`). TH-038 khớp (`THREAT-MODEL.md` §6). **Sắc thái, theo repo:** với 0 sau một proxy, khóa rate-limit là địa chỉ của proxy, nên MỌI người dùng chung MỘT bucket (burst 10, rồi 60/phút, mặc định ở `services/indexer/src/bin/api.ts:43`; `services/indexer/README.md` mục "Hosting behind a reverse proxy"): một client gọi dồn có thể làm mọi người khác nhận 429. Đó là ảnh hưởng tới tính sẵn sàng của API đọc, không đổi calldata hay kiểm tra an toàn nào; câu "gần như không đổi được gì" chỉ đúng cho độ chính xác của IP. **(3) Credential và hosting Render + Neon.** Lý do Owner, nguyên văn: "Chấp nhận hiện trạng. Một chủ sở hữu duy nhất giữ toàn bộ credential, không có lịch xoay vòng, không có chia quyền. Cách vận hành thật được ghi ở RUNBOOK. Một bản mainnet cần chính sách xoay vòng và phân quyền thật." Repo: bí mật chỉ ở ô bí mật của Render (RUNBOOK:7), Owner tự đặt mật khẩu và giữ trong trình quản lý mật khẩu (RUNBOOK:79-81), không có lịch xoay vòng; khi bỏ dịch vụ thì `NOLOGIN`/xóa theo thứ tự ở RUNBOOK:267. **Sắc thái, theo repo:** "không có chia quyền" chỉ đúng ở mức NGƯỜI (một người giữ hết); ở mức database có ba vai tách quyền: owner, `indexer_writer` (worker ghi) và `api_reader` (API chỉ đọc) (RUNBOOK:41-42; AS-7 trong `THREAT-MODEL.md`). **(4) Phương pháp metrics.** Lý do Owner, nguyên văn: "Chấp nhận. Dự án không định nghĩa phương pháp metrics nào ngoài những con số API tự báo. Một bản demo không cần SLO. Một bản mainnet cần." Repo: khớp. API chỉ tự báo số của nó, kèm chuỗi `methodology` trong `meta` (`services/indexer/src/api/meta.ts:85`): volume là tổng tuyệt đối, không USD/TVL/APY (`services/indexer/src/api/routes/pools.ts:32`), swap bị chặn và độ lệch là `unavailable` (§9.12.2 mục 4), `lagBlocks`/`ageSeconds` ở `/v1/sync`; 0 kết quả `prometheus|/metrics|SLO`. **Sắc thái:** B07-D04 còn gồm attribution, lý do Owner không nhắc tới; attribution đã dựng (vai `eventSender`, `txFrom`, `owner`, `locker` kèm `methodology.matchRoles`, `services/indexer/src/api/routes/misc.ts:9`, `:39-40`) và nằm trong P6 Owner PASS (§11.35, `f32b38f`), nên phần đó là ACCEPTED AS BUILT theo P6, không theo lý do này. Việc cho mainnet của bốn phần ở `THREAT-MODEL.md` §9.)* |
| A08-01..05 | Lab/gate/toolchain/install/CI/acceptance §10.3 | P0-09 explicitly AUTHORIZED limited smoke source/install/local CI; remaining gate/Phase1/ADR choices OPEN. *(P7-F5D, 16/12/2026: A08-01..05 là hàng đợi Group A của P0-08 (§10.3) để mở và nghiệm thu Phase 1, Lab AMM thuần; không phải nghiệm thu một phase Owner đã PASS, nên **không** ACCEPTED AS BUILT. Phase 1 vẫn ENGINEERING PASS_CANDIDATE, NOT OWNER_APPROVED (bảng Phase ở §11.2). Còn thiếu đúng: Owner duyệt G0A/G0B (A08-01; PROJECT STATUS mục Decisions and security ghi G0A NOT APPROVED, `G0B_OWNER_APPROVED=false`) và Owner walkthrough + nghiệm thu Phase 1 (A08-05). A08-02..04 đã bị thực tế vượt qua (toolchain ghim trong `script/ci/bootstrap.sh`, CI hosted từ §11.19) nhưng chưa có Owner ký nhận như một cổng.)* *(P7-F5E G1, 16/12/2026: phần G0B của A08-01 đã đóng, bị thay thế (xem P0-D08); G0A không đổi. Việc tách A08-05 thành ba phần (vector độc lập / Owner walkthrough / review độc lập) bị DỪNG, không ghi: bằng chứng được nêu (240 vector BigInt của test A-01, `test/tradeguard/vectors/ghost-model.json`; trang `/lab` của bản hosted, `docs/images/08-lab-evidence.png`) là bằng chứng của TradeGuard (P4), còn A08-01..05 nói về Lab AMM của Phase 1 (`src/lab`, `test/lab`). Dòng giữ mở, chờ Owner.)* *(P7-F5F G2, 16/12/2026: đối chiếu từng mục §10.3 với bằng chứng Lab AMM thật (`src/lab`, `test/lab`). **A08-01 MỘT PHẦN:** có Lab AMM thuần tách khỏi v4 (`src/lab` chỉ import `./ConstantProductMath.sol`, không import v4; profile Lab `via_ir = false`, `foundry.toml:15`), G0B đã đóng, bị thay thế (P0-D08), ADR-0001 ACCEPTED AS BUILT, ARC-D10 đã đóng; còn thiếu: G0A chưa duyệt (§10.2) và chưa có danh sách phạm vi/ngoại lệ/hoãn có Owner ký. **A08-02 MỘT PHẦN, phần lớn bị thay thế bởi thực tế đã thực hiện:** ứng viên Foundry 1.4.3 được thay bằng Foundry 1.7.1 ghim commit và STOP khi lệch (`script/ci/bootstrap.sh:11-12`, `:45-48`), solc 0.8.26/0.8.17 tải từ solc-bin ghim commit có SHA-256 (`bootstrap.sh:10`, `:71-72`), profile tất định (`foundry.toml:8-15`, seed fuzz `:37`), action CI ghim SHA (`.github/workflows/ci.yml:35`), license ở §11.18; còn thiếu: kiểm known issue của compiler (`THREAT-MODEL.md` TM-NEW-10). **A08-03 ĐỦ, bị thay thế bởi thực tế đã thực hiện — ACCEPTED AS BUILT (Owner 16/12/2026):** Lab không có dependency Solidity ngoài nào, kể cả forge-std (§11.8; `test/lab` chỉ import `src/lab` và helper cục bộ), bố cục gốc thay cho `labs/amm-math` (§11.8); Uniswap/FE/DB vào sau, ở các phase Owner giao riêng, submodule ghim theo gitlink và STOP khi lệch (`bootstrap.sh:18-37`); provenance của cả đồ thị dependency theo dõi ở TM-NEW-10, không thuộc Lab. **A08-04 ĐÃ ĐÓNG, bị thay thế bởi thực tế đã thực hiện (Owner 16/12/2026):** branch và commit cục bộ theo từng task; workflow `.github/workflows/ci.yml` (bootstrap `:44`, verify `:46`; `script/ci/verify.sh:70`, `:74` chạy `forge test` và fuzz 1024); repo riêng, push và CI hosted có Owner cho phép rõ, run 43530469624 PASS trên 0eb9f2cd gồm 3 fixture invariant của Lab (§11.19). **A08-05 MỘT PHẦN:** có vector độc lập (`test/lab/helpers/ReferenceAMM.sol:4` không gọi code sản phẩm; `test/lab/ConstantProductSecurityReview.t.sol:149-155`; `test/lab/ConstantProductMath.t.sol:14-16`, `:27-28`, `:109-117`; `test/lab/ConstantProductLiquidity.t.sol:436`), test âm/biên, fuzz, invariant trạng thái (`test/lab/ConstantProductInvariant.t.sol:91`, fixture `:115`, `:121`), seed tất định, phản ví dụ (P104-01, ca dust) và log exit ở §11.9..§11.12, §11.19; còn thiếu: Owner walkthrough và lời Owner giải thích một vector (§10.4), review độc lập (luôn MỞ, theo §11.30 (a)). "No unexplained failing test": P7-F5F không chạy `forge test` (bị cấm trong task); bằng chứng gần nhất là CI hosted và các lần verify đã ghi. Dòng vẫn mở cho A08-01, A08-02, A08-05.)* *(P7-F5G G3, 16/12/2026: **A08-01 ĐÃ ĐÓNG, bị thay thế bởi thực tế đã thực hiện (Owner 16/12/2026)**, cùng lô gic với G0B ở P7-F5E: Lab AMM có thật (`src/lab`), CI chạy test của nó (§11.19), và P4/P5/P6 đã PASS sau Phase 1; G0A và danh sách phạm vi có chữ ký không còn là cổng. **A08-02 ĐÃ ĐÓNG:** phần còn thiếu, kiểm known issue của compiler, đã làm: rà danh sách lỗi đã biết của solc do Owner cung cấp (9 lỗi) với mã của dự án (`src/tradeguard/**` via_ir đã deploy, `src/lab/**` pipeline cũ, `MockUSDC`): 8 KHÔNG ÁP DỤNG, 1 (YulOptimizerKnowledgeBaseStaleBookkeeping) KHÔNG LOẠI TRỪ ĐƯỢC BẰNG ĐỌC MÃ, 0 ÁP DỤNG ĐƯỢC; kết quả, giới hạn (danh sách có thể chưa đủ; Uniswap upstream và Permit2 chưa rà, AS-3) và cách giảm thiểu thật (hành vi quan sát được, không phải digest) ở `THREAT-MODEL.md` TM-NEW-10; bảng 9 lỗi ở báo cáo P7-F5G ngoài repo. Self-review, không phải review độc lập. **A08-05 VẪN MỞ**, đúng hai phần: (1) Owner walkthrough và lời Owner giải thích một vector (§10.4): Owner hoãn sang sau khi dự án hoàn thiện, quyết định 16/12/2026; (2) review độc lập: mở theo §11.30 (a). Dòng chỉ còn mở cho A08-05.)* |
| OWN-D16-01 | Thứ tự roadmap Option A' (audit 16/11): ổn định repo → **Phase 4 TradeGuard** → phần giá trị cao của WP-4 → P5/P7/P6. WP-1..3 đã được làm trước P4 theo các prompt Owner 15/11 (không có ghi nhận đổi thứ tự trước 16/11) | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)**: lộ trình đã chạy theo thứ tự này và được nghiệm thu qua P4 PASS 18/11/2026 (§11.30), P5 PASS 19/11/2026 (§11.34) và P6 PASS 02/12/2026 (§11.35, `f32b38f`). *(Trước đó: PROPOSED (granted for implementation by Owner prompt 16/11), chưa APPROVED.)* |
| OWN-D16-02 | Tham số P4: chỉ `beforeSwap` (không afterSwap/return-delta); `MockPriceOracleAdapter` local (không Chainlink); `maxAge`, `maxDeviationBps` immutable qua constructor, fixture 3600 s / 200 bps; fee 3 bậc ≤50→10 bps, (50,200]→30 bps, >200→60 bps (với fixture M = 200 bậc >200 không đạt được: swap worsening ngoài M bị chặn trước khi tính phí, AUD-08, §8.3), độc lập hướng (1 bps = 100 pips); ngoài M chặn worsening, cho improving; WETH(18)/MockUSDC(6) cả hai thứ tự; oracle lỗi không bao giờ chặn decrease/collect/burn | **ACCEPTED AS BUILT (Owner 16/12/2026, P7-F5E)** qua P4 PASS 18/11/2026 (OWN-D18-02, §11.30); P5 PASS 19/11/2026 và P6 PASS 02/12/2026 chạy trên các tham số này. Oracle mock là của P4; P7 dùng Chainlink (P0-D04). *(Trước đó: PROPOSED (granted for implementation, chưa phải APPROVED).)* ADR-0002/0003 ACCEPTED 18/11/2026 (Owner; trước đó PROPOSED). v2.32: phần “độc lập hướng” của fee đã được thay bằng P0-D05/DEC-04 (Option B, 17/11/2026) |
| OWN-D16-03 | Layout repo thực tế (`src/lab`, `packages/sdk`, `apps/web`, không `contracts/`, `services/indexer`, `labs/amm-math`) lệch skeleton Phase 0 §1.6 | **DECIDED (Owner 16/12/2026, P7-F5D): giữ đúng thực tế đang chạy.** Thư mục gốc được Git theo dõi: `apps/web`, `packages/sdk`, `services/indexer`, `src/lab` + `src/tradeguard` (Solidity), `test/` (`lab`, `tradeguard`, `integration`, `invariant`), `script/` (`ci`, `local`, `sepolia`), `docs/`, `infra/`, `lib/` (submodule); không có `contracts/` hay `labs/amm-math` (Lab ở `src/lab` và `test/lab`). Bằng chứng: `git ls-tree -d HEAD`. Sơ đồ §1.6 giữ làm skeleton lịch sử. *(Trước đó: NEEDS_OWNER_DECISION.)* |
| OWN-D16-04 | Stack FE thực tế không dùng Tailwind/wagmi như §1.6 Phase 5 (quyết định của agent ở WP-3) | **DECIDED (Owner 16/12/2026, P7-F5D): giữ đúng thực tế đang chạy.** React 19.3.1, react-dom 19.3.1, viem 2.57.13 là ba `dependencies` của `apps/web/package.json`; Vite 8.3.4, TypeScript 6.0.3, Playwright 1.64.1 (§11.28); CSS thuần với token ở `apps/web/src/styles/tokens.css`; không wagmi, Tailwind hay TanStack Query. Thân Spec đã sửa theo ở P7-F5D G1. *(Trước đó: NEEDS_OWNER_DECISION.)* |
| OWN-D16-05 | WP-4 draft (6 file, chưa compile) giữ trong `stash@{0}` "wp4-draft-2026-11-16"; không drop | **ĐÃ ĐÓNG (Owner 16/12/2026, P7-F5E): bỏ bản nháp.** Owner xuất stash ra một patch ngoài repo (1179 dòng, 6 file), rồi drop stash; `git stash list` rỗng ngày 16/12/2026. Bản nháp không vào repo. *(Trước đó: Owner quyết định dùng lại / bỏ.)* |
| OWN-D18-01 | R2-L3: phục hồi PoolKey bị front-run `initialize` ở giá xấu — chọn (i) PoolKey/hook instance mới, (ii) seed thanh khoản ở giá xấu rồi để arbitrage kéo về, hoặc (iii) ứng viên ADR `beforeInitialize` kiểm giá với oracle (§8.2.2 mục 3) | **Đã quyết (Owner 02/12/2026, v2.47):** phương án (ii) dạng vận hành (Owner 02/12/2026, v2.47, §11.35): init+mint trong một tx; pool đã bị khởi tạo sai giá thì kéo về giá oracle rồi nạp thanh khoản trong một tx; UI cảnh báo LP khi pool lệch oracle hoặc thanh khoản mỏng. Giới hạn đã chấp nhận (dời giá pool có thanh khoản của người khác, chi phí theo L). Không chọn (iii); (i) dự phòng. Trước đó (18/11/2026): điều kiện bắt buộc trước P7, = điều kiện (b) của P4 PASS (§11.30) |
| A-07 | Kinh tế guard (review A, Info): LP sở hữu 100% thanh khoản đẩy giá pool lệch oracle 216 bps (> M = 200 bps), chặn một chiều swap của người khác; phí 0,1% (`pushFeePips` = 1000) trả cho chính LP đó nên chi phí đo được bằng 0, so với 141,77 USDC cho kẻ tấn công không phải LP (ADV-P4-02b). Con số chi phí DoS phải ghi kèm giả định về kẻ tấn công | **CHẤP NHẬN** (Owner chốt 03/12/2026; điều kiện: giả định kẻ tấn công là một LP giữ 100% thanh khoản của pool; ghi ở `docs/deploy/RUNBOOK-R2-L3.md:102-104`; trước đó CHỜ OWNER 02/12/2026, FB-5 không quyết; v2.48) |
| OWN-D18-02 | Đóng P4; ADR-0002/0003; R2-I1; nguyên tắc chế độ hiển thị UI | **Owner quyết định qua chat 18/11/2026:** P4 = PASS (Anvil local) kèm 4 điều kiện trước P7 (§11.30); ADR-0002 (§8.2, gồm §8.2.2) và ADR-0003 (Option B) ACCEPTED (Owner 18/11/2026: chỉ phạm vi P4/Anvil, phần P7 vẫn PROPOSED — §11.30, v2.37); R2-I1 ghi ở §8.2.2 (giữ code, không test ghim); P5 = NOT STARTED. UI: chế độ hiển thị (Dễ hiểu/Chuyên sâu) không được đổi calldata, kiểm tra an toàn hay làm nhẹ cảnh báo — sẽ ghi vào §3 ở gate UX P5 (v2.39: **đã** ghi vào §3.M + FE-AC-16..19). v2.38: bốn quyết định cho câu hỏi Prompt G (beforeSwap-only/R2-L1/R2-L2, init+mint + RUNBOOK R2-L3, tier 60, salt hook) ghi ở §11.30 |

**Dòng còn mở: lý do, tầng, việc để đóng** *(P7-F5D G3, 16/12/2026; chỉ mô tả, không đóng dòng nào. 33 dòng: 11 đã quyết, 22 còn mở toàn bộ hay một phần.)* *(P7-F5E G1, 16/12/2026: Owner đóng 10 dòng, lý do và bằng chứng ở bảng chính: P0-D02, P0-D08, P0-D09, ARC-D01, ARC-D03, ARC-D06, ARC-D10, OWN-D16-01, OWN-D16-02, OWN-D16-05; chúng được bỏ khỏi bảng này. Còn 33 dòng: 21 đã quyết, 12 còn mở toàn bộ hay một phần.)* *(P7-F5E G4, 16/12/2026: Owner chuyển ADR-0001..0005 sang ACCEPTED AS BUILT; ARC-D02 đóng theo ADR-0002; hai dòng này bỏ khỏi bảng. ARC-D04, ARC-D05, ARC-D07 chấp nhận như đã dựng cho testnet nhưng vẫn ở tầng CẦN CHO MAINNET. Còn 33 dòng: 23 đã quyết, 10 còn mở toàn bộ hay một phần.)* *(P7-F5F G1, 16/12/2026: Owner đóng P0-D07 và ARC-D08 (C/W indexer và số xác nhận web, ACCEPTED AS BUILT cho testnet), bỏ khỏi bảng này; ARC-D09, FE-D01..09 và B07-D01..04 đóng phần confirmation hay C/W, phần còn lại giữ ở bảng; ARC-D04 ghi lý do Owner cho hạn 600 s và vẫn ở tầng CẦN CHO MAINNET. Còn 33 dòng: 25 đã quyết, 8 còn mở toàn bộ hay một phần.)* *(P7-F5F G2, 16/12/2026: trong A08-01..05, A08-03 và A08-04 đóng; dòng vẫn mở vì A08-01, A08-02, A08-05; số đếm không đổi: 25 đã quyết, 8 còn mở.)* *(P7-F5G G1, 16/12/2026: Owner đóng phần lifecycle copy của ARC-D09 (ACCEPTED AS BUILT, lý do và bằng chứng ở bảng chính); ARC-D09 bỏ khỏi bảng này. Còn 33 dòng: 26 đã quyết, 7 còn mở toàn bộ hay một phần.)* *(P7-F5G G2, 16/12/2026: Owner đóng bốn phần còn lại của B07-D01..04 (retention, proxy hops, credential/hosting, metrics; ACCEPTED AS BUILT cho testnet, lý do nguyên văn và đối chiếu repo ở bảng chính); B07-D01..04 bỏ khỏi bảng này; việc cho mainnet ở `THREAT-MODEL.md` §9. Còn 33 dòng: 27 đã quyết, 6 còn mở toàn bộ hay một phần.)* *(P7-F5G G3, 16/12/2026: A08-01 và A08-02 đóng; A08-05 còn mở, Owner hoãn walkthrough (16/12/2026), nên tầng của A08-01..05 đổi từ CHỜ OWNER QUYẾT sang MỞ DO CHỌN. Số đếm không đổi: 27 đã quyết, 6 còn mở.)*

| ID | Lý do còn mở | Tầng | Việc cụ thể để đóng |
|---|---|---|---|
| ARC-D04 | ADR-0004 ACCEPTED AS BUILT (P7-F5E G4). Hạn Permit2 600 s: Owner giữ cho testnet, CHẤP NHẬN CÓ LÝ DO (P7-F5F G1, §8.4.4 dòng 1; `THREAT-MODEL.md` TM-NEW-08); cách ghi đè thẳng hỏng với token không chuẩn bắt về 0 trước (§8.4.4 dòng 2); web không có đường thu hồi (TM-NEW-07); chưa có review độc lập. | CẦN CHO MAINNET: testnet chỉ có token mock; với tiền thật, hạn, thu hồi và cách đặt cap phải được chốt và review. | Owner quyết chính sách approval cho mainnet (hạn, về 0 trước với token không chuẩn, thu hồi) cùng review độc lập code approval của SDK (§11.30 (a)). |
| ARC-D05 | Chấp nhận như đã dựng cho testnet (ADR-0004, P5 PASS); chính sách operator/người nhận của vị thế LP cho tiền thật chưa được chọn. | CẦN CHO MAINNET: quyền operator/người nhận của vị thế LP chỉ quan trọng khi có tiền thật. | Owner quyết chính sách LP cho mainnet, kèm test operator đã có ở SDK. |
| ARC-D07 | Option B chấp nhận như đã dựng trên Sepolia (ADR-0003, §8.3.6); hiệu chỉnh fee với oracle và thanh khoản thật (kinh tế TH-024) chưa làm. | CẦN CHO MAINNET: kinh tế fee chỉ đo được khi có thanh khoản và arbitrage thật. | Đo chặn nhầm và kinh tế fee trên dữ liệu thật; Owner quyết lại TH-024 (§11.30 (c)). |
| SEC-O01..09 | Hàng đợi bằng chứng bảo mật P0-04; mỗi mục chỉ đóng được khi có test và review, mà review độc lập khác họ mô hình chưa có. | MỞ DO CHỌN: dự án không tự đóng mục bảo mật bằng self-review, cùng lý do giữ §11.30 (a) và (e) mở. | Đối chiếu từng SEC-O với `THREAT-MODEL.md` (bảng `F5D-SECO-MAP` ngoài repo); mục nào phủ đủ thì chờ review độc lập rồi Owner đóng; mục không phủ thì thêm TH ID. |
| FE-D01..09 | Phần lớn ACCEPTED AS BUILT qua P5 PASS; palette (FE-D01) ở P7-F5E G1; số confirmation (FE-D07) cho testnet ở P7-F5F G1. Còn review bảo mật dependency (FE-D09). | MỞ DO CHỌN: FE-D09 đi cùng review độc lập, theo §11.30 (a). | Review dependency đi cùng review độc lập. |
| A08-01..05 | A08-01 và A08-04 đóng, bị thay thế bởi thực tế đã thực hiện; A08-03 ACCEPTED AS BUILT; A08-02 đóng nhờ rà known issue của solc (P7-F5G G3, `THREAT-MODEL.md` TM-NEW-10). Còn A08-05: (1) Owner walkthrough và lời giải thích một vector (§10.4), Owner hoãn sang sau khi dự án hoàn thiện, quyết định 16/12/2026; (2) review độc lập. | MỞ DO CHỌN: Owner hoãn walkthrough (16/12/2026); phần review độc lập luôn mở theo §11.30 (a). | Sau khi dự án hoàn thiện: Owner walkthrough Lab (`src/lab`, `test/lab`; vector gợi ý `test/lab/ConstantProductMath.t.sol:14-16`); review độc lập theo §11.30 (a). |

### 11.2 Checkpoint thực tế (cập nhật 02/12/2026 — v2.47: P6 PASS (§11.35); trước đó 18/11/2026 — v2.36: P4 PASS, P5 NOT STARTED; trước đó 16/11/2026 theo audit read-only; trước đó P3-03 15/11/2026)

Workspace/Git đã được Codex kiểm tra trực tiếp trong P2-00 và khớp exact P1-04 checkpoint; các nhận định lịch sử về P0-01 giữ theo báo cáo do Owner chuyển, không tuyên bố đã đọc review Claude mới. P0-03..P0-08 là design candidates, không là Owner sign-off. §11.3..11.5 giữ nguyên checkpoint lịch sử; P0-06 record tại §11.6, P0-07 record tại §11.7; P0-08 summary ở §10; P0-09 evidence tại §11.8; P1-01 evidence tại §11.9; P1-02 historical evidence tại §11.10; P1-03 historical evidence tại §11.11; P1-04 historical evidence tại §11.12; P2-00 historical evidence tại §11.13; P2-01 historical evidence tại §11.14; P2-02 historical evidence tại §11.15; P2-03 historical evidence tại §11.16; P2-04 evidence + Phase 2 acceptance matrix tại §11.17; P2-05 Stage A preflight/approval gate tại §11.18; P2-05 Stage B remote/hosted CI tại §11.19; P3-00 và baseline Stage C/D tại §11.20; P3-01 tại §11.21; P3-01R tại §11.22; P3-02 + architecture/roadmap tại §11.23; P3-03 release readiness tại §11.24. P2-01 preflight do Claude kiểm trực tiếp: workspace/Git khớp exact P2-00 checkpoint trước mọi sửa đổi.

| Mốc | Trạng thái | Căn cứ |
|---|---|---|
| P0-01 | Hai agent **báo tự đánh giá PASS**, Owner sign-off chưa xác nhận | Codex & Claude Technical Reports 13/11/2026 |
| P0-02 | **DRAFT CONTENT INTEGRATED**, chưa Owner sign-off | PRD tích hợp tại §2 |
| P0-03 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức thiết kế | §6: source snapshots, six diagrams, component/flow boundaries và traceability; chưa executable proof |
| P0-04 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức thiết kế | §7: 48 threats, 37 scenarios, security model/limitations/assumptions và traceability; application tests NOT RUN |
| P0-05 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức ADR/readiness design | §8: năm ADR PROPOSED, source/math/settlement/manifest/traceability/readiness; build/runtime/economic tests NOT RUN |
| P0-06 | **PASS_CANDIDATE / OWNER_REVIEW_PENDING** ở mức frontend engineering design | §3.L: modules/sources/screens/swap/approval/tx/LP/numeric/errors/cache, 44 scenarios và implementation handoff; no application implementation/test proof |
| P0-07 | PASS_CANDIDATE / OWNER_REVIEW_PENDING design | §9 canonical indexer/schema/API, 32 planned scenarios; no runtime proof |
| P0-08 | PASS_CANDIDATE / OWNER_REVIEW_PENDING design | Front handoff + §10 final readiness/kickoff; no implementation/Foundry/CI proof |
| P0-09 | PASS_CANDIDATE engineering smoke | §11.8 local fmt/build/5 tests; CI configured only; Owner review pending |
| P0-10 | NOT EXECUTED | Independent review/Owner disposition chưa thực hiện |
| G0A | NOT APPROVED | Chưa có sign-off |
| G0B | G0B_PASS_CANDIDATE (Lab foundation only); NOT OWNER_APPROVED | Actual smoke evidence §11.8; full/product integration and remote CI chưa proven |
| Git repository (16/11) | PRIVATE origin; main=cc78825 (PR #1 MERGED); PR #2 `phase3/lp-nft-lifecycle`@ac0a2cd **OPEN, chưa merge**; WP-1..3 (a0e37e9..fbf7980) LOCAL-only lúc ghi; hosted CI: `verify.sh` gồm WP-1..WP-3 nên mọi lần chạy `ci.yml` đều phủ, số liệu từng lần ở tab Actions (v2.48); P4 trên `feat/p4-tradeguard` (local); WP-4 draft trong stash. Lịch sử trước 16/11: PRIVATE origin, P3-00..P3-03 LOCAL branches | Baseline main/origin-main cc7882504295ab99f1ab9c3bc6b9e523203502c2; P3-00 9926f8d on feat/p3-00-positionmanager-lp-nft; P3-01 604e1a8 on test/p3-01-lp-nft-adversarial-invariants; P3-01R 459bc44 on refactor/p3-01-design-hardening; P3-02 6482dcd on feat/p3-02-anvil-lp-lifecycle; P3-03 commits on chore/p3-03-release-readiness (exact SHA in report/Git); no P3 push |
| On-chain deployments / tests | P3 official PosM/NFT in Foundry EVM + disposable local Anvil (P3-02 receipts); P2-03 Anvil unchanged | §11.20/§11.21/§11.16; no P3 Anvil/public deployment; baseline hosted CI43532361749 PASS, P3 hosted CI NOT_RUN |
| Phase 0 | IN PROGRESS | P0-01 audit, P0-02 DRAFT, P0-03..P0-08 design candidates; G0A/G0B chưa duyệt |
| Phase 1 | ENGINEERING PASS_CANDIDATE — NOT OWNER_APPROVED | P1-04 review/real stateful harness/security regression/gas evidence §11.12; Owner walkthrough/acceptance pending |
| Phase 2 | Engineering PASS_CANDIDATE — NOT OWNER_ACCEPTED | Matrix §11.17; baseline hosted CI43532361749 PASS, no public deployment |
| Phase 3 | PASS_CANDIDATE (engineering) — NOT OWNER_ACCEPTED; PR #2 OPEN | 208 Foundry tests local (clean checkout 56a4852); hosted CI 43695183365 SUCCESS on ac0a2cd (§11.25); Codex review NOT_STARTED; hooked-pool LP re-run thuộc Phase 4 |
| Phase 4 | **PASS (Owner, 18/11/2026; Anvil local)** — 4 điều kiện trước P7 (§11.30); trước đó PASS_CANDIDATE (16/11) | P4-00..P4-05 + clean checkout cf0d300 (288/0/0 ×2, P4 Anvil PASS) §11.29; ADR-0002/0003 PROPOSED (tới 18/11); push/hosted CI NOT_RUN; chưa review độc lập (Codex); SDK/quoter/UI hỗ trợ hooked pool: xem §11.29. **v2.34:** review lần 1 (17/11, Claude, `~/liqsentry-clean-checks/review-p4-20261117-0438.md`) và review lần 2 cho p4-08..p4-14 (17/11, Claude **cùng họ model** với tác giả — không phải review khác họ model; `~/liqsentry-clean-checks/review2-20261117-2307.md`: Critical 0, High 0, Medium 0, Low 3, Info 5); **chưa có review khác họ model**. P4 lúc đó vẫn PASS_CANDIDATE. **v2.36 (18/11/2026):** mutation đầy đủ trong repo chính (R1, R2, R3, R4, R6, B3 killed; R5 tương đương mức hệ thống, `~/liqsentry-clean-checks/p4-e/`); Owner cấp **PASS** (Anvil local) kèm 4 điều kiện trước P7 và ADR-0002/0003 ACCEPTED (§11.30, OWN-D18-02; chỉ phạm vi P4/Anvil, phần P7 PROPOSED — v2.37); vẫn **chưa có review khác họ model** (điều kiện (a)) |
| Phase 5 | **PASS (Owner, 19/11/2026; Anvil local — §11.34, v2.44)**; các mốc trước: IN PROGRESS — gate UX phần 1** (v2.39, 18/11/2026: chế độ hiển thị Dễ hiểu/Chuyên sâu, VI/EN, glossary, trang Swap; branch `feat/p5-ux-modes` xếp chồng trên `feat/p4-tradeguard`; §3.M). Trước đó NOT STARTED (Owner 18/11/2026). Tiền đề đã có: WP-1..3 local, NOT OWNER_ACCEPTED | §11.26–§11.28: swap/LP UI chạy giao dịch thật trên Anvil với E2E test-wallet (mocked signer boundary); thiếu Guard Panel (cần P4), price impact, History persistence, ví extension thật (NOT_RUN), increase browser E2E, hosted CI |
| Phase 6 | **PASS (Owner, 02/12/2026; Anvil local; merge PR #7, `f32b38f`; §11.35, v2.47)** — review độc lập đều cùng họ mô hình nên điều kiện (a) của §11.30 chưa thỏa; trước đó PASS_CANDIDATE (26/11/2026, §9.12) và PARTIAL (thấp) | Bằng chứng P6: §9.12, §10.7, §11.35. Ghi lịch sử trước P6: chỉ có ERC-721 `PositionEventIndex` in-memory trong SDK (§11.27); PostgreSQL indexer, Data API, analytics, Security Lab NOT_STARTED; scope gốc không bị Owner thu hẹp |
| Phase 7 | PARTIAL | CI + staged build + clean checkouts local (§11.28); hosted CI chỉ tới ac0a2cd; Slither/lint/coverage/license/Sepolia/independent review NOT_STARTED |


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

### 11.5 P0-05 workspace/evidence record

- Input đọc toàn bộ trước chỉnh sửa: **2.3-DRAFT, 2.524 dòng**, SHA-256 `cf64f22c871cefba88dd5cd9b58d8481f14be07905886e228b61d8775b054a64`, khớp chính xác checkpoint Owner; workspace `/home/tienm/blockchain/liqsentry`, chưa application source/dependencies.
- Initial Git: .git directory rỗng, không suspicious metadata; git status exit 128. Git identity đã có, không đổi config. git init -b main ban đầu bị read-only mount; sandbox escalation được chấp thuận và init thành công. Chỉ stage Master Spec, tạo root baseline commit **9306b75d18ceacfc37ace0d0fe5327cf5bf607a4**, message “docs: checkpoint LiqSentry v2.3-DRAFT baseline”; branch **docs/p0-05-architecture-decisions** từ checkpoint, không reset/merge/push.
- Output **2.4-DRAFT**: thay placeholder §8 bằng ADR-0001..0005/18 required test families/traceability/readiness/Owner queue; metadata header/§0/§11 cập nhật. §3.D chỉ escape pipe trong inline exactIn/exactOut, giữ nội dung nghiệp vụ. §1/§2/§4..§7/§9/§10/§12 phải byte-for-byte bằng baseline Git; không sửa requirements/threats/history thành approved.
- Official public source reads: GitHub connector cho pinned git trees/raw source/releases và web cho official Uniswap/Chainlink/Anvil docs; D5-S01..12 tại §8.1, address candidates §8.5. Source/config/tag mapping được phân biệt với build/runtime; helper/descriptor/transitive security, compiler binary/known bugs, SDK pins, feed heartbeat/current runtime/address mappings vẫn thiếu.
- Actual P0-05 validation dùng Python **python3 -B** stdlib integer/Fraction/isqrt và markdown-it có sẵn; không cài packages. `python` không có trong PATH (exit 127), dùng python3 thành công. Math PASS: **20.103 assertions**, 2.000 random S samples, seed 505, both token orders/directions và boundary/extreme/decimals/fee/rounding vectors; không EVM. Document checks PASS: 79 tables parse, fences/inline delimiters/heading structure, canonical ID/coverage counts, preserved sections và 6 unchanged Mermaid diagrams/references; Mermaid renderer không có/chưa chạy. git diff --check và git fsck --full --no-reflogs thành công sau sửa trailing whitespace metadata (giữ Markdown hard break bằng backslash). Exact final line count/SHA/HEAD được báo sau final checks, không ghi self-referential checksum/commit hash vào file này.
- Application build/unit/integration/fuzz/invariant/E2E/static analysis/gas benchmark/CI: **NOT RUN**. Không có verified dependency installation/toolchain binary/full stack/local deployment hoặc public receipt; math/document checks không là implementation tests. Không chạy Anvil/forge hoặc gọi chain RPC.
- Files changed/created bởi nhiệm vụ: **LIQSENTRY_MASTER_SPEC.md và necessary local .git metadata only**. Không ADR/file evidence/backup/scaffold/deployment manifest/skill-observation file riêng, kể cả temporary specification; diff/checks chạy trong memory. Final local documentation commit và clean status phải được xác minh trong task report.
- Remote/on-chain: public source/docs reads có; GitHub repository/remote creation, remote writes, push/PR/merge, ký/broadcast/deploy/public attack **NONE**. Không sửa TrustLaunch, global Git config hoặc phase khác.
- P0-05 **PASS_CANDIDATE design**, tất cả ADR **PROPOSED**, Owner queue **OPEN**, independent review/Owner sign-off **PENDING**, G0A/G0B NOT APPROVED. Các quyền source install/spike/code/deploy chưa được cấp; dừng sau báo cáo, không tự P0-06.

### 11.6 P0-06 workspace/evidence record

- Input đọc toàn bộ trước sửa: **2.4-DRAFT, 3.145 dòng**, SHA-256 `820116c951d2cf5a13004bcbe35b9aaf4087514ad327de3944b8d07b61f9377a`; workspace `/home/tienm/blockchain/liqsentry`, branch **docs/p0-05-architecture-decisions**, HEAD **a8f10ffcc670e6b382fe1d76782a7e6bf24a7f25**, clean, no remote. Khớp mọi checkpoint Owner; không có unexpected changes hoặc application source. Git identity hiện có đã kiểm tra, không đổi local/global config.
- Branch **docs/p0-06-frontend-integration** chưa tồn tại, tạo từ đúng P0-05 HEAD. Normal `git switch -c` exit128 vì read-only `.git` mount; authorized sandbox escalation cho cùng local branch action thành công exit0. Không reset/rewrite/merge hoặc thay nhánh P0-05/main. Local commit/final clean HEAD được xác minh và báo sau final checks, không ghi self-referential final SHA/commit vào file.
- Output **2.5-DRAFT**: bổ sung **§3.L** engineering/transaction handoff và metadata header/§0/§11. Existing **§3.A..K** byte-for-byte unchanged; toàn **§1/§2/§4..§10/§12** và history **§11.3..5** byte-for-byte unchanged so với P0-05 Git object. Không đổi PRD/FR/threat definitions/ADR status, visual wireframes hoặc phases.
- Design artifacts §3.L: seven functional screens+404, module/provider/source boundaries, typed app records/future ABI requirements, EI-01..20/EO-01..08, **9 approval states**, **15 transaction states**, five LP actions, **15 NV vector groups**, typed errors/cache policy, **44 P06-FE scenarios** có đủ9 fields/evidence F0, FE-AC mapping, two new Mermaid source diagrams, readiness labels/SP01/SP02 và Owner queue. Mọi application scenario **TO_BUILD_IN_Pn / NOT RUN**; FE defaults/LP/approval/confirmation policies và năm ADR giữ OPEN/PROPOSED.
- Official reads P06-S01..07 tại §3.L.1: tagged React/DOM, wagmi/core, viem parser/receipt source, TypeScript, Vite/plugin, Tailwind/plugin và live official docs. Peer/engine/source constraints đã đối chiếu; current wagmi docs v3 khác candidate v2. Exact Query patch/package registry metadata không đọc được, consumer artifacts/integrity/transitive graph/SDK pins/security/support/build/browser/runtime chưa verified; không cài dependency hoặc tự coi latest là pin.
- Actual math validation: **python3 -B** stdlib Fraction/Decimal/JSON/regex, **6.028 assertions PASS**, seed606, **2.000** independent floor/ceil/tick property samples, fifteen NV groups và declared input grammar. Kiểm đúng raw18/6, >2^53, min/max ceil/floor, cap formatting, both-order canonical price, fee units/composition, modular growth và signed tick alignment. Đây là design arithmetic/reference check, không test frontend parser/SDK/ABI/Solidity/EVM đã triển khai.
- Actual document validation: installed **markdown-it** parser (không install) kiểm **98 tables**, every row width/parsed table coverage, explicit fences/inline delimiters, L.1..15/ref integrity, canonical FR/TH links trong44 scenarios và each9 nonempty fields, approval/tx state completeness. Section comparison bằng Python/Git object xác nhận preservation; six old Mermaid blocks giữ nguyên, two new source blocks được kiểm structural references; renderer `mmdc` không có, **Mermaid rendering NOT RUN**. `git diff --check` và final only-file/staged diff/Git integrity checks báo actual results trong final task report.
- Files modified: **LIQSENTRY_MASTER_SPEC.md only** cùng necessary local `.git` metadata; không specification/ADR/backup/evidence/skill-observation file riêng, không temporary Master copy hoặc source application. Checks đọc Git object và chạy trong memory. Không scaffold/React/TypeScript runtime/Solidity/dependency/manifest/deployment artifacts.
- Application build/typecheck/lint/unit/component/integration/mock-wallet/Playwright/fuzz/invariant/static analysis/gas benchmark/CI: **NOT RUN**; không fake receipt/hash/indexed success. Không chạy Anvil/forge, chain RPC, ký/broadcast/deploy/public attack hoặc backend signer. Public source/docs reads có; remote creation/push/PR/merge và chỉnh TrustLaunch **NONE**.
- P0-06 **PASS_CANDIDATE design / OWNER_REVIEW_PENDING**, independent review chưa diễn ra; G0A/G0B NOT APPROVED, Phase0 IN PROGRESS, Phase5/6 implementation NOT STARTED. Known blockers/Owner choices §3.L.13/14; P0-07/P0-08 vẫn pending, không tự bắt đầu task kế tiếp. Dừng sau local commit và final report.

### 11.7 P0-07 workspace/evidence record

- Input verified: 2.5-DRAFT /3641 lines, SHA-256 dad725ad65ef36f47abe35d9d51ae76c8b0e919df3b0299dfd0e985e7fcd2201; P0-06 HEAD72417ec481fff46aa911e852136626d1d29914c3, branch docs/p0-06-frontend-integration, clean/no remote. Whole Master retained in session context, sections related to P0-07 rechecked before edit.
- Output2.6-DRAFT: §9 plus header/§0/§11 current metadata only; historical records §11.3..6 preserved. Branch docs/p0-07-backend-indexer from exact P0-06 HEAD, local writes authorized through sandbox escalation for read-only .git mount. Final checksum/line count/commit reported after validation, not self-referential in document.
- Official source/doc reads §9.2/6/9 verify source event layouts, PosM emissions, ERC721 standard, NUMERIC/BIGINT constraints and dependency lifecycle candidates. No compiled ABI/deployed bytecode/DB/runtime proof. All32 P07-T scenarios NOT RUN; document checks do not prove backend operation.
- Actual correction: initial in-memory test-row assembly failed before file write; corrected missing threat field. Cleanup command subsequently removed Master accidentally; restored exact HEAD bytes and reapplied authorized edit, then verified §1..8/§10/§12 byte-for-byte. No Git reset/history rewrite. Temporary edit script removed; final workspace only Master modified.
- Validation: installed markdown-it parse/table widths, 32 rows each11 fields, section preservation and git diff --check PASS; no application test claim.
- Only Master Spec and necessary local Git metadata modified. No backend code/migration/temporary Master copy/dependency install/DB or Anvil process, chain RPC/sign/broadcast/deploy/public attack, push/remote/PR/merge or TrustLaunch changes. Owner/independent review pending; G0A/G0B unchanged; P0-08 not started. Final report contains actual structural/preservation/Git checks and exact HEAD.

### 11.8 P0-09 Foundry foundation & engineering smoke evidence

- **Authorization:** Owner task grants root Foundry/source/tests/minimal install/local workflow/local commit for P0-09, staged Lab-only. G0A_DESIGN_PASS_CANDIDATE; P0-09_AUTHORIZED; G0B_EVIDENCE_IN_PROGRESS completed as **G0B_PASS_CANDIDATE (Lab foundation)**; **G0B_OWNER_APPROVED=false**. No five ADR accepted, no P1-01 permission.
- **Input:** exact 2.7-DRAFT/4054 lines/SHA-256 d35ac3068f81dceb87996b2ce14e19d044d6dcb6901ff2112188b30d58b9c140; branch docs/p0-08-readiness-ai-handoff, HEAD7c34e06f0543d49527d4f93dbb07c7d11c90b985, CLEAN/no remote. Only Master tracked before scaffold. New local branch chore/p0-09-foundry-foundation, no reset/cleanup/nested repo/global config changes.
- **Files:** foundry.toml, .gitignore, src/lab/ReserveProductProbe.sol, test/lab/ReserveProductProbe.t.sol, .github/workflows/ci.yml; Master updated to2.8-DRAFT. Root layout follows latest assignment rather than prior planned labs/amm-math path; P1 scope still unimplemented. No forge-std/external Solidity dependency/submodule because native assertions/staticcall suffice.
- **Installed toolchain:** forge/cast/anvil **1.7.1**, commit4072e48705af9d93e3c0f6e29e93b5e9a40caed8, build dist, timestamp2026-05-08T07:50:55Z; git2.53.0. Binaries already in /home/tienm/.foundry/bin, absent PATH initially (bare commands exit127); use per-command PATH, no upgrade/downgrade/global install. Existing version matches official v1.7.1 tag via ls-remote. Scope smoke only, not validation of §8 Uniswap graph candidate Foundry1.4.3/profiles.
- **Compiler:** Solc0.8.26+commit.8a97fa7a.Linux.g++; initial official binaries host returned HTTP403. Downloaded ignored .tools/solc-0.8.26 from [official solc-bin pinned mirror](https://github.com/ethereum/solc-bin/tree/d0728e01505f60b6d0c1bf66c6db5bfeb1cad7fd/linux-amd64); SHA-256 d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef matched official list.json before executable permission. No global compiler writes. Runtime/compiler Cancun explicit, optimizer200/viaIR=false, FFI=false, no forks/RPC permissions; config has no Solidity libraries.
- **Probe:** positive reserves≤uint128.max, product uint256; ZeroReserve and ReserveOutOfRange reject invalid inputs before multiplication. Max product=(2^128−1)^2 fits; checked arithmetic, no truncating cast/unchecked block. Engineering smoke only; no swap/fees/LP shares/transfers/router/hook/oracle.
- **Tests:** one deterministic known-product test, max-boundary identity, zero inputs each side, out-of-range inputs each side/maxuint256 with exact custom-error bytes, fuzz exact divisibility/remainder/symmetry/product lower bounds. **5 passed /0 failed /0 skipped**, fuzz256 runs per suite invocation, seed0x9; two successful invocations total512 fuzz cases. No P1 accounting/stateful invariant/security/integration/Uniswap/FE/BE tests implemented or run.
- **Actual commands** (workspace root, existing binary path only prepended locally):

```bash
export PATH="/home/tienm/.foundry/bin:$PATH"
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
export FOUNDRY_OFFLINE=true
forge config
forge fmt --check
forge build
forge test -vv
```

- Actual config inspected with forge config --json: selected compiler path0.8.26, evm_version=cancun, hardfork=Cancun, offline=true, fuzz256/seed0x9. A validation assertion initially compared case-sensitive hardfork text to lowercase; corrected to enum-aware check PASS, no runtime/config defect. First formatter check failed only new test layout; scoped forge fmt applied, subsequent fmt/build/test exit0. Initial build compiled2 files with Solc0.8.26 successfully; final cached build succeeded. No Solidity compiler warnings. Nonblocking Foundry warning: failed signature-cache flush to read-only ~/.foundry/cache/signatures; no global cache modified or permission expansion for this warning; tests still PASS.
- **CI CONFIGURED_LOCALLY:** [checkout v6.1.0](https://github.com/actions/checkout/tree/d23441a48e516b6c34aea4fa41551a30e30af803) and [official foundry-toolchain v1.9.2](https://github.com/foundry-rs/foundry-toolchain/tree/dba66c27052e63476d886f22216e119ba7e615bf) full SHA pins verified with official refs/action metadata; Node24 actions, ubuntu24.04, Foundry v1.7.1, same pinned compiler mirror/checksum/offline tests. Checkout no credential persistence/submodules/clean/global-safe-directory write, read-only job permissions, no private/RPC/wallet secrets. TOML/YAML parsed locally; GitHub-hosted CI **NOT RUN**, no remote. No claim hosted runner/dependency availability verified by local test.
- **Preservation/security:** .gitignore excludes out/cache/broadcast/.tools and .env; generated outputs/local compiler are ignored, not committed. No forge init --force, clean/delete/reset, source outside task, Anvil node, chain RPC, signed/broadcast/public-deployed tx, public attack, remote creation/push/PR/merge or TrustLaunch changes. Only simulated in-process EVM contract creation in tests.
- **Remaining:** global signature cache warning nonblocking; independent review/Owner G0B acceptance pending; full monorepo/product/toolchain security/Uniswap/runtime compatibility and GitHub CI not proven. Recommended next: Owner review P0-09/G0B, then separately authorize P1-01 math baseline. Stop here. Final exact commit/checksum/clean status in task report, not self-referential in this file.

### 11.9 P1-01 Constant-product AMM math baseline — Lab-only

- **Authority/status:** explicit Owner staged P1-01 source/test/commit authorization; **PASS_CANDIDATE**, not full P1 completion, G0A/G0B/ADR acceptance or P1-02 authorization. Input2.8-DRAFT SHA-2561996b7d4ceb1ce815b5e5efda724d20a2fe838229e17f9f3b0a67df35ced80c1, HEADdeeb3d4f8af8dad5973d3220c320291e2ce96028, clean/no remote. Branch feat/p1-01-amm-math; no reset/delete/history rewrite.
- **Files:** src/lab/ConstantProductMath.sol, test/lab/ConstantProductMath.t.sol; Master2.9-DRAFT/handoff metadata only. P0-09 source/tests/config/workflow unchanged; no dependency installation/binaries staged.
- **API:** constantProduct(x,y)=x*y; amountOut(a,x,y,f); transition(a,x,y,f,minOut) returns pure new input reserve/new output reserve/output. No storage/token custody, LP issuance/add/remove, Router, Hook, Oracle, v4 integration or deployment.
- **Implemented formula:** B=10000, E=a*(B−f); out=floor(E*y/(x*B+E)). No early floor(E/B). Flat fee f is explicit bps parameter fixed per calculation, fixture30bps, not TradeGuard dynamic fee policy. Integer raw units; token decimals not interpreted by math.
- **Domain:** M=2^112−1; invariant accepts1≤x,y≤M; quote/transition require1≤x<M,1≤y≤M,1≤a≤M−x,0≤f<10000. Explicit ZeroReserve/ReserveOutOfRange/ZeroAmount/InputOutOfRange/InvalidFee errors reject unsupported inputs before unsafe arithmetic. This artificial bounded Lab domain is not full uint256/uint128 AMM support; expanding it requires new proof or trusted full-precision math.
- **Safety proof:** E≤a*B; denominator=x*B+E≤(x+a)*B≤M*B<2^126 and >0; numerator=E*y≤M²*B<2^238, reserve products≤M²<2^224. Every intermediate fits uint256, no unchecked/casts/external math package. Checked reserve add stays≤M; out<y prevents subtraction underflow. Invalid inputs fail with exact custom errors rather than relying on overflow panic.
- **Transition/fee:** x'=x+a, y'=y−out; full gross input including retained fee stays in input reserve, no double subtraction. Floor output guarantees x'*y'≥x*y for this pure valid swap model (including fee0 rounding), not arbitrary LP withdrawals/stateful sequences/real fee-on-transfer tokens. Quote may return0 on dust; transition rejects ZeroOutput even with minOut0, otherwise enforces out≥minOut with SlippageExceeded. All functions pure, failure has no accounting side effects.
- **Design refinement:** §10.4 kickoff effective=floor(a*(B−f)/B) was illustrative PROPOSED. Current assignment formula implemented without premature division; at a1/x100/y1000/f30 quote9 rather than early-floor0. Numerical domain112 also supersedes proposed128 for this helper; no production ADR changed. Known vector a10000,x=y1000000,f30 →out9871,x'=1010000,y'=990129,k'=1000030290000. Extreme x1,yM,aM−1,f0 →outM−1,x'=M,y'=1.
- **Price/impact:** API deliberately NOT IMPLEMENTED/OPEN. Raw reserve ratio is not human decimal-normalized price; execution average, fee-inclusive adverse impact and terminal spot change are distinct. No floating point or unsupported price metric added; fixture expected outputs alone do not prove economic security/profitability.
- **Tests:** 13 new (9 deterministic/negative/boundary +4 fuzz) and5 existing smoke; final **18 passed /0 failed /0 skipped**, no test filtering/skipping. Tests cover known/zero/reserve/fee/cap/extreme/rounding/minimum/transition, output<reserveOut, fee nonincrease and input monotonicity under valid cap, conservation/nondecreasing product. Independent binary-search reference maximizes (y−candidate)*(x*B+a*(B−f))≥y*x*B, rather than duplicating output division; bounded intermediates also fit. No stateful invariant harness or full economic/production proof claimed.
- **Actual runs:** PATH prepended existing /home/tienm/.foundry/bin, FOUNDRY_SOLC=$PWD/.tools/solc-0.8.26, FOUNDRY_OFFLINE=true; forge fmt --check, forge build, forge test -vv all exit0 after fixes. Extended `forge test -vv --fuzz-runs 1024` exit0. Default256 and extended1024 for each of5 fuzz tests, seed0x9: **6400 fuzz executions across final two passing suites** (5120 new math +1280 smoke). Earlier diagnostic failing suite excluded from that count.
- **Corrections:** first public function named invariant was misdetected by Foundry as a stateful entry point, producing an extra failing harness setup. Renamed API constantProduct and fixed encodeCall refs; scoped formatting rerun. No failing test removed, disabled or skipped. Final two-suite results above are the post-fix evidence.
- **Toolchain:** unchanged Foundry1.7.1/commit4072e48705af9d93e3c0f6e29e93b5e9a40caed8, compiler0.8.26+commit.8a97fa7a, Cancun runtime/compiler. Rechecked compiler path/SHA256 d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef. No Solidity compiler warning; existing nonblocking read-only global signature-cache warning persists, no global cache modified.
- **Independent math check:** Python stdlib Fraction plus2000 seeded101 valid-domain samples verify rational rounding/no-fee bound/k property and bit bounds; separate from actual Solidity tests, not Foundry/stateful proof. Self-review covers overflow/zero division/floor/dust/fee0..9999/domain restrictions/precision and invariant preconditions; no unresolved correctness finding in scoped model, review by another engineer still pending.
- **CI/limits:** existing local workflow runs all tests with default256; no workflow edits, GitHub-hosted CI NOT RUN/no remote. Tests do not establish asset custody/economic security, arbitrary precision/full-domain support, AMM/LP lifecycle or v4 compatibility. Only simulated in-process EVM tests; no chain RPC/sign/broadcast/deploy/push/PR/merge/TrustLaunch edits. Stop for Owner review; P1-02 only after separate assignment. Final commit/checksum in task report, not self-reference.

### 11.10 P1-02 Stateful AMM swap & reserve accounting — TEST ONLY

- **Authority/checkpoint:** Owner explicitly authorizes staged P1-02 Lab-only mock-token custody/bootstrap/swaps; **PASS_CANDIDATE**, no G0A/G0B/production ADR acceptance. Input2.9-DRAFT/4103 lines/SHA-2569b0311e4bd619d1204eef6518b1ec5a57d684c051b25ef0ab499f7af73869ac8, HEAD6da07c995f160007f4c4e2704ff9a0a0fa7e037e, branch feat/p1-01-amm-math CLEAN/no remote. New branch feat/p1-02-stateful-amm-swap, no reset/cleanup/history rewrite.
- **Files:** src/lab/ConstantProductPool.sol; test/lab/ConstantProductPool.t.sol; test/lab/helpers/MockLabToken.sol; Master2.10-DRAFT/handoff only. All P0-09/P1-01 code/tests/config/workflow byte-for-byte preserved. No dependency installed. Mock mint/burn/config/fault controls live only in test; normal mode has balance/allowance/totalSupply/Transfer/Approval and18/6 decimals.
- **IMPORTANT:** bootstrap funds and donations have **NO LP shares, redemption, withdrawal, skim or admin rescue path at P1-02**. Test-only mock funds must never be replaced by real assets. This authorized Lab stateful contract is not Uniswap v4, a production pool/router, or full liquidity lifecycle.
- **Architecture/API:** immutable token0/token1 (distinct nonzero deployed code), immutable bootstrapAuthority=constructor caller, immutable feeBps<10000, immutable fresh P1-01 Math helper; reserve0/reserve1/bootstrapped getters. bootstrap(amount0,amount1), swapExactInput(input,gross,minOut,recipient,deadline), surplus(); Bootstrap/Swap events, typed errors, shared nonReentrant guard; no setters/admin fund movement.
- **Bootstrap:** only authority/once, P1-01 positive uint112 reserve validation; pull both tokens and verify pool credit+payer debit exact. Reserves written only after transfers and cross-token balance checks succeed. Failure of second transfer rolls first transfer/allowance/state back; bootstrap reentry blocked. Preexisting donations remain surplus, not seeded liquidity.
- **Swap flow:** validate initialized/token/recipient neither zero nor pool/deadline (equality valid), reuse Math.transition with fixed per-pool fee, minOut/cap/dust checks; record balances, reject deficits; apply reserve effects under lock before transferFrom/transfer. Verify exact gross payer debit/input credit, exact output pool debit/recipient credit and both pool deltas; emit only after checks. Any external failure/false/malformed returndata or mismatch atomically reverts. Helper accepts empty return only with exact balances; no-return fixture covered, not blanket arbitrary token support.
- **Accounting:** tracked input reserve+=grossIn, output reserve−=actual out. Full fee stays input reserve, no double subtraction. actualBalance_i=trackedReserve_i+surplus_i at successful operation boundaries for supported honest tokens; direct donations never affect quote/reserves, surplus unchanged by swaps. Deficit/rebase-style balance loss fails closed; no automatic sync. M=2^112−1/cap/rounding/fee math unchanged §11.9; output<reserveOut, kAfter≥kBefore for otherwise-valid swaps with standard tokens, retained fee and integer rounding, not arbitrary token behavior/LP removals.
- **Security self-review:** explicit [ERC20 false-return handling](https://eips.ethereum.org/EIPS/eip-20) and [Solidity external-call/CEI guidance](https://docs.soliditylang.org/en/v0.8.26/security-considerations.html) checked. Swap CEI+lock, bootstrap post-transfer effects+lock per assignment. Cross-function mutating callbacks fail; caught callbacks can leave outer operation successful, propagated callback failure rolls all back and releases lock. Public view getters may expose intermediate CEI reserves inside callbacks: not an oracle/read-only-reentrancy protection guarantee. No price oracle use/deadline timestamp as randomness.
- **Token limits:** input/output transfer-tax mismatch rejected, false/reverting calls rollback, no-return honest balance token supported. Rebasing/blacklist/lying balanceOf/malicious arbitrary token economics not supported; checks do not prove token honesty. Constructor code presence not semantic authentication. Negative rebase deficit blocks swaps; surplus/deficit and permanently locked bootstrap are intentional limitations, not production fund safety. No audit/economic/MEV-profit guarantee from self-review/tests.
- **Tests:** **26 new +18 preserved =44 passed/0 failed/0 skipped** in final default and extended suites. New cases cover bootstrap authority/once/pair/domain/tax/second-transfer rollback; both directions/recipient/equality-expiry/minOut/dust/cap/allowance/balance; false/revert/no-return/tax output; donation/deficit; input/output/bootstrap callbacks/propagated rollback+lock recovery; max reserve/real output cap, verified event amounts,20 alternating sequential swaps, fuzz conservation/k and same-prestate input monotonicity. No failure filtering/skipping.
- **Fuzz evidence:** final default256 and extended1024 per each7 fuzz tests, seed0x9; **8960 executions across final two passing validations**, including2560 new pool cases +6400 preserved math/smoke. Earlier pre-refinement runs not counted here. Unit/fuzz and explicit20-swap sequence operate real local test-EVM contract state; **not Foundry stateful invariant-harness testing**. New fuzz domain seeded reserves1e6/input2..100001, both directions; larger-input comparison uses separate identical fresh pool. Extreme domain boundaries tested deterministically.
- **Actual commands/toolchain:** unchanged Foundry1.7.1/4072e48705af9d93e3c0f6e29e93b5e9a40caed8; Solc0.8.26+8a97fa7a; compiler SHA d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef verified at .tools/solc-0.8.26; compiler/runtime Cancun, optimizer200/viaIR=false. Local PATH prepend, FOUNDRY_SOLC=$PWD/.tools/solc-0.8.26, FOUNDRY_OFFLINE=true. `forge fmt --check`, `forge build`, `forge test -vv`, `forge test -vv --fuzz-runs 1024`: all final exit0. No Solidity compiler warnings; Forge lint2 timestamp notices reflect explicit deadline guard/equality test, and known nonblocking read-only global signature-cache warning remains. No gas report/production gas claim.
- **Corrections:** source initially hit stack-too-deep; memory SwapContext reduced locals without changing compiler profile. Foundry rejected testFailed... reserved testFail prefix; renamed testOutputFailure... without changing assertions. Scoped formatter required second pass for try/catch layout; final fmt PASS. No prior file overwritten/deleted, no test disabled or assertion weakened.
- **CI/remaining:** existing workflow/config unchanged, local commands ACTUALLY_EXECUTED; GitHub-hosted CI NOT RUN/no remote. No Anvil node/public chain/fork/RPC/sign/broadcast/deploy/push/PR/merge/TrustLaunch changes; only isolated EVM test deployments. Owner/independent review pending; full P1/LP shares/redemption/stateful harness/production safety remain unimplemented/unproven. Next: Owner review accounting/security and separately assign next milestone; **do not start P1-03**. Exact final commit/SHA/clean status in task report.

### 11.11 P1-03 Liquidity management & LP share accounting — TEST ONLY

- **Authority/checkpoint:** explicit P1-03 Lab-only assignment; PASS_CANDIDATE, not full P1/Owner/G0A/G0B/production ADR acceptance. Input2.10-DRAFT/4122 lines/SHA256 bc18183c0c5e2d150e33b93dc1ae8d93b263bce2317d8da62518b6aade99d445; HEAD06f12112c0947d5867f3ee1dbb4af86211978394, feat/p1-02-stateful-amm-swap CLEAN/no remote → feat/p1-03-liquidity-accounting. §11.10 describes historical P1-02; ownership below applies to NEW test deployments, no existing deployment migration.
- **Files/API:** modify src/lab/ConstantProductPool.sol and test/lab/helpers/MockLabToken.sol (configurable callback payload; old default preserved); create test/lab/ConstantProductLiquidity.t.sol; update only this Master/handoff. Math/smoke/all44 prior tests/config/CI unchanged; no new dependency. Add totalSupply/balanceOf, addLiquidity(max0,max1,minShares,recipient,deadline), removeLiquidity(shares,min0,min1,recipient,deadline); LiquidityAdded/LiquidityRemoved events and typed errors. Existing bootstrap/swap/surplus signatures preserved.
- **Design:** internal nontransferable LP ledger minimizes ownership/allowance/external-token surface for this Lab; ERC20-compatible LP would permit transfers/integration but needs extra allowance/event/security scope. No share transfer/approval/delegated burn. Add credits explicitly chosen recipient; remove burns only msg.sender. Sum of LP balances equals totalSupply through paired mint/burn updates; zero/pool recipients rejected, deadline equality valid.
- **Bootstrap:** only original authority/once; positive raw reserves ≤M, S=floor(sqrt(a0*a1)) entirely to bootstrap caller after exact transfers. Binary-search sqrt on [0,M] satisfies S²≤product<(S+1)²; independent Newton reference fuzzed. No minimum locked shares: minimum(1,1)→1, all initial capital redeemable. Raw18/6 decimals affect scale/price, no USD normalization. No arbitrary address allocation or pretend migration.
- **Established add:** s=min(floor(max0*T/R0),floor(max1*T/R1)); reject zero, enforce minShares/caps; used_i=ceil(s*Ri/T), only used amounts pulled, no excess/refund. used_i≤max_i and min(floor(used_i*T/Ri))=s. Since used_i*T≥s*Ri, old LP per-share raw backing cannot decrease from add; rounding excess <1 raw unit/token, possibly material for tiny/imbalanced deposits. New LP may lose rounding dust; minShares/explicit budgets do not guarantee fair market price.
- **Remove:** outputs_i=floor(s*Ri/T), caller ownership checked before multiplication; reject zero shares or either zero output, enforce min0/min1. Burn/update reserves under shared lock, verify both pool debits and recipient credits exactly, second-transfer failure rolls everything back. No locked minimum; burn T returns all tracked reserves, leaves T=R0=R1=0 and bootstrapped=true. add may reseed that empty pool via sqrt to explicit recipient; bootstrap cannot repeat.
- **Dust counterexample:** R=(1000,4000),T=2000,s=1 gives output0=0 → ZeroWithdrawal, shares retained; s=3 pays(1,6), remainder favors remaining LPs. Tiny LP may be unable to exit until backing/holding is sufficient; nontransferable shares cannot be consolidated by transfer. Thus redemption liveness is conditional, not absolute. Full-supply withdrawal always positive for an active supported pool.
- **Numerical domain:** M=2^112−1; live reserves and T in [1,M], empty state all0; budgets in [1,M], s≤owned≤T on burn. max_i*T and validated s*Ri <2^224; candidate s validated ≤M−T BEFORE multiplying by reserve; sum caps checked via subtraction, ceilDiv avoids n+d−1 overflow. sqrt midpoint²<2^224, at most112 iterations. P1-01 swap domain/formula unchanged. Partial burn s<T leaves both reserves positive.
- **Fees:** swaps leave totalSupply and ownership unchanged; gross input including fee remains tracked once, no separate fee mint/claim. Equal-seed fee30 vs fee0 test checks independent quote, less output/more retained token1 backing for same token0 input and larger k; proportional removal claims retained balances. This does not imply both token balances grow on every swap or guaranteed economic profit.
- **Surplus:** actual_i=tracked_i+surplus_i at successful operation boundaries for honest supported tokens. Donations before bootstrap/add/remove/after swaps and full withdrawal/reseed leave surplus unchanged, never alter quotes/share mint or LP claims; surplus stranded in v1, no sync/sweep/admin rescue. Deficits fail closed; no guarantee for rebasing/lying/blacklisted tokens. First-provider price choice and coarse share rounding remain risks; donation-based reserve/share inflation is excluded by tracked-only policy, not a general economic-attack proof.
- **Security/invariants:** unit/fuzz cover share conservation, caller-only ownership, reconciliation, ceil-add/floor-remove proportionality, swap k/nonmint compatibility, atomic rollback and domain caps with explicit preconditions above. Cross-entry bootstrap/swap/add/remove use one lock; caught callbacks retain outer success, propagated failure rolls back/releases lock. Exact payer/pool/recipient deltas reject tax tokens, false/revert transfers; honest no-return tokens tested. Read-only callbacks can observe intermediate CEI state; no oracle/MEV/arbitrary-token/production guarantee.
- **Actual verification:** forge fmt --check; forge build; forge test -vv; forge test -vv --fuzz-runs 1024 all exit0. 71 passed/0 failed/0 skipped each run =27 new(24 deterministic+3 fuzz)+44 preserved(37 deterministic+7 fuzz). Final two validations: 10*(256+1024)=12800 fuzz executions,3840 new liquidity cases; sequence property executes8 swap/add/remove rounds with2 LPs and donations per case. Full uint112 sqrt fuzz, bounded established-liquidity/sequence fuzz and deterministic cap/ratio/dust extremes; independent Newton and arithmetic references.
- **Proof limits/toolchain:** bounded operation-sequence fuzz is NOT a Foundry stateful invariant handler; handler/shrinking/reachability review deferred to separately assigned P1 Final Review. No gas benchmark/audit/independent review. Foundry1.7.1/4072e48705af9d93e3c0f6e29e93b5e9a40caed8, Solc0.8.26+8a97fa7a, Cancun/optimizer200/viaIR=false/compiler SHA d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef unchanged. No Solidity compiler warnings; Forge lint3 timestamp notices (2 deadline guards+existing equality test), known nonblocking readonly signature-cache warning; no global edits.
- **Corrections/next:** initial reference constant required uint256 cast; test locals hit stack-too-deep, fixed with helper/scoped locals, no viaIR/toolchain change and no assertion/test removal. Local CI config unchanged; hosted CI NOT RUN/no remote. No RPC/fork/Anvil node/sign/broadcast/public deploy/push/PR/merge/v4 integration. Only in-process test EVM deployments. Owner decisions G0A/G0B/five ADRs and independent acceptance remain OPEN; next recommendation review P1-03, then separately assign P1 Final Review. STOP: no automatic review/Phase2. Exact final commit/checksum in task report.

### 11.12 P1-04 Final invariant/security/integration review — TEST ONLY

- **Authority/preflight:** explicit P1-04 testing/Lab bug-fix/local commit assignment. Exact input2.11-DRAFT/4141 lines/SHA256 84bdfadaa11ace792a95754d392aeb876c2148b9a9db6bdc1f3049f065db380e; HEAD d7e6afbf8b58b81a42600549db2d6035b6a55f5d, feat/p1-03-liquidity-accounting CLEAN/no remote. New branch test/p1-04-final-invariants; no reset/cleanup/history rewrite. §11.3..11.11 remain historical, including previously deferred harness now implemented here.
- **Reviewed scope:** every Lab Solidity source/helper and all71 prior tests; ReserveProductProbe uint128 product bounds, Math uint112/fee/rational rounding, Pool bootstrap/reseed/swaps/LP/transfers/CEI/shared lock/authorization/surplus/rollback. No unsupported-token/economic/production/v4 audit claim or external independent reviewer.
- **Files:** create test/lab/ConstantProductInvariant.t.sol, test/lab/ConstantProductSecurityReview.t.sol, test/lab/helpers/AMMHandler.sol, test/lab/helpers/ReferenceAMM.sol; modify src/lab/ConstantProductPool.sol (safeCall word validation only), test/lab/helpers/MockLabToken.sol (malformed return modes), foundry.toml (bounded invariant profile), this Master/handoff. All71 old tests, Math/Probe sources, compiler/CI/dependency configuration otherwise preserved. No dependency installed or vendored.
- **Harness architecture:** native Forge targetContracts/targetSelectors discovery ABI, one allowlisted handler/eight actions,4 funded actors (handler bootstrap authority +3 addresses). Three fixtures fee0/30/9999. [Foundry handler/afterInvariant guidance](https://www.getfoundry.sh/guides/invariant-testing) and [discovery interface](https://github.com/foundry-rs/forge-std/blob/master/src/StdInvariant.sol) consulted; API actually executed on pinned Foundry1.7.1. Public mock setters/pool/math are NOT random targets; mutations occur only through constrained actions.
- **Actions/domain:** seed bootstrap or reseed, add with independent payer/recipient, owner remove, both swap directions, donate, full withdrawal via each owner, classified negative actions. Seeds include(1,1), random positive reserves≤1e6, near-cap(M−10000,M−10000),(1,M),M=2^112−1; budgets≤1e6/swaps≤1e5/donations≤1e4. Campaign is bounded, not exhaustive full-domain proof. Empty/uninitialized/donated states valid; dust/cap/zero-output reverts explicitly expected, never silently catch arbitrary errors.
- **Independent model:** ghost R0/R1/T/per-actor shares/inventory/allowances/donation totals and independently stored fixture fee; updated only from predicted inputs/outputs, NEVER from actual pool returns/getters. Production getters/returns checked against model. Newton sqrt differs from production binary search; swap maximizes fee-adjusted remaining-reserve inequality; add binary-searches feasible shares instead of min quotients; burn uses quotient/remainder decomposition. Exact integers only; T²≤R0*R1 maintains bounded model search proof. Known vectors and injected reserve/share/inventory read drift validate reference/checker behavior.
- **INV-01/02/04:** after every randomized call, actual balances=ghost reserves+ghost donation totals; surplus getter checked; supply=sum four ownership ledgers, per-actor balances/inventories/allowances compared independently; positive live state or all-zero empty state, caps and T²≤k checked. Token supply stays4*initial actor funds. These comparisons apply before bootstrap and after full redemption/reseed.
- **INV-03/08:** every successful burn debits only predicted caller ownership. Negative owned+1 burn must return InsufficientShares; fingerprint before/after each classified revert includes bootstrap flag/reserves/supply/all LP balances/both pool+all actor balances/token supply/allowances. Additional deterministic regressions cover failed second transfer and malformed return through all entry points; failure configuration restored outside the rejected pool call.
- **INV-05/06/09:** each successful swap checks independent maximal rational output, gross input retained once, exact reserve/inventory/allowance transitions, unchanged ownership/supply and kAfter≥kBefore. k monotonicity is checked ONLY around swaps, never globally across burns. Fee0/30/9999 and previous fee-vs-no-fee regression check retained fee semantics, not guaranteed LP profit.
- **INV-07/10:** add predicted feasible shares/ceil inputs stay inside budgets and cannot dilute old raw backing; remove predicted floor entitlements only if both positive. Donations alter only inventory/surplus, not tracked reserves/shares or reserve-derived quote. Full withdrawal leaves only donations; reseed cannot claim old surplus. First-provider price choice, coarse rounding and dust exit liveness remain conditional limitations §11.11.
- **Non-vacuity:** fail_on_revert=true, show_metrics=true; handler asserts exact error selectors for expected pool reverts and counts actual success AFTER execution. afterInvariant requires actual initialization/reseed/donation work and emits success/expected-revert/ineligible counters. Deterministic handler exercise verifies all8 negative categories and successful major actions; mock-read drift test confirms accounting checker fails on each injected violation. Forge dispatch metrics include ineligible actions and must not be called successful execution counts.
- **Execution evidence:** forge fmt --check/build/test -vv/test -vv --fuzz-runs 1024 all PASS,80 passed/0 failed/0 skipped per full run:71 preserved+6 new deterministic security tests+3 inherited invariant fixtures. Overall67 deterministic+10 ordinary fuzz+3 fixture invariant tests; INV01..10 grouped into ONE checker plus transition assertions, not ten separately executed invariant functions. Ordinary fuzz10*(256+1024)=12800 cases across final full runs, seed0x9.
- **Stateful bounded/extended:** standalone match-path test/lab/ConstantProductInvariant.t.sol -vv at128 runs/depth32 and env FOUNDRY_INVARIANT_RUNS=256 FOUNDRY_INVARIANT_DEPTH=64 at256/depth64, each of3 fixtures PASS/0 unexpected handler reverts/0 discards. Per fixture4096 and16384 calls; standalone totals12288+49152=61440 calls. Including bounded invariants inside both final full regressions:86016 dispatched calls/1920 histories. Earlier development runs excluded; repeats/common seed are not independent security proofs.
- **Coverage interpretation:** fee30 standalone bounded printed final-history successes bootstrap1/reseed4/add1/remove6/swap0=2/swap1=6/donation3/fullExit4,9 checked expected reverts/6 ineligible. Extended final-history fee30:1/8/6/17/7/4/8/9 respectively,13 expected/12 ineligible. These counters describe final printed histories, NOT aggregate across all runs; removal count can include multiple owners in one full-exit action. Aggregate dispatch extended per fixture: add2009/donate2092/fullExit2058/negative2133/remove2056/seed1972/swap0=2060/swap1=2004. High-fee extended final-history swap1 success0, while bounded final-history swap1 success2; no claim every action succeeds in every history.
- **Finding P104-01 — LOW, FIXED:** precondition token returns32-byte noncanonical bool word2 after moving tokens; reproduction configureReturnMode(1), bootstrap(1000,1000). Root: abi.decode(result,(bool)) itself reverts with empty error before TransferFailed; impact typed error/UX inconsistency, not fund loss or bypass. Pre-fix testMalformedBoolReturnsTypedErrorAndRollsBackBootstrap FAILED and -vvvv trace saved locally /tmp/liqsentry-p104-01-before-fix.log (pool empty revert, assertion mismatch). Fix validates32-byte word as uint256==1; false/noncanonical/short/long data consistently TransferFailed, empty honest return still accepted. Bootstrap and swap/add/remove rollback/recovery regressions PASS after fix; no test removed/disabled/weakened.
- **Known-limit disposition:** tiny-share/one-sided-zero redemption can revert by declared policy; surplus stranded; honest standard tokens only; callback view getters expose intermediate CEI state; authority sets initial raw price. Existing concrete dust/donation/deficit/reentry tests reproduce boundaries; no architecture expansion/sync/sweep/LP transfer/oracle added. No unresolved confirmed Critical/High/Medium finding in scoped review, no audited/MEV-proof/production-ready claim.
- **Toolchain/corrections:** Foundry1.7.1/4072e48705af9d93e3c0f6e29e93b5e9a40caed8, Solc0.8.26+8a97fa7a/compiler SHA d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef, Cancun/optimizer200/viaIR=false unchanged. Handler locals initially stack-too-deep, fixed memory contexts; optional discovery getters added after probe warnings; deterministic seed bit packing corrected to intended balanced fixture; assembly formatting needed second pass. No Solidity compiler warnings;3 known timestamp lint notices and readonly global signature-cache warning, no global edit.
- **Gas MEASURED:** local forge test --gas-report on four successful-operation tests (testAddRatioAndRecipientOwnership, testBootstrapOwnershipAndRawDecimals, testSwapZeroForOneExactDeltasAndFeeRetention, testSwapOneForZeroAndSelfRecipient),4 PASS; report at /tmp/liqsentry-p104-gas-success.log. Pool callee ranges: bootstrap299852..299890(4 calls),add134445(1),remove82820..129885(2),swap102188..118952(2); deployment1703091 gas/8221-byte deployment size. Mock-instrumented local EVM/call temperature/fixture dependent; measured calls, not public-chain estimates or general gas bounds. Earlier mixed success/revert gas sample not used for these figures; no gas optimization added.
- **Acceptance matrix:** Math/Swap/Reserves/LP/Fees/Surplus/Invariants/Toolchain/local verification/Git/docs = evidence-backed PASS at scoped Lab level; Security=PASS_CANDIDATE self-review; hosted CI=NOT_RUN/no remote. Overall Phase1 engineering PASS_CANDIDATE, NOT OWNER_APPROVED. Existing CI unchanged and would use bounded invariant profile; no hosted execution claimed. Owner walkthrough of amountOut/fee vs impact/v2-v4 distinction, Phase1 sign-off, G0A/G0B and five production ADR decisions remain OPEN.
- **Stop/next:** recommend Phase1 Owner Acceptance review of exact diff/findings/evidence; Phase2 official v4 backbone only after separate assignment and applicable approvals. No TrustLaunch edit/RPC/fork/Anvil node/sign/broadcast/public deploy/push/PR/merge/Claude delegation. Only isolated in-process test EVM deployments. Final commit/checksum/clean status in task report, no self-referential commit hash here.

### 11.13 P2-00 Official Uniswap v4 local integration foundation — LIMITED SPIKE

- **Authority/preflight:** explicit P2-00 dependency/install/build/initialize/test/local commit authorization; not full Phase2/G0A/G0B/five ADR acceptance. Input2.12-DRAFT/4166 lines/SHA256 439ad83ea3167d46ba5c00f53b58de942606075c243f77453126b187041938cc; HEAD3be57177ea1ef27cd7fd09c8b5bc79265b8de67a, test/p1-04-final-invariants CLEAN/root remote NONE. Branch feat/p2-00-v4-integration-foundation; no reset/cleanup/rebase/history rewrite. Prior technical chapters/§11.3..11.12 remain historical.
- **Files:** new .gitmodules, lib/v4-periphery gitlink, remappings.txt, test/integration/v4/V4Initialization.t.sol and helpers/FixturePrice.sol + MockUSDC.sol; modify foundry.toml/.github/workflows/ci.yml/this Master/handoff. ALL src/lab and test/lab files byte-for-byte preserved; no upstream source modifications, generated artifacts/compiler/secrets staged.
- **Actual pins/graph:** official [periphery](https://github.com/Uniswap/v4-periphery/tree/545a5d2a87228167edde48f3b9eda122d1e3c4d6)545a5d2a87228167edde48f3b9eda122d1e3c4d6 → core59d3ecf53afa9264a16bba0e38f4c5d2231f80bc + Permit2cc56ad0f3439c502c246fc5cfcc3db92bb8b7219; core → Solmate4b47a19038b798b4a33d9749d25e570443520647 + OZdbb6104ce834628e473d2173bbc9d47f81a9eec3. Gitlinks/HEAD/clean/fsck checked for all5 installed repos. Solmate is core's pin, NOT Router's8d910d8 candidate; this local selection does not accept/rewrite ADR-0001.
- **Dependency boundaries/licenses:** one periphery top-level submodule, selected nested production closure only; forge-std/ds-test/gas-snapshot/Permit2's separate transitive clones stay uninitialized (minus entries expected in recursive status), no duplicate compiled Solmate/OZ. Core PoolManager BUSL-1.1 with MIT libraries; periphery/Permit2 MIT; Solmate imported tokens/auth AGPL-3.0-only; OZ MIT, upstream notices retained. Source/license inventory is not production legal/security approval.
- **Reproduce checkout:** git submodule update --init lib/v4-periphery; git -C lib/v4-periphery submodule update --init lib/v4-core lib/permit2; git -C lib/v4-periphery/lib/v4-core submodule update --init lib/solmate lib/openzeppelin-contracts. Six explicit remappings include both openzeppelin-contracts/ and @openzeppelin/ aliases to SAME OZ pin, auto_detect_remappings=false. Universal Router2.1.2 annotated tag20bdd862ad1749adee99ae8dbd3b08787365353e peeled via read-only ls-remote to802fe4c18f47300e0f183e2a42e9146ec2ea9fc3; NOT installed/built/deployed here.
- **Compiler compatibility boundary:** concrete Permit2.sol requires EXACT0.8.17; periphery imports ^0.8 interfaces/SignatureVerification(^0.8.17), compatible with0.8.26. Only that required Permit2 source subset compiled. No claim Permit2 implementation compiles with0.8.26 or full Router/payment graph works; later Permit2 deployment needs separately verified compiler/artifact strategy, no upstream pragma edits or global compiler change.
- **Actual profile:** Foundry1.7.1/4072e48705af9d93e3c0f6e29e93b5e9a40caed8, Solc0.8.26+8a97fa7a/SHA d5f23436f443edb85d8e76906d12f0a86ce0490e7663a9e608efeb7a93f149ef; Cancun/optimizer200/ffi=false. Default P1 viaIR=false unchanged; additional v4 profile/restrictions compile lib/v4-periphery/** + test/integration/v4/** with viaIR=true/200. Artifact metadata confirms separate settings. IPFS bytecode metadata retained; differs from upstream release profiles44444444/PosM500/descriptor1/bytecode_hash=none, NOT public deployed-bytecode matching proof.
- **Build vs runtime:** PoolManager and StateView actually deployed in Foundry EVM, owner=test contract/protocolFeeController=0, manager link/code verified; no raised code-size limit. Runtime-template byte sizes PoolManager17151/StateView2784/PositionManager19774/PositionDescriptor24281, all≤24576. PosM/descriptor creation artifacts checked via getCode but NOT deployed, no LP operation. No Permit2 implementation/Router/Quoter/custom hook/oracle deployment or v4 swap/modifyLiquidity calls.
- **Tokens/key:** official Solmate WETH18 real deposit/withdraw tested; test-only unrestricted-mint MockUSDC6 (not USDC/USD-backed). CREATE2 searches bounded4096 salts deploy actual MockUSDC below AND above same WETH address, no etch/order spoof. Each key sorted by uint160 address, fee3000=0.30%=30bps (not P1 bps units), tickSpacing60, hooks=0; full5-word ABI hash checked against PoolIdLibrary. PoolId alone lacks manager/chain context; two real managers with same key/ID have independent slot0, explicitly tested.
- **Price proof:** target3000 whole MockUSDC/WETH is fixture, not oracle/market price. For WETH0 use(a0,a1)=(1e18,3000e6), for WETH1 reverse; S=isqrt(floor(a1*2^192/a0)). Newton sqrt plus exact inequalities S²*a0≤a1*2^192<(S+1)²*a0 verify floor independently. Helper domain target1..1e6 bounds numerator<2^252/S<2^116, checked SafeCast; canonical decode FullMath handles512-bit products and enforces S≤uint128.max. Core boundary tests independently exercise full160-bit allowed range, not this bounded helper.
- **3000 vectors:** WETH0 S=4339505179874779489431521/tick−196257/P18=2999999999999999999999; WETH1 S=1446501726624926496477173928747177/tick196256/P18=3000000000000000000000. Python bigint isqrt and exact rational tick-power witnesses separately confirm both; no JS/float reference. Floor S biases canonical down/up respectively; fuzz canonical tolerance≤1 raw P18 unit, never force target equality.
- **Initialization evidence:** official initialize called directly (no unlock/settlement needed); exact Initialize event emitter/signature/indexed ID/currencies/data fee/spacing/hook/S/tick verified. StateView.getSlot0 cross-check StateLibrary.extsload, tick bracket via TickMath, stored lpFee3000/protocolFee0, liquidity0/feeGrowth0/manager token balances0. Initialization creates price state, not liquidity, LP ownership or any swap execution.
- **Negative/boundary evidence:** reversed/equal currencies exact CurrenciesOutOfOrderOrEqual; spacing0/−1/32768 reject exact TooSmall/TooLarge and1/32767 initialize; S0/MIN−1/MAX/uint160.max reject InvalidSqrtPrice, MIN andMAX−1 valid; duplicate PoolAlreadyInitialized preserves state; fee1000001 rejected LPFeeTooLarge, static0/1000000 accepted by core initialize; zero-hook dynamic flag and nonzero no-flags address0x4000 rejected HookAddressNotValid. Selectors/args from pinned ABI/source, no mocked manager or custom hook implementation.
- **Verification:** forge fmt --check, forge build, forge test -vv, forge test -vv --fuzz-runs 1024 all PASS. Both final full runs92 passed/0 failed/0 skipped=80 preserved+12 integration(11 deterministic+1 fuzz); aggregate78 deterministic/11 ordinary fuzz/3 P1 invariant fixtures.11*(256+1024)=14080 ordinary fuzz cases across full runs; separately integration suite12 PASS/fuzz256. Each full run preserves all3 invariant fixtures128 runs/depth32/4096 calls each/0 unexpected reverts;24576 calls across final two full regressions. P1-04 extended256×64 remains historical, not rerun/claimed in P2-00.
- **Warnings/corrections:** initial build missing @openzeppelin alias from IWETH9 import; resolved to same pinned OZ, no source patch. Fixture uint160 cast lint resolved via official checked SafeCast; final no Solidity compiler warnings,3 existing timestamp lint notices and known read-only signature-cache warning; no global cache/toolchain modification. Required imports/profile build succeeded; all runtime integration cases PASS, no assertion/test removed to hide failure.
- **Gas MEASURED:** forge test --match-test testInitializeBothActualTokenOrderingsAndEvents --gas-report,1 PASS; official PoolManager.initialize two successful calls52306..52356 gas; deployment3787265 gas/17368 creation+args bytes. Local fixture/call-temperature/profile dependent, not Sepolia estimate; no production bytecode/gas parity claim.
- **Security/CI/limits:** no confirmed scoped correctness bug requiring Lab/upstream fix; sorted full key/manager identity/decimal orientation/fee units/hook flags/state rollback explicitly tested. Official code does not make the whole app safe; initialization permissionless, future price races/settlement/approvals/token economics/upstream admin/ABI-runtime drift remain OPEN. CI keeps pinned actions/compiler, enables top submodule checkout + selected nested gitlink init; local commands ACTUALLY_EXECUTED, hosted CI NOT_RUN/root remote NONE.
- **Disposition/stop:** P2-00 PASS_CANDIDATE limited integration foundation; Phase1/full Phase2 acceptance/G0A/G0B/five production ADRs remain OPEN. Recommend Owner review exact graph/profile/read-back then separately assign P2-01; do not begin it. Read-only official dependency downloads occurred; no root remote write/push/PR/merge/RPC/fork/Anvil node/public deploy/sign/broadcast/TrustLaunch edit/Claude delegation. Only isolated test-EVM deployments/initialization; no v4 swap/LP/custom hook/oracle/dynamic-fee implementation. Final local commit/checksum/clean status in report, no self-reference here.

### 11.14 P2-01 Real Uniswap v4 liquidity & exact-input swap — LOCAL TEST EVM ONLY

- **Authority/handoff:** Owner assigned P2-01 to Claude while Codex quota was exhausted; local Foundry-EVM implementation/tests/self-review/local commit authorized; NOT Router/Permit2/LP NFT/hook/oracle/dynamic fee/push/PR/merge/deploy. Claude preflight: cwd /home/tienm/blockchain/liqsentry, branch feat/p2-00-v4-integration-foundation, HEAD d89f64c2dd9e57069d3f77be7358ae23fbbb607e, Master 2.13-DRAFT/4189 lines/SHA256 6606a25a8ca367615dcf1ead0e2d1ecafb394f0b85bfecab7496dd1bda49cc4c, tree CLEAN, no stash, root remote NONE, no P2-01 branch/diff. Pins re-verified: periphery545a5d2a/core59d3ecf5/Permit2cc56ad0f/Solmate4b47a190/OZ dbb6104c; Foundry1.7.1, Solc0.8.26, Cancun, v4 viaIR profile unchanged. Baseline rerun 92/0/0 before edits. New branch feat/p2-01-v4-liquidity-swap; no reset/clean/rebase/history rewrite.
- **Files:** new test/integration/v4/V4LiquiditySwap.t.sol (22 tests), helpers/V4SwapReference.sol (independent single-step closed form, FullMath only as 512-bit arithmetic), helpers/V4SettlementProbe.sol (owner-gated explicit settlement probe paying from its own inventory); modify only this Master. src/lab, test/lab, P2-00 test/helpers, foundry.toml, remappings, CI, submodules byte-for-byte unchanged. Existing CI `forge test -vv` covers the new suite; hosted CI NOT_RUN.
- **Official code exercised:** PoolManager.initialize/unlock/modifyLiquidity/swap/sync/settle/take, StateView, StateLibrary/TransientStateLibrary, upstream v4-core test adapters PoolModifyLiquidityTest/PoolSwapTest + CurrencySettler. Adapter settlement: inside unlockCallback, negative delta → sync(currency) → transferFrom(msg.sender payer → PoolManager) → settle(); positive delta → take(currency, msg.sender). Adapters are UNLICENSED upstream TEST code compiled only in tests; not a router or LP product.
- **Liquidity evidence:** both real orderings (WETH currency0 with MockUSDC above; WETH currency1 with MockUSDC below), fee3000/spacing60/hooks0, ranges [−202260,−190260] and [190200,202200] aligned and bracketing start ticks −196257/196256, L=2e16 (~95 WETH + ~285k MockUSDC each). Exact approvals; returned BalanceDelta = (−ceil amount0, −ceil amount1) of the independent formula; LP/manager balances ±exact; allowance→0; active liquidity, adapter-owned position, tick gross/net ±L read back; price/fee growth unchanged; ModifyLiquidity event (sender=adapter) precedes two settlement Transfer logs; no open deltas, manager relocked. Singleton WETH balance = sum of both pools' deposits, never one pool's reserve. Out-of-range positions are single-sided (above: WETH only; below: MockUSDC only) and inactive.
- **Swap evidence:** exact input = amountSpecified<0; zeroForOne = (input token is currency0); default limits MIN+1/MAX−1. Python-bigint golden vectors (L=2e16, fixture price 3000): 1e18 WETH → 2982855620 raw MockUSDC (fee 3e15), 3000e6 MockUSDC → 994285206705014474 wei (fee 9e6), identical across both orderings; resulting sqrtPrice and feeGrowthGlobal deltas exact. Each swap verifies input delta −consumed, output delta +out, trader/manager balances, no excess pull (allowance remainder), sqrt/tick read-back + TickMath bracket, direction, unchanged in-range liquidity, exact input-side fee growth with output side flat, protocol fee0, Swap event (sender=adapter) → input Transfer → output Transfer, zero open deltas. Fuzz exact-input both directions/orderings vs reference (≤10 WETH or ≤30000 MockUSDC, single-step precondition asserted).
- **Partial fill:** 10 WETH with limit floor(sp·999/1000) consumes exactly 366613726735874032 (fee 1099841180207623), out 1095445115, price==limit, remainder stays with trader and in allowance. Limit fuzz (≤10% sqrtPrice) exercises partial and full branches (mutation-proven). Liquidity exhaustion: 1000 WETH at MIN+1 crosses tickLower, active liquidity0, price ends at limit, consumed<specified, output ≤ deposit with ≤2 raw rounding units. **P201-O1 (design finding, not a core bug):** official core does NOT revert an exact-input partial fill and PoolSwapTest has no min-out/full-consumption check; production Router/UI must enforce amountOutMinimum and decide full-consumption policy (ADR-0004/ARC-D04).
- **Static LP fees:** 3000 pips = 0.30%; feeGrowthGlobal += floor(fee·2^128/L); round trip (1 WETH then all MockUSDC back) loses value and ends below start price; liquidityDelta0 poke collects exactly floor(growth·L/2^128) per currency (fee−1 ≤ collected ≤ fee) to the adapter caller; position fee checkpoint updated; protocolFeesAccrued0.
- **Settlement evidence (probe):** Correct path trace — after swap input −A/output +out/2 open deltas; sync selects input and snapshots pre-transfer reserves; settle paid==A, input cleared/1 open; take clears output/0 open; sync slot reset; same golden deltas as the adapter path. Rejected with exact CurrencyNotSettled and full fingerprint rollback: no settle; pay input but never take; underpay 1 wei; take output+1; take without entitlement; transfer→settle without sync (ERC20 falls to native accounting, paid0); transfer→sync→settle (paid0); double settle then re-withdraw. Double settle alone: second settle paid0, payer debited once. Nested unlock AlreadyUnlocked; swap/modifyLiquidity/take/settle outside unlock ManagerLocked; probe and both official adapters reject non-manager unlockCallback; probe owner gate.
- **Negative/atomicity:** zero amount SwapAmountCannotBeZero; zeroForOne limit ≥current or =MIN and oneForZero ≤current or =MAX → PriceLimitAlreadyExceeded/PriceLimitOutOfBounds with exact args; allowance 1 wei short and balance short → solmate Panic(0x11) after core swap had mutated state, fingerprint (slot0/liquidity/feeGrowth/position/balances/allowances) unchanged. Liquidity: TicksMisordered (equal/reversed), TickLower/UpperOutOfBounds(±887280), TickMisaligned, CannotUpdateEmptyPosition, SafeCastOverflow (remove from empty, delta>int128), TickLiquidityOverflow (maxPerTick independently uint128.max/29576), PoolNotInitialized; add with token1 allowance1 reverts after token0 already settled and the whole position/ticks roll back.
- **Ownership semantics — P201-O2:** core position owner = msg.sender of modifyLiquidity = adapter address (independent keccak key); LP EOA owns nothing in core; two LPs with the same salt merge; a different salt isolates; a stranger with no tokens withdrew half the shared position via the adapter. The test adapter has no per-user ownership/auth → never an LP product path; LP NFT/ownership belongs to Phase3 PositionManager work.
- **P201-O3 (indexer):** IPoolManager natspec calls Swap amounts "delta of the pool", but pinned code emits caller-perspective BalanceDelta (input negative); asserted equal to the returned delta. §9 indexer must use caller-perspective signs. Upstream unchanged.
- **Other observations:** sync is not lock-gated (transient only); one Foundry test is one transaction so transient storage persists across calls — each test unlock ends via settle/take, resetting the sync slot. No bug found in P2-01 helpers after self-review; no upstream/Lab/P2-00 edits. Initial lint flagged narrowing casts in new helpers/tests; replaced with v4 SafeCast (checked), no lint suppression.
- **Verification:** forge fmt --check PASS; forge build PASS, no Solidity compiler warnings, only 3 pre-existing block-timestamp lint notices; forge lint test/integration/v4 clean. forge test -vv 114 passed/0 failed/0 skipped (10 suites); forge test -vv --fuzz-runs 1024 114/0/0; P2-01 suite alone 22/0/0 (20 deterministic + 2 fuzz). 13 fuzz properties ×(256+1024)=16640 cases across final full runs (P2-01: 2560). Each full run: 3 P1 invariant fixtures 128 runs×depth32=4096 calls, 0 unexpected reverts. Mutation sanity in scratch, files restored byte-identical by SHA256: golden+1, reference price rounding, partial-branch consumed, full-branch output, probe underpay, probe missing sync, fee-owed+1, deposit rounding down — 8/8 detected.
- **Gas MEASURED (local, not an estimate):** forge test --gas-report on the two golden swap tests: PoolModifyLiquidityTest.modifyLiquidity first in-range add (end-to-end unlock+callback+2 settlements, both orderings) 275888..293301; PoolSwapTest.swap WETH→MockUSDC 135239..135373; MockUSDC→WETH 135459..136180; PoolManager.initialize 52306..52356. Includes adapter overhead/cold access; the report does not attribute core rows to adapter-originated calls. Not Router/Sepolia/production gas.
- **Limits:** no Universal Router/Permit2/PositionManager/LP NFT/exact-output/hook/oracle/dynamic fee/Anvil node/public deployment; reference covers single in-range steps only (multi-step crossing checked by bounds, not exact); MockUSDC test token and price3000 fixture are not market facts; no audit/production-ready claim.
- **Disposition/stop:** P2-01 PASS_CANDIDATE (local official-core liquidity/exact-input/settlement). Phase1/full Phase2/G0A/G0B/five production ADRs remain OPEN. Recommend Owner review of P201-O1..O3, then a separate P2-02 assignment (Universal Router exact-in/out, Permit2/approval policy per ADR-0004). No push/PR/merge/RPC/fork/Anvil/public deploy/sign/broadcast/private key/TrustLaunch edit. Final commit/checksum in task report, no self-reference here.

### 11.15 P2-02 Official Universal Router & Permit2 secure swap execution — LOCAL TEST EVM ONLY

- **Authority/preflight:** Owner assigned P2-02 to Claude (local Foundry EVM; no PosM/hook/oracle/dynamic fee/push/PR/merge/deploy). Verified entry: branch feat/p2-01-v4-liquidity-swap, HEAD e7cd75d1b516a8400ea080d46e3d67e1e67be0af, Master 2.14-DRAFT SHA256 71c3466ecb4a455307a6ecdf2d4f03219e3f811c2fb80a429d609bf9091340c9, CLEAN, root remote NONE; baseline 114/0/0. New branch feat/p2-02-universal-router-permit2; no reset/clean/rebase.
- **New pins (read-only downloads):** root gitlinks lib/universal-router = tag 2.1.2 (annotated 20bdd862…) → 802fe4c18f47300e0f183e2a42e9146ec2ea9fc3 (UR gitlinks periphery545a5d2a/Permit2 cc56ad0f identical to existing graph; nested solmate 8d910d87 and v3-periphery b325bb09 initialized); lib/v2-core = tag v1.0.1 → 4dd59067c76dea4a0e8e4bfdda41877a6b16dedc; lib/v3-core = tag v1.0.0 → e3589b192d0be27e100cd0daaf6c97204fdb1899. UR imports v2/v3-core from npm: tarballs v2-core1.0.1/v3-core1.0.0/OZ5.0.2 sha512 MATCH UR yarn.lock; v2-core contracts byte-identical to npm; every npm v3-core file identical to git (git adds implementation files only); existing OZ dbb6104c ("Release v5.0.2") identical to npm 5.0.2 → no second OZ. No upstream edits.
- **Remappings/profile:** added @uniswap/v2-core, v3-core, v3-periphery (UR gitlink), @uniswap/universal-router, and context remappings `lib/universal-router/:solmate/` + `lib/v4-periphery/lib/permit2/:solmate/` → solmate 8d910d87 (UR/Permit2 own pin; its SafeTransferLib differs from core's 4b47a190 only by address masking, so UR/Permit2 keep upstream code). UR compiled under existing v4 profile (viaIR/200 runs/IPFS metadata), restriction lib/universal-router/**; runtime 21253 bytes ≤ 24576. NOT upstream release profile (3000 runs, bytecode_hash none) → no deployed-bytecode parity claim.
- **Permit2 compiler boundary:** Permit2.sol pragma =0.8.17. solc-linux-amd64-v0.8.17+commit.8df45f5f fetched from solc-bin d0728e01 (same pinned commit as CI 0.8.26), sha256 99f2070b776e9714f1f76c43c229cf99b8978a92938ee8d2364c6de11c1a03d4 from that list.json, stored .tools/ (gitignored); global svm/toolchain untouched. `[profile.permit2]` (FOUNDRY_PROFILE=permit2 forge build) = upstream Permit2 profile: viaIR, 1e6 runs, bytecode_hash none, london → out-permit2/ (gitignored); default profile may read ONLY that artifact (fs_permissions) and deploys it via vm.deployCode; test asserts metadata compiler/settings. Provenance: compiling canonical-tag (0x000000000022D473…BA3) source with the same binary/profile reproduces upstream DeployPermit2 runtime byte-for-byte (9152 bytes, immutables masked, 0 diffs); pin cc56ad0f build is same length but different jump layout because 10 src files were refactored after the canonical tag.
- **Router fixture:** official UniversalRouter(RouterParameters) with permit2=real Permit2, weth9=Solmate WETH, v4PoolManager=official PoolManager; v2/v3 factories, v3/v4 PositionManager, spokePool = official UnsupportedProtocol and init-code hashes 0, exactly like upstream DeployUniversalRouter.mapUnsupported. v2/v3/migrator/Across/PosM commands therefore unverified. Liquidity is seeded only in setUp through the P2-01 adapter.
- **Commands/actions exercised (constants from pinned libs, asserted equal to ADR-0004 literals):** execute(bytes,bytes[],uint256); V4_SWAP 0x10 with fixed-input `0x060b0f` (SWAP_EXACT_IN_SINGLE, SETTLE(input,amountIn,payerIsUser), TAKE_ALL), settle-all `0x060c0f`, exact-output `0x080c0f` (SWAP_EXACT_OUT_SINGLE, SETTLE_ALL(maxIn), TAKE_ALL(amountOut)); PERMIT2_PERMIT 0x0a (+0x8a allow-revert); PERMIT2_TRANSFER_FROM 0x02; SWEEP 0x04; V4_POSITION_MANAGER_CALL 0x14; 0x90; placeholder 0x0f. Payment path: V4SwapRouter._pay → Permit2.transferFrom(msgSender, PoolManager) (AllowanceTransfer). V4Router uses fixed MIN+1/MAX−1 price endpoints; no user sqrtPriceLimit.
- **Exact input:** both directions × both orderings, golden vectors unchanged from P2-01 (1 WETH→2982855620; 3000e6→994285206705014474) with minOut set to the exact golden value; fuzz (≤10 WETH/≤30000 MockUSDC). Verified: payer balance −amountIn, recipient +out, L1 and L2 allowances −actual spend, L2 expiration/nonce unchanged, PoolManager balances, router WETH/MockUSDC/ETH residue 0, zero open deltas, locker cleared, sqrt/tick/fee growth vs reference, Swap→input Transfer→output Transfer.
- **Exact output:** both directions × both orderings with Python golden inputs (3000e6 MockUSDC out ← 1005763423654489678 wei; 1e18 WETH out ← 3017290272 raw) at tight and 2× maxIn — only the actual debt is pulled, remainder stays as allowance; fuzz exact-out. Shortfall (1,000,000 MockUSDC requested) → V4ExactOutputUnfilled(requested, delivered<requested); exact-out success never inferred from a BalanceDelta alone.
- **Slippage/deadline:** amountOutMinimum enforced at swap action AND TAKE_ALL (V4TooLittleReceived(min,actual)); amountInMaximum at swap action AND SETTLE_ALL (V4TooMuchRequested); equality passes. Deadline: past and deadline+1 → TransactionDeadlinePassed, equality executes. All failures fingerprint-checked (pool, balances, router residue, L1, L2 tuples) = full rollback.
- **P201-O1 partial-fill disposition (Owner policy still OPEN, ADR-0004 not approved):** (a) PoolManager partial fill = core consumed < amountSpecified at the router's fixed endpoint; (b) option A `0x060b0f` pays the full amountIn via SETTLE, leaves an unconsumed input credit → CurrencyNotSettled, full rollback — **full-input-or-revert is enforced and executable-proven (both orderings)**; (c) FLAG_ALLOW_REVERT (0x90) does NOT catch V4_SWAP failures (internal call), unlike PERMIT2_PERMIT (sub-call, swallowed under 0x8a); transaction success ≠ intended effect; (d) option B `0x060c0f` succeeds with partial fill, pulls only the consumed input, output ≤ pool inventory, router residue 0, BUT the unspent remainder stays live in BOTH L1 and L2 allowances until revoked/expired; amountOutMinimum still guards it. Mutation check: switching A's SETTLE to SETTLE_ALL makes the partial fill succeed — SETTLE is the enforcement point. Recommendation for Owner: keep option A + bounded caps + expiration=deadline.
- **P201-O2 disposition:** MITIGATED in the router integration scope — V4_SWAP rejects BURN_POSITION/DECREASE_LIQUIDITY (UnsupportedAction), TAKE without credit → CurrencyNotSettled, V4_POSITION_MANAGER_CALL with DECREASE → OnlyMintAllowed (checked before the call), router.unlockCallback → NotPoolManager; seeded adapter position/pool/balances unchanged. The upstream test adapter itself remains unsafe (P2-01 regression kept) and is never on an application path. OPEN for production LP architecture (Phase 3 PositionManager/NFT auth).
- **P201-O3 disposition — indexer data contract:** pinned PoolManager emits Swap(id, sender, amount0, amount1, …) with CALLER-perspective BalanceDelta: input negative, output positive; sender = UniversalRouter (not the user). Asserted on every router swap: amountX = −(PoolManager balance change of currencyX); exact-out output amount = requested. Indexer (§9) must negate for pool reserves and attribute the user from the tx/transfer context, not from Swap.sender. NatSpec "delta of the pool" wording is misleading; upstream unchanged.
- **Permit2 AllowanceTransfer vs SignatureTransfer (not equivalent):** AllowanceTransfer stores (amount, expiration, nonce) per owner/token/spender, decrements on transferFrom (except uint160.max, which never decrements), expiry valid at equality and AllowanceExpired at +1, expiration 0 = current block (not forever), approve(0)/lockdown zero amount only, ERC20 (L1) revoke → TRANSFER_FROM_FAILED while L2 stays stored and revives on L1 re-approval; wrong spender/token → AllowanceExpired(0). Signed permit (local keys): stranger-submitted permit stores allowance and nonce+1; replay/invalidated nonce → InvalidNonce; wrong signer/tampered amount → InvalidSigner; sigDeadline+1 → SignatureExpired. SignatureTransfer: one-shot transfer, NO stored allowance, unordered nonce bitmap (5 then 0), spender bound to msg.sender (other caller → InvalidSigner), InvalidAmount, SignatureExpired, replay InvalidNonce. UR V4 payments use only AllowanceTransfer; SignatureTransfer is not on the router path.
- **Router authorization matrix:** neither layer / L1 only → AllowanceExpired(0); L2 only or L1 need−1 → TRANSFER_FROM_FAILED; L2 need−1 → InsufficientAllowance; L2 to wrong spender/token → InsufficientAllowance(0); L2 expired → AllowanceExpired; revoke blocks remainder. Stranger cannot spend another user's approvals (payer = msgSender) via V4_SWAP, PERMIT2_TRANSFER_FROM or direct Permit2. Signed PERMIT2_PERMIT+V4_SWAP in one execute works; replay → ExecutionFailed(0, InvalidNonce) and grants nothing under 0x8a; relayed signature → ExecutionFailed(0, InvalidSigner) (owner = caller); front-run permit makes strict plan fail while 0x8a plan succeeds and front-runner gains nothing.
- **Other security observations:** P202-O4 router honours ANY encoded TAKE recipient (payer stays msgSender) → recipient correctness is a builder/review duty; P202-O5 tokens left on the router are sweepable by anyone (SWEEP) → plans must leave zero residue (asserted after every success); P202-O6 bounded caps recommended — uint160.max L2 never decrements; P202-T1 test-harness finding: under viaIR, block.timestamp reads may be rematerialised after vm.warp (deadline test initially false-negative); fixed with explicit timestamps, router unaffected.
- **Verification:** forge fmt --check PASS; FOUNDRY_PROFILE=permit2 forge build (solc 0.8.17) PASS; forge build PASS (no Solidity compiler warnings, only 3 pre-existing block-timestamp lint notices; forge lint test/integration/v4 clean). forge test -vv 146/0/0 (12 suites) and --fuzz-runs 1024 146/0/0 = 114 preserved + V4UniversalRouter 21 (19 deterministic + 2 fuzz) + V4Permit2 11. Fuzz properties 15 → 15×1280 = 19200 cases across final full runs (P2-02: 2560). Invariants 3 P1 fixtures 128×32 = 4096 calls each per run, 0 unexpected reverts. Mutation sanity 6/6 detected, files restored byte-identical (exact-out fee rounding, SETTLE→SETTLE_ALL, golden+1, EIP-712 domain, unlimited L2, event sign).
- **Gas MEASURED (local, end-to-end UniversalRouter.execute incl. Permit2 pull/settle/take; not Sepolia/production):** exact-in WETH→MockUSDC 137464..137496; MockUSDC→WETH 137562..138449; exact-out WETH→MockUSDC 138764..144672; MockUSDC→WETH 139179..144264 (two orderings each).
- **CI (configured, NOT run hosted):** init UR solmate/v3-periphery gitlinks, download+sha256-verify solc 0.8.17, FOUNDRY_PROFILE=permit2 build before forge build/test.
- **Limits/DEFERRED:** no PositionManager/LP NFT, hook, oracle, dynamic fee, Quoter parity, multi-hop, native ETH, executeSigned, v2/v3/Across commands, Anvil/public deployment, receipts/reorg (P05-T12), operator semantics; reference covers single in-range steps only; no audit/production-ready claim.
- **Disposition/stop:** P2-02 PASS_CANDIDATE (local official UniversalRouter + Permit2 exact-in/out). Phase1/full Phase2/G0A/G0B/ADR-0001..0005/partial-fill policy/approval UX remain OPEN for Owner. Recommend Owner decide P201-O1 policy (option A recommended) and approval defaults, then separately assign P2-03 (local Anvil reproducible deployment script/receipts) or P3 PositionManager. No push/PR/merge/RPC/fork/Anvil/public deploy/sign/broadcast with real keys/TrustLaunch edit. Final commit/checksum in task report, no self-reference here.

### 11.16 P2-03 Local Anvil end-to-end transactions & receipt verification — LOCAL NODE ONLY

- **Authority/preflight:** Owner assigned P2-03 (local Anvil deploy/sign/broadcast with Anvil dev accounts, receipts, local commit). Entry verified: feat/p2-02-universal-router-permit2, HEAD 2f75f7b6bb07b198c53b3b2137568ffa0e212f8b, Master 2.15-DRAFT SHA256 ff682bc0bb2637f52e43b2e0e4b1e7df2ccfe434df187f986f636e9c8f325186, CLEAN, no remote; pins/solc 0.8.17+0.8.26 checksums re-verified; baseline 146/0/0. Branch feat/p2-03-anvil-receipts.
- **Node discipline:** 127.0.0.1:8545 and :8546 were already used by Anvil processes of another project (GovVote) — inspected, never reused, broadcast to or terminated. Runner `script/local/p203_run.sh` always starts its OWN fresh Anvil 1.7.1 (chain 31337, loopback, no fork, no public RPC), STOPs on any busy port (default 8545 proven to STOP), kills only PIDs it started. Evidence run: P203_PORT=8555 (+ disposable wrong-chain node 8556). Signing: Anvil dev accounts are node-unlocked; forge `--unlocked` and verifier `eth_sendTransaction` → no private key/mnemonic read, printed or committed. Roles = eth_accounts[0..3]: deployer, lp, trader, poor.
- **Files:** script/local/P203LocalFlow.s.sol (broadcast flow), script/local/LocalLiquiditySeeder.sol (Lab-only guarded seeder), script/local/p203_verify.py (JSON-RPC receipt/state verifier + negative driver, stdlib + pinned cast), script/local/p203_run.sh (runner), test/integration/v4/V4LocalSeeder.t.sol (3 tests); foundry.toml restriction script/local/** viaIR/200; .gitignore /out-p203/; CI step runs the runner. broadcast/, cache/, out-p203/ stay ignored (no committed receipts).
- **Flow (32 broadcast tx, one per block, all status 1):** deployer deploys PoolManager, StateView, Solmate WETH, MockUSDC, official Permit2 (vm.deployCode of the 0.8.17 artifact), UnsupportedProtocol, UniversalRouter 2.1.2 (non-v4 targets → UnsupportedProtocol), LocalLiquiditySeeder(owner=lp); initialize WETH/MockUSDC fee3000/spacing60/no-hook at 3000 (WETH currency0 on this deployment, initial sqrt 4339505179874779489431521/tick −196257); mint MockUSDC; lp deposits WETH, exact approvals to seeder, seeds L=2e16 on [−202260,−190260] paying 94586344862601315430 wei WETH + 284055422128 MockUSDC; trader deposit, per swap L1 approve(Permit2, cap) + L2 Permit2.approve(token, router, cap, now+600) + UniversalRouter.execute; final revocations of L2 and L1 for both tokens. Deterministic addresses on a fresh node: manager 0x5fbdb2315678afecb367f032d93f642f64180aa3, Permit2 0xdc64a140aa3e981100a9beca4e685f962f0cf6c9, router 0x0165878a594ca255338adfa4d48449f69242eb8f, seeder 0xa513e6e4b8f2a923d98304ec87f64353c4d5c853. Deployment/initialize/seed tx hashes reproduced identically across fresh runs (e.g. PoolManager 0xca76097b…f531 block1 gas3787277, Permit2 0x94d8de58…7d11 gas2021754, router 0x4698d7ac…9b54 gas4670124, seed 0x29fa8225…906f gas276928); swap hashes vary with timestamp-derived deadlines.
- **Receipt verification:** for every tx the verifier independently reads eth_getTransactionByHash/Receipt: chainId 31337, from = expected role, to = expected contract (or CREATE + contractAddress), status, block order, gasUsed, effectiveGasPrice, logs. On-chain runtime of all 8 contracts equals local artifacts (immutables masked): PoolManager 17151, StateView 2784, WETH 2874, MockUSDC 2654, Permit2 9152, UnsupportedProtocol 76, UniversalRouter 21253, seeder 2292 bytes; links router/stateView→manager, seeder.owner=lp, router PosM fields=UnsupportedProtocol.
- **Swaps (final evidence run, state per tx via historical eth_call at block−1/block):** exact-in 1 WETH→2982855620 MockUSDC (block19, 0xc65112fc…fd83, gas137520; equals P2-01/02 golden incl. sqrtAfter, identical pre-state); exact-in 3000e6→999714773111278266 wei (block22, gas137526); exact-out 3000e6 MockUSDC for 1005748448052497297 wei, cap 1015805932533022269 (block25, gas126488); exact-out 1 WETH for 3000808759 raw, cap 3030816846 (block28, gas127100). Later swaps checked against the reference on their own pre-state (not the initial golden). Per swap: trader in/out = reference, PoolManager deltas mirror trader, router WETH/MockUSDC/ETH = 0, L1 and L2 decremented by actual spend (exact-out remainder left until revoke), L2 expiration ≤ block+600 and nonce unchanged, sqrt = reference, liquidity unchanged, logs exactly Swap(sender=router, caller-perspective amounts = −PoolManager deltas) → input Transfer trader→manager → output Transfer manager→trader. Calldata contains only V4_SWAP with plan 0x060b0f (exact-in) / 0x080c0f (exact-out); swap #1 calldata rebuilt independently with cast from the intent is byte-identical.
- **Lab policy A (Owner, P2-03 only; ADR-0004 still PROPOSED):** distinguished (1) PoolManager partial fill, (2) router plan, (3) SETTLE fixed amount, (4) SETTLE_ALL, (5) application policy. On-chain at the then-current state: control eth_call of SETTLE_ALL plan + official BALANCE_CHECK_ERC20(trader, WETH, pre−1000e18+1) SUCCEEDS ⇒ core consumed < 1000 WETH (real partial fill); fixed-SETTLE plan A mined status 0 (N1 block36, gas428922, CurrencyNotSettled 0x5212cba1), fingerprint unchanged (no input left wallet, router residue 0). CurrencyNotSettled is the guarantee of THIS plan only; application policy = verifier allowlist of exact plans (mutation: script switched to SETTLE_ALL ⇒ runner FAILS "plan 060b0f"). P2-02 in-process mutation also covers it.
- **On-chain negatives (MINED_REVERTED, explicit gas, eth_call-decoded reason, fingerprint b−1 == b incl. slot0/liquidity/feeGrowth/actor+manager+router balances/L1/L2; actor ETH changed by exactly gasUsed×effectiveGasPrice):** N2 slippage minOut=expected+1 → V4TooLittleReceived(expected+1, expected) args checked (block39); N3 expired router deadline → TransactionDeadlinePassed (block40); N4 Permit2 L2 need−1 → InsufficientAllowance(need−1) (block43); N5 wrong PoolKey fee500 → PoolNotInitialized (block46); N6 poor balance 0.5<1 WETH with approvals → Error("TRANSFER_FROM_FAILED") (block50). REJECTED_BEFORE_BROADCAST: N7 tampered recipient (TAKE to deployer) refused by application guard, trader nonce/head unchanged; wrong chain (disposable chain-1337 node) → verifier guard STOP + script WrongChain(1337) in simulation, deployer nonce 0, block 0. Totals final run: 52 status-1 + 6 status-0 mined tx (32 flow + 20 setup/cleanup); all negative-phase approvals revoked (L1=L2=0 both actors, both tokens).
- **Approval semantics kept separate:** ERC-20 L1 has NO expiry (finite cap, explicit revoke); Permit2 L2 amount + expiration (now+600, finite, decrements, revoked); router transaction deadline (now+600, checked by execute); permit signature deadline (sigDeadline) not used on Anvil — signed permits remain P2-02 in-process evidence. No uint160.max/unlimited approval on any Anvil account; Lab test fixture uses max only for isolated in-process actors (documented in tests).
- **P201/P202 disposition:** O1 Lab policy A proven on-chain (production policy OPEN); O2 Anvil seeding uses owner-only add-only LocalLiquiditySeeder (core owner = seeder, LP EOA 0, no removal path, stranger NotOwner, callback NotPoolManager, pulls only from owner — 3 in-process tests), upstream adapter not deployed; PosM still Phase3/OPEN; O3 verified from mined logs (sender = router, signed caller-perspective amounts); O4 router does not bind recipient — enforced only by application allowlist (exact plan rebuild); O5 router residue 0 after every mined tx, SWEEP never used for recovery; O6 finite caps/expiry/decrement/revoke on-chain.
- **Regression:** FOUNDRY_PROFILE=permit2 forge build PASS; forge fmt --check PASS; forge build PASS (no Solidity warnings; 3 pre-existing block-timestamp lints; forge lint test/integration/v4 + script/local clean); forge test -vv 149/0/0 and --fuzz-runs 1024 149/0/0 (146 preserved + 3 seeder); 15 fuzz properties ×1280 = 19200 cases; 3 P1 invariant fixtures 128×32 = 4096 calls each per run, 0 unexpected reverts. Runner end-to-end PASS on fresh nodes repeatedly; busy-port STOP proven.
- **CI readiness (configured, hosted NOT RUN, no remote):** existing steps init submodules/verify both solc checksums/build Permit2/build/test; new step runs p203_run.sh (needs anvil/cast from foundry-toolchain v1.7.1, python3, free loopback 8545/8546).
- **Limits:** local Anvil only — not public-chain readiness (no real gas market, mempool, reorg, MEV, RPC trust, wallet UX, explorer verification); fixtures are MockUSDC/Solmate WETH at a fixture price; seeded liquidity permanently locked by design; no PositionManager/LP NFT/hook/oracle/dynamic fee/Quoter/signed-permit-on-Anvil/reorg tests.
- **Disposition/stop:** P2-03 PASS_CANDIDATE. OPEN for Owner: ADR-0001..0005 (incl. production partial-fill policy and approval UX defaults), Phase1 and full Phase2 acceptance, G0A/G0B. Recommend Owner Phase 2 review/acceptance decision, then separately assign Phase3 PositionManager/LP NFT. No push/PR/merge, public RPC, Sepolia/mainnet, real wallet or TrustLaunch action. Final commit/checksum in task report.

### 11.17 P2-04 Clean checkout, reproducible build & GitHub CI readiness — LOCAL_READINESS_PASS_CANDIDATE

- **Authority/preflight:** Owner assigned P2-04 (reproducibility/CI/security readiness only; no DeFi features, remote, push or deploy). Entry verified: feat/p2-03-anvil-receipts, HEAD bce4b6f44fd52379f1ddbbc2c9665ff534d7ebcb, Master 2.16-DRAFT SHA256 a23fc50948823d098d01e2caa7385a2ec28311c08ac27d00f2f40da335c32d0e, CLEAN, no remote; baseline 149/0/0. Branch chore/p2-04-ci-readiness.
- **Clean checkout #1 (as-is, bce4b6f):** `git clone --no-local` from Git history into a temp dir outside the repo (no out/cache/.tools copied), submodules fetched fresh from GitHub, fresh HOME (no svm cache/global Foundry config), FOUNDRY_OFFLINE=true, compilers fetched + SHA-256-checked: fmt PASS, Permit2 build PASS, main build PASS (cold 130 s), 149/0/0; Anvil runner PASS with explicit port. Byte-identical creation+runtime bytecode (incl. metadata) vs workspace for Permit2, PoolManager, UniversalRouter, StateView, LocalLiquiditySeeder, Lab ConstantProductPool, WETH, MockUSDC. Workspace svm solc 0.8.26 binary is identical (d5f23436…) to the pinned one.
- **Findings and fixes (all reproducibility/DX, no product code change):** P204-F1 Low — no committed, single bootstrap: `.tools/` is ignored, so a fresh clone needed CI-YAML-only steps → `script/ci/bootstrap.sh` (exact gitlink closure, fails on drift/missing repo; Foundry 1.7.1/4072e487 check; solc 0.8.26/0.8.17 from solc-bin d0728e01 with SHA-256; linux-amd64 only, else STOP). P204-F2 Low — local builds used the svm-cached compiler rather than the verified binary → `script/ci/verify.sh` forces FOUNDRY_SOLC=.tools/* and FOUNDRY_OFFLINE. P204-F3 Low — runner default port 8545 STOPs where another project's node runs → when P203_PORT is unset, runner picks the first free loopback pair from 8545 (still never reuses/kills; explicit busy port still STOPs); verified it skipped GovVote's 8545. P204-F4 Medium (CI) — 10-minute job limit vs ~130 s cold viaIR build + 2 test runs + E2E on 4-vCPU hosted runners → 45 min. P204-F5 Low — CI lacked the 1024-run fuzz pass and test-summary gates → added; plus concurrency group. P204-F6 Low — `out-ci/` added to .gitignore.
- **CI workflow (configured, hosted NOT_RUN):** single job `verify` on ubuntu-24.04, permissions contents:read, concurrency cancel-in-progress, actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 (= tag v6.1.0, verified via ls-remote) with persist-credentials false and submodules false, foundry-rs/foundry-toolchain@dba66c27052e63476d886f22216e119ba7e615bf (= tag v1.9.2) Foundry v1.7.1, then `script/ci/bootstrap.sh` and `script/ci/verify.sh` (set -euo pipefail; tee under pipefail). No continue-on-error, no secrets, no pull_request_target, no deploy, no artifact upload, no dependency cache. verify.sh order: tracked-file hygiene/secret scan → toolchain/forge config → fmt → Permit2 build (solc 0.8.17) → main build → forge test -vv → forge test -vv --fuzz-runs 1024 (each gated on "0 failed, 0 skipped") → Anvil E2E (P203_VERIFY: PASS required). Gate negatives proven in a clean clone: tracked .env, `PRIVATE_KEY=…`, 32-byte hex literal in script/ (exit 2), and fake 1-failed / 1-skipped summaries (exit 4). Residual: foundry-toolchain downloads Foundry release binaries (version/commit checked, binary SHA not pinned); hosted network/runner behaviour unproven until a real run.
- **Clean checkout #2 (ee37ebc, CI-equivalent):** fresh clone without submodules, fresh HOME, no FOUNDRY_* env, exactly `script/ci/bootstrap.sh` (PASS, 45 s: 10 pinned repos + both compilers) then `script/ci/verify.sh` (PASS, 145 s): hygiene PASS, fmt PASS, Permit2 + main build PASS, 149/0/0 default and 149/0/0 fuzz-1024, 3 P1 invariant fixtures 128×32 = 4096 calls each per run with 0 unexpected reverts, Anvil E2E on auto-selected 127.0.0.1:8547 (wrong-chain probe 8548) P203_VERIFY PASS (32 flow tx + 6 mined-reverted negatives + pre-broadcast rejections). Clone stayed clean; GovVote node on 8545 untouched (no process outside the runner's own PIDs was signalled).
- **Dependency integrity:** gitlinks = pins: v4-periphery 545a5d2a, v4-core 59d3ecf5, Permit2 cc56ad0f, core Solmate 4b47a190, OZ dbb6104c (= Release v5.0.2, identical to npm 5.0.2), UniversalRouter 802fe4c1 (tag 2.1.2), UR Solmate 8d910d87, UR v3-periphery b325bb09, v2-core 4dd59067 (v1.0.1, identical to npm), v3-core e3589b19 (v1.0.0, npm files identical); unused nested gitlinks (forge-std, gas-snapshot, UR's duplicate periphery/permit2, OZ's nested repos) intentionally not initialized. Remapping contexts unchanged (UR/Permit2 → Solmate 8d910d87). No floating versions.
- **License inventory (facts only, no legal conclusion):** v4-core licenses/ (BUSL-1.1 PoolManager + MIT libraries), v4-periphery MIT, Permit2 MIT, OZ MIT, UniversalRouter GPL-3.0-or-later, v3-periphery GPL-2.0-or-later, v2-core GPL-3.0 LICENSE, v3-core BUSL-1.1 LICENSE (interfaces GPL-2.0-or-later), Solmate AGPL-3.0-only, upstream PoolSwapTest/PoolModifyLiquidityTest UNLICENSED test code. All 24 LiqSentry .sol files declare MIT while compiling against GPL/AGPL/BUSL sources; root has NO LICENSE file. Dependencies are referenced as gitlinks (upstream notices stay in their repos). License choice/compatibility = Owner decision (P204-L1, OPEN).
- **Security review before GitHub:** all 14 commits / 15 branches, all non-lib history patches and tracked files scanned: no private keys (incl. Anvil default key literals), mnemonics, `PRIVATE_KEY=`/API keys, Infura/Alchemy/GitHub/AWS/Slack tokens, PEM keys, .env, broadcast/cache/out/.tools or binary blobs ever committed (largest non-lib blob = this Master). The only 32-byte hex in tracked non-lib files is the public fuzz seed in foundry.toml. "mnemonic" occurrences are policy statements. Publication notes for Owner (not secrets): this Master contains the local workspace path and names of other local projects (GovVote/TrustLaunch) and AI-workflow history; Git commit metadata contains the author's name/email — decide before making the repository public. No history rewrite performed or needed.
- **Phase 2 engineering acceptance matrix (status per evidence; Owner acceptance NOT given):**

| Item | Status | Evidence |
|---|---|---|
| Official v4 foundation (pins/profiles/initialize/StateView) | PASS_CANDIDATE | §11.13; clean checkout reproduces |
| Liquidity integration (real modifyLiquidity, settlement) | PASS_CANDIDATE | §11.14; Lab seeder §11.16 |
| Exact-input swaps (both directions/orderings) | PASS_CANDIDATE | §11.14/§11.15 in-process; §11.16 mined receipts |
| Exact-output swaps | PASS_CANDIDATE | §11.15 in-process; §11.16 mined receipts |
| Permit2 (official 0.8.17 build, AllowanceTransfer/SignatureTransfer) | PASS_CANDIDATE | §11.15; canonical bytecode reproduction; signed permits in-process only |
| Universal Router 2.1.2 V4_SWAP | PASS_CANDIDATE | §11.15/§11.16; non-v4 commands NOT verified |
| Partial-fill Lab policy A (fixed SETTLE) | PASS_CANDIDATE (Lab only) | §11.15/§11.16; production policy/ADR-0004 OPEN |
| Anvil receipts | PASS_CANDIDATE | §11.16; reproduced in clean checkout #2 |
| Security negative tests | PASS_CANDIDATE | §11.14–§11.16; self-review only, no audit |
| Dependency reproducibility | PASS | gitlinks/npm/solc checksums; byte-identical artifacts across checkouts |
| Clean checkout | PASS | #1 and #2 above |
| Local CI-equivalent verification | PASS | verify.sh in workspace and clean checkout #2 |
| GitHub-hosted CI | NOT_RUN | no remote; never executed on GitHub |

  The Lab full-input-or-revert policy is NOT an approved production decision. Phase 2 is NOT OWNER_ACCEPTED; G0A/G0B and ADR-0001..0005 unchanged (PROPOSED/OPEN).
- **Reproduce (Codex/engineer):** `git clone … && cd liqsentry && script/ci/bootstrap.sh && script/ci/verify.sh` (Linux x86_64, Foundry 1.7.1, python3, curl, network to GitHub/raw.githubusercontent.com for first bootstrap). Optional `P203_PORT=<port>` pins the Anvil port.
- **Disposition/stop:** P2-04 LOCAL_READINESS_PASS_CANDIDATE; hosted CI NOT_RUN. Recommended next: Owner decides license (P204-L1), publication privacy of the Master/commit metadata, then creates a PRIVATE GitHub repo, adds the remote and pushes this branch to obtain the first hosted run (Owner action); then Owner Phase 2 acceptance review. No Phase 3, remote, push, PR, public RPC, deployment, real wallet, or GovVote/TrustLaunch action taken.

### 11.18 P2-05 GitHub PRIVATE publication — Stage A local preflight (Stage B NOT AUTHORIZED)

- **Authority/state:** Owner authorized ONLY Stage A (local publication/security preflight). Stage B (create repo, add remote, push, observe hosted CI) awaits a separate explicit Owner approval of owner/name, PRIVATE visibility and push rights. No GitHub write operation, remote, push, visibility change or deployment was performed. Remote: NONE. Hosted CI: NOT_RUN. Status: P2-05_STAGE_A_READY_FOR_OWNER_APPROVAL.
- **Entry verified:** chore/p2-04-ci-readiness, HEAD 7dfc13b9c0e7d3fb329c75d05f483a9fa9baba67, Master 2.17-DRAFT SHA256 82d9405a7ccc61d5e4d40951ec7f7e0234a7e2fd1cd2e11bc5ae35e2cd0e2b9c, CLEAN, no remote. History is LINEAR: 16 commits from main 9306b75 (v2.3 baseline) to 7dfc13b; every local branch is an ancestor of 7dfc13b. Two tool-internal refs `refs/codex/turn-diffs/*` point to TREE snapshots (not commits, not in branch history); they are not pushed by a single-branch push — never use `git push --mirror`/all-refs.
- **Baseline re-run (actual):** script/ci/bootstrap.sh PASS; script/ci/verify.sh PASS — hygiene PASS, fmt, Permit2 (0.8.17) + main build, 149/0/0 default and 149/0/0 fuzz-1024, 3 invariant fixtures 128×32=4096 calls each/0 unexpected reverts, Anvil E2E PASS on auto-selected 127.0.0.1:8547/8548 (another project's node on 8545 untouched).
- **Security/privacy classification (regex/heuristic scans are not proof of absence):** Actual secrets — NONE found in tracked files or any branch history (keys, mnemonics, tokens, .env, artifacts, binaries; P2-04 scan + verify.sh hygiene). Public test fixtures — fuzz seed in foundry.toml; Anvil dev accounts used only node-unlocked at runtime (no key literals). Personal information — commit author name + personal email on all 16 commits (metadata); the Master contains the local workspace path incl. OS username (8 lines at HEAD, present in every historical Master version). Project-private information — names of other local projects (GovVote 5, TrustLaunch 18 mentions), AI-collaboration workflow notes. Harmless metadata — Co-Authored-By trailers, branch names, SPDX headers. Commit messages contain none of the private items. Private-repo publication is acceptable as-is; public release would expose all of the above (history included).
- **License inventory at exact pins (P204-L1 OPEN, no legal conclusion):** LiqSentry-authored code: 24 .sol files declare MIT; src/lab + test/lab import nothing third-party; test/integration/v4 (10 files) and script/local (2 .sol) import GPL-3.0-or-later UniversalRouter (32/32 contracts GPL-3.0-or-later; LICENSE GPLv3), AGPL-3.0-only Solmate, and BUSL-1.1 v4-core (PoolManager, Pool, Position, Lock, CurrencyDelta/Reserves, NonzeroDeltaCount; rest MIT/UNLICENSED tests). v4-core BUSL-1.1: Licensor Universal Navigation Inc.; grants copy/modify/derivative/redistribute and NON-PRODUCTION use; production use only via the Additional Use Grant at v4-core-license-grants.uniswap.eth; Change Date = earlier of 2027-06-15 or the ENS-specified date (or 4th anniversary) → Change License MIT. v4-periphery MIT (69/69), Permit2 MIT, OZ MIT, v3-core BUSL already converted (Change Date 2023-04-01 → GPL-2.0-or-later), v3-periphery GPLv2, v2-core GPLv3. Upstream code is referenced by gitlinks, not vendored into this repo. No root LICENSE exists and none was added.
- **License options for Owner:** private development — keep as-is (no grant to others; SPDX headers state intent). Public portfolio release — (A) root LICENSE MIT explicitly scoped to src/ + test/lab + docs, with integration/test/script files that import copyleft code relicensed GPL-3.0-or-later (or AGPL-3.0 where Solmate is imported) plus a third-party notices section listing each submodule/license; (B) whole repo GPL-3.0-or-later (simplest alignment with UniversalRouter; AGPL Solmate question remains); both keep BUSL constraints: LiqSentry demos must stay non-production (local/testnet) unless covered by Uniswap's Additional Use Grant or after the Change Date. Recommend legal review before any commercial/mainnet use.
- **CI release readiness (static + local evidence):** triggers `push` (any branch), `pull_request`, `workflow_dispatch` → the first push of a branch that contains .github/workflows/ci.yml triggers a run (if Actions are enabled for the repo/account and minutes are available; private repos consume Actions minutes). Pinned action inputs verified in action.yml at the exact SHAs: checkout (node24; persist-credentials, submodules), foundry-toolchain (node24; version, cache). permissions contents:read; no secrets/continue-on-error/pull_request_target/deploy; set -euo pipefail + tee under pipefail; 0-failed/0-skipped gates; 45-min timeout; concurrency per ref (push + same-repo PR may produce two runs). Pushing workflow files requires a token with `workflow` scope. No CI change needed in P2-05.
- **GitHub environment (read-only):** gh 2.46.0 has TWO authenticated github.com accounts (one active), both with repo+workflow scopes; tokens never printed. No git credential helper configured (needs `gh auth setup-git` or explicit gh-based push in Stage B). `<owner>/liqsentry` returned 404 for both candidate owners via the active account's token (a private repo under the inactive account would be invisible — not proof of absence). Claude will NOT pick an account; Owner must name it.
- **Proposed Stage B plan (pending approval):** create EMPTY private repo `<OWNER_CHOSEN_ACCOUNT>/liqsentry` (no README/LICENSE/.gitignore auto-init); remote `origin` = its https URL, verified before push; push exactly the approved commit to `refs/heads/main` (fast-forward descendant of local main 9306b75, so main becomes the default branch) and optionally the work branch; never --mirror/--all/--force; observe the push-triggered run (run ID, job log, 149/0/0, VERIFY: PASS); on failure reproduce/fix within approved scope. Rollback: before any push, remove remote / delete the empty repo (Owner); after push, delete the remote branch or repo (Owner) — local history unaffected. Possible push blocker: GitHub email-privacy push protection (GH007) rejects commits whose author email is private; history rewrite is NOT to be done without Owner approval.
- **Next checkpoint:** Owner decisions → Stage B. Phase 3, ADR changes, G0A/G0B, public visibility and deployment remain out of scope.

### 11.19 P2-05 Stage B — PRIVATE GitHub publication & first hosted CI — HOSTED_CI_PASS

- **Owner authorization (explicit, limited):** owner account `tienmanh28`, repo `liqsentry`, PRIVATE, push exactly commit 0eb9f2cd2e07879e1f7a564429c5feb12c52b2f5 (branch chore/p2-05-github-preflight) to refs/heads/main; read Actions results. NOT authorized: further pushes (incl. this Master update), visibility change, settings/billing changes, deployment. Root LICENSE not added; P204-L1 OPEN. Author metadata + Master content approved for the PRIVATE repo.
- **Preflight:** local HEAD/branch/Master 2.18-DRAFT SHA256 7a7bbcea63495994979bea2e410ef818240785537b03f18f3362fa097f2063a0/CLEAN/no remote matched. `gh auth status` active account = `gh api user` = tienmanh28 (second logged-in account untouched); tokens never printed.
- **Repository:** `tienmanh28/liqsentry` did not exist (404 with the owner's own token) → created with `gh repo create --private` and no README/LICENSE/.gitignore; verified private=true, visibility=private, empty ("Git Repository is empty"). Remote `origin` = https://github.com/tienmanh28/liqsentry.git (verified before push). Push: `git push origin 0eb9f2cd…:refs/heads/main` with a per-command gh credential helper (no global Git config change); no --all/--mirror/--force; no GH007/auth error. Remote refs = HEAD + refs/heads/main → 0eb9f2cd…; only branch `main` (default); no refs/codex/* or other local branches pushed. Remote tree: 34 blobs + 4 gitlinks (lib/v4-periphery, lib/universal-router, lib/v2-core, lib/v3-core; no vendored upstream), 3 executable scripts, only workflow .github/workflows/ci.yml, no .env/out/cache/broadcast/.tools/solc/key paths.
- **Actions settings (read-only):** enabled, allowed_actions=all, default_workflow_permissions=read, cannot approve PR reviews; workflow "Foundry Lab and v4 integration" (id 417868858) active. No environments, no deployments. No setting was changed.
- **Hosted run:** run ID 43530469624 (job verify 132246590180), event `push`, branch main, head SHA 0eb9f2cd…, status completed, conclusion SUCCESS, 23:54:03→23:56:21Z (~2 min 18 s). Runner image ubuntu-24.04 version 20261111.370.1. Steps all success: Set up job, Checkout (d23441a4), Setup Foundry (dba66c27; forge/cast/anvil 1.7.1 commit 4072e487), Bootstrap (10 pinned repos; solc 0.8.26 + 0.8.17 SHA-256 OK; BOOTSTRAP: PASS), Verify. Log evidence: hygiene PASS; Permit2 14 files Solc 0.8.17 (2.58 s); main build 183+12 files Solc 0.8.26 cold viaIR 86.72 s; only the 3 known block-timestamp lints; `forge test -vv` 149 passed/0 failed/0 skipped; `--fuzz-runs 1024` 149/0/0; 3 P1 invariant fixtures 128 runs/4096 calls/0 reverts in each run; Anvil E2E on runner 127.0.0.1:8545 (wrong-chain probe 8546 REJECTED_BEFORE_BROADCAST as designed; the `P203_VERIFY: FAIL — chainId 1337` line is that expected guard) then P203_VERIFY: PASS with 52 mined-success + 6 mined-reverted (N1 policy A partial fill, N2 slippage, N3 deadline, N4 Permit2 allowance, N5 wrong PoolKey, N6 balance) and first swap 1 WETH→2982855620 golden; VERIFY: PASS. Log scan: no keys/tokens/mnemonics, no personal email or local paths.
- **Status changes:** GitHub-hosted CI: NOT_RUN → **PASS (run 43530469624 on 0eb9f2cd)**. Remote state: PRIVATE origin/main = 0eb9f2cd. This Master update (2.19-DRAFT) is a LOCAL commit on chore/p2-05-github-preflight, NOT pushed (requires separate Owner approval). Local `main` ref unchanged at 9306b75 (remote main is a fast-forward descendant).
- **Still OPEN for Owner:** push of this Master commit; license P204-L1 (and BUSL non-production constraint); Phase 1 + Phase 2 acceptance (§11.17 matrix — hosted CI row now PASS); ADR-0001..0005 incl. production partial-fill/approval policy; G0A/G0B; whether to protect `main` (branch protection / required check) — not changed here.
- **Next engineering checkpoint:** after Owner review, either approve pushing this record (and future CI-gated branches/PRs) or proceed to an Owner Phase 2 acceptance decision; Phase 3 PositionManager/LP NFT only by separate assignment. No public visibility, deployment, public-chain transaction, real wallet or GovVote/TrustLaunch action occurred.

### 11.20 P3-00 Official PositionManager & LP NFT lifecycle — FOUNDRY EVM ONLY

- **Authority/preflight:** Owner explicitly assigns P3-00 source/tests/local commit/Master, no push/PR/merge/P3 Anvil/public deployment. Input main=remote main cc7882504295ab99f1ab9c3bc6b9e523203502c2, CLEAN, Master2.19-DRAFT/4316 lines/SHA256 6db771034c92823035913a30758b97b60387594e651fd008c8cb3de7dee4b4ec; gh actual account tienmanh28/repo PRIVATE. Remote and CI43532361749 completed SUCCESS actually re-read; branch feat/p3-00-positionmanager-lp-nft. Master Phase3 scope aligns with this task; local Anvil and full phase acceptance remain outside this slice.
- **Stage C/D baseline (historical record, supersedes stale current-state text in §11.19):** PR https://github.com/tienmanh28/liqsentry/pull/1 documents-only head248950d3736a1a88e645d782a550c80ff5ca20de merged via merge commit cc788250 (parents0eb9f2cd/248950d), local main synchronized; CI43532361749 SUCCESS on merge with149/0/0 twice + Anvil52 success/6 expected reverted. No new GitHub mutation in P3-00; this baseline CI is NOT P3 CI evidence. Production gates/license still OPEN.
- **Files/dependencies:** create only test/integration/v4/V4PositionManager.t.sol + helpers/V4PositionFixture.sol and update this Master/handoff. All old src/test/script/config/CI byte-identical, no new dependency/upstream edit. Periphery545a5d2a87228167edde48f3b9eda122d1e3c4d6/core59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/Permit2cc56ad0f3439c502c246fc5cfcc3db92bb8b7219/Router802fe4c18f47300e0f183e2a42e9146ec2ea9fc3 and transitive pins unchanged. Bootstrap verifies exact closure and compiler checksums.
- **Official fixture:** extends P2 shared router plans/actors/assertions but overrides setup: FRESH PoolManager, separately built real Permit2, official PositionDescriptor(manager,WETH,"ETH"), official PositionManager(manager,Permit2,unsubscribeGasLimit100000,descriptor,IWETH9), official Router pointing at same manager/PosM/Permit2/WETH. Constructor links/runtime EIP170 bounds and tokenURI smoke checked. No dummy NFT/descriptor or P2 adapter seeding in P3 fixture. WETH18 + real CREATE2 MockUSDC6 above/below WETH; fee3000/spacing60/hooks0, price3000 fixture, two initialized pools with zero initial liquidity.
- **Seeder boundary:** P2-03 LocalLiquiditySeeder/source/tests/history unchanged; its positions belong to that contract and remain permanently locked. P3 creates entirely NEW positions only through official PosM; no ownership migration, fabricated wrapper NFT or attempted redemption of seeder assets. Only the required old P2-03 Anvil regression is rerun, never a P3 Anvil deployment flow.
- **Plans exercised:** modifyLiquidities(abi.encode(actions,params),deadline) with explicit-L MINT_POSITION/INCREASE_LIQUIDITY/DECREASE_LIQUIDITY/BURN_POSITION. SETTLE_PAIR pays actual debt from locker/caller through Permit2; TAKE_PAIR pays explicit chosen recipient; CLOSE_CURRENCY handles mixed positive fee credit/negative principal debt. NO MINT_POSITION_FROM_DELTAS/INCREASE_LIQUIDITY_FROM_DELTAS (pinned source deprecated/sandwich warning). Mint payer may gift to explicit recipient; operator increase pays operator, cannot choose victim funding via SETTLE_PAIR.
- **Ownership/identity:** NFT IDs monotonic from1, ERC721 ownerOf=user; raw core owner=PosM contract, salt=bytes32(tokenId), ticks aligned. Full PoolKey recomputed PoolId checked; PositionInfo stores25-byte truncated ID + lower/upper/subscriber flag, not a full32-byte PoolId. StateLibrary raw position owner/salt liquidity matches getPositionLiquidity; user-owned raw position remains0. Same range/different tokenId salts and different pools isolated; transfer never changes the raw core key/liquidity.
- **Principal/approvals:** independent clamped-range rational formulas via FullMath (not upstream LiquidityAmounts/SqrtPriceMath): deposits ceil, withdrawals floor, out-of-range one-sided. Exact payer/core balance and Permit2 amount deltas checked on mint; increase balances/allowance decrement; withdrawal core/recipient=principal+fees. Fixture caps WETH1000e18/each MockUSDC1000000e6 with L2 expiry now+600, no unlimited approval. NFT approval separate from ERC20→Permit2 and Permit2→PosM/Router; wrong spender, L1/L2 revoke/expiry/insufficient balance tested. Local caps NOT production UX defaults.
- **Ranges/evidence:** in-range WETH0[-202260,-190260], WETH1[190200,202200], L=20000000000000000; second WETH0 preset[-190200,-189000] one-sided/inactive with0 fees during tested swaps. Case tokenId1 minted to Alice0x4158aeE9Ba89E446f1B723565A8433193ED04a37 with94586344862601315430 wei WETH +284055422128 raw MockUSDC; increase by1e16, decrease by6666666666666666, remaining23333333333333334. Separate both-order tests use tightly bounded inputs/outputs/events; gas/evidence case is deterministic, not a market valuation.
- **Fee collection:** real UniversalRouter swaps both directions create growth; owed_i=floor((growthInside_i−last_i)*positionL/2^128) independently checked against actual received tokens/core debits. Two LPs L ratio2:1 receive only attributable fees; sum within3 raw units of each input fee in the bounded sample (3e13 wei WETH/90000 raw USDC). DECREASE0 + TAKE_PAIR collects without removing L; repeated collect returns0; INCREASE0 + TAKE_PAIR also collects. Fees follow transferred NFT to Bob; old owner fails collect. No separate collect() assumption or fee double counting.
- **Principal vs net credit:** swap then small explicit increase gives positive net WETH credit despite nonzero principal cost; max0=0 still reverts MaximumAmountExceeded on principal. Valid CLOSE_CURRENCY plan gives fee−principal to caller and pulls other-token debt. Tested complete mint→swap→increase→decrease→collect sequence; minima on decrease/burn likewise constrain principal, not fee-inflated total receipt.
- **Transfer/burn:** approve/ApprovalForAll/transferFrom/safeTransferFrom, receiver success/missing callback rollback, approval clearing, old-owner loss/new-owner gain/revocation checked. Burn with L>0 recovers floor principal+uncollected fees, burns NFT/clears PositionInfo/core L0; full decrease leaves NFT with L0 until separate burn. Invalid/burned IDs reject NOT_MINTED, ID not reused. Core fee-growth history/poolKeys may remain after burn; cleanup does NOT mean all upstream storage deleted. Rounding dust can remain at singleton manager, distinct from open debt.
- **Security observations (expected upstream semantics, not bugs):** P300-O1 approved operators can collect/decrease/burn to ANY encoded recipient, full value-control capability (tested); recipient correctness and safe approval UX remain Owner/builder responsibility. P300-O2 mint uses _mint, not _safeMint: mint to nonreceiver contract succeeds while safeTransfer to it reverts (tested), so builder must validate intended beneficiary. No production policy adopted from adversarial gift/operator controls; ADR-0004 remains PROPOSED. P300-O3 fee claims accrue to the NFT's current owner, raw owner still PosM; salt/pool isolation verified. No confirmed correctness bug requiring upstream/Lab fixes; no independent-audit claim.
- **Negative/atomicity:** NotApproved for unauthorized increase/decrease/collect/burn; unauthorized transfer, zero recipient, insufficient/expired/wrong-spender Permit2, missing L1/balance, principal max/min violations, transaction expiry (equality valid), invalid/burned IDs, reversed/uninitialized keys, misaligned/misordered/out-of-bounds ticks. Missing settlement rejects CurrencyNotSettled. Fingerprints cover NFT owner result/next ID/metadata/approvals/actor NFT balances, raw core L+fee checkpoints, pool price/L/growth, actor/core/router inventories and L1/L2 amounts/expiry/nonces; rollback checked, no catch-all success.
- **Callbacks/token failures:** direct unlockCallback nonmanager rejects NotPoolManager. Test-only PositionTestUSDC defaults to standard mock behavior; payment callback confirms ContractLocked for nested modifyLiquidities and PoolManagerMustBeLocked for NFT transfer during unlock. False second outgoing ERC20 transfer causes exact WrappedError(target,transfer selector,false returndata,ERC20TransferFailed) and restores burned NFT/principal/fees/tokens; restoring token lets burn succeed. All successful plans leave PosM inventory0, currency deltas0/nonzeroDeltaCount0, manager locked and PosM locker cleared.
- **Verification:** script/ci/bootstrap.sh PASS; script/ci/verify.sh FINAL PASS: formatting, exact Permit2 build, main build,175/0/0 default +175/0/0 fuzz1024, all149 baseline tests preserved. New26 tests=25 deterministic+1 fuzz; total156 deterministic+16 ordinary fuzz+3 P1 invariant fixtures. Across final full runs16*(256+1024)=20480 ordinary fuzz cases; P3 fuzz domain explicit L∈[1e12,1e12+1e16−1], both orderings, mint/increase/partial remove/transfer/burn. P3 suite separately26/0/0 at1024 fuzz runs. Existing P1 invariants128×32×3 per full run,0 unexpected reverts;24576 calls across two final full regressions. NO new P3 stateful invariant harness claimed.
- **Anvil/toolchain/CI:** old P2-03 E2E P203_VERIFY: PASS/VERIFY: PASS,52 mined-success+6 expected mined-reverted, own disposable loopback nodes; no new P3 broadcasts. Foundry1.7.1/4072e487, Solc0.8.26+8a97fa7a Cancun/main v4IR200 + Permit2 exact0.8.17+8df45f5f London/IR1000000 unchanged, both binary checksums PASS. No Solidity compiler warnings; only3 pre-existing timestamp lints in final build; two literal-cast lint notices corrected without suppression. P3-00 hosted CI **NOT_RUN**, no push authorized.
- **Gas MEASURED:** uninstrumented gasleft bracket around each external operation in deterministic testGasAndExactLifecycleEvidence: mint387897/increase56846/decrease44415/collect53015/transfer32697/burn57194; same transaction shares warm storage. Also --gas-report1 PASS: instrumentation changes bracket samples445353/183482/149755/126803/68437/144060, not comparable production estimates. Evidence case collects29999999999999 wei WETH/0 USDC fees then burns remaining L, Bob receives110360705673034871153 wei WETH +331368083182 raw MockUSDC. Gas excludes transaction intrinsic cost, approvals and independent reference checks; call-temperature/mock/profile dependent, not Sepolia/production gas.
- **Corrections/review limits:** initial reserved testFail* prefix renamed, core ModifyLiquidity sender decoding corrected to indexed topic, missing ERC721 receiver callback expected empty revert rather than wrong-selector error; no upstream edit/test removal/assertion weakening. Self-review covers ownership vs raw custody, principal vs net fees, full approval capability, wrong beneficiary, exact settlement, expiry/rounding/rollback/reentry. Deferred: P3-specific stateful reachability, adversarial ERC721 receiver/subscriber callbacks, signed NFT permits, wide cross-tick fee stress/arbitrary taxed/rebasing tokens/MEV. Metadata is official descriptor runtime smoke, not production JSON/SVG/wallet compatibility certification.
- **Disposition/stop:** P3-00 PASS_CANDIDATE local Integration Lab. Recommend separately assigned P3-01: stateful LP/NFT transfer+fee/cross-tick stress, NFT permits/receivers/subscribers and production recipient/approval policy review. Phase1/2/3 Owner acceptance, ADR-0001..0005/G0A/G0B/license P204-L1 remain OPEN. Local branch/commit only; no push/PR/merge/settings/public RPC/real wallet/public deployment/TrustLaunch/GovVote edits. No frontend LP/custom hook/oracle/dynamic fee or auto P3-01. Exact final commit/checksum/clean state in report, not self-reference.

### 11.21 P3-01 Adversarial LP NFT security & stateful invariants — FOUNDRY EVM ONLY

- **Authority/preflight:** Owner giao P3-01 cho Claude (source/tests/local commit/Master; no push/PR/merge/P3 Anvil/public deployment/P3-02). Preflight thực tế 15/11/2026: branch `test/p3-01-lp-nft-adversarial-invariants` đã tồn tại tại HEAD=9926f8d416ab26c48eb654862de56269e7d2d195 (parent cc788250 = origin/main), một worktree, không stash; Master 2.20-DRAFT SHA256 df861349…8c8d khớp. Working tree đã có P3-01 dở dang chưa commit (5 test files mới + 1 dòng foundry.toml) từ phiên Claude trước; không có thay đổi của Codex. Phần dở dang được đọc lại toàn bộ, giữ nguyên và hoàn thiện; không reset/clean/rebase. Bootstrap xác minh lại toàn bộ dependency pin closure + checksum solc 0.8.26/0.8.17.
- **Files:** NEW test/integration/v4/helpers/V4PositionActors.sol (actors Alice=user, Bob/Carol = deterministic LOCAL test keys từ keccak label, Mallory=stranger, trader=other; independent EIP-712 domain/typehash builders; RecoverableReceiver/InertContract/Wallet1271 mocks), V4PositionAdversarial.t.sol (10), V4PositionPermit.t.sol (8), test/invariant/v4/V4PositionLifecycleInvariant.t.sol (2 contracts × 2), handlers/V4PositionHandler.sol. MODIFIED foundry.toml: thêm `test/invariant/v4/**` vào viaIR compilation_restrictions (cùng profile với test/integration/v4). Không sửa src/, script/, CI, upstream, test cũ; không dependency mới. Không private key thật; không secret.
- **Multi-actor lifecycle (both WETH orders):** Alice mint→increase→trader swaps two directions→collect (both currencies >0, second collect =0)→transfer to Bob→Alice NotApproved→post-transfer fees belong to Bob→Bob partial decrease→Bob burn (ownerOf reverts, raw core L=0, NOT_MINTED afterwards); closed-holder-set token conservation. Fee rights follow the NFT regardless of transfer timing (identical L/range accrue identically; Bob collects fees accrued under Alice; old owner gets nothing). Zero-L NFT persists, accrues nothing, Mallory cannot burn, burn removes NFT, burned id never reused.
- **Operator scope (P300-O1 reproduced and bounded):** single-token approvee (Carol) withdraws Alice's value to ITSELF; cannot touch Alice's other NFT (NotApproved), cannot re-approve (Unauthorized); revoke (approve 0) stops it. ApprovalForAll: operator manages all of Alice's NFTs, may set single-token approvals on them; transfer clears token approval and moves the NFT out of Alice's operator scope (NotApproved), but **returning the NFT to Alice silently re-activates the standing operator** who then burns it to itself for full value; setApprovalForAll(false) stops it. Mallory: collect/decrease/burn/increase/CLOSE_CURRENCY increase, transferFrom (NOT_AUTHORIZED) and approve (Unauthorized) all rejected with exact reasons, unchanged snapshot, grants intact.
- **Malformed/overdrawing batches:** InputLengthMismatch, UnsupportedAction(SWAP_EXACT_IN_SINGLE) on PosM, non-canonical ABI head and truncated tail → SliceOutOfBounds, 32-byte DECREASE param naming Alice's id → SliceOutOfBounds, Mallory's own valid collect + extra TAKE of pooled tokens → CurrencyNotSettled, modifyLiquiditiesWithoutUnlock on Alice's id → NotApproved(Mallory) and on her own id outside unlock → ManagerLocked; all atomic (snapshot), control collect succeeds. P3-00 already covers failed ERC20 transfer (WrappedError rollback), insufficient balance/allowance/expired Permit2, missing settlement, unauthorized unlockCallback, reentrant token (ContractLocked) — not duplicated.
- **NFT receiver (P300-O2 bounded):** mint to EOA OK; mint to ERC721Receiver contract OK and recoverable via its own transfer; mint (`_mint`, not `_safeMint`) to a codeless-path contract SUCCEEDS and the position is **permanently unmanageable** (holder cannot call PosM; payer NotApproved/NOT_AUTHORIZED; principal stays in PoolManager attributed to the NFT). safeTransferFrom to valid receiver OK; to inert contract reverts (empty data) with rollback; plain transferFrom bypasses the hook and strands the NFT the same way.
- **ERC721 permit (pinned ERC721Permit_v4/UnorderedNonce/ERC721PermitHash/Permit2 SignatureVerification):** DOMAIN_SEPARATOR and both typehashes recomputed independently; valid permit is token-scoped and submittable by anyone (relayer irrelevant); deadline equality valid, deadline−1 SignatureDeadlineExpired. Rejected with exact error and unchanged approval+nonce bitmap: non-owner signer, wrong spender/tokenId/deadline/nonce, tampered s, invalid v (InvalidSignature), 66-byte sig (InvalidSignatureLength), other chainId, other verifying contract, PermitForAll struct used as Permit, valid sig after vm.chainId change (domain recomputed; original chain restored → valid). Replay after owner revoke → NonceAlreadyUsed; revokeNonce cancels outstanding sig; double revoke reverts; permitForAll grant/use/revoke-by-signature, forged grant InvalidSigner, grant replay after revocation NonceAlreadyUsed; exact bitmap; nonces per signer. Burned/unminted id → InvalidSigner, no nonce consumed. EIP-1271 contract owner: approved digest accepted (signature bytes not inspected for contract signers), nonce charged to the contract. Fuzz: single-use for any nonce/ttl/spender.
- **Stateful invariant architecture:** handler drives the OFFICIAL PosM/PoolManager/Permit2/UniversalRouter with 4 LP actors + trader, 4 fixed ranges (wide in-range, narrow overlapping, above, below) + an untouched wide backstop (±60000 ticks, owned by `lp`, guarantees exact-input fills). Independent ghost model (owner, token approval, operator flags, L, range, live/burned ids, next id) is updated ONLY after a verified success; expected outcome is decided from the ghost, never from the contract. 12 actions: mint, increase (CLOSE_CURRENCY net settlement checked = fees − ceil principal), decrease (= floor principal + owed fees to chosen recipient), collect (+ immediate second collect must pay 0), transfer, approve, setApprovalForAll, revoke, router swap, swapToBoundary, burn, touchBurned. Every unauthorized/invalid attempt must revert with the exact reason AND leave a full-state snapshot (price/tick/L/fee growth/next id/holder balances/NFT balances/owners/approvals/raw core L+checkpoints/operator matrix) unchanged. fail_on_revert=true: any unexpected revert fails the campaign; counters cannot be satisfied by doing nothing (afterInvariant asserts activity; deterministic reachability test asserts every action and revert class ≥1).
- **Invariants:** A/INV1 ownership = ghost, next id monotonic; B/INV2 PosM L = raw core L at (owner=PosM, salt=bytes32(tokenId)) = ghost, NFT holder never owns raw core position, active liquidity = independent Σ over ranges with lower ≤ tick < upper (+ backstop); C/INV4 token approval + 4×4 operator matrix = ghost, unauthorized actions exact-revert; D/INV3 after every success manager locked, nonzeroDeltaCount 0, PosM locker cleared, PosM/router residue 0; E transfer keeps PositionInfo, L and owed fees unchanged and clears approval; F/INV6 burned id: no owner, PositionInfo 0, core L 0, approval 0, any touch NOT_MINTED; G collect-twice pays 0; INV7 solvency: PoolManager balances ≥ Σ (floor principal + owed fees) of all live positions + backstop and surplus ≤ 16·ops+64 raw (rounding dust only); INV8 closed-set token conservation; H atomicity via snapshot on every expected revert.
- **Handler coverage (aggregated over all runs; counts may over-count by ≤2 runs because Forge invoked afterInvariant 129–130/257–258 times):** 256×64 (16384 calls/order, 0 reverts) WETH0/WETH1: mint 1855/1853 (incl. 2 setUp mints per run), increase 425/413, decrease 375/396, collect 409/428, transfer 399/380, approve 419/424, operator-set 1233/1233, revoke 1241/1238, router swap 2547/2547 (L-changing 1459/1446 incl. boundary), exact boundary landing 1162/1159, burn 425/405; expected NotApproved 3403/3391, NOT_AUTHORIZED transfer 839/853, Unauthorized approve 819/814, NOT_MINTED 572/571, CannotUpdateEmptyPosition 1/1; ineligible 842/856; **unexpected reverts 0**. 128×32 (4096 calls/order): mint 597/595, increase 104/113, decrease 95/94, collect 100/105, transfer 108/104, approve 86/77, swap 656/656, boundary 294/295, burn 111/105, NotApproved 875/875, unexpected 0.
- **Mutation sanity (handler model deliberately broken, 32×32, restored by SHA256):** detected — owner not tracked (INV1), fees ignored in withdrawal check, operator not tracked (INV4), approval kept after transfer (INV4), solvency without fees (INV7 surplus), upper tick inclusive and lower tick exclusive (INV2 active L), down-landing assumed tick==B; 1 equivalent mutant (burned-id gL unused). Before swapToBoundary existed the "upper inclusive" mutant SURVIVED (random walks never land on a boundary) — gap closed by the boundary action.
- **Cross-tick stress (deterministic, both orders):** ranges A wide/B narrow overlapping/C above disjoint from B/D below disjoint; ~50 bounded swaps up through B upper into C, down through C and B into A-only, back up; after every swap active L = independent range sum and no position L changed; ≥4 B/C crossings (6 observed). D never in range earned exactly 0; in A-only region a token0-in swap gives A fee = x−floor(x·997000/1e6) ±2, others 0, no token1 fee. Out-of-range B partial decrease is one-sided token0 = principal+fees; withdraw L+1 → SafeCastOverflow; A increase after accrual nets fees−principal. Fee totals (collected+owed) ≤ 0.30% of inputs + per-swap dust and ≥ it − dust (BOUNDED, not exact). Full exit: active L 0, manager dust 20–23 raw per token. Stateful boundary landings (pinned Pool.swap): upward stop at B gives tick==B (range with upper B inactive), downward stop at initialized B gives tick==B−1 although sqrtPrice==sqrtPrice(B).
- **Findings (classification):** P301-F1 *confirmed upstream semantics / application risk*: permit digest binds spender/tokenId/nonce/deadline but not owner; old owner's unused signature dies on transfer but **revives if the NFT returns to the signer** before deadline. P301-F2 *application risk*: ApprovalForAll is per-owner, survives transfers and re-arms when an NFT returns; operator can re-delegate per-token approvals. P301-F3 *application risk* (extends P300-O2): `_mint`/transferFrom to a contract without a working NFT path permanently locks the position's principal and fees. P301-F4 *confirmed upstream semantics*: DECREASE(0)/collect on an L=0 position reverts CannotUpdateEmptyPosition (no value stranded: full decrease already paid fees); first surfaced by the campaign as an unexpected revert, fixed in the harness model + regression in the zero-L test. P301-F5 *upstream semantics / indexer-UI risk*: after a downward boundary stop, slot0.tick = B−1 while price = sqrtPrice(B); "in range" must use slot0.tick with lower ≤ tick < upper, never tick recomputed from price. P301-F6 *upstream semantics*: EIP-1271 owners decide validity alone (bytes ignored). P301-F7 *upstream semantics*: approved spender/operator chooses any recipient (P300-O1). No confirmed bug in official upstream; no Lab/src bug. Harness corrections during P3-01 (no assertion weakened): ghost range set before core lookup in mint, nested-division principal to avoid sqrtA·sqrtB overflow, backstop narrowed from full range (P3-00 principal() helper overflows at MAX_TICK in WETH1 order — test-helper limitation P301-T2), chain-id literals under viaIR, second LP added to keep pool liquid in zero-L test.
- **PROPOSED LP authorization policy (NOT approved; for ADR-0004/ARC-D05 Owner decision):** P301-P1 LiqSentry UI never requests setApprovalForAll for LP; per-token approve only, with explicit revoke after use. P301-P2 withdrawal/collect/burn recipient defaults to the connected owner; any other recipient needs explicit typed confirmation; block address(0), PosM, PoolManager, router, token contracts. P301-P3 mint recipient defaults to the connected EOA; contract recipients only after an ERC721-receiver + manageability check and warning; prefer safeTransferFrom. P301-P4 NFT permits: short deadline (≤30 min proposal), show spender/tokenId/deadline, offer revokeNonce for outstanding permits, warn about F1 revival. P301-P5 confirmation screens show scope (one NFT vs all current+future NFTs) and that operator grants survive NFT round-trips. P301-P6 indexer tracks Approval/ApprovalForAll and surfaces standing operators. None is implemented.
- **Verification (this session, final code):** script/ci/bootstrap.sh PASS; script/ci/verify.sh **VERIFY: PASS**: hygiene, fmt, exact Permit2 build, main build (only the 3 pre-existing block-timestamp lints in src/lab + test/lab), forge test -vv **197/0/0**, --fuzz-runs 1024 **197/0/0**, P2-03 Anvil P203_VERIFY: PASS (52 mined-success + 6 expected mined-reverted, golden 1 WETH→2982855620; the chainId 1337 FAIL line is the intended wrong-chain guard). New 22 tests = 17 deterministic + 1 fuzz + 2 invariant + 2 reachability; 175 prior tests unchanged and PASS. Ordinary fuzz: 17 fuzz tests ×(256+1024) = 21760 cases across the two full runs. In-suite invariants 5 fixtures ×128×32 per full run (0 reverts). Separate P3-01 campaigns 128×32 and 256×64 both orders PASS. Foundry 1.7.1/4072e487, solc 0.8.26/0.8.17 checksums PASS. P3-01 hosted CI **NOT_RUN**.
- **Limits / deferred:** fee checks across multi-tick swaps are bounds, not an exact independent multi-tick fee oracle; single-pool, fixed 4 ranges + backstop, 4 actors; no subscriber/notifier callbacks (DEFERRED: needs a separate subscriber threat model incl. unsubscribe gas limit and griefing); no fee-on-transfer/rebasing/blacklist tokens; no native-ETH pools or WRAP/UNWRAP/SWEEP paths; no hooks; no protocol fee; Foundry EVM only (no P3 Anvil deploy). Not an independent audit; Codex review not yet performed.
- **Disposition/stop:** P3-01 PASS_CANDIDATE local Integration Lab. Recommended P3-02 (separate assignment): subscriber/notifier adversarial tests, native-ETH pool + WRAP/UNWRAP/SWEEP paths, non-standard tokens, and an independent exact multi-tick fee reference; optionally P3 local Anvil LP receipts. Phase1/2/3 Owner acceptance, ADR-0001..0005, G0A/G0B, license P204-L1 remain OPEN. Local branch/commit only; no push/PR/merge/settings/public RPC/real wallet/deployment/TrustLaunch/GovVote edits. Exact commit/checksum in the P3-01 report/Git history, not self-referenced here.

### 11.22 P3-01R Design hardening & self-verification (R1/R3/R4/S1) — FOUNDRY EVM ONLY

- **Authority/independence:** Owner giao P3-01R cho Claude (local code/tests/commit/Master). Preflight: HEAD=604e1a85bd70d1fbc6d066b52cb5564a612cab8b, tree CLEAN, Master 2.21 SHA 8e15822b…dbb7, origin/main cc788250; branch `refactor/p3-01-design-hardening` mới tạo. Đây là **Claude self-verification** của chính P3-01 (tác giả = reviewer); Codex independent review NOT_STARTED. Self-review findings R1..R8/S1 (Claude, cùng ngày) là input, không phải xác nhận độc lập.
- **Files:** NEW test/integration/v4/helpers/V4ReferenceMath.sol (single reviewed principal + fee reference), V4FeeOracle.t.sol (5), V4PositionSubscriber.t.sol (6). MODIFIED V4PositionFixture.principal() → delegates to V4ReferenceMath; V4PositionHandler.sol; V4PositionLifecycleInvariant.t.sol. No src/script/CI/upstream change.
- **P301-T2 fixed (reproduce → fix → regression):** full-range mint in WETH1 order panicked 0x11 inside the P3-00 test helper (checked `sqrtB*sqrtP`), before any PosM call. Nested division is mathematically identical where the old formula did not overflow; regression testPrincipalReferenceHandlesFullRangeBothOrders; all 26 P3-00 + 22 P3-01 tests unchanged and PASS.
- **R1 coverage gates:** success counters increment only after verified success; setUp mints excluded; `afterInvariant` FAILS the campaign once ≥32 runs are aggregated if any of 19 gated classes (all actions incl. boundary landing, oracle-modeled swap, oracle-verified non-zero settlement, other-pool swap, and 4 expected-revert classes) never succeeded. CannotUpdateEmptyPosition (rare by construction) is not gated; covered deterministically. Previous vacuous `mints ≥ 2` assert removed.
- **R3 solvency without singleton assumption:** the OTHER WETH pool on the same PoolManager now has a ±60000-tick position and a `swapOther` action (WETH shared). Ledgers per pool are built from COUNTERPARTY balance deltas (payer, recipient, trader, probe), never from PoolManager balances. INV7a: PoolManager balance == poolLedger + otherLedger EXACTLY per token; INV7b: this pool's ledger ≥ Σ(floor principal + owed fees) of live positions + backstop and surplus ≤ 16·ops+64 raw; INV7c: same for the other pool; other-pool swaps must not change this pool's slot0/L/fee growth. Limit: standard ERC-20 only (no fee-on-transfer/rebasing); entitlement fees in INV7b/c are official read-back (exactness is INV9's job).
- **R4 independent fee oracle (scope = SINGLE STEP):** V4ReferenceMath re-derives pinned SwapMath/Pool.swap: exact-in not reaching target fee = x − ⌊x·(1e6−f)/1e6⌋; reached target and exact-out fee = ⌈amountIn·f/(1e6−f)⌉ with amountIn = rounded-up principal between observed prices; Δgrowth = ⌊fee·2^128/L_active⌋ (0 if L=0); owed = ⌊Σgrowth·L/2^128⌋. Inputs are swap amount, ghost active L (direction-aware rule incl. zero-length crossing at a bound) and observed prices — never fee growth/owed (the outputs under test). Handler: swaps with no range bound/backstop bound/bitmap-word edge strictly inside the path are modeled (global growth must equal Δgrowth exactly; boundary landings also check probe payment = amountIn + fee); others invalidate only positions whose range touches the path. INV9: every exact position's official owed == oracle on every invariant call; payouts on increase/decrease/collect/burn/transfer checked against it. Campaign 256×64 on the committed code: 2211/2236 modeled swaps and 205/205 non-zero oracle-verified settlements (WETH0/WETH1), 1196 other-pool swaps, 16384 calls/order, 0 reverts. Deterministic V4FeeOracle: overlapping A/B (different L) + inactive C, exact-in and exact-out both directions, reached-target onto B.upper, A-only region, transfer keeps entitlement, collect/second collect, partial decrease checkpoint reset, burns — every owed and payout EXACT, both WETH orders; zero-L gap step is free and credits nobody; fault-model test proves the observations reject: fee rounding, growth rounding, missing/extra active range, swapped shares, wrong attribution, exact-out floor fee. NOT covered: multi-step (cross-tick) fee splitting (still bounded, §11.21), protocol fee ≠ 0, hooks/dynamic fees.
- **S1 subscribers (pinned Notifier):** owner/approvee subscribe, NotApproved for stranger, NoCodeSubscriber, NotSubscribed, AlreadySubscribed, refusing subscriber → wrapped SubscriptionReverted with rollback; honest subscriber receives exact +L/0/−L changes, fees and burn data; **operator-installed reverting subscriber blocks the owner's increase/collect/decrease (ModifyLiquidityNotificationReverted) and burn (BurnNotificationReverted), survives operator revocation, and is removed by the owner's unsubscribe (try/catch) → full value recovered** = TEMPORARY, USER-RECOVERABLE DoS (not permanent loss). Gas-burning subscriber: modify reverts (wrapped, empty reason); unsubscribe with 100000 gas → GasLimitTooLow, with ample gas succeeds and costs >100k (stipend burned) = recoverable, needs gas. Transfer always unsubscribes and cannot be blocked. Reentrant subscriber: modifyLiquidities → ContractLocked, transfer/unsubscribe during unlock → PoolManagerMustBeLocked; outer operation exact. Observation (unmeasured): the gas floor checks gasleft ≥ limit, so under EIP-150 the subscriber may receive slightly less than the stipend.
- **Mutation evidence (scratch copy, repo untouched, 32×32 WETH0 + oracle suite):** killed 15/15 non-equivalent — R1: increase/decrease/collect/boundary disabled → "R1 coverage gate: never succeeded: …"; R3: other-pool swap unrecorded, increase ledger missing → INV7a; entitlement without fees → INV7b; R4: growth rounded up, exact-in fee ceil, target/exact-out fee floor, backstop omitted from L_active, all fees credited to token0, collect not resetting the ghost, downward start-at-upper rule → exact growth/payment/INV9 violations. Equivalent: upward `p0 ≤ su` (masked by `p1 ≤ su`). Probe-design errors found and corrected (not counted as kills): a seed-conditional disable survived because the fuzzer chose type(uint256).max; two regexes did not match formatted code.
- **Verification:** bootstrap PASS; verify.sh VERIFY: PASS — fmt, Permit2 + main build (only the 3 pre-existing block-timestamp lints; 2 new unchecked casts replaced by SafeCast / int256 comparison), forge test 208/0/0 default and 208/0/0 fuzz-1024, P2-03 Anvil PASS (52+6). P3-01R campaigns 128×32 and 256×64 both orders PASS, 0 reverts, gates armed. Hosted CI NOT_RUN.
- **Open / handoff:** architecture/product/hiring review is recorded with the P3-02 continuation (§11.23). Codex independent review of P3-01 + P3-01R pending. No ADR/policy/phase/license decision taken.

### 11.23 P3-02 Official LP NFT lifecycle on local Anvil + architecture/product review — LOCAL ONLY

- **Preflight/Gate A:** P3-01R commit 459bc4431920ef3b0a5663863e1a805119a416dd (Master 2.22 SHA 150e9e73…4e70) verified PASS_CANDIDATE (R1/R3/R4/S1 + mutation + verify 208/0/0) before P3-02 started; branch `feat/p3-02-anvil-lp-lifecycle`. P3-01R/P3-02 remain Claude self-verification; Codex review NOT_STARTED.
- **Files:** NEW script/local/P302LocalLp.s.sol (setup broadcast), p302_run.sh (runner), p302_verify.py (lifecycle driver + verifier; reuses p203_verify Node/cast/reference via importlib). MODIFIED script/ci/verify.sh (+P3-02 step after P2-03), .gitignore (+out-p302/, __pycache__/). No src/test/upstream change.
- **Runner/safety:** own Anvil on 127.0.0.1 (first free port pair from 8645; refuses busy ports; kills only its own PIDs). Signs nothing itself: node-unlocked dev accounts (deployer, Alice, Bob, Trader, Mallory = accounts 0..4) via `--unlocked` / eth_sendTransaction; no key/mnemonic read, printed or stored; loopback-only RPC enforced by the verifier; broadcast/ and out-p302/ gitignored. Wrong-chain probe (chain 1337): verifier guard refuses and the script reverts WrongChain(1337) with nonce 0/block 0 → PRECHECK_BLOCKED.
- **Deployment (24 setup receipts):** PoolManager, StateView, WETH, MockUSDC, official Permit2 artifact (solc 0.8.17), PositionDescriptor(manager, WETH, "ETH"), PositionManager(manager, Permit2, 100000, descriptor, WETH), UnsupportedProtocol, UniversalRouter(v4PositionManager = PosM). Runtime bytecode equals local artifacts with immutables masked (no library links) for all 9; constructor links verified (posm.poolManager/permit2/tokenDescriptor/WETH9, descriptor.poolManager/wrappedNative, router.poolManager/V4_POSITION_MANAGER, stateView.poolManager, unsubscribeGasLimit, nextTokenId = 1). Pool: Initialize event (PoolId, sorted currencies, fee 3000, spacing 60, hooks 0), sqrtPriceX96 4339505179874779489431521 / tick −196257 (P2 golden), L 0. LPs get FINITE two-layer approvals (ERC-20→Permit2 cap, Permit2→PosM cap + 1 h expiry).
- **Lifecycle (one mined tx per step, checks at block−1/block):** S4 Alice mint tokenId 1, L 2e16 range [−202260, −190260]: paid EXACTLY ceil principal 94586344862601315430 wei WETH + 284055422128 raw MockUSDC (identical to the P3-00 Foundry evidence case), PoolManager received the same, Permit2 debited, owner Alice, core owner = PosM with salt = tokenId, NFT holder owns no raw position, PositionInfo bits (lower/upper/poolId/no subscriber), events ERC721 Transfer(0→Alice), core ModifyLiquidity(sender PosM), PosM ModifyPosition(sender Alice). S5 increase +1e16 (exact ceil). S6 router swaps exact-in WETH, exact-in USDC, exact-out 1500 USDC: in/out/sqrtPrice equal the single-step reference, single-step proven (no bound/word edge crossed), fee growth delta = ⌊fee·2^128/L⌋ input token only, Swap event (sender router). S7 Alice collect = oracle owed 4505878256723242 wei + 8999999 raw (= official read-back). Swap. S8 transfer Alice→Bob: owner Bob, core position and owed (0 / 5999999) unchanged, approval cleared, no core call. S9 Bob decrease 1/4: floor principal + oracle fees exact, NFT kept. Operator: Bob grants Alice ApprovalForAll, swap, Alice collects TO owner Bob exactly 1499999999999999 wei, Bob revokes. S10 Bob burn: principal 106450648429151365123 wei + 319439330799 raw + fees 2999999 raw exact; ownerOf reverts, PositionInfo 0, core L 0, ERC721 Transfer(Bob→0). Final: PoolManager balance == independent pool ledger EXACTLY, residue 5/5 raw (rounding dust), active L 0, closed-set conservation, all approvals revoked (LPs and trader). Gas (receipts, Anvil): mint 437615, increase 175778, collect 159200, transfer 60945, decrease 144895, burn 139075.
- **Negatives:** MINED_REVERTED (status 0, exact revert data pre-simulated, full fingerprint unchanged — NFT owner/approval/operator/L/PositionInfo/next id/core position/pool price-L-growth/7 holders' balances/Permit2 allowances — gas-only cost, no logs): N1 old owner collect NotApproved(Alice); N2–N4 Mallory decrease/collect/burn NotApproved(Mallory); N5 wrong tokenId NOT_MINTED; N6 expired deadline DeadlinePassed; N7 amount0Min = principal+1 MinimumAmountInsufficient(min, floor principal); N8 Permit2 allowance need−1 InsufficientAllowance(need−1); N9 revoked operator NotApproved(Alice). PRECHECK_BLOCKED: P1 collect to Mallory (application recipient guard = PROPOSED policy P301-P2, not on-chain enforcement); wrong chain (above). Counts (clarified in P3-03, results unchanged): 74 mined receipts = 24 setup broadcast (forge script) + 41 runner-sent MINED_SUCCESS (7 LP steps, 6 swaps, 12 trader approvals, 2 allowance set/restore for N8, 2 operator grant/revoke, 12 cleanup revokes) + 9 expected MINED_REVERTED; report field `MINED_SUCCESS: 65` = 24 + 41. Plus 1 in-run PRECHECK_BLOCKED (never broadcast) and the runner wrong-chain PRECHECK_BLOCKED.
- **Verifier fault probes (copy, fresh nodes; repo untouched):** mint caps rounded down → on-chain MaximumAmountExceeded caught (status 0 vs MINED_SUCCESS); fee growth +1 → caught; "fees reset on transfer" → caught.
- **Verification:** bootstrap PASS; verify.sh VERIFY: PASS = 208/0/0 default + 208/0/0 fuzz-1024 + P2-03 PASS (52+6) + P3-02 PASS (74 mined: 24 setup + 41 success + 9 expected reverts; 1 precheck), only pre-existing block-timestamp lints. Two independent runs gave identical amounts/fees/dust (reproducible; hashes are per-run, never hard-coded). Hosted CI NOT_RUN.
- **Limits:** single pool, single LP range, single-step swaps only; Anvil automine (one tx per block, no reorgs, no mempool/MEV); MockUSDC/WETH only; application guards exist only inside the verifier (no product library yet); no hooks/protocol fee; local gas is not Sepolia/mainnet gas.

**Architecture assessment (code-based, 15/11/2026):**

| Layer | Status | Evidence / gap |
|---|---|---|
| A Protocol integration (PoolManager, PosM, Descriptor, Router, Permit2, StateView) | IMPLEMENTED + TESTED (official, unmodified) | Foundry 208 tests incl. invariants; Anvil P2-03/P3-02 receipts |
| B Application transaction construction (plans, recipient, deadline, slippage, approvals, chain guard, simulation) | PARTIAL — test/verifier code only | Solidity fixture plan builders, Python cast builders + guards; no reusable SDK; P301-P1..P6 PROPOSED |
| C Frontend (swap, LP dashboard, NFT management, tx UX) | NOT_STARTED (design §3.L only) | — |
| D Data/read models (pool/position state, owed fees, events, history) | NOT_STARTED as a service (design §9) | read logic exists in verifiers |
| E Security controls | Protocol: TESTED; application: PROPOSED | F1–F7, S1 classified; no on-chain app enforcement exists |
| F Engineering (bootstrap/verify, fuzz/invariant/mutation, Anvil runners, CI) | IMPLEMENTED | hosted CI PASS on main only; P3 hosted NOT_RUN at the time (v2.48, P7-6c-14: `script/ci/verify.sh` includes the P3 Foundry suite `test/integration/v4/V4PositionManager.t.sol` and the P3-02 Anvil run `script/local/p302_run.sh` with `P302_VERIFY: PASS`, so every `ci.yml` run — push to `main`, pull request — covers P3; Phase 3 hosted CI PASS on PR #2 is recorded in §11.25) |

`src/` holds only the 394-line P1 Lab; everything else is test/verification code (~11.7k lines). Design improvements (PROPOSED): (1) one application library that owns plan building + guards + simulation, with golden vectors shared by Solidity/Python/TypeScript so the verifier stops being the only "application"; (2) read model computing in-range with slot0.tick (lower ≤ tick < upper; F5) and owed fees via StateView; (3) a README.md technical entry point (allowed by DOC-01) so reviewers do not need this 4.3k-line spec to run the project; (4) no new custom contracts needed for the MVP — official PosM/Router suffice; hooks/dynamic fees stay Phase 4 and only with a concrete safety purpose.

**Security architecture (PROPOSED, Owner decision):** protocol-level behaviour is upstream (F1 permit revival, F2 persistent ApprovalForAll, F7/P300-O1 operator recipient choice, F3 `_mint` to non-receivers, F5 tick-boundary convention, S1 subscriber DoS — all reproduced, none patchable by LiqSentry). Application-level: builder never requests ApprovalForAll; recipient = connected owner unless explicitly confirmed; finite Permit2 caps + short expiry + revoke flow; simulation (eth_call) before signing with decoded revert reasons; mint/transfer recipient manageability check; subscriber/operator visibility. Frontend/SDK checks are NOT an EVM security boundary: a user who signs an operator grant elsewhere is still exposed; only on-chain logic (none planned for MVP) could enforce.

**Proposed next work packages (not started):** WP-1 (HIGH) Application transaction SDK (TypeScript + viem): typed swap/LP plan builders, policy guards, eth_call simulation + revert decoding, finite approval management; tests = unit + golden vectors equal to Solidity/Python + run against the P3-02 Anvil deployment; complexity MEDIUM. WP-2 (HIGH) Read model / position service: positions by owner from ERC-721 events, StateView state, in-range status, owed fees, approval/operator/subscriber risk list, idempotent cursor on Anvil; complexity MEDIUM. WP-3 (MEDIUM, after WP-1/2) Minimal local web UI: LP dashboard (range visual, out-of-range, fees), collect/decrease/burn and swap with preflight summary, approval manager; Anvil only; complexity HIGH. Out of scope for all three: hooks, oracle, dynamic fee, public deployment.

### 11.24 P3-03 Phase 3 release readiness & CI hardening — LOCAL ONLY

- **Preflight:** HEAD 6482dcdd453446716cf4731a9ae76267e9f98d3f on feat/p3-02-anvil-lp-lifecycle, tree CLEAN, Master 2.23 SHA c7fdd996…e010; origin/main = cc7882504295ab99f1ab9c3bc6b9e523203502c2 is an ancestor; branch `chore/p3-03-release-readiness`. No reset/rebase/remote write.
- **Changeset cc78825..6482dcd (4 commits):** 9926f8d P3-00 PosM lifecycle tests; 604e1a8 P3-01 adversarial + stateful invariants; 459bc44 P3-01R gates/ledgers/fee oracle/subscribers; 6482dcd P3-02 Anvil LP runner. 17 files, +5669/−24 (the 24 deleted lines are Master status rows only; no test deleted or skipped). Only config change: foundry.toml viaIR restriction for test/invariant/v4. No lib/.gitmodules/remappings/pin change; bootstrap re-verifies the exact gitlink closure and compiler SHA-256. No tracked generated files (out/, cache/, broadcast/, out-p30x/, __pycache__). No 32-byte hex literal, credential assignment or personal path added; Bob/Carol keys are keccak-derived LOCAL test keys used only inside the Foundry EVM; Anvil runners use node-unlocked dev accounts and read no key. The GitHub owner handle and repo URL already present in earlier records remain (pre-existing, PRIVATE repo).
- **CI coverage (answer: YES once a commit is pushed):** ci.yml (ubuntu-24.04, SHA-pinned checkout/foundry-toolchain, Foundry v1.7.1, cache off, permissions contents:read, persist-credentials false, timeout 45 min) runs bootstrap.sh then verify.sh; verify.sh (set -euo pipefail, every step fail-fast, no continue-on-error) runs hygiene → fmt → Permit2 build → main build → forge test → fuzz-1024 → P2-03 Anvil (grep PASS) → P3-02 Anvil (grep "P302_VERIFY: PASS", added in 6482dcd). Ports: P2-03 scans 8545+, P3-02 scans 8645+, both refuse busy ports, trap-kill only their own nodes, loopback only. P3-03 change: step name now says "P2-03 + P3-02 Anvil E2E" (cosmetic). Evidence classes kept separate: Foundry PASS, P2-03 PASS, P3-02 PASS = local and clean-checkout evidence; hosted CI for Phase 3 = NOT_RUN.
- **Counter clarification:** p302_verify.py now also emits `countsDetail` {setupMinedSuccess 24, runnerMinedSuccess 41, runnerMinedRevertedExpected 9, minedTotal 74, precheckBlockedInRun 1}; Foundry "fixture assertions" and the three verifier fault probes (P3-02) are not transactions and are not counted.
- **Clean checkout (commit e395ea950b6053a8839dfa0f095b84339f15a080):** `git clone --no-local` into a scratch dir, fresh HOME, no out/cache/.tools; bootstrap PASS (pinned submodules from upstream, both solc checksums), verify.sh VERIFY: PASS in 7 min 47 s: 208/0/0 default, 208/0/0 fuzz-1024, in-suite invariants (3 P1 + 2 P3, 128×32), P2-03 PASS (52 + 6), P3-02 PASS (74 mined, identical amounts: mint 94586344862601315430 wei + 284055422128 raw, collect 4505878256723242 wei + 8999999 raw, dust 5/5). Clean tree afterwards (all outputs gitignored). Runtime bytecode of PoolManager, PositionManager, PositionDescriptor, UniversalRouter, StateView, Permit2, V4PositionHandler, P302LocalLp identical between the clean and the development build.
- **README.md (new):** integration-lab status, built vs not built, real stack, bootstrap/verify/Anvil commands, CI status (Phase 3 hosted NOT_RUN at the time; v2.48, P7-6c-14: README then said `verify.sh` is run by every `ci.yml` run and Phase 3 passed on PR #2; that sentence was not accurate and p7-168 (`7b391c9`) removed it from README; README's current CI section is `README.md#tests-and-ci` ("Tests and CI"), the workflow table is in `docs/RUNNING.md#ci` ("CI")), upstream security limitations, test limits, "no licence chosen" (P204-L1 OPEN), non-production/not-audited disclaimer; no personal data or local paths.
- **Security/architecture check (no regression found; nothing re-implemented):** still OPEN and reproduced, not patchable here: operator/approved spender chooses any recipient (P300-O1/F7); persistent ApprovalForAll (F2); unused-permit revival (F1); `_mint`/transferFrom to unmanageable contracts (F3); operator-set subscriber temporary DoS (S1); tick-boundary convention (F5); multi-step fee splitting only bounded (R4 scope); recipient/approval guards exist only in verifiers; standard ERC-20 only. **SDK backlog (WP-1 input, PROPOSED):** SDK-B1 refuse ApprovalForAll in builders and show existing operators; SDK-B2 recipient = connected owner unless typed confirmation; SDK-B3 finite Permit2 caps + short expiry + revoke helper; SDK-B4 eth_call simulation + typed revert decoding before signing; SDK-B5 chainId + deployment-identity check; SDK-B6 permit deadline ≤ 30 min + revokeNonce helper; SDK-B7 mint/transfer recipient manageability check; SDK-B8 subscriber visibility + unsubscribe helper; SDK-B9 in-range from slot0.tick; SDK-B10 token allowlist (no fee-on-transfer/rebasing). None approves production policy.
- **Proposed PR (needs Owner approval; not executed):** source = HEAD of chore/p3-03-release-readiness (exact SHA in the P3-03 report); push that SHA only (no --all/--mirror/--force) to remote branch `phase3/lp-nft-lifecycle`; base `main` (cc78825); title "Phase 3: official LP NFT lifecycle, adversarial/invariant hardening and Anvil receipts (P3-00..P3-03)"; 6 commits 9926f8d..HEAD; expected CI: one `verify` job = bootstrap + verify incl. 208 tests twice, P2-03 and P3-02 Anvil. Owner decisions: push + PR approval, merge strategy (PR#1 used a merge commit), Codex review before or after hosted CI, P204-L1 licence, Phase 3 acceptance — all OPEN.
- **Roadmap (unchanged order, not started):** WP-1 TypeScript transaction SDK (viem; builders, chain/deadline/slippage/recipient/approval guards, simulation, typed errors) → WP-2 position read model (pool/NFT/L/fees/tick/approval-operator-subscriber risk, history) → WP-3 minimal local web UI. No hook/oracle without a demonstrated product need.

### 11.25 P3-04 PR #2 & GitHub-hosted CI evidence — RECORDED IN WP-1

- **Owner-approved remote writes (P3-04 only):** pushed exactly ac0a2cda2f43abbbf94365316ba82eaabde46b25 to `refs/heads/phase3/lp-nft-lifecycle` (no force/--all/--mirror/tags, per-command gh credential helper, account tienmanh28, repo PRIVATE) and opened PR #2 https://github.com/tienmanh28/liqsentry/pull/2 (base main cc78825, OPEN, not draft, MERGEABLE, 0 reviews). main unchanged at cc7882504295ab99f1ab9c3bc6b9e523203502c2. No merge, release, tag, settings, deployment.
- **Push run 43695153050** (job 132753932220, ubuntu-24.04 image 20261111.370.1): checkout of exactly ac0a2cd; all steps success. **PR run 43695183365** (job 132754026824): checkout of refs/pull/2/merge = ee08e7b "Merge ac0a2cd into cc78825" (same tree as ac0a2cd because main is the merge base); all steps success. Both logs: Foundry 1.7.1/4072e487, solc 0.8.26/0.8.17 checksums, BOOTSTRAP PASS, hygiene PASS, fmt, Permit2 + main build, forge test 208/0/0, --fuzz-runs 1024 208/0/0, 5 in-suite invariant fixtures 128 runs × 4096 calls 0 reverts, P2-03 Anvil PASS (wrong chain rejected before broadcast; 52 + 6; golden 2982855620), P3-02 Anvil PASS (wrong chain PRECHECK_BLOCKED; 74 mined = 24 setup + 41 success + 9 expected reverts; 1 precheck; dust 5/5), VERIFY: PASS. Log scan: no key/token/mnemonic/personal path.
- **Status distinctions:** Phase 3 hosted CI = PASS. Phase 3 Owner Acceptance = OPEN. Independent (Codex) review = NOT_STARTED. External audit = none. PR #2 merge = requires separate Owner approval. Limitations unchanged (§11.24): multi-step fee oracle PARTIAL, non-standard tokens/native ETH DEFERRED, application guards not implemented in product code, production approval policy OPEN, licence P204-L1 OPEN.

### 11.26 WP-1 TypeScript/viem transaction SDK — LOCAL ONLY (Claude; not independently reviewed)

- **Branch/base:** `feat/wp1-viem-transaction-sdk` from ac0a2cd (PR #2 head; Phase 3 included; PR #2 untouched, still OPEN). Commits: 70eb561 (P3-04 evidence), b7915ce (WP1-A), WP1-B commit (exact SHA in report/Git). No push/PR/merge.
- **Stack (pinned, lockfile):** packages/sdk, private, unpublished; npm; viem 2.57.13 (runtime, only dependency), typescript 6.0.3 + @types/node 24.19.2 (dev); Node ≥ 22.18 runs .ts natively; tests use node:test (no test framework). tsconfig strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes + erasableSyntaxOnly. No protocol mock: official contracts only.
- **Architecture:** pure functions that return unsigned `TransactionPlan {kind, chainId, from, to, data, value 0n, summary, risk, warnings}` + async readers (`verifyDeployment`, `readPermit2State`, `readPositionContext`, `preflightRecipient`, `chainNow`) + `simulatePlan` (eth_call as `from`, latest block, decoded revert). The SDK never stores keys, signs or broadcasts; addresses come from a caller-provided `Deployment` (no hard-coded addresses). Embedded minimal ABIs, action ids (Actions.sol), V4_SWAP (Commands.sol), ActionConstants and TickMath constants are drift-checked against the pinned sources and compiled artifacts (abi.test.ts).
- **Implemented API:** config (defineDeployment, verifyDeployment: chain id, code at 5 addresses, PosM/Router/StateView → PoolManager links), pool (createPoolKey/validatePoolKey: sorted, static fee ≤ 1e6, dynamic-fee and hooks UNSUPPORTED, spacing bounds; poolId = keccak(abi.encode(key)) cross-checked with `cast`; validateTickRange), math (TickMath port, amountsForLiquidity ceil/floor, min/maxWithSlippage ≤ 1000 bps, assertDeadline ≤ 3600 s), swaps (buildExactInputSingle 06/0b/0f, foreign recipient 06/0b/0e with TAKE OPEN_DELTA; buildExactOutputSingle 08/0c/0f), liquidity (readPositionContext; buildMintPosition 02/0d, buildIncreaseLiquidity 00/12/12, buildDecreaseLiquidity 01/11, buildCollectFees 01(0)/11, buildBurnPosition 03/11), approvals (readPermit2State, planPermit2Approvals, planPermit2Revoke, readNftApprovals, planNftApprove/Revoke, planNftOperator), recipient (preflightRecipient, resolveRecipient), errors (LiqSentryError codes, decodeRevert incl. WrappedError inner, classifyRevert, extractRevertData).
- **Safety rules (application-level, PROPOSED policy, not EVM enforcement):** minAmountOut 0 refused without opt-in; quotes are the caller's responsibility (no quoter); recipients default to caller (swap/mint) or NFT OWNER (decrease/collect/burn, also when an operator acts); router sentinels 0x…01/0x…02 (re-mapped on-chain), protocol contracts and pool tokens always refused; other recipients need acknowledgement + fresh preflightRecipient; contract recipients need a second acknowledgement (manageability unprovable, P301-F3); exact Permit2 amounts + 600 s default expiry, unlimited only with a written reason; setApprovalForAll refused without opt-in; non-owner increase (CLOSE_CURRENCY pays the owner's accrued fees to the caller) needs acknowledgement; collect on L=0 refused (CannotUpdateEmptyPosition); subscriber presence warned (S1); deprecated *_FROM_DELTAS never emitted. Error codes are assigned only from input, RPC or decoded revert data; `TRANSFER_FROM_FAILED` (allowance OR balance) and unknown reverts stay SIMULATION_REVERTED with raw data.
- **Findings during WP-1:** SDK-F1 router/PosM recipient sentinels would silently redirect funds if accepted from user input (now refused); SDK-F2 non-owner increase pays fees to the caller (now gated); SDK-F3 with no Permit2 allowance the pinned Permit2 reverts AllowanceExpired(0) before InsufficientAllowance (both → INSUFFICIENT_ALLOWANCE); SDK-F4 position context can go stale between read and signing (TOCTOU) — the guard is advisory and on-chain authorization stays authoritative (shown: a forged plan past the guard reverts NotApproved, mined status 0, state unchanged).
- **Tests:** 30 unit tests (core 11, drift guards 4, swap/approvals 8, liquidity 7), 0 failed/skipped; `tsc --noEmit` strict exit 0 incl. typechecked examples. Anvil integration (fresh own node, official stack via P302LocalLp.s.sol, wallet role = test, simulate-before-send): verifyDeployment + WRONG_CHAIN; PoolId → golden price; approval plan reuses existing allowance (0 steps) and creates exactly 2 for the trader; mint pays exactly the golden 94586344862601315430 wei + 284055422128 raw; context role/ticks/L and raw core owner=PosM salt=tokenId; increase exact; exact-in swap output = independent single-step reference; exact-out paid = reference input ≤ maxIn; collect = official owed fees; transfer; old owner/Mallory refused (SDK) and NotApproved (chain); decrease and burn exact floor principal; POSITION_NOT_FOUND after burn; nothing stranded at PosM/router. Simulated rejections with decoded codes: V4TooLittleReceived→SLIPPAGE, NotApproved→UNAUTHORIZED ×2, MinimumAmountInsufficient→SLIPPAGE, DeadlinePassed→EXPIRED_DEADLINE (after evm_increaseTime), AllowanceExpired→INSUFFICIENT_ALLOWANCE. Mined: 13 receipts = 12 success (mint, increase, 4 trader approvals, 2 swaps, collect, wallet NFT transfer, decrease, burn) + 1 expected revert. Gas (receipts): mint 437615, increase 176914, swap exact-in 137456, exact-out 144204, collect 159200, decrease 142095, burn 136835.
- **CI wiring (local; hosted NOT_RUN at the time — v2.48: `verify.sh` includes WP-1..WP-3, so every `ci.yml` run covers them; per-run figures are in the Actions tab):** ci.yml adds actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 (v7.1.0, tag→commit read via GitHub API) with node 24.19.0; bootstrap.sh checks Node ≥ 22.18 and runs `npm ci --ignore-scripts`; verify.sh adds "WP-1 TypeScript SDK" (typecheck, unit, Anvil) with grep for WP1_ANVIL PASS. Local bootstrap + verify PASS (208/0/0 ×2, P2-03, P3-02, SDK 30 + 1).
- **Deferred / dependencies:** quoter integration, position discovery, fee/APR history, operator enumeration (needs ApprovalForAll events) → WP-2 read model; NFT permit/subscribe builders; native ETH; multi-hop; hooks/dynamic fees; production approval policy (OPEN). No independent review of the SDK.

### 11.27 WP-2 Position read model, V4Quoter integration & LP risk flags — LOCAL ONLY (Claude; not independently reviewed)

- **Branch/commits:** `feat/wp2-position-read-model` from WP-1 head a0e37e9 (PR #2 untouched, OPEN). 2401db3 WP2-A read model + event index; 1fc3f6d WP2-B official V4Quoter flow, risk flags, Anvil E2E; df93888 verify.sh WP-2 gate + SDK README; this spec commit. No push/PR/merge. No new dependency (viem 2.57.13 only); no WP-1 builder rewritten; no custom router/PositionManager; no upstream edit.
- **Read model API (packages/sdk/src/read.ts):** `readPoolState` (StateView slot0 + liquidity at ONE pinned block; STORED tick kept, never recomputed from price; `initialized` = sqrtPrice ≠ 0), exact bigint price ratios `price0In1` / `priceOf` (ordering + decimals) / `invert` / `formatRatio` (round down, display only; no USD), `rangeStatus` (IN_RANGE iff tickLower ≤ tick < tickUpper; BELOW = only currency0, ABOVE = only currency1, CLOSED = L 0, UNKNOWN = uninitialized; out of range ≠ loss), `readPosition` (ERC-721 owner/approval, PoolKey + ticks from PositionInfo, PosM liquidity, raw core position owned by PosM with salt = bytes32(tokenId), floor principal at this block, uncollected fees = floor((growthInside − last)·L/2^128), collected-fee history `unavailable`; POSITION_NOT_FOUND for unminted/burned ids). Provenance labels: exact-onchain / derived (exact at that block, not a promise) / unavailable. No APR/APY/PnL.
- **Discovery (src/indexer.ts):** PositionManager is not ERC721Enumerable. `PositionEventIndex` replays Transfer/Approval/ApprovalForAll for one chain + PositionManager: (blockNumber, logIndex) order, de-dup by blockHash:logIndex, getLogs paged by maxBlockRange, resumable after a failed page (cursor kept), cursor stores the block hash and the index is REBUILT when the chain no longer has it (reorg / node reset, counted in `resets`), Transfer clears token approval (solmate emits no Approval on transfer), serializable snapshot/restore (backend-replaceable; in-memory only). History yields CANDIDATES; `getPositionsByOwner` confirms with ownerOf at a reference block (stale candidates reported separately) and `knownOperators` confirms with isApprovedForAll (active vs revoked); `complete` / `historyComplete` only when the scan starts at the PosM deployment and reaches the reference block. Head reads use getBlockNumber({cacheTime: 0}) — viem's default 4 s block-number cache made the first E2E read a stale head (found + fixed + regression test).
- **Quotes (src/quoter.ts, src/flow.ts):** official v4-periphery V4Quoter (single hop) deployed on Anvil by `script/local/WP2LocalQuoter.s.sol`. Quote functions are not `view` (internal QuoteSwap revert, caught, normal return) → `eth_call` at a pinned block only, never broadcast. `verifyQuoter` (code + PoolManager link). QuoteResult: chainId, poolId, poolKey, mode, currencies, zeroForOne, specified/quoted amounts, gasEstimate, blockNumber, blockTimestamp, quoter, slippageBps (explicit, no default), limit (EXACT_INPUT min-out = floor, EXACT_OUTPUT max-in = ceil), warnings (slippage 0, zero quote). Failures decoded through nested UnexpectedRevertBytes (NotEnoughLiquidity stays SIMULATION_REVERTED, not slippage; inner decoding bug found by a unit test and fixed). `quoteAge` / QUOTE_STALE. `prepareExactInputSwap` / `prepareExactOutputSwap`: quote → WP-1 builder → simulation, each returned; the wallet signs.
- **Risk flags (src/risk.ts):** OUT_OF_RANGE, TOKEN_APPROVAL_ACTIVE, BROAD_OPERATOR_APPROVAL, SUBSCRIBER_PRESENT, FEE_ESTIMATE_ONLY, POSITION_CONTEXT_STALE, QUOTE_STALE, RECIPIENT_REQUIRES_CONFIRMATION, UNKNOWN_OPERATOR_HISTORY, INCOMPLETE_INDEXING, NFT_RETURNED_TO_PREVIOUS_OWNER — each with condition, source, block, confidence (exact / derived / partial) and action. No health score. Flags state capabilities and data limits, not exploits; unused off-chain permit signatures cannot be detected (the re-acquired-NFT flag only warns that they may be valid again).
- **Tests:** 47 SDK unit tests (WP-1 31 incl. 5 drift guards + WP-2 16: prices vs independent Python fractions, range boundaries, index fixtures for mint, A→B, B→A, burn, Approval, ApprovalForAll, revoke, duplicates/out-of-order, interrupted sync, snapshot/restore, SIMULATED reorg and node reset, wrong chain, foreign PosM, incomplete coverage, cache regression, RPC errors; quoter rounding/freshness/revert decoding; risk flags). Anvil E2E `readmodel.anvil.ts` (fresh node, official stack + V4Quoter, pool A WETH = currency0 and pool B WETH = currency1): 29 mined receipts, all success; mints, pool/position reads, one-sided out-of-range positions (BELOW/ABOVE) reconciled with active liquidity, event index from block 0, official quotes — exact-in quote = independent single-step reference = executed output (2974755473) and exact-out quote = executed input (297805326) in BOTH pools, min-out/max-in respected, unfillable quote reported; collect paid exactly the derived fees; A→B transfer, token approval + ApprovalForAll flags (exact), B→A clears approval and raises NFT_RETURNED_TO_PREVIOUS_OWNER, operator revoke tracked; decrease to CLOSED, burns, POSITION_NOT_FOUND, index resets 0. WP-1 E2E still 13 receipts (12 + 1 expected revert). Shared harness; Anvil suites run serially (shared forge broadcast file).
- **Clean checkout (df93888871306485a486272c0be47b6af411542f):** attempt at 16:25 was lost when WSL powered off at 16:38 after memory exhaustion (journal: Free swap 0, kernel page allocation failure in vmbus, WSL vsock errors). Rerun in a durable directory (~/liqsentry-clean-checks/wp2-df93888, fresh HOME, detached exact commit, logs/PID/exit code on disk, memory watchdog on this run's process group only): attempt 1 (17:11) preemptively aborted at 17:16:25 when ONE solc-0.8.26 viaIR job reached 3.8 GB RSS with swap 0 / MemFree ~80 MB (same signature); attempt 2 (17:17:18 → 17:24:50) cold-built per viaIR entry file sequentially (same env as verify.sh, --threads 1, peak 1386 MB) and then ran the UNMODIFIED verify.sh: exit 0; bootstrap PASS, hygiene PASS, fmt, Permit2 + main build (cache hits), 208/0/0 default + 208/0/0 fuzz-1024, 5 in-suite invariant fixtures 128×32 0 reverts, P2-03 PASS, P3-02 PASS, SDK typecheck + 47/47 unit + 2/2 Anvil (WP1_ANVIL and WP2_ANVIL PASS), VERIFY: PASS; minimum MemAvailable 2710 MB; tree clean. Runtime bytecode of PoolManager, PositionManager, PositionDescriptor, UniversalRouter, StateView, V4Quoter, Permit2, V4PositionHandler, P302LocalLp, WP2LocalQuoter identical to the development build (10/10).
- **Gates:** A (read model) PASS_CANDIDATE; B (official V4Quoter, exact-in/out, slippage, builder integration, no broadcast) PASS_CANDIDATE; C (range/approval/operator flags with sources, stale/unknown explicit, regression, spec, commits) PASS_CANDIDATE.
- **Open risks:** hosted CI not run for WP-1/WP-2 at the time (v2.48: `verify.sh` includes WP-1..WP-3, so every `ci.yml` run covers them; per-run figures are in the Actions tab); a monolithic cold `forge build` of the current graph needs > 3.8 GB for one solc job — a GitHub-hosted runner for a PRIVATE repo may have less memory than this workstation's free RAM: check before pushing, or add a staged pre-build step (separate approved change). Index is in-memory, local RPC only, no real reorg verified (simulated only). Single-hop quotes only; quotes are point-in-time; fees are derived at one block; no collected-fee history, USD, APR or PnL. Operator lists are only as complete as the scanned history. No independent review.
- **WP-3 readiness:** the SDK now gives a UI pool state + price ratios, owner position list with coverage flag, position detail with range/principal/fees, quotes with limits, prepared swap/LP plans with simulation, and risk flags with explanations. Still needed by WP-3: wallet connection, transaction state machine (pending/mined/reverted/replaced), persistence of the index snapshot, decimals/symbol reads for display, and a decision on hosted CI memory.

### 11.28 WP-3 Professional Web3 MVP (React) on local Anvil — LOCAL ONLY (Claude; not independently reviewed)

- **Branch/commits:** `feat/wp3-react-webapp` from 9c1e031 (WP-2 head; PR #2 untouched, OPEN). d33b2e2 WP3-A (app scaffold, app layer, swap UI, devstack, Gate A E2E, SDK `liquidityForAmounts`); b2f5bb4 WP3-B (LP lifecycle E2E, TxStatus `data-hash`); 56a4852 WP3-C (safety-path E2E, `script/ci/staged_build.sh`, verify/bootstrap/ci.yml, README); this spec commit. No push/PR/merge; ci.yml change prepared locally only.
- **Stack (exact pins, lockfile, `npm ci --ignore-scripts`):** React 19.3.1, react-dom 19.3.1, Vite 8.3.4, @vitejs/plugin-react 6.1.2, TypeScript 6.0.3 strict (same flags as the SDK), viem 2.57.13 (deduplicated with the SDK), @playwright/test 1.64.1, @types/node 24.19.2. Versions chosen as the highest semver at least 14 days old. No wagmi/TanStack/Tailwind/state library (minimal surface; viem + React state suffice for one local chain).
- **Architecture:** `src/config/runtime.ts` (strict runtime config: version 1, chain 31337 only, loopback http RPC only, addresses via `defineDeployment`, pools via `createPoolKey`; `checkDeployment` = RPC chain id, head ≥ deployment block, deployment block HASH match, `verifyDeployment`, `verifyQuoter`, token code → WRONG_CHAIN / STALE_DEPLOYMENT / UNREACHABLE / INVALID, re-checked every 15 s); `src/wallet` (EIP-1193 injected provider, accountsChanged/chainChanged, chain read from wallet AND RPC, switch only on user click, rejection 4001 classified); `src/app/txMachine.ts` (IDLE, VALIDATING, NEEDS_APPROVAL, SIMULATING, AWAITING_WALLET, SUBMITTED, CONFIRMING, CONFIRMED, FAILED, REJECTED, UNKNOWN; explicit transition table, invalid transitions throw; a hash is SUBMITTED, never success; UNKNOWN never auto-resends; busy states block a second start); `src/app/executor.ts` (re-validates account = plan.from, plan/wallet/RPC chain, then per plan: simulate → wallet prompt → receipt with timeout; mined revert = FAILED MINED_REVERTED, timeout = UNKNOWN, decoded simulation reverts reuse SDK codes); `src/app/swap.ts` / `positions.ts` (input parsing, quote via official V4Quoter, stale quote = > 3 blocks or > 60 s, WP-1 builders, exact Permit2 approvals, LP plans re-read on-chain context before every build). Components only render and call these functions: no swap/quote/liquidity math in components.
- **Features:** wallet connect/disconnect (local forget), wrong-chain banner + explicit switch; swap (pool, flip, exact-in/out, amount, slippage default 0.5% max 10%, quote with min received / max spent, recipient = connected account, quote block, stale and insufficient-balance blocks, single submission); LP dashboard (ERC-721 event index from the deployment block with coverage statement, ownerOf confirmation, range badge with plain-language text — out of range is not a loss, liquidity, ticks, price, principal and uncollected fees at a stated block, approved address, non-INFO flags) and actions mint (±1/5/20% presets, budgets → `liquidityForAmounts` floor, 0.5% slippage), increase, decrease %, collect, burn; risk panel with the 11 WP-2 flags (condition, source, block, confidence, action; no score; disclaimer); activity table = this browser session only (no persistence, no sensitive data stored).
- **Local demo:** `apps/web/scripts/devstack.ts` (fresh Anvil, official stack + V4Quoter via existing Foundry scripts, 2 pools WETH/mUSDC-A and WETH/mUSDC-B in both currency orders, seed liquidity minted THROUGH the SDK by node-unlocked Bob, writes `public/deployment.local.json` with deployment block + hash and public addresses only; gitignored). No private key or mnemonic in the app, bundle, scripts or tests: the browser E2E injects an E2E-only EIP-1193 provider that forwards to Anvil node-unlocked accounts. Bundle scan: none of Anvil's 10 default dev keys present; 64-hex constants in the bundle are library constants (noble-curves secp256k1 `beta`, ERC-6492 magic, viem bytecode prefixes).
- **Tests:** web unit 10/10 (tx machine incl. invalid transitions and UNKNOWN no-resend; wallet error classification; runtime config rejection of non-31337, non-loopback, bad hash, unknown token, unsafe symbol; deployment identity WRONG_CHAIN / STALE (head < block, hash mismatch) / UNREACHABLE; amount/slippage parsing; quote staleness; aligned presets and "not a loss" wording; executor with fakes: CONFIRMED path order, NO_WALLET, ACCOUNT_CHANGED, WRONG_CHAIN and decoded SLIPPAGE simulation revert never reach the wallet, rejection, RPC error, mined revert, timeout → UNKNOWN). SDK 48/48 unit (+1 `liquidityForAmounts` round trip) + 2/2 Anvil. Playwright (Chromium, production build via `vite preview`, fresh devstack), 7 passed: **Gate A** trader swaps 1 WETH → mUSDC-A through the UI (ERC-20 approve, Permit2 approve, swap; on-chain delta = displayed quote); **WP3-B** Alice mints MEDIUM via the UI (ownerOf, getPositionLiquidity, In range), a trader swap in a second page generates fees, collect pays WETH fees with L unchanged, decrease 50% leaves exactly L − floor(L/2), FEE_ESTIMATE_ONLY shown with source, activity rows = sent txs all CONFIRMED, burn → ownerOf reverts and card removed, accountsChanged → Bob's 2 seeded NFTs; **WP3-C** wrong wallet chain (banner, submit disabled, wallet chain untouched until explicit switch), rejection (REJECTED, no block mined, no activity row, explicit retry confirmed), invalid amount/slippage inputs, insufficient balance with a valid quote, config/chain mismatch (STALE_DEPLOYMENT, swap + mint blocked). Mined receipts (clean-checkout run, blocks 35–47): 13 UI transactions, all status success (Gate A 3 = ERC-20 approve + Permit2 approve + swap; WP3-B Alice mint/collect/decrease/burn 4 + trader fee-generating swap 3; WP3-C retry swap after rejection 3); gas: swap 137520, mint 321741, collect 121367, decrease 141999, burn 135335.
- **Defects found and fixed during WP-3:** test race — a CONFIRMED left from the previous operation satisfied the wait before the next transaction started (fixed with `data-hash` and waiting for the NEW hash); a hooks-order violation in SwapView (early return before hooks); `-0 % 60` vs 0 in a unit assertion (test only).
- **CI memory hardening (prepared and tested locally only; not pushed):** `script/ci/staged_build.sh` = Permit2 (0.8.17) → each in-repo viaIR entry file (24, derived from foundry.toml `compilation_restrictions`; stops if those roots change) sequentially with `--threads 1` → full build; `set -euo pipefail`. Negative proof in a scratch copy: a compile error in a viaIR entry fails its stage (exit 1), an error in a legacy-only file fails the final full build (exit 1), both with a warm cache; restored copy PASS. No artifact/cache is restored from outside (CI: fresh checkout, `cache: false`); Foundry's content-hash cache recompiles changed sources. Note: a scratch copy with a SYMLINKED lib compiles with absolute source names and yields different viaIR bytecode (e.g. Permit2) — equivalence must be checked on a real checkout (below). verify.sh now runs the staged build, apps/web hygiene (no 32-byte hex, no local signer APIs) and the web typecheck/unit/build/Playwright step; bootstrap.sh adds `npm ci` for apps/web and `playwright install chromium` (`--with-deps` only when CI=true); ci.yml timeout 45 → 60 min and step names.
- **Clean checkout (56a4852a1e72ba9803b5c4819e6fd231d555f91c):** ~/liqsentry-clean-checks/wp3-56a4852 (fresh `git clone --no-local`, separate HOME → fresh npm cache and Playwright download, detached exact commit, logs/PID/exit code on disk, watchdog MemAvailable < 900 MB on this process group only). 18:08:40 → 18:17:57, exit 0: bootstrap PASS (85 s); UNMODIFIED verify.sh PASS (472 s, peak RSS 1419 MB, minimum MemAvailable 2418 MB): hygiene PASS, fmt, STAGED_BUILD PASS (24 stages + full), 208/0/0 default + 208/0/0 fuzz-1024, P2-03 PASS, P3-02 PASS, SDK typecheck + 48/48 + 2/2 Anvil (WP1_ANVIL, WP2_ANVIL PASS), web typecheck + 10/10 unit + build + 7 passed Playwright, VERIFY: PASS; tree clean. Runtime bytecode vs the development build: 135 of 137 artifacts identical, including PoolManager, PositionManager, PositionDescriptor, UniversalRouter, StateView, V4Quoter, Permit2, WETH, MockUSDC; the 2 differences are `SafeCast.sol/SafeCast.json` (artifact-name collision between v3-core and v4-core SafeCast; last writer wins) and the test contract `V4LiquiditySwapTest` (same sources and settings; most likely viaIR output depending on the compilation-job composition — not proven, a monolithic build was not repeated because of the memory risk).
- **Gates:** A (UI swap on local Anvil) PASS_CANDIDATE; B (LP dashboard + mint/collect/decrease/burn through the UI) PASS_CANDIDATE; C (safety paths, CI hardening prepared, regression, spec, commits) PASS_CANDIDATE. Increase via the UI is implemented but NOT covered by a browser E2E (SDK Anvil covers the builder).
- **Open risks / not done:** hosted CI not run for WP-1..WP-3 at the time (staged build and Playwright `--with-deps` then unproven on GitHub runners; v2.48: `verify.sh` includes WP-1..WP-3, so every `ci.yml` run covers them; per-run figures are in the Actions tab); only an E2E test wallet was exercised — no real browser-extension wallet (MetaMask etc.) tested; event index in memory per page load (no persistence); activity is session-only; no transaction replacement/speed-up detection (a replaced tx ends in UNKNOWN after timeout); single-hop, two local pools, no native ETH, no hooks; no accessibility audit; no mobile device test (responsive CSS only); approval/security policy remains PROPOSED (Owner decision); no independent review. Not production-ready; not audited; no public deployment.

### 11.29 P4 TradeGuard (G4–G9) — LOCAL ONLY (Claude; not independently reviewed) (bản ghi lịch sử, trước F-02, p4-13)

- **Branch/commits:** `feat/p4-tradeguard` (từ fbf7980; WP-4 draft vẫn ở `stash@{0}`, không drop). 68160ad (G2 spec), 4320c51 (P4-00), de0be78 p4-01 math, 7f7f32d p4-02 oracle, 888c197 p4-03 hook, ede59fc p4-04 lifecycle/invariant/Anvil, c430975 p4-05 adversarial, cf0d300 p4-06 verify.sh wiring, và commit spec này. Không push/PR/merge.
- **Tham số dùng (OWN-D16-02, PROPOSED):** M = 200 bps, maxAge = 3600 s, tiers 10/30/60 bps (bậc 60 không đạt được khi M = 200, AUD-08), oracle LOCAL `MockPriceOracleAdapter` (18 decimals trong fixture), WETH(18)/MockUSDC(6) cả hai thứ tự, spacing 60, fee key 0x800000.
- **Test Foundry:** 288 test (208 cũ + 80 mới: math 20, oracle 20, hook 16, lifecycle 6, invariant 10, adversarial 8), 0 fail, 0 skip, ở cả lần mặc định và `--fuzz-runs 1024`. Số đếm là số hàm test, không cộng lặp lần fuzz.
- **Mutation thủ công (log ngoài repo):** math 5/5, oracle 6/6, hook 7/7, invariant 4/4 đột biến bị bắt.
- **HookMiner:** số vòng đào tại commit cuối — Foundry fixture (deployer = test contract) WETH=c0 5842, WETH=c1 8021; Anvil (deployer = CREATE2 proxy 0x4e59…956C) 1788. Con số đổi khi bytecode đổi.
- **Anvil (`script/local/p4_run.sh`, clean run):** fresh node chain 31337, 21 setup receipts + 17 verifier transactions (15 status 1, 2 MINED_REVERTED: WorseningSwapBlocked ở block 29 và StaleOraclePrice ở block 36, mỗi cái chỉ trả gas, state không đổi, không log); fee thực thi đọc từ receipt: 1000 pips (pool = oracle) và 6000 pips (improving khi pool cao hơn oracle 301 bps); decrease/collect/burn thành công khi oracle stale; hook 0x6f39…4080, low bits 0x0080, stored LP fee 0.
- **Clean checkout cf0d300:** `~/liqsentry-clean-checks/p4/g9-cf0d300` (clone `--no-local`, HOME riêng, watchdog RAM). 13:17:44 → 13:41:39, exit 0: bootstrap PASS (101 s); verify.sh KHÔNG sửa PASS (1334 s, peak RSS 1382 MB, MemAvailable thấp nhất 3524 MB): hygiene, fmt, STAGED_BUILD PASS (42 stage viaIR + full), TRADEGUARD_VECTORS MATCH, 288/0/0 mặc định + 288/0/0 fuzz-1024, P2-03 PASS, P3-02 PASS, P4 PASS, SDK 48/48 + WP1/WP2 Anvil PASS, web 10/10 + 7 Playwright passed, VERIFY: PASS; tree sạch.
- **G10 (SDK, tối thiểu):** `packages/sdk/src/pool.ts` — `validatePoolKey(key, { allowedHooks })` chấp nhận hooked key **chỉ khi** hook nằm trong allowlist do caller truyền (vd. manifest đã verify), `fee = 0x800000` và bit thấp của địa chỉ hook đúng `0x0080`; không truyền allowlist ⇒ hành vi cũ (từ chối hook, từ chối dynamic fee không hook). Thêm `createHookedPoolKey`, `poolId(key, opts)`, hằng `ALL_HOOK_MASK`, `TRADEGUARD_HOOK_FLAGS`. SDK unit 49/49 (+1), SDK Anvil WP1/WP2 PASS, typecheck SDK/web exit 0, web unit 10/10. **Chưa làm (liệt kê theo yêu cầu):** (1) `swap.ts`, `quoter.ts`, `liquidity.ts`, `read.ts` vẫn gọi `validatePoolKey(key)` không allowlist ⇒ quote/swap/LP/read trên hooked pool vẫn bị từ chối; cần luồng allowlist từ runtime config. (2) Quoter: V4Quoter gọi `beforeSwap`, nên quote revert khi guard chặn/oracle stale — cần decode `WrappedError` + lỗi TradeGuard trong `errors.ts/classifyRevert`. (3) Read model: `slot0.lpFee = 0` với pool dynamic — phí hiển thị phải lấy từ simulation/quote hoặc event `Swap`, không từ slot0. (4) Risk flags: thêm cờ oracle stale/độ lệch/hướng bị chặn (đọc adapter). (5) Deployment manifest/config web: địa chỉ hook + oracle, kiểm bit/code hook. (6) UI Guard Panel (độ lệch, bậc phí, chiều bị chặn, oracle stale) và câu chữ đúng giới hạn TH-049. (7) Devstack + Playwright E2E cho hooked swap và LP exit khi oracle stale.
- **Hạn chế / chưa làm:** phương án A không giới hạn giá sau swap (đo được, §7.5.2); TH-024 chỉ một fixture, chưa mô hình kẻ tấn công là LP; domain cap TH-025 chưa đo reachability; Anvil chỉ thứ tự WETH=currency0; không gas benchmark; không event `GuardEvaluated` (ARC-D06 OPEN); SDK/quoter/UI chưa hỗ trợ hooked pool (xem G10); hosted CI chưa chạy; chưa review độc lập.

### 11.30 P4 TradeGuard — PASS (Owner, 18/11/2026; Anvil local) và điều kiện trước P7

- **Quyết định (Owner, qua chat 18/11/2026; OWN-D18-02):** P4 = **PASS trên Anvil local** (chain 31337, Foundry EVM). Không có deploy Sepolia/mainnet, không push. Branch `feat/p4-tradeguard`; commit P4 `4320c51`..`275d83d` (sau review: p4-08 `86ec5c3`, p4-09 `100113b`, p4-10 `1d0f816`, p4-11 `08ed23e`, p4-12 `296e620`, p4-13 `b0bc8d3`, p4-14 `87a72fa`, p4-15 `275d83d`); tài liệu docs-00..docs-04.
- **Điều kiện còn mở, phải xong TRƯỚC P7 (Sepolia):**
  - (a) *(P7-F5a, Owner 16/12/2026: GIỮ MỞ. Đây là quy tắc thường trực của dự án và là lý do repo không được dùng chữ 'audited'. Owner 17/12/2026 (P7-FIX G6): (a) chỉ được đóng khi có một bản review độc lập do một họ model khác, hoặc một đơn vị audit chuyên nghiệp, thực hiện; và báo cáo đó được ghi vào repo kèm ngày và phạm vi. Self-review của chính Claude Code không đóng được điều kiện này.)* Review độc lập **khác họ model** (Codex) cho p4-08..p4-15. Hiện chỉ có review lần 1 và lần 2 do Claude thực hiện, **cùng họ model** với tác giả (`~/liqsentry-clean-checks/review-p4-20261117-0438.md`, `~/liqsentry-clean-checks/review2-20261117-2307.md`).
  - (b) RUNBOOK phục hồi PoolKey kẹt ở giá xấu sau front-run `initialize` (R2-L3, OWN-D18-01, §8.2.2). *v2.47: đường phục hồi đã PoC (pp7-06 `f6df763`); Owner chọn phương án (ii) dạng vận hành (Owner 02/12/2026, v2.47, §11.35); giới hạn đã chấp nhận. Bước vận hành cụ thể cho Sepolia vẫn viết ở checklist deploy P7.*
  - (c) TH-024 (sandwich cùng hướng) vẫn **OPEN**; giữ M = 200 bps mặc định; đo chi phí chặn nhầm khi M nhỏ hơn ở P7 với oracle thật.
  - (d) Tìm salt hook **sau khi đóng băng source**: bytecode đổi khi sửa cả comment/NatSpec, nên địa chỉ hook (bit 0x0080) phải đào lại trên bytecode cuối. *v2.38 (Owner 18/11/2026): KHÔNG gắn vào ADR nào; là một mục trong checklist deploy P7 (bước vận hành, làm sau khi đóng băng source).* *P7-F5a, Owner 16/12/2026: **ĐÃ ĐÓNG** cho Sepolia. Source đóng băng ở commit `216b3ff` (p7-23, 03/12/2026 07:38 +07:00; digest ở `docs/deploy/freeze-manifest.md`); salt hook đào trong lúc deploy cùng ngày (21 923 vòng lặp, địa chỉ & 0x3FFF = 0x0080, `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`); kiểm H3 thấy mã hook và adapter trên chuỗi khớp digest đóng băng, Etherscan "Pass - Verified" cả bốn hợp đồng (`docs/evidence/p7/sepolia-checks-2026-12-03.txt`). Địa chỉ CREATE2 phụ thuộc initcode, nên hook nằm ở địa chỉ đã đào với mã khớp digest đóng băng nghĩa là salt được đào trên bytecode đóng băng.*
  - (e) **Review độc lập cho thay đổi allowlist SDK** (sdk-01, P5 Phase 2, Owner 19/11/2026; §11.32). Thêm theo quyết định Owner 19/11/2026 (v2.42). *(P7-F5a, Owner 16/12/2026: GIỮ MỞ, cùng lý do với (a): quy tắc thường trực của dự án, lý do repo không được dùng chữ 'audited'. Owner 17/12/2026 (P7-FIX G7): (e) chỉ được đóng khi có một bản review độc lập thay đổi allowlist SDK sdk-01 (`6797d10`: tham số `allowedHookedPools`, helper `hookedPoolOptions`, test `packages/sdk/test/hooked-allowlist.test.ts`; §11.32) do một họ model khác, hoặc một đơn vị audit chuyên nghiệp, thực hiện; và báo cáo đó được ghi vào repo kèm ngày và phạm vi, phạm vi phải gồm thay đổi sdk-01. Self-review của chính Claude Code không đóng được điều kiện này.)*
- **ADR:** ADR-0002 (§8.2, gồm §8.2.2) và ADR-0003 (Option B, §8.3) chuyển PROPOSED → **ACCEPTED** (Owner 18/11/2026), đúng nội dung docs-01/docs-02/docs-03 — **chỉ phạm vi P4/Anvil** (Anvil local, MockOracle, TradeGuard beforeSwap, saturate, init+mint nguyên tử, fee Option B). **Phần P7 vẫn PROPOSED** (thu hẹp theo Owner 18/11/2026, v2.37): ADR-0002 — nguồn oracle Chainlink trên Sepolia (source/decimals/orientation/provenance), giá trị `maxAge`/`maxDeviationBps` thật cho testnet, M tối ưu khi có oracle thật (đo chặn nhầm); ADR-0003 — hiệu chỉnh fee/tier cho môi trường thật (kinh tế TH-024 với oracle thật).
- **Quyết định Owner 18/11/2026 cho câu hỏi của Prompt G (docs-09, v2.38; qua chat):**
  1. Guard chỉ `beforeSwap` và R2-L1/R2-L2 (TH-049): giữ là **giới hạn ĐÃ CHẤP NHẬN**; **phải xác nhận lại ở cổng P7 trước mọi tuyên bố công khai**. `afterSwap` vẫn chỉ là ứng viên (DEC-02, ADR-0002 B), chưa quyết.
  2. Init+mint nguyên tử ngoài script Anvil và RUNBOOK R2-L3 (phương án (i)/(ii)/(iii), OWN-D18-01): đúng là phần P7 còn **PROPOSED** (giữ như docs-08 đã ghi ở dòng Status ADR-0002).
  3. Tier 60 bps dự phòng khi M > 200: thuộc “hiệu chỉnh fee cho môi trường thật” của P7 (phần ADR-0003 còn PROPOSED); code giữ nguyên.
  4. Đào salt hook (điều kiện (d)): **không** gắn vào ADR nào; là một mục trong **checklist deploy P7** (bước vận hành, làm sau khi đóng băng source).
- **R2-I1:** giữ nguyên code; nhánh S < MIN_SQRT_PRICE không tới được qua hook; hành vi khi gọi trực tiếp thư viện với S < MIN không được bảo đảm; không thêm test ghim (§8.2.2).
- **Mutation đầy đủ (repo chính, runner `~/liqsentry-clean-checks/p4-e/mutate-e.sh`, một mutant mỗi lần, cây sạch trước/sau, watchdog RAM 3 GB; `forge test --threads 1 --match-path 'test/tradeguard/*'`, đối chứng 125/125 PASS; báo cáo `~/liqsentry-clean-checks/p4-e/gate1-mutation-report.md`):**

  | ID | Đột biến | Test đỏ / 125 | Kết luận |
  |---|---|---|---|
  | R1 | `DeviationMath.sol:100` tier tính theo giá pool (`deviationBps(o18, p18)`) | 9 | killed |
  | R2 | `DeviationMath.sol:38` ngưỡng M theo giá pool (`maxBps * p18`) — chạy trên `0d251a5` | 10 | killed |
  | R3 | `PriceMath.sol:74` `p18 >= P_MAX` | 1 | killed |
  | R4 | `LiqSentryHook.sol:168` bỏ `OVERRIDE_FEE_FLAG` | 31 | killed |
  | R5 | `PriceMath.sol:65` nhánh S < MIN luôn `Below` | 0 | tương đương mức hệ thống |
  | R6 | `LiqSentryHook.sol:108` đảo hướng `outsideBounds` | 2 | killed |
  | B3 | `FeePolicy.sol:37` biên tier `<= 200` → `< 200` | 8 | killed |

  R5 tương đương vì `canonicalPrice18Saturating` chỉ được gọi từ hook (S đọc từ slot0, luôn ≥ MIN theo v4-core, xem R2-I1) và từ `canonicalPrice18` (revert `PriceDomainUnsupported` cho mọi kết quả khác Inside, nên Below hay Above cho cùng revert).
- **Nguyên tắc UI (OWN-D18-02):** chế độ hiển thị (Dễ hiểu/Chuyên sâu) không được đổi calldata, kiểm tra an toàn hay làm nhẹ cảnh báo; đã ghi vào §3.M (v2.39, docs-10).
- **Giới hạn:** mọi bằng chứng là Foundry EVM/Anvil local do Claude tạo; hosted CI cho P4 NOT_RUN lúc ghi (v2.48: `script/ci/verify.sh` gồm vector P4-01, test Foundry P4 và `script/local/p4_run.sh` với `P4_VERIFY: PASS`, nên mọi lần chạy `ci.yml` — push lên `main`, pull request — đều phủ P4); giới hạn đã công bố R2-L1/R2-L2 (TH-049) và TH-024 vẫn áp dụng.

### 11.31 P5 UX Phần 1+2 — Owner PASS (18/11/2026; chỉ lớp hiển thị, Anvil local) và 7 việc tồn đọng

- **Quyết định (Owner, qua chat 18/11/2026):** PASS “P5 UX Phần 1+2”. **Phạm vi:** lớp hiển thị hai chế độ (Dễ hiểu/Chuyên sâu) + VI/EN cho Swap, Liquidity, Risk & Activity trên Anvil local (chain 31337), branch `feat/p5-ux-modes` (HEAD lúc ghi: `dc5e80a`). Chế độ hiển thị không đổi calldata, kiểm tra an toàn hay cảnh báo (§3.M, FE-AC-16).
- **KHÔNG nằm trong PASS này:** ví thật (MetaMask); axe/screen reader (NFR-04); review độc lập (khác họ model); dữ liệu TradeGuard thật trong UI (pool devstack chưa gắn hook). P5 tổng thể chưa PASS.
- **7 việc tồn đọng:**
  1. Nhập tick range tùy ý (hiện chỉ preset ±1/5/20%).
  2. Xem trước calldata cho increase/decrease/collect/burn (hiện chỉ có cho mint).
  3. Slippage LP cấu hình được.
  4. Việt hóa mô tả risk flag do SDK trả về.
  5. Rút ngắn trang Liquidity ở 360 px chế độ Dễ hiểu (khoảng 4.900 px).
  6. Tooltip `Term` nằm trọn trong khung nhìn 360 px; nhãn có `Term` trong bảng nhãn–giá trị căn trái như nhãn khác.
  7. Mỗi thẻ tín hiệu ở Risk & Activity nêu rõ thuộc vị thế nào, hoặc gộp nếu trùng.
- *Đối chiếu P7-F5a, Owner 16/12/2026:* 1 ĐÃ ĐÓNG (`apps/web/test/custom-range-source.test.ts`); 2 ĐÃ ĐÓNG (`apps/web/e2e/ux-lp-preview.spec.ts`, "previews of increase/decrease/collect/burn equal the calldata"); 3 ĐÃ ĐÓNG (`apps/web/e2e/ux-lp-slippage.spec.ts`); 4 ĐÃ ĐÓNG (`apps/web/src/features/risk/riskVi.ts`, `apps/web/test/risk-vi.test.ts`); 6 ĐÃ ĐÓNG (`apps/web/e2e/ux-responsive.spec.ts`, tooltip trong khung nhìn, nhãn `Term` căn trái); 7 ĐÃ ĐÓNG (`apps/web/test/ux-lp-risk.test.ts`, "F2: signals name their position"). 5 đóng theo chấp nhận của Owner ở §11.33, **kèm chỗ thiếu**: trang đã rút từ khoảng 4.900 px xuống 2.810 px với 1 vị thế, nhưng mục tiêu < 3.000 px không đạt khi có từ 2 vị thế (3.892 px ở §11.33; khoảng 3.900 px trong số đo P7-D ngoài repo).
- **Giới hạn:** bằng chứng là test/Playwright/Anvil local do Claude tạo; không review độc lập; hosted CI cho P5 NOT_RUN lúc ghi (v2.48: `script/ci/verify.sh` gồm bước SDK (WP-1/WP-2) và bước web WP-3 — typecheck, unit test, Playwright E2E trên Anvil — nên mọi lần chạy `ci.yml` — push lên `main`, pull request — đều phủ P5).

### 11.32 P5 Phase 2 — Owner chọn phương án A: SDK nhận allowlist pool có hook (tùy chọn) (19/11/2026)

- **Bối cảnh:** Gate 0 của P5 Phase 2 (TradeGuard trong UI) dừng vì mọi hàm SDK mà UI cần đều gọi `validatePoolKey(key)` không có allowlist, nên PoolKey có hook luôn bị từ chối `UNSUPPORTED_OPERATION` (`packages/sdk/src/read.ts`, `quoter.ts`, `swap.ts`, `liquidity.ts`). Ba phương án: A sửa nhỏ SDK; B app tự dựng calldata song song; C chỉ làm phần đọc.
- **Quyết định (Owner, qua chat 19/11/2026):** chọn **A**, KHÔNG chọn B, C. Đây là ngoại lệ duy nhất cho quy tắc “Phase 2 chỉ sửa `apps/web/**`”: được sửa `packages/sdk/src/**` và test SDK, chỉ cho thay đổi dưới đây.
- **Thay đổi SDK (sdk-01, cộng thêm, tương thích ngược):** thêm tham số TÙY CHỌN `allowedHookedPools?: readonly PoolKey[]` cho `readPoolState`, `readPosition`, `quoteExactInputSingle`/`quoteExactOutputSingle`, `buildExact*Single`/`prepareExact*Swap`, `buildMintPosition`, `buildIncreaseLiquidity`/`buildDecreaseLiquidity`/`buildCollectFees`/`buildBurnPosition`. Giá trị được chuyển nguyên vào `validatePoolKey` qua helper `hookedPoolOptions` (`pool.ts`), dùng lại đúng cơ chế allowlist có sẵn: chỉ đọc own-property (bỏ qua giá trị kế thừa từ prototype), mỗi phần tử phải đúng dạng TradeGuard, khóa khớp đủ 5 trường PoolKey. **Không** đổi ngữ nghĩa `validatePoolKey`, mã lỗi hay thông báo lỗi; không truyền allowlist thì pool có hook vẫn bị từ chối `UNSUPPORTED_OPERATION` như trước. Không thêm error của hook/oracle vào SDK (giải mã lỗi hook nằm ở `apps/web`). Không thêm dependency.
- **Test:** `packages/sdk/test/hooked-allowlist.test.ts` — với mỗi hàm trong 13 hàm: (a) không allowlist → từ chối; (b) đúng khóa → nhận; (c) bảng khóa lệch MỘT trong 5 trường → từ chối; (d) allowlist rỗng/undefined/kế thừa/sai dạng → từ chối; (e) pool không hook không đổi. Kết quả local: SDK 78 unit + 2 Anvil PASS (trước đó 52 unit).
- **Điều kiện trước P7:** thêm (e) “review độc lập cho thay đổi allowlist SDK” vào §11.30.
- **Giới hạn:** bằng chứng là test local do Claude tạo; chưa review độc lập; hosted CI NOT_RUN lúc ghi (v2.48: `script/ci/verify.sh` gồm bước SDK (WP-1/WP-2) và bước web WP-3 — typecheck, unit test, Playwright E2E trên Anvil — nên mọi lần chạy `ci.yml` — push lên `main`, pull request — đều phủ P5).

### 11.33 P5 Phase 2 PASS (Owner) và Phase 3a/3b — P5 = PASS_CANDIDATE (19/11/2026)

- **Owner PASS P5 Phase 2 (TradeGuard trong UI), 19/11/2026.** Phạm vi: hiển thị + mô phỏng trên Anvil local; chưa gồm review độc lập thay đổi allowlist SDK (§11.32), ví thật, axe.
- **Phase 3a/3b (Claude, Anvil local, commit cục bộ p5lp-01..12):** tick range tùy chỉnh; xem trước calldata cho increase/decrease/collect/burn; hash chuẩn hóa (hash vàng lưu dạng dấu vân tay 16 byte vì hygiene coi chuỗi 64-hex là khóa tiềm năng — quyết định Owner 19/11/2026); slippage LP cấu hình được (mặc định 0,5%; 0,05–5%; > 1% cảnh báo; > 5% từ chối); Việt hóa risk flag theo mã; gập giải thích phụ ở trang Liquidity; bảng Guard dễ hiểu; giữ input từng hàng vị thế sau khi giao dịch bị từ chối; kiểm tra tràn ngang khi preview L2 mở.
- **Trạng thái: P5 = PASS_CANDIDATE** (chỉ Owner cấp PASS). *(v2.44: Owner đã cấp PASS P5 ngày 19/11/2026 — §11.34; các dòng dưới đây là bản ghi lịch sử của PASS_CANDIDATE.)* Bằng chứng: typecheck, unit 75/75, `npm run e2e` 48/48, `script/ci/verify.sh` PASS (log `~/liqsentry-clean-checks/p5master/p3-verify2.log`); `git diff fbc3bd4..HEAD --stat -- packages/sdk src test script` rỗng.
- **Chiều cao trang Liquidity ở 360 px, Dễ hiểu (VI):** 2.810 px với 1 vị thế và 3.892 px với 2 vị thế (khoảng +1.080 px mỗi vị thế); mục tiêu < 3.000 px chỉ đạt với 1 vị thế. Owner chấp nhận cho PASS_CANDIDATE. Việc tùy chọn sau này: gập các vị thế thứ hai trở đi.
- **Việc còn lại cho Owner trước khi PASS P5:** thử MetaMask thật; axe/trình đọc màn hình (NFR-04); review độc lập trong phiên mới (gồm thay đổi allowlist SDK sdk-01 và điều kiện (e) §11.30).
- **Ghi chú cho P7:** hai file SDK vượt 300 dòng — `packages/sdk/src/liquidity.ts` (393) và `packages/sdk/src/indexer.ts` (317); chưa tách, không sửa trong P5. *(P7-F5c, Owner 16/12/2026: **CHẤP NHẬN**, không tách; đếm lại 16/12/2026: `liquidity.ts` 398 dòng, `indexer.ts` 317 dòng; lý do ở `THREAT-MODEL.md` mục 6, dòng "Spec §11.33 (file length)".)*
- **Giới hạn:** bằng chứng là test local do Claude tạo; self-review không phải review độc lập; hosted CI NOT_RUN lúc ghi (v2.48: `script/ci/verify.sh` gồm bước SDK (WP-1/WP-2) và bước web WP-3 — typecheck, unit test, Playwright E2E trên Anvil — nên mọi lần chạy `ci.yml` — push lên `main`, pull request — đều phủ P5).

### 11.34 P5 — Owner PASS (19/11/2026; giao diện UX trên Anvil local), backlog và việc trước P7

- **Quyết định (Owner Lê Tiến Mạnh, lệnh trực tiếp 19/11/2026):** **P5 = PASS.** Phạm vi: giao diện UX trên Anvil local (chain 31337) gồm Swap, Thanh khoản, Rủi ro & Hoạt động, hai chế độ Dễ hiểu / Chuyên sâu, VI/EN và TradeGuard UI. Branch `feat/p5-ux-modes`, HEAD lúc ghi: `655d29e` (docs-15). Trạng thái chuyển từ PASS_CANDIDATE (§11.33) sang PASS. Chế độ hiển thị không đổi calldata, kiểm tra an toàn hay cảnh báo (§3.M, FE-AC-16).
- **Căn cứ Owner nêu:** test tự động (unit 113/113, e2e 55/55, `script/ci/verify.sh` PASS); test ví thật MetaMask trên Anvil 4/4 (swap pool thường, swap pool TradeGuard, mint, rút 50% + nhận phí); lỗi hạn chót (`DeadlinePassed`) đã kiểm chứng trên ví thật sau p5fix-04 (chuỗi đứng yên khoảng 34 phút, mint thành công, không cần `anvil_mine`); Lighthouse Accessibility 6/6 trang (Snapshot, 360 px, chưa kết nối ví). Log ngoài repo: `~/liqsentry-clean-checks/p5fix/`, `~/liqsentry-clean-checks/docs-15/`.
- **Commit liên quan sau PASS_CANDIDATE (§11.33):** p5fix-03 `9bf79fc` (dịch lỗi ví VI/EN), p5fix-04 `449217b` (deadline và hạn Permit2 neo vào max(thời gian block, đồng hồ máy)), p5fix-05 `9499b6a` (test mọi plan được mô phỏng trước khi gửi ví), p5fix-06 `ffb84c4` (DeadlinePassed và “budget too small” bằng câu dễ hiểu), p5fix-07 `21250b9` (báo giá cũ sau 60 s), docs-15 `655d29e` (quy tắc vận hành README). Không có commit nào trong khoảng này sửa `packages/sdk`, hợp đồng, PoolKey hay TradeGuard.
- **KHÔNG nằm trong PASS này:** push/PR/merge (chưa được phép; PR #2 của P3 phải được xử lý trước mọi lần push); Sepolia/mainnet; review độc lập khác họ model (gồm thay đổi allowlist SDK sdk-01 `6797d10`, điều kiện (e) §11.30); Lighthouse cho trạng thái đã kết nối ví và hạng mục Best practices; hosted CI cho P5 (NOT_RUN).
- **Backlog ghi nhận (không chặn PASS):**
  1. `favicon.ico` trả 404 (Console báo lỗi nhỏ). *(P7-F5a, Owner 16/12/2026: ĐÃ ĐÓNG ở p7-04 `5e2f817`: `apps/web/index.html` trỏ `/favicon.svg`, và `apps/web/e2e/console-clean.spec.ts` kiểm icon trả 200 `image/svg+xml`, năm trang mở không lỗi hay cảnh báo Console, không request lỗi. Trên host 16/12/2026: `/favicon.svg` 200 `image/svg+xml`; `/favicon.ico` 200 (trang SPA), không còn 404.)*
  2. Lighthouse chưa quét trạng thái đã kết nối ví (thẻ vị thế, form mint, khối báo giá) và chưa chấm Best practices. *(P7-F5a, Owner 16/12/2026: CHẤP NHẬN, lý do ở `THREAT-MODEL.md` mục 6.)*
  3. Hạn “báo giá cũ” (60 s) tính theo đồng hồ trình duyệt, không theo thời gian block; đây là thiết kế đã chọn (p5fix-07), không phải lỗi. *(P7-F5a, Owner 16/12/2026: CHẤP NHẬN, lý do ở `THREAT-MODEL.md` mục 6.)*
  4. *(P7-FIX G4, 17/12/2026; từ phiên audit P7 16/12/2026, self-review của Claude Code; sáu finding Info dưới đây chỉ ghi nhận, chưa sửa, không đổi code.)* AUD-10: heuristic `_dispatcherSelectors` (`test/tradeguard/ChainlinkOracleAdapter.t.sol:777-780`) chỉ nhận `EQ`/`GT`/`LT`, bỏ sót mẫu `PUSH4 … SUB … JUMPI`, nên `test_selectorSet_isExactlyTheReadOnlySurface` đỏ khi tắt optimizer dù ABI giống hệt (THREAT-MODEL TM-NEW-10).
  5. AUD-15: mutant F5, F7 (biên ≥ 2^255) và F6 (fake trả cùng liquidity) sống sót trước `packages/sdk/test/fee-growth-wrap.test.ts`; chưa thêm test.
  6. AUD-16: `script/local/p203_run.sh` và `script/local/p302_run.sh` in `P203_VERIFY: FAIL — STOP: chainId 1337 != 31337` cho kiểm tra âm cố ý rồi mới in `PASS`; ai grep `FAIL` sẽ hiểu nhầm; chưa đổi chữ.
  7. AUD-11: gốc API (`https://liqsentry-api.onrender.com/`) trả 404 JSON "no such route"; các route nằm dưới `/v1/`; người lạ mở link gốc thấy lỗi.
  8. AUD-14: route lạ trên site (`https://liqsentry.pages.dev/<route-lạ>`) hiện trang Swap, không báo 404.
  9. AUD-12: worker indexer từng STALE khoảng 3,9 ngày; lúc audit đang CATCHING_UP (lag 18.007 block); "lag 0" trong README chỉ là ảnh chụp một thời điểm (liên quan THREAT-MODEL §9: hosting không ngủ hoặc chính sách dữ liệu cũ, và giám sát/cảnh báo).
  10. *(P7-FINAL, 17/12/2026; chưa sửa, không đổi code.)* CI-01: `.github/workflows/indexer.yml` kéo image postgres ẩn danh từ Docker Hub, không ghim registry, không retry. Ngày 17/12/2026 PR #34 trượt vì "toomanyrequests: too many failed login attempts for username or IP address"; harness pg chết TRƯỚC khi chạy test nên không phải lỗi logic; chạy lại job thì xanh (2m49s). Hướng xử lý để sau: ghim mirror registry, thêm retry, hoặc đăng nhập Docker Hub bằng token.
  11. *(P7-FINAL, 17/12/2026; chưa sửa, không đổi code.)* CI-02: thời lượng build lạnh trên CI chưa có một con số so sánh được. Con số 822 s ở README/RUNNING là riêng bước staged build trong run 49804527159 (job `verify` của chính run đó mất 21m32s); con số 25m43s của PR #34 (run 49905742716) là cả job `verify` của `ci.yml` (bootstrap, staged build, hai lần `forge test`, Anvil, SDK, web E2E). Chín run `ci.yml` thành công gần nhất mất 19m29s đến 27m35s cho cả run; chưa có chuỗi số đo riêng bước staged build qua nhiều run, nên con số "14 đến 18 phút" giữ nguyên.
- **Việc kế tiếp (thứ tự do Owner chỉ định):** (1) Owner quyết định ba file sửa dở (`.claude/settings.json`, `.gitignore`, `CLAUDE.md`) và xử lý PR #2 (P3); (2) push nhánh `feat/p5-ux-modes` khi Owner duyệt; (3) review độc lập trước P7 (điều kiện (a)–(e) §11.30 và 7 việc tồn đọng §11.31); (4) P6.
- **Giới hạn:** bằng chứng tự động là test local do Claude tạo; test ví thật và PASS do Owner thực hiện/cấp; self-review không phải review độc lập; hosted CI cho P5 NOT_RUN lúc ghi (v2.48: `script/ci/verify.sh` gồm bước SDK (WP-1/WP-2) và bước web WP-3 — typecheck, unit test, Playwright E2E trên Anvil — nên mọi lần chạy `ci.yml` — push lên `main`, pull request — đều phủ P5); không có ví thật nào ngoài Anvil.

### 11.35 P6 — Owner PASS (02/12/2026; Anvil local) và quyết định FB-5

- **Quyết định (Owner, 02/12/2026; duyệt bằng prompt FB-5):** **P6 = PASS** — indexer, API chỉ-đọc, Security Lab, `/activity`, `/lab` trên Anvil local (chain 31337). Căn cứ: merge PR #7 (`f32b38f`, nhánh `feat/p6-indexer`); bằng chứng §9.12, §10.7. **Review độc lập đều cùng họ mô hình** với tác giả, nên điều kiện (a) của §11.30 (review khác họ model) **chưa thỏa**.
- **Sau PASS, nhánh `chore/pre-p7-hook` (local, chưa push):** pp7-02..pp7-06 (đo gas `beforeSwap`, ghost vector gọi handler thật, NatSpec trạng thái ADR, suite độ tươi adapter I-02, PoC A-02), pp7-07 và pp7-11/pp7-12 (lọc namespace mọi route API — R2-04, FB4-N1 — và test rào chắn cấu trúc), pp7-08 (xác nhận HIGH gắn với plan — R2-01), pp7-09 (SDK chỉ đọc allowlist của chính object — R2-02), pp7-10 (VI/EN cho cảnh báo SDK — R2-03). Số test lúc ghi: indexer unit 171/171; pg `api-ns-routes` 9/9 và `api-ns-guard` 4/4 (FB-5); web unit 235/235; SDK unit 132/132. Tất cả do Claude tạo, PASS_CANDIDATE, tự review — không phải review độc lập.
- **Slippage (đã quyết, ghi theo code; không đổi code):** `apps/web/src/lib/slippage.ts` — mặc định 0,5%; Swap 0,1–5% (10–500 bps); Liquidity 0,05–5% (5–500 bps); 0 bị cấm; > 1% cảnh báo; > 5% từ chối; tối đa 2 chữ số thập phân; không có nút preset. SDK chặn cứng > 10% (`MAX_SLIPPAGE_BPS`). Sửa FR-007, DEC-07, §3.F, FE-D02, P0-D03, LP slippage (§6).
- **Rủi ro HIGH ở web (đã quyết):** banner đỏ; nút gửi khóa tới khi tick xác nhận; khóa xác nhận gắn với calldata từng bước, chainId, tài khoản, mức và danh sách cảnh báo; executor từ chối khi thiếu xác nhận khớp (`RISK_NOT_CONFIRMED`); mức không rõ coi là HIGH. Hiện không luồng web nào tạo HIGH, nên chỉ có test đơn vị, không e2e (§3.F; pp7-08 `14e4d0c`).
- **A-02/R2-L3, OWN-D18-01 (đã quyết):** phương án (ii) dạng vận hành — xem §8.2.2 (đoạn “Đã quyết”) và LIM-10. Không chọn (iii) vì phải đổi hook đã review; (i) dự phòng.
- **I-02 (đã quyết):** không thêm kiểm `updatedAt` trong hook. Ranh giới tin cậy: hook tin adapter; mọi adapter phải qua suite độ tươi oracle (pp7-05 `eda350e`, `test_I02_hookObeysAdapter_staleUpdatedAtIsNotRechecked` ghim hành vi này); xem lại nếu có nhiều adapter (LIM-11).
- **FB4-N2:** prototype pollution của SDK nằm ngoài phạm vi (kẻ tấn công cần chạy JS trong trang); biện pháp là CSP ở P7 (pp7-09 chỉ chặn trường hợp allowlist kế thừa). **FB4-D1:** hoãn sang P7 (LIM-14). *(P7-F5c, Owner 16/12/2026: **ĐÓNG, không áp dụng**. Điều kiện hoãn là có luồng tạo được plan HIGH; kiểm lại thì không luồng web nào tạo được: web không truyền người nhận khác, `allowZeroMinAmountOut`, `unlimited` hay `acknowledgeFeesToCaller`, và không gọi `planNftApprove`/`planNftOperator`; bằng chứng `file:dòng` ở `THREAT-MODEL.md` mục 6, dòng LIM-14. P7-F5B, 16/12/2026: khẳng định này nay được test `apps/web/test/sdk-high-risk-guard.test.ts` ghim, không chỉ dựa vào một lần đọc mã tĩnh; web truyền thêm một tham số như vậy thì test đỏ.)*
- **Giới hạn đã biết khác (đã chấp nhận, ghi ở §7.2 / §9.12.3):** Permit2 của UniversalRouter không ràng buộc được (`internal immutable`); owner/superuser DB vượt mọi trigger; nhóm "writer bị chiếm" (R-01, resurrection) hoãn sang P7 cùng DB-hardening (cảnh báo `audit_log`, ràng buộc 31337) *(v2.48, P7-6c-14: ràng buộc 31337 nay đã ở mức DB — migration 0015, `LQ007`, mọi role kể cả owner; owner/superuser vẫn tắt hoặc xóa được trigger, xem LIM-13)*; quoter giả trả đúng `poolManager()` vẫn lọt; PoC A-02 không mô phỏng MEV.
- **A-07 (lúc FB-5: CHỜ OWNER; nay CHẤP NHẬN, Owner chốt 03/12/2026, v2.48):** kinh tế khi một LP sở hữu 100% thanh khoản đẩy giá lệch 216 bps (chặn một chiều) với phí 0,1% trả cho chính mình, chi phí đo được 0 (§11.1). FB-5 KHÔNG quyết mục này; điều kiện chấp nhận: giả định kẻ tấn công là LP giữ 100% thanh khoản, ghi ở `docs/deploy/RUNBOOK-R2-L3.md:102-104`.
- **Việc kế tiếp:** PR cho `chore/pre-p7-hook` (khi Owner cho phép push), rồi kế hoạch P7 (điều kiện (a), (c), (d), (e) §11.30 còn mở; DB-hardening; CSP; FB4-D1; A-07 — đã chốt CHẤP NHẬN 03/12/2026, §11.1).
- **Giới hạn:** bằng chứng là test local do Claude tạo; PASS P6 do Owner cấp; self-review không phải review độc lập; không có giao dịch ngoài Anvil.

### 11.36 P7-6c-11/12 — ghi nhận vận hành, tài liệu đi kèm và điều kiện (a) (10/12/2026, v2.48)

- **Phát hiện vận hành (ID theo quy ước LIM của §7.2):** LIM-15 (vị thế pool không hỗ trợ làm hỏng cả bảng LP; ĐÃ LÀM ở P7-6c-15, `5b78c4b`), LIM-16 (`/v1/sync` lag 0 khi `DEGRADED`; ĐÃ LÀM ở P7-6c-15, `9f5aaad`), LIM-17 (RPC công khai không như nhau; đã chuyển worker và lần quét log của web sang Tenderly gateway), LIM-18 (hosting miễn phí ngủ; số đo thức dậy và bắt kịp). Owner duyệt hai bản sửa LIM-15 và LIM-16 ngày 10/12/2026; cả hai đã làm ở P7-6c-15 (self-review, chưa Owner PASS).
- **Tài liệu đi kèm (không phải đặc tả; nếu mâu thuẫn, file này thắng):** `THREAT-MODEL.md` (hướng dẫn đọc threat model cho reviewer, tự review cùng họ mô hình), `SECURITY.md` (cách báo lỗi bảo mật và giới hạn đã biết), `NOTICE` (giấy phép của từng dependency và các file mang SPDX khác MIT), `LICENSE` (văn bản MIT; ngoại lệ ghi ở `NOTICE`), `docs/design/TOKENS.md` (bảng tra design token; giá trị thật ở `apps/web/src/styles/tokens.css`).
- **Điều kiện (a) của §11.30 — review độc lập khác họ mô hình: vẫn OPEN.** Mọi review đến nay đều cùng họ mô hình với tác giả. Hệ quả: không tài liệu nào dùng từ “audited” để mô tả dự án; từ này chỉ xuất hiện ở dạng phủ định (“not audited”, “không audited”, LIM-01). Test `apps/web/test/root-docs-claims.test.ts` chặn từ này trong README*, CONTRIBUTING*, SECURITY.md, NOTICE, THREAT-MODEL.md và docs/README*, chỉ miễn đúng cụm “not audited”; Master Spec không nằm trong phạm vi quét đó.
- **Giới hạn:** bản ghi này do Claude soạn theo chỉ thị Owner; self-review, không phải review độc lập; chưa Owner sign-off.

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
