// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductPool} from "../../src/lab/ConstantProductPool.sol";
import {ConstantProductMath} from "../../src/lab/ConstantProductMath.sol";
import {MockLabToken} from "./helpers/MockLabToken.sol";

interface LabVm {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }
    function warp(uint256 timestamp) external;
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
}

contract BootstrapCaller {
    function attempt(ConstantProductPool pool) external {
        pool.bootstrap(1, 1);
    }
}

contract ConstantProductPoolTest {
    LabVm private constant vm = LabVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant M = type(uint112).max;
    MockLabToken private t0;
    MockLabToken private t1;
    ConstantProductPool private pool;
    address private constant RECIPIENT = address(0xbeef);

    function setUp() public {
        vm.warp(1000);
        t0 = new MockLabToken(18);
        t1 = new MockLabToken(6);
        t0.mint(address(this), 10_000_000);
        t1.mint(address(this), 10_000_000);
        pool = fresh(30);
    }

    function fresh(uint256 fee) private returns (ConstantProductPool p) {
        p = new ConstantProductPool(address(t0), address(t1), fee);
        t0.approve(address(p), type(uint256).max);
        t1.approve(address(p), type(uint256).max);
    }

    function seed() private {
        pool.bootstrap(1_000_000, 1_000_000);
    }

    function testBootstrapOnceAndBalances() public {
        seed();
        assert(pool.bootstrapped() && pool.reserve0() == 1_000_000 && pool.reserve1() == 1_000_000);
        assert(t0.balanceOf(address(pool)) == pool.reserve0());
        expect(
            address(pool),
            abi.encodeCall(pool.bootstrap, (1, 1)),
            ConstantProductPool.AlreadyBootstrapped.selector
        );
    }

    function testBootstrapAuthority() public {
        BootstrapCaller other = new BootstrapCaller();
        expect(
            address(other),
            abi.encodeCall(other.attempt, (pool)),
            ConstantProductPool.Unauthorized.selector
        );
        assert(!pool.bootstrapped());
    }

    function testInvalidPairAndFee() public {
        rejectPair(address(0), address(t1));
        rejectPair(address(t0), address(t0));
        rejectPair(address(0x1234), address(t1));
        try new ConstantProductPool(address(t0), address(t1), 10_000) {
            revert("accepted fee");
        } catch (bytes memory data) {
            assert(
                keccak256(data)
                    == keccak256(abi.encodeWithSelector(ConstantProductPool.InvalidFee.selector))
            );
        }
    }

    function rejectPair(address a, address b) private {
        try new ConstantProductPool(a, b, 30) {
            revert("accepted pair");
        } catch (bytes memory data) {
            assert(
                keccak256(data)
                    == keccak256(abi.encodeWithSelector(ConstantProductPool.InvalidPair.selector))
            );
        }
    }

    function testBootstrapDomainsAndFailedSecondTransferAtomicity() public {
        expect(
            address(pool),
            abi.encodeCall(pool.bootstrap, (0, 1)),
            ConstantProductMath.ZeroReserve.selector
        );
        expect(
            address(pool),
            abi.encodeCall(pool.bootstrap, (M + 1, 1)),
            ConstantProductMath.ReserveOutOfRange.selector
        );
        t1.configure(false, true, false, false, false);
        uint256 before = t0.balanceOf(address(this));
        expect(
            address(pool),
            abi.encodeCall(pool.bootstrap, (100, 100)),
            ConstantProductPool.TransferFailed.selector
        );
        assert(t0.balanceOf(address(this)) == before && t0.balanceOf(address(pool)) == 0);
        assert(!pool.bootstrapped() && pool.reserve0() == 0 && pool.reserve1() == 0);
    }

    function testBootstrapRejectsTaxAndPreservesDonations() public {
        assert(t0.transfer(address(pool), 7));
        t1.configure(false, false, false, false, true);
        expect(
            address(pool),
            abi.encodeCall(pool.bootstrap, (100, 100)),
            ConstantProductPool.BalanceMismatch.selector
        );
        t1.configure(false, false, false, false, false);
        seed();
        (uint256 a, uint256 b) = pool.surplus();
        assert(a == 7 && b == 0 && pool.reserve0() == 1_000_000);
    }

    function testSwapZeroForOneExactDeltasAndFeeRetention() public {
        seed();
        uint256 before = t0.balanceOf(address(this));
        uint256 out = pool.swapExactInput(address(t0), 10_000, 9871, RECIPIENT, block.timestamp);
        assert(out == 9871 && pool.reserve0() == 1_010_000 && pool.reserve1() == 990_129);
        assert(t0.balanceOf(address(this)) == before - 10_000 && t1.balanceOf(RECIPIENT) == out);
        assert(pool.reserve0() * pool.reserve1() == 1_000_030_290_000);
        reconcile();
    }

    function testSwapOneForZeroAndSelfRecipient() public {
        seed();
        uint256 before = t0.balanceOf(address(this));
        assert(
            pool.swapExactInput(address(t1), 10_000, 9871, address(this), block.timestamp) == 9871
        );
        assert(t0.balanceOf(address(this)) == before + 9871);
        assert(pool.reserve1() == 1_010_000 && pool.reserve0() == 990_129);
        reconcile();
    }

    function testRejectUninitializedAndWrongToken() public {
        failSwap(address(t0), 1, 0, RECIPIENT, 1000, ConstantProductPool.NotBootstrapped.selector);
        seed();
        failSwap(address(0x1234), 1, 0, RECIPIENT, 1000, ConstantProductPool.InvalidToken.selector);
    }

    function testInvalidRecipientAndExpiredDeadline() public {
        seed();
        failSwap(address(t0), 1, 0, address(0), 1000, ConstantProductPool.InvalidRecipient.selector);
        failSwap(
            address(t0), 1, 0, address(pool), 1000, ConstantProductPool.InvalidRecipient.selector
        );
        failSwap(address(t0), 10_000, 0, RECIPIENT, 999, ConstantProductPool.Expired.selector);
        assert(pool.reserve0() == 1_000_000 && t1.balanceOf(RECIPIENT) == 0);
    }

    function testSlippageAtomicity() public {
        seed();
        uint256 before = t0.balanceOf(address(this));
        failSwap(
            address(t0),
            10_000,
            9872,
            RECIPIENT,
            1000,
            ConstantProductMath.SlippageExceeded.selector
        );
        assert(t0.balanceOf(address(this)) == before && pool.reserve0() == 1_000_000);
        reconcile();
    }

    function testZeroInputAndDustOutput() public {
        pool.bootstrap(1000, 1);
        failSwap(address(t0), 0, 0, RECIPIENT, 1000, ConstantProductMath.ZeroAmount.selector);
        failSwap(address(t0), 1, 0, RECIPIENT, 1000, ConstantProductMath.ZeroOutput.selector);
        failSwap(address(t0), M, 0, RECIPIENT, 1000, ConstantProductMath.InputOutOfRange.selector);
        assert(pool.reserve0() == 1000 && pool.reserve1() == 1);
    }

    function testInsufficientAllowanceAndBalanceAtomicity() public {
        seed();
        t0.approve(address(pool), 0);
        failSwap(
            address(t0), 10_000, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector
        );
        t0.approve(address(pool), type(uint256).max);
        uint256 own = t0.balanceOf(address(this));
        failSwap(
            address(t0), own + 1, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector
        );
        assert(t0.balanceOf(address(this)) == own && t1.balanceOf(RECIPIENT) == 0);
        reconcile();
    }

    function testFalseInputAndRevertingInputTransfers() public {
        seed();
        t0.configure(false, true, false, false, false);
        failSwap(address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector);
        t0.configure(false, false, true, false, false);
        failSwap(address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector);
        assert(pool.reserve0() == 1_000_000);
        reconcile();
    }

    function testOutputFailureRollsBackInputAndAllowance() public {
        seed();
        t0.approve(address(pool), 10_000);
        uint256 own = t0.balanceOf(address(this));
        t1.configure(true, false, false, false, false);
        failSwap(
            address(t0), 10_000, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector
        );
        assert(
            t0.balanceOf(address(this)) == own
                && t0.allowance(address(this), address(pool)) == 10_000
        );
        assert(t1.balanceOf(RECIPIENT) == 0);
        reconcile();
    }

    function testNoReturnTokenWithExactDeltasSupported() public {
        t0.configure(false, false, false, true, false);
        t1.configure(false, false, false, true, false);
        seed();
        assert(pool.swapExactInput(address(t0), 1000, 0, RECIPIENT, 1000) > 0);
        reconcile();
    }

    function testInputAndOutputTransferTaxRejected() public {
        seed();
        t0.configure(false, false, false, false, true);
        failSwap(
            address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.BalanceMismatch.selector
        );
        t0.configure(false, false, false, false, false);
        t1.configure(false, false, false, false, true);
        failSwap(
            address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.BalanceMismatch.selector
        );
        assert(pool.reserve0() == 1_000_000 && t1.balanceOf(RECIPIENT) == 0);
        reconcile();
    }

    function testDonationStaysSurplusAcrossSwap() public {
        seed();
        assert(t0.transfer(address(pool), 123));
        assert(t1.transfer(address(pool), 456));
        uint256 out = pool.swapExactInput(address(t0), 10_000, 9871, RECIPIENT, 1000);
        assert(out == 9871);
        (uint256 a, uint256 b) = pool.surplus();
        assert(a == 123 && b == 456);
        assert(t0.balanceOf(address(pool)) == pool.reserve0() + a);
        assert(t1.balanceOf(address(pool)) == pool.reserve1() + b);
    }

    function testBalanceDeficitFailsClosed() public {
        seed();
        t1.burn(address(pool), 1);
        failSwap(
            address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.BalanceMismatch.selector
        );
        assert(pool.reserve0() == 1_000_000 && pool.reserve1() == 1_000_000);
    }

    function testReentrantInputAndOutputCallbacksBlocked() public {
        seed();
        t0.configureCallback(address(pool), false);
        t1.configureCallback(address(pool), false);
        pool.swapExactInput(address(t0), 1000, 0, RECIPIENT, 1000);
        assert(
            t0.callbackError()
                    == keccak256(abi.encodeWithSelector(ConstantProductPool.Reentrancy.selector))
                && t0.callbackCount() == 1
        );
        assert(
            t1.callbackError()
                    == keccak256(abi.encodeWithSelector(ConstantProductPool.Reentrancy.selector))
                && t1.callbackCount() == 1
        );
        reconcile();
    }

    function testPropagatedReentryAtomicityAndLockRecovery() public {
        seed();
        t1.configureCallback(address(pool), true);
        failSwap(address(t0), 1000, 0, RECIPIENT, 1000, ConstantProductPool.TransferFailed.selector);
        assert(pool.reserve0() == 1_000_000 && t1.callbackCount() == 0);
        t1.configureCallback(address(0), false);
        pool.swapExactInput(address(t0), 1000, 0, RECIPIENT, 1000);
        reconcile();
    }

    function testBootstrapReentryBlocked() public {
        t0.configureCallback(address(pool), false);
        seed();
        assert(
            t0.callbackError()
                == keccak256(abi.encodeWithSelector(ConstantProductPool.Reentrancy.selector))
        );
        reconcile();
    }

    function testExtremeValidReservesAndExhaustionPrevention() public {
        t0.mint(address(this), M);
        t1.mint(address(this), M);
        pool = fresh(0);
        pool.bootstrap(1, M);
        assert(pool.swapExactInput(address(t0), M - 1, M - 1, RECIPIENT, 1000) == M - 1);
        assert(pool.reserve0() == M && pool.reserve1() == 1);
        failSwap(address(t0), 1, 0, RECIPIENT, 1000, ConstantProductMath.InputOutOfRange.selector);
        reconcile();
    }

    function testSwapEventContainsActualAmounts() public {
        seed();
        vm.recordLogs();
        uint256 out = pool.swapExactInput(address(t0), 1000, 0, RECIPIENT, 1000);
        LabVm.Log[] memory logs = vm.getRecordedLogs();
        bool found;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(pool)) {
                assert(
                    logs[i].topics[0] == keccak256("Swap(address,address,address,uint256,uint256)")
                );
                (uint256 input, uint256 output) = abi.decode(logs[i].data, (uint256, uint256));
                assert(input == 1000 && output == out);
                found = true;
            }
        }
        assert(found);
    }

    function testRepeatedSequentialSwaps() public {
        seed();
        uint256 initial0 = t0.balanceOf(address(this));
        uint256 initial1 = t1.balanceOf(address(this));
        for (uint256 i; i < 20; ++i) {
            uint256 k = pool.reserve0() * pool.reserve1();
            pool.swapExactInput(
                i % 2 == 0 ? address(t0) : address(t1), 1000, 0, address(this), 1000
            );
            assert(pool.reserve0() * pool.reserve1() >= k);
            reconcile();
        }
        assert(t0.balanceOf(address(this)) + pool.reserve0() == initial0 + 1_000_000);
        assert(t1.balanceOf(address(this)) + pool.reserve1() == initial1 + 1_000_000);
    }

    function testFuzzSwapConservation(uint64 rawInput, bool reverse) public {
        seed();
        uint256 input = 2 + uint256(rawInput) % 100_000;
        MockLabToken incoming = reverse ? t1 : t0;
        MockLabToken outgoing = reverse ? t0 : t1;
        uint256 before = incoming.balanceOf(address(this));
        uint256 out = pool.swapExactInput(address(incoming), input, 0, RECIPIENT, 1000);
        assert(
            incoming.balanceOf(address(this)) == before - input
                && outgoing.balanceOf(RECIPIENT) == out
        );
        assert((reverse ? pool.reserve1() : pool.reserve0()) == 1_000_000 + input);
        assert((reverse ? pool.reserve0() : pool.reserve1()) == 1_000_000 - out);
        assert(pool.reserve0() * pool.reserve1() >= 1_000_000_000_000);
        reconcile();
    }

    function testFuzzLargerInputNondecreasingOutput(uint32 rawInput, uint32 extra) public {
        seed();
        ConstantProductPool other = fresh(30);
        other.bootstrap(1_000_000, 1_000_000);
        uint256 a = 2 + uint256(rawInput) % 100_000;
        uint256 b = a + uint256(extra) % 100_000;
        uint256 outA = pool.swapExactInput(address(t0), a, 0, RECIPIENT, 1000);
        uint256 outB = other.swapExactInput(address(t0), b, 0, RECIPIENT, 1000);
        assert(outB >= outA);
        assert(
            t0.balanceOf(address(other)) == other.reserve0()
                && t1.balanceOf(address(other)) == other.reserve1()
        );
    }

    function reconcile() private view {
        assert(
            t0.balanceOf(address(pool)) == pool.reserve0()
                && t1.balanceOf(address(pool)) == pool.reserve1()
        );
    }

    function failSwap(
        address token,
        uint256 input,
        uint256 minimum,
        address recipient,
        uint256 deadline,
        bytes4 errorSelector
    ) private {
        expect(
            address(pool),
            abi.encodeCall(pool.swapExactInput, (token, input, minimum, recipient, deadline)),
            errorSelector
        );
    }

    function expect(address target, bytes memory data, bytes4 selector) private {
        (bool ok, bytes memory returned) = target.call(data);
        assert(!ok && keccak256(returned) == keccak256(abi.encodeWithSelector(selector)));
    }
}
