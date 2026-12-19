import assert from 'node:assert/strict';
import { SUBSCRIPTION_USAGE_LINKS } from '../src/lib/subscription-usage-links';

assert.deepEqual(SUBSCRIPTION_USAGE_LINKS.map(({ id }) => id), ['chatgpt', 'opencode-go', 'qwen']);
for (const item of SUBSCRIPTION_USAGE_LINKS) {
  const url = new URL(item.url);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.username, '');
  assert.equal(url.password, '');
  assert.equal(url.search, '');
  assert.equal(url.hash, '');
}
assert.equal(new URL(SUBSCRIPTION_USAGE_LINKS[0].url).hostname, 'chatgpt.com');
assert.equal(new URL(SUBSCRIPTION_USAGE_LINKS[1].url).hostname, 'opencode.ai');
assert.equal(new URL(SUBSCRIPTION_USAGE_LINKS[2].url).hostname, 'bailian.console.aliyun.com');
console.log('subscription usage links: 19 assertions passed');
