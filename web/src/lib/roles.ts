/** ENSv2 role bits (mirrors contracts/src/ens/EnsRoles.sol). ADMIN of X = X << 128. */
const BASE: [string, bigint][] = [
  ["REGISTRAR", 1n << 0n],
  ["REGISTER_RESERVED", 1n << 4n],
  ["SET_PARENT", 1n << 8n],
  ["UNREGISTER", 1n << 12n],
  ["RENEW", 1n << 16n],
  ["SET_SUBREGISTRY", 1n << 20n],
  ["SET_RESOLVER", 1n << 24n],
  ["CAN_TRANSFER", 1n << 28n],
  ["SET_URI", 1n << 36n],
  ["UPGRADE", 1n << 124n],
];

export function roleNames(bitmap: bigint): string[] {
  const out: string[] = [];
  let rest = bitmap;
  for (const [n, b] of BASE) {
    if (bitmap & b) {
      out.push(n);
      rest &= ~b;
    }
    if (bitmap & (b << 128n)) {
      out.push(`${n}_ADMIN`);
      rest &= ~(b << 128n);
    }
  }
  if (rest) out.push(`bits 0x${rest.toString(16)}`);
  return out;
}

/** Roles that could bring a removed credential (and its fans) back. Nobody may hold these after setup. */
export const REVIVING = ["REGISTRAR", "REGISTER_RESERVED", "RENEW", "UPGRADE", "REGISTRAR_ADMIN", "RENEW_ADMIN", "UPGRADE_ADMIN"];

/** PermissionedResolver role bits (EnsRoles.sol ResolverRoles). */
const RESOLVER_BASE: [string, bigint][] = [
  ["SET_ADDRESS", 1n << 0n],
  ["SET_TEXT", 1n << 4n],
  ["SET_CONTENTHASH", 1n << 8n],
  ["SET_ABI", 1n << 12n],
  ["SET_INTERFACE", 1n << 16n],
  ["SET_NAME", 1n << 20n],
  ["SET_DATA", 1n << 24n],
  ["LINK", 1n << 28n],
  ["UPGRADE", 1n << 124n],
];

export function resolverRoleNames(bitmap: bigint): string[] {
  const out: string[] = [];
  for (const [n, b] of RESOLVER_BASE) {
    if (bitmap & b) out.push(n);
    if (bitmap & (b << 128n)) out.push(`${n}_ADMIN`);
  }
  return out.length ? out : [`bits 0x${bitmap.toString(16)}`];
}
