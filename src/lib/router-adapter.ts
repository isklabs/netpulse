import type {
  GatewayInfo,
  RouterAdapterInfo,
  RouterApplyResult,
  RouterApplyStep,
  RouterBrand,
  RouterConfigPlan,
} from './types';

export interface RouterCredentials {
  username: string;
  password: string;
}

export interface RouterAdapterContext {
  gateway: GatewayInfo;
  plan: RouterConfigPlan;
  brand: RouterBrand;
  dryRun: boolean;
  /** Optional — the API never accepts or stores credentials today. */
  credentials?: RouterCredentials;
}

export interface RouterAdapter {
  id: string;
  label: string;
  description: string;
  /** Brands this adapter claims to understand. */
  brands: RouterBrand[];
  supports(brand: RouterBrand): boolean;
  automationImplemented: boolean;
  apply(context: RouterAdapterContext): Promise<RouterApplyResult>;
}

function planSteps(plan: RouterConfigPlan, status: RouterApplyStep['status']): RouterApplyStep[] {
  return [
    { label: 'SSID separation', status, detail: `2.4 GHz → “${plan.ssid24}”, 5 GHz → “${plan.ssid5}”` },
    { label: '2.4 GHz radio', status, detail: `Channel ${plan.channel24} · ${plan.width24} MHz · ${plan.mode}` },
    { label: '5 GHz radio', status, detail: `Channel ${plan.channel5} · ${plan.width5} MHz · ${plan.mode}` },
    { label: 'Security mode', status, detail: `${plan.security} · WPS ${plan.disableWps ? 'disabled' : 'untouched'}` },
    { label: 'DNS resolvers', status, detail: `${plan.dnsPrimary} / ${plan.dnsSecondary}` },
    { label: 'Verification', status, detail: 'Re-scan after applying and compare the WiFi Health score.' },
  ];
}

/** Safe, always-available simulation adapter used by the UI dry-run. */
export class MockRouterAdapter implements RouterAdapter {
  id = 'mock-ont';
  label = 'Universal Dry-Run (mock)';
  description =
    'Validates an optimization plan and shows the exact mutations a vendor adapter would perform. Never contacts the router.';
  brands: RouterBrand[] = [
    'ZTE',
    'Huawei',
    'FiberHome',
    'TP-Link',
    'Netgear',
    'ASUS',
    'Ubiquiti',
    'MikroTik',
    'Google Nest',
    'Eero',
    'Generic',
    'Unknown',
  ];
  automationImplemented = true;

  supports(): boolean {
    return true;
  }

  async apply(context: RouterAdapterContext): Promise<RouterApplyResult> {
    return {
      adapterId: this.id,
      brand: context.brand,
      dryRun: context.dryRun,
      applied: false,
      supported: true,
      message: context.dryRun
        ? `Dry-run complete — the plan is valid for a ${context.brand} gateway at ${context.gateway.ip ?? 'unknown IP'}. No router state was changed.`
        : 'The mock adapter never writes to hardware. Select a vendor adapter once you have implemented its endpoints, or apply the changes manually using the guide.',
      steps: planSteps(context.plan, 'simulated'),
    };
  }
}

/**
 * Extensible ONT template for ZTE / Huawei / FiberHome-class gateways.
 *
 * This class intentionally ships without hard-coded vendor endpoints: firmware
 * revisions differ per ISP and model. Extend `login`, `pushWireless` and
 * `pushDns` for your hardware, then flip `automationImplemented` to true.
 */
export class GenericOntRouterAdapterTemplate implements RouterAdapter {
  id = 'ont-template';
  label = 'ONT Auto-Apply Template (extend me)';
  description =
    'Scaffold for ZTE/Huawei/FiberHome ONTs: implement login(), pushWireless(), pushDns() against your firmware. Dry-run is always available.';
  brands: RouterBrand[] = ['ZTE', 'Huawei', 'FiberHome', 'Generic'];
  automationImplemented = false;

  supports(brand: RouterBrand): boolean {
    return this.brands.includes(brand);
  }

  /** @todo Implement the vendor login handshake (often MD5/SHA256 of a nonce). */
  protected async login(_context: RouterAdapterContext): Promise<void> {
    throw new Error('login() is not implemented for this ONT template.');
  }

  /** @todo POST the WLAN config (SSID, channel, width, security, WPS off). */
  protected async pushWireless(_context: RouterAdapterContext): Promise<void> {
    throw new Error('pushWireless() is not implemented for this ONT template.');
  }

  /** @todo POST the DNS settings to the LAN/DHCP page. */
  protected async pushDns(_context: RouterAdapterContext): Promise<void> {
    throw new Error('pushDns() is not implemented for this ONT template.');
  }

  async apply(context: RouterAdapterContext): Promise<RouterApplyResult> {
    if (context.dryRun) {
      const result = await new MockRouterAdapter().apply(context);
      return { ...result, adapterId: this.id, message: `Template dry-run for ${context.brand}. ${result.message}` };
    }
    if (!this.automationImplemented) {
      return {
        adapterId: this.id,
        brand: context.brand,
        dryRun: false,
        applied: false,
        supported: true,
        message:
          'The ONT automation template is not implemented for live writes. Extend src/lib/router-adapter.ts (login/pushWireless/pushDns), or apply the checklist manually.',
        steps: planSteps(context.plan, 'skipped'),
      };
    }
    const steps: RouterApplyStep[] = [];
    try {
      await this.login(context);
      steps.push({ label: 'Authenticate', status: 'success', detail: 'Vendor session established.' });
      await this.pushWireless(context);
      steps.push({ label: 'Apply wireless settings', status: 'success', detail: 'WLAN configuration written.' });
      await this.pushDns(context);
      steps.push({ label: 'Apply DNS', status: 'success', detail: 'DNS resolvers updated.' });
      return {
        adapterId: this.id,
        brand: context.brand,
        dryRun: false,
        applied: true,
        supported: true,
        message: 'Router configuration applied. Re-run a scan to verify the new channels and security mode.',
        steps,
      };
    } catch (error) {
      steps.push({
        label: 'Apply configuration',
        status: 'failed',
        detail: error instanceof Error ? error.message : String(error),
      });
      return {
        adapterId: this.id,
        brand: context.brand,
        dryRun: false,
        applied: false,
        supported: true,
        message: 'Auto-apply failed. No partial configuration is assumed — verify the router UI manually.',
        steps,
      };
    }
  }
}

const REGISTRY: RouterAdapter[] = [new MockRouterAdapter(), new GenericOntRouterAdapterTemplate()];

export function listRouterAdapters(): RouterAdapterInfo[] {
  return REGISTRY.map((adapter) => ({
    id: adapter.id,
    label: adapter.label,
    description: adapter.description,
    brands: adapter.brands,
    automationImplemented: adapter.automationImplemented,
  }));
}

export function getRouterAdapter(id: string | null, brand: RouterBrand): RouterAdapter {
  if (id) {
    const explicit = REGISTRY.find((adapter) => adapter.id === id);
    if (explicit) return explicit;
  }
  if (brand !== 'Unknown' && brand !== 'Generic') {
    const vendor = REGISTRY.find((adapter) => adapter.id !== 'mock-ont' && adapter.supports(brand));
    if (vendor) return vendor;
  }
  return REGISTRY[0] ?? new MockRouterAdapter();
}

