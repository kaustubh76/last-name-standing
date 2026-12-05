// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ForkBase} from "./ForkBase.sol";
import {
    Grant,
    Status,
    IPermissionedRegistry,
    IUserRegistryInit,
    IPermissionedResolver,
    IVerifiableFactory,
    IUniversalResolver,
    IAddrResolver,
    ITextResolver,
    IDataResolver,
    IAddressResolver
} from "../../src/ens/IENSv2.sol";
import {RegistryRoles as RR} from "../../src/ens/EnsRoles.sol";
import {EnsSepolia} from "../../src/ens/EnsSepolia.sol";
import {LibName} from "../../src/ens/LibName.sol";
import {ERC1155Sink} from "../../src/utils/ERC1155Sink.sol";
import {Arena} from "../../src/Arena.sol";
import {Eliminator} from "../../src/Eliminator.sol";
import {IRoundOracle} from "../../src/interfaces/IRoundOracle.sol";
import {MockOracle} from "../mocks/Mocks.sol";

/// @title Season setup + a full elimination on the REAL ENSv2 contracts (forked Sepolia).
/// @notice Grants and records exactly as runner/scripts/12-season.ts deploys them. Only the price
///         oracle is mocked. Proves the role assumptions the Arena relies on against real EAC code.
contract SeasonSetupForkTest is ForkBase, ERC1155Sink {
    IPermissionedRegistry constant ETH = IPermissionedRegistry(EnsSepolia.ETH_REGISTRY);
    IVerifiableFactory constant FACTORY = IVerifiableFactory(EnsSepolia.VERIFIABLE_FACTORY);
    IUniversalResolver constant UR = IUniversalResolver(EnsSepolia.UNIVERSAL_RESOLVER);
    uint256 constant SEPOLIA_COIN = 0x80000000 | 11155111; // ENSIP-11
    bytes constant PAY_NATIVE_SEPOLIA = hex"0001000003aa36a700"; // ERC-7930: eip155:11155111, native

    address constant ETH_FEED = address(0xE7);
    address constant BTC_FEED = address(0xB7);

    MockOracle oracle;
    Arena arena;
    Eliminator elim;
    IPermissionedRegistry L;
    IPermissionedRegistry S;
    string parentLabel;
    string parent;
    uint256 saltBase;

    string[4] labels = ["vol", "mom", "half", "llm"];
    address[4] vaults;
    address[4] keys;
    uint256[4] keyPks;
    IPermissionedResolver[4] res;
    IPermissionedRegistry[4] fans;

    function setUp() public {
        if (!_forkSepolia()) return;
        saltBase = uint256(keccak256(abi.encode("lns-season", block.number, address(this))));
        parentLabel = string.concat("lnsseason", vm.toString(block.number));
        parent = string.concat(parentLabel, ".eth");

        oracle = new MockOracle();
        arena = new Arena(parent, IRoundOracle(address(oracle)), ETH_FEED, BTC_FEED);
        elim = arena.eliminator();

        // L: deployer may only register (s0, s1, hof). No repoint, no upgrade.
        L = _registry("L", _g1(address(this), RR.REGISTRAR));
        vm.prank(EnsSepolia.ETH_REGISTRAR);
        ETH.register(
            parentLabel,
            address(this),
            address(L),
            address(0),
            RR.SET_SUBREGISTRY | RR.SET_SUBREGISTRY_ADMIN | RR.SET_RESOLVER | RR.SET_RESOLVER_ADMIN | RR.CAN_TRANSFER_ADMIN,
            uint64(block.timestamp + 365 days)
        );
        ETH.revokeRoles(
            LibName.labelhash(parentLabel),
            RR.SET_SUBREGISTRY | RR.SET_SUBREGISTRY_ADMIN | RR.SET_RESOLVER | RR.SET_RESOLVER_ADMIN,
            address(this)
        );

        // Season registry: Arena may register (until start), Eliminator may remove. Nobody else.
        Grant[] memory sg = new Grant[](2);
        sg[0] = Grant(address(arena), RR.REGISTRAR | RR.REGISTRAR_ADMIN);
        sg[1] = Grant(address(elim), RR.UNREGISTER);
        S = _registry("S0", sg);
        L.register("s0", address(this), address(S), address(0), 0, uint64(block.timestamp + 3650 days));
        arena.createSeason(0, S, "s0", 300, 1200, 15, 40);

        for (uint256 i; i < 4; ++i) {
            vaults[i] = makeAddr(string.concat("vault-", labels[i]));
            (keys[i], keyPks[i]) = makeAddrAndKey(string.concat("key-", labels[i]));
            fans[i] = _registry(string.concat("fans-", labels[i]), _g1(address(arena), RR.REGISTRAR));
            res[i] = _agentResolver(i);
            arena.registerAgent(0, labels[i], vaults[i], keys[i], res[i], fans[i], vaults[i]);
        }
    }

    // ═══════════════════════════════ tests ═══════════════════════════════

    function test_Setup_RolesAndRecords() public view {
        string memory vol = _n("vol");
        assertEq(_addr(vol), vaults[0], "credential addr = vault");
        assertEq(address(bytes20(_coinAddr(vol, SEPOLIA_COIN))), vaults[0], "ENSIP-11 Sepolia addr = vault");
        assertEq(_text(vol, "lns.identity"), "volbot.eth");
        assertEq(_data(vol, "payment-preference"), PAY_NATIVE_SEPOLIA, "ENSIP-31");

        // ENSIP-28: accounts[chainId] lists the key; the per-account record carries a valid consent signature
        assertEq(abi.decode(_data(vol, "accounts[11155111]"), (address)), keys[0]);
        (uint256 expiresAt, bytes memory sig) =
            abi.decode(_data(vol, _accountKey(keys[0])), (uint256, bytes));
        assertEq(_recover(_consentDigest(LibName.namehash(vol), keys[0], expiresAt), sig), keys[0], "ENSIP-28 consent");

        // Ancestors carry no resolver: dead names can never fall back to one.
        assertEq(ETH.getResolver(parentLabel), address(0));
        assertEq(L.getResolver("s0"), address(0));

        // Setup key gave up its root rights on every resolver; descriptive keys only remain.
        for (uint256 i; i < 4; ++i) {
            assertFalse(res[i].hasRootRoles(1, address(this)), "deployer kept a root resolver role");
        }
        assertEq(L.roles(0, address(this)), RR.REGISTRAR, "deployer holds registrar only on L");
    }

    function test_Permissions_OnRealResolvers() public {
        bytes memory vol = LibName.dnsEncode(_n("vol"));
        bytes memory mom = LibName.dnsEncode(_n("mom"));

        vm.startPrank(keys[0]); // vol's agent key
        res[0].setText(vol, "lns.thesis", "ETH vol is rising; 62% on the 0.15% move");
        res[0].setText(vol, "agent-status", "forecasting");
        vm.expectRevert();
        res[0].setText(vol, "lns.score", "0"); // only the Arena writes scores
        vm.expectRevert();
        res[0].setAddress(vol, 60, abi.encodePacked(keys[0])); // cannot redirect its own credential
        vm.expectRevert();
        res[1].setText(mom, "lns.thesis", "hijack"); // other agents' resolvers: refused
        vm.stopPrank();
        assertEq(_text(_n("vol"), "lns.thesis"), "ETH vol is rising; 62% on the 0.15% move");

        // The setup key: descriptive keys yes, anything that moves money or identity no.
        res[0].setText(vol, "agent-endpoint[web]", "https://example.invalid/agent/vol");
        vm.expectRevert();
        res[0].setAddress(vol, 60, abi.encodePacked(address(this)));
        vm.expectRevert();
        res[0].setData(vol, "payment-preference", hex"00");
    }

    function test_FullCycle_OnRealEns() public {
        // A fan joins mom (the agent that will lose); the Arena writes the fan's addr on mom's resolver.
        address ann = makeAddr("ann");
        arena.registerFan(0, "mom", "ann", ann);
        assertEq(_addr(_n("ann.mom")), ann, "fan name resolves");

        arena.startSeason(0); // Arena revokes REGISTRAR|REGISTRAR_ADMIN from itself on REAL EAC
        assertEq(S.roles(0, address(arena)), 0, "Arena kept a root role on the season registry");
        assertEq(S.roles(0, address(this)), 0);
        assertEq(S.roles(0, address(elim)), RR.UNREGISTER, "Eliminator: UNREGISTER only");

        // Round 0: everyone but mom reveals 50s; mom forfeits.
        uint8[4] memory p = [50, 50, 50, 50];
        for (uint256 i; i < 4; ++i) {
            if (i == 1) continue;
            vm.prank(vaults[i]);
            arena.commit(0, 0, keccak256(abi.encode(block.chainid, address(arena), uint256(0), uint256(0), vaults[i], p, bytes32(i))));
        }
        vm.warp(arena.roundInfo(0, 0).commitClose);
        for (uint256 i; i < 4; ++i) {
            if (i == 1) continue;
            vm.prank(vaults[i]);
            arena.reveal(0, 0, p, bytes32(i));
        }
        oracle.set(ETH_FEED, 11, 2000e8);
        oracle.set(BTC_FEED, 12, 60000e8);
        oracle.set(ETH_FEED, 13, 2010e8);
        oracle.set(BTC_FEED, 14, 60300e8);
        vm.warp(arena.roundInfo(0, 0).tRes);
        arena.settle(0, 0, 11, 12, 13, 14);
        assertEq(_text(_n("vol"), "lns.score"), "-2772588", "Arena wrote the score into ENS");

        elim.eliminate(0);
        _assertDead(_n("mom"));
        _assertDead(_n("ann.mom")); // the fan died with its agent
        assertEq(_addr(_n("vol")), vaults[0], "survivors untouched");
        assertEq(uint256(S.getStatus(LibName.labelhash("mom"))), uint256(Status.AVAILABLE));

        vm.expectRevert(); // nobody can re-add mom: the Arena gave up REGISTRAR
        vm.prank(address(arena));
        S.register("mom", address(arena), address(fans[1]), address(res[1]), 0, uint64(block.timestamp + 1 days));
    }

    // ═════════════════════════════ fixtures ══════════════════════════════

    function _agentResolver(uint256 i) internal returns (IPermissionedResolver r) {
        bytes memory name = LibName.dnsEncode(_n(labels[i]));
        bytes32 node = LibName.namehash(_n(labels[i]));
        uint256 expiresAt = block.timestamp + 365 days;
        (uint8 v, bytes32 rr, bytes32 ss) = vm.sign(keyPks[i], _consentDigest(node, keys[i], expiresAt));

        bytes[] memory calls = new bytes[](7);
        calls[0] = abi.encodeCall(IPermissionedResolver.setAddress, (name, 60, abi.encodePacked(vaults[i])));
        calls[1] = abi.encodeCall(IPermissionedResolver.setAddress, (name, SEPOLIA_COIN, abi.encodePacked(vaults[i])));
        calls[2] = abi.encodeCall(IPermissionedResolver.setText, (name, "agent-context", "LNS house agent"));
        calls[3] = abi.encodeCall(IPermissionedResolver.setText, (name, "lns.identity", string.concat(labels[i], "bot.eth")));
        calls[4] = abi.encodeCall(IPermissionedResolver.setData, (name, "accounts[11155111]", abi.encode(keys[i])));
        calls[5] = abi.encodeCall(
            IPermissionedResolver.setData, (name, _accountKey(keys[i]), abi.encode(expiresAt, abi.encodePacked(rr, ss, v)))
        );
        calls[6] = abi.encodeCall(IPermissionedResolver.setData, (name, "payment-preference", PAY_NATIVE_SEPOLIA));

        r = IPermissionedResolver(
            FACTORY.deployProxy(
                EnsSepolia.PERMISSIONED_RESOLVER_IMPL,
                saltBase ^ uint256(keccak256(bytes(string.concat("res-", labels[i])))),
                abi.encodeCall(IPermissionedResolver.initialize, (_g1(address(this), RR.ALL_ROLES), calls))
            )
        );

        // One multicall from the setup key: delegate exact rights, then drop root.
        bytes[] memory m = new bytes[](7);
        m[0] = _setter(abi.encodeCall(IPermissionedResolver.setAddress, ("", 60, "")), address(arena));
        m[1] = _setter(abi.encodeCall(IPermissionedResolver.setText, ("", "lns.score", "")), address(arena));
        m[2] = _setter(abi.encodeCall(IPermissionedResolver.setText, ("", "lns.thesis", "")), keys[i]);
        m[3] = _setter(abi.encodeCall(IPermissionedResolver.setText, ("", "agent-status", "")), keys[i]);
        m[4] = _setter(abi.encodeCall(IPermissionedResolver.setText, ("", "agent-endpoint[web]", "")), address(this));
        m[5] = _setter(abi.encodeCall(IPermissionedResolver.setText, ("", "agent-context", "")), address(this));
        m[6] = abi.encodeCall(IPermissionedResolver.revokeRootRoles, (RR.ALL_ROLES, address(this)));
        r.multicall(m);
    }

    function _setter(bytes memory setter, address who) internal pure returns (bytes memory) {
        return abi.encodeCall(IPermissionedResolver.grantSetterRoles, (setter, who));
    }

    function _registry(string memory tag, Grant[] memory grants) internal returns (IPermissionedRegistry) {
        return IPermissionedRegistry(
            FACTORY.deployProxy(
                EnsSepolia.USER_REGISTRY_IMPL,
                saltBase ^ uint256(keccak256(bytes(tag))),
                abi.encodeCall(IUserRegistryInit.initialize, (grants))
            )
        );
    }

    function _g1(address a, uint256 roles) internal pure returns (Grant[] memory g) {
        g = new Grant[](1);
        g[0] = Grant(a, roles);
    }

    // ═════════════════════════════ ENSIP-28 ══════════════════════════════

    function _accountKey(address account) internal pure returns (string memory) {
        return string.concat("accounts[11155111][", vm.toLowercase(vm.toString(account)), "]");
    }

    function _consentDigest(bytes32 node, address account, uint256 expiresAt) internal view returns (bytes32) {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId)"),
                keccak256("ENS Name Owned Accounts"),
                keccak256("1"),
                block.chainid
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)"),
                node,
                block.chainid,
                account,
                expiresAt
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domain, structHash));
    }

    function _recover(bytes32 digest, bytes memory sig) internal pure returns (address) {
        (bytes32 r, bytes32 s) = abi.decode(sig, (bytes32, bytes32));
        uint8 v = uint8(sig[64]);
        return ecrecover(digest, v, r, s);
    }

    // ═══════════════════════════ resolution ══════════════════════════════

    function _n(string memory sub) internal view returns (string memory) {
        return string.concat(sub, ".s0.", parent);
    }

    function _call(string memory name, bytes memory data) internal view returns (bool ok, bytes memory result) {
        try UR.resolve(LibName.dnsEncode(name), data) returns (bytes memory r, address) {
            return (true, r);
        } catch (bytes memory reason) {
            return (false, reason);
        }
    }

    function _addr(string memory name) internal view returns (address) {
        (bool ok, bytes memory r) = _call(name, abi.encodeCall(IAddrResolver.addr, (LibName.namehash(name))));
        assertTrue(ok, string.concat("did not resolve: ", name));
        return abi.decode(r, (address));
    }

    function _coinAddr(string memory name, uint256 coin) internal view returns (bytes memory) {
        (bool ok, bytes memory r) = _call(name, abi.encodeCall(IAddressResolver.addr, (LibName.namehash(name), coin)));
        assertTrue(ok);
        return abi.decode(r, (bytes));
    }

    function _text(string memory name, string memory key) internal view returns (string memory) {
        (bool ok, bytes memory r) = _call(name, abi.encodeCall(ITextResolver.text, (LibName.namehash(name), key)));
        assertTrue(ok);
        return abi.decode(r, (string));
    }

    function _data(string memory name, string memory key) internal view returns (bytes memory) {
        (bool ok, bytes memory r) = _call(name, abi.encodeCall(IDataResolver.data, (LibName.namehash(name), key)));
        assertTrue(ok, string.concat("data not readable: ", key));
        return abi.decode(r, (bytes));
    }

    function _assertDead(string memory name) internal view {
        (bool ok, bytes memory reason) = _call(name, abi.encodeCall(IAddrResolver.addr, (LibName.namehash(name))));
        assertFalse(ok, string.concat("still resolves: ", name));
        assertEq(bytes4(reason), IUniversalResolver.ResolverNotFound.selector);
    }
}
