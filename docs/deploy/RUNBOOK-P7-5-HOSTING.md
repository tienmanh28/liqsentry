# RUNBOOK P7-5 — chạy LiqSentry trên hosting miễn phí (Cloudflare Pages + Render free + Neon), trỏ vào pool Sepolia thật

**Phạm vi.** Đưa web, API và worker lên hosting miễn phí, dùng pool Sepolia đã deploy ở P7-4 (chain 11155111, indexer bắt đầu ở block 12262775).
**Trạng thái tài liệu.** Do model viết, tự rà (self-review), KHÔNG phải independent review. Bản gốc (P7-5) viết trước khi có host thật; **P7-6b (07/12/2026) sửa lại theo những gì Owner đã chạy và đo thật trên hosting ngày 06–07/12/2026** (nguồn: nhật ký của Owner; log đo `docs/evidence/p7/`).
Điều đã chạy thật: dịch vụ Render tạo bằng tay (mục 5, Cách B), worker bắt kịp, smoke đầy đủ 29 PASS / 0 FAIL / 0 WARN, deploy commit `e8d3813`, rồi `f8231f5` ngày 24/12/2026 (56 giây). Điều **chưa** chạy thật (Blueprint `render.yaml`, nhiều giới hạn khác) nằm ở mục 11. Nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`; tài liệu này không phải đặc tả.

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
| `LIQSENTRY_RPC_URL` | hỏi ở dashboard | **CÓ** (có thể chứa khóa nhà cung cấp) | RPC **phải hỗ trợ `eth_getBlockReceipts` theo block hash cho block cũ, từ IP của Render** (mục 5A). Đã kiểm chứng: `https://sepolia.gateway.tenderly.co` (công khai, không khóa; bị giới hạn khi đọc bù dài, sự cố 23/12/2026). Nếu dùng nhà cung cấp có khóa: `https://<nhà-cung-cấp-rpc>/<khóa>`. **RPC dự phòng (P7-E1):** không cần đặt gì, mã tự dùng danh sách công khai ở `services/indexer/src/bin/rpc-urls.ts`; muốn đổi thì đặt `LIQSENTRY_RPC_FALLBACK_URLS` (các URL https cách nhau bằng dấu phẩy, hoặc `none` để tắt) |
| `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` | hỏi ở dashboard | không (dữ liệu chain công khai) | `0x<64 ký tự hex>` (mục 4) |
| `LIQSENTRY_API_ORIGIN` | hỏi ở dashboard | không | `https://liqsentry.pages.dev` (một origin, https, không có `/` cuối) |
| `PORT` | Render tự đặt | không | (không đặt tay) |
| `LIQSENTRY_MAX_RANGE` | thêm tay (đã dùng thật) | không | `100`: số block mỗi pass. Mặc định của worker là 500, nhưng giá trị đã đo ở hosting là 10 (chậm, ~3,8 block/s) và 100 (~8 block/s; mỗi giá trị một lần đo, không phải benchmark); khuyến nghị 100 sau P7-6a (mục 9) |
| `LIQSENTRY_MAX_LOG_RANGE` | thêm tay (đã dùng thật) | không | `1000`: trần dải mỗi lời gọi `eth_getLogs` (RPC công khai hay từ chối dải rộng) |
| *tùy chọn* `LIQSENTRY_API_STALE_AFTER_S`, `LIQSENTRY_API_RATE_PER_MIN`, `LIQSENTRY_API_BURST` | thêm tay | không | mặc định 60 / 60 / 10 |

**Cloudflare Pages** (project `liqsentry`). Tất cả KHÔNG bí mật vì chúng đi vào bundle và `_headers` công khai; **đừng đặt khóa nào ở đây**.

| Tên | Bí mật? | Ví dụ giả |
|---|---|---|
| `VITE_LIQSENTRY_NETWORK` | không | `sepolia` |
| `VITE_LIQSENTRY_API_URL` | không | `https://liqsentry-api.onrender.com` (origin, không path) |
| `LIQSENTRY_WEB_RPC_URL` | không | `https://<rpc-công-khai-không-khóa>` (origin, không path; khác origin API) |
| `LIQSENTRY_WEB_LOGS_RPC_URL` | không | Tùy chọn. Bỏ trống = `https://sepolia.gateway.tenderly.co`. Chỉ cho quét logs của bảng LP (mục 7A) |
| `LIQSENTRY_WEB_SITE_URL` | không | Tùy chọn. Bỏ trống = `https://liqsentry.pages.dev`. Origin của site, dùng cho `og:url`/`og:image` tuyệt đối (mục 7B) |
| `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` | không | `0x<64 ký tự hex>` (cùng giá trị với Render) |
| `NODE_VERSION` | không | `24.19.0` (xem mục 7 nếu Pages không nhận) |

Build web ở chế độ Sepolia **từ chối chạy** (không in giá trị) nếu thiếu một trong ba biến đầu hoặc giá trị sai dạng: đó là chủ ý, để một `_headers` sai không bao giờ được phát hành.

## 3. Neon — cơ sở dữ liệu

**[OWNER BẤM]** Neon Free, Postgres 17, region gần Singapore (Render đặt ở Singapore và **không đổi được sau khi tạo**).

