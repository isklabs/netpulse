import { runCommand } from './exec';
import type { SavedNetwork, SavedNetworksResult } from './types';

const KEY_CONTENT_LABELS = [
  'Key Content',
  'Contenido de la clave',
  'Contenu de la clé',
  'Schlüsselinhalt',
  'Contenuto della chiave',
  'Conteúdo da chave',
  'Ключевое содержимое',
  '关键内容',
];

function parseKeyContent(output: string): { password: string | null; security: string | null; error: string | null } {
  const securityMatch = /Authentication\s*:\s*(.+)/i.exec(output);
  const security = securityMatch?.[1]?.trim() ?? null;
  for (const label of KEY_CONTENT_LABELS) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`${escaped}\\s*:\\s*(.*)`, 'i').exec(output);
    if (match) {
      const password = (match[1] ?? '').trim();
      return {
        password: password.length > 0 ? password : null,
        security,
        error: password.length > 0 ? null : 'Windows reports an empty key (profile may be enterprise or open).',
      };
    }
  }
  const securityKey = /Security key\s*:\s*(Present|Absent|Presente|Ausente)/i.exec(output);
  return {
    password: null,
    security,
    error: securityKey
      ? `No plaintext key stored (Security key: ${securityKey[1]}). Enterprise/EAP and open profiles do not expose a password.`
      : 'Could not locate the key field. This Windows locale may not be supported yet.',
  };
}

async function listWindowsProfiles(): Promise<SavedNetworksResult> {
  const result = await runCommand('netsh', ['wlan', 'show', 'profiles'], { timeoutMs: 8000 });
  if (!result.ok && result.stdout.trim().length === 0) {
    return {
      supported: true,
      platform: 'win32',
      networks: [],
      error: `netsh failed: ${result.stderr.trim() || 'WLAN service unavailable'}. Try running an elevated terminal.`,
    };
  }
  const names = new Set<string>();
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = /(?:All User Profile|所有用户配置文件|Todos los perfiles de usuario|Tous les profils utilisateur)\s*:\s*(.+)$/i.exec(line);
    if (match) {
      const name = (match[1] ?? '').trim();
      if (name) names.add(name);
      continue;
    }
    const generic = /^\s{4}[^:]+:\s*(.+)$/.exec(line);
    if (generic && !/profile|interface|policy|group|配置文件|interfaz/i.test(line)) {
      const name = (generic[1] ?? '').trim();
      if (name && !name.includes(':')) names.add(name);
    }
  }
  const networks: SavedNetwork[] = [...names]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, security: null, password: null, error: null }));
  return {
    supported: true,
    platform: 'win32',
    networks,
    error: networks.length === 0 ? 'No saved WiFi profiles were found for this user.' : null,
  };
}

async function revealWindows(name: string): Promise<SavedNetwork> {
  const result = await runCommand('netsh', ['wlan', 'show', 'profile', `name=${name}`, 'key=clear'], { timeoutMs: 8000 });
  if (!result.ok && result.stdout.trim().length === 0) {
    return { name, security: null, password: null, error: result.stderr.trim() || 'Profile not found.' };
  }
  const parsed = parseKeyContent(result.stdout);
  return { name, security: parsed.security, password: parsed.password, error: parsed.error };
}

async function listMacProfiles(): Promise<SavedNetworksResult> {
  const result = await runCommand('networksetup', ['-listpreferredwirelessnetworks', 'en0'], { timeoutMs: 8000 });
  if (!result.ok) {
    return { supported: true, platform: 'darwin', networks: [], error: 'Could not list preferred networks (networksetup failed).' };
  }
  const networks: SavedNetwork[] = result.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.replace(/^\s+/, '').trim())
    .filter((name) => name.length > 0)
    .map((name) => ({ name, security: null, password: null, error: null }));
  return { supported: true, platform: 'darwin', networks, error: null };
}

async function revealMac(name: string): Promise<SavedNetwork> {
  const result = await runCommand(
    'security',
    ['find-generic-password', '-D', 'AirPort network password', '-a', name, '-w'],
    { timeoutMs: 8000 },
  );
  if (!result.ok) {
    return {
      name,
      security: null,
      password: null,
      error:
        result.stderr.trim() ||
        'Keychain did not return the key. Allow Terminal/Node access in the Keychain prompt, or the network used a captive portal.',
    };
  }
  return { name, security: null, password: result.stdout.trim() || null, error: null };
}

async function listLinuxProfiles(): Promise<SavedNetworksResult> {
  const result = await runCommand('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show'], { timeoutMs: 8000 });
  if (!result.ok) {
    return { supported: true, platform: 'linux', networks: [], error: 'nmcli is unavailable; cannot read NetworkManager profiles.' };
  }
  const networks: SavedNetwork[] = result.stdout
    .split(/\r?\n/)
    .map((line) => line.split(':'))
    .filter((parts) => (parts[1] ?? '').includes('wireless') || (parts[1] ?? '').includes('wifi'))
    .map((parts) => ({ name: (parts[0] ?? '').replace(/\\:/g, ':'), security: null, password: null, error: null }));
  return { supported: true, platform: 'linux', networks, error: null };
}

async function revealLinux(name: string): Promise<SavedNetwork> {
  const result = await runCommand(
    'nmcli',
    ['-s', '-g', '802-11-wireless-security.psk', 'connection', 'show', name],
    { timeoutMs: 8000 },
  );
  if (!result.ok) {
    return {
      name,
      security: null,
      password: null,
      error: result.stderr.trim() || 'Reading PSK requires root (run the server with sudo) or a keyring-enabled agent.',
    };
  }
  return { name, security: null, password: result.stdout.trim() || null, error: null };
}

/** List saved WiFi profiles (without secrets) for the current OS user. */
export async function listSavedNetworks(): Promise<SavedNetworksResult> {
  if (process.platform === 'win32') return listWindowsProfiles();
  if (process.platform === 'darwin') return listMacProfiles();
  if (process.platform === 'linux') return listLinuxProfiles();
  return { supported: false, platform: process.platform, networks: [], error: 'Unsupported platform.' };
}

/**
 * Reveal a single saved profile's password. Intentionally user-driven per SSID
 * and never returns every key at once.
 */
export async function revealSavedNetwork(name: string): Promise<SavedNetwork> {
  const safeName = name.slice(0, 128);
  if (process.platform === 'win32') return revealWindows(safeName);
  if (process.platform === 'darwin') return revealMac(safeName);
  if (process.platform === 'linux') return revealLinux(safeName);
  return { name: safeName, security: null, password: null, error: 'Unsupported platform.' };
}

