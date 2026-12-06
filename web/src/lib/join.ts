/** The message a fan's owner signs, so nobody can spend someone else's one name per season. */
export function joinMessage(p: { name: string; owner: string; season: number; expires: number }): string {
  return [
    "Join Last Name Standing",
    `name: ${p.name}`,
    `owner: ${p.owner.toLowerCase()}`,
    `season: ${p.season}`,
    `expires: ${p.expires}`,
    "This costs nothing and sends no transaction from your wallet.",
  ].join("\n");
}
