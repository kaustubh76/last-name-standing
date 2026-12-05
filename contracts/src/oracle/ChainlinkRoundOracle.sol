// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IRoundOracle} from "../interfaces/IRoundOracle.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";

/// @title ChainlinkRoundOracle
/// @notice "The price at time t" = the answer of the FIRST Chainlink round updated at or after t.
///         The caller supplies that round's id; this contract proves it is the unique such round
///         by checking the round before it updated strictly before t. So whoever settles a league
///         round cannot pick a favourable price, and anyone can settle late and get the same answer.
/// @dev Stateless and keyless. There is deliberately no maximum delay: a late first round is
///      still the unique answer, and a cap could leave a league round impossible to settle.
contract ChainlinkRoundOracle is IRoundOracle {
    error PhaseBoundary(uint80 roundId);
    error RoundNotFound(uint80 roundId);
    error RoundBeforeTime(uint80 roundId, uint256 updatedAt, uint256 t);
    error NotFirstRoundAtOrAfter(uint80 roundId, uint256 previousUpdatedAt, uint256 t);
    error BadAnswer(uint80 roundId, int256 answer);

    /// @inheritdoc IRoundOracle
    function priceAt(address feed, uint256 t, uint80 roundId) external view returns (int256 answer) {
        // The proof needs the previous round in the SAME phase. Aggregator round 0 of a phase
        // returns all zeros (no revert), which would make the "previous < t" check vacuous.
        if (uint64(roundId) <= 1) revert PhaseBoundary(roundId);

        AggregatorV3Interface agg = AggregatorV3Interface(feed);
        uint256 updatedAt;
        (, answer,, updatedAt,) = agg.getRoundData(roundId);
        if (updatedAt == 0) revert RoundNotFound(roundId);
        if (updatedAt < t) revert RoundBeforeTime(roundId, updatedAt, t);

        (,,, uint256 prevUpdatedAt,) = agg.getRoundData(roundId - 1);
        if (prevUpdatedAt == 0) revert RoundNotFound(roundId - 1);
        if (prevUpdatedAt >= t) revert NotFirstRoundAtOrAfter(roundId, prevUpdatedAt, t);

        if (answer <= 0) revert BadAnswer(roundId, answer);
    }
}
