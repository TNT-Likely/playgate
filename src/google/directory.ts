import type { Env } from '../types';
import { getAccessToken } from './jwt';

export type AddMemberResult =
  | { kind: 'added' }
  | { kind: 'already_member' }
  | { kind: 'error'; status: number; message: string };

/**
 * Add an email as a MEMBER of a Google Group via Directory API.
 * Treats HTTP 409 (Conflict / already a member) as success — caller can
 * surface the same opt-in URL.
 */
export async function addGroupMember(
  env: Env,
  groupEmail: string,
  memberEmail: string,
): Promise<AddMemberResult> {
  const token = await getAccessToken(env);
  const url = `https://admin.googleapis.com/admin/directory/v1/groups/${encodeURIComponent(
    groupEmail,
  )}/members`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      email: memberEmail,
      role: 'MEMBER',
      delivery_settings: 'NONE',
    }),
  });

  if (res.ok) return { kind: 'added' };
  if (res.status === 409) return { kind: 'already_member' };

  let message = `${res.status} ${res.statusText}`;
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data.error?.message) message = data.error.message;
  } catch {
    // ignore
  }
  return { kind: 'error', status: res.status, message };
}
