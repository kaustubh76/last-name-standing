// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Chainlink price feed proxies on Sepolia (8 decimals, phase 1 since Jan 2023). Checked 5 Dec 2026.
library ChainlinkSepolia {
    address internal constant ETH_USD = 0x694AA1769357215DE4FAC081bf1f309aDC325306;
    address internal constant BTC_USD = 0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43;
}
