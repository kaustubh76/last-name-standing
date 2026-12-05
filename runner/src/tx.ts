import { ALL_ERROR_ABI, explainError } from "@bloxchain/sdk";
import { encodeDeployData, type Abi, type Address, type Hex, type TransactionReceipt, type WalletClient } from "viem";
import { chain, etherscanTx, pub } from "./env.js";

/** Sepolia charges ~5x what local EVMs estimate, and only gas USED is paid: be generous. */
const MIN_GAS = 5_000_000n;
const withMargin = (est: bigint) => (est * 15n) / 10n > MIN_GAS ? (est * 15n) / 10n : MIN_GAS;

/** publicnode is load-balanced: wait until reads see the block our tx landed in. */
async function caughtUp(receipt: TransactionReceipt) {
  for (let i = 0; i < 20; i++) {
    if ((await pub.getBlockNumber()) >= receipt.blockNumber) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
}

export interface WriteReq {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  value?: bigint;
}

export async function send(wallet: WalletClient, req: WriteReq, label: string): Promise<Hex> {
  const account = wallet.account!;
  const est = await pub.estimateContractGas({ ...req, account } as never);
  const hash = await wallet.writeContract({ ...req, account, chain, gas: withMargin(est) } as never);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${etherscanTx(hash)}`);
  await caughtUp(receipt);
  console.log(`  ✓ ${label}  ${etherscanTx(hash)}`);
  return hash;
}

export async function deploy(
  wallet: WalletClient,
  art: { abi: Abi; bytecode: Hex },
  args: readonly unknown[],
  label: string,
): Promise<{ address: Address; hash: Hex }> {
  const account = wallet.account!;
  const data = encodeDeployData({ abi: art.abi, bytecode: art.bytecode, args } as never);
  const est = await pub.estimateGas({ account, data });
  const hash = await wallet.sendTransaction({ account, chain, data, gas: withMargin(est) });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`${label} deploy failed: ${etherscanTx(hash)}`);
  await caughtUp(receipt);
  console.log(`  ✓ ${label} ${receipt.contractAddress}  ${etherscanTx(hash)}`);
  return { address: receipt.contractAddress, hash };
}

export async function read<T>(address: Address, abi: Abi, functionName: string, args: readonly unknown[] = []): Promise<T> {
  return (await pub.readContract({ address, abi, functionName, args } as never)) as T;
}

export async function hasCode(address: Address): Promise<boolean> {
  const code = await pub.getCode({ address });
  return !!code && code !== "0x";
}

/** Waits until a freshly deployed contract is visible on the (load-balanced) RPC. */
export async function waitForCode(address: Address) {
  for (let i = 0; i < 20; i++) {
    if (await hasCode(address)) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`no code at ${address} after waiting`);
}

export interface Refused {
  hash: Hex;
  error: string;
  args: string;
}

const show = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));

/** Why a call reverts (eth_call, nothing sent). Returns undefined when it would SUCCEED. */
export async function whyRefused(from: Address, to: Address, data: Hex, abi: Abi = []): Promise<{ error: string; args: string } | undefined> {
  try {
    await pub.call({ account: from, to, data });
    return undefined;
  } catch (e) {
    const x = explainError(e, { abi: [...abi, ...ALL_ERROR_ABI] });
    return { error: x.errorName, args: show(x.args) };
  }
}

/**
 * Sends a call that MUST be refused, so the refusal is on-chain with a link: simulate first and
 * require exactly `expect`, then send with a fixed gas limit (an estimate would refuse to send),
 * then require a reverted receipt.
 */
export async function sendRejected(wallet: WalletClient, to: Address, data: Hex, expect: string, abi: Abi, label: string): Promise<Refused> {
  const account = wallet.account!;
  const why = await whyRefused(account.address, to, data, abi);
  if (!why) throw new Error(`${label}: would SUCCEED, not sending`);
  if (why.error !== expect) throw new Error(`${label}: refused with ${why.error} ${why.args}, expected ${expect}`);
  const gas = 3_000_000n;
  const hash = await wallet.sendTransaction({ account, chain, to, data, gas });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "reverted") throw new Error(`${label}: landed as ${receipt.status}, expected reverted: ${etherscanTx(hash)}`);
  // Out of gas also reverts, for the wrong reason: a real refusal stops well short of the limit.
  if (receipt.gasUsed * 100n >= gas * 95n) throw new Error(`${label}: used ${receipt.gasUsed} of ${gas} gas, looks like out-of-gas: ${etherscanTx(hash)}`);
  await caughtUp(receipt);
  console.log(`  ✗ ${label}: ${why.error} ${why.args}  ${etherscanTx(hash)}`);
  return { hash, ...why };
}
