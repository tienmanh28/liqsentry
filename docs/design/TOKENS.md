# Design tokens của web app

> **Đổi giá trị ở đây là đổi toàn bộ giao diện.** Mọi màu, phông, cỡ chữ, khoảng cách, bo góc, viền và bóng đổ của `apps/web` lấy từ một file duy nhất: [`apps/web/src/styles/tokens.css`](../../apps/web/src/styles/tokens.css). Sửa một dòng trong file đó thì mọi chỗ dùng token ấy đổi theo.

File này chỉ là bảng tra cho người thiết kế. Nó không phải đặc tả; nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`. Giá trị thật luôn là giá trị trong `tokens.css`. Nếu bảng dưới lệch với file, tin file.

## Cách hoạt động
- `tokens.css` khai báo các biến CSS (custom property) trong `:root { --... }`. `src/main.tsx` nạp nó trước `styles.css` và `styles-indexer.css`.
- `styles.css` và `styles-indexer.css` chỉ dùng `var(--token)`, không viết thẳng mã màu hay cỡ chữ (trừ các giá trị bố cục liệt kê ở cuối file này).
- Tên token nói nó **dùng để làm gì** (`--color-text-muted`, `--color-danger`), không nói nó trông thế nào (không có `--gray-3` hay `--blue`).
- P7-D5 đổi bảng màu sang xanh ngọc (`#1ff97f` trên nền `#001512`), đo từ ảnh mẫu Owner chọn. Thêm bốn token màu (`--color-glow`, `--color-nav-active`, `--color-border-control`, `--color-sidebar-border`) và `--glow-page`, bỏ `--shadow-nav-active`. Quầng sáng đầu trang là một gradient CSS tĩnh: không ảnh, không `filter`, không chuyển động.
- P7-D4 đổi bảng màu sang xanh NVIDIA (`#76b900`, đã thay ở P7-D5): chỉ đổi giá trị 22 token màu (`--color-shadow` giữ nguyên), không đổi token khác, bố cục hay HTML.
- P7-6c-5 gom giá trị mà không đổi giá trị nào. P7-D1 (gồm phụ lục D1A, D1B) dọn bảng token và CÓ đổi pixel: hai mức alpha viền, một mức alpha nền, sáu cỡ chữ `rem` theo bậc gần nhất, khoảng cách `px` theo nhịp 4 px, gộp token trùng giá trị. Bố cục không đổi; kiểm bằng Playwright (không cuộn ngang, chiều cao trang Thanh khoản) và bằng chiều cao 5 trang ở 360 px không vượt main, chứ không bằng ảnh giống từng byte.
- **Tổng: 88 token** (màu 27, chữ 17, khoảng cách 29, kích thước 4, bo góc 5, viền/bóng/độ mờ 6). Đếm: `grep -cE "^\s*--[a-z0-9-]+:" apps/web/src/styles/tokens.css`.
- Ảnh xem trước link `public/og.png` KHÔNG đọc token. Bảng màu của nó nằm riêng trong `apps/web/scripts/og-image.ts`. Đổi token không đổi ảnh đó. Từ P7-D5, `og-image.ts` dùng bảng màu mới (bg `#001512`, panel `#012f22`, line `#064a36`, text `#ffffff`, muted `#a0c3ba`, accent `#1ff97f`, warn `#e5a33c`) và `public/og.png` được sinh lại; `apps/web/test/og-image.test.ts:59` khóa bốn mã `#001512`, `#012f22`, `#1ff97f`, `#e5a33c`. `public/favicon.svg` cũng dùng `#012f22`, `#1ff97f`, `#a0c3ba`. Khi đổi token màu, nhớ đổi tay cả ba chỗ này (og-image.ts, dòng 59 của test, favicon.svg) rồi chạy lại `node scripts/og-image.ts`.

