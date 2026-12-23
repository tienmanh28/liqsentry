# CHECKLIST P7-4 — deploy LiqSentry lên Sepolia, từng bước (dành cho Owner)
> **Ghi chú 16/12/2026:** các số dòng Master Spec trong tài liệu này tính theo bản Spec ngày 03/12/2026, nay đã dịch chuyển; tìm theo mã (P0-D06, FR-022, R2-L1…) thay vì số dòng. Trích dẫn bên trong giữ nguyên như bản ghi.

**Phạm vi.** Lần deploy thật đầu tiên lên Sepolia (testnet) của bộ demo P7-3b: token giả, adapter Chainlink ETH/USD, hook TradeGuard, một pool.
**Căn cứ.** `docs/deploy/deploy-plan-sepolia.md` (kế hoạch, tham số, gas), `docs/deploy/RUNBOOK-R2-L3.md` (khi pool đã bị khởi tạo/dời giá),
`docs/deploy/sepolia-sources.md` (địa chỉ tham chiếu có nguồn), `docs/deploy/freeze-manifest.md` (mã đóng băng), Master Spec (nguồn sự thật; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng).
**Trạng thái tài liệu.** Do model viết, tự rà (self-review), KHÔNG phải independent review. Viết ở P7-3b trước khi có lần ký thật; cập nhật ở P7-4b (03/12/2026) sau khi Owner đã chạy thật ba chặng A, B, C trên Sepolia. Mỗi bước ghi rõ
**[đã chạy thật trên Sepolia 03/12/2026]**, **[đã thử trên Anvil fork]** hoặc **[chưa thử]**; phần còn chưa từng chạy được liệt kê ở mục 10. Deploy chia **ba chặng A, B, C** (P7-3b phần C); mỗi chặng là một lệnh riêng, có bảng giao dịch chờ ký và một chuỗi xác nhận phải gõ lại. Trạng thái tối đa của việc này là PASS_CANDIDATE; chỉ Owner cấp PASS.

**Ai gõ lệnh.** Mọi lệnh **ký** do Owner tự gõ trong terminal của Owner và tự nhập mật khẩu keystore. AI không ký, không giữ khóa, không thấy mật khẩu.
Các lệnh chỉ đọc (mục 2, 4, 8) có thể nhờ AI chạy nếu Owner muốn.

**Cách đọc.** Mỗi bước có `Lệnh`, **Kết quả mong đợi** và **Nếu khác**. "Nếu khác" luôn nghĩa là **DỪNG**, chưa làm bước kế tiếp, ghi lại điều đã thấy.
Bước ký ghi **[KÝ] Owner duyệt trước khi ký**: dừng lại, đọc kỹ lệnh và con số, đánh dấu ô duyệt, rồi mới chạy.

---

## 0. Quy tắc không thương lượng

1. **Không bao giờ** dán khóa riêng, seed, mật khẩu keystore hay URL RPC vào chat, repo, `.env`, ghi chú hay ảnh chụp màn hình. Không dùng cờ đưa khóa riêng hoặc mật khẩu trên dòng lệnh,
   không dùng biến môi trường chứa khóa riêng hoặc mật khẩu keystore, không dùng file mật khẩu. Mật khẩu chỉ gõ tay ở ô hỏi của `forge`/`cast`.
2. URL RPC chỉ nằm trong biến môi trường `LIQSENTRY_SEPOLIA_RPC_URL` của terminal đang mở (đặt bằng `read -s`, mục 1.6); không `echo` nó, không đưa nó vào lệnh gõ trực tiếp.
3. Khóa API Etherscan chỉ nằm trong biến môi trường của terminal (mục 1.7), không vào file, không vào lịch sử lệnh.
4. Bằng chứng (log, manifest, kết quả kiểm) để **NGOÀI repo** ở `~/liqsentry-clean-checks/p7/p7-4/`. Quy tắc hash ở mục 7.1.
5. Rủi ro tiền thật bằng 0: token là token giả (mint công khai, miễn phí); thứ duy nhất mất đi là gas Sepolia (ETH testnet). Vẫn làm từng bước như thật.
6. **DỪNG ngay** khi: ổ đĩa trống dưới 3 GB; biến RPC chưa đặt hoặc chain id khác 11155111; mô phỏng lỗi; script báo pool đã khởi tạo; feed Chainlink cũ hơn 7200 giây;
   chi phí gas ước tính vượt ngân sách Owner đã duyệt; bất kỳ kết quả nào khác "Kết quả mong đợi".

---

## 1. Chuẩn bị (chưa ký, chưa gửi gì)

Mở **một** terminal duy nhất cho cả buổi và làm mọi bước trong đó (các biến chỉ sống trong terminal này).

### 1.1 Máy đủ sức  **[đã thử trên Anvil fork]**
```bash
cd ~/blockchain/liqsentry
free -m
df -h ~ | tail -1
forge --version | head -1
cast --version | head -1
```
**Kết quả mong đợi:** cột `available` của `free -m` còn ít nhất khoảng 3000 MB; `df` còn trống **trên 3 GB**; `forge` và `cast` in ra phiên bản.
**Nếu khác:** dưới ngưỡng thì DỪNG (build lạnh từng làm sập máy WSL 7,4 GB; xem `AGENTS.md`).

### 1.2 Mã nguồn đúng bản đã đóng băng  **[đã thử trên Anvil fork]**
```bash
git status --short | wc -l
git branch --show-current
git log -1 --oneline
git diff --quiet 216b3ff -- src foundry.toml lib packages apps script/ci; echo "diff-với-bản-đóng-băng=$?"
```
**Kết quả mong đợi:** `0` dòng thay đổi chưa commit; nhánh và commit đúng bản Owner đã duyệt cho P7-4 (ghi lại vào ghi chú); `diff-với-bản-đóng-băng=0`.
**Nếu khác:** DỪNG. Không deploy từ cây làm việc có thay đổi lạ; mã hook phải khớp `freeze-manifest.md`.

### 1.3 Keystore (ví của Owner, mật khẩu gõ tay)  **[đã dùng thật: ví keystore của Owner đã ký cả ba chặng 03/12/2026; Owner làm bước này ngoài phiên AI nên AI không thấy cách tạo]**
Chọn **một** cách. Chỉ dùng ví **riêng cho testnet**, không dùng ví đang giữ tiền thật.

Cách A (khuyên dùng, không phải gõ hay dán khóa nào): tạo ví mới, `cast` tự sinh khóa và lưu thẳng vào keystore mã hóa; bạn chỉ gõ mật khẩu ở ô ẩn.
```bash
KEYSTORE=<TÊN_KEYSTORE_MỚI>          # đặt tên mới, chưa có trong `cast wallet list`
cast wallet list
cast wallet new ~/.foundry/keystores "$KEYSTORE"
```
Cách B (đã có ví testnet riêng, nhập vào keystore): `cast` mở ô nhập **ẩn** cho khóa riêng rồi hỏi mật khẩu keystore. Chỉ gõ vào ô đó của terminal; không dán vào chat/file.
```bash
KEYSTORE=<TÊN_KEYSTORE_MỚI>
cast wallet import "$KEYSTORE" --interactive
```
**Kết quả mong đợi:** lệnh báo đã tạo file keystore và hiện **địa chỉ ví (công khai)**; `cast wallet list` có tên mới. Không có chuỗi khóa nào hiện ra.
**Nếu khác:** nếu thấy một chuỗi 64 ký tự hex (khóa riêng) in ra màn hình hoặc lỡ dán khóa vào đâu đó, coi ví đó đã lộ: bỏ, tạo ví khác.
Sao lưu file keystore và mật khẩu ngoài máy (giấy hoặc trình quản lý mật khẩu). Mất mật khẩu = mất ví testnet đó (chỉ mất gas, không mất tiền thật).

### 1.4 Địa chỉ ví → biến `OWNER_ADDR`  **[đã dùng thật: địa chỉ này là `--sender` của ba chặng và `--expect-owner` của H3 (P05 PASS); AI không thấy cách Owner lấy nó]**
```bash
OWNER_ADDR=$(cast wallet address --account "$KEYSTORE")     # hỏi mật khẩu keystore (ô ẩn)
echo "$OWNER_ADDR"
```
**Kết quả mong đợi:** một địa chỉ dạng `0x…` (40 hex), đúng địa chỉ lúc tạo ở 1.3. Địa chỉ ví là thông tin công khai; ghi vào ghi chú ngoài repo.

### 1.5 ETH Sepolia từ faucet
Xin ETH testnet từ một faucet Sepolia do Owner chọn (checklist này không ghi liên kết chưa kiểm). Chỉ gửi **địa chỉ ví** cho faucet, không gửi gì khác.
Ngân sách Owner đã nêu là **0,03 ETH** cho cả lần deploy. Số cần thật **không** lấy từ tài liệu này mà từ bảng giao dịch chờ ký của từng chặng (mục 2.4): gas thật trên Sepolia cao gấp 3 đến 7 lần số đo trên Anvil, nên số "khoảng 0,026 ETH" từng ghi ở đây (tính từ gas Anvil) đã bỏ. Kiểm số dư sau khi đặt RPC ở 1.6.

### 1.6 RPC chỉ ở biến môi trường, và đúng chain  **[đã thử trên Anvil fork]**
```bash
read -rs -p "Dán URL RPC Sepolia (ẩn, không hiện lên màn hình): " LIQSENTRY_SEPOLIA_RPC_URL; echo
export LIQSENTRY_SEPOLIA_RPC_URL
cast chain-id --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
cast balance "$OWNER_ADDR" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" --ether
```
**Kết quả mong đợi:** `11155111`; số dư lớn hơn hoặc bằng khoảng 0,03.
**Nếu khác:** chain id khác 11155111 thì DỪNG ngay (sai mạng). Số dư thiếu thì xin thêm ở faucet, chưa làm tiếp.

### 1.7 Khóa API Etherscan (chỉ cho bước verify ở mục 6)
Tạo khóa miễn phí trong tài khoản Etherscan của Owner, rồi:
```bash
read -rs -p "Dán khóa API Etherscan (ẩn): " ETHERSCAN_API_KEY; echo
export ETHERSCAN_API_KEY
```
**Kết quả mong đợi:** không có gì hiện ra. Khóa này không vào file, không vào repo, không vào chat.

