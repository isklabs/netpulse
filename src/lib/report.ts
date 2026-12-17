import { analyzeScan } from './optimizer';
import type { OptimizationReport, ScanResult, Snapshot, WifiInterfaceInfo } from './types';

function mdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function fmt(value: number | null | undefined, suffix = ''): string {
  return value === null || value === undefined ? '—' : `${value}${suffix}`;
}

function pseudoScan(snapshot: Snapshot): ScanResult {
  const iface: WifiInterfaceInfo = {
    name: 'snapshot',
    description: null,
    mac: null,
    state: 'connected',
    ssid: snapshot.analysis.ssid,
    bssid: snapshot.analysis.bssid,
    band: null,
    channel: null,
    widthMhz: null,
    rssi: snapshot.analysis.rssi,
    standard: 'unknown',
    security: null,
    cipher: null,
    rxRateMbps: null,
    txRateMbps: null,
    ipv4: null,
  };
  return {
    scannedAt: snapshot.createdAt,
    durationMs: 0,
    source: snapshot.mode,
    platform: 'report',
    interface: iface,
    accessPoints: snapshot.accessPoints,
    warnings: [],
  };
}

function reanalyze(snapshot: Snapshot): OptimizationReport {
  const summary = snapshot.diagnosticsSummary;
  return analyzeScan(pseudoScan(snapshot), {
    gatewayMs: summary?.gatewayMs ?? null,
    internetMs: summary?.internetMs ?? null,
    jitterMs: summary?.jitterMs ?? null,
    packetLossPct: summary?.lossPct ?? null,
    dnsMs: summary?.dnsMs ?? null,
    bufferbloatGrade: summary?.bufferbloatGrade ?? null,
  });
}

