// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title LogScore
/// @notice Logarithmic scoring for probability forecasts in whole percent (1..99).
///         score(p, happened) = ln(p/100) if the event happened, else ln(1 - p/100), scaled by 1e6.
///         Always <= 0. A confident hit (99%) scores -10050; a confident miss (1%) scores -4605170.
/// @dev Table generated offline: round(ln(p/100) * 1e6) for p = 1..99, packed big-endian int32.
library LogScore {
    error ProbabilityOutOfRange(uint256 p);

    /// @dev ln(0.01) * 1e6: the per-question score for a missing reveal.
    int256 internal constant MISS = -4605170;

    bytes internal constant LN_PCT =
        hex"ffb9bb0effc44ea9ffca7e82ffcee244ffd249ecffd5121dffd76c44ffd975dfffdb41f6ffdcdd87ffde51d5ffdfa5b8"
        hex"ffe0de63ffe1ffdfffe30d60ffe4097bffe4f64bffe5d592ffe6a8c5ffe77122ffe82fb8ffe8e570ffe99314ffea3954"
        hex"ffead8caffeb71feffec056bffec937affed1c8effeda0fbffee2111ffee9d16ffef1549ffef89e6ffeffb22fff0692d"
        hex"fff0d434fff13c60fff1a1d7fff204bdfff26532fff2c353fff31f3efff3790bfff3d0d4fff426affff47ab1fff4ccef"
        hex"fff51d7afff56c65fff5b9bffff6059afff65002fff69906fff6e0b3fff72716fff76c39fff7b029fff7f2effff83496"
        hex"fff87528fff8b4acfff8f32dfff930b1fff96d41fff9a8e5fff9e3a2fffa1d82fffa5688fffa8ebdfffac626fffafcc8"
        hex"fffb32a9fffb67cffffb9c3efffbcffbfffc030bfffc3573fffc6736fffc9858fffcc8dffffcf8cdfffd2826fffd56ef"
        hex"fffd8529fffdb2d9fffde002fffe0ca7fffe38cafffe646ffffe8f99fffeba4afffee485ffff0e4dffff37a3ffff608a"
        hex"ffff8905ffffb115ffffd8be";

    /// @return v ln(p/100) * 1e6
    function lnPct(uint256 p) internal pure returns (int256 v) {
        if (p == 0 || p > 99) revert ProbabilityOutOfRange(p);
        bytes memory t = LN_PCT;
        assembly ("memory-safe") {
            let word := mload(add(add(t, 0x20), mul(sub(p, 1), 4)))
            v := signextend(3, shr(224, word))
        }
    }

    function score(uint256 p, bool happened) internal pure returns (int256) {
        return happened ? lnPct(p) : lnPct(100 - p);
    }
}
