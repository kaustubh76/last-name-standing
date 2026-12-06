import { bytesToHex, encodeFunctionData, labelhash, namehash, parseAbi, stringToBytes, type Hex } from "viem";

export { labelhash, namehash };

/** DNS wire format, as the Universal Resolver and the Arena expect: "a.bc.eth" -> 0x01 61 02 6263 03 657468 00 */
export function dnsEncode(name: string): Hex {
  const out: number[] = [];
  for (const label of name.split(".").filter((l) => l.length > 0)) {
    const b = stringToBytes(label);
    if (b.length > 255) throw new Error(`label too long: ${label}`);
    out.push(b.length, ...b);
  }
  out.push(0);
  return bytesToHex(new Uint8Array(out));
}

export const addrAbi = parseAbi(["function addr(bytes32 node) view returns (address)"]);
export const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);
export const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);
export const coinAddrAbi = parseAbi(["function addr(bytes32 node, uint256 coinType) view returns (bytes)"]);

export const addrCall = (name: string) => encodeFunctionData({ abi: addrAbi, functionName: "addr", args: [namehash(name)] });
export const textCall = (name: string, key: string) =>
  encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), key] });
export const dataCall = (name: string, key: string) =>
  encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(name), key] });
export const coinAddrCall = (name: string, coinType: bigint) =>
  encodeFunctionData({ abi: coinAddrAbi, functionName: "addr", args: [namehash(name), coinType] });

/** The ONLY failure that means a name is dead: the UR found no resolver on the name or any ancestor. */
export const RESOLVER_NOT_FOUND = "0x77209fe8";

/**
 * Fan labels the UI accepts. Stricter than Arena.isValidFanLabel (3-32 of a-z0-9-, no hyphen at the
 * ends): also rejects "--" at positions 3-4 (ENSIP-15), which the ENS app would refuse to display.
 */
export function fanLabelProblem(label: string): string | null {
  if (label.length < 3) return "at least 3 characters";
  if (label.length > 32) return "at most 32 characters";
  if (!/^[a-z0-9-]+$/.test(label)) return "only a-z, 0-9 and -";
  if (label.startsWith("-") || label.endsWith("-")) return "no hyphen at either end";
  if (label.slice(2, 4) === "--") return 'no "--" in positions 3-4 (ENS normalisation)';
  return null;
}

/** ENSIP-31 payment-preference is an ERC-7930 interoperable address. */
export function decodeErc7930(hex: string): { chainType: string; chainRef: string; address: string | null; label: string } | null {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (h.length < 12) return null;
  const version = h.slice(0, 4);
  const chainType = h.slice(4, 8);
  const refLen = parseInt(h.slice(8, 10), 16);
  const ref = h.slice(10, 10 + refLen * 2);
  const addrLen = parseInt(h.slice(10 + refLen * 2, 12 + refLen * 2), 16);
  const address = addrLen ? `0x${h.slice(12 + refLen * 2, 12 + refLen * 2 + addrLen * 2)}` : null;
  if (version !== "0001") return null;
  const chainId = ref ? BigInt(`0x${ref}`).toString() : "";
  const ns = chainType === "0000" ? "eip155" : `type:${chainType}`;
  return { chainType: ns, chainRef: chainId, address, label: `${address ? address : "native asset"} · ${ns}:${chainId}` };
}

/** Splits "ana.vol.s1.lastname.eth" into display segments, parent kept whole. */
export function segments(name: string, parent: string): string[] {
  if (!name.endsWith(parent)) return [name];
  const head = name.slice(0, -parent.length).replace(/\.$/, "");
  return [...(head ? head.split(".") : []), parent];
}
