import { onRequest } from "../functions/api/sync.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { exchangeProgress, mergeProgress, sameProgress } from "../src/progressSync.js";

test("two devices can finish different activities on the same new day", () => {
  const local = { days: { "2027-01-01": { videosDone: ["video"], practice: { cards: true } } } };
  const remote = { days: { "2027-01-01": { videosDone: ["clip"], questionsDone: 10 } } };
  assert.deepEqual(mergeProgress({ days: {} }, local, remote), {
    days: { "2027-01-01": { videosDone: ["clip", "video"], practice: { cards: true }, questionsDone: 10 } },
  });
});

test("an undo survives a concurrent completion and a deleted flag stays deleted", () => {
  const base = { preCompleted: ["old"], flags: { video: { title: "Review" } } };
  const local = { preCompleted: [], flags: {} };
  const remote = { preCompleted: ["old", "new"], flags: { ...base.flags, clip: { title: "Later" } } };
  assert.deepEqual(mergeProgress(base, local, remote), {
    preCompleted: ["new"], flags: { clip: { title: "Later" } },
  });
});

test("a refresh combines distinct dates and respects a concurrently removed note", () => {
  const note = { id: "n1", date: "2027-01-01", text: "Old" };
  const newNote = { id: "n2", date: "2027-01-02", text: "New" };
  const base = { days: {}, notes: [note] };
  const local = { days: { "2027-01-01": { questionsDone: 2 } }, notes: [] };
  const remote = { days: { "2027-01-02": { questionsDone: 3 } }, notes: [newNote, note] };
  assert.deepEqual(mergeProgress(base, local, remote), {
    days: { ...local.days, ...remote.days }, notes: [newNote],
  });
});

test("equivalent progress ignores object key order but respects schedule order", () => {
  assert.equal(sameProgress({ questions: 3, cards: true }, { cards: true, questions: 3 }), true);
  assert.equal(sameProgress({ sectionOrder: ["a", "b"] }, { sectionOrder: ["b", "a"] }), false);
});

test("small edits upload in one background-safe request", async t => {
  const local = { flags: { topic: true } };
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/sync");
    assert.equal(options.method, "PUT");
    assert.equal(options.keepalive, true);
    assert.deepEqual(JSON.parse(options.body), { progress: local, revision: 4 });
    return Response.json({ revision: 5 });
  });
  const result = await exchangeProgress("test", local, { flags: {} }, 4);
  assert.deepEqual(result, { progress: local, revision: 5 });
  assert.equal(fetch.mock.callCount(), 1);
});

test("a stale direct upload merges other device changes before retrying", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(options.method);
    if (requests.length === 1) return Response.json({}, { status: 409 });
    if (options.method === "GET") {
      return Response.json({ revision: 3, progress: { flags: { desktop: true } } });
    }
    assert.deepEqual(JSON.parse(options.body), {
      revision: 3, progress: { flags: { phone: true, desktop: true } },
    });
    return Response.json({ revision: 4 });
  });
  const result = await exchangeProgress("test", { flags: { phone: true } }, { flags: {} }, 2);
  assert.deepEqual(requests, ["PUT", "GET", "PUT"]);
  assert.equal(result.revision, 4);
});

test("Cloudflare accepts sync codes from 6 through 12 characters", async () => {
  for (const [length, status] of [[5, 503], [6, 401], [12, 401], [13, 503]]) {
    // Without credentials, valid configuration reaches the sign-in check.
    const response = await onRequest({
      request: new Request("https://example.org/api/sync"),
      env: { PROGRESS_DB: {}, BOARDS_SYNC_CODE: "0".repeat(length) },
    });
    assert.equal(response.status, status, `code length ${length}`);
  }
});
