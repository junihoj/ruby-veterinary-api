import { existsSync } from 'node:fs';
import type { OpenAPIObject } from '@nestjs/swagger';
import {
  checkBreakingChanges,
  checkResponseShapes,
  checkSecurityConsistency,
  type ContractBaseline,
} from '../src/openapi/contract-validation';
import { collectRouteMetadata } from '../src/openapi/openapi-document';
import {
  BASELINE_PATH,
  DOCS_CANONICAL_PATH,
  createLiveDocument,
  deepEqual,
  readJson,
} from './openapi-lib';

async function main(): Promise<void> {
  const { app, document } = await createLiveDocument();
  try {
    checkResponseShapes(document);
    checkSecurityConsistency(document, collectRouteMetadata(app));

    if (existsSync(BASELINE_PATH)) {
      const breaking = checkBreakingChanges(
        document,
        readJson<ContractBaseline>(BASELINE_PATH),
      );
      if (breaking.length > 0) {
        console.error('Breaking OpenAPI changes detected:');
        for (const failure of breaking) console.error(`  - ${failure}`);
        console.error(
          'If intentional, update the baseline with `pnpm openapi:baseline` and document the change.',
        );
        process.exitCode = 1;
      }
    } else {
      console.warn(
        `No OpenAPI baseline at ${BASELINE_PATH}; skipping breaking-change check.`,
      );
    }

    if (process.env.OPENAPI_SKIP_DOCS === 'true') {
      console.log('Skipping docs contract comparison (OPENAPI_SKIP_DOCS=true).');
    } else if (!existsSync(DOCS_CANONICAL_PATH)) {
      console.error(
        `Canonical docs contract missing: ${DOCS_CANONICAL_PATH}. Run \`pnpm openapi:sync\`.`,
      );
      process.exitCode = 1;
    } else {
      const docs = readJson<OpenAPIObject>(DOCS_CANONICAL_PATH);
      if (!deepEqual(document, docs)) {
        console.error(
          'Committed docs OpenAPI differs from the live contract. Run `pnpm openapi:sync` and commit the docs repo.',
        );
        process.exitCode = 1;
      }
    }

    if (process.exitCode !== 1) {
      console.log('OpenAPI contract check PASSED');
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
