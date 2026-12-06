import type { Address } from "viem";
import { evidence } from "@/gen/evidence";

/** Deployment constants. The fleet (agents, fans, seasons) is NOT here: it is discovered from
 *  Arena events and ENS at runtime. */
export const CHAIN_ID = 11155111;
export const ARENA = (process.env.NEXT_PUBLIC_ARENA ?? evidence.league.arena.address) as Address;
export const ELIMINATOR = evidence.league.arena.eliminator as Address;
export const PRIZE_POOL = evidence.prizePool.address as Address;
export const ARENA_DEPLOY_BLOCK = BigInt(process.env.ARENA_DEPLOY_BLOCK ?? "12274737");
export const PARENT = process.env.NEXT_PUBLIC_PARENT ?? evidence.league.parent;
export const PARENT_LABEL = PARENT.split(".")[0]!;
export const KEEPER_GRACE_SEC = Number(process.env.NEXT_PUBLIC_KEEPER_GRACE_SEC ?? "0");
export const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL ?? "";

/** ENSv2 on Sepolia (docs.ens.domains deployments; mirrors contracts/src/ens/EnsSepolia.sol). */
export const ENS = {
  ROOT_REGISTRY: "0xB458D6a3a77919449d03e7A6903C26827c1eC43f",
  ETH_REGISTRY: "0xD4eBcbBdF463C9c45784603Db0dDD499BC44A8B4",
  UNIVERSAL_RESOLVER: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
} as const satisfies Record<string, Address>;

export const FEEDS = {
  eth: { address: "0x694AA1769357215DE4FAC081bf1f309aDC325306" as Address, label: "ETH/USD" },
  btc: { address: "0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43" as Address, label: "BTC/USD" },
} as const;

export const PUBLIC_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const SERVER_RPCS = [process.env.SEPOLIA_RPC_URL, PUBLIC_RPC, "https://sepolia.gateway.tenderly.co"].filter(
  (u, i, a): u is string => !!u && a.indexOf(u) === i,
);

export const links = {
  tx: (h: string) => `https://sepolia.etherscan.io/tx/${h}`,
  addr: (a: string) => `https://sepolia.etherscan.io/address/${a}`,
  ensApp: (name: string) => `https://sepolia.app.ens.domains/${name}`,
  explorer: (name: string) => `https://sepolia.explorer.ens.domains/name/${name}`,
  urRead: () => `https://sepolia.etherscan.io/address/${ENS.UNIVERSAL_RESOLVER}#readContract`,
};

/** Agent accents (visual only; agents themselves come from chain). Unknown labels get a neutral tone. */
export const AGENT_TONE: Record<string, string> = {
  vol: "#38E1FF",
  mom: "#FF9F43",
  half: "#A1A1AA",
  llm: "#B794FF",
};
export const toneOf = (label: string) => AGENT_TONE[label] ?? "#E4E4E7";