Ghi chú về hiện trạng: ngày 02/12/2026 bạn đã chạy `neon-smoke` trên một database Neon (14/14 PASS, xem `services/indexer/README.md`, mục "Hosted Postgres bootstrap"). **Chưa làm và chưa kiểm trên Neon:** cho `indexer_writer`/`api_reader` quyền LOGIN + mật khẩu, và dùng endpoint direct với hai role đó. *Cập nhật P7-F5a (16/12/2026): câu trên là trạng thái ngày 03/12. Việc này đã làm trên host thật ngày 06–07/12/2026: mục 11 ghi "TLS `verify` từ Render tới Neon với hai role LOGIN, endpoint direct: dịch vụ chạy và worker ghi được" (nguồn: nhật ký của Owner).*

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

**Điều kiện:** nhánh có mã hosted đã được bạn push lên GitHub (AI không push).

**Cách B — tạo tay: ĐÂY LÀ ĐƯỜNG ĐÃ CHẠY THẬT (06–07/12/2026).** Render free **không chấp nhận Blueprint** có `maxShutdownDelaySeconds` (lỗi thật: "max shutdown delay is not supported for free tier services"), nên dịch vụ được tạo bằng tay.
**[OWNER BẤM]** Render → New → Web Service, kết nối repo, rồi điền đúng các ô sau:

| Ô | Giá trị đã dùng |
|---|---|
| Name | `liqsentry-api` (URL thật đọc ở dashboard: `https://liqsentry-api.onrender.com`) |
| Language / runtime | Node |
| Region | Singapore (**không đổi được sau khi tạo**; gần Neon) |
| Instance type | Free |
| Branch | `main` |
| Root Directory | `services/indexer` |
| Build Command | `npm ci --omit=dev` |
| Start Command | `node src/bin/hosted.ts` |
| Health Check Path | `/v1/health` |
| Auto-Deploy | **Off** (chỉ deploy khi bạn bấm; một lần push sai không được khởi động lại indexer) |
| Environment | toàn bộ biến ở bảng mục 2 (hai biến `LIQSENTRY_MAX_*` đặt tay) |

**Cách A — Blueprint (`render.yaml`): CHƯA chạy thật.** `render.yaml` ghi lại cùng các trường (đã bỏ `maxShutdownDelaySeconds` ở P7-6b để không vấp lỗi trên) và được test đối chiếu với mã, nhưng chưa ai dùng nó để tạo dịch vụ trên Render. Nếu bạn thử: Render → New → Blueprint → chọn repo/nhánh; nó hỏi năm biến `sync: false` (bảng mục 2); hai biến `LIQSENTRY_MAX_*` không có trong file nên thêm tay sau đó. Ghi lại kết quả thật vào báo cáo thay vì giả định nó chạy.

Sau khi tạo:

1. **[OWNER BẤM]** đọc URL thật của dịch vụ ở dashboard (đừng suy ra từ tên). Nếu tên bị trùng: đổi tên, và nhớ cập nhật `VITE_LIQSENTRY_API_URL` ở mục 7.
2. **[ĐỌC KẾT QUẢ]** log của lần deploy đầu: tìm dòng `namespace_ready`, rồi `child_start` cho `worker` và `api` (mục 12 cách đọc log). Log không in URL kết nối, mật khẩu hay khóa; nếu thấy chúng, **dừng và báo**.
3. Chuyện có thể xảy ra ở lần chạy đầu và nghĩa của nó:
   - `fatal` với mã thoát 2 và tên biến: thiếu/sai biến (giá trị không được in). Sửa biến rồi deploy lại.
   - `init_failed attempts 3`: database không nhận kết nối (Neon đang thức dậy, sai host, sai mật khẩu, thiếu LOGIN). Chưa có worker hay API nào được khởi động; sửa rồi deploy lại.
   - Dịch vụ cứ khởi động lại liên tục: tiến trình con chết thì cả hai bị dừng và dịch vụ thoát mã khác 0 để Render khởi động lại (thiết kế có chủ ý); đọc dòng `child_exit` để biết con nào chết.

### 5A. RPC của worker: bắt buộc có `eth_getBlockReceipts` (bài học sự cố 06/12/2026)

Worker đối chiếu từng block bằng `eth_getBlockReceipts` theo block hash (kiểm toàn vẹn: log nhận được phải khớp bloom và receipts). RPC phải trả đủ receipts cho **block cũ**, từ **IP của Render**.
Nếu không, worker ném `IntegrityError receipts_missing` và kẹt ở `DEGRADED` (chi tiết ở `docs/deploy/INCIDENT-2026-12-06-hosted-worker.md`).

Các RPC Sepolia đã thử (số đo gốc: `docs/evidence/p7/incident-2026-12-06-measurements.md`, Owner đo 06–07/12/2026). **Cột Nguồn cho biết đo ở đâu: chỉ hai dòng đầu là quan sát trên Render; ba dòng sau là `curl` từ máy của Owner (Việt Nam), chưa ai thử từ Render.**

| RPC | Kết quả | Nguồn |
|---|---|---|
| `https://sepolia.gateway.tenderly.co` (công khai, không khóa) | **Dùng được**: worker bắt kịp. Đang dùng cho `LIQSENTRY_RPC_URL`. Từ máy Owner cũng trả mảng receipts | Render (worker, từ 00:00 ngày 07/12) và `curl` máy Owner (23:58 ngày 06/12) |
| `https://ethereum-sepolia-rpc.publicnode.com` | Worker ném `receipts_missing` và kẹt `DEGRADED` (log 23:56:37 ngày 06/12, `LIQSENTRY_MAX_RANGE=10`). Từ máy Owner cùng method theo block hash trả mảng receipts đầy đủ; vì sao khác nhau thì chưa biết. (Trình duyệt vẫn dùng nó cho web, vì web không cần receipts) | Render (lỗi) và `curl` máy Owner (đủ) |
| `https://sepolia.drpc.org` | Lỗi "chain is not available on free plan" | `curl` máy Owner, 23:58 ngày 06/12 |
| `https://1rpc.io/sepolia` | Không hỗ trợ `eth_getBlockReceipts` | `curl` máy Owner, 23:58 ngày 06/12 |
| `https://rpc.sepolia.org` | HTTP 404 | `curl` máy Owner, 23:58 ngày 06/12 |

