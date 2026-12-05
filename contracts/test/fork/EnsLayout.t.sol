// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {
    Grant,
    Status,
    IPermissionedRegistry,
    IUserRegistryInit,
    IPermissionedResolver,
    IVerifiableFactory,
    IUniversalResolver,
    IAddrResolver,
    ITextResolver
} from "../../src/ens/IENSv2.sol";
import {RegistryRoles as RR, ResolverRoles} from "../../src/ens/EnsRoles.sol";
import {EnsSepolia} from "../../src/ens/EnsSepolia.sol";
import {LibName} from "../../src/ens/LibName.sol";
import {ERC1155Sink} from "../../src/utils/ERC1155Sink.sol";

/// @title ENSv2 layout facts, proven against the LIVE Sepolia deployment (forked).
/// @notice Each test is one claim the league depends on. Layout mirrors production:
///   lnsfork<block>.eth (no resolver) -> registry L
///     s1  -> season registry S (no resolver)        hof -> the SAME registry S (no resolver)
///       alpha (own resolver rA, fan registry fanA)    bravo (own resolver rB, fan registry fanB)
///         fan.alpha (resolver rA)
/// Run: source ../.env && forge test --match-path 'test/fork/*' -vv
contract EnsLayoutForkTest is Test, ERC1155Sink {
    IPermissionedRegistry constant ROOT = IPermissionedRegistry(EnsSepolia.ROOT_REGISTRY);
    IPermissionedRegistry constant ETH = IPermissionedRegistry(EnsSepolia.ETH_REGISTRY);
    IVerifiableFactory constant FACTORY = IVerifiableFactory(EnsSepolia.VERIFIABLE_FACTORY);
    IUniversalResolver constant UR = IUniversalResolver(EnsSepolia.UNIVERSAL_RESOLVER);

    uint256 constant PARENT_OWNER_ROLES = RR.SET_SUBREGISTRY | RR.SET_SUBREGISTRY_ADMIN | RR.SET_RESOLVER
        | RR.SET_RESOLVER_ADMIN | RR.CAN_TRANSFER_ADMIN; // what ETHRegistrar grants a .eth owner

    string parentLabel;
    string parent; // lnsfork<block>.eth
    uint64 far;
    uint256 saltBase;

    IPermissionedRegistry L; // under the parent
    IPermissionedRegistry S; // season registry, shared by s1 and hof
    IPermissionedRegistry fanA;
    IPermissionedRegistry fanB;
    IPermissionedResolver rA;
    IPermissionedResolver rB;

    address eliminator = makeAddr("eliminator");
    address stranger = makeAddr("stranger");
    address vaultA = makeAddr("vault-alpha");
    address vaultB = makeAddr("vault-bravo");
    address fanEOA = makeAddr("fan");
    address agentKey = makeAddr("agent-key");

    uint256 ALPHA = LibName.labelhash("alpha");

    function setUp() public {
        if (!vm.envExists("SEPOLIA_RPC_URL")) {
            vm.skip(true, "SEPOLIA_RPC_URL not set: fork tests skipped (source ../.env to run them)");
            return;
        }
        uint256 forkBlock = vm.envOr("FORK_BLOCK", uint256(0));
        if (forkBlock == 0) {
            // Public RPCs are load-balanced: the newest block may be missing on some nodes
            // ("block not found"). Pin a few blocks behind the tip, which every node has.
            forkBlock = vm.parseUint(vm.toString(vm.rpc("sepolia", "eth_blockNumber", "[]"))) - 5;
        }
        vm.createSelectFork("sepolia", forkBlock);

        far = uint64(block.timestamp + 3650 days);
        saltBase = uint256(keccak256(abi.encode("lns-fork", block.number, address(this))));
        parentLabel = string.concat("lnsfork", vm.toString(block.number));
        parent = string.concat(parentLabel, ".eth");
        require(ETH.getStatus(LibName.labelhash(parentLabel)) == Status.AVAILABLE, "fork label taken");

        L = _registry("L", _grant(address(this), RR.ALL_ROLES));
        Grant[] memory sg = new Grant[](2);
        sg[0] = Grant(address(this), RR.ALL_ROLES); // stands in for the Arena + setup key
        sg[1] = Grant(eliminator, RR.UNREGISTER);
        S = _registry("S", sg);
        fanA = _registry("fanA", _grant(address(this), RR.ALL_ROLES));
        fanB = _registry("fanB", _grant(address(this), RR.ALL_ROLES));

        // The .eth parent: same roles the real ETHRegistrar grants; NO resolver.
        vm.prank(EnsSepolia.ETH_REGISTRAR);
        ETH.register(parentLabel, address(this), address(L), address(0), PARENT_OWNER_ROLES, uint64(block.timestamp + 365 days));

        // s1 and hof both point at S; neither has a resolver.
        L.register("s1", address(this), address(S), address(0), 0, far);
        L.register("hof", address(this), address(S), address(0), 0, far);

        // One resolver per agent; records written in initialize().
        bytes[] memory callsA = new bytes[](3);
        callsA[0] = _setAddr(n("alpha.s1"), vaultA);
        callsA[1] = _setAddr(n("fan.alpha.s1"), fanEOA);
        callsA[2] = abi.encodeCall(IPermissionedResolver.setText, (_dns(n("alpha.s1")), "lns.identity", "alpha-agent.eth"));
        rA = _resolver("rA", callsA);
        bytes[] memory callsB = new bytes[](1);
        callsB[0] = _setAddr(n("bravo.s1"), vaultB);
        rB = _resolver("rB", callsB);

        S.register("alpha", address(this), address(fanA), address(rA), 0, far);
        S.register("bravo", address(this), address(fanB), address(rB), 0, far);
        fanA.register("fan", fanEOA, address(0), address(rA), 0, far);
    }

    // ───────────────────────────── T1 ─────────────────────────────
    function test_Elimination_KillsAgentAndFans_UnderBothPaths() public {
        _assertAddr(n("alpha.s1"), vaultA);
        _assertAddr(n("fan.alpha.s1"), fanEOA);
        _assertAddr(n("bravo.s1"), vaultB);
        // hof shares S: the path is reachable, but records are stored per full name (spec 3b).
        _assertAddr(n("alpha.hof"), address(0));

        vm.prank(eliminator);
        S.unregister(ALPHA);

        assertTrue(S.getStatus(ALPHA) != Status.REGISTERED, "alpha still registered");
        _assertDead(n("alpha.s1"));
        _assertDead(n("fan.alpha.s1"));
        _assertDead(n("alpha.hof"));
        _assertDead(n("fan.alpha.hof"));
        _assertAddr(n("bravo.s1"), vaultB); // the rest of the fleet is untouched
    }

    // ───────────────────────────── T2 ─────────────────────────────
    /// Spec v4 (older deployment) found that `renew` revived a removed name. On the CURRENT
    /// deployment `unregister` clears owner, subregistry and resolver, and `renew` only brings
    /// the label back as an ownerless RESERVED entry: the agent and its fans stay dead.
    function test_Renew_DoesNotRevive_OnCurrentDeployment() public {
        vm.prank(eliminator);
        S.unregister(ALPHA);

        vm.prank(stranger);
        vm.expectRevert();
        S.renew(ALPHA, far);

        S.renew(ALPHA, far); // root RENEW holder
        assertEq(uint256(S.getStatus(ALPHA)), uint256(Status.RESERVED));
        assertEq(S.getOwner(ALPHA), address(0));
        assertEq(S.getSubregistry("alpha"), address(0));
        assertEq(S.getResolver("alpha"), address(0));
        _assertDead(n("alpha.s1"));
        _assertDead(n("fan.alpha.s1"));
    }

    /// The revival path that remains: re-registering the label with the old fan registry brings
    /// every fan back. That is why nobody keeps REGISTRAR or REGISTER_RESERVED after setup (T5).
    function test_ReRegister_WithOldFanRegistry_RevivesFans() public {
        vm.prank(eliminator);
        S.unregister(ALPHA);
        _assertDead(n("fan.alpha.s1"));

        S.register("alpha", address(this), address(fanA), address(rA), 0, far); // holder of REGISTRAR
        _assertAddr(n("alpha.s1"), vaultA);
        _assertAddr(n("fan.alpha.s1"), fanEOA);
    }

    function test_ReRegister_AfterRenew_NeedsRegisterReserved() public {
        vm.prank(eliminator);
        S.unregister(ALPHA);
        S.renew(ALPHA, far); // now RESERVED

        S.revokeRootRoles(RR.REGISTER_RESERVED, address(this)); // keep REGISTRAR only
        vm.expectRevert();
        S.register("alpha", address(this), address(fanA), address(rA), 0, far);

        S.grantRootRoles(RR.REGISTER_RESERVED, address(this));
        S.register("alpha", address(this), address(fanA), address(rA), 0, far);
        _assertAddr(n("fan.alpha.s1"), fanEOA); // revived: REGISTER_RESERVED is a revival right too
    }

    // ───────────────────────────── T3 ─────────────────────────────
    function test_AncestorResolver_ResurrectsDeadNames() public {
        vm.prank(eliminator);
        S.unregister(ALPHA);
        _assertDead(n("alpha.s1"));

        // Give the ancestor `s1` a resolver: the Universal Resolver falls back to it.
        L.setResolver(LibName.labelhash("s1"), address(rA));
        _assertAddr(n("alpha.s1"), vaultA);
        _assertAddr(n("fan.alpha.s1"), fanEOA); // => ancestors must have NO resolver
    }

    // ───────────────────────────── T4 ─────────────────────────────
    function test_SetterRole_ScopedByKeyNotName() public {
        rA.grantSetterRoles(abi.encodeCall(IPermissionedResolver.setText, ("", "lns.thesis", "")), agentKey);

        vm.startPrank(agentKey);
        rA.setText(_dns(n("alpha.s1")), "lns.thesis", "ETH up: 62%");
        // Same resolver, another agent's name: ALSO allowed. Setter roles are per key, not per name.
        rA.setText(_dns(n("bravo.s1")), "lns.thesis", "hijacked");
        vm.expectRevert();
        rA.setText(_dns(n("alpha.s1")), "agent-status", "x"); // other key: refused
        vm.expectRevert();
        rA.setAddress(_dns(n("alpha.s1")), EnsSepolia.COIN_TYPE_ETH, abi.encodePacked(agentKey)); // addr: refused
        vm.expectRevert();
        rB.setText(_dns(n("bravo.s1")), "lns.thesis", "hijacked"); // bravo's OWN resolver: refused
        vm.stopPrank();

        assertEq(_text(n("alpha.s1"), "lns.thesis"), "ETH up: 62%");
        assertEq(_resolverText(rA, n("bravo.s1"), "lns.thesis"), "hijacked"); // the leak, inside rA
        assertEq(_text(n("bravo.s1"), "lns.thesis"), ""); // bravo resolves via rB: untouched
    }

    // ───────────────────────────── T5 ─────────────────────────────
    function test_SeasonRegistry_OnlyEliminatorRemains() public {
        S.revokeRootRoles(RR.ALL_ROLES, address(this));
        assertEq(S.roles(0, address(this)), 0, "setup key kept a root role");
        assertTrue(S.hasRootRoles(RR.UNREGISTER, eliminator));

        vm.expectRevert();
        S.register("charlie", address(this), address(0), address(0), 0, far);
        vm.expectRevert();
        S.renew(ALPHA, far + 1 days);
        vm.expectRevert();
        S.grantRootRoles(RR.RENEW, address(this));
        vm.expectRevert();
        S.upgradeToAndCall(EnsSepolia.USER_REGISTRY_IMPL, "");

        vm.prank(stranger);
        vm.expectRevert();
        S.unregister(ALPHA);

        vm.prank(eliminator);
        S.unregister(ALPHA);
        _assertDead(n("alpha.s1"));

        vm.expectRevert(); // and nobody can bring it back
        S.renew(ALPHA, far);
        vm.expectRevert();
        S.register("alpha", address(this), address(fanA), address(rA), 0, far);
    }

    // ───────────────────────────── T6 ─────────────────────────────
    function test_ParentOwner_BurnsRepointRights() public {
        uint256 pid = LibName.labelhash(parentLabel);
        uint256 repoint = RR.SET_SUBREGISTRY | RR.SET_SUBREGISTRY_ADMIN | RR.SET_RESOLVER | RR.SET_RESOLVER_ADMIN;

        ETH.revokeRoles(pid, repoint, address(this));
        assertEq(ETH.roles(pid, address(this)) & repoint, 0, "owner kept a repoint role on the .eth name");
        vm.expectRevert();
        ETH.setSubregistry(pid, address(0xBEEF));
        vm.expectRevert();
        ETH.setResolver(pid, address(rA));

        // On L keep ONLY the registrar right (to add s2, hof later).
        L.revokeRootRoles(RR.ALL_ROLES & ~RR.REGISTRAR, address(this));
        assertEq(L.roles(0, address(this)), RR.REGISTRAR);
        uint256 s1 = LibName.labelhash("s1");
        vm.expectRevert();
        L.setSubregistry(s1, address(0xBEEF));
        vm.expectRevert();
        L.setResolver(s1, address(rA));
        vm.expectRevert();
        L.upgradeToAndCall(EnsSepolia.USER_REGISTRY_IMPL, "");

        L.register("s2", address(this), address(0), address(0), 0, far); // seasons can still be added
        _assertAddr(n("alpha.s1"), vaultA); // tree intact
    }

    // ───────────────────────────── T7 ─────────────────────────────
    function test_LinkToNode_Works() public {
        _assertAddr(n("alpha.hof"), address(0));
        rA.linkToNode(_dns(n("alpha.hof")), LibName.namehash(n("alpha.s1")));
        _assertAddr(n("alpha.hof"), vaultA);

        vm.prank(eliminator); // the linked path dies with the agent too (hof shares S)
        S.unregister(ALPHA);
        _assertDead(n("alpha.hof"));
    }

    // ───────────────────────────── T8 ─────────────────────────────
    function test_RoleChange_EmitsTokenRegenerated() public {
        uint256 before = S.getTokenId(ALPHA);
        vm.recordLogs();
        S.grantRoles(ALPHA, RR.SET_RESOLVER, stranger);
        Vm.Log[] memory logs = vm.getRecordedLogs();

        uint256 afterId = S.getTokenId(ALPHA);
        assertTrue(afterId != before, "token id unchanged");
        bool seen;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == address(S) && logs[i].topics[0] == IPermissionedRegistry.TokenRegenerated.selector) {
                assertEq(uint256(logs[i].topics[1]), before);
                assertEq(uint256(logs[i].topics[2]), afterId);
                seen = true;
            }
        }
        assertTrue(seen, "no TokenRegenerated");
    }

    // ───────────────────────────── T9 ─────────────────────────────
    function test_Live_NoAncestorResolverOnEth() public view {
        assertEq(ROOT.getSubregistry("eth"), EnsSepolia.ETH_REGISTRY);
        assertEq(ROOT.getResolver("eth"), address(0), "eth gained a resolver: dead names may now fall back to it");
        _assertDead("zz-lns-unregistered-probe-name.eth");
    }

    // ───────────────────────────── T10 ────────────────────────────
    function test_FanJoin_IntoDeadAgent_StaysDead() public {
        vm.prank(eliminator);
        S.unregister(ALPHA);

        address late = makeAddr("late-fan");
        fanA.register("late", late, address(0), address(rA), 0, far); // the fan registry still accepts it...
        rA.setAddress(_dns(n("late.alpha.s1")), EnsSepolia.COIN_TYPE_ETH, abi.encodePacked(late));
        _assertDead(n("late.alpha.s1")); // ...but it can never resolve: registrar on fan registries is safe
    }

    // ─────────────────────────── helpers ──────────────────────────
    function n(string memory sub) internal view returns (string memory) {
        return string.concat(sub, ".", parent);
    }

    function _dns(string memory name) internal pure returns (bytes memory) {
        return LibName.dnsEncode(name);
    }

    function _grant(address a, uint256 roles) internal pure returns (Grant[] memory g) {
        g = new Grant[](1);
        g[0] = Grant(a, roles);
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

    function _resolver(string memory tag, bytes[] memory calls) internal returns (IPermissionedResolver) {
        return IPermissionedResolver(
            FACTORY.deployProxy(
                EnsSepolia.PERMISSIONED_RESOLVER_IMPL,
                saltBase ^ uint256(keccak256(bytes(tag))),
                abi.encodeCall(IPermissionedResolver.initialize, (_grant(address(this), RR.ALL_ROLES), calls))
            )
        );
    }

    function _setAddr(string memory name, address a) internal pure returns (bytes memory) {
        return abi.encodeCall(IPermissionedResolver.setAddress, (_dns(name), EnsSepolia.COIN_TYPE_ETH, abi.encodePacked(a)));
    }

    /// @return ok false when the Universal Resolver reverts; err its 4-byte selector
    function _addr(string memory name) internal view returns (bool ok, address a, bytes4 err) {
        try UR.resolve(_dns(name), abi.encodeCall(IAddrResolver.addr, (LibName.namehash(name)))) returns (
            bytes memory result, address
        ) {
            ok = true;
            if (result.length >= 32) a = abi.decode(result, (address));
        } catch (bytes memory reason) {
            if (reason.length >= 4) err = bytes4(reason);
        }
    }

    function _assertAddr(string memory name, address expected) internal view {
        (bool ok, address a, bytes4 err) = _addr(name);
        assertTrue(ok, string.concat("did not resolve: ", name, " err ", vm.toString(abi.encodePacked(err))));
        assertEq(a, expected, name);
    }

    function _assertDead(string memory name) internal view {
        (bool ok,, bytes4 err) = _addr(name);
        assertFalse(ok, string.concat("still resolves: ", name));
        assertEq(err, IUniversalResolver.ResolverNotFound.selector, string.concat("wrong failure for ", name));
    }

    function _text(string memory name, string memory key) internal view returns (string memory) {
        (bytes memory result,) = UR.resolve(_dns(name), abi.encodeCall(ITextResolver.text, (LibName.namehash(name), key)));
        return result.length == 0 ? "" : abi.decode(result, (string));
    }

    function _resolverText(IPermissionedResolver r, string memory name, string memory key)
        internal
        view
        returns (string memory)
    {
        bytes memory raw = r.resolve(_dns(name), abi.encodeCall(ITextResolver.text, (LibName.namehash(name), key)));
        return raw.length == 0 ? "" : abi.decode(raw, (string));
    }
}
