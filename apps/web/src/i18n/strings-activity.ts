/** /activity strings: history read from the indexer API. One key per message, used by both display modes (Master Spec §3.M). */
const SYNC = [
  ['synced', 'Đã đồng bộ', 'In sync', 'Indexer đã bắt kịp chuỗi trong ngưỡng cho phép.', 'The indexer is within the allowed distance of the chain.'],
  ['catching_up', 'Đang bắt kịp', 'Catching up', 'Indexer đang đọc các khối còn thiếu; dữ liệu có thể chưa đủ mới.', 'The indexer is reading the missing blocks; the data may not be recent yet.'],
  ['waiting_for_node', 'Đang chờ node', 'Waiting for the node', 'Node chưa có khối mới hơn dữ liệu đã lưu. Đây không phải lỗi dữ liệu; indexer sẽ tiếp tục khi node bắt kịp.', 'The node has no block newer than the stored data. This is not a data error; the indexer resumes when the node catches up.'],
  ['node_unstable', 'Node không ổn định', 'Node unstable', 'Node đang chập chờn. Dữ liệu vẫn đọc được nhưng có thể trễ.', 'The node is flapping. Data is still readable but may lag.'],
  ['degraded', 'Dữ liệu có thể đã cũ', 'Data may be outdated', 'Indexer báo trạng thái suy giảm: số liệu hiển thị có thể không còn mới.', 'The indexer reports a degraded state: the data shown may no longer be current.'],
  ['stale', 'Chưa đồng bộ', 'Not in sync', 'Indexer không cập nhật quá ngưỡng cho phép. Không dùng số liệu này như hiện trạng.', 'The indexer has not updated within the allowed time. Do not read this data as the current state.'],
  ['blocked_config', 'Cấu hình indexer bị chặn', 'Indexer configuration blocked', 'Indexer từ chối chạy vì cấu hình không khớp. Cần người vận hành xử lý.', 'The indexer refuses to run because its configuration does not match. An operator must fix it.'],
  ['resync_required', 'Cần đồng bộ lại', 'Resync required', 'Dữ liệu đã lưu không còn khớp chuỗi. Dữ liệu bị ẩn cho đến khi indexer đồng bộ lại.', 'The stored data no longer matches the chain. Data is hidden until the indexer resyncs.'],
  ['not_started', 'Indexer chưa chạy', 'Indexer not started', 'Chưa có dữ liệu nào được đọc từ chuỗi.', 'No data has been read from the chain yet.'],
  ['unknown', 'Chưa rõ trạng thái', 'Status unknown', 'Không có đủ thông tin để nói dữ liệu đã đồng bộ hay chưa.', 'There is not enough information to say whether the data is in sync.'],
] as const;

const FAIL = [
  ['offline', 'Mất kết nối tới API indexer.', 'Lost connection to the indexer API.'],
  ['rate_limited', 'API đang giới hạn tần suất truy vấn.', 'The API is rate limiting requests.'],
  ['restart', 'Dữ liệu đã đổi trong lúc xem; danh sách được tải lại từ đầu.', 'The data changed while you were reading; the list was reloaded from the start.'],
  ['resync_required', 'Indexer cần đồng bộ lại; dữ liệu đang bị ẩn.', 'The indexer needs a resync; data is hidden.'],
  ['not_ready', 'Indexer chưa sẵn sàng trả dữ liệu.', 'The indexer is not ready to return data.'],
  ['bad_response', 'API trả về dữ liệu sai định dạng nên không được hiển thị.', 'The API returned data in the wrong shape, so it is not shown.'],
  ['rejected', 'API từ chối yêu cầu.', 'The API rejected the request.'],
  ['server_error', 'API gặp lỗi nội bộ.', 'The API had an internal error.'],
] as const;

const KINDS = [
  ['swap', 'Swap', 'Swap'], ['modify_liquidity', 'Đổi thanh khoản', 'Liquidity change'], ['modify_position', 'Đổi vị thế', 'Position change'],
  ['transfer', 'Chuyển NFT vị thế', 'Position NFT transfer'], ['initialize', 'Khởi tạo pool', 'Pool initialized'],
] as const;

type Pair = { readonly vi: string; readonly en: string };
const fromRows = <R extends readonly (readonly [string, ...string[]])[]>(rows: R, make: (r: R[number]) => Record<string, Pair>): Record<string, Pair> => Object.assign({}, ...rows.map(make));

const GENERATED = {
  ...fromRows(SYNC, (r) => ({ [`idx.sync.${r[0]}`]: { vi: r[1] as string, en: r[2] as string }, [`idx.sync.${r[0]}.help`]: { vi: r[3] as string, en: r[4] as string } })),
  ...fromRows(FAIL, (r) => ({ [`idx.fail.${r[0]}`]: { vi: r[1] as string, en: r[2] as string } })),
  ...fromRows(KINDS, (r) => ({ [`idx.kind.${r[0]}`]: { vi: r[1] as string, en: r[2] as string } })),
};

