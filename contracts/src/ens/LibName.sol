// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Dotted-name helpers: DNS wire encoding (what ENSv2 resolvers and the Universal
///         Resolver take), ENS namehash, and labelhash. Names must already be normalized.
library LibName {
    error EmptyLabel(string name);

    /// @return out e.g. "a.bc.eth" -> 0x01 'a' 0x02 'bc' 0x03 'eth' 0x00
    function dnsEncode(string memory name) internal pure returns (bytes memory out) {
        bytes memory s = bytes(name);
        if (s.length == 0) return hex"00";
        out = new bytes(s.length + 2);
        uint256 start;
        uint256 o;
        for (uint256 i; i <= s.length; ++i) {
            if (i == s.length || s[i] == ".") {
                uint256 len = i - start;
                if (len == 0 || len > 255) revert EmptyLabel(name);
                out[o++] = bytes1(uint8(len));
                for (uint256 j = start; j < i; ++j) out[o++] = s[j];
                start = i + 1;
            }
        }
        out[o] = 0x00;
    }

    function namehash(string memory name) internal pure returns (bytes32 node) {
        bytes memory s = bytes(name);
        if (s.length == 0) return bytes32(0);
        uint256 end = s.length;
        for (uint256 i = s.length; i > 0; --i) {
            if (s[i - 1] == ".") {
                node = keccak256(abi.encodePacked(node, _hashRange(s, i, end)));
                end = i - 1;
            }
        }
        node = keccak256(abi.encodePacked(node, _hashRange(s, 0, end)));
    }

    /// @notice The registry id for a label (any `anyId` parameter accepts it).
    function labelhash(string memory label) internal pure returns (uint256) {
        return uint256(keccak256(bytes(label)));
    }

    function _hashRange(bytes memory s, uint256 from, uint256 to) private pure returns (bytes32 h) {
        if (to <= from) revert EmptyLabel(string(s));
        assembly ("memory-safe") {
            h := keccak256(add(add(s, 0x20), from), sub(to, from))
        }
    }
}
