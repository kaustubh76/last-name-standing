// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

// Minimal ENSv2 interfaces, copied verbatim (signature-wise) from ensdomains/contracts-v2
// @ branch deploy/mainnet-v2-20261002, the code deployed on Sepolia and mainnet.
// Contract-typed params (IRegistry) are declared as `address`: identical ABI and selectors.

/// @dev access-control/interfaces/IEACGrantInitializable.sol
struct Grant {
    address account;
    uint256 roleBitmap;
}

/// @dev registry/interfaces/IPermissionedRegistry.sol
enum Status {
    AVAILABLE,
    RESERVED,
    REGISTERED
}

struct State {
    Status status;
    uint64 expiry;
    address latestOwner;
    uint256 tokenId;
    uint256 resource;
}

/// @notice PermissionedRegistry / UserRegistry (EnhancedAccessControl + ERC1155 names).
/// @dev Any `anyId` parameter accepts the raw labelhash; token ids carry a version in the low 32 bits.
interface IPermissionedRegistry {
    event TokenRegenerated(uint256 indexed oldTokenId, uint256 indexed newTokenId);

    function register(
        string memory label,
        address owner,
        address registry,
        address resolver,
        uint256 roleBitmap,
        uint64 expiry
    ) external returns (uint256 tokenId);
    function unregister(uint256 anyId) external;
    function renew(uint256 anyId, uint64 newExpiry) external;
    function setSubregistry(uint256 anyId, address registry) external;
    function setResolver(uint256 anyId, address resolver) external;

    function getSubregistry(string calldata label) external view returns (address);
    function getResolver(string calldata label) external view returns (address);
    function getStatus(uint256 anyId) external view returns (Status);
    function getState(uint256 anyId) external view returns (State memory);
    function getTokenId(uint256 anyId) external view returns (uint256);
    function getOwner(uint256 anyId) external view returns (address);

    // EnhancedAccessControl (ROOT_RESOURCE = 0)
    function grantRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool);
    function revokeRoles(uint256 anyId, uint256 roleBitmap, address account) external returns (bool);
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function revokeRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function hasRoles(uint256 anyId, uint256 roleBitmap, address account) external view returns (bool);
    function hasRootRoles(uint256 roleBitmap, address account) external view returns (bool);
    function roles(uint256 anyId, address account) external view returns (uint256);

    // UUPS
    function upgradeToAndCall(address newImplementation, bytes calldata data) external payable;
}

/// @notice registry/UserRegistry.sol initializer (deployed behind VerifiableFactory proxies).
interface IUserRegistryInit {
    function initialize(Grant[] calldata grants) external;
}

/// @notice resolver/PermissionedResolver.sol. Setters take DNS-encoded names, not nodes.
interface IPermissionedResolver {
    function initialize(Grant[] calldata grants, bytes[] calldata calls) external;
    function setAddress(bytes calldata name, uint256 coinType, bytes calldata addressBytes) external;
    function setText(bytes calldata name, string calldata key, string calldata value) external;
    function setData(bytes calldata name, string calldata key, bytes calldata value) external;
    function linkToNode(bytes calldata sourceName, bytes32 targetNode) external;
    /// @param setter abi.encodeCall(setText, ("", key, "")) etc. Scoped by KEY across every name here.
    function grantSetterRoles(bytes calldata setter, address account) external returns (bool);
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function revokeRootRoles(uint256 roleBitmap, address account) external returns (bool);
    function hasRootRoles(uint256 roleBitmap, address account) external view returns (bool);
    function roles(uint256 resource, address account) external view returns (uint256);
    function multicall(bytes[] calldata calls) external returns (bytes[] memory);
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory);
}

/// @notice ensdomains/verifiable-factory: CREATE2 proxies, salt = keccak256(abi.encode(msg.sender, salt)).
interface IVerifiableFactory {
    event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation);

    function deployProxy(address implementation, uint256 salt, bytes memory data) external returns (address proxy);
    function predictProxyAddress(address deployer, uint256 salt) external view returns (address);
}

/// @notice UniversalResolverV2. Walks root -> registries, remembering the last non-zero resolver;
///         if the name's own resolver is unset, the nearest ancestor's (extended) resolver answers.
interface IUniversalResolver {
    error ResolverNotFound(bytes name);
    error ResolverNotContract(bytes name, address resolver);
    error ResolverError(bytes errorData);

    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory result, address resolver);
    function findResolver(bytes memory name) external view returns (address resolver, bytes32 node, uint256 offset);
}

/// @notice Read profiles used through `resolve(name, data)`.
interface IAddrResolver {
    function addr(bytes32 node) external view returns (address payable);
}

interface ITextResolver {
    function text(bytes32 node, string calldata key) external view returns (string memory);
}

/// @notice ENSIP-24 data records (ENSIP-28 accounts, ENSIP-31 payment-preference).
interface IDataResolver {
    function data(bytes32 node, string calldata key) external view returns (bytes memory);
}

/// @notice ENSIP-11 multichain addresses.
interface IAddressResolver {
    function addr(bytes32 node, uint256 coinType) external view returns (bytes memory);
}

/// @notice registrar/ETHRegistrar.sol: commit (wait >= MIN_COMMITMENT_AGE), then register; pays in an ERC-20.
interface IETHRegistrar {
    function commit(bytes32 commitment) external;
    function makeCommitment(
        string calldata label,
        address owner,
        bytes32 secret,
        address subregistry,
        address resolver,
        uint64 duration,
        bytes32 referrer
    ) external pure returns (bytes32);
    function register(
        string calldata label,
        address owner,
        bytes32 secret,
        address subregistry,
        address resolver,
        uint64 duration,
        address paymentToken,
        bytes32 referrer
    ) external returns (uint256 tokenId);
    function getRegisterPrice(string calldata label, uint64 duration, address paymentToken)
        external
        view
        returns (uint256 base, uint256 premium);
}

/// @notice Sepolia MockUSDC: public mint.
interface IMockERC20 {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
}
