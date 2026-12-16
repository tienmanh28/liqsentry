# Kế hoạch deploy Sepolia (P7-3b Phần A) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là kế hoạch kỹ thuật do cùng họ mô hình đã viết mã soạn ra (self-review), **không phải review độc lập**.
Tài liệu này chuẩn bị và chạy thử (dry-run) trên Anvil fork. **Cập nhật 03/12/2026 (P7-4b):** Owner đã deploy thật ba chặng A, B, C lên Sepolia (11 trên 11 giao dịch `status ok`); địa chỉ thật ở mục 5.
Lần ký thật đầu tiên (chặng A, giao dịch 1) hết gas và được sửa: xem mục 4 "Sự cố gas P7-4" và `docs/deploy/INCIDENT-P7-4-GAS.md`. Các mục 1 đến 3 và 6 đến 10 là kế hoạch và diễn tập lúc P7-3b, giữ nguyên làm lịch sử.
Trạng thái tối đa của gate: PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Thứ tự deploy (một script, một người ký, ba chặng)

Từ P7-3b Phần C script chạy **từng chặng** (`LS_STAGE=A|B|C`, qua wrapper `script/sepolia/deploy_stage.sh`; không còn chế độ "làm hết một lần"): chặng A = bước 3 cho MockWETH, MockUSDC và adapter;
chặng B = bước 3 cho hook; chặng C = bước 2, 4, 5, 6. Bước 0 chạy ở **mọi** chặng. Chi tiết, ranh giới và hành vi đã thử ở mục 10.

0. Kiểm đọc-only trước mọi giao dịch: `chainid == 11155111`; feed có code, `decimals() == 8`, `description() == "ETH / USD"`; bộ deploy CREATE2 chuẩn,
   PoolManager, PositionManager, Permit2 có code; `PositionManager.poolManager()` và `.permit2()` khớp; `tx.gasprice <= GAS_PRICE_CAP_GWEI`.
1. Tính trước địa chỉ của 4 hợp đồng (đều qua bộ deploy CREATE2 chuẩn, salt cố định theo `LS_SALT_VERSION`, mặc định `v1`) và đào salt của hook bằng
   `HookMiner.computeAddress` của v4-periphery (không thêm dependency; xem cảnh báo về `HookMiner.find` ở mục 6): địa chỉ hook phải có `addr & 0x3FFF == 0x0080` (chỉ beforeSwap).
2. Đọc `slot0` của PoolKey (`sqrtPriceX96`). Nếu pool **đã khởi tạo** thì DỪNG, in "xử lý theo RUNBOOK R2-L3", không tự đi tiếp (kể cả ở lần chạy lại).
3. Deploy (bỏ qua hợp đồng đã có code ở địa chỉ dự đoán): MockWETH (18) → MockUSDC (6) → `ChainlinkOracleAdapter` → `LiqSentryHook`.
4. Mint token giả cho người ký (miễn phí), `ERC20.approve(Permit2)` rồi `Permit2.approve(token, PositionManager, số lượng, hạn)` cho cả hai token.
5. Đọc giá oracle lúc chạy (`adapter.latestPrice18(7200)`), đổi ra `sqrtPriceX96` theo thứ tự token theo địa chỉ và decimals 18/6; chọn dải tick quanh giá đó.
6. **Nguyên tử:** một `PositionManager.multicall([initializePool, modifyLiquidities(MINT_POSITION, SETTLE_PAIR)])`; số tiền tối đa bằng đúng vốn gốc cần
   (TH-025): nếu có ai khởi tạo pool ở giá khác trước, cả giao dịch revert. Thanh khoản lớn (token giả miễn phí) để kéo giá tốn kém (PoC A-02: chi phí tăng theo L).
7. Khẳng định sau chạy: `hook.maxAge() == adapter.maxAge() == 7200`; in manifest JSON (mục 5).

## 2. Tham số constructor (nguồn `file:dòng`)

| Hợp đồng | Constructor | Giá trị |
|---|---|---|
| WETH giả (18) | `lib/v4-periphery/lib/v4-core/lib/solmate/src/test/utils/mocks/MockERC20.sol:7` `(name, symbol, decimals)` | `("MockWETH DEMO", "mWETH", 18)`; `mint` công khai, không chủ sở hữu |
| MockUSDC (6) | `test/integration/v4/helpers/MockUSDC.sol:7` (không tham số; tên "MockUSDC DEMO", 6 decimals) | không có |
| `ChainlinkOracleAdapter` | `src/tradeguard/oracle/ChainlinkOracleAdapter.sol:89` `(feed, expectedDecimals, maxAge, base, quote)` | `(feed ETH/USD, 8, 7200, MockWETH, MockUSDC)` |
| `LiqSentryHook` | `src/tradeguard/LiqSentryHook.sol:77` `(poolManager, oracle, weth, quoteToken, tickSpacing, maxAge, maxDeviationBps)` | `(PoolManager, adapter, MockWETH, MockUSDC, 60, 7200, 200)` |
| PoolKey | fixture đã review `script/local/P4TradeGuardLocal.s.sol:63,241-250` | fee = `DYNAMIC_FEE_FLAG`, tickSpacing 60, hooks = hook ở trên, hai currency sắp theo địa chỉ |

