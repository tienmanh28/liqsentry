# ChainlinkOracleAdapter: ghi chú triển khai Sepolia (P7-3a, S5) — KHÔNG phải đặc tả

Tài liệu này chuẩn bị cho P7-3b. Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md` (§8.2 và bảng xác minh);
nếu mâu thuẫn thì Master Spec và chỉ thị mới nhất của Owner thắng. Chưa có gì được deploy, không có script deploy,
không có salt CREATE2, không có địa chỉ LiqSentry thật. Mọi giá trị "đề xuất" dưới đây là đề xuất, chưa được Owner duyệt.
Đây là kết quả self-review của cùng họ mô hình, không phải review độc lập; trạng thái tối đa là PASS_CANDIDATE.

Tài liệu liên quan:
- `docs/deploy/sepolia-sources.md`: địa chỉ feed và Uniswap, nguồn, kiểm tra on-chain (địa chỉ chỉ nằm ở đó).
- `docs/measurements/oracle-sepolia-2026-12.md`: số đo heartbeat/độ nhảy làm căn cứ cho `maxAge` và M.

## 1. Adapter làm gì

`src/tradeguard/oracle/ChainlinkOracleAdapter.sol` triển khai `IPriceOracle` trên một proxy Chainlink AggregatorV3 (ETH/USD).

- Trả `price18 = answer * 10^(18 - decimals)` (USD trên một ETH, nhân 1e18) cùng `updatedAt`. Với feed 8 chữ số, hệ số là 1e10, chính xác, không làm tròn.
- Base = WETH, quote = MockUSDC. Coi USD là MockUSDC là **giả định demo** (1 MockUSDC = 1 USD, Spec §4.1, TH-020): MockUSDC mint tự do, không có
  giá trị USD thật. Hook tự quy đổi theo decimals thật của hai token (`priceScale = 10^(18 + wethDecimals - quoteDecimals)`); adapter không xử lý decimals của token.
- Bất biến hoàn toàn: `feed`, `expectedDecimals`, `maxAge`, `baseToken`, `quoteToken` đều `immutable`. Không owner, không setter, không nâng cấp,
  không storage, không giá dự phòng (không "last good", không spot của pool).
- Fail-closed: mọi vấn đề đọc đều revert bằng lỗi có kiểu; hook biến revert đó thành swap bị chặn. Thanh khoản rút ra (LP exit) không gọi oracle.

### Thứ tự kiểm tra khi đọc `latestPrice18(callerMaxAge)`

| # | Kiểm tra | Lỗi |
|---|---|---|
| 1 | `callerMaxAge > 0` | `InvalidMaxAge` |
| 2 | `latestRoundData()` gọi thành công, trả đúng 5 word, `roundId`/`answeredInRound` vừa uint80 | `OracleReadFailed(selector)` |
| 3 | `answer > 0` (trước mọi ép kiểu) | `BadOraclePrice(answer)` |
| 4 | `updatedAt != 0` | `NoOracleTimestamp` |
| 5 | `updatedAt <= block.timestamp` (kiểm trước phép trừ) | `FutureOracleTimestamp` |
| 6 | `block.timestamp - updatedAt <= min(callerMaxAge, maxAge của adapter)`; tuổi đúng bằng giới hạn vẫn là tươi | `StaleOraclePrice(updatedAt, now, limit)` |
| 7 | `decimals()` đọc lại và bằng `expectedDecimals` | `OracleReadFailed(decimals)` / `OracleDecimalsMismatch` |
| 8 | `answer <= P_MAX / 10^(18 - decimals)` (kiểm trước khi nhân) | `OraclePriceOverflow` |

Cố ý KHÔNG kiểm `answeredInRound >= roundId` (đã deprecated ở upstream, không phải điều kiện phổ quát, Spec §6.8.3) và `startedAt` (không dùng).
Đọc bằng `staticcall` thô: trả lời ngắn, dài, rỗng (không có code) hay revert đều fail-closed với lỗi có kiểu thay vì panic của `abi.decode`.

### Điều adapter KHÔNG bảo đảm (LIM-04, TH-019)

- Adapter tin proxy Chainlink ở `feed` và bên vận hành nó: chủ proxy có thể trỏ lại sang aggregator khác, các node ký giá trị trả về.
  Địa chỉ adapter bất biến không loại bỏ niềm tin này. Kiểm tra decimals mỗi lần đọc chỉ chặn việc đổi thang đo, không chặn giá sai.
- Tươi không có nghĩa là đúng: một giá dương, đúng định dạng, còn hạn nhưng SAI vẫn qua mọi kiểm tra ở đây; TradeGuard khi đó bảo vệ theo tham chiếu sai (Spec §8.2.2).
- Hook bỏ `updatedAt` (I-02, LIM-11): độ tươi chỉ được kiểm ở adapter.

## 2. Tham số constructor của adapter

`constructor(address feed_, uint8 expectedDecimals_, uint256 maxAge_, address base_, address quote_)`

| Tham số | Giá trị cho P7-3b | Nguồn / trạng thái |
|---|---|---|
| `feed_` | proxy ETH/USD Sepolia | `docs/deploy/sepolia-sources.md` mục 1 (docs Chainlink + danh mục feed, khớp on-chain). Không dùng biến thể "nops" ẩn, không dùng SVR. Phải đọc lại on-chain ngay trước deploy |
| `expectedDecimals_` | 8 | đã xác nhận on-chain ở S1 (`decimals()` = 8); constructor tự đọc lại và revert nếu lệch |
| `maxAge_` | **đề xuất 7200 s** (2 × heartbeat 3600 s) | `docs/measurements/oracle-sepolia-2026-12.md` mục 4: khoảng cách lớn nhất quan sát 3708 s, 0 khoảng cách > 2 × heartbeat. **Owner quyết định ở P7-3b** |
| `base_` | WETH (18 decimals) | token của fixture P7-3b; chưa có địa chỉ |
| `quote_` | MockUSDC (6 decimals) | token của fixture P7-3b; chưa có địa chỉ |

Constructor revert nếu: `feed/base/quote == 0` hoặc `base == quote` (`InvalidOracleConfig`); `maxAge == 0` (`InvalidMaxAge`);
`expectedDecimals > 18` (`DecimalsUnsupported`); feed không có code (`FeedHasNoCode`); `decimals()` đọc được khác `expectedDecimals_` (`OracleDecimalsMismatch`).
Constructor KHÔNG kiểm có code ở `base_`/`quote_` và không kiểm `description()` của feed: hai việc đó thuộc kiểm tra trước/sau deploy (mục 4).

### Quan hệ với tham số của hook (`LiqSentryHook`)

`constructor(poolManager_, oracle_, weth_, quoteToken_, tickSpacing_, maxAge_, maxDeviationBps_)`; hook cũng có `maxAge` bất biến riêng.

- `maxAge` của adapter là **TRẦN**: giới hạn hiệu lực = `min(maxAge hook, maxAge adapter)`. Adapter chỉ có thể chặt hơn hook, không bao giờ lỏng hơn.
- Ở P7-3b hai giá trị phải **BẰNG NHAU**. Nếu adapter < hook thì giá trị ghi ở hook gây hiểu lầm (thực tế chặt hơn); nếu adapter > hook thì trần của adapter vô hiệu.
  Bằng nhau thì kiểm tra sau deploy chỉ là một phép so sánh (mục 4).
- `maxDeviationBps` (M): **200 là mặc định chờ Owner**, chưa chốt. *Cập nhật P7-F5a (16/12/2026): **ĐÃ CHỐT**, Owner giữ M = 200 bps (18/11/2026, dòng TH-024 của `THREAT-MODEL.md` mục 6); hook Sepolia deploy ngày 03/12/2026 với M = 200 (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`). Đoạn dưới là lập luận lúc chưa chốt, giữ nguyên.* Phép đo cho thấy 200 nằm trên p99 độ nhảy giữa hai round của cả hai feed, nhưng đo đó KHÔNG phải
  kinh tế tấn công; TH-024 vẫn OPEN.
