# RUNBOOK P7-5 — chạy LiqSentry trên hosting miễn phí (Cloudflare Pages + Render free + Neon), trỏ vào pool Sepolia thật

**Phạm vi.** Đưa web, API và worker lên hosting miễn phí, dùng pool Sepolia đã deploy ở P7-4 (chain 11155111, indexer bắt đầu ở block 12262775).
**Trạng thái tài liệu.** Do model viết, tự rà (self-review), KHÔNG phải independent review. Mọi thứ dưới đây **chưa được chạy trên host thật**: repo chỉ chuẩn bị mã, cấu hình và kiểm tra cục bộ.
Danh sách điều chưa chứng minh được nằm ở mục 11. Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; tài liệu này không phải đặc tả.

> Quy tắc chung: không dán mật khẩu, URL kết nối, URL RPC có khóa hay seed vào chat, repo hay `.env`. Ô nhập bí mật của Render là nơi duy nhất giữ chúng.
> AI không đăng nhập, không gọi API của Render/Cloudflare/Neon và không giữ bí mật nào của bạn.
>
> **Ký hiệu.** **[OWNER BẤM]** = bạn tự làm trên trang quản trị của nhà cung cấp, AI chỉ chỉ dẫn. **[OWNER CHẠY]** = bạn chạy lệnh ở terminal của bạn.
> **[ĐỌC KẾT QUẢ]** = bạn dán *kết quả không chứa bí mật* (không dán URL kết nối, khóa, mật khẩu) để AI cùng đọc.

## 1. Kiến trúc và thứ tự làm

```
Trình duyệt ──► Cloudflare Pages (web tĩnh, *.pages.dev) ──► API (Render free, cổng $PORT, CORS đúng MỘT origin = URL Pages)
      │                                                         ▲ đọc bằng role api_reader
      └──► RPC Sepolia công khai, không khóa (web đọc chain trực tiếp)      │
                                       worker (cùng container Render) ──► Neon Free (Postgres 17, endpoint DIRECT)
                                       ▲ đọc logs Sepolia bằng RPC của indexer; ghi bằng role indexer_writer
```

Một web service Render chạy hai tiến trình trong cùng container (`node src/bin/hosted.ts`): API (chỉ đọc) và worker (ghi). Render free **không có** background worker, nên không tách được.

**Vòng phụ thuộc cần biết:** web cần URL của API lúc **build** (nó nằm trong CSP `connect-src`); API cần URL của web lúc **chạy** (CORS). Cách gỡ: tên dịch vụ cố định URL, nên làm theo thứ tự:

1. Neon (mục 3) → 2. lấy hash block (mục 4) → 3. Render, đặt `LIQSENTRY_API_ORIGIN` = URL Pages *dự kiến* `https://liqsentry.pages.dev` (mục 5) → 4. đọc URL thật của Render, chạy smoke `--skip-web` (mục 6)
→ 5. Cloudflare Pages build với URL Render (mục 7) → 6. đọc URL thật của Pages; nếu khác URL dự kiến thì sửa `LIQSENTRY_API_ORIGIN` trên Render và khởi động lại (mục 7) → 7. smoke đầy đủ (mục 8).

## 2. Bảng biến môi trường (chỉ TÊN; giá trị ở cột 4 là ví dụ giả)

**Render** (một web service `liqsentry-api`). Dòng "trong `render.yaml`" đã có sẵn trong file; dòng "hỏi ở dashboard" là `sync: false`, Render hỏi khi tạo từ Blueprint.

