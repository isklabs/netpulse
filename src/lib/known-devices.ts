import { mutateStore, readStore } from './store';
import type { LanDevice } from './types';

interface KnownDeviceRecord {
  mac: string;
  firstSeen: string;
  lastSeen: string;
  label: string | null;
  trusted: boolean;
}

interface KnownDeviceStore {
  devices: KnownDeviceRecord[];
}

const STORE_FILE = 'known-devices.json';
const MAX_RECORDS = 500;
const MAX_AGE_DAYS = 180;

async function loadStore(): Promise<KnownDeviceStore> {
  const store = await readStore<KnownDeviceStore>(STORE_FILE, { devices: [] });
  const cutoff = Date.now() - MAX_AGE_DAYS * 24 * 3600 * 1000;
  return {
    devices: store.devices
      .filter((record) => Date.parse(record.lastSeen) > cutoff)
      .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen))
      .slice(0, MAX_RECORDS),
  };
}

/**
 * Annotate LAN devices with first/last seen + new-device flags.
 * The first ever observation seeds the baseline so a fresh install does not
 * alert on every existing device.
 */
export async function annotateKnownDevices(devices: LanDevice[]): Promise<{ devices: LanDevice[]; newCount: number }> {
  const now = new Date().toISOString();
  const cutoff = Date.now() - MAX_AGE_DAYS * 24 * 3600 * 1000;
  let annotated: LanDevice[] = [];
  let newCount = 0;

  await mutateStore<KnownDeviceStore>(STORE_FILE, { devices: [] }, (current) => {
    const pruned = current.devices
      .filter((record) => Date.parse(record.lastSeen) > cutoff)
      .sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen))
      .slice(0, MAX_RECORDS);
    const firstRun = pruned.length === 0;
    const byMac = new Map(pruned.map((record) => [record.mac, record]));
    newCount = 0;

    annotated = devices.map((device) => {
      const existing = byMac.get(device.mac);
      const isNew = !firstRun && !existing && !device.isSelf && !device.isGateway;
      if (isNew) newCount += 1;
      const record: KnownDeviceRecord = existing ?? {
        mac: device.mac,
        firstSeen: now,
        lastSeen: now,
        label: device.hostname ?? device.vendor,
        trusted: false,
      };
      record.lastSeen = now;
      if (!record.label && device.hostname) record.label = device.hostname;
      byMac.set(device.mac, record);
      return {
        ...device,
        isNew,
        firstSeen: existing?.firstSeen ?? now,
      };
    });

    return { devices: [...byMac.values()] };
  });

  return { devices: annotated, newCount };
}

export async function markDeviceKnown(mac: string, label: string | null = null): Promise<KnownDeviceStore> {
  const now = new Date().toISOString();
  return mutateStore<KnownDeviceStore>(STORE_FILE, { devices: [] }, (current) => {
    const existing = current.devices.find((record) => record.mac === mac);
    if (existing) {
      existing.trusted = true;
      if (label) existing.label = label;
      existing.lastSeen = now;
    } else {
      current.devices.push({ mac, firstSeen: now, lastSeen: now, label, trusted: true });
    }
    return current;
  });
}

export async function listKnownDevices(): Promise<KnownDeviceRecord[]> {
  return (await readStore<KnownDeviceStore>(STORE_FILE, { devices: [] })).devices;
}
