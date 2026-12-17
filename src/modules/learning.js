import { db } from '../supabase.js';
import { groups, groupNames } from '../data.js';

export function createLearningModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, subjectMark, subjectLabel } = ctx;
  const { state } = ctx;
function challengeMiniMedal(kind, size=15) {
  const shapes={rosette:'<path d="M12 2.8 14.1 5l3-.1.8 2.9 2.5 1.7-1.2 2.8 1.2 2.8-2.5 1.7-.8 2.9-3-.1-2.1 2.2-2.1-2.2-3 .1-.8-2.9-2.5-1.7 1.2-2.8-1.2-2.8 2.5-1.7.8-2.9 3 .1Z"/><circle cx="12" cy="12" r="3.2"/>',laurel:'<path d="M8 20C3 15 3 8 7 4c3 3 4 7 2 11M16 20c5-5 5-12 1-16-3 3-4 7-2 11M8 20l4-5 4 5"/><path d="M7 8l3 2m-2 4 3 1m6-7-3 2m2 4-3 1"/>',diamond:'<path d="m12 2.8 8 8.2-8 10.2L4 11l8-8.2Z"/><path d="M4 11h16M8 6l4 15 4-15"/>',crown:'<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7Z"/><path d="M6 16h12"/>',star:'<path d="m12 2.5 2.7 6.1 6.6.6-5 4.4 1.5 6.5-5.8-3.4-5.8 3.4 1.5-6.5-5-4.4 6.6-.6L12 2.5Z"/>'};
  const path=shapes[kind]||shapes.laurel;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="engraved-medal" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}
  function weekLabel(value) {
    const names = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون','الحادي والعشرون','الثاني والعشرون','الثالث والعشرون','الرابع والعشرون','الخامس والعشرون','السادس والعشرون','السابع والعشرون','الثامن والعشرون','التاسع والعشرون','الثلاثون'];
    const n = Number(value);
    return Number.isInteger(n) && n > 0 && names[n - 1] ? `الأسبوع ${names[n - 1]}` : 'الأسبوع غير المحدد';
  }
