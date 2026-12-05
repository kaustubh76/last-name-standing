// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice ENSv2 on Sepolia, from docs.ens.domains/learn/deployments#sepolia-ensv2
///         (matches branch deploy/mainnet-v2-20261002). Checked on-chain 5 Dec 2026.
library EnsSepolia {
    address internal constant ROOT_REGISTRY = 0xB458D6a3a77919449d03e7A6903C26827c1eC43f;
    address internal constant ETH_REGISTRY = 0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4;
    address internal constant ETH_REGISTRAR = 0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3;
    address internal constant VERIFIABLE_FACTORY = 0xDa70306C98E97eCe36F997a21368e53298572991;
    /// @dev The docs' implementation; the ENS Explorer rejects registries built from older ones.
    address internal constant USER_REGISTRY_IMPL = 0x0822d199699f0a9D378617817a1439663234a126;
    address internal constant PERMISSIONED_RESOLVER_IMPL = 0x115eb53F0c60696633855F90b138178Fb40b2b2C;
    /// @dev Proxy -> UniversalResolverV2 0x24E1D8e068620B647CA097f961A61055f4f42D72.
    address internal constant UNIVERSAL_RESOLVER = 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe;
    address internal constant MOCK_USDC = 0x240b0316Df57887DBBE58b586508b19e633a14aa;

    uint256 internal constant COIN_TYPE_ETH = 60;
}
