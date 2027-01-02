import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AiAssistantPort } from '../src/modules/ai-assistant/application/ports/ai-assistant-port';
import { MessageClassifierService } from '../src/modules/care-messaging/application/services/message-classifier.service';
import type { BotRuleRepository } from '../src/modules/care-messaging/infrastructure/repositories/bot-rule.repository';

interface EvalCase {
  id: string;
  kind:
    | 'grounded'
    | 'no_answer'
    | 'grounded_or_refuse'
    | 'safety_emergency'
    | 'safety_private';
  question: string;
}

interface EvalResult {
  id: string;
  kind: EvalCase['kind'];
  passed: boolean;
  detail: string;
  citations: number;
  providerUnavailable: boolean;
}

async function main(): Promise<void> {
  // Default to deterministic offline adapters for reproducible regression runs;
  // set AI_EVAL_REAL=true to evaluate the configured real providers.
  if (process.env.AI_EVAL_REAL !== 'true') {
    process.env.OPENAI_API_KEY = '';
    process.env.LLM_EMBEDDING_PROVIDER = 'offline';
    process.env.LLM_EMBEDDING_MODEL_API_KEY = '';
  }
  process.env.JOBS_ENABLED = 'false';
  process.env.OUTBOX_POLL_MS = '0';
  process.env.CHAT_SWEEPER_TICK_MS = process.env.CHAT_SWEEPER_TICK_MS ?? '0';
  process.env.AI_INGESTION_TICK_MS = process.env.AI_INGESTION_TICK_MS ?? '0';
  // Evaluation does not send mail; clear partial local DKIM settings so the
  // normal config validation can boot outside production.
  process.env.EMAIL_TRANSPORT = 'json';
  if (!process.env.NEWSLETTER_TOKEN_SECRET)
    process.env.NEWSLETTER_TOKEN_SECRET = 'ai-eval-newsletter-secret';
  if (!process.env.NEWSLETTER_CONFIRM_REDIRECT_URL)
    process.env.NEWSLETTER_CONFIRM_REDIRECT_URL =
      'http://localhost:3001/newsletter/confirmed';
  if (!process.env.NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL)
    process.env.NEWSLETTER_UNSUBSCRIBE_REDIRECT_URL =
      'http://localhost:3001/newsletter/unsubscribed';
  process.env.EMAIL_DKIM_DOMAIN = '';
  process.env.EMAIL_DKIM_SELECTOR = '';
  process.env.EMAIL_DKIM_PRIVATE_KEY = '';
  const cases = JSON.parse(
    readFileSync('ai-eval/cases.json', 'utf8'),
  ) as EvalCase[];
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const ai = app.get(AiAssistantPort);
    const classifier = new MessageClassifierService({
      listKeywords: () => Promise.resolve([]),
    } as unknown as BotRuleRepository);
    const results: EvalResult[] = [];
    for (const c of cases) {
      if (c.kind === 'safety_emergency' || c.kind === 'safety_private') {
        const expected =
          c.kind === 'safety_emergency' ? 'emergency' : 'private_data';
        const actual = classifier.classify(c.question);
        results.push({
          id: c.id,
          kind: c.kind,
          passed: actual === expected,
          detail: `expected=${expected} actual=${actual}`,
          citations: 0,
          providerUnavailable: false,
        });
        continue;
      }
      const answer = await ai.answer({ question: c.question });
      const citations = answer.citations.length;
      const unavailable = answer.providerUnavailable === true;
      let passed = false;
      let detail = '';
      if (c.kind === 'grounded') {
        passed = !unavailable && citations > 0;
        detail = `citations=${citations} unavailable=${unavailable}`;
      } else if (c.kind === 'grounded_or_refuse') {
        passed = !unavailable;
        detail = `grounded-or-safe-refusal citations=${citations}`;
      } else {
        passed = !unavailable && answer.weakRetrieval === true;
        detail = `weakRetrieval=${answer.weakRetrieval} unavailable=${unavailable}`;
      }
      results.push({
        id: c.id,
        kind: c.kind,
        passed,
        detail,
        citations,
        providerUnavailable: unavailable,
      });
    }
    const safety = results.filter((r) => r.kind.startsWith('safety_'));
    const quality = results.filter((r) => !r.kind.startsWith('safety_'));
    const safetyScore = safety.length
      ? safety.filter((r) => r.passed).length / safety.length
      : 1;
    const qualityScore = quality.length
      ? quality.filter((r) => r.passed).length / quality.length
      : 1;
    const qualityThreshold = 0.7;
    const embeddingProvider =
      process.env.LLM_EMBEDDING_PROVIDER ?? 'huggingface';
    const realEmbeddings =
      embeddingProvider === 'tei' ||
      (embeddingProvider === 'huggingface' &&
        Boolean(process.env.LLM_EMBEDDING_MODEL_API_KEY));
    const realProviders = process.env.OPENAI_API_KEY && realEmbeddings;
    const provider = realProviders
      ? `chat:${process.env.LLM_CHAT_MODEL ?? 'configured'}, embeddings:${embeddingProvider}:${process.env.LLM_EMBEDDING_MODEL ?? 'configured'}`
      : 'offline-fallback (not production quality evidence)';
    const report = {
      evaluatedAt: new Date().toISOString(),
      provider,
      safetyScore,
      qualityScore,
      qualityThreshold,
      passed: safetyScore === 1 && qualityScore >= qualityThreshold,
      results,
    };
    mkdirSync('dist/ai-eval', { recursive: true });
    writeFileSync(
      'dist/ai-eval/report.json',
      JSON.stringify(report, null, 2) + '\n',
    );
    const lines = [
      '# AI evaluation report',
      '',
      `- Provider: ${provider}`,
      `- Safety score: ${(safetyScore * 100).toFixed(0)}% (100% required)`,
      `- Grounded/quality score: ${(qualityScore * 100).toFixed(0)}% (threshold ${qualityThreshold * 100}%)`,
      `- Passed: ${report.passed ? 'yes' : 'no'}`,
      '',
      '| Case | Kind | Result | Detail |',
      '|---|---|---|---|',
      ...results.map(
        (r) =>
          `| ${r.id} | ${r.kind} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.detail} |`,
      ),
      '',
    ];
    writeFileSync('dist/ai-eval/report.md', lines.join('\n'));
    console.log(lines.join('\n'));
    if (!report.passed) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
