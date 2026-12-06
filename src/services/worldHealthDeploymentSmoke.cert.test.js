import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const DEPLOY_WORKFLOW = '.github/workflows/deploy.yml';
const workflowAvailable = fs.existsSync(DEPLOY_WORKFLOW);
const workflow = workflowAvailable ? fs.readFileSync(DEPLOY_WORKFLOW, 'utf8') : '';
const smoke = fs.readFileSync('scripts/verify_world_health_deployment.mjs', 'utf8');

describe('NW-DEPLOY-001 World health deployment verification', () => {
  it.skipIf(!workflowAvailable)('runs the advisory deployed World browser check after Netlify publication', () => {
    expect(workflow).toContain('verify-world-health:');
    expect(workflow).toContain('needs: refresh');
    expect(workflow).toContain("vars.NETLIFY_PUBLIC_URL != ''");
    expect(workflow).toContain('DEPLOYED_BASE_URL: ${{ vars.NETLIFY_PUBLIC_URL }}');
    expect(workflow).toContain('node scripts/verify_world_health_deployment.mjs');
    expect(workflow).toContain('runs-on: windows-latest');
  });

  it.skipIf(!workflowAvailable)('uploads observed browser output without making deployment contingent on diagnostics', () => {
    expect(workflow).toContain('continue-on-error: true');
    expect(workflow).toContain('if: always()');
    expect(workflow).toContain('world-health-deployment-verification');
    expect(workflow).toContain('artifacts/world-health-deployment');
    expect(workflow).not.toContain('actions/deploy-pages');
  });

  it('rejects unknown World health and requires concrete source evidence', () => {
    expect(smoke).toContain("page.locator('#world-news')");
    expect(smoke).toContain("worldSection.locator('.section-health-badge')");
    expect(smoke).toContain("['ok', 'warning', 'critical'].includes(report.badgeStatus)");
    expect(smoke).toContain('/unknown\\s*[—-]\\s*diagnostics unavailable/i.test(dialogText)');
    expect(smoke).toContain("report.sectionId !== 'world'");
    expect(smoke).toContain('report.storyCount <= 0');
    expect(smoke).toContain('report.sourceGroupCount <= 0');
    expect(smoke).toContain('/none recorded/i.test(report.topSourcesText)');
  });
});
