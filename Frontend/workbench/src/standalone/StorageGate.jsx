import LoadingScreen from './LoadingScreen';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { setDeviceKeyOverride } from '../modules/uncertainty/utils/deviceKey';
import { listTitle, storageDisplayTitle, CONTAINERS, sharePointInstrumentOwnerKey } from './sharepoint/spStore';

/**
 * Blocks the tool until its SharePoint containers exist.
 *
 * Without this the app mounts, every request 404s, and the user sees an empty
 * session list with no indication that anything is wrong — which looks
 * identical to "no sessions yet". Checking up front turns a silent misconfig
 * into a single actionable button.
 */
export default function StorageGate({ store, startupError, children }) {
  const [state, setState] = useState({ phase: 'checking' });
  const clearOwnerOverrideRef = useRef(null);

  const check = useCallback(async () => {
    setState({ phase: 'checking' });
    try {
      if (startupError) throw startupError;
      // SharePoint is the login provider for this static build. Resolve the
      // current Microsoft 365 user before mounting any session data so an
      // unauthenticated page can never fall through as an apparently empty
      // workspace.
      const user = await store.currentUser();
      clearOwnerOverrideRef.current?.();
      clearOwnerOverrideRef.current = setDeviceKeyOverride(
        sharePointInstrumentOwnerKey(user),
      );
      // Each check is up to four round trips on a site whose lists use their
      // display names. The containers are independent, so check them together.
      const found = await Promise.all(CONTAINERS.map(container =>
        store.listExists(listTitle(store.prefix, container.key))));
      const missing = CONTAINERS.filter((_, index) => !found[index])
        .map(container => storageDisplayTitle(store.prefix, container.key));
      if (!missing.length) {
        try { await store.ensureInstrumentSecurity(); }
        catch (error) {
          setState({ phase: 'needs-setup', missing, repairMessage: error.message });
          return;
        }
      }
      setState(missing.length ? { phase: 'needs-setup', missing } : { phase: 'ready' });
    } catch (error) {
      setState({ phase: 'error', message: error.message });
    }
  }, [store, startupError]);

  useEffect(() => {
    check();
    return () => clearOwnerOverrideRef.current?.();
  }, [check]);

  const provision = useCallback(async () => {
    setState({ phase: 'provisioning' });
    try {
      const result = await store.provision();
      await store.ensureInstrumentSecurity();
      if (await store.canManageStorage?.()) await store.organizeStorage();
      setState({ phase: 'ready', justProvisioned: !result.alreadyProvisioned });
    } catch (error) {
      setState({ phase: 'error', message: error.message });
    }
  }, [store]);

  if (state.phase === 'ready') return children;
  if (state.phase === 'checking' || state.phase === 'provisioning') return <LoadingScreen/>;

  return (
    <div className="sp-gate" role="status" aria-live="polite">
      <div className="sp-gate-card">
        <h1>Uncertalytics</h1>



        {state.phase === 'needs-setup' && (
          <>
            {state.repairMessage ? <p>{state.repairMessage}</p> : <p>
              This site is not set up yet. The tool needs {state.missing.length} SharePoint
              {state.missing.length === 1 ? ' container' : ' containers'} to store sessions,
              instruments, and equations:
            </p>}
            <ul>
              {state.missing.map((title) => (
                <li key={title}>
                  <code>{title}</code>
                </li>
              ))}
            </ul>
            <button type="button" className="sp-gate-button" onClick={provision}>
              {state.repairMessage ? 'Finish instrument setup' : 'Create them now'}
            </button>
            <p className="sp-gate-note">
              A site owner can run setup to apply instrument access settings and migrate existing shared instruments.
            </p>
          </>
        )}

        {state.phase === 'error' && (
          <>
            <p className="sp-gate-error">{state.message}</p>
            <button type="button" className="sp-gate-button" onClick={check}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