Ghi chú: WETH giả dùng `MockERC20` có sẵn trong thư viện solmate đã được ghim (không viết token mới) vì `WETH` của solmate trong fixture cần ETH thật để `deposit`.
`maxAge` của hook và của adapter **bằng nhau** (7200 s): trần hiệu lực là `min(hook, adapter)` (`ChainlinkOracleAdapter.sol:132`). M = 200 bps, `expectedDecimals` = 8.
Không có khóa admin đổi oracle và không có oracle dự phòng (Master Spec §4.5).

## 3. Mô hình ký

Script **không** đọc khóa riêng từ biến môi trường hay file; dùng `vm.startBroadcast()` không đối số. Người ký đến từ cờ dòng lệnh:
lần chạy thật (P7-4) Owner dùng keystore qua `deploy_stage.sh --account <tên> --sender <địa chỉ>` và tự gõ mật khẩu (wrapper chuyển cờ cho `forge`, không đọc khóa);
dry-run dùng `deploy_stage.sh --local-fork <cổng>` (Anvil `--unlocked --sender <địa chỉ dev công khai của Anvil>`, chỉ `127.0.0.1`).
Không có khóa trong bất kỳ file nào. `--broadcast` chỉ trỏ tới `127.0.0.1` trong P7-3b.

## 4. Địa chỉ đầu vào và giới hạn gas

- Địa chỉ Chainlink ETH/USD, PoolManager, PositionManager, Permit2 **chỉ** nằm ở `docs/deploy/sepolia-sources.md` (kèm nguồn). Runner `script/sepolia/` trích chúng
  từ file đó lúc chạy rồi truyền vào script bằng biến môi trường `LS_*`; script không chứa địa chỉ nào ngoài bộ deploy CREATE2 chuẩn và tự kiểm mọi thứ on-chain (bước 0).
- File thực thi: `script/sepolia/DeploySepolia.s.sol` (deploy), `script/sepolia/CheckSepoliaDeployment.s.sol` (kiểm đọc-only + swap mô phỏng, **không bao giờ** `startBroadcast`),
  `script/sepolia/addresses_env.sh` (trích `LS_*` từ `sepolia-sources.md`, mỗi nhãn phải khớp đúng 1 dòng), `script/sepolia/deploy_stage.sh` (wrapper từng chặng: bảng giao dịch chờ ký, chuỗi xác nhận, manifest ngoài repo), `scripts/node_gas.py` (hỏi node Sepolia gas từng giao dịch, chỉ đọc; xem mục 4), `script/sepolia/dry_run.sh` (diễn tập ba chặng và các phá hoại cố ý trên Anvil fork),
  `script/sepolia/post_deploy_check_fork.sh` (kiểm H3 trên fork, dùng chính ba chặng),
  `script/sepolia/ForkCheckMaxAge.s.sol` + `script/sepolia/fork_check.sh` (kiểm maxAge 7200 trên feed Chainlink thật, mục 8).
- `GAS_PRICE_CAP_GWEI` (mặc định 5) là điều kiện dừng: nếu `tx.gasprice` lúc mô phỏng cao hơn thì script revert `GasPriceAboveCap` trước mọi giao dịch (đã thử: cap 0 → revert,
  0 block được đào). Giới hạn: đây là giá lúc mô phỏng (`eth_gasPrice` của node; trên fork lúc chạy thử là 1 gwei, `1000000008` wei); giá thật lúc gửi có thể khác.

### Sự cố gas P7-4 và cách lấy gas nay: từ NODE, không từ mô phỏng cục bộ

Lần ký thật đầu tiên (chặng A, giao dịch 1, MockWETH qua bộ deploy CREATE2 chuẩn) bị node nhận nhưng **revert**: giới hạn gas đã ký 985 367, `gasUsed` 790 717, `status 0`. Nguyên nhân: `forge script` đặt giới hạn từng giao dịch = gas đo trong **mô phỏng cục bộ** × 1,30 và không hỏi node; mô phỏng cục bộ (revm/Anvil) không áp dụng luật gas của Sepolia, nơi cùng giao dịch cần nhiều gas hơn nhiều. `eth_estimateGas` của node cho giao dịch 1 trả 4 763 149 (so với 713 389 đo cục bộ).
Hash của giao dịch hỏng **không** nằm trong file nào được Git theo dõi (chỉ ở báo cáo ngoài repo).

Cách làm nay (`script/sepolia/deploy_stage.sh` + `scripts/node_gas.py`): mô phỏng của `forge` chỉ cho **danh sách** giao dịch; gas do node tính qua MỘT lệnh chỉ-đọc `eth_simulateV1` chứa cả chặng (trạng thái mang từ giao dịch này sang giao dịch sau, nên chặng C chạy được); giới hạn = node `gasUsed` × 1,30; bảng chờ ký ghi nguồn của từng số. Wrapper **dừng, không gửi gì**, với mã 14 (node không trả lời), 15 (một giao dịch revert), 16 (một giao dịch vượt trần 16 777 216 gas của mạng) và 17 (chi phí tối đa, tính ở 2 lần giá gas hiện tại, vượt `LS_GAS_BUDGET_ETH`, mặc định 0,03 ETH cho một chặng). Lúc gửi, `forge --skip-simulation --gas-estimate-multiplier 130` hỏi node lại ngay trước từng giao dịch. Cách đọc bảng và việc làm khi dừng: `CHECKLIST-P7-4.md` mục 2.4; chạy lại chặng A khi đã có giao dịch hỏng: mục 3.3. Ghi chép đầy đủ sự cố: `docs/deploy/INCIDENT-P7-4-GAS.md`.
Công cụ có ký thứ hai, `script/sepolia/repin.sh --execute`, từng có cùng lỗi (gas theo mô phỏng cục bộ); từ P7-4b nó cũng lấy gas từ node (`node_gas.py --stage R`), xem `CHECKLIST-P7-4.md` mục 8.

