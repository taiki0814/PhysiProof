// Vite-only diagnostic for native Google selection and the legacy Android handoff.
// The real component creates its own proof; neither proof nor session token is logged or persisted.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import AndroidSignIn from '../src/components/AndroidSignIn';
import NativeGoogleIdentityButton from '../src/components/NativeGoogleIdentityButton';

const MAX_ATTEMPTS = 12;
const MAX_HELD = 8;
const UPDATE = 'android-signin-fixture-update';
const SYNTHETIC_CLIENT = '123456789012-synthetic-client.apps.googleusercontent.com';
const SYNTHETIC_CREDENTIAL = 'syntheticHeader.syntheticPayload.syntheticSignature';
const fixture = {
  requests: [], starts: 0, bridgeCalls: 0, exchanges: 0, proofChecks: 0,
  violations: 0, blockedFetches: 0, signedIn: 0, busy: false, lastUser: '',
  holdStart: false, holdExchange: false, nextBridge: 'opened', ttl: 300,
  heldBridges: [], heldExchanges: [], events: [], eventNumber: 0,
  capabilityCalls: 0, pickerCalls: 0, cancelCalls: 0, credentialCallbacks: 0, nativeBusy: false,
  nativeChallenges: [], heldPickers: [], holdChallenge: false, nextPicker: 'credential', lastChallenge: '', replayPicker: null,
  nativeSupported: new URLSearchParams(location.search).get('native') !== 'unsupported',
};
const publish = message => {
  if (message) {
    fixture.events.unshift({ id: ++fixture.eventNumber, message });
    fixture.events.length = Math.min(fixture.events.length, 32);
  }
  window.dispatchEvent(new Event(UPDATE));
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const fail = message => {
  fixture.violations++;
  publish(message);
  return json({ error: 'SYNTHETIC FIXTURE: ' + message }, 409);
};
const metadata = request => ({
  request_id: request.id, confirmation_code: request.code, expires_at: request.expires,
});
const exchangeResponse = request => {
  if (Date.now() >= Date.parse(request.expires) || request.consumed) {
    return json({ error: 'Synthetic request expired or already consumed. Restart in the component.' }, 409);
  }
  if (!request.approved) return json({ status: 'pending' });
  request.consumed = true;
  publish(`${request.label}: synthetic exchange completed; no session is stored.`);
  return json({
    status: 'signed_in',
    session: {
      success: true, userId: 'synthetic-fixture-user', accessToken: '0'.repeat(64),
      name: 'SYNTHETIC TEST USER', login_id: 'fixture-only', role: 'user',
    },
  });
};

// Do not delegate to real fetch, even if hc has an externally configured API base.
// Only these two exact paths are implemented, entirely in this page's memory.
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  const request = new Request(input instanceof Request ? input : url, init);
  const isStart = url.pathname === '/api/auth/android/start';
  const match = /^\/api\/auth\/android\/([a-f0-9-]+)\/exchange$/i.exec(url.pathname);
  if (request.method !== 'POST' || url.search || (!isStart && !match)) {
    fixture.blockedFetches++;
    publish('Unexpected fetch blocked locally; no network request was sent.');
    return json({ error: 'SYNTHETIC FIXTURE: unsupported fetch blocked.' }, 503);
  }
  if (request.headers.has('Authorization') || request.headers.has('X-Uniform-Admin-Token')) {
    return fail('Credential header rejected; its value was neither read nor logged.');
  }
  let body;
  try { body = await request.json(); } catch { return fail('Expected a JSON request body.'); }
  if (isStart) {
    if (!body || Object.keys(body).length !== 1 || !/^[a-f0-9]{64}$/.test(body.proof_hash)) {
      return fail('Start did not contain exactly one valid proof hash.');
    }
    if (fixture.requests.length >= MAX_ATTEMPTS) {
      return json({ error: 'Synthetic fixture limit reached (12 requests). Reload this page.' }, 429);
    }
    const number = ++fixture.starts;
    const current = {
      label: `#${number}`, id: `00000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}`,
      code: String(1234567 + (number - 1) * 7654321).padStart(8, '0'),
      proofHash: body.proof_hash, expires: new Date(Date.now() + fixture.ttl * 1000).toISOString(),
      prepared: false, approved: false, consumed: false, opens: 0, opened: 0, exchanges: 0,
      releaseStart: null,
    };
    fixture.requests.push(current);
    if (fixture.holdStart) {
      fixture.holdStart = false;
      return new Promise(resolve => {
        current.releaseStart = () => {
          current.releaseStart = null; current.prepared = true;
          resolve(json(metadata(current)));
          publish(`${current.label}: held start released.`);
        };
        publish(`${current.label}: start held. Cancel, start again, then release this older response.`);
      });
    }
    current.prepared = true;
    publish(`${current.label}: code prepared; browser calls so far: ${fixture.bridgeCalls}.`);
    return json(metadata(current));
  }
  fixture.exchanges++;
  const current = fixture.requests.find(item => item.id === match[1]);
  if (!current || !current.prepared) return fail('Exchange request ID was not prepared by this fixture.');
  current.exchanges++;
  if (!body || Object.keys(body).length !== 1 || !/^[a-fA-F0-9]{64}$/.test(body.proof)) {
    return fail('Exchange did not contain exactly one valid proof.');
  }
  const hold = fixture.holdExchange;
  fixture.holdExchange = false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.proof));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== current.proofHash) return fail('Exchange proof did not match the start hash.');
  fixture.proofChecks++;
  if (hold && fixture.heldExchanges.length < MAX_HELD) {
    return new Promise(resolve => {
      const held = { request: current, release: () => {
        fixture.heldExchanges = fixture.heldExchanges.filter(item => item !== held);
        resolve(exchangeResponse(current));
        publish(`${current.label}: held exchange released.`);
      } };
      fixture.heldExchanges.push(held);
      publish(`${current.label}: exchange held; a new attempt must still be able to poll.`);
    });
  }
  const response = exchangeResponse(current);
  publish();
  return response;
};

