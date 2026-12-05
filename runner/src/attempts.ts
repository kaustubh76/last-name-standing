// The six things a (compromised) agent key might try, each of which the vault policy must refuse.
// `vaults` simulates them (no tx); `14-vault-evidence` sends them so each refusal has a link.
import { RoleConfigActionType, TxAction, encodeAddFunctionToRole, type MetaTransaction } from "@bloxchain/sdk";
import { encodeFunctionData, keccak256, parseEther, toBytes, zeroAddress, type Abi, type Address, type Hex } from "viem";
import { A } from "./artifacts.js";
import type { Deployments } from "./deployments.js";
import { addr, pub, type Role } from "./env.js";
import { NATIVE, NATIVE_TRANSFER_OP, bitmap, roleHash } from "./treasury.js";
import { AGENT_ROLE, VAULT_ABI, relayCalldata, roleBatchCalldata, signRoleBatch, signVaultCall } from "./vault.js";

export interface Attempt {
  label: string;
  what: string;
  sender: Role; // who sends the transaction
  signer?: Role; // who signed the meta-transaction, when the broadcaster relays it
  to: Address;
  expect: string; // the custom error the account must revert with
  abi: Abi; // to decode it
  data: () => Promise<Hex>; // built late: meta-txs carry the signer's current nonce
}

export function attempts(d: Deployments): Attempt[] {
  const vol = d.accounts["vault-vol"]!.address;
  const treasury = d.accounts.treasury!.address;
  const arena = d.league!.arena!.address;
  const prizePool = d.prizePool!.address;
  const agent = addr("AGENT_VOL");
  const someCommitment = keccak256(toBytes("lns:evidence"));
  const withdraw = (to: Address) =>
    encodeFunctionData({
      abi: VAULT_ABI,
      functionName: "executeWithTimeLock",
      args: [to, parseEther("0.001"), NATIVE, "0x", 0n, NATIVE_TRANSFER_OP],
    } as never);
  const relayed = async (m: Promise<MetaTransaction>) => relayCalldata(await m);

  return [
    {
      label: "withdraw",
      what: "vol's key asks its own vault to send it ETH",
      sender: "AGENT_VOL",
      to: vol,
      expect: "NoPermission",
      abi: VAULT_ABI,
      data: async () => withdraw(agent),
    },
    {
      label: "treasury",
      what: "vol's key asks the league Treasury to send it ETH",
      sender: "AGENT_VOL",
      to: treasury,
      expect: "NoPermission",
      abi: VAULT_ABI,
      data: async () => withdraw(agent),
    },
    {
      label: "off-allowlist",
      what: "vol's key signs a commit aimed at another contract (the PrizePool), not the Arena",
      sender: "BROADCASTER",
      signer: "AGENT_VOL",
      to: vol,
      expect: "TargetNotWhitelisted",
      abi: VAULT_ABI,
      data: () => relayed(signVaultCall("AGENT_VOL", vol, { target: prizePool, abi: A.Arena().abi, functionName: "commit", args: [0n, 0n, someCommitment] })),
    },
    {
      label: "other-function",
      what: "vol's key signs a different Arena function (registerFan) through its vault",
      sender: "BROADCASTER",
      signer: "AGENT_VOL",
      to: vol,
      expect: "ResourceNotFound",
      abi: VAULT_ABI,
      data: () => relayed(signVaultCall("AGENT_VOL", vol, { target: arena, abi: A.Arena().abi, functionName: "registerFan", args: [0n, "vol", "sneaky", agent] })),
    },
    {
      label: "cross-agent",
      what: "mom's key signs a commit for vol's vault",
      sender: "BROADCASTER",
      signer: "AGENT_MOM",
      to: vol,
      expect: "SignerNotAuthorized",
      abi: VAULT_ABI,
      data: () => relayed(signVaultCall("AGENT_MOM", vol, { target: arena, abi: A.Arena().abi, functionName: "commit", args: [0n, 0n, someCommitment] })),
    },
    {
      label: "escalate",
      what: "vol's key signs a role change granting itself native-transfer rights",
      sender: "BROADCASTER",
      signer: "AGENT_VOL",
      to: vol,
      expect: "SignerNotAuthorized",
      abi: VAULT_ABI,
      data: async () =>
        roleBatchCalldata(
          await signRoleBatch("AGENT_VOL", vol, [
            {
              actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
              data: encodeAddFunctionToRole(pub, zeroAddress, roleHash(AGENT_ROLE), {
                functionSelector: NATIVE,
                grantedActionsBitmap: bitmap(TxAction.EXECUTE_TIME_DELAY_REQUEST),
                handlerForSelectors: [NATIVE],
              }),
            },
          ]),
        ),
    },
  ];
}
