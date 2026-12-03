# RUNBOOK R2-L3 — pool bị khởi tạo hoặc dời giá lệch khỏi oracle (Sepolia)

**Phạm vi.** Testnet Sepolia, hợp đồng demo của P7-3b (token giả, hook TradeGuard, adapter Chainlink ETH/USD).
**Căn cứ quyết định.** Master Spec §8.2.2 (R2-L3), LIM-10, OWN-D18-01: Owner chọn phương án (ii) **dạng vận hành** (02/12/2026);
phương án (i) (PoolKey mới) là dự phòng; không chọn (iii) (`beforeInitialize`) vì phải đổi hook đã review.
**Trạng thái tài liệu.** Do model viết, tự rà (self-review), KHÔNG phải independent review. Công cụ kéo giá là tiện ích demo testnet, không phải code production.

> Quy tắc chung: không dán khóa, seed hay mật khẩu vào chat, repo hay `.env`. RPC chỉ nằm trong biến môi trường
> `LIQSENTRY_SEPOLIA_RPC_URL` ở terminal của bạn (không `echo` nó). Mỗi lệnh ký ghi "Owner duyệt trước khi ký": dừng lại, đọc kỹ, rồi mới chạy.

## 1. Phát hiện (chỉ đọc, không ký, không gửi giao dịch)

Có hai dấu hiệu: (a) script deploy dừng với dòng `STOP: pool đã khởi tạo, xử lý theo RUNBOOK R2-L3`; (b) swap bị chặn với
`WorseningSwapBlocked(poolPrice18, oraclePrice18)` dù giá oracle bình thường.

```bash
[ -n "$LIQSENTRY_SEPOLIA_RPC_URL" ] && echo "RPC đã đặt" || echo "RPC CHƯA đặt (dừng)"
MANIFEST=<đường dẫn manifest NGOÀI repo>      # xem bước 3, trường hợp B, nếu chưa có manifest
script/sepolia/repin.sh --manifest "$MANIFEST"          # --dry-run là mặc định
```

Đọc kết quả: dòng `REPIN_PLAN ... deviationBps=...` và `action=pull` (cần kéo) hoặc `action=noop` (lệch ≤ 20 bps, không làm gì);
`CROSSCHECK PASS` nghĩa là phép tính bằng Solidity và bằng TypeScript độc lập khớp nhau. Mã thoát: 0 ổn, 1 thất bại (oracle cũ/lỗi, pool chưa khởi tạo, sai dây nối: công cụ
**dừng, không gửi gì**), 2 sai cờ, 3 NOT RUN (chưa đặt RPC; không phải pass), 4 manifest/chain id/cross-check lệch.
Riêng `--execute` (từ P7-4b) còn có các mã dừng **trước** ô xác nhận, chưa gửi gì: 10 (mô phỏng không-ký thất bại), 11 (không lập được bảng gas), 14 (node Sepolia không trả lời), 15 (một giao dịch revert trên node), 16 (vượt trần 16 777 216 gas mỗi giao dịch), 17 (chi phí tối đa vượt `LS_GAS_BUDGET_ETH` hoặc không đọc được giá gas).
Nếu oracle cũ hơn `maxAge` (7200 s) thì cả hook lẫn công cụ đều từ chối: **chờ feed cập nhật, không tìm cách vòng qua**.

## 2. Nguyên nhân thường gặp trên Sepolia

1. **Không có arbitrageur.** Pool testnet không ai giao dịch nên giá đứng yên khi giá ETH thật đổi; lệch vượt M = 200 bps thì hook chặn chiều làm xấu thêm.
2. **Có người initialize trước ở giá xấu.** Hook không có `beforeInitialize`, và địa chỉ token/hook suy ra được từ chuỗi `LS_SALT_VERSION` cùng mã nguồn công khai
   (constructor không chứa địa chỉ người ký), nên ai cũng tính được PoolKey. Init+mint nguyên tử (TH-025) chỉ bảo vệ **tiền** của LP: tx của LP revert, nhưng PoolKey bị kẹt ở giá xấu với L = 0.
3. **Thanh khoản mỏng.** Một LP vừa rút gần hết hoặc pool mới nên một giao dịch nhỏ cũng dời được giá.

## 3. Cách sửa

Chọn đúng trường hợp. Trước khi ký thật, tập trên fork: `script/sepolia/fork_check_repin.sh` (cần RPC) hoặc `script/sepolia/dry_run.sh`.

