// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ConstantProductPool} from "../../../src/lab/ConstantProductPool.sol";

/// @dev Adversarial test utility only. Unrestricted mint/burn/configuration is NOT production token logic.
contract MockLabToken {
    event Transfer(address indexed from, address indexed to, uint256 amount);
    event Approval(address indexed owner, address indexed spender, uint256 amount);
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    bool public failTransfer;
    bool public failFrom;
    bool public revertFrom;
    bool public noReturn;
    bool public tax;
    address public callbackPool;
    bool public bubbleCallback;
    bytes32 public callbackError;
    uint256 public callbackCount;
    bytes public callbackData;
    uint256 public returnMode;

    constructor(uint8 precision) {
        decimals = precision;
    }

    function mint(address to, uint256 amount) external {
        require(to != address(0), "recipient");
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function burn(address from, uint256 amount) external {
        balanceOf[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function configure(bool transferFail, bool fromFail, bool fromRevert, bool noData, bool taxed)
        external
    {
        failTransfer = transferFail;
        failFrom = fromFail;
        revertFrom = fromRevert;
        noReturn = noData;
        tax = taxed;
    }

    function configureCallback(address pool, bool bubble) external {
        callbackPool = pool;
        bubbleCallback = bubble;
    }

    function configureCallbackData(bytes calldata data) external {
        callbackData = data;
    }

    function configureReturnMode(uint256 mode) external {
        returnMode = mode;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        move(msg.sender, to, amount);
        callback();
        malformedReturn();
        if (noReturn) assembly { return(0, 0) }
        return !failTransfer;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(!revertFrom, "mock revert");
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        allowance[from][msg.sender] = allowed - amount;
        move(from, to, amount);
        callback();
        malformedReturn();
        if (noReturn) assembly { return(0, 0) }
        return !failFrom;
    }

    function move(address from, address to, uint256 amount) private {
        require(to != address(0), "recipient");
        require(balanceOf[from] >= amount, "balance");
        uint256 charge = tax && amount != 0 ? amount / 100 + 1 : 0;
        balanceOf[from] -= amount;
        balanceOf[to] += amount - charge;
        emit Transfer(from, to, amount - charge);
        if (charge != 0) {
            totalSupply -= charge;
            emit Transfer(from, address(0), charge);
        }
    }

    function malformedReturn() private view {
        uint256 mode = returnMode;
        if (mode == 1) {
            assembly {
                mstore(0, 2)
                return(0, 32)
            }
        }
        if (mode == 2) {
            assembly {
                mstore(0, 1)
                return(31, 1)
            }
        }
        if (mode == 3) {
            assembly {
                mstore(0, 1)
                mstore(32, 0)
                return(0, 64)
            }
        }
    }

    function callback() private {
        if (callbackPool == address(0)) return;
        ++callbackCount;
        bytes memory payload = callbackData;
        if (payload.length == 0) {
            payload = abi.encodeCall(
                ConstantProductPool.swapExactInput,
                (address(this), 1, 0, address(0xbeef), type(uint256).max)
            );
        }
        (bool ok, bytes memory data) = callbackPool.call(payload);
        require(!ok, "reentrancy unexpectedly succeeded");
        callbackError = keccak256(data);
        if (bubbleCallback) revert("callback propagated");
    }
}
