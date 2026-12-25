// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "./Base.t.sol";
import {VaultixEscrow} from "../src/VaultixEscrow.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract DisputeTest is Base {
    // --- rejectWork

    function test_reject_onlyClientInReview() public {
        uint256 id = _submitted();
        uint64 limit = escrow.getOrder(id).reviewDeadline;
        vm.prank(freelancer);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.rejectWork(id, NOTE);
        vm.startPrank(client);
        vm.warp(limit + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.rejectWork(id, NOTE);
        vm.warp(limit);
        escrow.rejectWork(id, NOTE);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Disputed));
        escrow.rejectWork(id, NOTE);
        vm.stopPrank();
    }

    function test_reject_requiresSubmittedWork() public {
        uint256 id = _active();
        vm.prank(client);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Active));
        escrow.rejectWork(id, NOTE);
    }

    function test_dispute_blocksOtherExits() public {
        uint256 id = _disputed();
        bytes memory err = _invalid(VaultixEscrow.Status.Disputed);
        vm.warp(block.timestamp + 90 days);
        vm.expectRevert(err);
        escrow.claimRefund(id);
        vm.expectRevert(err);
        escrow.claimAfterReview(id);
        vm.prank(client);
        vm.expectRevert(err);
        escrow.confirmCompletion(id, 5);
    }

    // --- Damai

    function test_settle_chargesFeeOnFreelancerShare() public {
        uint256 id = _disputed();
        vm.prank(freelancer);
        escrow.proposeSettlement(id, 600e6);
        assertEq(escrow.getSettlement(id).proposer, freelancer);
        vm.prank(client);
        escrow.acceptSettlement(id, 600e6);
        _assertPaid(id, 570e6, 400e6, 30e6);
        _assertStatus(id, VaultixEscrow.Status.Settled);
        vm.prank(client);
        escrow.rateOrder(id, 3);
    }

    function test_settle_rejects() public {
        uint256 id = _disputed();
        bytes4 mismatch = VaultixEscrow.SettlementMismatch.selector;
        vm.prank(client);
        vm.expectRevert(mismatch); // belum ada usulan
        escrow.acceptSettlement(id, 0);

        vm.startPrank(freelancer);
        vm.expectRevert(VaultixEscrow.InvalidAmount.selector);
        escrow.proposeSettlement(id, PRICE + 1);
        escrow.proposeSettlement(id, 600e6);
        vm.expectRevert(mismatch); // tidak bisa menerima usulan sendiri
        escrow.acceptSettlement(id, 600e6);
        escrow.proposeSettlement(id, 900e6); // usulan diganti sebelum diterima
        vm.stopPrank();

        vm.prank(client);
        vm.expectRevert(mismatch);
        escrow.acceptSettlement(id, 600e6);

        vm.startPrank(stranger);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.proposeSettlement(id, 0);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.acceptSettlement(id, 900e6);
        vm.stopPrank();
    }

    function test_settle_requiresDispute() public {
        uint256 id = _active();
        bytes memory err = _invalid(VaultixEscrow.Status.Active);
        vm.startPrank(freelancer);
        vm.expectRevert(err);
        escrow.proposeSettlement(id, 0);
        vm.expectRevert(err);
        escrow.acceptSettlement(id, 0);
        vm.stopPrank();
    }

    // --- Arbiter

    function _resolve(uint256 id, uint128 p) internal {
        vm.warp(block.timestamp + 48 hours + 1);
        vm.prank(arbiter);
        escrow.resolveDispute(id, p, NOTE);
    }

    function test_resolve_fullRefund() public {
        uint256 id = _disputed();
        _resolve(id, 0);
        _assertPaid(id, 0, 1_000e6, 0);
    }

    function test_resolve_partial_withoutFee() public {
        uint256 id = _disputed();
        _resolve(id, 600e6);
        _assertPaid(id, 600e6, 400e6, 0);
    }

    function test_resolve_window() public {
        uint256 id = _disputed();
        uint256 opensAt = block.timestamp + 48 hours;
        vm.startPrank(arbiter);
        vm.warp(opensAt);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.resolveDispute(id, 0, NOTE);
        vm.warp(opensAt + 7 days + 1);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.resolveDispute(id, 0, NOTE);
        vm.warp(opensAt + 7 days);
        vm.expectRevert(VaultixEscrow.InvalidAmount.selector);
        escrow.resolveDispute(id, PRICE + 1, NOTE);
        escrow.resolveDispute(id, PRICE, NOTE);
        vm.expectRevert(_invalid(VaultixEscrow.Status.Resolved));
        escrow.resolveDispute(id, PRICE, NOTE);
        vm.stopPrank();
        _assertPaid(id, 1_000e6, 0, 0);
    }

    function test_resolve_onlyNeutralArbiter() public {
        uint256 id = _disputed();
        vm.warp(block.timestamp + 48 hours + 1);
        vm.prank(owner);
        vm.expectRevert(VaultixEscrow.Unauthorized.selector);
        escrow.resolveDispute(id, 0, NOTE);
        // Owner menunjuk salah satu pihak sebagai arbiter: tetap ditolak.
        address[2] memory parties = [freelancer, client];
        for (uint256 i; i < 2; i++) {
            vm.prank(owner);
            escrow.setArbiter(parties[i]);
            vm.prank(parties[i]);
            vm.expectRevert(VaultixEscrow.Unauthorized.selector);
            escrow.resolveDispute(id, 0, NOTE);
        }
    }

    /// Mode demo: tanpa masa negosiasi, arbiter bisa memutuskan sejak detik berikutnya.
    function _demoDispute() internal returns (uint256 id) {
        _deploy(0);
        id = _disputed();
    }

    function test_demo_resolveRightAway() public {
        uint256 id = _demoDispute();
        vm.startPrank(arbiter);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.resolveDispute(id, 0, NOTE);
        vm.warp(block.timestamp + 1);
        escrow.resolveDispute(id, 0, NOTE);
        vm.stopPrank();
        _assertPaid(id, 0, 1_000e6, 0);
    }

    function test_demo_timeoutAfterArbiterWindow() public {
        uint256 id = _demoDispute();
        vm.warp(block.timestamp + 7 days);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.resolveByTimeout(id);
        vm.warp(block.timestamp + 1);
        vm.prank(arbiter);
        vm.expectRevert(VaultixEscrow.TooLate.selector);
        escrow.resolveDispute(id, 0, NOTE);
        escrow.resolveByTimeout(id);
        _assertPaid(id, 500e6, 500e6, 0);
    }

    function test_timeout_splitsInHalf() public {
        uint256 id = _disputed();
        vm.warp(block.timestamp + 9 days);
        vm.expectRevert(VaultixEscrow.TooEarly.selector);
        escrow.resolveByTimeout(id);
        vm.warp(block.timestamp + 1);
        vm.prank(stranger);
        escrow.resolveByTimeout(id);
        _assertPaid(id, 500e6, 500e6, 0);
    }

    function test_timeout_requiresDispute() public {
        uint256 id = _active();
        vm.expectRevert(_invalid(VaultixEscrow.Status.Active));
        escrow.resolveByTimeout(id);
    }

    function testFuzz_splitConservesFunds(uint128 p, bool settle) public {
        p = uint128(bound(p, 0, PRICE));
        uint256 id = _disputed();
        if (settle) {
            vm.prank(client);
            escrow.proposeSettlement(id, p);
            vm.prank(freelancer);
            escrow.acceptSettlement(id, p);
        } else {
            _resolve(id, p);
        }
        uint256 fee = settle ? uint256(p) * 500 / 10_000 : 0;
        _assertPaid(id, uint256(p) - fee, uint256(PRICE) - p, fee);
    }
}

