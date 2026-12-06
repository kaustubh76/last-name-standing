"use client";
import { createPublicClient, decodeFunctionResult, fallback, http, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { universalResolverAbi } from "@/gen/abi";
import { ENS, PUBLIC_RPC } from "./config";
import { addrAbi, addrCall, dnsEncode, RESOLVER_NOT_FOUND } from "./ens";
import type { NameCheck } from "./types";

/** Reads straight from the visitor's browser to a public RPC: "don't trust our server". */
export const browser = createPublicClient({
  chain: sepolia,
  transport: fallback([http(PUBLIC_RPC), http("https://sepolia.gateway.tenderly.co")]),
});

export async function checkFromBrowser(name: string): Promise<NameCheck & { block: number }> {
  const block = Number(await browser.getBlockNumber());
  try {
    const [data] = (await browser.readContract({
      address: ENS.UNIVERSAL_RESOLVER,
      abi: universalResolverAbi,
      functionName: "resolve",
      args: [dnsEncode(name), addrCall(name)],
    })) as readonly [Hex, Address];
    const a = decodeFunctionResult({ abi: addrAbi, functionName: "addr", data });
    if (/^0x0{40}$/i.test(a)) return { name, state: "unknown", error: "no address record (no such name)", block };
    return { name, state: "alive", addr: a, block };
  } catch (e) {
    const s = String((e as Error).message);
    const dead = s.includes("ResolverNotFound") || s.includes(RESOLVER_NOT_FOUND.slice(2));
    return { name, state: dead ? "dead" : "unknown", error: dead ? "ResolverNotFound" : s.split("\n")[0]!.slice(0, 140), block };
  }
}