### Gas từng giao dịch trên node Sepolia thật (đo chỉ-đọc `eth_simulateV1`, 2026-12-03; 11 giao dịch)
Calldata lấy từ diễn tập cục bộ ba chặng (số mint, giá oracle, hạn Permit2 của chặng C khác vài chữ số so với lúc chạy thật); node mô phỏng tuần tự nên giao dịch sau thấy trạng thái giao dịch trước.

| Bước | Giao dịch | gasUsed trên node | Gas cục bộ (Anvil), THAM CHIẾU | Tỉ lệ |
|---|---|---|---|---|
| MockWETH (solmate `MockERC20`) | 1 | 4 686 425 | 713 389 | 6,57 |
| MockUSDC | 1 | 4 555 201 | 691 243 | 6,59 |
| `ChainlinkOracleAdapter` | 1 | 2 066 478 | 328 940 | 6,28 |
| `LiqSentryHook` (CREATE2 đã đào salt) | 1 | 7 528 399 | 1 108 401 | 6,79 |
| `mint` hai token giả | 2 | 238 138 + 238 218 | 68 098 + 68 178 | 3,5 |
| `approve` + `Permit2.approve` cho hai token | 4 | 127 797 + 129 646 + 127 845 + 129 694 | 45 877 + 47 626 + 45 925 + 47 674 | 2,7 đến 2,8 |
| `multicall` (initializePool + MINT_POSITION + SETTLE_PAIR) | 1 | 1 807 917 | 468 781 | 3,86 |
| **Tổng** | **11** | **21 635 758** (A 11 308 104, B 7 528 399, C 2 799 255) | **3 634 132** | **5,95** |

**Số thật sau khi ký (03/12/2026, biên lai):** A 11 308 104, B 7 528 399, C **2 799 219**, tổng **21 635 722**; cả 11 giao dịch `status ok` và `gasUsed` bằng đúng số node dự đoán lúc lập bảng ngay trước khi ký. Khác số đo chỉ-đọc ở bảng trên đúng 36 gas, toàn bộ ở `multicall` (thật 1 807 881 so với 1 807 917 đo trước), vì calldata lúc đo là của diễn tập cục bộ. Chi tiết từng giao dịch: `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`.

Giới hạn gửi = ×1,30 ⇒ tổng ≈ 28,1 triệu gas: ≈ 0,028 ETH ở 1 gwei, ≈ 0,14 ETH ở mức trần 5 gwei; ở giá lúc đo (vài chục wei) dưới 10⁻⁹ ETH. Lớn nhất là hook: 44,9% trần mỗi giao dịch (58,3% sau ×1,3); wrapper cảnh báo từ 80%.
`eth_estimateGas` độc lập trên node cho chặng A: 4 763 149 / 4 629 842 / 2 101 615 (cao hơn `gasUsed` 1,6 đến 1,7%), khớp bảng trên.
**Nguyên nhân gas thật cao 3 đến 7 lần chưa xác nhận** (giả thuyết, chưa kiểm: cấu hình gas của hard fork mới trên Sepolia; xem `INCIDENT-P7-4-GAS.md` mục 3). Không cần biết nguyên nhân để dùng cách lấy gas từ node.
**Không kiểm được trên Anvil:** Anvil/revm không tái hiện luật gas của mạng thật, nên diễn tập chỉ chứng minh **cơ chế** (hỏi node, in nguồn, dừng khi quá ngân sách), không chứng minh số gas.

### Gas trên Anvil fork (THAM CHIẾU, KHÔNG dùng để đặt giới hạn hay duyệt ngân sách)
Đo từ receipt của lần dry-run trên Anvil fork Sepolia (11 giao dịch); **thấp hơn Sepolia thật 3 đến 7 lần** (bảng trên), và chính các giới hạn tính từ những số này là nguyên nhân sự cố.

| Bước | Giao dịch | gasUsed (Anvil) |
|---|---|---|
| MockWETH (solmate `MockERC20`) | 1 | 713 389 |
| MockUSDC | 1 | 691 243 |
| `ChainlinkOracleAdapter` | 1 | 328 940 |
| `LiqSentryHook` (CREATE2 đã đào salt) | 1 | 1 108 401 |
| `mint` hai token giả | 2 | 68 098 + 68 178 |
| `approve` + `Permit2.approve` cho hai token | 4 | 45 877 + 47 626 + 45 925 + 47 674 |
| `multicall` (initializePool + MINT_POSITION + SETTLE_PAIR) | 1 | 468 973 |
| **Tổng** | **11** | **3 634 324** |

Phép nhân trên số Anvil (≈ 0,0036 ETH ở 1 gwei, ≈ 0,0182 ETH ở trần 5 gwei) là **số cũ, sai cho Sepolia thật**; dùng bảng node ở trên.
Gas in trong script (`gas(simulation)`) và `Estimated total gas used` của forge là độ lệch `gasleft()`/mô phỏng cục bộ, không phải gas thật.

