// Resolves names through the ENSv2 Universal Resolver, as any ENS-aware app would. Read-only.
//   npm run resolve -- vol.s0.lastname.eth demo.vol.s0.lastname.eth
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { A } from "../src/artifacts.js";
import { ENS, dnsEncode, namehash } from "../src/ens.js";
import { read } from "../src/tx.js";

const abi = parseAbi(["function addr(bytes32) view returns (address)", "function text(bytes32, string) view returns (string)"]);
for (const name of process.argv.slice(2)) {
  try {
    const [r] = await read<[Hex, Address]>(ENS.UNIVERSAL_RESOLVER, A.UR().abi, "resolve", [dnsEncode(name), encodeFunctionData({ abi, functionName: "addr", args: [namehash(name)] })]);
    console.log(`${name.padEnd(30)} -> ${decodeFunctionResult({ abi, functionName: "addr", data: r })}`);
  } catch (e) {
    const data = (e as { cause?: { raw?: Hex; data?: Hex } }).cause?.raw ?? (e as { cause?: { data?: Hex } }).cause?.data;
    let why = "reverts";
    try {
      if (data) why = `reverts ${decodeErrorResult({ abi: A.UR().abi, data }).errorName}`;
    } catch {}
    console.log(`${name.padEnd(30)} -> ${why} (does not resolve)`);
  }
}
