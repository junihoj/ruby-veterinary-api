/**
 * Additive role → permission map (ADR-0011). Roles accumulate; permissions
 * are the coarse grants staff routes check via @Requires. The `client` role
 * carries no staff permissions. This map is the single source for the
 * `permissions` claim in access tokens.
 */
export const ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  client: [],
  // Care path (M4): every staff role reads and maintains client/pet records,
  // triages intake, and reviews history uploads (client-records.yaml).
  // M11: shop/fulfilment staff read and write orders (api-specification
  // permissions matrix).
  receptionist: [
    'ops:read',
    'ops:alerts',
    'care:write',
    'orders:read',
    'orders:write',
  ],
  // M7 content path: clinicians and vet techs author and publish articles.
  veterinarian: [
    'rx:review',
    'care:write',
    'ai:admin',
    'content:write',
    'orders:read',
  ],
  vet_technician: [
    'care:write',
    'content:write',
    'orders:read',
    'orders:write',
  ],
  // Catalog maintenance (commerce.yaml admin products; shop-manager parity).
  // M13: content publish/delete and staff administration are separate grants.
  practice_manager: [
    'ops:read',
    'ops:alerts',
    'ops:inbox',
    'rx:review',
    'catalog:write',
    'catalog:publish',
    'catalog:restore',
    'content:write',
    'content:publish',
    'content:delete',
    'staff:admin',
    'care:write',
    'ai:admin',
    'audit:read',
    'orders:read',
    'orders:write',
  ],
} as const;

export function permissionsForRoles(roles: readonly string[]): string[] {
  const permissions = new Set<string>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role] ?? []) {
      permissions.add(permission);
    }
  }
  return [...permissions];
}
