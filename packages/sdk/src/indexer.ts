import { getAddress, zeroAddress, type Address, type Hex, type PublicClient } from 'viem';
import { positionManagerAbi, positionManagerEventsAbi } from './abis.ts';
import { assertChain, type Deployment, type ReadClient } from './config.ts';
import { LiqSentryError } from './errors.ts';

/**
 * ERC-721 event index for ONE PositionManager on ONE chain (the PositionManager is not
 * ERC721Enumerable, so ownership discovery needs event history). In-memory; the serializable
 * snapshot() lets a database backend replace it later without changing callers.
 *
 * Semantics:
 * - events are applied in (blockNumber, logIndex) order; duplicates (same blockHash+logIndex) are
 *   ignored, so overlapping or repeated pages are harmless;
 * - Transfer drives ownership history and clears the token approval (solmate deletes getApproved
 *   on transfer WITHOUT emitting Approval);
 * - the cursor stores the last indexed block's hash; if the chain no longer has that hash
 *   (reorg, node reset) the index is rebuilt from startBlock (counted in `resets`);
 * - head reads bypass viem's block-number cache (cacheTime 0), otherwise sync could stop a few
 *   blocks short of the real head;
 * - history is a CANDIDATE source only: current ownership/approvals must be confirmed by
 *   contract reads (getPositionsByOwner, knownOperators) at a reference block.
 */
export type IndexEvent =
  | { readonly kind: 'Transfer'; readonly from: Address; readonly to: Address; readonly tokenId: bigint }
  | { readonly kind: 'Approval'; readonly owner: Address; readonly spender: Address; readonly tokenId: bigint }
  | { readonly kind: 'ApprovalForAll'; readonly owner: Address; readonly operator: Address; readonly approved: boolean };

export type IndexedLog = IndexEvent & {
  readonly blockNumber: bigint;
  readonly blockHash: Hex;
  readonly logIndex: number;
  readonly transactionHash: Hex;
};

export type IndexClient = ReadClient & Pick<PublicClient, 'getLogs' | 'getBlockNumber'>;

export type IndexSnapshot = {
  readonly version: 1;
  readonly chainId: number;
  readonly positionManager: Address;
  readonly startBlock: string;
  readonly cursor: { readonly blockNumber: string; readonly blockHash: Hex } | null;
  readonly logs: readonly (Omit<IndexedLog, 'blockNumber' | 'tokenId'> & { blockNumber: string; tokenId?: string })[];
  readonly resets: number;
};

export type Coverage = {
  readonly fromBlock: bigint;
  /** Last block whose logs are applied; null = nothing indexed yet. */
  readonly toBlock: bigint | null;
  /** true only if startBlock was declared to be at/before the PositionManager deployment. */
  readonly fromDeployment: boolean;
};

export class PositionEventIndex {
  readonly chainId: number;
  readonly positionManager: Address;
  readonly startBlock: bigint;
  readonly fromDeployment: boolean;
  readonly maxBlockRange: bigint;
  private cursor: { blockNumber: bigint; blockHash: Hex } | null = null;
  private logs: IndexedLog[] = [];
  private seen = new Set<string>();
  private resetCount = 0;

  constructor(opts: {
    deployment: Deployment;
    /** First block to scan. Set fromDeployment only if it is at/before the PositionManager deployment. */
    startBlock: bigint;
    fromDeployment: boolean;
    /** RPC getLogs block-range limit (inclusive span). */
    maxBlockRange?: bigint;
  }) {
    if (opts.startBlock < 0n) throw new LiqSentryError('INVALID_INPUT', 'startBlock must be >= 0');
    const range = opts.maxBlockRange ?? 2_000n;
    if (range < 1n) throw new LiqSentryError('INVALID_INPUT', 'maxBlockRange must be >= 1');
    this.chainId = opts.deployment.chainId;
    this.positionManager = opts.deployment.positionManager;
    this.startBlock = opts.startBlock;
    this.fromDeployment = opts.fromDeployment;
    this.maxBlockRange = range;
  }

  get resets(): number {
    return this.resetCount;
  }

  coverage(): Coverage {
    return { fromBlock: this.startBlock, toBlock: this.cursor?.blockNumber ?? null, fromDeployment: this.fromDeployment };
  }

  /** Applies logs (any order, duplicates allowed); used by sync() and by tests/backends. */
  apply(batch: readonly IndexedLog[]): number {
    let added = 0;
    for (const l of batch) {
      const key = `${l.blockHash}:${l.logIndex}`;
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      this.logs.push(l);
      added++;
    }
    this.logs.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
    return added;
  }

  private reset(): void {
    this.cursor = null;
    this.logs = [];
    this.seen.clear();
    this.resetCount++;
  }