async function renderContent(weekParam) { const body = $('pageBody'); const week = Number(weekParam || state.currentWeek || 1); const [{ data: subjects, error: se }, { data: items, error: ie }] = await Promise.all([db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order'), db.from('content_items').select('id,subject_id,title,summary,sort_order,week_number,image_path').eq('status', 'published').eq('week_number', week).order('sort_order')]); if (se)
    throw se; if (ie)
    throw ie; body.innerHTML = `<div class="section-kicker">${weekLabel(week)}</div>` + groups.map(g => { const ss = (subjects || []).filter(s => s.group_key === g.key); return `<section class="panel"><h3 class="panel-title">${g.name}</h3><div class="stack">${ss.map(s => { const its = (items || []).filter(i => i.subject_id === s.id); return `<div class="item-card"><h3 class="subject-heading">${subjectLabel(s,20)}</h3>${its.length ? its.map(i => `<div class="content-entry">${i.image_path ? `<img class="content-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(i.image_path).data.publicUrl)}" alt="${esc(i.title)}" loading="lazy">` : ''}<div><strong>${esc(i.title)}</strong>${i.summary ? `<div class="small dim">${esc(i.summary)}</div>` : ''}</div></div>`).join('') : '<div class="small dim">لا توجد دروس منشورة حاليًا.</div>'}</div>`; }).join('')}</div></section>`; }).join(''); }

async function renderChallenges(weekParam) { const body = $('pageBody'); const week = Number(weekParam || state.currentWeek || 1); const { data, error } = await db.from('challenges').select('id,title,description,cover_image_path,max_points,duration_minutes,status,published_at,closes_at,results_published_at,week_number').in('status', ['published', 'closed']).eq('week_number', week).order('published_at', { ascending: false }); if (error)
    throw error; const [{data:mine,error:me},{data:sessions,error:sessionError}] = await Promise.all([db.from('challenge_submissions').select('id,challenge_id,submitted_at').eq('user_id',state.user.id),db.from('challenge_sessions').select('id,challenge_id,status,started_at').eq('user_id',state.user.id)]); if(me)throw me; if(sessionError)throw sessionError; const sent = new Map((mine || []).map(s => [s.challenge_id, s])); const sessionMap=new Map((sessions||[]).map(s=>[s.challenge_id,s])); const now=Date.now(); body.innerHTML = (data || []).length ? (data || []).map(c => { const closed=c.status==='closed'||(c.closes_at&&new Date(c.closes_at).getTime()<=now); const canEnter=!closed&&Number(c.week_number)===Number(state.currentWeek)&&c.status==='published'; return `<section class="panel"><div class="row"><span class="eyebrow">${closed ? 'مغلق' : 'منشور'}</span><span class="pill">${formatPoints(c.max_points)} كحد أقصى</span></div><h3 class="panel-title" style="margin-top:13px">${esc(c.title)}</h3><p class="muted small" style="line-height:2">${esc(c.description || '')}</p><div class="page-tools"><span class="small dim">المدة: ${c.duration_minutes} دقيقة</span>${c.closes_at ? `<span class="small dim">الإغلاق: ${new Date(c.closes_at).toLocaleString('ar')}</span>` : ''}</div>${sent.has(c.id) ? `<div class="notice success">تم إرسال مشاركتك في هذا التحدي.</div>` : sessionMap.get(c.id)?.status === 'in_progress' && !closed ? `<button class="action" data-challenge="${c.id}">استكمال المشاركة</button>` : sessionMap.get(c.id)?.status === 'expired' ? `<div class="notice">انتهت مدة محاولتك ولم تُحفظ إجابة قابلة للتسليم.</div>` : canEnter ? `<button class="action" data-challenge="${c.id}">بدء التحدي</button>` : `<div class="small dim">${closed ? 'انتهى استقبال المشاركات.' : 'المشاركة غير متاحة لهذا الأسبوع.'}</div>`}${c.results_published_at ? `<div class="page-tools"><button type="button" class="action secondary" data-open-challenge-results="${c.id}">رؤية النتائج</button></div>` : ''}<div id="challengeDetail-${c.id}"></div></section>`; }).join('') : empty('لا توجد تحديات منشورة حاليًا.'); body.querySelectorAll('[data-challenge]').forEach(b => b.onclick = async () => { b.disabled=true; try { await openChallenge(b.dataset.challenge); } catch (error) { console.error('SMART EYE challenge load error:', error); const host=$('challengeDetail-'+b.dataset.challenge); if(host) { host.innerHTML=`<div class="notice error">تعذّر تحميل التحدي: ${esc(error?.message || 'خطأ غير معروف')}<div class="page-tools"><button type="button" class="action secondary compact" data-retry-challenge="${esc(b.dataset.challenge)}">إعادة المحاولة</button></div></div>`; const retry=host.querySelector('[data-retry-challenge]'); if(retry) retry.onclick=async()=>{retry.disabled=true;try{await openChallenge(retry.dataset.retryChallenge);}catch(retryError){host.innerHTML=`<div class="notice error">تعذّر تحميل التحدي: ${esc(retryError?.message||'خطأ غير معروف')}</div>`;}}; } } finally { b.disabled=false; } });
    body.querySelectorAll('[data-retry-challenge]').forEach(b=>b.onclick=async()=>{try{await openChallenge(b.dataset.retryChallenge);}catch(error){const host=$('challengeDetail-'+b.dataset.retryChallenge);if(host)host.innerHTML=`<div class="notice error">${esc(error?.message||'تعذّر تحميل التحدي.')}</div>`;}}); body.querySelectorAll('[data-open-challenge-results]').forEach(b => b.onclick=()=>{location.hash=`#challenge-results/${b.dataset.openChallengeResults}`;}); }

async function renderChallengeResultsPage(challengeId) {
    const body=$('pageBody');
    if(!challengeId){body.innerHTML=empty('لم يُحدّد التحدي المطلوب.');return;}
    body.innerHTML='<div class="loading">جارٍ تحميل نتائج التحدي…</div>';
    const host=document.createElement('div');
    body.replaceChildren(host);
    await renderReleasedResults(host,challengeId);
    const back=document.createElement('button'); back.type='button'; back.className='action secondary'; back.textContent='العودة إلى التحديات'; back.onclick=()=>{location.hash='#challenges';};
    host.prepend(back);
}

async function renderReleasedResults(host, challengeId) {
    const [{ data: challenge, error: ce }, { data: submissions, error: error }, { data: medalSetting, error: medalError }] = await Promise.all([
      db.from('challenges').select('id,title,week_number').eq('id', challengeId).single(),
      db.from('challenge_submissions').select('id,user_id,answer_text,submitted_at').eq('challenge_id', challengeId).order('submitted_at'),
      db.from('site_public_settings').select('setting_value').eq('setting_key','challenge_medal').maybeSingle()
    ]);
    if (ce) throw ce; if (error) throw error; if (medalError) throw medalError;
    const ids = (submissions || []).map(x => x.id);
    if (!ids.length) { host.innerHTML = empty('لا توجد مشاركات منشورة.'); return; }
    const [{ data: results, error: re }, { data: profiles, error: pe }] = await Promise.all([
      db.from('challenge_results').select('submission_id,points_awarded,place_number').in('submission_id', ids),
      db.from('profiles').select('id,display_name').in('id', [...new Set(submissions.map(x => x.user_id))])
    ]);
    if (re) throw re; if (pe) throw pe;
    const names = new Map((profiles || []).map(x => [x.id, x.display_name]));
    const resultMap = new Map((results || []).map(x => [x.submission_id, x]));
    const ordered = [...submissions].sort((a,b) => (resultMap.get(a.id)?.place_number ?? 9999) - (resultMap.get(b.id)?.place_number ?? 9999) || Number(resultMap.get(b.id)?.points_awarded ?? -1) - Number(resultMap.get(a.id)?.points_awarded ?? -1));
    const medal = challengeMiniMedal(String(medalSetting?.setting_value || 'laurel'));
    const mySubmission = submissions.find(x => x.user_id === state.user?.id);
    const myResult = mySubmission ? resultMap.get(mySubmission.id) : null;
    const row = (submission, index, winner=false) => { const r=resultMap.get(submission.id); const name=names.get(submission.user_id)||'مشارك'; return `<article class="challenge-result-person"><button type="button" class="challenge-result-person-toggle" aria-expanded="false" data-challenge-person="${submission.id}"><span>${winner && r?.place_number<=5 ? medal : ''}<strong>${esc(name)}</strong><small>${r ? `المركز ${Number(r.place_number)} · ${formatPoints(Number(r.points_awarded))}` : 'بانتظار اعتماد الدرجة'}</small></span><span class="challenge-result-open">عرض المشاركة ↗</span></button><div class="challenge-result-answer hidden" id="challengeSubmission-${submission.id}">${esc(submission.answer_text || '')}</div></article>`; };
    host.innerHTML = `<section class="challenge-week-results"><header class="challenge-week-results-hero"><div class="eyebrow">SMART EYE / WEEKLY CHALLENGE</div><h2>نتائج ${weekLabel(challenge.week_number)}</h2><p>${esc(challenge.title)}</p></header>${mySubmission ? `<section class="panel challenge-my-result"><div class="eyebrow">نتيجتك</div><h3>${myResult ? `${formatPoints(Number(myResult.points_awarded))}` : 'لم تُعتمد درجتك بعد'}</h3><p class="small muted">مشاركتك محفوظة ضمن نتائج هذا الأسبوع.</p><button type="button" class="action secondary compact" data-challenge-person="${mySubmission.id}" aria-expanded="false">عرض مشاركتي</button><div class="challenge-result-answer hidden" id="challengeSubmission-${mySubmission.id}">${esc(mySubmission.answer_text || '')}</div></section>` : ''}<section class="panel"><h3 class="panel-title">الفائزون</h3>${ordered.filter(x => Number(resultMap.get(x.id)?.place_number) <= 5).length ? ordered.filter(x => Number(resultMap.get(x.id)?.place_number) <= 5).map((x,i)=>row(x,i,true)).join('') : empty('لم تُعتمد المراكز بعد.')}</section><section class="panel"><h3 class="panel-title">درجات المشاركين</h3>${ordered.map((x,i)=>row(x,i,false)).join('')}</section></section>`;
    host.querySelectorAll('[data-challenge-person]').forEach(button => button.onclick=()=>{const id=button.dataset.challengePerson;const answer=host.querySelector(`#challengeSubmission-${CSS.escape(id)}`);if(!answer)return;const open=answer.classList.toggle('hidden')===false;button.setAttribute('aria-expanded',String(open));const label=button.querySelector('.challenge-result-open');if(label)label.textContent=open?'إخفاء المشاركة':'عرض المشاركة ↗';});
}

async function renderArchive() {
    const body = $('pageBody');
    // الأرشيف يبقى فارغًا حتى انتهاء الأسبوع الأول؛ لا توجد قائمة اختيار أسابيع الآن.
    body.innerHTML = `<section class="panel soft"><div class="eyebrow">ARCHIVE</div><h2 class="panel-title" style="margin-top:8px">الأرشيف الأسبوعي</h2><p class="small muted">سيُفتح الأرشيف بعد انتهاء الأسبوع الأول.</p></section>`;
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
      if(session?.session_id && !session.id) session.id=session.session_id;
      if(session?.status==='submitted'){
        const {data:submitted,error:submittedError}=await db.from('challenge_submissions').select('id,answer_text,submitted_at').eq('challenge_id',id).eq('user_id',state.user.id).maybeSingle();
        if(submittedError)throw submittedError;
        if(submitted){host.innerHTML=`<div class="footerline"></div>${attachments}<div class="notice success">انتهى الوقت وسُلّمت إجابتك المحفوظة تلقائيًا.</div><p class="muted">${esc(submitted.answer_text)}</p>`;return;}
      }
    }
    if(!session || session.status!=='in_progress'){
      host.innerHTML=`<div class="footerline"></div>${attachments}${session?.status==='expired'?'<div class="notice">انتهت مدة محاولتك ولم تُحفظ إجابة قابلة للتسليم.</div>':empty('انتهى وقت استقبال المشاركات.')}`;return;
    }
    const sessionId=session.session_id || session.id;
    if(!sessionId) throw new Error('لم يُعِد النظام معرّف جلسة التحدي. راجع دالة بدء جلسة التحدي في قاعدة البيانات.');
    const deadline=new Date(session.deadline_at || session.expires_at || Date.now()+Number(c.duration_minutes||1)*60000).getTime();
    host.innerHTML=`<div class="footerline"></div>${attachments}<form id="challengeForm" class="panel"><div class="row"><div class="eyebrow">مساحة المشاركة</div><span class="pill" id="challengeClock">--:--</span></div><p class="small muted">تُحفظ مسودتك تلقائيًا. ينتهي وقت المحاولة عند وصول المؤقت إلى الصفر.</p><div class="field"><label>إجابتك</label><textarea id="challengeAnswer" maxlength="30000" required placeholder="اكتب مشاركتك هنا…">${esc(session.draft_text||'')}</textarea></div><button class="action" id="submitChallenge">إرسال المشاركة نهائيًا</button><div class="notice" id="challengeNotice" aria-live="polite">لا يمكن تعديل المشاركة بعد إرسالها.</div></form>`;
    const form=$('challengeForm'), answer=$('challengeAnswer'), notice=$('challengeNotice'), submit=$('submitChallenge');
    let saveTimer=null, saving=Promise.resolve(), finishing=false, timer=null;
    const saveDraft=async()=>{const value=answer.value;if(value.length>30000)return; saving=(async()=>{const {error}=await db.rpc('smart_eye_save_challenge_draft',{p_session_id:sessionId,p_draft_text:value});if(error)throw error;})();try{await saving;notice.textContent='حُفظت المسودة تلقائيًا.';notice.className='notice success';}catch(err){notice.textContent='تعذّر حفظ المسودة: '+err.message;notice.className='notice error';}};
    answer.addEventListener('input',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,550);});
    const finish=async(auto=false)=>{if(finishing)return;finishing=true;clearTimeout(saveTimer);if(timer)clearInterval(timer);submit.disabled=true;try{if(auto){try{await saving;}catch(_){}}const {data,error}=await db.rpc('smart_eye_finish_challenge_session',{p_session_id:sessionId,p_answer_text:answer.value,p_auto:auto});if(error)throw error;const result=Array.isArray(data)?data[0]:data;if(result?.final_status==='submitted'){host.innerHTML=`<div class="footerline"></div>${attachments}<div class="notice success">${auto?'انتهى الوقت وسُلّمت مسودتك المحفوظة تلقائيًا.':'تم إرسال مشاركتك بنجاح.'}</div>`;notify('تم استلام المشاركة.','success');}else{host.innerHTML=`<div class="notice">انتهت مدة التحدي دون إجابة محفوظة قابلة للتسليم.</div>`;} }catch(err){notice.textContent=err.message;notice.className='notice error';submit.disabled=false;finishing=false;}};
    form.onsubmit=async e=>{e.preventDefault();if(!answer.value.trim())return notify('اكتب إجابتك قبل التسليم.','error');if(!confirm('تأكيد إرسال المشاركة؟ لن تتمكن من تعديلها بعد الإرسال.'))return;await finish(false);};
    const tick=()=>{if(!host.isConnected)return;const left=Math.max(0,Math.floor((deadline-Date.now())/1000));const clock=$('challengeClock');if(clock)clock.textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;if(left===0&&!finishing){notice.textContent='انتهى الوقت؛ جارٍ تسليم آخر مسودة محفوظة.';finish(true);}};
    tick();timer=setInterval(()=>{if(!host.isConnected){clearInterval(timer);clearTimeout(saveTimer);return;}tick();},1000);
}