## Màu (27)
### Nền và chữ
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-bg` | `#001512` | Nền trang và sidebar; nền ô nhập và các khối bên trong (token box, quote, segmented control) |
| `--color-glow` | `#02611a` | Tâm quầng sáng tĩnh ở đầu trang (`--glow-page`, P7-D5) |
| `--color-surface` | `#012f22` | Card |
| `--color-surface-raised` | `#06392a` | Nút, mục nav khi rê chuột, segment đang chọn, thẻ vị thế, dòng tóm tắt swap, tooltip |
| `--color-nav-active` | `#015c33` | Mục nav đang chọn (P7-D5); ở màn hình ≤ 860 px kèm viền `--color-accent` (P7-D6) |
| `--color-border` | `#064a36` | Viền và đường kẻ mặc định; trục của thanh khoảng giá |
| `--color-border-control` | `#0b6847` | Viền nút phụ (`.btn`, `.btn-ghost`): sáng hơn viền card để nút không chìm (P7-D5); viền ô menu ở màn hình ≤ 860 px (P7-D6) |
| `--color-sidebar-border` | `#092e26` | Đường ngăn giữa sidebar và trang (P7-D5) |
| `--color-text` | `#ffffff` | Chữ chính; vạch "giá hiện tại" trên thanh khoảng giá |
| `--color-text-muted` | `#a0c3ba` | Chữ phụ, nhãn, tiêu đề cột bảng |
| `--color-accent` | `#1ff97f` | Dấu ◆ của brand, nút chính, vòng focus, viền dải khoảng giá, chữ và gạch chân thuật ngữ glossary (`[data-testid^="term-"]`, P7-D4; trừ term nằm trong `.disclaimer`, `.banner-warn`, `.banner-bad`: ở đó term lấy màu của khối, P7-D4A) |
| `--color-on-accent` | `#000302` | Chữ trên nền accent (nút chính) |

### Trạng thái
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-success` | `#1ff97f` | Chữ badge OK, chấm "đã xác minh". Cùng mã với `--color-accent` (xem ghi chú dưới bảng) |
| `--color-warning` | `#e5a33c` | Chữ badge cảnh báo, chữ dòng disclaimer |
| `--color-danger` | `#ff8577` | Chữ lỗi, badge lỗi, viền ô nhập sai, giao dịch thất bại, cảnh báo đốt NFT trên thẻ vị thế |
| `--color-info` | `#8fb3d9` | Chữ badge thông tin |

**Một sắc xanh (P7-D4, giữ ở P7-D5, cố ý):** màu thành công `--color-success` dùng CHUNG mã xanh `#1ff97f` với màu nhấn `--color-accent`, để màn hình chỉ có một sắc xanh chứ không phải hai. Nền và viền mờ của trạng thái OK (`--color-success-bg`, `--color-success-border`) và dải khoảng giá (`--color-range-band`) cũng lấy cùng bộ RGB `31, 249, 127`. Đừng "sửa" chỗ này thành hai mã xanh khác nhau.

**Đỏ sáng hơn (P7-D5):** `--color-danger` đổi từ `#ef6a5e` sang `#ff8577`. Trên `--color-surface-raised` mới (`#06392a`) đỏ cũ chỉ đạt 4.24:1, dưới chuẩn AA 4.5:1, mà chữ đỏ trên nền đó là cảnh báo đốt NFT không hoàn tác được (thẻ vị thế `.pos`, `p.err`). Đỏ mới đạt 5.46:1 trên `#06392a`, 6.20:1 trên thẻ `#012f22`, 7.95:1 trên nền trang `#001512`. Bốn token nền/viền đỏ đổi RGB theo (`255, 133, 119`, giữ alpha). Ảnh mẫu không có màu cảnh báo hay lỗi: vàng `#e5a33c` và xanh dương `#8fb3d9` giữ nguyên.

