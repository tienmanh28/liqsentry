# Security Policy

LiqSentry is a personal project: a Uniswap v4 front end with a swap-checking hook
(TradeGuard). It runs only on local Anvil nodes and on the Sepolia testnet, with test tokens
that have no real value. **Because it runs only on a testnet with test tokens, no real assets
are at risk.**

## Scope

In scope: the code in this repository (contracts in `src/`, deployment scripts in `script/`,
the SDK in `packages/sdk`, the web app in `apps/web`, the indexer in `services/indexer`) and
the four contracts this project deployed on Sepolia (chain id 11155111):

| Contract | Address |
| --- | --- |
| LiqSentryHook (TradeGuard) | `0x6ac6CF7FAaa32FEDab2786f6EA9CbD8bC7Cd4080` |
| ChainlinkOracleAdapter | `0x59C92F283546eBF7F43465D7AA27686E4f4fb658` |
| MockUSDC (test token, 6 decimals) | `0x3c16EaBca07170CeeDAB410A918CBA3AF74D437e` |
| MockWETH, symbol mWETH (test token, 18 decimals) | `0x4E397C8Bc06ad9FB4bEaA38447758f07F02AF3D8` |

Source of these addresses: `apps/web/deployments/sepolia.json` (the same file as
`services/indexer/deployments/sepolia.json`) and `docs/evidence/p7/sepolia-deploy-2026-12-03.txt`.

The project also uses contracts it did not deploy and does not control: the Uniswap v4
PoolManager, PositionManager, UniversalRouter, StateView, Quoter and Permit2 on Sepolia (addresses
in the same JSON file), and the Chainlink ETH/USD feed on Sepolia. A problem in those contracts
should go to their own maintainers; a problem in how LiqSentry uses them is in scope here.

Nothing from this project is deployed to Ethereum mainnet or any other network.

## Review status

- Not audited. No professional security firm has reviewed this code.
- Reviews so far are self-review, plus reviews by AI sessions from the **same model family** as
  the AI that wrote much of the code. There has been **no independent review by a different model
  family**.
- Tests (unit, fuzz, invariant, Anvil end-to-end) exist and run in CI. Tests show the cases they
  cover; they do not show that the code has no bugs.

Do not use this code, or the Sepolia contracts above, with real funds.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting for this repository: open the
**Security** tab, then **Report a vulnerability**. The report is visible only to the
repository maintainer until a fix or a decision is published.

Please do not put details of a vulnerability in a public issue, pull request or discussion. If
the **Report a vulnerability** button is not available, open a public issue that only asks for a
private channel, with no technical details.

Helpful to include: the affected file or contract address, the steps or a test that shows the
problem, and what you expected to happen.

## What to expect

This is a personal project maintained by one person.

- I will try to acknowledge a report and reply within a reasonable time, but there is **no
  guaranteed response time** (no SLA).
- There is **no bug bounty** and no payment for reports.
- If a report is confirmed, the fix and a short description will be published in this
  repository, crediting the reporter if they want to be credited.

## Known limitations

Known limitations are documented, not hidden:

- The **Known security limitations** section of [`README.md`](README.md#known-security-limitations-not-fixed-by-this-repo)
  lists behaviours of the official Uniswap contracts that this project reproduces in tests but
  does not patch, and explains that the recipient and approval checks are off-chain checks in
  the SDK and web app, not on-chain protections.
- The threat model, [`THREAT-MODEL.md`](THREAT-MODEL.md), lists threats by component, the evidence
  for each mitigation, accepted limitations and what a mainnet deployment would still need.

Third-party licenses, including the non-MIT licenses of some Uniswap code, are listed in
[`NOTICE`](NOTICE).