### 1.8 Thư mục bằng chứng và hàm trợ giúp  **[đã thử trên Anvil fork]**
```bash
mkdir -p ~/liqsentry-clean-checks/p7/p7-4
P74=~/liqsentry-clean-checks/p7/p7-4
MANIFEST="$P74/deploy/manifest-C.json"             # do deploy_stage.sh tạo ở mục 3 (chặng C), NGOÀI repo
nourl() { sed -u -E 's#[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]"]+#<url-filtered>#g'; }
mf() { python3 -I -c 'import json,sys
d=json.load(open(sys.argv[1]))
for k in sys.argv[2].split("."):
    d=d[k]
print(d)' "$MANIFEST" "$1"; }
```
`nourl` xóa mọi URL khỏi log trước khi lưu. `mf contracts.hook` đọc một trường của manifest (dùng từ mục 4.3 trở đi).

### 1.9 Bản build có sẵn (tránh build lạnh)
```bash
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
```
Nếu `out/` và `cache/` chưa có (cây mới clone) hoặc nghi ngờ, **trước hết** chạy `script/ci/bootstrap.sh` rồi `script/ci/staged_build.sh` (khoảng 14 đến 18 phút, đỉnh dưới 1,5 GB RAM).
Không chạy `forge build` nguyên khối khi build lạnh. Ở mục 2.3, nếu `forge script` in dòng `Compiling … files` với số lớn: đó là build lạnh → **Ctrl+C**, quay lại làm `staged_build.sh`.

---

## 2. Kiểm trước deploy (chỉ đọc; mô phỏng không cần mật khẩu)

### 2.1 Chạy lại script kiểm của H3 ở chế độ `--sources-only`  **[đã thử trên Sepolia thật, chỉ đọc: 11/11 PASS]**
Đây là bước kiểm hạ tầng tham chiếu trước khi có manifest: chain id, 5 địa chỉ tham chiếu (feed, PoolManager, PositionManager, UniversalRouter, Permit2) có mã, feed 8 chữ số, mô tả "ETH / USD", feed còn tươi, PositionManager trỏ đúng PoolManager và Permit2.
```bash
python3 -I scripts/post_deploy_check.py --sources-only 2>&1 | tee "$P74/sources-only.txt"
echo "exit=${PIPESTATUS[0]}"
```
**Kết quả mong đợi:** bảng 11 dòng đều `PASS`, cuối là `RESULT: PASS (11 checks)` và `exit=0`.
**Nếu khác:** `exit=1` là có kiểm FAIL (đọc dòng `FAILED_IDS=`), `exit=3` là NOT RUN (chưa đặt RPC; **không phải pass**), `exit=4` là tài liệu tham chiếu hỏng. Mọi trường hợp: DỪNG.

### 2.2 Đọc lại feed ngay trước khi deploy  **[đã thử trên Anvil fork]**
```bash
. script/sepolia/addresses_env.sh
cast call "$LS_CHAINLINK_ETH_USD" "decimals()(uint8)" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
cast call "$LS_CHAINLINK_ETH_USD" "description()(string)" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
cast call "$LS_CHAINLINK_ETH_USD" "latestRoundData()(uint80,int256,uint256,uint256,uint80)" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
cast block latest --field timestamp --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
```
`addresses_env.sh` chỉ in nhãn, không in địa chỉ; địa chỉ lấy từ `docs/deploy/sepolia-sources.md`, không gõ tay.
**Kết quả mong đợi:** `8`; `"ETH / USD"`; ở `latestRoundData` cột thứ hai (giá, nhân 1e8) **dương**; **tuổi = (timestamp block) − (cột thứ tư `updatedAt`) không quá 7200 giây**.
**Nếu khác:** giá bằng 0/âm hoặc tuổi hơn 7200 giây thì DỪNG (hook sẽ chặn mọi swap vì oracle cũ; chờ feed cập nhật rồi đọc lại).

### 2.3 Mô phỏng từng chặng trên Sepolia thật (KHÔNG ký, không cần keystore)  **[đã thử trên Anvil fork; đã chạy thật trên Sepolia 03/12/2026 ở nửa đầu của mỗi chặng]**
Mỗi chặng ở mục 3 **tự mô phỏng trước** rồi mới hỏi xác nhận, nên mô phỏng chính là nửa đầu của lệnh ở 3.1. Script tự kiểm mọi địa chỉ tham chiếu on-chain (kể cả feed còn tươi) trước khi làm gì,
tính trước địa chỉ 4 hợp đồng (CREATE2, salt theo `LS_SALT_VERSION`, mặc định `v1`), đào salt cho hook và **dừng nếu pool đã khởi tạo**. Chặng B và C còn kiểm lại **trên chuỗi** những gì chặng trước đã tạo (mục 3.1).
Trần giá gas của script là `GAS_PRICE_CAP_GWEI` (mặc định 5; Owner có thể đặt thấp hơn, ví dụ 3).
**Mô phỏng chỉ cho danh sách giao dịch (đích, hàm, tham số), KHÔNG cho gas.** Từ sự cố gas P7-4: bộ mô phỏng cục bộ của `forge` không áp dụng luật gas của mạng thật, nên gas nó đo thấp hơn thực tế 3 đến 7 lần và **không còn được dùng để đặt giới hạn gas nào**. Gas của từng giao dịch do wrapper hỏi thẳng node Sepolia (chỉ đọc, `eth_simulateV1`) và in trong bảng ở mục 2.4.
Muốn chỉ xem mô phỏng và bảng gas chặng A mà không đi tiếp: chạy lệnh 3.1 của chặng đó, đọc bảng, rồi **bấm Enter để trống** ở ô xác nhận: script thoát mã 5 và chưa gửi gì (đã thử trên fork). Hoặc chạy trực tiếp (lệnh này chỉ cho danh sách giao dịch; các số gas nó in là số cục bộ, **đừng dùng**):
```bash
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
. script/sepolia/addresses_env.sh >/dev/null
export GAS_PRICE_CAP_GWEI=5
LS_STAGE=A forge script script/sepolia/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" --sender "$OWNER_ADDR" 2>&1 | nourl | tee "$P74/simulate-A.log"
```
(không có `--broadcast`, không có cờ ký; không có `LS_STAGE` thì script dừng với `StageRequired`: không còn chế độ "làm hết một lần".)
**Kết quả mong đợi:** dòng `Script ran successfully.`, các dòng kế hoạch (chain id 11155111, địa chỉ 4 hợp đồng, hook có `addr & 0x3FFF == 0x0080`), `gasprice(wei)=` không vượt trần, dòng gas cục bộ (chỉ tham khảo, mục 2.4) và một dòng `LS_MANIFEST_JSON`.
**Nếu khác:** xem bảng sự cố ở mục 9. Gặp `GasPriceAboveCap` thì giá gas đang cao hơn trần: chờ rồi mô phỏng lại, hoặc Owner tự quyết đổi trần (ghi lại).

### 2.4 Đọc gas từ node và chọn trần  **[đã chạy thật trên Sepolia 03/12/2026: bảng gas lập từ node trước cả ba chặng; `gasUsed` thật bằng dự đoán ở 11 trên 11 giao dịch]**
**Quy tắc mới (sự cố gas P7-4):** mọi giới hạn gas lấy **từ node Sepolia**, không từ mô phỏng cục bộ. Wrapper (`script/sepolia/deploy_stage.sh`, qua `scripts/node_gas.py`) gửi MỘT lệnh chỉ-đọc `eth_simulateV1` chứa cả chặng (giao dịch sau thấy trạng thái của giao dịch trước, nên chặng C chạy được), lấy `gasUsed` node báo cho từng giao dịch và đặt **giới hạn = gasUsed × 1,30**. Không ký, không gửi gì trong bước này, không cần keystore.

**Cách đọc bảng mới** (mỗi chặng in một bảng; ví dụ chặng A):
```
PENDING TRANSACTIONS, stage A
 1) CREATE2 0x… (MockERC20)
    function: constructor | gas limit: 927,406 | value: 0 wei
    gas: source: node (eth_simulateV1, gasUsed 713,389 x 1.30) | local forge simulation, NOT used: 985,367
 …
total gas LIMIT (node gasUsed x 1.30; source: node eth_simulateV1): 2,253,644
gas the node says these transactions use (sum of node gasUsed): 1,733,572
gas the local forge simulation measured (reference only, NOT used for any limit): 1,665,478
gas price now: … wei | reference price for the cost bound (2 x now): … wei
max cost at the limits and the reference price: … ETH | budget: 0.030000000 ETH
cost at the GAS_PRICE_CAP_GWEI cap of 5 gwei (information only, not a stop condition): … ETH
largest single limit: … = …% of the per-transaction cap 16,777,216
node check: OK. …
```
(Số trong ví dụ là số của lần diễn tập trên **Anvil fork**, nơi gas gần bằng gas cục bộ; trên Sepolia thật các số `gasUsed` cao hơn nhiều, bảng dưới.)

| Dòng trong bảng | Ý nghĩa | Dùng để duyệt? |
|---|---|---|
| `gas: source: node (eth_simulateV1, gasUsed X x 1.30)` | giới hạn gas của giao dịch, từ node, kèm nguồn | **Có** |
| `local forge simulation, NOT used: Y` | số của mô phỏng cục bộ (cũ), chỉ để đối chiếu | **Không** |
| `max cost at the limits and the reference price` | giới hạn × **2 lần** giá gas hiện tại (đệm cho giá nhảy); so với `budget` | **Có**: cộng ba chặng |
| `cost at the GAS_PRICE_CAP_GWEI cap …` | chi phí nếu giá gas chạm trần Owner đặt; chỉ thông tin, không phải điều kiện dừng | Để biết xấu nhất |
| `largest single limit … % of the per-transaction cap` | trần mỗi giao dịch của mạng là 16 777 216 gas (EIP-7825); cảnh báo từ 80% | Có (xem 16 dưới) |
| `gas(simulation) … total=`, `estimated cost at cap price`, `Estimated total gas used`, `Estimated amount required` | số mô phỏng cục bộ của script/forge | **Không** (thấp hơn thực tế 3 đến 7 lần) |

**Số đo trên node Sepolia thật (2026-12-03, chỉ đọc, `eth_simulateV1`; calldata lấy từ diễn tập cục bộ nên chữ số cuối lúc chạy thật có thể khác):**