### Nền mờ và viền mờ theo trạng thái
Quy tắc (P7-D1): nền mờ alpha `0.1` cho cả bốn trạng thái; viền alpha `0.4` cho mọi viền thường (banner, badge, khối giao dịch, disclaimer); alpha `0.55` chỉ cho viền nút nguy hiểm. Khi đổi bảng màu, chỉ cần đổi bộ ba số RGB, giữ alpha.
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-success-bg` | `rgba(31, 249, 127, 0.1)` | Nền banner OK (/activity), nền badge OK |
| `--color-success-border` | `rgba(31, 249, 127, 0.4)` | Viền banner OK, badge OK, khối giao dịch thành công |
| `--color-warning-bg` | `rgba(229, 163, 60, 0.1)` | Nền banner cảnh báo, nền badge cảnh báo |
| `--color-warning-border` | `rgba(229, 163, 60, 0.4)` | Viền banner cảnh báo, badge cảnh báo, khối giao dịch cảnh báo, disclaimer |
| `--color-danger-bg` | `rgba(255, 133, 119, 0.1)` | Nền banner lỗi, nền badge lỗi |
| `--color-danger-border` | `rgba(255, 133, 119, 0.4)` | Viền banner lỗi, badge lỗi, khối giao dịch lỗi |
| `--color-danger-border-button` | `rgba(255, 133, 119, 0.55)` | Chỉ viền nút nguy hiểm (`.btn-danger`) |
| `--color-info-bg` | `rgba(143, 179, 217, 0.1)` | Nền banner thông tin (/activity), nền badge thông tin |
| `--color-info-border` | `rgba(143, 179, 217, 0.4)` | Viền banner thông tin, badge thông tin |
| `--color-range-band` | `rgba(31, 249, 127, 0.18)` | Nền dải khoảng giá của vị thế |
| `--color-shadow` | `rgba(0, 0, 0, 0.45)` | Màu bóng đổ của tooltip |

## Chữ (17)
### Họ phông (font family)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-sans` | `Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif` | Toàn bộ chữ, kể cả nhãn bảng xếp chồng |
| `--font-mono` | `ui-monospace, 'JetBrains Mono', Menlo, monospace` | Địa chỉ, hash, số thô (`.mono`) |