- Hook tự kiểm hướng: `oracle_.baseToken() == weth_` và `oracle_.quoteToken() == quoteToken_`, nếu không revert `OracleOrientationMismatch` (TH-017).
- `tickSpacing_` và cấu hình pool: theo kế hoạch P7-3b/Master Spec; tài liệu này không đặt giá trị.

## 3. Thứ tự triển khai dự kiến (suy ra từ constructor; chưa thực hiện)

1. Hai token (WETH 18, MockUSDC 6) có mặt trước: constructor hook gọi `decimals()` của cả hai.
2. Adapter: cần địa chỉ hai token và feed; constructor đọc feed ngay (cần code + `decimals()`).
3. Hook qua CREATE2 với salt đào bằng `HookMiner`: initcode của hook chứa **địa chỉ adapter** và mọi tham số constructor, nên địa chỉ adapter phải cuối cùng TRƯỚC khi đào salt;
   đổi bất kỳ tham số nào (kể cả `maxAge`, `maxDeviationBps`) thì phải đào lại. Địa chỉ hook phải mã hoá đúng `beforeSwap` (`uint160(hook) & 0x3fff == 0x0080`).
4. Khởi tạo pool với PoolKey có hook và `fee = DYNAMIC_FEE_FLAG`; sau đó kéo giá pool về gần oracle (mục 5).

