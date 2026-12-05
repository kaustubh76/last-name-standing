// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

/// @notice Shared Sepolia fork setup. Skips the suite when SEPOLIA_RPC_URL is unset, and pins a
///         few blocks behind the tip because public RPCs are load-balanced ("block not found").
abstract contract ForkBase is Test {
    /// @return forked false when the suite was skipped
    function _forkSepolia() internal returns (bool forked) {
        if (!vm.envExists("SEPOLIA_RPC_URL")) {
            vm.skip(true, "SEPOLIA_RPC_URL not set: fork tests skipped (source ../.env to run them)");
            return false;
        }
        uint256 forkBlock = vm.envOr("FORK_BLOCK", uint256(0));
        if (forkBlock == 0) {
            forkBlock = vm.parseUint(vm.toString(vm.rpc("sepolia", "eth_blockNumber", "[]"))) - 5;
        }
        vm.createSelectFork("sepolia", forkBlock);
        return true;
    }
}