### Cỡ chữ (font size)
Sáu bậc, chỉ dùng `rem` (1rem = 16 px mặc định của trình duyệt). Không thêm bậc mới; chọn bậc gần nhất.
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-size-xs` | `0.75rem` (12 px) | Badge, dòng phụ brand, nhãn bảng xếp chồng dưới 480 px, disclaimer, nhãn thanh khoảng giá |
| `--font-size-sm` | `0.8125rem` (13 px) | Chữ nhỏ (`.fine`), dòng network, bảng nhãn-giá trị (`.kv`), tooltip, bảng, gợi ý (`.hint`), chữ nhỏ /activity (`.sync-facts`, `.sync-expert`) và /lab (`.scenario h4`), dòng tiêu đề mục gập, nút Copy |
| `--font-size-md` | `0.875rem` (14 px) | Nhãn ô nhập, token box, chi tiết thô, thông báo ví, dòng quote (`.row`), khối giao dịch, các bước, banner, chữ lỗi |
| `--font-size-base` | `0.9375rem` (15 px) | Chữ thân trang, dòng tóm tắt swap |
| `--font-size-lg` | `1.0625rem` (17 px) | Tiêu đề card (h2), tiêu đề kịch bản /lab, ký hiệu token trong token box |
| `--font-size-xl` | `1.1875rem` (19 px) | Chữ "LiqSentry" ở sidebar |
| `--font-size-mono` | `max(12px, 0.85em)` | `.mono`: 0,85 lần chữ xung quanh, không dưới 12 px (giữ `px` có chủ đích: sàn dễ đọc, test kiểm ≥ 12 px) |

#### Ánh xạ từ 16 token cỡ chữ cũ (main `161d66b`) sang 6 bậc
Mọi token lấy bậc **gần nhất** (P7-D1A). Ca hòa duy nhất là 16 px (cách đều 15 và 17): chọn lg 17 để tiêu đề vẫn lớn hơn chữ thân.
| Token cũ | Giá trị cũ | Bậc mới | Chỗ dùng |
|---|---|---|---|
| `--font-size-badge` | `0.72rem` (11.52 px) | xs 12 | `.badge` |
| `--font-size-caption` | `0.75rem` (12 px) | xs 12 | `.brand-sub`; nhãn bảng xếp chồng `.table-stack td[data-label]::before` |
| `--font-size-note` | `0.78rem` (12.48 px) | xs 12 | `.disclaimer`, `.rangebar-labels` |
| `--font-size-button-small` | `0.8rem` (12.8 px) | sm 13 | `.copy-btn` |
| `--font-size-fold` | `13px` | sm 13 | `details.fold > summary` |
| `--font-size-small` | `0.82rem` (13.12 px) | sm 13 | `.fine`, `.net`, `.kv`, `.tip`, `.sync-facts`, `.sync-expert`, `.scenario h4` |
| `--font-size-table` | `0.84rem` (13.44 px) | sm 13 | `.table`, `.hint` |
| `--font-size-field` | `0.85rem` (13.6 px) | md 14 | `.field`, `.token-box`, `.raw`, `.wallet-msg` |
| `--font-size-row` | `0.88rem` (14.08 px) | md 14 | `.row`, `.tx`, `.steps` |
| `--font-size-message` | `0.9rem` (14.4 px) | md 14 | `.err`, `.banner` |
| `--font-size-summary` | `0.92rem` (14.72 px) | base 15 | `.summary` |
| `--font-size-body` | `15px` | base 15 | `body` |
| `--font-size-subheading` | `1rem` (16 px) | lg 17 (hòa) | `.scenario h3` |
| `--font-size-card-title` | `1.02rem` (16.32 px) | lg 17 | `.card-head h2` |
| `--font-size-amount` | `1.05rem` (16.8 px) | lg 17 | `.token-box strong` |
| `--font-size-brand` | `1.15rem` (18.4 px) | xl 19 | `.brand` |
| `--font-size-mono` | `max(12px, 0.85em)` | giữ nguyên | `.mono` |

### Độ đậm, giãn dòng, giãn chữ
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-weight-regular` | `400` | Dòng phụ brand, tooltip |
| `--font-weight-medium` | `500` | Tiêu đề cột bảng |
| `--font-weight-semibold` | `600` | Badge, cờ đồng bộ ở /activity, nút chính, nút đổi ngôn ngữ |
| `--font-weight-bold` | `700` | Brand |
| `--line-height-body` | `1.45` | Chữ thân trang |
| `--line-height-tooltip` | `1.4` | Tooltip |
| `--letter-spacing-brand` | `0.01em` | Brand |
| `--letter-spacing-badge` | `0.02em` | Badge |

