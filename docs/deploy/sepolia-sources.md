# Nguồn địa chỉ Sepolia (P7-3a, S1) — chỉ đọc, KHÔNG phải đặc tả

Tài liệu này ghi NGUỒN và kết quả xác nhận on-chain cho địa chỉ dùng ở P7-3b. Nguồn sự thật vẫn là
`LIQSENTRY_MASTER_SPEC.md` (§8.2, bảng xác minh quanh dòng "Chainlink ETH/USD proxy"). Không có địa chỉ
nào dưới đây nằm trong `src/`; chúng chỉ được đưa vào script deploy ở P7-3b sau khi Owner duyệt.

- Ngày lấy nguồn và đọc chuỗi: **2026-12-02** (UTC; block Sepolia mới nhất lúc đọc có timestamp 1796211456).
- Chain: Ethereum Sepolia, chain id 11155111 (`eth_chainId` = 0xaa36a7).
- Mọi lệnh gọi RPC là `eth_call`/`eth_getCode`/`eth_getBlockByNumber` chỉ-đọc tới RPC công khai.
  URL RPC không được ghi ở đây. Log thô: `~/liqsentry-clean-checks/p7/p7-3a/s6-onchain-sepolia.log` (ngoài repo).

## 1. Chainlink ETH/USD trên Sepolia

| Trường | Giá trị | Nguồn / xác nhận |
|---|---|---|
| Proxy | `0x694AA1769357215DE4FAC081bf1f309aDC325306` | Trang địa chỉ Data Feeds, https://docs.chain.link/data-feeds/price-feeds/addresses (dữ liệu nhúng trong trang, mục ETH / USD, đọc 2026-12-02); khớp danh mục `https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia.json` (mục `path: eth-usd`) |
| Aggregator (theo nguồn) | `0x719E22E3D4b690E5d96cCb40619180B5427F14AE` | Cùng hai nguồn trên; **khớp** `proxy.aggregator()` on-chain |
| Heartbeat | 3600 s | Cùng hai nguồn (trường `heartbeat`); không đọc được từ proxy on-chain (cấu hình off-chain) |
| Deviation threshold | 1 (đơn vị: %, theo trường `threshold`) | Cùng hai nguồn; không đọc được từ proxy on-chain |
| `decimals()` | 8 | on-chain; khớp nguồn |
| `description()` | "ETH / USD" | on-chain |
| `version()` | 4 | on-chain |
| `phaseId()` | 1 | on-chain |
| Code size proxy | 6992 byte | `eth_getCode` |
| `latestRoundData()` lúc đọc | answer 166585097818 (= 1665.85 USD ở 8 chữ số), updatedAt 1796209380 (cách block mới nhất 2076 s, nhỏ hơn heartbeat), roundId 18446744073709589721 (= 2^64 + 38105, phase 1) | on-chain |

Điểm cần biết:

- Danh mục Chainlink còn một mục ETH / USD thứ hai (`path: eth-usd-nops`, proxy `0xD9d6f482B88C43B256fD481826890dffC8544B13`)
  đánh dấu `hidden: true`, không xuất hiện trên trang docs. On-chain nó cũng trả "ETH / USD". **Không dùng**:
  không phải feed được công bố.
- Một công cụ tìm kiếm trả về địa chỉ `0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43` trong ví dụ của docs; on-chain nó là
  "BTC / USD", không phải ETH/USD. Không dùng.
- Trang `https://data.chain.link/feeds/ethereum/testnet-sepolia/eth-usd` trả HTTP 429 (hai lần, cách nhau vài giây): heartbeat
  và deviation **CHƯA XÁC NHẬN qua trang đó**; giá trị trên lấy từ trang địa chỉ docs và danh mục feed. Đo thực tế ở S2
  (`docs/measurements/`) là cách kiểm chéo heartbeat quan sát được.
- `expectedDecimals = 8` đã xác nhận on-chain. `answeredInRound`/`startedAt` không dùng (xem adapter).

## 2. Uniswap v4 trên Sepolia

Nguồn: https://docs.uniswap.org/contracts/v4/deployments (chuyển hướng tới
`https://developers.uniswap.org/llms.mdx/docs/protocols/v4/deployments`), mục "Testnet Deployments" → "Sepolia: 11155111",
đọc 2026-12-02. Trang không ghi block số hay ghi chú cho Sepolia.

