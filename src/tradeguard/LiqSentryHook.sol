// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {
    BeforeSwapDelta,
    BeforeSwapDeltaLibrary
} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";
import {PriceMath} from "./libraries/PriceMath.sol";
import {DeviationMath} from "./libraries/DeviationMath.sol";

interface IERC20Decimals {
    function decimals() external view returns (uint8);
}

/// @title LiqSentryHook — TradeGuard v1, beforeSwap only (ADR-0002 option A; ACCEPTED by the
///        Owner 18/11/2026 for the P4/Anvil scope only, its P7 part is still PROPOSED)
/// @notice For ONE WETH/quote pool with a dynamic LP fee, before every swap:
///           1. caller must be the PoolManager            (NotPoolManager)
///           2. the full PoolKey must be the configured one (UnsupportedPool)
///           3. the oracle must return a valid, fresh price  (adapter's typed errors, fail-closed)
///           4. outside maxDeviationBps only the initially-improving direction may trade
///              (WorseningSwapBlocked)
///           5. a spot OUTSIDE the bounded math domain does not revert (TH-025 fix, option A):
///              its deviation saturates (beyond every threshold), so only the improving
///              direction trades (improving fee, 10 bps); PriceDomainUnsupported only if the
///              reference does not lie strictly on the inner side of the domain edge
///           6. the LP fee comes from the PRE-swap state (F-02: an initially-improving swap pays
///              10 bps at any deviation, any other allowed swap the deviation tier) and is
///              returned with OVERRIDE_FEE_FLAG on EVERY allowed path (stored fee is 0).
/// @dev What this hook does NOT do (documented limits, Master Spec §6.8.5 / TH-021 / TH-049):
///      - it never sees the post-swap price, so a large "improving" swap may overshoot the oracle;
///      - it checks each swap on its own: one transaction with several swaps (step back inside M
///        with an improving swap, then sell) can trade a worsening amount beyond M and avoid the
///        30 bps tier (R2-L1/R2-L2, accepted limit, Master Spec TH-049);
///      - it does not gate initialize / add / remove liquidity / donate: LP exits never depend on
///        the oracle, and a front-run initialize can pin the one PoolKey at a bad price (R2-L3);
///      - it holds no tokens, returns a zero delta, has no owner, no setter, no upgrade path.
///      Written for this project against the pinned IHooks (no BaseHook exists in the pinned
///      v4-periphery; caller check follows peri/base/ImmutableState.sol:14-20).
contract LiqSentryHook is IHooks {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    error NotPoolManager();
    error HookNotImplemented();
    error UnsupportedPool();
    error WorseningSwapBlocked(uint256 poolPrice18, uint256 oraclePrice18);
    error InvalidHookConfig();
    error OracleOrientationMismatch(address base, address quote);

    IPoolManager public immutable poolManager;
    IPriceOracle public immutable oracle;
    address public immutable weth;
    address public immutable quoteToken;
    bool public immutable wethIsCurrency0;
    int24 public immutable tickSpacing;
    uint256 public immutable maxAge;
    uint256 public immutable maxDeviationBps;
    /// @dev 10^(18 + wethDecimals - quoteDecimals), see PriceMath.scaleFor.
    uint256 public immutable priceScale;
    /// @dev PriceMath.outsideBounds for this orientation (TH-025 saturation side certainty).
    uint256 public immutable aboveFloor18;
    uint256 public immutable belowScale;

    constructor(
        IPoolManager poolManager_,
        IPriceOracle oracle_,
        address weth_,
        address quoteToken_,
        int24 tickSpacing_,
        uint256 maxAge_,
        uint256 maxDeviationBps_
    ) {
        if (
            address(poolManager_) == address(0) || address(oracle_) == address(0)
                || weth_ == address(0) || quoteToken_ == address(0) || weth_ == quoteToken_
                || tickSpacing_ < TickMath.MIN_TICK_SPACING
                || tickSpacing_ > TickMath.MAX_TICK_SPACING || maxAge_ == 0 || maxDeviationBps_ == 0
                || maxDeviationBps_ > DeviationMath.BPS
        ) revert InvalidHookConfig();
        // Orientation: the oracle must quote `quoteToken` per one WETH, not the inverse (TH-017).
        if (oracle_.baseToken() != weth_ || oracle_.quoteToken() != quoteToken_) {
            revert OracleOrientationMismatch(oracle_.baseToken(), oracle_.quoteToken());
        }
        poolManager = poolManager_;
        oracle = oracle_;
        weth = weth_;
        quoteToken = quoteToken_;
        wethIsCurrency0 = weth_ < quoteToken_;
        tickSpacing = tickSpacing_;
        maxAge = maxAge_;
        maxDeviationBps = maxDeviationBps_;
        uint256 scale = PriceMath.scaleFor(
            IERC20Decimals(weth_).decimals(), IERC20Decimals(quoteToken_).decimals()
        );
        priceScale = scale;
        (aboveFloor18, belowScale) = PriceMath.outsideBounds(weth_ < quoteToken_, scale);
        // The deployed address must encode EXACTLY beforeSwap (0x0080) in its low 14 bits;
        // any other permission bit (incl. return-delta flags) makes deployment revert.
        Hooks.validateHookPermissions(IHooks(address(this)), getHookPermissions());
    }

    /// @notice beforeSwap only. Every other permission, including all return-delta flags, is off.
    function getHookPermissions() public pure returns (Hooks.Permissions memory p) {
        p.beforeSwap = true;
    }

    /// @notice The one PoolKey this hook serves: sorted pair, DYNAMIC fee, spacing, this hook.
    function supportedKey() public view returns (PoolKey memory key) {
        (address c0, address c1) = wethIsCurrency0 ? (weth, quoteToken) : (quoteToken, weth);
        key = PoolKey({
            currency0: Currency.wrap(c0),
            currency1: Currency.wrap(c1),
            fee: LPFeeLibrary.DYNAMIC_FEE_FLAG,
            tickSpacing: tickSpacing,
            hooks: IHooks(address(this))
        });
    }

    /// @inheritdoc IHooks
    /// @dev `sender` is the address that called PoolManager.swap — through UniversalRouter it is
    ///      the ROUTER, not the trader's wallet (verified Master Spec §8.2.4 #3b). It is therefore
    ///      deliberately unused: no permission, allowlist or fee decision depends on it.
    ///      Declared `view`: the hook cannot write state, so it has nothing to corrupt on reentry.
    function beforeSwap(
        address, /* sender: router/periphery, NOT the trader — intentionally ignored */
        PoolKey calldata key,
        SwapParams calldata params,
        bytes calldata /* hookData: ignored, no caller-supplied input reaches the policy */
    )
        external
        view
        override
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        if (!_isSupported(key)) revert UnsupportedPool();

        // Fail-closed: any oracle problem reverts here, the swap does not happen.
        (uint256 o18,) = oracle.latestPrice18(maxAge);
        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(key.toId());
        // Never reverts on an out-of-domain spot (TH-025): saturated side + sentinel p18.
        (PriceMath.Domain d, uint256 p18) =
            PriceMath.canonicalPrice18Saturating(sqrtPriceX96, wethIsCurrency0, priceScale);

        bool decreases = DeviationMath.decreasesCanonical(wethIsCurrency0, params.zeroForOne);
        (DeviationMath.Outcome outcome, uint24 lpFee) =
            DeviationMath.decide(d, p18, o18, maxDeviationBps, decreases, aboveFloor18, belowScale);
        if (outcome == DeviationMath.Outcome.Worsening) revert WorseningSwapBlocked(p18, o18);
        if (outcome == DeviationMath.Outcome.SideUncertain) {
            revert PriceMath.PriceDomainUnsupported(sqrtPriceX96);
        }
        // Single exit: every allowed path (inside or saturated) returns the flagged fee.
        return (
            IHooks.beforeSwap.selector,
            BeforeSwapDeltaLibrary.ZERO_DELTA,
            lpFee | LPFeeLibrary.OVERRIDE_FEE_FLAG
        );
    }

    function _isSupported(PoolKey calldata key) private view returns (bool) {
        (address c0, address c1) = wethIsCurrency0 ? (weth, quoteToken) : (quoteToken, weth);
        return Currency.unwrap(key.currency0) == c0 && Currency.unwrap(key.currency1) == c1
            && key.fee == LPFeeLibrary.DYNAMIC_FEE_FLAG && key.tickSpacing == tickSpacing
            && address(key.hooks) == address(this);
    }

    // ------------------------------------------------------------------ disabled callbacks
    // The manager never calls these (their address bits are 0); a direct call reverts.

    function beforeInitialize(address, PoolKey calldata, uint160)
        external
        pure
        override
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterInitialize(address, PoolKey calldata, uint160, int24)
        external
        pure
        override
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function beforeAddLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        bytes calldata
    ) external pure override returns (bytes4) {
        revert HookNotImplemented();
    }

    function afterAddLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure override returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function beforeRemoveLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        bytes calldata
    ) external pure override returns (bytes4) {
        revert HookNotImplemented();
    }

    function afterRemoveLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure override returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function afterSwap(address, PoolKey calldata, SwapParams calldata, BalanceDelta, bytes calldata)
        external
        pure
        override
        returns (bytes4, int128)
    {
        revert HookNotImplemented();
    }

    function beforeDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        external
        pure
        override
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        external
        pure
        override
        returns (bytes4)
    {
        revert HookNotImplemented();
    }
}
