// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Stablecoin rupiah tiruan untuk testnet, 1 token = Rp1. Siapa pun bisa mencetaknya, jadi tidak punya nilai.
contract MockIDR is ERC20 {
    uint256 public constant FAUCET_AMOUNT = 200_000_000e2;

    constructor() ERC20("Mock Rupiah", "mIDR") {}

    function decimals() public pure override returns (uint8) {
        return 2;
    }

    function faucet() external {
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
