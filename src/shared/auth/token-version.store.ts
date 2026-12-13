/**
 * Access-token version port (M13). Access tokens carry `ver`; the guard asks
 * this store whether the token is still current. The default implementation
 * keeps a short-lived in-process cache and falls back to the identity users
 * table; it caches only the version, never user data or permissions.
 */
export abstract class TokenVersionStore {
  abstract isCurrent(userId: string, version: number): Promise<boolean>;
  /** Drop/refresh the cached version immediately after a version bump. */
  abstract invalidate(userId: string, version?: number): void;
}