| Tên | Ở đâu | Bí mật? | Ví dụ giả / giá trị |
|---|---|---|---|
| `NODE_VERSION` | `render.yaml` | không | `24.19.0` |
| `LIQSENTRY_CHAIN_ID` | `render.yaml` | không | `11155111` |
| `LIQSENTRY_DB_TLS` | `render.yaml` | không | `verify` |
| `LIQSENTRY_INTERVAL_MS` | `render.yaml` | không | `12000` |
| `LIQSENTRY_TRUSTED_PROXY_HOPS` | `render.yaml` | không | `0` (xem mục 9) |
| `LIQSENTRY_DATABASE_URL` | hỏi ở dashboard | **CÓ** | `<URL postgres của role indexer_writer, endpoint direct, mật khẩu ở trong>` |
| `LIQSENTRY_API_DATABASE_URL` | hỏi ở dashboard | **CÓ** | `<URL postgres của role api_reader, endpoint direct, mật khẩu ở trong>` |
| `LIQSENTRY_RPC_URL` | hỏi ở dashboard | **CÓ** (có thể chứa khóa nhà cung cấp) | `https://<nhà-cung-cấp-rpc>/<khóa>` |
| `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` | hỏi ở dashboard | không (dữ liệu chain công khai) | `0x<64 ký tự hex>` (mục 4) |
| `LIQSENTRY_API_ORIGIN` | hỏi ở dashboard | không | `https://liqsentry.pages.dev` (một origin, https, không có `/` cuối) |
| `PORT` | Render tự đặt | không | (không đặt tay) |
| *tùy chọn* `LIQSENTRY_MAX_LOG_RANGE` | thêm tay | không | `1000` (nếu RPC từ chối dải `eth_getLogs` rộng) |
| *tùy chọn* `LIQSENTRY_API_STALE_AFTER_S`, `LIQSENTRY_API_RATE_PER_MIN`, `LIQSENTRY_API_BURST` | thêm tay | không | mặc định 60 / 60 / 10 |

**Cloudflare Pages** (project `liqsentry`). Tất cả KHÔNG bí mật vì chúng đi vào bundle và `_headers` công khai; **đừng đặt khóa nào ở đây**.

| Tên | Bí mật? | Ví dụ giả |
|---|---|---|
| `VITE_LIQSENTRY_NETWORK` | không | `sepolia` |
| `VITE_LIQSENTRY_API_URL` | không | `https://liqsentry-api.onrender.com` (origin, không path) |
| `LIQSENTRY_WEB_RPC_URL` | không | `https://<rpc-công-khai-không-khóa>` (origin, không path; khác origin API) |
| `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` | không | `0x<64 ký tự hex>` (cùng giá trị với Render) |
| `NODE_VERSION` | không | `24.19.0` (xem mục 7 nếu Pages không nhận) |

Build web ở chế độ Sepolia **từ chối chạy** (không in giá trị) nếu thiếu một trong ba biến đầu hoặc giá trị sai dạng: đó là chủ ý, để một `_headers` sai không bao giờ được phát hành.

## 3. Neon — cơ sở dữ liệu

**[OWNER BẤM]** Neon Free, Postgres 17, region gần Singapore (Render đặt ở Singapore và **không đổi được sau khi tạo**).

Ghi chú về hiện trạng: ngày 02/12/2026 bạn đã chạy `neon-smoke` trên một database Neon (14/14 PASS, xem `services/indexer/README.md`, mục "Hosted Postgres bootstrap"). **Chưa làm và chưa kiểm trên Neon:** cho `indexer_writer`/`api_reader` quyền LOGIN + mật khẩu, và dùng endpoint direct với hai role đó.

1. **[OWNER CHẠY]** xác nhận database đã đủ migration 0001..0015 và catalog đúng (chỉ đọc, mật khẩu owner chỉ ở biến môi trường của phiên):
   ```bash
   cd services/indexer
   read -rs LIQSENTRY_OWNER_DATABASE_URL && export LIQSENTRY_OWNER_DATABASE_URL   # URL của role owner, endpoint DIRECT
   LIQSENTRY_DB_TLS=verify node scripts/neon-smoke.ts --check-only > ~/liqsentry-clean-checks/neon-smoke-p75.log; echo "exit=$?"
   unset LIQSENTRY_OWNER_DATABASE_URL
   ```
   Mong đợi: mọi dòng PASS, exit 0. **Thiếu migration thì KHÔNG sửa migration cũ** (bất biến): dừng và hỏi. Đừng chạy bước `GRANT CREATE ... TO PUBLIC` của README trên database đang phục vụ.