async function renderQuestions(weekParam) {
    const body = $('pageBody');
    const week = Number(weekParam || state.currentWeek || 0);
    if (!week) { body.innerHTML = empty('لا توجد اختبارات منشورة حاليًا.'); return; }
    const [{ data: exams, error: ee }, { data: subjects, error: se }] = await Promise.all([
      db.from('weekly_exams').select('*').eq('week_number', week).in('status', ['published', 'closed']).order('group_key'),
      db.from('subjects').select('id,name_ar,group_key,sort_order').eq('is_active', true).order('sort_order')
    ]);
    if (ee) throw ee;
    if (se) throw se;
    const { data: attempts, error: ae } = await db.from('exam_attempts')
      .select('id,exam_id,status,score,submitted_at').eq('user_id', state.user.id);
    if (ae) throw ae;
    const amap = new Map((attempts || []).map(a => [a.exam_id, a]));
    body.innerHTML = `<div class="section-kicker">${weekLabel(week)}</div>` + groups.map(g => {
      const e = (exams || []).find(x => x.group_key === g.key);
      const a = e ? amap.get(e.id) : null;
      let content = '';
      if (!e) content = empty('لم يُنشر هذا الاختبار بعد.');
      else if (a?.status === 'submitted') {
        content = `<div class="notice success">أنهيت الاختبار · نتيجتك ${Number(a.score || 0)} درجة</div>
          <button class="action secondary" data-saved-result="${e.id}">عرض التصحيح والدرجة</button>`;
      } else if (a?.status === 'abandoned') {
        content = '<div class="notice">سبق إلغاء محاولتك؛ لا تتوفر محاولة جديدة.</div>';
      } else if (e.status === 'closed' || (e.closes_at && new Date(e.closes_at) <= new Date())) {
        content = `<button class="action secondary" data-review="${e.id}">معاينة</button>
          <div class="small dim">الاختبار مغلق. المعاينة متاحة للجميع وتتضمن الإجابات الصحيحة.</div>`;
      } else if (a?.status === 'in_progress' && e.status === 'published' && new Date(e.closes_at) > new Date()) {
        content = `<button class="action" data-start="${e.id}">استكمال الاختبار</button><div class="small dim" style="margin-top:10px">المدة: ${e.duration_minutes} دقيقة</div>`;
      } else if (e.status === 'published' && Number(week) === Number(state.currentWeek) && new Date(e.closes_at) > new Date()) {
        content = `<button class="action" data-start="${e.id}">دخول الاختبار</button><div class="small dim" style="margin-top:10px">المدة: ${e.duration_minutes} دقيقة</div>`;
      } else content = '<div class="notice">انتهى الاختبار؛ لا تتوفر محاولة جديدة.</div>';
      return `<section class="panel"><div class="row"><div><div class="eyebrow">${g.name}</div><h3 class="panel-title" style="margin:8px 0 0">${esc(e?.title || g.name)}</h3></div><span class="pill">${g.points} درجة</span></div><p class="small muted">${g.subjects.length} مواد · محاولة واحدة</p>${content}</section>`;
    }).join('');
    body.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startExam(b.dataset.start));
    body.querySelectorAll('[data-review]').forEach(b => b.onclick = () => reviewExam(b.dataset.review));
    body.querySelectorAll('[data-saved-result]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await openSavedExamResult(b.dataset.savedResult); }
      catch (error) { notify(error.message || 'تعذّر فتح النتيجة.', 'error'); b.disabled = false; }
    });
}

