import type { Env } from './types';

const RATE_LIMIT_TTL_SECONDS = 24 * 60 * 60;

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function emailKey(prefix: 'rl' | 'seen', appId: string, hash: string): string {
  return `${prefix}:${appId}:${hash}`;
}

export async function hashEmail(email: string): Promise<string> {
  return sha256Hex(email.trim().toLowerCase());
}

/** Returns true when the email is already known-good (skip Google API call). */
export async function isSeen(env: Env, appId: string, hash: string): Promise<boolean> {
  return (await env.PLAYGATE_KV.get(emailKey('seen', appId, hash))) !== null;
}

export async function markSeen(env: Env, appId: string, hash: string): Promise<void> {
  await env.PLAYGATE_KV.put(emailKey('seen', appId, hash), '1');
}

/**
 * Atomic-ish rate limit: returns true if the request is allowed and records
 * the hit, false if the email has already submitted within the TTL window.
 *
 * KV is eventually consistent, so two near-simultaneous requests from the
 * same email might both pass — acceptable for this use case.
 */
export async function checkAndConsume(
  env: Env,
  appId: string,
  hash: string,
): Promise<boolean> {
  const key = emailKey('rl', appId, hash);
  const existing = await env.PLAYGATE_KV.get(key);
  if (existing !== null) return false;
  await env.PLAYGATE_KV.put(key, '1', { expirationTtl: RATE_LIMIT_TTL_SECONDS });
  return true;
}