## 5. Manifest (ghi NGOÀI repo)

Script in manifest JSON ra stdout (đánh dấu `LS_MANIFEST_JSON`); runner chụp vào `~/liqsentry-clean-checks/` (`foundry.toml` đóng băng, không có quyền ghi file).
Lược đồ `liqsentry-p7-deploy-manifest/1` (một dòng JSON, ở đây xuống dòng cho dễ đọc; **mọi giá trị dưới đây là GIẢ**, không phải địa chỉ hay salt thật):

```json
{
  "schema": "liqsentry-p7-deploy-manifest/1",
  "chainId": 11155111,
  "forkBlock": 1,
  "sender": "0x1111111111111111111111111111111111111111",
  "saltVersion": "v1",
  "contracts": {"mockWeth": "0x2222222222222222222222222222222222222222", "mockUsdc": "0x3333333333333333333333333333333333333333",
                "adapter": "0x4444444444444444444444444444444444444444", "hook": "0x5555555555555555555555555555555555555555"},
  "salts": {"mockWeth": "<32 byte>", "mockUsdc": "<32 byte>", "adapter": "<32 byte>", "hook": "<32 byte>"},
  "hookMinedIterations": 1,
  "uniswap": {"poolManager": "<từ sepolia-sources.md>", "positionManager": "<...>", "permit2": "<...>"},
  "feed": "<từ sepolia-sources.md>",
  "parameters": {"maxAge": 7200, "maxDeviationBps": 200, "expectedDecimals": 8, "tickSpacing": 60, "fee": "DYNAMIC_FEE_FLAG"},
  "pool": {"poolId": "<32 byte>", "currency0": "<địa chỉ>", "currency1": "<địa chỉ>", "wethIsCurrency0": false,
           "sqrtPriceX96": "<số>", "tickLower": 0, "tickUpper": 0, "liquidity": "<số>", "tokenId": 0},
  "oracle": {"price18": "<số>", "updatedAt": 0},
  "gas": {"tokens": 0, "adapter": 0, "hook": 0, "mintApprove": 0, "initMint": 0}
}
```

Manifest thật nằm ngoài repo và **không vào Git**: bản dry-run ở `~/liqsentry-clean-checks/p7/p7-3b/dryrun/`, bản deploy thật ở `~/liqsentry-clean-checks/p7/p7-4/deploy/manifest-A/B/C.json`.

### Địa chỉ thật đã deploy trên Sepolia (chain 11155111, 03/12/2026)

Nguồn: `~/liqsentry-clean-checks/p7/p7-4/deploy/manifest-C.json` (ngoài repo, bản cuối của chặng C). Các địa chỉ này đã được đọc lại từ chuỗi bởi `post_deploy_check.py` đủ bộ (`RESULT: PASS (38 checks)`, block 12262917)
và được xác minh mã nguồn trên Etherscan (cả bốn "Pass - Verified"); xem `docs/evidence/p7/sepolia-checks-2026-12-03.txt`. ~~Chờ Owner duyệt chính thức nội dung này (self-review, PASS_CANDIDATE).~~ *P7-F5c (Owner, 16/12/2026): **ĐÃ ĐÓNG**. Kế hoạch được duyệt bằng chính việc thực thi: deploy ngày 03/12/2026 chạy đúng theo kế hoạch này, Owner tự ký từng chặng. Bằng chứng: `docs/evidence/p7/sepolia-deploy-2026-12-03.txt` (người ký là ví của Owner, keystore; ba chặng A/B/C với 11/11 giao dịch status ok, khớp mục 10; tham số constructor khớp mục 2) và `docs/evidence/p7/sepolia-checks-2026-12-03.txt` (`RESULT: PASS (38 checks)`, block 12262917; Etherscan "Pass - Verified" cả bốn).*

| Hợp đồng | Địa chỉ | Tham số |
|---|---|---|
| MockWETH (solmate `MockERC20`, 18) | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` | `("MockWETH DEMO", "mWETH", 18)` |
| MockUSDC (6) | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` | không có |
| `ChainlinkOracleAdapter` | `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` | feed ETH/USD, 8, 7200, MockWETH, MockUSDC |
| `LiqSentryHook` | `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` | PoolManager, adapter, MockWETH, MockUSDC, 60, 7200, 200; `addr & 0x3FFF == 0x0080` |

`saltVersion` `v1`; hook đào salt 21 923 vòng lặp. Pool: `currency0` = MockUSDC, `currency1` = MockWETH (`wethIsCurrency0 = false`), phí động, tickSpacing 60, dải tick 196980 đến 208980, thanh khoản 1 x 10^18, NFT vị thế tokenId 42834 (chủ là ví deployer).
Giá khởi tạo bằng giá oracle (1523,04 USD/ETH, lệch 0 bps). Địa chỉ hạ tầng (PoolManager, PositionManager, Permit2, feed) **không** lặp ở đây: chúng chỉ nằm ở `docs/deploy/sepolia-sources.md` (kèm nguồn) và manifest khớp chúng.
Không có trong tài liệu này: poolId, salt, địa chỉ ví deployer (đều có ở manifest ngoài repo; poolId và salt là chuỗi 64-hex nên không vào file được Git theo dõi).

## 6. Kết quả dry-run trên Anvil fork và những điều dry-run đã phát hiện