Đây là kết quả của một thời điểm; nhà cung cấp có thể đổi chính sách. Trước khi đổi RPC của worker, chạy kiểm tra chỉ-đọc `eth_getBlockReceipts` cho một block cũ (vài nghìn block trước head) từ mạng của chính Render hoặc xem pass đầu sau deploy. Web (biến `LIQSENTRY_WEB_RPC_URL` của Pages) **khác biến này** và có thể là RPC khác.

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

- `npm run build` ở chế độ `sepolia` ghi `dist/deployment.sepolia.json` và `dist/_headers`, rồi **tự kiểm** `connect-src` đúng `'self' <API> <RPC> <RPC logs>` (bỏ `<RPC logs>` nếu trùng `<RPC>`); sai thì build fail và không có gì được phát hành. Build mặc định (không đặt `VITE_LIQSENTRY_NETWORK`) vẫn là bản Anvil local, không dùng cho hosting.
- Pages hỗ trợ `NODE_VERSION` bằng biến môi trường. Nếu nó không nhận `24.19.0`, dùng phiên bản gần nhất mà nó hỗ trợ, miễn `>=22.18.0` (yêu cầu của `package.json`); báo lại để ghi vào báo cáo.
- Preview deployment (URL `<hash>.liqsentry.pages.dev`) sẽ **không gọi được API** vì CORS chỉ cho đúng một origin: đúng thiết kế. Đừng dùng URL preview làm địa chỉ chính thức; có thể tắt preview ở cài đặt project.
- Số lần build miễn phí của Pages: 500/tháng (theo tài liệu đã đọc ở G0).

Sau khi deploy:

1. **[OWNER BẤM]** đọc URL production thật của project. Nếu **khác** `https://liqsentry.pages.dev` (tên bị trùng, hay có hậu tố): trên Render sửa `LIQSENTRY_API_ORIGIN` thành URL thật rồi khởi động lại dịch vụ. Nếu không, CORS chặn mọi lời gọi của web và trang sẽ báo không kết nối được indexer.
2. Mở URL, vào trang Hoạt động (`/activity`). Bạn nên thấy huy hiệu trạng thái đồng bộ; nếu máy chủ vừa thức, dòng giải thích khởi động nguội (mục 9).

### 7A. RPC quét logs của bảng LP (P7-6c-1, 09/12/2026)

- **Vì sao:** bảng LP tìm NFT vị thế bằng `eth_getLogs` trên PositionManager từ block 12262775 tới head, mỗi lần 2000 block. publicnode đã prune lịch sử: với block cũ nó trả HTTP 200 kèm lỗi JSON-RPC **4444** `pruned history unavailable`, nên bảng LP báo lỗi.
- **Đang dùng:** `https://sepolia.gateway.tenderly.co` (công khai, không khóa), chỉ cho lần quét này. Quote, số dư, receipt, ownerOf và đọc vị thế vẫn đi `LIQSENTRY_WEB_RPC_URL`. Số đo (một lần, không phải benchmark): trình duyệt Owner 71 logs / 1141 ms cho trang đầu, CORS ok; script chỉ-đọc tuần tự toàn dải ngày 09/12: 42 request, ~20 s, 0 lỗi, 0×429. drpc, 1rpc, blockpi, zan, omniatech đã bị loại.
- **Giới hạn tốc độ của Tenderly gateway: chưa biết** (không có SLA). Web không thử lại, không chuyển RPC khác: nếu bị 429 hay lỗi, bảng LP hiện mã lỗi kèm nguyên nhân ngắn. Lần quét đầu tuần tự mất ~15–20 s; lần "Làm mới" sau đó chỉ quét block mới (~2 s). Lần đầu có thể ghi "Quét CHƯA ĐẦY ĐỦ" vì head tăng trong lúc quét; bấm Làm mới.
- **Đổi URL:** đặt `LIQSENTRY_WEB_LOGS_RPC_URL` ở biến môi trường Pages (origin https, không path, không khóa, khác origin API), rồi build lại. Origin đó tự vào `connect-src`. Đặt bằng giá trị của `LIQSENTRY_WEB_RPC_URL` để quay về một RPC duy nhất.
- **Smoke mục 8 (P7-6c-1b):** `smoke-hosted.ts` đòi `connect-src` đúng 4 mục, đúng thứ tự: `'self' <API> <RPC> https://sepolia.gateway.tenderly.co` (hằng `SEPOLIA_LOGS_RPC_ORIGIN`; một test giữ nó bằng mặc định của build web). Nếu đổi `LIQSENTRY_WEB_LOGS_RPC_URL` sang origin khác hoặc về bằng RPC chính, dòng `WEB CSP connect-src` sẽ FAIL cho tới khi sửa hằng đó trong smoke.

### 7B. Link preview (Open Graph) và `<html lang>` (P7-6c-2, 09/12/2026)

