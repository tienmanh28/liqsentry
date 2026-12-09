# Design tokens của web app

> **Đổi giá trị ở đây là đổi toàn bộ giao diện.** Mọi màu, phông, cỡ chữ, khoảng cách, bo góc, viền và bóng đổ của `apps/web` lấy từ một file duy nhất: [`apps/web/src/styles/tokens.css`](../../apps/web/src/styles/tokens.css). Sửa một dòng trong file đó thì mọi chỗ dùng token ấy đổi theo.

File này chỉ là bảng tra cho người thiết kế. Nó không phải đặc tả; nguồn sự thật vẫn là `LIQSENTRY_MASTER_SPEC.md`. Giá trị thật luôn là giá trị trong `tokens.css`. Nếu bảng dưới lệch với file, tin file.

## Cách hoạt động
- `tokens.css` khai báo các biến CSS (custom property) trong `:root { --... }`. `src/main.tsx` nạp nó trước `styles.css` và `styles-indexer.css`.
- `styles.css` và `styles-indexer.css` chỉ dùng `var(--token)`, không viết thẳng mã màu hay cỡ chữ (trừ các giá trị bố cục liệt kê ở cuối file này).
- Tên token nói nó **dùng để làm gì** (`--color-text-muted`, `--color-danger`), không nói nó trông thế nào (không có `--gray-3` hay `--blue`).
- P7-6c-5 chỉ gom giá trị, không đổi giá trị nào. Giao diện trước và sau giống hệt nhau, đã kiểm bằng computed style và ảnh chụp từng byte. Các giá trị trông "lạ" được giữ nguyên để Owner quyết ở chặng thiết kế (xem mục "Giá trị bất thường").
- Ảnh xem trước link `public/og.png` KHÔNG đọc token. Bảng màu của nó nằm riêng trong `apps/web/scripts/og-image.ts`. Đổi token không đổi ảnh đó.

## Màu (27)
### Nền và chữ
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-bg` | `#0b0e14` | Nền trang; nền ô nhập và các khối bên trong (token box, quote, segmented control) |
| `--color-surface` | `#121722` | Sidebar, card |
| `--color-surface-raised` | `#171d2a` | Nút, mục nav đang chọn, segment đang chọn, thẻ vị thế, dòng tóm tắt swap, tooltip |
| `--color-border` | `#242c3d` | Viền và đường kẻ mặc định; trục của thanh khoảng giá |
| `--color-text` | `#e6e9ef` | Chữ chính; vạch "giá hiện tại" trên thanh khoảng giá |
| `--color-text-muted` | `#8c95a8` | Chữ phụ, nhãn, tiêu đề cột bảng |
| `--color-accent` | `#5eead4` | Dấu ◆ của brand, nút chính, vòng focus, vạch nav đang chọn, viền dải khoảng giá |
| `--color-on-accent` | `#062621` | Chữ trên nền accent (nút chính) |

### Trạng thái
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-success` | `#34d399` | Chữ badge OK, chấm "đã xác minh" |
| `--color-warning` | `#fbbf24` | Chữ badge cảnh báo, chữ dòng disclaimer |
| `--color-danger` | `#f87171` | Chữ lỗi, badge lỗi, viền ô nhập sai, giao dịch thất bại |
| `--color-info` | `#93c5fd` | Chữ badge thông tin |

### Nền mờ và viền mờ theo trạng thái
Độ trong suốt (alpha) khác nhau theo từng chỗ dùng. Đây là giá trị sẵn có, chưa thống nhất.
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-success-bg` | `rgba(52, 211, 153, 0.08)` | Nền banner OK (/activity) |
| `--color-success-border` | `rgba(52, 211, 153, 0.4)` | Viền banner OK, viền badge OK |
| `--color-success-border-strong` | `rgba(52, 211, 153, 0.45)` | Viền khối giao dịch thành công |
| `--color-warning-bg` | `rgba(251, 191, 36, 0.08)` | Nền banner cảnh báo |
| `--color-warning-border-soft` | `rgba(251, 191, 36, 0.35)` | Viền banner cảnh báo, viền disclaimer |
| `--color-warning-border` | `rgba(251, 191, 36, 0.4)` | Viền badge cảnh báo |
| `--color-warning-border-strong` | `rgba(251, 191, 36, 0.45)` | Viền khối giao dịch cảnh báo |
| `--color-danger-bg` | `rgba(248, 113, 113, 0.1)` | Nền banner lỗi |
| `--color-danger-border` | `rgba(248, 113, 113, 0.4)` | Viền banner lỗi |
| `--color-danger-border-strong` | `rgba(248, 113, 113, 0.45)` | Viền badge lỗi, viền khối giao dịch lỗi |
| `--color-danger-border-button` | `rgba(248, 113, 113, 0.5)` | Viền nút nguy hiểm (`.btn-danger`) |
| `--color-info-bg` | `rgba(147, 197, 253, 0.08)` | Nền banner thông tin (/activity) |
| `--color-info-border` | `rgba(147, 197, 253, 0.4)` | Viền banner thông tin, viền badge thông tin |
| `--color-range-band` | `rgba(94, 234, 212, 0.18)` | Nền dải khoảng giá của vị thế |
| `--color-shadow` | `rgba(0, 0, 0, 0.45)` | Màu bóng đổ của tooltip |

## Chữ (29)
### Họ phông (font family)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-sans` | `Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif` | Toàn bộ chữ |
| `--font-sans-label` | `Inter, ui-sans-serif, system-ui, sans-serif` | Nhãn của bảng xếp chồng dưới 480 px (danh sách phông ngắn hơn) |
| `--font-mono` | `ui-monospace, 'JetBrains Mono', Menlo, monospace` | Địa chỉ, hash, số thô (`.mono`) |

