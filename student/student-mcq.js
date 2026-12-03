/* Bendre Computer Typing Institute — student MCQ tests & results (add-on tabs; loaded before student.js, which hands it the portal helpers).
   Students only ever call the mcq_* database functions: the answer key is never sent to the browser until the institute declares the result. */
(function () {
  let H = null;                       // helpers from student.js
  let ex = null;                      // running exam state
  const fmtN = (n) => (n == null ? '—' : String(Math.round(Number(n) * 100) / 100));
  const LET = ['a', 'b', 'c', 'd'];

  async function rpc(name, args) {
    const { data, error } = await H.sb.rpc(name, args || {});
    if (error) throw error;
    return data;
  }
  const stopTimer = () => { if (ex && ex.tick) clearInterval(ex.tick); };
  const guard = (e) => { if (ex && ex.attempt) { e.preventDefault(); e.returnValue = ''; } };

  /* ---------------- tab 1: MCQ Test ---------------- */
  async function tests() {
    stopTimer(); ex = null; window.removeEventListener('beforeunload', guard);
    const v = H.V();
    v.innerHTML = '<h1>MCQ Test</h1><p class="sub">Online multiple-choice tests set by your institute.</p><div class="panel"><p class="empty">Loading…</p></div>';
    let rows;
    try { rows = await rpc('mcq_student_tests'); } catch (e) { return H.fail(e); }
    const label = (t) => {
      if (t.open_attempt) return ['In progress', 'pend'];
      if (t.attempts_used >= t.attempts_allowed) return ['Attempted', 'ok'];
      if (t.state === 'upcoming') return ['Upcoming', 'info'];
      if (t.state === 'ended') return ['Closed', 'bad'];
      return ['Available', 'ok'];
    };
    const win = (t) => (t.start_at || t.end_at) ? `${t.start_at ? 'From ' + H.fmtDT(t.start_at) : ''}${t.start_at && t.end_at ? ' · ' : ''}${t.end_at ? 'Until ' + H.fmtDT(t.end_at) : ''}` : 'Open any time';
    v.querySelector('.panel').innerHTML = `<div class="list">${rows.map((t) => {
      const [txt, cls] = label(t);
      const can = t.open_attempt || (t.state === 'open' && t.attempts_used < t.attempts_allowed);
      return `<div class="item" style="align-items:flex-start"><div style="min-width:0;flex:1 1 16rem"><b>${H.esc(t.title)}</b>
        <small>${H.esc(t.subject || '')}${t.subject ? ' · ' : ''}${t.questions} questions · ${fmtN(t.total_marks)} marks · ${t.duration_min} min</small>
        <small>${H.esc(win(t))}${t.attempts_allowed > 1 ? ` · Attempts ${t.attempts_used}/${t.attempts_allowed}` : ''}</small>
        ${t.description ? `<div class="quote">${H.esc(t.description)}</div>` : ''}</div>
        <div style="display:grid;gap:.5rem;justify-items:end"><span class="chip ${cls}">${txt}</span>
        ${can ? `<button class="btn btn-primary btn-sm" data-t="${t.id}">${t.open_attempt ? 'Resume test' : 'Start test'}</button>` : ''}</div></div>`;
    }).join('') || '<p class="empty">No tests are available for you right now.</p>'}</div>`;
    v.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => begin(rows.find((x) => x.id === b.dataset.t))));
  }

  function begin(t) {
    const m = H.modal(`<h2>${H.esc(t.title)}</h2>
      <div class="mq-sum"><div><b>${t.questions}</b><span>Questions</span></div><div><b>${fmtN(t.total_marks)}</b><span>Total marks</span></div><div><b>${t.duration_min} min</b><span>Time limit</span></div></div>
      <ul class="hint" style="margin:0 0 1rem 1.1rem;line-height:1.6"><li>${t.open_attempt ? 'Your earlier answers have been saved. The timer keeps running from when you first started.' : 'The timer starts as soon as you press Start and cannot be paused.'}</li>
      <li>You can change answers until you submit. After final submission the test is locked.</li><li>When time is over the test is submitted automatically.</li></ul>
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="mqgo" type="button">${t.open_attempt ? 'Resume' : 'Start test'}</button></div>`);
    H.$('#mqgo', m.el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Starting…';
      try { const p = await rpc('mcq_start', { p_test: t.id }); m.close(); run(p); }
      catch (err) { m.close(); H.fail(err); tests(); }
    });
  }

  /* ---------------- the exam screen ---------------- */
  function run(p) {
    stopTimer();
    ex = { attempt: p.attempt_id, q: p.questions, ans: Object.assign({}, p.answers || {}), i: 0, deadline: new Date(p.deadline_at).getTime(), skew: new Date(p.server_now).getTime() - Date.now(), title: p.test.title, busy: false };
    window.addEventListener('beforeunload', guard);
    draw();
    ex.tick = setInterval(tickTimer, 1000); tickTimer();
  }
  const left = () => ex.deadline - (Date.now() + ex.skew);
  function tickTimer() {
    if (!ex) return;
    const el = H.$('#mqtime'); const ms = left();
    if (el) { const s = Math.max(0, Math.floor(ms / 1000)); el.textContent = `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; el.classList.toggle('low', s <= 60); }
    if (ms <= 0 && !ex.busy) finish(true);
  }
  function draw() {
    const q = ex.q[ex.i], total = ex.q.length, done = Object.keys(ex.ans).length;
    H.V().innerHTML = `<div class="mq-bar"><div><h1 style="margin:0">${H.esc(ex.title)}</h1><span class="hint">Question ${ex.i + 1} of ${total} · ${done} answered</span></div><div class="mq-timer" id="mqtime" aria-live="off">--:--:--</div></div>
    <div class="mq-grid"><div class="panel"><div class="hint">${fmtN(q.marks)} mark${q.marks == 1 ? '' : 's'}${q.negative > 0 ? ' · −' + fmtN(q.negative) + ' for a wrong answer' : ''}</div>
      <div class="mq-q">${ex.i + 1}. ${H.esc(q.question)}</div>
      <div class="mq-opts" role="radiogroup" aria-label="Options">${LET.map((l) => `<label class="mq-opt ${ex.ans[q.id] === l.toUpperCase() ? 'sel' : ''}"><input type="radio" name="mq" value="${l.toUpperCase()}" ${ex.ans[q.id] === l.toUpperCase() ? 'checked' : ''}><b>${l.toUpperCase()}.</b><span>${H.esc(q[l])}</span></label>`).join('')}</div>
      <div class="mq-actions"><div class="mq-row"><button class="btn btn-ghost btn-sm" id="mqprev" ${ex.i === 0 ? 'disabled' : ''}>← Previous</button><button class="btn btn-ghost btn-sm" id="mqnext" ${ex.i === total - 1 ? 'disabled' : ''}>Next →</button>
        ${ex.ans[q.id] ? '<button class="btn btn-ghost btn-sm" id="mqclr">Clear answer</button>' : ''}</div><button class="btn btn-accent btn-sm" id="mqsub">Submit test</button></div></div>
      <div class="panel"><h3>Questions</h3><div class="mq-nav">${ex.q.map((x, k) => `<button data-k="${k}" class="${ex.ans[x.id] ? 'done' : ''} ${k === ex.i ? 'cur' : ''}" aria-label="Question ${k + 1}${ex.ans[x.id] ? ' answered' : ' not answered'}">${k + 1}</button>`).join('')}</div>
      <div class="mq-legend"><span><i class="done"></i>Answered</span><span><i></i>Not answered</span></div></div></div>`;
    const v = H.V();
    v.querySelectorAll('input[name=mq]').forEach((r) => r.addEventListener('change', () => save(q.id, r.value)));
    v.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { ex.i = +b.dataset.k; draw(); tickTimer(); }));
    H.$('#mqprev', v).addEventListener('click', () => { ex.i--; draw(); tickTimer(); });
    H.$('#mqnext', v).addEventListener('click', () => { ex.i++; draw(); tickTimer(); });
    const clr = H.$('#mqclr', v); if (clr) clr.addEventListener('click', () => save(q.id, null));
    H.$('#mqsub', v).addEventListener('click', confirmSubmit);
  }
  async function save(qid, val) {
    const prev = ex.ans[qid];
    if (val) ex.ans[qid] = val; else delete ex.ans[qid];
    draw(); tickTimer();
    try { await rpc('mcq_save_answer', { p_attempt: ex.attempt, p_question: qid, p_selected: val }); }
    catch (e) {
      if (!ex) return;
      if (prev) ex.ans[qid] = prev; else delete ex.ans[qid];
      draw(); tickTimer(); H.fail(e);
    }
  }
  function confirmSubmit() {
    const un = ex.q.length - Object.keys(ex.ans).length;
    const m = H.modal(`<h2>Submit the test?</h2><p>${un ? `<b>${un}</b> question${un > 1 ? 's are' : ' is'} not answered. ` : 'All questions are answered. '}After you submit you cannot change your answers.</p>
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Go back</button><button class="btn btn-primary" id="mqyes" type="button">Yes, submit</button></div>`);
    H.$('#mqyes', m.el).addEventListener('click', (e) => { e.target.disabled = true; m.close(); finish(false); });
  }
  async function finish(auto) {
    if (!ex || ex.busy) return;
    ex.busy = true; stopTimer();
    try { await rpc('mcq_submit', { p_attempt: ex.attempt }); }
    catch (e) { ex.busy = false; ex.tick = setInterval(tickTimer, 1000); return H.fail(e); }
    const onExam = !!H.$('#mqtime');
    ex = null; window.removeEventListener('beforeunload', guard);
    if (!onExam) return H.toast('Your MCQ test was submitted' + (auto ? ' automatically because time was over.' : '.'));
    H.V().innerHTML = `<h1>Test submitted</h1><div class="panel"><p>${auto ? 'Time was over, so your test was submitted automatically.' : 'Your answers have been submitted.'}</p>
      <p class="hint">Your marks will appear in the <b>Results</b> tab once the institute declares the result.</p>
      <div class="mq-row" style="margin-top:1rem"><button class="btn btn-primary btn-sm" id="mqback">Back to tests</button></div></div>`;
    H.$('#mqback').addEventListener('click', () => H.go('mcq'));
  }

  /* ---------------- tab 2: Results ---------------- */
  async function results() {
    stopTimer(); window.removeEventListener('beforeunload', guard);
    const v = H.V();
    v.innerHTML = '<h1>Results</h1><p class="sub">Your MCQ test results. Marks appear after the institute declares them.</p><div class="panel"><p class="empty">Loading…</p></div>';
    let rows;
    try { rows = await rpc('mcq_my_results'); } catch (e) { return H.fail(e); }
    v.querySelector('.panel').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Test</th><th>Submitted</th><th>Questions</th><th>Marks</th><th>Max</th><th>%</th><th>Result</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><b>${H.esc(r.test)}</b>${r.attempt_no > 1 ? `<br><small class="hint">Attempt ${r.attempt_no}</small>` : ''}</td><td>${H.fmtDT(r.submitted_at)}</td><td>${r.questions}</td>
        <td>${r.released ? fmtN(r.score) : '—'}</td><td>${r.released ? fmtN(r.max_score) : '—'}</td><td>${r.released ? fmtN(r.percent) + '%' : '—'}</td>
        <td>${!r.released ? '<span class="chip pend">Awaiting declaration</span>' : r.passed === true ? '<span class="chip ok">Pass</span>' : r.passed === false ? '<span class="chip bad">Fail</span>' : '<span class="chip info">Declared</span>'}</td>
        <td>${r.released ? `<button class="btn btn-ghost btn-sm" data-d="${r.attempt_id}">View details</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">You have not attempted any test yet.</p>';
    v.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => detail(b.dataset.d, b)));
  }
  async function detail(id, btn) {
    if (btn) { btn.disabled = true; }
    let d;
    try { d = await rpc('mcq_result_detail', { p_attempt: id }); } catch (e) { if (btn) btn.disabled = false; return H.fail(e); }
    if (btn) btn.disabled = false;
    const m = H.modal(`<div class="mq-wide"><h2>${H.esc(d.test.title)}</h2>
      <div class="mq-sum"><div><b>${fmtN(d.score)} / ${fmtN(d.max_score)}</b><span>Marks</span></div><div><b>${fmtN(d.percent)}%</b><span>Percentage</span></div>
      <div><b>${d.passed === true ? 'Pass' : d.passed === false ? 'Fail' : '—'}</b><span>Result</span></div></div>
      ${d.revised ? '<p class="hint">This result was revised by the institute.</p>' : ''}${d.remarks ? `<div class="quote"><b>Remarks:</b> ${H.esc(d.remarks)}</div>` : ''}
      ${d.rows.map((r, i) => `<div class="mq-rq"><div class="mq-row" style="justify-content:space-between"><b>Q${i + 1}.</b><span><span class="chip ${r.selected == null ? 'pend' : r.is_correct ? 'ok' : 'bad'}">${r.selected == null ? 'Not answered' : r.is_correct ? 'Correct' : 'Incorrect'}</span> <b>${fmtN(r.awarded)} / ${fmtN(r.marks)}</b></span></div>
        <div class="mq-q" style="font-size:1rem">${H.esc(r.question)}</div><div class="mq-opts">${LET.map((l) => { const L = l.toUpperCase(); const cls = L === r.correct ? 'right' : L === r.selected ? 'wrong' : ''; return `<div class="mq-opt ${cls}"><b>${L}.</b><span>${H.esc(r[l])}${L === r.selected ? ' <small>(your answer)</small>' : ''}${L === r.correct ? ' <small>(correct answer)</small>' : ''}</span></div>`; }).join('')}</div>
        ${r.remark ? `<div class="mq-exp"><b>Teacher remark:</b> ${H.esc(r.remark)}</div>` : ''}${r.explanation ? `<div class="mq-exp"><b>Explanation:</b> ${H.esc(r.explanation)}</div>` : ''}</div>`).join('')}
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Close</button></div></div>`);
    void m;
  }

  window.BCTI_STUDENT_EXT = window.BCTI_STUDENT_EXT || {};
  const E = window.BCTI_STUDENT_EXT;
  E.nav = (E.nav || []).concat([['mcq', 'MCQ Test'], ['mcqres', 'Results']]);
  E.views = Object.assign(E.views || {}, { mcq: tests, mcqres: results });
  const oldInit = E.init;
  E.init = (h) => { H = h; if (oldInit) oldInit(h); };
})();
