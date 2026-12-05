// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IChampionSource} from "./interfaces/IChampionSource.sol";

/// @title PrizePool
/// @notice Holds league prize money. It is funded by the Bloxchain Treasury through a
///         24h time-locked request that the council can cancel. It pays each season's
///         champion, as reported by the Arena, at most `prize` per season.
/// @dev Exists so the time-locked funding request can be created before any champion is
///      known. The Arena address is set once and can never change afterwards.
contract PrizePool {
    address public immutable deployer;
    uint256 public immutable prize;
    address public arena;
    mapping(uint256 season => bool) public paid;

    event Funded(address indexed from, uint256 amount);
    event ArenaBound(address indexed arena);
    event Claimed(uint256 indexed season, address indexed to, uint256 amount);

    error NotDeployer();
    error AlreadyBound();
    error ZeroAddress();
    error NotBound();
    error AlreadyPaid(uint256 season);
    error NoChampion(uint256 season);
    error PayoutFailed();

    constructor(uint256 prize_) {
        deployer = msg.sender;
        prize = prize_;
    }

    receive() external payable {
        emit Funded(msg.sender, msg.value);
    }

    /// @notice One-shot: links the pool to the Arena that decides champions.
    function bindArena(address arena_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (arena != address(0)) revert AlreadyBound();
        if (arena_ == address(0)) revert ZeroAddress();
        arena = arena_;
        emit ArenaBound(arena_);
    }

    /// @notice Permissionless: pays a finished season's champion.
    function claim(uint256 season) external {
        if (arena == address(0)) revert NotBound();
        if (paid[season]) revert AlreadyPaid(season);
        address to = IChampionSource(arena).championPayout(season);
        if (to == address(0)) revert NoChampion(season);

        paid[season] = true;
        uint256 amount = address(this).balance < prize ? address(this).balance : prize;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert PayoutFailed();
        emit Claimed(season, to, amount);
    }
}
