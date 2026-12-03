# CHECKLIST P7-4 — deploy LiqSentry lên Sepolia, từng bước (dành cho Owner)

**Phạm vi.** Lần deploy thật đầu tiên lên Sepolia (testnet) của bộ demo P7-3b: token giả, adapter Chainlink ETH/USD, hook TradeGuard, một pool.
**Căn cứ.** `docs/deploy/deploy-plan-sepolia.md` (kế hoạch, tham số, gas), `docs/deploy/RUNBOOK-R2-L3.md` (khi pool đã bị khởi tạo/dời giá),
`docs/deploy/sepolia-sources.md` (địa chỉ tham chiếu có nguồn), `docs/deploy/freeze-manifest.md` (mã đóng băng), Master Spec (nguồn sự thật; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng).
**Trạng thái tài liệu.** Do model viết, tự rà (self-review), KHÔNG phải independent review. Chưa có lệnh nào trong tài liệu này được chạy trên Sepolia thật; mỗi bước ghi rõ
**[đã thử trên Anvil fork]** hoặc **[chưa thử]**. Trạng thái tối đa của việc này là PASS_CANDIDATE; chỉ Owner cấp PASS.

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

### 1.3 Keystore (ví của Owner, mật khẩu gõ tay)  **[chưa thử]**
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

### 1.4 Địa chỉ ví → biến `OWNER_ADDR`  **[chưa thử]**
```bash
OWNER_ADDR=$(cast wallet address --account "$KEYSTORE")     # hỏi mật khẩu keystore (ô ẩn)
echo "$OWNER_ADDR"
```
**Kết quả mong đợi:** một địa chỉ dạng `0x…` (40 hex), đúng địa chỉ lúc tạo ở 1.3. Địa chỉ ví là thông tin công khai; ghi vào ghi chú ngoài repo.

### 1.5 ETH Sepolia từ faucet
Xin ETH testnet từ một faucet Sepolia do Owner chọn (checklist này không ghi liên kết chưa kiểm). Chỉ gửi **địa chỉ ví** cho faucet, không gửi gì khác.
Cần khoảng **0,03 ETH** (ước tính ở mục 2.4: trần khoảng 0,026 ETH ở giá gas 5 gwei, cộng dư; thường dùng ít hơn nhiều). Kiểm số dư sau khi đặt RPC ở 1.6.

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
MANIFEST="$P74/manifest.json"                      # file này được tạo ở mục 4.2, NGOÀI repo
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
Nếu `out/` và `cache/` chưa có (cây mới clone) hoặc nghi ngờ, **trước hết** chạy `script/ci/bootstrap.sh` rồi `script/ci/staged_build.sh` (khoảng 12 phút, đỉnh dưới 1,5 GB RAM).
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

### 2.3 Mô phỏng deploy trên Sepolia thật (KHÔNG có `--broadcast`, không cần keystore)  **[đã thử trên Anvil fork; trên Sepolia thật chưa]**
Script tự kiểm mọi địa chỉ tham chiếu on-chain trước khi làm gì, tính trước địa chỉ 4 hợp đồng (CREATE2, salt theo `LS_SALT_VERSION`, mặc định `v1`), đào salt cho hook và **dừng nếu pool đã khởi tạo**.
Trần giá gas của script là `GAS_PRICE_CAP_GWEI` (mặc định 5; Owner có thể đặt thấp hơn, ví dụ 3).
```bash
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
. script/sepolia/addresses_env.sh >/dev/null
export GAS_PRICE_CAP_GWEI=5
forge script script/sepolia/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" --sender "$OWNER_ADDR" 2>&1 | nourl | tee "$P74/simulate.log"
```
**Kết quả mong đợi:** dòng `Script ran successfully.` ở đầu log, có các dòng kế hoạch (chain id 11155111, địa chỉ 4 hợp đồng, hook có `addr & 0x3FFF == 0x0080`), dòng giá khởi tạo bằng giá oracle (`deviation` bằng 0),
`gasprice(wei)=` không vượt trần, các dòng gas (mục 2.4), một dòng `LS_MANIFEST_JSON`, và không có giao dịch nào được gửi (không có `--broadcast`).
**Nếu khác:** xem bảng sự cố ở mục 9. Gặp `GasPriceAboveCap` thì giá gas đang cao hơn trần: chờ rồi mô phỏng lại, hoặc Owner tự quyết đổi trần (ghi lại).

