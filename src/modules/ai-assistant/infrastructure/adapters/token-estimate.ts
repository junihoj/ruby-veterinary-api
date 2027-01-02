/** Coarse token estimate used when a provider omits usage or for chunk sizes. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
