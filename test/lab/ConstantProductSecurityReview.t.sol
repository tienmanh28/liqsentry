// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductPool} from "../../src/lab/ConstantProductPool.sol";
import {ConstantProductMath} from "../../src/lab/ConstantProductMath.sol";
import {MockLabToken} from "./helpers/MockLabToken.sol";
import {ReferenceAMM as Ref} from "./helpers/ReferenceAMM.sol";
import {AMMHandler} from "./helpers/AMMHandler.sol";

interface ReviewVm {
    function warp(uint256 time) external;
    function mockCall(address target, bytes calldata data, bytes calldata result) external;
    function clearMockedCalls() external;
}

contract ConstantProductSecurityReviewTest {
    uint256 private constant M = type(uint112).max;
    MockLabToken private a;
    MockLabToken private b;
    ConstantProductPool private p;

    function setUp() public {
        ReviewVm(address(uint160(uint256(keccak256("hevm cheat code"))))).warp(1000);
        a = new MockLabToken(18);
        b = new MockLabToken(6);
        a.mint(address(this), M * 3);
        b.mint(address(this), M * 3);
        p = new ConstantProductPool(address(a), address(b), 30);
        a.approve(address(p), M * 3);
        b.approve(address(p), M * 3);
    }

    function stateHash() private view returns (bytes32) {
        return keccak256(
            abi.encode(
                p.bootstrapped(),
                p.reserve0(),
                p.reserve1(),
                p.totalSupply(),
                p.balanceOf(address(this)),
                a.balanceOf(address(this)),
                b.balanceOf(address(this)),
                a.balanceOf(address(p)),
                b.balanceOf(address(p)),
                a.allowance(address(this), address(p)),
                b.allowance(address(this), address(p)),
                a.totalSupply(),
                b.totalSupply()
            )
        );
    }

    function reject(bytes memory payload, bytes4 expected) private {
        bytes32 before = stateHash();
        (bool ok, bytes memory data) = address(p).call(payload);
        assert(!ok && keccak256(data) == keccak256(abi.encodeWithSelector(expected)));
        assert(stateHash() == before);
    }

    // P104-01: noncanonical ABI bool must map to TransferFailed, including after a first transfer.
    function testMalformedBoolReturnsTypedErrorAndRollsBackBootstrap() public {
        b.configureReturnMode(1);
        reject(
            abi.encodeCall(p.bootstrap, (1000, 1000)), ConstantProductPool.TransferFailed.selector
        );
        b.configureReturnMode(0);
        p.bootstrap(1000, 1000);
        assert(p.totalSupply() == 1000);
    }

    function testMalformedReturnsAcrossSwapAddRemoveAndRecovery() public {
        p.bootstrap(10000, 10000);
        for (uint256 mode = 1; mode <= 3; ++mode) {
            b.configureReturnMode(mode);
            reject(
                abi.encodeCall(p.swapExactInput, (address(a), 100, 0, address(this), 1000)),
                ConstantProductPool.TransferFailed.selector
            );
            reject(
                abi.encodeCall(p.addLiquidity, (100, 100, 0, address(this), 1000)),
                ConstantProductPool.TransferFailed.selector
            );
            reject(
                abi.encodeCall(p.removeLiquidity, (100, 0, 0, address(this), 1000)),
                ConstantProductPool.TransferFailed.selector
            );
        }
        b.configureReturnMode(0);
        p.swapExactInput(address(a), 100, 1, address(this), 1000);
        p.removeLiquidity(p.totalSupply(), 1, 1, address(this), 1000);
        assert(p.totalSupply() == 0 && p.reserve0() == 0 && p.reserve1() == 0);
    }

    function testNearCapBidirectionalFeeLiquidityLifecycle() public {
        uint256 r = M - 1000;
        p.bootstrap(r, r);
        uint256 expected = Ref.output(100, r, r, 30);
        assert(p.swapExactInput(address(a), 100, expected, address(this), 1000) == expected);
        uint256 expectedReverse = Ref.output(100, p.reserve1(), p.reserve0(), 30);
        assert(
            p.swapExactInput(address(b), 100, expectedReverse, address(this), 1000)
                == expectedReverse
        );
        (uint256 used0, uint256 used1, uint256 shares) =
            Ref.addition(10, 10, p.reserve0(), p.reserve1(), p.totalSupply());
        (uint256 x, uint256 y, uint256 s) = p.addLiquidity(10, 10, shares, address(this), 1000);
        assert(x == used0 && y == used1 && s == shares);
        assert(a.transfer(address(p), 7));
        assert(b.transfer(address(p), 11));
        p.removeLiquidity(p.totalSupply(), 1, 1, address(this), 1000);
        assert(a.balanceOf(address(p)) == 7 && b.balanceOf(address(p)) == 11);
        reject(
            abi.encodeCall(p.swapExactInput, (address(a), 1, 0, address(this), 1000)),
            ConstantProductMath.ZeroReserve.selector
        );
        p.addLiquidity(1, 1, 1, address(this), 1000);
        reject(
            abi.encodeCall(p.swapExactInput, (address(a), 1, 0, address(this), 1000)),
            ConstantProductMath.ZeroOutput.selector
        );
        p.removeLiquidity(1, 1, 1, address(this), 1000);
    }

    function testHandlerAllActionsAndNegativePathsActuallyExecute() public {
        AMMHandler h = new AMMHandler(30);
        h.donate(2, 10, true); // uninitialized donations
        h.donate(3, 20, false);
        h.seed((100000 << 32) + 100003); // balanced enough, not boundary seed kinds
        h.add(1, 2, (100000 << 64) + 100003);
        h.add(3, 1, (100000 << 64) + 300003);
        h.swap0(1, 1234);
        h.swap1(2, 5678);
        for (uint256 k; k < 8; ++k) {
            h.negative(0, k);
        }
        h.remove(2, 1);
        h.fullWithdrawal();
        assert(h.supply() == 0);
        h.seed(0); // reseed(1,1), surplus remains isolated
        h.fullWithdrawal();
        h.check();
        assert(h.bootstraps() == 1 && h.reseeds() == 1 && h.adds() == 2);
        assert(h.swaps0() == 1 && h.swaps1() == 1 && h.donations() == 2 && h.fullWithdrawals() == 2);
        for (uint256 k; k < 8; ++k) {
            assert(h.negativeCases(k) == 1);
        }
    }

    function testReferenceModelKnownRoundingEdges() public pure {
        assert(Ref.root(1) == 1 && Ref.root(2) == 1 && Ref.root(3) == 1 && Ref.root(6) == 2);
        assert(Ref.output(1, 100, 1000, 30) == 9);
        (uint256 a0, uint256 a1, uint256 s) = Ref.addition(1000, 401, 1000, 4000, 2000);
        assert(a0 == 100 && a1 == 400 && s == 200);
        assert(Ref.claim(1, 1000, 2000) == 0 && Ref.claim(3, 4000, 2000) == 6);
    }

    function testInvariantOracleDetectsReserveShareAndInventoryDrift() public {
        AMMHandler h = new AMMHandler(30);
        h.seed((100000 << 32) + 100003);
        ReviewVm vm = ReviewVm(address(uint160(uint256(keccak256("hevm cheat code")))));
        ConstantProductPool target = h.pool();
        bytes[3] memory calls = [
            abi.encodeCall(target.reserve0, ()),
            abi.encodeCall(target.balanceOf, (h.actors(2))),
            abi.encodeCall(a.balanceOf, (address(target)))
        ];
        address[3] memory targets = [address(target), address(target), address(h.token0())];
        uint256[3] memory values = [h.r0() + 1, uint256(1), h.r0() + 1];
        for (uint256 i; i < 3; ++i) {
            vm.mockCall(targets[i], calls[i], abi.encode(values[i]));
            (bool ok, bytes memory reason) = address(h).staticcall(abi.encodeCall(h.check, ()));
            assert(
                !ok && keccak256(reason) == keccak256(abi.encodeWithSignature("Panic(uint256)", 1))
            );
            vm.clearMockedCalls();
            h.check();
        }
    }
}
