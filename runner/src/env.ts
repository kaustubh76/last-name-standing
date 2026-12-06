import { config as loadDotenv } from "dotenv";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  basicFactorySendGasLimit,
  getOfficialBasicMint,
  resolveOfficialNetwork,
  type OfficialAddressesFile,
} from "@bloxchain/sdk";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, "../..");
export const ENV_PATH = resolve(REPO_ROOT, ".env");
loadDotenv({ path: ENV_PATH, quiet: true });

/** Every key the league uses. Only DEPLOYER is funded by hand; the rest get gas from 02-fund. */
export const ROLES = [
  "DEPLOYER",
  "RECOVERY",
  "BROADCASTER",
  "REFEREE",
  "COUNCIL1",
  "COUNCIL2",
  "AGENT_VOL",
  "AGENT_MOM",
  "AGENT_HALF",
  "AGENT_LLM",
  "RELAYER", // Step 7+: pays gas for permissionless fan joins (CLI and web); holds no rights anywhere
] as const;
export type Role = (typeof ROLES)[number];

// publicnode caps eth_call gas at 50M, so 03-mint skips its pre-send simulation (mint costs ~77M gas).
export const DEFAULT_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const RPC_URL = process.env.SEPOLIA_RPC_URL || DEFAULT_RPC;
export const chain = sepolia;
export const TIMELOCK_SEC = 86_400n; // BasicAccount minimum (1 day)
// Bloxchain records an inner failure without reverting the outer tx, so eth_estimateGas can
// return a limit where the inner call silently runs out of gas. Always send Blox writes with this.
export const BLOX_GAS = 30_000_000n;

// Free RPC gateways rate-limit bursts: retry with exponential backoff.
const transport = () => http(RPC_URL, { retryCount: 8, retryDelay: 1500 });
export const pub: PublicClient = createPublicClient({ chain, transport: transport() });

export function account(role: Role): PrivateKeyAccount {
  const pk = process.env[`${role}_PK`];
  if (!pk) throw new Error(`${role}_PK missing in ${ENV_PATH}. Run: npm run keys`);
  return privateKeyToAccount(pk as Hex);
}

export function privateKey(role: Role): Hex {
  const pk = process.env[`${role}_PK`];
  if (!pk) throw new Error(`${role}_PK missing in ${ENV_PATH}`);
  return pk as Hex;
}

export function wallet(role: Role): WalletClient {
  return createWalletClient({ account: account(role), chain, transport: transport() });
}

export function addr(role: Role): Address {
  return account(role).address;
}

/** Official Bloxchain catalog shipped with @bloxchain/contracts (never hard-coded here). */
const require = createRequire(import.meta.url);
const officialFile = JSON.parse(
  readFileSync(require.resolve("@bloxchain/contracts/official-deployed-addresses.json"), "utf8"),
) as OfficialAddressesFile;
export const officialSepolia = resolveOfficialNetwork(officialFile, chain.id);
export const officialMint = getOfficialBasicMint(officialSepolia);
export const mintGasLimit = basicFactorySendGasLimit(officialSepolia);

export const etherscanTx = (hash: Hex) => `https://sepolia.etherscan.io/tx/${hash}`;
export const etherscanAddr = (a: Address) => `https://sepolia.etherscan.io/address/${a}`;
