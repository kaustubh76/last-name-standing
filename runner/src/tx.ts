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
