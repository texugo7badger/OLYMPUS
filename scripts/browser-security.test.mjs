import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

let security = null;
try {
  security = await import('../electron/browser-security.ts');
} catch {
  // RED: the policy module has not been implemented yet.
}

assert.ok(security, 'browser security policy module must exist');

const {
  BROWSER_SESSION_PARTITION,
  isAllowedBrowserUrl,
  isBlockedTrackerRequest,
  installBrowserBoxSecurity,
} = security;

assert.equal(isAllowedBrowserUrl('https://example.com/path'), true);
assert.equal(isAllowedBrowserUrl('http://127.0.0.1:3737/'), true);
assert.equal(isAllowedBrowserUrl('file:///etc/passwd'), false);
assert.equal(isAllowedBrowserUrl('javascript:alert(1)'), false);
assert.equal(isAllowedBrowserUrl('data:text/html,hello'), false);
assert.equal(isAllowedBrowserUrl('https://user:pass@example.com/'), false);
assert.equal(isAllowedBrowserUrl('not a URL'), false);

assert.equal(isBlockedTrackerRequest('https://www.google-analytics.com/g/collect'), true);
assert.equal(isBlockedTrackerRequest('https://sub.doubleclick.net/ads'), true);
assert.equal(isBlockedTrackerRequest('https://connect.facebook.net/en_US/fbevents.js'), true);
assert.equal(isBlockedTrackerRequest('https://notgoogle-analytics.com/'), false);
assert.equal(isBlockedTrackerRequest('file:///tmp/google-analytics.com'), false);

const app = new EventEmitter();
let beforeRequest;
let permissionRequest;
const externalUrls = [];
const browserSession = {
  webRequest: {
    onBeforeRequest(_filter, listener) { beforeRequest = listener; },
  },
  setPermissionRequestHandler(listener) { permissionRequest = listener; },
  setPermissionCheckHandler(listener) { this.permissionCheck = listener; },
};
installBrowserBoxSecurity(app, browserSession, 'http://127.0.0.1:3737', (url) => externalUrls.push(url));

let blockedRequest = null;
beforeRequest({ url: 'https://doubleclick.net/ad.js' }, (result) => { blockedRequest = result.cancel; });
assert.equal(blockedRequest, true, 'tracker request should be cancelled in the BrowserBox session');

let permissionGranted = null;
permissionRequest({}, 'geolocation', (allowed) => { permissionGranted = allowed; });
assert.equal(permissionGranted, false, 'web permissions must be denied by default');
assert.equal(browserSession.permissionCheck({}, 'notifications'), false, 'permission checks must deny by default');

const parent = new EventEmitter();
parent.session = {};
parent.getURL = () => 'http://127.0.0.1:3737/';
app.emit('web-contents-created', {}, parent);

let prevented = false;
const unsafePreferences = { preload: '/tmp/untrusted.js', nodeIntegration: true, contextIsolation: false, sandbox: false };
parent.emit('will-attach-webview', { preventDefault() { prevented = true; } }, unsafePreferences, {
  src: 'file:///etc/passwd',
  partition: BROWSER_SESSION_PARTITION,
});
assert.equal(prevented, true, 'unsafe BrowserBox URL must not attach');

const preferences = { preload: '/tmp/untrusted.js', nodeIntegration: true, contextIsolation: false, sandbox: false };
const browserParams = { src: 'https://example.com/', partition: BROWSER_SESSION_PARTITION };
let acceptedAttachPrevented = false;
parent.emit('will-attach-webview', { preventDefault() { acceptedAttachPrevented = true; } }, preferences, browserParams);
assert.equal(acceptedAttachPrevented, false);
assert.equal(preferences.preload, undefined, 'remote content must not receive a preload');
assert.equal(preferences.nodeIntegration, false);
assert.equal(preferences.contextIsolation, true);
assert.equal(preferences.sandbox, true);
assert.equal(preferences.webSecurity, true);
assert.equal(preferences.allowRunningInsecureContent, false);
assert.equal(preferences.webviewTag, false);
assert.equal(preferences.plugins, false);
assert.equal(preferences.additionalArguments, undefined);
assert.equal(preferences.enableBlinkFeatures, undefined);
assert.equal(preferences.partition, BROWSER_SESSION_PARTITION);
assert.equal(browserParams.allowpopups, false);
assert.equal(browserParams.partition, BROWSER_SESSION_PARTITION);
assert.equal(unsafePreferences.preload, '/tmp/untrusted.js', 'invalid attachment should not mutate preferences');

const unrelatedPreferences = { preload: '/tmp/preview.js', nodeIntegration: true };
parent.emit('will-attach-webview', { preventDefault() {} }, unrelatedPreferences, {
  src: 'https://example.com/',
  partition: 'persist:project-preview',
});
assert.equal(unrelatedPreferences.preload, '/tmp/preview.js', 'other app webviews must not be modified by BrowserBox policy');
assert.equal(
  (() => {
    const blocked = new EventEmitter();
    blocked.session = {};
    blocked.getURL = () => 'https://attacker.example/';
    app.emit('web-contents-created', {}, blocked);
    let denied = false;
    blocked.emit('will-attach-webview', { preventDefault() { denied = true; } }, {}, {
      src: 'https://example.com/',
      partition: BROWSER_SESSION_PARTITION,
    });
    return denied;
  })(),
  true,
  'untrusted renderer must not embed the privileged browser session',
);

const guest = new EventEmitter();
guest.session = browserSession;
guest.setWindowOpenHandler = (handler) => { guest.popupHandler = handler; };
app.emit('web-contents-created', {}, guest);
let navigationPrevented = false;
guest.emit('will-navigate', { preventDefault() { navigationPrevented = true; } }, 'javascript:alert(1)');
assert.equal(navigationPrevented, true, 'unsafe navigation must be blocked in BrowserBox');
assert.deepEqual(guest.popupHandler({ url: 'https://example.org/' }), { action: 'deny' });
assert.deepEqual(externalUrls, ['https://example.org/'], 'safe popups should open outside the app');
assert.deepEqual(guest.popupHandler({ url: 'file:///etc/passwd' }), { action: 'deny' });
assert.deepEqual(externalUrls, ['https://example.org/'], 'unsafe popup protocols must not open externally');

const failClosedApp = new EventEmitter();
assert.throws(() => installBrowserBoxSecurity(failClosedApp, {
  webRequest: { onBeforeRequest() { throw new Error('synthetic setup failure'); } },
}, 'http://127.0.0.1:3737', () => {}));
const failClosedEmbedder = new EventEmitter();
failClosedEmbedder.getURL = () => 'http://127.0.0.1:3737/';
failClosedApp.emit('web-contents-created', {}, failClosedEmbedder);
let failedClosed = false;
failClosedEmbedder.emit('will-attach-webview', { preventDefault() { failedClosed = true; } }, {}, {
  src: 'https://example.com/',
  partition: BROWSER_SESSION_PARTITION,
});
assert.equal(failedClosed, true, 'BrowserBox must not attach if session policy setup failed');

console.log('browser-security: all checks passed');