async function openSavedExamResult(examId) {
    const [{ data: exam, error: examError }, { data: attempt, error: attemptError }] = await Promise.all([
      db.from('weekly_exams').select('*').eq('id', examId).single(),
      db.from('exam_attempts').select('id,exam_id,status,score,submitted_at').eq('exam_id', examId).eq('user_id', state.user.id).maybeSingle()
    ]);
    if (examError) throw examError;
    if (attemptError) throw attemptError;
    if (!attempt || attempt.status !== 'submitted') throw new Error('لا توجد نتيجة مسلّمة لهذا الاختبار.');
    await renderImmediateExamResult(exam, attempt, attempt.score, false);
}

async function startExam(examId) {
    const { data: exam, error: examError } = await db.from('weekly_exams').select('*').eq('id', examId).single();
    if (examError) throw examError;
    const [{ data: assignedForExam, error: assignedErr }, { data: examQuestionSubjects, error: subjectsErr }] = await Promise.all([
      ((state.roles.includes('question_setter') && !state.roles.includes('owner') && !state.roles.includes('supervisor')) ? db.from('subject_question_setters').select('subject_id').eq('user_id',state.user.id) : Promise.resolve({data:[],error:null})),
      db.from('exam_questions').select('subject_id').eq('exam_id',examId)
    ]);
    if (assignedErr) throw assignedErr;
    if (subjectsErr) throw subjectsErr;
    const managed = new Set((assignedForExam || []).map(x=>x.subject_id));
    const examSubjects = [...new Set((examQuestionSubjects || []).map(x=>x.subject_id))];
    if (examSubjects.length && examSubjects.every(id=>managed.has(id))) {
      notify('هذا الاختبار يخص مادة/مواد مسندة إليك إداريًا؛ لا تُسجّل لك محاولة فيه.','error');
      return;
    }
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
    const [{ data: allQuestions, error: qe }, { data: ss, error: se }, { data: answers, error: ae }, { data: assignedRows, error: assignedError }] = await Promise.all([db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order)').eq('exam_id', state.activeExam.id).order('sort_order'), db.from('subjects').select('id,name_ar').eq('is_active', true), db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', state.activeAttempt.id), ((state.roles.includes('question_setter') && !state.roles.includes('owner') && !state.roles.includes('supervisor')) ? db.from('subject_question_setters').select('subject_id').eq('user_id',state.user.id) : Promise.resolve({data:[],error:null}))]);
    if (qe) throw qe;
    if (assignedError) throw assignedError;
    const assignedSubjectIds = new Set((assignedRows || []).map(x=>x.subject_id));
    const blockedQuestions = (allQuestions || []).filter(q=>assignedSubjectIds.has(q.subject_id));
    const qs = (allQuestions || []).filter(q=>!assignedSubjectIds.has(q.subject_id));
    if (se)
        throw se;
    if (ae)
        throw ae;
    if (!qs.length && blockedQuestions.length) { body.innerHTML = '<div class="notice">هذا الاختبار يخص مواد مسندة إليك إداريًا بالكامل؛ لا تُسجّل لك محاولة فيه.</div>'; return; }
    const ans = new Map((answers || []).map(a => [a.question_id, a.selected_option_id]));
    const sm = new Map((ss || []).map(s => [s.id, s.name_ar]));
    const attemptDeadline = new Date(state.activeAttempt.started_at).getTime() + Number(state.activeExam.duration_minutes || 0) * 60000;
    const effectiveDeadline = Math.min(attemptDeadline || Infinity, new Date(state.activeExam.closes_at).getTime());
    let timer = Math.max(0, Math.floor((effectiveDeadline - Date.now()) / 1000));
    body.innerHTML = `<div class="panel"><div class="row"><div><div class="eyebrow">${groupNames[state.activeExam.group_key]}</div><h3 class="panel-title">${esc(state.activeExam.title)}</h3></div><span class="pill" id="examClock">${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}</span></div><p class="small dim">تُحفظ إجاباتك تلقائيًا. يمكنك التنقل داخل الاختبار قبل التسليم.</p>${blockedQuestions.length ? `<div class="notice">تم استبعاد أسئلة المواد المسندة إليك إداريًا؛ لا يمكنك الإجابة عن مادّتك أو احتساب مشاركة فيها.</div>` : ''}<div id="examQuestions">${(qs || []).map((q, i) => `<article class="question"><div class="eyebrow">${subjectMark(q.subject_id,16)} ${esc(sm.get(q.subject_id) || '')} · ${Number(q.points)} درجة</div><h4>${i + 1}. ${esc(q.question_text)}</h4>${q.image_path ? `<a class="question-image-link" href="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" target="_blank" rel="noopener"><img class="question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال ${i+1}" loading="lazy"></a>` : ''}${(q.question_options || []).sort((x, y) => x.sort_order - y.sort_order).map(o => `<label class="option"><input type="radio" name="q_${q.id}" value="${o.id}" ${ans.get(q.id) === o.id ? 'checked' : ''}><span>${esc(o.option_text)}</span></label>`).join('')}</article>`).join('')}</div><div class="page-tools"><button class="action" id="submitExam">تسليم الاختبار</button><button class="action danger" id="abandonExam">خروج وإلغاء المشاركة</button></div><div class="notice" id="examNotice" aria-live="polite"></div></div>`;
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
    const finishedAttempt = state.activeAttempt;
    const finishedExam = state.activeExam;
    state.activeAttempt = null;
    state.activeExam = null;
    await renderImmediateExamResult(finishedExam, finishedAttempt, data?.[0]?.final_score ?? 0, auto);
}
catch (e) {
    $('examNotice').textContent = e.message;
    b.disabled = false;
} }


