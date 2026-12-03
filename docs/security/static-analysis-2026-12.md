# Phân tích tĩnh `src/tradeguard` bằng Slither (P7-3a, p7-19) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là kết quả của cùng họ mô hình đã viết mã (self-review), **không phải review độc lập**. Phân tích tĩnh không chứng minh
mã đúng: "không thấy" nghĩa là các detector của công cụ không báo, không phải bằng chứng không có lỗi.
Trạng thái tối đa của gate P7-3a là PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Vì sao Slither, không phải Aderyn

- Gate P7-3a ban đầu dự kiến chạy Aderyn. Aderyn **đã bị archive (retired)**: repo ở trạng thái archived, README ghi
  công cụ không còn được duy trì, installer chính thức không còn cài được, bản phát hành không còn binary. Chi tiết và lệnh đã
  chạy ở `~/liqsentry-clean-checks/p7/p7-3a/s8-aderyn.log` (ngoài repo).
- Owner quyết định (02/12/2026): **không** cài Rust, **không** build Aderyn từ source; thay bằng Slither.
- Đây là **thay thế, không phải so sánh tương đương**. Hai công cụ có bộ detector và cách phân tích khác nhau; không có kết quả
  Aderyn nào để đối chiếu, nên tài liệu này không nói gì về việc Aderyn sẽ thấy hay không thấy điều gì.

## 2. Công cụ, phiên bản, lệnh

| Mục | Giá trị |
|---|---|
| Slither | 0.11.6 (102 detector) |
| solc | 0.8.26+commit.8a97fa7a (`.tools/solc-0.8.26`, gọi trực tiếp; KHÔNG `forge build`/`forge clean`) |
| Mã nguồn | HEAD `7a62b0f`, cây làm việc sạch (`git status` rỗng trước và sau khi chạy) |
| Cấu hình Slither của repo | **không có** (không có `slither.config.json`); dùng các cờ dưới đây, cùng thông số biên dịch với `foundry.toml` cho `src/tradeguard/**` (solc 0.8.26, cancun, optimizer_runs 200) |
| Giới hạn tài nguyên | `ulimit -v 4600000`, `nice -n 10`, `timeout 900` |

Ba lệnh (một lệnh cho mỗi file gốc; thư viện và interface được kéo vào bằng `import`):

```bash
slither src/tradeguard/<FILE> \
  --compile-force-framework solc --solc .tools/solc-0.8.26 \
  --solc-remaps "@uniswap/v4-core/=lib/v4-periphery/lib/v4-core/" \
  --solc-args "--via-ir --optimize --optimize-runs 200 --evm-version cancun --allow-paths ." \
  --filter-paths '(^|/)(lib|test|script)/' --json <OUT>.json
# <FILE> = LiqSentryHook.sol | oracle/ChainlinkOracleAdapter.sol | oracle/MockPriceOracleAdapter.sol
```

Lưu ý trung thực: cờ `--via-ir` được truyền cho Slither nhưng **không có mặt** trong lệnh solc mà Slither dựng (đã đếm trong log);
phân tích dựa trên AST nên kết quả không phụ thuộc đường biên dịch IR. Mã thoát của cả ba lần chạy là 255 (Slither dùng mã
này khi có kết quả). Log và JSON nằm ngoài repo: `~/liqsentry-clean-checks/p7/p7-3a/s8b-slither-*`.

## 3. Phạm vi

| File trong `src/tradeguard` | Được phân tích trong lần chạy |
|---|---|
| `LiqSentryHook.sol` | hook (29 contract trong đơn vị biên dịch) |
| `libraries/DeviationMath.sol`, `FeePolicy.sol`, `PriceMath.sol` | hook (qua import); `PriceMath` còn nằm trong hai lần chạy adapter |
| `interfaces/IPriceOracle.sol` | cả ba (interface, không có mã chạy) |
| `interfaces/IAggregatorV3Minimal.sol` | adapter Chainlink (interface) |
| `oracle/ChainlinkOracleAdapter.sol` | adapter (8 contract) |
| `oracle/MockPriceOracleAdapter.sol` | mock (7 contract) |

