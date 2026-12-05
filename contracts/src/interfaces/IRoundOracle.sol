// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Price at a moment, proven by the caller-supplied round id.
///         The Chainlink implementation (Step 4) accepts `roundId` only if it is the unique first
///         round updated at or after `t`, so whoever settles cannot choose the price.
interface IRoundOracle {
    function priceAt(address feed, uint256 t, uint80 roundId) external view returns (int256 answer);
}
