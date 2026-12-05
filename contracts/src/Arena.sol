// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPermissionedRegistry, IPermissionedResolver, Status} from "./ens/IENSv2.sol";
import {RegistryRoles} from "./ens/EnsRoles.sol";
import {LibName} from "./ens/LibName.sol";
import {ERC1155Sink} from "./utils/ERC1155Sink.sol";
import {IChampionSource} from "./interfaces/IChampionSource.sol";
import {IRoundOracle} from "./interfaces/IRoundOracle.sol";
import {LogScore} from "./lib/LogScore.sol";
import {Eliminator, IEliminationSource} from "./Eliminator.sol";

/// @title Arena: Last Name Standing
/// @notice An elimination league for forecasting agents. Each agent's listing credential is an
///         ENSv2 name `<agent>.<season>.<parent>`; fans hold `<fan>.<agent>.<season>.<parent>`.
///         Agents commit, then reveal, probabilities on 4 price questions; rounds settle on
///         Chainlink prices that nobody can choose; the lowest cumulative log score is removed
///         from ENS by the Eliminator, taking every fan name with it.
/// @dev One Arena serves every season (vault allowlists and PrizePool bind to this address).
///      ENS, not this contract's own list, is the gate: commits and fan joins require the
///      credential to be REGISTERED in the season registry.
contract Arena is IChampionSource, IEliminationSource, ERC1155Sink {
    // ─────────────────────────────── types ───────────────────────────────
    enum Phase {
        NONE,
        SETUP,
        LIVE,
        FINISHED
    }

    struct Agent {
        string label;
        uint256 id; // labelhash: the credential's anyId in the season registry
        address vault; // Bloxchain account that commits/reveals
        address key; // the agent's signing key (ENSIP-28 account)
        IPermissionedResolver resolver;
        IPermissionedRegistry fanRegistry;
        address payout; // ENSIP-31 payment address
        bool alive;
        int256 score; // cumulative, ln-scaled by 1e6
    }

    struct Season {
        IPermissionedRegistry registry;
        string label; // e.g. "s1"
        Phase phase;
        uint32 commitWindow;
        uint32 horizon;
        uint16 x1Bps;
        uint16 x2Bps;
        uint8 agentCount;
        uint8 aliveCount;
        uint8 champion; // index + 1; 0 = none
        uint32 round; // current round
    }

    struct Round {
        uint64 t0;
        uint64 commitClose; // also the lock time
        uint64 tRes;
        bool settled;
        bool eliminated;
        uint8 outcomes; // bit q set = question q happened
        int256 ethLock;
        int256 ethRes;
        int256 btcLock;
        int256 btcRes;
    }

    struct Entry {
        bytes32 commitment;
        bool revealed;
        uint8[4] p;
        int256 roundScore;
    }

    // ───────────────────────────── constants ─────────────────────────────
    uint256 public constant MAX_AGENTS = 8;
    uint256 public constant COIN_TYPE_ETH = 60;
    uint8 public constant Q_ETH_UP = 1; // bit 0
    uint8 public constant Q_BTC_UP = 2; // bit 1
    uint8 public constant Q_ETH_MOVE_X1 = 4; // bit 2
    uint8 public constant Q_ETH_MOVE_X2 = 8; // bit 3
    uint256 internal constant NAME_LIFETIME = 100 * 365 days;
    string internal constant SCORE_KEY = "lns.score";

    // ───────────────────────────── immutables ────────────────────────────
    address public immutable owner;
    Eliminator public immutable eliminator;
    IRoundOracle public immutable oracle;
    address public immutable ethFeed;
    address public immutable btcFeed;
    string public parentName; // e.g. "lastname.eth"

    // ─────────────────────────────── state ───────────────────────────────
    mapping(uint256 season => Season) internal _seasons;
    mapping(uint256 season => mapping(uint256 index => Agent)) internal _agents;
    mapping(uint256 season => mapping(address vault => uint256 slot)) internal _vaultSlot; // index + 1
    mapping(uint256 season => mapping(uint256 labelId => uint256 slot)) internal _labelSlot; // index + 1
    mapping(uint256 season => mapping(uint256 round => Round)) internal _rounds;
    mapping(uint256 season => mapping(uint256 round => mapping(uint256 index => Entry))) internal _entries;
    mapping(uint256 season => mapping(address fanOwner => bool)) public fanJoined;

    // ─────────────────────────────── events ──────────────────────────────
    event SeasonCreated(
        uint256 indexed season, address registry, string label, uint32 commitWindow, uint32 horizon, uint16 x1Bps, uint16 x2Bps
    );
    event AgentRegistered(
        uint256 indexed season,
        uint256 indexed index,
        string label,
        address vault,
        address key,
        address resolver,
        address fanRegistry,
        address payout
    );
    event SeasonStarted(uint256 indexed season, uint256 agents);
    event RoundOpened(uint256 indexed season, uint256 indexed round, uint64 t0, uint64 commitClose, uint64 tRes);
    event Committed(uint256 indexed season, uint256 indexed round, uint256 indexed index, bytes32 commitment);
    event Revealed(uint256 indexed season, uint256 indexed round, uint256 indexed index, uint8[4] p);
    event Settled(
        uint256 indexed season,
        uint256 indexed round,
        int256 ethLock,
        int256 ethRes,
        int256 btcLock,
        int256 btcRes,
        uint8 outcomes
    );
    event Scored(
        uint256 indexed season, uint256 indexed round, uint256 indexed index, int256 roundScore, int256 total, bool revealed
    );
    event ScoreRecordFailed(uint256 indexed season, uint256 indexed index);
    event Eliminated(uint256 indexed season, uint256 indexed round, uint256 indexed index, string label);
    event SeasonFinished(uint256 indexed season, uint256 indexed index, string label, address payout);
    event FanJoined(uint256 indexed season, uint256 indexed agentIndex, string fanLabel, address fanOwner);

    // ─────────────────────────────── errors ──────────────────────────────
    error NotOwner();
    error NotEliminator();
    error WrongPhase(uint256 season, Phase phase);
    error BadConfig();
    error TooManyAgents();
    error DuplicateAgent();
    error NotEnoughAgents();
    error RolesNotAsExpected();
    error UnknownVault(address vault);
    error UnknownAgent(string label);
    error NotCurrentRound(uint256 round, uint256 current);
    error CommitClosed();
    error AlreadyCommitted();
    error EmptyCommitment();
    error AgentDead(uint256 index);
    error CredentialNotRegistered(uint256 labelId);
    error RevealWindowClosed();
    error NothingCommitted();
    error AlreadyRevealed();
    error CommitmentMismatch();
    error ProbabilityOutOfRange(uint8 p);
    error TooEarly(uint256 now_, uint256 at);
    error AlreadySettled();
    error NotSettled();
    error AlreadyEliminated();
    error StillRegisteredInEns(uint256 labelId);
    error BadPrice();
    error BadFanLabel(string fanLabel);
    error FanAlreadyJoined(address fanOwner);
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(string memory parentName_, IRoundOracle oracle_, address ethFeed_, address btcFeed_) {
        if (address(oracle_) == address(0) || ethFeed_ == address(0) || btcFeed_ == address(0)) revert ZeroAddress();
        owner = msg.sender;
        parentName = parentName_;
        oracle = oracle_;
        ethFeed = ethFeed_;
        btcFeed = btcFeed_;
        eliminator = new Eliminator();
    }

    // ═══════════════════════════════ setup ═══════════════════════════════

    function createSeason(
        uint256 n,
        IPermissionedRegistry registry,
        string calldata label,
        uint32 commitWindow,
        uint32 horizon,
        uint16 x1Bps,
        uint16 x2Bps
    ) external onlyOwner {
        Season storage s = _seasons[n];
        if (s.phase != Phase.NONE) revert WrongPhase(n, s.phase);
        if (address(registry) == address(0) || bytes(label).length == 0 || commitWindow == 0 || horizon == 0) {
            revert BadConfig();
        }
        if (x1Bps == 0 || x2Bps <= x1Bps) revert BadConfig();
        s.registry = registry;
        s.label = label;
        s.phase = Phase.SETUP;
        s.commitWindow = commitWindow;
        s.horizon = horizon;
        s.x1Bps = x1Bps;
        s.x2Bps = x2Bps;
        emit SeasonCreated(n, address(registry), label, commitWindow, horizon, x1Bps, x2Bps);
    }

    /// @notice Issues the agent's listing credential: `<label>.<season>.<parent>`, owned by this
    ///         contract with no roles, pointing at the agent's own resolver and fan registry.
    function registerAgent(
        uint256 n,
        string calldata label,
        address vault,
        address key,
        IPermissionedResolver resolver,
        IPermissionedRegistry fanRegistry,
        address payout
    ) external onlyOwner {
        Season storage s = _requirePhase(n, Phase.SETUP);
        if (s.agentCount >= MAX_AGENTS) revert TooManyAgents();
        if (
            vault == address(0) || key == address(0) || payout == address(0) || address(resolver) == address(0)
                || address(fanRegistry) == address(0)
        ) revert ZeroAddress();
        uint256 id = LibName.labelhash(label);
        if (_vaultSlot[n][vault] != 0 || _labelSlot[n][id] != 0) revert DuplicateAgent();

        s.registry.register(
            label, address(this), address(fanRegistry), address(resolver), 0, uint64(block.timestamp + NAME_LIFETIME)
        );

        uint256 index = s.agentCount++;
        _agents[n][index] = Agent({
            label: label,
            id: id,
            vault: vault,
            key: key,
            resolver: resolver,
            fanRegistry: fanRegistry,
            payout: payout,
            alive: true,
            score: 0
        });
        _vaultSlot[n][vault] = index + 1;
        _labelSlot[n][id] = index + 1;
        emit AgentRegistered(n, index, label, vault, key, address(resolver), address(fanRegistry), payout);
    }

    /// @notice Locks the roster: the Arena gives up its registrar right on the season registry,
    ///         so after this nobody can add, re-add or revive a credential. Opens round 0.
    function startSeason(uint256 n) external onlyOwner {
        Season storage s = _requirePhase(n, Phase.SETUP);
        if (s.agentCount < 2) revert NotEnoughAgents();
        IPermissionedRegistry reg = s.registry;
        if (!reg.hasRootRoles(RegistryRoles.UNREGISTER, address(eliminator))) revert RolesNotAsExpected();

        reg.revokeRootRoles(RegistryRoles.REGISTRAR | RegistryRoles.REGISTRAR_ADMIN, address(this));
        if (reg.hasRootRoles(RegistryRoles.REGISTRAR, address(this))) revert RolesNotAsExpected();

        s.phase = Phase.LIVE;
        s.aliveCount = s.agentCount;
        emit SeasonStarted(n, s.agentCount);
        _openRound(n, 0);
    }

    // ════════════════════════════════ play ═══════════════════════════════

    /// @notice Called by an agent's vault (Bloxchain account) before the commit window closes.
    /// @param h keccak256(abi.encode(chainid, arena, season, round, vault, uint8[4] p, bytes32 salt))
    function commit(uint256 season, uint256 round, bytes32 h) external {
        Season storage s = _requireCurrent(season, round);
        Round storage r = _rounds[season][round];
        if (block.timestamp >= r.commitClose) revert CommitClosed();
        if (h == bytes32(0)) revert EmptyCommitment();
        uint256 index = _vaultIndex(season, msg.sender);
        Agent storage a = _agents[season][index];
        if (!a.alive) revert AgentDead(index);
        // ENS is the gate: an agent whose credential is gone cannot play.
        if (s.registry.getStatus(a.id) != Status.REGISTERED) revert CredentialNotRegistered(a.id);

        Entry storage e = _entries[season][round][index];
        if (e.commitment != bytes32(0)) revert AlreadyCommitted();
        e.commitment = h;
        emit Committed(season, round, index, h);
    }

    /// @notice Opens once commits close (nobody can copy) and shuts at resolve time.
    function reveal(uint256 season, uint256 round, uint8[4] calldata p, bytes32 salt) external {
        _requireCurrent(season, round);
        Round storage r = _rounds[season][round];
        if (block.timestamp < r.commitClose) revert TooEarly(block.timestamp, r.commitClose);
        if (block.timestamp >= r.tRes) revert RevealWindowClosed();
        uint256 index = _vaultIndex(season, msg.sender);

        Entry storage e = _entries[season][round][index];
        if (e.commitment == bytes32(0)) revert NothingCommitted();
        if (e.revealed) revert AlreadyRevealed();
        for (uint256 q; q < 4; ++q) {
            if (p[q] == 0 || p[q] > 99) revert ProbabilityOutOfRange(p[q]);
        }
        if (commitmentOf(season, round, msg.sender, p, salt) != e.commitment) revert CommitmentMismatch();

        e.revealed = true;
        e.p = p;
        emit Revealed(season, round, index, p);
    }

    /// @notice Permissionless. Prices are proven by round id (see IRoundOracle), so anyone can
    ///         settle, at any time after resolve, and always get the same answer.
    function settle(
        uint256 season,
        uint256 round,
        uint80 ethLockRid,
        uint80 btcLockRid,
        uint80 ethResRid,
        uint80 btcResRid
    ) external {
        Season storage s = _requireCurrent(season, round);
        Round storage r = _rounds[season][round];
        if (r.settled) revert AlreadySettled();
        if (block.timestamp < r.tRes) revert TooEarly(block.timestamp, r.tRes);

        r.ethLock = oracle.priceAt(ethFeed, r.commitClose, ethLockRid);
        r.btcLock = oracle.priceAt(btcFeed, r.commitClose, btcLockRid);
        r.ethRes = oracle.priceAt(ethFeed, r.tRes, ethResRid);
        r.btcRes = oracle.priceAt(btcFeed, r.tRes, btcResRid);
        if (r.ethLock <= 0 || r.btcLock <= 0 || r.ethRes <= 0 || r.btcRes <= 0) revert BadPrice();

        uint8 o = outcomesFor(r.ethLock, r.ethRes, r.btcLock, r.btcRes, s.x1Bps, s.x2Bps);
        r.outcomes = o;
        r.settled = true;
        emit Settled(season, round, r.ethLock, r.ethRes, r.btcLock, r.btcRes, o);

        _scoreAll(season, round, o);
    }

    // ═════════════════════════════ elimination ═══════════════════════════

    /// @inheritdoc IEliminationSource
    function eliminationTarget(uint256 season)
        external
        view
        returns (uint256 round, uint256 labelId, IPermissionedRegistry registry)
    {
        Season storage s = _requirePhase(season, Phase.LIVE);
        round = s.round;
        Round storage r = _rounds[season][round];
        if (!r.settled) revert NotSettled();
        if (r.eliminated) revert AlreadyEliminated();
        labelId = _agents[season][_loser(season, round)].id;
        registry = s.registry;
    }

    /// @inheritdoc IEliminationSource
    function confirmElimination(uint256 season, uint256 round) external {
        if (msg.sender != address(eliminator)) revert NotEliminator();
        Season storage s = _requireCurrent(season, round);
        Round storage r = _rounds[season][round];
        if (!r.settled) revert NotSettled();
        if (r.eliminated) revert AlreadyEliminated();

        uint256 index = _loser(season, round);
        Agent storage a = _agents[season][index];
        if (s.registry.getStatus(a.id) == Status.REGISTERED) revert StillRegisteredInEns(a.id);

        a.alive = false;
        r.eliminated = true;
        s.aliveCount -= 1;
        emit Eliminated(season, round, index, a.label);

        if (s.aliveCount == 1) {
            _finish(season);
        } else {
            _openRound(season, round + 1);
        }
    }

    // ═══════════════════════════════ fans ════════════════════════════════

    /// @notice Permissionless (a relayer may pay gas): claim `<fanLabel>.<agent>.<season>.<parent>`.
    ///         Open while the season is in setup or live and the agent's credential is REGISTERED.
    ///         When the agent is eliminated the fan name stops resolving with it.
    function registerFan(uint256 season, string calldata agentLabel, string calldata fanLabel, address fanOwner)
        external
    {
        Season storage s = _seasons[season];
        if (s.phase != Phase.SETUP && s.phase != Phase.LIVE) revert WrongPhase(season, s.phase);
        if (fanOwner == address(0)) revert ZeroAddress();
        if (!isValidFanLabel(fanLabel)) revert BadFanLabel(fanLabel);
        if (fanJoined[season][fanOwner]) revert FanAlreadyJoined(fanOwner);
        uint256 slot = _labelSlot[season][LibName.labelhash(agentLabel)];
        if (slot == 0) revert UnknownAgent(agentLabel);
        uint256 index = slot - 1;
        Agent storage a = _agents[season][index];
        if (s.registry.getStatus(a.id) != Status.REGISTERED) revert CredentialNotRegistered(a.id);

        fanJoined[season][fanOwner] = true;
        a.fanRegistry.register(
            fanLabel, fanOwner, address(0), address(a.resolver), 0, uint64(block.timestamp + NAME_LIFETIME)
        );
        string memory fanName = string.concat(fanLabel, ".", agentName(season, index));
        a.resolver.setAddress(LibName.dnsEncode(fanName), COIN_TYPE_ETH, abi.encodePacked(fanOwner));
        emit FanJoined(season, index, fanLabel, fanOwner);
    }

    // ═══════════════════════════════ views ═══════════════════════════════

    /// @inheritdoc IChampionSource
    function championPayout(uint256 season) external view returns (address) {
        Season storage s = _seasons[season];
        if (s.phase != Phase.FINISHED || s.champion == 0) return address(0);
        return _agents[season][s.champion - 1].payout;
    }

    function commitmentOf(uint256 season, uint256 round, address vault, uint8[4] calldata p, bytes32 salt)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(block.chainid, address(this), season, round, vault, p, salt));
    }

    /// @notice The agent that would be removed for `round`: lowest cumulative score, then lowest
    ///         round score, then lowest labelhash.
    function loserOf(uint256 season, uint256 round) external view returns (uint256 index, string memory label) {
        if (!_rounds[season][round].settled) revert NotSettled();
        index = _loser(season, round);
        label = _agents[season][index].label;
    }

    function outcomesFor(int256 ethLock, int256 ethRes, int256 btcLock, int256 btcRes, uint16 x1Bps, uint16 x2Bps)
        public
        pure
        returns (uint8 o)
    {
        if (ethRes > ethLock) o |= Q_ETH_UP;
        if (btcRes > btcLock) o |= Q_BTC_UP;
        uint256 diff = uint256(ethRes > ethLock ? ethRes - ethLock : ethLock - ethRes);
        if (diff * 10_000 > uint256(ethLock) * x1Bps) o |= Q_ETH_MOVE_X1;
        if (diff * 10_000 > uint256(ethLock) * x2Bps) o |= Q_ETH_MOVE_X2;
    }

    function agentName(uint256 season, uint256 index) public view returns (string memory) {
        return string.concat(_agents[season][index].label, ".", _seasons[season].label, ".", parentName);
    }

    function isValidFanLabel(string calldata l) public pure returns (bool) {
        bytes calldata b = bytes(l);
        if (b.length < 3 || b.length > 32 || b[0] == "-" || b[b.length - 1] == "-") return false;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            if (!((c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-")) return false;
        }
        return true;
    }

    function seasonInfo(uint256 season) external view returns (Season memory) {
        return _seasons[season];
    }

    function agentInfo(uint256 season, uint256 index) external view returns (Agent memory) {
        return _agents[season][index];
    }

    function roundInfo(uint256 season, uint256 round) external view returns (Round memory) {
        return _rounds[season][round];
    }

    function entryOf(uint256 season, uint256 round, uint256 index) external view returns (Entry memory) {
        return _entries[season][round][index];
    }

    function agentIndexOfVault(uint256 season, address vault) external view returns (bool found, uint256 index) {
        uint256 slot = _vaultSlot[season][vault];
        return (slot != 0, slot == 0 ? 0 : slot - 1);
    }

    // ══════════════════════════════ internal ═════════════════════════════

    function _openRound(uint256 season, uint256 round) internal {
        Season storage s = _seasons[season];
        uint64 t0 = uint64(block.timestamp);
        uint64 close = t0 + s.commitWindow;
        uint64 tRes = close + s.horizon;
        _rounds[season][round] = Round({
            t0: t0,
            commitClose: close,
            tRes: tRes,
            settled: false,
            eliminated: false,
            outcomes: 0,
            ethLock: 0,
            ethRes: 0,
            btcLock: 0,
            btcRes: 0
        });
        s.round = uint32(round);
        emit RoundOpened(season, round, t0, close, tRes);
    }

    function _scoreAll(uint256 season, uint256 round, uint8 o) internal {
        Season storage s = _seasons[season];
        for (uint256 i; i < s.agentCount; ++i) {
            Agent storage a = _agents[season][i];
            if (!a.alive) continue;
            Entry storage e = _entries[season][round][i];
            int256 rs;
            if (e.revealed) {
                for (uint256 q; q < 4; ++q) {
                    rs += LogScore.score(e.p[q], (o & (1 << q)) != 0);
                }
            } else {
                rs = 4 * LogScore.MISS; // missing reveal: 1% on every actual outcome
            }
            e.roundScore = rs;
            a.score += rs;
            emit Scored(season, round, i, rs, a.score, e.revealed);
            _recordScore(season, i);
        }
    }

    /// @dev Best-effort ENS write: a resolver problem must never block settlement.
    function _recordScore(uint256 season, uint256 index) internal {
        Agent storage a = _agents[season][index];
        try a.resolver.setText(LibName.dnsEncode(agentName(season, index)), SCORE_KEY, _itoa(a.score)) {}
        catch {
            emit ScoreRecordFailed(season, index);
        }
    }

    function _finish(uint256 season) internal {
        Season storage s = _seasons[season];
        for (uint256 i; i < s.agentCount; ++i) {
            if (_agents[season][i].alive) {
                s.champion = uint8(i + 1);
                s.phase = Phase.FINISHED;
                emit SeasonFinished(season, i, _agents[season][i].label, _agents[season][i].payout);
                return;
            }
        }
    }

    function _loser(uint256 season, uint256 round) internal view returns (uint256 loser) {
        Season storage s = _seasons[season];
        bool found;
        for (uint256 i; i < s.agentCount; ++i) {
            Agent storage a = _agents[season][i];
            if (!a.alive) continue;
            if (!found || _worse(season, round, i, loser)) {
                loser = i;
                found = true;
            }
        }
    }

    /// @dev true if agent `i` ranks below agent `j` (is the better candidate for removal).
    function _worse(uint256 season, uint256 round, uint256 i, uint256 j) internal view returns (bool) {
        Agent storage ai = _agents[season][i];
        Agent storage aj = _agents[season][j];
        if (ai.score != aj.score) return ai.score < aj.score;
        int256 ri = _entries[season][round][i].roundScore;
        int256 rj = _entries[season][round][j].roundScore;
        if (ri != rj) return ri < rj;
        return ai.id < aj.id;
    }

    function _requirePhase(uint256 season, Phase phase) internal view returns (Season storage s) {
        s = _seasons[season];
        if (s.phase != phase) revert WrongPhase(season, s.phase);
    }

    function _requireCurrent(uint256 season, uint256 round) internal view returns (Season storage s) {
        s = _requirePhase(season, Phase.LIVE);
        if (round != s.round) revert NotCurrentRound(round, s.round);
    }

    function _vaultIndex(uint256 season, address vault) internal view returns (uint256) {
        uint256 slot = _vaultSlot[season][vault];
        if (slot == 0) revert UnknownVault(vault);
        return slot - 1;
    }

    function _itoa(int256 v) internal pure returns (string memory) {
        if (v >= 0) return _utoa(uint256(v));
        return string.concat("-", _utoa(uint256(-v)));
    }

    function _utoa(uint256 v) internal pure returns (string memory) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) ++len;
        bytes memory b = new bytes(len);
        for (; v != 0; v /= 10) b[--len] = bytes1(uint8(48 + v % 10));
        return string(b);
    }
}