**Trường hợp A — pool bị khởi tạo TRƯỚC khi deploy (script deploy dừng, chưa deploy gì).**
Hook chưa có code nên `repin.sh` không đọc được (suy ra từ code, chưa chạy thử trường hợp này). Dùng phương án dự phòng (i): đổi bộ địa chỉ và PoolKey,
rồi chạy lại **đúng lệnh deploy trong `CHECKLIST-P7-4.md`** với `LS_SALT_VERSION=v2` (đã chạy thử trên fork: ra địa chỉ và pool mới).
Giới hạn: `v2` cũng tính trước được như `v1`, chỉ có tác dụng nếu kẻ kia chưa init luôn `v2`.

**Trường hợp B — đã deploy, pool đã khởi tạo ở giá xấu (thanh khoản 0 hoặc mỏng): kéo TRƯỚC, nạp thanh khoản SAU.**
Nếu chưa có manifest (tx init+mint revert nên script chưa in), lấy `hook` và `adapter` từ dòng `adapter=... hook=...` đầu log của lần chạy deploy
và tạo file tối thiểu **ngoài repo** (chỉ ba trường công cụ cần):

```bash
cat > ~/liqsentry-clean-checks/p7/p7-4/manifest-min.json <<'EOF'
{"chainId": 11155111, "contracts": {"hook": "<ĐỊA_CHỈ_HOOK>", "adapter": "<ĐỊA_CHỈ_ADAPTER>"}}
EOF
MANIFEST=~/liqsentry-clean-checks/p7/p7-4/manifest-min.json
```

1. Mô phỏng chi phí (vẫn không gửi gì): thêm địa chỉ ví công khai của bạn và một trần chi tiêu.

   ```bash
   script/sepolia/repin.sh --manifest "$MANIFEST" --sender <ĐỊA_CHỈ_VÍ_CỦA_BẠN> --max-in <SỐ_THÔ>
   ```

   `inputToken=` cho biết token đầu vào (WETH giả 18 chữ số hoặc USDC giả 6 chữ số); `--max-in` tính theo **đơn vị thô** của token đó.
   Dòng `RESULT pulled: spent=...` là số tiền ước tính. Trần quá thấp thì công cụ dừng với `TargetNotReached` và không gửi gì.
2. **Owner duyệt trước khi ký.** Chạy thật bằng keystore của Owner (cách tạo keystore: `CHECKLIST-P7-4.md`, mục chuẩn bị). Forge tự hỏi mật khẩu keystore, bạn gõ tay;
   công cụ không nhận khóa/mật khẩu qua cờ, biến môi trường hay file, và còn bắt gõ lại chain id.

   ```bash
   script/sepolia/repin.sh --manifest "$MANIFEST" --execute --chain-id 11155111 \
     --max-in <SỐ_THÔ_ĐÃ_DUYỆT> --account <TÊN_KEYSTORE> --sender <ĐỊA_CHỈ_VÍ_CỦA_BẠN>
   ```

   **Gas (từ P7-4b):** giới hạn gas của các giao dịch re-pin lấy từ **node Sepolia** (`scripts/node_gas.py --stage R`, chỉ đọc), không từ mô phỏng cục bộ của `forge` (số cục bộ thấp hơn thực tế 3 đến 7 lần, xem `INCIDENT-P7-4-GAS.md`). Bảng chờ ký in nguồn từng số;
   đo chỉ-đọc trên pool thật (03/12/2026): tổng 8 445 999 gas, giới hạn lớn nhất 10 393 959 = 62,0% trần mỗi giao dịch. **Gas thật của một lần ký re-pin chưa được kiểm**: đọc bảng của chính lần chạy đó trước khi gõ xác nhận.
   Công cụ chỉ kéo về giá **lấy từ oracle** (không có tham số giá đích): swap theo chiều cải thiện với `sqrtPriceLimitX96` bằng giá oracle, nên hook luôn cho qua. Nó triển khai
   `PoolSwapTest` của v4-core (tiện ích demo, dùng lại được qua `--swap-test`), mint phần token giả còn thiếu, `approve` đúng trần rồi `approve(0)` sau khi xong.
