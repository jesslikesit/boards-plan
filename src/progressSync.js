const ID_LISTS = new Set(["preCompleted", "videosDone", "sketchyDone", "lessonsAdded", "cardsAdded"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function own(object, key) {
  return object && Object.hasOwn(object, key) ? object[key] : undefined;
}

export function sameProgress(left, right) {
  if (left === right) return true;
  if (!(isRecord(left) && isRecord(right)) && !(Array.isArray(left) && Array.isArray(right))) {
    return false;
  }
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every(key => Object.hasOwn(right, key) && sameProgress(left[key], right[key]));
}

function mergeFields(base, local, remote, mergeValue) {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const entries = [];
  for (const key of keys) {
    const value = mergeValue(own(base, key), own(local, key), own(remote, key), key);
    if (value !== undefined) entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}

function mergeValue(base, local, remote, field) {
  if (sameProgress(local, base)) return remote;
  if (sameProgress(remote, base) || sameProgress(local, remote)) return local;
  if (isRecord(local) && isRecord(remote)) return mergeFields(base, local, remote, mergeValue);
  if (Array.isArray(local) && Array.isArray(remote)) {
    if (ID_LISTS.has(field)) {
      const previous = new Set(base ?? []);
      const localIds = new Set(local);
      const remoteIds = new Set(remote);
      return [...new Set([...remote, ...local])].filter(
        id => !previous.has(id) || (localIds.has(id) && remoteIds.has(id)),
      );
    }
    if (field === "notes") {
      const byId = notes => Object.fromEntries((notes ?? []).map(note => [note.id, note]));
      return Object.values(mergeFields(byId(base), byId(local), byId(remote), mergeValue))
        .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))
          || String(b.id).localeCompare(String(a.id)));
    }
  }
  // A device with an unsent change wins if both devices changed the same field.
  return local;
}

export function mergeProgress(base, local, remote) {
  return mergeValue(base, local, remote);
}

const endpoint = "/api/sync";

async function request(code, method, data) {
  const body = data && JSON.stringify(data);
  const response = await fetch(endpoint, {
    method,
    headers: {
      Authorization: "Bearer " + code,
      ...(data && { "Content-Type": "application/json" }),
    },
    // Let an upload finish when the phone backgrounds or closes this tab.
    // Browsers limit keepalive bodies to 64 KiB across outstanding requests.
    ...(body && { body, keepalive: new Blob([body]).size <= 65536 }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => null);
  if (response.status === 409) return null;
  if (!response.ok || !result) {
    const error = new Error(result?.error || "Sync is unavailable on this site.");
    error.status = response.status;
    throw error;
  }
  return result;
}

export async function exchangeProgress(code, local, base, revision) {
  // The server only accepts a write if no other device has advanced the revision.
  // A conflict or an older client without a saved revision needs a fresh read.
  if (base && revision > 0 && !sameProgress(local, base)) {
    const saved = await request(code, "PUT", { revision, progress: local });
    if (saved) return { progress: local, revision: saved.revision };
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const remote = await request(code, "GET");
    // Keep the cloud settings when adding a new device, while bringing over any
    // progress that was already logged on that device.
    const merged = !remote.progress ? local : base
      ? mergeProgress(base, local, remote.progress)
      : { ...mergeProgress({}, local, remote.progress), settings: remote.progress.settings };
    if (sameProgress(remote.progress, merged)) return remote;
    const saved = await request(code, "PUT", { revision: remote.revision, progress: merged });
    if (saved) return { progress: merged, revision: saved.revision };
  }
  throw new Error("Progress is changing on another device. Sync will retry.");
}
