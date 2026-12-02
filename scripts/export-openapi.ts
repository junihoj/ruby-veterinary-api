import { join } from 'node:path';
import {
  DIST_DIR,
  LIVE_PATH,
  createLiveDocument,
  writeJson,
} from './openapi-lib';

/**
 * Exports the canonical OpenAPI JSON to dist/openapi.json.
 *
 * Run: pnpm openapi:export
 * The docs repo is updated separately with `pnpm openapi:sync`.
 */
async function main(): Promise<void> {
  const { app, document } = await createLiveDocument();
  try {
    writeJson(LIVE_PATH, document);
    console.log(`OpenAPI exported to ${join(DIST_DIR, 'openapi.json')}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
