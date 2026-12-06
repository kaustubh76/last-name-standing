import "server-only";
import { createWalletClient, fallback, http, parseEther, parseGwei, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { SERVER_RPCS } from "./config";
import { server } from "./snapshot";

/** The web relayer pays gas for permissionless calls only (fan joins, eliminate). Its own key:
 *  never the runner's broadcaster (its nonce relays agent plays) or the CLI relayer. */
const pk = process.env.WEB_RELAYER_PK as Hex | undefined;
export const relayerAccount = pk ? privateKeyToAccount(pk) : null;
const wallet = relayerAccount
  ? createWalletClient({ account: relayerAccount, chain: sepolia, transport: fallback(SERVER_RPCS.map((u) => http(u, { timeout: 20_000 }))) })
  : null;

export class RelayError extends Error {
  constructor(message: string, public status = 400, public code = "refused") {
    super(message);
  }
}

const MIN_BALANCE = parseEther("0.002");
const MAX_GAS_PRICE = parseGwei("5");

/** Simulate first (a refused call costs nothing), then send. Retries only on nonce races. */
export async function relay(call: { address: Address; abi: Abi | readonly unknown[]; functionName: string; args: readonly unknown[] }): Promise<Hex> {
  if (!wallet || !relayerAccount) throw new RelayError("The web relayer isn't configured on this deployment.", 503, "no-relayer");
  const [balance, gasPrice] = await Promise.all([server.getBalance({ address: relayerAccount.address }), server.getGasPrice()]);
  if (balance < MIN_BALANCE) throw new RelayError("The relayer is low on Sepolia ETH. Use the cast command instead.", 503, "low-funds");
  if (gasPrice > MAX_GAS_PRICE) throw new RelayError("Sepolia gas is spiking right now; try again in a minute.", 503, "gas");
  const { request } = await server.simulateContract(Object.assign({ account: relayerAccount }, call) as never);
  for (let i = 0; ; i++) {
    try {
      return await wallet.writeContract(request as never);
    } catch (e) {
      if (i >= 2 || !/nonce|replacement/i.test(String((e as Error).message))) throw e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

/** Best-effort per-instance token bucket (the on-chain rules are the real limits). */
const buckets = new Map<string, { tokens: number; at: number }>();
export function rateLimit(key: string, perHour: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perHour, at: now };
  b.tokens = Math.min(perHour, b.tokens + ((now - b.at) / 3_600_000) * perHour);
  b.at = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(key, b);
  return true;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
