import rules from '../../config/upahead_content_rules.json' with { type: 'json' };

const RELEASE_HEADLINE = new RegExp(rules.releaseHeadline, 'i');
const PROMOTIONAL = new RegExp(rules.promotionalMaterial, 'gi');

// Same rule as the collector, so copies already stored on a device follow it too.
export function announcesRelease(title) {
  return RELEASE_HEADLINE.test(String(title || '').replace(PROMOTIONAL, ' '));
}