2. **[OWNER CHẠY]** đặt mật khẩu cho hai role (bạn tự chọn mật khẩu dài, ngẫu nhiên, lưu trong trình quản lý mật khẩu; **không** ghi vào repo/chat):
   ```bash
   psql "$ADMIN_URL" -c "ALTER ROLE indexer_writer LOGIN PASSWORD '<mật-khẩu-writer>'" -c "ALTER ROLE api_reader LOGIN PASSWORD '<mật-khẩu-reader>'"
   ```
   (`ADMIN_URL` = URL owner direct, đặt bằng `read -rs`, như ở bước 1.)
3. **[OWNER BẤM]** lấy hai URL kết nối ở trang Neon: **endpoint direct** (hostname **không** có `-pooler`; ở hộp thoại Connect tắt "Connection pooling"). Lý do: worker giữ advisory lock theo phiên, bộ gom kết nối kiểu transaction không giữ được nó. Thay user/mật khẩu bằng hai role ở bước 2. Đừng thêm `?sslmode=...` vào URL (cấu hình TLS đi qua `LIQSENTRY_DB_TLS=verify`).

Giới hạn Neon Free (theo tài liệu Neon đã đọc ở G0; kiểm lại trang Plans của Neon trước khi dựa vào con số): 100 compute-unit-giờ/tháng/project; compute tự ngủ sau 5 phút không có kết nối; kết nối cần TLS.
**Worker hỏi database mỗi 12 giây khi nó thức**, nên hễ Render thức thì Neon thức. Ước tính 0,25 CU × 24 × 30 = 180 CU-giờ > 100: **nếu Render thức 24/7 thì quota Neon cạn trước cuối tháng.** Hết quota → compute bị tạm dừng, API trả `NOT_READY` (503) cho tới kỳ sau hoặc nâng gói. Vì thế **không dùng bộ ping giữ thức** (xem mục 10).

## 4. Hash block bắt đầu của indexer (chỉ đọc)

Indexer bắt đầu ở block 12262775 (khối liền trước lần deploy thật). Repo không chứa hash của block này (script kiểm vệ sinh cấm chuỗi 64 hex); bạn lấy từ RPC Sepolia, chỉ đọc:

```bash
# LIQSENTRY_SEPOLIA_RPC_URL đã đặt trong terminal của bạn (không echo nó)
[ -n "$LIQSENTRY_SEPOLIA_RPC_URL" ] && echo "RPC đã đặt" || echo "RPC CHƯA đặt (dừng)"
cast block 12262775 --field hash --rpc-url "$LIQSENTRY_SEPOLIA_RPC_URL"
```

Giá trị in ra (`0x` + 64 hex) dán vào ô `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` của Render và biến cùng tên của Pages. Nếu indexer khởi động báo hash không khớp chain, nó dừng với mã 2 và **không ghi gì vào database**: đó là bảo vệ, không phải lỗi cần vòng qua.

## 5. Render — API + worker

**Điều kiện:** nhánh có `render.yaml` đã được bạn push lên GitHub (AI không push). Chọn một trong hai cách:

**Cách A — Blueprint (khuyên dùng).** **[OWNER BẤM]** Render → New → Blueprint → chọn repo và nhánh có `render.yaml`. Render đọc file, hỏi năm giá trị bí mật/tùy tài khoản (bảng mục 2). Điền: hai URL Neon (mục 3), URL RPC của indexer, hash block (mục 4), `LIQSENTRY_API_ORIGIN` = `https://liqsentry.pages.dev`.
`render.yaml` đặt sẵn: gói free, region Singapore, `rootDir: services/indexer`, build `npm ci --omit=dev`, start `node src/bin/hosted.ts`, health check `/v1/health`, `autoDeployTrigger: "off"` (chỉ deploy khi bạn bấm), không tạo preview cho pull request.

**Cách B — tay.** **[OWNER BẤM]** New → Web Service, cùng các trường như trên, runtime Node, và nhập đủ biến ở bảng mục 2.