export type SyncKindKey = (typeof SYNC)[number][0];
export type FailKindKey = (typeof FAIL)[number][0];
export type EventKindKey = (typeof KINDS)[number][0];
type GeneratedKey = `idx.sync.${SyncKindKey}` | `idx.sync.${SyncKindKey}.help` | `idx.fail.${FailKindKey}` | `idx.kind.${EventKindKey}`;

const TEXT = {
  'nav.activity': { vi: 'Lịch sử', en: 'Activity' },
  'nav.lab': { vi: 'Lab bằng chứng', en: 'Evidence lab' },
  'idx.title': { vi: 'Lịch sử on-chain (từ indexer)', en: 'On-chain history (from the indexer)' },
  'idx.intro': {
    vi: 'Dữ liệu đọc từ API chỉ-đọc của indexer, không phải từ ví của bạn. Số liệu không có thì ghi "không có dữ liệu", không bao giờ thay bằng số 0 hay số ước tính. Trang này không hiển thị USD, TVL hay APY.',
    en: 'Data is read from the indexer read-only API, not from your wallet. A figure that is not available says "unavailable" and is never replaced by 0 or an estimate. This page shows no USD, TVL or APY.',
  },
  'idx.api': { vi: 'API indexer: {url}', en: 'Indexer API: {url}' },
  'idx.configError': { vi: 'Địa chỉ API indexer không hợp lệ ({error}). Sửa VITE_LIQSENTRY_API_URL rồi tải lại trang.', en: 'The indexer API address is invalid ({error}). Fix VITE_LIQSENTRY_API_URL and reload the page.' },
  'idx.chainMismatch': { vi: 'API indexer đang phục vụ chain {got}, còn ví/app dùng chain {want}. Dữ liệu không được hiển thị.', en: 'The indexer API serves chain {got}, but the app uses chain {want}. No data is shown.' },
  'idx.coldstart': {
    vi: 'Bản chạy thử này dùng máy chủ miễn phí: sau khoảng 15 phút không ai truy cập nó tự ngủ và cần chừng 1 phút để thức dậy. Sau đó indexer còn phải đọc bù các khối bị bỏ lỡ, nên vài phút đầu số liệu có thể cũ hoặc ghi "Chưa đồng bộ". Hãy đợi rồi thử lại; không coi số liệu đó là hiện trạng.',
    en: 'This demo runs on a free server: after about 15 minutes without visitors it sleeps and needs about 1 minute to wake up. The indexer then has to read the blocks it missed, so for the first minutes the data can be old or marked "Not in sync". Wait and try again; do not read that data as the current state.',
  },
  'idx.sync.label': { vi: 'Trạng thái đồng bộ của indexer', en: 'Indexer sync status' },
  'idx.sync.lag': { vi: 'Chậm {n} khối', en: '{n} blocks behind' },
  'idx.sync.lagUnknown': { vi: 'Độ trễ: không có dữ liệu', en: 'Lag: unavailable' },
  'idx.sync.age': { vi: 'Cập nhật cách đây {s} giây', en: 'Updated {s} s ago' },
  'idx.sync.ageUnknown': { vi: 'Lần cập nhật: không có dữ liệu', en: 'Last update: unavailable' },
  'idx.sync.asOf': { vi: 'Dữ liệu tính đến khối {n}', en: 'Data as of block {n}' },
  'idx.sync.asOfUnknown': { vi: 'Khối dữ liệu: không có dữ liệu', en: 'Data block: unavailable' },
  'idx.sync.revision': { vi: 'Phiên bản dữ liệu {n}', en: 'Dataset revision {n}' },
  'idx.flag.outdated': { vi: 'Dữ liệu bên dưới có thể đã cũ.', en: 'The data below may be outdated.' },
  'idx.hidden': { vi: 'Dữ liệu đang bị ẩn vì trạng thái đồng bộ ở trên.', en: 'Data is hidden because of the sync status above.' },
  'idx.retry.now': { vi: 'Thử lại', en: 'Retry' },
  'idx.retry.after': { vi: 'Thử lại sau {sec} giây', en: 'Retry in {sec} s' },
  'idx.retry.restart': { vi: 'Tải lại từ đầu', en: 'Reload from the start' },
  'idx.tab.label': { vi: 'Loại lịch sử', en: 'History type' },
  'idx.tab.swaps': { vi: 'Swap', en: 'Swaps' },
  'idx.tab.liquidity': { vi: 'Thanh khoản', en: 'Liquidity' },
  'idx.tab.positions': { vi: 'Vị thế', en: 'Positions' },
  'idx.pool.label': { vi: 'Pool', en: 'Pool' },
  'idx.pool.none': { vi: 'Indexer chưa ghi nhận pool nào.', en: 'The indexer has not recorded any pool yet.' },
  'idx.loading': { vi: 'Đang tải từ indexer…', en: 'Loading from the indexer…' },
  'idx.empty.swaps': { vi: 'Pool này chưa có swap nào trong dữ liệu đã lập chỉ mục.', en: 'This pool has no swaps in the indexed data.' },
  'idx.empty.liquidity': { vi: 'Pool này chưa có thay đổi thanh khoản nào trong dữ liệu đã lập chỉ mục.', en: 'This pool has no liquidity changes in the indexed data.' },
  'idx.empty.positions': { vi: 'Địa chỉ này chưa có vị thế nào trong dữ liệu đã lập chỉ mục.', en: 'This address has no positions in the indexed data.' },
  'idx.more': { vi: 'Tải thêm', en: 'Load more' },
  'idx.end': { vi: 'Đã hết danh sách.', en: 'End of the list.' },
  'idx.count': { vi: 'Đã tải {n} dòng', en: '{n} rows loaded' },
  'idx.col.time': { vi: 'Thời gian (UTC)', en: 'Time (UTC)' },
  'idx.col.kind': { vi: 'Loại', en: 'Type' },
  'idx.col.block': { vi: 'Khối', en: 'Block' },
  'idx.col.logIndex': { vi: 'Log #', en: 'Log #' },
  'idx.col.tx': { vi: 'Giao dịch', en: 'Transaction' },
  'idx.col.txFrom': { vi: 'Người gửi giao dịch', en: 'Tx sender' },
  'idx.col.sender': { vi: 'Event sender', en: 'Event sender' },
  'idx.col.amount0': { vi: 'Số lượng token0', en: 'Amount token0' },
  'idx.col.amount1': { vi: 'Số lượng token1', en: 'Amount token1' },
  'idx.col.tick': { vi: 'Tick', en: 'Tick' },
  'idx.col.liquidity': { vi: 'Thanh khoản', en: 'Liquidity' },
  'idx.col.fee': { vi: 'Phí (pips)', en: 'Fee (pips)' },
  'idx.col.range': { vi: 'Khoảng tick', en: 'Tick range' },
  'idx.col.delta': { vi: 'Thay đổi thanh khoản', en: 'Liquidity change' },
  'idx.col.tokenId': { vi: 'Token ID', en: 'Token ID' },
  'idx.col.owner': { vi: 'Chủ sở hữu', en: 'Owner' },
  'idx.col.status': { vi: 'Trạng thái', en: 'Status' },
  'idx.unavailable': { vi: 'không có dữ liệu', en: 'unavailable' },
  'idx.raw': { vi: 'đơn vị thô', en: 'raw units' },
  'idx.rawNote': { vi: 'Token này không có trong cấu hình app nên số lượng hiển thị ở đơn vị thô, chưa chia theo số thập phân.', en: 'This token is not in the app configuration, so the amount is shown in raw units, not scaled by decimals.' },
  'idx.cutNote': { vi: 'Đã cắt bớt chữ số thập phân, không làm tròn lên.', en: 'Decimals were cut, not rounded up.' },
  'idx.owner.label': { vi: 'Địa chỉ chủ sở hữu vị thế', en: 'Position owner address' },
  'idx.owner.hint': { vi: 'Dán địa chỉ 0x… (20 byte) để xem vị thế của địa chỉ đó.', en: 'Paste a 0x… address (20 bytes) to see its positions.' },
  'idx.owner.invalid': { vi: 'Địa chỉ không hợp lệ: cần 0x và 40 ký tự hex.', en: 'Invalid address: it needs 0x and 40 hex characters.' },
  'idx.owner.use': { vi: 'Dùng tài khoản đang kết nối', en: 'Use the connected account' },
  'idx.pos.burned': { vi: 'Đã đốt', en: 'Burned' },
  'idx.pos.active': { vi: 'Còn hiệu lực theo indexer', en: 'Active per the indexer' },
  'idx.pos.revalidate': { vi: 'Cần kiểm lại trên chuỗi trước khi hành động.', en: 'Re-check on chain before acting.' },
  'idx.expert.hint': { vi: 'Chế độ Chuyên sâu thêm khối/log, tick, thanh khoản, phí và người gửi giao dịch. Dữ liệu và cảnh báo giữ nguyên.', en: 'Expert mode adds block/log, tick, liquidity, fee and tx sender. The data and warnings are the same.' },
} as const;

export const ACTIVITY_STRINGS: Readonly<Record<GeneratedKey, Pair>> & typeof TEXT = { ...(GENERATED as Record<GeneratedKey, Pair>), ...TEXT };
