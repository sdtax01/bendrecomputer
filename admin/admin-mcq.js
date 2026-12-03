/* Admin: MCQ Examination & Result Management.
   Two menu items:  "MCQ Tests"   — create tests, add / edit / reorder questions (one by one or CSV upload), preview, publish / unpublish / close.
                    "MCQ Results" — see submissions, check answers, override marks (totals recalculate on the server), remarks, declare / withdraw results, change log.
   Needs schema-update-v13-mcq.sql. Plugs into admin.js through window.BCTI_ADMIN_EXT. Everything is checked again in the database (RLS + functions), nothing here is trusted. */
(function () {
  const EXT = window.BCTI_ADMIN_EXT;
  if (!EXT || !EXT.api) return;
  const { sb, esc, $, toast, fail, modal, V } = EXT.api;
  const LET = ['a', 'b', 'c', 'd'];
  const n2 = (n) => (n == null ? '—' : String(Math.round(Number(n) * 100) / 100));
  const fdt = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const toLocalInput = (d) => { if (!d) return ''; const x = new Date(d), p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
  const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
  const SETUP = 'The MCQ module is not set up in the database yet. Run schema-update-v13-mcq.sql in Supabase → SQL Editor.';
  const friendly = (e) => (e && /mcq/i.test(e.message || '') && /does not exist|schema cache|Could not find/i.test(e.message || '') ? new Error(SETUP) : e);
  async function rpc(name, args) { const { data, error } = await sb.rpc(name, args || {}); if (error) throw friendly(error); return data; }
  const chip = (t) => (t = t || 'Draft', `<span class="chip ${{ Published: 'ok', Draft: 'pend', Closed: 'bad', Pending: 'pend', Declared: 'ok', Revised: 'info', submitted: 'info', in_progress: 'pend' }[t] || ''}">${esc(String(t).replace('_', ' '))}</span>`);
  let courses = null, branches = null;
  async function lookups() {
    if (!courses) { const r = await sb.from('courses').select('id,name').order('sort_order'); courses = r.data || []; }
    if (!branches) { const r = await sb.from('branches').select('id,name').order('name'); branches = r.error ? [] : (r.data || []); }
  }
  const dl = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const csvCell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

  /* ================= tests list ================= */
  async function tests() {
    await lookups();
    const { data, error } = await sb.from('mcq_tests').select('*').order('created_at', { ascending: false });
    if (error) throw friendly(error);
    const cnt = {};
    if (data.length) { const q = await sb.from('mcq_questions').select('test_id'); (q.data || []).forEach((r) => { cnt[r.test_id] = (cnt[r.test_id] || 0) + 1; }); }
    V().innerHTML = `<div class="mq-bar"><div><h1 style="margin:0">MCQ Tests</h1><p class="sub" style="margin:0">Create tests, add questions, preview and publish.</p></div><button class="btn btn-primary btn-sm" id="mqnew">+ New test</button></div>
      <div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Test</th><th>Course</th><th>Questions</th><th>Marks</th><th>Duration</th><th>Window</th><th>Status</th><th></th></tr></thead><tbody>
      ${data.map((t) => `<tr><td><b>${esc(t.title)}</b><br><small class="hint">${esc(t.subject || '')}${t.allow_multiple ? ' · up to ' + t.max_attempts + ' attempts' : ''}</small></td>
        <td>${esc((courses.find((c) => c.id === t.course_id) || {}).name || 'All students')}</td><td>${cnt[t.id] || 0}</td><td>${n2(t.total_marks)}</td><td>${t.duration_min} min</td>
        <td><small>${t.start_at ? fdt(t.start_at) : 'Any time'}<br>${t.end_at ? 'to ' + fdt(t.end_at) : ''}</small></td><td>${chip(t.status)}</td>
        <td><button class="btn btn-ghost btn-sm" data-o="${t.id}">Open</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No tests yet. Press “New test”.</td></tr>'}</tbody></table></div></div>`;
    $('#mqnew').addEventListener('click', () => testForm());
    V().querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => detail(b.dataset.o).catch(fail)));
  }

  async function testForm(t) {
    await lookups();
    const e = t || { duration_min: 30, status: 'Draft', allow_multiple: false, max_attempts: 1 };
    const m = modal(`<h2>${t ? 'Edit test' : 'New test'}</h2><form id="tf" class="mq-form" style="margin-top:.8rem">
      <div class="field full"><label for="tt">Test title *</label><input class="input" id="tt" required minlength="3" maxlength="150" value="${esc(e.title || '')}"></div>
      <div class="field full"><label for="td">Description / instructions</label><textarea class="input" id="td" rows="3" maxlength="1500">${esc(e.description || '')}</textarea></div>
      <div class="field"><label for="ts">Subject</label><input class="input" id="ts" maxlength="80" value="${esc(e.subject || '')}"></div>
      <div class="field"><label for="tc">Course (who can take it)</label><select class="input" id="tc"><option value="">All students</option>${courses.map((c) => `<option value="${c.id}" ${c.id === e.course_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="tb">Branch</label><select class="input" id="tb"><option value="">All branches</option>${branches.map((b) => `<option value="${b.id}" ${b.id === e.branch_id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="tm">Duration (minutes) *</label><input class="input" id="tm" type="number" min="1" max="360" required value="${e.duration_min}"></div>
      <div class="field"><label for="t1">Available from</label><input class="input" id="t1" type="datetime-local" value="${toLocalInput(e.start_at)}"></div>
      <div class="field"><label for="t2">Available until</label><input class="input" id="t2" type="datetime-local" value="${toLocalInput(e.end_at)}"></div>
      <div class="field"><label for="tp">Passing marks (optional)</label><input class="input" id="tp" type="number" min="0" step="0.01" value="${e.pass_marks ?? ''}"></div>
      <div class="field"><label for="tq">Passing percentage (optional)</label><input class="input" id="tq" type="number" min="0" max="100" step="0.01" value="${e.pass_percent ?? ''}"></div>
      <div class="field"><label for="ta">Attempts</label><select class="input" id="ta"><option value="1" ${!e.allow_multiple ? 'selected' : ''}>One attempt only</option>${[2, 3, 4, 5].map((n) => `<option value="${n}" ${e.allow_multiple && e.max_attempts === n ? 'selected' : ''}>Up to ${n} attempts</option>`).join('')}</select></div>
      <p class="hint full" style="margin:0">Total marks are added up automatically from the questions. Passing marks and percentage are both optional; if you fill both, the student must meet both.</p>
      <div class="modal-actions full"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${t ? 'Save changes' : 'Create test'}</button></div></form>`, true);
    $('#tf', m.el).addEventListener('submit', async (ev) => {
      ev.preventDefault(); const btn = $('button[type=submit]', m.el); btn.disabled = true;
      const a = +$('#ta', m.el).value;
      const row = { title: $('#tt', m.el).value.trim(), description: $('#td', m.el).value.trim() || null, subject: $('#ts', m.el).value.trim() || null, course_id: $('#tc', m.el).value || null,
        branch_id: $('#tb', m.el).value || null, duration_min: +$('#tm', m.el).value, start_at: fromLocalInput($('#t1', m.el).value), end_at: fromLocalInput($('#t2', m.el).value),
        pass_marks: $('#tp', m.el).value === '' ? null : +$('#tp', m.el).value, pass_percent: $('#tq', m.el).value === '' ? null : +$('#tq', m.el).value, allow_multiple: a > 1, max_attempts: a };
      const r = t ? await sb.from('mcq_tests').update(row).eq('id', t.id).select('id').single() : await sb.from('mcq_tests').insert(row).select('id').single();
      if (r.error) { btn.disabled = false; return fail(friendly(r.error)); }
      m.close(); toast(t ? 'Test updated' : 'Test created — now add questions');
      detail(r.data.id).catch(fail);
    });
  }

  /* ================= one test: questions ================= */
  async function detail(id) {
    const { data: t, error } = await sb.from('mcq_tests').select('*').eq('id', id).single(); if (error) throw friendly(error);
    const [qs, ks, at] = await Promise.all([
      sb.from('mcq_questions').select('*').eq('test_id', id).order('position').order('created_at'),
      sb.from('mcq_answer_keys').select('*'), sb.from('mcq_attempts').select('id,status').eq('test_id', id)]);
    if (qs.error) throw friendly(qs.error);
    const key = {}; (ks.data || []).forEach((k) => { key[k.question_id] = k; });
    const q = qs.data, locked = (at.data || []).length > 0, submitted = (at.data || []).some((a) => a.status === 'submitted');
    V().innerHTML = `<div class="mq-bar"><div><button class="btn btn-ghost btn-sm" id="mqback">← All tests</button></div><div class="mq-row">${chip(t.status)}
      ${t.status !== 'Published' ? '<button class="btn btn-primary btn-sm" id="mqpub">Publish</button>' : '<button class="btn btn-ghost btn-sm" id="mqunp">Unpublish</button>'}
      ${t.status !== 'Closed' ? '<button class="btn btn-ghost btn-sm" id="mqclose">Close test</button>' : '<button class="btn btn-ghost btn-sm" id="mqunp">Re-open as draft</button>'}</div></div>
      <div class="panel"><div class="mq-bar" style="margin:0"><div><h2 style="margin:0">${esc(t.title)}</h2><p class="hint" style="margin:.2rem 0 0">${esc(t.subject || '')} · ${q.length} questions · ${n2(t.total_marks)} marks · ${t.duration_min} min${t.pass_marks != null ? ' · pass ' + n2(t.pass_marks) + ' marks' : ''}${t.pass_percent != null ? ' · pass ' + n2(t.pass_percent) + '%' : ''}</p></div>
        <div class="mq-row"><button class="btn btn-ghost btn-sm" id="mqedit">Edit details</button><button class="btn btn-ghost btn-sm" id="mqprev">Preview</button><button class="btn btn-ghost btn-sm" id="mqdel">Delete test</button></div></div>
        ${locked ? '<p class="hint" style="margin:.8rem 0 0">Students have started this test, so questions cannot be deleted' + (submitted ? ' or added' : '') + '. Editing a question re-marks all attempts and flags declared results as “Revised”.</p>' : ''}</div>
      <div class="panel"><div class="mq-bar"><h3 style="margin:0">Questions</h3><div class="mq-row"><button class="btn btn-ghost btn-sm" id="mqtpl">CSV template</button><label class="btn btn-ghost btn-sm" style="cursor:pointer">Upload CSV<input type="file" id="mqcsv" accept=".csv,text/csv" hidden></label>${submitted ? '' : '<button class="btn btn-primary btn-sm" id="mqaddq">+ Add question</button>'}</div></div>
      ${q.map((x, i) => `<div class="mq-q-item"><div><b>${i + 1}. ${esc(x.question)}</b>${LET.map((l) => `<small>${l.toUpperCase()}. ${esc(x['opt_' + l])}${key[x.id] && key[x.id].correct === l.toUpperCase() ? ' ✔' : ''}</small>`).join('')}
        <small>${n2(x.marks)} mark(s)${key[x.id] && key[x.id].negative_marks > 0 ? ' · −' + n2(key[x.id].negative_marks) + ' negative' : ''}</small></div>
        <div class="mq-row"><button class="btn btn-ghost btn-sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button class="btn btn-ghost btn-sm" data-dn="${i}" ${i === q.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
        <button class="btn btn-ghost btn-sm" data-e="${x.id}">Edit</button>${locked ? '' : `<button class="btn btn-ghost btn-sm" data-x="${x.id}">Delete</button>`}</div></div>`).join('') || '<p class="empty">No questions yet.</p>'}</div>`;
    const again = () => detail(id).catch(fail);
    $('#mqback').addEventListener('click', () => tests().catch(fail));
    $('#mqedit').addEventListener('click', () => testForm(t));
    $('#mqprev').addEventListener('click', () => preview(id).catch(fail));
    const setStatus = async (s, msg) => { const r = await sb.from('mcq_tests').update({ status: s }).eq('id', id); if (r.error) return fail(friendly(r.error)); toast(msg); again(); };
    const pub = $('#mqpub'); if (pub) pub.addEventListener('click', () => { if (confirm('Publish this test? Eligible students will see it immediately. Total marks: ' + n2(t.total_marks))) setStatus('Published', 'Test published'); });
    const unp = $('#mqunp'); if (unp) unp.addEventListener('click', () => setStatus('Draft', 'Test moved to draft'));
    const cl = $('#mqclose'); if (cl) cl.addEventListener('click', () => { if (confirm('Close this test? Students can no longer start it.')) setStatus('Closed', 'Test closed'); });
    $('#mqdel').addEventListener('click', async () => {
      if (locked) return toast('Students have attempted this test. Close it instead of deleting.', true);
      if (!confirm('Delete this test and all its questions? This cannot be undone.')) return;
      const r = await sb.from('mcq_tests').delete().eq('id', id); if (r.error) return fail(friendly(r.error)); toast('Test deleted'); tests().catch(fail);
    });
    const addq = $('#mqaddq'); if (addq) addq.addEventListener('click', () => qForm(t, null, key, again));
    V().querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => qForm(t, q.find((x) => x.id === b.dataset.e), key, again)));
    V().querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this question?')) return; try { await rpc('mcq_delete_question', { p_id: b.dataset.x }); toast('Question deleted'); again(); } catch (e) { fail(e); } }));
    const move = async (i, d) => { const ids = q.map((x) => x.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; try { await rpc('mcq_reorder', { p_test: id, p_ids: ids }); again(); } catch (e) { fail(e); } };
    V().querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => move(+b.dataset.up, -1)));
    V().querySelectorAll('[data-dn]').forEach((b) => b.addEventListener('click', () => move(+b.dataset.dn, 1)));
    $('#mqtpl').addEventListener('click', () => dl('mcq-questions-template.csv', 'question,option_a,option_b,option_c,option_d,correct,marks,negative_marks,explanation\n"What is 2 + 2?",3,4,5,6,B,1,0,"Basic addition"\n'));
    $('#mqcsv').addEventListener('change', (ev) => importCsv(t, ev.target, again));
  }

  function qForm(t, e, key, done) {
    const k = (e && key[e.id]) || {};
    const m = modal(`<h2>${e ? 'Edit question' : 'Add question'}</h2><form id="qf" class="mq-form" style="margin-top:.8rem">
      <div class="field full"><label for="qq">Question *</label><textarea class="input" id="qq" rows="3" required maxlength="1500">${esc(e ? e.question : '')}</textarea></div>
      ${LET.map((l) => `<div class="field"><label for="o${l}">Option ${l.toUpperCase()} *</label><input class="input" id="o${l}" required maxlength="500" value="${esc(e ? e['opt_' + l] : '')}"></div>`).join('')}
      <div class="field"><label for="qk">Correct answer *</label><select class="input" id="qk" required><option value="">Select…</option>${['A', 'B', 'C', 'D'].map((x) => `<option ${k.correct === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="field"><label for="qm">Marks *</label><input class="input" id="qm" type="number" min="0.25" max="100" step="0.25" required value="${e ? e.marks : 1}"></div>
      <div class="field"><label for="qn">Negative marks for a wrong answer (optional)</label><input class="input" id="qn" type="number" min="0" max="100" step="0.25" value="${k.negative_marks || 0}"></div>
      <div class="field full"><label for="qx">Explanation shown to the student after results (optional)</label><textarea class="input" id="qx" rows="2" maxlength="1000">${esc(k.explanation || '')}</textarea></div>
      <div class="modal-actions full"><button class="btn btn-ghost" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save question</button></div></form>`, true);
    $('#qf', m.el).addEventListener('submit', async (ev) => {
      ev.preventDefault(); const btn = $('button[type=submit]', m.el); btn.disabled = true;
      try {
        await rpc('mcq_save_question', { p_test: t.id, p_id: e ? e.id : null, p_question: $('#qq', m.el).value, p_a: $('#oa', m.el).value, p_b: $('#ob', m.el).value, p_c: $('#oc', m.el).value, p_d: $('#od', m.el).value,
          p_correct: $('#qk', m.el).value, p_marks: +$('#qm', m.el).value, p_negative: +$('#qn', m.el).value || 0, p_explanation: $('#qx', m.el).value });
        m.close(); toast('Question saved'); done();
      } catch (err) { btn.disabled = false; fail(err); }
    });
  }

  /* ---------- CSV upload ---------- */
  function parseCsv(text) {
    const rows = []; let row = [], cur = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; }
      else cur += c;
    }
    row.push(cur); if (row.some((x) => x.trim() !== '')) rows.push(row);
    return rows;
  }
  function importCsv(t, input, done) {
    const f = input.files[0]; input.value = ''; if (!f) return;
    if (f.size > 1048576) return toast('File is too large (max 1 MB)', true);
    const rd = new FileReader();
    rd.onerror = () => toast('Could not read the file', true);
    rd.onload = () => {
      const rows = parseCsv(String(rd.result)); if (rows.length < 2) return toast('The file has no question rows', true);
      const h = rows[0].map((x) => x.trim().toLowerCase().replace(/[\s_]+/g, ''));
      const col = (...names) => h.findIndex((x) => names.includes(x));
      const ix = { question: col('question'), a: col('optiona', 'a'), b: col('optionb', 'b'), c: col('optionc', 'c'), d: col('optiond', 'd'), correct: col('correct', 'correctanswer', 'answer'), marks: col('marks', 'mark'), negative: col('negative', 'negativemarks'), explanation: col('explanation') };
      if (['question', 'a', 'b', 'c', 'd', 'correct'].some((k) => ix[k] < 0)) return toast('Header row must have: question, option_a, option_b, option_c, option_d, correct (marks, negative_marks, explanation are optional)', true);
      const data = rows.slice(1).map((r) => { const o = {}; Object.keys(ix).forEach((k) => { o[k] = ix[k] >= 0 ? (r[ix[k]] || '').trim() : ''; }); return o; });
      const m = modal(`<h2>Import ${data.length} question${data.length > 1 ? 's' : ''}?</h2><p class="hint">From <b>${esc(f.name)}</b> into <b>${esc(t.title)}</b>. Every row is checked; if one row is wrong nothing is imported and you will be told which row.</p>
        <div class="tbl-wrap" style="max-height:14rem;overflow:auto"><table class="tbl"><thead><tr><th>#</th><th>Question</th><th>Correct</th><th>Marks</th></tr></thead><tbody>${data.slice(0, 30).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.question.slice(0, 90))}</td><td>${esc(r.correct)}</td><td>${esc(r.marks || '1')}</td></tr>`).join('')}</tbody></table></div>
        ${data.length > 30 ? `<p class="hint">…and ${data.length - 30} more.</p>` : ''}<div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Cancel</button><button class="btn btn-primary" id="mqgo" type="button">Import</button></div>`, true);
      $('#mqgo', m.el).addEventListener('click', async (ev) => {
        ev.target.disabled = true;
        try { const n = await rpc('mcq_import', { p_test: t.id, p_rows: data }); m.close(); toast(n + ' questions imported'); done(); } catch (err) { ev.target.disabled = false; fail(err); }
      });
    };
    rd.readAsText(f);
  }

  async function preview(id) {
    const p = await rpc('mcq_preview', { p_test: id });
    modal(`<div class="mq-wide"><h2>Preview — ${esc(p.test.title)}</h2><p class="hint">This is what the test contains. Correct answers are highlighted for you only; students never see them while the test runs.</p>
      ${p.questions.map((r, i) => `<div class="mq-rq"><div class="mq-row" style="justify-content:space-between"><b>Q${i + 1}.</b><b>${n2(r.marks)} mark(s)${r.negative > 0 ? ' · −' + n2(r.negative) : ''}</b></div><div class="mq-q" style="font-size:1rem">${esc(r.question)}</div>
        <div class="mq-opts">${LET.map((l) => `<div class="mq-opt ${r.correct === l.toUpperCase() ? 'right' : ''}"><b>${l.toUpperCase()}.</b><span>${esc(r[l])}</span></div>`).join('')}</div>${r.explanation ? `<div class="mq-exp"><b>Explanation:</b> ${esc(r.explanation)}</div>` : ''}</div>`).join('') || '<p class="empty">No questions yet.</p>'}
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Close</button></div></div>`, true);
  }

  /* ================= results ================= */
  let curTest = null;
  async function results() {
    const { data, error } = await sb.from('mcq_tests').select('id,title,status').order('created_at', { ascending: false });
    if (error) throw friendly(error);
    if (!curTest || !data.some((x) => x.id === curTest)) curTest = data.length ? data[0].id : null;
    V().innerHTML = `<div class="mq-bar"><div><h1 style="margin:0">MCQ Results</h1><p class="sub" style="margin:0">Review answers, adjust marks and release results to students.</p></div>
      <select class="input" id="rt" style="max-width:22rem" aria-label="Test">${data.map((x) => `<option value="${x.id}" ${x.id === curTest ? 'selected' : ''}>${esc(x.title)} (${x.status})</option>`).join('')}</select></div><div id="rarea"></div>`;
    if (!data.length) { $('#rarea').innerHTML = '<div class="panel"><p class="empty">No tests yet.</p></div>'; return; }
    $('#rt').addEventListener('change', (e) => { curTest = e.target.value; load().catch(fail); });
    await load();
  }
  async function load() {
    const id = curTest, rows = await rpc('mcq_admin_attempts', { p_test: id });
    const sub = rows.filter((r) => r.status === 'submitted'), pend = sub.filter((r) => r.result_status === 'Pending').length;
    const avg = sub.length ? sub.reduce((s, r) => s + Number(r.percent || 0), 0) / sub.length : null;
    $('#rarea').innerHTML = `<div class="stats"><div class="stat"><b>${rows.length}</b><span>Attempts</span></div><div class="stat"><b>${sub.length}</b><span>Submitted</span></div><div class="stat"><b>${pend}</b><span>Awaiting declaration</span></div><div class="stat"><b>${avg == null ? '—' : n2(avg) + '%'}</b><span>Average</span></div></div>
      <div class="panel"><div class="mq-bar"><h3 style="margin:0">Submissions</h3><div class="mq-row"><button class="btn btn-ghost btn-sm" id="rex">Export CSV</button><button class="btn btn-ghost btn-sm" id="rlog">Change log</button>
        <button class="btn btn-ghost btn-sm" id="rwd">Withdraw selected</button><button class="btn btn-ghost btn-sm" id="rds">Declare selected</button><button class="btn btn-primary btn-sm" id="rda">Declare all pending (${pend})</button></div></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="rall" aria-label="Select all"></th><th>Student</th><th>Attempt</th><th>Submitted</th><th>Marks</th><th>%</th><th>Pass</th><th>Status</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><input type="checkbox" class="rck" value="${r.id}" ${r.status !== 'submitted' ? 'disabled' : ''} aria-label="Select ${esc(r.student)}"></td><td><b>${esc(r.student)}</b><br><small class="hint">${esc(r.reg_no || '')}</small></td><td>${r.attempt_no}</td>
        <td>${r.status === 'submitted' ? fdt(r.submitted_at) : chip('in_progress')}</td><td>${r.status === 'submitted' ? n2(r.score) + ' / ' + n2(r.max_score) : '—'}</td><td>${r.status === 'submitted' ? n2(r.percent) + '%' : '—'}</td>
        <td>${r.passed === true ? '<span class="chip ok">Pass</span>' : r.passed === false ? '<span class="chip bad">Fail</span>' : '—'}</td><td>${r.status === 'submitted' ? chip(r.result_status) : ''}</td>
        <td>${r.status === 'submitted' ? `<button class="btn btn-ghost btn-sm" data-v="${r.id}">View / mark</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No attempts yet.</td></tr>'}</tbody></table></div></div>`;
    const sel = () => [...document.querySelectorAll('.rck:checked')].map((c) => c.value);
    $('#rall').addEventListener('change', (e) => document.querySelectorAll('.rck:not(:disabled)').forEach((c) => { c.checked = e.target.checked; }));
    $('#rda').addEventListener('click', () => declare(id, null, pend));
    $('#rds').addEventListener('click', () => { const s = sel(); if (!s.length) return toast('Select at least one submission', true); declare(id, s, s.length); });
    $('#rwd').addEventListener('click', async () => {
      const s = sel(); if (!s.length) return toast('Select at least one submission', true);
      if (!confirm('Withdraw the declared result for ' + s.length + ' student(s)? They will no longer see marks.')) return;
      try { const n = await rpc('mcq_withdraw', { p_test: id, p_attempts: s }); toast(n + ' result(s) withdrawn'); load().catch(fail); } catch (e) { fail(e); }
    });
    V().querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => mark(b.dataset.v).catch(fail)));
    $('#rlog').addEventListener('click', () => log(id).catch(fail));
    $('#rex').addEventListener('click', () => dl('mcq-results.csv', 'Student,Reg No,Attempt,Submitted,Marks,Max,Percent,Result,Status\n' + sub.map((r) => [r.student, r.reg_no, r.attempt_no, fdt(r.submitted_at), r.score, r.max_score, r.percent, r.passed == null ? '' : r.passed ? 'Pass' : 'Fail', r.result_status].map(csvCell).join(',')).join('\n')));
  }
  async function declare(id, list, n) {
    if (!n) return toast('Nothing to declare', true);
    if (!confirm('Release results to ' + n + ' student(s)? They will see marks and correct answers, and get a notification.')) return;
    try { const c = await rpc('mcq_declare', { p_test: id, p_attempts: list }); toast(c + ' result(s) declared'); load().catch(fail); } catch (e) { fail(e); }
  }

  async function mark(aid) {
    const d = await rpc('mcq_admin_attempt', { p_attempt: aid }), a = d.attempt;
    const m = modal(`<div class="mq-wide"><h2>${esc(d.student.name)} <small class="hint">${esc(d.student.reg_no || '')}</small></h2>
      <div class="mq-sum" id="msum"></div>
      ${d.rows.map((r, i) => `<div class="mq-rq"><div class="mq-row" style="justify-content:space-between"><b>Q${i + 1}.</b><span class="chip ${r.selected == null ? 'pend' : r.selected === r.correct ? 'ok' : 'bad'}">${r.selected == null ? 'Not answered' : r.selected === r.correct ? 'Correct' : 'Incorrect'}</span></div>
        <div class="mq-q" style="font-size:1rem">${esc(r.question)}</div><div class="mq-opts">${LET.map((l) => { const L = l.toUpperCase(); return `<div class="mq-opt ${L === r.correct ? 'right' : L === r.selected ? 'wrong' : ''}"><b>${L}.</b><span>${esc(r[l])}${L === r.selected ? ' <small>(student)</small>' : ''}${L === r.correct ? ' <small>(correct)</small>' : ''}</span></div>`; }).join('')}</div>
        <div class="mq-row" style="margin-top:.7rem"><label class="hint">Marks (max ${n2(r.marks)}${r.negative > 0 ? ', min −' + n2(r.negative) : ''})</label><input class="input mq-mini" type="number" step="0.25" min="${-r.negative}" max="${r.marks}" value="${r.awarded ?? 0}" data-q="${r.question_id}" data-auto="${r.auto_marks ?? 0}">
          <input class="input" style="flex:1;min-width:10rem" maxlength="300" placeholder="Remark (optional)" value="${esc(r.remark || '')}" data-r="${r.question_id}"><button class="btn btn-ghost btn-sm" data-s="${r.question_id}">Save</button>${r.manual ? '<span class="chip info">Manual</span>' : ''}</div></div>`).join('')}
      <div class="field" style="margin-top:1rem"><label for="mrem">Overall remarks (shown to the student after declaration)</label><div class="mq-row"><input class="input" id="mrem" style="flex:1" maxlength="500" value="${esc(a.remarks || '')}"><button class="btn btn-ghost btn-sm" id="mremsave">Save remarks</button></div></div>
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Close</button></div></div>`, true);
    const sum = (s) => { $('#msum', m.el).innerHTML = `<div><b>${n2(s.score)} / ${n2(s.max_score)}</b><span>Marks</span></div><div><b>${n2(s.percent)}%</b><span>Percentage</span></div><div><b>${s.passed === true ? 'Pass' : s.passed === false ? 'Fail' : '—'}</b><span>Result</span></div><div><b>${esc(s.result_status)}</b><span>Status</span></div>`; };
    sum(a);
    m.el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', async () => {
      const q = b.dataset.s, v = $(`[data-q="${q}"]`, m.el), rm = $(`[data-r="${q}"]`, m.el);
      if (v.value === '' || isNaN(+v.value)) return toast('Enter marks', true);
      b.disabled = true;
      try { const s = await rpc('mcq_set_marks', { p_attempt: aid, p_question: q, p_marks: +v.value, p_remark: rm.value }); sum(s); toast('Marks saved'); } catch (e) { fail(e); }
      b.disabled = false;
    }));
    $('#mremsave', m.el).addEventListener('click', async () => { try { await rpc('mcq_set_remarks', { p_attempt: aid, p_remarks: $('#mrem', m.el).value }); toast('Remarks saved'); } catch (e) { fail(e); } });
    m.el.parentNode.addEventListener('click', (e) => { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) load().catch(() => {}); });
  }

  async function log(id) {
    const { data, error } = await sb.from('mcq_result_log').select('*').eq('test_id', id).order('at', { ascending: false }).limit(200); if (error) throw friendly(error);
    const L = { declared: 'Result declared', redeclared: 'Result re-declared', withdrawn: 'Result withdrawn', marks_changed: 'Marks changed', remarks_changed: 'Remarks changed', question_edited_after_attempts: 'Question edited after attempts (all re-marked)' };
    modal(`<h2>Declaration & change log</h2><div class="tbl-wrap" style="max-height:24rem;overflow:auto"><table class="tbl"><thead><tr><th>When</th><th>What</th></tr></thead><tbody>${data.map((r) => `<tr><td>${fdt(r.at)}</td><td>${esc(L[r.action] || r.action)}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div>
      <div class="modal-actions"><button class="btn btn-ghost" data-close type="button">Close</button></div>`, true);
  }

  EXT.nav.push(['mcq', 'MCQ Tests'], ['mcqres', 'MCQ Results']);
  EXT.views.mcq = tests; EXT.views.mcqres = results;
})();