Phần A chạy `script/sepolia/dry_run.sh` ở dạng một lệnh (từ Phần C script đó diễn tập ba chặng, xem mục 10; các kết quả dưới đây là của Phần A) (Anvil fork của Sepolia, `--chain-id 11155111`, cổng loopback tự chọn, URL RPC không vào log; mọi `--broadcast` chỉ tới `127.0.0.1`):

- Bước 1 (lần chạy đầu): thành công, 11 giao dịch. Giá khởi tạo pool = giá oracle chính xác đến mọi chữ số in ra (`deviation = 0`), dải tick rộng 12 000, thanh khoản `1e18`, NFT thuộc người ký,
  `hook.maxAge() == adapter.maxAge() == 7200`, `addr & 0x3FFF == 0x0080`. `CheckSepoliaDeployment` (mô phỏng) qua: hai swap nhỏ (WETH→USDC, USDC→WETH) qua UniversalRouter → PoolManager → hook → adapter → feed thật.
- Digest sha256 creation code mà script in ra **khớp** `freeze-manifest.md` mục 4 (hook `c3090093…76bc`, adapter `95bb586b…1e86`).
- Bước 3 (chạy lại trên cùng fork): script **dừng** ở kiểm slot0 với "xử lý theo RUNBOOK R2-L3", thoát khác 0, **0 block** được đào thêm.
- Bước 4: đặt `LS_SALT_VERSION=v2` cho bộ địa chỉ và `poolId` mới, chạy thành công (đây là núm xử lý của RUNBOOK R2-L3, nội dung RUNBOOK thuộc P7-3b Phần B).
- Resume sau lỗi giữa chừng: các hợp đồng đã có code bị bỏ qua; nếu pool chưa khởi tạo thì script đi tiếp (mint thêm token giả miễn phí, approve, multicall). Chưa mô phỏng một lỗi giữa chừng thật; chỉ suy ra từ mã.

Phát hiện của chính dry-run (ghi để Owner biết, đã sửa trong script):

1. **`HookMiner.find` không dùng được cho chạy lại.** Nó bỏ qua địa chỉ đã có code (`lib/v4-periphery/test/shared/HookMiner.sol:36`), nên lần chạy thứ hai đào ra salt khác (`0x705e` thay vì `0x55a2`),
   deploy một hook thứ hai và tạo pool thứ hai thay vì dừng. Script giờ lặp `HookMiner.computeAddress` từ salt 0 và nhận salt đầu tiên có đúng cờ beforeSwap, không phụ thuộc trạng thái chuỗi;
   trên chuỗi sạch kết quả trùng `find`.
2. Foundry cấm `address(this)` trong script: script kiểm dùng một địa chỉ trader cố định với `vm.startPrank` (chỉ trong mô phỏng).
3. Tài khoản dev số 0 của Anvil trên Sepolia có **code 23 byte** (dạng ủy quyền EIP-7702) và nonce 48 745 vì khóa dev là công khai. Dry-run vẫn chạy bình thường; người ký thật ở P7-4 là ví của Owner (D5), không phải tài khoản này.

## 7. Cách chạy

- Dry-run (an toàn, chỉ Anvil fork cục bộ): `script/sepolia/dry_run.sh` (cần biến `LIQSENTRY_SEPOLIA_RPC_URL`; tự chọn cổng; log vào `~/liqsentry-clean-checks/p7/p7-3b/c1/` hoặc `LS_OUT_DIR`). Nó diễn tập A, B, C với kiểm sau từng chặng và 5 nhóm phá hoại cố ý (mục 10).
- (Đã chạy thật ngày 03/12/2026, xem mục 5.) Lần chạy thật là việc của Owner ở P7-4, **không chạy ở P7-3b**, từng chặng một: `script/sepolia/deploy_stage.sh --stage A --account <tên keystore> --sender <địa chỉ ví> --out <thư mục ngoài repo>`;
  wrapper mô phỏng (đọc-only), in bảng giao dịch chờ ký, chờ đúng một chuỗi xác nhận (`APPROVE-A-11155111`), rồi mới gọi `forge --broadcast` (Owner tự gõ mật khẩu keystore). Kiểm chặng đó bằng
  `post_deploy_check.py --manifest <...>/manifest-A.json --stage A`, rồi chặng B, rồi C. Không dùng `--private-key`, không đặt khóa trong biến môi trường. Quy trình đầy đủ: `docs/deploy/CHECKLIST-P7-4.md` mục 3.

## 8. Kiểm maxAge 7200 trên feed Chainlink thật (p7-25, chuyển thành runner ở p7-27)

`script/sepolia/ForkCheckMaxAge.s.sol` + `script/sepolia/fork_check.sh` (self-review, không phải independent review). Chạy trên fork Sepolia chỉ-đọc; không bao giờ `startBroadcast`; không ký, không gửi giao dịch; token là mock tự mint trong lần chạy.

- **Vì sao là runner chứ không phải `forge test`:** p7-25 ban đầu là một test Foundry gọi `vm.skip(true)` khi `LIQSENTRY_SEPOLIA_RPC_URL` chưa đặt. `script/ci/verify.sh:60` chỉ chấp nhận "0 skipped", nên 1 test bị skip làm `verify.sh` thoát mã 4
  (đã xảy ra thật khi chạy G5). `verify.sh` không được sửa trong gate này, nên các kiểm tra chuyển ra khỏi `forge test` (tên hàm không bắt đầu bằng `test`): bộ test mặc định giữ đúng 405 pass / 0 skipped,
  và "chưa đặt biến" là **NOT RUN** (thoát mã 3), không bao giờ là pass.