| Chặng | Giao dịch | gasUsed trên node | Gas cục bộ (Anvil) | Tỉ lệ |
|---|---|---|---|---|
| A | MockWETH / MockUSDC / `ChainlinkOracleAdapter` | 4 686 425 / 4 555 201 / 2 066 478 (tổng **11 308 104**) | 713 389 / 691 243 / 328 940 | 6,3 đến 6,6 |
| B | `LiqSentryHook` | **7 528 399** | 1 108 401 | 6,8 |
| C | 2 `mint`, 2 `approve`, 2 `Permit2.approve`, `multicall` | 238 138 + 238 218 + 127 797 + 129 646 + 127 845 + 129 694 + 1 807 917 (tổng **2 799 255** đo trước deploy; thật: `multicall` 1 807 881, tổng **2 799 219**) | 468 781 cho `multicall`, 45 877 đến 68 178 cho các giao dịch còn lại | 2,7 đến 3,9 |
| | **Tổng 11 giao dịch** | **21 635 758** đo trước deploy, **21 635 722** thật (× 1,30 ≈ 28,1 triệu) | 3 634 132 | 5,95 |

**Biên lai thật (03/12/2026):** cả 11 giao dịch `status ok`, `gasUsed` **bằng đúng** số node dự đoán lúc lập bảng ngay trước khi ký (A 11 308 104, B 7 528 399, C 2 799 219; tổng 21 635 722). Chênh 36 gas so với phép đo trước deploy nằm hết ở `multicall`: calldata của phép đo lấy từ diễn tập cục bộ. Chi tiết: `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`; sự cố: `docs/deploy/INCIDENT-P7-4-GAS.md`.
Chi phí tối đa theo giới hạn ≈ 28,1 triệu gas: **≈ 0,028 ETH nếu giá gas là 1 gwei**, ≈ 0,14 ETH nếu chạm trần 5 gwei; ở giá lúc đo (vài chục wei) dưới 10⁻⁹ ETH. Nên giá gas lúc ký quyết định tất cả: đọc dòng `gas price now`.
Giao dịch lớn nhất là hook: gasUsed = 44,9% trần mỗi giao dịch, giới hạn ×1,3 = 58,3%. Dưới ngưỡng cảnh báo 80% nên **không dừng**; nếu một lần sau bảng báo `WARNING` hoặc dừng mã 16, đó là tín hiệu mới: DỪNG và báo Owner.
Nguyên nhân gas thật cao gấp 3 đến 7 lần **chưa xác nhận** (giả thuyết: cấu hình gas của hard fork mới trên Sepolia). Không cần biết nguyên nhân để dùng quy tắc trên; đừng nêu giả thuyết như sự thật.
Các số Anvil ở `deploy-plan-sepolia.md` mục 4 và 10 (A 1 733 572, B 1 108 401, C 792 447, tổng 3 634 324 hoặc 3 634 420) chỉ là **tham chiếu Anvil**: không dùng để đặt giới hạn, không dùng để duyệt ngân sách.

**Wrapper dừng, không gửi gì, trước ô xác nhận khi:**

| Mã thoát | Dòng báo | Nghĩa và việc làm |
|---|---|---|
| 14 | `the node could not be asked for the gas of this stage` | node không trả lời hoặc không hỗ trợ `eth_simulateV1`: không có số gas thật nên **không ký**. Kiểm RPC (1.6) hoặc đổi nhà cung cấp RPC; không điền số bằng tay. |
| 15 | `a transaction of this stage REVERTS on the node` | một giao dịch của chặng sẽ revert trên mạng thật: đọc bảng (dòng nào, lý do), DỪNG, báo Owner. Không nâng giới hạn "cho chắc". |
| 16 | `needs more gas than the per-transaction cap 16,777,216` | một giao dịch vượt trần mạng (hoặc hết gas ngay ở trần): không thể ký, báo Owner (cần đổi thiết kế, không phải đổi cờ). |
| 17 | `the worst-case cost is above the budget … or the gas price is unknown` | chi phí tối đa của chặng vượt `LS_GAS_BUDGET_ETH` (mặc định 0,03 ETH **cho một chặng**) hoặc không đọc được giá gas. Chờ giá gas thấp hơn, hoặc Owner tự quyết đổi ngân sách (ghi lại; đặt biến `LS_GAS_BUDGET_ETH`). |

Mã 3 đến 13 giữ nghĩa cũ (mục 9).

**Quy tắc duyệt:** lấy `max cost at the limits and the reference price` của từng chặng và **cộng ba chặng**; nếu tổng lớn hơn số dư ví hoặc ngân sách Owner đã nói (0,03 ETH), DỪNG, dù từng chặng riêng lẻ qua ngưỡng `LS_GAS_BUDGET_ETH`. Trần `GAS_PRICE_CAP_GWEI` chỉ kiểm giá **lúc mô phỏng**; giá lúc gửi có thể khác (mục 10).
**Giới hạn nói thẳng:** (1) lúc gửi, `forge` (`--skip-simulation`) hỏi node lại cho từng giao dịch ngay trước khi gửi, rồi nhân 1,30; giới hạn thật gửi có thể lệch vài phần trăm so với bảng. (2) Bảng đúng cho trạng thái chuỗi **lúc lập bảng**; trong chặng C các giao dịch được gửi lần lượt, nên nếu trạng thái đổi giữa chừng, một ước tính sau có thể revert khi các giao dịch trước **đã** được gửi (mất gas của chúng, token giả miễn phí; làm theo 3.3). (3) Diễn tập trên Anvil chỉ chứng minh **cơ chế** (hỏi node, in nguồn, dừng khi quá ngân sách), không chứng minh số gas của mạng thật; Anvil không tái hiện luật gas của Sepolia.

### 2.5 Pool đã được khởi tạo? → RUNBOOK, không ký
Nếu chặng C (hoặc mô phỏng bất kỳ chặng nào) in dòng **`STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3 (không tiếp tục)`** (wrapper thoát mã 10, chưa gửi gì):
**KHÔNG ký, KHÔNG chạy lại cho tới khi đọc RUNBOOK.** Mở `docs/deploy/RUNBOOK-R2-L3.md`, mục 3, và chọn trường hợp A/B/C cùng Owner.
Trường hợp A (PoolKey mới) dùng lại đúng lệnh 3.1 nhưng đặt thêm `LS_SALT_VERSION=v2` **ở mọi chặng** (A, B, C, và ghi `saltVersion` vào ghi chú; manifest mang `saltVersion` và chặng sau từ chối manifest khác phiên bản); địa chỉ và `poolId` sẽ khác bản `v1`  **[đã thử trên Anvil fork: A, B, C với v2 đều qua, H3 38/38]**.
Chạy lại chặng C khi pool đã tồn tại luôn dừng như trên (đã thử trên fork); script không có đường "tiếp tục trên pool đã khởi tạo" (giới hạn có chủ đích).

### 2.6 Cổng G0 — duyệt kế hoạch  **Owner duyệt trước khi ký**
Trước khi sang mục 3, Owner xem lại và đánh dấu:
- [ ] 1.2 sạch, đúng bản; 2.1 `RESULT: PASS (11 checks)`; 2.2 feed tươi.
- [ ] Mô phỏng 2.3 (hoặc bảng của chặng A) chạy xong, không có `STOP`, giá khởi tạo bằng giá oracle.
- [ ] Chi phí ở 2.4 nằm trong ngân sách; số dư ví đủ.
- [ ] Bảng ba chặng ở 3.0 đã đọc kỹ (A: 3 giao dịch, B: 1, C: 7). Từng chặng còn có cổng riêng ở 3.1 (gõ lại chuỗi xác nhận).

---

## 3. Deploy thật: ba chặng, mỗi chặng một lệnh và một cổng gõ xác nhận

### 3.0 Ba chặng (một script, một người ký, 11 giao dịch chia 3 lệnh)
`script/sepolia/deploy_stage.sh --stage A|B|C` chạy từng chặng. Cột gas là `gasUsed` đo chỉ-đọc trên **node Sepolia thật** (mục 2.4); số trên Anvil fork nay chỉ là tham chiếu. `token0/token1` là hai token giả sắp theo địa chỉ (script tự sắp).

| Chặng | Giao dịch | gasUsed thật (= node dự đoán lúc lập bảng; giới hạn gửi = ×1,30) | Chuỗi phải gõ lại | Kiểm sau chặng |
|---|---|---|---|---|
| **A** | T1 deploy MockWETH (CREATE2) · T2 deploy MockUSDC (CREATE2) · T3 deploy `ChainlinkOracleAdapter` (CREATE2): feed, 8, 7200, MockWETH, MockUSDC | 11 308 104 (3 giao dịch) | `APPROVE-A-11155111` | `--stage A` (22 dòng) |
| **B** | T4 deploy `LiqSentryHook` (CREATE2, salt đã đào; địa chỉ có `addr & 0x3FFF == 0x0080`): `(PoolManager, adapter, MockWETH, MockUSDC, 60, 7200, 200)` | 7 528 399 (1 giao dịch) | `APPROVE-B-11155111` | `--stage B` (31 dòng) |
| **C** | T5, T6 `mint` token giả cho ví Owner (miễn phí) · T7–T10 `approve` token → Permit2 và `Permit2.approve` → PositionManager (đúng số tiền cần, hạn 1 giờ, không vô hạn) · T11 `PositionManager.multicall([initializePool, MINT_POSITION + SETTLE_PAIR])`: khởi tạo pool và nạp thanh khoản trong **một** giao dịch (TH-025) | 2 799 219 (7 giao dịch; đo trước deploy là 2 799 255) | `APPROVE-C-11155111` | `--stage C` rồi đủ bộ (38 dòng) |

Tổng 21 635 722 gas thật (biên lai 03/12/2026; đo chỉ-đọc trước deploy là 21 635 758). **Tham chiếu Anvil, không dùng để duyệt:** A 1 733 572, B 1 108 401, C 792 447, tổng 3 634 420 (số cũ từng ghi ở đây; thấp hơn thực tế 3 đến 7 lần, là nguyên nhân sự cố gas: giao dịch 1 của chặng A bị ký với giới hạn 985 367 và hết gas). Chuỗi xác nhận có dạng `APPROVE-<chặng>-<chain id>`; gõ thiếu (`APPROVE-B-1`), chữ thường, để trống, hoặc chuỗi của chặng khác thì **không gửi gì** (mã thoát 5; đã thử đủ bốn kiểu trên fork).

