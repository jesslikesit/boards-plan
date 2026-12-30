import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agenda, setActivity } from "../src/practice.js";

const {days, topics} = JSON.parse(readFileSync(new URL("../src/january.json", import.meta.url)));
const [first,second] = days;
const [ortho] = first.ids;

test("Dec 28 completion removes only the lesson on Dec 29", () => {
  const done = new Map([[ortho,"2026-12-28"]]);
  const result = agenda(first,topics,done);
  assert.equal(result.total,125);
  assert.equal(result.left,125);
  assert.equal(result.rows.some(r=>r.key==="lessons"),false);
  assert.equal(result.rows.find(r=>r.key==="questions").title,"12 practice questions");
  assert.match(agenda(days[7],topics,done).rows.find(r=>r.key==="questions").detail,/4 repeat/);
});

test("same-day completion removes only its share of lesson minutes", () => {
  const done = new Map([[second.ids[0],second.key]]);
  const log = {videosDone:[second.ids[0]]};
  const m = agenda(second,topics,done,log);
  assert.equal(m.left,second.total-18);
  setActivity(log,second,m,"lessons",true,true);
  assert.deepEqual(log.videosDone,second.ids);
  setActivity(log,second,m,"lessons",false,true);
  assert.deepEqual(log.videosDone,[second.ids[0]]);
});

test("saved partial questions survive a check, reload and undo", () => {
  const log={questionsDone:5};
  const model=agenda(first,topics,new Map(),log);
  setActivity(log,first,model,"questions",true,true);
  assert.equal(log.questionsDone,first.q);
  const restored=JSON.parse(JSON.stringify(log));
  setActivity(restored,first,model,"questions",false,true);
  assert.equal(restored.questionsDone,5);
});

test("all 35 days preserve planned totals and finish at zero remaining",()=>{
  for(const day of days){
    const log={};
    const model=agenda(day,topics,new Map());
    assert.equal(model.total,day.total);
    for(const row of model.rows) setActivity(log,day,model,row.key,true,true);
    const done = new Map((log.videosDone||[]).map(id=>[id,day.key]));
    assert.equal(agenda(day,topics,done,log).left,0);
    assert.equal(log.questionsDone||0,day.q);
    assert.equal(!!log.cdmDone,day.cdm);
  }
});

test("lesson count tracks full videos and clips, including early finishes, but not cards", () => {
  const row = (day, entries=[]) => agenda(day,topics,new Map(entries)).rows.find(r=>r.key==="lessons");
  assert.equal(row(first).detail,"0/1 completed");
  assert.equal(row(second).detail,"0/2 completed");
  const early = [second.ids[0],first.key];
  const today = [second.ids[1],second.key];
  assert.equal(row(second,[early]).detail,"1/2 completed · 9 min left");
  assert.equal(row(second,[today]).detail,"1/2 completed · 18 min left");
  assert.equal(row(second,[early,today]).detail,"2/2 completed");
  assert.equal(row(second,[early]).left,9);
  assert.equal(row(first,[[ortho,"2026-12-28"]]),undefined);
});
