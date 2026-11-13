// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductPool} from "../../../src/lab/ConstantProductPool.sol";
import {ConstantProductMath} from "../../../src/lab/ConstantProductMath.sol";
import {MockLabToken} from "./MockLabToken.sol";
import {ReferenceAMM as Ref} from "./ReferenceAMM.sol";

interface HandlerVm {
    function prank(address sender) external;
}

/// @dev Only the explicitly allowlisted action selectors are fuzz targets.
contract AMMHandler {
    HandlerVm private constant vm =
        HandlerVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant M = type(uint112).max;
    uint256 private constant FUNDS = 1e50;
    ConstantProductPool public immutable pool;
    MockLabToken public immutable token0;
    MockLabToken public immutable token1;
    uint256 public immutable expectedFee;
    address[4] public actors;
    uint256 public r0;
    uint256 public r1;
    uint256 public supply;
    bool public initialized;
    uint256[4] public shares;
    uint256[4] public cash0;
    uint256[4] public cash1;
    uint256[4] public allowance0;
    uint256[4] public allowance1;
    uint256 public donation0;
    uint256 public donation1;
    // Success counters are updated only AFTER checked pool execution.
    uint256 public bootstraps;
    uint256 public reseeds;
    uint256 public adds;
    uint256 public removes;
    uint256 public swaps0;
    uint256 public swaps1;
    uint256 public donations;
    uint256 public fullWithdrawals;
    uint256 public expectedReverts;
    uint256 public ineligible;
    uint256 public attempts;
    uint256[8] public negativeCases;

    constructor(uint256 fee) {
        expectedFee = fee;
        token0 = new MockLabToken(18);
        token1 = new MockLabToken(6);
        pool = new ConstantProductPool(address(token0), address(token1), fee);
        actors = [address(this), address(0xa11ce), address(0xb0b), address(0xcafe)];
        for (uint256 i; i < 4; ++i) {
            token0.mint(actors[i], FUNDS);
            token1.mint(actors[i], FUNDS);
            cash0[i] = FUNDS;
            cash1[i] = FUNDS;
            allowance0[i] = type(uint256).max;
            allowance1[i] = type(uint256).max;
            vm.prank(actors[i]);
            token0.approve(address(pool), type(uint256).max);
            vm.prank(actors[i]);
            token1.approve(address(pool), type(uint256).max);
        }
    }

    function seed(uint256 entropy) external {
        ++attempts;
        if (supply != 0) {
            ++ineligible;
            return;
        }
        initialize(entropy);
        check();
    }

    function initialize(uint256 entropy) private {
        uint256 a = 1 + entropy % 1_000_000;
        uint256 b = 1 + (entropy >> 32) % 1_000_000;
        uint256 kind = entropy % 8;
        if (kind == 0) {
            a = 1;
            b = 1;
        }
        if (kind == 1) {
            a = M - 10000;
            b = M - 10000;
        }
        if (kind == 2) {
            a = 1;
            b = M;
        }
        uint256 s = Ref.root(a * b);
        if (!initialized) {
            pool.bootstrap(a, b);
            initialized = true;
            ++bootstraps;
        } else {
            (uint256 used0, uint256 used1, uint256 actualShares) =
                pool.addLiquidity(a, b, s, address(this), type(uint256).max);
            assert(used0 == a && used1 == b && actualShares == s);
            ++reseeds;
        }
        r0 = a;
        r1 = b;
        supply = s;
        shares[0] += s;
        cash0[0] -= a;
        cash1[0] -= b;
        allowance0[0] -= a;
        allowance1[0] -= b;
    }

    function live(uint256 entropy) private {
        if (supply == 0) initialize(entropy);
    }

    struct AddContext {
        uint256 payer;
        uint256 recipient;
        uint256 b0;
        uint256 b1;
        uint256 a;
        uint256 b;
        uint256 s;
    }

    function add(uint256 payerSeed, uint256 recipientSeed, uint256 entropy) external {
        ++attempts;
        live(entropy);
        AddContext memory c;
        c.payer = payerSeed % 4;
        c.recipient = recipientSeed % 4;
        c.b0 = 1 + entropy % 1_000_000;
        c.b1 = 1 + (entropy >> 64) % 1_000_000;
        (c.a, c.b, c.s) = Ref.addition(c.b0, c.b1, r0, r1, supply);
        bytes memory payload = abi.encodeCall(
            pool.addLiquidity, (c.b0, c.b1, c.s, actors[c.recipient], type(uint256).max)
        );
        if (c.s == 0) {
            reject(c.payer, payload, ConstantProductPool.ZeroShares.selector);
            return;
        }
        if (c.s > M - supply || c.a > M - r0 || c.b > M - r1) {
            reject(c.payer, payload, ConstantProductPool.LiquidityOutOfRange.selector);
            return;
        }
        assert(c.a <= c.b0 && c.b <= c.b1 && c.a * supply >= c.s * r0 && c.b * supply >= c.s * r1);
        vm.prank(actors[c.payer]);
        (uint256 actual0, uint256 actual1, uint256 actualS) =
            pool.addLiquidity(c.b0, c.b1, c.s, actors[c.recipient], type(uint256).max);
        assert(actual0 == c.a && actual1 == c.b && actualS == c.s);
        r0 += c.a;
        r1 += c.b;
        supply += c.s;
        shares[c.recipient] += c.s;
        cash0[c.payer] -= c.a;
        cash1[c.payer] -= c.b;
        allowance0[c.payer] -= c.a;
        allowance1[c.payer] -= c.b;
        ++adds;
        check();
    }

    function remove(uint256 actorSeed, uint256 entropy) external {
        ++attempts;
        live(entropy);
        uint256 owner = actorSeed % 4;
        if (shares[owner] == 0) {
            reject(
                owner,
                abi.encodeCall(pool.removeLiquidity, (1, 0, 0, actors[owner], type(uint256).max)),
                ConstantProductPool.InsufficientShares.selector
            );
            return;
        }
        redeem(owner, 1 + entropy % shares[owner]);
    }

    function redeem(uint256 owner, uint256 s) private {
        uint256 a = Ref.claim(s, r0, supply);
        uint256 b = Ref.claim(s, r1, supply);
        if (a == 0 || b == 0) {
            reject(
                owner,
                abi.encodeCall(pool.removeLiquidity, (s, 0, 0, actors[owner], type(uint256).max)),
                ConstantProductPool.ZeroWithdrawal.selector
            );
            return;
        }
        vm.prank(actors[owner]);
        (uint256 actual0, uint256 actual1) =
            pool.removeLiquidity(s, a, b, actors[owner], type(uint256).max);
        assert(actual0 == a && actual1 == b);
        r0 -= a;
        r1 -= b;
        supply -= s;
        shares[owner] -= s;
        cash0[owner] += a;
        cash1[owner] += b;
        ++removes;
        check();
    }

    function swap0(uint256 actorSeed, uint256 entropy) external {
        ++attempts;
        live(entropy);
        swap(actorSeed % 4, entropy, true);
    }

    function swap1(uint256 actorSeed, uint256 entropy) external {
        ++attempts;
        live(entropy);
        swap(actorSeed % 4, entropy, false);
    }

    struct SwapContext {
        uint256 x;
        uint256 y;
        uint256 a;
        uint256 recipient;
        uint256 out;
        address input;
    }

    function swap(uint256 payer, uint256 entropy, bool forward) private {
        SwapContext memory c;
        c.x = forward ? r0 : r1;
        c.y = forward ? r1 : r0;
        c.a = 1 + entropy % 100000;
        c.recipient = (payer + 1) % 4;
        c.input = forward ? address(token0) : address(token1);
        bytes memory payload = abi.encodeCall(
            pool.swapExactInput, (c.input, c.a, 0, actors[c.recipient], type(uint256).max)
        );
        if (c.a > M - c.x) {
            reject(payer, payload, ConstantProductMath.InputOutOfRange.selector);
            return;
        }
        c.out = Ref.output(c.a, c.x, c.y, expectedFee);
        if (c.out == 0) {
            reject(payer, payload, ConstantProductMath.ZeroOutput.selector);
            return;
        }
        uint256 k = r0 * r1;
        {
            uint256 adjusted = c.x * 10000 + c.a * (10000 - expectedFee);
            assert((c.y - c.out) * adjusted >= c.x * c.y * 10000);
            assert((c.y - c.out - 1) * adjusted < c.x * c.y * 10000);
        }
        vm.prank(actors[payer]);
        assert(
            pool.swapExactInput(c.input, c.a, c.out, actors[c.recipient], type(uint256).max)
                == c.out
        );
        if (forward) {
            r0 += c.a;
            r1 -= c.out;
            cash0[payer] -= c.a;
            cash1[c.recipient] += c.out;
            allowance0[payer] -= c.a;
            ++swaps0;
        } else {
            r1 += c.a;
            r0 -= c.out;
            cash1[payer] -= c.a;
            cash0[c.recipient] += c.out;
            allowance1[payer] -= c.a;
            ++swaps1;
        }
        assert(r0 * r1 >= k);
        check();
    }

    function donate(uint256 actorSeed, uint256 entropy, bool first) external {
        ++attempts;
        uint256 actor = actorSeed % 4;
        uint256 a = 1 + entropy % 10000;
        vm.prank(actors[actor]);
        assert((first ? token0 : token1).transfer(address(pool), a));
        if (first) {
            cash0[actor] -= a;
            donation0 += a;
        } else {
            cash1[actor] -= a;
            donation1 += a;
        }
        ++donations;
        check();
    }

    function fullWithdrawal() external {
        ++attempts;
        if (supply == 0) {
            ++ineligible;
            return;
        }
        // Each owner redeems itself; never impersonate another owner as a caller's privilege.
        for (uint256 i; i < 4; ++i) {
            if (shares[i] != 0) redeem(i, shares[i]);
        }
        if (supply == 0) ++fullWithdrawals;
        else ++ineligible; // Documented dust policy may prevent some owners' exits.
        check();
    }

    function negative(uint256 actorSeed, uint256 kindSeed) external {
        ++attempts;
        live(kindSeed);
        uint256 actor = actorSeed % 4;
        uint256 kind = kindSeed % 8;
        if (kind == 0) {
            reject(
                actor,
                abi.encodeCall(
                    pool.removeLiquidity,
                    (shares[actor] + 1, 0, 0, actors[actor], type(uint256).max)
                ),
                ConstantProductPool.InsufficientShares.selector
            );
        } else if (kind == 1) {
            reject(
                actor,
                abi.encodeCall(pool.addLiquidity, (1, 1, 0, actors[actor], 0)),
                ConstantProductPool.Expired.selector
            );
        } else if (kind == 2) {
            reject(
                actor,
                abi.encodeCall(pool.removeLiquidity, (0, 0, 0, actors[actor], type(uint256).max)),
                ConstantProductPool.InvalidAmount.selector
            );
        } else {
            uint256 s = shares[actor];
            if (s == 0 || Ref.claim(s, r0, supply) == 0 || Ref.claim(s, r1, supply) == 0) {
                ++ineligible;
                return;
            }
            bytes memory payload =
                abi.encodeCall(pool.removeLiquidity, (s, 0, 0, actors[actor], type(uint256).max));
            if (kind == 3) {
                payload = abi.encodeCall(
                    pool.removeLiquidity, (s, r0 + 1, 0, actors[actor], type(uint256).max)
                );
                reject(actor, payload, ConstantProductPool.LiquiditySlippage.selector);
            } else if (kind == 4) {
                token1.configure(true, false, false, false, false);
                reject(actor, payload, ConstantProductPool.TransferFailed.selector);
                token1.configure(false, false, false, false, false);
            } else if (kind == 5) {
                token1.configure(false, false, false, false, true);
                reject(actor, payload, ConstantProductPool.BalanceMismatch.selector);
                token1.configure(false, false, false, false, false);
            } else if (kind == 6) {
                token1.configureCallbackData(
                    abi.encodeCall(pool.addLiquidity, (1, 1, 0, actors[actor], type(uint256).max))
                );
                token1.configureCallback(address(pool), true);
                reject(actor, payload, ConstantProductPool.TransferFailed.selector);
                token1.configureCallback(address(0), false);
                token1.configureCallbackData("");
            } else {
                // Deposit after temporarily revoking allowance; only run if its quote is valid.
                (uint256 a, uint256 b, uint256 mint) = Ref.addition(100, 100, r0, r1, supply);
                if (mint == 0 || mint > M - supply || a > M - r0 || b > M - r1) {
                    ++ineligible;
                    return;
                }
                vm.prank(actors[actor]);
                token1.approve(address(pool), 0);
                reject(
                    actor,
                    abi.encodeCall(
                        pool.addLiquidity, (100, 100, 0, actors[actor], type(uint256).max)
                    ),
                    ConstantProductPool.TransferFailed.selector
                );
                vm.prank(actors[actor]);
                token1.approve(address(pool), allowance1[actor]);
            }
        }
        ++negativeCases[kind];
        check();
    }

    function reject(uint256 actor, bytes memory payload, bytes4 selector) private {
        bytes32 before = fingerprint();
        vm.prank(actors[actor]);
        (bool ok, bytes memory data) = address(pool).call(payload);
        assert(!ok && keccak256(data) == keccak256(abi.encodeWithSelector(selector)));
        assert(fingerprint() == before);
        ++expectedReverts;
    }

    function fingerprint() public view returns (bytes32 h) {
        h = keccak256(
            abi.encode(
                pool.reserve0(),
                pool.reserve1(),
                pool.totalSupply(),
                pool.bootstrapped(),
                token0.balanceOf(address(pool)),
                token1.balanceOf(address(pool)),
                token0.totalSupply(),
                token1.totalSupply()
            )
        );
        for (uint256 i; i < 4; ++i) {
            h = keccak256(
                abi.encode(
                    h,
                    pool.balanceOf(actors[i]),
                    token0.balanceOf(actors[i]),
                    token1.balanceOf(actors[i]),
                    token0.allowance(actors[i], address(pool)),
                    token1.allowance(actors[i], address(pool))
                )
            );
        }
    }

    function check() public view {
        assert(pool.feeBps() == expectedFee);
        assert(token0.totalSupply() == 4 * FUNDS && token1.totalSupply() == 4 * FUNDS);
        assert(
            pool.reserve0() == r0 && pool.reserve1() == r1 && pool.totalSupply() == supply
                && pool.bootstrapped() == initialized
        );
        assert(
            token0.balanceOf(address(pool)) == r0 + donation0
                && token1.balanceOf(address(pool)) == r1 + donation1
        );
        (uint256 d0, uint256 d1) = pool.surplus();
        assert(d0 == donation0 && d1 == donation1);
        uint256 sum;
        for (uint256 i; i < 4; ++i) {
            assert(pool.balanceOf(actors[i]) == shares[i]);
            assert(
                token0.balanceOf(actors[i]) == cash0[i] && token1.balanceOf(actors[i]) == cash1[i]
            );
            assert(
                token0.allowance(actors[i], address(pool)) == allowance0[i]
                    && token1.allowance(actors[i], address(pool)) == allowance1[i]
            );
            sum += shares[i];
        }
        assert(sum == supply && r0 <= M && r1 <= M && supply <= M);
        if (supply == 0) assert(r0 == 0 && r1 == 0);
        else assert(r0 != 0 && r1 != 0 && supply * supply <= r0 * r1);
    }
}
