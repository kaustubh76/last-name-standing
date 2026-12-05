// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Role bits from contracts-v2 @ deploy/mainnet-v2-20261002
///         (RegistryRolesLib.sol, PermissionedResolverLib.sol). ADMIN of X = X << 128.
library RegistryRoles {
    uint256 internal constant REGISTRAR = 1 << 0;
    uint256 internal constant REGISTER_RESERVED = 1 << 4;
    uint256 internal constant SET_PARENT = 1 << 8;
    uint256 internal constant UNREGISTER = 1 << 12;
    uint256 internal constant RENEW = 1 << 16;
    uint256 internal constant SET_SUBREGISTRY = 1 << 20;
    uint256 internal constant SET_RESOLVER = 1 << 24;
    uint256 internal constant SET_URI = 1 << 36;
    uint256 internal constant UPGRADE = 1 << 124;

    uint256 internal constant REGISTRAR_ADMIN = REGISTRAR << 128;
    uint256 internal constant UNREGISTER_ADMIN = UNREGISTER << 128;
    uint256 internal constant RENEW_ADMIN = RENEW << 128;
    uint256 internal constant SET_SUBREGISTRY_ADMIN = SET_SUBREGISTRY << 128;
    uint256 internal constant SET_RESOLVER_ADMIN = SET_RESOLVER << 128;
    uint256 internal constant CAN_TRANSFER_ADMIN = (1 << 28) << 128;
    uint256 internal constant UPGRADE_ADMIN = UPGRADE << 128;

    /// @dev EACBaseRolesLib.ALL_ROLES: the low bit of every nybble, regular and admin halves.
    uint256 internal constant ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111;
}

library ResolverRoles {
    uint256 internal constant SET_ADDRESS = 1 << 0;
    uint256 internal constant SET_TEXT = 1 << 4;
    uint256 internal constant SET_CONTENTHASH = 1 << 8;
    uint256 internal constant SET_ABI = 1 << 12;
    uint256 internal constant SET_INTERFACE = 1 << 16;
    uint256 internal constant SET_NAME = 1 << 20;
    uint256 internal constant SET_DATA = 1 << 24;
    uint256 internal constant LINK = 1 << 28;
    uint256 internal constant UPGRADE = 1 << 124;
}