/// Token jahat yang mencoba memanggil ulang escrow saat transfer keluar.
contract EvilToken is ERC20("Evil", "EVIL") {
    address public target;
    bytes public payload;
    bytes public lastError;
    bool public attempted;

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address target_, bytes calldata payload_) external {
        target = target_;
        payload = payload_;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (from == target && target != address(0) && !attempted) {
            attempted = true;
            (bool ok, bytes memory data) = target.call(payload);
            require(!ok, "reentrancy berhasil");
            lastError = data;
        }
    }
}

contract ReentrancyTest is Base {
    function test_reentrancy_blocked() public {
        EvilToken evil = new EvilToken();
        VaultixEscrow e = new VaultixEscrow(evil, owner, arbiter, treasury, 500, 48 hours);
        evil.mint(client, 2 * uint256(PRICE));
        vm.prank(client);
        evil.approve(address(e), type(uint256).max);
        vm.startPrank(freelancer);
        uint256 id = e.createOrder(client, PRICE, DURATION, TERMS);
        uint256 other = e.createOrder(client, PRICE, DURATION, NOTE);
        vm.stopPrank();
        vm.prank(client);
        e.fundOrder(other, NOTE);
        vm.prank(freelancer);
        e.submitWork(other, NOTE);
        vm.prank(client);
        e.fundOrder(id, TERMS);
        vm.warp(block.timestamp + 48 hours + 1);
        // Saat order pertama cair, token mencoba mencairkan order lain yang sudah bisa diklaim.
        evil.arm(address(e), abi.encodeCall(e.claimAfterReview, (other)));
        vm.prank(client);
        e.confirmCompletion(id, 5);
        assertTrue(evil.attempted());
        assertEq(bytes4(evil.lastError()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        assertEq(evil.balanceOf(address(e)), PRICE);
    }
}