- Điều kiện chạy: biến `LIQSENTRY_SEPOLIA_RPC_URL`; các biến `LS_*` do `script/sepolia/addresses_env.sh` trích từ `sepolia-sources.md` (runner tự nạp; không có địa chỉ Chainlink/Uniswap nào trong file `.sol`).
  Lệnh: `script/sepolia/fork_check.sh` (mỗi kiểm tra một tiến trình `forge script`, mỗi lần từ fork mới; log đã lọc URL vào `~/liqsentry-clean-checks/p7/p7-3b/forkcheck/`). Thoát: 0 cả 4 PASS, 1 có kiểm tra FAIL, 3 NOT RUN, 4 trích địa chỉ lỗi.
  Không nằm trong `verify.sh` (cần mạng), nên không tự chạy trong CI.
- Dùng adapter thật + hook thật (đào salt cùng quy tắc với script deploy) + PositionManager thật (init + mint atomic) + UniversalRouter thật, `maxAge` = 7200 cho cả adapter lẫn hook.
- Bốn kiểm tra: (1) `latestPrice18` bằng `answer * 1e10` tính tay từ `latestRoundData`, 18 decimals, pool khởi tạo trong 1 bp quanh giá oracle;
  (2) warp tới `updatedAt + 7200` swap qua; `updatedAt + 7201` bị chặn bằng `StaleOraclePrice(updatedAt, now, 7200)`, cả hai chiều swap;
  (3) hook và adapter lệch `maxAge`: giới hạn hiệu lực là `min(hook.maxAge, adapter.maxAge)` ở cả hai chiều lệch (khoảng trống đã nêu ở P73A mục 6: hook không đọc `maxAge` của adapter, nên hai giá trị phải được giữ bằng nhau ở deploy; script deploy và script kiểm đều kiểm `== 7200` cả hai);
  (4) `vm.mockCall` đổi `decimals()` của feed thành 18 thì swap bị chặn bằng `OracleDecimalsMismatch(18, 8)`; bỏ mock thì swap lại qua.
- Red-before-green (làm lại trên dạng runner): triển khai với 7201 thay 7200 → kiểm tra 1 và 2 đỏ (3, 4 vẫn xanh); mock `decimals()` trả 8 (không đổi) → kiểm tra 4 đỏ (1–3 xanh). Đã khôi phục, 4/4 xanh.

## 9. Quét vệ sinh (G4) trên các file đổi từ `1fb7b29` (8 file: 2 docs, 6 file trong `script/sepolia/`; không còn file trong `test/`)

Quét bằng `grep` trên đúng danh sách file `git diff --name-only 1fb7b29..HEAD` và trên log bằng chứng ngoài repo (`~/liqsentry-clean-checks/p7/p7-3b/`):

- `PRIVATE_KEY`, `--private-key`, `envUint`, `vm.envBytes32`, `envBytes`, `readFile`, `mnemonic`: **không có** trong `script/sepolia/` (chỉ có chữ "keystore" trong một dòng chú thích hướng dẫn `--account`).
- URL, tên nhà cung cấp RPC, `api key`, `secret`, `password`: **không có**; chỉ có tên biến `LIQSENTRY_SEPOLIA_RPC_URL` (giá trị không bao giờ in/ghi) và `http://127.0.0.1:<cổng>` của node Anvil cục bộ. Log fork/anvil đã lọc URL bằng `sed` trước khi lưu; quét lại log không thấy URL ngoài máy.
- `broadcast/`, `cache/`, `out/` nằm trong `.gitignore`, không có file nào được track.
- Địa chỉ 40-hex thật chỉ có hai hằng hạ tầng trong script, không phải địa chỉ Chainlink/Uniswap (các địa chỉ đó chỉ nằm ở `sepolia-sources.md` và được truyền qua biến `LS_*`):
  - CREATE2 deployer chuẩn `0x4e59…956C` (`DeploySepolia.s.sol:82`): nguồn là hằng đã có sẵn trong repo `script/local/P4TradeGuardLocal.s.sol:61` và `script/local/WP2LocalQuoter.s.sol:26`; script kiểm có code trên chuỗi trong `_preChecks` (lần dry-run trên fork Sepolia đã qua).
  - Địa chỉ ghi log của Foundry `0x…636F6e736F6c652e6c6f67` (`DeploySepolia.s.sol:79`, `CheckSepoliaDeployment.s.sol:52`, `ForkCheckMaxAge.s.sol:81`): phần đuôi giải mã ASCII thành `console.log`; chỉ dùng cho `staticcall` ghi log, lỗi thì bỏ qua.
  - Các địa chỉ `0x1111…`, `0x2222…`, `0x3333…`, `0x4444…`, `0x5555…` ở mục 5 là giá trị giả của mẫu manifest.
- Chuỗi 64-hex: chỉ có trong `freeze-manifest.md` (17 digest sha256 của file `src/` và của creation/runtime code, viết **không** có tiền tố `0x`). Đây là digest của mã nguồn công khai theo yêu cầu G1(b), không phải tx hash, khóa hay secret;
  được giữ như một ngoại lệ có chủ đích và nêu trong báo cáo để Owner xác nhận. Không có tx hash đầy đủ nào được ghi vào file tracked (manifest thật và receipts chỉ ở ngoài repo).

