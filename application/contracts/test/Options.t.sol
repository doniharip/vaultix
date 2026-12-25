// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.t.sol";
import {IDeadlineLimit, VaultixEscrow} from "../src/VaultixEscrow.sol";
import {VaultixOptions} from "../src/VaultixOptions.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract OptionsTest is Base {
    uint128 constant STRIKE = 16_000;
    uint128 constant PREMIUM = 20e6;
    uint256 constant LOCKED = 15_200_000e2; // 950 USDC di kurs Rp16.000

    uint64 start;

    function setUp() public override {
        super.setUp();
        start = uint64(block.timestamp);
        deal(address(usdc), freelancer, 100e6);
        deal(address(idr), seller, LOCKED);
    }

    function _request(uint256 id, uint64 expiry) internal {
        vm.prank(freelancer);
        options.requestOption(id, STRIKE, PREMIUM, expiry);
    }

    function _accept(uint256 id, uint64 expiry) internal {
        vm.prank(seller);
        options.acceptOption(id, STRIKE, PREMIUM, expiry);
    }

    /// Order aktif dengan opsi aktif yang berakhir pada hari tertentu sejak pendanaan.
    function _covered(uint256 day) internal returns (uint256 id) {
        id = _active();
        uint64 expiry = start + uint64(day * 1 days);
        _request(id, expiry);
        _accept(id, expiry);
    }

    function _complete(uint256 id) internal {
        vm.prank(client);
        escrow.confirmCompletion(id, 5);
    }

    function _status(uint256 id, VaultixOptions.Status s) internal view {
        assertEq(uint8(options.getOption(id).status), uint8(s), "status opsi");
    }

    function _bad(VaultixOptions.Status s) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VaultixOptions.InvalidStatus.selector, s);
    }

    function _badOrder(VaultixEscrow.Status s) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VaultixOptions.InvalidOrderStatus.selector, s);
    }

    // --- Permintaan

    function test_request_holdsPremium_andCancelReturnsIt() public {
        uint256 id = _active();
        _request(id, start + 17 days);
        assertEq(options.getOption(id).notional, 950e6);
        assertEq(usdc.balanceOf(address(options)), PREMIUM);
        vm.prank(stranger);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.cancelRequest(id);
        vm.prank(freelancer);
        options.cancelRequest(id);
        assertEq(usdc.balanceOf(freelancer), 100e6);
        _request(id, start + 28 days); // boleh meminta lagi
        _status(id, VaultixOptions.Status.Requested);
    }

    function test_request_expiryLimits() public {
        uint256 id = _active();
        vm.startPrank(freelancer);
        vm.expectRevert(VaultixOptions.InvalidExpiry.selector);
        options.requestOption(id, STRIKE, PREMIUM, start + 17 days - 1);
        vm.expectRevert(VaultixOptions.InvalidExpiry.selector);
        options.requestOption(id, STRIKE, PREMIUM, start + 120 days + 1);
        options.requestOption(id, STRIKE, PREMIUM, start + 120 days);
        vm.expectRevert(_bad(VaultixOptions.Status.Requested));
        options.requestOption(id, STRIKE, PREMIUM, start + 120 days);
        vm.stopPrank();
    }

    function test_request_rejects() public {
        uint256 id = _create();
        vm.prank(freelancer);
        vm.expectRevert(_badOrder(VaultixEscrow.Status.Created));
        options.requestOption(id, STRIKE, PREMIUM, start + 17 days);
        vm.prank(client);
        escrow.fundOrder(id, TERMS);
        vm.prank(client);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.requestOption(id, STRIKE, PREMIUM, start + 17 days);

        vm.startPrank(freelancer);
        uint128 tooHigh = options.MAX_STRIKE() + 1;
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.requestOption(id, 0, PREMIUM, start + 17 days);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.requestOption(id, tooHigh, PREMIUM, start + 17 days);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.requestOption(id, STRIKE, 0, start + 17 days);
        vm.warp(start + 14 days + 1);
        vm.expectRevert(VaultixOptions.TooLate.selector);
        options.requestOption(id, STRIKE, PREMIUM, start + 28 days);
        vm.stopPrank();
    }

    function test_accept_locksRupiah_paysPremium() public {
        uint256 id = _covered(17);
        assertEq(idr.balanceOf(address(options)), LOCKED);
        assertEq(idr.balanceOf(seller), 0);
        assertEq(usdc.balanceOf(seller), PREMIUM);
        _status(id, VaultixOptions.Status.Active);
        vm.prank(freelancer);
        vm.expectRevert(_bad(VaultixOptions.Status.Active));
        options.cancelRequest(id);
    }

    function test_accept_rejects() public {
        uint256 id = _active();
        uint64 expiry = start + 17 days;
        vm.prank(seller);
        vm.expectRevert(_bad(VaultixOptions.Status.None));
        options.acceptOption(id, STRIKE, PREMIUM, expiry);
        _request(id, expiry);

        address[3] memory parties = [client, freelancer, arbiter];
        for (uint256 i; i < 3; i++) {
            vm.prank(parties[i]);
            vm.expectRevert(VaultixOptions.Unauthorized.selector);
            options.acceptOption(id, STRIKE, PREMIUM, expiry);
        }
        vm.startPrank(seller);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.acceptOption(id, STRIKE - 1, PREMIUM, expiry);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.acceptOption(id, STRIKE, PREMIUM + 1, expiry);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.acceptOption(id, STRIKE, PREMIUM, expiry + 1);
        vm.warp(start + 14 days + 1);
        vm.expectRevert(VaultixOptions.TooLate.selector);
        options.acceptOption(id, STRIKE, PREMIUM, expiry);
        vm.stopPrank();
    }

    function test_accept_failsIfDeadlineMovedOrOrderClosed() public {
        uint256 id = _active();
        uint64 expiry = start + 17 days;
        _request(id, expiry);
        vm.prank(client);
        escrow.extendDeadline(id, start + 15 days); // belum ada opsi aktif, jadi belum dibatasi
        vm.prank(seller);
        vm.expectRevert(VaultixOptions.InvalidExpiry.selector);
        options.acceptOption(id, STRIKE, PREMIUM, expiry);

        _submit(id);
        vm.prank(seller);
        vm.expectRevert(_badOrder(VaultixEscrow.Status.Submitted));
        options.acceptOption(id, STRIKE, PREMIUM, expiry);
        _complete(id);
        vm.prank(freelancer);
        options.cancelRequest(id); // premi tidak tersangkut walau order selesai
        assertEq(usdc.balanceOf(freelancer), 1_050e6);
    }

    // --- Pemakaian

    function test_exercise_rateFell_getsLockedRate() public {
        uint256 id = _covered(17);
        _submit(id);
        _complete(id);
        vm.warp(start + 17 days);
        vm.prank(freelancer);
        options.exercise(id, 950e6);
        assertEq(idr.balanceOf(freelancer), LOCKED);
        assertEq(usdc.balanceOf(freelancer), 80e6);
        assertEq(usdc.balanceOf(seller), 970e6); // 950 USDC + premi
        assertEq(idr.balanceOf(address(options)), 0);
        vm.prank(freelancer);
        vm.expectRevert(_bad(VaultixOptions.Status.Exercised));
        options.exercise(id, 1);
    }

    function test_exercise_partly_returnsRestToSeller() public {
        uint256 id = _covered(17);
        _complete(id);
        vm.prank(freelancer);
        options.exercise(id, 500e6);
        assertEq(idr.balanceOf(freelancer), 8_000_000e2);
        assertEq(idr.balanceOf(seller), 7_200_000e2);
    }

    function test_exercise_rejects() public {
        uint256 id = _covered(17);
        vm.prank(freelancer);
        vm.expectRevert(_badOrder(VaultixEscrow.Status.Active));
        options.exercise(id, 1e6);
        _complete(id);
        vm.prank(stranger);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.exercise(id, 1e6);
        vm.startPrank(freelancer);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.exercise(id, 0);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.exercise(id, 950e6 + 1);
        vm.warp(start + 17 days + 1);
        vm.expectRevert(VaultixOptions.TooLate.selector);
        options.exercise(id, 950e6);
        vm.stopPrank();
    }

    function test_release_rateRose_afterExpiry() public {
        uint256 id = _covered(17);
        _complete(id);
        vm.warp(start + 17 days);
        vm.expectRevert(VaultixOptions.TooEarly.selector);
        options.release(id);
        vm.warp(start + 17 days + 1);
        vm.prank(stranger);
        options.release(id);
        assertEq(idr.balanceOf(seller), LOCKED);
        assertEq(usdc.balanceOf(seller), PREMIUM);
        vm.expectRevert(_bad(VaultixOptions.Status.Released));
        options.release(id);
    }

    function test_release_notWhileOrderOpen() public {
        uint256 id = _covered(17);
        vm.expectRevert(_badOrder(VaultixEscrow.Status.Active));
        options.release(id);
    }

    function test_refund_endsOptionRightAway_sellerKeepsPremium() public {
        uint256 id = _covered(28);
        vm.warp(start + 14 days + 1);
        vm.prank(client);
        escrow.claimRefund(id);
        deal(address(usdc), freelancer, 950e6); // USDC dari pasar tidak boleh dipakai
        vm.prank(freelancer);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.exercise(id, 950e6);
        vm.expectRevert(VaultixOptions.NothingToRelease.selector);
        options.releaseExcess(id);
        options.release(id);
        assertEq(idr.balanceOf(seller), LOCKED);
        assertEq(usdc.balanceOf(seller), PREMIUM);
        assertEq(usdc.balanceOf(client), 1_000e6);
    }

    function test_partialPayout_capsSwap_andFreesExcess() public {
        uint256 id = _covered(28);
        _submit(id);
        _reject(id);
        vm.warp(block.timestamp + 48 hours + 1);
        vm.prank(arbiter);
        escrow.resolveDispute(id, 600e6, NOTE);
        vm.prank(freelancer);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.exercise(id, 600e6 + 1);
        options.releaseExcess(id);
        assertEq(idr.balanceOf(seller), 5_600_000e2);
        vm.expectRevert(VaultixOptions.NothingToRelease.selector);
        options.releaseExcess(id);
        vm.prank(freelancer);
        options.exercise(id, 600e6);
        assertEq(idr.balanceOf(freelancer), 9_600_000e2);
        assertEq(idr.balanceOf(address(options)), 0);
    }

    function test_fullArbiterPayout_cappedAtNotional() public {
        uint256 id = _covered(28);
        _submit(id);
        _reject(id);
        vm.warp(block.timestamp + 48 hours + 1);
        vm.prank(arbiter);
        escrow.resolveDispute(id, PRICE, NOTE);
        vm.expectRevert(VaultixOptions.NothingToRelease.selector);
        options.releaseExcess(id);
        vm.prank(freelancer);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.exercise(id, 1_000e6);
    }

    // --- Batas tenggat dari lama opsi

    function test_deadline_limitedByOption() public {
        uint256 id = _covered(20);
        bytes memory err = abi.encodeWithSelector(VaultixEscrow.DeadlineBeyondOption.selector, start + 17 days);
        vm.prank(freelancer);
        vm.expectRevert(err);
        escrow.requestExtension(id, start + 17 days + 1);
        vm.startPrank(client);
        vm.expectRevert(err);
        escrow.extendDeadline(id, start + 17 days + 1);
        escrow.extendDeadline(id, start + 17 days);
        vm.stopPrank();
    }

    function test_deadline_minimumOptionLeavesNoRoom() public {
        uint256 id = _covered(17);
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(VaultixEscrow.DeadlineBeyondOption.selector, start + 14 days));
        escrow.extendDeadline(id, start + 14 days + 1);
    }

    // --- Perpanjangan opsi

    function test_expiry_extendedBySeller_unlocksDeadline() public {
        uint256 id = _covered(17);
        uint64 later = start + 24 days;
        vm.prank(freelancer);
        options.requestExpiry(id, later, 5e6);
        vm.prank(stranger);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.acceptExpiry(id, later, 5e6);
        vm.startPrank(seller);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.acceptExpiry(id, later, 6e6);
        options.acceptExpiry(id, later, 5e6);
        vm.stopPrank();
        assertEq(usdc.balanceOf(seller), 25e6);
        assertEq(options.getOption(id).expiry, later);
        vm.prank(client);
        escrow.extendDeadline(id, start + 21 days);
    }

    function test_expiry_requestRejects() public {
        uint256 id = _covered(17);
        vm.prank(seller);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.requestExpiry(id, start + 20 days, 1e6);
        vm.startPrank(freelancer);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.cancelExpiry(id);
        vm.expectRevert(VaultixOptions.InvalidExpiry.selector);
        options.requestExpiry(id, start + 17 days, 1e6);
        vm.expectRevert(VaultixOptions.InvalidExpiry.selector);
        options.requestExpiry(id, start + 120 days + 1, 1e6);
        vm.expectRevert(VaultixOptions.InvalidAmount.selector);
        options.requestExpiry(id, start + 20 days, 0);
        options.requestExpiry(id, start + 20 days, 1e6);
        vm.expectRevert(VaultixOptions.OfferMismatch.selector);
        options.requestExpiry(id, start + 21 days, 1e6);
        vm.stopPrank();
    }

    function test_expiry_tooLateAfterOptionEnded() public {
        uint256 id = _covered(17);
        vm.prank(freelancer);
        options.requestExpiry(id, start + 20 days, 1e6);
        vm.warp(start + 17 days + 1);
        vm.prank(seller);
        vm.expectRevert(VaultixOptions.TooLate.selector);
        options.acceptExpiry(id, start + 20 days, 1e6);
        vm.startPrank(freelancer);
        options.cancelExpiry(id);
        vm.expectRevert(VaultixOptions.TooLate.selector);
        options.requestExpiry(id, start + 30 days, 1e6);
        vm.stopPrank();
    }

    function test_expiry_pendingPremiumNeverStuck() public {
        uint256 id = _covered(17);
        vm.prank(freelancer);
        options.requestExpiry(id, start + 24 days, 5e6);
        _complete(id);
        vm.prank(seller);
        vm.expectRevert(_badOrder(VaultixEscrow.Status.Completed));
        options.acceptExpiry(id, start + 24 days, 5e6);
        vm.prank(freelancer);
        options.exercise(id, 950e6);
        vm.prank(seller);
        vm.expectRevert(VaultixOptions.Unauthorized.selector);
        options.cancelExpiry(id);
        vm.prank(freelancer);
        options.cancelExpiry(id);
        assertEq(usdc.balanceOf(freelancer), 80e6);
        assertEq(usdc.balanceOf(address(options)), 0);
    }

    // --- Owner dan pemisahan dari escrow

    function test_pause_blocksOnlyNewOptions() public {
        uint256 id = _active();
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        options.pause();
        vm.prank(owner);
        options.pause();
        vm.prank(freelancer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        options.requestOption(id, STRIKE, PREMIUM, start + 17 days);
        vm.prank(owner);
        options.unpause();
        _request(id, start + 17 days);
        vm.prank(owner);
        options.pause();
        vm.prank(seller);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        options.acceptOption(id, STRIKE, PREMIUM, start + 17 days);
        vm.prank(freelancer);
        options.cancelRequest(id);
    }

    function test_constructor_rejectsZero() public {
        vm.expectRevert(VaultixOptions.InvalidAddress.selector);
        new VaultixOptions(VaultixEscrow(address(0)), idr, owner);
        vm.expectRevert(VaultixOptions.InvalidAddress.selector);
        new VaultixOptions(escrow, IERC20(address(0)), owner);
    }

    /// Kontrak opsi yang rusak hanya mengganggu perpanjangan, tidak pernah pencairan atau refund.
    function test_brokenOptions_neverBlockPayout() public {
        VaultixEscrow e = new VaultixEscrow(usdc, owner, arbiter, treasury, 500, 48 hours);
        IDeadlineLimit broken = IDeadlineLimit(address(new Broken()));
        vm.prank(owner);
        e.setOptions(broken);
        deal(address(usdc), client, 2 * uint256(PRICE));
        vm.startPrank(freelancer);
        e.createOrder(client, PRICE, DURATION, TERMS);
        e.createOrder(client, PRICE, DURATION, NOTE);
        vm.stopPrank();
        vm.startPrank(client);
        usdc.approve(address(e), type(uint256).max);
        e.fundOrder(1, TERMS);
        e.fundOrder(2, NOTE);
        vm.expectRevert("rusak");
        e.extendDeadline(1, start + 15 days);
        e.confirmCompletion(1, 5);
        vm.warp(start + 14 days + 1);
        e.claimRefund(2);
        vm.stopPrank();
        assertEq(usdc.balanceOf(address(e)), 0);
    }

    // --- Fuzz

    function testFuzz_rupiahConserved(uint128 price, uint128 strike, uint128 share, uint128 used, bool freeFirst)
        public
    {
        price = uint128(bound(price, 1e6, 1e15));
        strike = uint128(bound(strike, 1, 1e9));
        share = uint128(bound(share, 1, price));
        deal(address(usdc), client, price);
        vm.prank(freelancer);
        uint256 id = escrow.createOrder(client, price, DURATION, TERMS);
        vm.prank(client);
        escrow.fundOrder(id, TERMS);
        vm.prank(freelancer);
        options.requestOption(id, strike, PREMIUM, start + 40 days);
        uint256 funds = 1e30;
        deal(address(idr), seller, funds);
        vm.prank(seller);
        options.acceptOption(id, strike, PREMIUM, start + 40 days);
        _submit(id);
        _reject(id);
        vm.warp(block.timestamp + 48 hours + 1);
        vm.prank(arbiter);
        escrow.resolveDispute(id, share, NOTE);

        uint128 notional = options.getOption(id).notional;
        uint128 cap = share < notional ? share : notional;
        if (freeFirst && share < notional) options.releaseExcess(id);
        used = uint128(bound(used, 1, cap));
        vm.prank(freelancer);
        options.exercise(id, used);
        assertEq(idr.balanceOf(freelancer), uint256(used) * strike / 1e4);
        assertEq(idr.balanceOf(freelancer) + idr.balanceOf(seller), funds);
        assertEq(idr.balanceOf(address(options)), 0);
    }
}

contract Broken {
    function maxDeadline(uint256) external pure returns (uint64) {
        revert("rusak");
    }
}
