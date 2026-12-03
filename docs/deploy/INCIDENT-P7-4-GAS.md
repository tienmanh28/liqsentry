# Sự cố gas P7-4 (03/12/2026): giao dịch ký thật đầu tiên hết gas

Tài liệu ghi sự cố, số đo, cách sửa và giới hạn. **Không phải đặc tả**: nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`.
Viết bởi cùng họ mô hình đã viết mã (self-review), **không phải review độc lập**; trạng thái tối đa `PASS_CANDIDATE`, chỉ Owner cấp PASS.
Số đo thô và log nằm **ngoài** repo (`~/liqsentry-clean-checks/p7/p7-4/`); file này không có hash giao dịch, URL RPC hay khóa.

## 1. Chuyện gì đã xảy ra
- Lần ký thật đầu tiên là chặng A, giao dịch 1 (deploy MockWETH qua bộ deploy CREATE2 chuẩn). Node nhận giao dịch nhưng **revert**: giới hạn gas đã ký **985 367**, `gasUsed` **790 717**, `status 0` (hết gas, dùng hết giới hạn).
- Chỉ giao dịch 1 được gửi. Nó vẫn tốn gas và dùng nonce, nên nonce của ví Owner thành **1**. Không mất tài sản nào (token giả miễn phí); mất gas của một giao dịch.
- Địa chỉ CREATE2 chỉ phụ thuộc bộ deploy CREATE2 chuẩn, salt (`LS_SALT_VERSION`, mặc định `v1`) và initcode, **không** phụ thuộc nonce. Vì vậy chạy lại chặng A cho ra đúng cùng ba địa chỉ; `LS_SALT_VERSION` không bị đổi.

## 2. Nguyên nhân đã đo (sự thật)
- `forge script` đặt giới hạn gas mỗi giao dịch = gas đo trong **mô phỏng cục bộ** × 1,30 và **không hỏi node** (đo bằng proxy loopback ghi tên method: không có `eth_estimateGas` khi `--broadcast` mặc định).
- Trên node Sepolia thật cùng giao dịch cần gas **gấp 3 đến 7 lần** số đo cục bộ. Đo chỉ-đọc bằng `eth_simulateV1` (một chuỗi 11 giao dịch, trạng thái mang từ giao dịch này sang giao dịch sau):

| Nhóm | Gas trên node thật | Gas cục bộ (Anvil), tham chiếu | Tỉ lệ |
|---|---|---|---|
| deploy MockWETH / MockUSDC / adapter / hook | 4 686 425 / 4 555 201 / 2 066 478 / 7 528 399 | 713 389 / 691 243 / 328 940 / 1 108 401 | 6,28 đến 6,79 |
| mint, approve, `Permit2.approve` | 127 797 đến 238 218 mỗi giao dịch | 45 877 đến 68 178 | 2,7 đến 3,5 |
| `multicall` (initializePool + mint vị thế) | 1 807 917 (đo trước deploy) | 468 781 | 3,86 |
| 11 giao dịch | **21 635 758** | 3 634 132 | **5,95** |

- `eth_estimateGas` độc lập trên node cho chặng A: 4 763 149 / 4 629 842 / 2 101 615 (cao hơn `gasUsed` 1,6 đến 1,7%), khớp phép đo trên. Giới hạn đã ký 985 367 nhỏ hơn 4 763 149 gần 5 lần.
- Số gas cũ trong tài liệu (CHECKLIST mục 1.5 từng nói "cần khoảng 0,026 ETH", bảng gas 3 634 420) lấy từ Anvil, nên **sai cho Sepolia thật** từ P7-3b và đã bị bỏ.

## 3. Giả thuyết CHƯA xác nhận về nguyên nhân gốc
- Giả thuyết: cấu hình gas của hard fork mới trên Sepolia khác bản mô phỏng cục bộ (node trả `Geth/v1.17.9`; EIP-8037 là một ứng viên). **Chưa kiểm**, không có bằng chứng loại trừ nguyên nhân khác.
- Cách sửa dưới đây **không** cần biết nguyên nhân: nó hỏi node thay vì suy diễn. Nếu mạng đổi luật gas lần nữa, cách sửa vẫn đúng chừng nào node còn trả lời được và wrapper còn bắt buộc lập bảng lại trước mỗi lần ký.

## 4. Cách sửa
Mã (đều trên nhánh `fix/p7-4-gas-estimate`, chưa push lúc viết):
- `ef331f8`, `842c10d`: `scripts/node_gas.py` (chỉ đọc, chỉ thư viện chuẩn) + `script/sepolia/deploy_stage.sh`. Mô phỏng của `forge` chỉ còn cho **danh sách** giao dịch; gas lấy từ node bằng MỘT `eth_simulateV1` cho cả chặng; giới hạn gửi = `ceil(gasUsed × 1,30)`; bảng chờ ký in **nguồn của từng số**. Gửi bằng `--skip-simulation --gas-estimate-multiplier 130 --slow` để `forge` hỏi node lại ngay trước từng giao dịch.
- Wrapper **dừng, không gửi gì**, với mã 14 (node không trả lời), 15 (một giao dịch revert trên node), 16 (một giao dịch vượt trần 16 777 216 gas của mạng, EIP-7825), 17 (chi phí tối đa ở 2 lần giá gas hiện tại vượt `LS_GAS_BUDGET_ETH`, mặc định 0,03 ETH cho một chặng, hoặc không đọc được giá gas).
- `5cc86ef`: sửa tài liệu (CHECKLIST 2.3, 2.4, 3.0, 3.3 và các mục liên quan, deploy-plan mục 4 và 10).
- `6ea6848` (P7-4b): cùng lỗi tồn tại ở công cụ thứ hai có ký, **re-pin** (`script/sepolia/repin.sh --execute`). Nay nó cũng lấy gas từ node (`node_gas.py --stage R`), dừng với mã 14 đến 17, và mã 10 (mô phỏng không-ký thất bại) hoặc 11 (không lập được bảng gas); mã 10 đến 17 đều là chưa gửi gì.

## 5. Kết quả khi chạy thật (03/12/2026)
- Chặng A (chạy lại), B và C đều ký thật xong, **11 trên 11 giao dịch `status ok`**. `gasUsed` thật **bằng đúng** số node dự đoán lúc lập bảng ở cả 11 giao dịch: A 11 308 104, B 7 528 399, C 2 799 219; tổng **21 635 722**.
- Số thật của `multicall` (1 807 881) lệch 36 gas so với phép đo chỉ-đọc trước deploy (1 807 917), vì calldata của phép đo trước lấy từ diễn tập cục bộ (số mint, giá oracle, hạn Permit2 khác vài chữ số). Bảng lập ngay trước khi ký khớp tuyệt đối.
- Giao dịch lớn nhất là hook: 7 528 399 = 44,9% trần 16 777 216 (58,3% sau ×1,30). Dưới ngưỡng cảnh báo 80% của công cụ.
- Giá gas lúc lập bảng chỉ 24 đến 25 wei, nên chi phí ETH thật rất nhỏ; ngân sách 0,03 ETH mỗi chặng là trần của công cụ, không phải chi phí thật.
- Chi tiết từng giao dịch: `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`.

## 6. Giới hạn nói thẳng
1. **Nguyên nhân gốc chưa xác nhận** (mục 3).
2. **Anvil không chứng minh số gas.** Anvil/revm không áp dụng luật gas của Sepolia; các diễn tập (`dry_run.sh`, `repin_gas_check.sh`) chỉ chứng minh **cơ chế** (hỏi node, in nguồn, dừng khi sai). Với re-pin, Anvil 1.7.1 còn không mô phỏng được giao dịch tạo hợp đồng (`eth_simulateV1` thiếu trường `to`), nên bộ diễn tập dùng proxy loopback tự mô phỏng bằng snapshot/gửi/biên lai/hoàn tác; node Sepolia thật nhận được giao dịch tạo hợp đồng ở phép đo chỉ-đọc.
3. **Gas thật của lần re-pin chưa được kiểm bằng một lần ký thật.** Chỉ có phép đo chỉ-đọc: 4 giao dịch (tạo `PoolSwapTest` 7 995 353; `approve` 127 869; `swap` 298 885; `approve(0)` 23 892), tổng 8 445 999 so với 1 832 101 cục bộ (4,61 lần); giới hạn lớn nhất 10 393 959 = 62,0% trần. Lần mint phần thiếu (nếu ví thiếu token) không có trong phép đo vì ví đủ số dư.
4. Giới hạn gửi thật không được ghi trong biên lai: `forge --skip-simulation` hỏi node lại ngay trước từng giao dịch, nên có thể lệch vài phần trăm so với bảng. Có bằng chứng `gasUsed` = dự đoán, **không** có bằng chứng trực tiếp về giới hạn đã gửi.
5. Ở mức wrapper `deploy_stage.sh`, chỉ mã 17 (kịch bản X6) và đường OK có test; mã 14, 15, 16 chỉ được kiểm ở mức module `node_gas.py` (mock loopback). Ở `repin.sh`, bộ `repin_gas_check.sh` kiểm 14 đến 17 trên fork.
6. Trong một chặng, sau khi gõ xác nhận không có cổng giữa các giao dịch; nếu trạng thái đổi giữa chừng, một ước tính sau có thể revert khi các giao dịch trước **đã** gửi (CHECKLIST 2.4, giới hạn 2).
7. Giá gas lúc gửi có thể khác giá lúc lập bảng; `GAS_PRICE_CAP_GWEI` chỉ kiểm lúc mô phỏng.
8. Đường `--account` và ô mật khẩu đi qua ống lọc đã chạy thật ở cả ba chặng; riêng `repin.sh --account` **chưa** từng ký thật.

## 7. Bài học (không phải quy tắc mới, chỉ để nhớ)
- "Đã diễn tập trên Anvil" chứng minh cơ chế, **không** chứng minh số gas của mạng thật; ngân sách và giới hạn từ số Anvil đã sai 3 đến 7 lần mà mọi test vẫn xanh.
- Gas phải lấy từ node thật và nói rõ nguồn trong bảng chờ ký, thay vì tin số cục bộ.
- Khi tìm ra một lớp lỗi ở một công cụ có ký, rà **mọi** công cụ có ký cùng họ; lỗi này nằm ở cả `deploy_stage.sh` lẫn `repin.sh`, và chỉ công cụ đầu được sửa ngay.

## 8. Việc còn lại cho Owner
Xem `CHECKLIST-P7-4.md` mục 10: ngân sách (một chặng hay cả ba), giá tham chiếu chi phí tối đa, hệ số ×1,30, hook ở 45 đến 58% trần giao dịch, và duyệt lần ký thật của re-pin sau khi đọc bảng gas của chính nó.