- **Có gì:** build hosted ghi vào `dist/index.html` (tĩnh; Zalo/Facebook/LinkedIn/X không chạy JS) các thẻ `description`, `og:type`, `og:site_name`, `og:locale` (`en_US`, ngôn ngữ của chính các thẻ og), `og:locale:alternate` (`vi_VN`, P7-6c-2d), `og:title`, `og:description`, `og:url`, `og:image` (+ `width` 1200, `height` 630, `alt`), `twitter:card` = `summary_large_image`, `twitter:title`, `twitter:description`, `twitter:image`. Ngôn ngữ theo mục đích (P7-6c-2c, quyết định của Owner): `<html lang>` và `description` tiếng Việt (mô tả đúng trang đang hiển thị); `og:title`, `og:description`, `og:image:alt`, `twitter:title`, `twitter:description` tiếng Anh (bản `en` của `app.title.sepolia`, `app.description.sepolia`, `app.ogImageAlt.sepolia` trong `apps/web/src/i18n/strings.ts`). Cả hai nói rõ Sepolia testnet, token giả, chưa được audit. `<title>` tĩnh vẫn tiếng Việt. Build local không có các thẻ này. `<html lang="vi">` ở file tĩnh; khi người dùng đổi sang EN, trang đặt lại `lang` lúc chạy.
- **Origin của site:** `og:url` và `og:image` là URL tuyệt đối trên `LIQSENTRY_WEB_SITE_URL` (mặc định `https://liqsentry.pages.dev`). Nếu URL Pages thật khác (mục 7, bước 6) hoặc có tên miền riêng: đặt biến này ở Pages rồi build lại. Giá trị sai (không https, có path, IP, localhost) làm build dừng.
- **Ảnh `apps/web/public/og.png`** (1200x630, < 300 kB, được commit; chữ tiếng Anh từ P7-6c-2c: "Uniswap v4 · TradeGuard hook", "LiqSentry", một dòng mô tả, "Sepolia testnet · mock tokens · not audited"): sinh bằng script, không phải ảnh chụp màn hình thật:
  ```bash
  cd apps/web && npm run og-image      # = node scripts/og-image.ts; ghi đè public/og.png; chạy lại bao nhiêu lần cũng được
  cd apps/web && node --test test/og-image.test.ts   # kiểm PNG, 1200x630, < 300 kB
  ```
  Script dùng Chromium mà Playwright đã cài cho e2e (không thêm gói), dựng một trang HTML tự chứa (không tải gì từ mạng) và chụp. Chữ dùng font của máy chạy (Inter nếu có, không thì DejaVu Sans), nên máy khác có thể ra byte khác; trên máy đã sinh, chạy lại cho cùng sha256. Đổi nội dung ảnh: sửa `ogHtml()` trong `scripts/og-image.ts`, chạy lại, xem ảnh, commit.
- **Chặng SHOWCASE:** thay ảnh này bằng ảnh chụp màn hình thật của bản hosted (giữ 1200x630, < 300 kB, giữ dòng "Sepolia testnet · mock tokens · not audited"); test và thẻ không cần đổi nếu giữ tên `og.png`.
- **Bộ nhớ đệm của nền tảng:** Facebook, LinkedIn, Zalo, X lưu thẻ xem trước của một URL một thời gian; sau khi đổi ảnh hay nội dung, bản xem trước cũ có thể còn hiện. Công cụ làm mới của từng nền tảng (ví dụ Sharing Debugger của Facebook, Post Inspector của LinkedIn) chưa được thử trong dự án này.
- **Không đổi CSP:** ảnh xem trước do máy chủ của nền tảng tải, không phải do trang tải, nên `img-src`/`connect-src` giữ nguyên.

## 8. Smoke test đầy đủ

**[OWNER CHẠY]**

```bash
cd services/indexer
node scripts/smoke-hosted.ts --api https://liqsentry-api.onrender.com --web https://liqsentry.pages.dev
```

Thêm phần WEB: `/` trả 200 HTML; CSP có `connect-src` **chính xác** `'self' <API> <RPC trong deployment.sepolia.json> https://sepolia.gateway.tenderly.co` (RPC quét logs, mục 7A) và các chỉ thị còn lại chặt; `nosniff`, `DENY`, `no-referrer`, `Permissions-Policy`; `deployment.sepolia.json` đúng chain 11155111 với RPC là origin https không khóa;
file local `deployment.local.json` **không** bị phát hành như file deployment; liên kết sâu `/activity` trả HTML (SPA fallback); và script đã build chứa chính origin API này (nếu không: web được build cho API khác, build lại với `VITE_LIQSENTRY_API_URL` đúng).
Dòng `WEB link preview` (P7-6c-2): trong `<head>` của `/` có `og:title`, `og:description` không rỗng, `og:image` là URL https tuyệt đối và `twitter:card` = `summary_large_image` (mục 7B).
Dòng `WEB og:image served` (P7-6c-2b): smoke GET chính URL trong `og:image` (không ghi cứng `/og.png`) và cần 200, `Content-Type` bắt đầu bằng `image/png`, `Content-Length` > 0 và < 300 kB (300 × 1024 byte; không có `Content-Length` thì dùng số byte nhận được). Ảnh thiếu thì Pages trả 200 HTML (SPA fallback): dòng này FAIL. `og:image` thiếu hoặc không phải URL https tuyệt đối: FAIL, không tải. Smoke không kiểm cách nền tảng hiển thị thẻ.
**[ĐỌC KẾT QUẢ]** dán toàn bộ đầu ra (không có bí mật) để AI cùng đọc. PASS_CANDIDATE chỉ nên được xét khi không có FAIL và các mục "chưa chứng minh" ở mục 11 đã được xử lý hoặc ghi nhận.