async function renderImmediateExamResult(exam, attempt, finalScore, auto = false) {
    const body = $('pageBody');
    const attemptId = attempt?.id || attempt?.attempt_id;
    if (!attemptId) throw new Error('تم حفظ التسليم، لكن معرّف المحاولة غير متاح لقراءة التصحيح.');
    body.innerHTML = '<div class="panel"><div class="loading">جارٍ تحميل الدرجة والتصحيح…</div><p class="small muted">يمكنك العودة إلى هذه الصفحة في أي وقت من قائمة الاختبارات.</p></div>';
    try {
      const [
        { data: allQuestions, error: qe },
        { data: answers, error: ae },
        { data: subjects, error: se },
        { data: assignedRows, error: assignedError },
        { data: totalShare, error: totalShareError },
        { data: subjectShares, error: subjectSharesError }
      ] = await Promise.all([
        db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order),question_answer_keys(correct_option_id,explanation)').eq('exam_id', exam.id).order('sort_order'),
        db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', attemptId),
        db.from('subjects').select('id,name_ar').eq('is_active', true),
        ((state.roles.includes('question_setter') && !state.roles.includes('owner') && !state.roles.includes('supervisor')) ? db.from('subject_question_setters').select('subject_id').eq('user_id',state.user.id) : Promise.resolve({data:[],error:null})),
        db.from('exam_total_achievement_shares').select('show_on_profile,show_on_leaderboard').eq('attempt_id', attemptId).maybeSingle(),
        db.from('exam_achievement_shares').select('subject_id,show_on_profile').eq('attempt_id', attemptId)
      ]);
      if (qe) throw qe;
      if (ae) throw ae;
      if (se) throw se;
      if (assignedError) throw assignedError;
      if (totalShareError) throw totalShareError;
      if (subjectSharesError) throw subjectSharesError;

      const assignedSubjectIds = new Set((assignedRows || []).map(x => x.subject_id));
      const questions = (allQuestions || []).filter(q => !assignedSubjectIds.has(q.subject_id));
      const selected = new Map((answers || []).map(a => [a.question_id, a.selected_option_id]));
      const subjectNames = new Map((subjects || []).map(x => [x.id, x.name_ar]));
      const savedSubjectShares = new Map((subjectShares || []).map(x => [x.subject_id, Boolean(x.show_on_profile)]));
      const rows = questions.map((q, i) => {
        const key = Array.isArray(q.question_answer_keys) ? q.question_answer_keys[0] : q.question_answer_keys;
        const correctId = key?.correct_option_id;
        const chosenId = selected.get(q.id);
        const correctOption = (q.question_options || []).find(o => o.id === correctId);
        const chosenOption = (q.question_options || []).find(o => o.id === chosenId);
        const isCorrect = Boolean(correctId && chosenId === correctId);
        return { q, i, key, correctOption, chosenOption, isCorrect };
      });
      const wrong = rows.filter(x => !x.isCorrect);
      const bySubject = new Map();
      for (const row of rows) {
        const current = bySubject.get(row.q.subject_id) || { score: 0, max: 0 };
        current.max += Number(row.q.points || 0);
        if (row.isCorrect) current.score += Number(row.q.points || 0);
        bySubject.set(row.q.subject_id, current);
      }
      const totalProfileChecked = Boolean(totalShare?.show_on_profile);
      const totalRow = `<label class="result-subject-row result-subject-total"><span><strong>الدرجة الكلية</strong><small class="small dim">نتيجة الاختبار كاملة</small></span><strong>${Number(finalScore || 0).toLocaleString('en-US')}</strong><span class="result-share-cell"><input type="checkbox" data-result-profile-total ${totalProfileChecked ? 'checked' : ''} aria-label="مشاركة الدرجة الكلية إلى السجل"></span></label>`;
      const subjectRows = [...bySubject.entries()].map(([subjectId, score]) => `
        <label class="result-subject-row">
          <span>${subjectMark(subjectId,16)} ${esc(subjectNames.get(subjectId) || subjectId)}</span>
          <strong>${score.score} / ${score.max}</strong>
          <span class="result-share-cell"><input type="checkbox" data-result-profile="${esc(subjectId)}" ${savedSubjectShares.get(subjectId) ? 'checked' : ''} aria-label="مشاركة درجة ${esc(subjectNames.get(subjectId) || subjectId)} إلى السجل"></span>
        </label>`).join('');

      body.innerHTML = `<section class="exam-result-page">
        <header class="exam-result-hero"><div class="eyebrow">SMART EYE / EXAM RESULT</div><h2>${auto ? 'انتهى الاختبار' : 'نتيجة الاختبار'}</h2><p>${esc(exam.title || 'نتيجة الاختبار')}</p><strong class="exam-result-score">${Number(finalScore || 0).toLocaleString('en-US')}</strong><span>الدرجة النهائية</span><div class="notice success">تم حفظ نتيجتك تلقائيًا في لوحة الصدارة.</div></header>
        <section class="panel"><div class="row"><h3 class="panel-title">التصحيح والمراجعة</h3><span class="pill">${wrong.length} إجابة غير صحيحة</span></div>
        ${wrong.length ? wrong.map(({q,i,key,correctOption,chosenOption}) => `<article class="question result-question"><div class="eyebrow">${esc(subjectNames.get(q.subject_id) || '')} · السؤال ${i+1}</div><h4>${esc(q.question_text)}</h4>${q.image_path ? `<img class="question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال">` : ''}<p class="result-your-answer">إجابتك: <strong>${esc(chosenOption?.option_text || 'لم تُجب')}</strong></p><p class="result-correct-answer">الإجابة الصحيحة: <strong>${esc(correctOption?.option_text || 'لم تُحدد إجابة نموذجية')}</strong></p>${key?.explanation ? `<p class="result-explanation">سبب الصحة: ${esc(key.explanation)}</p>` : ''}</article>`).join('') : '<div class="notice success">أحسنت! جميع إجاباتك صحيحة.</div>'}</section>
        <section class="panel result-sharing-panel"><div class="eyebrow">السجل الشخصي</div><h3 class="panel-title">درجات كل المواد</h3><p class="small muted" style="line-height:1.9">اختاري الدرجات التي تريدين الاحتفاظ بها في سجل حسابك. مشاركة الدرجة هنا لا تغيّر نتيجتك الأصلية أو ترتيبك.</p>
          <div class="result-subject-table"><div class="result-subject-head"><span>المادة</span><span>الدرجة</span><span>مشاركة إلى السجل</span></div>${totalRow}${subjectRows}</div>
          <div class="notice" id="resultShareNotice" aria-live="polite">يمكنك تعديل خيارات السجل في أي وقت من هذه الصفحة.</div>
          <div class="page-tools"><button class="action" id="saveExamShares">حفظ خيارات السجل</button><button class="action secondary" id="backToQuestions">العودة إلى الاختبارات</button></div>
        </section></section>`;

      $('saveExamShares').onclick = async () => {
        const button = $('saveExamShares');
        const notice = $('resultShareNotice');
        button.disabled = true;
        notice.textContent = 'جارٍ حفظ خيارات السجل…';
        try {
          const showTotalProfile = Boolean(body.querySelector('[data-result-profile-total]')?.checked);
          const { data: totalRows, error: totalError } = await db.from('exam_total_achievement_shares').update({
            show_on_profile: showTotalProfile,
            show_on_leaderboard: true,
            updated_at: new Date().toISOString()
          }).eq('attempt_id', attemptId).select('attempt_id');
          if (totalError) throw totalError;
          if (!totalRows?.length) throw new Error('لم يُنشأ سجل الدرجة الكلية. أعيدي تحميل الصفحة وحاولي مجددًا.');
          for (const subjectId of bySubject.keys()) {
            const checkbox = body.querySelector(`[data-result-profile="${CSS.escape(subjectId)}"]`);
            const { data, error } = await db.from('exam_achievement_shares').update({
              show_on_profile: Boolean(checkbox?.checked),
              show_on_leaderboard: false,
              updated_at: new Date().toISOString()
            }).eq('attempt_id', attemptId).eq('subject_id', subjectId).select('subject_id');
            if (error) throw error;
            if (!data?.length) throw new Error(`تعذّر حفظ إعداد مادة ${subjectNames.get(subjectId) || subjectId}.`);
          }
          notice.textContent = 'تم حفظ خيارات السجل بنجاح.';
          notice.className = 'notice success';
        } catch (error) {
          notice.textContent = error.message || 'تعذّر حفظ خيارات السجل.';
          notice.className = 'notice error';
        } finally { button.disabled = false; }
      };
      $('backToQuestions').onclick = () => { location.hash = '#questions'; };
    } catch (error) {
      console.error('Immediate exam result rendering failed', error);
      body.innerHTML = `<section class="panel"><h2 class="panel-title">تم حفظ النتيجة</h2><p class="muted">تعذّر تحميل تفاصيل التصحيح الآن، لكن يمكنك إعادة فتح النتيجة دون إعادة الاختبار.</p><p class="notice error">${esc(error.message || 'خطأ غير معروف')}</p><button class="action" id="retryExamResult">إعادة تحميل النتيجة</button><button class="action secondary" id="backToQuestions">العودة إلى الاختبارات</button></section>`;
      $('retryExamResult').onclick = () => renderImmediateExamResult(exam, attempt, finalScore, auto);
      $('backToQuestions').onclick = () => { location.hash = '#questions'; };
    }
}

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