### 2.4 Đọc ước tính gas và chọn trần
Trong log mô phỏng có **ba** con số khác nhau; đừng nhầm:

| Con số | Ở đâu | Ý nghĩa |
|---|---|---|
| `gas(simulation) … total=` và `estimated cost at cap price (wei)=` | dòng do script in | độ lệch `gasleft()` trong mô phỏng, **thấp hơn thực tế**; chỉ để tham khảo |
| `Estimated total gas used for script:` và `Estimated amount required:` | cuối log do `forge` in | ước tính thận trọng của forge theo giá gas lúc mô phỏng; **dùng làm số duyệt ngân sách** |
| Gas receipt đo ở dry-run Part A | `deploy-plan-sepolia.md` mục 4 | 11 giao dịch, tổng **3 634 324** gas (đo trên Anvil fork, chưa có đo trên Sepolia thật) |

Phép nhân tham khảo (chỉ là số học): 3 634 324 gas × 1 gwei ≈ 0,0036 ETH; × 5 gwei ≈ 0,0182 ETH. Ước tính forge ở dry-run Part A là 5 184 936 gas, nên ở 5 gwei là trần khoảng 0,0259 ETH.
**Quy tắc duyệt:** lấy `Estimated amount required:` của lần mô phỏng thật; nếu lớn hơn số dư ví hoặc lớn hơn ngân sách Owner đã nói, DỪNG. Trần `GAS_PRICE_CAP_GWEI` chỉ kiểm giá **lúc mô phỏng**; giá lúc gửi có thể khác (giới hạn nói thẳng ở mục 10).

### 2.5 Pool đã được khởi tạo? → RUNBOOK, không ký
Nếu log mô phỏng có dòng **`STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3 (không tiếp tục)`** (script thoát khác 0):
**KHÔNG ký, KHÔNG chạy lại cho tới khi đọc RUNBOOK.** Mở `docs/deploy/RUNBOOK-R2-L3.md`, mục 3, và chọn trường hợp A/B/C cùng Owner.
Trường hợp A (PoolKey mới) dùng đúng lệnh ở mục 3.1 dưới đây nhưng đặt thêm `LS_SALT_VERSION=v2` **ở mọi lệnh** (mô phỏng, deploy, và ghi `saltVersion` vào ghi chú); địa chỉ và `poolId` sẽ khác bản `v1`  **[đã thử trên Anvil fork]**.
Script không có đường "tiếp tục trên pool đã khởi tạo" (giới hạn có chủ đích).

### 2.6 Cổng G0 — duyệt kế hoạch  **Owner duyệt trước khi ký**
Trước khi sang mục 3, Owner xem lại và đánh dấu:
- [ ] 1.2 sạch, đúng bản; 2.1 `RESULT: PASS (11 checks)`; 2.2 feed tươi.
- [ ] Mô phỏng 2.3 chạy xong, không có `STOP`, giá khởi tạo bằng giá oracle.
- [ ] Chi phí ở 2.4 nằm trong ngân sách; số dư ví đủ.
- [ ] Danh sách 11 giao dịch ở 3.0 đã đọc kỹ.

---

## 3. Deploy thật — thứ tự giao dịch và cổng duyệt

### 3.0 Danh sách giao dịch (một script, một người ký, 11 giao dịch)
Script gửi theo thứ tự dưới đây. Gas là số receipt đo ở dry-run Part A (Anvil fork); `token0/token1` là hai token giả sắp theo địa chỉ (script tự sắp).