## 10. Chia chặng (P7-3b Phần C): ba chặng A/B/C, đã diễn tập trên Anvil fork

Self-review, không phải review độc lập. (Lúc viết, P7-3b, chưa chạy trên Sepolia thật; đã chạy thật ở P7-4 ngày 03/12/2026, xem mục 5.) Mục tiêu: thay "một mật khẩu, 11 giao dịch" bằng **3 chặng**; mỗi chặng là MỘT lệnh riêng, Owner chạy rồi kiểm xong mới chạy chặng sau.
Danh sách giao dịch T1–T11 là bảng thật ở `docs/deploy/CHECKLIST-P7-4.md` mục 3.0 (11 giao dịch, không phải 10); số gas nhắc dưới bảng là số receipt đo trên **Anvil** (tham chiếu, mục 4), không phải gas Sepolia thật; gas thật theo node ở mục 4.

| Giao dịch | Việc | Chặng | Vì sao ranh giới ở đây |
|---|---|---|---|
| T1 | deploy MockWETH (CREATE2) | **A** | Token giả công khai, ai cũng mint được; sai thì chỉ mất gas và đổi `LS_SALT_VERSION`. |
| T2 | deploy MockUSDC (CREATE2) | **A** | Như T1. |
| T3 | deploy `ChainlinkOracleAdapter` (feed, 8, 7200, MockWETH, MockUSDC) | **A** | Tham số adapter (feed, decimals, maxAge, base, quote) là bất biến; hook ở T4 trỏ vào đây. Dừng sau T3 để Owner kiểm adapter trên chuỗi (`post_deploy_check.py --stage A`) TRƯỚC khi gắn hook vào nó. |
| T4 | deploy `LiqSentryHook` (CREATE2, salt đã đào, `addr & 0x3FFF == 0x0080`) | **B** | Địa chỉ hook là một phần của PoolKey vĩnh viễn; hook không có `beforeInitialize` nên không chặn được ai khởi tạo pool sớm. Chặng riêng để kiểm mặt nạ địa chỉ, `hook.maxAge == adapter.maxAge == 7200` và getter của hook TRƯỚC khi có tiền/pool nào gắn vào nó. |
| T5 | `mint` token0 giả cho ví Owner | **C** | Số lượng cần mint phụ thuộc giá oracle đọc LÚC chạy chặng C (dải tick quanh giá đó), nên không mint sớm hơn. |
| T6 | `mint` token1 giả cho ví Owner | **C** | Như T5. |
| T7 | `token0.approve(Permit2, số cần)` | **C** | Số tiền approve bằng đúng vốn gốc của T11 (không approve vô hạn) nên đi cùng chặng với T11. |
| T8 | `Permit2.approve(token0, PositionManager, số cần, hạn 1 giờ)` | **C** | Hạn Permit2 = 3600 s tính từ lúc chạy; tách khỏi T11 sẽ để hạn hết trước khi dùng. |
| T9 | `token1.approve(Permit2, số cần)` | **C** | Như T7. |
| T10 | `Permit2.approve(token1, PositionManager, số cần, hạn 1 giờ)` | **C** | Như T8. |
| T11 | `PositionManager.multicall([initializePool, MINT_POSITION + SETTLE_PAIR])` | **C** | Nguyên tử (TH-025): khởi tạo pool và nạp thanh khoản trong MỘT giao dịch, vốn tối đa = vốn gốc; có ai khởi tạo trước ở giá khác thì cả giao dịch revert. KHÔNG được tách đôi. Ngay trước khi gửi, chặng C đọc lại `slot0`: pool đã khởi tạo thì DỪNG và chỉ chỉ tới RUNBOOK R2-L3. |

Gas receipt theo chặng (**Anvil fork, THAM CHIẾU**; thấp hơn Sepolia thật 3 đến 7 lần: A 11 308 104, B 7 528 399, C 2 799 255, tổng 21 635 758 theo node, mục 4): Phần A đo A = 713 389 + 691 243 + 328 940 = 1 733 572; B = 1 108 401; C = 792 351; tổng 3 634 324.
Phần C đo lại bằng chính ba lệnh chặng: **A = 1 733 572 (3 giao dịch), B = 1 108 401 (1), C = 792 447 (7)**, tổng 3 634 420. C chênh Phần A 96 gas, toàn bộ ở giao dịch `multicall` (469 069 so với 468 973); chưa tìm nguyên nhân, không ảnh hưởng kết luận.
Giới hạn gas forge ước tính lúc đó (từ mô phỏng cục bộ ×1,30): A 2 450 656, B 1 621 036, C 1 113 377. **Đã bỏ:** các giới hạn này quá thấp cho Sepolia thật (sự cố gas P7-4); nay giới hạn lấy từ node (mục 4).

### Hành vi thật đã đo trên fork (`script/sepolia/dry_run.sh`, fork Sepolia, chain 11155111, cổng loopback)

Kết quả cuối: **0 sai lệch** trên toàn bộ kịch bản. Kiểm sau từng chặng bằng `post_deploy_check.py --stage`: A **22/22**, B **31/31**, C đủ bộ **38/38**; `CheckSepoliaDeployment` (mô phỏng) qua; chạy lại cả ba chặng với `LS_SALT_VERSION=v2` cho địa chỉ và `poolId` mới, 38/38.