Không nằm trong phạm vi: các thư mục khác của `src/`, `lib/`, `test/`, `script/` (bị lọc), mã web/SDK/indexer.

## 4. Kết quả: 8 kết quả, 0 Critical/High

Phân bố theo impact của Slither: Medium 2, Low 2, Informational 4. Không có kết quả Critical hoặc High nên không phải dừng.
Không sửa dòng mã nào.

| # | Detector (impact / confidence) | file:dòng | Phân loại | Lý do |
|---|---|---|---|---|
| H-1 | unused-return (Medium / Medium) | `LiqSentryHook.sol:152` (`(o18,) = oracle.latestPrice18(maxAge)`) | **THẬT, có chủ ý, đã ghi nhận (LIM-11 / I-02)** | Giá trị trả về thứ hai là `updatedAt` và hook đúng là bỏ nó. Hook không tự kiểm độ tươi; nó truyền `maxAge` cho oracle và oracle revert nếu quá hạn. Master Spec LIM-11: hook tin adapter, mọi adapter phải qua suite độ tươi. Cơ chế, người chịu trách nhiệm và test: xem đoạn "H-1 chi tiết" ngay dưới bảng. **Rủi ro còn lại:** một adapter thứ hai không kiểm độ tươi sẽ không được hook bù; LIM-11 đã yêu cầu xem lại khi có nhiều adapter |
| H-2 | unused-return (Medium / Medium) | `LiqSentryHook.sol:153` (`(sqrtPriceX96,,,) = poolManager.getSlot0(...)`) | **FALSE POSITIVE** | `getSlot0` là hàm view trả `(sqrtPriceX96, tick, protocolFee, lpFee)`; không có cờ trạng thái nào để kiểm. Hook chỉ cần `sqrtPriceX96`; ba giá trị còn lại không tham gia quyết định, bỏ chúng không đổi hành vi an toàn |
| A-1 | timestamp (Low / Medium) | `oracle/ChainlinkOracleAdapter.sol:131,133` | **FALSE POSITIVE** | So sánh với `block.timestamp` chính là phép kiểm độ tươi (Spec §8.2.2). Sai lệch vài giây của người dựng block không đáng kể so với `maxAge` (đề xuất 7200 s). Thứ tự "tương lai trước, rồi mới trừ" được test ghim, nên không có underflow |
| A-2 | assembly (Info / High) | `oracle/ChainlinkOracleAdapter.sol:148-154` (`_readDecimals`) | **INFORMATIONAL (có chủ ý)** | `staticcall` thô chỉ chép 32 byte, tự kiểm `returndatasize == 32` và giá trị ≤ 255; thay `abi.decode` (panic) bằng lỗi có kiểu. Được ghim bởi các mutant M19/M20/M34 (Phần A) |
| A-3 | assembly (Info / High) | `oracle/ChainlinkOracleAdapter.sol:167-176` (`_readRound`) | **INFORMATIONAL (có chủ ý)** | `staticcall` thô chép đúng 160 byte, kiểm kích thước và `roundId`/`answeredInRound` vừa `uint80`. Được ghim bởi các mutant M11-M14 (Phần A). Khối `memory-safe` chỉ dùng vùng trên con trỏ bộ nhớ tự do |
| A-4 | naming-convention (Info / High) | `oracle/ChainlinkOracleAdapter.sol:79` (`SCALE`) | **INFORMATIONAL** | `private immutable` viết HOA như hằng số (quy ước của repo); không ảnh hưởng hành vi |
| A-5 | naming-convention (Info / High) | `oracle/ChainlinkOracleAdapter.sol:81` (`MAX_ANSWER`) | **INFORMATIONAL** | như A-4 |
| M-1 | timestamp (Low / Medium) | `oracle/MockPriceOracleAdapter.sol:68,69` | **FALSE POSITIVE** | Cùng phép kiểm độ tươi và cùng lý do như A-1; mock có cùng thứ tự kiểm |

Năm kết quả của adapter (A-1..A-5) trùng với phân loại ở bước S5 của Phần A (cùng detector, cùng vị trí); hai lần chạy cho cùng một tập.

