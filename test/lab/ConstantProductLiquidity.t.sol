// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductPool} from "../../src/lab/ConstantProductPool.sol";
import {ConstantProductMath} from "../../src/lab/ConstantProductMath.sol";
import {MockLabToken} from "./helpers/MockLabToken.sol";
import {LabVm} from "./ConstantProductPool.t.sol";

interface LiquidityVm {
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
}

contract ConstantProductLiquidityTest {
    LiquidityVm private constant vm =
        LiquidityVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant M = type(uint112).max;
    address private constant BOB = address(0xb0b);
    address private constant RECIPIENT = address(0xbeef);
    MockLabToken private t0;
    MockLabToken private t1;
    ConstantProductPool private p;

    function setUp() public {
        vm.warp(1000);
        t0 = new MockLabToken(18);
        t1 = new MockLabToken(6);
        t0.mint(address(this), M + 10_000_000);
        t1.mint(address(this), M + 10_000_000);
        t0.mint(BOB, M);
        t1.mint(BOB, M);
        p = new ConstantProductPool(address(t0), address(t1), 30);
        t0.approve(address(p), type(uint256).max);
        t1.approve(address(p), type(uint256).max);
        vm.prank(BOB);
        t0.approve(address(p), type(uint256).max);
        vm.prank(BOB);
        t1.approve(address(p), type(uint256).max);
    }

    function seed() private {
        p.bootstrap(1000, 4000);
    }

    function reconcile(uint256 d0, uint256 d1) private view {
        assert(t0.balanceOf(address(p)) == p.reserve0() + d0);
        assert(t1.balanceOf(address(p)) == p.reserve1() + d1);
        (uint256 s0, uint256 s1) = p.surplus();
        assert(s0 == d0 && s1 == d1);
        assert(p.balanceOf(address(this)) + p.balanceOf(BOB) == p.totalSupply());
        assert(p.reserve0() <= M && p.reserve1() <= M && p.totalSupply() <= M);
    }

    function expect(bytes memory payload, bytes4 selector) private {
        (bool ok, bytes memory data) = address(p).call(payload);
        assert(!ok && keccak256(data) == keccak256(abi.encodeWithSelector(selector)));
    }

    function addCall(uint256 a, uint256 b, uint256 min, address to, uint256 deadline)
        private
        pure
        returns (bytes memory)
    {
        return abi.encodeCall(ConstantProductPool.addLiquidity, (a, b, min, to, deadline));
    }

    function removeCall(uint256 s, uint256 a, uint256 b, address to, uint256 deadline)
        private
        pure
        returns (bytes memory)
    {
        return abi.encodeCall(ConstantProductPool.removeLiquidity, (s, a, b, to, deadline));
    }

    function stateHash() private view returns (bytes32) {
        return keccak256(
            abi.encode(
                p.reserve0(),
                p.reserve1(),
                p.totalSupply(),
                p.balanceOf(address(this)),
                p.balanceOf(BOB),
                t0.balanceOf(address(p)),
                t1.balanceOf(address(p)),
                t0.balanceOf(address(this)),
                t1.balanceOf(address(this)),
                t0.balanceOf(RECIPIENT),
                t1.balanceOf(RECIPIENT),
                t0.allowance(address(this), address(p)),
                t1.allowance(address(this), address(p))
            )
        );
    }

    function testBootstrapOwnershipAndRawDecimals() public {
        seed();
        assert(p.totalSupply() == 2000 && p.balanceOf(address(this)) == 2000);
        assert(p.balanceOf(BOB) == 0 && p.balanceOf(address(0)) == 0);
        reconcile(0, 0);
        p.removeLiquidity(2000, 1000, 4000, address(this), 1000);
        assert(p.totalSupply() == 0 && p.reserve0() == 0 && p.reserve1() == 0);
        reconcile(0, 0);
    }

    function testBootstrapFailureCannotLeaveUnbackedShares() public {
        t1.configure(false, true, false, false, false);
        bytes32 before = stateHash();
        expect(
            abi.encodeCall(p.bootstrap, (1000, 4000)), ConstantProductPool.TransferFailed.selector
        );
        assert(stateHash() == before && !p.bootstrapped() && p.totalSupply() == 0);
        t1.configure(false, false, false, false, false);
        seed();
        assert(p.balanceOf(address(this)) == 2000);
        reconcile(0, 0);
    }

    function testSwapCallbackCannotEnterLiquidityFunctions() public {
        seed();
        t0.configureCallback(address(p), false);
        t1.configureCallback(address(p), false);
        t0.configureCallbackData(addCall(1, 4, 0, BOB, 1000));
        t1.configureCallbackData(removeCall(2, 0, 0, BOB, 1000));
        checkedSwap(100);
        assert(
            t0.callbackError()
                == keccak256(abi.encodeWithSelector(ConstantProductPool.Reentrancy.selector))
        );
        assert(t1.callbackError() == t0.callbackError());
        assert(p.totalSupply() == 2000 && p.balanceOf(BOB) == 0);
        reconcile(0, 0);
    }

    function testNonSquareBootstrapAndMinimumViableDeposit() public {
        p.bootstrap(2, 3);
        assert(p.totalSupply() == 2); // floor(sqrt(6))
        p.removeLiquidity(2, 2, 3, address(this), 1000);
        p.addLiquidity(1, 1, 1, BOB, 1000);
        assert(p.totalSupply() == 1 && p.balanceOf(BOB) == 1);
        vm.prank(BOB);
        p.removeLiquidity(1, 1, 1, BOB, 1000);
        reconcile(0, 0);
    }

    function testAddRatioAndRecipientOwnership() public {
        seed();
        uint256 before0 = t0.balanceOf(address(this));
        (uint256 a, uint256 b, uint256 s) = p.addLiquidity(100, 400, 200, BOB, 1000);
        assert(a == 100 && b == 400 && s == 200);
        assert(t0.balanceOf(address(this)) == before0 - a && p.balanceOf(BOB) == s);
        vm.prank(BOB);
        p.removeLiquidity(s, 100, 400, RECIPIENT, 1000);
        assert(t0.balanceOf(RECIPIENT) == 100 && t1.balanceOf(RECIPIENT) == 400);
        reconcile(0, 0);
    }

    function testImbalancedBudgetsPullOnlyNeededAndCeilRounding() public {
        seed();
        uint256 before0 = t0.balanceOf(address(this));
        (uint256 a, uint256 b, uint256 s) = p.addLiquidity(1000, 401, 200, BOB, 1000);
        assert(s == 200 && a == 100 && b == 400);
        assert(t0.balanceOf(address(this)) == before0 - 100);
        // Half a token0 raw unit of proportional backing rounds UP to one.
        (a, b, s) = p.addLiquidity(1, 2, 1, BOB, 1000);
        assert(s == 1 && a == 1 && b == 2);
        assert(a * 2200 >= s * 1100 && b * 2200 >= s * 4400);
        reconcile(0, 0);
    }

    function testPartialRemovalFloorsAndDustBurnRejection() public {
        seed();
        bytes32 before = stateHash();
        expect(
            removeCall(1, 0, 0, address(this), 1000), ConstantProductPool.ZeroWithdrawal.selector
        );
        assert(stateHash() == before); // floor(1 * 1000 / 2000) == 0
        (uint256 a, uint256 b) = p.removeLiquidity(3, 1, 6, address(this), 1000);
        assert(a == 1 && b == 6 && p.totalSupply() == 1997);
        p.removeLiquidity(1997, 999, 3994, address(this), 1000);
        reconcile(0, 0);
    }

    function testUnauthorizedRedemptionAndZeroAmount() public {
        seed();
        bytes32 before = stateHash();
        vm.prank(BOB);
        expect(removeCall(1, 0, 0, BOB, 1000), ConstantProductPool.InsufficientShares.selector);
        expect(
            removeCall(2001, 0, 0, address(this), 1000),
            ConstantProductPool.InsufficientShares.selector
        );
        expect(removeCall(0, 0, 0, address(this), 1000), ConstantProductPool.InvalidAmount.selector);
        assert(stateHash() == before);
    }

    function testLiquidityValidationAndDeadlineEquality() public {
        expect(addCall(1, 1, 0, BOB, 1000), ConstantProductPool.NotBootstrapped.selector);
        expect(removeCall(1, 0, 0, BOB, 1000), ConstantProductPool.NotBootstrapped.selector);
        seed();
        expect(addCall(1, 4, 0, address(0), 1000), ConstantProductPool.InvalidRecipient.selector);
        expect(addCall(1, 4, 0, address(p), 1000), ConstantProductPool.InvalidRecipient.selector);
        expect(removeCall(2, 0, 0, address(0), 1000), ConstantProductPool.InvalidRecipient.selector);
        expect(removeCall(2, 0, 0, address(p), 1000), ConstantProductPool.InvalidRecipient.selector);
        expect(addCall(1, 4, 0, BOB, 999), ConstantProductPool.Expired.selector);
        expect(removeCall(2, 0, 0, BOB, 999), ConstantProductPool.Expired.selector);
        expect(addCall(0, 4, 0, BOB, 1000), ConstantProductPool.InvalidAmount.selector);
        expect(addCall(1, 0, 0, BOB, 1000), ConstantProductPool.InvalidAmount.selector);
        p.addLiquidity(1, 4, 2, BOB, 1000);
        vm.prank(BOB);
        p.removeLiquidity(2, 1, 4, BOB, 1000);
        reconcile(0, 0);
    }

    function testLiquiditySlippageAtomicity() public {
        seed();
        bytes32 before = stateHash();
        expect(addCall(100, 400, 201, BOB, 1000), ConstantProductPool.LiquiditySlippage.selector);
        expect(
            removeCall(200, 101, 0, RECIPIENT, 1000), ConstantProductPool.LiquiditySlippage.selector
        );
        expect(
            removeCall(200, 0, 401, RECIPIENT, 1000), ConstantProductPool.LiquiditySlippage.selector
        );
        assert(stateHash() == before);
    }

    function testZeroShareAndDonationInflationResistance() public {
        p.bootstrap(1, 1_000_000);
        assert(t0.transfer(address(p), 123));
        assert(t1.transfer(address(p), 456));
        bytes32 before = stateHash();
        expect(addCall(1, 1, 0, BOB, 1000), ConstantProductPool.ZeroShares.selector);
        assert(stateHash() == before);
        (uint256 a, uint256 b, uint256 s) = p.addLiquidity(1, 1000, 1, BOB, 1000);
        assert(a == 1 && b == 1000 && s == 1);
        reconcile(123, 456);
    }

    function testSurplusBeforeBootstrapAddSwapRemoveAndReseed() public {
        assert(t0.transfer(address(p), 7));
        assert(t1.transfer(address(p), 11));
        seed();
        assert(t0.transfer(address(p), 13));
        assert(t1.transfer(address(p), 17));
        p.addLiquidity(100, 400, 200, BOB, 1000);
        p.swapExactInput(address(t0), 100, 1, address(this), 1000);
        assert(t0.transfer(address(p), 19));
        assert(t1.transfer(address(p), 23));
        reconcile(39, 51);
        vm.prank(BOB);
        p.removeLiquidity(200, 1, 1, BOB, 1000);
        p.removeLiquidity(2000, 1, 1, address(this), 1000);
        assert(p.totalSupply() == 0 && p.reserve0() == 0 && p.reserve1() == 0);
        reconcile(39, 51);
        expect(
            abi.encodeCall(p.bootstrap, (1, 1)), ConstantProductPool.AlreadyBootstrapped.selector
        );
        p.addLiquidity(9, 16, 12, BOB, 1000);
        assert(p.balanceOf(BOB) == 12);
        vm.prank(BOB);
        p.removeLiquidity(12, 9, 16, BOB, 1000);
        reconcile(39, 51);
    }

    function testBalanceDeficitRejectsBothLiquidityPaths() public {
        seed();
        t1.burn(address(p), 1);
        bytes32 before = stateHash();
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.BalanceMismatch.selector);
        expect(removeCall(200, 0, 0, RECIPIENT, 1000), ConstantProductPool.BalanceMismatch.selector);
        assert(stateHash() == before);
    }

    function testAddSecondTransferFailureRollsBackSharesAllowanceAndTokens() public {
        seed();
        t1.configure(false, true, false, false, false);
        bytes32 before = stateHash();
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.TransferFailed.selector);
        assert(stateHash() == before);
        t1.configure(false, false, true, false, false);
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.TransferFailed.selector);
        assert(stateHash() == before);
    }

    function testRemoveSecondTransferFailureRollsBackFirstOutputAndBurn() public {
        seed();
        t1.configure(true, false, false, false, false);
        bytes32 before = stateHash();
        expect(removeCall(200, 0, 0, RECIPIENT, 1000), ConstantProductPool.TransferFailed.selector);
        assert(stateHash() == before);
        t1.configure(false, false, false, false, false);
        p.removeLiquidity(200, 100, 400, RECIPIENT, 1000);
        reconcile(0, 0);
    }

    function testTaxedTokensRejectAddAndRemoveAtomically() public {
        seed();
        t1.configure(false, false, false, false, true);
        bytes32 before = stateHash();
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.BalanceMismatch.selector);
        assert(stateHash() == before);
        expect(removeCall(200, 0, 0, RECIPIENT, 1000), ConstantProductPool.BalanceMismatch.selector);
        assert(stateHash() == before);
        t1.configure(false, false, false, false, false);
        t0.configure(false, false, false, false, true);
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.BalanceMismatch.selector);
        expect(removeCall(200, 0, 0, RECIPIENT, 1000), ConstantProductPool.BalanceMismatch.selector);
        assert(stateHash() == before);
    }

    function testNoReturnTokensRequireExactDeltas() public {
        seed();
        t0.configure(false, false, false, true, false);
        t1.configure(false, false, false, true, false);
        p.addLiquidity(100, 400, 200, BOB, 1000);
        vm.prank(BOB);
        p.removeLiquidity(200, 100, 400, BOB, 1000);
        reconcile(0, 0);
    }

    function testReentryIntoAddRemoveAndSwapIsLocked() public {
        seed();
        bytes[3] memory calls = [
            addCall(1, 4, 0, BOB, 1000),
            removeCall(2, 0, 0, BOB, 1000),
            abi.encodeCall(p.swapExactInput, (address(t0), 1, 0, BOB, 1000))
        ];
        for (uint256 i; i < calls.length; ++i) {
            t0.configureCallbackData(calls[i]);
            t1.configureCallbackData(calls[i]);
            t0.configureCallback(address(p), false);
            t1.configureCallback(address(p), false);
            p.addLiquidity(100, 400, 200, BOB, 1000);
            vm.prank(BOB);
            p.removeLiquidity(200, 100, 400, BOB, 1000);
            assert(
                t0.callbackError()
                    == keccak256(abi.encodeWithSelector(ConstantProductPool.Reentrancy.selector))
            );
            assert(t1.callbackError() == t0.callbackError());
        }
        reconcile(0, 0);
    }

    function testBubbledReentryRevertsAndLockRecovers() public {
        seed();
        t1.configureCallbackData(addCall(1, 4, 0, BOB, 1000));
        t1.configureCallback(address(p), true);
        bytes32 before = stateHash();
        expect(addCall(100, 400, 0, BOB, 1000), ConstantProductPool.TransferFailed.selector);
        expect(removeCall(200, 0, 0, RECIPIENT, 1000), ConstantProductPool.TransferFailed.selector);
        assert(stateHash() == before);
        t1.configureCallback(address(0), false);
        p.addLiquidity(100, 400, 200, BOB, 1000);
        reconcile(0, 0);
    }

    function testReserveAndSupplyBoundary() public {
        p.bootstrap(M, M);
        assert(p.totalSupply() == M);
        expect(addCall(M + 1, 1, 0, BOB, 1000), ConstantProductPool.LiquidityOutOfRange.selector);
        expect(addCall(1, 1, 0, BOB, 1000), ConstantProductPool.LiquidityOutOfRange.selector);
        p.removeLiquidity(M, M, M, address(this), 1000);
        reconcile(0, 0);
    }

    function testExtremeRatioRejectsReserveOverflow() public {
        p.bootstrap(1, M);
        // Extreme ratio must fail the reserve cap atomically, without a panic or transfer.
        expect(addCall(M, M, 0, BOB, 1000), ConstantProductPool.LiquidityOutOfRange.selector);
        reconcile(0, 0);
    }

    function testNearCapAddAndRemove() public {
        p.bootstrap(M - 10, M - 10);
        p.addLiquidity(10, 10, 10, BOB, 1000);
        assert(p.reserve0() == M && p.totalSupply() == M);
        vm.prank(BOB);
        p.removeLiquidity(10, 10, 10, BOB, 1000);
        reconcile(0, 0);
    }

    function testFeesGrowProportionalClaimWithoutMintingShares() public {
        p.bootstrap(1_000_000, 1_000_000);
        ConstantProductPool free = new ConstantProductPool(address(t0), address(t1), 0);
        t0.approve(address(free), type(uint256).max);
        t1.approve(address(free), type(uint256).max);
        free.bootstrap(1_000_000, 1_000_000);
        uint256 out = p.swapExactInput(address(t0), 100_000, 1, address(this), 1000);
        uint256 freeOut = free.swapExactInput(address(t0), 100_000, 1, address(this), 1000);
        assert(out == uint256(100_000) * 9970 * 1_000_000 / (1_000_000 * 10_000 + 100_000 * 9970));
        assert(out < freeOut && p.reserve0() == free.reserve0() && p.reserve1() > free.reserve1());
        assert(p.totalSupply() == 1_000_000 && p.balanceOf(address(this)) == 1_000_000);
        assert(p.reserve0() * p.reserve1() > 1_000_000 ** 2);
        uint256 r0 = p.reserve0();
        uint256 r1 = p.reserve1();
        (uint256 a, uint256 b) = p.removeLiquidity(500_000, 1, 1, address(this), 1000);
        assert(a == r0 / 2 && b == r1 / 2);
        reconcile(0, 0);
    }

    function testLiquidityEventsMatchDeltas() public {
        seed();
        LabVm logsVm = LabVm(address(vm));
        logsVm.recordLogs();
        p.addLiquidity(100, 400, 200, BOB, 1000);
        vm.prank(BOB);
        p.removeLiquidity(200, 100, 400, RECIPIENT, 1000);
        LabVm.Log[] memory logs = logsVm.getRecordedLogs();
        uint256 found;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != address(p)) continue;
            assert(logs[i].topics.length == 3);
            assert(address(uint160(uint256(logs[i].topics[2]))) == (found == 0 ? BOB : RECIPIENT));
            assert(
                logs[i].topics[0]
                    == (found == 0
                            ? keccak256("LiquidityAdded(address,address,uint256,uint256,uint256)")
                            : keccak256("LiquidityRemoved(address,address,uint256,uint256,uint256)"))
            );
            (uint256 a, uint256 b, uint256 s) =
                abi.decode(logs[i].data, (uint256, uint256, uint256));
            assert(a == 100 && b == 400 && s == 200);
            ++found;
        }
        assert(found == 2);
    }

    function testFuzzInitialSqrtBounds(uint112 x, uint112 y) public {
        uint256 a = uint256(x) + 1;
        uint256 b = uint256(y) + 1;
        if (a > M) a = M;
        if (b > M) b = M;
        p.bootstrap(a, b);
        uint256 n = a * b;
        // Independent Newton reference, versus contract's binary search.
        uint256 expected = n;
        uint256 z = (n + 1) / 2;
        while (z < expected) {
            expected = z;
            z = (n / z + z) / 2;
        }
        uint256 s = p.totalSupply();
        assert(s == expected && s * s <= n && (s + 1) * (s + 1) > n);
        assert(p.balanceOf(address(this)) == s);
        p.removeLiquidity(s, a, b, address(this), 1000);
        reconcile(0, 0);
    }

    function testFuzzShareConservationAndRounding(
        uint64 raw0,
        uint64 raw1,
        uint64 budget0,
        uint64 budget1
    ) public {
        uint256 r0 = uint256(raw0) % 1_000_000 + 1;
        uint256 r1 = uint256(raw1) % 1_000_000 + 1;
        p.bootstrap(r0, r1);
        uint256 supply = p.totalSupply();
        uint256 a;
        uint256 b;
        uint256 s;
        {
            uint256 max0 = uint256(budget0) % 1_000_000 + r0;
            uint256 max1 = uint256(budget1) % 1_000_000 + r1;
            uint256 s0 = max0 * supply / r0;
            uint256 s1 = max1 * supply / r1;
            uint256 expected = s0 < s1 ? s0 : s1;
            (a, b, s) = p.addLiquidity(max0, max1, expected, BOB, 1000);
            assert(s == expected && a <= max0 && b <= max1);
            assert(a * supply >= s * r0 && a * supply - s * r0 < supply);
            assert(b * supply >= s * r1 && b * supply - s * r1 < supply);
            assert(p.totalSupply() == supply + s && p.balanceOf(BOB) == s);
        }
        uint256 expected0 = s * (r0 + a) / (supply + s);
        uint256 expected1 = s * (r1 + b) / (supply + s);
        vm.prank(BOB);
        (uint256 out0, uint256 out1) = p.removeLiquidity(s, expected0, expected1, BOB, 1000);
        assert(out0 == expected0 && out1 == expected1 && out0 <= a && out1 <= b);
        assert(p.totalSupply() == supply && p.balanceOf(BOB) == 0);
        reconcile(0, 0);
    }

    function checkedSwap(uint256 entropy) private {
        address input = entropy % 2 == 0 ? address(t0) : address(t1);
        uint256 supply = p.totalSupply();
        uint256 r0 = p.reserve0();
        uint256 r1 = p.reserve1();
        uint256 amount = entropy % 1000 + 10;
        uint256 ri = input == address(t0) ? r0 : r1;
        uint256 ro = input == address(t0) ? r1 : r0;
        uint256 expectedOut = amount * 9970 * ro / (ri * 10000 + amount * 9970);
        assert(p.swapExactInput(input, amount, expectedOut, address(this), 1000) == expectedOut);
        assert(p.totalSupply() == supply && p.reserve0() * p.reserve1() >= r0 * r1);
    }

    /// @dev Bounded multi-operation fuzz property, NOT a Foundry stateful invariant handler.
    function testFuzzSwapAddRemoveSequences(uint256 entropy) public {
        p.bootstrap(1_000_000, 1_000_000);
        uint256 donation0 = entropy % 1000;
        uint256 donation1 = (entropy >> 16) % 1000;
        assert(t0.transfer(address(p), donation0));
        assert(t1.transfer(address(p), donation1));
        for (uint256 i; i < 8; ++i) {
            entropy = uint256(keccak256(abi.encode(entropy, i)));
            uint256 supply = p.totalSupply();
            checkedSwap(entropy);
            uint256 budget = entropy % 10_000 + 100;
            (uint256 a, uint256 b, uint256 s) = p.addLiquidity(budget, budget, 1, BOB, 1000);
            assert(a <= budget && b <= budget);
            reconcile(donation0, donation1);
            vm.prank(BOB);
            (uint256 out0, uint256 out1) = p.removeLiquidity(s, 1, 1, BOB, 1000);
            assert(out0 <= a && out1 <= b && p.totalSupply() == supply);
            reconcile(donation0, donation1);
        }
        p.removeLiquidity(p.totalSupply(), 1, 1, address(this), 1000);
        reconcile(donation0, donation1);
    }
}
