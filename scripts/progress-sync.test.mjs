import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeProgress, sameProgress } from "../src/progressSync.js";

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
