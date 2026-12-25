// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev Satu-satunya hal yang dibaca escrow dari kontrak opsi, dan hanya saat tenggat diperpanjang.
interface IDeadlineLimit {
    function maxDeadline(uint256 id) external view returns (uint64);
}

/// @title Escrow antara freelancer dan klien
/// @notice Mengunci pembayaran klien, lalu membaginya sesuai hasil kerja.
/// @dev Aksi masih sah tepat pada detik batas waktu (<=). Tahap berikutnya terbuka setelahnya (>).
///      Token dengan fee transfer atau saldo yang berubah sendiri tidak didukung.
contract VaultixEscrow is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Created,
        Active,
        Submitted,
        Disputed,
        Cancelled,
        Completed,
        Refunded,
        Settled,
        Resolved
    }

    struct Order {
        address freelancer;
        uint64 fundBy;
        uint16 feeBps;
        Status status;
        uint8 stars;
        address client;
        uint64 duration;
        uint128 price;
        uint128 paidToFreelancer;
        uint64 deadline;
        uint64 reviewDeadline;
        uint64 disputedAt;
        uint64 endedAt;
        bytes32 termsHash;
    }

    struct Settlement {
        address proposer;
        uint128 priceToFreelancer;
    }

    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 1_000;
    uint128 public constant MIN_PRICE = 1e6;
    uint64 public constant MIN_DURATION = 1 hours;
    uint64 public constant MAX_DURATION = 90 days;
    uint64 public constant FUNDING_WINDOW = 48 hours;
    uint64 public constant REVIEW_WINDOW = 48 hours;
    uint64 public constant LATE_WINDOW = 48 hours;
    uint64 public constant MAX_NEGOTIATION_WINDOW = 48 hours;
    uint64 public constant ARBITER_WINDOW = 7 days;
    uint64 public constant RATING_WINDOW = 14 days;

    IERC20 public immutable token;
    /// @notice Jeda sebelum arbiter boleh memutuskan. 0 hanya untuk demo, supaya sengketa bisa langsung diputuskan.
    uint64 public immutable negotiationWindow;
    /// @notice Kontrak opsi kurs. Dipasang owner satu kali dan tidak bisa diganti.
    IDeadlineLimit public options;
    address public arbiter;
    address public treasury;
    uint16 public feeBps;
    uint256 public orderCount;

    mapping(uint256 id => Order) private _orders;
    mapping(uint256 id => Settlement) private _settlements;
    /// @dev Dipisah per penfreelancer supaya hash tidak bisa "dicuri" lebih dulu oleh wallet lain.
    mapping(address freelancer => mapping(bytes32 termsHash => bool)) public termsUsed;

    event OrderCreated(
        uint256 indexed id,
        address indexed freelancer,
        address indexed client,
        uint256 price,
        uint64 duration,
        uint64 fundBy,
        uint16 feeBps,
        bytes32 termsHash
    );
    event OrderCancelled(uint256 indexed id);
    event OrderFunded(uint256 indexed id, uint64 deadline);
    event ExtensionRequested(uint256 indexed id, uint64 newDeadline);
    event DeadlineExtended(uint256 indexed id, uint64 deadline);
    event WorkSubmitted(uint256 indexed id, bytes32 proofHash, uint64 reviewDeadline);
    event WorkRejected(uint256 indexed id, bytes32 evidenceHash);
    event SettlementProposed(uint256 indexed id, address indexed proposer, uint256 priceToFreelancer);
    event DisputeResolved(uint256 indexed id, address indexed arbiter, bytes32 reasonHash);
    event OrderClosed(uint256 indexed id, Status status, uint256 toFreelancer, uint256 toClient, uint256 fee);
    event OrderRated(uint256 indexed id, address indexed freelancer, uint8 stars);
    event OptionsSet(address indexed options);
    event FeeUpdated(uint16 feeBps);
    event ArbiterUpdated(address indexed arbiter);
    event TreasuryUpdated(address indexed treasury);

    error InvalidAddress();
    error InvalidAmount();
    error InvalidDuration();
    error InvalidDeadline();
    error InvalidStars();
    error InvalidFee();
    error InvalidTerms();
    error InvalidStatus(Status current);
    error Unauthorized();
    error TooEarly();
    error TooLate();
    error AlreadyRated();
    error SettlementMismatch();
    error AlreadySet();
    error DeadlineBeyondOption(uint64 maxDeadline);

    constructor(
        IERC20 token_,
        address owner_,
        address arbiter_,
        address treasury_,
        uint16 feeBps_,
        uint64 negotiationWindow_
    ) Ownable(owner_) {
        if (address(token_) == address(0)) revert InvalidAddress();
        if (negotiationWindow_ > MAX_NEGOTIATION_WINDOW) revert InvalidDuration();
        token = token_;
        negotiationWindow = negotiationWindow_;
        _setArbiter(arbiter_);
        _setTreasury(treasury_);
        _setFee(feeBps_);
    }

    // ---------------------------------------------------------------- Order

    /// @notice Freelancer membuat penawaran untuk satu klien. Tidak ada setoran dari freelancer.
    function createOrder(address client, uint128 price, uint64 duration, bytes32 termsHash)
        external
        whenNotPaused
        returns (uint256 id)
    {
        if (client == address(0) || client == msg.sender) revert InvalidAddress();
        if (msg.sender == arbiter || client == arbiter) revert InvalidAddress();
        if (price < MIN_PRICE) revert InvalidAmount();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert InvalidDuration();
        if (termsHash == bytes32(0) || termsUsed[msg.sender][termsHash]) revert InvalidTerms();

        termsUsed[msg.sender][termsHash] = true;
        id = ++orderCount;
        uint64 fundBy = uint64(block.timestamp) + FUNDING_WINDOW;

        Order storage o = _orders[id];
        o.freelancer = msg.sender;
        o.client = client;
        o.price = price;
        o.duration = duration;
        o.fundBy = fundBy;
        o.feeBps = feeBps;
        o.termsHash = termsHash;
        o.status = Status.Created;

        emit OrderCreated(id, msg.sender, client, price, duration, fundBy, o.feeBps, termsHash);
    }

    /// @notice Penfreelancer membatalkan penawaran yang belum didanai, termasuk yang sudah kedaluwarsa.
    function cancelOrder(uint256 id) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Created);
        if (msg.sender != o.freelancer) revert Unauthorized();

        o.status = Status.Cancelled;
        o.endedAt = uint64(block.timestamp);
        emit OrderCancelled(id);
    }

    /// @notice Klien menyetujui syarat dan menyetor harga. Tenggat mulai dihitung dari sini.
    function fundOrder(uint256 id, bytes32 termsHash) external nonReentrant whenNotPaused {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Created);
        if (msg.sender != o.client) revert Unauthorized();
        if (termsHash != o.termsHash) revert InvalidTerms();
        if (block.timestamp > o.fundBy) revert TooLate();

        o.status = Status.Active;
        o.deadline = uint64(block.timestamp) + o.duration;
        emit OrderFunded(id, o.deadline);
        token.safeTransferFrom(msg.sender, address(this), o.price);
    }

    /// @notice Freelancer meminta waktu tambahan. Hanya catatan, tenggat baru berubah jika klien setuju.
    function requestExtension(uint256 id, uint64 newDeadline) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Active);
        if (msg.sender != o.freelancer) revert Unauthorized();
        if (block.timestamp > o.deadline) revert TooLate();
        _requireDeadline(id, o, newDeadline);
        emit ExtensionRequested(id, newDeadline);
    }

    /// @notice Klien memberi waktu tambahan, juga bisa dalam 48 jam setelah tenggat lewat.
    function extendDeadline(uint256 id, uint64 newDeadline) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Active);
        if (msg.sender != o.client) revert Unauthorized();
        if (block.timestamp > o.deadline + LATE_WINDOW) revert TooLate();
        _requireDeadline(id, o, newDeadline);

        o.deadline = newDeadline;
        emit DeadlineExtended(id, newDeadline);
    }

    /// @notice Penfreelancer menandai pekerjaan selesai, paling lambat saat tenggat.
    function submitWork(uint256 id, bytes32 proofHash) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Active);
        if (msg.sender != o.freelancer) revert Unauthorized();
        if (block.timestamp > o.deadline) revert TooLate();

        o.status = Status.Submitted;
        o.reviewDeadline = uint64(block.timestamp) + REVIEW_WINDOW;
        emit WorkSubmitted(id, proofHash, o.reviewDeadline);
    }

    /// @notice Klien menerima hasil, memberi bintang, dan mencairkan dana ke penfreelancer.
    function confirmCompletion(uint256 id, uint8 stars) external nonReentrant {
        Order storage o = _orders[id];
        if (o.status != Status.Active && o.status != Status.Submitted) revert InvalidStatus(o.status);
        if (msg.sender != o.client) revert Unauthorized();

        _rate(id, o, stars);
        _close(id, o, Status.Completed, o.price, true);
    }

    /// @notice Mencairkan dana ke penfreelancer jika klien diam selama masa pemeriksaan.
    function claimAfterReview(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Submitted);
        if (block.timestamp <= o.reviewDeadline) revert TooEarly();
        _close(id, o, Status.Completed, o.price, true);
    }

    /// @notice Refund penuh karena pekerjaan tidak dikirim sampai tenggat.
    /// @dev 48 jam pertama hanya untuk klien, supaya ia sempat memilih perpanjangan.
    function claimRefund(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Active);
        if (block.timestamp <= o.deadline) revert TooEarly();
        if (block.timestamp <= o.deadline + LATE_WINDOW && msg.sender != o.client) revert Unauthorized();
        _close(id, o, Status.Refunded, 0, false);
    }

    /// @notice Freelancer menyerah dan mengembalikan seluruh dana.
    function refundClient(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        if (o.status != Status.Active && o.status != Status.Submitted && o.status != Status.Disputed) {
            revert InvalidStatus(o.status);
        }
        if (msg.sender != o.freelancer) revert Unauthorized();
        _close(id, o, Status.Refunded, 0, false);
    }

    /// @notice Klien memberi bintang susulan untuk order yang berakhir tanpa konfirmasi.
    function rateOrder(uint256 id, uint8 stars) external {
        Order storage o = _orders[id];
        if (o.status < Status.Completed) revert InvalidStatus(o.status);
        if (msg.sender != o.client) revert Unauthorized();
        if (o.stars != 0) revert AlreadyRated();
        if (block.timestamp > o.endedAt + RATING_WINDOW) revert TooLate();
        _rate(id, o, stars);
    }

    // ------------------------------------------------------------- Sengketa

    /// @notice Klien menolak hasil yang sudah dikirim. Hanya ini yang bisa sampai ke arbiter.
    function rejectWork(uint256 id, bytes32 evidenceHash) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Submitted);
        if (msg.sender != o.client) revert Unauthorized();
        if (block.timestamp > o.reviewDeadline) revert TooLate();

        o.status = Status.Disputed;
        o.disputedAt = uint64(block.timestamp);
        emit WorkRejected(id, evidenceHash);
    }

    /// @param priceToFreelancer Bagian harga untuk freelancer, sebelum fee. Sisanya kembali ke klien.
    function proposeSettlement(uint256 id, uint128 priceToFreelancer) external {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Disputed);
        if (msg.sender != o.client && msg.sender != o.freelancer) revert Unauthorized();
        if (priceToFreelancer > o.price) revert InvalidAmount();

        _settlements[id] = Settlement(msg.sender, priceToFreelancer);
        emit SettlementProposed(id, msg.sender, priceToFreelancer);
    }

    /// @dev Angka dikirim ulang supaya pengusul tidak bisa menggantinya sesaat sebelum diterima.
    function acceptSettlement(uint256 id, uint128 priceToFreelancer) external nonReentrant {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Disputed);
        if (msg.sender != o.client && msg.sender != o.freelancer) revert Unauthorized();

        Settlement memory s = _settlements[id];
        if (s.proposer == address(0) || s.proposer == msg.sender || s.priceToFreelancer != priceToFreelancer) {
            revert SettlementMismatch();
        }

        _close(id, o, Status.Settled, priceToFreelancer, true);
    }

    /// @notice Arbiter membagi dana antara kedua pihak. Fee selalu 0.
    function resolveDispute(uint256 id, uint128 priceToFreelancer, bytes32 reasonHash) external nonReentrant {
        if (msg.sender != arbiter) revert Unauthorized();
        Order storage o = _orders[id];
        _requireStatus(o, Status.Disputed);
        if (msg.sender == o.freelancer || msg.sender == o.client) revert Unauthorized();
        uint256 opensAt = o.disputedAt + negotiationWindow;
        if (block.timestamp <= opensAt) revert TooEarly();
        if (block.timestamp > opensAt + ARBITER_WINDOW) revert TooLate();
        if (priceToFreelancer > o.price) revert InvalidAmount();

        emit DisputeResolved(id, msg.sender, reasonHash);
        _close(id, o, Status.Resolved, priceToFreelancer, false);
    }

    /// @notice Jika arbiter tidak merespons, dana dibagi dua. Pihak mana pun tidak untung penuh dari arbiter yang diam.
    function resolveByTimeout(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        _requireStatus(o, Status.Disputed);
        if (block.timestamp <= o.disputedAt + negotiationWindow + ARBITER_WINDOW) revert TooEarly();
        _close(id, o, Status.Resolved, o.price / 2, false);
    }

    // ---------------------------------------------------------------- Owner

    function setOptions(IDeadlineLimit options_) external onlyOwner {
        if (address(options) != address(0)) revert AlreadySet();
        if (address(options_).code.length == 0) revert InvalidAddress();
        options = options_;
        emit OptionsSet(address(options_));
    }

    function setFee(uint16 newFeeBps) external onlyOwner {
        _setFee(newFeeBps);
    }

    function setArbiter(address newArbiter) external onlyOwner {
        _setArbiter(newArbiter);
    }

    function setTreasury(address newTreasury) external onlyOwner {
        _setTreasury(newTreasury);
    }

    /// @notice Hanya menghentikan order baru dan pendanaan. Jalan keluar dana tetap terbuka.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ----------------------------------------------------------------- View

    function getOrder(uint256 id) external view returns (Order memory) {
        return _orders[id];
    }

    function getSettlement(uint256 id) external view returns (Settlement memory) {
        return _settlements[id];
    }

    // ------------------------------------------------------------- Internal

    /// @dev Satu-satunya jalan keluar dana untuk order yang sudah didanai.
    function _close(uint256 id, Order storage o, Status finalStatus, uint256 priceToFreelancer, bool chargeFee)
        private
    {
        uint256 fee = chargeFee ? priceToFreelancer * o.feeBps / BPS : 0;
        uint256 toFreelancer = priceToFreelancer - fee;
        uint256 toClient = o.price - priceToFreelancer;

        o.status = finalStatus;
        o.endedAt = uint64(block.timestamp);
        o.paidToFreelancer = uint128(toFreelancer);
        emit OrderClosed(id, finalStatus, toFreelancer, toClient, fee);

        if (toFreelancer != 0) token.safeTransfer(o.freelancer, toFreelancer);
        if (toClient != 0) token.safeTransfer(o.client, toClient);
        if (fee != 0) token.safeTransfer(treasury, fee);
    }

    function _rate(uint256 id, Order storage o, uint8 stars) private {
        if (stars == 0 || stars > 5) revert InvalidStars();
        o.stars = stars;
        emit OrderRated(id, o.freelancer, stars);
    }

    function _requireStatus(Order storage o, Status expected) private view {
        if (o.status != expected) revert InvalidStatus(o.status);
    }

    function _requireDeadline(uint256 id, Order storage o, uint64 newDeadline) private view {
        if (newDeadline <= o.deadline || newDeadline <= block.timestamp || newDeadline > block.timestamp + MAX_DURATION)
        {
            revert InvalidDeadline();
        }
        // Perlindungan kurs harus tetap berlaku sampai freelancer sempat dibayar dan menukar.
        if (address(options) != address(0)) {
            uint64 limit = options.maxDeadline(id);
            if (newDeadline > limit) revert DeadlineBeyondOption(limit);
        }
    }

    function _setFee(uint16 newFeeBps) private {
        if (newFeeBps > MAX_FEE_BPS) revert InvalidFee();
        feeBps = newFeeBps;
        emit FeeUpdated(newFeeBps);
    }

    function _setArbiter(address newArbiter) private {
        if (newArbiter == address(0)) revert InvalidAddress();
        arbiter = newArbiter;
        emit ArbiterUpdated(newArbiter);
    }

    function _setTreasury(address newTreasury) private {
        if (newTreasury == address(0) || newTreasury == address(this)) revert InvalidAddress();
        treasury = newTreasury;
        emit TreasuryUpdated(newTreasury);
    }
}
