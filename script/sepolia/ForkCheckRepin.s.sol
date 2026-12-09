// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {BalanceDelta, BalanceDeltaLibrary} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {IPoolInitializer_v4} from "@uniswap/v4-periphery/src/interfaces/IPoolInitializer_v4.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {FixturePrice} from "../../test/integration/v4/helpers/FixturePrice.sol";
import {LiqSentryHook} from "../../src/tradeguard/LiqSentryHook.sol";
import {IPriceOracle} from "../../src/tradeguard/interfaces/IPriceOracle.sol";
import {IAggregatorV3Minimal} from "../../src/tradeguard/interfaces/IAggregatorV3Minimal.sol";
import {
    ChainlinkOracleAdapter as Adapter
} from "../../src/tradeguard/oracle/ChainlinkOracleAdapter.sol";
import {ForkCheckHarness, IForkToken} from "./ForkCheckMaxAge.s.sol";
import {RepinCore} from "./RepinCore.sol";

/// @title P7-3b part B (H1c): fork check of the pool RE-PIN (RepinCore) on the REAL Sepolia state.
///        Run through `script/sepolia/fork_check_repin.sh` (one forge-script run per check).
/// @dev Self-review by the model family that wrote the code, NOT an independent review.
///      Same reasoning as ForkCheckMaxAge.s.sol for "a script and not a `forge test` test"
///      (script/ci/verify.sh:60 rejects skipped tests; "variable unset" must be an explicit NOT RUN).
///      Read-only against the network: no `vm.startBroadcast`, nothing is signed or sent, all state
///      changes stay in forge's local EVM. The real Chainlink feed keeps its real `updatedAt` (so the
///      price stays FRESH); only its `answer` is moved with `vm.mockCall` (+5% / -5%) to emulate an
///      oracle that left the pool behind, which a fork cannot get any other way. The pulling swap is
///      sent through RepinCore exactly as RepinSepolia does it (PoolSwapTest, limit = oracle target).
///      Checks: (1) worsening swap blocked; (2) re-pin brings the pool within 20 bps; (3) a normal
///      swap passes afterwards; (4) the opposite direction (-5%); (5) empty / very thin / pinned pool
///      (the R2-L3 scenario) can still be pulled, and liquidity added AFTER the pull works.
contract RepinForkHarness is ForkCheckHarness {
    using PoolIdLibrary for PoolKey;
    using BalanceDeltaLibrary for BalanceDelta;

    uint256 internal constant CAP = 1e30; // spend cap of the pulling swap (raw units; mock tokens are free)
    uint256 internal constant THRESHOLD = 20; // bps

    function execRepin(uint256 which) external {
        _setUp();
        if (which == 1) {
            c1_worseningSwapBlocked();
        } else if (which == 2) {
            c2_repinWithinThreshold();
        } else if (which == 3) {
            c3_normalSwapPassesAfterRepin();
        } else if (which == 4) {
            c4_oppositeDirection();
        } else if (which == 5) {
            c5_emptyThinAndPinnedPools();
        } else {
            revert("unknown check number (1..5)");
        }
        _say(string.concat("FORK CHECK REPIN ", vm.toString(which), " PASS"));
    }

    // ------------------------------------------------------------------ (1)

    /// Oracle +5% (fresh): the pool is ~4.8% BELOW the oracle. Selling WETH lowers the canonical
    /// price further (worsening) and must be blocked with the exact pool/oracle prices.
    function c1_worseningSwapBlocked() internal {
        (bool ok,,) = _swap(main, true, 0.01 ether);
        require(ok, "baseline: the same swap must pass before the oracle moves");

        _mockOracle(105);
        RepinCore.Plan memory p = RepinCore.read(main.hook, address(main.adapter), THRESHOLD);
        require(
            p.pull && p.deviationBps > 200 && p.deviationBps < 600,
            "setup: expected ~4.8% deviation"
        );
        (uint160 before,,,) = StateLibrary.getSlot0(IPoolManager(poolManager), main.key.toId());

        (bool ok2, bytes memory data,) = _swap(main, true, 0.01 ether); // WETH in = worsening
        require(!ok2, "worsening swap must be blocked");
        require(
            _contains(
                data,
                abi.encodeWithSelector(
                    LiqSentryHook.WorseningSwapBlocked.selector, p.poolP18, p.oracle18
                )
            ),
            "revert is not WorseningSwapBlocked(pool, oracle)"
        );
        (uint160 afterSp,,,) = StateLibrary.getSlot0(IPoolManager(poolManager), main.key.toId());
        require(afterSp == before, "a blocked swap must not move the pool");
        _say(string.concat("(1) blocked at deviationBps=", vm.toString(p.deviationBps)));
    }

    // ------------------------------------------------------------------ (2)

    function c2_repinWithinThreshold() internal {
        _mockOracle(105);
        (uint256 spent,) = _pullAndVerify(main);
        _say(string.concat("(2) pulled to the oracle, spent raw=", vm.toString(spent)));
    }

    // ------------------------------------------------------------------ (3)

    function c3_normalSwapPassesAfterRepin() internal {
        _mockOracle(105);
        _pullAndVerify(main);
        (bool ok, bytes memory data, uint256 out) = _swap(main, true, 0.01 ether);
        require(ok && out > 0, "WETH->USDC swap must pass after the re-pin");
        data;
        (ok,, out) = _swap(main, false, 20e6);
        require(ok && out > 0, "USDC->WETH swap must pass after the re-pin");
        _say("(3) normal swaps pass in both directions after the re-pin");
    }

    // ------------------------------------------------------------------ (4)

    /// Oracle -5%: the pool is ~5.3% ABOVE the oracle; buying WETH (USDC in) raises it further.
    function c4_oppositeDirection() internal {
        _mockOracle(95);
        RepinCore.Plan memory p = RepinCore.read(main.hook, address(main.adapter), THRESHOLD);
        require(
            p.pull && p.deviationBps > 200 && p.deviationBps < 700,
            "setup: expected ~5.3% deviation"
        );
        (bool ok, bytes memory data,) = _swap(main, false, 20e6); // USDC in = worsening
        require(!ok, "worsening swap (USDC in) must be blocked");
        require(
            _contains(
                data,
                abi.encodeWithSelector(
                    LiqSentryHook.WorseningSwapBlocked.selector, p.poolP18, p.oracle18
                )
            ),
            "revert is not WorseningSwapBlocked(pool, oracle)"
        );
        require(p.zeroForOne == main.wethIs0, "pull direction: the canonical price must go DOWN");
        _pullAndVerify(main);
        (ok,,) = _swap(main, true, 0.01 ether);
        require(ok, "WETH->USDC must pass after the re-pin");
        (ok,,) = _swap(main, false, 20e6);
        require(ok, "USDC->WETH must pass after the re-pin");
        _say("(4) oracle -5%: blocked, pulled, normal swaps pass");
    }

    // ------------------------------------------------------------------ (5)

    /// R2-L3: the pool exists at a bad price with NO liquidity (someone initialised first), with a
    /// sliver of liquidity, or pinned at the lowest price. The pull must still work and cost ~nothing,
    /// and adding liquidity AFTER the pull must work and leave a normal pool.
    function c5_emptyThinAndPinnedPools() internal {
        // 5a: empty pool initialised at 1 USD / WETH (oracle ~ thousands)
        Market memory a = _bareMarket();
        IPoolManager(poolManager).initialize(a.key, FixturePrice.encode(a.wethIs0, 1));
        require(
            StateLibrary.getLiquidity(IPoolManager(poolManager), a.key.toId()) == 0, "5a: not empty"
        );
        RepinCore.Plan memory p = RepinCore.read(a.hook, address(a.adapter), THRESHOLD);
        require(p.pull && p.deviationBps > 9000, "5a: setup: pool must be far from the oracle");
        // the pool is BELOW the oracle: selling WETH is worsening and must be blocked even when empty
        (bool ok, bytes memory data,) = _swap(a, true, 0.01 ether);
        require(!ok, "5a: worsening swap on the empty pool must be blocked");
        require(
            _contains(
                data,
                abi.encodeWithSelector(
                    LiqSentryHook.WorseningSwapBlocked.selector, p.poolP18, p.oracle18
                )
            ),
            "5a: revert is not WorseningSwapBlocked"
        );
        (uint256 spent, BalanceDelta d) = _pullAndVerify(a);
        require(
            spent == 0 && d.amount0() == 0 && d.amount1() == 0,
            "5a: an empty pool must cost nothing"
        );
        // pull FIRST, add liquidity AFTER (RUNBOOK order), then the pool is a normal pool
        _initAndMint(a); // initializePool is a no-op on an initialised pool; the position is minted around the oracle
        (ok,,) = _swap(a, true, 0.01 ether);
        require(ok, "5a: swap must pass after the pull and the liquidity");
        (ok,,) = _swap(a, false, 20e6);
        require(ok, "5a: reverse swap must pass");
        _say(
            "(5a) empty pool at 1 USD/WETH: blocked, pulled at zero cost, liquidity added, swaps pass"
        );

        // 5b: a sliver of liquidity (L = 1e6 raw) around a bad price (1 000 000 USD / WETH, ABOVE the oracle)
        Market memory b =
            _thinMarket(FixturePrice.encode(address(weth) < address(usdc), 1_000_000), 1e6);
        p = RepinCore.read(b.hook, address(b.adapter), THRESHOLD);
        require(p.pull && p.liquidity == 1e6 && p.deviationBps > 9000, "5b: setup");
        (spent, d) = _pullAndVerify(b);
        require(spent < 1e12, "5b: a sliver of liquidity must cost (almost) nothing");
        _say(string.concat("(5b) thin pool (L=1e6) pulled, spent raw=", vm.toString(spent)));

        // 5c: pinned at the minimum price (what a router swap on an empty pool leaves behind, R2-L3)
        Market memory c = _bareMarket();
        IPoolManager(poolManager).initialize(c.key, TickMath.MIN_SQRT_PRICE + 1);
        p = RepinCore.read(c.hook, address(c.adapter), THRESHOLD);
        require(p.pull && p.deviationBps != 0, "5c: setup");
        (spent, d) = _pullAndVerify(c);
        require(spent == 0, "5c: an empty pinned pool must cost nothing");
        _say("(5c) pool pinned at MIN_SQRT_PRICE+1 pulled to the oracle");
    }

    // ------------------------------------------------------------------ helpers

    /// Move the feed answer by pct/100 (e.g. 105 = +5%). updatedAt stays the REAL one: still fresh.
    function _mockOracle(uint256 pct) internal {
        (uint80 rid, int256 answer, uint256 st, uint256 ut, uint80 air) =
            IAggregatorV3Minimal(feed).latestRoundData();
        require(
            answer > 0 && block.timestamp - ut <= MAX_AGE, "STOP: real feed not fresh on this fork"
        );
        vm.mockCall(
            feed,
            abi.encodeWithSelector(IAggregatorV3Minimal.latestRoundData.selector),
            abi.encode(rid, (answer * int256(pct)) / 100, st, ut, air)
        );
    }

    /// Pull exactly as RepinSepolia does (RepinCore.pull through PoolSwapTest) and verify the result
    /// with checks that do not use RepinCore's own post-check: FixturePrice + plain bps arithmetic.
    function _pullAndVerify(Market memory m) internal returns (uint256 spent, BalanceDelta d) {
        RepinCore.Plan memory p = RepinCore.read(m.hook, address(m.adapter), THRESHOLD);
        require(p.pull, "nothing to pull");
        PoolSwapTest t = new PoolSwapTest(IPoolManager(poolManager));
        address tin = RepinCore.inputToken(p);
        IForkToken(tin).mint(address(this), CAP);
        ERC20(tin).approve(address(t), CAP);
        uint256 balBefore = ERC20(tin).balanceOf(address(this));
        d = RepinCore.pull(t, p, CAP);
        spent = balBefore - ERC20(tin).balanceOf(address(this));

        (uint160 sp,,,) = StateLibrary.getSlot0(IPoolManager(poolManager), m.key.toId());
        require(sp == p.target, "pool did not stop exactly at the oracle target");
        uint256 o18 = _feedPrice18(); // the (mocked) feed, straight from latestRoundData
        require(o18 == p.oracle18, "oracle read differs from the feed");
        uint256 pool18 = FixturePrice.canonicalPrice18(m.wethIs0, sp);
        uint256 diff = pool18 > o18 ? pool18 - o18 : o18 - pool18;
        require(diff * 10_000 <= THRESHOLD * o18, "pool not within 20 bps of the oracle");
        require(diff * 1_000_000 <= o18, "pool not within 0.01 bp (floor error only)");
        RepinCore.postCheck(m.hook, p); // and RepinCore's own check agrees
        require(!RepinCore.read(m.hook, address(m.adapter), THRESHOLD).pull, "plan still says pull");
    }

    /// Adapter + mined hook for the real feed and the mock tokens, NO pool: a new hook address makes a new PoolKey.
    function _bareMarket() internal returns (Market memory m) {
        m.adapter = new Adapter(feed, 8, MAX_AGE, address(weth), address(usdc));
        (address predicted, bytes32 salt) = _mineHook(
            abi.encodePacked(
                type(LiqSentryHook).creationCode,
                abi.encode(
                    IPoolManager(poolManager),
                    IPriceOracle(address(m.adapter)),
                    address(weth),
                    address(usdc),
                    SPACING,
                    MAX_AGE,
                    MAX_DEV
                )
            )
        );
        m.hook = new LiqSentryHook{salt: salt}(
            IPoolManager(poolManager),
            IPriceOracle(address(m.adapter)),
            address(weth),
            address(usdc),
            SPACING,
            MAX_AGE,
            MAX_DEV
        );
        require(address(m.hook) == predicted, "hook address != mined address");
        m.wethIs0 = address(weth) < address(usdc);
        m.key = PoolKey(
            Currency.wrap(m.wethIs0 ? address(weth) : address(usdc)),
            Currency.wrap(m.wethIs0 ? address(usdc) : address(weth)),
            LPFeeLibrary.DYNAMIC_FEE_FLAG,
            SPACING,
            IHooks(address(m.hook))
        );
    }

    /// Bare market whose pool is initialised at `sqrtP` with a position of `liq` around that price.
    function _thinMarket(uint160 sqrtP, uint128 liq) internal returns (Market memory m) {
        m = _bareMarket();
        int24 t = TickMath.getTickAtSqrtPrice(sqrtP) - HALF_WIDTH;
        int24 r = t % SPACING;
        if (r < 0) r += SPACING;
        int24 lower = t - r;
        int24 upper = lower + 2 * HALF_WIDTH;
        uint256 max0 =
            SqrtPriceMath.getAmount0Delta(sqrtP, TickMath.getSqrtPriceAtTick(upper), liq, true);
        uint256 max1 =
            SqrtPriceMath.getAmount1Delta(TickMath.getSqrtPriceAtTick(lower), sqrtP, liq, true);
        address c0 = Currency.unwrap(m.key.currency0);
        address c1 = Currency.unwrap(m.key.currency1);
        IForkToken(c0).mint(address(this), max0 + 1);
        IForkToken(c1).mint(address(this), max1 + 1);
        _permit(c0, posm, max0 + 1);
        _permit(c1, posm, max1 + 1);

        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(
            m.key,
            lower,
            upper,
            uint256(liq),
            SafeCast.toUint128(max0 + 1),
            SafeCast.toUint128(max1 + 1),
            address(this),
            bytes("")
        );
        params[1] = abi.encode(m.key.currency0, m.key.currency1);
        bytes memory unlockData = abi.encode(
            abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR)), params
        );
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(IPoolInitializer_v4.initializePool, (m.key, sqrtP));
        calls[1] = abi.encodeCall(
            IPositionManager.modifyLiquidities, (unlockData, block.timestamp + 3600)
        );
        IPositionManager(posm).multicall(calls);
    }

    function _say(string memory s) private view {
        (bool ok,) = CONSOLE.staticcall(abi.encodeWithSignature("log(string)", s));
        ok; // logging is best effort
    }
}

/// @notice Script entry: `forge script script/sepolia/ForkCheckRepin.s.sol:ForkCheckRepin --sig "run(uint256)" <1..5>`.
/// @dev Thin on purpose (see ForkCheckMaxAge): the work happens in `RepinForkHarness`. No broadcast.
contract ForkCheckRepin {
    function run(uint256 which) external {
        new RepinForkHarness().execRepin(which);
    }
}