## Khoảng cách (29)
Quy tắc (P7-D1): khoảng cách dùng `px`, theo nhịp 4 px (4/8/12/16/20...); 2, 6, 10 px là nửa bậc được giữ. Giá trị lẻ chỉ còn ở chỗ là hình học, ghi rõ bên dưới. Trang /activity và /lab dùng chung thang `--space-*` (không còn thang riêng).
### Thang px cho gap và margin
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--space-2xs` | `2px` | Khoảng sát nhất: giữa nhãn và giá trị xếp dọc, dòng phụ brand |
| `--space-xs` | `4px` | Gap giữa mục nav, mục segmented control, dòng trong khối giao dịch; gap nhỏ ở dòng đồng bộ và bảng chi tiết (/activity, /lab) |
| `--space-sm` | `6px` | Gap trong ô nhập, cờ, nhóm inline; khoảng giữa thuật ngữ và tooltip |
| `--space-md` | `8px` | Gap phổ biến nhất giữa các phần tử cùng hàng; gap dòng đồng bộ, danh sách (/activity, /lab) |
| `--space-lg` | `10px` | Margin giữa các khối trong card |
| `--space-xl` | `12px` | Margin dưới banner/disclaimer, trên nút chính và khối giao dịch; margin khối chi tiết Chuyên sâu và tiêu đề h4 (/activity, /lab) |
| `--space-2xl` | `16px` | Khoảng giữa các card và các vùng của trang; gap ngang giữa các mục đồng bộ (/activity) |
| `--space-message` | `6px` | Trên và dưới chữ nhỏ và chữ lỗi |

### Padding và độ lệch của từng thành phần
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--main-padding` | `16px 24px 40px` | Cột nội dung chính |
| `--main-padding-narrow` | `12px 16px 32px` | Cột nội dung chính dưới 860 px |
| `--sidebar-padding` | `20px 12px` | Sidebar |
| `--sidebar-padding-narrow` | `12px 16px` | Sidebar thành thanh trên cùng dưới 860 px |
| `--sidebar-gap` | `16px` | Khoảng giữa brand và nav trong sidebar |
| `--topbar-margin-bottom` | `12px` | Dưới thanh trạng thái network/ví |
| `--card-padding` | `16px` | Card |
| `--box-padding` | `10px 12px` | Khối bên trong: ô nhập, token box, quote, khối giao dịch, cờ, các bước, chi tiết thô, khối rỗng, banner |
| `--button-padding` | `8px 12px` | Nút (chiều cao do `--touch-target` quyết) |
| `--nav-padding` | `8px 12px` | Mục nav |
| `--badge-padding` | `2px 8px` | Badge |
| `--input-small-padding` | `8px` | Ô nhập nhỏ (`input.small`) |
| `--seg-padding` | `4px` | Khung segmented control |
| `--seg-button-padding` | `8px` | Nút trong segmented control |
| `--seg-compact-padding` | `0 12px` | Nút Dễ hiểu/Chuyên sâu |
| `--table-cell-padding` | `8px 6px` | Ô bảng |
| `--stacked-cell-padding` | `3px 0` | Ô bảng xếp chồng dưới 480 px. **Giữ lẻ (hình học bảng dày)**: padding dọc của ô bảng xếp chồng là hình học của bảng, không phải khoảng cách bố cục; 1 px nhân với số ô (/lab có 292 ô, /activity 80 ô ở 360 px) nên không áp nhịp 4 (P7-D1B, Owner quyết) |
| `--list-indent` | `20px` | Thụt lề mọi danh sách: danh sách rủi ro và danh sách các bước |
| `--terms-margin` | `-4px 0 6px` | Dòng điều khoản ngay dưới tiêu đề |
| `--checkbox-offset` | `3px` | Đẩy checkbox xuống cho thẳng dòng chữ đầu. **Giữ lẻ (hình học)**: canh hộp checkbox với dòng chữ đầu, là độ lệch tinh chỉnh chứ không phải khoảng cách giữa khối |
| `--term-underline-offset` | `3px` | Khoảng cách gạch chân chấm của thuật ngữ. **Giữ lẻ (chữ)**: đo từ đường chân chữ, thuộc kiểu chữ chứ không thuộc nhịp khoảng cách bố cục |

## Kích thước (4)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--touch-target` | `44px` | Chiều cao/rộng tối thiểu của mọi thứ bấm được (NFR-04). Không nên giảm |
| `--fold-summary-min-height` | `32px` | Dòng tiêu đề của mục gập |
| `--sidebar-width` | `232px` | Bề rộng sidebar từ 861 px trở lên |
| `--content-width` | `560px` | Bề rộng tối đa trang một cột và cột swap |

## Bo góc (5)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--radius-card` | `12px` | Card |
| `--radius-box` | `10px` | Ô nhập, nút, khối bên trong, banner, disclaimer, tooltip, thẻ vị thế |
| `--radius-inner` | `8px` | Mục nav, nút segmented control, dòng tóm tắt |
| `--radius-pill` | `999px` | Badge (bo tròn hai đầu) |
| `--radius-range-band` | `4px` | Dải khoảng giá |

