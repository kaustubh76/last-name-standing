// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPermissionedRegistry} from "./ens/IENSv2.sol";

interface IEliminationSource {
    /// @return round the settled round awaiting elimination
    /// @return labelId the loser's labelhash in `registry`
    /// @return registry the season registry the loser's credential lives in
    function eliminationTarget(uint256 season)
        external
        view
        returns (uint256 round, uint256 labelId, IPermissionedRegistry registry);

    function confirmElimination(uint256 season, uint256 round) external;
}

/// @title Eliminator
/// @notice The ONLY account allowed to remove a credential from a season registry (it holds
///         ROLE_UNREGISTER there and nothing else). It has exactly one code path: remove the
///         agent the Arena's scores name as the loser. No owner, no parameters to choose.
contract Eliminator {
    IEliminationSource public immutable arena;

    event Removed(uint256 indexed season, uint256 indexed round, uint256 indexed labelId, address registry);

    /// @dev Deployed by the Arena in its own constructor.
    constructor() {
        arena = IEliminationSource(msg.sender);
    }

    /// @notice Permissionless: anyone may trigger the elimination the scores already decided.
    function eliminate(uint256 season) external returns (uint256 round, uint256 labelId) {
        IPermissionedRegistry registry;
        (round, labelId, registry) = arena.eliminationTarget(season);
        registry.unregister(labelId); // agent + every fan stop resolving, everywhere
        arena.confirmElimination(season, round);
        emit Removed(season, round, labelId, address(registry));
    }
}