async function reviewAttempt(attemptId) {
  const body = $('pageBody');
  body.innerHTML = '<div class="loading">جارٍ تحميل إجاباتك…</div>';
  const { data: attempt, error: ae } = await db.from('shared_exam_review').select('attempt_id,exam_id').eq('attempt_id', attemptId).maybeSingle();
  if (ae) throw ae;
  if (!attempt) throw new Error('هذه الإجابات ليست منشورة للعرض العام.');
  const [{ data: exam, error: ee }, { data: questions, error: qe }, { data: answers, error: anErr }] = await Promise.all([
    db.from('weekly_exams').select('title,week_number').eq('id', attempt.exam_id).single(),
    db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order),question_answer_keys(correct_option_id,explanation)').eq('exam_id', attempt.exam_id).order('sort_order'),
    db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id', attempt.attempt_id)
  ]);
  if (ee) throw ee; if (qe) throw qe; if (anErr) throw anErr;
  const chosen = new Map((answers || []).map(a => [a.question_id, a.selected_option_id]));
  body.innerHTML = `<section class="panel"><div class="row"><h2 class="panel-title">إجاباتك في ${esc(exam.title || 'الاختبار')}</h2><button class="action secondary compact" id="backToProfile">العودة إلى الملف</button></div>${(questions || []).map((q,i) => { const key = Array.isArray(q.question_answer_keys) ? q.question_answer_keys[0] : q.question_answer_keys; const selected = chosen.get(q.id); return `<article class="question"><h4>${i+1}. ${esc(q.question_text)}</h4>${(q.question_options || []).map(o => `<div class="option" style="${o.id === key?.correct_option_id ? 'border-color:rgba(166,181,160,.6);' : ''}${selected === o.id && o.id !== key?.correct_option_id ? 'border-color:rgba(193,140,145,.7);' : ''}">${esc(o.option_text)}${o.id === selected ? ' · إجابتك' : ''}${o.id === key?.correct_option_id ? ' · الإجابة الصحيحة' : ''}</div>`).join('')}${key?.explanation ? `<p class="result-explanation">سبب الصحة: ${esc(key.explanation)}</p>` : ''}</article>`; }).join('')}</section>`;
  $('backToProfile').onclick = () => { location.hash = '#profile'; };
}

