import { agenda, setActivity } from "./practice.js";
import { useState } from "react";
import ProgressSync from "./ProgressSync.jsx";
import schedule from "./january.json";
import "./january.css";

const { days, topics, sections, optional, skip } = schedule;
const required = days.flatMap(d => d.ids);
const label = { F: "Full + Anki", C: "Clip + Anki", A: "Anki only", P: "One pass", S: "Skip" };
const date = key => new Date(key + "T12:00:00").toLocaleDateString("en-US",
  { weekday: "short", month: "short", day: "numeric" });

export default function JanuaryPlan({ state, today, update, classic, review, saved, error, retry, sync }) {
  const [tab, setTab] = useState("Today");
  const [section, setSection] = useState("");
  const [filter, setFilter] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const current = days.findIndex(d => d.key === today);
  const [week, setWeek] = useState(Math.max(0, Math.floor(current / 7)));
  const page = days.slice(week * 7, week * 7 + 7);
  const done = new Map((state.preCompleted || []).map(id => [id, "before plan"]));
  for (const [day, log] of Object.entries(state.days)) {
    for (const id of log.videosDone || []) done.set(id, day);
  }
  const remaining = ids => ids.filter(id => !done.has(id));
  const left = remaining(required).length;
  const late = remaining(days.filter(d => d.key < today).flatMap(d => d.ids));
  const log = state.days[today] || {};
  const currentDay = days[current];
  const completedToday = [...new Set(log.videosDone || [])].filter(id => topics[id]);
  function patch(key, changes) {
    update(s => { s.days[key] = { type: "normal", ...s.days[key], ...changes }; });
  }
  function toggle(id) {
    if (done.has(id) && done.get(id) !== today) return;
    update(s => {
      const d = s.days[today] ||= { type: "normal" };
      const ids = d.videosDone || [];
      if (d.practice && ids.includes(id)) {
        for (const key of ["lessonsAdded","cardsAdded"]) {
          if (d.practice[key]) d.practice[key] = d.practice[key].filter(v => v !== id);
        }
        if (currentDay?.ids.includes(id) && topics[id].method==="A") d.practice.cards=false;
      }
      d.videosDone = ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id];
    });
  }
  function topic(id, rank, showSection = false) {
    const t = topics[id], completed = done.get(id);
    const past = completed && completed !== today;
    return <div className={"jp-card" + (completed ? " jp-complete" : "")} key={id}>
      <div className="jp-row">
        <span className={rank ? "jp-rank" : "jp-star"}>{rank ? "#" + rank : "★ Must know"}</span>
        <span className={"jp-method jp-" + t.method}>{label[t.method]}</span>
      </div>
      {showSection && <small>{sections[t.section]}</small>}
      <h3>{t.title}</h3><p>{t.focus}</p>
      {id === "omm:rib-mechanics" && <p>Check the group exhalation rule in your reference before drilling.</p>}
      <div className="jp-row">
        <button className="jp-check" disabled={!!past} aria-pressed={!!completed} onClick={() => toggle(id)}>
          {past ? "✓ Done " + (completed === "before plan" ? completed : date(completed)) :
            completed ? "✓ Done today · Undo" : "Mark done today"}
        </button>
        <button aria-pressed={!!state.flags[id]} onClick={() => update(s => {
          if (s.flags[id]) delete s.flags[id];
          else s.flags[id] = { date: today, title: t.title };
        })}>{state.flags[id] ? "Flagged" : "Flag"}</button>
      </div>
    </div>;
  }
  function stats(d) {
    return agenda(d, topics, done, state.days[d.key]);
  }
  function practice(d) {
    const l = state.days[d.key] || {};
    const model = stats(d);
    const {total, left, rows, finished} = model;
    if (!total) return <p>Rest and prepare for tomorrow’s exam. No assignments.</p>;
    return <div className="jp-practice" role="group" aria-label="Practice">
      <div className="jp-row"><h3>Practice</h3><b>{total} min planned</b></div>
      <progress aria-label="Practice minutes completed" max={total} value={total-left}/>
      {rows.map(r => {
        const legacy = (r.key==="questions" && l.questionsDone >= d.q && l.practice?.previousQuestions == null)
          || (r.key==="review" && d.cdm && Number(l.cdmDone)>1);
        const history = d.key < today && r.checked;
        return <label key={r.key} className="jp-activity">
          <input type="checkbox" checked={r.checked} aria-label={r.title} aria-describedby={r.detail ? d.key + r.key : undefined}
            disabled={d.key > today || history || legacy}
            onChange={e=>{
              const checked=e.target.checked;
              update(s=>setActivity(s.days[d.key] ||= {type:"normal"}, d, model, r.key, checked, d.key===today));
            }}/>
          <span>{r.title}{r.detail && <small id={d.key + r.key}>{r.detail}</small>}</span>
          <span>{r.min} min</span>
        </label>;
      })}
      <div className="jp-row jp-summary"><span>{finished}/{rows.length} activities done</span><b>{left} min left</b></div>
      {!!d.from.length && <details><summary>Repeat topics ({d.repeat} questions)</summary><small>{d.from.join(", ")}</small></details>}
    </div>;
  }
  function day(d, active = false) {
    const off = state.days[d.key]?.type === "off";
    return <section key={d.key}>
      <h2>{date(d.key)} · {d.ids.length ? sections[topics[d.ids[0]].section] :
        !d.total ? "Rest" : !d.q ? "Catch up" : d.key > "2027-01-26" ? "Final review" : "Weekly review"}</h2>
      {off ? <p>Day off. Unfinished stars stay in Catch up.</p> : <>
        {!d.ids.length && !!d.total && <p>{d.q ? "Revisit missed questions and weak areas." : "Use the spare 90 minutes for missed stars if needed."} No new lessons.</p>}
        {practice(d)}
        {(active ? remaining(d.ids) : d.ids).map(id => topic(id))}
      </>}
    </section>;
  }
  const matches = id => (!section || String(topics[id].section) === section)
    && (!hideDone || !done.has(id)) && topics[id].title.toLowerCase().includes(filter.trim().toLowerCase());
  const isOptional = tab === "Optional";
  const list = isOptional ? optional : required;
  return <main className="jp">
    <header>
      <div>
        <p className="jp-eyebrow">LEVEL 3 + STEP 3</p>
        <h1>Board Plan</h1>
        <p className="jp-tagline">Focus · February 2 exam</p>
      </div>
      <span className="jp-version">v1.5</span>
    </header>
    <div className="jp-progress">
      <div className="jp-row"><b>★ {39-left} / 39 must know</b><small>Target Jan 26</small></div>
      <progress aria-label="Must-know topics completed" max="39" value={39-left}/>
      <div className="jp-row"><span>{left ? left + " left" : "Complete"}</span><span>{late.length} overdue</span></div>
    </div>
    {error && <div role="alert">Save failed. {error} <button onClick={retry}>Retry</button></div>}
    <ProgressSync sync={sync} />
    <nav>{["Today","Week","Stars","Optional","Review"].map(name =>
      <button key={name} aria-pressed={tab===name} onClick={()=>{setTab(name);setFilter("");setSection("");setHideDone(false);}}>{name}</button>)}</nav>
    {tab === "Today" && <>
      {currentDay ? day(currentDay,true) : <><h2>{date(today)}</h2><p>{today<days[0].key ? "Starts December 29. Preview your first day below." : "The scheduled plan has ended. Your progress is saved."}</p>
        {today<days[0].key && day(days[0],true)}</>}
      {!!late.length && <details open={currentDay?.q===0 && currentDay?.total>0}><summary>Catch up · {late.length} unfinished stars</summary>{late.map(id=>topic(id,null,true))}</details>}
      {!!completedToday.length && <details className="jp-finished">
        <summary>Completed today · {completedToday.length}</summary>
        {completedToday.map(id=><div className="jp-row" key={id}>
          <span>{topics[id].title}</span><button aria-label={"Undo "+topics[id].title} onClick={()=>toggle(id)}>Undo</button>
        </div>)}
      </details>}
      {currentDay && <button onClick={()=>patch(today,{type:log.type==="off"?"normal":"off"})}>{log.type==="off"?"Resume today":"Take today off"}</button>}
      {!left && <button onClick={()=>setTab("Optional")}>Browse optional topics</button>}
    </>}
    {tab === "Week" && <>
      <div className="jp-row"><button disabled={!week} onClick={()=>setWeek(week-1)}>Previous</button>
        <b>Week {week+1} of 5</b><button disabled={week===4} onClick={()=>setWeek(week+1)}>Next</button></div>
      <p>{page.flatMap(d=>d.ids).length} topics · {page.reduce((n,d)=>n+d.q,0)} questions · {page.reduce((n,d)=>n+stats(d).total,0)} min planned</p>
      {page.map(d => day(d))}
    </>}
    {(tab==="Stars" || isOptional) && <>
      <h2>{isOptional ? "Optional · highest priority first" : "Must know · by section"}</h2>
      <p>{isOptional ? "48 topics for spare time. No deadlines. These never count toward January 26." : "39 topics in study order. Finish these first."}</p>
      <p>Full, clips and Anki only use ongoing high-yield cards. One pass leaves cards suspended.</p>
      <input type="search" placeholder="Search topics" aria-label="Search topics" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <select aria-label="Section" value={section} onChange={e=>setSection(e.target.value)}><option value="">All sections</option>
        {sections.map((s,i)=><option key={s} value={i}>{s}</option>)}</select>
      <label><input type="checkbox" checked={hideDone} onChange={e=>setHideDone(e.target.checked)}/> Hide completed</label>
      {!list.some(matches) && <p>No matches.</p>}
      {isOptional ? optional.map((id,i)=>matches(id) && topic(id,i+1,true)) : sections.map((name,i)=>{
        const group=required.filter(id=>topics[id].section===i && matches(id));
        return group.length ? <section key={name}><h2>{name}</h2>{group.map(id=>topic(id))}</section> : null;
      })}
      {isOptional && matches(skip) && <div className="jp-card"><b>Skip · {topics[skip].title}</b><p>{topics[skip].focus}</p></div>}
    </>}
    {tab==="Review" && review}
    <footer><small>{saved ? "Saved " + saved.toLocaleTimeString() : "Local progress"} · {48-remaining(optional).length}/48 optional done</small>
    <button onClick={classic}>Backup, history & classic planner</button></footer>
  </main>
}
