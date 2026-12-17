import { NextResponse } from 'next/server';
import { isLoopbackRequest, parseMode } from '@/lib/api-utils';
import { demoSavedNetworks } from '@/lib/demo-extras';
import { isPublicDemoMode } from '@/lib/public-demo';
import { listSavedNetworks, revealSavedNetwork } from '@/lib/saved-networks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const localOnlyResponse = (): NextResponse =>
  NextResponse.json(
    {
      error: 'Saved WiFi passwords are only available from this device',
      detail: 'Open the dashboard at http://localhost:3000. The server binds to loopback and refuses LAN clients.',
    },
    { status: 403 },
  );

const publicDemoDisabledResponse = (): NextResponse =>
  NextResponse.json(
    {
      error: 'Saved WiFi passwords are disabled in the public demo',
      detail: 'This deployment serves synthetic data only and never reads saved credentials.',
    },
    { status: 403 },
  );

export async function GET(request: Request): Promise<NextResponse> {
  if (isPublicDemoMode()) return publicDemoDisabledResponse();
  if (!isLoopbackRequest(request)) return localOnlyResponse();
  const mode = parseMode(request);
  try {
    if (mode === 'demo') return NextResponse.json(demoSavedNetworks());
    return NextResponse.json(await listSavedNetworks());
  } catch (error) {
    return NextResponse.json(
      {
        error: 'Could not list saved WiFi profiles',
        detail: error instanceof Error ? error.message : String(error),
        action: 'On Linux, NetworkManager must be running. On macOS, allow Keychain access.',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (isPublicDemoMode()) return publicDemoDisabledResponse();
  if (!isLoopbackRequest(request)) return localOnlyResponse();
  const mode = parseMode(request);
  try {
    const body = (await request.json().catch(() => ({}))) as { name?: string };
    if (typeof body.name !== 'string' || body.name.trim().length === 0) {
      return NextResponse.json({ error: 'Missing WiFi profile name' }, { status: 400 });
    }
    const name = body.name.trim();
    if (mode === 'demo') {
      const demo = demoSavedNetworks().networks.find((network) => network.name === name);
      return NextResponse.json(
        demo ?? { name, security: null, password: null, error: 'Demo profile not found.' },
      );
    }
    return NextResponse.json(await revealSavedNetwork(name));
  } catch (error) {
    return NextResponse.json(
      { error: 'Could not reveal WiFi password', detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
