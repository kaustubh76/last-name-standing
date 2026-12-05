// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {PrizePool} from "../src/PrizePool.sol";
import {IChampionSource} from "../src/interfaces/IChampionSource.sol";

contract MockArena is IChampionSource {
    mapping(uint256 => address) public champ;

    function set(uint256 season, address who) external {
        champ[season] = who;
    }

    function championPayout(uint256 season) external view returns (address) {
        return champ[season];
    }
}

contract RejectingPayee {
    receive() external payable {
        revert("no");
    }
}

contract PrizePoolTest is Test {
    PrizePool pool;
    MockArena arena;
    address champion = makeAddr("champion");
    uint256 constant PRIZE = 0.05 ether;

    event Funded(address indexed from, uint256 amount);
    event Claimed(uint256 indexed season, address indexed to, uint256 amount);

    function setUp() public {
        pool = new PrizePool(PRIZE);
        arena = new MockArena();
    }

    function _fund(uint256 amount) internal {
        vm.deal(address(this), amount);
        (bool ok,) = address(pool).call{value: amount}("");
        assertTrue(ok);
    }

    function test_FundingEmits() public {
        vm.deal(address(this), 1 ether);
        vm.expectEmit(true, false, false, true);
        emit Funded(address(this), 0.06 ether);
        (bool ok,) = address(pool).call{value: 0.06 ether}("");
        assertTrue(ok);
        assertEq(address(pool).balance, 0.06 ether);
    }

    function test_BindOnce() public {
        pool.bindArena(address(arena));
        assertEq(pool.arena(), address(arena));
        vm.expectRevert(PrizePool.AlreadyBound.selector);
        pool.bindArena(address(0xBEEF));
    }

    function test_StrangerCannotBind() public {
        vm.prank(makeAddr("stranger"));
        vm.expectRevert(PrizePool.NotDeployer.selector);
        pool.bindArena(address(arena));
    }

    function test_CannotBindZero() public {
        vm.expectRevert(PrizePool.ZeroAddress.selector);
        pool.bindArena(address(0));
    }

    function test_ClaimBeforeBindReverts() public {
        _fund(PRIZE);
        vm.expectRevert(PrizePool.NotBound.selector);
        pool.claim(0);
    }

    function test_ClaimPaysChampionCappedAtPrize() public {
        _fund(0.08 ether);
        pool.bindArena(address(arena));
        arena.set(0, champion);

        vm.expectEmit(true, true, false, true);
        emit Claimed(0, champion, PRIZE);
        vm.prank(makeAddr("anyone"));
        pool.claim(0);

        assertEq(champion.balance, PRIZE);
        assertEq(address(pool).balance, 0.03 ether);
        assertTrue(pool.paid(0));
    }

    function test_ClaimPaysRemainderWhenUnderfunded() public {
        _fund(0.02 ether);
        pool.bindArena(address(arena));
        arena.set(1, champion);
        pool.claim(1);
        assertEq(champion.balance, 0.02 ether);
    }

    function test_DoubleClaimReverts() public {
        _fund(0.1 ether);
        pool.bindArena(address(arena));
        arena.set(0, champion);
        pool.claim(0);
        vm.expectRevert(abi.encodeWithSelector(PrizePool.AlreadyPaid.selector, 0));
        pool.claim(0);
    }

    function test_NoChampionReverts() public {
        _fund(PRIZE);
        pool.bindArena(address(arena));
        vm.expectRevert(abi.encodeWithSelector(PrizePool.NoChampion.selector, 0));
        pool.claim(0);
    }

    function test_RejectingPayeeReverts() public {
        _fund(PRIZE);
        pool.bindArena(address(arena));
        arena.set(0, address(new RejectingPayee()));
        vm.expectRevert(PrizePool.PayoutFailed.selector);
        pool.claim(0);
        assertFalse(pool.paid(0));
    }

    function test_SeasonsPaidIndependently() public {
        _fund(0.1 ether);
        pool.bindArena(address(arena));
        arena.set(0, champion);
        address champ1 = makeAddr("champ1");
        arena.set(1, champ1);
        pool.claim(0);
        pool.claim(1);
        assertEq(champion.balance, PRIZE);
        assertEq(champ1.balance, PRIZE);
    }
}
