export interface AppConfig {
  name: string;
  groupEmail: string;
  optInUrl: string;
  origin: string;
  successMessage?: string;
}

export interface Env {
  PLAYGATE_KV: KVNamespace;
  GOOGLE_SA_KEY_JSON: string;
  GOOGLE_DELEGATED_USER: string;
  APPS_JSON: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
}

export type ApplyError =
  | 'invalid_email'
  | 'turnstile_failed'
  | 'rate_limited'
  | 'origin_not_allowed'
  | 'unknown_app'
  | 'upstream_failed';

export interface ApplyOk {
  ok: true;
  optInUrl: string;
  message: string;
}

export interface ApplyErr {
  ok: false;
  error: ApplyError;
}
