import { evaluateAuditReport } from './audit-allowlist';

describe('audit allowlist gate', () => {
  const now = new Date('2026-12-17T00:00:00.000Z');
  it('passes a clean report', () => {
    expect(
      evaluateAuditReport({ advisories: {} }, { advisories: [] }, now).ok,
    ).toBe(true);
  });
  it('fails unallowlisted advisories', () => {
    const result = evaluateAuditReport(
      { advisories: { '1234': {} } },
      { advisories: [] },
      now,
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join(' ')).toContain('1234');
  });
  it('fails expired allowlist entries', () => {
    const result = evaluateAuditReport(
      { advisories: { 'GHSA-abc': {} } },
      {
        advisories: [
          {
            id: 'GHSA-abc',
            reason: 'reviewed',
            owner: 'ops',
            expiresAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      now,
    );
    expect(result.ok).toBe(false);
    expect(result.issues.join(' ')).toContain('expired');
  });
});
