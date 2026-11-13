// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @dev Test-only, unrestricted mint. MockUSDC is not USD-backed or real USDC.
contract MockUSDC is ERC20("MockUSDC DEMO", "MockUSDC", 6) {
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