Sau khi tạo:

1. **[OWNER BẤM]** đọc URL thật của dịch vụ ở dashboard (tên `liqsentry-api` cho URL dạng `https://liqsentry-api.onrender.com` *nếu tên còn trống*; tài liệu Render không nói rõ cách xử lý tên trùng, nên **đọc URL thật, đừng suy ra**). Nếu tên bị trùng: đổi tên, và nhớ cập nhật `VITE_LIQSENTRY_API_URL` ở mục 7.
2. **[ĐỌC KẾT QUẢ]** log của lần deploy đầu: tìm dòng `namespace_ready`, rồi `child_start` cho `worker` và `api`. Log không in URL kết nối, mật khẩu hay khóa; nếu thấy chúng, **dừng và báo**.
3. Chuyện có thể xảy ra ở lần chạy đầu và nghĩa của nó:
   - `fatal` với mã thoát 2 và tên biến: thiếu/sai biến (giá trị không được in). Sửa biến rồi deploy lại.
   - `init_failed attempts 3`: database không nhận kết nối (Neon đang thức dậy, sai host, sai mật khẩu, thiếu LOGIN). Chưa có worker hay API nào được khởi động; sửa rồi deploy lại.
   - Dịch vụ cứ khởi động lại liên tục: tiến trình con chết thì cả hai bị dừng và dịch vụ thoát mã khác 0 để Render khởi động lại (thiết kế có chủ ý); đọc dòng `child_exit` để biết con nào chết.

**Chưa biết cho tới khi chạy thật** (tài liệu Render không nêu): `rootDir` có đổi thư mục chạy của lệnh build/start hay không (ta giả định có); dòng `maxShutdownDelaySeconds` có được gói free chấp nhận không (nếu Blueprint báo lỗi ở dòng này: xóa dòng, nó chỉ để dành thời gian cho tiến trình dừng êm); định dạng `NODE_VERSION`. Nếu build không tìm thấy `package.json` hay dùng sai Node: báo lại thay vì đoán.

## 6. Smoke test sau khi Render chạy (chưa có web)

**[OWNER CHẠY]** (chỉ GET, chỉ cần hai origin, không cần bí mật nào):

```bash
cd services/indexer
node scripts/smoke-hosted.ts --api https://liqsentry-api.onrender.com --web https://liqsentry.pages.dev --skip-web
```

Lần gọi đầu có thể chờ tới 120 giây (dịch vụ ngủ; dòng `INFO wake-up` cho biết bao lâu). Script kiểm: `/v1/health`, `/v1/sync` (schema, chain, `deploymentId`, `datasetRevision`), các route dữ liệu, phong bì lỗi, header bảo mật của API, và **CORS đúng một origin**
(origin web phải được phép; origin lạ, origin "giống" (đuôi/scheme/cổng khác), `null` và không có `Origin` đều không được phép; không bao giờ có `*`). Dòng `sync latency` in số block lag và tuổi nhịp tim của worker.
Mã thoát: 0 không có FAIL; 1 có FAIL; 2 sai tham số. `WARN` ngay sau khi thức dậy là bình thường (worker đang đọc bù). Thêm `--require-synced` nếu muốn `WARN` thành FAIL.

## 7. Cloudflare Pages — web

**[OWNER BẤM]** Workers & Pages → Create → Pages → kết nối repo GitHub. Tên project `liqsentry`. Cấu hình build (theo tài liệu build của Pages):

| Ô | Giá trị |
|---|---|
| Root directory | `apps/web` |
| Build command | `npm ci && npm run build` |
| Build output directory | `dist` |
| Production branch | nhánh bạn chọn (sau khi merge: `main`) |
| Environment variables | bảng Pages ở mục 2 |

