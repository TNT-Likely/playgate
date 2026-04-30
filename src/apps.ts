import type { AppConfig, Env } from './types';

let cached: { raw: string; map: Record<string, AppConfig> } | null = null;

export function getApps(env: Env): Record<string, AppConfig> {
  if (cached && cached.raw === env.APPS_JSON) return cached.map;

  let parsed: unknown;
  try {
    parsed = JSON.parse(env.APPS_JSON);
  } catch (e) {
    throw new Error(`APPS_JSON is not valid JSON: ${(e as Error).message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('APPS_JSON must be an object keyed by appId');
  }

  const map: Record<string, AppConfig> = {};
  for (const [appId, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') {
      throw new Error(`APPS_JSON.${appId} must be an object`);
    }
    const v = value as Record<string, unknown>;
    const required = ['name', 'groupEmail', 'optInUrl', 'origin'] as const;
    for (const key of required) {
      if (typeof v[key] !== 'string' || !v[key]) {
        throw new Error(`APPS_JSON.${appId}.${key} is required`);
      }
    }
    map[appId] = {
      name: v.name as string,
      groupEmail: v.groupEmail as string,
      optInUrl: v.optInUrl as string,
      origin: v.origin as string,
      successMessage: typeof v.successMessage === 'string' ? v.successMessage : undefined,
    };
  }

  cached = { raw: env.APPS_JSON, map };
  return map;
}

export function getApp(env: Env, appId: string): AppConfig | undefined {
  return getApps(env)[appId];
}

export function isOriginAllowed(app: AppConfig, origin: string | null): boolean {
  if (!origin) return false;
  // Exact origin match keeps things predictable. Add wildcards later if needed.
  return origin === app.origin;
}