Mỗi hành động ký/broadcast ở P7-3b cần Owner duyệt đúng hành động đó; tài liệu này không cấp quyền nào.

## 4. Kiểm tra chỉ-đọc sau deploy (đề xuất cho P7-3b)

- `adapter.feed()`, `expectedDecimals()`, `maxAge()`, `baseToken()`, `quoteToken()` khớp bảng tham số mục 2 và `sepolia-sources.md`.
- `hook.oracle()` = adapter; `hook.maxAge() == adapter.maxAge()`; `hook.weth()`/`hook.quoteToken()` = hai token; `hook.maxDeviationBps()` = giá trị Owner chốt.
- `adapter.latestPrice18(hook.maxAge())` không revert và `price18 / 1e10` bằng `answer` của `latestRoundData()` đọc cùng block.
- `description()` của feed là "ETH / USD" và `decimals()` = 8 (đọc lại ngay trước deploy; feed có thể đã đổi).
- Bytecode triển khai khớp source đã đóng băng (quy trình đóng băng bytecode, không thuộc P7-3a).

## 5. Rủi ro vận hành đã biết

- **Sepolia không có arbitrageur**: giá pool đứng yên khi ETH di chuyển (dịch chuyển 24 giờ: median 152,93 bps, p95 631,11 bps, 39,33 % cửa sổ vượt 200 bps).
  Swap worsening bị chặn đúng thiết kế khi lệch quá M, nhưng bản demo sẽ trông "hỏng" nếu không có script kéo giá pool về gần oracle (RUNBOOK R2-L3). Script đó thuộc P7-3b, chưa viết.
- **Feed testnet có thể ngừng cập nhật** (TH-018): adapter revert `StaleOraclePrice`, hook chặn swap, LP exit vẫn chạy. Đó là hành vi đúng, cần ghi rõ trong demo.
- **Heartbeat/deviation chỉ lấy từ docs + danh mục feed**, chưa xác nhận qua trang `data.chain.link` (HTTP 429 lúc kiểm). Phép đo S2 chỉ kiểm chéo heartbeat gián tiếp.
- **1 MockUSDC = 1 USD** chỉ là giả định fixture; không quảng bá token mock như USD thật.

## 6. Việc P7-3a KHÔNG làm

Không deploy, không ký, không broadcast; không script deploy; không đào salt; không đóng băng source; không sửa hook, adapter, interface, mock, suite test, CI, `verify.sh`,
migration, SDK, web, indexer (code có sẵn), Master Spec hay ADR; không chọn giá trị `maxAge`/M thay Owner.