- `npm run build` ở chế độ `sepolia` ghi `dist/deployment.sepolia.json` và `dist/_headers`, rồi **tự kiểm** `connect-src` đúng `'self' <API> <RPC>`; sai thì build fail và không có gì được phát hành. Build mặc định (không đặt `VITE_LIQSENTRY_NETWORK`) vẫn là bản Anvil local, không dùng cho hosting.
- Pages hỗ trợ `NODE_VERSION` bằng biến môi trường. Nếu nó không nhận `24.19.0`, dùng phiên bản gần nhất mà nó hỗ trợ, miễn `>=22.18.0` (yêu cầu của `package.json`); báo lại để ghi vào báo cáo.
- Preview deployment (URL `<hash>.liqsentry.pages.dev`) sẽ **không gọi được API** vì CORS chỉ cho đúng một origin: đúng thiết kế. Đừng dùng URL preview làm địa chỉ chính thức; có thể tắt preview ở cài đặt project.
- Số lần build miễn phí của Pages: 500/tháng (theo tài liệu đã đọc ở G0).

Sau khi deploy:

1. **[OWNER BẤM]** đọc URL production thật của project. Nếu **khác** `https://liqsentry.pages.dev` (tên bị trùng, hay có hậu tố): trên Render sửa `LIQSENTRY_API_ORIGIN` thành URL thật rồi khởi động lại dịch vụ. Nếu không, CORS chặn mọi lời gọi của web và trang sẽ báo không kết nối được indexer.
2. Mở URL, vào trang Hoạt động (`/activity`). Bạn nên thấy huy hiệu trạng thái đồng bộ; nếu máy chủ vừa thức, dòng giải thích khởi động nguội (mục 9).

## 8. Smoke test đầy đủ

**[OWNER CHẠY]**

```bash
cd services/indexer
node scripts/smoke-hosted.ts --api https://liqsentry-api.onrender.com --web https://liqsentry.pages.dev
```

Thêm phần WEB: `/` trả 200 HTML; CSP có `connect-src` **chính xác** `'self' <API> <RPC trong deployment.sepolia.json>` và các chỉ thị còn lại chặt; `nosniff`, `DENY`, `no-referrer`, `Permissions-Policy`; `deployment.sepolia.json` đúng chain 11155111 với RPC là origin https không khóa;
file local `deployment.local.json` **không** bị phát hành như file deployment; liên kết sâu `/activity` trả HTML (SPA fallback); và script đã build chứa chính origin API này (nếu không: web được build cho API khác, build lại với `VITE_LIQSENTRY_API_URL` đúng).
**[ĐỌC KẾT QUẢ]** dán toàn bộ đầu ra (không có bí mật) để AI cùng đọc. PASS_CANDIDATE chỉ nên được xét khi không có FAIL và các mục "chưa chứng minh" ở mục 11 đã được xử lý hoặc ghi nhận.

## 9. Khởi động nguội, độ trễ đồng bộ, và `LIQSENTRY_TRUSTED_PROXY_HOPS`

**Render free ngủ sau 15 phút không có lưu lượng vào, và cần khoảng 1 phút để thức** (theo tài liệu Render đã đọc). Hệ quả, nói thẳng:
- Người mở web lần đầu sau thời gian rảnh thấy lỗi kết nối hoặc chờ lâu (client web timeout 8 giây). UI có dòng giải thích bằng tiếng Việt/Anh ở huy hiệu đồng bộ và ở thông báo lỗi khi trạng thái là *đang bắt kịp, cũ, chưa bắt đầu, không rõ* hoặc API *không trả lời / chưa sẵn sàng*; dòng đó **chỉ thêm lý do**, không đổi trạng thái, không làm nhẹ cờ cảnh báo (Master Spec §3).
- Worker **chỉ chạy khi dịch vụ thức**. Sau khi thức, nó đọc bù các block bị bỏ lỡ từ checkpoint. Khối lượng bù = thời gian ngủ ÷ 12 giây (ngủ 8 giờ ≈ 2400 block). Tốc độ bù phụ thuộc RPC và CPU 0,1 của gói free: ở G0 đo trên RPC công khai ~0,5 giây/block cho phần đối chiếu receipts, tức là một đêm ngủ **có thể mất hàng chục phút** để về trạng thái `READY`. **Chưa đo trên Render**; số thật nằm ở dòng `sync latency` của smoke.
- Trong lúc bù, `/v1/sync` báo `CATCHING_UP` và số liệu là cũ. Ngay sau khi thức, nhịp tim cũ hơn `LIQSENTRY_API_STALE_AFTER_S` (mặc định 60 giây) có thể khiến trạng thái là `STALE`: cờ này là đúng về ý nghĩa (dữ liệu chưa tươi), không phải lỗi. Chỉnh biến đó chỉ làm đổi *nhãn*, không làm dữ liệu tươi hơn.
- Không dùng số liệu của lúc đang bù làm hiện trạng pool.

