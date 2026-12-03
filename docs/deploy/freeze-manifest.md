# Đóng băng mã nguồn trước deploy Sepolia (P7-3b Phần A, p7-23) — KHÔNG phải đặc tả

Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; nếu mâu thuẫn, Master Spec và chỉ thị mới nhất của Owner thắng.
Đây là bản ghi của cùng họ mô hình đã viết mã (self-review), **không phải review độc lập**. Bảng dưới là **digest sha256 của file** (không phải bí mật, không phải mã giao dịch).
Trạng thái tối đa của gate: PASS_CANDIDATE; chỉ Owner cấp PASS.

## 1. Ý nghĩa

Từ commit chứa file này (p7-23) trở đi, P7-3b **không sửa** `src/`, `foundry.toml`, `lib/`. Gate G5 chạy `git diff --stat <commit p7-23>..HEAD -- src foundry.toml lib` và kết quả phải rỗng.
Bất kỳ thay đổi nào ở các mục dưới đây làm đổi creation code, nghĩa là đổi địa chỉ CREATE2 của hook (phải đào lại salt) và làm mọi kiểm tra sau deploy mất giá trị so sánh.

## 2. Công cụ

| Mục | Giá trị |
|---|---|
| forge / anvil / cast | 1.7.1 (`forge --version`) |
| solc | 0.8.26+commit.8a97fa7a (`.tools/solc-0.8.26`, `foundry.toml`: `solc = "0.8.26"`, `auto_detect_solc = false`) |
| EVM | cancun; optimizer bật, `optimizer_runs = 200`; `src/tradeguard/**` biên dịch với `via_ir = true` (`compilation_restrictions`) |
| `foundry.toml` sha256 | `8ab1d93e827a435f925ee4c9964b784a50c8dbc04a39165369278ee33195bb1f` |
| `remappings.txt` sha256 | `1f8d4bd4a1c4068598cf3d8f8e980376b5e11750f348edd41cc7f9d61476a4cd` |
| Cây mã lúc đóng băng | HEAD `1fb7b29` (merge PR #11), cây sạch, nhánh `feat/p7-deploy-prep` |

## 3. sha256 từng file trong `src/` (`git ls-files src | sort`)

| File | sha256 |
|---|---|
| `src/lab/ConstantProductMath.sol` | `743df7fa9805cfb543fd1e418a42a807d7693a968ee45d0fef2ff29f6bf9bc87` |
| `src/lab/ConstantProductPool.sol` | `75fc5e797f406b68b610d776407ccb03ebb08d970f00c40f0b5cf3fb4ff1be4f` |
| `src/lab/ReserveProductProbe.sol` | `485b875938410fa85883bd46c89fd66d4d7c3e3858284551a56dcaacd7f8d74e` |
| `src/tradeguard/LiqSentryHook.sol` | `a7fe82478c87a77eeef345e1a86bc954a44b068c33e02ae6cdaedcb90fc3331e` |
| `src/tradeguard/interfaces/IAggregatorV3Minimal.sol` | `cdd537730fb89fe71ae0d2a69efa5af093edcfe5e5d8dd44e3ea98f16a1173c1` |
| `src/tradeguard/interfaces/IPriceOracle.sol` | `784dd309a881f395a0ba9888479f58ea7ae353bd810b26893dfd7388c4101de0` |
| `src/tradeguard/libraries/DeviationMath.sol` | `5136653d36897c6cbfc81e8beece53ef86059b5ad74927dbf35aa911b9928a95` |
| `src/tradeguard/libraries/FeePolicy.sol` | `a93b53c53454c5cebe1a92ac2ddd57a8d1d9d7803ec0af430d16c81db0281f89` |
| `src/tradeguard/libraries/PriceMath.sol` | `59e3419ea85625bf71b8cb4b4b172b1a745c790bb7d1b500ba5ccc3764276672` |
| `src/tradeguard/oracle/ChainlinkOracleAdapter.sol` | `aa7e6747eec5f9cf32331840f3e1b4b18f02a82e38d6245eefbe9ecb46dbffef` |
| `src/tradeguard/oracle/MockPriceOracleAdapter.sol` | `67f426ec998da7539db9e23b3bbdcb2aab3dc97f89514b5290089729e86984af` |

## 4. Creation code (từ artifact `out/`, không gồm tham số constructor)

| Hợp đồng | Creation code (byte) | sha256 creation code | Runtime code (byte) | sha256 runtime code |
|---|---|---|---|---|
| `LiqSentryHook` | 6653 | `c309009348519a34dd5a33801947e71bf443e9edc621f2c3f0ae07f7137276bc` | 4707 | `850db797f9361ca205fe5f6b66d4c3dd09bf454942426a2a4ed72d226aba4dcc` |
| `ChainlinkOracleAdapter` | 1865 | `95bb586bba7bc24a103c4ce54c5fe016d80f388ef2a5b03f9fab771b40bc1e86` | 1187 | `556f738a38daa09d13a0158ad82cd08ff32b9781222ec6c618bd80cf5343cfb7` |

Creation code gồm đuôi metadata CBOR của solc, nên chỉ tái lập được với đúng solc, cờ và đường dẫn nguồn ở trên. Initcode dùng để đào salt của hook là creation code nối với `abi.encode` của
7 tham số constructor (trong đó có địa chỉ adapter, nên địa chỉ adapter phải chốt trước khi đào).

## 5. `lib/` (submodule ghim; `git ls-tree HEAD lib/`)

| Submodule | commit ghim |
|---|---|
| `lib/universal-router` | `802fe4c18f47300e0f183e2a42e9146ec2ea9fc3` |
| `lib/v2-core` | `4dd59067c76dea4a0e8e4bfdda41877a6b16dedc` |
| `lib/v3-core` | `e3589b192d0be27e100cd0daaf6c97204fdb1899` |
| `lib/v4-periphery` | `545a5d2a87228167edde48f3b9eda122d1e3c4d6` |

## 6. Cách kiểm lại

```bash
git ls-files src | LC_ALL=C sort | xargs sha256sum   # so với mục 3
sha256sum foundry.toml remappings.txt                 # so với mục 2
git diff --stat <commit p7-23>..HEAD -- src foundry.toml lib   # phải rỗng
```