async function reviewExam(examId) {
    const body=$('pageBody');
    body.innerHTML='<div class="loading">جارٍ تحميل المعاينة والإجابات الصحيحة…</div>';
    const [{data:e,error:ee},{data:qs,error:qe}]=await Promise.all([
      db.from('weekly_exams').select('id,title,week_number,status,closes_at').eq('id',examId).single(),
      db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path,question_options(id,option_text,sort_order),question_answer_keys(correct_option_id,explanation)').eq('exam_id',examId).order('sort_order')
    ]);
    if(ee)throw ee;if(qe)throw qe;
    const isClosed=e.status==='closed'||(e.closes_at&&new Date(e.closes_at)<=new Date());
    if(!isClosed){body.innerHTML='<div class="notice">المعاينة والإجابات الصحيحة تظهر بعد إغلاق الاختبار.</div>';return;}
    const [{data:attempt,error:attemptError},{data:subjects,error:subjectError}]=await Promise.all([
      db.from('exam_attempts').select('id').eq('exam_id',examId).eq('user_id',state.user.id).maybeSingle(),
      db.from('subjects').select('id,name_ar').eq('is_active',true)
    ]);
    if(attemptError)throw attemptError;if(subjectError)throw subjectError;
    let answerRows=[];
    if(attempt?.id){const {data,error}=await db.from('exam_answers').select('question_id,selected_option_id').eq('attempt_id',attempt.id);if(error)throw error;answerRows=data||[];}
    const chosen=new Map(answerRows.map(x=>[x.question_id,x.selected_option_id]));
    const subjectNames=new Map((subjects||[]).map(x=>[x.id,x.name_ar]));
    body.innerHTML=`<section class="panel"><div class="eyebrow">${weekLabel(e.week_number)}</div><div class="row"><h2 class="panel-title">معاينة ${esc(e.title||'الاختبار')}</h2><span class="pill">اختبار مغلق</span></div><p class="small muted">هذه معاينة عامة للإجابات الصحيحة. إن كانت لك محاولة سابقة فستظهر إجابتك بجانبها.</p>${(qs||[]).map((q,i)=>{const key=Array.isArray(q.question_answer_keys)?q.question_answer_keys[0]:q.question_answer_keys;const correct=key?.correct_option_id;return `<article class="question"><div class="eyebrow">${esc(subjectNames.get(q.subject_id)||'')} · ${Number(q.points||0)} درجة</div><h4>${i+1}. ${esc(q.question_text)}</h4>${q.image_path?`<img class="question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال">`:''}${(q.question_options||[]).sort((a,b)=>a.sort_order-b.sort_order).map(o=>`<div class="option" style="${o.id===correct?'border-color:rgba(166,181,160,.65);':''}${chosen.get(q.id)===o.id&&o.id!==correct?'border-color:rgba(193,140,145,.7);':''}">${esc(o.option_text)}${o.id===correct?' · الإجابة الصحيحة':''}${chosen.get(q.id)===o.id?' · إجابتك':''}</div>`).join('')}${key?.explanation?`<p class="result-explanation">سبب الصحة: ${esc(key.explanation)}</p>`:''}</article>`;}).join('')||empty('لا توجد أسئلة في هذا الاختبار.')}<div class="page-tools"><button class="action secondary" id="backToQuestions">العودة إلى الاختبارات</button></div></section>`;
    $('backToQuestions').onclick=()=>{location.hash='#questions';};
}

  return { renderContent, renderChallenges, renderChallengeResultsPage, openChallenge, renderQuestions, renderArchive, startExam, renderExamForm, saveExamAnswer, submitExam, abandonExam, reviewExam, reviewAttempt };
}
 
 
