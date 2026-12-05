import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS as GC,
  TxAction,
  createBitmapFromActions,
  toContractValue,
} from "@bloxchain/sdk";
import { keccak256, toBytes, type Hex } from "viem";

/** Role names on the Treasury. roleHash = keccak256(bytes(name)), as RuntimeRBAC derives it. */
export const REFEREE = "REFEREE";
export const COUNCIL = "COUNCIL";
export const roleHash = (name: string): Hex => keccak256(toBytes(name));

export const NATIVE = GC.NATIVE_TRANSFER_SELECTOR;

export const bitmap = (...actions: TxAction[]) => toContractValue(createBitmapFromActions(actions));

/**
 * The full grant set. Deliberately NO SIGN_META_* or EXECUTE_META_* bits anywhere:
 * the signed approve path skips the release time, so granting it would bypass the 24h review.
 */
export const TREASURY_GRANTS: { role: string; selector: Hex; actions: TxAction[] }[] = [
  { role: REFEREE, selector: NATIVE, actions: [TxAction.EXECUTE_TIME_DELAY_REQUEST] },
  { role: REFEREE, selector: GC.EXECUTE_WITH_TIMELOCK_SELECTOR, actions: [TxAction.EXECUTE_TIME_DELAY_REQUEST] },
  { role: COUNCIL, selector: NATIVE, actions: [TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL] },
  { role: COUNCIL, selector: GC.APPROVE_TIMELOCK_EXECUTION_SELECTOR, actions: [TxAction.EXECUTE_TIME_DELAY_APPROVE] },
  { role: COUNCIL, selector: GC.CANCEL_TIMELOCK_EXECUTION_SELECTOR, actions: [TxAction.EXECUTE_TIME_DELAY_CANCEL] },
];

export const NATIVE_TRANSFER_OP: Hex = keccak256(toBytes("NATIVE_TRANSFER"));
