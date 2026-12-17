export interface AuditAllowlistEntry {
  id: string;
  reason: string;
  owner: string;
  expiresAt: string;
}

export interface AuditAllowlist {
  advisories: AuditAllowlistEntry[];
}

export interface AuditEvaluation {
  ok: boolean;
  issues: string[];
  advisoryIds: string[];
}

interface AuditReport {
  advisories?: Record<string, unknown>;
  vulnerabilities?: Record<string, { via?: Array<unknown> }>;
  metadata?: { vulnerabilities?: Record<string, number> };
}

export function collectAdvisoryIds(report: unknown): string[] {
  if (!report || typeof report !== 'object') return [];
  const value = report as AuditReport;
  const ids = new Set<string>();
  if (value.advisories && typeof value.advisories === 'object') {
    for (const [id, raw] of Object.entries(value.advisories)) {
      ids.add(id);
      if (raw && typeof raw === 'object') {
        const gh = (raw as { github_advisory_id?: unknown }).github_advisory_id;
        if (typeof gh === 'string' && gh.length > 0) ids.add(gh);
      }
    }
  }
  if (value.vulnerabilities && typeof value.vulnerabilities === 'object') {
    for (const vuln of Object.values(value.vulnerabilities)) {
      for (const via of vuln.via ?? []) {
        if (!via || typeof via !== 'object') continue;
        const item = via as {
          source?: unknown;
          github_advisory_id?: unknown;
          url?: unknown;
        };
        if (typeof item.github_advisory_id === 'string') {
          ids.add(item.github_advisory_id);
        }
        if (
          typeof item.source === 'number' ||
          typeof item.source === 'string'
        ) {
          ids.add(String(item.source));
        }
        if (typeof item.url === 'string') {
          const match = item.url.match(/GHSA-[a-z0-9-]+/i);
          if (match) ids.add(match[0].toUpperCase());
        }
      }
    }
  }
  return [...ids].sort();
}

export function evaluateAuditReport(
  report: unknown,
  allowlist: AuditAllowlist,
  now = new Date(),
): AuditEvaluation {
  const issues: string[] = [];
  const advisoryIds = collectAdvisoryIds(report);
  const byId = new Map<string, AuditAllowlistEntry>();
  for (const entry of allowlist.advisories) {
    if (!entry.id || !entry.reason?.trim() || !entry.owner?.trim()) {
      issues.push('Allowlist entry missing id, reason, or owner.');
      continue;
    }
    const expires = new Date(entry.expiresAt);
    if (Number.isNaN(expires.getTime())) {
      issues.push(`Allowlist entry ${entry.id} has an invalid expiresAt.`);
      continue;
    }
    if (expires.getTime() <= now.getTime()) {
      issues.push(`Allowlist entry ${entry.id} expired on ${entry.expiresAt}.`);
      continue;
    }
    byId.set(entry.id, entry);
  }
  for (const id of advisoryIds) {
    if (!byId.has(id)) issues.push(`Unallowlisted advisory ${id}.`);
  }
  const metadata = (report as AuditReport | null)?.metadata?.vulnerabilities;
  const total = metadata
    ? Object.values(metadata).reduce((sum, n) => sum + Number(n || 0), 0)
    : 0;
  if (advisoryIds.length === 0 && total > 0) {
    issues.push(
      `Audit reported ${total} vulnerabilit(ies) without identifiable advisory ids.`,
    );
  }
  return { ok: issues.length === 0, issues, advisoryIds };
}