/** Render a complete Markdown report suitable for ISP support tickets. */
export function buildMarkdownReport(snapshot: Snapshot): string {
  const report = reanalyze(snapshot);
  const summary = snapshot.diagnosticsSummary;
  const lines: string[] = [];
  lines.push('# NetPulse WiFi & Network Diagnostic Report');
  lines.push('');
  lines.push(`- **Snapshot:** ${snapshot.label}`);
  lines.push(`- **Captured:** ${new Date(snapshot.createdAt).toLocaleString()} (${snapshot.mode} mode)`);
  lines.push(`- **SSID / BSSID:** ${snapshot.analysis.ssid ?? 'unknown'} · \`${snapshot.analysis.bssid ?? '—'}\``);
  lines.push(`- **Gateway:** ${snapshot.gatewayIp ?? '—'}`);
  lines.push(`- **WiFi Health:** ${report.healthScore}/100 (${report.healthLabel})`);
  lines.push(`- **Access points observed:** ${snapshot.analysis.accessPointCount}`);
  lines.push('');
  lines.push('## Executive summary');
  lines.push('');
  lines.push(
    `Health is **${report.healthLabel}** at **${report.healthScore}/100**. ` +
      `The cleanest 2.4 GHz plan is **CH ${report.best24.channel} @ 20 MHz**, and the cleanest 5 GHz plan is **CH ${report.best5.channel} @ ${report.best5.widthMhz} MHz**${report.best5.dfs ? ' (DFS)' : ''}. ` +
      `Security posture grades **${report.security.grade}**. ${report.issues.filter((issue) => issue.severity !== 'info').length} actionable issue(s) were detected.`,
  );
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | --- |');
  lines.push(`| Associated RSSI | ${fmt(snapshot.analysis.rssi, ' dBm')} |`);
  lines.push(`| Noise floor | ${fmt(report.noiseFloorDbm, ' dBm')} |`);
  lines.push(`| Best 2.4 GHz channel | CH ${report.best24.channel} (${report.best24.score}/100) |`);
  lines.push(`| Best 5 GHz channel | CH ${report.best5.channel} @ ${report.best5.widthMhz} MHz (${report.best5.score}/100) |`);
  lines.push(`| Gateway latency | ${fmt(summary?.gatewayMs, ' ms')} |`);
  lines.push(`| Internet latency | ${fmt(summary?.internetMs, ' ms')} |`);
  lines.push(`| Packet loss | ${fmt(summary?.lossPct, '%')} |`);
  lines.push(`| Jitter (RFC 3550) | ${fmt(summary?.jitterMs, ' ms')} |`);
  lines.push(`| System DNS median | ${fmt(summary?.dnsMs, ' ms')} |`);
  lines.push(`| Bufferbloat | ${summary?.bufferbloatGrade ?? '—'} |`);
  lines.push(`| MTU | ${fmt(summary?.mtu, ' bytes')} |`);
  lines.push(
    `| Captive portal | ${
      summary?.captivePortalDetected === null || summary?.captivePortalDetected === undefined
        ? '—'
        : summary.captivePortalDetected
          ? 'Detected'
          : 'None'
    } |`,
  );
  lines.push('');
  lines.push('## Channel strategy');
  lines.push('');
  lines.push(`**2.4 GHz:** ${report.best24.rationale}`);
  lines.push('');
  lines.push(`**5 GHz:** ${report.best5.rationale}`);
  lines.push('');
  if (report.best5.alternatives.length > 0) {
    lines.push('| Band | Alternative | Width | Score | DFS |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const alt of report.best24.alternatives.slice(0, 3)) {
      lines.push(`| 2.4 GHz | CH ${alt.channel} | ${alt.widthMhz} MHz | ${alt.score} | — |`);
    }
    for (const alt of report.best5.alternatives.slice(0, 4)) {
      lines.push(`| 5 GHz | CH ${alt.channel} | ${alt.widthMhz} MHz | ${alt.score} | ${alt.dfs ? 'Yes' : 'No'} |`);
    }
    lines.push('');
  }

  lines.push('## Detected issues');
  lines.push('');
  if (report.issues.length === 0) {
    lines.push('No issues detected in this snapshot.');
  } else {
    for (const issue of report.issues) {
      lines.push(`### [${issue.severity.toUpperCase()}] ${issue.title}`);
      lines.push('');
      lines.push(issue.detail);
      lines.push('');
      lines.push(`**Recommendation:** ${issue.recommendation}`);
      lines.push('');
    }
  }

  lines.push('## Security audit');
  lines.push('');
  lines.push(
    `Grade **${report.security.grade}** (${report.security.score}/100). WPA3 BSSIDs: ${report.security.wpa3Count}; WPA2: ${report.security.wpa2Count}; legacy WEP/WPA: ${report.security.legacyCount}; open: ${report.security.openCount}; WPS advertised: ${report.security.wpsEnabledCount}.`,
  );
  lines.push('');
  for (const finding of report.security.findings) {
    lines.push(`- **${finding.title}** (${finding.severity}): ${finding.detail} _Fix:_ ${finding.recommendation}`);
  }
  lines.push('');

  lines.push('## Nearby access points');
  lines.push('');
  lines.push('| SSID | BSSID | Band | CH | Width | RSSI | Standard | Security | Util |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  const aps = [...snapshot.accessPoints].sort((a, b) =>
    a.band === b.band ? b.rssi - a.rssi : a.band.localeCompare(b.band),
  );
  for (const ap of aps) {
    lines.push(
      `| ${mdCell(ap.ssid || '(hidden)')}${ap.connected ? ' **(connected)**' : ''} | \`${ap.bssid}\` | ${ap.band} GHz | ${ap.channel} | ${ap.widthMhz} MHz${ap.widthInferred ? '*' : ''} | ${ap.rssi} dBm | ${ap.standard} | ${ap.security} | ${ap.channelUtilization === null ? '—' : `${ap.channelUtilization}%`} |`,
    );
  }
  lines.push('');
  lines.push('`*` width inferred by the OS parser. `—` data unavailable.');
  lines.push('');
  lines.push('## Notes for the ISP');
  lines.push('');
  lines.push(
    'Attach this report to a support ticket if packet loss, internet latency or bufferbloat remains poor after router changes. ' +
      'Gateway latency isolates WiFi/router issues from WAN issues; compare the two values above before escalating.',
  );
  lines.push('');
  lines.push('---');
  lines.push('_Generated locally by NetPulse Telemetry. Contains no WiFi passwords or credentials._');
  return lines.join('\n');
}

export interface JsonReport {
  schemaVersion: 1;
  generatedAt: string;
  snapshot: Snapshot;
  report: OptimizationReport;
}

export function buildJsonReport(snapshot: Snapshot): JsonReport {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    snapshot,
    report: reanalyze(snapshot),
  };
}

