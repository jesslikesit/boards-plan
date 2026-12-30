// Keep dates fixed. A lesson finished ahead of time takes no time on its
// scheduled day. Practice and repeat questions have independent dates.
export function agenda(day, topics, done, log = {}) {
  const ids = day.ids.filter(id => !done.has(id) || (done.get(id) !== "before plan" && done.get(id) >= day.key));
  const weight = id => ({F: 2, C: 1}[topics[id].method] || 0);
  const units = day.ids.reduce((sum,id) => sum + weight(id), 0);
  const minutes = list => units ? Math.round(day.vid * list.reduce((sum,id) => sum + weight(id), 0) / units) : 0;
  const video = ids.filter(weight);
  const pending = video.filter(id => done.get(id) !== day.key);
  const cards = ids.filter(id => topics[id].method === "A");
  const flags = log.practice || {};
  const count = Math.max(0, Number(log.questionsDone) || 0);
  const parts = [[day.first,"new"],[day.repeat,"repeat"],[day.q-day.first-day.repeat,"mixed"]]
    .filter(([n]) => n > 0).map(([n,name]) => n + " " + name);
  const questionNote = [...parts, "Explanation review included"].join(" · ");
  const rows = [];
  function add(key, title, min, checked, detail="", left = checked ? 0 : min) {
    if (min > 0) rows.push({key,title,min,checked:!!checked,detail,left});
  }
  const scheduled = day.ids.filter(weight).length;
  const finished = scheduled - pending.length;
  const lessonProgress = finished + "/" + scheduled + " completed";
  const timeLeft = finished && pending.length ? " · " + minutes(pending) + " min left" : "";
  add("lessons","Lessons",minutes(video),!pending.length,lessonProgress + timeLeft,minutes(pending));
  add("due","Due Anki cards",day.due,flags.due);
  add("cards","New Anki cards",ids.length ? day.cards : 0,flags.cards || (!minutes(video) && cards.every(id => done.get(id) === day.key)));
  if (day.q) {
    const partial = count && count < day.q ? count + " done · " : "";
    add("questions",day.q + " practice questions",day.practice,count >= day.q,
      partial + questionNote,Math.ceil(day.practice * Math.max(0,day.q-count)/day.q));
  }
  add("review",day.cdm ? "Recall / case work" : "Recall",day.review,
    day.cdm ? log.cdmDone : flags.review);
  const total = rows.reduce((n,r) => n+r.min,0);
  const left = rows.reduce((n,r) => n+r.left,0);
  return {rows,total,left,video,cards,finished:rows.filter(r=>r.checked).length};
}

// A bulk checkbox owns only the completions it added. Never erase older
// topic logs, surplus questions or partially completed question counts.
export function setActivity(log, day, model, key, checked, isToday) {
  const flags = log.practice ||= {};
  if (key === "questions") {
    if (checked) {
      flags.previousQuestions = log.questionsDone || 0;
      log.questionsDone = Math.max(day.q,flags.previousQuestions);
    } else if (log.questionsDone === day.q) {
      log.questionsDone = flags.previousQuestions ?? 0;
      delete flags.previousQuestions;
    }
  } else if (key === "review" && day.cdm) {
    log.cdmDone = checked ? 1 : 0;
  } else if (key === "lessons" || key === "cards") {
    const ids = key === "lessons" ? model.video : model.cards;
    const owned = key + "Added";
    const completed = log.videosDone ||= [];
    if (checked) {
      const added = ids.filter(id => !completed.includes(id));
      flags[owned] = [...new Set([...(flags[owned] || []),...added])];
      completed.push(...added);
    } else {
      const undo = new Set(flags[owned]?.length ? flags[owned] : isToday && (key === "lessons" || !model.video.length) ? ids : []);
      log.videosDone = completed.filter(id => !undo.has(id));
      delete flags[owned];
    }
    if (key === "cards") flags.cards = checked;
  } else flags[key] = checked;
}
