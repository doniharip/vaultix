// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console} from "forge-std/Script.sol";
import {MockIDR} from "../src/MockIDR.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {IDeadlineLimit, VaultixEscrow} from "../src/VaultixEscrow.sol";
import {VaultixOptions} from "../src/VaultixOptions.sol";

/// @notice Deploy testnet, dijalankan oleh wallet owner. Owner, arbiter, dan treasury harus tiga wallet berbeda.
contract Deploy is Script {
    function run() external returns (MockUSDC usdc, MockIDR idr, VaultixEscrow escrow, VaultixOptions options) {
        address owner = vm.envAddress("OWNER_ADDRESS");
        address arbiter = vm.envAddress("ARBITER_ADDRESS");
        address treasury = vm.envAddress("TREASURY_ADDRESS");
        uint64 negotiation = uint64(vm.envOr("NEGOTIATION_SECONDS", uint256(48 hours)));
        require(owner != arbiter && owner != treasury && arbiter != treasury, "wallet peran harus berbeda");
        require(msg.sender == owner, "deploy harus dari wallet owner");

        vm.startBroadcast();
        usdc = new MockUSDC();
        idr = new MockIDR();
        escrow = new VaultixEscrow(usdc, owner, arbiter, treasury, 500, negotiation);
        options = new VaultixOptions(escrow, idr, owner);
        escrow.setOptions(IDeadlineLimit(address(options)));
        vm.stopBroadcast();

        console.log("MockUSDC      ", address(usdc));
        console.log("MockIDR       ", address(idr));
        console.log("VaultixEscrow ", address(escrow));
        console.log("VaultixOptions", address(options));
    }
}
