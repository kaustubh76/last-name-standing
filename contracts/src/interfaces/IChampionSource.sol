// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Implemented by the Arena: who won a finished season, and where to pay them.
interface IChampionSource {
    /// @return payout The champion's payout address (the one encoded in its ENSIP-31 record),
    ///         or address(0) while the season is unfinished.
    function championPayout(uint256 season) external view returns (address payout);
}