**`LIQSENTRY_TRUSTED_PROXY_HOPS` — quyết định mở.** Tài liệu Render đã đọc **không nói** có bao nhiêu proxy đứng trước container. Repo gửi `0` (khóa rate-limit = địa chỉ TCP đối tác, bỏ qua `X-Forwarded-For`).
Nếu Render có load balancer ở trước, với `0` **mọi người dùng chung MỘT bucket** (an toàn nhưng một client xấu làm 429 cho người khác; bucket mặc định 10 yêu cầu rồi 1 yêu cầu/giây). Giá trị lớn hơn thực tế thì khóa lấy từ phần do client tự viết (giả mạo được).
Thí nghiệm gợi ý, chỉ đọc: đặt `LIQSENTRY_TRUSTED_PROXY_HOPS=1`, từ hai mạng khác nhau (mạng nhà, hotspot điện thoại) gọi `/v1/health` liên tục >10 lần từ máy A rồi gọi từ máy B: B không bị 429 thì khóa đang theo từng client. Tài liệu repo (`services/indexer/README.md`, mục "Hosting behind a reverse proxy") nói rõ điều kiện an toàn khi N > 0. **Quyết định giữ 0 hay đổi do Owner; ghi kết quả vào báo cáo.**

## 10. Giới hạn, chi phí, và dừng/xóa

**Chi phí.** Mục tiêu 0 đồng nếu giữ trong hạn mức miễn phí; hạn mức do nhà cung cấp quy định và có thể đổi, kiểm lại trang gói của từng bên. Việc nhà cung cấp có đòi thẻ khi đăng ký hay không **chưa được kiểm**.

| Dịch vụ | Giới hạn (theo tài liệu đã đọc ở G0) | Hệ quả với LiqSentry |
|---|---|---|
| Render free web service | ngủ sau 15 phút; ~1 phút để thức; 750 giờ chạy/tháng; 0,1 CPU, 512 MB RAM; không có background worker | API + worker chung một dịch vụ; worker chỉ chạy khi dịch vụ thức; RAM là điểm hẹp (xem dưới) |
| Neon Free | 100 CU-giờ/tháng/project; tự ngủ sau 5 phút; TLS bắt buộc | quota cạn nếu worker làm DB thức 24/7; hết quota thì API 503 `NOT_READY` |
| Cloudflare Pages | 500 build/tháng; `_headers` tối đa 100 luật | đủ cho một `_headers` 1 luật |

- **RAM.** Đo cục bộ (Anvil + Postgres): worker ~135 MB, tổng đỉnh khi bắt kịp ~324 MB, nhàn rỗi ~311–326 MB, trên trần 512 MB của Render. Cả hai tiến trình chạy với `--max-old-space-size=96 --max-semi-space-size=2`. **Đây là số cục bộ, không phải số trên Render**; nếu Render báo hết bộ nhớ (OOM) thì dịch vụ khởi động lại, hãy báo lại.
- **Không đặt bộ ping/giám sát giữ thức.** Nó sẽ giữ Render thức (tốn 750 giờ) và giữ Neon thức (cạn 100 CU-giờ).
- **RPC công khai** có thể giới hạn tốc độ hoặc dải `eth_getLogs`: worker đã có thử lại khi 429; nếu bị từ chối vì dải quá rộng, đặt `LIQSENTRY_MAX_LOG_RANGE`. Không có cam kết dịch vụ (SLA).
- **Quay lại phiên bản trước.** `render.yaml` tắt tự deploy, nên bản đang chạy chỉ đổi khi bạn bấm deploy. Để quay lại: deploy lại commit cũ từ dashboard Render; với Pages: deploy lại commit cũ (hoặc dùng chức năng quay lại bản deploy trước của Pages). **Cách thao tác chính xác trên dashboard chưa được đọc ở P7-5**, hãy xem trang quay lại bản cũ (rollback) của từng nhà cung cấp trước khi dùng.
  Database chỉ đi tới (migration cũ bất biến): không có "rollback database"; về dựng lại chỉ mục xem mục ngay dưới.
