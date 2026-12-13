import { db } from '../supabase.js';
import { groups, groupNames } from '../data.js';
// SMART EYE
export function createLearningModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, subjectMark, subjectLabel } = ctx;
  const { state } = ctx;
  async function weekChoices(fallback) { const {data,error}=await db.from('site_week_cycle').select('current_week_number,prep_week_number').eq('id',1).maybeSingle(); if(error) return {current:Number(fallback||state.currentWeek||1),prep:Number(fallback||state.currentWeek||1)+1}; return {current:Number(data?.current_week_number||state.currentWeek||1),prep:Number(data?.prep_week_number||Number(data?.current_week_number||state.currentWeek||1)+1)}; }
  function weekPicker(choices, selected) { return `<div class="field public-week-picker"><label>عرض الأسبوع</label><select id="publicWeekPicker"><option value="${choices.current}" ${Number(selected)===choices.current?'selected':''}>الحالي — الأسبوع ${choices.current}</option><option value="${choices.prep}" ${Number(selected)===choices.prep?'selected':''}>القادم — الأسبوع ${choices.prep}</option></select><p class="small dim">اختيار الأسبوع يغيّر العرض فقط؛ ولا يفتح المشاركة قبل نشر الأسبوع.</p></div>`; }
async function renderContent(weekParam) { const body = $('pageBody'); const choices=await weekChoices(state.currentWeek); const week = Number(weekParam || choices.current); const [{ data: subjects, error: se }, { data: items, error: ie }] = await Promise.all([db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order'), db.from('content_items').select('id,subject_id,title,summary,sort_order,week_number,image_path').eq('status', 'published').eq('week_number', week).order('sort_order')]); if (se)
    throw se; if (ie)
    throw ie; body.innerHTML = weekPicker(choices,week)+`<div class="section-kicker">الأسبوع ${week}</div>` + groups.map(g => { const ss = (subjects || []).filter(s => s.group_key === g.key); return `<section class="panel"><h3 class="panel-title">${g.name}</h3><div class="stack">${ss.map(s => { const its = (items || []).filter(i => i.subject_id === s.id); return `<div class="item-card"><h3 class="subject-heading">${subjectLabel(s,20)}</h3>${its.length ? its.map(i => `<div class="content-entry">${i.image_path ? `<img class="content-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(i.image_path).data.publicUrl)}" alt="${esc(i.title)}" loading="lazy">` : ''}<div><strong>${esc(i.title)}</strong>${i.summary ? `<div class="small dim">${esc(i.summary)}</div>` : ''}</div></div>`).join('') : '<div class="small dim">لا توجد دروس منشورة حاليًا.</div>'}</div>`; }).join('')}</div></section>`; }).join(''); $('publicWeekPicker').onchange=()=>renderContent(Number($('publicWeekPicker').value)).catch(e=>notify(e.message,'error')); }

async function renderChallenges(weekParam) { const body = $('pageBody'); const week = Number(weekParam || state.currentWeek || 1); const { data, error } = await db.from('challenges').select('id,title,description,cover_image_path,max_points,duration_minutes,status,published_at,closes_at,results_published_at,week_number').in('status', ['published', 'closed']).eq('week_number', week).order('published_at', { ascending: false }); if (error)
    throw error; const [{data:mine,error:me},{data:sessions,error:sessionError}] = await Promise.all([db.from('challenge_submissions').select('id,challenge_id,submitted_at').eq('user_id',state.user.id),db.from('challenge_sessions').select('id,challenge_id,status,started_at').eq('user_id',state.user.id)]); if(me)throw me; if(sessionError)throw sessionError; const sent = new Map((mine || []).map(s => [s.challenge_id, s])); const sessionMap=new Map((sessions||[]).map(s=>[s.challenge_id,s])); body.innerHTML = (data || []).length ? (data || []).map(c => `<section class="panel"><div class="row"><span class="eyebrow">${c.status === 'closed' ? 'مغلق' : 'منشور'}</span><span class="pill">${formatPoints(c.max_points)} كحد أقصى</span></div><h3 class="panel-title" style="margin-top:13px">${esc(c.title)}</h3><p class="muted small" style="line-height:2">${esc(c.description || '')}</p><div class="page-tools"><span class="small dim">المدة: ${c.duration_minutes} دقيقة</span>${c.closes_at ? `<span class="small dim">الإغلاق: ${new Date(c.closes_at).toLocaleString('ar')}</span>` : ''}</div>${sent.has(c.id) ? `<div class="notice success">تم إرسال مشاركتك في هذا التحدي.</div>` : sessionMap.get(c.id)?.status === 'in_progress' ? `<button class="action" data-challenge="${c.id}">استكمال المشاركة</button>` : sessionMap.get(c.id)?.status === 'expired' ? `<div class="notice">انتهت مدة محاولتك ولم تُحفظ إجابة قابلة للتسليم.</div>` : Number(c.week_number) === Number(state.currentWeek) && c.status === 'published' && new Date(c.closes_at) > new Date() ? `<button class="action" data-challenge="${c.id}">بدء التحدي</button>` : `<div class="small dim">${c.results_published_at ? 'أُعلنت النتائج.' : 'هذا الأسبوع محفوظ في الأرشيف؛ المشاركة غير متاحة.'}</div>`}${c.results_published_at ? `<span class="pill">أُعلنت النتائج</span><div class="released-results" data-released-results="${c.id}"></div>` : ''}<div id="challengeDetail-${c.id}"></div></section>`).join('') : empty('لا توجد تحديات منشورة حاليًا.'); body.querySelectorAll('[data-challenge]').forEach(b => b.onclick = () => openChallenge(b.dataset.challenge)); body.querySelectorAll('[data-released-results]').forEach(el => renderReleasedResults(el, el.dataset.releasedResults).catch(e => { el.textContent = e.message; })); }

async function renderReleasedResults(host, challengeId) {
    const { data: submissions, error } = await db.from('challenge_submissions').select('id,user_id,answer_text,submitted_at').eq('challenge_id', challengeId).order('submitted_at');
    if (error) throw error;
    const ids = (submissions || []).map(x => x.id);
    if (!ids.length) { host.innerHTML = empty('لا توجد نتائج منشورة.'); return; }
    const [{ data: results, error: re }, { data: profiles, error: pe }] = await Promise.all([db.from('challenge_results').select('submission_id,points_awarded,place_number').in('submission_id', ids).order('place_number'), db.from('profiles').select('id,display_name').in('id', [...new Set(submissions.map(x => x.user_id))])]);
    if (re) throw re; if (pe) throw pe;
    const names = new Map((profiles || []).map(x => [x.id, x.display_name]));
    const answers = new Map((submissions || []).map(x => [x.id, x]));
    host.innerHTML = `<section class="results-panel"><div class="eyebrow">النتائج والتتويج</div>${(results || []).map(r => { const a=answers.get(r.submission_id); return `<article class="result-row"><div><span class="result-place">${r.place_number === 1 ? 'الأول' : r.place_number === 2 ? 'الثاني' : r.place_number === 3 ? 'الثالث' : `المركز ${r.place_number}`}</span><strong>${esc(names.get(a?.user_id) || 'مشارك')}</strong><p class="small muted">${esc(a?.answer_text || '')}</p></div><span class="score">${Number(r.points_awarded).toLocaleString('en-US')}</span></article>`; }).join('')}</section>`;
}

async function renderArchive(weekParam) {
    const body = $('pageBody');
    const { data: weeks, error } = await db.from('site_public_weeks').select('week_number,started_at,ended_at').order('week_number', { ascending: false });
    if (error) throw error;
    if (!weekParam) { body.innerHTML = `<div class="archive-list">${(weeks || []).map(w => `<a class="archive-week" href="#archive/${w.week_number}"><span class="eyebrow">${w.ended_at ? 'أسبوع مؤرشف' : 'الأسبوع الحالي'}</span><strong>الأسبوع ${w.week_number}</strong><span class="small muted">${w.started_at ? new Date(w.started_at).toLocaleDateString('ar') : ''}</span><span class="archive-arrow">↙</span></a>`).join('') || empty('لا توجد أسابيع في الأرشيف بعد.')}</div>`; return; }
    const week = Number(weekParam); if (!Number.isInteger(week) || week < 1) { body.innerHTML = empty('رقم الأسبوع غير صالح.'); return; }
    body.innerHTML = `<div class="panel soft"><div class="eyebrow">الأرشيف الأسبوعي</div><h2 class="panel-title">الأسبوع ${week}</h2><p class="small muted">اختر القسم الذي تريد مراجعته.</p><div class="archive-links"><a class="action secondary" href="#content/${week}">المحتويات</a><a class="action secondary" href="#questions/${week}">الاختبارات والتصحيح</a><a class="action secondary" href="#challenges/${week}">التحديات والنتائج</a></div><a class="crumb" href="#archive">العودة إلى الأسابيع</a></div>`;
}

async function openChallenge(id) {
    const host = $('challengeDetail-' + id); if (!host) return;
    host.innerHTML = '<div class="loading">جارٍ تحميل التحدي…</div>';
    const [{data:c,error:ce},{data:atts,error:ae},{data:mine,error:me},{data:existingSession,error:sessionError}] = await Promise.all([
      db.from('challenges').select('*').eq('id',id).single(),
      db.from('challenge_attachments').select('*').eq('challenge_id',id).order('sort_order'),
      db.from('challenge_submissions').select('id,answer_text,submitted_at').eq('challenge_id',id).eq('user_id',state.user.id).maybeSingle(),
      db.from('challenge_sessions').select('id,challenge_id,status,started_at,draft_text').eq('challenge_id',id).eq('user_id',state.user.id).maybeSingle()
    ]);
    if(ce)throw ce;if(ae)throw ae;if(me)throw me;if(sessionError)throw sessionError;
    const attachments=(atts||[]).map(a=>a.attachment_type==='text'?`<div class="panel soft"><p class="muted" style="white-space:pre-wrap;line-height:2">${esc(a.text_content)}</p></div>`:`<figure class="challenge-image"><img src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(a.storage_path).data.publicUrl)}" alt="${esc(a.alt_text||'مرفق بصري للتحدي')}"><figcaption>${esc(a.alt_text||'')}</figcaption></figure>`).join('');
    if(mine){host.innerHTML=`<div class="footerline"></div>${attachments}<div class="panel soft"><div class="notice success">تم إرسال مشاركتك بتاريخ ${new Date(mine.submitted_at).toLocaleString('ar')}.</div><div style="white-space:pre-wrap;line-height:2;margin-top:12px">${esc(mine.answer_text)}</div></div>`;return;}
    let session=existingSession;
    const canStart=Number(c.week_number)===Number(state.currentWeek)&&c.status==='published'&&new Date(c.closes_at)>new Date();
    if(session?.status==='in_progress'||canStart){
      const {data:startData,error:startError}=await db.rpc('smart_eye_start_challenge_session',{p_challenge_id:id});
      if(startError)throw startError; session=Array.isArray(startData)?startData[0]:startData;
      if(session?.status==='submitted'){
        const {data:submitted,error:submittedError}=await db.from('challenge_submissions').select('id,answer_text,submitted_at').eq('challenge_id',id).eq('user_id',state.user.id).maybeSingle();
        if(submittedError)throw submittedError;
        if(submitted){host.innerHTML=`<div class="footerline"></div>${attachments}<div class="notice success">انتهى الوقت وسُلّمت إجابتك المحفوظة تلقائيًا.</div><p class="muted">${esc(submitted.answer_text)}</p>`;return;}
      }
    }
    if(!session || session.status!=='in_progress'){
      host.innerHTML=`<div class="footerline"></div>${attachments}${session?.status==='expired'?'<div class="notice">انتهت مدة محاولتك ولم تُحفظ إجابة قابلة للتسليم.</div>':empty('انتهى وقت استقبال المشاركات.')}`;return;
    }
    const deadline=new Date(session.deadline_at).getTime();
    host.innerHTML=`<div class="footerline"></div>${attachments}<form id="challengeForm" class="panel"><div class="row"><div class="eyebrow">مساحة المشاركة</div><span class="pill" id="challengeClock">--:--</span></div><p class="small muted">تُحفظ مسودتك تلقائيًا. ينتهي وقت المحاولة عند وصول المؤقت إلى الصفر.</p><div class="field"><label>إجابتك</label><textarea id="challengeAnswer" maxlength="30000" required placeholder="اكتب مشاركتك هنا…">${esc(session.draft_text||'')}</textarea></div><button class="action" id="submitChallenge">إرسال المشاركة نهائيًا</button><div class="notice" id="challengeNotice" aria-live="polite">لا يمكن تعديل المشاركة بعد إرسالها.</div></form>`;
    const form=$('challengeForm'), answer=$('challengeAnswer'), notice=$('challengeNotice'), submit=$('submitChallenge');
    let saveTimer=null, saving=Promise.resolve(), finishing=false, timer=null;
    const saveDraft=async()=>{const value=answer.value;if(value.length>30000)return; saving=(async()=>{const {error}=await db.rpc('smart_eye_save_challenge_draft',{p_session_id:session.session_id,p_draft_text:value});if(error)throw error;})();try{await saving;notice.textContent='حُفظت المسودة تلقائيًا.';notice.className='notice success';}catch(err){notice.textContent='تعذّر حفظ المسودة: '+err.message;notice.className='notice error';}};
    answer.addEventListener('input',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,550);});
    const finish=async(auto=false)=>{if(finishing)return;finishing=true;clearTimeout(saveTimer);if(timer)clearInterval(timer);submit.disabled=true;try{if(auto){try{await saving;}catch(_){}}const {data,error}=await db.rpc('smart_eye_finish_challenge_session',{p_session_id:session.session_id,p_answer_text:answer.value,p_auto:auto});if(error)throw error;const result=Array.isArray(data)?data[0]:data;if(result?.final_status==='submitted'){host.innerHTML=`<div class="footerline"></div>${attachments}<div class="notice success">${auto?'انتهى الوقت وسُلّمت مسودتك المحفوظة تلقائيًا.':'تم إرسال مشاركتك بنجاح.'}</div>`;notify('تم استلام المشاركة.','success');}else{host.innerHTML=`<div class="notice">انتهت مدة التحدي دون إجابة محفوظة قابلة للتسليم.</div>`;} }catch(err){notice.textContent=err.message;notice.className='notice error';submit.disabled=false;finishing=false;}};
    form.onsubmit=async e=>{e.preventDefault();if(!answer.value.trim())return notify('اكتب إجابتك قبل التسليم.','error');if(!confirm('تأكيد إرسال المشاركة؟ لن تتمكن من تعديلها بعد الإرسال.'))return;await finish(false);};
    const tick=()=>{if(!host.isConnected)return;const left=Math.max(0,Math.floor((deadline-Date.now())/1000));const clock=$('challengeClock');if(clock)clock.textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;if(left===0&&!finishing){notice.textContent='انتهى الوقت؛ جارٍ تسليم آخر مسودة محفوظة.';finish(true);}};
    tick();timer=setInterval(()=>{if(!host.isConnected){clearInterval(timer);clearTimeout(saveTimer);return;}tick();},1000);
}

