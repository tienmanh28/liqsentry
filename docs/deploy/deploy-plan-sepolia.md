# Kế hoạch deploy Sepolia (P7-3b Phần A) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là kế hoạch kỹ thuật do cùng họ mô hình đã viết mã soạn ra (self-review), **không phải review độc lập**.
Tài liệu này chuẩn bị và chạy thử (dry-run) trên Anvil fork; **chưa deploy gì lên Sepolia thật**. Lần chạy thật là việc của Owner ở P7-4,
từng hành động một. Trạng thái tối đa của gate: PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Thứ tự deploy (một script, một người ký)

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
lần chạy thật (P7-4) Owner dùng keystore qua `--account` và tự gõ mật khẩu; dry-run dùng Anvil `--unlocked --sender <địa chỉ dev công khai của Anvil>`.
Không có khóa trong bất kỳ file nào. `--broadcast` chỉ trỏ tới `127.0.0.1` trong P7-3b.

## 4. Địa chỉ đầu vào và giới hạn gas

- Địa chỉ Chainlink ETH/USD, PoolManager, PositionManager, Permit2 **chỉ** nằm ở `docs/deploy/sepolia-sources.md` (kèm nguồn). Runner `script/sepolia/` trích chúng
  từ file đó lúc chạy rồi truyền vào script bằng biến môi trường `LS_*`; script không chứa địa chỉ nào ngoài bộ deploy CREATE2 chuẩn và tự kiểm mọi thứ on-chain (bước 0).
- File thực thi: `script/sepolia/DeploySepolia.s.sol` (deploy), `script/sepolia/CheckSepoliaDeployment.s.sol` (kiểm đọc-only + swap mô phỏng, **không bao giờ** `startBroadcast`),
  `script/sepolia/addresses_env.sh` (trích `LS_*` từ `sepolia-sources.md`, mỗi nhãn phải khớp đúng 1 dòng), `script/sepolia/dry_run.sh` (dry-run trên Anvil fork),
  `script/sepolia/ForkCheckMaxAge.s.sol` + `script/sepolia/fork_check.sh` (kiểm maxAge 7200 trên feed Chainlink thật, mục 8).
- `GAS_PRICE_CAP_GWEI` (mặc định 5) là điều kiện dừng: nếu `tx.gasprice` lúc mô phỏng cao hơn thì script revert `GasPriceAboveCap` trước mọi giao dịch (đã thử: cap 0 → revert,
  0 block được đào). Giới hạn: đây là giá lúc mô phỏng (`eth_gasPrice` của node; trên fork lúc chạy thử là 1 gwei, `1000000008` wei); giá thật lúc gửi có thể khác.

### Gas từng bước (đo từ receipt của lần dry-run trên Anvil fork Sepolia; 11 giao dịch)

| Bước | Giao dịch | gasUsed |
|---|---|---|
| MockWETH (solmate `MockERC20`) | 1 | 713 389 |
| MockUSDC | 1 | 691 243 |
| `ChainlinkOracleAdapter` | 1 | 328 940 |
| `LiqSentryHook` (CREATE2 đã đào salt) | 1 | 1 108 401 |
| `mint` hai token giả | 2 | 68 098 + 68 178 |
| `approve` + `Permit2.approve` cho hai token | 4 | 45 877 + 47 626 + 45 925 + 47 674 |
| `multicall` (initializePool + MINT_POSITION + SETTLE_PAIR) | 1 | 468 973 |
| **Tổng** | **11** | **3 634 324** |

Chi phí ước tính = gas × giá gas: ≈ 0,0036 ETH ở 1 gwei, ≈ 0,0182 ETH ở mức trần 5 gwei (chỉ là phép nhân; không có đo trên Sepolia thật).
Gas in trong script (`gas(simulation)`) là độ lệch `gasleft()` trong mô phỏng, không phải gas receipt; số có giá trị là bảng trên.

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

Manifest thật (dry-run) nằm ở `~/liqsentry-clean-checks/p7/p7-3b/dryrun/` và **không vào Git**. Sau lần chạy thật ở P7-4, địa chỉ thật sẽ được ghi vào tài liệu có nguồn do Owner duyệt.

## 6. Kết quả dry-run trên Anvil fork và những điều dry-run đã phát hiện

Chạy `script/sepolia/dry_run.sh` (Anvil fork của Sepolia, `--chain-id 11155111`, cổng loopback tự chọn, URL RPC không vào log; mọi `--broadcast` chỉ tới `127.0.0.1`):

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

- Dry-run (an toàn, chỉ Anvil fork cục bộ): `script/sepolia/dry_run.sh` (cần biến `LIQSENTRY_SEPOLIA_RPC_URL`; tự chọn cổng; log vào `~/liqsentry-clean-checks/p7/p7-3b/dryrun/`).
- Lần chạy thật là việc của Owner ở P7-4, **không chạy ở P7-3b**, từng hành động một: trước hết `forge script script/sepolia/DeploySepolia.s.sol:DeploySepolia` **không** có `--broadcast`
  (mô phỏng trên Sepolia thật, đọc-only), xem kết quả, rồi mới gửi với keystore `--account <tên>` (Owner tự gõ mật khẩu) và `--sender <địa chỉ ví>`. Không dùng `--private-key`, không đặt khóa trong biến môi trường.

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

## 10. Chia chặng (P7-3b Phần C) — BẢN NHÁP C0, sẽ cập nhật theo hành vi thật ở C1

Self-review, không phải review độc lập. Mục tiêu: thay "một mật khẩu, 11 giao dịch" bằng **3 chặng**; mỗi chặng là MỘT lệnh riêng, Owner chạy rồi kiểm xong mới chạy chặng sau.
Danh sách giao dịch T1–T11 là bảng thật ở `docs/deploy/CHECKLIST-P7-4.md` mục 3.0 (11 giao dịch, không phải 10); gas là số receipt đo ở dry-run Phần A (mục 4).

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

Gas dry-run theo chặng (Phần A, Anvil fork): A = 713 389 + 691 243 + 328 940 = 1 733 572; B = 1 108 401; C = 68 098 + 68 178 + 45 877 + 47 626 + 45 925 + 47 674 + 468 973 = 792 351; tổng 3 634 324.

Quy tắc chung của cả ba chặng (thiết kế C1, chưa chạy ở thời điểm viết bản nháp này):

- Trạng thái chặng trước đọc từ manifest NGOÀI repo **và** kiểm lại trên chuỗi (có code, tham số getter khớp) trước khi chặng sau gửi bất kỳ giao dịch nào; thiếu hoặc lệch thì DỪNG.
- Mỗi chặng in "bảng giao dịch sắp gửi" (đích, hàm, tham số, gas ước tính, tổng) và đòi gõ lại đúng MỘT chuỗi xác nhận (`APPROVE-<chặng>-<chainId>`) trước khi gọi bộ ký. Không có cờ bỏ qua ở chế độ thật; Ctrl+C chỉ là phanh phụ.
- Script không đọc khóa từ biến môi trường hay file: người ký đến từ cờ `--account <tên keystore>` (Owner gõ mật khẩu); dry-run dùng `--unlocked --sender` của Anvil loopback.
