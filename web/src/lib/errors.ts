/** On-chain custom errors -> sentences a visitor can act on. */
export const ERROR_TEXT: Record<string, string> = {
  FanAlreadyJoined: "This address already holds a fan name this season (one per owner per season).",
  CredentialNotRegistered: "Too late: that agent's credential is gone, and its fans died with it.",
  BadFanLabel: "That label isn't allowed: 3-32 characters of a-z, 0-9 and -.",
  WrongPhase: "This season isn't open for fans (it hasn't been created, or it is over).",
  UnknownAgent: "No agent with that label in this season.",
  ZeroAddress: "Missing owner address.",
  NotSettled: "Not yet: the round hasn't been settled, so the loser isn't decided.",
  AlreadyEliminated: "Someone already pulled it: the loser has been removed.",
  NotCurrentRound: "That round is already over.",
  EACUnauthorizedAccountRoles: "Refused by ENSv2 access control: this account holds no such role.",
  ResolverNotFound: "Dead: the Universal Resolver finds no resolver for this name or any ancestor.",
};

export function errorName(e: unknown): string {
  // viem errors expose the decoded name deep in the cause chain
  let cur = e as { name?: string; data?: { errorName?: string }; cause?: unknown; shortMessage?: string; message?: string } | undefined;
  for (let i = 0; i < 8 && cur; i++) {
    if (cur.data?.errorName) return cur.data.errorName;
    cur = cur.cause as typeof cur;
  }
  const m = String((e as Error)?.message ?? e).match(/reverted with the following reason:\s*\n?\s*([A-Za-z]+)/);
  return m?.[1] ?? "";
}

export function explain(e: unknown): { name: string; text: string } {
  const name = errorName(e);
  if (name && ERROR_TEXT[name]) return { name, text: ERROR_TEXT[name] };
  const msg = String((e as { shortMessage?: string })?.shortMessage ?? (e as Error)?.message ?? e).split("\n")[0]!.slice(0, 200);
  return { name: name || "error", text: name ? `${name}: ${msg}` : msg };
}
