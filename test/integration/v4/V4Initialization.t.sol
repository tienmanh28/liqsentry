// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Pool} from "@uniswap/v4-core/src/libraries/Pool.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {StateView} from "@uniswap/v4-periphery/src/lens/StateView.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {PositionDescriptor} from "@uniswap/v4-periphery/src/PositionDescriptor.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";
import {MockUSDC} from "./helpers/MockUSDC.sol";
import {FixturePrice} from "./helpers/FixturePrice.sol";

interface V4Vm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
    function getCode(string calldata artifact) external view returns (bytes memory);
    function deal(address account, uint256 amount) external;
}

contract V4InitializationTest {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    V4Vm private constant vm = V4Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint24 private constant FEE = 3000; // 0.30%, 30 bps in v4 hundredths-of-a-bip units.
    PoolManager private manager;
    StateView private reader;
    WETH private weth;
    MockUSDC private below;
    MockUSDC private above;

    function setUp() public {
        manager = new PoolManager(address(this));
        reader = new StateView(IPoolManager(address(manager)));
        weth = new WETH();
        below = deployUSDC(true);
        above = deployUSDC(false);
    }

    receive() external payable {}

    function deployUSDC(bool lower) private returns (MockUSDC) {
        bytes32 codeHash = keccak256(type(MockUSDC).creationCode);
        for (uint256 salt; salt < 4096; ++salt) {
            address predicted = address(
                uint160(
                    uint256(
                        keccak256(
                            abi.encodePacked(bytes1(0xff), address(this), bytes32(salt), codeHash)
                        )
                    )
                )
            );
            if (lower ? predicted < address(weth) : predicted > address(weth)) {
                MockUSDC token = new MockUSDC{salt: bytes32(salt)}();
                assert(address(token) == predicted);
                return token;
            }
        }
        revert("unable to find actual token ordering");
    }

    function keyFor(bool wethIs0) private view returns (PoolKey memory key) {
        address usdc = address(wethIs0 ? above : below);
        key = PoolKey(
            Currency.wrap(wethIs0 ? address(weth) : usdc),
            Currency.wrap(wethIs0 ? usdc : address(weth)),
            FEE,
            60,
            IHooks(address(0))
        );
        assert(Currency.unwrap(key.currency0) < Currency.unwrap(key.currency1));
    }

    function verifyState(PoolKey memory key, uint160 expectedPrice, int24 expectedTick)
        private
        view
    {
        PoolId id = key.toId();
        (uint160 price, int24 tick, uint24 protocol, uint24 lp) = reader.getSlot0(id);
        assert(price == expectedPrice && tick == expectedTick && protocol == 0 && lp == key.fee);
        (uint160 direct, int24 dtick, uint24 dp, uint24 dl) =
            IPoolManager(address(manager)).getSlot0(id);
        assert(direct == price && dtick == tick && dp == protocol && dl == lp);
        assert(reader.getLiquidity(id) == 0);
        (uint256 growth0, uint256 growth1) = reader.getFeeGrowthGlobals(id);
        assert(growth0 == 0 && growth1 == 0);
        assert(
            weth.balanceOf(address(manager)) == 0 && below.balanceOf(address(manager)) == 0
                && above.balanceOf(address(manager)) == 0
        );
        assert(TickMath.getSqrtPriceAtTick(tick) <= price);
        if (tick < TickMath.MAX_TICK) assert(TickMath.getSqrtPriceAtTick(tick + 1) > price);
    }

    function initializeAndVerify(bool wethIs0, uint256 usdcPerWeth) private {
        PoolKey memory key = keyFor(wethIs0);
        uint160 price = FixturePrice.encode(wethIs0, usdcPerWeth);
        PoolId id = key.toId();
        (uint160 beforePrice,,,) = reader.getSlot0(id);
        assert(beforePrice == 0);
        vm.recordLogs();
        int24 tick = manager.initialize(key, price);
        V4Vm.Log[] memory logs = vm.getRecordedLogs();
        assert(logs.length == 1 && logs[0].emitter == address(manager));
        assert(logs[0].topics.length == 4);
        assert(
            logs[0].topics[0]
                == keccak256(
                    "Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)"
                )
        );
        assert(logs[0].topics[1] == PoolId.unwrap(id));
        assert(address(uint160(uint256(logs[0].topics[2]))) == Currency.unwrap(key.currency0));
        assert(address(uint160(uint256(logs[0].topics[3]))) == Currency.unwrap(key.currency1));
        (uint24 fee, int24 spacing, address hook, uint160 actual, int24 loggedTick) =
            abi.decode(logs[0].data, (uint24, int24, address, uint160, int24));
        assert(
            fee == FEE && spacing == 60 && hook == address(0) && actual == price
                && loggedTick == tick
        );
        verifyState(key, price, tick);
        provePrice(wethIs0, usdcPerWeth, price);
    }

    function provePrice(bool wethIs0, uint256 target, uint160 price) private pure {
        (uint256 a0, uint256 a1) = FixturePrice.rawAmounts(wethIs0, target);
        uint256 s = price;
        uint256 numerator = a1 * (uint256(1) << 192);
        // Exact rational floor witness, independent of the Newton initializer.
        assert(s * s * a0 <= numerator && (s + 1) * (s + 1) * a0 > numerator);
        uint256 canonical = FixturePrice.canonicalPrice18(wethIs0, price);
        uint256 desired = target * 1e18;
        if (wethIs0) assert(canonical <= desired && desired - canonical <= 1);
        else assert(canonical >= desired && canonical - desired <= 1);
    }

    function testInitializeBothActualTokenOrderingsAndEvents() public {
        initializeAndVerify(true, 3000);
        initializeAndVerify(false, 3000);
    }

    function testPoolIdUsesAllFiveAbiEncodedFields() public view {
        PoolKey memory key = keyFor(true);
        bytes32 independent = keccak256(
            abi.encode(
                Currency.unwrap(key.currency0),
                Currency.unwrap(key.currency1),
                key.fee,
                key.tickSpacing,
                address(key.hooks)
            )
        );
        assert(PoolId.unwrap(key.toId()) == independent);
        assert(
            independent
                != keccak256(
                    abi.encodePacked(
                        Currency.unwrap(key.currency0),
                        Currency.unwrap(key.currency1),
                        key.fee,
                        key.tickSpacing,
                        address(key.hooks)
                    )
                )
        );
        key.fee = 500;
        assert(PoolId.unwrap(key.toId()) != independent);
        key = keyFor(true);
        key.tickSpacing = 10;
        assert(PoolId.unwrap(key.toId()) != independent);
        key = keyFor(true);
        key.hooks = IHooks(address(0x80));
        assert(PoolId.unwrap(key.toId()) != independent);
        assert(PoolId.unwrap(keyFor(false).toId()) != independent);
    }

    function reject(PoolKey memory key, uint160 price, bytes memory expected) private {
        PoolId id = key.toId();
        (uint160 beforePrice, int24 beforeTick, uint24 beforeProtocol, uint24 beforeFee) =
            reader.getSlot0(id);
        (bool ok, bytes memory reason) =
            address(manager).call(abi.encodeCall(manager.initialize, (key, price)));
        assert(!ok && keccak256(reason) == keccak256(expected));
        (uint160 afterPrice, int24 afterTick, uint24 afterProtocol, uint24 afterFee) =
            reader.getSlot0(id);
        assert(
            afterPrice == beforePrice && afterTick == beforeTick && afterProtocol == beforeProtocol
                && afterFee == beforeFee
        );
        assert(reader.getLiquidity(id) == 0);
    }

    function testReversedAndEqualCurrencyRejection() public {
        PoolKey memory key = keyFor(true);
        (key.currency0, key.currency1) = (key.currency1, key.currency0);
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(
                IPoolManager.CurrenciesOutOfOrderOrEqual.selector,
                Currency.unwrap(key.currency0),
                Currency.unwrap(key.currency1)
            )
        );
        key.currency1 = key.currency0;
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(
                IPoolManager.CurrenciesOutOfOrderOrEqual.selector,
                Currency.unwrap(key.currency0),
                Currency.unwrap(key.currency1)
            )
        );
    }

    function testTickSpacingRejectionAndValidBoundaries() public {
        PoolKey memory key = keyFor(true);
        key.tickSpacing = 0;
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(IPoolManager.TickSpacingTooSmall.selector, int24(0))
        );
        key.tickSpacing = -1;
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(IPoolManager.TickSpacingTooSmall.selector, int24(-1))
        );
        key.tickSpacing = 32768;
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(IPoolManager.TickSpacingTooLarge.selector, int24(32768))
        );
        key.tickSpacing = 1;
        int24 tick = manager.initialize(key, 1 << 96);
        verifyState(key, 1 << 96, tick);
        key.tickSpacing = 32767;
        tick = manager.initialize(key, 1 << 96);
        verifyState(key, 1 << 96, tick);
    }

    function testInitialPriceBounds() public {
        PoolKey memory key = keyFor(true);
        reject(key, 0, abi.encodeWithSelector(TickMath.InvalidSqrtPrice.selector, uint160(0)));
        reject(
            key,
            TickMath.MIN_SQRT_PRICE - 1,
            abi.encodeWithSelector(TickMath.InvalidSqrtPrice.selector, TickMath.MIN_SQRT_PRICE - 1)
        );
        reject(
            key,
            TickMath.MAX_SQRT_PRICE,
            abi.encodeWithSelector(TickMath.InvalidSqrtPrice.selector, TickMath.MAX_SQRT_PRICE)
        );
        reject(
            key,
            type(uint160).max,
            abi.encodeWithSelector(TickMath.InvalidSqrtPrice.selector, type(uint160).max)
        );
        int24 tick = manager.initialize(key, TickMath.MIN_SQRT_PRICE);
        verifyState(key, TickMath.MIN_SQRT_PRICE, tick);
        key = keyFor(false);
        tick = manager.initialize(key, TickMath.MAX_SQRT_PRICE - 1);
        verifyState(key, TickMath.MAX_SQRT_PRICE - 1, tick);
    }

    function testDuplicateInitializationCannotChangePrice() public {
        PoolKey memory key = keyFor(true);
        uint160 price = FixturePrice.encode(true, 3000);
        int24 tick = manager.initialize(key, price);
        reject(
            key,
            FixturePrice.encode(true, 4000),
            abi.encodeWithSelector(Pool.PoolAlreadyInitialized.selector)
        );
        verifyState(key, price, tick);
    }

    function testStaticFeeUnitsAndInvalidFees() public {
        PoolKey memory key = keyFor(true);
        key.fee = 1000001;
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(LPFeeLibrary.LPFeeTooLarge.selector, uint24(1000001))
        );
        key.fee = 1000000;
        int24 tick = manager.initialize(key, 1 << 96); // Core accepts 100% static LP fee for initialization.
        verifyState(key, 1 << 96, tick);
        key = keyFor(false);
        key.fee = 0;
        tick = manager.initialize(key, 1 << 96);
        verifyState(key, 1 << 96, tick);
    }

    function testNoHookAddressAndDynamicFlagAssumptions() public {
        PoolKey memory key = keyFor(true);
        assert(address(key.hooks) == address(0));
        key.fee = LPFeeLibrary.DYNAMIC_FEE_FLAG;
        reject(key, 1 << 96, abi.encodeWithSelector(Hooks.HookAddressNotValid.selector, address(0)));
        key.fee = FEE; // Nonzero address with NO permission bits.
        key.hooks = IHooks(address(0x4000));
        reject(
            key,
            1 << 96,
            abi.encodeWithSelector(Hooks.HookAddressNotValid.selector, address(0x4000))
        );
    }

    function testActualRuntimeLinksAndTokenFixtures() public {
        assert(address(manager).code.length > 0 && address(manager).code.length <= 24576);
        assert(address(reader).code.length > 0 && address(reader.poolManager()) == address(manager));
        assert(manager.owner() == address(this) && manager.protocolFeeController() == address(0));
        assert(weth.decimals() == 18 && below.decimals() == 6 && above.decimals() == 6);
        assert(address(below) < address(weth) && address(weth) < address(above));
        vm.deal(address(this), 1 ether);
        weth.deposit{value: 1 ether}();
        assert(weth.balanceOf(address(this)) == 1e18 && address(weth).balance == 1 ether);
        weth.withdraw(1 ether);
        assert(weth.balanceOf(address(this)) == 0 && address(weth).balance == 0);
        below.mint(address(this), 3000e6);
        assert(below.balanceOf(address(this)) == 3000e6);
    }

    function testSamePoolIdHasManagerSpecificState() public {
        PoolKey memory key = keyFor(true);
        PoolId id = key.toId();
        PoolManager other = new PoolManager(address(this));
        manager.initialize(key, FixturePrice.encode(true, 3000));
        (uint160 price,,,) = IPoolManager(address(other)).getSlot0(id);
        assert(price == 0);
        other.initialize(key, FixturePrice.encode(true, 4000));
        (price,,,) = IPoolManager(address(other)).getSlot0(id);
        assert(price == FixturePrice.encode(true, 4000));
        (price,,,) = reader.getSlot0(id);
        assert(price == FixturePrice.encode(true, 3000));
    }

    function testPinnedPeripheryArtifactsCompileWithoutDeployment() public view {
        assert(keccak256(bytes(type(PositionManager).name)) == keccak256("PositionManager"));
        assert(keccak256(bytes(type(PositionDescriptor).name)) == keccak256("PositionDescriptor"));
        assert(vm.getCode("PositionManager.sol:PositionManager").length > 0);
        assert(vm.getCode("PositionDescriptor.sol:PositionDescriptor").length > 0);
    }

    function testFuzzPriceOrientationAndDecimalNormalization(uint32 rawPrice) public {
        uint256 target = 1 + uint256(rawPrice) % 1_000_000;
        initializeAndVerify(true, target);
        initializeAndVerify(false, target);
    }
}
