// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPriceOracle} from "../../../src/tradeguard/interfaces/IPriceOracle.sol";
import {TGAssert} from "./TGAssert.sol";

/// I-02 (Review A, PRE-P7-A gate 4): LiqSentryHook reads `(price18,) = oracle.latestPrice18(maxAge)`
/// and DROPS `updatedAt` (LiqSentryHook.sol:151): freshness is enforced ONLY by the adapter. This
/// abstract suite is the freshness contract EVERY IPriceOracle adapter must pass before the hook
/// may use it (today MockPriceOracleAdapter; at P7 the Chainlink adapter inherits this suite too):
///   a read SUCCEEDS  <=>  updatedAt != 0  &&  updatedAt <= now  &&  now - updatedAt <= maxAge
///   and a successful read returns the source's own updatedAt and a price18 in [1, 2^192-1].
/// Only the timestamp dimension is varied here; price / decimals rejects are adapter-specific and
/// stay in each adapter's own test file. A concrete suite only implements the three hooks below.
abstract contract OracleAdapterContract is TGAssert {
    uint256 internal constant CONTRACT_NOW = 100_000_000; // > 2 * 30 days: the fuzz window never underflows
    uint256 internal constant CONTRACT_MAX_AGE = 3600;
    uint256 private constant P18_MAX = type(uint192).max;

    /// The adapter under test, deployed in setUp.
    function _adapter() internal view virtual returns (IPriceOracle);

    /// Writes ONE round with a valid, in-range price and the given source timestamp.
    function _writeRound(uint256 updatedAt) internal virtual;

    /// The price18 a successful read of `_writeRound` must return.
    function _expectedPrice18() internal view virtual returns (uint256);

    function setUp() public virtual {
        tgvm.warp(CONTRACT_NOW);
    }

    /// (ok, price18, updatedAt) of latestPrice18(maxAge), never bubbling the revert.
    function _try(uint256 maxAge) internal view returns (bool ok, uint256 p, uint256 u) {
        bytes memory r;
        (ok, r) =
            address(_adapter()).staticcall(abi.encodeCall(IPriceOracle.latestPrice18, (maxAge)));
        if (ok) (p, u) = abi.decode(r, (uint256, uint256));
    }

    function _mustAccept(uint256 updatedAt, uint256 maxAge, string memory what) internal view {
        (bool ok, uint256 p, uint256 u) = _try(maxAge);
        tgCheck(ok, string.concat(what, ": must be accepted"));
        tgEq(u, updatedAt, string.concat(what, ": returns the source updatedAt"));
        tgEq(p, _expectedPrice18(), string.concat(what, ": price18"));
        tgCheck(p >= 1 && p <= P18_MAX, string.concat(what, ": price18 in [1, 2^192-1]"));
    }

    function _mustReject(uint256 maxAge, string memory what) internal view {
        (bool ok,,) = _try(maxAge);
        tgCheck(!ok, string.concat(what, ": must revert (no default / last-good price)"));
    }

    // ------------------------------------------------------------ boundaries

    function test_adapterContract_sameBlockRound_accepted() public {
        _writeRound(CONTRACT_NOW);
        _mustAccept(CONTRACT_NOW, CONTRACT_MAX_AGE, "age 0");
    }

    function test_adapterContract_ageEqualsMaxAge_accepted() public {
        _writeRound(CONTRACT_NOW - CONTRACT_MAX_AGE);
        _mustAccept(CONTRACT_NOW - CONTRACT_MAX_AGE, CONTRACT_MAX_AGE, "age == maxAge");
    }

    function test_adapterContract_onePastMaxAge_rejected() public {
        _writeRound(CONTRACT_NOW - CONTRACT_MAX_AGE - 1);
        _mustReject(CONTRACT_MAX_AGE, "age == maxAge + 1");
    }

    function test_adapterContract_becomesStaleByTimeAlone() public {
        _writeRound(CONTRACT_NOW);
        tgvm.warp(CONTRACT_NOW + CONTRACT_MAX_AGE);
        _mustAccept(CONTRACT_NOW, CONTRACT_MAX_AGE, "warped to age == maxAge");
        tgvm.warp(CONTRACT_NOW + CONTRACT_MAX_AGE + 1);
        _mustReject(CONTRACT_MAX_AGE, "warped to age == maxAge + 1, no new round");
    }

    function test_adapterContract_futureRound_rejected() public {
        _writeRound(CONTRACT_NOW + 1);
        _mustReject(CONTRACT_MAX_AGE, "updatedAt == now + 1");
        _writeRound(type(uint256).max);
        _mustReject(CONTRACT_MAX_AGE, "updatedAt == 2^256-1");
    }

    function test_adapterContract_noTimestamp_rejected() public {
        _writeRound(0);
        _mustReject(type(uint256).max, "updatedAt == 0 even with maxAge = 2^256-1");
    }

    function test_adapterContract_maxAgeIsTheCallersNotTheAdapters() public {
        _writeRound(CONTRACT_NOW - 600);
        _mustReject(599, "age 600 vs maxAge 599");
        _mustAccept(CONTRACT_NOW - 600, 600, "age 600 vs maxAge 600");
    }

    // ------------------------------------------------------------ the whole contract

    /// accepted <=> fresh, for any source timestamp and any maxAge >= 1.
    function testFuzz_adapterContract_acceptedIffFresh(uint256 updatedAt, uint256 maxAge) public {
        maxAge = 1 + maxAge % (30 days);
        if (updatedAt % 4 != 0) updatedAt = CONTRACT_NOW - updatedAt % (2 * maxAge + 2) + 1;
        // ^ 3/4 of runs land near the [now - maxAge, now] window, 1/4 anywhere in uint256
        _writeRound(updatedAt);
        bool fresh =
            updatedAt != 0 && updatedAt <= CONTRACT_NOW && CONTRACT_NOW - updatedAt <= maxAge;
        if (fresh) _mustAccept(updatedAt, maxAge, "fresh round");
        else _mustReject(maxAge, "not fresh");
    }
}