| # | Giao dịch | Gas dry-run | **Owner duyệt trước khi ký** |
|---|---|---|---|
| T1 | deploy MockWETH (CREATE2) | 713 389 | [ ] |
| T2 | deploy MockUSDC (CREATE2) | 691 243 | [ ] |
| T3 | deploy `ChainlinkOracleAdapter` (CREATE2): feed, 8, 7200, MockWETH, MockUSDC | 328 940 | [ ] |
| T4 | deploy `LiqSentryHook` (CREATE2, salt đã đào; địa chỉ có `addr & 0x3FFF == 0x0080`): tham số `(PoolManager, adapter, MockWETH, MockUSDC, 60, 7200, 200)` | 1 108 401 | [ ] |
| T5 | `mint` token0 giả cho ví Owner (miễn phí) | 68 098 | [ ] |
| T6 | `mint` token1 giả cho ví Owner (miễn phí) | 68 178 | [ ] |
| T7 | `token0.approve(Permit2, số tiền cần)` | 45 877 | [ ] |
| T8 | `Permit2.approve(token0, PositionManager, số tiền cần, hạn 1 giờ)` | 47 626 | [ ] |
| T9 | `token1.approve(Permit2, số tiền cần)` | 45 925 | [ ] |
| T10 | `Permit2.approve(token1, PositionManager, số tiền cần, hạn 1 giờ)` | 47 674 | [ ] |
| T11 | `PositionManager.multicall([initializePool, MINT_POSITION + SETTLE_PAIR])`: khởi tạo pool và nạp thanh khoản trong **một** giao dịch (TH-025: số tiền tối đa bằng đúng vốn gốc; nếu có ai khởi tạo pool ở giá khác trước, cả giao dịch revert) | 468 973 | [ ] |

Tổng 3 634 324 gas. Các số tiền `approve` bằng đúng lượng token giả cần cho lần nạp; không có `approve` vô hạn.

> **Giới hạn nói thẳng về "cổng từng giao dịch".** Script deploy hiện chỉ có **một** lần nhập mật khẩu rồi `forge` gửi lần lượt cả 11 giao dịch (`--slow`: chờ receipt từng cái; hai "cửa sổ" broadcast: T1–T4 rồi T5–T11).
> Không có chỗ dừng giữa các giao dịch. Vì vậy cổng duyệt của Owner là: **đánh dấu đủ 11 ô trên TRƯỚC khi bấm Enter ở ô mật khẩu**; sau đó chỉ có "phanh" là Ctrl+C (xem 3.3), không phải cổng.
> Rủi ro tối đa của lô này là gas. Nếu Owner muốn cổng thật sự cho từng giao dịch, cần giao thêm một task chia script thành các chặng (mục 10, quyết định 1); đừng tự gõ `cast send` tay vào CREATE2 deployer.

### 3.1 [KÝ] Owner duyệt trước khi ký — lệnh deploy thật  **[chưa thử; đường `--account` mới thử cú pháp cờ]**
```bash
export FOUNDRY_SOLC="$PWD/.tools/solc-0.8.26"
. script/sepolia/addresses_env.sh >/dev/null
export GAS_PRICE_CAP_GWEI=5          # đúng giá trị đã duyệt ở 2.4
# Chỉ khi RUNBOOK R2-L3 trường hợp A bảo làm, thêm dòng:   export LS_SALT_VERSION=v2
forge script script/sepolia/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL" --broadcast --slow \
  --account "$KEYSTORE" --sender "$OWNER_ADDR" 2>&1 | nourl | tee "$P74/deploy-real.log"
```
`--sender` phải đúng địa chỉ của keystore (1.4). `forge` hỏi mật khẩu keystore: gõ tay. Không có cờ khóa riêng, không có file mật khẩu.
Nếu sau 10 giây không thấy ô hỏi mật khẩu (đường ống `| nourl | tee` chưa được thử với ô hỏi mật khẩu): **Ctrl+C** (chưa ký gì), rồi chạy lại **không có** `| nourl | tee …`, và lưu log bằng cách sao chép dòng `LS_MANIFEST_JSON` bằng tay sang `$P74/manifest.json`, báo cho AI/Owner biết.
**Kết quả mong đợi:** mô phỏng như 2.3, rồi `forge` gửi lần lượt các giao dịch và kết thúc bằng `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`; script chạy các khẳng định sau deploy (`hook.maxAge == adapter.maxAge == 7200`, địa chỉ hook đúng mặt nạ, chủ NFT là ví Owner) và in `LS_MANIFEST_JSON`.
**Nếu khác:** xem 3.3 và mục 9.