| # | Phá hoại cố ý | Hành vi thật (mã thoát, đã đếm block) |
|---|---|---|
| X1 | chạy chặng B khi chặng A chưa chạy | wrapper dừng **trước khi gọi forge**: "needs the manifest of stage A", mã 6, 0 block. Ở mức script (không có `LS_PREV_*`): `ManifestMissing`; không có `LS_STAGE`: `StageRequired`. |
| X2 | sửa manifest chặng A: adapter không có mã / là hợp đồng khác / ví ký khác | mô phỏng dừng với `MissingCode` / `PrevCheckFailed` / `ManifestMismatch`, wrapper mã 10, 0 block, không ghi `manifest-B.json`. |
| X3 | một tài khoản khác khởi tạo pool trước với `sqrtPriceX96 = 2^96` (giá thô 1:1, lệch xa oracle), rồi chạy chặng C | script dừng ở `slot0`: "STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3 (không tiếp tục)", mã 10, 0 block, không có `manifest-C.json`. Snapshot được hoàn lại; chặng C chạy đúng sau đó. |
| X4 | gõ sai chuỗi xác nhận: `APPROVE-B-1`, chữ thường, để trống, chuỗi của chặng khác | "NOTHING was sent", mã 5, 0 block (cả bốn kiểu). |
| X5 | chạy lại chặng đã xong | A và B: **cố ý không làm gì**: kiểm lại trên chuỗi, in "nothing to sign", mã 0, giữ nguyên manifest, 0 block (không cần gõ xác nhận). C: dừng ở pool đã khởi tạo (như X3), mã 10, 0 block. |
| X0 | `GAS_PRICE_CAP_GWEI=0` | `GasPriceAboveCap`, mã 10, 0 block. |
| X6 | `LS_GAS_BUDGET_ETH` rất nhỏ (chi phí tối đa vượt ngân sách) | wrapper dừng **trước** ô xác nhận, mã 17, 0 block, không có manifest; bảng vẫn ghi `source: node`. Wrapper cũ (trước sửa) với cùng kịch bản đi tới ô xác nhận (mã 5 vì gõ sai) chứ không dừng. Chạy lại chặng đã xong giữ nguyên `stage-A-node-gas.json` của lần chạy gốc. |
| O | tham số: không có tham số; chặng lạ; trộn `--local-fork` với `--account`; `--out` trong repo; chế độ thật không có terminal; `--yes`; `--force` | cả bảy bị từ chối, mã 2; `--out` trong repo bị từ chối **trước khi tạo thư mục**. Không có cờ nào bỏ qua xác nhận. |

Lỗi tìm được khi diễn tập lần đầu (đã sửa trong wrapper, nêu để Owner biết): (1) wrapper tạo thư mục `--out` rồi mới kiểm có nằm trong repo; (2) forge để nguyên file dry-run cũ khi lần chạy không gửi gì, nên chặng đã xong từng hiện **bảng cũ** và đòi xác nhận.
Nay wrapper xóa file `broadcast/.../dry-run/run-latest.json` (file sinh ra, bị git bỏ qua) trước khi mô phỏng và chỉ nhận bản ghi có `timestamp` không cũ hơn lúc bắt đầu; không dựng được bảng thì **từ chối ký mù** (mã 11).

Quy tắc chung của cả ba chặng (đã cài và đã thử trên fork, trừ những điểm ghi rõ):

- Trạng thái chặng trước đọc từ manifest NGOÀI repo **và** kiểm lại trên chuỗi (có code, getter khớp, `maxAge` 7200, mặt nạ hook, giá oracle đọc được), so với địa chỉ CREATE2 tính lại, phiên bản salt và ví ký; thiếu hoặc lệch thì DỪNG.
- Mỗi chặng in "bảng giao dịch chờ ký" (đích, hàm, tham số, giới hạn gas từng giao dịch kèm nguồn là node, tổng, giá gas, chi phí tối đa so với ngân sách) và đòi gõ lại đúng MỘT chuỗi xác nhận (`APPROVE-<chặng>-<chainId>`, một lần thử) trước khi gọi bộ ký. Không có cờ bỏ qua ở chế độ thật; Ctrl+C chỉ là phanh phụ.
- Script không đọc khóa từ biến môi trường hay file: người ký đến từ cờ `--account <tên keystore>` (Owner gõ mật khẩu); dry-run dùng `--unlocked --sender` của Anvil loopback.

**Chưa thử (nói thẳng):** đường `--account` thật, gồm ô hỏi mật khẩu keystore khi đầu ra `forge` đi qua ống lọc của wrapper (kiểm cần tạo keystore, việc này bị cấm ở phần C); cờ `--sender` đi cùng `--account` trên Sepolia thật; lỗi giữa chừng thật trong một chặng (chỉ suy ra từ mã: hợp đồng đã có code bị bỏ qua);
giá gas lúc gửi khác giá lúc mô phỏng (`GAS_PRICE_CAP_GWEI` chỉ kiểm lúc mô phỏng); **gas của mạng thật**: diễn tập chỉ chứng minh cơ chế lấy gas từ node, chưa có lần ký thật nào dùng nó (số thật chỉ có ở phép đo chỉ-đọc, mục 4); `forge` hỏi node lại lúc gửi nên giới hạn gửi có thể lệch vài phần trăm so với bảng; đường `--account` thật cùng `--skip-simulation` chưa chạy.