async function renderQuestions(weekParam) { const body = $('pageBody'); const choices=await weekChoices(state.currentWeek); const week = Number(weekParam || choices.current || 0); if (!week) {
    body.innerHTML = empty('لا توجد اختبارات منشورة حاليًا.');
    return;
} const [{ data: exams, error: ee }, { data: subjects, error: se }] = await Promise.all([db.from('weekly_exams').select('*').eq('week_number', week).in('status', ['published', 'closed']).order('group_key'), db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order')]); if (ee)
    throw ee; if (se)
    throw se; const { data: attempts, error: ae } = await db.from('exam_attempts').select('id,exam_id,status,score,submitted_at').eq('user_id', state.user.id); if (ae)
    throw ae; const amap = new Map((attempts || []).map(a => [a.exam_id, a])); body.innerHTML = weekPicker(choices,week)+groups.map(g => { const e = (exams || []).find(x => x.group_key === g.key); const a = e ? amap.get(e.id) : null; return `<section class="panel"><div class="row"><div><div class="eyebrow">${g.name}</div><h3 class="panel-title" style="margin:8px 0 0">${esc(e?.title || g.name)}</h3></div><span class="pill">${g.points} درجة</span></div><p class="small muted">${g.subjects.length} مواد · محاولة واحدة</p>${!e ? empty('لم يُنشر هذا الاختبار بعد.') : a?.status === 'submitted' ? `<div class="notice success">أنهيت الاختبار · نتيجتك ${Number(a.score || 0)} درجة</div><button class="action secondary" data-review="${e.id}">عرض التصحيح</button>` : a?.status === 'abandoned' ? `<div class="notice">تم إلغاء مشاركتك في هذا الاختبار، ولا تتوفر محاولة أخرى.</div>` : a?.status === 'in_progress' ? `<button class="action" data-start="${e.id}">استكمال الاختبار</button><div class="small dim" style="margin-top:10px">المدة: ${e.duration_minutes} دقيقة</div>` : e.status === 'published' && Number(week) === Number(state.currentWeek) && new Date(e.closes_at) > new Date() ? `<button class="action" data-start="${e.id}">دخول الاختبار</button><div class="small dim" style="margin-top:10px">المدة: ${e.duration_minutes} دقيقة</div>` : `<div class="notice">انتهى الاختبار؛ لا تتوفر محاولة جديدة.</div>`}</section>`; }).join(''); $('publicWeekPicker').onchange=()=>renderQuestions(Number($('publicWeekPicker').value)).catch(e=>notify(e.message,'error')); body.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startExam(b.dataset.start)); body.querySelectorAll('[data-review]').forEach(b => b.onclick = () => reviewExam(b.dataset.review)); }

async function startExam(examId) {
    const { data: exam, error: examError } = await db.from('weekly_exams').select('*').eq('id', examId).single();
    if (examError) throw examError;
    const { data: ownAttempt, error: ownError } = await db.from('exam_attempts').select('*').eq('exam_id', examId).eq('user_id', state.user.id).maybeSingle();
    if (ownError) throw ownError;

    if (ownAttempt?.status === 'in_progress') {
        state.activeExam = exam;
        state.activeAttempt = ownAttempt;
        if (exam.status !== 'published' || new Date(exam.closes_at) <= new Date()) {
            notify('انتهى وقت الاختبار؛ جارٍ تسليم الإجابات المحفوظة.');
            await renderExamForm();
            return;
        }
        if (!confirm('لديك محاولة غير مكتملة لهذا الاختبار. هل تريد استكمالها؟')) return;
        await renderExamForm();
        return;
    }

    if (exam.status !== 'published' || new Date(exam.closes_at) <= new Date()) {
        notify('انتهى وقت هذا الاختبار.');
        return;
    }

    const { data: activeAttempts, error: activeError } = await db.from('exam_attempts').select('id,exam_id,started_at').eq('user_id', state.user.id).eq('status','in_progress');
    if (activeError) throw activeError;
    const otherActive = (activeAttempts || [])[0];
    if (otherActive) {
        const { data: activeExam, error: activeExamError } = await db.from('weekly_exams').select('*').eq('id',otherActive.exam_id).single();
        if (activeExamError) throw activeExamError;
        state.activeExam = activeExam;
        state.activeAttempt = otherActive;
        notify('لديك اختبار بدأته ولم تُنهه؛ أعدنا فتح محاولتك الحالية.');
        await renderExamForm();
        return;
    }

    if (!confirm('هذا الاختبار متاح بمحاولة واحدة فقط. الخروج اليدوي يلغي مشاركتك. هل تريد البدء؟')) return;
    const ins = await db.from('exam_attempts').insert({ exam_id: examId, user_id: state.user.id, status: 'in_progress' }).select().single();
    if (ins.error) {
        if (ins.error.code === '23505') {
            const retry = await db.from('exam_attempts').select('*').eq('exam_id',examId).eq('user_id',state.user.id).single();
            if (retry.error) throw retry.error;
            if (retry.data.status === 'in_progress') { state.activeExam=exam; state.activeAttempt=retry.data; await renderExamForm(); return; }
        }
        throw ins.error;
    }
    state.activeExam = exam;
    state.activeAttempt = ins.data;
    await renderExamForm();
}

async function renderExamForm() {
    const body = $('pageBody');
    const [{ data: qs, error: qe }, { data: ss, error: se }, { data: answers, error: ae }] = await Promise.all([db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order)').eq('exam_id', state.activeExam.id).order('sort_order'), db.from('subjects').select('id,name_ar').eq('is_active', true), db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', state.activeAttempt.id)]);
    if (qe)
        throw qe;
    if (se)
        throw se;
    if (ae)
        throw ae;
    const ans = new Map((answers || []).map(a => [a.question_id, a.selected_option_id]));
    const sm = new Map((ss || []).map(s => [s.id, s.name_ar]));
    const attemptDeadline = new Date(state.activeAttempt.started_at).getTime() + Number(state.activeExam.duration_minutes || 0) * 60000;
    const effectiveDeadline = Math.min(attemptDeadline || Infinity, new Date(state.activeExam.closes_at).getTime());
    let timer = Math.max(0, Math.floor((effectiveDeadline - Date.now()) / 1000));
    body.innerHTML = `<div class="panel"><div class="row"><div><div class="eyebrow">${groupNames[state.activeExam.group_key]}</div><h3 class="panel-title">${esc(state.activeExam.title)}</h3></div><span class="pill" id="examClock">${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}</span></div><p class="small dim">تُحفظ إجاباتك تلقائيًا. يمكنك التنقل داخل الاختبار قبل التسليم.</p><div id="examQuestions">${(qs || []).map((q, i) => `<article class="question"><div class="eyebrow">${subjectMark(q.subject_id,16)} ${esc(sm.get(q.subject_id) || '')} · ${Number(q.points)} درجة</div><h4>${i + 1}. ${esc(q.question_text)}</h4>${q.image_path ? `<a class="question-image-link" href="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" target="_blank" rel="noopener"><img class="question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال ${i+1}" loading="lazy"></a>` : ''}${(q.question_options || []).sort((x, y) => x.sort_order - y.sort_order).map(o => `<label class="option"><input type="radio" name="q_${q.id}" value="${o.id}" ${ans.get(q.id) === o.id ? 'checked' : ''}><span>${esc(o.option_text)}</span></label>`).join('')}</article>`).join('')}</div><div class="page-tools"><button class="action" id="submitExam">تسليم الاختبار</button><button class="action danger" id="abandonExam">خروج وإلغاء المشاركة</button></div><div class="notice" id="examNotice" aria-live="polite"></div></div>`;
    body.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', () => saveExamAnswer(r.name.slice(2), r.value)));
    $('submitExam').onclick = submitExam;
    $('abandonExam').onclick = abandonExam;
    const clock = $('examClock');
    const update = () => { const left = Math.max(0, Math.floor((effectiveDeadline - Date.now()) / 1000)); clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; if (left === 0 && !window.__smartEyeExpirySubmitting) {
        window.__smartEyeExpirySubmitting = true;
        clock.textContent = 'انتهى الوقت';
        $('examNotice').textContent = 'انتهى الوقت؛ جارٍ تسليم الإجابات المحفوظة تلقائيًا.';
        submitExam(true).finally(() => { window.__smartEyeExpirySubmitting = false; });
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

async function submitExam(auto = false) { if (!auto && !confirm('تأكيد تسليم الاختبار؟ لن تتمكن من تعديل إجاباتك بعد التسليم.'))
    return; const b = $('submitExam'); b.disabled = true; try {
    const { data, error } = await db.rpc('submit_exam_attempt', { p_attempt_id: state.activeAttempt.id });
    if (error)
        throw error;
    state.activeAttempt = null;
    state.activeExam = null;
    notify(`${auto ? 'انتهى الوقت وسُلّم الاختبار تلقائيًا.' : 'تم تسليم الاختبار.'} نتيجتك: ${Number(data?.[0]?.final_score ?? 0)} درجة.`, 'success');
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

async function reviewExam(examId) { const body = $('pageBody'); const [{ data: e, error: ee }, { data: qs, error: qe }] = await Promise.all([db.from('weekly_exams').select('*').eq('id', examId).single(), db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order),question_answer_keys(correct_option_id,explanation)').eq('exam_id', examId).order('sort_order')]); if (ee)
    throw ee; if (qe)
    throw qe; if (e.status !== 'closed') {
    notify('التصحيح سيظهر بعد إغلاق الاختبار.');
    return;
} const { data: a } = await db.from('exam_attempts').select('id').eq('exam_id', examId).eq('user_id', state.user.id).single(); const { data: answers } = await db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', a.id); const am = new Map((answers || []).map(x => [x.question_id, x.selected_option_id])); body.innerHTML = panel(`<h3 class="panel-title">مراجعة الاختبار</h3>${(qs || []).map((q, i) => { const key = q.question_answer_keys?.[0] || q.question_answer_keys; const correct = key?.correct_option_id; return `<div class="question"><h4>${i + 1}. ${esc(q.question_text)}</h4>${q.image_path ? `<a class="question-image-link" href="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" target="_blank" rel="noopener"><img class="question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال ${i+1}" loading="lazy"></a>` : ''}${(q.question_options || []).map(o => `<div class="option" style="${o.id === correct ? 'border-color:rgba(166,181,160,.5);' : ''}${am.get(q.id) === o.id && o.id !== correct ? 'border-color:rgba(193,140,145,.5);' : ''}">${esc(o.option_text)} ${o.id === correct ? '— الإجابة الصحيحة' : ''}${am.get(q.id) === o.id ? ' · إجابتك' : ''}</div>`).join('')}${key?.explanation ? `<p class="small muted">${esc(key.explanation)}</p>` : ''}</div>`; }).join('')}`); }

  return { renderContent, renderChallenges, openChallenge, renderQuestions, renderArchive, startExam, renderExamForm, saveExamAnswer, submitExam, abandonExam, reviewExam };
}
 
 
