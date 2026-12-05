// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ForkBase} from "./ForkBase.sol";
import {ChainlinkRoundOracle} from "../../src/oracle/ChainlinkRoundOracle.sol";
import {ChainlinkSepolia} from "../../src/oracle/ChainlinkSepolia.sol";
import {AggregatorV3Interface} from "../../src/interfaces/AggregatorV3Interface.sol";

/// @title The round-proof oracle against REAL Sepolia Chainlink rounds (forked).
/// @notice For any time t there is exactly one round id the oracle accepts: the first round
///         updated at or after t. That is what makes league settlement impossible to game.
contract ChainlinkOracleForkTest is ForkBase {
    ChainlinkRoundOracle oracle;
    AggregatorV3Interface constant ETH = AggregatorV3Interface(ChainlinkSepolia.ETH_USD);
    AggregatorV3Interface constant BTC = AggregatorV3Interface(ChainlinkSepolia.BTC_USD);
    uint80 latestEth;

    function setUp() public {
        if (!_forkSepolia()) return;
        oracle = new ChainlinkRoundOracle();
        (latestEth,,,,) = ETH.latestRoundData();
    }

    // ───────────────────────────── helpers ─────────────────────────────
    function _upd(AggregatorV3Interface f, uint80 rid) internal view returns (uint256 u) {
        (,,, u,) = f.getRoundData(rid);
    }

    function _ans(AggregatorV3Interface f, uint80 rid) internal view returns (int256 a) {
        (, a,,,) = f.getRoundData(rid);
    }

    /// @dev a recent round whose update time strictly follows its predecessor's
    function _pick(AggregatorV3Interface f) internal view returns (uint80 k) {
        (uint80 latest,,,,) = f.latestRoundData();
        k = latest - 5;
        while (_upd(f, k) == _upd(f, k - 1)) --k;
    }

    // ───────────────────────────── tests ───────────────────────────────
    function test_AcceptsUniqueFirstRound() public view {
        uint80 k = _pick(ETH);
        uint256 t = _upd(ETH, k - 1) + 1;
        assertEq(oracle.priceAt(address(ETH), t, k), _ans(ETH, k));
    }

    function test_AcceptsWhenUpdatedExactlyAtT() public view {
        uint80 k = _pick(ETH);
        assertEq(oracle.priceAt(address(ETH), _upd(ETH, k), k), _ans(ETH, k));
    }

    function test_RejectsLaterRound() public {
        uint80 k = _pick(ETH);
        uint256 t = _upd(ETH, k - 1) + 1;
        vm.expectRevert(
            abi.encodeWithSelector(ChainlinkRoundOracle.NotFirstRoundAtOrAfter.selector, k + 1, _upd(ETH, k), t)
        );
        oracle.priceAt(address(ETH), t, k + 1);
    }

    function test_RejectsEarlierRound() public {
        uint80 k = _pick(ETH);
        uint256 t = _upd(ETH, k - 1) + 1;
        vm.expectRevert(
            abi.encodeWithSelector(ChainlinkRoundOracle.RoundBeforeTime.selector, k - 1, _upd(ETH, k - 1), t)
        );
        oracle.priceAt(address(ETH), t, k - 1);
    }

    function test_RejectsPhaseBoundary() public {
        uint80 phaseStart = uint80(1) << 64;
        vm.expectRevert(abi.encodeWithSelector(ChainlinkRoundOracle.PhaseBoundary.selector, phaseStart));
        oracle.priceAt(address(ETH), 1, phaseStart);
        vm.expectRevert(abi.encodeWithSelector(ChainlinkRoundOracle.PhaseBoundary.selector, phaseStart + 1));
        oracle.priceAt(address(ETH), 1, phaseStart + 1);
    }

    function test_RejectsUnknownRound() public {
        vm.expectRevert(); // RoundNotFound, or the proxy's own "no data" revert
        oracle.priceAt(address(ETH), 1, latestEth + 1000);
    }

    /// forge-config: default.fuzz.runs = 32
    function testFuzz_ExactlyOneRoundAccepted(uint256 seed) public view {
        uint80 lo = latestEth - 12;
        uint256 t = bound(seed, _upd(ETH, lo) + 1, _upd(ETH, latestEth));
        uint256 accepted;
        uint80 which;
        for (uint80 rid = lo; rid <= latestEth; ++rid) {
            try oracle.priceAt(address(ETH), t, rid) returns (int256) {
                ++accepted;
                which = rid;
            } catch {}
        }
        assertEq(accepted, 1, "exactly one round id must prove the price at t");
        assertGe(_upd(ETH, which), t);
        assertLt(_upd(ETH, which - 1), t);
    }

    function test_BothFeeds() public view {
        uint80 k = _pick(BTC);
        uint256 t = _upd(BTC, k - 1) + 1;
        assertEq(oracle.priceAt(address(BTC), t, k), _ans(BTC, k));
        assertGt(_ans(BTC, k), 0);
    }
}