**Cổng thật sự ở đâu, và giới hạn nói thẳng.**
- Trước khi gọi bộ ký, wrapper in **bảng giao dịch chờ ký** (đích, hàm, tham số, giới hạn gas từng giao dịch **kèm nguồn: node**, tổng, giá gas lúc đó, chi phí tối đa so với ngân sách) rồi chờ đúng **một** lần gõ chuỗi xác nhận. Nếu node không trả lời, một giao dịch revert, một giao dịch vượt trần 16 777 216 gas hoặc chi phí tối đa vượt ngân sách, wrapper dừng **trước** ô xác nhận với mã 14 đến 17 (mục 2.4). Không có cờ nào bỏ qua bước này (không `--yes`, không `--force`; đã thử: cờ lạ bị từ chối mã 2). Ctrl+C trước lúc gõ thì chưa gửi gì.
- Trong **một** chặng, sau khi bạn gõ xác nhận và nhập mật khẩu, `forge` gửi lần lượt các giao dịch của chặng đó (`--slow`: chờ receipt từng cái). Không có cổng giữa các giao dịch cùng chặng; "phanh" lúc đó chỉ là Ctrl+C.
- Mỗi chặng đòi nhập mật khẩu keystore một lần (ba lần tổng cộng).
- Chặng C có 6 giao dịch chuẩn bị (mint, approve) trước giao dịch nguyên tử `multicall`. Nếu giữa mô phỏng và lúc gửi có ai khởi tạo pool ở giá khác, `multicall` revert (TH-025) và chỉ mất gas của các giao dịch chuẩn bị; token giả miễn phí.
- Giới hạn gas gửi thật do `forge` hỏi node lại ngay trước mỗi giao dịch (`--skip-simulation`, ×1,30), nên có thể lệch vài phần trăm so với bảng; nếu một ước tính sau bị node từ chối (revert) thì các giao dịch trước trong chặng **đã** được gửi (mục 2.4, giới hạn 2).
- Rủi ro tối đa của cả ba chặng là gas Sepolia (token giả miễn phí), nhưng số gas đó là số của bảng mục 2.4, **không** phải số Anvil.

**Chặng trước phải đúng thì chặng sau mới chạy.** Wrapper đọc `manifest-A.json` (cho B) hoặc `manifest-B.json` (cho C) trong `$P74/deploy/` (**ngoài** repo). Thiếu file thì dừng trước khi gọi `forge` (mã 6, đã thử). Script sau đó **kiểm lại trên chuỗi** từng địa chỉ trong manifest (có mã, `decimals`, getter của adapter và hook, `maxAge` 7200, mặt nạ hook, `latestPrice18` không revert), so với địa chỉ CREATE2 tính lại, phiên bản salt và **ví ký phải là ví đã ký chặng trước**. Sai một thứ là dừng, không gửi gì (đã thử: không có A, adapter sai/không có mã, manifest của ví khác).

### 3.1 [KÝ] Owner duyệt trước khi ký: ba lệnh, theo thứ tự  **[đã thử trên Anvil fork với `--local-fork`; đường `--account` đã chạy thật trên Sepolia 03/12/2026 ở cả ba chặng]**
Chuẩn bị chung (một lần):
```bash
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
export GAS_PRICE_CAP_GWEI=5          # đúng giá trị đã duyệt ở 2.4
# Chỉ khi RUNBOOK R2-L3 trường hợp A bảo làm, thêm dòng:   export LS_SALT_VERSION=v2     (và giữ nguyên ở cả ba chặng)
```
**Chặng A:**
```bash
script/sepolia/deploy_stage.sh --stage A --account "$KEYSTORE" --sender "$OWNER_ADDR" --out "$P74/deploy"
```
Đọc bảng 3 giao dịch, gõ `APPROVE-A-11155111`, rồi nhập mật khẩu keystore (gõ tay, ô ẩn). Wrapper lưu `$P74/deploy/manifest-A.json` (quyền 600). **Kiểm ngay chặng A:**
```bash
python3 -I scripts/post_deploy_check.py --manifest "$P74/deploy/manifest-A.json" --stage A --expect-owner "$OWNER_ADDR" 2>&1 | tee "$P74/h3-stage-A.txt"
```
**Kết quả mong đợi:** `RESULT: PASS (22 checks)`, exit 0. Nếu khác: DỪNG, không sang chặng B.

**Chặng B:**
```bash
script/sepolia/deploy_stage.sh --stage B --account "$KEYSTORE" --sender "$OWNER_ADDR" --out "$P74/deploy"
```
Gõ `APPROVE-B-11155111`. Kiểm: `... --manifest "$P74/deploy/manifest-B.json" --stage B ...`. **Kết quả mong đợi:** `RESULT: PASS (31 checks)`.

**Chặng C:**
```bash
script/sepolia/deploy_stage.sh --stage C --account "$KEYSTORE" --sender "$OWNER_ADDR" --out "$P74/deploy"
```
Gõ `APPROVE-C-11155111`. Script đọc `slot0` của pool ở đầu cả lần mô phỏng lẫn lần gửi và dừng nếu pool đã khởi tạo (mục 2.5). Kiểm: `--manifest "$P74/deploy/manifest-C.json" --stage C`, rồi đủ bộ không có `--stage` (mục 4.3).
**Kết quả mong đợi:** `RESULT: PASS (38 checks)`.

`--sender` phải đúng địa chỉ của keystore (1.4), và **phải là cùng một ví ở cả ba chặng**. RPC lấy từ `LIQSENTRY_SEPOLIA_RPC_URL` (không in ra). Wrapper không đọc khóa, không có cờ khóa riêng, không có file mật khẩu; không in tên keystore.
**Đã chạy thật (03/12/2026):** ô hỏi mật khẩu keystore khi đầu ra của `forge` đi qua ống lọc URL/hash của wrapper đã chạy ở cả ba chặng (Owner tự nhập mật khẩu; 11 trên 11 giao dịch ký xong). Nếu một lần sau, sau 10 giây kể từ lúc gõ xác nhận, không thấy ô hỏi mật khẩu: **Ctrl+C** (chưa ký gì vì mật khẩu chưa được nhập), ghi lại, và báo AI/Owner; đừng thử cách khác tự chế.
**Kết quả mong đợi mỗi chặng:** bảng (mỗi giao dịch có dòng `gas: source: node …`, cuối bảng có `node check: OK`), xác nhận, rồi `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`, các dòng `gasUsed` từng giao dịch kèm `(node predicted N)` (không in hash), đường dẫn manifest, và lệnh kiểm kế tiếp. Wrapper còn lưu `$P74/deploy/stage-<chặng>-node-gas.json` (gas theo node, không có khóa/URL/hash).
**Nếu khác:** xem 3.3 và mục 9.

### 3.2 Manifest được lưu NGOÀI repo tự động
Mỗi chặng ghi `$P74/deploy/manifest-<chặng>.json` (lược đồ `liqsentry-p7-deploy-manifest/1`, thêm khóa `"stage"`), cùng `stage-<chặng>-simulation.log`, `stage-<chặng>-broadcast.log`, `stage-status.txt` (đã lọc URL, không có hash đầy đủ trên màn hình).
```bash
python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(d['schema'],d['stage'],d['chainId'])" "$MANIFEST"
```
**Kết quả mong đợi:** `liqsentry-p7-deploy-manifest/1 C 11155111`. Manifest chứa địa chỉ thật nên **không bao giờ vào Git** (script H3 cũng từ chối manifest nằm trong repo; wrapper từ chối `--out` nằm trong repo trước khi tạo thư mục).
Chạy lại chặng A hoặc B đã xong **không gửi gì**: script đọc lại chuỗi, báo `nothing to sign` và giữ nguyên manifest; nếu manifest mất, nó dựng lại từ chuỗi. Chặng C thì không có chế độ đó: mất `manifest-C.json` thì **chưa có công cụ dựng lại** (giới hạn nói thẳng): báo Owner; đừng chạy lại C.

### 3.3 Gián đoạn giữa chừng
- Ctrl+C, mất mạng, hoặc lỗi giữa một chặng: **không** vội chạy lại. Xem số dư và nonce; chạy lại chính lệnh của chặng đó cho tới bước bảng (chưa gõ xác nhận) là an toàn: mô phỏng cho thấy cái gì còn thiếu.
- Chặng A hoặc B dở dang: chạy lại đúng lệnh; hợp đồng đã có mã ở địa chỉ dự đoán được bỏ qua, chỉ deploy phần thiếu  **[suy ra từ mã; chưa mô phỏng lỗi giữa chừng thật]**.
- **Chặng A đã có giao dịch hỏng vì hết gas (đúng sự cố gas P7-4: giao dịch 1, MockWETH, `status 0`: `gasUsed` 790 717 với giới hạn đã ký 985 367, trong khi node cần cỡ 4,7 triệu):**
  - Giao dịch hỏng **vẫn tốn gas và vẫn dùng nonce**, nên nonce của ví là **1**, không phải 0. Việc đó không làm hỏng gì: địa chỉ CREATE2 chỉ phụ thuộc bộ deploy CREATE2 chuẩn, salt (`LS_SALT_VERSION`, mặc định `v1`) và initcode, **không** phụ thuộc nonce của ví. Chạy lại chặng A cho ra **đúng cùng ba địa chỉ**; giao dịch hỏng đã revert nên không để lại mã ở địa chỉ nào (bảng sẽ liệt kê cả 3 giao dịch là còn phải làm).
  - Làm: (1) chọn `GAS_PRICE_CAP_GWEI` và đọc lại 2.4; (2) kiểm chỉ-đọc: `cast nonce "$OWNER_ADDR" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"` ra `1`, và số dư đủ; (3) chạy lại **lệnh chặng A ở 3.1**; (4) đọc bảng **mới** (phải có dòng `source: node`; nếu thấy bảng cũ với giới hạn 985 367 thì DỪNG, đó không phải bản đã sửa); (5) gõ `APPROVE-A-11155111`.
  - **Không** đổi `LS_SALT_VERSION` để "làm mới" (chỉ khi RUNBOOK R2-L3 bảo), **không** tự nâng hệ số gas bằng tay, **không** dùng lại số gas cũ. `broadcast/` bị Git bỏ qua và chứa hash của giao dịch hỏng: hash đó không bao giờ vào file được Git theo dõi, không dán vào chat; wrapper chỉ nhận bản ghi mới hơn lúc nó bắt đầu nên không tái dùng bản ghi cũ.
  - Nếu có giao dịch của chặng A đã thành công (ví dụ chỉ giao dịch 1 hỏng): chạy lại cùng lệnh; hợp đồng đã có mã bị bỏ qua và bảng chỉ liệt kê phần thiếu (chưa mô phỏng trường hợp này trên Sepolia thật).
