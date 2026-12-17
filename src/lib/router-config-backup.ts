import type { FiveGhzProfileId } from './regulatory';
import type {
  HuaweiApplyPlan,
  HuaweiPreviousConfig,
  RouterAutomationFieldState,
  RouterAutomationMode,
  RouterAutomationResult,
} from './types';

export interface RouterConfigBackup {
  schema: 'netpulse.router-config-backup/v1';
  createdAt: string;
  gatewayIp: string;
  profile: FiveGhzProfileId;
  runId: string;
  mode: RouterAutomationMode | 'probe';
  saved: boolean;
  /** Planned values after Preview (no secrets). */
  plan: HuaweiApplyPlan;
  /** Values captured from the router before any write, for rollback. */
  previousConfig: HuaweiPreviousConfig;
  fields: Array<Pick<RouterAutomationFieldState, 'kind' | 'label' | 'value' | 'disabled' | 'readOnly'>>;
  note: string;
}

type BackupResult = Pick<
  RouterAutomationResult,
  'runId' | 'mode' | 'saved' | 'plan' | 'previousConfig' | 'fieldStates'
>;

/**
 * Build a permanent local backup containing only router channel/width/DNS
 * state. Credentials, preview tokens, screenshots and encryption material are
 * never read from the result, so they cannot leak into the JSON.
 */
export function buildRouterConfigBackup(input: {
  result: BackupResult;
  gatewayIp: string;
  profile: FiveGhzProfileId;
  now?: Date;
}): RouterConfigBackup | null {
  const { previousConfig } = input.result;
  const complete =
    previousConfig.channel24 !== null &&
    previousConfig.width24 !== null &&
    previousConfig.channel5 !== null &&
    previousConfig.width5 !== null &&
    previousConfig.dnsPrimary !== null &&
    previousConfig.dnsSecondary !== null;
  if (!complete) return null;

  return {
    schema: 'netpulse.router-config-backup/v1',
    createdAt: (input.now ?? new Date()).toISOString(),
    gatewayIp: input.gatewayIp,
    profile: input.profile,
    runId: input.result.runId,
    mode: input.result.mode,
    saved: input.result.saved,
    plan: { ...input.result.plan },
    previousConfig: { ...previousConfig },
    fields: input.result.fieldStates.map((field) => ({
      kind: field.kind,
      label: field.label,
      value: field.value,
      disabled: field.disabled,
      readOnly: field.readOnly,
    })),
    note: 'Contains router channel, width and DNS settings only. No passwords, tokens or images are included.',
  };
}
