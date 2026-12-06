import type { Role } from "./env.js";

/** League configuration: the house fleet and season parameters. The web app and keeper never read
 *  this list: they discover the fleet from the Arena's events and ENS. */
export const PARENT_LABEL = process.env.LNS_PARENT_LABEL ?? "lastname";
export const PARENT = `${PARENT_LABEL}.eth`;

export interface HouseAgent {
  label: string;
  key: Role;
  vault: string; // account name in deployments
  identity: string; // the agent's OWN name, which outlives its league credential
  context: string; // ENSIP-26 agent-context
}

export const HOUSE_AGENTS: HouseAgent[] = [
  {
    label: "vol",
    key: "AGENT_VOL",
    vault: "vault-vol",
    identity: "volbot",
    context: "Calibrated volatility model: realised volatility of the Sepolia Chainlink feeds -> P(|move| > X). The league's skill agent.",
  },
  {
    label: "mom",
    key: "AGENT_MOM",
    vault: "vault-mom",
    identity: "mombot",
    context: "Momentum: leans into the direction of the last hour's move.",
  },
  {
    label: "half",
    key: "AGENT_HALF",
    vault: "vault-half",
    identity: "halfbot",
    context: "Control: always 50% on everything. If it survives, the league is measuring luck.",
  },
  {
    label: "llm",
    key: "AGENT_LLM",
    vault: "vault-llm",
    identity: "llmbot",
    context: "Contrarian: leans against the last hour's move. Label kept from the original plan; no language model is used.",
  },
];

export const SEASON_DEFAULTS = {
  commitWindow: 300, // 5 min
  horizon: 1200, // 20 min (Sepolia Chainlink currently updates ~every 45 min)
  x1Bps: 15, // Q3a: |ETH move| > 0.15%
  x2Bps: 40, // Q3b: |ETH move| > 0.40%
};

export const NAME_DURATION = { parent: 365n * 86400n, identity: 28n * 86400n };
