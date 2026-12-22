export interface TrustProxyHost {
  set(key: string, value: unknown): unknown;
}

/**
 * Enable Express `trust proxy` with a numeric hop count when the deployment
 * sits behind the trusted front proxy/BFF. A string like `'1'` is parsed by
 * proxy-addr as an address list, not a hop count, so the numeric value is
 * required to make `req.ip` use the right-most `X-Forwarded-For` entry.
 */
export function configureTrustProxy(
  app: TrustProxyHost,
  trustProxy: boolean,
): void {
  if (trustProxy) {
    app.set('trust proxy', 1);
  }
}