- Chặng C dở dang (đã mint/approve nhưng `multicall` chưa chạy): chạy lại C là an toàn **nếu pool chưa khởi tạo** (mint thêm token giả miễn phí, approve lại, rồi `multicall`); nếu in `STOP: pool đã khởi tạo` thì làm theo 2.5 (RUNBOOK R2-L3).
- Không bao giờ chạy lại cả ba chặng từ đầu khi chặng C đã xong: chặng C sẽ dừng ở pool đã khởi tạo (đã thử).

---

## 4. Kiểm sau deploy

### 4.1 Receipt của từng giao dịch (không in hash)  **[đã thử trên Anvil fork]**
Wrapper tự in gas receipt từng giao dịch sau mỗi chặng và lưu vào `$P74/deploy/stage-<chặng>-receipts.txt`. Kiểm lại:
```bash
cat "$P74/deploy/stage-A-receipts.txt" "$P74/deploy/stage-B-receipts.txt" "$P74/deploy/stage-C-receipts.txt" | tee "$P74/receipts-gas.txt"
```
`broadcast/` bị Git bỏ qua và chứa hash giao dịch: **không bao giờ `git add` thư mục này**; `run-latest.json` ở đó chỉ giữ chặng **cuối cùng** đã chạy.
**Kết quả mong đợi:** `total gasUsed=… in 3 transactions` (A), `in 1 transactions` (B), `in 7 transactions` (C): đủ 11 dòng, mọi dòng `status=ok`; mỗi dòng có `(node predicted N)`: N là `gasUsed` node dự đoán lúc lập bảng, nên gần với `gasUsed` thật (tổng cỡ 21,6 triệu theo đo chỉ-đọc ở 2.4, **không** phải 3,6 triệu của Anvil; lần chạy thật 03/12/2026: 11 trên 11 `status=ok`, tổng 21 635 722, `gasUsed` bằng `node predicted` ở cả 11 dòng). Chênh lớn thì ghi lại và báo Owner trước khi sang chặng sau.
**Nếu khác:** có `status` khác `ok` hoặc ít hơn 11 giao dịch: DỪNG, không làm demo.

### 4.2 Kiểm `tokenId`
Ví Owner phải là chủ NFT vị thế. Nếu ai đó khác mint NFT ở PositionManager giữa lúc mô phỏng và lúc gửi, `tokenId` trong manifest có thể lệch.
```bash
. script/sepolia/addresses_env.sh >/dev/null
cast call "$LS_POSITION_MANAGER" "ownerOf(uint256)(address)" "$(mf pool.tokenId)" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
echo "$OWNER_ADDR"
```
**Kết quả mong đợi:** hai địa chỉ giống nhau. **Nếu khác:** chỉ khi **chỉ** các kiểm P05–P07 ở 4.3 FAIL mà mọi kiểm khác PASS thì nghi lệch `tokenId`; đọc `nextTokenId()` của PositionManager,
tìm NFT của ví, **báo Owner** trước khi sửa manifest bằng tay (ghi rõ trong ghi chú). Không tự đoán.

### 4.3 Kiểm đủ bộ bằng script H3 với manifest  **[đã thử trên Anvil fork: 38/38 PASS; đã chạy thật trên Sepolia 03/12/2026: chặng A 22/22, B 31/31, C 38/38, đủ bộ 38/38]**
```bash
python3 -I scripts/post_deploy_check.py --manifest "$MANIFEST" --expect-owner "$OWNER_ADDR" 2>&1 | tee "$P74/h3-full.txt"
echo "exit=${PIPESTATUS[0]}"
```
Script chỉ đọc (qua `cast`), không có cờ ký, RPC lấy từ biến môi trường. Nó kiểm: chain id; 5 địa chỉ tham chiếu; feed (8 chữ số, mô tả, tươi); 4 hợp đồng có mã, decimals 18/6;
mã hook và adapter khớp digest đóng băng (bỏ vùng immutable); mặt nạ hook `0x0080`; `maxAge` hook = adapter = 7200; M = 200 bps; hook → adapter và PoolManager; feed của adapter = feed trong `sepolia-sources.md`;
`poolId` tính lại khớp manifest; pool đã khởi tạo; **giá pool lệch oracle không quá M**; thanh khoản lớn hơn 0; chủ NFT, `PoolKey` của NFT, thanh khoản vị thế.
**Kết quả mong đợi:** `RESULT: PASS (38 checks)` và `exit=0`.
**Nếu khác:** `RESULT: FAIL (k of 38 checks failed)` kèm `FAILED_IDS=…`: DỪNG, không làm demo. `exit=3` là NOT RUN (chưa đặt RPC), không phải pass.
Giới hạn: script chứng minh mã và dây nối khớp bản đóng băng và tài liệu nguồn; **không** chứng minh mã nguồn đúng (đó là việc của verify ở mục 6) và không kiểm Universal Router có hoạt động.

### 4.4 Swap mô phỏng qua UniversalRouter → PoolManager → hook → adapter → feed thật  **[đã thử trên Anvil fork; đã chạy thật trên Sepolia 03/12/2026: `CHECK RESULT: ALL PASSED`, chỉ mô phỏng, không gửi giao dịch]**
Chạy **ngay sau deploy**: script này đòi giá pool nằm trong 1 bp quanh giá oracle, mà oracle thật sẽ nhích theo thời gian; để lâu nó báo FAIL dù không có lỗi (khi đó dùng 4.3, ngưỡng 200 bps).
```bash
. script/sepolia/addresses_env.sh >/dev/null
export LS_MOCK_WETH LS_MOCK_USDC LS_ADAPTER LS_HOOK LS_TOKEN_ID LS_SENDER
LS_MOCK_WETH=$(mf contracts.mockWeth); LS_MOCK_USDC=$(mf contracts.mockUsdc)
LS_ADAPTER=$(mf contracts.adapter);   LS_HOOK=$(mf contracts.hook)
LS_TOKEN_ID=$(mf pool.tokenId);       LS_SENDER="$OWNER_ADDR"
forge script script/sepolia/CheckSepoliaDeployment.s.sol:CheckSepoliaDeployment \
  --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" --sender "$OWNER_ADDR" 2>&1 | nourl | tee "$P74/check-swaps.log"
```
Không có `--broadcast`: đây là mô phỏng, **không gửi giao dịch**.
**Kết quả mong đợi:** các dòng `CHECK PASS: …`, hai dòng `swap 0.01 mWETH -> MockUSDC: received raw=…` và `swap 20 MockUSDC -> mWETH: received raw=…`, cuối cùng `CHECK RESULT: ALL PASSED (simulation only; nothing was broadcast)`.
**Nếu khác:** `CHECK FAIL: …` thì ghi lại dòng đó; nếu chỉ là "within 1 bp" do để lâu, chạy lại 4.3 và re-pin theo mục 8.

---

## 5. Khi pool đã được khởi tạo (ở bất kỳ bước nào)
**Dừng, không ký, theo `docs/deploy/RUNBOOK-R2-L3.md`.** Dấu hiệu: dòng `STOP: pool đã khởi tạo …` ở 2.3/2.5/3.1/3.3, hoặc kiểm P02/P03 của H3 ở 4.3 báo pool lệch giá oracle,
hoặc swap bị chặn bằng `WorseningSwapBlocked` dù oracle bình thường. Sau khi sửa xong (pool về giá oracle theo RUNBOOK mục 3, hoặc PoolKey mới với `LS_SALT_VERSION=v2`), quay lại **4.3** với manifest tương ứng.
Không tự tiếp tục deploy trên pool đã khởi tạo; script cố tình không có đường đó.

---

## 6. Verify từng hợp đồng trên Etherscan  **[đã chạy thật 03/12/2026: cả bốn hợp đồng "Pass - Verified" với bảy cờ ở 6.1; xem `docs/evidence/p7/sepolia-checks-2026-12-03.txt` mục 3]**
Cần: 1.7 (khóa API trong biến môi trường), manifest ở `$MANIFEST`, bản build nóng (1.9). Cả bốn hợp đồng biên dịch bằng solc 0.8.26, `optimizer_runs` 200, `via_ir`, EVM `cancun`
(`foundry.toml`: `src/tradeguard/**`, `test/integration/v4/**` và `lib/v4-periphery/**` đều thuộc hồ sơ viaIR). Hook, adapter và token đều deploy qua bộ deploy CREATE2 chuẩn, nên đừng trông chờ Etherscan hay `forge` tự suy ra đối số constructor: luôn đưa đúng (6.1).

**Bước 6.0 — kiểm cờ có tồn tại** (không tạo gì):
```bash
forge verify-contract --help | grep -E -e '--(constructor-args|compiler-version|num-of-optimizations|via-ir|evm-version|chain|watch)'
```
**Kết quả mong đợi:** mỗi cờ trong bảy cờ trên đều xuất hiện (có thể in hơn bảy dòng). Nếu thiếu cờ nào, DỪNG (phiên bản forge khác).

**Bước 6.1 — mã hóa đối số constructor** (chỉ tính toán, không gửi gì; chiều dài chuỗi `0x…` mong đợi đã kiểm bằng dữ liệu dry-run):
```bash
ARGS_WETH=$(cast abi-encode "constructor(string,string,uint8)" "MockWETH DEMO" "mWETH" 18)
ARGS_ADAPTER=$(cast abi-encode "constructor(address,uint8,uint256,address,address)" \
  "$(mf feed)" 8 7200 "$(mf contracts.mockWeth)" "$(mf contracts.mockUsdc)")
ARGS_HOOK=$(cast abi-encode "constructor(address,address,address,address,int24,uint256,uint256)" \
  "$(mf uniswap.poolManager)" "$(mf contracts.adapter)" "$(mf contracts.mockWeth)" "$(mf contracts.mockUsdc)" 60 7200 200)
echo "weth=${#ARGS_WETH} adapter=${#ARGS_ADAPTER} hook=${#ARGS_HOOK}"
```
**Kết quả mong đợi:** `weth=450 adapter=322 hook=450` (số ký tự gồm `0x`). MockUSDC không có đối số.
Nếu số khác: DỪNG; thứ tự/loại tham số phải khớp `DeploySepolia.s.sol` (`_wethInit`, `_adapterInit`, `_hookArgs`) và `deploy-plan-sepolia.md` mục 2.

