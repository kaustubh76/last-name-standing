import { bytesToHex, encodeAbiParameters, encodeFunctionData, keccak256, labelhash, namehash, stringToBytes, toHex, type Address, type Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { A } from "./artifacts.js";

/** ENSv2 on Sepolia (mirrors contracts/src/ens/EnsSepolia.sol; docs.ens.domains/learn/deployments). */
export const ENS = {
  ROOT_REGISTRY: "0xB458D6a3a77919449d03e7A6903C26827c1eC43f",
  ETH_REGISTRY: "0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4",
  ETH_REGISTRAR: "0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3",
  VERIFIABLE_FACTORY: "0xDa70306C98E97eCe36F997a21368e53298572991",
  USER_REGISTRY_IMPL: "0x0822d199699f0a9D378617817a1439663234a126",
  PERMISSIONED_RESOLVER_IMPL: "0x115eb53F0c60696633855F90b138178Fb40b2b2C",
  UNIVERSAL_RESOLVER: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
  MOCK_USDC: "0x240b0316Df57887DBBE58b586508b19e633a14aa",
} as const satisfies Record<string, Address>;

/** Role bits (mirrors contracts/src/ens/EnsRoles.sol). ADMIN of X = X << 128. */
export const RR = {
  REGISTRAR: 1n << 0n,
  REGISTER_RESERVED: 1n << 4n,
  UNREGISTER: 1n << 12n,
  RENEW: 1n << 16n,
  SET_SUBREGISTRY: 1n << 20n,
  SET_RESOLVER: 1n << 24n,
  UPGRADE: 1n << 124n,
  ADMIN: (x: bigint) => x << 128n,
  ALL_ROLES: 0x1111111111111111111111111111111111111111111111111111111111111111n,
} as const;

export const SEPOLIA_CHAIN_ID = 11155111n;
/** ENSIP-11 coin type for Sepolia. */
export const SEPOLIA_COIN = 0x80000000n | SEPOLIA_CHAIN_ID;
/** ENSIP-31 payment-preference: ERC-7930 interoperable address for native ETH on eip155:11155111. */
export const PAY_NATIVE_SEPOLIA: Hex = "0x0001000003aa36a700";
export const FAR_EXPIRY = BigInt(Math.floor(Date.now() / 1000) + 10 * 365 * 86400);

/** DNS wire format: "a.bc.eth" -> 0x01 61 02 6263 03 657468 00 */
export function dnsEncode(name: string): Hex {
  const parts = name.split(".").filter((l) => l.length > 0);
  const out: number[] = [];
  for (const label of parts) {
    const b = stringToBytes(label);
    if (b.length > 255) throw new Error(`label too long: ${label}`);
    out.push(b.length, ...b);
  }
  out.push(0);
  return bytesToHex(new Uint8Array(out));
}

export { labelhash, namehash };
export const labelId = (label: string) => BigInt(labelhash(label));

/** Deterministic VerifiableFactory salt for a tag (stable across re-runs => idempotent deploys). */
export const saltFor = (tag: string) => BigInt(keccak256(toHex(`lns:${tag}`)));

export const grants = (...g: [Address, bigint][]) => g.map(([account, roleBitmap]) => ({ account, roleBitmap }));

export function userRegistryInit(g: { account: Address; roleBitmap: bigint }[]): Hex {
  return encodeFunctionData({ abi: A.UserRegistryInit().abi, functionName: "initialize", args: [g] });
}

const R = () => A.Resolver().abi;
export const rcall = {
  setAddress: (name: string, coinType: bigint, addr: Address) =>
    encodeFunctionData({ abi: R(), functionName: "setAddress", args: [dnsEncode(name), coinType, addr] }),
  setText: (name: string, key: string, value: string) =>
    encodeFunctionData({ abi: R(), functionName: "setText", args: [dnsEncode(name), key, value] }),
  setData: (name: string, key: string, value: Hex) =>
    encodeFunctionData({ abi: R(), functionName: "setData", args: [dnsEncode(name), key, value] }),
  /** Setter calldata selects the record: scoped by key (or coin type), across every name in the resolver. */
  grantText: (key: string, to: Address) =>
    encodeFunctionData({
      abi: R(),
      functionName: "grantSetterRoles",
      args: [encodeFunctionData({ abi: R(), functionName: "setText", args: ["0x", key, ""] }), to],
    }),
  grantAddress: (coinType: bigint, to: Address) =>
    encodeFunctionData({
      abi: R(),
      functionName: "grantSetterRoles",
      args: [encodeFunctionData({ abi: R(), functionName: "setAddress", args: ["0x", coinType, "0x"] }), to],
    }),
  revokeRoot: (bits: bigint, from: Address) =>
    encodeFunctionData({ abi: R(), functionName: "revokeRootRoles", args: [bits, from] }),
};

export function resolverInit(g: { account: Address; roleBitmap: bigint }[], calls: Hex[]): Hex {
  return encodeFunctionData({ abi: R(), functionName: "initialize", args: [g, calls] });
}

// ───────────────────────────── ENSIP-28 ─────────────────────────────
export const accountsKey = `accounts[${SEPOLIA_CHAIN_ID}]`;
export const accountKey = (a: Address) => `accounts[${SEPOLIA_CHAIN_ID}][${a.toLowerCase()}]`;

/** The account's EIP-712 consent to be listed under `name` (ENSIP-28). Returns abi.encode(expiresAt, sig). */
export async function consentRecord(account: PrivateKeyAccount, name: string, expiresAt: bigint): Promise<Hex> {
  const sig = await account.signTypedData({
    domain: { name: "ENS Name Owned Accounts", version: "1", chainId: Number(SEPOLIA_CHAIN_ID) },
    types: {
      Consent: [
        { name: "node", type: "bytes32" },
        { name: "accountChainId", type: "uint256" },
        { name: "account", type: "address" },
        { name: "expiresAt", type: "uint256" },
      ],
    },
    primaryType: "Consent",
    message: { node: namehash(name), accountChainId: SEPOLIA_CHAIN_ID, account: account.address, expiresAt },
  });
  return encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [expiresAt, sig]);
}

export const encodeAddressWord = (a: Address) => encodeAbiParameters([{ type: "address" }], [a]);
