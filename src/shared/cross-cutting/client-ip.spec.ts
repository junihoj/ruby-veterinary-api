import { resolveClientIp } from './client-ip';

describe('resolveClientIp', () => {
  it('returns the remote address when proxy trust is disabled', () => {
    expect(
      resolveClientIp({
        trustProxy: false,
        forwardedFor: '198.51.100.1, 203.0.113.9',
        remoteAddress: '127.0.0.1',
      }),
    ).toBe('127.0.0.1');
  });

  it('accepts only the right-most X-Forwarded-For entry behind a trusted proxy', () => {
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: '198.51.100.7, 203.0.113.9',
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('203.0.113.9');
  });

  it('ignores spoofed left-hand values and falls back when the trusted entry is invalid', () => {
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: '203.0.113.9, not-an-ip',
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('10.0.0.5');
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: 'spoofed',
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('10.0.0.5');
  });

  it('strips ports and accepts IPv6 and array headers', () => {
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: '198.51.100.7, 203.0.113.9:443',
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('203.0.113.9');
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: '198.51.100.7, [2001:db8::1]:8443',
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('2001:db8::1');
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: ['198.51.100.7', '2001:db8::2'],
        remoteAddress: '10.0.0.5',
      }),
    ).toBe('2001:db8::2');
  });

  it('falls back to unknown when no address is available', () => {
    expect(
      resolveClientIp({
        trustProxy: true,
        forwardedFor: undefined,
        remoteAddress: null,
      }),
    ).toBe('unknown');
    expect(
      resolveClientIp({
        trustProxy: false,
        remoteAddress: '   ',
      }),
    ).toBe('unknown');
  });
});