### 3.2 Lưu manifest NGOÀI repo ngay lập tức
```bash
sed -n 's/^ *LS_MANIFEST_JSON //p' "$P74/deploy-real.log" > "$MANIFEST"
python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print(d['schema'],d['chainId'])" "$MANIFEST"
```
**Kết quả mong đợi:** `liqsentry-p7-deploy-manifest/1 11155111`. Manifest chứa địa chỉ thật nên **không bao giờ vào Git** (script H3 cũng từ chối manifest nằm trong repo).
Lưu ý: deploy script **không** có chế độ chạy lại để in lại manifest (chạy lại sẽ dừng ở "pool đã khởi tạo"), nên phải giữ file này.

### 3.3 Gián đoạn giữa chừng
- Ctrl+C, mất mạng, hoặc lỗi giữa lô: **không** vội chạy lại. Xem số dư và nonce; chạy lại mô phỏng 2.3.
- Chạy lại đúng lệnh 3.1 là an toàn **nếu pool chưa khởi tạo**: hợp đồng đã có mã ở địa chỉ dự đoán được bỏ qua, mint thêm token giả miễn phí, rồi đi tiếp  **[suy ra từ mã; chưa mô phỏng lỗi giữa chừng thật]**.
- Nếu lần chạy lại in `STOP: pool đã khởi tạo` thì làm theo 2.5 (RUNBOOK R2-L3).

---

## 4. Kiểm sau deploy

### 4.1 Receipt của từng giao dịch (không in hash)  **[đã thử trên Anvil fork]**
```bash
python3 -I -B - broadcast/DeploySepolia.s.sol/11155111/run-latest.json <<'PY' | tee "$P74/receipts-gas.txt"
import json, sys
d = json.load(open(sys.argv[1]))
total = 0
for i, (t, r) in enumerate(zip(d["transactions"], d["receipts"])):
    g = int(r["gasUsed"], 16)
    total += g
    name = t.get("function") or t.get("contractName") or t.get("transactionType")
    print("tx%d %-40s gasUsed=%d status=%s" % (i, str(name)[:40], g, r["status"]))
print("total gasUsed=%d txs=%d" % (total, len(d["receipts"])))
PY
```
`broadcast/` bị Git bỏ qua và chứa hash giao dịch: **không bao giờ `git add` thư mục này**.
**Kết quả mong đợi:** 11 dòng `status=0x1`, `txs=11`, tổng gas cùng cỡ 3,6 triệu.
**Nếu khác:** có `status=0x0` hoặc ít hơn 11 giao dịch: DỪNG, không làm demo.

### 4.2 Kiểm `tokenId`
Ví Owner phải là chủ NFT vị thế. Nếu ai đó khác mint NFT ở PositionManager giữa lúc mô phỏng và lúc gửi, `tokenId` trong manifest có thể lệch.
```bash
. script/sepolia/addresses_env.sh >/dev/null
cast call "$LS_POSITION_MANAGER" "ownerOf(uint256)(address)" "$(mf pool.tokenId)" --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
echo "$OWNER_ADDR"
```
**Kết quả mong đợi:** hai địa chỉ giống nhau. **Nếu khác:** chỉ khi **chỉ** các kiểm P05–P07 ở 4.3 FAIL mà mọi kiểm khác PASS thì nghi lệch `tokenId`; đọc `nextTokenId()` của PositionManager,
tìm NFT của ví, **báo Owner** trước khi sửa manifest bằng tay (ghi rõ trong ghi chú). Không tự đoán.

