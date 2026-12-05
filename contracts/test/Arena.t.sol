// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {Arena} from "../src/Arena.sol";
import {Eliminator} from "../src/Eliminator.sol";
import {PrizePool} from "../src/PrizePool.sol";
import {LogScore} from "../src/lib/LogScore.sol";
import {LibName} from "../src/ens/LibName.sol";
import {IPermissionedRegistry, IPermissionedResolver, Status} from "../src/ens/IENSv2.sol";
import {RegistryRoles as RR} from "../src/ens/EnsRoles.sol";
import {IRoundOracle} from "../src/interfaces/IRoundOracle.sol";
import {MockRegistry, MockResolver, MockOracle} from "./mocks/Mocks.sol";

contract LogScoreHarness {
    function ln(uint256 p) external pure returns (int256) {
        return LogScore.lnPct(p);
    }
}

contract ArenaTest is Test {
    uint256 constant N = 1; // season
    address constant ETH_FEED = address(0xE7);
    address constant BTC_FEED = address(0xB7);
    int256 constant HALF = -693147; // ln(0.5) * 1e6

    Arena arena;
    Eliminator elim; // cached: calling arena.eliminator() after expectRevert would consume it
    MockOracle oracle;
    MockRegistry S;
    PrizePool pool;

    string[4] labels = ["vol", "mom", "half", "llm"];
    address[4] vaults;
    address[4] payouts;
    MockResolver[4] res;
    MockRegistry[4] fans;

    uint8[4] P50 = [50, 50, 50, 50];

    function setUp() public {
        oracle = new MockOracle();
        arena = new Arena("lastname.eth", IRoundOracle(address(oracle)), ETH_FEED, BTC_FEED);
        S = new MockRegistry();
        S.grant(address(arena), RR.REGISTRAR | RR.REGISTRAR_ADMIN);
        elim = arena.eliminator();
        S.grant(address(elim), RR.UNREGISTER);
        arena.createSeason(N, IPermissionedRegistry(address(S)), "s1", 300, 1800, 25, 75);
        for (uint256 i; i < 4; ++i) {
            vaults[i] = makeAddr(string.concat("vault-", labels[i]));
            payouts[i] = makeAddr(string.concat("payout-", labels[i]));
            res[i] = new MockResolver();
            fans[i] = new MockRegistry();
            fans[i].grant(address(arena), RR.REGISTRAR);
            arena.registerAgent(
                N,
                labels[i],
                vaults[i],
                makeAddr(string.concat("key-", labels[i])),
                IPermissionedResolver(address(res[i])),
                IPermissionedRegistry(address(fans[i])),
                payouts[i]
            );
        }
        pool = new PrizePool(0.05 ether);
        pool.bindArena(address(arena));
    }

    // ───────────────────────────── helpers ─────────────────────────────
    function _hash(uint256 i, uint256 round, uint8[4] memory p, bytes32 salt) internal view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(arena), N, round, vaults[i], p, salt));
    }

    function _salt(uint256 i, uint256 round) internal pure returns (bytes32) {
        return keccak256(abi.encode("salt", i, round));
    }

    function _commit(uint256 i, uint256 round, uint8[4] memory p) internal {
        vm.prank(vaults[i]);
        arena.commit(N, round, _hash(i, round, p, _salt(i, round)));
    }

    function _toReveal(uint256 round) internal {
        Arena.Round memory r = arena.roundInfo(N, round);
        if (block.timestamp < r.commitClose) vm.warp(r.commitClose);
    }

    function _reveal(uint256 i, uint256 round, uint8[4] memory p) internal {
        _toReveal(round);
        vm.prank(vaults[i]);
        arena.reveal(N, round, p, _salt(i, round));
    }

    /// @dev commit+reveal for every agent whose p[0] != 0 in `ps`; agents with p[0]==0 commit nothing.
    function _play(uint256 round, uint8[4][4] memory ps, bool[4] memory doReveal) internal {
        for (uint256 i; i < 4; ++i) {
            if (ps[i][0] == 0 || !arena.agentInfo(N, i).alive) continue;
            _commit(i, round, ps[i]);
        }
        for (uint256 i; i < 4; ++i) {
            if (ps[i][0] == 0 || !doReveal[i] || !arena.agentInfo(N, i).alive) continue;
            _reveal(i, round, ps[i]);
        }
    }

    function _settle(uint256 round, int256 ethLock, int256 ethRes, int256 btcLock, int256 btcRes) internal {
        uint80 base = uint80(round * 10);
        oracle.set(ETH_FEED, base + 1, ethLock);
        oracle.set(BTC_FEED, base + 2, btcLock);
        oracle.set(ETH_FEED, base + 3, ethRes);
        oracle.set(BTC_FEED, base + 4, btcRes);
        Arena.Round memory r = arena.roundInfo(N, round);
        if (block.timestamp < r.tRes) vm.warp(r.tRes);
        arena.settle(N, round, base + 1, base + 2, base + 3, base + 4);
    }

    function _id(uint256 i) internal view returns (uint256) {
        return LibName.labelhash(labels[i]);
    }

    function _all(uint8 a, uint8 b, uint8 c, uint8 d) internal pure returns (uint8[4] memory p) {
        p = [a, b, c, d];
    }

    function _yes() internal pure returns (bool[4] memory r) {
        r = [true, true, true, true];
    }

    // ═══════════════════════════ happy path ═══════════════════════════

    function test_FullSeason_ProducesChampion_AndPrizePays() public {
        vm.prank(makeAddr("fan-of-llm"));
        arena.registerFan(N, "llm", "early-fan", makeAddr("fan-of-llm")); // joins during setup
        arena.startSeason(N);

        // Round 0: ETH +1% (all ETH questions happen), BTC down. llm never reveals.
        uint8[4][4] memory ps;
        ps[0] = _all(80, 30, 70, 60); // vol: good
        ps[1] = _all(30, 70, 30, 20); // mom: bad
        ps[2] = P50; // half
        ps[3] = _all(99, 99, 99, 99); // llm commits, never reveals
        _play(0, ps, [true, true, true, false]);
        _settle(0, 2000e8, 2020e8, 60000e8, 59900e8);
        assertEq(arena.roundInfo(N, 0).outcomes, 1 | 4 | 8);
        (uint256 l0,) = arena.loserOf(N, 0);
        assertEq(l0, 3, "llm (no reveal) should be worst");
        elim.eliminate(N);
        assertEq(uint256(S.getStatus(_id(3))), uint256(Status.AVAILABLE), "credential removed from ENS");
        assertFalse(arena.agentInfo(N, 3).alive);

        // A dead agent cannot gain fans any more.
        vm.expectRevert(abi.encodeWithSelector(Arena.CredentialNotRegistered.selector, _id(3)));
        arena.registerFan(N, "llm", "late-fan", makeAddr("late"));

        // Round 1: mom bad again.
        ps[0] = _all(70, 40, 60, 40);
        ps[1] = _all(20, 80, 20, 10);
        ps[2] = P50;
        ps[3] = _all(0, 0, 0, 0);
        _play(1, ps, _yes());
        _settle(1, 2020e8, 2030e8, 59900e8, 59800e8);
        elim.eliminate(N);
        assertFalse(arena.agentInfo(N, 1).alive, "mom out");

        // Round 2: vol beats half.
        ps[1] = _all(0, 0, 0, 0);
        _play(2, ps, _yes());
        _settle(2, 2030e8, 2050e8, 59800e8, 59700e8);
        elim.eliminate(N);

        Arena.Season memory s = arena.seasonInfo(N);
        assertEq(uint256(s.phase), uint256(Arena.Phase.FINISHED));
        assertEq(s.champion, 1, "vol (index 0) is champion");
        assertEq(arena.championPayout(N), payouts[0]);

        vm.deal(address(this), 0.05 ether);
        (bool ok,) = address(pool).call{value: 0.05 ether}("");
        assertTrue(ok);
        pool.claim(N);
        assertEq(payouts[0].balance, 0.05 ether);

        vm.expectRevert(); // no eliminations after the season is finished
        elim.eliminate(N);
    }

    // ═════════════════════════════ ENS gate ═════════════════════════════

    function test_EnsIsTheGate_NotTheArenaList() public {
        arena.startSeason(N);
        S.forceStatus(_id(1), Status.AVAILABLE); // credential gone in ENS; Arena still lists mom alive
        assertTrue(arena.agentInfo(N, 1).alive);

        vm.prank(vaults[1]);
        vm.expectRevert(abi.encodeWithSelector(Arena.CredentialNotRegistered.selector, _id(1)));
        arena.commit(N, 0, bytes32(uint256(1)));

        vm.expectRevert(abi.encodeWithSelector(Arena.CredentialNotRegistered.selector, _id(1)));
        arena.registerFan(N, "mom", "a-fan", makeAddr("f"));
    }

    // ══════════════════════════════ commit ══════════════════════════════

    function test_Commit_Rejections() public {
        vm.prank(vaults[0]);
        vm.expectRevert(abi.encodeWithSelector(Arena.WrongPhase.selector, N, Arena.Phase.SETUP));
        arena.commit(N, 0, bytes32(uint256(1)));

        arena.startSeason(N);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(abi.encodeWithSelector(Arena.UnknownVault.selector, makeAddr("stranger")));
        arena.commit(N, 0, bytes32(uint256(1)));

        vm.prank(vaults[0]);
        vm.expectRevert(Arena.EmptyCommitment.selector);
        arena.commit(N, 0, bytes32(0));

        vm.prank(vaults[0]);
        vm.expectRevert(abi.encodeWithSelector(Arena.NotCurrentRound.selector, 1, 0));
        arena.commit(N, 1, bytes32(uint256(1)));

        _commit(0, 0, P50);
        vm.prank(vaults[0]);
        vm.expectRevert(Arena.AlreadyCommitted.selector);
        arena.commit(N, 0, bytes32(uint256(2)));

        vm.warp(arena.roundInfo(N, 0).commitClose);
        vm.prank(vaults[1]);
        vm.expectRevert(Arena.CommitClosed.selector);
        arena.commit(N, 0, bytes32(uint256(1)));
    }

    // ══════════════════════════════ reveal ══════════════════════════════

    function test_Reveal_Rejections() public {
        arena.startSeason(N);
        uint8[4] memory p = _all(60, 40, 30, 20);
        _commit(0, 0, p);
        Arena.Round memory r = arena.roundInfo(N, 0);

        vm.prank(vaults[0]);
        vm.expectRevert(abi.encodeWithSelector(Arena.TooEarly.selector, block.timestamp, r.commitClose));
        arena.reveal(N, 0, p, _salt(0, 0));

        vm.warp(r.commitClose);
        vm.prank(vaults[0]);
        vm.expectRevert(Arena.CommitmentMismatch.selector);
        arena.reveal(N, 0, p, bytes32("wrong salt"));

        vm.prank(vaults[1]);
        vm.expectRevert(Arena.NothingCommitted.selector);
        arena.reveal(N, 0, p, _salt(1, 0));

        _commitAndExpectRange(1, _all(0, 50, 50, 50), 0);
        _commitAndExpectRange(2, _all(50, 100, 50, 50), 100);

        vm.prank(vaults[0]);
        arena.reveal(N, 0, p, _salt(0, 0));
        vm.prank(vaults[0]);
        vm.expectRevert(Arena.AlreadyRevealed.selector);
        arena.reveal(N, 0, p, _salt(0, 0));

        vm.warp(r.tRes);
        vm.prank(vaults[3]);
        vm.expectRevert(Arena.RevealWindowClosed.selector);
        arena.reveal(N, 0, p, _salt(3, 0));
    }

    /// @dev commits happen before close; this helper rewinds only for the range check
    function _commitAndExpectRange(uint256 i, uint8[4] memory bad, uint8 offending) internal {
        uint256 t = block.timestamp;
        vm.warp(arena.roundInfo(N, 0).t0);
        _commit(i, 0, bad);
        vm.warp(t);
        vm.prank(vaults[i]);
        vm.expectRevert(abi.encodeWithSelector(Arena.ProbabilityOutOfRange.selector, offending));
        arena.reveal(N, 0, bad, _salt(i, 0));
    }

    function test_CopiedCommitment_CannotBeRevealed() public {
        arena.startSeason(N);
        uint8[4] memory p = _all(90, 90, 90, 90);
        bytes32 h = _hash(0, 0, p, _salt(0, 0));
        vm.prank(vaults[0]);
        arena.commit(N, 0, h);
        vm.prank(vaults[1]); // mom copies vol's commitment
        arena.commit(N, 0, h);

        _reveal(0, 0, p); // vol reveals; its p and salt are now public
        vm.prank(vaults[1]);
        vm.expectRevert(Arena.CommitmentMismatch.selector); // bound to vol's vault
        arena.reveal(N, 0, p, _salt(0, 0));

        _settle(0, 2000e8, 2100e8, 60000e8, 61000e8);
        assertEq(arena.entryOf(N, 0, 1).roundScore, 4 * LogScore.MISS, "copier takes the missing-reveal penalty");
    }

    // ═════════════════════════════ scoring ═════════════════════════════

    function test_Scoring_ExactValues_AndMissPenalty() public {
        arena.startSeason(N);
        _commit(0, 0, _all(70, 40, 60, 10));
        _commit(2, 0, P50);
        _reveal(0, 0, _all(70, 40, 60, 10));
        _reveal(2, 0, P50);
        // ETH +0.5%: up, > X1 (0.25%), not > X2 (0.75%). BTC down.
        _settle(0, 2000e8, 2010e8, 60000e8, 59000e8);
        assertEq(arena.roundInfo(N, 0).outcomes, 1 | 4);

        int256 expected = LogScore.lnPct(70) + LogScore.lnPct(60) + LogScore.lnPct(60) + LogScore.lnPct(90);
        assertEq(arena.entryOf(N, 0, 0).roundScore, expected);
        assertEq(arena.agentInfo(N, 0).score, expected);
        assertEq(arena.entryOf(N, 0, 2).roundScore, 4 * HALF);
        assertEq(arena.entryOf(N, 0, 1).roundScore, 4 * LogScore.MISS); // committed nothing
        assertEq(arena.entryOf(N, 0, 3).roundScore, 4 * LogScore.MISS);
    }

    function test_LogScore_Table() public {
        assertEq(LogScore.lnPct(50), HALF);
        assertEq(LogScore.lnPct(1), -4605170);
        assertEq(LogScore.lnPct(99), -10050);
        assertEq(LogScore.lnPct(10), -2302585);
        for (uint256 p = 2; p <= 99; ++p) {
            assertGt(LogScore.lnPct(p), LogScore.lnPct(p - 1), "table must strictly increase");
        }
        LogScoreHarness h = new LogScoreHarness();
        vm.expectRevert(abi.encodeWithSelector(LogScore.ProbabilityOutOfRange.selector, 0));
        h.ln(0);
        vm.expectRevert(abi.encodeWithSelector(LogScore.ProbabilityOutOfRange.selector, 100));
        h.ln(100);
    }

    function test_ScoreWrittenToEns_AndFailureDoesNotBlockSettlement() public {
        arena.startSeason(N);
        res[1].setFailText(true);
        _settle(0, 2000e8, 2000e8, 60000e8, 60000e8);
        bytes memory volName = LibName.dnsEncode("vol.s1.lastname.eth");
        assertEq(res[0].textOf(volName, "lns.score"), "-18420680");
        assertTrue(arena.roundInfo(N, 0).settled, "settled despite mom's resolver failing");
    }

    // ═════════════════════════════ settle ═════════════════════════════

    function test_Settle_Rejections() public {
        arena.startSeason(N);
        vm.expectRevert(abi.encodeWithSelector(Arena.TooEarly.selector, block.timestamp, arena.roundInfo(N, 0).tRes));
        arena.settle(N, 0, 1, 2, 3, 4);

        vm.warp(arena.roundInfo(N, 0).tRes);
        vm.expectRevert("MockOracle: unknown round");
        arena.settle(N, 0, 1, 2, 3, 4);

        _settle(0, 2000e8, 2000e8, 60000e8, 60000e8);
        vm.expectRevert(Arena.AlreadySettled.selector);
        arena.settle(N, 0, 1, 2, 3, 4);
    }

    function test_Settle_SameRound_IsNoMove() public {
        arena.startSeason(N);
        oracle.set(ETH_FEED, 7, 2000e8);
        oracle.set(BTC_FEED, 8, 60000e8);
        vm.warp(arena.roundInfo(N, 0).tRes);
        arena.settle(N, 0, 7, 8, 7, 8); // no Chainlink update between lock and resolve
        assertEq(arena.roundInfo(N, 0).outcomes, 0, "same round = no move");
    }

    function test_Outcomes_Thresholds() public view {
        // 0.25% of 2000 = 5.0 exactly: not "more than"
        assertEq(arena.outcomesFor(2000e8, 2005e8, 1, 1, 25, 75) & 4, 0);
        assertEq(arena.outcomesFor(2000e8, 2005e8 + 1, 1, 1, 25, 75) & 4, 4);
        // down moves count for the size questions
        assertEq(arena.outcomesFor(2000e8, 1980e8, 1, 1, 25, 75), 4 | 8);
        assertEq(arena.outcomesFor(2000e8, 2000e8, 2, 3, 25, 75), 2);
    }

    // ═══════════════════════════ elimination ═══════════════════════════

    function test_TieBreak_LabelhashWhenEverythingEqual() public {
        arena.startSeason(N);
        uint8[4][4] memory ps = [P50, P50, P50, P50];
        _play(0, ps, _yes());
        _settle(0, 2000e8, 2100e8, 60000e8, 61000e8);
        uint256 expected;
        for (uint256 i = 1; i < 4; ++i) {
            if (_id(i) < _id(expected)) expected = i;
        }
        (uint256 loser,) = arena.loserOf(N, 0);
        assertEq(loser, expected);
    }

    function test_TieBreak_RoundScoreBeforeLabelhash() public {
        arena.startSeason(N);
        // Round 0 (ETH up, small move): llm no reveal; vol 80 / mom 60 on Q0; half 90 on Q0.
        uint8[4][4] memory ps;
        ps[0] = _all(80, 50, 50, 50);
        ps[1] = _all(60, 50, 50, 50);
        ps[2] = _all(90, 50, 50, 50);
        ps[3] = P50;
        _play(0, ps, [true, true, true, false]);
        _settle(0, 2000e8, 2001e8, 60000e8, 60000e8);
        elim.eliminate(N); // llm

        // Round 1: vol and mom swap, so their totals tie; vol's round score is lower.
        ps[0] = _all(60, 50, 50, 50);
        ps[1] = _all(80, 50, 50, 50);
        ps[3] = _all(0, 0, 0, 0);
        _play(1, ps, _yes());
        _settle(1, 2001e8, 2002e8, 60000e8, 60000e8);
        assertEq(arena.agentInfo(N, 0).score, arena.agentInfo(N, 1).score, "totals tie");
        (uint256 loser,) = arena.loserOf(N, 1);
        assertEq(loser, 0, "lower round score goes");
    }

    function test_Elimination_Rejections() public {
        arena.startSeason(N);
        vm.expectRevert(Arena.NotEliminator.selector);
        arena.confirmElimination(N, 0);

        vm.expectRevert(Arena.NotSettled.selector);
        elim.eliminate(N);

        _settle(0, 2000e8, 2000e8, 60000e8, 60000e8);
        // The Eliminator must actually remove the credential in ENS first.
        (uint256 loser,) = arena.loserOf(N, 0);
        vm.prank(address(elim));
        vm.expectRevert(abi.encodeWithSelector(Arena.StillRegisteredInEns.selector, _id(loser)));
        arena.confirmElimination(N, 0);

        elim.eliminate(N);
        vm.prank(address(elim));
        vm.expectRevert(abi.encodeWithSelector(Arena.NotCurrentRound.selector, 0, 1));
        arena.confirmElimination(N, 0);
        assertEq(arena.seasonInfo(N).round, 1, "next round opened");
    }

    function test_OnlyEliminatorCanRemove_InRegistry() public {
        arena.startSeason(N);
        vm.prank(makeAddr("stranger"));
        vm.expectRevert("MockRegistry: not unregisterer");
        S.unregister(_id(0));
        vm.expectRevert("MockRegistry: not unregisterer");
        vm.prank(address(arena));
        S.unregister(_id(0));
    }

    // ═══════════════════════════════ fans ══════════════════════════════

    function test_Fans() public {
        arena.startSeason(N);
        address ann = makeAddr("ann");
        arena.registerFan(N, "vol", "ann-0x1", ann);
        assertEq(res[0].addrOf(keccak256(LibName.dnsEncode("ann-0x1.vol.s1.lastname.eth"))), ann);
        assertEq(fans[0].ownerOf(uint256(keccak256("ann-0x1"))), ann);

        vm.expectRevert(abi.encodeWithSelector(Arena.FanAlreadyJoined.selector, ann));
        arena.registerFan(N, "mom", "ann-again", ann);

        string[5] memory bad = ["ab", "Ann", "-ann", "ann.eth", "a_b_c"];
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(abi.encodeWithSelector(Arena.BadFanLabel.selector, bad[i]));
            arena.registerFan(N, "vol", bad[i], makeAddr(bad[i]));
        }
        vm.expectRevert(abi.encodeWithSelector(Arena.UnknownAgent.selector, "nobody"));
        arena.registerFan(N, "nobody", "bob", makeAddr("bob"));

        vm.expectRevert("MockRegistry: taken"); // label already used under vol
        arena.registerFan(N, "vol", "ann-0x1", makeAddr("other"));
    }

    // ═══════════════════════════════ setup ═════════════════════════════

    function test_Setup_OwnerOnly_AndRosterLocks() public {
        vm.startPrank(makeAddr("stranger"));
        vm.expectRevert(Arena.NotOwner.selector);
        arena.createSeason(2, IPermissionedRegistry(address(S)), "s2", 300, 1800, 25, 75);
        vm.expectRevert(Arena.NotOwner.selector);
        arena.startSeason(N);
        vm.stopPrank();

        vm.expectRevert(Arena.DuplicateAgent.selector);
        arena.registerAgent(
            N, "vol", makeAddr("v2"), makeAddr("k"), IPermissionedResolver(address(res[0])),
            IPermissionedRegistry(address(fans[0])), makeAddr("p")
        );

        assertTrue(S.hasRootRoles(RR.REGISTRAR, address(arena)));
        arena.startSeason(N);
        assertFalse(S.hasRootRoles(RR.REGISTRAR, address(arena)), "arena gave up registrar");
        assertFalse(S.hasRootRoles(RR.REGISTRAR_ADMIN, address(arena)));

        vm.expectRevert(abi.encodeWithSelector(Arena.WrongPhase.selector, N, Arena.Phase.LIVE));
        arena.registerAgent(
            N, "late", makeAddr("v3"), makeAddr("k"), IPermissionedResolver(address(res[0])),
            IPermissionedRegistry(address(fans[0])), makeAddr("p")
        );
    }

    function test_StartSeason_Guards() public {
        MockRegistry s2 = new MockRegistry();
        s2.grant(address(arena), RR.REGISTRAR | RR.REGISTRAR_ADMIN);
        arena.createSeason(2, IPermissionedRegistry(address(s2)), "s2", 300, 1800, 25, 75);
        arena.registerAgent(
            2, "solo", makeAddr("v"), makeAddr("k"), IPermissionedResolver(address(res[0])),
            IPermissionedRegistry(address(fans[0])), makeAddr("p")
        );
        vm.expectRevert(Arena.NotEnoughAgents.selector);
        arena.startSeason(2);

        arena.registerAgent(
            2, "duo", makeAddr("v2"), makeAddr("k2"), IPermissionedResolver(address(res[1])),
            IPermissionedRegistry(address(fans[1])), makeAddr("p2")
        );
        vm.expectRevert(Arena.RolesNotAsExpected.selector); // eliminator lacks UNREGISTER on s2
        arena.startSeason(2);
    }

    // ═══════════════════════════════ fuzz ══════════════════════════════

    function testFuzz_CommitRevealRoundTrip(uint8[4] memory p, bytes32 salt) public {
        for (uint256 q; q < 4; ++q) {
            p[q] = uint8(bound(p[q], 1, 99));
        }
        arena.startSeason(N);
        vm.prank(vaults[2]);
        arena.commit(N, 0, _hash(2, 0, p, salt));
        _toReveal(0);
        vm.prank(vaults[2]);
        arena.reveal(N, 0, p, salt);
        assertTrue(arena.entryOf(N, 0, 2).revealed);
    }

    function testFuzz_ScoreNeverPositive(uint256 p, bool happened) public pure {
        p = bound(p, 1, 99);
        assertLe(LogScore.score(p, happened), 0);
        assertGe(LogScore.score(p, happened), LogScore.MISS);
    }
}
