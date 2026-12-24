# AGENTS.md — quy tắc cho mọi AI làm việc trên LiqSentry

LiqSentry là DEX tích hợp Uniswap v4 (official PoolManager/PositionManager/UniversalRouter),
có hook TradeGuard (kiểm oracle + độ lệch giá trước swap) và quản lý concentrated liquidity.
Chạy trên Anvil local trước; Sepolia chỉ ở phase cuối khi Owner duyệt từng hành động.

## Đọc gì trước
1. `LIQSENTRY_MASTER_SPEC.md` — nguồn sự thật duy nhất. **File này KHÔNG phải đặc tả**;
   nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
2. Trạng thái hiện tại và bước tiếp theo: đọc `~/liqsentry-clean-checks/HANDOFF.md`.
   Nếu file thiếu hoặc cũ, tự xác minh bằng `git status`, `git log -10` và log trong
   `~/liqsentry-clean-checks`; lệch thì tin Git và báo Owner.

## Trạng thái dự án (P7-FINAL, 17/12/2026; chi tiết: Master Spec, mục PROJECT STATUS)
- Phase hiện tại: P7, checkpoint P7-FINAL ghi trên `main` sau PR #34 (`5481bc1`). P0 đến P7 đã
  dựng, kiểm thử và triển khai lên Sepolia testnet; chưa mainnet, chưa dùng tiền thật. Đây là
  bản ghi do Claude soạn (self-review), tối đa PASS_CANDIDATE, chưa Owner sign-off.
- Còn mở: §11.30 (a) và (e) (chưa có review độc lập khác họ model, chưa có audit chuyên nghiệp;
  vì vậy README giữ `Not audited.` và Spec giữ hậu tố DRAFT); backlog §11.34 mục 4–11:
  AUD-10, 11, 12, 14, 15, 16, CI-01, CI-02. Không có task nào đang dở; chờ Owner giao task mới.
- Cấm chạm khi chưa được giao: chữ của §11.30 và `THREAT-MODEL.md` §9; câu `Not audited.` ở
  README.md và "Chưa được audit." ở README.vi.md; `src/`, `foundry.toml`, `lib/` (mã đã deploy
  Sepolia, xem `docs/deploy/freeze-manifest.md`); không tự đóng (a)/(e) bằng self-review.

## Lệnh (lấy từ README.md, script/ci, package.json)
```bash
script/ci/bootstrap.sh     # submodule ghim, kiểm toolchain, solc 0.8.26/0.8.17 có checksum
script/ci/staged_build.sh  # build giới hạn RAM (Permit2, từng file viaIR, rồi full build)
script/ci/verify.sh        # toàn bộ matrix, fail-fast (hygiene, fmt, build, test, Anvil, SDK, web)
FOUNDRY_PROFILE=permit2 FOUNDRY_SOLC=$PWD/.tools/solc-0.8.17 forge build   # một lần trước test
forge test                 # unit + fuzz + invariant
forge fmt --check
python3 -I test/tradeguard/reference/tradeguard_reference.py --check   # vector P4
script/local/p4_run.sh     # TradeGuard trên Anvil mới (cũng có p203_run.sh, p302_run.sh)
(cd packages/sdk && npm run typecheck && npm test && npm run test:anvil)
(cd apps/web && npm run typecheck && npm test && npm run e2e)
```
- KHÔNG chạy `forge build` nguyên khối khi build lạnh: một job solc > 3,8 GB, từng làm sập
  máy WSL 7,4 GB. Dùng `staged_build.sh` (khoảng 14 đến 18 phút, đỉnh < 1,5 GB).
- Chạy test đơn lẻ bằng `--match-test`/`--match-path`: forge có thể trả exit 0 dù không khớp test nào
  ("No tests found"). Luôn kiểm số test đã chạy > 0 (dòng `Ran N tests`) và không dùng neo `^...$`.
- Các runner Anvil tự mở node trên cổng loopback trống, chain 31337, dùng tài khoản dev
  node-unlocked (không key), chỉ dừng node do chúng mở.

## Điều cấm
- Không ký, broadcast, deploy ra mạng thật (Sepolia/mainnet) khi Owner chưa duyệt đúng
  hành động đó. Anvil 31337 qua các runner trong `script/local` là được phép.
- Không đọc, in, lưu seed phrase, private key, keystore, `.env`.
- Không push, merge, mở PR, xóa worktree, reset/clean để tiện, không đụng stash của người khác.
- Không tuyên bố PASS: tối đa `PASS_CANDIDATE`; chỉ Owner cấp PASS. Không tự duyệt ADR.
- Không tự chuyển phase/work package; chỉ làm đúng task ID Owner giao.
- Không sửa Master Spec nếu Owner chưa giao; không tạo thêm Markdown đặc tả song song.
- Không gọi self-review là "independent review".
- UI: chế độ hiển thị (Dễ hiểu/Chuyên sâu) không được đổi calldata, kiểm tra an toàn hay làm nhẹ cảnh báo — xem Master Spec §3.

## Quy ước làm việc
- Branch riêng `feat/pN-short-name`; commit cục bộ khi được phép, thông điệp dạng
  `p4-0X: <mô tả>` (task ID theo Master Spec). Không commit lên `main`.
- Evidence (log lệnh, receipt, báo cáo review) để NGOÀI repo ở `~/liqsentry-clean-checks/`;
  ghi lệnh thật + exit status, phân biệt PASS/FAIL/BLOCKED/NOT RUN.
- Review/PoC: làm trong `git worktree` ngoài repo, không sửa repo chính.
- STOP khi: cần key/ký vượt quyền; test đỏ chưa rõ nguyên nhân; finding Critical/High;
  deviation ảnh hưởng hook permissions/fee/oracle/chain; **disk trống < 3 GB**.
- Phiên bản: SemVer cho cả repo, luật ở đầu `CHANGELOG.md`. Thay đổi mới ghi vào `Unreleased`. Khi Owner bảo ra bản mới:
  chuyển mục đó xuống dưới số mới, đổi `version` ở ba `package.json` và lock, thêm `docs/releases/vX.Y.Z.md`.
  Chỉ Owner tạo tag và GitHub Release; không sửa bản đã phát hành.
- **Sau MỖI bước hoàn thành (không đợi cuối phiên), cập nhật
  `~/liqsentry-clean-checks/HANDOFF.md`.**
