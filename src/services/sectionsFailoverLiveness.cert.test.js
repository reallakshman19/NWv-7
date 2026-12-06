import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

function read(path) {
  return fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

describe('NW-CF-HYBRID-002 failover liveness contract', () => {
  it('keeps bounded three-hour shadow acquisition enabled without Browser Run as a hard dependency', () => {
    const config = JSON.parse(read('cloudflare/sections-shadow/wrangler.jsonc'));
    expect(config.triggers.crons).toEqual(['0 */3 * * *']);
    expect(config.vars.SHADOW_MAX_EPOCHS_PER_DAY).toBe('8');
    expect(config.vars.SHADOW_SCHEDULE_ENABLED).toBe('true');
    expect(config.vars.SHADOW_LIVE_ACQUISITION_ENABLED).toBe('true');
    expect(config.vars.SHADOW_BROWSER_FALLBACK_ENABLED).toBe('false');
    expect(config.vars.SHADOW_PREVIEW_READ_ENABLED).toBe('true');
    expect(config.vars.SHADOW_MODE).toBe('S1_GITHUB_PRIMARY_CF_SHADOW');
  });

  it('keeps the Cloudflare authority observable and surfaces the concrete fallback reason', () => {
    const source = read('src/components/SectionsDataSourceToggle.jsx');
    const copy = read('src/components/sectionsStatusCopy.js');
    const inspector = read('src/components/observability/HealthInspector.jsx');
    expect(source).toContain('Sections availability');
    expect(inspector).toContain('getSectionsDataSourceRuntimeStatus');
    expect(copy).toContain('Cloudflare authority active · committed epoch');
    expect(copy).toContain('runtimeStatus.fallbackReason');
    expect(copy).toContain('preview snapshot stale/incomplete');
    expect(copy).toContain('preview request timed out');
    expect(copy).toContain('showing GitHub');
  });

  it('does not change browser serving authority or add a public Worker write route', () => {
    const worker = read('cloudflare/sections-shadow/src/index.ts');
    expect(worker).toContain("servingAuthority: 'github_static'");
    expect(worker).toContain('cloudflareBrowserServingAuthority: false');
    expect(worker).toContain("if (request.method !== 'GET')");
    expect(worker).not.toContain("request.method === 'POST'");
  });
});
