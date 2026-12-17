import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  evaluateAuditReport,
  type AuditAllowlist,
} from '../src/shared/security/audit-allowlist';

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function main(): void {
  const allowlist = readJson('security/audit-allowlist.json') as AuditAllowlist;
  const reportArg = process.argv.find((arg) => arg.startsWith('--report='));
  let report: unknown;
  if (reportArg) {
    report = readJson(reportArg.slice('--report='.length));
  } else {
    const result = spawnSync('pnpm', ['audit', '--json'], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      maxBuffer: 20 * 1024 * 1024,
    });
    const output = result.stdout?.trim() ?? '';
    try {
      report = JSON.parse(output) as unknown;
    } catch {
      console.error('Could not parse pnpm audit JSON output.');
      if (result.stderr) console.error(result.stderr.trim());
      process.exitCode = 1;
      return;
    }
  }
  const evaluation = evaluateAuditReport(report, allowlist);
  if (!evaluation.ok) {
    console.error('Dependency audit gate FAILED:');
    for (const issue of evaluation.issues) console.error(` - ${issue}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `Dependency audit gate PASSED (${evaluation.advisoryIds.length} allowlisted advisory id(s)).`,
  );
}

main();
