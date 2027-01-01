import { useCallback, useEffect, useRef, useState } from "react";
import { exchangeProgress, mergeProgress, sameProgress } from "./progressSync.js";

export function useProgressSync(model, setModel) {
  const latest = useRef(model);
  const inFlight = useRef(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = window.isSecureContext && !window.Capacitor?.isNativePlatform?.();
  const connected = enabled && !!model?.sync?.code;
  const pending = connected && !sameProgress(model.progress, model.sync.base);

  useEffect(() => { latest.current = model; }, [model]);

  function connect(code) {
    // Persist the code in the device's sync metadata, even if setup is pending.
    // Only the progress object is included in uploads and exported backups.
    setMessage("");
    setModel(current => ({ ...current, sync: { ...current.sync, code } }));
  }

  const syncNow = useCallback(async () => {
    const snapshot = latest.current;
    const code = snapshot?.sync?.code;
    if (!enabled || !snapshot || !code || inFlight.current) return false;

    inFlight.current = true;
    setBusy(true);
    try {
      const { progress: cloud, revision } = await exchangeProgress(
        code, snapshot.progress, snapshot.sync?.base, snapshot.sync?.revision,
      );
      setModel(current => {
        const progress = mergeProgress(snapshot.progress, current.progress, cloud);
        if (current === snapshot && current.sync?.code === code && current.sync.revision === revision
          && sameProgress(progress, current.progress) && sameProgress(cloud, current.sync.base)) {
          return current;
        }
        return { progress, sync: { code, base: cloud, revision } };
      });
      setMessage("Synced");
      return true;
    } catch (error) {
      // Pause polling a rejected saved code and keep the last synced baseline.
      if (error.status === 401) {
        setModel(current => ({ ...current, sync: { ...current.sync, code: null } }));
      }
      const detail = error instanceof TypeError || error.name === "TimeoutError"
        ? "Can’t reach sync right now."
        : error.message;
      setMessage(detail + " Progress stays on this device.");
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [enabled, setModel]);

  useEffect(() => {
    if (pending) syncNow();
  }, [pending, model, syncNow]);

  useEffect(() => {
    if (!connected) return;
    const refresh = () => {
      if (document.visibilityState === "visible") syncNow();
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [connected, syncNow]);

  function disconnect() {
    if (inFlight.current) return;
    setModel(current => ({ progress: current.progress, sync: null }));
    setMessage("");
  }

  let status = "Off";
  if (busy) status = "Syncing…";
  else if (message && message !== "Synced") status = "Needs attention";
  else if (pending) status = "Changes pending";
  else if (connected) status = message || "Checking…";

  return { enabled, connected, message, status, busy, connect, syncNow, disconnect };
}

export default function ProgressSync({ sync }) {
  const [code, setCode] = useState("");
  if (!sync.enabled) return null;

  return (
    <details className="jp-sync">
      <summary>Sync progress · {sync.status}</summary>
      {sync.connected ? (
        <div className="jp-row">
          <button type="button" disabled={sync.busy} onClick={() => sync.syncNow()}>Sync now</button>
          <button type="button" disabled={sync.busy} onClick={sync.disconnect}>Disconnect this device</button>
        </div>
      ) : (
        <form onSubmit={event => {
          event.preventDefault();
          sync.connect(code.trim());
          setCode("");
        }}>
          <p>This device will remember your sync code.</p>
          <label htmlFor="progress-sync-code">Sync code</label>
          <input id="progress-sync-code" type="password" value={code} onChange={event => setCode(event.target.value.trim())}
            autoCapitalize="none" autoComplete="off" spellCheck={false} required minLength={6} maxLength={12} pattern="[A-Za-z0-9_\-]{6,12}" />
          <button type="submit" disabled={!code.trim() || sync.busy}>Connect</button>
        </form>
      )}
      <small role="status">{sync.busy ? "Syncing…" : sync.message}</small>
    </details>
  );
}
