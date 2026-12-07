/**
 * Glossary (Master Spec §3.M). Technical terms stay in English (`name`); `vi` explains them in
 * Vietnamese in at most two sentences; `en` is the English explanation shown when the UI is in EN.
 * Wording rule: no "an toàn" / "chống MEV" / "đã audit" claims; never promise success.
 */
export type GlossaryEntry = { readonly name: string; readonly vi: string; readonly en: string };

export const GLOSSARY = {
  slippage: {
    name: 'Slippage',
    vi: 'Mức chênh lệch giá tối đa bạn chấp nhận giữa lúc báo giá và lúc giao dịch được khớp. Nếu giá đi xa hơn mức này, hợp đồng từ chối giao dịch.',
    en: 'The largest price move you accept between the quote and execution. If the price moves further, the contract rejects the transaction.',
  },
  'exact-in': {
    name: 'Exact input',
    vi: 'Bạn cố định số lượng token BÁN ra. Số token nhận về là ước tính, có mức tối thiểu (minOut).',
    en: 'You fix the amount you SELL. The amount you receive is an estimate with a minimum (minOut).',
  },
  'exact-out': {
    name: 'Exact output',
    vi: 'Bạn cố định số lượng token muốn NHẬN. Số token phải trả là ước tính, có mức tối đa (maxIn).',
    en: 'You fix the amount you want to RECEIVE. The amount you pay is an estimate with a maximum (maxIn).',
  },
  'min-max': {
    name: 'minOut / maxIn',
    vi: 'Giới hạn được ghi vào giao dịch: nhận ít nhất minOut hoặc trả nhiều nhất maxIn. Hợp đồng kiểm tra giới hạn này và từ chối (revert) nếu bị vượt.',
    en: 'Limits written into the transaction: receive at least minOut or pay at most maxIn. The contract enforces them and reverts if they are crossed.',
  },
  deadline: {
    name: 'Deadline',
    vi: 'Thời điểm sau đó giao dịch hết hiệu lực. Nếu được khớp trễ hơn, hợp đồng từ chối giao dịch.',
    en: 'The time after which the transaction is no longer valid. If it is mined later, the contract rejects it.',
  },
  permit2: {
    name: 'Permit2',
    vi: 'Hợp đồng chuẩn của Uniswap để quản lý quyền dùng token. Bạn duyệt token cho Permit2, rồi Permit2 cấp cho router một hạn mức có số lượng và thời hạn cụ thể.',
    en: "Uniswap's standard contract for token permissions. You approve the token to Permit2, then Permit2 grants the router an allowance with a set amount and expiry.",
  },
  allowance: {
    name: 'Allowance / approval',
    vi: 'Quyền bạn cho một địa chỉ khác (spender) dùng token của bạn tới một hạn mức. Ứng dụng này chỉ xin đúng số lượng cần, không xin vô hạn.',
    en: 'Permission for another address (the spender) to use your tokens up to a limit. This app asks only for the exact amount needed, never unlimited.',
  },
  pool: {
    name: 'Pool',
    vi: 'Kho thanh khoản chứa hai token để đổi qua lại. Giá trong pool thay đổi sau mỗi giao dịch.',
    en: 'A liquidity reserve holding two tokens that can be swapped. Its price changes with every trade.',
  },
  'tick-range': {
    name: 'Tick / range',
    vi: 'Tick là các mốc giá rời rạc của Uniswap v4; range là khoảng giá giữa hai tick. Thanh khoản của LP chỉ được dùng khi giá nằm trong range.',
    en: "Ticks are Uniswap v4's discrete price steps; a range is the price interval between two ticks. LP liquidity is only used while the price is inside the range.",
  },
  liquidity: {
    name: 'Liquidity',
    vi: 'Lượng token mà nhà cung cấp thanh khoản (LP) gửi vào pool để người khác swap. LP nhận phí giao dịch và chịu rủi ro khi giá biến động.',
    en: 'Tokens that liquidity providers (LPs) deposit into a pool so others can swap. LPs earn trading fees and bear price-movement risk.',
  },
  'lp-nft': {
    name: 'LP NFT',
    vi: 'NFT đại diện cho một vị thế thanh khoản. Ai giữ NFT thì có quyền quản lý vị thế đó.',
    en: 'An NFT that represents one liquidity position. Whoever holds the NFT controls the position.',
  },
  'fee-tier': {
    name: 'Fee tier',
    vi: 'Mức phí người swap trả cho LP, tính theo bps hoặc %. Với pool gắn TradeGuard, phí có thể đổi theo độ lệch giá.',
    en: 'The fee a swapper pays to LPs, in bps or %. On a TradeGuard pool the fee can change with the price deviation.',
  },
  oracle: {
    name: 'Oracle',
    vi: 'Nguồn giá tham chiếu bên ngoài pool. Bản local dùng oracle mô phỏng (mock); bản Sepolia đọc feed ETH/USD của Chainlink trên Sepolia (testnet). Để so với giá pool, guard tạm coi 1 MockUSDC ≈ 1 USD; MockUSDC là token giả, không có giá trị thật và không neo giá.',
    en: 'A reference price source outside the pool. The local build uses a mock oracle; the Sepolia build reads the Chainlink ETH/USD feed on Sepolia (a testnet). To compare with the pool price, the guard treats 1 MockUSDC as roughly 1 USD; MockUSDC is a mock token with no real value and no peg.',
  },
  tradeguard: {
    name: 'TradeGuard',
    vi: 'Hook của LiqSentry so giá pool với oracle TRƯỚC mỗi swap, có thể chặn swap hoặc đổi phí. Nó không kiểm tra giá sau swap và không bảo đảm giao dịch có lợi.',
    en: "LiqSentry's hook compares the pool price with the oracle BEFORE each swap and may block it or change the fee. It does not check the price after the swap and does not guarantee a good trade.",
  },
  deviation: {
    name: 'Deviation (bps)',
    vi: 'Độ lệch giữa giá pool và giá oracle, tính bằng basis point (1 bps = 0,01%). Độ lệch càng lớn thì phí càng cao, và swap làm lệch thêm quá ngưỡng sẽ bị chặn.',
    en: 'The gap between pool price and oracle price in basis points (1 bps = 0.01%). Larger gaps mean higher fees, and swaps that widen it past the limit are blocked.',
  },
  'max-deviation': {
    name: 'M (ngưỡng / limit)',
    vi: 'M = mức lệch tối đa cho phép giữa giá pool và giá oracle; 200 bps = 2%.',
    en: 'M = the largest deviation allowed between the pool price and the oracle price; 200 bps = 2%.',
  },
  gas: {
    name: 'Gas',
    vi: 'Phí mạng trả để xử lý giao dịch, tính bằng ETH. Trên Anvil local hoặc Sepolia, ETH chỉ là tiền thử nghiệm, không có giá trị thật.',
    en: 'The network fee paid to process a transaction, in ETH. On local Anvil or on Sepolia the ETH is test money only, with no real value.',
  },
  simulation: {
    name: 'Simulation',
    vi: 'Chạy thử giao dịch (không gửi) để phát hiện lỗi trước khi ký. Mô phỏng thành công không bảo đảm giao dịch thật sẽ thành công.',
    en: 'A dry run of the transaction (nothing is sent) to catch errors before signing. A passing simulation is not a guarantee of success.',
  },
  anvil: {
    name: 'Anvil / chain 31337',
    vi: 'Anvil là blockchain thử nghiệm chạy trên máy của bạn; 31337 là mã chain của nó. Token và giao dịch ở đây không có giá trị thật.',
    en: 'Anvil is a test blockchain running on your machine; 31337 is its chain id. Tokens and transactions here have no real value.',
  },
  sepolia: {
    name: 'Sepolia / chain 11155111',
    vi: 'Sepolia là mạng thử nghiệm công khai của Ethereum; 11155111 là mã chain của nó. Token ở đây là token giả, không có giá trị thật; giao dịch vẫn được ghi công khai và không thể hoàn tác.',
    en: 'Sepolia is a public Ethereum test network; 11155111 is its chain id. The tokens here are mock tokens with no real value; transactions are still public and cannot be undone.',
  },
  quote: {
    name: 'Quote',
    vi: 'Giá ước tính đọc từ hợp đồng V4Quoter của Uniswap tại một block. Giá có thể đổi trước khi giao dịch được khớp.',
    en: "An estimate read from Uniswap's V4Quoter contract at one block. The price can change before the transaction is mined.",
  },
  spender: {
    name: 'Spender',
    vi: 'Địa chỉ được phép dùng token của bạn theo allowance. Với swap, spender là Universal Router; với thanh khoản (LP), spender là PositionManager — cả hai đều thông qua Permit2.',
    en: "The address allowed to use your tokens under an allowance. For swaps it is the Universal Router; for liquidity (LP) it is the PositionManager — both via Permit2.",
  },
  calldata: {
    name: 'Calldata',
    vi: 'Dữ liệu mã hóa của giao dịch gửi tới hợp đồng. Chế độ hiển thị không làm thay đổi calldata.',
    en: 'The encoded data a transaction sends to a contract. The display mode never changes it.',
  },
  receipt: {
    name: 'Receipt',
    vi: 'Kết quả chính thức sau khi giao dịch được đưa vào block. Chỉ receipt có status success mới là thành công.',
    en: 'The official result once a transaction is in a block. Only a receipt with status success means success.',
  },
  collect: {
    name: 'Collect fees',
    vi: 'Chuyển phí swap mà vị thế đã tích lũy về ví của bạn. Thanh khoản đang góp không thay đổi.',
    en: 'Sends the swap fees the position has accrued to your wallet. The deposited liquidity is unchanged.',
  },
  decrease: {
    name: 'Decrease liquidity',
    vi: 'Rút một phần thanh khoản: lấy lại token theo tỷ lệ phần trăm đã chọn, kèm mức nhận tối thiểu do hợp đồng kiểm tra.',
    en: 'Removes part of the liquidity: returns tokens for the chosen percentage, with contract-enforced minimum amounts.',
  },
  burn: {
    name: 'Burn',
    vi: 'Đốt LP NFT để đóng hẳn vị thế; ứng dụng rút hết thanh khoản còn lại trong cùng giao dịch. Sau khi đốt, NFT không còn tồn tại.',
    en: 'Destroys the LP NFT to close the position; the app removes any remaining liquidity in the same transaction. After burning, the NFT no longer exists.',
  },
  'position-manager': {
    name: 'PositionManager',
    vi: 'Hợp đồng chính thức của Uniswap v4 quản lý vị thế thanh khoản và phát hành LP NFT. Mọi thao tác LP trong ứng dụng đều gửi tới hợp đồng này.',
    en: "Uniswap v4's official contract that manages liquidity positions and issues LP NFTs. Every LP action in this app is sent to it.",
  },
  'risk-signal': {
    name: 'Risk signal',
    vi: 'Một dữ kiện đọc từ chain hoặc SDK, kèm nguồn và block, cho biết điều một địa chỉ có thể làm hoặc dữ liệu nào còn thiếu. Tín hiệu không phải bằng chứng tấn công và không được cộng thành điểm.',
    en: 'A fact read from the chain or the SDK, with its source and block, about what an address can do or what data is missing. It is not proof of an attack and is never added up into a score.',
  },
  block: {
    name: 'Block',
    vi: 'Một nhóm giao dịch được chain ghi nhận cùng lúc, đánh số tăng dần. Số block cho biết dữ liệu được đọc ở thời điểm nào.',
    en: 'A batch of transactions recorded by the chain together, numbered in order. The block number tells you when data was read.',
  },
  'tx-hash': {
    name: 'Tx hash',
    vi: 'Mã định danh duy nhất của một giao dịch đã gửi. Có hash chưa có nghĩa là thành công; phải xem receipt.',
    en: 'The unique identifier of a sent transaction. Having a hash does not mean success; check the receipt.',
  },
  confidence: {
    name: 'Confidence',
    vi: 'Mức chắc chắn của dữ liệu: exact là đọc trực tiếp từ hợp đồng, derived là tính từ dữ liệu đọc trực tiếp, partial là phụ thuộc phạm vi quét sự kiện.',
    en: 'How certain the data is: exact is read from the contract, derived is computed from exact reads, partial depends on the event-scan coverage.',
  },
} as const satisfies Readonly<Record<string, GlossaryEntry>>;

export type GlossaryKey = keyof typeof GLOSSARY;

export const isGlossaryKey = (k: string): k is GlossaryKey => Object.prototype.hasOwnProperty.call(GLOSSARY, k);
