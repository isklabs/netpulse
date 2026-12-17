import { describe, expect, it } from 'vitest';
import {
  COMMON_GATEWAY_PRESETS,
  FALLBACK_ROUTER_GATEWAY,
  isRfc1918Ipv4,
  resolveRouterGateway,
} from '../src/lib/gateway-resolution';
import { buildRouterConfigBackup } from '../src/lib/router-config-backup';
import { DEFAULT_HUAWEI_PLAN } from '../src/lib/router-automation-plan';

describe('portable gateway resolution', () => {
  it('prefers UI input, then env override, then OS detection, then generic fallback', () => {
    expect(
      resolveRouterGateway({
        explicit: '10.0.0.5',
        envOverride: '192.168.0.1',
        osDetected: '192.168.1.1',
      }),
    ).toEqual({ ip: '10.0.0.5', source: 'explicit' });

    expect(
      resolveRouterGateway({
        explicit: null,
        envOverride: '192.168.0.1',
        osDetected: '192.168.1.1',
      }),
    ).toEqual({ ip: '192.168.0.1', source: 'env' });

    expect(resolveRouterGateway({ osDetected: '172.20.10.1' })).toEqual({
      ip: '172.20.10.1',
      source: 'os',
    });

    expect(resolveRouterGateway({})).toEqual({
      ip: FALLBACK_ROUTER_GATEWAY,
      source: 'fallback',
    });
  });

  it('ignores invalid overrides instead of accepting public hosts', () => {
    expect(
      resolveRouterGateway({
        explicit: '8.8.8.8',
        envOverride: '192.168.100.1',
        osDetected: '192.168.1.1',
      }),
    ).toEqual({ ip: '192.168.100.1', source: 'env' });

    expect(
      resolveRouterGateway({
        explicit: '172.32.0.1',
        envOverride: 'not-an-ip',
        osDetected: '192.168.1.1',
      }),
    ).toEqual({ ip: '192.168.1.1', source: 'os' });
  });

  it('validates RFC1918 ranges and exposes common presets', () => {
    for (const ip of ['10.0.0.1', '192.168.1.1', '192.168.18.1', '172.16.0.1', '172.31.255.254']) {
      expect(isRfc1918Ipv4(ip)).toBe(true);
    }
    for (const ip of ['172.15.0.1', '172.32.0.1', '8.8.8.8', '127.0.0.1', '192.168.1.999', '192.168.1']) {
      expect(isRfc1918Ipv4(ip)).toBe(false);
    }
    expect([...COMMON_GATEWAY_PRESETS]).toEqual([
      '192.168.1.1',
      '192.168.0.1',
      '192.168.100.1',
      '192.168.18.1',
    ]);
  });
});

describe('secret-free router config backup', () => {
  it('serializes only channel/width/DNS state and never credentials or tokens', () => {
    const result = {
      runId: 'run-backup-12345678',
      mode: 'preview' as const,
      saved: false,
      plan: DEFAULT_HUAWEI_PLAN,
      previousConfig: {
        channel24: 11,
        width24: 20,
        channel5: 157,
        width5: 40,
        dnsPrimary: '8.8.8.8',
        dnsSecondary: '8.8.4.4',
      },
      fieldStates: [
        {
          kind: 'channel5' as const,
          label: 'Channel (5 GHz)',
          selector: '#channel5',
          value: '157',
          disabled: false,
          readOnly: false,
        },
      ],
      previewToken: 'super-secret-preview-token',
      credentials: { username: 'admin', password: 'super-secret-password' },
      screenshots: [{ label: 'login', url: '/api/router-apply?action=artifact&runId=secret' }],
    };
    const backup = buildRouterConfigBackup({
      result,
      gatewayIp: '192.168.1.1',
      profile: 'ID_CONSUMER_58',
      now: new Date('2026-01-01T00:00:00Z'),
    });
    expect(backup).not.toBeNull();
    const json = JSON.stringify(backup);
    expect(json).not.toContain('super-secret-preview-token');
    expect(json).not.toContain('super-secret-password');
    expect(json).not.toContain('previewToken');
    expect(json).not.toContain('credentials');
    expect(json).not.toContain('screenshots');
    expect(backup?.previousConfig).toMatchObject({ channel5: 157, width5: 40, dnsPrimary: '8.8.8.8' });
    expect(backup?.gatewayIp).toBe('192.168.1.1');
  });

  it('refuses a backup when preview did not capture a complete previous config', () => {
    const backup = buildRouterConfigBackup({
      result: {
        runId: 'run-incomplete',
        mode: 'probe',
        saved: false,
        plan: DEFAULT_HUAWEI_PLAN,
        previousConfig: {
          channel24: null,
          width24: null,
          channel5: null,
          width5: null,
          dnsPrimary: null,
          dnsSecondary: null,
        },
        fieldStates: [],
      },
      gatewayIp: '192.168.1.1',
      profile: 'ID_CONSUMER_58',
    });
    expect(backup).toBeNull();
  });
});
