// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity 0.8.26;

import {V4PositionFixture} from "./V4PositionFixture.sol";
import {PositionManager} from "@uniswap/v4-periphery/src/PositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";

/// @dev Test-only ERC721 receiver that can hand a position NFT back out (recoverable custody).
contract RecoverableReceiver {
    address private immutable owner;
    uint256 public received;

    constructor(address owner_) {
        owner = owner_;
    }

    function onERC721Received(address, address, uint256 id, bytes calldata)
        external
        returns (bytes4)
    {
        received = id;
        return this.onERC721Received.selector;
    }

    function rescue(PositionManager posm, address to, uint256 id) external {
        require(msg.sender == owner, "not owner");
        posm.transferFrom(address(this), to, id);
    }
}

/// @dev Test-only contract with NO code paths at all: no receiver hook, cannot call PosM.
contract InertContract {}

/// @dev Test-only EIP-1271 smart wallet: accepts exactly one owner-approved digest.
contract Wallet1271 {
    address private immutable owner;
    bytes32 public approvedDigest;

    constructor(address owner_) {
        owner = owner_;
    }

    function approveDigest(bytes32 digest) external {
        require(msg.sender == owner, "not owner");
        approvedDigest = digest;
    }

    function isValidSignature(bytes32 digest, bytes calldata) external view returns (bytes4) {
        return digest == approvedDigest && digest != bytes32(0) ? bytes4(0x1626ba7e) : bytes4(0);
    }
}

interface ChainVm {
    function chainId(uint256 newChainId) external;
}

/// @dev P3-01 actors on top of the P3-00 official PosM fixture. Alice = user, Mallory = stranger,
/// trader = other (as in P2/P3-00); Bob and Carol get deterministic LOCAL test keys only.
abstract contract V4PositionActors is V4PositionFixture {
    uint256 internal constant BOB_PK = uint256(keccak256("liqsentry.p3-01.local-test-key.bob"));
    uint256 internal constant CAROL_PK = uint256(keccak256("liqsentry.p3-01.local-test-key.carol"));
    bytes32 internal constant NFT_PERMIT_TYPEHASH =
        keccak256("Permit(address spender,uint256 tokenId,uint256 nonce,uint256 deadline)");
    bytes32 internal constant NFT_PERMIT_FOR_ALL_TYPEHASH =
        keccak256("PermitForAll(address operator,bool approved,uint256 nonce,uint256 deadline)");

    address internal alice;
    address internal bob;
    address internal carol;
    address internal mallory;
    address internal trader;

    function setUp() public virtual override {
        super.setUp();
        alice = user;
        mallory = stranger;
        trader = other;
        bob = vm.addr(BOB_PK);
        carol = vm.addr(CAROL_PK);
        fund(bob, 2000 ether, 10_000_000e6);
        fund(carol, 2000 ether, 10_000_000e6);
        approvePosm(bob);
        approvePosm(carol);
    }

    // ---------------------------------------------------------------- ERC721 permit (EIP-712)

    /// Independent domain: EIP712Domain(name,chainId,verifyingContract), name = PosM ERC721 name.
    function nftDomain(uint256 chain) internal view returns (bytes32) {
        return
            keccak256(
                abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(posm.name())), chain, address(posm))
            );
    }

    function nftDigest(uint256 chain, bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", nftDomain(chain), structHash));
    }

    function permitHash(address spender, uint256 id, uint256 nonce, uint256 sigDeadline)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(NFT_PERMIT_TYPEHASH, spender, id, nonce, sigDeadline));
    }

    function permitForAllHash(address op, bool approved, uint256 nonce, uint256 sigDeadline)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(NFT_PERMIT_FOR_ALL_TYPEHASH, op, approved, nonce, sigDeadline));
    }

    function signNftPermit(
        uint256 pk,
        address spender,
        uint256 id,
        uint256 nonce,
        uint256 sigDeadline
    ) internal view returns (bytes memory) {
        return signDigest(pk, nftDigest(block.chainid, permitHash(spender, id, nonce, sigDeadline)));
    }

    function signNftPermitForAll(
        uint256 pk,
        address op,
        bool approved,
        uint256 nonce,
        uint256 sigDeadline
    ) internal view returns (bytes memory) {
        return signDigest(
            pk, nftDigest(block.chainid, permitForAllHash(op, approved, nonce, sigDeadline))
        );
    }

    function permitCall(
        address spender,
        uint256 id,
        uint256 sigDeadline,
        uint256 nonce,
        bytes memory sig
    ) internal pure returns (bytes memory) {
        return abi.encodeWithSignature(
            "permit(address,uint256,uint256,uint256,bytes)", spender, id, sigDeadline, nonce, sig
        );
    }

    /// DECREASE_LIQUIDITY(0) + TAKE_PAIR: collect accrued fees only.
    function collectPlan(Market memory m, uint256 id, address recipient)
        internal
        pure
        returns (bytes memory)
    {
        return changePlan(m, id, 0, false, 0, 0, recipient);
    }

    /// INCREASE_LIQUIDITY + CLOSE_CURRENCY x2: principal debt is paid by the caller and any
    /// accrued-fee credit is paid to the caller (net settlement), so it works after fee accrual.
    function increaseClosePlan(Market memory m, uint256 id, uint256 l, uint128 max0, uint128 max1)
        internal
        pure
        returns (bytes memory)
    {
        bytes[] memory ps = new bytes[](3);
        ps[0] = abi.encode(id, l, max0, max1, bytes(""));
        ps[1] = abi.encode(m.key.currency0);
        ps[2] = abi.encode(m.key.currency1);
        return abi.encode(
            abi.encodePacked(
                b1(Actions.INCREASE_LIQUIDITY),
                b1(Actions.CLOSE_CURRENCY),
                b1(Actions.CLOSE_CURRENCY)
            ),
            ps
        );
    }
}
