// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionActors, Wallet1271, ChainVm} from "./helpers/V4PositionActors.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IERC721Permit_v4} from "@uniswap/v4-periphery/src/interfaces/IERC721Permit_v4.sol";
import {IUnorderedNonce} from "@uniswap/v4-periphery/src/interfaces/IUnorderedNonce.sol";
import {ERC721PermitHash} from "@uniswap/v4-periphery/src/libraries/ERC721PermitHash.sol";
import {SignatureVerification} from "permit2/src/libraries/SignatureVerification.sol";

/// P3-01: official ERC721Permit_v4 (PositionManager) signature security with deterministic LOCAL
/// test keys. EIP-712 domain/type hashes are recomputed independently from their type strings.
/// Pinned semantics: the signature is verified against the CURRENT owner at submission time, the
/// digest does not bind the owner, and the nonce bitmap belongs to that owner (signer).
contract V4PositionPermitTest is V4PositionActors {
    ChainVm private constant chainVm =
        ChainVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function invalidSigner() private pure returns (bytes memory) {
        return abi.encodeWithSelector(SignatureVerification.InvalidSigner.selector);
    }

    function nonceUsed() private pure returns (bytes memory) {
        return abi.encodeWithSelector(IUnorderedNonce.NonceAlreadyUsed.selector);
    }

    /// Submits a permit expected to fail and proves approval/nonce state did not change.
    function rejectPermit(
        address spender,
        uint256 id,
        uint256 dl,
        uint256 nonce,
        bytes memory sig,
        bytes memory expected,
        string memory what
    ) private {
        address approvedBefore = posm.getApproved(id);
        uint256 word = posm.nonces(alice, nonce >> 8);
        expectRevert(
            mallory, address(posm), permitCall(spender, id, dl, nonce, sig), expected, what
        );
        check(posm.getApproved(id) == approvedBefore, "approval unchanged");
        eq(posm.nonces(alice, nonce >> 8), word, "nonce bitmap unchanged");
    }

    function testDomainAndTypehashesMatchPinnedImplementation() public view {
        check(posm.DOMAIN_SEPARATOR() == nftDomain(block.chainid), "independent domain");
        check(keccak256(bytes(posm.name())) == keccak256("Uniswap v4 Positions NFT"), "domain name");
        check(ERC721PermitHash.PERMIT_TYPEHASH == NFT_PERMIT_TYPEHASH, "Permit typehash");
        check(
            ERC721PermitHash.PERMIT_FOR_ALL_TYPEHASH == NFT_PERMIT_FOR_ALL_TYPEHASH,
            "PermitForAll typehash"
        );
    }

    function testValidPermitIsTokenScopedSubmittableByAnyoneAndDeadlineInclusive() public {
        Market memory m = market(true);
        uint256 id1 = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        uint256 dl = block.timestamp; // equality is valid
        bytes memory sig = signNftPermit(USER_PK, carol, id1, 0, dl);
        vm.prank(mallory); // relayer identity is irrelevant: the owner's signature authorizes
        posm.permit(carol, id1, dl, 0, sig);
        check(posm.getApproved(id1) == carol, "permit approved carol on id1");
        eq(posm.nonces(alice, 0), 1, "nonce 0 consumed in the OWNER's bitmap");
        withdrawChecked(m, id1, carol, carol, 0, false);
        rejectPosition(
            m,
            id2,
            carol,
            collectPlan(m, id2, carol),
            deadline(),
            abi.encodeWithSelector(IPositionManager.NotApproved.selector, carol)
        );
        rejectPermit(
            carol,
            id2,
            dl - 1,
            1,
            signNftPermit(USER_PK, carol, id2, 1, dl - 1),
            abi.encodeWithSelector(IERC721Permit_v4.SignatureDeadlineExpired.selector),
            "expired signature"
        );
    }

    function testPermitRejectsForgedTamperedMisboundAndCrossDomainSignatures() public {
        Market memory m = market(false);
        uint256 id1 = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        uint256 dl = block.timestamp + 600;
        bytes memory good = signNftPermit(USER_PK, carol, id1, 5, dl);

        rejectPermit(
            carol,
            id1,
            dl,
            5,
            signNftPermit(BOB_PK, carol, id1, 5, dl),
            invalidSigner(),
            "non-owner signer"
        );
        rejectPermit(mallory, id1, dl, 5, good, invalidSigner(), "wrong spender");
        rejectPermit(carol, id2, dl, 5, good, invalidSigner(), "wrong tokenId");
        rejectPermit(carol, id1, dl + 1, 5, good, invalidSigner(), "wrong deadline");
        rejectPermit(carol, id1, dl, 6, good, invalidSigner(), "wrong nonce");

        bytes memory tampered = bytes.concat(good);
        tampered[63] = bytes1(uint8(tampered[63]) ^ 0x01); // last byte of s
        rejectPermit(carol, id1, dl, 5, tampered, invalidSigner(), "tampered s");
        bytes memory badV = bytes.concat(good);
        badV[64] = bytes1(uint8(29)); // ecrecover returns address(0)
        rejectPermit(
            carol,
            id1,
            dl,
            5,
            badV,
            abi.encodeWithSelector(SignatureVerification.InvalidSignature.selector),
            "invalid v"
        );
        rejectPermit(
            carol,
            id1,
            dl,
            5,
            bytes.concat(good, hex"00"),
            abi.encodeWithSelector(SignatureVerification.InvalidSignatureLength.selector),
            "66-byte signature"
        );

        // Domain separation: other chain id, other verifying contract, PermitForAll struct.
        bytes memory otherChain = signDigest(USER_PK, nftDigest(1, permitHash(carol, id1, 5, dl)));
        rejectPermit(carol, id1, dl, 5, otherChain, invalidSigner(), "signed for chainId 1");
        bytes32 foreignDomain = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH, keccak256(bytes(posm.name())), block.chainid, address(router)
            )
        );
        bytes memory otherContract = signDigest(
            USER_PK,
            keccak256(abi.encodePacked("\x19\x01", foreignDomain, permitHash(carol, id1, 5, dl)))
        );
        rejectPermit(carol, id1, dl, 5, otherContract, invalidSigner(), "other verifying contract");
        bytes memory structConfusion = signNftPermitForAll(USER_PK, carol, true, 5, dl);
        rejectPermit(
            carol, id1, dl, 5, structConfusion, invalidSigner(), "PermitForAll sig as Permit"
        );

        // A valid signature dies when the chain id changes (domain is recomputed per chain).
        // Explicit literals: under viaIR a cached block.chainid read may be rematerialised after
        // vm.chainId (same harness pitfall as P202-T1 with block.timestamp).
        eq(block.chainid, 31337, "Foundry default chain id");
        chainVm.chainId(32337);
        check(posm.DOMAIN_SEPARATOR() == nftDomain(32337), "domain follows chain id");
        rejectPermit(carol, id1, dl, 5, good, invalidSigner(), "valid sig on a forked chain id");
        chainVm.chainId(31337);
        check(posm.DOMAIN_SEPARATOR() == nftDomain(31337), "original domain restored");
        vm.prank(mallory);
        posm.permit(carol, id1, dl, 5, good);
        check(posm.getApproved(id1) == carol, "original domain still valid");
    }

    function testNonceReplayRevocationAndPermitForAllLifecycle() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        uint256 id2 = mintChecked(m, alice, alice, LIQ);
        uint256 dl = block.timestamp + 600;
        bytes memory sig = signNftPermit(USER_PK, carol, id, 7, dl);
        vm.prank(mallory);
        posm.permit(carol, id, dl, 7, sig);
        vm.prank(alice);
        posm.approve(address(0), id); // owner revokes the token approval ...
        rejectPermit(
            carol, id, dl, 7, sig, nonceUsed(), "... and the used permit cannot re-grant it"
        );
        // Owner pre-emptively burns nonce 8 for an outstanding signature.
        bytes memory pending = signNftPermit(USER_PK, carol, id, 8, dl);
        vm.prank(alice);
        posm.revokeNonce(8);
        rejectPermit(carol, id, dl, 8, pending, nonceUsed(), "revoked nonce");
        expectRevert(
            alice,
            address(posm),
            abi.encodeWithSignature("revokeNonce(uint256)", 8),
            nonceUsed(),
            "double revoke"
        );

        // PermitForAll: grant, use, revoke by signature, and no replay of the grant.
        bytes memory grant = signNftPermitForAll(USER_PK, carol, true, 9, dl);
        bytes memory forgedGrant = signNftPermitForAll(BOB_PK, carol, true, 11, dl);
        expectRevert(
            mallory,
            address(posm),
            abi.encodeWithSignature(
                "permitForAll(address,address,bool,uint256,uint256,bytes)",
                alice,
                carol,
                true,
                dl,
                11,
                forgedGrant
            ),
            invalidSigner(),
            "forged permitForAll"
        );
        vm.prank(mallory);
        posm.permitForAll(alice, carol, true, dl, 9, grant);
        check(posm.isApprovedForAll(alice, carol), "operator via signature");
        withdrawChecked(m, id2, carol, carol, LIQ / 5, false);
        vm.prank(mallory);
        posm.permitForAll(
            alice, carol, false, dl, 10, signNftPermitForAll(USER_PK, carol, false, 10, dl)
        );
        check(!posm.isApprovedForAll(alice, carol), "operator revoked via signature");
        expectRevert(
            mallory,
            address(posm),
            abi.encodeWithSignature(
                "permitForAll(address,address,bool,uint256,uint256,bytes)",
                alice,
                carol,
                true,
                dl,
                9,
                grant
            ),
            nonceUsed(),
            "grant replay after revocation"
        );
        check(!posm.isApprovedForAll(alice, carol), "still revoked");
        eq(posm.nonces(alice, 0), (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10), "exact nonce bitmap");
        eq(posm.nonces(bob, 0), 0, "nonces are per signer");
    }

    /// FINDING P301-F1 (confirmed upstream semantics): the permit digest binds spender/tokenId/
    /// nonce/deadline but NOT the owner. After a transfer the old owner's signature is invalid
    /// (checked against the new owner), but it becomes valid AGAIN if the NFT returns to the
    /// signer before the deadline while the nonce is unused. Mitigation: short deadlines and
    /// revokeNonce for outstanding signatures before re-acquiring an NFT.
    function testStalePermitDiesOnTransferButRevivesWhenOwnershipReturns() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        uint256 dl = block.timestamp + 3600;
        bytes memory sig = signNftPermit(USER_PK, carol, id, 3, dl);
        bytes memory revoked = signNftPermit(USER_PK, carol, id, 4, dl);
        vm.prank(alice);
        posm.transferFrom(alice, bob, id);
        bytes32 before = positionSnapshot(m, id);
        expectRevert(
            mallory,
            address(posm),
            permitCall(carol, id, dl, 3, sig),
            invalidSigner(),
            "old owner sig vs new owner"
        );
        check(positionSnapshot(m, id) == before, "no approval for Bob's NFT");
        eq(posm.nonces(alice, 0), 0, "Alice's nonce 3 still unused");
        vm.prank(alice);
        posm.revokeNonce(4); // the careful signer cancels the other outstanding signature
        vm.prank(bob);
        posm.transferFrom(bob, alice, id);
        vm.prank(mallory);
        posm.permit(carol, id, dl, 3, sig);
        check(posm.getApproved(id) == carol, "stale signature revived after ownership returned");
        expectRevert(
            mallory,
            address(posm),
            permitCall(carol, id, dl, 4, revoked),
            nonceUsed(),
            "revoked stays dead"
        );
        withdrawChecked(m, id, carol, carol, LIQ / 2, false); // revived grant has full value control
    }

    function testPermitOnBurnedOrUnmintedTokenIsNeverValid() public {
        Market memory m = market(true);
        uint256 id = mintChecked(m, alice, alice, LIQ);
        withdrawChecked(m, id, alice, alice, LIQ, true);
        uint256 dl = block.timestamp + 600;
        expectRevert(
            mallory,
            address(posm),
            permitCall(carol, id, dl, 0, signNftPermit(USER_PK, carol, id, 0, dl)),
            invalidSigner(),
            "burned id: owner is address(0)"
        );
        uint256 future = posm.nextTokenId() + 5;
        expectRevert(
            mallory,
            address(posm),
            permitCall(carol, future, dl, 0, signNftPermit(USER_PK, carol, future, 0, dl)),
            invalidSigner(),
            "unminted id"
        );
        eq(posm.nonces(alice, 0), 0, "no nonce consumed by failed permits");
    }

    /// EIP-1271 path of the pinned SignatureVerification: a contract owner approves a digest; the
    /// signature bytes themselves are not checked for contract signers.
    function testEip1271ContractOwnerPermit() public {
        Market memory m = market(false);
        Wallet1271 wallet = new Wallet1271(alice);
        uint256 id = mintChecked(m, alice, address(wallet), LIQ);
        uint256 dl = block.timestamp + 600;
        bytes32 digest = nftDigest(block.chainid, permitHash(carol, id, 0, dl));
        vm.prank(alice);
        wallet.approveDigest(digest);
        expectRevert(
            mallory,
            address(posm),
            permitCall(mallory, id, dl, 0, hex"00"),
            abi.encodeWithSelector(SignatureVerification.InvalidContractSignature.selector),
            "wallet did not approve this digest"
        );
        vm.prank(mallory);
        posm.permit(carol, id, dl, 0, hex"00");
        check(posm.getApproved(id) == carol, "1271 owner approval");
        eq(posm.nonces(address(wallet), 0), 1, "nonce charged to the contract owner");
        withdrawChecked(m, id, carol, carol, LIQ / 3, false);
        verifyPosition(m, id, address(wallet), LIQ - LIQ / 3);
    }

    function testFuzzPermitIsSingleUseForAnyNonceDeadlineAndSpender(
        uint256 nonce,
        uint32 ttl,
        uint8 spenderSeed
    ) public {
        Market memory m = market(spenderSeed % 2 == 0);
        uint256 id = mintChecked(m, alice, alice, 1e15);
        address[3] memory spenders = [bob, carol, mallory];
        address spender = spenders[spenderSeed % 3];
        uint256 dl = block.timestamp + uint256(ttl) % 1 days;
        bytes memory sig = signNftPermit(USER_PK, spender, id, nonce, dl);
        vm.prank(trader);
        posm.permit(spender, id, dl, nonce, sig);
        check(posm.getApproved(id) == spender, "approved exactly the signed spender");
        eq(posm.nonces(alice, nonce >> 8) >> (nonce & 0xff) & 1, 1, "signed nonce bit consumed");
        expectRevert(
            trader, address(posm), permitCall(spender, id, dl, nonce, sig), nonceUsed(), "replay"
        );
        uint256 other = nonce == type(uint256).max ? 0 : nonce + 1;
        bytes memory expired = signNftPermit(USER_PK, spender, id, other, block.timestamp - 1);
        expectRevert(
            trader,
            address(posm),
            permitCall(spender, id, block.timestamp - 1, other, expired),
            abi.encodeWithSelector(IERC721Permit_v4.SignatureDeadlineExpired.selector),
            "expired"
        );
    }
}
