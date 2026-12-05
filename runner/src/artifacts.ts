import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Abi, Hex } from "viem";
import { REPO_ROOT } from "./env.js";

export interface Artifact {
  abi: Abi;
  bytecode: Hex;
}

/** Loads a compiled contract from contracts/out (run `forge build` first): one source of truth for ABIs. */
export function artifact(file: string, contract = file): Artifact {
  const path = resolve(REPO_ROOT, `contracts/out/${file}.sol/${contract}.json`);
  const json = JSON.parse(readFileSync(path, "utf8")) as { abi: Abi; bytecode: { object: Hex } };
  return { abi: json.abi, bytecode: json.bytecode.object };
}

export const A = {
  Arena: () => artifact("Arena"),
  Eliminator: () => artifact("Eliminator"),
  Oracle: () => artifact("ChainlinkRoundOracle"),
  PrizePool: () => artifact("PrizePool"),
  Registry: () => artifact("IENSv2", "IPermissionedRegistry"),
  UserRegistryInit: () => artifact("IENSv2", "IUserRegistryInit"),
  Resolver: () => artifact("IENSv2", "IPermissionedResolver"),
  Factory: () => artifact("IENSv2", "IVerifiableFactory"),
  UR: () => artifact("IENSv2", "IUniversalResolver"),
  Registrar: () => artifact("IENSv2", "IETHRegistrar"),
  ERC20: () => artifact("IENSv2", "IMockERC20"),
};
