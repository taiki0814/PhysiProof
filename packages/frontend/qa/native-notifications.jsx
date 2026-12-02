// Synthetic native replies; no Google connection, location or actual device token.
// This page deliberately refuses production/non-loopback hosting.
if (!['127.0.0.1', 'localhost'].includes(location.hostname)) throw new Error('Local QA only');
const stats = { capabilities: 0, status: 0, bind: 0, clear: 0, bound: false };
const show = () => {
  document.getElementById('notification-qa-result').textContent = JSON.stringify(stats);
};
const token = 'foope-qa-native-notification-token';
window.FoopeApp = {
  onmessage: null,
  postMessage(message) {
    const request = JSON.parse(message);
    let data;
    if (request.command === 'capabilities') {
      stats.capabilities++; data = { push_notifications: true };
    } else if (['notifications_status', 'notifications_request'].includes(request.command)) {
      stats.status++; data = { supported: true, permission: 'granted', token };
    } else if (request.command === 'notifications_bind') {
      stats.bind++; stats.bound = true; data = { bound: true };
    } else if (request.command === 'notifications_clear') {
      stats.clear++; stats.bound = false; data = { cleared: true };
    } else if (request.command === 'google_signout') data = { cleared: true };
    else { queueMicrotask(() => window.FoopeApp.onmessage?.({ data: JSON.stringify({ id: request.id, error: 'unsupported' }) })); return; }
    show();
    queueMicrotask(() => window.FoopeApp.onmessage?.({ data: JSON.stringify({ id: request.id, data }) }));
  },
};
show();
await import('../src/main');