## Viền, focus, bóng đổ, độ mờ (6)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--border-width` | `1px` | Mọi viền và đường kẻ |
| `--focus-ring-width` | `2px` | Vòng focus bàn phím |
| `--focus-ring-offset` | `2px` | Khoảng giữa vòng focus và phần tử |
| `--glow-page` | `radial-gradient(ellipse min(480px, 60vw) 240px at 50% 0, var(--color-glow), transparent) top / 100% 260px no-repeat` | Quầng sáng tĩnh ở đầu trang; chỉ vẽ trong dải cao 260px (P7-D5) |
| `--shadow-tooltip` | `0 8px 24px var(--color-shadow)` | Bóng đổ tooltip |
| `--opacity-disabled` | `0.45` | Nút bị tắt |

## Chuyển động (0)
Web app hiện không có `transition` hay `animation`, nên chưa có token chuyển động. Khi thêm, đặt token ở cuối `tokens.css` (ví dụ `--duration-fast`).

## Token đã gộp hoặc xóa (P7-D1, 106 → 84)
- Màu (−4): `--color-success-border-strong`, `--color-warning-border-soft`, `--color-warning-border-strong`, `--color-danger-border-strong` → gộp vào `--color-*-border` (alpha 0.4).
- Chữ (−12): `--font-sans-label` (→ `--font-sans`); `--font-weight-strong` 650 (→ `--font-weight-semibold` 600); 16 token cỡ chữ cũ → 6 bậc `--font-size-xs..xl` (bảng ánh xạ ở mục Cỡ chữ; `--font-size-mono` giữ).
- Khoảng cách (−6): `--steps-list-indent` (→ `--list-indent` 20px); `--indexer-space-1..4` (→ `--space-xs`/`--space-md`/`--space-xl`/`--space-2xl`, cùng 4/8/12/16 px, P7-D1A); `--banner-padding` (→ `--box-padding`, cùng `10px 12px`, P7-D1A).

## Giá trị lẻ còn giữ (P7-D1) và lý do
1. `--checkbox-offset: 3px`, `--term-underline-offset: 3px`: hình học, không phải khoảng cách giữa khối (xem từng dòng ở trên).
2. `--stacked-cell-padding: 3px 0`: hình học ô bảng dày ở chế độ xếp chồng dưới 480 px. 1 px nhân với số ô (/lab có 292 ô ở 360 px: 4px thay 3px làm trang dài thêm 584 px) nên không áp nhịp 4 (P7-D1B).
3. Hình học thanh khoảng giá (`.rangebar*` trong `styles.css`: 28/13/6/16/2 px): các số đi với nhau; xem mục dưới.
4. `--font-size-mono: max(12px, 0.85em)`: sàn 12 px tính bằng `px` có chủ đích.
5. `--color-range-band` alpha 0.18 và `--color-shadow` alpha 0.45: không phải màu trạng thái, ngoài phạm vi quy tắc 0.1/0.4/0.55.

## Giá trị còn viết thẳng (không phải token) và lý do
- Breakpoint `480px`, `860px`, `1100px`: `@media` không nhận `var()`.
- Bố cục chỉ dùng một lần: `max-width` 640px (thông báo khởi động), 1180px (lưới hai cột), 920px và cột phụ `minmax(260px, 320px)` (swap từ 1100 px), 420px (thông báo ví); tooltip `min(320px, calc(100vw - 32px))`; ô nhập nhỏ rộng 92px; `margin: 15vh auto`; `min-height: 100vh`; tỉ lệ cột `1.35fr`, `55%`; `z-index: 20`.
- Hình học của thanh khoảng giá (`.rangebar*`): cao 28px, trục `top: 13px` cao 2px, dải `top: 6px` cao 16px, vạch rộng 2px. Ba thanh này đi với nhau; đổi một số thì phải tính lại các số kia.
- `style={{}}` trong TSX (vị trí dải và vạch giá, độ lệch tooltip): tính lúc chạy, không phải giá trị thiết kế.