**Bước 6.2 — [chỉ đọc mạng công khai, nhưng gửi mã nguồn lên Etherscan] Owner duyệt trước khi gửi.** Mã nguồn này là mã công khai của dự án, không chứa bí mật. Verify một hợp đồng mỗi lần, đọc kết quả rồi mới làm cái kế tiếp:
```bash
COMMON="--chain 11155111 --compiler-version 0.8.26 --num-of-optimizations 200 --via-ir --evm-version cancun --watch"

forge verify-contract "$(mf contracts.mockWeth)" \
  lib/v4-periphery/lib/v4-core/lib/solmate/src/test/utils/mocks/MockERC20.sol:MockERC20 \
  --constructor-args "$ARGS_WETH" $COMMON 2>&1 | nourl | tee "$P74/verify-mockweth.txt"

forge verify-contract "$(mf contracts.mockUsdc)" \
  test/integration/v4/helpers/MockUSDC.sol:MockUSDC $COMMON 2>&1 | nourl | tee "$P74/verify-mockusdc.txt"

forge verify-contract "$(mf contracts.adapter)" \
  src/tradeguard/oracle/ChainlinkOracleAdapter.sol:ChainlinkOracleAdapter \
  --constructor-args "$ARGS_ADAPTER" $COMMON 2>&1 | nourl | tee "$P74/verify-adapter.txt"

forge verify-contract "$(mf contracts.hook)" \
  src/tradeguard/LiqSentryHook.sol:LiqSentryHook \
  --constructor-args "$ARGS_HOOK" $COMMON 2>&1 | nourl | tee "$P74/verify-hook.txt"
```
Hook được deploy bằng CREATE2: Etherscan nhận theo **địa chỉ**, nên đối số constructor đã mã hóa ở 6.1 là thứ quyết định. Khóa API lấy từ biến môi trường `ETHERSCAN_API_KEY` (đừng đặt nó trên dòng lệnh).
**Kết quả mong đợi:** mỗi lệnh kết thúc bằng thông báo xác minh thành công ("Pass - Verified" hoặc tương đương). Mở trang hợp đồng trên Etherscan, thấy tab Contract có dấu xác minh; ghi lại **địa chỉ** (không cần hash giao dịch).
**Nếu khác:** báo "bytecode mismatch" hay lỗi API: DỪNG, **đừng đoán cờ**. Kết quả chỉ là khớp một phần (partial match) thì ghi lại và báo Owner, không coi là lỗi nhưng cũng không coi là xác minh đầy đủ.
Giới hạn: verify trên Etherscan là nguồn công khai khớp bytecode; nó không thay cho review độc lập.

---

## 7. Thu bằng chứng cho `docs/evidence/`

### 7.1 Quy tắc hash (đã có trong repo)
- `AGENTS.md:48`: evidence (log lệnh, receipt, báo cáo) để **ngoài repo** ở `~/liqsentry-clean-checks/`.
- `script/ci/verify.sh` (bước vệ sinh): từ chối chuỗi `0x` + 64 hex trong `src/`, `script/`, `.github/`, `apps/web/` và các chuỗi giống khóa/seed/khóa API.
- Quy ước P7-3b (`deploy-plan-sepolia.md` mục 9, `RUNBOOK-R2-L3.md` mục 4): **không** ghi hash giao dịch đầy đủ, URL RPC, khóa hay manifest thật vào file tracked; chuỗi 64-hex duy nhất được phép là digest sha256 trong `freeze-manifest.md`.
- Master Spec dòng 575–582 (Evidence bundle chuẩn): `SEPOLIA-RECEIPTS.md` **chỉ** được tạo khi có giao dịch thật, kèm chain id và explorer links. Đó là nơi **duy nhất** trong repo có thể chứa liên kết giao dịch, và chỉ sau khi Owner duyệt từng nội dung.
  Địa chỉ hợp đồng thật (40 hex, công khai) chỉ vào tài liệu có nguồn do Owner duyệt (`deploy-plan-sepolia.md` mục 5).
- Thư mục hiện có là `docs/evidence/p7/` (chữ thường), Spec ghi `docs/evidence/P<N>/`: Owner chọn một tên và giữ nhất quán.

### 7.2 Thu gì, ở đâu
Mọi thứ dưới đây nằm ở `~/liqsentry-clean-checks/p7/p7-4/` (ngoài repo): `sources-only.txt` (2.1), `simulate-A.log` (2.3), `deploy/` (3.1 và 3.2: `manifest-A/B/C.json`, `stage-*-simulation.log`, `stage-*-broadcast.log`, `stage-*-receipts.txt`, `stage-status.txt`), `h3-stage-A.txt` và `h3-stage-B.txt` (3.1), `receipts-gas.txt` (4.1), `h3-full.txt` (4.3), `check-swaps.log` (4.4), `guard-real-readonly.txt` (7.4), `verify-*.txt` (6.2), và các log `repin-*.log` (mục 8).
Chỉ sau khi Owner duyệt mới đưa **bản tóm tắt đã làm sạch** vào `docs/evidence/…` (không hash giao dịch đầy đủ, không URL RPC).

### 7.3 Ba loại bằng chứng Owner yêu cầu và công cụ hiện có
1. **Swap thành công.** Có: swap **mô phỏng** qua router thật (4.4; đã chạy thật trên Sepolia 03/12/2026, `ALL PASSED`, không gửi giao dịch). Có công cụ ký ở mức fork: `scripts/evidence_swap.ts --execute` (SDK dựng calldata, đã thử trên fork bằng `script/sepolia/evidence_swap_fork.sh`, cả hai chiều); **chưa dùng trên Sepolia thật**. Swap thật trên Sepolia làm ở **P7-5 qua giao diện web** (Owner đã chốt); không tự gõ `cast send` tay vào UniversalRouter. (Nếu re-pin phải kéo giá ở mục 8, giao dịch kéo là một swap thật theo chiều cải thiện, có cổng duyệt riêng.)
2. **Swap bị guard chặn (mô phỏng/eth_call, không gửi giao dịch).** Có, trên **fork** của Sepolia (không phải pool thật): `script/sepolia/fork_check.sh` cho `StaleOraclePrice` (oracle cũ hơn 7200 giây, cả hai chiều) và `OracleDecimalsMismatch`; script H3 chạy lại trên fork cho thấy giá pool lệch bị kiểm P03 bắt  **[đã thử trên fork]**.
   Trên **pool thật**: có chế độ chỉ-đọc `real-readonly` (mục 7.4): `eth_call` tại một block, không khóa, không giao dịch, thử chiều nào cũng được  **[đã thử trên fork; đã chạy thật (chỉ đọc) trên Sepolia 03/12/2026 tại block 12263049, cả hai chiều PASS: `docs/evidence/p7/sepolia-guard-readonly-2026-12-03.txt`]**. Đây là bằng chứng `eth_call` (Master Spec P0-D06, dòng 1985), **không** phải giao dịch đã xác nhận; Owner đã chốt chấp nhận loại bằng chứng này cho P7-4 (mục 10, quyết định 2), còn Master Spec vẫn ghi OPEN.
3. **Vòng đời LP.** Có: nạp thanh khoản ban đầu là T11 (H3 kiểm chủ NFT, `PoolKey` NFT và thanh khoản vị thế). Vòng đời đầy đủ (tăng, giảm, thu phí, đốt NFT) đã có trên **Anvil local** (`script/local/p302_run.sh`, Master Spec P3-02) và công cụ ở mức **fork Sepolia** (`scripts/evidence_lp.ts`, thử bằng `script/sepolia/evidence_lp_fork.sh`); **chưa chạy trên Sepolia thật**. Owner đã chốt làm vòng đời LP trên Sepolia ở **P7-5 qua giao diện web** (quyết định 3 ở mục 10). `README.md` vẫn ghi Sepolia "Not started": chưa sửa ở P7-4b, việc của Owner.

### 7.4 Bằng chứng: swap bị guard chặn trên pool thật  **[đã thử trên Anvil fork (cả hai thứ tự token v1/v2, `script/sepolia/evidence_guard_fork.sh`); đã chạy thật (chỉ đọc) trên Sepolia 03/12/2026 tại block 12263049, cả hai chiều PASS]**
Chỉ đọc, **không cần khóa, keystore hay mật khẩu**. Cần biến `LIQSENTRY_SEPOLIA_RPC_URL` (mục 1.6) và `manifest-C.json`. Chạy **sau khi deploy xong và 4.3 PASS**. Người gọi mặc định là ví deployer ghi trong manifest (ví giữ token giả); đổi bằng `--caller <địa chỉ>`.
```bash
node scripts/evidence_blocked_swap.ts real-readonly --manifest "$MANIFEST" 2>&1 | nourl | tee "$P74/guard-real-readonly.txt"
echo "exit=${PIPESTATUS[0]}"
```
Không có cờ `--execute`/`--unlocked`/`--push`/`--expect`: chế độ này từ chối chúng (exit 2). RPC không đặt thì `NOT RUN` (exit 3).

**Chế độ này làm gì (không có thay đổi trạng thái nào):**
- Đọc ở **một block cố định** (số block ở hàng `R01`): giá pool, giá oracle, độ lệch bps, số dư token giả của người gọi. Chỉ dùng 5 method RPC (`eth_chainId`, `eth_blockNumber`, `eth_getBlockByNumber`, `eth_call`, `eth_getCode`); mọi method khác và mọi `eth_call` kèm state override bị từ chối trong mã. Hàng `R90` liệt kê method đã dùng. Không có `anvil_*`, không có giao dịch, không có khóa.
- Hook chỉ nhìn giá **trước** swap (`src/tradeguard/LiqSentryHook.sol:35-47`), nên khi pool đang đúng giá thì **một** swap, lớn cỡ nào cũng không bị chặn. Vì vậy công cụ mô phỏng **một lệnh router có hai swap cùng chiều** (swap "đẩy giá" rồi một swap "thăm dò" cỡ 10 USD) và tìm, bằng chia đôi liên tiếp trên `eth_call`, lượng đẩy nhỏ nhất làm hook từ chối swap thăm dò. Hook xét từng swap một; đây là cơ chế R2-L1 mà Owner đã chấp nhận là giới hạn đã biết (Master Spec dòng 222, ghi vào TH-049 dòng 2909). Cả hai chiều đều được thử.
- Lượng đẩy tối đa bị giới hạn bởi **số dư token giả thật** của người gọi (không đoán, không ghi đè số dư).

