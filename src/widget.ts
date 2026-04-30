// Widget template is loaded as a text module via wrangler [[rules]] in
// wrangler.toml ({ type = "Text", globs = ["**/*.template.js"] }).
// @ts-expect-error — bundler loads this as a string at build time.
import widgetSource from '../widget/widget.template.js';
const widgetText: string = widgetSource;

interface RenderOptions {
  serviceUrl: string;
  apps: Record<string, { name: string }>;
  turnstileSiteKey: string | null;
}

export function renderWidget(opts: RenderOptions): string {
  const config = JSON.stringify({
    serviceUrl: opts.serviceUrl,
    apps: opts.apps,
    turnstileSiteKey: opts.turnstileSiteKey,
  });
  return widgetText.replace('__PLAYGATE_CONFIG__', config);
}
