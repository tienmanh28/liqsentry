# LiqSentry

LiqSentry is a learning and portfolio project working toward a **safety-first trading and
liquidity-management layer on top of the official Uniswap v4 contracts**. The product goal is to
help traders and liquidity providers (LPs) see and limit the risks that are easy to miss: an
operator that can move an LP position's value, a swap or withdrawal that pays the wrong recipient,
approvals that never expire, a position that silently went out of range.

**Current state: an integration and verification lab, not a product.** The repository proves how
the official v4 stack behaves (on a local EVM and on a local Anvil node) with tests, invariants and
mined transaction receipts. There is no SDK, frontend, indexer or public deployment yet.

> Not production software. Not audited. Not deployed to any public network. Use only on a local
> development chain with test accounts.

## What exists today

| Area | Status | Where |
|---|---|---|
| Constant-product AMM math lab (Phase 1) | Implemented, tested | `src/lab`, `test/lab` |
| Official v4 pool init, liquidity, settlement (Phase 2) | Tested on Foundry EVM | `test/integration/v4` |
| Official UniversalRouter + Permit2 swaps (Phase 2) | Tested, plus mined receipts on local Anvil | `test/integration/v4`, `script/local/p203_*` |
| Official PositionManager LP NFT lifecycle (Phase 3) | Tested on Foundry EVM | `V4PositionManager.t.sol` |
| Adversarial LP security: operators, ERC-721 permits, NFT receivers, subscribers, malformed batches | Tested | `V4Position*.t.sol` |
| Stateful invariants with an independent ghost model and coverage gates | Tested (fuzzed) | `test/invariant/v4` |
| Independent single-step fee/fee-growth oracle | Tested | `V4FeeOracle.t.sol`, `helpers/V4ReferenceMath.sol` |
| LP NFT lifecycle as real mined transactions on a fresh Anvil node | Verified by script | `script/local/p302_*` |
| Application transaction SDK, read model/indexer, web UI | **Not started** (designs only) | `LIQSENTRY_MASTER_SPEC.md` |

All protocol contracts are the **unmodified official** Uniswap v4-core, v4-periphery
(PoolManager, PositionManager, PositionDescriptor, StateView), Permit2 and UniversalRouter,
pinned as git submodules. LiqSentry-authored Solidity outside the Phase 1 lab is test and
verification code.

## Architecture (today)

```
tests / scripts (LiqSentry)                    official contracts (pinned, unmodified)
-------------------------------------          ------------------------------------------
Foundry tests, fuzz, invariant handler  ---->  PositionManager --unlock--> PoolManager (singleton)
Python verifier (cast-encoded calldata) ---->  UniversalRouter --unlock--> PoolManager
                                               Permit2 (two-layer approvals: ERC-20 -> Permit2 -> spender)
                                               StateView (read-only pool/position state)
```

The planned application layers (transaction SDK, position read model, web UI) are described in
the Master Spec; they do not exist in code yet.

## Stack actually used

Solidity 0.8.26 (Permit2 built with its required exact 0.8.17), Foundry 1.7.1 (forge, cast, anvil),
Python 3 standard library for the Anvil receipt verifiers, bash, GitHub Actions. Compilers are
downloaded from a pinned commit and checked by SHA-256.

## Running it

Requirements: Linux x86_64, git, curl, Python 3, Foundry **1.7.1** on `PATH`.

```bash
script/ci/bootstrap.sh   # pinned submodules, toolchain check, checksum-verified solc 0.8.26 / 0.8.17
script/ci/verify.sh      # everything below, fail-fast
```

`verify.sh` runs: tracked-file hygiene and secret scan, `forge fmt --check`, the Permit2 build,
the main build, `forge test` (unit + fuzz + invariants), the same suite with `--fuzz-runs 1024`,
the P2-03 swap flow on a fresh Anvil node, and the P3-02 LP NFT lifecycle on a fresh Anvil node.

Individual pieces:

```bash
FOUNDRY_PROFILE=permit2 FOUNDRY_SOLC=$PWD/.tools/solc-0.8.17 forge build   # needed once before tests
forge test                                                                  # Foundry suite
FOUNDRY_INVARIANT_RUNS=256 FOUNDRY_INVARIANT_DEPTH=64 forge test --match-path 'test/invariant/v4/*' -vv
script/local/p302_run.sh                                                    # LP lifecycle on Anvil
```

The Anvil runners start their own node on a free loopback port, use node-unlocked development
accounts (no private keys are read or stored), refuse to run against a non-31337 chain, and stop
only the node they started. Evidence goes to `out-p203/` and `out-p302/` (gitignored).

## CI

`.github/workflows/ci.yml` runs `bootstrap.sh` then `verify.sh` on `ubuntu-24.04` with
SHA-pinned actions and read-only permissions. The hosted run on `main` (Phase 2) passed. Phase 3
changes have **not** been run on hosted CI yet; local runs are recorded in the Master Spec.

## Known security limitations (not fixed by this repo)

These are behaviours of the official contracts that an application must handle; they are
reproduced by tests, not patched:

- An approved address or operator of an LP NFT can withdraw its value **to any recipient**.
- `setApprovalForAll` survives NFT transfers and re-arms when an NFT comes back.
- An unused NFT `permit` signature becomes valid again if the NFT returns to the signer.
- Minting or `transferFrom` to a contract that cannot manage NFTs can lock a position.
- A subscriber set by an operator can temporarily block the owner's LP actions (recoverable with
  `unsubscribe`).
- After a downward swap that stops exactly on a tick boundary, `tick = boundary - 1` while the
  price equals the boundary price; "in range" must use the pool tick.

Test limits: exact fee checks cover single-step swaps; multi-tick fee totals are bounded checks.
Fee-on-transfer/rebasing tokens, native-ETH pools and hooks are not covered. Recipient and
approval guards exist only in verification scripts; they are not on-chain protections.

## License

No license has been chosen for LiqSentry-authored code (decision pending). Dependencies keep their
own licenses (including BUSL-1.1 for parts of v4-core and GPL for UniversalRouter); see the
license inventory in the Master Spec before any reuse.

## Documentation

`LIQSENTRY_MASTER_SPEC.md` is the single source of truth for requirements, architecture
decisions (all still PROPOSED), threat model, phase evidence (§11) and open decisions.