  /**
   * Incremental sync up to `toBlock` (default: latest). Pages respect maxBlockRange. On a page
   * failure the cursor stays at the last completed page and the error is rethrown, so a later
   * sync() resumes without gaps or duplicates.
   */
  async sync(client: IndexClient, opts: { toBlock?: bigint } = {}): Promise<{ applied: number; reset: boolean }> {
    assertChain(this.chainId, await client.getChainId());
    let reset = false;
    if (this.cursor !== null) {
      const head = await client.getBlockNumber({ cacheTime: 0 });
      const still =
        this.cursor.blockNumber <= head
          ? (await client.getBlock({ blockNumber: this.cursor.blockNumber })).hash
          : null;
      if (still !== this.cursor.blockHash) {
        this.reset();
        reset = true;
      }
    }
    const target = opts.toBlock ?? (await client.getBlockNumber({ cacheTime: 0 }));
    let from = this.cursor === null ? this.startBlock : this.cursor.blockNumber + 1n;
    let applied = 0;
    while (from <= target) {
      const to = from + this.maxBlockRange - 1n < target ? from + this.maxBlockRange - 1n : target;
      let raw: Awaited<ReturnType<typeof fetchLogs>>;
      try {
        raw = await fetchLogs(client, this.positionManager, from, to);
      } catch (cause) {
        throw new LiqSentryError('MISSING_REQUIRED_DATA', `getLogs failed for blocks ${from}-${to}; index kept up to ${this.cursor?.blockNumber ?? 'none'}`, { from, to }, cause);
      }
      applied += this.apply(raw);
      const block = await client.getBlock({ blockNumber: to });
      if (block.hash === null) throw new LiqSentryError('MISSING_REQUIRED_DATA', `block ${to} has no hash (pending?)`);
      this.cursor = { blockNumber: to, blockHash: block.hash };
      from = to + 1n;
    }
    return { applied, reset };
  }

  /** Ownership history derived from Transfer events (candidates, not proof of current state). */
  history(tokenId: bigint): readonly { from: Address; to: Address; blockNumber: bigint }[] {
    return this.logs
      .filter((l): l is IndexedLog & { kind: 'Transfer' } => l.kind === 'Transfer' && l.tokenId === tokenId)
      .map((l) => ({ from: l.from, to: l.to, blockNumber: l.blockNumber }));
  }

