# Kế hoạch deploy Sepolia (P7-3b Phần A) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là kế hoạch kỹ thuật do cùng họ mô hình đã viết mã soạn ra (self-review), **không phải review độc lập**.
Tài liệu này chuẩn bị và chạy thử (dry-run) trên Anvil fork; **chưa deploy gì lên Sepolia thật**. Lần chạy thật là việc của Owner ở P7-4,
từng hành động một. Trạng thái tối đa của gate: PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Thứ tự deploy (một script, một người ký)

0. Kiểm đọc-only trước mọi giao dịch: `chainid == 11155111`; feed có code, `decimals() == 8`, `description() == "ETH / USD"`; bộ deploy CREATE2 chuẩn,
   PoolManager, PositionManager, Permit2 có code; `PositionManager.poolManager()` và `.permit2()` khớp; `tx.gasprice <= GAS_PRICE_CAP_GWEI`.
1. Tính trước địa chỉ của 4 hợp đồng (đều qua bộ deploy CREATE2 chuẩn, salt cố định theo `LS_SALT_VERSION`, mặc định `v1`) và đào salt của hook bằng
   `HookMiner` của v4-periphery (không thêm dependency): địa chỉ hook phải có `addr & 0x3FFF == 0x0080` (chỉ beforeSwap).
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
- `GAS_PRICE_CAP_GWEI` (mặc định 5) là điều kiện dừng. Gas ước tính từng bước: bổ sung ở G2 sau khi chạy dry-run.

## 5. Manifest (ghi NGOÀI repo)

Script in manifest JSON ra stdout (đánh dấu `LS_MANIFEST_JSON`); runner chụp vào `~/liqsentry-clean-checks/` (`foundry.toml` đóng băng, không có quyền ghi file).
Lược đồ `liqsentry-p7-deploy-manifest/1`: `chainId`, `forkBlock`, `sender`, `saltVersion`, `contracts{mockWeth,mockUsdc,adapter,hook}`, `salts`, `uniswap{poolManager,positionManager,permit2}`,
`feed`, `parameters{maxAge,maxDeviationBps,expectedDecimals,tickSpacing,fee}`, `pool{poolId,currency0,currency1,wethIsCurrency0,sqrtPriceX96,tickLower,tickUpper,liquidity,tokenId}`,
`oracle{answer,price18,updatedAt}`, `gas{bước:số}`. Trong tài liệu chỉ có mẫu địa chỉ giả; manifest thật không vào Git.
