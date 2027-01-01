import { useCallback, useEffect, useRef, useState } from "react";
import { exchangeProgress, mergeProgress, sameProgress } from "./progressSync.js";

export function useProgressSync(model, setModel) {
  const latest = useRef(model);
  const inFlight = useRef(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = window.isSecureContext && !window.Capacitor?.isNativePlatform?.();
  const [needsCode, setNeedsCode] = useState(false);
  const connected = enabled && !!model?.sync && !needsCode;
  const pending = connected && !sameProgress(model.progress, model.sync.base);

  useEffect(() => { latest.current = model; }, [model]);

  const syncNow = useCallback(async (newCode) => {
    const snapshot = latest.current;
    const code = newCode ?? snapshot?.sync?.code;
    if (!enabled || !snapshot || !code || inFlight.current || (needsCode && !newCode)) return false;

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
      setNeedsCode(false);
      setMessage("Synced");
      return true;
    } catch (error) {
      // Pause polling a rejected saved code and keep the last synced baseline.
      if (error.status === 401) setNeedsCode(true);
      const detail = error instanceof TypeError || error.name === "TimeoutError"
        ? "Can’t reach sync right now."
        : error.message;
      setMessage(detail + " Progress stays on this device.");
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [enabled, setModel, needsCode]);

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

  return { enabled, connected, message, status, busy, syncNow, disconnect };
}

export default function ProgressSync({ sync }) {
  const [code, setCode] = useState("");
  const valid = /^[A-Za-z0-9_-]{6,128}$/.test(code.trim());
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
        <form onSubmit={async event => {
          event.preventDefault();
          if (valid && await sync.syncNow(code.trim())) setCode("");
        }}>
          <p>Enter the code set in Cloudflare on both devices. Six characters is enough.</p>
          <label htmlFor="progress-sync-code">Sync code</label>
          <input id="progress-sync-code" type="password" value={code} onChange={event => setCode(event.target.value)}
            autoCapitalize="none" autoComplete="off" spellCheck={false} />
          {code && !valid && <small>Use 6–128 letters, numbers, hyphens or underscores.</small>}
          <button type="submit" disabled={!valid || sync.busy}>Connect</button>
        </form>
      )}
      <small role="status">{sync.busy ? "Syncing…" : sync.message}</small>
    </details>
  );
}
