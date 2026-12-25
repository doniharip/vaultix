// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {MockIDR} from "../src/MockIDR.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {IDeadlineLimit, VaultixEscrow} from "../src/VaultixEscrow.sol";
import {VaultixOptions} from "../src/VaultixOptions.sol";

abstract contract Base is Test {
    MockUSDC usdc;
    MockIDR idr;
    VaultixEscrow escrow;
    VaultixOptions options;

    address owner = makeAddr("owner");
    address arbiter = makeAddr("arbiter");
    address treasury = makeAddr("treasury");
    address freelancer = makeAddr("freelancer");
    address client = makeAddr("client");
    address seller = makeAddr("seller");
    address stranger = makeAddr("stranger");

    uint128 constant PRICE = 1_000e6;
    uint64 constant DURATION = 14 days;
    bytes32 constant TERMS = keccak256("terms");
    bytes32 constant NOTE = keccak256("note");

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        usdc = new MockUSDC();
        idr = new MockIDR();
        _deploy(48 hours);
        deal(address(usdc), client, PRICE);
    }

    function _deploy(uint64 negotiation) internal {
        escrow = new VaultixEscrow(usdc, owner, arbiter, treasury, 500, negotiation);
        options = new VaultixOptions(escrow, idr, owner);
        vm.prank(owner);
        escrow.setOptions(IDeadlineLimit(address(options)));
        vm.prank(client);
        usdc.approve(address(escrow), type(uint256).max);
        vm.prank(freelancer);
        usdc.approve(address(options), type(uint256).max);
        vm.prank(seller);
        idr.approve(address(options), type(uint256).max);
    }

    function _create() internal returns (uint256 id) {
        vm.prank(freelancer);
        id = escrow.createOrder(client, PRICE, DURATION, TERMS);
    }

    function _active() internal returns (uint256 id) {
        id = _create();
        vm.prank(client);
        escrow.fundOrder(id, TERMS);
    }

    function _submit(uint256 id) internal {
        vm.prank(freelancer);
        escrow.submitWork(id, NOTE);
    }

    function _submitted() internal returns (uint256 id) {
        id = _active();
        _submit(id);
    }

    function _reject(uint256 id) internal {
        vm.prank(client);
        escrow.rejectWork(id, NOTE);
    }

    function _disputed() internal returns (uint256 id) {
        id = _submitted();
        _reject(id);
    }

    function _assertStatus(uint256 id, VaultixEscrow.Status s) internal view {
        assertEq(uint8(escrow.getOrder(id).status), uint8(s), "status");
    }

    function _invalid(VaultixEscrow.Status s) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VaultixEscrow.InvalidStatus.selector, s);
    }

    /// Angka penerimaan sesuai PRD 5.4.
    function _assertPaid(uint256 id, uint256 toFreelancer, uint256 toClient, uint256 fee) internal view {
        assertEq(usdc.balanceOf(freelancer), toFreelancer, "freelancer");
        assertEq(usdc.balanceOf(client), toClient, "client");
        assertEq(usdc.balanceOf(treasury), fee, "fee");
        assertEq(usdc.balanceOf(address(escrow)), 0, "escrow");
        assertEq(escrow.getOrder(id).paidToFreelancer, toFreelancer, "paidToFreelancer");
    }
}
