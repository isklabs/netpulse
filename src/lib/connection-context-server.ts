import { classifyConnectionContext, inferInterfaceType } from './connection-context';
import { getPlatformNetworkInfo } from './network-info';
import type { ConnectionContext, WifiInterfaceInfo } from './types';
import { getWifiInterface } from './wifi-scanner';

export interface ConnectionContextInputs {
  gatewayInterfaceName?: string | null;
  wifiInterface?: WifiInterfaceInfo | null;
}

/**
 * Build live connection context. Callers that already scanned WiFi can pass the
 * interface to avoid extra OS commands; otherwise the adapter is queried.
 */
export async function detectConnectionContext(
  gatewayIp: string | null,
  inputs: ConnectionContextInputs = {},
): Promise<ConnectionContext> {
  const wifiInterface =
    inputs.wifiInterface === undefined ? await getWifiInterface() : inputs.wifiInterface;
  let interfaceName = inputs.gatewayInterfaceName ?? null;
  if (inputs.gatewayInterfaceName === undefined) {
    const info = await getPlatformNetworkInfo();
    interfaceName = info.interfaceName;
  }
  const wifiConnected = wifiInterface?.state.toLowerCase() === 'connected';
  return classifyConnectionContext({
    gatewayIp,
    bssid: wifiInterface?.bssid ?? null,
    interfaceType: inferInterfaceType({
      interfaceName,
      wifiConnected,
      wifiInterfacePresent: wifiInterface !== null,
    }),
    wifiScanAvailable: wifiConnected,
  });
}

/**
 * Lightweight live check used by the dashboard's background network-switch
 * detector. Reads the default gateway/interface plus the associated Wi-Fi
 * adapter WITHOUT triggering a full RF scan.
 */
export async function detectLiveConnectionContext(): Promise<ConnectionContext> {
  const [info, wifiInterface] = await Promise.all([getPlatformNetworkInfo(), getWifiInterface()]);
  return detectConnectionContext(info.gatewayIp, {
    wifiInterface,
    gatewayInterfaceName: info.interfaceName,
  });
}