### H-1 chi tiết: hook không tự kiểm độ tươi, nó giao cho oracle

- **Cách kiểm:** hook không đọc hay so sánh `updatedAt`. `beforeSwap` gọi `oracle.latestPrice18(maxAge)` với `maxAge` bất biến của chính hook
  (`LiqSentryHook.sol:69` khai báo, `:152` gọi). Nếu oracle revert (quá hạn, timestamp ở tương lai hoặc bằng 0, decimals sai, đọc feed lỗi) thì lỗi lan lên
  và swap không xảy ra: fail-closed. Thanh khoản rút ra không gọi oracle nên không bị chặn.
- **Ai chịu trách nhiệm `maxAge` hiệu lực:** với `ChainlinkOracleAdapter`, giới hạn tuổi là `min(maxAge của hook, maxAge của adapter)`
  (`ChainlinkOracleAdapter.sol:132`: `limit = callerMaxAge < maxAge ? callerMaxAge : maxAge`), tức bên chặt hơn thắng; adapter chỉ chặt hơn hook, không bao giờ lỏng hơn.
  Hook chịu trách nhiệm truyền đúng `maxAge` của nó; adapter chịu trách nhiệm thực thi kiểm tra và trần của chính nó; việc đặt hai giá trị **bằng nhau** khi deploy là
  của Owner/P7-3b (Owner đã duyệt 7200 s cho cả hai).
- **Test hook-level chứng minh swap bị chặn khi oracle cũ** (swap đi qua UniversalRouter, PoolManager rồi hook; `expectSwapRevert` kiểm lỗi hook bọc đúng và trạng thái pool/tài khoản không đổi):
  - `test/tradeguard/LiqSentryHook.t.sol` → `test_oracleInvalid_everyTypedError_blocksSwap_bothOrdersBothModes` (bước "stale after warp" mong đợi `StaleOraclePrice`, dòng 472);
  - `test/tradeguard/TradeGuardLifecycle.t.sol` → `test_staleOracle_blocksSwap_butDecreaseCollectBurnSucceed_bothOrders` (`StaleOraclePrice` ở dòng 124);
  - `test/tradeguard/ChainlinkOracleAdapterHook.t.sol` → `test_hook_withChainlinkAdapter_fresh_stale_broken_bothOrders` (bytecode adapter Chainlink thật đặt dưới hook; feed cũ `maxAge + 1` chặn swap);
  - biên: `test/tradeguard/LiqSentryHook.t.sol` → `test_oracleStale_ageEqualToMaxAge_stillTrades` (tuổi đúng bằng `maxAge` vẫn giao dịch).
- **Giới hạn của bằng chứng:** trong các test hook-level, `maxAge` của hook và của adapter đều bằng `MAX_AGE = 3600` (fixture), nên phép `min` không được phân biệt ở mức hook.
  Trần của adapter và "bên chặt hơn thắng" được ghim ở mức adapter: `test/tradeguard/ChainlinkOracleAdapter.t.sol` → `test_adapterMaxAge_isACeiling_onALaxerCaller` (dòng 335) và
  `test_callerMaxAge_stricterCallerWins` (dòng 346). Quy tắc "hai giá trị bằng nhau" của P7-3b khiến trường hợp lệch nhau không xuất hiện khi deploy.

## 5. Giới hạn của tài liệu này

- Slither là công cụ phát hiện theo mẫu; 102 detector không phủ logic nghiệp vụ (độ lệch giá, bậc phí, quy đổi decimals). Phần đó
  dựa vào bộ test và mutation của repo, không phải vào tài liệu này.
- Phân loại do cùng họ mô hình thực hiện, chưa qua người đọc độc lập.
- H-1 là điểm duy nhất mang rủi ro còn lại thật sự (phụ thuộc vào việc mọi adapter đều kiểm độ tươi); nó đã nằm trong LIM-11,
  nhưng Owner nên nhớ nó khi có adapter thứ hai.
- Không có đối chiếu với Aderyn (xem mục 1).
- Không có kết quả nào được dùng để sửa mã; hook, adapter, interface và mock không đổi trong gate này.