## 9. Khởi động nguội, độ trễ đồng bộ, và `LIQSENTRY_TRUSTED_PROXY_HOPS`

**Render free ngủ sau 15 phút không có lưu lượng vào, và cần khoảng 1 phút để thức** (theo tài liệu Render đã đọc). Hệ quả, nói thẳng:
- Người mở web lần đầu sau thời gian rảnh thấy lỗi kết nối hoặc chờ lâu (client web timeout 8 giây). UI có dòng giải thích bằng tiếng Việt/Anh ở huy hiệu đồng bộ và ở thông báo lỗi khi trạng thái là *đang bắt kịp, cũ, chưa bắt đầu, không rõ* hoặc API *không trả lời / chưa sẵn sàng*; dòng đó **chỉ thêm lý do**, không đổi trạng thái, không làm nhẹ cờ cảnh báo (Master Spec §3).
- **Thời gian thức (đo thật, mẫu rất nhỏ: 2 lần, KHÔNG ngoại suy).** (1) 06/12/2026, sau ~2 ngày ngủ: 39,7 s (mục D của `docs/evidence/p7/incident-2026-12-06-measurements.md`). (2) 07/12/2026 19:40, một lần chạy smoke: lần trả lời đầu tiên của API sau 28,6 s (log `docs/evidence/p7/cold-start-p76.log`; log không ghi dịch vụ đã ngủ bao lâu trước đó). Hai lần chạy sau của cùng log (0,5 s và 0,4 s) là dịch vụ đã thức, **không phải** khởi động nguội. Tài liệu Render nói "khoảng 1 phút"; hai số đo đều dưới mức đó nhưng hai số không đủ để hứa một con số.
- Worker **chỉ chạy khi dịch vụ thức**. Sau khi thức, nó đọc bù các block bị bỏ lỡ từ checkpoint. Khối lượng bù = thời gian ngủ ÷ 12 giây (ngủ 8 giờ ≈ 2400 block; ~2,6 ngày ≈ 19 000 block).
- **Tốc độ bắt kịp (đo thật trên Render, RPC Tenderly, MỘT lần đo mỗi cấu hình, không phải benchmark):** ~3,8 block/s với `LIQSENTRY_MAX_RANGE=10`; ~8 block/s với `LIQSENTRY_MAX_RANGE=100` (824 block trong khoảng 102 giây). Từ số sau suy ra **ước tính** ~40 phút để bù ~19 000 block (sau ~2,6 ngày ngủ); đây là phép nhân. **Đo thật một lần ngày 24/12/2026** (bản `f8231f5`, RPC chính bị giới hạn nên dùng RPC dự phòng): khoảng 18 300 block trong khoảng 43 phút, kể cả năm lần gián đoạn, tức ~7 block/s. Vì vậy `LIQSENTRY_MAX_RANGE=100` là giá trị khuyến nghị (sau P7-6a: receipts lấy song song trần 8, nên 100 block/pass không còn quá chậm).
- **Trong lúc bù, `/v1/sync` báo `CATCHING_UP` (hoặc `SYNCING`/`STALE`) và số liệu là cũ.** Ngay sau khi thức, nhịp tim cũ hơn `LIQSENTRY_API_STALE_AFTER_S` (mặc định 60 giây) có thể khiến trạng thái là `STALE`: cờ này đúng về ý nghĩa (dữ liệu chưa tươi), không phải lỗi. Mẫu thật: smoke 07/12 19:40 báo `STALE` với nhịp tim 472 s tuổi, hai phút sau `READY` lag 0 (cùng log). Chỉnh biến đó chỉ làm đổi *nhãn*, không làm dữ liệu tươi hơn. Không dùng số liệu của lúc đang bù làm hiện trạng pool.
- **Giữ dịch vụ thức cho tới khi bắt kịp (khi nghi ngờ đã ngủ lâu).** Vì worker chỉ chạy khi có traffic, sau kỳ ngủ dài hãy tự tạo traffic cho đến khi `READY`. Vòng sau **chỉ GET**, có trần ~1 giờ, **tự dừng khi `READY`** (không phải bộ ping vô hạn):
  ```bash
  API=https://liqsentry-api.onrender.com
  for i in $(seq 1 180); do
    s=$(curl -s --max-time 30 "$API/v1/sync" | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"]["status"])' 2>/dev/null)
    echo "$(date +%H:%M:%S) ${s:-no-answer}"
    [ "$s" = "READY" ] && break
    sleep 20
  done
  ```
  Mỗi lần gọi `/v1/sync` cũng làm Neon thức: vì vậy vòng chỉ chạy một lần khi cần và dừng ngay khi `READY`, không để chạy nền.