### Cỡ chữ (font size)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-size-body` | `15px` | Chữ thân trang. Các cỡ theo `em` tính từ đây |
| `--font-size-mono` | `max(12px, 0.85em)` | `.mono`: 0,85 lần chữ xung quanh, không dưới 12 px |
| `--font-size-badge` | `0.72rem` | Badge |
| `--font-size-caption` | `0.75rem` | Dòng phụ dưới tên brand; nhãn bảng xếp chồng |
| `--font-size-note` | `0.78rem` | Disclaimer; nhãn thanh khoảng giá |
| `--font-size-button-small` | `0.8rem` | Nút Copy |
| `--font-size-small` | `0.82rem` | Chữ nhỏ (`.fine`), dòng network, bảng nhãn-giá trị, tooltip, trang /activity và /lab |
| `--font-size-table` | `0.84rem` | Bảng; gợi ý (`.hint`) |
| `--font-size-field` | `0.85rem` | Nhãn ô nhập, token box, chi tiết thô, thông báo ví |
| `--font-size-row` | `0.88rem` | Dòng quote, khối giao dịch, các bước |
| `--font-size-message` | `0.9rem` | Chữ lỗi, banner |
| `--font-size-summary` | `0.92rem` | Dòng tóm tắt swap |
| `--font-size-fold` | `13px` | Dòng tiêu đề của mục gập (`details.fold`) |
| `--font-size-subheading` | `1rem` | Tiêu đề kịch bản ở /lab |
| `--font-size-card-title` | `1.02rem` | Tiêu đề card (h2) |
| `--font-size-amount` | `1.05rem` | Ký hiệu token trong token box của swap |
| `--font-size-brand` | `1.15rem` | Chữ "LiqSentry" ở sidebar |

### Độ đậm, giãn dòng, giãn chữ
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--font-weight-regular` | `400` | Dòng phụ brand, tooltip |
| `--font-weight-medium` | `500` | Tiêu đề cột bảng |
| `--font-weight-semibold` | `600` | Badge, cờ đồng bộ ở /activity |
| `--font-weight-strong` | `650` | Nút chính, nút đổi ngôn ngữ |
| `--font-weight-bold` | `700` | Brand |
| `--line-height-body` | `1.45` | Chữ thân trang |
| `--line-height-tooltip` | `1.4` | Tooltip |
| `--letter-spacing-brand` | `0.01em` | Brand |
| `--letter-spacing-badge` | `0.02em` | Badge |

## Khoảng cách (35)
### Thang px cho gap và margin
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--space-2xs` | `2px` | Khoảng sát nhất: giữa nhãn và giá trị xếp dọc, dòng phụ brand |
| `--space-xs` | `4px` | Gap giữa mục nav, mục segmented control, dòng trong khối giao dịch |
| `--space-sm` | `6px` | Gap trong ô nhập, cờ, nhóm inline; khoảng giữa thuật ngữ và tooltip |
| `--space-md` | `8px` | Gap phổ biến nhất giữa các phần tử cùng hàng |
| `--space-lg` | `10px` | Margin giữa các khối trong card |
| `--space-xl` | `12px` | Margin dưới banner/disclaimer, trên nút chính và khối giao dịch |
| `--space-2xl` | `16px` | Khoảng giữa các card và các vùng của trang |
| `--space-message` | `0.4rem` | Trên và dưới chữ nhỏ và chữ lỗi |