| Hợp đồng | Địa chỉ (đúng như trang in) | Code (byte) | Tự kiểm on-chain |
|---|---|---|---|
| PoolManager | `0xE03A1074c86CFeDd5C142C4F04F1a1536e203543` | 24009 | — |
| PositionManager | `0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4` | 23877 | `poolManager()` = PoolManager ✔; `permit2()` = Permit2 ✔ |
| Universal Router 2.1.2 | `0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3` | 24380 | `poolManager()` = PoolManager ✔ |
| Quoter (V4Quoter) | `0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244` | 6118 | `poolManager()` = PoolManager ✔ |
| StateView | `0xe1dd9c3fa50edb962e442f60dfbc432e24537e4c` | 3531 | `poolManager()` = PoolManager ✔ |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | 9152 | — |

Trang còn in các hàng không dùng ở P7-3b, có code on-chain, ghi để tránh nhầm:

| Hợp đồng | Địa chỉ | Code (byte) | Ghi chú |
|---|---|---|---|
| Universal Router (không nhãn phiên bản) | `0x3A9D48AB9751398BbFa63ad67599Bb04e4BdF98b` | 19540 | `poolManager()` = PoolManager. Master Spec (bảng xác minh, dòng "Universal Router 2.1.2") nói **không dùng** |
| Universal Router 2.1.1 | `0x7dfd4f31be6814d2906bde155c3e1b146eac1468` | 24546 | `poolManager()` = PoolManager. Master Spec: không dùng thay 2.1.2 |
| ReservesLens | `0x0000001b173C3bbF3984D417d8614E3eed34865B` | 14142 | không dùng |
| PoolSwapTest | `0x9b6b46e2c869aa39918db7f52f5557fe577b6eee` | 6950 | không dùng |
| PoolModifyLiquidityTest | `0x0c478023803a644c94c4ce1c1e7b9a087e411b0a` | 6050 | không dùng |

## 2b. Tham chiếu mainnet (CHỈ để đo ở S2, không deploy, không dùng trong contract)

| Trường | Giá trị | Nguồn / xác nhận |
|---|---|---|
| Proxy ETH / USD, Ethereum mainnet | `0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419` | Trang https://docs.chain.link/data-feeds/price-feeds/addresses (dữ liệu nhúng, mục ETH / USD, `path: eth-usd`) và `https://reference-data-directory.vercel.app/feeds-mainnet.json`, đọc 2026-12-02 |
| Aggregator (theo nguồn) | `0x7d4E742018fb52E48b08BE73d041C18B21de6Fb5` | **khớp** `proxy.aggregator()` on-chain |
| Heartbeat / deviation | 3600 s / 0.5 % | cùng hai nguồn |
| On-chain | `decimals()` = 8, `description()` = "ETH / USD", `version()` = 6, `phaseId()` = 7, code 9571 byte | `eth_call`/`eth_getCode`, chain id 1 |

Danh mục còn các mục ETH / USD khác (`eth-usd-svr`, `eth-usd-shared-svr`: biến thể SVR); không dùng. Chọn mục `path: eth-usd`
(không hậu tố SVR), cũng là mục có trong trang địa chỉ docs. Trang `data.chain.link` không đọc được (HTTP 429) nên địa chỉ này
**chưa được xác nhận từ trang đó**; đây chỉ là feed tham chiếu cho phép đo, không ảnh hưởng địa chỉ dùng cho deploy.

## 3. CHƯA XÁC NHẬN / giới hạn

- Heartbeat 3600 s và deviation 1 %: chỉ từ nguồn (docs + danh mục), chưa qua trang `data.chain.link` (429) và không
  kiểm được on-chain. Phép đo S2 chỉ kiểm chéo heartbeat gián tiếp.
- Địa chỉ khớp nguồn chính thức và các getter tự khớp, nhưng **bytecode/source verify chưa so với repo Uniswap**
  (đó là việc của bảng xác minh trong Master Spec, ngoài phạm vi S1).
- Địa chỉ trong `deployments.json` của Uniswap chưa được đọc; bảng trên chỉ từ trang deployments.
- Không chứng minh 1 MockUSDC = 1 USD (TH-020).