**`LIQSENTRY_TRUSTED_PROXY_HOPS` — quyết định mở.** Tài liệu Render đã đọc **không nói** có bao nhiêu proxy đứng trước container. Repo gửi `0` (khóa rate-limit = địa chỉ TCP đối tác, bỏ qua `X-Forwarded-For`).
Nếu Render có load balancer ở trước, với `0` **mọi người dùng chung MỘT bucket** (an toàn nhưng một client xấu làm 429 cho người khác; bucket mặc định 10 yêu cầu rồi 1 yêu cầu/giây). Giá trị lớn hơn thực tế thì khóa lấy từ phần do client tự viết (giả mạo được).
Thí nghiệm gợi ý, chỉ đọc: đặt `LIQSENTRY_TRUSTED_PROXY_HOPS=1`, từ hai mạng khác nhau (mạng nhà, hotspot điện thoại) gọi `/v1/health` liên tục >10 lần từ máy A rồi gọi từ máy B: B không bị 429 thì khóa đang theo từng client. Tài liệu repo (`services/indexer/README.md`, mục "Hosting behind a reverse proxy") nói rõ điều kiện an toàn khi N > 0. **Quyết định giữ 0 hay đổi do Owner; ghi kết quả vào báo cáo.** *(P7-F5G G2, 16/12/2026: Owner giữ `0` cho bản demo testnet, ACCEPTED AS BUILT; lý do ở `LIQSENTRY_MASTER_SPEC.md` §11.1, dòng B07-D01..04. Hệ quả: sau proxy của Render mọi người dùng chung một bucket rate-limit. Bản mainnet cần rate limit ở biên rồi mới đo số hop, `THREAT-MODEL.md` §9.)*

## 10. Giới hạn, chi phí, và dừng/xóa

**Chi phí.** Mục tiêu 0 đồng nếu giữ trong hạn mức miễn phí; hạn mức do nhà cung cấp quy định và có thể đổi, kiểm lại trang gói của từng bên. Việc nhà cung cấp có đòi thẻ khi đăng ký hay không **chưa được kiểm**.

| Dịch vụ | Giới hạn (theo tài liệu đã đọc ở G0) | Hệ quả với LiqSentry |
|---|---|---|
| Render free web service | ngủ sau 15 phút; ~1 phút để thức; 750 giờ chạy/tháng; 0,1 CPU, 512 MB RAM; không có background worker | API + worker chung một dịch vụ; worker chỉ chạy khi dịch vụ thức; RAM là điểm hẹp (xem dưới) |
| Neon Free | 100 CU-giờ/tháng/project; tự ngủ sau 5 phút; TLS bắt buộc | quota cạn nếu worker làm DB thức 24/7; hết quota thì API 503 `NOT_READY` |
| Cloudflare Pages | 500 build/tháng; `_headers` tối đa 100 luật | đủ cho một `_headers` 1 luật |

- **RAM.** Đo cục bộ (Anvil + Postgres): worker ~135 MB, tổng đỉnh khi bắt kịp ~324 MB, nhàn rỗi ~311–326 MB, trên trần 512 MB của Render. Cả hai tiến trình chạy với `--max-old-space-size=96 --max-semi-space-size=2`. **Đây là số cục bộ, không phải số trên Render**; nếu Render báo hết bộ nhớ (OOM) thì dịch vụ khởi động lại, hãy báo lại.
- **Không đặt bộ ping/giám sát giữ thức chạy mãi.** Nó sẽ giữ Render thức (tốn 750 giờ) và giữ Neon thức (cạn 100 CU-giờ). Ngoại lệ có hạn: vòng curl tự dừng khi `READY` ở mục 9.
- **RPC công khai** có thể giới hạn tốc độ hoặc dải `eth_getLogs`: worker đã có thử lại khi 429, và từ P7-E1 chuyển sang RPC kế tiếp nếu vẫn bị giới hạn; nếu bị từ chối vì dải quá rộng, đặt `LIQSENTRY_MAX_LOG_RANGE` (đang dùng 1000). RPC của worker còn phải hỗ trợ `eth_getBlockReceipts` (mục 5A). Không có cam kết dịch vụ (SLA).
- **Quay lại phiên bản trước (cơ bản; chưa diễn tập).** Auto-Deploy của Render đang Off nên bản đang chạy chỉ đổi khi bạn bấm deploy.
  Render: dashboard của dịch vụ → Deploy (hoặc Manual Deploy) → chọn deploy/commit trước đó rồi deploy lại (nếu dashboard chỉ cho "Deploy a specific commit", dán commit cũ). Cloudflare Pages: project → Deployments → chọn bản trước → rollback/promote bản đó thành production.
  Tên nút có thể khác theo giao diện hiện tại của nhà cung cấp và **chưa được thử ở đây**: đọc trang rollback của nhà cung cấp trước khi dùng. Database chỉ đi tới (migration cũ bất biến): không có "rollback database"; về dựng lại chỉ mục xem mục ngay dưới.
  Deploy lúc worker đang bắt kịp: xem mục 12 (init đường nhanh, `LOCK_HELD` thoáng qua).
- **Dựng lại chỉ mục (`RESYNC_REQUIRED`).** `/v1/sync` báo `RESYNC_REQUIRED` hoặc `BLOCKED_CONFIG`: API từ chối phục vụ, cần người vận hành. **Khoảng trống của P7-5:** `src/bin/retire-namespace.ts` đọc manifest qua `LIQSENTRY_MANIFEST`,
  còn ở chế độ hosted manifest chỉ được dựng trong thư mục tạm lúc khởi động, nên **chưa có lệnh sẵn để retire namespace Sepolia trên hosting**. Không tự chế lệnh: tạm dừng (suspend) dịch vụ Render và báo lại để làm một việc riêng
  (thêm lệnh vận hành hosted, có test, cần Owner giao). Ghi vào quyết định mở ở báo cáo P7-5.