3. Chỉ khi bước 4 báo `action=noop`, mới nạp thanh khoản (đường LP của sản phẩm: SDK `buildMintPosition` / màn hình LP của web). Script deploy **không** tiếp tục trên pool đã khởi tạo.
   Đường LP này chưa được chạy trên Sepolia; lần đầu nên tập trên fork. Số tiền tối đa theo vốn gốc cần (TH-025): nếu giá bị dời lại giữa chừng, giao dịch nạp revert thay vì mất tiền.

**Trường hợp C — pool đã có thanh khoản của người khác và lệch.** Làm như B (bước 1 cho biết giá). Chi phí tăng theo thanh khoản (mục 5). Nếu mô phỏng cho số quá lớn hoặc kẻ kia dời lại liên tục,
quay về phương án (i) như trường hợp A (cả hai đều tốn token giả miễn phí, chỉ tốn gas).

## 4. Kiểm sau khi sửa

```bash
script/sepolia/repin.sh --manifest "$MANIFEST"
```

Phải thấy `action=noop`, `deviationBps` ≤ 20 và `CROSSCHECK PASS`. Công cụ cũng tự kiểm sau khi kéo (`reachedTarget=true`, `deviationBpsAfter` ≤ 20).
Kiểm đủ bộ (mã hook, `maxAge`, feed, giá pool, thanh khoản) bằng script kiểm sau deploy theo `CHECKLIST-P7-4.md` trước khi làm demo.
Lưu log ở `~/liqsentry-clean-checks/` (công cụ tự ghi vào `p7/p7-3b/repin/`, URL đã bị lọc); không đưa tx hash đầy đủ hay RPC vào repo.

## 5. Giới hạn (nói thẳng)

- **Đây là biện pháp vận hành, không phải chặn.** Không có gì ngăn người khác initialize hoặc dời giá; runbook chỉ giúp phục hồi. Kẻ tấn công tốn một giao dịch,
  lặp lại được trên mạng công khai.
- **A-02:** dời giá pool đang có thanh khoản của người khác vẫn làm được và chi phí tăng theo thanh khoản L. PoC pp7-06 (`f6df763`): pool rỗng kéo lại tốn khoảng 36k gas và 0 token;
  khoảng 5 USDC ở L = 1e12; khoảng 99,6k USDC ở L của fixture. Đo của công cụ này trên fork (L = 1e18, token giả): kéo +5% tốn khoảng 1,0 triệu USDC giả, kéo −5% khoảng 1231 WETH giả.
  Pool mới, hoặc pool mà LP vừa rút gần hết, là dễ dời nhất. PoC không mô phỏng MEV.
- **Không nguyên tử như §8.2.2 viết.** Spec nói "kéo về giá oracle rồi nạp thanh khoản trong một giao dịch"; công cụ này kéo bằng giao dịch riêng, rồi LP nạp ở giao dịch khác.
  Giữa hai bước giá có thể bị dời lại; tiền của LP vẫn an toàn nhờ trần vốn gốc (TH-025), cùng lắm phải kéo lại. Chênh lệch này cần Owner biết.
- **Công cụ chỉ chạy đúng với token giả mint công khai** (nó tự mint phần thiếu). Token không mint được thì phải có sẵn số dư đủ `--max-in`.
- **`repin.sh --execute --account` (keystore thật) và lời nhắc gõ chain id của nó chưa từng được chạy thật** ngoài kiểm cú pháp cờ và diễn tập trên fork; lần đầu sẽ là lần re-pin thật, dưới sự duyệt của Owner. (Đường `--account` và ô mật khẩu qua ống lọc của wrapper đã chạy thật ở `deploy_stage.sh`, ba chặng ngày 03/12/2026, nhưng `repin.sh` là script khác.)
- **A-07 (ghi nhận là giới hạn đã chấp nhận cho phạm vi Sepolia demo):** một LP sở hữu 100% thanh khoản có thể đẩy giá pool lệch oracle hơn M (ví dụ 216 bps) và chặn một chiều swap của người khác;
  phí 0,1% trả cho chính LP đó nên chi phí đo được là 0. Hệ quả chỉ là **tê liệt pool của chính họ**: chiều cải thiện luôn qua, nên ai cũng kéo lại được bằng công cụ trên.
  Master Spec (§11.35, dòng A-07) vẫn ghi "CHỜ OWNER"; mục này theo chỉ thị của nhiệm vụ P7-3b Phần B và **không sửa Spec**. Owner chốt chính thức khi cập nhật Spec.
