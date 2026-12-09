// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {SafeCast} from "@uniswap/v4-core/src/libraries/SafeCast.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {ISignatureTransfer} from "permit2/src/interfaces/ISignatureTransfer.sol";
import {PermitHash} from "permit2/src/libraries/PermitHash.sol";
import {SignatureVerification} from "permit2/src/libraries/SignatureVerification.sol";
import {
    IUniversalRouter
} from "@uniswap/universal-router/contracts/interfaces/IUniversalRouter.sol";
import {Commands} from "@uniswap/universal-router/contracts/libraries/Commands.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {V4RouterFixture} from "./helpers/V4RouterFixture.sol";

/// P2-02: the OFFICIAL Permit2 implementation (exact solc 0.8.17 artifact) — AllowanceTransfer
/// (stored, expiring, decrementing allowance; used by UniversalRouter V4 payments) versus
/// SignatureTransfer (one-shot signed transfer, unordered nonce bitmap, NO stored allowance).
/// All signatures use deterministic Foundry LOCAL test keys. Timestamps are explicit constants
/// because viaIR may rematerialise block.timestamp reads after vm.warp.
contract V4Permit2Test is V4RouterFixture {
    uint256 private constant T = 1_000_000;

    function setUp() public override {
        super.setUp();
        vm.warp(T);
    }

    function wethAllowance(address owner, address spender)
        private
        view
        returns (uint160 amount, uint48 expiration, uint48 nonce)
    {
        return permit2.allowance(owner, address(weth), spender);
    }

    function pullAs(address spender, address owner, address to, uint256 amount, address token)
        private
    {
        vm.prank(spender);
        permit2.transferFrom(owner, to, SafeCast.toUint160(amount), token);
    }

    function pullCall(address owner, address to, uint256 amount, address token)
        private
        pure
        returns (bytes memory)
    {
        return abi.encodeWithSignature(
            "transferFrom(address,address,uint160,address)",
            owner,
            to,
            SafeCast.toUint160(amount),
            token
        );
    }

    function allowanceExpired(uint256 at) private pure returns (bytes memory) {
        return abi.encodeWithSelector(IAllowanceTransfer.AllowanceExpired.selector, at);
    }

    function insufficient(uint256 remaining) private pure returns (bytes memory) {
        return abi.encodeWithSelector(IAllowanceTransfer.InsufficientAllowance.selector, remaining);
    }

    // ================================================================ provenance

    function testPermit2ArtifactProvenanceDomainAndTypehashes() public view {
        string memory json = vm.readFile(PERMIT2_ARTIFACT);
        check(
            keccak256(bytes(vm.parseJsonString(json, ".metadata.compiler.version")))
                == keccak256("0.8.17+commit.8df45f5f"),
            "compiled by exact solc 0.8.17"
        );
        check(vm.parseJsonBool(json, ".metadata.settings.viaIR"), "viaIR as upstream");
        eq(vm.parseJsonUint(json, ".metadata.settings.optimizer.runs"), 1_000_000, "runs");
        check(
            keccak256(bytes(vm.parseJsonString(json, ".metadata.settings.evmVersion")))
                == keccak256("london"),
            "0.8.17 default EVM"
        );
        check(address(permit2).code.length > 0, "real Permit2 runtime deployed");
        check(permit2.DOMAIN_SEPARATOR() == permit2Domain(), "independent EIP-712 domain");
        check(PermitHash._PERMIT_DETAILS_TYPEHASH == PERMIT_DETAILS_TYPEHASH, "details typehash");
        check(PermitHash._PERMIT_SINGLE_TYPEHASH == PERMIT_SINGLE_TYPEHASH, "single typehash");
        check(PermitHash._TOKEN_PERMISSIONS_TYPEHASH == TOKEN_PERMISSIONS_TYPEHASH, "tp typehash");
        check(
            PermitHash._PERMIT_TRANSFER_FROM_TYPEHASH == PERMIT_TRANSFER_FROM_TYPEHASH,
            "transfer typehash"
        );
    }

    // ================================================================ AllowanceTransfer

    function testAllowanceAmountAndExpiryBoundaries() public {
        vm.prank(user);
        weth.approve(address(permit2), 5 ether);
        vm.prank(user);
        permit2.approve(address(weth), other, 5 ether, u48(T + 100));
        (uint160 a, uint48 x, uint48 n) = wethAllowance(user, other);
        check(a == 5 ether && x == T + 100 && n == 0, "approve read-back");

        pullAs(other, user, other, 2 ether, address(weth));
        (a,,) = wethAllowance(user, other);
        eq(a, 3 ether, "amount decremented by actual pull");
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 4 ether, address(weth)),
            insufficient(3 ether),
            "amount bound"
        );
        vm.warp(T + 100); // equality is still valid
        pullAs(other, user, other, 1 ether, address(weth));
        vm.warp(T + 101);
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 1 ether, address(weth)),
            allowanceExpired(T + 100),
            "expired at +1"
        );
        eq(weth.balanceOf(other), 3 ether, "exactly two successful pulls");
    }

    function testExpirationZeroMeansThisBlockNotForever() public {
        vm.prank(user);
        weth.approve(address(permit2), 2 ether);
        vm.prank(user);
        permit2.approve(address(weth), other, 2 ether, 0);
        (, uint48 x,) = wethAllowance(user, other);
        eq(x, T, "expiration 0 stores block.timestamp");
        pullAs(other, user, other, 1 ether, address(weth));
        vm.warp(T + 1);
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 1 ether, address(weth)),
            allowanceExpired(T),
            "expired next second"
        );
    }

    function testUnlimitedPermit2AmountNeverDecrements() public {
        vm.prank(user);
        weth.approve(address(permit2), 3 ether);
        vm.prank(user);
        permit2.approve(address(weth), other, type(uint160).max, u48(T + 100));
        pullAs(other, user, other, 1 ether, address(weth));
        pullAs(other, user, other, 1 ether, address(weth));
        (uint160 a,,) = wethAllowance(user, other);
        eq(a, type(uint160).max, "unlimited L2 is never consumed: blast radius = L1 + balance");
        eq(weth.allowance(user, address(permit2)), 1 ether, "only the bounded L1 cap limits it");
    }

    function testWrongSpenderAndWrongTokenAreRejected() public {
        vm.prank(user);
        weth.approve(address(permit2), 1 ether);
        vm.prank(user);
        permit2.approve(address(weth), other, 1 ether, u48(T + 100));
        expectRevert(
            stranger,
            address(permit2),
            pullCall(user, stranger, 1 ether, address(weth)),
            allowanceExpired(0),
            "wrong spender"
        );
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 1 ether, address(above)),
            allowanceExpired(0),
            "wrong token"
        );
        eq(weth.balanceOf(other), 0, "nothing moved");
    }

    function testRevocationPathsAndLayerIndependence() public {
        vm.prank(user);
        weth.approve(address(permit2), 10 ether);
        vm.prank(user);
        permit2.approve(address(weth), other, 5 ether, u48(T + 100));
        // L2 revoke by approve(0): expiration kept, amount zero.
        vm.prank(user);
        permit2.approve(address(weth), other, 0, u48(T + 100));
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 1, address(weth)),
            insufficient(0),
            "approve(0) revokes"
        );
        // Lockdown zeroes the amount for exactly that token/spender pair.
        vm.prank(user);
        permit2.approve(address(weth), other, 5 ether, u48(T + 100));
        IAllowanceTransfer.TokenSpenderPair[] memory pairs =
            new IAllowanceTransfer.TokenSpenderPair[](1);
        pairs[0] = IAllowanceTransfer.TokenSpenderPair(address(weth), other);
        vm.prank(user);
        permit2.lockdown(pairs);
        (uint160 a, uint48 x,) = wethAllowance(user, other);
        check(a == 0 && x == T + 100, "lockdown zeroes amount only");
        // L1 revoke leaves the stored L2 allowance intact; re-enabling L1 REVIVES it.
        vm.prank(user);
        permit2.approve(address(weth), other, 5 ether, u48(T + 100));
        vm.prank(user);
        weth.approve(address(permit2), 0);
        expectRevert(
            other,
            address(permit2),
            pullCall(user, other, 1 ether, address(weth)),
            stringError("TRANSFER_FROM_FAILED"),
            "L1 revoked"
        );
        (a,,) = wethAllowance(user, other);
        eq(a, 5 ether, "L2 survives L1 revoke");
        vm.prank(user);
        weth.approve(address(permit2), 1 ether);
        pullAs(other, user, other, 1 ether, address(weth));
        eq(weth.balanceOf(other), 1 ether, "dormant L2 revived by L1 re-approval");
    }

    // ================================================================ signed AllowanceTransfer

    function permitSingle(address spender, uint160 amount, uint48 nonce, uint256 sigDeadline)
        private
        view
        returns (IAllowanceTransfer.PermitSingle memory p)
    {
        p.details = IAllowanceTransfer.PermitDetails(address(weth), amount, u48(T + 600), nonce);
        p.spender = spender;
        p.sigDeadline = sigDeadline;
    }

    function permitCall(address owner, IAllowanceTransfer.PermitSingle memory p, bytes memory sig)
        private
        pure
        returns (bytes memory)
    {
        return abi.encodeWithSignature(
            "permit(address,((address,uint160,uint48,uint48),address,uint256),bytes)", owner, p, sig
        );
    }

    function testSignedAllowancePermitNonceDeadlineAndReplay() public {
        IAllowanceTransfer.PermitSingle memory p = permitSingle(other, 1 ether, 0, T + 60);
        bytes memory sig = signPermitSingle(USER_PK, p);
        // Anyone may submit; only the owner's signature is accepted.
        vm.prank(stranger);
        permit2.permit(user, p, sig);
        (uint160 a, uint48 x, uint48 n) = wethAllowance(user, other);
        check(a == 1 ether && x == T + 600 && n == 1, "permit stored amount/expiry/nonce+1");
        bytes memory badNonce = abi.encodeWithSignature("InvalidNonce()");
        expectRevert(stranger, address(permit2), permitCall(user, p, sig), badNonce, "replay");
        p = permitSingle(other, 1 ether, 1, T + 60);
        expectRevert(
            stranger,
            address(permit2),
            permitCall(user, p, signPermitSingle(STRANGER_PK, p)),
            abi.encodeWithSelector(SignatureVerification.InvalidSigner.selector),
            "wrong signer"
        );
        bytes memory good = signPermitSingle(USER_PK, p);
        p.details.amount = 2 ether; // tampered after signing
        expectRevert(
            stranger,
            address(permit2),
            permitCall(user, p, good),
            abi.encodeWithSelector(SignatureVerification.InvalidSigner.selector),
            "tampered"
        );
        p.details.amount = 1 ether;
        vm.warp(T + 61);
        expectRevert(
            stranger,
            address(permit2),
            permitCall(user, p, good),
            abi.encodeWithSignature("SignatureExpired(uint256)", T + 60),
            "sigDeadline"
        );
        // Owner invalidates outstanding signed nonces 1..2.
        vm.prank(user);
        permit2.invalidateNonces(address(weth), other, 3);
        p.sigDeadline = T + 120;
        expectRevert(
            stranger,
            address(permit2),
            permitCall(user, p, signPermitSingle(USER_PK, p)),
            badNonce,
            "invalidated nonce"
        );
        (,, n) = wethAllowance(user, other);
        eq(n, 3, "nonce advanced by invalidateNonces");
    }

    // ================================================================ SignatureTransfer

    function transferCall(
        ISignatureTransfer.PermitTransferFrom memory p,
        ISignatureTransfer.SignatureTransferDetails memory d,
        bytes memory sig
    ) private view returns (bytes memory) {
        return abi.encodeWithSignature(
            "permitTransferFrom(((address,uint256),uint256,uint256),(address,uint256),address,bytes)",
            p,
            d,
            user,
            sig
        );
    }

    function testSignatureTransferIsOneShotAndDistinctFromAllowance() public {
        vm.prank(user);
        weth.approve(address(permit2), 2 ether);
        ISignatureTransfer.PermitTransferFrom memory p = ISignatureTransfer.PermitTransferFrom(
            ISignatureTransfer.TokenPermissions(address(weth), 1 ether), 5, T + 60
        );
        bytes memory sig = signTransfer(USER_PK, p, stranger); // spender bound into the hash
        ISignatureTransfer.SignatureTransferDetails memory d =
            ISignatureTransfer.SignatureTransferDetails(other, 0.4 ether);
        bytes memory call = transferCall(p, d, sig);
        expectRevert(
            other,
            address(permit2),
            call,
            abi.encodeWithSelector(SignatureVerification.InvalidSigner.selector),
            "different msg.sender is a different spender"
        );
        vm.prank(stranger);
        permit2.permitTransferFrom(p, d, user, sig);
        eq(weth.balanceOf(other), 0.4 ether, "direct one-shot transfer");
        (uint160 a, uint48 x, uint48 n) = wethAllowance(user, stranger);
        check(a == 0 && x == 0 && n == 0, "NO stored allowance is created");
        eq(permit2.nonceBitmap(user, 0), uint256(1) << 5, "unordered nonce bit 5 consumed");
        expectRevert(
            stranger,
            address(permit2),
            call,
            abi.encodeWithSignature("InvalidNonce()"),
            "replay of a consumed nonce (even with unused permitted amount)"
        );
        // Unordered: nonce 0 is still usable after 5.
        p.nonce = 0;
        d.requestedAmount = 1 ether + 1;
        sig = signTransfer(USER_PK, p, stranger);
        expectRevert(
            stranger,
            address(permit2),
            transferCall(p, d, sig),
            abi.encodeWithSelector(ISignatureTransfer.InvalidAmount.selector, 1 ether),
            "requested > permitted"
        );
        vm.warp(T + 61);
        d.requestedAmount = 1;
        expectRevert(
            stranger,
            address(permit2),
            transferCall(p, d, sig),
            abi.encodeWithSignature("SignatureExpired(uint256)", T + 60),
            "deadline"
        );
    }

    // ================================================================ two layers via router

    function testRouterTwoLayerApprovalMatrix() public {
        Market memory m = market(true);
        uint256 need = 1 ether;
        (bytes memory c, bytes[] memory i) = planExactIn(m, true, need, 0, true);
        bytes32 fp = fingerprint(m, user);
        expectRouterRevert(user, c, i, T + 600, allowanceExpired(0), "neither layer");
        vm.prank(user);
        weth.approve(address(permit2), need);
        expectRouterRevert(user, c, i, T + 600, allowanceExpired(0), "L1 only");
        vm.prank(user);
        weth.approve(address(permit2), 0);
        vm.prank(user);
        permit2.approve(address(weth), address(router), SafeCast.toUint160(need), u48(T + 600));
        expectRouterRevert(user, c, i, T + 600, stringError("TRANSFER_FROM_FAILED"), "L2 only");
        vm.prank(user);
        weth.approve(address(permit2), need - 1);
        expectRouterRevert(user, c, i, T + 600, stringError("TRANSFER_FROM_FAILED"), "L1 need-1");
        approveRouter(user, ERC20(address(weth)), need - 1, T + 600);
        vm.prank(user);
        weth.approve(address(permit2), need);
        expectRouterRevert(user, c, i, T + 600, insufficient(need - 1), "L2 need-1");
        // Wrong spender / wrong token at layer 2.
        vm.prank(user);
        permit2.approve(address(weth), address(router), 0, u48(T + 600));
        vm.prank(user);
        permit2.approve(address(weth), other, SafeCast.toUint160(need), u48(T + 600));
        vm.prank(user);
        permit2.approve(address(above), address(router), SafeCast.toUint160(need), u48(T + 600));
        expectRouterRevert(
            user, c, i, T + 600, insufficient(0), "L2 granted to wrong spender/token"
        );
        // Expiry: valid at equality, expired at +1.
        approveRouter(user, ERC20(address(weth)), 2 * need, T + 10);
        vm.warp(T + 11);
        expectRouterRevert(user, c, i, T + 600, allowanceExpired(T + 10), "L2 expired");
        vm.warp(T + 10);
        vm.prank(user);
        router.execute(c, i, T + 600);
        eq(weth.allowance(user, address(permit2)), need, "L1 remainder");
        (uint160 l2,,) = wethAllowance(user, address(router));
        eq(l2, need, "L2 remainder");
        // Revoke at layer 2 blocks the remaining exposure immediately.
        vm.prank(user);
        permit2.approve(address(weth), address(router), 0, u48(T + 10));
        expectRouterRevert(user, c, i, T + 600, insufficient(0), "L2 revoked");
        check(fp != fingerprint(m, user), "exactly one swap succeeded");
        assertRouterClean(m);
    }

    // ================================================================ PERMIT2_PERMIT + V4_SWAP

    function signedPlan(
        uint256 pk,
        uint160 amount,
        uint48 nonce,
        uint256 sigDeadline,
        bool allowRevert
    ) private view returns (bytes memory commands, bytes[] memory inputs) {
        IAllowanceTransfer.PermitSingle memory p =
            permitSingle(address(router), amount, nonce, sigDeadline);
        (bytes memory swapCmd, bytes[] memory swapIn) =
            planExactIn(market(true), true, 1 ether, 0, true);
        bytes1 permitCmd = b1(Commands.PERMIT2_PERMIT);
        if (allowRevert) permitCmd |= Commands.FLAG_ALLOW_REVERT;
        commands = abi.encodePacked(permitCmd, swapCmd);
        inputs = new bytes[](2);
        inputs[0] = abi.encode(p, signPermitSingle(pk, p));
        inputs[1] = swapIn[0];
    }

    function wrapped(bytes memory inner) private pure returns (bytes memory) {
        return abi.encodeWithSelector(IUniversalRouter.ExecutionFailed.selector, uint256(0), inner);
    }

    function testSignedPermitAndSwapInOneExecuteWithReplayProtection() public {
        Market memory m = market(true);
        vm.prank(user);
        weth.approve(address(permit2), 2 ether); // L1 is always an on-chain approval
        (bytes memory c, bytes[] memory i) = signedPlan(USER_PK, 2 ether, 0, T + 60, false);
        uint256 w0 = weth.balanceOf(user);
        vm.prank(user);
        router.execute(c, i, T + 600);
        eq(w0 - weth.balanceOf(user), 1 ether, "permit + swap in one transaction");
        (uint160 a, uint48 x, uint48 n) = wethAllowance(user, address(router));
        check(a == 1 ether && x == T + 600 && n == 1, "signed L2 set then decremented");
        assertRouterClean(m);

        // Replay of the same signature: strict command fails and is wrapped by the router.
        bytes32 fp = fingerprint(m, user);
        expectRouterRevert(
            user, c, i, T + 600, wrapped(abi.encodeWithSignature("InvalidNonce()")), "replay"
        );
        check(fingerprint(m, user) == fp, "replay rolled back");
        // FLAG_ALLOW_REVERT on PERMIT2_PERMIT tolerates the failed permit (it IS a sub-call), but
        // the replay grants nothing: the swap spends only the remaining 1 ether.
        (c, i) = signedPlan(USER_PK, 2 ether, 0, T + 60, true);
        vm.prank(user);
        router.execute(c, i, T + 600);
        (a,,) = wethAllowance(user, address(router));
        eq(a, 0, "no re-grant from replay");
        expectRouterRevert(user, c, i, T + 600, insufficient(0), "nothing left");
        assertRouterClean(m);
    }

    function testSignedPermitThroughRouterBindsOwnerToCaller() public {
        vm.prank(user);
        weth.approve(address(permit2), 1 ether);
        // The stranger relays the user's signature through the router: owner = msgSender().
        (bytes memory c, bytes[] memory i) = signedPlan(USER_PK, 1 ether, 0, T + 60, false);
        expectRouterRevert(
            stranger,
            c,
            i,
            T + 600,
            wrapped(abi.encodeWithSelector(SignatureVerification.InvalidSigner.selector)),
            "relayed signature cannot redirect the payer"
        );
        // Expired signature deadline is wrapped as well.
        vm.warp(T + 61);
        expectRouterRevert(
            user,
            c,
            i,
            T + 600,
            wrapped(abi.encodeWithSignature("SignatureExpired(uint256)", T + 60)),
            "expired sigDeadline"
        );
        vm.warp(T);
        // Front-running griefing: the stranger submits the user's permit directly first. The
        // strict plan now fails on nonce; the allow-revert plan still executes for the user only.
        IAllowanceTransfer.PermitSingle memory p = permitSingle(address(router), 1 ether, 0, T + 60);
        vm.prank(stranger);
        permit2.permit(user, p, signPermitSingle(USER_PK, p));
        expectRouterRevert(
            user, c, i, T + 600, wrapped(abi.encodeWithSignature("InvalidNonce()")), "strict"
        );
        (c, i) = signedPlan(USER_PK, 1 ether, 0, T + 60, true);
        uint256 w0 = weth.balanceOf(user);
        vm.prank(user);
        router.execute(c, i, T + 600);
        eq(w0 - weth.balanceOf(user), 1 ether, "user swap still succeeded");
        eq(weth.balanceOf(stranger), 0, "front-runner gained nothing");
    }
}