const createNativeChallenge = async () => {
  if (fixture.nativeChallenges.length >= MAX_ATTEMPTS) throw new Error('Synthetic challenge limit reached. Reload the fixture.');
  const number = fixture.nativeChallenges.length + 1;
  const challenge = {
    challenge_id: `10000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}`,
    client_id: SYNTHETIC_CLIENT, nonce: number.toString(16).padStart(64, '0'),
  };
  const current = { label: `N${number}`, challenge, state: 'challenge ready', release: null };
  fixture.nativeChallenges.push(current);
  if (fixture.holdChallenge) {
    fixture.holdChallenge = false;
    current.state = 'challenge held';
    return new Promise(resolve => {
      current.release = () => {
        current.release = null; current.state = 'challenge released'; resolve(challenge);
        publish(`${current.label}: held challenge released; a cancelled operation must ignore it.`);
      };
      publish(`${current.label}: challenge held before native picker; cancel and retry to test a late challenge.`);
    });
  }
  publish(`${current.label}: synthetic challenge created by explicit button click.`);
  return challenge;
};

const bridge = {
  onmessage: null,
  postMessage(value) {
    let message;
    try { message = JSON.parse(value); } catch { fixture.violations++; publish('Malformed native command.'); return; }
    const send = payload => bridge.onmessage?.({ data: JSON.stringify({ id: message.id, ...payload }) });
    const keys = Object.keys(message).sort().join(',');
    if (message.command === 'capabilities' && keys === 'command,id') {
      fixture.capabilityCalls++; send({ data: { google_sign_in: fixture.nativeSupported } });
      publish('Capability check only; native chooser has not been requested.'); return;
    }
    if (message.command === 'google_signin') {
      fixture.pickerCalls++;
      const current = fixture.nativeChallenges.find(item => item.challenge.nonce === message.nonce);
      if (!current || message.client_id !== SYNTHETIC_CLIENT || keys !== 'client_id,command,id,nonce') {
        fixture.violations++; send({ error: 'SYNTHETIC unexpected identity command fields' });
        publish('Native picker rejected unexpected command fields or an unknown synthetic challenge.'); return;
      }
      const outcome = fixture.nextPicker; fixture.nextPicker = 'credential';
      const reply = result => {
        current.state = result === 'credential' ? 'credential returned (contents hidden)' : 'native ' + result;
        const payload = result === 'credential' ? { data: { credential: SYNTHETIC_CREDENTIAL } } : { error: result };
        fixture.replayPicker = () => { send(payload); publish(`${current.label}: duplicate chooser reply replayed; no new callback is expected.`); };
        send(payload);
        publish(`${current.label}: synthetic native ${result}; credential contents are never logged.`);
      };
      if (outcome === 'hold' && fixture.heldPickers.length < MAX_HELD) {
        current.state = 'picker held';
        const held = { id: message.id, request: current, cancelled: false, reply: result => {
          fixture.heldPickers = fixture.heldPickers.filter(item => item !== held); reply(result);
        } };
        fixture.heldPickers.push(held);
        publish(`${current.label}: picker reply held; cancel to test request-ID correlation and a late reply.`);
      } else reply(outcome === 'hold' ? 'native-error' : outcome);
      return;
    }
    if (message.command === 'cancel_google_signin' && keys === 'command,id,request_id') {
      fixture.cancelCalls++;
      const held = fixture.heldPickers.find(item => item.id === message.request_id);
      if (held) { held.cancelled = true; held.request.state = 'cancelled; late reply available'; }
      else { fixture.violations++; publish('Cancellation did not match a held synthetic chooser.'); }
      send({ data: {} }); publish('Native cancellation references the original chooser message ID.'); return;
    }
    if (message.command === 'google_signout' && keys === 'command,id') { send({ data: {} }); publish('Synthetic native selection cleared.'); return; }
    fixture.bridgeCalls++;
    if (message.command === 'website' && keys === 'command,id') {
      send({ data: { opened: true } }); publish('Unsupported-APK browser fallback intercepted; no browser opened.'); return;
    }
    const current = fixture.requests.find(item => item.id === message.request_id);
    const reply = outcome => {
      if (outcome === 'opened') current.opened++;
      bridge.onmessage?.({ data: JSON.stringify({
        id: message.id,
        ...(outcome === 'native-error' ? { error: 'SYNTHETIC native failure' } : { data: { opened: outcome === 'opened' } }),
      }) });
      publish(`${current.label}: native reply ${outcome}; acknowledgement does not approve login.`);
    };
    if (!current?.prepared || message.command !== 'signin' || typeof message.id !== 'string'
      || Object.keys(message).sort().join(',') !== 'command,id,request_id') {
      fixture.violations++;
      bridge.onmessage?.({ data: JSON.stringify({ id: message.id, error: 'SYNTHETIC unexpected native command' }) });
      publish('Native command rejected: expected only signin, message ID and prepared request ID.');
      return;
    }
    current.opens++;
    const outcome = fixture.nextBridge;
    fixture.nextBridge = 'opened';
    if (outcome === 'hold' && fixture.heldBridges.length < MAX_HELD) {
      const held = { request: current, reply: result => {
        fixture.heldBridges = fixture.heldBridges.filter(item => item !== held);
        reply(result);
      } };
      fixture.heldBridges.push(held);
      publish(`${current.label}: browser command held (real helper timeout: 15 seconds).`);
    } else reply(outcome === 'hold' ? 'native-error' : outcome);
  },
};
window.FoopeApp = bridge;

