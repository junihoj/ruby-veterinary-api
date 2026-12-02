import { collectContract } from '../src/openapi/contract-validation';
import {
  BASELINE_PATH,
  DOCS_CANONICAL_PATH,
  LIVE_PATH,
  createLiveDocument,
  writeDomainYaml,
  writeJson,
} from './openapi-lib';

/**
 * Regenerates the canonical JSON and per-domain YAML contract views in the
 * docs repo. The JSON is canonical; YAML files are generated views.
 *
 * Run: pnpm openapi:sync
 * Pass `--baseline` to also refresh the breaking-change baseline.
 */
async function main(): Promise<void> {
  const { app, document } = await createLiveDocument();
  try {
    writeJson(LIVE_PATH, document);
    writeJson(DOCS_CANONICAL_PATH, document);
    const yamlFiles = writeDomainYaml(document);
    if (process.argv.includes('--baseline')) {
      writeJson(BASELINE_PATH, collectContract(document));
    }
    console.log(`Canonical contract: ${DOCS_CANONICAL_PATH}`);
    console.log(`Domain YAML views (${yamlFiles.length}):`);
    for (const file of yamlFiles) console.log(`  ${file}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