  /** tokenIds whose LAST indexed transfer went to `owner` (to be confirmed with ownerOf). */
  candidatesFor(owner: Address): bigint[] {
    const last = new Map<bigint, Address>();
    for (const l of this.logs) if (l.kind === 'Transfer') last.set(l.tokenId, l.to);
    return [...last.entries()].filter(([, to]) => to === owner).map(([id]) => id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  /** Every operator the index has EVER seen for `owner` (granted or revoked), latest state first. */
  operatorHistory(owner: Address): readonly { operator: Address; approved: boolean; blockNumber: bigint }[] {
    const latest = new Map<Address, { approved: boolean; blockNumber: bigint }>();
    for (const l of this.logs) {
      if (l.kind === 'ApprovalForAll' && l.owner === owner) latest.set(l.operator, { approved: l.approved, blockNumber: l.blockNumber });
    }
    return [...latest.entries()].map(([operator, v]) => ({ operator, ...v }));
  }

  /** Addresses that owned `tokenId` before and transferred it away (for permit-revival warnings). */
  previousOwners(tokenId: bigint): Address[] {
    const out = new Set<Address>();
    for (const t of this.history(tokenId)) if (t.from !== zeroAddress) out.add(t.from);
    return [...out];
  }

  snapshot(): IndexSnapshot {
    return {
      version: 1,
      chainId: this.chainId,
      positionManager: this.positionManager,
      startBlock: this.startBlock.toString(),
      cursor: this.cursor === null ? null : { blockNumber: this.cursor.blockNumber.toString(), blockHash: this.cursor.blockHash },
      logs: this.logs.map((l) => {
        const base = { ...l, blockNumber: l.blockNumber.toString() };
        return 'tokenId' in l ? { ...base, tokenId: l.tokenId.toString() } : base;
      }) as IndexSnapshot['logs'],
      resets: this.resetCount,
    };
  }

  restore(s: IndexSnapshot): void {
    if (s.version !== 1 || s.chainId !== this.chainId || getAddress(s.positionManager) !== this.positionManager) {
      throw new LiqSentryError('INVALID_INPUT', 'snapshot belongs to another chain/PositionManager/version');
    }
    if (BigInt(s.startBlock) !== this.startBlock) throw new LiqSentryError('INVALID_INPUT', 'snapshot startBlock differs');
    this.reset();
    this.resetCount = s.resets;
    this.apply(
      s.logs.map((l) => ({ ...l, blockNumber: BigInt(l.blockNumber), ...(l.tokenId !== undefined ? { tokenId: BigInt(l.tokenId) } : {}) }) as IndexedLog),
    );
    this.cursor = s.cursor === null ? null : { blockNumber: BigInt(s.cursor.blockNumber), blockHash: s.cursor.blockHash };
  }
}

async function fetchLogs(client: IndexClient, address: Address, fromBlock: bigint, toBlock: bigint): Promise<IndexedLog[]> {
  const raw = await client.getLogs({ address, events: positionManagerEventsAbi, fromBlock, toBlock, strict: true });
  const out: IndexedLog[] = [];
  for (const l of raw) {
    if (l.blockNumber === null || l.blockHash === null || l.logIndex === null || l.transactionHash === null) continue; // pending
    const meta = { blockNumber: l.blockNumber, blockHash: l.blockHash, logIndex: l.logIndex, transactionHash: l.transactionHash };
    if (l.eventName === 'Transfer') {
      out.push({ ...meta, kind: 'Transfer', from: getAddress(l.args.from), to: getAddress(l.args.to), tokenId: l.args.id });
    } else if (l.eventName === 'Approval') {
      out.push({ ...meta, kind: 'Approval', owner: getAddress(l.args.owner), spender: getAddress(l.args.spender), tokenId: l.args.id });
    } else {
      out.push({ ...meta, kind: 'ApprovalForAll', owner: getAddress(l.args.owner), operator: getAddress(l.args.operator), approved: l.args.approved });
    }
  }
  return out;
}

export type OwnedPositions = {
  readonly owner: Address;
  /** Confirmed with ownerOf at `verifiedAtBlock`. */
  readonly tokenIds: readonly bigint[];
  /** Index said `owner`, chain said otherwise (index behind the chain). */
  readonly stale: readonly bigint[];
  readonly verifiedAtBlock: bigint;
  readonly coverage: Coverage;
  /** False when the index may miss NFTs (scan not from deployment, or not up to verifiedAtBlock). */
  readonly complete: boolean;
};

/** Discovery: index candidates, then CURRENT ownership confirmed on-chain at one block. */
export async function getPositionsByOwner(
  client: IndexClient,
  d: Deployment,
  index: PositionEventIndex,
  ownerInput: string,
  opts: { blockNumber?: bigint } = {},
): Promise<OwnedPositions> {
  assertChain(d.chainId, await client.getChainId());
  if (index.positionManager !== d.positionManager || index.chainId !== d.chainId) {
    throw new LiqSentryError('INVALID_INPUT', 'index belongs to another PositionManager/chain');
  }
  const owner = getAddress(ownerInput);
  const verifiedAtBlock = opts.blockNumber ?? (await client.getBlockNumber({ cacheTime: 0 }));
  const tokenIds: bigint[] = [];
  const stale: bigint[] = [];
  for (const id of index.candidatesFor(owner)) {
    let current: Address | null = null;
    try {
      current = getAddress(
        await client.readContract({ address: d.positionManager, abi: positionManagerAbi, functionName: 'ownerOf', args: [id], blockNumber: verifiedAtBlock }),
      );
    } catch {
      current = null; // burned after the indexed transfer
    }
    (current === owner ? tokenIds : stale).push(id);
  }
  const cov = index.coverage();
  return {
    owner,
    tokenIds,
    stale,
    verifiedAtBlock,
    coverage: cov,
    complete: cov.fromDeployment && cov.toBlock !== null && cov.toBlock >= verifiedAtBlock,
  };
}

export type OperatorState = {
  readonly owner: Address;
  readonly blockNumber: bigint;
  /** Operators seen in the scanned history whose grant is CONFIRMED active at blockNumber. */
  readonly activeKnownOperators: readonly Address[];
  /** Seen in history but not active now (revoked). */
  readonly revokedKnownOperators: readonly Address[];
  /** False when grants outside the scanned range could exist. */
  readonly historyComplete: boolean;
};

export async function knownOperators(
  client: IndexClient,
  d: Deployment,
  index: PositionEventIndex,
  ownerInput: string,
  blockNumber: bigint,
): Promise<OperatorState> {
  const owner = getAddress(ownerInput);
  const active: Address[] = [];
  const revoked: Address[] = [];
  for (const h of index.operatorHistory(owner)) {
    const isOp = await client.readContract({
      address: d.positionManager,
      abi: positionManagerAbi,
      functionName: 'isApprovedForAll',
      args: [owner, h.operator],
      blockNumber,
    });
    (isOp ? active : revoked).push(h.operator);
  }
  const cov = index.coverage();
  return {
    owner,
    blockNumber,
    activeKnownOperators: active,
    revokedKnownOperators: revoked,
    historyComplete: cov.fromDeployment && cov.toBlock !== null && cov.toBlock >= blockNumber,
  };
}
