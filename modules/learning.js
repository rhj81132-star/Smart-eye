import { db } from '../supabase.js';
import { groups, groupNames } from '../data.js';

export function createLearningModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify } = ctx;
  const { state } = ctx;
async function renderContent() { const body = $('pageBody'); const [{ data: subjects, error: se }, { data: items, error: ie }] = await Promise.all([db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order'), db.from('content_items').select('id,subject_id,title,summary,sort_order').eq('status', 'published').order('sort_order')]); if (se)
    throw se; if (ie)
    throw ie; body.innerHTML = groups.map(g => { const ss = (subjects || []).filter(s => s.group_key === g.key); return `<section class="panel"><h3 class="panel-title">${g.name}</h3><div class="stack">${ss.map(s => { const its = (items || []).filter(i => i.subject_id === s.id); return `<div class="item-card"><h3>${esc(s.name_ar)}</h3>${its.length ? its.map(i => `<div class="achievement"><div><strong>${esc(i.title)}</strong>${i.summary ? `<div class="small dim">${esc(i.summary)}</div>` : ''}</div></div>`).join('') : '<div class="small dim">لا توجد دروس منشورة حاليًا.</div>'}</div>`; }).join('')}</div></section>`; }).join(''); }

async function renderChallenges() { const body = $('pageBody'); const { data, error } = await db.from('challenges').select('id,title,description,cover_image_path,max_points,duration_minutes,status,published_at,closes_at,results_published_at').in('status', ['published', 'closed']).order('published_at', { ascending: false }); if (error)
    throw error; const mine = await db.from('challenge_submissions').select('id,challenge_id,submitted_at').eq('user_id', state.user.id); if (mine.error)
    throw mine.error; const sent = new Map((mine.data || []).map(s => [s.challenge_id, s])); body.innerHTML = (data || []).length ? (data || []).map(c => `<section class="panel"><div class="row"><span class="eyebrow">${c.status === 'closed' ? 'مغلق' : 'منشور'}</span><span class="pill">${formatPoints(c.max_points)} كحد أقصى</span></div><h3 class="panel-title" style="margin-top:13px">${esc(c.title)}</h3><p class="muted small" style="line-height:2">${esc(c.description || '')}</p><div class="page-tools"><span class="small dim">المدة: ${c.duration_minutes} دقيقة</span>${c.closes_at ? `<span class="small dim">الإغلاق: ${new Date(c.closes_at).toLocaleString('ar')}</span>` : ''}</div>${sent.has(c.id) ? `<div class="notice success">تم إرسال مشاركتك في هذا التحدي.</div>` : `<button class="action" data-challenge="${c.id}">عرض التحدي والمشاركة</button>`}${c.results_published_at ? `<span class="pill">أُعلنت النتائج</span>` : ''}<div id="challengeDetail-${c.id}"></div></section>`).join('') : empty('لا توجد تحديات منشورة حاليًا.'); body.querySelectorAll('[data-challenge]').forEach(b => b.onclick = () => openChallenge(b.dataset.challenge)); }

async function openChallenge(id) {
    const host = $('challengeDetail-' + id);
    if (!host)
        return;
    host.innerHTML = '<div class="loading">جارٍ تحميل التحدي…</div>';
    const [{ data: c, error: ce }, { data: atts, error: ae }, { data: mine, error: me }] = await Promise.all([db.from('challenges').select('*').eq('id', id).single(), db.from('challenge_attachments').select('*').eq('challenge_id', id).order('sort_order'), db.from('challenge_submissions').select('id,answer_text,submitted_at').eq('challenge_id', id).eq('user_id', state.user.id).maybeSingle()]);
    if (ce)
        throw ce;
    if (ae)
        throw ae;
    if (me)
        throw me;
    host.innerHTML = `<div class="footerline"></div>${(atts || []).map(a => a.attachment_type === 'text' ? `<div class="panel soft"><p class="muted" style="white-space:pre-wrap;line-height:2">${esc(a.text_content)}</p></div>` : `<div class="panel soft small">مرفق بصري: ${esc(a.alt_text || 'صورة مرفقة')}</div>`).join('')}${mine ? `<div class="panel soft"><div class="notice success">تم إرسال مشاركتك بتاريخ ${new Date(mine.submitted_at).toLocaleString('ar')}.</div><div style="white-space:pre-wrap;line-height:2;margin-top:12px">${esc(mine.answer_text)}</div></div>` : c.status === 'published' && new Date(c.closes_at) > new Date() ? `<form id="challengeForm"><div class="field"><label>إجابتك</label><textarea id="challengeAnswer" maxlength="30000" required placeholder="اكتب مشاركتك هنا…"></textarea></div><button class="action">إرسال المشاركة نهائيًا</button><div class="notice" id="challengeNotice">لا يمكن تعديل المشاركة بعد إرسالها.</div></form>` : empty('انتهى وقت استقبال المشاركات.')}`;
    const f = $('challengeForm');
    if (f)
        f.onsubmit = async (e) => { e.preventDefault(); if (!confirm('تأكيد إرسال المشاركة؟ لن تتمكن من تعديلها بعد الإرسال.'))
            return; const b = e.submitter; b.disabled = true; try {
            const { error } = await db.from('challenge_submissions').insert({ challenge_id: id, user_id: state.user.id, answer_text: $('challengeAnswer').value.trim() });
            if (error)
                throw error;
            host.innerHTML = '<div class="notice success">تم إرسال مشاركتك بنجاح.</div>';
            notify('تم استلام المشاركة.', 'success');
        }
        catch (err) {
            $('challengeNotice').textContent = err.message;
            b.disabled = false;
        } };
}

async function renderQuestions() { const body = $('pageBody'); if (!state.currentWeek) {
    body.innerHTML = empty('لا توجد اختبارات منشورة حاليًا.');
    return;
} const [{ data: exams, error: ee }, { data: subjects, error: se }] = await Promise.all([db.from('weekly_exams').select('*').eq('week_number', state.currentWeek).in('status', ['published', 'closed']).order('group_key'), db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order')]); if (ee)
    throw ee; if (se)
    throw se; const { data: attempts, error: ae } = await db.from('exam_attempts').select('id,exam_id,status,score,submitted_at').eq('user_id', state.user.id); if (ae)
    throw ae; const amap = new Map((attempts || []).map(a => [a.exam_id, a])); body.innerHTML = groups.map(g => { const e = (exams || []).find(x => x.group_key === g.key); const a = e ? amap.get(e.id) : null; return `<section class="panel"><div class="row"><div><div class="eyebrow">${g.name}</div><h3 class="panel-title" style="margin:8px 0 0">${esc(e?.title || g.name)}</h3></div><span class="pill">${g.points} درجة</span></div><p class="small muted">${g.subjects.length} مواد · محاولة واحدة</p>${!e ? empty('لم يُنشر هذا الاختبار بعد.') : a?.status === 'submitted' ? `<div class="notice success">أنهيت الاختبار · نتيجتك ${Number(a.score || 0)} درجة</div><button class="action secondary" data-review="${e.id}">عرض التصحيح</button>` : a?.status === 'abandoned' ? `<div class="notice">تم إلغاء مشاركتك في هذا الاختبار، ولا تتوفر محاولة أخرى.</div>` : `<button class="action" data-start="${e.id}">دخول الاختبار</button><div class="small dim" style="margin-top:10px">المدة: ${e.duration_minutes} دقيقة</div>`}</section>`; }).join(''); body.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startExam(b.dataset.start)); body.querySelectorAll('[data-review]').forEach(b => b.onclick = () => reviewExam(b.dataset.review)); }

async function startExam(examId) { const body = $('pageBody'); const { data: e, error } = await db.from('weekly_exams').select('*').eq('id', examId).single(); if (error)
    throw error; if (e.status !== 'published' || new Date(e.closes_at) <= new Date()) {
    notify('انتهى وقت هذا الاختبار.');
    return;
} if (!confirm('هذا الاختبار متاح بمحاولة واحدة فقط. الخروج اليدوي يلغي مشاركتك. هل تريد البدء؟'))
    return; let { data: a, error: ae } = await db.from('exam_attempts').select('*').eq('exam_id', examId).eq('user_id', state.user.id).maybeSingle(); if (ae)
    throw ae; if (!a) {
    const ins = await db.from('exam_attempts').insert({ exam_id: examId, user_id: state.user.id, status: 'in_progress' }).select().single();
    if (ins.error)
        throw ins.error;
    a = ins.data;
} if (a.status !== 'in_progress') {
    notify('لا توجد محاولة نشطة لهذا الاختبار.');
    renderQuestions();
    return;
} state.activeExam = e; state.activeAttempt = a; await renderExamForm(); }

async function renderExamForm() {
    const body = $('pageBody');
    const [{ data: qs, error: qe }, { data: ss, error: se }, { data: answers, error: ae }] = await Promise.all([db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,question_options(id,option_text,sort_order)').eq('exam_id', state.activeExam.id).order('sort_order'), db.from('subjects').select('id,name_ar').eq('is_active', true), db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', state.activeAttempt.id)]);
    if (qe)
        throw qe;
    if (se)
        throw se;
    if (ae)
        throw ae;
    const ans = new Map((answers || []).map(a => [a.question_id, a.selected_option_id]));
    const sm = new Map((ss || []).map(s => [s.id, s.name_ar]));
    let timer = Math.max(0, Math.floor((new Date(state.activeExam.closes_at).getTime() - Date.now()) / 1000));
    body.innerHTML = `<div class="panel"><div class="row"><div><div class="eyebrow">${groupNames[state.activeExam.group_key]}</div><h3 class="panel-title">${esc(state.activeExam.title)}</h3></div><span class="pill" id="examClock">${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}</span></div><p class="small dim">تُحفظ إجاباتك تلقائيًا. يمكنك التنقل داخل الاختبار قبل التسليم.</p><div id="examQuestions">${(qs || []).map((q, i) => `<article class="question"><div class="eyebrow">${esc(sm.get(q.subject_id) || '')} · ${Number(q.points)} درجة</div><h4>${i + 1}. ${esc(q.question_text)}</h4>${(q.question_options || []).sort((x, y) => x.sort_order - y.sort_order).map(o => `<label class="option"><input type="radio" name="q_${q.id}" value="${o.id}" ${ans.get(q.id) === o.id ? 'checked' : ''}><span>${esc(o.option_text)}</span></label>`).join('')}</article>`).join('')}</div><div class="page-tools"><button class="action" id="submitExam">تسليم الاختبار</button><button class="action danger" id="abandonExam">خروج وإلغاء المشاركة</button></div><div class="notice" id="examNotice" aria-live="polite"></div></div>`;
    body.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', () => saveExamAnswer(r.name.slice(2), r.value)));
    $('submitExam').onclick = submitExam;
    $('abandonExam').onclick = abandonExam;
    const clock = $('examClock');
    const update = () => { const left = Math.max(0, Math.floor((new Date(state.activeExam.closes_at).getTime() - Date.now()) / 1000)); clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; if (left === 0) {
        clock.textContent = 'انتهى الوقت';
        $('submitExam').disabled = true;
        $('examNotice').textContent = 'انتهى وقت الاختبار. لا يمكن التسليم بعد الإغلاق.';
    } };
    update();
    const timerId = setInterval(() => { if (!clock.isConnected) {
        clearInterval(timerId);
        return;
    } update(); }, 1000);
}

async function saveExamAnswer(questionId, optionId) { const n = $('examNotice'); n.textContent = 'جارٍ حفظ الإجابة…'; const { error } = await db.from('exam_answers').upsert({ attempt_id: state.activeAttempt.id, question_id: questionId, selected_option_id: optionId }, { onConflict: 'attempt_id,question_id' }); if (error) {
    n.textContent = 'تعذّر حفظ الإجابة: ' + error.message;
    n.className = 'notice error';
}
else {
    n.textContent = 'حُفظت الإجابة.';
    n.className = 'notice success';
} }

async function submitExam() { if (!confirm('تأكيد تسليم الاختبار؟ لن تتمكن من تعديل إجاباتك بعد التسليم.'))
    return; const b = $('submitExam'); b.disabled = true; try {
    const { data, error } = await db.rpc('submit_exam_attempt', { p_attempt_id: state.activeAttempt.id });
    if (error)
        throw error;
    state.activeAttempt = null;
    state.activeExam = null;
    notify(`تم تسليم الاختبار. نتيجتك: ${Number(data?.[0]?.final_score ?? 0)} درجة.`, 'success');
    renderQuestions();
}
catch (e) {
    $('examNotice').textContent = e.message;
    b.disabled = false;
} }

async function abandonExam() { if (!confirm('سيؤدي الخروج إلى إلغاء مشاركتك نهائيًا ولن تتاح لك محاولة أخرى. هل تريد المتابعة؟'))
    return; const b = $('abandonExam'); b.disabled = true; try {
    const { error } = await db.rpc('abandon_exam_attempt', { p_attempt_id: state.activeAttempt.id });
    if (error)
        throw error;
    state.activeAttempt = null;
    state.activeExam = null;
    notify('أُلغيت مشاركتك في الاختبار.');
    renderQuestions();
}
catch (e) {
    $('examNotice').textContent = e.message;
    b.disabled = false;
} }

async function reviewExam(examId) { const body = $('pageBody'); const [{ data: e, error: ee }, { data: qs, error: qe }] = await Promise.all([db.from('weekly_exams').select('*').eq('id', examId).single(), db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,question_options(id,option_text,sort_order),question_answer_keys(correct_option_id,explanation)').eq('exam_id', examId).order('sort_order')]); if (ee)
    throw ee; if (qe)
    throw qe; if (e.status !== 'closed') {
    notify('التصحيح سيظهر بعد إغلاق الاختبار.');
    return;
} const { data: a } = await db.from('exam_attempts').select('id').eq('exam_id', examId).eq('user_id', state.user.id).single(); const { data: answers } = await db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', a.id); const am = new Map((answers || []).map(x => [x.question_id, x.selected_option_id])); body.innerHTML = panel(`<h3 class="panel-title">مراجعة الاختبار</h3>${(qs || []).map((q, i) => { const key = q.question_answer_keys?.[0] || q.question_answer_keys; const correct = key?.correct_option_id; return `<div class="question"><h4>${i + 1}. ${esc(q.question_text)}</h4>${(q.question_options || []).map(o => `<div class="option" style="${o.id === correct ? 'border-color:rgba(166,181,160,.5);' : ''}${am.get(q.id) === o.id && o.id !== correct ? 'border-color:rgba(193,140,145,.5);' : ''}">${esc(o.option_text)} ${o.id === correct ? '— الإجابة الصحيحة' : ''}${am.get(q.id) === o.id ? ' · إجابتك' : ''}</div>`).join('')}${key?.explanation ? `<p class="small muted">${esc(key.explanation)}</p>` : ''}</div>`; }).join('')}`); }

  return { renderContent, renderChallenges, openChallenge, renderQuestions, startExam, renderExamForm, saveExamAnswer, submitExam, abandonExam, reviewExam };
}
