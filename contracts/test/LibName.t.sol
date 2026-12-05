// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {LibName} from "../src/ens/LibName.sol";

contract LibNameHarness {
    function dns(string memory n) external pure returns (bytes memory) {
        return LibName.dnsEncode(n);
    }
}

contract LibNameTest is Test {
    function test_NamehashKnownVectors() public pure {
        assertEq(LibName.namehash(""), bytes32(0));
        // EIP-137 reference values
        assertEq(LibName.namehash("eth"), 0x93cdeb708b7545dc668eb9280176169d1c33cfd8ed6f04690a0bcc88a93fc4ae);
        assertEq(LibName.namehash("foo.eth"), 0xde9b09fd7c5f901e23a3f19fecc54828e9c848539801e86591bd9801b019f84f);
    }

    function test_DnsEncode() public pure {
        assertEq(LibName.dnsEncode(""), hex"00");
        assertEq(LibName.dnsEncode("eth"), hex"03657468" hex"00");
        assertEq(LibName.dnsEncode("a.bc.eth"), hex"0161" hex"026263" hex"03657468" hex"00");
    }

    function test_DnsEncodeRejectsEmptyLabel() public {
        LibNameHarness h = new LibNameHarness();
        vm.expectRevert();
        h.dns("a..eth");
    }

    function test_Labelhash() public pure {
        assertEq(LibName.labelhash("eth"), uint256(keccak256("eth")));
    }
}
