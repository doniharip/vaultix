// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.t.sol";
import {VaultixEscrow} from "../src/VaultixEscrow.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {IDeadlineLimit} from "../src/VaultixEscrow.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract OrderTest is Base {
    // --- createOrder

    function test_create_storesTerms_withoutDeposit() public {
        uint256 id = _create();
        VaultixEscrow.Order memory o = escrow.getOrder(id);
        assertEq(id, 1);
        assertEq(o.freelancer, freelancer);
        assertEq(o.client, client);
        assertEq(o.price, PRICE);
        assertEq(o.feeBps, 500);
        assertEq(o.fundBy, block.timestamp + 48 hours);
        assertEq(o.termsHash, TERMS);
        _assertStatus(id, VaultixEscrow.Status.Created);
        assertEq(usdc.balanceOf(address(escrow)), 0);
    }

    function _expectCreateRevert(address from, address to, uint128 p, uint64 d, bytes32 h, bytes4 err) internal {
        vm.prank(from);
        vm.expectRevert(err);
        escrow.createOrder(to, p, d, h);
    }

    function test_create_rejectsBadInput() public {
        bytes4 addr = VaultixEscrow.InvalidAddress.selector;
        bytes4 dur = VaultixEscrow.InvalidDuration.selector;
        _expectCreateRevert(freelancer, address(0), PRICE, DURATION, TERMS, addr);
        _expectCreateRevert(freelancer, freelancer, PRICE, DURATION, TERMS, addr);
        _expectCreateRevert(freelancer, arbiter, PRICE, DURATION, TERMS, addr);
        _expectCreateRevert(arbiter, client, PRICE, DURATION, TERMS, addr);
        _expectCreateRevert(freelancer, client, 1e6 - 1, DURATION, TERMS, VaultixEscrow.InvalidAmount.selector);
        _expectCreateRevert(freelancer, client, PRICE, 1 hours - 1, TERMS, dur);
        _expectCreateRevert(freelancer, client, PRICE, 90 days + 1, TERMS, dur);
        _expectCreateRevert(freelancer, client, PRICE, DURATION, bytes32(0), VaultixEscrow.InvalidTerms.selector);
    }

    function test_create_acceptsExactLimits() public {
        vm.startPrank(freelancer);
        escrow.createOrder(client, 1e6, 1 hours, "a");
        escrow.createOrder(client, 1e6, 90 days, "b");
        vm.stopPrank();
        assertEq(escrow.orderCount(), 2);
    }

    function test_terms_uniquePerFreelancer() public {
        _create();
        _expectCreateRevert(freelancer, client, PRICE, DURATION, TERMS, VaultixEscrow.InvalidTerms.selector);
        vm.prank(stranger);
        escrow.createOrder(client, PRICE, DURATION, TERMS);
    }

    // --- cancelOrder

    function test_cancel_evenAfterExpiry() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 90 days);
        vm.prank(freelancer);
        escrow.cancelOrder(id);
        _assertStatus(id, VaultixEscrow.Status.Cancelled);
    }

    function test_cancel_rejects() public {
        uint256 id = _create();
        vm.prank(client);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.cancelOrder(id);

        vm.prank(client);
        escrow.fundOrder(id, TERMS);
        vm.prank(freelancer);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Active));
        escrow.cancelOrder(id);
    }

    // --- fundOrder

    function test_fund_startsDeadline_atLastSecond() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 48 hours);
        vm.prank(client);
        escrow.fundOrder(id, TERMS);
        assertEq(escrow.getOrder(id).deadline, block.timestamp + DURATION);
        assertEq(usdc.balanceOf(address(escrow)), PRICE);
    }

    function test_fund_rejects() public {
        uint256 id = _create();
        vm.prank(stranger);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.fundOrder(id, TERMS);

        vm.startPrank(client);
        vm.expectRevert(VaultixEscrow.InvalidTerms.selector);
        escrow.fundOrder(id, NOTE);
        vm.expectRevert(_invalid(VaultixEscrow.Status.None));
        escrow.fundOrder(99, TERMS);
        vm.warp(block.timestamp + 48 hours + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.fundOrder(id, TERMS);
        vm.stopPrank();
    }

    // --- extendDeadline

    function test_extend_withinLateWindow_letsFreelancerSubmit() public {
        uint256 id = _active();
        uint64 deadline = escrow.getOrder(id).deadline;
        vm.warp(deadline + 48 hours);
        vm.prank(client);
        escrow.extendDeadline(id, uint64(block.timestamp + 1 days));
        vm.prank(freelancer);
        escrow.submitWork(id, NOTE);
        _assertStatus(id, VaultixEscrow.Status.Submitted);
    }

    function test_extend_rejects() public {
        uint256 id = _active();
        uint64 deadline = escrow.getOrder(id).deadline;
        vm.prank(freelancer);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.extendDeadline(id, deadline + 1);

        vm.startPrank(client);
        vm.expectRevert(VaultixEscrow.InvalidDeadline.selector);
        escrow.extendDeadline(id, deadline);
        vm.expectRevert(VaultixEscrow.InvalidDeadline.selector);
        escrow.extendDeadline(id, uint64(block.timestamp + 90 days + 1));
        vm.warp(deadline + 10);
        vm.expectRevert(VaultixEscrow.InvalidDeadline.selector);
        escrow.extendDeadline(id, deadline + 5);
        vm.warp(deadline + 48 hours + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.extendDeadline(id, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        vm.prank(stranger);
        escrow.claimRefund(id);
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Refunded));
        escrow.extendDeadline(id, uint64(block.timestamp + 1 days));
    }

    // --- submitWork

    function test_submit_boundary() public {
        uint256 id = _active();
        uint64 deadline = escrow.getOrder(id).deadline;
        vm.prank(client);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.submitWork(id, NOTE);

        vm.startPrank(freelancer);
        vm.warp(deadline + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.submitWork(id, NOTE);
        vm.warp(deadline);
        escrow.submitWork(id, NOTE);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Submitted));
        escrow.submitWork(id, NOTE);
        vm.stopPrank();
        assertEq(escrow.getOrder(id).reviewDeadline, deadline + 48 hours);
    }

    // --- confirmCompletion

    function test_confirm_paysFreelancer() public {
        uint256 id = _submitted();
        vm.prank(client);
        escrow.confirmCompletion(id, 4);
        _assertPaid(id, 950e6, 0, 50e6);
        assertEq(escrow.getOrder(id).stars, 4);
    }

    function test_confirm_whileActiveAfterDeadline() public {
        uint256 id = _active();
        vm.warp(escrow.getOrder(id).deadline + 10 minutes);
        vm.prank(client);
        escrow.confirmCompletion(id, 5);
        _assertPaid(id, 950e6, 0, 50e6);
    }

    function test_confirm_rejects() public {
        uint256 created = _create();
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Created));
        escrow.confirmCompletion(created, 5);

        vm.prank(client);
        escrow.fundOrder(created, TERMS);
        vm.prank(freelancer);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.confirmCompletion(created, 5);

        vm.startPrank(client);
        vm.expectRevert(VaultixEscrow.InvalidStars.selector);
        escrow.confirmCompletion(created, 0);
        vm.expectRevert(VaultixEscrow.InvalidStars.selector);
        escrow.confirmCompletion(created, 6);
        escrow.confirmCompletion(created, 5);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Completed));
        escrow.confirmCompletion(created, 5);
        vm.stopPrank();
    }

    // --- claimAfterReview

    function test_claimAfterReview_byAnyoneWithoutRating() public {
        uint256 id = _submitted();
        vm.warp(escrow.getOrder(id).reviewDeadline);
        vm.prank(stranger);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.claimAfterReview(id);
        vm.warp(block.timestamp + 1);
        vm.prank(stranger);
        escrow.claimAfterReview(id);
        _assertPaid(id, 950e6, 0, 50e6);
        assertEq(escrow.getOrder(id).stars, 0);
    }

    function test_claimAfterReview_requiresSubmitted() public {
        uint256 id = _active();
        vm.expectRevert(_invalid(VaultixEscrow.Status.Active));
        escrow.claimAfterReview(id);
    }

    // --- requestExtension

    function test_requestExtension_onlyRecordsUntilClientAgrees() public {
        uint256 id = _active();
        uint64 deadline = escrow.getOrder(id).deadline;
        vm.prank(client);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.requestExtension(id, deadline + 1 days);

        vm.startPrank(freelancer);
        vm.expectRevert(VaultixEscrow.InvalidDeadline.selector);
        escrow.requestExtension(id, deadline);
        vm.warp(deadline);
        vm.expectEmit();
        emit VaultixEscrow.ExtensionRequested(id, deadline + 1 days);
        escrow.requestExtension(id, deadline + 1 days);
        vm.warp(deadline + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.requestExtension(id, deadline + 1 days);
        vm.stopPrank();
        assertEq(escrow.getOrder(id).deadline, deadline);
    }

    // --- claimRefund dan refundClient

    function test_claimRefund_clientFirst_fullRefund() public {
        uint256 id = _active();
        uint64 deadline = escrow.getOrder(id).deadline;
        vm.warp(deadline);
        vm.prank(client);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.claimRefund(id);
        vm.warp(deadline + 1);
        vm.prank(stranger);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.claimRefund(id);
        vm.prank(client);
        escrow.claimRefund(id);
        _assertStatus(id, VaultixEscrow.Status.Refunded);
        _assertPaid(id, 0, 1_000e6, 0);
    }

    function test_claimRefund_anyoneAfterWindow() public {
        uint256 id = _active();
        vm.warp(escrow.getOrder(id).deadline + 48 hours);
        vm.prank(stranger);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.claimRefund(id);
        vm.warp(block.timestamp + 1);
        vm.prank(stranger);
        escrow.claimRefund(id);
        _assertPaid(id, 0, 1_000e6, 0);
    }

    function test_claimRefund_neverAfterSubmission() public {
        uint256 id = _submitted();
        vm.warp(block.timestamp + 90 days);
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Submitted));
        escrow.claimRefund(id);
    }

    function test_refundClient_fromEveryOpenStatus() public {
        uint256 snapshot = vm.snapshotState();
        for (uint256 i; i < 3; i++) {
            uint256 id = i == 0 ? _active() : i == 1 ? _submitted() : _disputed();
            vm.prank(client);
            vm.expectRevert(VaultixEscrow.Unauthorized.selector);
            escrow.refundClient(id);
            vm.prank(freelancer);
            escrow.refundClient(id);
            _assertPaid(id, 0, 1_000e6, 0);
            vm.prank(freelancer);
            vm.expectRevert(_invalid(VaultixEscrow.Status.Refunded));
            escrow.refundClient(id);
            vm.revertToState(snapshot);
        }
    }

    function test_refundClient_requiresFunds() public {
        uint256 id = _create();
        vm.prank(freelancer);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Created));
        escrow.refundClient(id);
    }

    // --- rateOrder

    function test_rate_afterRefund_atLastSecond() public {
        uint256 id = _active();
        vm.warp(escrow.getOrder(id).deadline + 1);
        vm.startPrank(client);
        escrow.claimRefund(id);
        vm.warp(block.timestamp + 14 days);
        escrow.rateOrder(id, 1);
        vm.expectRevert(VaultixEscrow.AlreadyRated.selector);
        escrow.rateOrder(id, 5);
        vm.stopPrank();
        assertEq(escrow.getOrder(id).stars, 1);
    }

    function test_rate_rejects() public {
        uint256 id = _submitted();
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Submitted));
        escrow.rateOrder(id, 5);
        vm.warp(block.timestamp + 48 hours + 1);
        escrow.claimAfterReview(id);
        vm.prank(freelancer);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.rateOrder(id, 5);
        vm.warp(block.timestamp + 14 days + 1);
        vm.prank(client);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.rateOrder(id, 5);
    }

    function test_rate_rejectsCancelled() public {
        uint256 id = _create();
        vm.prank(freelancer);
        escrow.cancelOrder(id);
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Cancelled));
        escrow.rateOrder(id, 1);
    }

    // --- Owner

    function test_owner_onlyOwner() public {
        bytes memory err = abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger);
        vm.startPrank(stranger);
        vm.expectRevert(err);
        escrow.setFee(1);
        vm.expectRevert(err);
        escrow.setArbiter(stranger);
        vm.expectRevert(err);
        escrow.setTreasury(stranger);
        vm.expectRevert(err);
        escrow.pause();
        vm.expectRevert(err);
        escrow.unpause();
        vm.stopPrank();
    }

    function test_owner_validatesInput() public {
        vm.startPrank(owner);
        vm.expectRevert(VaultixEscrow.InvalidFee.selector);
        escrow.setFee(1_001);
        vm.expectRevert(VaultixEscrow.InvalidAddress.selector);
        escrow.setArbiter(address(0));
        vm.expectRevert(VaultixEscrow.InvalidAddress.selector);
        escrow.setTreasury(address(0));
        vm.expectRevert(VaultixEscrow.InvalidAddress.selector);
        escrow.setTreasury(address(escrow));
        vm.stopPrank();
        vm.expectRevert(VaultixEscrow.InvalidAddress.selector);
        new VaultixEscrow(IERC20(address(0)), owner, arbiter, treasury, 500, 48 hours);
        vm.expectRevert(VaultixEscrow.InvalidDuration.selector);
        new VaultixEscrow(usdc, owner, arbiter, treasury, 500, 48 hours + 1);
    }

    function test_fee_lockedAtCreation() public {
        uint256 id = _submitted();
        vm.startPrank(owner);
        escrow.setFee(1_000);
        escrow.setTreasury(stranger);
        vm.stopPrank();
        vm.prank(client);
        escrow.confirmCompletion(id, 5);
        assertEq(usdc.balanceOf(stranger), 50e6); // tetap 5%, bukan 10%
    }

    function test_pause_blocksOnlyNewMoney() public {
        uint256 open = _create();
        vm.prank(owner);
        escrow.pause();
        vm.prank(client);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.fundOrder(open, TERMS);
        vm.prank(freelancer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        escrow.createOrder(client, PRICE, DURATION, NOTE);
        vm.prank(freelancer);
        escrow.cancelOrder(open);

        vm.prank(owner);
        escrow.unpause();
        vm.prank(freelancer);
        uint256 id = escrow.createOrder(client, PRICE, DURATION, NOTE);
        vm.prank(client);
        escrow.fundOrder(id, NOTE);
        vm.prank(owner);
        escrow.pause();
        vm.prank(freelancer);
        escrow.submitWork(id, NOTE);
        vm.prank(client);
        escrow.confirmCompletion(id, 5);
        _assertPaid(id, 950e6, 0, 50e6);
    }

    function test_faucet() public {
        vm.prank(stranger);
        usdc.faucet();
        assertEq(usdc.balanceOf(stranger), 10_000e6);
        assertEq(usdc.decimals(), 6);
        vm.prank(stranger);
        idr.faucet();
        assertEq(idr.balanceOf(stranger), 200_000_000e2);
        assertEq(idr.decimals(), 2);
    }

    function test_setOptions_onceByOwner() public {
        vm.prank(owner);
        vm.expectRevert(VaultixEscrow.AlreadySet.selector);
        escrow.setOptions(IDeadlineLimit(address(options)));

        VaultixEscrow fresh = new VaultixEscrow(usdc, owner, arbiter, treasury, 500, 48 hours);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        fresh.setOptions(IDeadlineLimit(address(options)));
        vm.prank(owner);
        vm.expectRevert(VaultixEscrow.InvalidAddress.selector);
        fresh.setOptions(IDeadlineLimit(stranger));
    }

    // --- Fuzz

    function testFuzz_normalPayout(uint128 price, uint16 fee) public {
        price = uint128(bound(price, 1e6, 1e30));
        fee = uint16(bound(fee, 0, 1_000));
        vm.prank(owner);
        escrow.setFee(fee);
        deal(address(usdc), client, price);
        vm.prank(freelancer);
        uint256 id = escrow.createOrder(client, price, DURATION, TERMS);
        vm.startPrank(client);
        escrow.fundOrder(id, TERMS);
        escrow.confirmCompletion(id, 5);
        vm.stopPrank();
        uint256 expectedFee = uint256(price) * fee / 10_000;
        _assertPaid(id, price - expectedFee, 0, expectedFee);
    }
}