**Cách đọc kết quả:**

| Hàng | Nghĩa |
|---|---|
| `R12` / `R22` **PASS** | Với chiều đó (`R12` = WETH vào, `R22` = USDC vào), sau khi đẩy lượng ghi ở dòng, hook từ chối swap thăm dò bằng `WorseningSwapBlocked` (selector `0xdbbb4541`, bọc trong `WrappedError` có đích là hook của pool) với số giá của chính hook và độ lệch bps lớn hơn M (200). |
| `R13` / `R23` **PASS** | Ngay dưới lượng đó, cùng lệnh **không** bị chặn: tức là có ngưỡng thật, không phải lệnh luôn bị từ chối. |
| `R14` / `R24` INFO | Cùng lượng nhưng chỉ **một** swap thì không bị chặn (đúng thiết kế, hook quyết định theo giá trước swap). |
| `R11` / `R21` **PASS** "bị chặn tự nhiên" | Pool đã lệch quá M so với oracle (Sepolia không có người arbitrage): một swap nhỏ theo chiều xấu đi bị chặn ngay, công cụ **không tìm thêm**; chiều còn lại là hàng đối chứng (không bị chặn). Bằng chứng trực tiếp nhất, không cần mint. |
| `R12` / `R22` **NOT RUN** "KHÔNG ĐỦ SỐ DƯ" | Số dư không đủ để vượt M. Exit 3. Dòng ghi lượng cần mint (đơn vị nhỏ nhất), địa chỉ token và selector. Xem dưới. |
| bất kỳ hàng **FAIL** | Exit 1: hook không chặn dù đẩy tới trần `--ceiling-usd` (mặc định 1 tỷ USD), hoặc hook từ chối vì lý do khác, hoặc revert không giải mã được. **DỪNG**, lưu log, không sửa tay. |

Exit: 0 mọi hàng đạt | 1 có FAIL | 2 cờ sai | 3 NOT RUN (thiếu RPC hoặc KHÔNG ĐỦ SỐ DƯ) | 4 sai chain id hoặc manifest hỏng.

**Khi gặp "KHÔNG ĐỦ SỐ DƯ" (một bước ký thêm, riêng, ngoài ba chặng deploy):**
1. Đọc từ dòng đó: token nào, bao nhiêu đơn vị nhỏ nhất (`units`) cần mint.
2. **Owner duyệt trước**, rồi ký **một giao dịch riêng cho mỗi token** bằng hàm mint thật của hợp đồng token giả, `mint(address,uint256)` (selector `0x40c10f19`, mint công khai, token giả, chỉ tốn gas Sepolia). Số `UNITS` lấy đúng từ dòng của công cụ:
```bash
# [KÝ] mật khẩu keystore gõ tay; ví nhận là ví deployer (người gọi của công cụ)
cast send "$(mf contracts.mockWeth)" "mint(address,uint256)" "$OWNER_ADDR" <UNITS> --account "$KEYSTORE" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" 2>&1 | nourl | tee "$P74/guard-mint-weth.log"
# chiều USDC: thay mockWeth bằng mockUsdc và UNITS bằng số ở hàng R22; file log guard-mint-usdc.log
```
   Đầu ra của `cast send` chứa hash giao dịch: chỉ lưu ở `$P74/` (ngoài repo), không đưa vào file tracked (quy tắc 7.1).
3. Chạy lại lệnh `real-readonly` ở trên. Chỉ cần mint cho chiều nào Owner muốn chứng minh; ghi rõ chiều nào đã làm.

**Quyết định P0-D06 (Master Spec dòng 1985):** bằng chứng này là `eth_call` kèm ngữ cảnh block (số block ở `R01`), cho phép thay cho giao dịch revert thật để khỏi tốn gas chỉ vì cần một hash; **tuyệt đối không gọi nó là giao dịch đã xác nhận**, và hàng `R03` của công cụ in sẵn câu đó. Owner đã chọn `eth_call` (P7-4b, 03/12/2026); việc sửa tiêu chí P7 baseline là của Owner và **chưa làm**: Master Spec dòng 917 và 2700 vẫn ghi lựa chọn là OPEN. Công cụ **không** gửi giao dịch revert thật; muốn có hash thì cần một cổng ký riêng và tốn gas.

**Giới hạn nói thẳng:** (a) đây là mô phỏng tại một block, oracle Sepolia nhích theo thời gian nên lượng chặn thay đổi giữa các lần chạy; (b) hai swap trong một lệnh dựa vào R2-L1: nó chứng minh hook chặn khi giá trước swap đã lệch quá M, không phải một swap đơn bị chặn trên pool đang đúng giá (với hook này điều đó không xảy ra); (c) đã chạy thật một lần ở block 12263049 (03/12/2026); số liệu của lần sau sẽ khác vì oracle nhích; (d) lượng đẩy làm hook chặn ở lần chạy thật: ≈ 607 665 USD (chiều WETH vào, 403,39 mockWETH) và ≈ 173 115 USD (chiều USDC vào), nên Owner đã mint thêm token giả cho ví deployer (3 giao dịch, `docs/evidence/p7/sepolia-deploy-2026-12-03.txt` mục 6).

---

## 8. Nhắc: chạy re-pin trước MỖI buổi demo

Giá Chainlink ETH/USD nhích theo thời gian còn giá pool đứng yên. Khi lệch quá M = 200 bps, hook (đúng thiết kế) chặn swap theo chiều làm xấu thêm, và demo trông như hỏng. Vì vậy trước mỗi buổi demo:
```bash
script/sepolia/repin.sh --manifest "$MANIFEST"                          # chỉ đọc, mặc định --dry-run
python3 -I scripts/post_deploy_check.py --manifest "$MANIFEST" --expect-owner "$OWNER_ADDR"
```
**Kết quả mong đợi:** `action=noop`, `deviationBps` không quá 20, `CROSSCHECK PASS`; rồi `RESULT: PASS (38 checks)`.
**Nếu `action=pull`** (pool lệch hơn ngưỡng): đó là một giao dịch ký. **Owner duyệt trước khi ký**, làm đúng `RUNBOOK-R2-L3.md` mục 3 (mô phỏng có `--max-in`, rồi `--execute --chain-id 11155111 --account "$KEYSTORE" --sender "$OWNER_ADDR"`).
Công cụ chỉ kéo về giá **lấy từ oracle** (không có tham số giá đích).
**Dry-run chỉ-đọc trên pool thật (03/12/2026):** oracle 1506,4; giá pool 1523,04; lệch 111 bps (ngưỡng re-pin 20); `action=pull`; `CROSSCHECK PASS` (`docs/evidence/p7/sepolia-guard-readonly-2026-12-03.txt` mục 5). Chưa ký gì.
**Gas của re-pin (P7-4b).** Từ `6ea6848`, `repin.sh --execute` lấy giới hạn gas từ **node Sepolia** (`scripts/node_gas.py --stage R`, một `eth_simulateV1` chỉ-đọc), in bảng có nguồn từng số và dừng **trước** ô xác nhận, chưa gửi gì, với mã 10 (mô phỏng không-ký thất bại), 11 (không lập được bảng gas), 14 (node không trả lời), 15 (một giao dịch revert trên node), 16 (vượt trần 16 777 216 gas), 17 (chi phí tối đa vượt `LS_GAS_BUDGET_ETH` hoặc không đọc được giá gas). Trước đó nó dùng gas của mô phỏng cục bộ, cùng lỗi với sự cố gas ở mục 2.4.
Đo chỉ-đọc trên pool thật: 4 giao dịch (tạo `PoolSwapTest` 7 995 353; `approve` 127 869; `swap` 298 885; `approve(0)` 23 892), tổng **8 445 999** so với 1 832 101 cục bộ (4,61 lần); giới hạn lớn nhất 10 393 959 = **62,0%** trần mỗi giao dịch (dưới ngưỡng cảnh báo 80%). Ví đủ token nên bước mint phần thiếu không nằm trong phép đo.
**Chưa từng được thử (nói thẳng):** `repin.sh --execute --account` chưa bao giờ ký thật, lời nhắc gõ chain id của nó cũng vậy, và **gas thật của lần re-pin chưa được kiểm bằng biên lai**: chỉ có phép đo chỉ-đọc ở trên. (Đường `--account` và ô mật khẩu qua ống lọc của wrapper đã chạy thật ở `deploy_stage.sh`, mục 3.1; `repin.sh` là script khác.)

---

## 9. Sự cố thường gặp (đều: dừng, đọc, ghi lại, không "thử lại cho chắc")

