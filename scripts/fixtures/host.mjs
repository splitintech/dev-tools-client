import { randomUUID } from 'node:crypto';
import { once, EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const contractVersion = '1.0.0';
const sessionCookie = 'verification_fixture_session';
const accounts = { owner: randomUUID(), other: randomUUID() };
const files = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function json(response, status, data, headers) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(data));
}

function makeCase(attemptId, status, expiresAt = null) {
  return {
    owner: 'owner',
    idempotentResults: new Map(),
    envelope: {
      contractVersion,
      attemptId,
      packageCode: 'business_kyb',
      status,
      presentation: 'none',
      launch: null,
      launcherKey: null,
      providerDisclosure: null,
      safeErrorCode: null,
      retryAfter: null,
      supportPath: null,
      expiresAt,
      canResume: false,
      canRetry: status === 'failed',
      continuation: null,
    },
  };
}

// The browser can only call the authenticated host endpoints. State transitions and
// the retry gate are controlled by the test process through the returned fixture.
export async function startHost(directory) {
  const sessions = new Map();
  const retryRequests = new EventEmitter();
  let retryGate;
  let now = Date.now();
  let retryDecisions = 0;
  const review = makeCase('attempt-review-1', 'manual_review_required');
  const expiring = makeCase('attempt-expiring-1', 'manual_review_required', new Date(now + 60_000).toISOString());
  const cases = new Map([['case-review', review], ['case-expiring', expiring]]);

  function decide(record, status) {
    record.envelope = { ...record.envelope, status, canRetry: status === 'failed' };
  }

  async function route(request, response) {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (request.method === 'POST' && pathname === '/api/login') {
      let body = '';
      for await (const chunk of request) body += chunk;
      const { account, password } = JSON.parse(body);
      if (!Object.hasOwn(accounts, account) || accounts[account] !== password) {
        return json(response, 401, { error: 'authentication_required' });
      }
      const token = randomUUID();
      sessions.set(token, { account, expiresAt: now + 15 * 60_000 });
      return json(response, 200, { signedIn: true }, {
        'Set-Cookie': sessionCookie + '=' + token + '; HttpOnly; SameSite=Strict; Path=/',
      });
    }

    const match = pathname.match(/^\/api\/cases\/([\w-]+)(\/retry)?$/);
    if (match) {
      const token = request.headers.cookie?.split('; ').find(cookie => cookie.startsWith(sessionCookie + '='))
        ?.slice(sessionCookie.length + 1);
      const session = sessions.get(token);
      if (!session || session.expiresAt <= now) {
        return json(response, 401, { error: 'authentication_required' });
      }
      const record = cases.get(match[1]);
      if (!record || record.owner !== session.account) {
        return json(response, 404, { error: 'case_unavailable' });
      }
      if (record.envelope.expiresAt && Date.parse(record.envelope.expiresAt) <= now) {
        decide(record, 'expired');
      }
      if (request.method === 'GET' && !match[2]) return json(response, 200, record.envelope);
      if (request.method === 'POST' && match[2]) {
        const key = request.headers['idempotency-key'];
        if (!key) return json(response, 400, { error: 'idempotency_key_required' });
        retryRequests.emit('received', key);
        await retryGate;
        if (record.idempotentResults.has(key)) return json(response, 200, record.idempotentResults.get(key));
        if (!record.envelope.canRetry) return json(response, 409, { error: 'retry_not_allowed' });
        retryDecisions++;
        record.envelope = { ...record.envelope, attemptId: 'attempt-review-2', status: 'processing', canRetry: false };
        record.idempotentResults.set(key, record.envelope);
        return json(response, 200, record.envelope);
      }
      return json(response, 405, { error: 'method_not_allowed' });
    }

    const file = resolve(directory, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(directory + sep) || !files[extname(file)]) {
      return json(response, 404, { error: 'file_unavailable' });
    }
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': files[extname(file)] });
      response.end(body);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      json(response, 404, { error: 'file_unavailable' });
    }
  }

  const server = createServer((request, response) => {
    route(request, response).catch(error => {
      console.error(error);
      json(response, 500, { error: 'fixture_failure' });
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    password: account => accounts[account],
    decide: status => decide(review, status),
    advance: milliseconds => { now += milliseconds; },
    expireSession: account => {
      for (const session of sessions.values()) {
        if (session.account === account) session.expiresAt = now;
      }
    },
    holdRetries: () => {
      const { promise, resolve } = Promise.withResolvers();
      retryGate = promise;
      return resolve;
    },
    nextRetry: () => once(retryRequests, 'received', { signal: AbortSignal.timeout(10_000) }),
    retryDecisions: () => retryDecisions,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