- **Dựng lại chỉ mục (`RESYNC_REQUIRED`).** `/v1/sync` báo `RESYNC_REQUIRED` hoặc `BLOCKED_CONFIG`: API từ chối phục vụ, cần người vận hành. **Khoảng trống của P7-5:** `src/bin/retire-namespace.ts` đọc manifest qua `LIQSENTRY_MANIFEST`,
  còn ở chế độ hosted manifest chỉ được dựng trong thư mục tạm lúc khởi động, nên **chưa có lệnh sẵn để retire namespace Sepolia trên hosting**. Không tự chế lệnh: tạm dừng (suspend) dịch vụ Render và báo lại để làm một việc riêng
  (thêm lệnh vận hành hosted, có test, cần Owner giao). Ghi vào quyết định mở ở báo cáo P7-5.
- **Dừng.** **[OWNER BẤM]** Render: tạm dừng (suspend) dịch vụ để dừng cả API lẫn worker. Dữ liệu trong Neon vẫn còn.
- **Xóa.** Thứ tự an toàn: (1) Render: xóa dịch vụ (dừng worker trước khi đụng database); (2) Pages: xóa project (URL ngừng phục vụ); (3) Neon: chỉ xóa project khi chắc chắn, **xóa là mất dữ liệu không khôi phục được**. Trước khi xóa Neon, đặt lại hoặc thu hồi mật khẩu hai role (`ALTER ROLE ... NOLOGIN`) nếu database còn tồn tại.

## 11. Chưa chứng minh được cho tới khi có host thật (đừng coi là đã kiểm)

Đã kiểm cục bộ: khởi động API+worker từ file công khai và biến môi trường, con chết thì cả cụm dừng với mã khác 0, tín hiệu dừng được chuyển tiếp, namespace idempotent, build web Sepolia với `_headers` chặt trong trình duyệt thật (Playwright), smoke chạy với API thật cục bộ.
**Chỉ kiểm được trên host thật:**
1. Proxy của Render: số hop, tên miền thật, chuyển tiếp cổng `$PORT`, health check 5 giây, cơ chế ngủ/thức, thời gian thức dậy.
2. TLS `verify` từ Render tới Neon, hai role LOGIN, endpoint direct, mức tiêu thụ CU-giờ thật.
3. Bộ nhớ và CPU thật dưới 0,1 CPU / 512 MB (số cục bộ ở mục 10 không thay thế).
4. Header/CSP do Cloudflare Pages phát thật, SPA fallback của liên kết sâu, hành vi `NODE_VERSION` của Pages, URL thật khi tên trùng.
5. RPC công khai thật: giới hạn tốc độ, dải `eth_getLogs`, tốc độ bắt kịp sau một đêm ngủ.
6. Các trường `render.yaml` mà tài liệu Render không nêu rõ (mục 5).

Quyết định mở dành cho Owner: hash block đặt bằng biến môi trường (như hiện tại) hay đưa vào repo (bị cấm bởi kiểm vệ sinh); RPC công khai không khóa cho web (origin của nó đi vào CSP); giá trị `LIQSENTRY_TRUSTED_PROXY_HOPS`; có chấp nhận độ trễ khởi động nguội và nguy cơ cạn quota Neon hay không.