const change = (key, value) => { fixture[key] = value; publish(); };
const onBusyChange = busy => { fixture.busy = busy; publish(); };
const onNativeBusyChange = busy => { fixture.nativeBusy = busy; publish(); };
const onNativeCredential = request => {
  fixture.credentialCallbacks++;
  fixture.lastChallenge = request.challenge_id;
  publish('Native onCredential callback received a synthetic challenge. Credential contents are not inspected, displayed or stored.');
};
const onSignedIn = session => {
  fixture.signedIn++;
  fixture.lastUser = `${session.name} (${session.userId})`;
  publish('onSignedIn received the synthetic user. Session token is not displayed or persisted.');
};
const approve = request => {
  request.approved = true;
  publish(`${request.label}: explicitly approved by fixture control.`);
  window.dispatchEvent(new Event('focus'));
};

function Fixture() {
  const [, refresh] = useState(0);
  useEffect(() => {
    const sync = () => refresh(value => value + 1);
    window.addEventListener(UPDATE, sync);
    sync(); // Include a child's synchronous capability reply during its mount effect.
    return () => window.removeEventListener(UPDATE, sync);
  }, []);
  return <main>
    <aside className="notice"><strong>SYNTHETIC TEST ONLY — native selection and legacy APK compatibility.</strong><br />
      Actual NativeGoogleIdentityButton and AndroidSignIn components; fake native bridge and in-memory API responses. No browser is opened,
      no Google or real API is contacted, and no storage credentials are read or written. All displayed codes and users are fictional.
    </aside>
    <h1>Android Google sign-in diagnostics</h1>
    <p className="muted">At most 12 synthetic requests per flow and 32 log entries are retained.
      <a href="./android-signin.html">Reload to reset</a> · <a href="./android-signin.html?native=unsupported">Reload with unsupported native capability</a>.</p>
    <div className="layout">
      <section className="panel" aria-label="Actual native Google identity button">
        <h2>Actual native selection button</h2>
        <p>Only capability detection runs automatically. Challenge and chooser counts must remain zero until an explicit click.</p>
        <NativeGoogleIdentityButton clientId={SYNTHETIC_CLIENT} createChallenge={createNativeChallenge}
          onCredential={onNativeCredential} onBusyChange={onNativeBusyChange} />
        <p className="muted">The Android chooser is simulated. This fixture never loads Google's SDK or verifies an identity with a server.</p>
      </section>
      <section className="panel" aria-label="Synthetic native picker controls">
        <h2>Native fixture controls</h2>
        <div className="controls">
          <label>Next chooser reply <select value={fixture.nextPicker} onChange={event => change('nextPicker', event.target.value)}>
            <option value="credential">synthetic credential (hidden)</option><option value="cancelled">native user cancellation</option>
            <option value="native-error">native error</option><option value="hold">hold reply</option>
          </select></label>
          <label><input type="checkbox" checked={fixture.holdChallenge} onChange={event => change('holdChallenge', event.target.checked)} />Hold next challenge</label>
          <button type="button" disabled={!fixture.replayPicker} onClick={() => fixture.replayPicker?.()}>Replay last chooser reply</button>
        </div>
        <div className="metrics">{[
          ['Capability checks', fixture.capabilityCalls], ['Synthetic challenges', fixture.nativeChallenges.length],
          ['Chooser commands', fixture.pickerCalls], ['Chooser cancellations', fixture.cancelCalls],
          ['Credential callbacks', fixture.credentialCallbacks], ['Native busy', fixture.nativeBusy ? 'yes' : 'no'],
        ].map(([label, value]) => <div className="metric" key={label}>{label}<output aria-label={label}>{value}</output></div>)}</div>
        <p>Capability: {fixture.nativeSupported ? 'supported' : 'unsupported'} · Last delivered challenge:
          {' '}<output aria-label="Last native challenge">{fixture.lastChallenge || 'none'}</output></p>
        {fixture.nativeChallenges.filter(current => current.release).map(current => <div className="pending" key={current.challenge.challenge_id}>
          {current.label}: challenge held
          <div className="controls"><button type="button" onClick={() => current.release?.()}>Release challenge {current.label}</button></div>
        </div>)}
        {fixture.heldPickers.map(held => <div className="pending" key={held.id}>
          {held.request.label}: chooser reply held {held.cancelled ? '(cancelled; deliberately deliver a late reply)' : ''}
          <div className="controls">
            <button type="button" onClick={() => held.reply('credential')}>Return hidden credential {held.request.label}</button>
            <button type="button" onClick={() => held.reply('native-error')}>Return native error {held.request.label}</button>
          </div>
        </div>)}
        <ol className="scenarios">
          <li>After load: Capability checks = 1, challenges = 0, chooser commands = 0, credential callbacks = 0.</li>
          <li>Click the actual native button: challenge and chooser each increase once, and Credential callbacks becomes 1; no credential content appears.</li>
          <li>Select native error or user cancellation and click. An error appears; retry with a synthetic credential and the callback count increases once.</li>
          <li>Hold next challenge, click, cancel, retry. Release the older challenge: it must not open a chooser or deliver a callback.</li>
          <li>Hold a chooser reply, click, cancel, then retry. Release the older credential or error: the latest state and callback count must not change.</li>
          <li>After success, replay the last chooser reply. Credential callbacks must remain unchanged. Clicking the actual button again creates a fresh challenge and chooser request.</li>
        </ol>
      </section>
    </div>
    <h2>Legacy APK handoff</h2>
    <div className="layout">
      <section className="panel" aria-label="Actual legacy AndroidSignIn component">
        <h2>Actual component</h2>
        <AndroidSignIn onSignedIn={onSignedIn} onBusyChange={onBusyChange} />
      </section>
      <section className="panel" aria-label="Synthetic diagnostic controls">
        <h2>Fixture controls</h2>
        <div className="controls">
          <label>Next native reply <select value={fixture.nextBridge} onChange={event => change('nextBridge', event.target.value)}>
            <option value="opened">opened: true</option><option value="not-opened">opened: false</option>
            <option value="native-error">native error</option><option value="hold">hold reply</option>
          </select></label>
          <label>New request expiry <select value={fixture.ttl} onChange={event => change('ttl', Number(event.target.value))}>
            <option value={300}>5 minutes</option><option value={8}>8 seconds (expiry test)</option>
          </select></label>
        </div>
        <div className="controls">
          <label><input type="checkbox" checked={fixture.holdStart} onChange={event => change('holdStart', event.target.checked)} />Hold next start</label>
          <label><input type="checkbox" checked={fixture.holdExchange} onChange={event => change('holdExchange', event.target.checked)} />Hold next exchange</label>
          <button type="button" onClick={() => window.dispatchEvent(new Event('focus'))}>Simulate app return / poll</button>
        </div>
        <p className="muted">Native outcome and hold toggles apply once. Reply to held native calls within 15 seconds
          to test stale replies, or leave them held to test the real helper timeout. Approval requires an opened acknowledgement.</p>
        <div className="metrics">
          {[
            ['Start calls', fixture.starts], ['Browser commands', fixture.bridgeCalls],
            ['Exchange calls', fixture.exchanges], ['Proof matches', fixture.proofChecks],
            ['onSignedIn', fixture.signedIn], ['Violations', fixture.violations],
            ['Blocked fetches', fixture.blockedFetches], ['Component busy', fixture.busy ? 'yes' : 'no'],
          ].map(([label, value]) => <div className="metric" key={label}>{label}<output aria-label={label}>{value}</output></div>)}
        </div>
        <p>Last sign-in: <output aria-label="Last synthetic sign-in">{fixture.lastUser || 'none'}</output></p>
        {fixture.requests.filter(request => request.releaseStart).map(request => <div className="pending" key={request.id}>
          {request.label}: held start
          <div className="controls"><button type="button" onClick={() => request.releaseStart?.()}>Release start {request.label}</button></div>
        </div>)}
        {fixture.heldBridges.map((held, index) => <div className="pending" key={held.request.id + ':' + index}>
          {held.request.label}: held native reply
          <div className="controls">
            <button type="button" onClick={() => held.reply('opened')}>Reply opened: true {held.request.label}</button>
            <button type="button" onClick={() => held.reply('not-opened')}>Reply opened: false {held.request.label}</button>
            <button type="button" onClick={() => held.reply('native-error')}>Reply native error {held.request.label}</button>
          </div>
        </div>)}
        {fixture.heldExchanges.map(held => <div className="pending" key={held.request.id}>
          {held.request.label}: held exchange
          <div className="controls"><button type="button" onClick={held.release}>Release exchange {held.request.label}</button></div>
        </div>)}
      </section>
    </div>
    <section className="panel" aria-label="Synthetic requests">
      <h2>Synthetic request ledger</h2>
      <p>Each browser command must use the same request ID as its prepared code. Counters never reveal proofs or tokens.</p>
      <div className="table-scroll"><table>
        <thead><tr><th scope="col">Request ID</th><th scope="col">8-digit code</th><th scope="col">Open sent / acknowledged</th><th scope="col">Exchanges</th><th scope="col">State / explicit approval</th></tr></thead>
        <tbody>{fixture.requests.length ? fixture.requests.map(request => <tr key={request.id}>
          <td>{request.label}<code>{request.id}</code></td><td><code>{request.code}</code></td>
          <td>{request.opens} / {request.opened}</td><td>{request.exchanges}</td>
          <td>{request.consumed ? 'consumed' : request.approved ? 'approved' : request.prepared ? 'prepared' : 'start held'}
            <br /><span className="muted">Expires {request.expires.slice(11, 19)} UTC</span>
            <button type="button" disabled={!request.opened || request.approved || Date.now() >= Date.parse(request.expires)} onClick={() => approve(request)}>Approve synthetic {request.label}</button>
          </td>
        </tr>) : <tr><td colSpan={5}>No requests. Start using the actual component above.</td></tr>}</tbody>
      </table></div>
    </section>
    <section className="panel" style={{ marginTop: 18 }}>
      <h2>Manual scenarios</h2>
      <ol className="scenarios">
        <li><strong>Prepare, then explicitly open:</strong> start in the component. An eight-digit code appears while Browser commands stays 0.
          Press its Google continuation button. Only that request's open count becomes 1; onSignedIn remains 0.</li>
        <li><strong>Native failure and retry:</strong> set next reply to opened: false (or native error), then press continuation.
          The component shows an error and retains its code. Retry with opened: true: the error clears, the same request has two opens, and no new start occurs.</li>
        <li><strong>Held bridge / cancel / new start:</strong> choose hold reply, open, cancel in the component, and start again.
          Release the older native reply as an error. The latest code and error state stay unchanged. Open the latest request normally.</li>
        <li><strong>Late start:</strong> hold next start, start, cancel, then start again. Release the first held start.
          The newer code remains visible and neither start opens a browser automatically.</li>
        <li><strong>Explicit approval:</strong> after a successful open, press that row's Approve synthetic button.
          Polling completes onSignedIn exactly once; the component clears its code and busy state. No session is persisted.</li>
        <li><strong>Polling ownership:</strong> hold next exchange and simulate app return; cancel and start another request.
          The new row must gain exchanges while the older one is still held. Open and approve the new request, then release the old exchange; no extra sign-in or stale error appears.</li>
        <li><strong>Expiry:</strong> choose eight seconds before starting. Keep the page visible and wait for polling, or simulate app return after eight seconds.
          The component reports expiry, clears its code, and enables a fresh start.</li>
      </ol>
      <h2>Recent synthetic events</h2>
      <ol className="events" reversed>{fixture.events.map(event => <li key={event.id} value={event.id}>{event.message}</li>)}</ol>
    </section>
  </main>;
}

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
createRoot(document.getElementById('root')).render(local ? <Fixture /> : <main>
  <aside className="notice">SYNTHETIC TEST ONLY. Open this Vite fixture on localhost; hosted execution is disabled.</aside>
</main>);