### 4.3 Kiểm đủ bộ bằng script H3 với manifest  **[đã thử trên Anvil fork: 38/38 PASS; trên Sepolia thật chưa, vì chưa có deploy]**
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

### 4.4 Swap mô phỏng qua UniversalRouter → PoolManager → hook → adapter → feed thật  **[đã thử trên Anvil fork]**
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
**Dừng, không ký, theo `docs/deploy/RUNBOOK-R2-L3.md`.** Dấu hiệu: dòng `STOP: pool đã khởi tạo …` ở 2.3/2.5/3.3, hoặc kiểm P02/P03 của H3 ở 4.3 báo pool lệch giá oracle,
hoặc swap bị chặn bằng `WorseningSwapBlocked` dù oracle bình thường. Sau khi sửa xong (pool về giá oracle theo RUNBOOK mục 3, hoặc PoolKey mới với `LS_SALT_VERSION=v2`), quay lại **4.3** với manifest tương ứng.
Không tự tiếp tục deploy trên pool đã khởi tạo; script cố tình không có đường đó.

---

## 6. Verify từng hợp đồng trên Etherscan  **[chưa thử; chưa gate nào từng chạy verify]**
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
Mọi thứ dưới đây nằm ở `~/liqsentry-clean-checks/p7/p7-4/` (ngoài repo): `sources-only.txt` (2.1), `simulate.log` (2.3), `deploy-real.log` (3.1), `receipts-gas.txt` (4.1), `manifest.json` (3.2), `h3-full.txt` (4.3), `check-swaps.log` (4.4), `verify-*.txt` (6.2), và các log `repin-*.log` (mục 8).
Chỉ sau khi Owner duyệt mới đưa **bản tóm tắt đã làm sạch** vào `docs/evidence/…` (không hash giao dịch đầy đủ, không URL RPC).

### 7.3 Ba loại bằng chứng Owner yêu cầu và công cụ hiện có
1. **Swap thành công.** Có: swap **mô phỏng** qua router thật (4.4). Chưa có: script gửi swap thật có `--broadcast` trên Sepolia; không tự gõ `cast send` tay vào UniversalRouter. (Nếu re-pin phải kéo giá ở mục 8, giao dịch kéo là một swap thật theo chiều cải thiện, có cổng duyệt riêng.)
2. **Swap bị guard chặn (mô phỏng/eth_call, không gửi giao dịch).** Có, trên **fork** của Sepolia (không phải pool thật): `script/sepolia/fork_check.sh` cho `StaleOraclePrice` (oracle cũ hơn 7200 giây, cả hai chiều) và `OracleDecimalsMismatch`; script H3 chạy lại trên fork cho thấy giá pool lệch bị kiểm P03 bắt  **[đã thử trên fork]**.
   Chưa có: một eth_call chặn swap xấu đi trên **pool thật** (cần giá pool lệch quá M so với oracle). Chưa có công cụ; đề xuất ở mục 10, quyết định 2.
3. **Vòng đời LP.** Có: nạp thanh khoản ban đầu là T11 (H3 kiểm chủ NFT, `PoolKey` NFT và thanh khoản vị thế). Vòng đời đầy đủ (tăng, giảm, thu phí, đốt NFT) đã có trên **Anvil local** (`script/local/p302_run.sh`, Master Spec P3-02), chưa có đường Sepolia; `README.md` ghi Sepolia "Not started". Quyết định 3 ở mục 10.

---

## 8. Nhắc: chạy re-pin trước MỖI buổi demo