### Thang rem của trang /activity và /lab
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--indexer-space-1` | `0.25rem` | Gap nhỏ ở dòng đồng bộ, bảng chi tiết |
| `--indexer-space-2` | `0.5rem` | Gap dòng đồng bộ, danh sách |
| `--indexer-space-3` | `0.75rem` | Margin của khối chi tiết Chuyên sâu, tiêu đề h4 |
| `--indexer-space-4` | `1rem` | Gap ngang giữa các mục đồng bộ |

### Padding và độ lệch của từng thành phần
| Token | Giá trị | Dùng cho |
|---|---|---|
| `--main-padding` | `18px 24px 40px` | Cột nội dung chính |
| `--main-padding-narrow` | `14px 16px 32px` | Cột nội dung chính dưới 860 px |
| `--sidebar-padding` | `20px 14px` | Sidebar |
| `--sidebar-padding-narrow` | `12px 16px` | Sidebar thành thanh trên cùng dưới 860 px |
| `--sidebar-gap` | `18px` | Khoảng giữa brand và nav trong sidebar |
| `--topbar-margin-bottom` | `14px` | Dưới thanh trạng thái network/ví |
| `--card-padding` | `18px` | Card |
| `--box-padding` | `10px 12px` | Khối bên trong: ô nhập, token box, quote, khối giao dịch, cờ, các bước, chi tiết thô, khối rỗng |
| `--banner-padding` | `10px 14px` | Banner |
| `--button-padding` | `9px 14px` | Nút |
| `--nav-padding` | `9px 12px` | Mục nav |
| `--badge-padding` | `2px 9px` | Badge |
| `--input-small-padding` | `7px 9px` | Ô nhập nhỏ (`input.small`) |
| `--seg-padding` | `3px` | Khung segmented control |
| `--seg-button-padding` | `7px` | Nút trong segmented control |
| `--seg-compact-padding` | `0 14px` | Nút Dễ hiểu/Chuyên sâu |
| `--table-cell-padding` | `7px 6px` | Ô bảng |
| `--stacked-cell-padding` | `3px 0` | Ô bảng xếp chồng dưới 480 px |
| `--list-indent` | `18px` | Thụt lề danh sách rủi ro |
| `--steps-list-indent` | `1.3rem` | Thụt lề danh sách các bước |
| `--terms-margin` | `-4px 0 6px` | Dòng điều khoản ngay dưới tiêu đề |
| `--checkbox-offset` | `3px` | Đẩy checkbox xuống cho thẳng dòng chữ đầu |
| `--term-underline-offset` | `3px` | Khoảng cách gạch chân chấm của thuật ngữ |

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
| `--shadow-nav-active` | `inset 3px 0 0 var(--color-accent)` | Vạch bên trái mục nav đang chọn |
| `--shadow-tooltip` | `0 8px 24px var(--color-shadow)` | Bóng đổ tooltip |
| `--opacity-disabled` | `0.45` | Nút bị tắt |

## Chuyển động (0)
Web app hiện không có `transition` hay `animation`, nên chưa có token chuyển động. Khi thêm, đặt token ở cuối `tokens.css` (ví dụ `--duration-fast`).

## Giá trị bất thường (giữ nguyên, chờ Owner quyết)
1. Alpha của viền trạng thái không thống nhất: 0.35, 0.4, 0.45, 0.5. Badge dùng 0.4, riêng badge lỗi dùng 0.45. Khối giao dịch dùng 0.45. Nút nguy hiểm dùng 0.5.
2. Nền mờ: 0.08 cho OK, cảnh báo và thông tin, nhưng 0.1 cho lỗi.
3. Mười cỡ chữ nhỏ sát nhau: 0.72, 0.75, 0.78, 0.8, 0.82, 0.84, 0.85, 0.88, 0.9, 0.92 rem. Có thể gom còn 3–4 bậc.
4. Trộn đơn vị: hầu hết cỡ chữ dùng rem, nhưng chữ thân trang 15px và mục gập 13px. Trang /activity và /lab dùng thang khoảng cách rem, phần còn lại dùng px.
5. Độ đậm 650 không phải bậc chuẩn (600/700).
6. Hai danh sách phông sans: `--font-sans-label` thiếu `-apple-system` và `'Segoe UI'`.
7. Khoảng cách lẻ ngoài nhịp 2/4/8: 3, 7, 9, 14, 18 px. Hai kiểu thụt lề danh sách: 18px và 1.3rem.
8. Mục gập dùng `var(--color-text-muted, inherit)` (có giá trị dự phòng); các chỗ khác không có.

## Giá trị còn viết thẳng (không phải token) và lý do
- Breakpoint `480px`, `860px`, `1100px`: `@media` không nhận `var()`.
- Bố cục chỉ dùng một lần: `max-width` 640px (thông báo khởi động), 1180px (lưới hai cột), 920px và cột phụ `minmax(260px, 320px)` (swap từ 1100 px), 420px (thông báo ví); tooltip `min(320px, calc(100vw - 32px))`; ô nhập nhỏ rộng 92px; `margin: 15vh auto`; `min-height: 100vh`; tỉ lệ cột `1.35fr`, `55%`; `z-index: 20`.
- Hình học của thanh khoảng giá (`.rangebar*`): cao 28px, trục `top: 13px` cao 2px, dải `top: 6px` cao 16px, vạch rộng 2px. Ba thanh này đi với nhau; đổi một số thì phải tính lại các số kia.
- `style={{}}` trong TSX (vị trí dải và vạch giá, độ lệch tooltip): tính lúc chạy, không phải giá trị thiết kế.
