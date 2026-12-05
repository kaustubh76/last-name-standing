// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {PrizePool} from "../src/PrizePool.sol";

/// forge script script/DeployPrizePool.s.sol --rpc-url sepolia --broadcast \
///   --private-key $DEPLOYER_PK --verify --verifier sourcify
contract DeployPrizePool is Script {
    function run() external returns (PrizePool pool) {
        uint256 prize = vm.envOr("PRIZE_WEI", uint256(0.05 ether));
        vm.startBroadcast();
        pool = new PrizePool(prize);
        vm.stopBroadcast();
        console2.log("PrizePool", address(pool));
        console2.log("prize (wei)", prize);
    }
}
