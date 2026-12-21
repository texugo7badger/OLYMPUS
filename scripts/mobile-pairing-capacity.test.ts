import assert from 'node:assert/strict';
import { createMobilePairingRateLimiter } from '../src/lib/mobile-pairing-rate-limit';

const limiter = createMobilePairingRateLimiter({ limit: 2, windowMs: 1000, maxKeys: 2 });
const a = 'https://a.example.org';
const b = 'https://b.example.org';
const c = 'https://c.example.org';
assert.equal(limiter.allow(a, 10_000), true);
assert.equal(limiter.allow(a, 10_001), true);
assert.equal(limiter.allow(a, 10_002), false);
assert.equal(limiter.allow(b, 10_003), true);
assert.equal(limiter.allow(c, 10_004), false, 'new origins cannot evict a live limit');
assert.equal(limiter.allow(a, 10_005), false, 'origin churn must not restore exhausted quota');
assert.equal(limiter.size, 2);
assert.equal(limiter.allow(c, 11_003), true, 'expired entries are reclaimed');
assert.equal(limiter.allow('http://c.example.org', 11_004), true, 'exact HTTP origins are rate-limited too');
assert.equal(limiter.allow('https://user:pass@c.example.org', 11_004), false);
assert.equal(limiter.allow(c, Number.NaN), false);
console.log('mobile pairing capacity: 11 assertions passed');
