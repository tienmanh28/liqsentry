/**
 * Glossary (Master Spec §3.M). Technical terms stay in English (`name`); `vi` explains them in
 * Vietnamese in at most two sentences; `en` is the English explanation shown when the UI is in EN.
 * Wording rule: no "an toàn" / "chống MEV" / "đã audit" claims; never promise success.
 */
export type GlossaryEntry = { readonly name: string; readonly vi: string; readonly en: string };

export const GLOSSARY = {
  slippage: {
    name: 'Slippage',
    vi: 'Mức chênh lệch giá tối đa bạn chấp nhận so với báo giá. Vượt mức, giao dịch bị từ chối.',
    en: 'The largest price move from the quote you accept. Beyond it, the transaction is rejected.',
  },
  'exact-in': {
    name: 'Exact input',
    vi: 'Cố định số token BÁN; số nhận là ước tính, tối thiểu minOut.',
    en: 'You fix the amount you SELL; the amount received is an estimate, at least minOut.',
  },
  'exact-out': {
    name: 'Exact output',
    vi: 'Cố định số token NHẬN; số phải trả là ước tính, tối đa maxIn.',
    en: 'You fix the amount you RECEIVE; the amount paid is an estimate, at most maxIn.',
  },
  'min-max': {
    name: 'minOut / maxIn',
    vi: 'Giới hạn trong giao dịch: revert nếu nhận dưới minOut hoặc trả quá maxIn.',
    en: 'Limits in the transaction: it reverts if you would receive less than minOut or pay more than maxIn.',
  },
  deadline: {
    name: 'Deadline',
    vi: 'Hạn chót của giao dịch. Vào block sau hạn này thì hợp đồng từ chối.',
    en: "The transaction's expiry time. If mined later, the contract rejects it.",
  },
  permit2: {
    name: 'Permit2',
    vi: 'Hợp đồng Uniswap quản lý quyền dùng token, có hạn mức và thời hạn.',
    en: "Uniswap's contract for token permissions: allowances with a set amount and expiry.",
  },
  allowance: {
    name: 'Allowance / approval',
    vi: 'Hạn mức token bạn cho spender dùng. Ứng dụng chỉ xin đúng số cần.',
    en: 'The amount you let a spender use. This app asks only for the exact amount needed.',
  },
  pool: {
    name: 'Pool',
    vi: 'Kho chứa hai token để đổi qua lại; giá đổi sau mỗi giao dịch.',
    en: 'A reserve of two tokens to swap between; its price moves with every trade.',
  },
  'tick-range': {
    name: 'Tick / range',
    vi: 'Tick là mốc giá; range là khoảng giữa hai tick, ngoài range không nhận phí.',
    en: 'A tick is a price step; a range spans two ticks. Outside the range, no fees are earned.',
  },
  liquidity: {
    name: 'Liquidity',
    vi: 'Token gửi vào pool để swap. LP nhận phí, chịu rủi ro giá.',
    en: 'Tokens deposited in a pool for swaps. LPs earn fees and bear price risk.',
  },
  'lp-nft': {
    name: 'LP NFT',
    vi: 'NFT đại diện một vị thế thanh khoản. Ai giữ NFT thì quản lý vị thế.',
    en: 'An NFT that represents one liquidity position. Whoever holds it controls the position.',
  },
  'fee-tier': {
    name: 'Fee tier',
    vi: 'Phí swap trả cho LP. Pool có TradeGuard có thể đổi phí theo độ lệch.',
    en: 'The fee swappers pay to LPs. A TradeGuard pool can change it with the price deviation.',
  },
  oracle: {
    name: 'Oracle',
    vi: 'Nguồn giá ngoài pool (local: mock; Sepolia: Chainlink ETH/USD). Guard tạm coi MockUSDC ≈ 1 USD; MockUSDC là token giả, không có giá trị thật và không neo giá.',
    en: 'A price source outside the pool (local: mock; Sepolia: Chainlink ETH/USD). The guard, as an assumption, treats MockUSDC as roughly 1 USD; MockUSDC is a mock token with no real value and no peg.',
  },
  tradeguard: {
    name: 'TradeGuard',
    vi: 'Hook đối chiếu oracle TRƯỚC swap: chặn hoặc đổi phí. Không bảo đảm có lợi.',
    en: 'A hook that checks the price against the oracle BEFORE a swap: it may block it or change the fee. No guarantee of a good trade.',
  },
  deviation: {
    name: 'Deviation (bps)',
    vi: 'Độ lệch giá pool với oracle (bps; 1 bps = 0,01%). Lệch lớn phí cao; quá ngưỡng bị chặn.',
    en: 'The gap between pool and oracle price (bps; 1 bps = 0.01%). Bigger gap, higher fee; past the limit, blocked.',
  },
  'max-deviation': {
    name: 'M (ngưỡng / limit)',
    vi: 'M = mức lệch tối đa cho phép giữa giá pool và giá oracle; 200 bps = 2%.',
    en: 'M = the largest deviation allowed between the pool price and the oracle price; 200 bps = 2%.',
  },
  gas: {
    name: 'Gas',
    vi: 'Phí mạng, trả bằng ETH; ở Anvil/Sepolia là ETH thử, không có giá trị thật.',
    en: 'The network fee, paid in ETH; on Anvil/Sepolia it is test ETH with no real value.',
  },
  simulation: {
    name: 'Simulation',
    vi: 'Chạy thử, không gửi, để bắt lỗi. Mô phỏng đạt không bảo đảm thành công.',
    en: 'A dry run, nothing sent, to catch errors. A passing simulation is not a guarantee of success.',
  },
  anvil: {
    name: 'Anvil / chain 31337',
    vi: 'Chain thử nghiệm (31337) chạy trên máy bạn; token không có giá trị thật.',
    en: 'A test chain (31337) running on your machine; its tokens have no real value.',
  },
  sepolia: {
    name: 'Sepolia / chain 11155111',
    vi: 'Testnet Ethereum công khai (11155111). Token giả; giao dịch công khai, không hoàn tác được.',
    en: 'A public Ethereum testnet (11155111). Tokens are mock; transactions are public and cannot be undone.',
  },
  quote: {
    name: 'Quote',
    vi: 'Giá V4Quoter ước tính tại một block; có thể đổi trước khi giao dịch vào block.',
    en: 'An estimate from V4Quoter at one block; it can change before the trade is mined.',
  },
  spender: {
    name: 'Spender',
    vi: 'Địa chỉ được dùng token: Universal Router (swap) hoặc PositionManager (LP), qua Permit2.',
    en: 'The address allowed to use your tokens: Universal Router (swap) or PositionManager (LP), via Permit2.',
  },
  calldata: {
    name: 'Calldata',
    vi: 'Dữ liệu mã hóa gửi tới hợp đồng. Chế độ hiển thị không đổi calldata.',
    en: 'The encoded data sent to a contract. The display mode never changes it.',
  },
  receipt: {
    name: 'Receipt',
    vi: 'Kết quả chính thức khi giao dịch vào block. Chỉ status success là thành công.',
    en: 'The official result once a transaction is in a block. Only status success means success.',
  },
  collect: {
    name: 'Collect fees',
    vi: 'Chuyển phí swap đã tích lũy về ví. Thanh khoản đang góp không đổi.',
    en: 'Sends accrued swap fees to your wallet. The deposited liquidity is unchanged.',
  },
  decrease: {
    name: 'Decrease liquidity',
    vi: 'Rút một phần thanh khoản theo %; hợp đồng kiểm mức nhận tối thiểu.',
    en: 'Removes part of the liquidity by percentage; the contract enforces minimum amounts.',
  },
  burn: {
    name: 'Burn',
    vi: 'Đốt LP NFT để đóng hẳn vị thế; thanh khoản còn lại được rút luôn.',
    en: 'Destroys the LP NFT to close the position; any remaining liquidity is removed too.',
  },
  'position-manager': {
    name: 'PositionManager',
    vi: 'Hợp đồng Uniswap v4 nhận mọi thao tác LP và phát hành LP NFT.',
    en: "Uniswap v4's contract that receives every LP action and issues LP NFTs.",
  },
  'risk-signal': {
    name: 'Risk signal',
    vi: 'Dữ kiện đọc từ chain/SDK, kèm nguồn và block; không phải bằng chứng tấn công, không cộng thành điểm.',
    en: 'A fact read from the chain/SDK, with source and block; not proof of an attack, never added into a score.',
  },
  block: {
    name: 'Block',
    vi: 'Nhóm giao dịch được chain ghi cùng lúc. Số block cho biết dữ liệu đọc lúc nào.',
    en: 'A batch of transactions the chain records together. The block number shows when data was read.',
  },
  'tx-hash': {
    name: 'Tx hash',
    vi: 'Mã của giao dịch đã gửi. Có hash chưa phải thành công; xem receipt.',
    en: 'The ID of a sent transaction. A hash is not success; check the receipt.',
  },
  confidence: {
    name: 'Confidence',
    vi: 'Độ chắc dữ liệu: exact đọc thẳng, derived tính ra, partial tùy phạm vi quét.',
    en: 'How certain the data is: exact is read directly, derived is computed, partial depends on scan coverage.',
  },
} as const satisfies Readonly<Record<string, GlossaryEntry>>;

export type GlossaryKey = keyof typeof GLOSSARY;

export const isGlossaryKey = (k: string): k is GlossaryKey => Object.prototype.hasOwnProperty.call(GLOSSARY, k);