| Thấy gì | Nghĩa là | Làm gì |
|---|---|---|
| `STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3` | có người (hoặc chính ta lần trước) đã khởi tạo pool | mục 2.5, RUNBOOK mục 3; không ký |
| `WrongChain` | RPC không phải Sepolia | kiểm 1.6; đừng tiếp tục |
| `GasPriceAboveCap` | giá gas lúc mô phỏng cao hơn trần | chờ, hoặc Owner đổi trần có ghi chép |
| `MissingCode`, `FeedMismatch`, `GetterMismatch` | địa chỉ tham chiếu sai/đổi hoặc RPC trả lạ | DỪNG; đối chiếu `sepolia-sources.md`; không sửa địa chỉ bằng tay |
| `HookBitsWrong`, `HookSaltNotFound` | không đào được địa chỉ hook đúng mặt nạ | DỪNG, báo Owner (không thử salt khác bằng tay) |
| `AddressMismatch` | địa chỉ deploy khác địa chỉ dự đoán | DỪNG, báo Owner |
| `ManifestMissing`, `ManifestMismatch`, `ManifestVersionMismatch`, `PrevCheckFailed`, hoặc `needs the manifest of stage …` | manifest chặng trước thiếu, bị sửa, khác ví ký, khác phiên bản salt, hoặc chuỗi không khớp | DỪNG; không sửa manifest bằng tay; chạy lại kiểm của chặng trước (`--stage`) và báo Owner |
| mã 14 `the node could not be asked for the gas`, 15 `… REVERTS on the node`, 16 `… per-transaction cap`, 17 `… above the budget` | wrapper dừng trước ô xác nhận, không gửi gì (2.4) | đọc bảng; làm theo bảng ở 2.4; không điền gas bằng tay |
| giao dịch có `status 0` mà giới hạn đã ký thấp hơn nhiều so với gas node cần (sự cố P7-4: giới hạn 985 367, node cần cỡ 4,7 triệu) | thiếu gas ở lệnh gọi bên trong; giao dịch revert nhưng vẫn tốn gas và nonce | DỪNG; 3.3 (mục "đã có giao dịch hỏng vì hết gas"); không đổi salt |
| `StageRequired` | chạy script thẳng mà không có `LS_STAGE` | dùng `deploy_stage.sh --stage A|B|C` |
| `the confirmation text did not match: NOTHING was sent` | gõ sai chuỗi xác nhận | không gửi gì; chạy lại lệnh chặng đó và gõ đúng `APPROVE-<chặng>-11155111` |
| `PriceOutOfBounds`, `PriceRoundTrip`, `StaleOraclePrice`, `OracleUnavailable` | oracle bất thường hoặc cũ | chờ feed cập nhật, đọc lại 2.2, mô phỏng lại |
| `PostCheckFailed` | khẳng định sau deploy không đạt | DỪNG; chạy 4.3 để xem chỗ nào; không làm demo |
| H3 có `FAIL` | triển khai không đúng bản đóng băng/dây nối | DỪNG; gửi `h3-full.txt` cho Owner |
| `forge` in `Compiling N files` với N lớn | build lạnh, RAM có nguy cơ | Ctrl+C; `script/ci/staged_build.sh` |
| Hết ETH giữa chừng | không đủ gas | xin thêm ở faucet; chạy lại lệnh của chặng đang dở (theo 3.3) nếu pool chưa khởi tạo |

---

## 10. Giới hạn nói thẳng và quyết định chờ Owner

**Đã chạy thật ở P7-4 (03/12/2026, Owner ký):** `forge script --account` qua `deploy_stage.sh` (ba chặng A, B, C); ô hỏi mật khẩu khi đầu ra `forge` đi qua ống lọc của wrapper; `forge verify-contract` (cả bốn "Pass - Verified"); kiểm H3 trên deploy thật (38/38); `CheckSepoliaDeployment` (mô phỏng); bằng chứng `real-readonly` (hai chiều PASS); dry-run re-pin.
**Vẫn chưa từng được thử:** `repin.sh --execute --account` và lời nhắc chain id của nó (chưa ký re-pin thật); gas thật của re-pin; RUNBOOK trường hợp A (chỉ chạy trên fork); swap thật, nạp/rút thanh khoản và đốt NFT trên Sepolia (P7-5, qua web); một giao dịch swap bị guard chặn có hash thật (Owner chọn bằng chứng `eth_call`); tạo keystore trong phiên có AI (1.3).
**Số liệu gas:** số trên Anvil fork chỉ là tham chiếu (thấp hơn Sepolia thật 3 đến 7 lần). Số thật là biên lai ba chặng ngày 03/12/2026 (tổng 21 635 722, bằng đúng dự đoán của node lúc lập bảng; 2.4). Cơ chế "gas từ node" đã chạy thật ở ba chặng của `deploy_stage.sh`; ở `repin.sh` mới chỉ diễn tập trên Anvil (chứng minh cơ chế, không chứng minh số gas) và đo chỉ-đọc (mục 8). Trần `GAS_PRICE_CAP_GWEI` chỉ kiểm giá lúc mô phỏng; `forge` hỏi node lại lúc gửi nên giới hạn gửi có thể lệch vài phần trăm so với bảng.
**Kỳ vọng "pool đúng giá oracle"** chỉ đúng ở thời điểm khởi tạo; sau đó cần re-pin (mục 8).

**Quyết định chờ Owner:**
1. ~~Ký theo lô hay chia chặng?~~ **Đã giải quyết ở P7-3b phần C:** ba chặng A/B/C (mục 3), mỗi chặng có bảng giao dịch chờ ký và chuỗi xác nhận. Còn mở: Owner có muốn cổng chi tiết hơn (từng giao dịch trong chặng) hay không; hiện chưa có và nói thẳng ở 3.0. *P7-F5a (Owner, 16/12/2026): **CHẤP NHẬN cho testnet**, không làm cổng từng giao dịch; lý do ở `THREAT-MODEL.md` mục 6.*
2. **Bằng chứng "swap bị chặn" trên pool thật:** **ĐÃ CHỐT (Owner, P7-4b, 03/12/2026):** chấp nhận `eth_call` kèm block (P0-D06), không đòi giao dịch revert thật; đã chạy thật ở block 12263049 (mục 7.4, `docs/evidence/p7/sepolia-guard-readonly-2026-12-03.txt`). Còn mở cho Owner (lúc ghi, 03/12/2026): Master Spec dòng 917 và 2700 vẫn ghi OPEN và tiêu chí P7 baseline chưa sửa (AI không sửa Master Spec); *P7-F5a (16/12/2026): phần này **ĐÃ ĐÓNG**: Master Spec v2.48 ghi P0-D06 "đã chốt" (đoạn P0-D06 ở §1 và dòng "§1 P7 rejected tx thật vs FR-022/P0-D06" của bảng đối chiếu), và tiêu chí "PASS khi" của P7 đã ghi bằng chứng chính là `eth_call` tại một block. Ý còn lại dưới đây (lần mint mockWETH thứ hai) chưa được Owner xác nhận và không nằm trong F5a;* và việc mint thêm token giả: bằng chứng có **3** giao dịch mint (2 mockWETH, 1 mockUSDC) trong khi chỉ dẫn gốc nói 2, Owner cần xác nhận lần mint mockWETH thứ hai là chủ ý. *P7-F5c (16/12/2026): **ĐÃ ĐÓNG**, kết quả tra trong bằng chứng có sẵn (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt` mục 6; không gọi mạng): ba lần mint đều nằm ngoài ba chặng, do Owner ký để bằng chứng real-readonly đủ số dư, tất cả success: mint MockWETH block 12263036, mint MockUSDC block 12263040, mint MockWETH lần hai block 12263048 (gasUsed 42 342). Số dư người gọi ở block 12263049 là 650 mockWETH và 350 000 mockUSDC, đúng số dư mà `docs/evidence/p7/sepolia-guard-readonly-2026-12-03.txt` dùng. Bằng chứng không ghi lý do của lần mint thứ hai; token giả, mint miễn phí, chỉ tốn gas Sepolia.* *P7-F5B (Owner, 16/12/2026): việc bằng chứng không ghi **lý do** của lần mint thứ hai được **chấp nhận**: giao dịch được hạch toán đầy đủ (block, gasUsed, success) và số dư sau đó khớp `docs/evidence/p7/sepolia-guard-readonly-2026-12-03.txt`, nên không có gì bất thường cần giải thích. Tệp trong `docs/evidence/` giữ nguyên, không sửa.*
3. **Vòng đời LP và swap thật trên Sepolia:** **ĐÃ CHỐT:** làm ở **P7-5 qua giao diện web**, không có script ký riêng ở P7-4. Công cụ ở mức fork có sẵn (mục 7.3).
4. **Nơi lưu bằng chứng trong repo:** **ĐÃ CHỐT:** `docs/evidence/p7/` (chữ thường); **không** tạo `SEPOLIA-RECEIPTS.md` lúc này. Ba file tóm tắt đã làm sạch (không hash giao dịch, không URL) nằm ở đó; bản gốc ngoài repo.
5. **Ngân sách và giá tham chiếu gas (sự cố gas P7-4):** **ĐÃ CHỐT:** `LS_GAS_BUDGET_ETH` 0,03 ETH **mỗi chặng**, trần `GAS_PRICE_CAP_GWEI` 5. Ở trần 5 gwei chặng A cần ≈ 0,0735 ETH, vượt 0,03 (chỉ thông tin, không phải điều kiện dừng); ở giá lúc ký (24 đến 25 wei) chi phí tối đa dưới 10⁻⁹ ETH mỗi chặng. Còn mở: hook ở 45 đến 58% trần giao dịch (chấp nhận hay đòi giảm kích thước), hệ số ×1,30, và giá tham chiếu 2 lần giá hiện tại cho chi phí tối đa. *P7-F5a (Owner, 16/12/2026): **CHẤP NHẬN cho testnet**; lý do ở `THREAT-MODEL.md` mục 6.*
6. ~~**Duyệt lần ký thật của re-pin** (mục 8) sau khi Owner đọc bảng gas của chính nó (gas thật chưa kiểm bằng biên lai).~~ **ĐÓNG VÌ KHÔNG CÒN CẦN (Owner, P7-F5a, 16/12/2026).** Lần ký re-pin thật phục vụ việc kéo giá pool để dựng cảnh swap bị chặn cho ảnh demo. Mục tiêu đó đã đạt mà không cần kéo giá: ngày 12/12/2026 pool tự lệch oracle 333 bps và cảnh bị chặn được chụp trên Sepolia thật (block 12 322 853, `WorseningSwapBlocked`; ảnh `docs/evidence/p7/swap-blocked-2026-12-12-block-12322853.png`, thêm ở commit `7b391c9` với tên `docs/images/04-swap-blocked-expert.png`; cách tính lại 333 bps ở README mục "The 333 bps deviation, recomputed from the revert arguments"). `repin.sh --execute` vẫn **chưa từng chạy thật**: công cụ còn đó cho lúc cần, nhưng không còn là việc chờ duyệt.
7. Các việc còn mở từ trước: D4 (LICENSE) và D5 (ví deployer riêng của Owner; checklist này giả định ví ở 1.3 chính là D5). *P7-F5a (Owner, 16/12/2026): cả hai **ĐÃ ĐÓNG**. D4: giấy phép MIT, văn bản ở `LICENSE` ở gốc repo, ngoại lệ từng file ở `NOTICE`. D5: ví deployer là ví ở mục 1.3, ví đã ký ba chặng A/B/C ngày 03/12/2026 (`docs/evidence/p7/sepolia-deploy-2026-12-03.txt`, "Người ký: ví của Owner, keystore").*
