// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Accepts ERC1155 tokens. ENSv2 registries mint names with an acceptance check, so any
///         contract that owns a name (the Arena, test fixtures) must implement this.
abstract contract ERC1155Sink {
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external virtual returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata)
        external
        virtual
        returns (bytes4)
    {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 interfaceId) public view virtual returns (bool) {
        return interfaceId == 0x4e2312e0 /* IERC1155Receiver */ || interfaceId == 0x01ffc9a7 /* IERC165 */;
    }
}
