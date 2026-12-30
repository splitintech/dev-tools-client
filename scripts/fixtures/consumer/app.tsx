import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { type VerificationLauncherProps, VerificationLauncher } from '@splitin/dev-tools-client/launcher';
import { OperationsConsole } from '@splitin/dev-tools-client/operations';
import { RetryButton } from '@splitin/dev-tools-client/retry';
import { defineProviderManifest, isCanonicalStatus, isPackageCode } from '@splitin/dev-tools-client/sdk';
import { VerificationStatus } from '@splitin/dev-tools-client/status';
import { STATUS_CONTRACT_VERSION, type VerificationStatusEnvelope } from '@splitin/dev-tools-client/web';
import { defineProviderManifest as defineHostManifest } from '@splitin/verification-adapter-sdk';
import '@splitin/dev-tools-client/styles.css';

if (typeof OperationsConsole !== 'function' || typeof defineHostManifest !== 'function' ||
    typeof defineProviderManifest !== 'function' || defineHostManifest === defineProviderManifest) {
  throw new Error('The host SDK and facade SDK must resolve independently');
}

const caseId = new URLSearchParams(location.search).get('case') ?? 'case-review';
const casePath = '/api/cases/' + encodeURIComponent(caseId);

class HostResponseError extends Error {
  constructor(readonly status: number) {
    super('The host returned HTTP ' + status);
  }
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
  if (!response.ok) throw new HostResponseError(response.status);
  return response.json();
}

async function readEnvelope(path: string, init?: RequestInit): Promise<VerificationStatusEnvelope> {
  const envelope = await request(path, init);
  if (envelope.contractVersion !== STATUS_CONTRACT_VERSION || !isCanonicalStatus(envelope.status) ||
      !isPackageCode(envelope.packageCode)) {
    throw new Error('Unexpected status contract');
  }
  return envelope;
}

function App() {
  const [session, setSession] = useState<VerificationStatusEnvelope | null>(null);
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [problem, setProblem] = useState<number | null>(null);

  function handleFailure(error: unknown) {
    setProblem(error instanceof HostResponseError ? error.status : 500);
    setSession(null);
    setOpen(false);
  }

  useEffect(() => {
    void readEnvelope(casePath).then(setSession, handleFailure);
  }, []);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await request('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
      });
      setSession(await readEnvelope(casePath));
      setProblem(null);
    } catch (error) {
      handleFailure(error);
    }
  }

  async function refresh() {
    try {
      return await readEnvelope(casePath);
    } catch (error) {
      handleFailure(error);
      return false;
    }
  }

  function retryResult(current: VerificationStatusEnvelope) {
    return readEnvelope(casePath + '/retry', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'retry-' + current.attemptId },
    });
  }

  function launcherRetry(current: VerificationStatusEnvelope): VerificationLauncherProps['retry'] {
    return async () => {
      try {
        return await retryResult(current);
      } catch (error) {
        handleFailure(error);
        // The host closes the launcher and discards this already-known envelope.
        return current;
      }
    };
  }

  function applyResult(updated: VerificationStatusEnvelope) {
    setSession(current => current ? updated : null);
  }

  async function retryOnPage(current: VerificationStatusEnvelope) {
    setRetrying(true);
    try {
      applyResult(await retryResult(current));
    } catch (error) {
      handleFailure(error);
    } finally {
      setRetrying(false);
    }
  }

  if (problem === 401) {
    return (
      <form onSubmit={signIn}>
        <h1>Sign in to view verification</h1>
        <label>Account <input name="account" required /></label>
        <label>Password <input name="password" type="password" required /></label>
        <button>Sign in</button>
      </form>
    );
  }
  if (problem === 404) return <h1>Case unavailable</h1>;
  if (problem) return <h1>Verification request failed</h1>;
  if (!session) return <p>Loading verification</p>;

  return (
    <>
      <VerificationStatus envelope={session} />
      <button onClick={() => setOpen(true)}>Open verification</button>
      {!open && (
        <RetryButton disabled={!session.canRetry} busy={retrying} onClick={() => void retryOnPage(session)} />
      )}
      <VerificationLauncher
        open={open}
        session={session}
        onOpenChange={setOpen}
        onSessionChange={applyResult}
        onStatusRefresh={refresh}
        retry={launcherRetry(session)}
      />
    </>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
