// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {MockIDR} from "../src/MockIDR.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {VaultixEscrow} from "../src/VaultixEscrow.sol";
import {VaultixOptions} from "../src/VaultixOptions.sol";

/// Menjalankan aksi acak yang sah, termasuk lompatan waktu, dengan beberapa order dan opsi sekaligus.
contract Handler is Test {
    VaultixEscrow escrow;
    VaultixOptions options;
    MockUSDC usdc;
    MockIDR idr;
    address arbiter;
    address seller = makeAddr("opsi");
    address[3] users = [makeAddr("u0"), makeAddr("u1"), makeAddr("u2")];
    uint256 public closed;
    uint256 public optionsEnded;

    constructor(VaultixEscrow e, VaultixOptions p, MockUSDC t, MockIDR r, address a) {
        (escrow, options, usdc, idr, arbiter) = (e, p, t, r, a);
        for (uint256 i; i < 3; i++) {
            vm.startPrank(users[i]);
            usdc.approve(address(e), type(uint256).max);
            usdc.approve(address(p), type(uint256).max);
            vm.stopPrank();
        }
        vm.prank(seller);
        idr.approve(address(p), type(uint256).max);
    }

    function _give(address who, uint256 amount) internal {
        deal(address(usdc), who, usdc.balanceOf(who) + amount, true);
    }

    function create(uint256 a, uint256 b, uint256 price, uint256 extra) external {
        address f = users[a % 3];
        address c = users[(a % 3 + 1 + b % 2) % 3];
        price = bound(price, 1e6, 1e12);
        bytes32 terms = keccak256(abi.encode(escrow.orderCount()));
        vm.prank(f);
        uint256 id = escrow.createOrder(c, uint128(price), uint64(bound(extra, 1 hours, 10 days)), terms);
        // Sebagian besar langsung didanai dan diberi opsi supaya tahap lanjut sering tercapai.
        if (extra % 4 == 0) return;
        _fund(id);
        if (extra % 4 == 1) return;
        _request(id, extra);
        if (extra % 4 == 3) _accept(id);
    }

    function _fund(uint256 id) internal {
        VaultixEscrow.Order memory o = escrow.getOrder(id);
        _give(o.client, o.price);
        vm.prank(o.client);
        escrow.fundOrder(id, o.termsHash);
    }

    function _request(uint256 id, uint256 seed) internal {
        VaultixEscrow.Order memory o = escrow.getOrder(id);
        uint128 premium = uint128(bound(seed, 1, 1e8));
        _give(o.freelancer, premium);
        vm.prank(o.freelancer);
        options.requestOption(
            id, uint128(bound(seed, 1, 100_000)), premium, o.deadline + 3 days + uint64(bound(seed, 0, 20 days))
        );
    }

    function _accept(uint256 id) internal {
        VaultixOptions.Option memory p = options.getOption(id);
        deal(address(idr), seller, idr.balanceOf(seller) + 1e18, true);
        vm.prank(seller);
        options.acceptOption(id, p.strike, p.premium, p.expiry);
    }

    function step(uint256 seed, uint256 action, uint128 p, uint256 skipTime) external {
        uint256 n = escrow.orderCount();
        if (n == 0) return;
        vm.warp(block.timestamp + bound(skipTime, 0, 1 days));
        uint256 id = seed % n + 1;
        VaultixEscrow.Order memory o = escrow.getOrder(id);
        VaultixEscrow.Status s = o.status;
        p = uint128(bound(p, 0, o.price));

        if (s == VaultixEscrow.Status.Created) {
            if (action % 2 == 0 && block.timestamp <= o.fundBy) {
                _fund(id);
            } else {
                vm.prank(o.freelancer);
                escrow.cancelOrder(id);
            }
        } else if (s == VaultixEscrow.Status.Active) {
            if (block.timestamp > o.deadline) {
                vm.prank(o.client);
                escrow.claimRefund(id);
            } else if (action % 5 == 0) {
                vm.prank(o.client);
                escrow.confirmCompletion(id, uint8(action % 5 + 1));
            } else if (action % 5 == 1) {
                vm.prank(o.freelancer);
                escrow.refundClient(id);
            } else if (action % 5 == 2) {
                uint64 limit = options.maxDeadline(id);
                uint64 next = limit < o.deadline + 1 days ? limit : o.deadline + 1 days;
                if (next > o.deadline) {
                    vm.prank(o.client);
                    escrow.extendDeadline(id, next);
                }
            } else {
                vm.prank(o.freelancer);
                escrow.submitWork(id, bytes32(action));
            }
        } else if (s == VaultixEscrow.Status.Submitted) {
            if (block.timestamp > o.reviewDeadline) {
                escrow.claimAfterReview(id);
            } else {
                vm.startPrank(o.client);
                if (action % 2 == 0) escrow.confirmCompletion(id, 5);
                else escrow.rejectWork(id, bytes32(action));
                vm.stopPrank();
            }
        } else if (s == VaultixEscrow.Status.Disputed) {
            if (block.timestamp > o.disputedAt + 9 days) {
                escrow.resolveByTimeout(id);
            } else if (block.timestamp > o.disputedAt + 48 hours) {
                vm.prank(arbiter);
                escrow.resolveDispute(id, p, bytes32(action));
            } else if (action % 2 == 0) {
                vm.prank(o.client);
                escrow.proposeSettlement(id, p);
                vm.prank(o.freelancer);
                escrow.acceptSettlement(id, p);
            }
        } else {
            stepOption(id, action);
        }
        VaultixEscrow.Status next_ = escrow.getOrder(id).status;
        if (next_ != s && next_ >= VaultixEscrow.Status.Cancelled) closed++;
    }

    function stepOption(uint256 id, uint256 action) internal {
        VaultixOptions.Option memory q = options.getOption(id);
        if (q.status == VaultixOptions.Status.Requested) {
            vm.prank(q.freelancer);
            options.cancelRequest(id);
        } else if (q.status == VaultixOptions.Status.Active) {
            uint256 paid = escrow.getOrder(id).paidToFreelancer;
            if (block.timestamp > q.expiry || paid == 0) {
                options.release(id);
                optionsEnded++;
            } else if (action % 2 == 0 && paid < q.notional) {
                options.releaseExcess(id);
            } else {
                uint256 cap = paid < q.notional ? paid : q.notional;
                uint128 amount = uint128(bound(action, 1, cap));
                _give(q.freelancer, amount); // USDC-nya bisa sudah dipakai untuk order lain
                vm.prank(q.freelancer);
                options.exercise(id, amount);
                optionsEnded++;
            }
        }
    }
}

