// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Status} from "../../src/ens/IENSv2.sol";
import {RegistryRoles} from "../../src/ens/EnsRoles.sol";
import {IRoundOracle} from "../../src/interfaces/IRoundOracle.sol";

interface IERC1155ReceiverLike {
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4);
}

/// @notice Just enough of an ENSv2 PermissionedRegistry for Arena unit tests: status per label,
///         root roles, the ERC1155 acceptance check on register, and a test-only status override.
///         Real behaviour is proven against Sepolia in test/fork.
contract MockRegistry {
    mapping(uint256 => Status) internal _status;
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => address) public subregistryOf;
    mapping(uint256 => address) public resolverOf;
    mapping(address => uint256) public rootRoles;
    uint256 public registerCount;

    function grant(address account, uint256 bits) external {
        rootRoles[account] |= bits;
    }

    /// @dev Simulates ENS removing a credential behind the Arena's back.
    function forceStatus(uint256 id, Status s) external {
        _status[id] = s;
    }

    function register(string memory label, address owner, address registry, address resolver, uint256, uint64)
        external
        returns (uint256 id)
    {
        require(rootRoles[msg.sender] & RegistryRoles.REGISTRAR != 0, "MockRegistry: not registrar");
        id = uint256(keccak256(bytes(label)));
        require(_status[id] != Status.REGISTERED, "MockRegistry: taken");
        if (owner.code.length > 0) {
            require(
                IERC1155ReceiverLike(owner).onERC1155Received(msg.sender, address(0), id, 1, "") == 0xf23a6e61,
                "MockRegistry: receiver rejected"
            );
        }
        _status[id] = Status.REGISTERED;
        ownerOf[id] = owner;
        subregistryOf[id] = registry;
        resolverOf[id] = resolver;
        ++registerCount;
    }

    function unregister(uint256 id) external {
        require(rootRoles[msg.sender] & RegistryRoles.UNREGISTER != 0, "MockRegistry: not unregisterer");
        _status[id] = Status.AVAILABLE;
    }

    function getStatus(uint256 id) external view returns (Status) {
        return _status[id];
    }

    function revokeRootRoles(uint256 bits, address account) external returns (bool) {
        require(msg.sender == account, "MockRegistry: self-revoke only");
        rootRoles[account] &= ~bits;
        return true;
    }

    function hasRootRoles(uint256 bits, address account) external view returns (bool) {
        return rootRoles[account] & bits == bits;
    }
}

/// @notice Records PermissionedResolver writes, keyed by keccak256(dnsName).
contract MockResolver {
    mapping(bytes32 => address) public addrOf;
    mapping(bytes32 => mapping(string => string)) internal _text;
    bool public failText;

    function setFailText(bool f) external {
        failText = f;
    }

    function setAddress(bytes calldata name, uint256, bytes calldata a) external {
        addrOf[keccak256(name)] = address(bytes20(a));
    }

    function setText(bytes calldata name, string calldata key, string calldata value) external {
        require(!failText, "MockResolver: text write failed");
        _text[keccak256(name)][key] = value;
    }

    function textOf(bytes calldata name, string calldata key) external view returns (string memory) {
        return _text[keccak256(name)][key];
    }
}

/// @notice Returns preset prices per (feed, roundId); reverts for unknown rounds.
contract MockOracle is IRoundOracle {
    mapping(address => mapping(uint80 => int256)) public price;

    function set(address feed, uint80 rid, int256 p) external {
        price[feed][rid] = p;
    }

    function priceAt(address feed, uint256, uint80 rid) external view returns (int256 p) {
        p = price[feed][rid];
        require(p != 0, "MockOracle: unknown round");
    }
}