Giá Chainlink ETH/USD nhích theo thời gian còn giá pool đứng yên. Khi lệch quá M = 200 bps, hook (đúng thiết kế) chặn swap theo chiều làm xấu thêm, và demo trông như hỏng. Vì vậy trước mỗi buổi demo:
```bash
script/sepolia/repin.sh --manifest "$MANIFEST"                          # chỉ đọc, mặc định --dry-run
python3 -I scripts/post_deploy_check.py --manifest "$MANIFEST" --expect-owner "$OWNER_ADDR"
```
**Kết quả mong đợi:** `action=noop`, `deviationBps` không quá 20, `CROSSCHECK PASS`; rồi `RESULT: PASS (38 checks)`.
**Nếu `action=pull`** (pool lệch hơn ngưỡng): đó là một giao dịch ký. **Owner duyệt trước khi ký**, làm đúng `RUNBOOK-R2-L3.md` mục 3 (mô phỏng có `--max-in`, rồi `--execute --chain-id 11155111 --account "$KEYSTORE" --sender "$OWNER_ADDR"`).
Công cụ chỉ kéo về giá **lấy từ oracle** (không có tham số giá đích). Đường `--account` của `repin.sh` và lời nhắc gõ chain id chưa được chạy thử.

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
| `PriceOutOfBounds`, `PriceRoundTrip`, `StaleOraclePrice`, `OracleUnavailable` | oracle bất thường hoặc cũ | chờ feed cập nhật, đọc lại 2.2, mô phỏng lại |
| `PostCheckFailed` | khẳng định sau deploy không đạt | DỪNG; chạy 4.3 để xem chỗ nào; không làm demo |
| H3 có `FAIL` | triển khai không đúng bản đóng băng/dây nối | DỪNG; gửi `h3-full.txt` cho Owner |
| `forge` in `Compiling N files` với N lớn | build lạnh, RAM có nguy cơ | Ctrl+C; `script/ci/staged_build.sh` |
| Hết ETH giữa chừng | không đủ gas | xin thêm ở faucet; chạy lại 3.1 (theo 3.3) nếu pool chưa khởi tạo |

---

## 10. Giới hạn nói thẳng và quyết định chờ Owner

**Chưa từng được thử (lần đầu sẽ là ở P7-4, dưới sự duyệt của Owner):** tạo keystore (1.3); `forge script --account` trên Sepolia thật; `| nourl | tee` cùng ô hỏi mật khẩu; `forge verify-contract` (cờ viaIR/hồ sơ biên dịch có thể cần chỉnh); kiểm đủ bộ H3 trên deploy thật;
đường `--account` và lời nhắc chain id của `repin.sh`; RUNBOOK trường hợp A (chỉ chạy trên fork).
**Số liệu gas** đều đo trên Anvil fork, chưa đo trên Sepolia thật; trần `GAS_PRICE_CAP_GWEI` chỉ kiểm giá lúc mô phỏng.
**Kỳ vọng "pool đúng giá oracle"** chỉ đúng ở thời điểm khởi tạo; sau đó cần re-pin (mục 8).

**Quyết định chờ Owner:**
1. **Ký theo lô hay chia chặng?** Hiện một mật khẩu ký cả 11 giao dịch (3.0). Cổng thật sự cho từng giao dịch cần một task mới sửa/bổ sung script (ví dụ `LS_STAGE` chia T1–T4 / T5–T10 / T11).
2. **Bằng chứng "swap bị chặn" trên pool thật:** cần một script chỉ-đọc (`forge script` không `--broadcast`, giống `CheckSepoliaDeployment`) mô phỏng swap theo chiều xấu đi khi giá pool lệch quá M. Chưa có.
3. **Vòng đời LP và swap thật trên Sepolia:** chưa có đường chạy; web chưa nối Sepolia.
4. **Nơi lưu bằng chứng trong repo:** `docs/evidence/p7/` hay `docs/evidence/P7/`, và có tạo `SEPOLIA-RECEIPTS.md` (kèm liên kết giao dịch) hay không.
5. Các việc còn mở từ trước: D4 (LICENSE) và D5 (ví deployer riêng của Owner; checklist này giả định ví ở 1.3 chính là D5).