contract InvariantTest is Base {
    Handler handler;

    function setUp() public override {
        super.setUp();
        handler = new Handler(escrow, options, usdc, idr, arbiter);
        targetContract(address(handler));
    }

    /// Saldo kedua kontrak selalu sama dengan dana yang masih berjalan.
    function invariant_balancesMatchOpenFunds() public view {
        uint256 inEscrow;
        uint256 premiums;
        uint256 rupiah;
        for (uint256 id = 1; id <= escrow.orderCount(); id++) {
            VaultixEscrow.Order memory o = escrow.getOrder(id);
            if (o.status > VaultixEscrow.Status.Created && o.status < VaultixEscrow.Status.Cancelled) {
                inEscrow += o.price;
            }
            VaultixOptions.Option memory p = options.getOption(id);
            if (p.status == VaultixOptions.Status.Requested) premiums += p.premium;
            premiums += p.pendingPremium;
            rupiah += p.locked;
            // Selama keduanya berjalan, opsi selalu melewati tenggat minimal 3 hari.
            if (p.status == VaultixOptions.Status.Active && o.status == VaultixEscrow.Status.Active) {
                assertGe(p.expiry, o.deadline + 3 days);
            }
        }
        assertEq(usdc.balanceOf(address(escrow)), inEscrow);
        assertEq(usdc.balanceOf(address(options)), premiums);
        assertEq(idr.balanceOf(address(options)), rupiah);
    }

    /// Setiap order dan opsi selalu bisa ditutup tanpa owner atau arbiter.
    function afterInvariant() public {
        if (escrow.orderCount() >= 20) assertGt(handler.closed(), 5, "terlalu sedikit order yang tertutup");
        vm.warp(block.timestamp + 400 days);
        for (uint256 id = 1; id <= escrow.orderCount(); id++) {
            VaultixEscrow.Order memory o = escrow.getOrder(id);
            if (o.status == VaultixEscrow.Status.Created) {
                vm.prank(o.freelancer);
                escrow.cancelOrder(id);
            } else if (o.status == VaultixEscrow.Status.Active) {
                escrow.claimRefund(id);
            } else if (o.status == VaultixEscrow.Status.Submitted) {
                escrow.claimAfterReview(id);
            } else if (o.status == VaultixEscrow.Status.Disputed) {
                escrow.resolveByTimeout(id);
            }
            VaultixOptions.Option memory p = options.getOption(id);
            if (p.status == VaultixOptions.Status.Requested) {
                vm.prank(p.freelancer);
                options.cancelRequest(id);
            } else if (p.status == VaultixOptions.Status.Active) {
                options.release(id);
            }
        }
        assertEq(usdc.balanceOf(address(escrow)), 0);
        assertEq(usdc.balanceOf(address(options)), 0);
        assertEq(idr.balanceOf(address(options)), 0);
    }
}