- **Dừng.** **[OWNER BẤM]** Render: tạm dừng (suspend) dịch vụ để dừng cả API lẫn worker. Dữ liệu trong Neon vẫn còn.
- **Xóa.** Thứ tự an toàn: (1) Render: xóa dịch vụ (dừng worker trước khi đụng database); (2) Pages: xóa project (URL ngừng phục vụ); (3) Neon: chỉ xóa project khi chắc chắn, **xóa là mất dữ liệu không khôi phục được**. Trước khi xóa Neon, đặt lại hoặc thu hồi mật khẩu hai role (`ALTER ROLE ... NOLOGIN`) nếu database còn tồn tại.

## 11. Đã chứng minh trên host thật và điều còn chưa chứng minh

**Đã chứng minh trên host thật (06–07/12/2026, nguồn nhật ký của Owner và log ở `docs/evidence/p7/`):**
- Dịch vụ Render free tạo bằng tay (Cách B) chạy được: Root Directory `services/indexer`, build `npm ci --omit=dev`, start `node src/bin/hosted.ts`, health check `/v1/health`; Blueprint có `maxShutdownDelaySeconds` bị Render free từ chối (đã gỡ khỏi `render.yaml`).
- TLS `verify` từ Render tới Neon với hai role LOGIN, endpoint direct: dịch vụ chạy và worker ghi được.
- Worker bắt kịp với RPC Tenderly; tốc độ đo: ~3,8 block/s (10 block/pass), ~8 block/s (100 block/pass); mỗi số là một lần đo, không phải benchmark.
- Proxy của Render đứng trước dịch vụ và chuyển tiếp `$PORT`; dịch vụ ngủ/thức; thời gian thức dậy đo 2 lần: 39,7 s và 28,6 s.
- Smoke đầy đủ có web, 07/12/2026: **29 PASS, 0 FAIL, 0 WARN** (`smoke-hosted-full-2.log`): CORS đúng một origin, CSP/`_headers` do Cloudflare Pages phát thật, SPA fallback `/activity`, web chứa đúng origin API.
- Deploy chồng lấn khi worker đang bắt kịp: trước P7-6a thất bại (`chain lock`); sau P7-6a (PR #15, commit `e8d3813`) deploy thật mất 59,6 giây, `init` trả ready không cần khóa khi namespace đã đầy đủ và khớp (mục 12).

**Còn chưa chứng minh (đừng coi là đã kiểm):**
1. Blueprint `render.yaml` chưa từng được chạy trên Render.
2. `LIQSENTRY_TRUSTED_PROXY_HOPS`: số hop của proxy Render chưa được đo; vẫn là `0` (mục 9; Owner giữ `0` cho bản demo, P7-F5G G2, 16/12/2026).
3. Mức tiêu thụ CU-giờ Neon thật theo tháng; bộ nhớ/CPU thật dưới 0,1 CPU / 512 MB trong thời gian dài (số ở mục 10 là số cục bộ); chưa có đo chủ động trên Render (nhật ký của Owner không ghi OOM nhưng đó không phải phép đo).
4. Thời gian bắt kịp sau một kỳ ngủ dài mới có **một** lần đo (24/12/2026: ~18 300 block trong ~43 phút, mục 10); khởi động nguội mới có 2 mẫu.
5. RPC của worker: chỉ Tenderly gateway đã chạy thật từ Render. RPC dự phòng có từ P7-E1, và đã cứu một lần đọc bù thật ngày 24/12/2026 khi Tenderly còn giới hạn, nhưng chưa có log cho biết `sepolia.drpc.org` hay publicnode đã phục vụ bao nhiêu (publicnode từng thiếu receipts từ Render, mục 5A); chính sách của nhà cung cấp có thể đổi. Từ P7-6c-15 (LIM-16), khi worker đang DEGRADED `/v1/sync` trả `lagBlocks: null` kèm `lagUnknownReason` thay vì lag 0 như trước (phân tích gốc ở `P76A-REPORT.md` §7(ii)).
6. Hành vi `NODE_VERSION` của Pages khi tên trùng, rollback trên dashboard (mục 10) chưa diễn tập, `retire-namespace` cho hosted chưa có (mục 10).
7. Mọi thứ trên chỉ là self-review; review độc lập đã làm cho P7-6a là **cùng họ mô hình** (điều kiện (a) về review độc lập vẫn mở). Bằng chứng "swap bị chặn" của web là một `eth_call` tại một block, không phải giao dịch đã xác nhận.
8. Link preview (mục 7B): thẻ và ảnh mới kiểm bằng test và build cục bộ; chưa dán link thật vào Zalo/Facebook/LinkedIn/X để xem thẻ hiển thị, chưa kiểm `og.png` được Pages phát với `Content-Type: image/png`.

Quyết định mở dành cho Owner: hash block đặt bằng biến môi trường (như hiện tại) hay đưa vào repo (bị cấm bởi kiểm vệ sinh); RPC công khai không khóa cho web (origin của nó đi vào CSP); giá trị `LIQSENTRY_TRUSTED_PROXY_HOPS`; có chấp nhận độ trễ khởi động nguội và nguy cơ cạn quota Neon hay không.

## 12. Deploy lúc worker đang chạy: đọc log

- **Đường nhanh của `init` (từ P7-6a, PR #15).** Trước khi start API+worker, launcher chạy `init`. Nếu namespace của chuỗi đã có, đầy đủ (contracts, pools, sync_state) và khớp hoàn toàn manifest, `init` trả ready **không cần khóa chuỗi**, nên deploy không còn vướng worker cũ đang bắt kịp. Trước đó, deploy lúc worker đang bắt kịp thất bại với `chain lock`.
  Nếu namespace thiếu hay lệch, `init` đi đường cũ (có khóa): lúc đó có thể gặp `lock_held`, launcher chờ tối đa ~5 phút (5→10→20→30 s) và log `init_retry` có `waitedMs`.
- **Dòng log cần tìm:** `namespace_ready` (init xong; `created` cho biết có tạo mới không, `rpcNode` là RPC thứ mấy trả lời, 0 là RPC chính) hoặc `init_skipped` (không RPC nào trả lời, vẫn mở API; P7-E1) → `child_start` cho `worker` và `api` → các dòng `pass`.
- **`status LOCK_HELD` vài pass đầu sau deploy là bình thường.** Trong lúc Render chuyển bản, worker cũ còn giữ khóa chuỗi; worker mới báo `LOCK_HELD`, rồi nhận khóa khi bản cũ dừng. Đo thật: deploy `e8d3813` mất 59,6 giây. Chỉ lo khi `LOCK_HELD` kéo dài mãi (xem bảng mục 13).
- Dòng `pass` lỗi (từ P7-6a) có thêm `method`, `kind`, `httpStatus`/`rpcCode`, `blockNumber`, `detail` (URL bị thay bằng `<url>`, dài tối đa 200 ký tự). Đó là chỗ đọc nguyên nhân thay vì chỉ thấy `errorClass`. Dòng `rpc_switch` (P7-E1) nói worker vừa đổi từ RPC nào sang RPC nào và vì sao (chỉ số thứ tự, không in URL).

## 13. Triệu chứng → nguyên nhân → cách xử lý

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `/v1/sync` `DEGRADED`; dòng `pass` có `errorClass` `rpc_error` / `rpc_rate_limited` / `IntegrityError receipts_missing` (kèm `method eth_getBlockReceipts`, `blockNumber`) | RPC của worker không trả receipts cho block cũ từ IP của Render (publicnode, sự cố 06/12/2026); hoặc RPC giới hạn (Tenderly, sự cố 23/12/2026)/không hỗ trợ method | Từ P7-E1 worker tự chuyển RPC (dòng `rpc_switch`): chờ vài phút. Nếu mọi RPC đều hỏng: đổi `LIQSENTRY_RPC_URL` sang RPC hỗ trợ `eth_getBlockReceipts` (mục 5A, Tenderly gateway đã kiểm chứng), lưu biến → Render khởi động lại dịch vụ. Không sửa mã để "bỏ qua" kiểm toàn vẹn |
| `STALE` ngay sau khi mở web/smoke, nhịp tim cũ (hàng trăm giây) | Dịch vụ vừa thức; worker chỉ chạy khi thức và đang đọc bù | Bình thường. Chạy vòng curl ở mục 9 tới `READY` (~40 phút ước tính cho ~2,6 ngày ngủ; chưa đo). Nếu vẫn `STALE`/`DEGRADED` sau cả giờ: xem dòng `pass` cuối trong log |
| Smoke `WARN indexer sync ... not READY yet` | Như trên | Chạy lại sau vài phút; `--require-synced` biến nó thành FAIL |
| `status LOCK_HELD` vài pass sau deploy | Worker cũ còn giữ khóa chuỗi trong lúc Render chuyển bản | Bình thường (mục 12). Nếu kéo dài > vài phút: kiểm tra dịch vụ cũ đã dừng chưa (hai dịch vụ cùng DB?) |
| Deploy lỗi `chain lock` / `init_failed ... lock_held` | (a) Bản trước P7-6a: init không có đường nhanh và không chờ khóa; (b) bản mới: namespace thiếu/lệch nên đi đường có khóa mà worker cũ giữ quá lâu (quá ~5 phút chờ) | (a) Deploy bản từ `e8d3813` trở đi. (b) Deploy lại khi worker cũ không còn bắt kịp, hoặc đọc dòng `init_retry` (`waitedMs`) để biết đã chờ bao lâu |
| `/v1/sync` `DEGRADED` (hoặc `STALE`, `WAITING_FOR_NODE`…) với `lagBlocks: null` và `lagUnknownReason` (ví dụ `worker_degraded`); web hiện "Độ trễ: chưa xác định"; smoke in `lag unknown (<lý do>)` | Đúng thiết kế từ P7-6c-15 (LIM-16): `observed_head` có thể đông cứng lúc lỗi nên API chỉ tính lag khi worker `SYNCING`, còn tươi và checkpoint canonical; trạng thái khác không còn ra lag 0 | Không phải lỗi riêng: xử lý theo `status` và `lagUnknownReason` (dòng tương ứng trong bảng này), đọc dòng `pass` trong log. Nếu bản deploy trước P7-6c-15 báo lag 0 khi `DEGRADED`: số đó không đáng tin |
| `fatal` thoát mã 2, hash block không khớp chain | Sai `LIQSENTRY_DEPLOYMENT_BLOCK_HASH` hoặc RPC trỏ chain khác | Lấy lại hash ở mục 4 từ đúng RPC Sepolia; indexer không ghi gì vào database khi mismatch |
| `/v1/sync` `RESYNC_REQUIRED` hoặc `BLOCKED_CONFIG` | Cần người vận hành | Mục 10 (dựng lại chỉ mục; chưa có lệnh hosted) |
