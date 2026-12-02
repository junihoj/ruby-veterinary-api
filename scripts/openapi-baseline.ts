import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { collectContract } from '../src/openapi/contract-validation';
import {
  BASELINE_PATH,
  createLiveDocument,
  writeJson,
} from './openapi-lib';

/**
 * Refreshes openapi/baseline.json after an intentional contract change.
 * Run: pnpm openapi:baseline
 */
async function main(): Promise<void> {
  const { app, document } = await createLiveDocument();
  try {
    mkdirSync(dirname(BASELINE_PATH), { recursive: true });
    writeJson(BASELINE_PATH, collectContract(document));
    console.log(`OpenAPI baseline updated: ${BASELINE_PATH}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
