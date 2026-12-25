// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {VaultixEscrow} from "./VaultixEscrow.sol";

/// @title Opsi kurs: hak freelancer menukar USDC hasil order ke rupiah di kurs yang dikunci
/// @notice Penjual mengunci seluruh rupiah di awal dan menerima premi. Kurs pasar tidak pernah dibaca kontrak.
/// @dev Satu opsi per order, memakai id order. Escrow tidak pernah memanggil kontrak ini saat mencairkan dana.
contract VaultixOptions is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Requested,
        Active,
        Cancelled,
        Exercised,
        Released
    }

    struct Option {
        address freelancer;
        uint64 expiry;
        Status status;
        address seller;
        uint64 pendingExpiry;
        /// Rupiah bulat per 1 USDC.
        uint128 strike;
        uint128 premium;
        /// USDC yang dilindungi, yaitu harga setelah fee.
        uint128 notional;
        uint128 pendingPremium;
        /// Rupiah (2 desimal) yang masih terkunci.
        uint256 locked;
    }

    /// @dev USDC 6 desimal ke rupiah 2 desimal.
    uint256 private constant SCALE = 1e4;
    uint128 public constant MAX_STRIKE = 1_000_000_000;
    uint64 public constant MIN_BUFFER = 3 days;
    uint64 public constant MAX_TERM = 120 days;

    VaultixEscrow public immutable escrow;
    IERC20 public immutable usdc;
    IERC20 public immutable rupiah;

    mapping(uint256 id => Option) private _options;

    event OptionRequested(
        uint256 indexed id, address indexed freelancer, uint256 strike, uint256 premium, uint256 notional, uint64 expiry
    );
    event OptionCancelled(uint256 indexed id);
    event OptionAccepted(uint256 indexed id, address indexed seller, uint256 locked);
    event OptionExercised(uint256 indexed id, uint256 usdcAmount, uint256 toFreelancer, uint256 toSeller);
    event OptionReleased(uint256 indexed id, uint256 toSeller);
    event ExcessReleased(uint256 indexed id, uint256 toSeller);
    event ExpiryRequested(uint256 indexed id, uint64 newExpiry, uint256 extraPremium);
    event ExpiryRequestCancelled(uint256 indexed id);
    event ExpiryExtended(uint256 indexed id, uint64 newExpiry);

    error InvalidAddress();
    error InvalidAmount();
    error InvalidExpiry();
    error InvalidStatus(Status current);
    error InvalidOrderStatus(VaultixEscrow.Status current);
    error OfferMismatch();
    error NothingToRelease();
    error Unauthorized();
    error TooEarly();
    error TooLate();

    constructor(VaultixEscrow escrow_, IERC20 rupiah_, address owner_) Ownable(owner_) {
        if (address(escrow_) == address(0) || address(rupiah_) == address(0)) revert InvalidAddress();
        escrow = escrow_;
        usdc = escrow_.token();
        rupiah = rupiah_;
    }

    // ----------------------------------------------------------- Permintaan

    /// @notice Freelancer meminta perlindungan kurs dan menitipkan premi.
    function requestOption(uint256 id, uint128 strike, uint128 premium, uint64 expiry)
        external
        nonReentrant
        whenNotPaused
    {
        VaultixEscrow.Order memory o = _activeOrder(id);
        if (msg.sender != o.freelancer) revert Unauthorized();
        if (block.timestamp > o.deadline) revert TooLate();
        Option storage p = _options[id];
        if (p.status != Status.None && p.status != Status.Cancelled) revert InvalidStatus(p.status);
        if (strike == 0 || strike > MAX_STRIKE || premium == 0) revert InvalidAmount();
        _requireExpiry(expiry, o.deadline);

        uint128 notional = o.price - uint128(uint256(o.price) * o.feeBps / escrow.BPS());
        p.freelancer = msg.sender;
        p.expiry = expiry;
        p.status = Status.Requested;
        p.strike = strike;
        p.premium = premium;
        p.notional = notional;

        emit OptionRequested(id, msg.sender, strike, premium, notional, expiry);
        usdc.safeTransferFrom(msg.sender, address(this), premium);
    }

    /// @notice Membatalkan permintaan yang belum diterima penjual, kapan pun. Premi kembali 100%.
    function cancelRequest(uint256 id) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Requested);
        if (msg.sender != p.freelancer) revert Unauthorized();
        p.status = Status.Cancelled;
        emit OptionCancelled(id);
        usdc.safeTransfer(p.freelancer, p.premium);
    }

    /// @notice Penjual mengunci seluruh rupiah dan langsung menerima premi.
    /// @dev Angka dikirim ulang supaya permintaan tidak bisa diganti sesaat sebelum diterima.
    function acceptOption(uint256 id, uint128 strike, uint128 premium, uint64 expiry)
        external
        nonReentrant
        whenNotPaused
    {
        Option storage p = _options[id];
        _requireStatus(p, Status.Requested);
        VaultixEscrow.Order memory o = _activeOrder(id);
        if (msg.sender == o.client || msg.sender == o.freelancer || msg.sender == escrow.arbiter()) {
            revert Unauthorized();
        }
        if (block.timestamp > o.deadline) revert TooLate();
        if (p.strike != strike || p.premium != premium || p.expiry != expiry) revert OfferMismatch();
        // Tenggat bisa sudah diperpanjang sejak permintaan dibuat.
        if (expiry < o.deadline + MIN_BUFFER) revert InvalidExpiry();

        uint256 locked = _toRupiah(p.notional, strike, Math.Rounding.Ceil);
        p.seller = msg.sender;
        p.locked = locked;
        p.status = Status.Active;

        emit OptionAccepted(id, msg.sender, locked);
        rupiah.safeTransferFrom(msg.sender, address(this), locked);
        usdc.safeTransfer(msg.sender, premium);
    }

    // ------------------------------------------------------------ Pemakaian

    /// @notice Menukar USDC yang diterima dari order di kurs opsi. Hanya sekali, sisanya kembali ke penjual.
    function exercise(uint256 id, uint128 usdcAmount) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Active);
        if (msg.sender != p.freelancer) revert Unauthorized();
        if (block.timestamp > p.expiry) revert TooLate();
        if (usdcAmount == 0 || usdcAmount > Math.min(_closedPayout(id), p.notional)) revert InvalidAmount();

        uint256 toFreelancer = _toRupiah(usdcAmount, p.strike, Math.Rounding.Floor);
        uint256 toSeller = p.locked - toFreelancer;
        p.locked = 0;
        p.status = Status.Exercised;

        emit OptionExercised(id, usdcAmount, toFreelancer, toSeller);
        usdc.safeTransferFrom(msg.sender, p.seller, usdcAmount);
        rupiah.safeTransfer(p.freelancer, toFreelancer);
        if (toSeller != 0) rupiah.safeTransfer(p.seller, toSeller);
    }

    /// @notice Mengembalikan semua rupiah ke penjual saat opsi berakhir atau freelancer tidak dibayar sama sekali.
    function release(uint256 id) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Active);
        if (block.timestamp <= p.expiry && _closedPayout(id) != 0) revert TooEarly();

        uint256 amount = p.locked;
        p.locked = 0;
        p.status = Status.Released;
        emit OptionReleased(id, amount);
        rupiah.safeTransfer(p.seller, amount);
    }

    /// @notice Mengembalikan rupiah yang tidak mungkin dipakai karena freelancer hanya dibayar sebagian.
    function releaseExcess(uint256 id) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Active);
        uint256 paid = _closedPayout(id);
        if (paid == 0 || paid >= p.notional) revert NothingToRelease();

        uint256 needed = _toRupiah(paid, p.strike, Math.Rounding.Ceil);
        uint256 excess = p.locked - needed;
        p.notional = uint128(paid);
        p.locked = needed;
        emit ExcessReleased(id, excess);
        rupiah.safeTransfer(p.seller, excess);
    }

    // ---------------------------------------------------------- Perpanjangan

    /// @notice Freelancer meminta opsi diperpanjang dengan premi tambahan.
    function requestExpiry(uint256 id, uint64 newExpiry, uint128 extraPremium) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Active);
        if (msg.sender != p.freelancer) revert Unauthorized();
        if (p.pendingPremium != 0) revert OfferMismatch();
        VaultixEscrow.Order memory o = _activeOrder(id);
        if (block.timestamp > p.expiry) revert TooLate();
        if (extraPremium == 0) revert InvalidAmount();
        if (newExpiry <= p.expiry) revert InvalidExpiry();
        _requireExpiry(newExpiry, o.deadline);

        p.pendingExpiry = newExpiry;
        p.pendingPremium = extraPremium;
        emit ExpiryRequested(id, newExpiry, extraPremium);
        usdc.safeTransferFrom(msg.sender, address(this), extraPremium);
    }

    /// @notice Menarik permintaan perpanjangan. Tetap bisa setelah opsi atau order berakhir.
    function cancelExpiry(uint256 id) external nonReentrant {
        Option storage p = _options[id];
        if (msg.sender != p.freelancer) revert Unauthorized();
        uint256 amount = _clearPending(p);
        emit ExpiryRequestCancelled(id);
        usdc.safeTransfer(p.freelancer, amount);
    }

    function acceptExpiry(uint256 id, uint64 newExpiry, uint128 extraPremium) external nonReentrant {
        Option storage p = _options[id];
        _requireStatus(p, Status.Active);
        if (msg.sender != p.seller) revert Unauthorized();
        _activeOrder(id);
        if (block.timestamp > p.expiry) revert TooLate();
        if (p.pendingExpiry != newExpiry || p.pendingPremium != extraPremium) revert OfferMismatch();

        uint256 amount = _clearPending(p);
        p.expiry = newExpiry;
        emit ExpiryExtended(id, newExpiry);
        usdc.safeTransfer(p.seller, amount);
    }

    // ---------------------------------------------------------------- Owner

    /// @notice Hanya menghentikan opsi baru. Pemakaian dan pengembalian dana tetap terbuka.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ----------------------------------------------------------------- View

    function getOption(uint256 id) external view returns (Option memory) {
        return _options[id];
    }

    /// @notice Tenggat order paling jauh yang masih dilindungi. Dibaca escrow saat perpanjangan tenggat.
    function maxDeadline(uint256 id) external view returns (uint64) {
        Option storage p = _options[id];
        return p.status == Status.Active ? p.expiry - MIN_BUFFER : type(uint64).max;
    }

    // ------------------------------------------------------------- Internal

    function _activeOrder(uint256 id) private view returns (VaultixEscrow.Order memory o) {
        o = escrow.getOrder(id);
        if (o.status != VaultixEscrow.Status.Active) revert InvalidOrderStatus(o.status);
    }

    /// @dev USDC yang diterima freelancer. Gagal jika order belum berakhir.
    function _closedPayout(uint256 id) private view returns (uint256) {
        VaultixEscrow.Order memory o = escrow.getOrder(id);
        if (o.status < VaultixEscrow.Status.Completed) revert InvalidOrderStatus(o.status);
        return o.paidToFreelancer;
    }

    function _requireExpiry(uint64 expiry, uint64 deadline) private view {
        if (expiry < deadline + MIN_BUFFER || expiry > block.timestamp + MAX_TERM) revert InvalidExpiry();
    }

    function _requireStatus(Option storage p, Status expected) private view {
        if (p.status != expected) revert InvalidStatus(p.status);
    }

    function _clearPending(Option storage p) private returns (uint256 amount) {
        amount = p.pendingPremium;
        if (amount == 0) revert OfferMismatch();
        p.pendingPremium = 0;
        p.pendingExpiry = 0;
    }

    function _toRupiah(uint256 usdcAmount, uint256 strike, Math.Rounding rounding) private pure returns (uint256) {
        return Math.mulDiv(usdcAmount, strike, SCALE, rounding);
    }
}
