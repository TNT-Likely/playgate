import { Hono } from 'hono';
import { getApp, getApps, isOriginAllowed } from './apps';
import { addGroupMember } from './google/directory';
import { checkAndConsume, hashEmail, isSeen, markSeen } from './ratelimit';
import { isTurnstileEnabled, verifyTurnstile } from './turnstile';
import type { ApplyErr, ApplyOk, Env } from './types';
import { renderWidget } from './widget';

const app = new Hono<{ Bindings: Env }>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Set CORS headers on responses for allowed origins. Registered before the
// route handler so it wraps the response.
app.use('/apps/:appId/apply', async (c, next) => {
  await next();
  const cfg = getApp(c.env, c.req.param('appId'));
  const origin = c.req.header('origin') ?? null;
  if (cfg && isOriginAllowed(cfg, origin)) {
    c.res.headers.set('access-control-allow-origin', origin as string);
    c.res.headers.set('vary', 'origin');
  }
});

app.get('/healthz', (c) => c.text('ok'));

app.get('/widget.js', (c) => {
  const apps = getApps(c.env);
  const turnstileSiteKey = isTurnstileEnabled(c.env)
    ? c.env.TURNSTILE_SITE_KEY ?? null
    : null;
  const body = renderWidget({
    serviceUrl: new URL(c.req.url).origin,
    apps: Object.fromEntries(
      Object.entries(apps).map(([id, cfg]) => [id, { name: cfg.name }]),
    ),
    turnstileSiteKey,
  });
  return new Response(body, {
    headers: {
      'content-type': 'application/javascript; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
});

app.post('/apps/:appId/apply', async (c) => {
  const env = c.env;
  const appId = c.req.param('appId');
  const cfg = getApp(env, appId);
  if (!cfg) {
    return c.json<ApplyErr>({ ok: false, error: 'unknown_app' }, 404);
  }

  const origin = c.req.header('origin') ?? null;
  if (!isOriginAllowed(cfg, origin)) {
    return c.json<ApplyErr>({ ok: false, error: 'origin_not_allowed' }, 400);
  }

  let body: { email?: unknown; turnstileToken?: unknown };
  try {
    body = (await c.req.json()) as typeof body;
  } catch {
    return c.json<ApplyErr>({ ok: false, error: 'invalid_email' }, 400);
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return c.json<ApplyErr>({ ok: false, error: 'invalid_email' }, 400);
  }

  const turnstileToken =
    typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined;
  const ip = c.req.header('cf-connecting-ip') ?? null;
  const turnstileOk = await verifyTurnstile(env, turnstileToken, ip);
  if (!turnstileOk) {
    return c.json<ApplyErr>({ ok: false, error: 'turnstile_failed' }, 400);
  }

  const hash = await hashEmail(email);

  if (await isSeen(env, appId, hash)) {
    return c.json<ApplyOk>({
      ok: true,
      optInUrl: cfg.optInUrl,
      message: cfg.successMessage ?? 'You are already in the tester list.',
    });
  }

  if (!(await checkAndConsume(env, appId, hash))) {
    return c.json<ApplyErr>({ ok: false, error: 'rate_limited' }, 429);
  }

  const result = await addGroupMember(env, cfg.groupEmail, email);
  if (result.kind === 'error') {
    console.error('Directory API failed', result.status, result.message);
    return c.json<ApplyErr>({ ok: false, error: 'upstream_failed' }, 502);
  }

  await markSeen(env, appId, hash);

  return c.json<ApplyOk>({
    ok: true,
    optInUrl: cfg.optInUrl,
    message:
      cfg.successMessage ??
      'You have been added to the tester list. Open the link below to install.',
  });
});

app.options('/apps/:appId/apply', (c) => {
  const cfg = getApp(c.env, c.req.param('appId'));
  const origin = c.req.header('origin') ?? null;
  if (!cfg || !isOriginAllowed(cfg, origin)) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': origin as string,
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '600',
    },
  });
});

export default app;
