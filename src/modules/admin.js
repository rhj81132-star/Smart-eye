import { db } from '../supabase.js';
import { groups, groupNames } from '../data.js';
import { switchCurrentWeek } from '../services/week-cycle.js';

export function createAdminModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, subjectMark, subjectLabel, updateHomeProfile, updateHomeAdminGate } = ctx;
  const { state } = ctx;
  const parseWeekNumber = (value) => {
    const raw = String(value ?? '').trim().replace(/^الأسبوع\s*/, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    if (/^\d+$/.test(raw)) return Number(raw);
    const words = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون'];
    const index = words.indexOf(raw);
    return index >= 0 ? index + 1 : NaN;
  };
  const weekLabel = (value) => {
    if (typeof value === 'string' && value.trim() && !/^\d+$/.test(value.trim())) {
      const label = value.trim();
      if (/[0-9٠-٩]/.test(label)) return 'الأسبوع غير المحدد';
      return label.startsWith('الأسبوع') ? label : `الأسبوع ${label}`;
    }
    const n = Number(value || 1);
    const names = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر','الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون','الحادي والعشرون','الثاني والعشرون','الثالث والعشرون','الرابع والعشرون','الخامس والعشرون','السادس والعشرون','السابع والعشرون','الثامن والعشرون','التاسع والعشرون','الثلاثون'];
    return names[n - 1] ? `الأسبوع ${names[n - 1]}` : 'الأسبوع غير المحدد';
  };
let loginMessage = '';
let loginError = false;
let adminWeekMode = 'current';
let adminWeekCycle = { current_week_number: 1, prep_week_number: 2 };
let activeAdminTab = 'الرئيسية';
const activeAdminWeek = () => Number(adminWeekMode === 'prep' ? adminWeekCycle.prep_week_number : adminWeekCycle.current_week_number) || 1;
const activeAdminWeekLabel = () => adminWeekMode === 'prep' ? 'أسبوع التحضير' : 'الأسبوع الحالي';
function syncAdminWeekHeader() {
  const body = $('pageBody');
  body?.querySelectorAll('[data-admin-week]').forEach(button => {
    const number = adminWeekCycle[button.dataset.adminWeek === 'prep' ? 'prep_week_number' : 'current_week_number'];
    const small = button.querySelector('small');
    if (small) small.textContent = weekLabel(number);
    button.classList.toggle('active', button.dataset.adminWeek === adminWeekMode);
  });
  const context = body?.querySelector('.admin-week-context');
  if (context) context.innerHTML = `أنتِ تديرين الآن: <strong>${activeAdminWeekLabel()} — ${weekLabel(activeAdminWeek())}</strong>`;
}

async function loginAdmin(email, password) {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    state.user = data.user;
    const { data: profile, error: profileError } = await db.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
    if (profileError) throw profileError;
    state.profile = profile;
    updateHomeProfile?.();
    const { data: roles, error: roleError } = await db.from('staff_roles').select('role_key').eq('user_id', data.user.id);
    if (roleError) throw roleError;
    state.roles = [...new Set((roles || []).map(x => x.role_key))];
    updateHomeAdminGate?.();
    return state.roles.some(r => ['owner', 'supervisor', 'question_setter'].includes(r));
}

async function logoutAdmin() {
    const { error } = await db.auth.signOut();
    if (error) throw error;
    const { data, error: anonError } = await db.auth.signInAnonymously();
    if (anonError) throw anonError;
    state.user = data.user;
    state.roles = [];
    state.profile = null;
    updateHomeProfile?.();
    updateHomeAdminGate?.();
}

async function renderAdmins() {
    const body = $('pageBody');
    if (!state.roles.some(r => ['owner', 'supervisor', 'question_setter'].includes(r))) {
        const signedIn = state.user && !state.user.is_anonymous;
        body.innerHTML = `<section class="panel admin-login-panel"><div class="eyebrow">SMART EYE / SECURE ACCESS</div><h3 class="panel-title" style="margin:8px 0 5px">دخول الفريق</h3><p class="small muted">تُفتح لوحة الإدارة للحسابات المخوّلة فقط. يمكنك متابعة استخدام الموقع كزائر دون إنشاء حساب.</p>${signedIn ? '<div class="notice error">هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.</div>' : ''}<form id="adminLoginForm" class="admin-login-form"><div class="field"><label for="adminLoginEmail">البريد الإلكتروني</label><input id="adminLoginEmail" name="email" type="email" autocomplete="username" required></div><div class="field"><label for="adminLoginPassword">كلمة المرور</label><input id="adminLoginPassword" name="password" type="password" autocomplete="current-password" required></div><button class="action" type="submit">دخول لوحة الإدارة</button><div id="adminLoginNotice" class="notice ${loginError ? 'error' : ''}">${esc(loginMessage)}</div></form>${signedIn ? '<button class="action secondary" id="adminSwitchAccount" type="button">تسجيل الخروج والعودة للزائر</button>' : ''}</section>`;
        const form = $('adminLoginForm');
        form.onsubmit = async (e) => {
            e.preventDefault();
            const button = form.querySelector('button[type="submit"]');
            const notice = $('adminLoginNotice');
            button.disabled = true;
            notice.textContent = 'جارٍ التحقق من بيانات الدخول…';
            notice.className = 'notice';
            try {
                const allowed = await loginAdmin(form.elements.email.value.trim(), form.elements.password.value);
                if (!allowed) {
                    loginMessage = 'تم تسجيل الدخول، لكن هذا الحساب غير مخوّل للإدارة.';
                    loginError = true;
                    await renderAdmins();
                    return;
                }
                loginMessage = '';
                loginError = false;
                await renderAdmins();
            } catch (err) {
                notice.textContent = err.message || 'تعذّر تسجيل الدخول.';
                notice.className = 'notice error';
                button.disabled = false;
            }
        };
        $('adminSwitchAccount')?.addEventListener('click', async () => {
            const button = $('adminSwitchAccount');
            button.disabled = true;
            try { await logoutAdmin(); loginMessage = ''; loginError = false; await renderAdmins(); }
            catch (err) { button.disabled = false; const n = $('adminLoginNotice'); n.textContent = err.message; n.className = 'notice error'; }
        });
        return;
    }
    const owner = state.roles.includes('owner'), supervisor = state.roles.includes('supervisor'), setter = state.roles.includes('question_setter');
    const { data: cycle, error: cycleError } = await db.from('site_week_cycle').select('current_week_number,prep_week_number').eq('id',1).maybeSingle();
    if (cycleError) throw new Error(`تعذّر تحميل دورة الأسبوع: ${cycleError.message}`);
    adminWeekCycle = { current_week_number: Number(cycle?.current_week_number || state.currentWeek || 1), prep_week_number: Number(cycle?.prep_week_number || Number(cycle?.current_week_number || state.currentWeek || 1) + 1) };
    const ownerTabs = ['الرئيسية', 'الاختبارات', 'إعدادات النشر', 'التحديات', 'نتائج التحديات', 'المحتويات', 'الأرشيف', 'المستخدمون', 'الصلاحيات', 'تعليقات الحسابات', 'المتصدرون', 'الإحصائيات', 'التقارير', 'سجل العمليات', 'إعدادات الموقع'];
    // المشرف يرى كل أقسام الإدارة عدا إدارة الصلاحيات، ومسؤول المادة يرى المحتويات والاختبارات المقيّدة بمواده.
    const tabs = owner ? ownerTabs : supervisor ? ownerTabs.filter(x => x !== 'الصلاحيات') : setter ? ['المحتويات', 'الاختبارات'] : [];
    body.innerHTML = `<section class="panel"><div class="row"><div><div class="eyebrow">SMART EYE / CONTROL</div><h3 class="panel-title" style="margin:7px 0 0">مساحة الإدارة</h3></div><span class="pill">${owner ? 'المالكة' : supervisor ? 'مشرف' : 'مُعدّ أسئلة المادة'}</span></div><p class="small muted">تظهر هنا الأدوات المسموح بها لحسابك فقط.</p><div class="admin-week-switch" role="tablist" aria-label="مساحة إدارة الأسبوع"><button type="button" data-admin-week="current" class="${adminWeekMode==='current'?'active':''}"><span>الحالي</span><small>${weekLabel(adminWeekCycle.current_week_number)}</small></button><button type="button" data-admin-week="prep" class="${adminWeekMode==='prep'?'active':''}"><span>القادم</span><small>${weekLabel(adminWeekCycle.prep_week_number)}</small></button></div><div class="admin-week-context">أنتِ تديرين الآن: <strong>${activeAdminWeekLabel()} — ${weekLabel(activeAdminWeek())}</strong></div><div class="admin-nav">${tabs.map((x, i) => `<button data-admin-tab="${i}">${x}</button>`).join('')}</div><div id="adminTabBody"></div></section>`;
    body.querySelectorAll('[data-admin-week]').forEach(b => b.onclick = async () => { if (adminWeekMode === b.dataset.adminWeek) return; adminWeekMode = b.dataset.adminWeek; body.querySelectorAll('[data-admin-week]').forEach(x => x.classList.toggle('active', x===b)); const context=body.querySelector('.admin-week-context'); if(context) context.innerHTML=`أنتِ تديرين الآن: <strong>${activeAdminWeekLabel()} — ${weekLabel(activeAdminWeek())}</strong>`; if (['الاختبارات','المحتويات','التحديات'].includes(activeAdminTab)) await runAdminTab(activeAdminTab).catch(adminError); });
    body.querySelectorAll('[data-admin-tab]').forEach((b, i) => b.onclick = () => { activeAdminTab=tabs[i]; body.querySelectorAll('[data-admin-tab]').forEach(x => x.classList.remove('active')); b.classList.add('active'); runAdminTab(tabs[i]).catch(adminError); });
    if (owner) {
        body.querySelector('[data-admin-tab="0"]').click();
    }
    else {
        body.querySelector('[data-admin-tab="0"]').click();
    }
}

function adminError(e) { console.error(e); const host = $('adminTabBody'); if (host)
    host.insertAdjacentHTML('afterbegin', `<div class="notice error">${esc(e.message || 'تعذّر تنفيذ العملية.')}</div>`); }

async function runAdminTab(tab) {
    if (tab === 'الرئيسية')
        return renderAdminDashboard();
    if (tab === 'الاختبارات' || tab === 'اختبارات المواد')
        return renderAdminExams();
    if (tab === 'التحديات')
        return renderAdminChallenges();
    if (tab === 'نتائج التحديات')
        return renderChallengeResultsAdmin();
    if (tab === 'المحتويات')
        return renderAdminContent();
    if (tab === 'الأرشيف')
        return renderAdminArchive();
    if (tab === 'المستخدمون')
        return renderAdminUsers(false);
    if (tab === 'الصلاحيات')
        return renderAdminUsers(true);
    if (tab === 'تعليقات الحسابات')
        return renderAdminProfileComments();
    if (tab === 'المتصدرون')
        return renderAdminLeaders();
    if (tab === 'الإحصائيات')
        return renderAdminStatistics();
    if (tab === 'إعدادات النشر')
        return renderPublishingSettings();
    if (tab === 'التقارير')
        return renderAdminReports();
    if (tab === 'سجل العمليات')
        return renderAdminAudit();
    if (tab === 'إعدادات الموقع')
        return renderSiteSettings();
}

async function renderAdminDashboard() {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ جمع مؤشرات الساحة…</div>';
    const count = async (table, filters = []) => {
        let query = db.from(table).select('*', { count: 'exact', head: true });
        for (const [method, column, value] of filters) query = query[method](column, value);
        const result = await query;
        if (result.error) throw result.error;
        return Number(result.count || 0);
    };
    const specs = [
        ['المستخدمون', 'profiles'],
        ['الاختبارات المنشورة', 'weekly_exams', [['eq', 'status', 'published']]],
        ['المحاولات المكتملة', 'exam_attempts', [['eq', 'status', 'submitted']]],
        ['المحاولات الملغاة', 'exam_attempts', [['eq', 'status', 'abandoned']]],
        ['التحديات المنشورة', 'challenges', [['eq', 'status', 'published']]],
        ['مشاركات التحديات', 'challenge_submissions'],
        ['المحتويات المنشورة', 'content_items', [['eq', 'status', 'published']]],
        ['العمليات المسجلة', 'audit_logs']
    ];
    const values = await Promise.all(specs.map(async x => { try { return await count(x[1], x[2] || []); } catch (e) { console.warn('Admin dashboard metric unavailable:', x[1], e); return null; } }));
    host.innerHTML = `<div class="stat-grid">${specs.map((x, i) => `<div class="stat"><b>${values[i] === null ? '—' : values[i].toLocaleString('ar')}</b><span>${x[0]}</span></div>`).join('')}</div><div class="panel soft"><div class="eyebrow">لوحة المتابعة</div><p class="small muted" style="line-height:2;margin:10px 0 14px">ملخص مباشر لحالة الساحة. ظهور شرطة يعني أن الجدول غير متاح لهذه الجلسة، ولا يمنع بقية مؤشرات اللوحة من الظهور.</p><div class="page-tools"><button class="action secondary" data-dashboard-go="الاختبارات">إدارة الاختبارات</button><button class="action secondary" data-dashboard-go="المحتويات">إدارة المحتويات</button><button class="action secondary" data-dashboard-go="الإحصائيات">الإحصائيات</button><button class="action secondary" data-dashboard-go="إعدادات النشر">النشر</button></div></div>`;
    host.querySelectorAll('[data-dashboard-go]').forEach(b=>b.onclick=()=>runAdminTab(b.dataset.dashboardGo).catch(adminError));
}

async function renderAdminContent(weekOverride) {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ تحميل المواد والمحتويات…</div>';
    const [{ data: allSubjects, error: se }, { data: allItems, error: ie }, { data: cycle, error: ce }] = await Promise.all([db.from('subjects').select('id,name_ar,group_key').eq('is_active', true).order('sort_order'), db.from('content_items').select('*').order('week_number', {ascending:false}).order('subject_id').order('sort_order'), db.from('site_week_cycle').select('current_week_number,prep_week_number').eq('id',1).maybeSingle()]);
    if (se) throw se;
    if (ie) throw ie;
    if (ce) throw new Error(`إعداد دورة الأسبوع غير متاح: ${ce.message}. نفّذي ملف الترحيل المرفق أولًا.`);
    const isOwner = state.roles.includes('owner');
    const isSupervisor = state.roles.includes('supervisor');
    let assignedIds = [];
    if (!isOwner && !isSupervisor && state.roles.includes('question_setter')) {
        const { data, error } = await db.from('subject_question_setters').select('subject_id').eq('user_id', state.user.id);
        if (error) throw error;
        assignedIds = (data || []).map(x => x.subject_id);
    }
    const subjects = (allSubjects || []).filter(x => isOwner || isSupervisor || assignedIds.includes(x.id));
    const currentWeekNumber = Number(cycle?.current_week_number || state.currentWeek || 1), prepWeekNumber = Number(cycle?.prep_week_number || currentWeekNumber + 1);
    let selectedContentWeek = activeAdminWeek();
    const items = (allItems || []).filter(x => (isOwner || isSupervisor || assignedIds.includes(x.subject_id)) && Number(x.week_number) === selectedContentWeek);
    if (!subjects.length) { host.innerHTML = empty('لم تُسند إلى حسابك أي مادة لإدارة محتوياتها.'); return; }

    host.innerHTML = `<div class="row"><div><h3 class="panel-title">إدارة المحتويات</h3><p class="small muted">إضافة الدروس وتعديلها وترتيبها ونشرها.</p></div><button class="action" id="newContent">إضافة درس</button></div><div class="small muted" style="margin:8px 0 16px">${activeAdminWeekLabel()} · ${weekLabel(selectedContentWeek)}</div><form id="contentEditor" class="panel soft hidden"><input type="hidden" id="contentId"><div class="field"><label>عنوان الدرس</label><input id="contentTitle" maxlength="180" required></div><div class="field"><label>المادة</label><div id="contentSubjectMark" class="selected-subject-mark">${subjectMark(subjects?.[0]?.id,18)}</div><select id="contentSubject" required>${(subjects || []).map(x => `<option value="${esc(x.id)}">${esc(x.name_ar)}</option>`).join('')}</select></div><div class="field"><label>نبذة اختيارية</label><textarea id="contentSummary" maxlength="1500"></textarea></div><div class="field"><label>صورة الدرس — اختيارية</label><input id="contentImage" type="file" accept="image/png,image/jpeg,image/webp"><p class="small dim">صورة واحدة، بحد أقصى 8MB.</p></div><div class="split"><div class="field"><label>الترتيب</label><input id="contentOrder" type="number" value="0"></div><div class="field"><label>الحالة</label><select id="contentStatus"><option value="draft">مسودة</option><option value="published">منشور</option></select></div></div><div class="page-tools"><button class="action">حفظ الدرس</button><button class="action secondary" type="button" id="previewContent">معاينة</button><button class="action secondary" type="button" id="cancelContent">إلغاء</button></div><div class="notice" id="contentNotice"></div><div id="contentPreview" class="preview-surface hidden"></div></form><section class="panel soft" id="contentPublishingPanel"><div class="row"><div><h3 class="panel-title">قائمة نشر المحتويات</h3><p class="small muted">اعتماد نشر الدروس أو إعادتها إلى المسودات من هنا، بعيدًا عن إعداد الاختبارات.</p></div></div><div class="stack" id="contentPublishList">${(items || []).map(x => `<div class="row"><span>${esc(x.title)} · ${esc((subjects || []).find(s => s.id === x.subject_id)?.name_ar || '')}</span><button class="action ${x.status === 'published' ? 'secondary' : ''}" data-content-publish="${x.id}">${x.status === 'published' ? 'إلغاء النشر' : 'نشر الدرس'}</button></div>`).join('') || empty('لا توجد دروس في قائمة النشر بعد.')}</div></section><div class="stack" id="contentList">${(items || []).length ? (items || []).map(x => `<article class="item-card"><div class="row"><div><h3>${esc(x.title)}</h3><p>${subjectMark(x.subject_id,16)}${esc((subjects || []).find(s => s.id === x.subject_id)?.name_ar || x.subject_id)} · ${weekLabel(x.week_number)} · ${x.status === 'published' ? 'منشور' : 'مسودة'} · ترتيب ${x.sort_order}</p></div><div class="page-tools"><button class="action secondary compact" data-content-order="up:${x.id}" aria-label="تقديم الدرس">↑</button><button class="action secondary compact" data-content-order="down:${x.id}" aria-label="تأخير الدرس">↓</button><button class="action secondary" data-edit-content="${x.id}">تعديل</button><button class="action danger" data-delete-content="${x.id}">حذف</button></div></div>${x.image_path ? `<img class="admin-content-thumb" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(x.image_path).data.publicUrl)}" alt="${esc(x.title)}" loading="lazy">` : ''}${x.summary ? `<p style="margin-top:10px">${esc(x.summary)}</p>` : ''}</article>`).join('') : empty('لا توجد دروس مضافة بعد.')}</div>`;
    const form = $('contentEditor');
    $('newContent').onclick = () => { form.classList.remove('hidden'); form.reset(); $('contentId').value = ''; $('contentStatus').value = 'draft'; const m=$('contentSubjectMark'); if(m) m.innerHTML=subjectMark($('contentSubject').value,18); };
    $('contentSubject').onchange = () => { const m=$('contentSubjectMark'); if(m) m.innerHTML=subjectMark($('contentSubject').value,18); };
    $('cancelContent').onclick = () => form.classList.add('hidden');
    host.querySelectorAll('[data-content-publish]').forEach(b => b.onclick = async () => { const item = items.find(x => x.id === b.dataset.contentPublish); if (!item) return; b.disabled = true; try { const publish = item.status !== 'published'; const { error } = await db.from('content_items').update({ status: publish ? 'published' : 'draft', published_at: publish ? new Date().toISOString() : null, updated_by: state.user.id }).eq('id', item.id); if (error) throw error; await renderAdminContent(selectedContentWeek); notify(publish ? 'تم نشر الدرس.' : 'أُعيد الدرس إلى المسودات.', 'success'); } catch (err) { b.disabled = false; notify(err.message, 'error'); } });
    $('previewContent').onclick = () => { const sid=$('contentSubject').value, sub=subjects.find(x=>x.id===sid), host=$('contentPreview'); host.classList.remove('hidden'); host.innerHTML=`<div class="eyebrow">معاينة الدرس</div><h3 class="subject-heading">${subjectMark(sid,20)}${esc(sub?.name_ar||'')}</h3><h4>${esc($('contentTitle').value||'عنوان الدرس')}</h4><p class="small muted">${esc($('contentSummary').value||'لا توجد نبذة مضافة.')}</p>`; };
    host.querySelectorAll('[data-content-order]').forEach(b => b.onclick = async () => { const [direction,id]=b.dataset.contentOrder.split(':'); const current=items.find(x=>x.id===id); if(!current)return; const siblings=items.filter(x=>x.subject_id===current.subject_id && Number(x.week_number||1)===Number(current.week_number||1)).sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)); const at=siblings.findIndex(x=>x.id===id), target=siblings[at+(direction==='up'?-1:1)]; if(!target)return; const next=Number(target.sort_order||0), old=Number(current.sort_order||0); const updates=await Promise.all([db.from('content_items').update({sort_order:next}).eq('id',current.id),db.from('content_items').update({sort_order:old}).eq('id',target.id)]); const err=updates.find(x=>x.error)?.error; if(err)throw err; await renderAdminContent(selectedContentWeek); notify('تم تحديث ترتيب الدروس.','success'); });
    host.querySelectorAll('[data-edit-content]').forEach(b => b.onclick = () => { const x = items.find(i => i.id === b.dataset.editContent); if (!x)
        return; form.classList.remove('hidden'); $('contentId').value = x.id; $('contentTitle').value = x.title; $('contentSubject').value = x.subject_id; $('contentSubjectMark').innerHTML=subjectMark(x.subject_id,18); $('contentSummary').value = x.summary || ''; $('contentOrder').value = x.sort_order; $('contentStatus').value = x.status; form.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    host.querySelectorAll('[data-delete-content]').forEach(b => b.onclick = async () => { if (!confirm('حذف هذا الدرس نهائيًا؟'))
        return; const { error } = await db.from('content_items').delete().eq('id', b.dataset.deleteContent); if (error)
        throw error; await renderAdminContent(selectedContentWeek); notify('تم حذف الدرس.', 'success'); });
    form.onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; try {
        const id = $('contentId').value, status = $('contentStatus').value; let image_path = null; const imageFile = $('contentImage').files?.[0]; if (imageFile) { if (imageFile.size > 8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(imageFile.type)) throw new Error('الصورة يجب أن تكون PNG أو JPG أو WebP وألا تتجاوز 8MB.'); const ext=imageFile.type==='image/png'?'png':imageFile.type==='image/webp'?'webp':'jpg'; image_path=`content/${Date.now()}-${crypto.randomUUID()}.${ext}`; const up=await db.storage.from('smart-eye-assets').upload(image_path,imageFile,{contentType:imageFile.type,upsert:false}); if(up.error) throw up.error; } else if(id) image_path=(items.find(x=>x.id===id)?.image_path || null); const existingContent = id ? items.find(x=>x.id===id) : null; const payload = { week_number: Number(existingContent?.week_number || selectedContentWeek), image_path, title: $('contentTitle').value.trim(), subject_id: $('contentSubject').value, summary: $('contentSummary').value.trim(), sort_order: Number($('contentOrder').value || 0), status, published_at: status === 'published' ? new Date().toISOString() : null, updated_by: state.user.id };
        let res;
        if (id)
            res = await db.from('content_items').update(payload).eq('id', id);
        else
            res = await db.from('content_items').insert({ ...payload, created_by: state.user.id });
        if (res.error)
            throw res.error;
        await renderAdminContent(selectedContentWeek);
        notify('تم حفظ الدرس.', 'success');
    }
    catch (err) {
        $('contentNotice').textContent = err.message;
        $('contentNotice').className = 'notice error';
    }
    finally {
        b.disabled = false;
    } };
}

async function renderAdminChallenges() {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ تحميل التحديات…</div>';
    const [{data:items,error},{data:attachments,error:attachmentError}] = await Promise.all([db.from('challenges').select('*').order('week_number',{ascending:false}).order('created_at',{ascending:false}),db.from('challenge_attachments').select('*').order('challenge_id').order('sort_order')]);
    if (error) throw error; if (attachmentError) throw attachmentError;
    const selectedChallengeWeek = activeAdminWeek();
    const weekItems = (items || []).filter(x => Number(x.week_number) === selectedChallengeWeek);
    host.innerHTML = `<div class="row"><div><h3 class="panel-title">إدارة التحديات</h3><p class="small muted">${activeAdminWeekLabel()} · ${weekLabel(selectedChallengeWeek)} — تجهيز التحديات ونشرها ومراجعة المشاركات.</p></div><button class="action" id="newChallenge">تحدٍ جديد</button></div><form id="challengeEditor" class="panel soft hidden"><input type="hidden" id="challengeId"><div class="field"><label>عنوان التحدي</label><input id="challengeTitle" maxlength="180" required></div><div class="field"><label>الوصف</label><textarea id="challengeDesc"></textarea></div><div class="split"><div class="field"><label>أقصى نقاط</label><input id="challengeMax" type="number" min="1" step="0.5" required></div><div class="field"><label>المدة بالدقائق</label><input id="challengeDuration" type="number" min="1" required></div></div><div class="field"><label>موعد إغلاق المشاركات عند النشر</label><input id="challengeClose" type="datetime-local"></div><div class="page-tools"><button class="action">حفظ التحدي</button><button class="action secondary" type="button" id="previewChallenge">معاينة</button><button class="action secondary" type="button" id="cancelChallenge">إلغاء</button></div><div class="notice" id="challengeEditNotice"></div><div id="challengePreview" class="preview-surface hidden"></div></form><div class="stack" id="challengeList">${weekItems.length ? weekItems.map(c => `<article class="item-card"><div class="row"><div><h3>${esc(c.title)}</h3><p>${weekLabel(c.week_number)} · ${c.status === 'draft' ? 'مسودة' : c.status === 'published' ? 'منشور' : 'مغلق'} · الحد الأقصى ${formatPoints(c.max_points)} · ${c.duration_minutes} دقيقة</p></div><div class="page-tools"><button class="action secondary" data-edit-challenge="${c.id}">تعديل</button><button class="action secondary" data-attach-challenge="${c.id}">إضافة ملحق نصي</button><button class="action secondary" data-attach-image="${c.id}">إرفاق صورة</button><button class="action secondary" data-review-challenge="${c.id}">المشاركات والتقييم</button>${c.status === 'draft' ? `<button class="action" data-publish-challenge="${c.id}">نشر</button>` : ''}<button class="action danger" data-delete-challenge="${c.id}">حذف</button></div></div>${(attachments||[]).filter(a=>a.challenge_id===c.id).length?`<div class="challenge-attachments-list"><span class="eyebrow">الملاحق</span>${(attachments||[]).filter(a=>a.challenge_id===c.id).map(a=>`<div class="attachment-admin-row"><span>${a.attachment_type==='image'?'صورة':'نص'} · ${a.attachment_type==='image'?esc(a.alt_text||'مرفق بصري'):esc((a.text_content||'').slice(0,60))}</span><div><button class="action secondary compact" data-attachment-order="up:${a.id}">↑</button><button class="action secondary compact" data-attachment-order="down:${a.id}">↓</button><button class="action secondary compact" data-edit-attachment="${a.id}">تعديل</button><button class="action danger compact" data-delete-attachment="${a.id}">حذف</button></div></div>`).join('')}</div>`:''}</article>`).join('') : empty('لا توجد تحديات بعد.')}</div>`;
    const form = $('challengeEditor');
    $('newChallenge').onclick = () => { form.classList.remove('hidden'); form.reset(); $('challengeId').value = ''; };
    $('cancelChallenge').onclick = () => form.classList.add('hidden');
    $('previewChallenge').onclick = () => { const host=$('challengePreview'); host.classList.remove('hidden'); host.innerHTML=`<div class="eyebrow">معاينة التحدي</div><h3>${esc($('challengeTitle').value||'عنوان التحدي')}</h3><p class="small muted">${esc($('challengeDesc').value||'لا يوجد وصف بعد.')}</p><div class="page-tools"><span class="pill">${formatPoints($('challengeMax').value||0)} كحد أقصى</span><span class="pill">${Number($('challengeDuration').value||0)} دقيقة</span></div>`; };
    host.querySelectorAll('[data-edit-challenge]').forEach(b => b.onclick = () => { const c = items.find(x => x.id === b.dataset.editChallenge); form.classList.remove('hidden'); $('challengeId').value = c.id; $('challengeTitle').value = c.title; $('challengeDesc').value = c.description || ''; $('challengeMax').value = c.max_points; $('challengeDuration').value = c.duration_minutes; $('challengeClose').value = c.closes_at ? new Date(c.closes_at).toISOString().slice(0, 16) : ''; form.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    host.querySelectorAll('[data-delete-challenge]').forEach(b => b.onclick = async () => { if (!confirm('سيؤدي حذف التحدي إلى حذف ملاحقه ومشاركاته ونتائجه. هل تريد المتابعة؟'))
        return; const { error } = await db.from('challenges').delete().eq('id', b.dataset.deleteChallenge); if (error)
        throw error; await renderAdminChallenges(); notify('تم حذف التحدي.', 'success'); });
    host.querySelectorAll('[data-attach-challenge]').forEach(b => b.onclick = async () => { const text = prompt('اكتب نص الملحق:'); if (!text?.trim())
        return; const { data, error } = await db.from('challenge_attachments').select('sort_order').eq('challenge_id', b.dataset.attachChallenge).order('sort_order', { ascending: false }).limit(1); if (error)
        throw error; const ins = await db.from('challenge_attachments').insert({ challenge_id: b.dataset.attachChallenge, attachment_type: 'text', text_content: text.trim(), sort_order: (data?.[0]?.sort_order || 0) + 1 }); if (ins.error)
        throw ins.error; notify('تمت إضافة الملحق.', 'success'); await renderAdminChallenges(); });
    host.querySelectorAll('[data-delete-attachment]').forEach(b=>b.onclick=async()=>{const a=attachments.find(x=>x.id===b.dataset.deleteAttachment);if(!a||!confirm('حذف هذا الملحق؟'))return;if(a.storage_path){const rm=await db.storage.from('smart-eye-assets').remove([a.storage_path]);if(rm.error)throw rm.error;}const del=await db.from('challenge_attachments').delete().eq('id',a.id);if(del.error)throw del.error;await renderAdminChallenges();notify('حُذف الملحق.','success');});
    host.querySelectorAll('[data-edit-attachment]').forEach(b=>b.onclick=async()=>{const a=attachments.find(x=>x.id===b.dataset.editAttachment);if(!a)return;if(a.attachment_type==='text'){const text=prompt('عدّلي نص الملحق:',a.text_content||'');if(text===null)return;if(!text.trim())return notify('لا يمكن حفظ ملحق نصي فارغ.','error');const up=await db.from('challenge_attachments').update({text_content:text.trim()}).eq('id',a.id);if(up.error)throw up.error;}else{const alt=prompt('الوصف البديل للصورة:',a.alt_text||'');if(alt===null)return;const up=await db.from('challenge_attachments').update({alt_text:alt.trim()}).eq('id',a.id);if(up.error)throw up.error;}await renderAdminChallenges();notify('حُدّث الملحق.','success');});
    host.querySelectorAll('[data-attachment-order]').forEach(b=>b.onclick=async()=>{const [direction,id]=b.dataset.attachmentOrder.split(':');const a=attachments.find(x=>x.id===id);if(!a)return;const siblings=attachments.filter(x=>x.challenge_id===a.challenge_id).sort((x,y)=>x.sort_order-y.sort_order);const index=siblings.findIndex(x=>x.id===id),other=siblings[index+(direction==='up'?-1:1)];if(!other)return;const [u1,u2]=await Promise.all([db.from('challenge_attachments').update({sort_order:other.sort_order}).eq('id',a.id),db.from('challenge_attachments').update({sort_order:a.sort_order}).eq('id',other.id)]);if(u1.error||u2.error)throw (u1.error||u2.error);await renderAdminChallenges();});
    host.querySelectorAll('[data-attach-image]').forEach(b => b.onclick = () => { const picker=document.createElement('input'); picker.type='file'; picker.accept='image/png,image/jpeg,image/webp'; picker.onchange=async()=>{ const file=picker.files?.[0]; if(!file)return; if(file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) return notify('الصورة يجب أن تكون PNG أو JPG أو WebP وألا تتجاوز 8MB.','error'); try { const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg'; const path=`challenges/${b.dataset.attachImage}/${Date.now()}-${crypto.randomUUID()}.${ext}`; const up=await db.storage.from('smart-eye-assets').upload(path,file,{contentType:file.type}); if(up.error)throw up.error; const {data,error}=await db.from('challenge_attachments').select('sort_order').eq('challenge_id',b.dataset.attachImage).order('sort_order',{ascending:false}).limit(1); if(error)throw error; const ins=await db.from('challenge_attachments').insert({challenge_id:b.dataset.attachImage,attachment_type:'image',storage_path:path,alt_text:file.name,sort_order:(data?.[0]?.sort_order||0)+1}); if(ins.error)throw ins.error; notify('أُرفقت الصورة بالتحدي.','success'); await renderAdminChallenges(); } catch(err){notify(err.message,'error');} }; picker.click(); });
    host.querySelectorAll('[data-publish-challenge]').forEach(b => b.onclick = async () => { const c = items.find(x => x.id === b.dataset.publishChallenge); const close = prompt('أدخل تاريخ ووقت الإغلاق بصيغة YYYY-MM-DD HH:MM'); if (!close)
        return; const dt = new Date(close.replace(' ', 'T')); if (Number.isNaN(dt.getTime()) || dt <= new Date())
        return notify('موعد الإغلاق غير صالح.', 'error'); if (!confirm('تأكيد نشر التحدي وفتح استقبال المشاركات؟'))
        return; const { error } = await db.rpc('smart_eye_publish_challenge', { p_challenge_id: c.id, p_closes_at: dt.toISOString() }); if (error)
        throw error; await renderAdminChallenges(); notify('تم نشر التحدي.', 'success'); });
    host.querySelectorAll('[data-review-challenge]').forEach(b => b.onclick = () => renderChallengeReviews(b.dataset.reviewChallenge).catch(adminError));
    form.onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; try {
        const id = $('challengeId').value, existingChallenge=id?items.find(x=>x.id===id):null, payload = { week_number: Number(existingChallenge?.week_number || selectedChallengeWeek), title: $('challengeTitle').value.trim(), description: $('challengeDesc').value.trim(), max_points: Number($('challengeMax').value), duration_minutes: Number($('challengeDuration').value) };
        let res = id ? await db.from('challenges').update(payload).eq('id', id) : await db.from('challenges').insert({ ...payload, created_by: state.user.id });
        if (res.error)
            throw res.error;
        await renderAdminChallenges();
        notify('تم حفظ التحدي كمسودة.', 'success');
    }
    catch (err) {
        $('challengeEditNotice').textContent = err.message;
        $('challengeEditNotice').className = 'notice error';
    }
    finally {
        b.disabled = false;
    } };
}

async function renderChallengeResultsAdmin() {
    const host=$('adminTabBody'); host.innerHTML='<div class="loading">جارٍ تحميل سجل التحديات…</div>';
    const {data,error}=await db.from('challenges').select('id,title,week_number,status,closes_at,results_published_at').order('week_number',{ascending:false}).order('created_at',{ascending:false});
    if(error)throw error;
    const items=(data||[]).filter(c=>Number(c.week_number)===activeAdminWeek());
    host.innerHTML=`<section class="panel soft"><h3 class="panel-title">نتائج التحديات</h3><p class="small muted">إدخال الدرجات والمراكز يدويًا، ثم إعلان النتائج للجميع.</p><div class="stack">${items.length?items.map(c=>`<article class="item-card"><div class="row"><div><h3>${esc(c.title)}</h3><p>${weekLabel(c.week_number)} · ${c.results_published_at?'النتائج معلنة':'لم تُعلن النتائج بعد'}</p></div><button type="button" class="action secondary" data-open-challenge-results="${c.id}">إدارة الدرجات والمشاركات</button></div></article>`).join(''):empty('لا توجد تحديات لهذا الأسبوع.')}</div></section>`;
    host.querySelectorAll('[data-open-challenge-results]').forEach(b=>b.onclick=()=>renderChallengeReviews(b.dataset.openChallengeResults).catch(adminError));
}

async function renderChallengeReviews(challengeId) {
    const host = $('adminTabBody');
    const [{ data: c, error: ce }, { data: ss, error: se }] = await Promise.all([db.from('challenges').select('*').eq('id', challengeId).single(), db.from('challenge_submissions').select('id,user_id,answer_text,submitted_at').eq('challenge_id', challengeId).order('submitted_at')]);
    if (ce)
        throw ce;
    if (se)
        throw se;
    const ids = (ss || []).map(s => s.user_id);
    const [{ data: ps, error: pe }, { data: rr, error: re }] = await Promise.all([ids.length ? db.from('profiles').select('id,display_name').in('id', ids) : Promise.resolve({ data: [], error: null }), db.from('challenge_results').select('*').in('submission_id', (ss || []).map(s => s.id).length ? (ss || []).map(s => s.id) : ['00000000-0000-0000-0000-000000000000'])]);
    if (pe)
        throw pe;
    if (re)
        throw re;
    const pm = new Map((ps || []).map(p => [p.id, p.display_name])), rm = new Map((rr || []).map(r => [r.submission_id, r]));
    host.innerHTML = `<div class="panel soft"><div class="row"><div><h3 class="panel-title">مراجعة: ${esc(c.title)}</h3><p class="small muted">${ss.length} مشاركة · الحد الأعلى ${formatPoints(c.max_points)}</p></div><button class="action secondary" id="backChallenges">العودة للتحديات</button></div>${ss.length ? ss.map(s => { const r = rm.get(s.id); return `<article class="panel"><div class="row"><strong>${esc(pm.get(s.user_id) || 'مشارك')}</strong><span class="small dim">${new Date(s.submitted_at).toLocaleString('ar')}</span></div><div style="white-space:pre-wrap;line-height:2;margin:15px 0">${esc(s.answer_text)}</div><form data-review-form="${s.id}"><div class="split"><div class="field"><label>النقاط المستحقة</label><input name="points" type="number" min="0" max="${c.max_points}" step="0.5" required value="${r?.points_awarded ?? ''}"></div><div class="field"><label>المركز</label><input name="place" type="number" min="1" required value="${r?.place_number ?? ''}"></div></div><button class="action">حفظ التقييم</button></form></article>`; }).join('') : empty('لا توجد مشاركات حتى الآن.')}<div class="page-tools"><button class="action" id="releaseChallengeResults" ${!ss.length || ss.some(s => !rm.has(s.id)) || !c.closes_at || (new Date(c.closes_at)>new Date() && c.status!=='closed') ? 'disabled' : ''}>إعلان النتائج وإظهار المشاركات</button></div><div class="notice" id="releaseNotice">لا يمكن إعلان النتائج قبل إغلاق التحدي وتقييم جميع المشاركات.</div></div>`;
    $('backChallenges').onclick = () => renderAdminChallenges();
    host.querySelectorAll('[data-review-form]').forEach(f => f.onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; try {
        const points = Number(f.elements.points.value), place = Number(f.elements.place.value);
        if (points > Number(c.max_points))
            throw new Error('النقاط تتجاوز الحد الأعلى.');
        const { error } = await db.from('challenge_results').upsert({ submission_id: f.dataset.reviewForm, points_awarded: points, place_number: place, reviewed_by: state.user.id, reviewed_at: new Date().toISOString() }, { onConflict: 'submission_id' });
        if (error)
            throw error;
        notify('تم حفظ التقييم.', 'success');
        await renderChallengeReviews(challengeId);
    }
    catch (err) {
        notify(err.message, 'error');
        b.disabled = false;
    } });
    const release = $('releaseChallengeResults');
    if (release)
        release.onclick = async () => { if (!confirm('إعلان النتائج سيجعل المشاركات والدرجات مرئية للجميع، وتُحتسب النقاط. هل تؤكد؟'))
            return; const { error } = await db.rpc('smart_eye_release_challenge_results', { p_challenge_id: challengeId }); if (error)
            throw error; notify('تم إعلان النتائج.', 'success'); await renderChallengeReviews(challengeId); };
}

async function renderAdminUsers(permissionMode) {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ تحميل دليل المستخدمين…</div>';
    const [{ data: users, error: ue }, { data: subjects, error: se }] = await Promise.all([db.from('admin_user_directory').select('*').order('total_points', { ascending: false }), db.from('subjects').select('id,name_ar').eq('is_active', true).order('sort_order')]);
    if (ue)
        throw ue;
    if (se)
        throw se;
    host.innerHTML = `<div class="row"><div><h3 class="panel-title">${permissionMode ? 'الصلاحيات والمسؤولون' : 'إدارة المستخدمين'}</h3><p class="small muted">${users.length} حساب · الهوية الشرفية منفصلة عن الصلاحيات.</p></div><input id="userSearch" placeholder="بحث بالاسم…" style="max-width:240px;border:1px solid var(--line);background:var(--panel);padding:10px"></div><div class="stack" id="userDirectory">${users.map(u => userAdminCard(u, subjects, permissionMode)).join('')}</div>`;
    $('userSearch').oninput = () => { const q = $('userSearch').value.trim().toLowerCase(); host.querySelectorAll('[data-user-card]').forEach(c => c.classList.toggle('hidden', !c.dataset.userName.includes(q))); };
    host.querySelectorAll('[data-honor-save]').forEach(b => b.onclick = async () => { const id = b.dataset.honorSave, card = b.closest('[data-user-card]'), label = card.querySelector('[name=honor]').value.trim(), show = card.querySelector('[name=showHonor]').checked, sort_order=Number(card.querySelector('[name=honorOrder]').value||0); if (label) {
        const { error } = await db.from('user_honorary_roles').upsert({ user_id: id, label, show_on_about: show, sort_order, updated_by: state.user.id }, { onConflict: 'user_id' });
        if (error)
            throw error;
    }
    else {
        const { error } = await db.from('user_honorary_roles').delete().eq('user_id', id);
        if (error)
            throw error;
    } notify('تم تحديث الهوية الشرفية.', 'success'); });
    host.querySelectorAll('[data-points-adjust]').forEach(b => b.onclick = async () => {
        if (!state.roles.includes('owner')) { notify('تعديل الرصيد متاح للمالكة فقط.', 'error'); return; }
        const card=b.closest('[data-user-card]'); const delta=Number(card.querySelector('[name=pointDelta]').value); const reason=card.querySelector('[name=pointReason]').value.trim();
        if (!Number.isFinite(delta) || delta===0) { notify('أدخلي قيمة زيادة أو خصم غير صفرية.', 'error'); return; }
        if (!reason) { notify('اكتبي سبب تعديل الرصيد.', 'error'); return; }
        if (!confirm(`تأكيد تعديل رصيد هذا الحساب بمقدار ${delta}؟`)) return;
        b.disabled=true; try { const {error}=await db.rpc('owner_adjust_member_points',{p_user_id:b.dataset.pointsAdjust,p_delta:delta,p_reason:reason}); if(error)throw error; notify('تم تسجيل تعديل الرصيد.', 'success'); await renderAdminUsers(false); } catch(err){notify(err.message || 'تعذر تعديل الرصيد.','error');b.disabled=false;}
    });

    host.querySelectorAll('[data-role-save]').forEach(b => b.onclick = async () => {
        const id = b.dataset.roleSave;
        if (id === state.user.id) { notify('لا يمكن تغيير صلاحيات حسابك من هذه الشاشة.', 'error'); return; }
        const card = b.closest('[data-user-card]');
        const selectedRoles = [...card.querySelectorAll('[name=staffRole]:checked')].map(x => x.value);
        const subjectsSelected = [...card.querySelector('[name=staffSubjects]').selectedOptions].map(o => o.value).filter(Boolean);
        if (selectedRoles.includes('question_setter') && !subjectsSelected.length) { notify('اختاري مادة واحدة على الأقل لمسؤول المواد.', 'error'); return; }
        if (selectedRoles.includes('owner') && !state.roles.includes('owner')) { notify('منح صلاحية المالكة متاح للمالكة الحالية فقط.', 'error'); return; }
        b.disabled = true;
        try {
            const del = await db.from('staff_roles').delete().eq('user_id', id);
            if (del.error) throw del.error;
            if (selectedRoles.length) {
                const ins = await db.from('staff_roles').insert(selectedRoles.map(role_key => ({ user_id: id, role_key })));
                if (ins.error) throw ins.error;
            }
            const ds = await db.from('subject_question_setters').delete().eq('user_id', id);
            if (ds.error) throw ds.error;
            if (selectedRoles.includes('question_setter') && subjectsSelected.length) {
                const ins = await db.from('subject_question_setters').insert(subjectsSelected.map(subject_id => ({ user_id: id, subject_id })));
                if (ins.error) throw ins.error;
            }
            notify('تم حفظ الصلاحيات المتعددة وإسناد المواد.', 'success');
            await renderAdminUsers(true);
        } catch (err) { b.disabled = false; throw err; }
    });
    host.querySelectorAll('[data-delete-user]').forEach(b => b.onclick = async () => { if (!confirm('حذف الحساب نهائيًا؟ ستُحذف بياناته ونتائجه ومشاركاته المرتبطة به.'))
        return; const { error } = await db.rpc('owner_delete_member', { p_user_id: b.dataset.deleteUser }); if (error)
        throw error; notify('تم حذف الحساب.', 'success'); await renderAdminUsers(permissionMode); });
}

function userAdminCard(u, subjects, permissionMode) {
    const roles = new Set(u.staff_roles || []);
    const assigned = new Set(u.assigned_subject_ids || []);
    const locked = roles.has('owner');
    return `<article class="item-card" data-user-card data-user-name="${esc((u.display_name || '').toLowerCase())}">
      <div class="row"><div><h3>${esc(u.display_name)}</h3><p>#${u.rank_number || 0} · ${formatPoints(u.total_points)} · انضم ${u.account_created_at ? new Date(u.account_created_at).toLocaleDateString('ar') : '—'}</p></div><span class="pill">${esc((u.staff_roles || []).join('، ') || 'مشارك')}</span></div>
      ${permissionMode ? `<div class="split" style="margin-top:16px"><div class="field"><label>الصلاحيات (يمكن الجمع بين أكثر من دور)</label><div class="stack"><label class="checkline"><input type="checkbox" name="staffRole" value="supervisor" ${roles.has('supervisor') ? 'checked' : ''} ${locked ? 'disabled' : ''}> مشرف</label><label class="checkline"><input type="checkbox" name="staffRole" value="question_setter" ${roles.has('question_setter') ? 'checked' : ''} ${locked ? 'disabled' : ''}> مسؤول مواد</label><label class="checkline"><input type="checkbox" name="staffRole" value="owner" ${roles.has('owner') ? 'checked' : ''} disabled> مالكة</label></div></div><div class="field"><label>المواد المسندة — يمكن اختيار أكثر من مادة</label><select name="staffSubjects" multiple size="${Math.min(Math.max(subjects.length, 3), 7)}" ${locked ? 'disabled' : ''}>${subjects.map(s => `<option value="${s.id}" ${assigned.has(s.id) ? 'selected' : ''}>${esc(s.name_ar)}</option>`).join('')}</select><p class="small dim">تُطبّق صلاحية مسؤول المواد على المواد المحددة فقط، في الاختبارات والمحتويات.</p></div></div><button class="action" data-role-save="${u.user_id}" ${locked ? 'disabled' : ''}>حفظ الصلاحيات والمواد</button>` : `<div class="field" style="margin-top:15px"><label>الهوية الشرفية</label><input name="honor" maxlength="80" value="${esc(u.honorary_identity || '')}" placeholder="مثال: مساهم"></div><div class="field"><label>ترتيب الظهور</label><input name="honorOrder" type="number" value="${Number(u.honorary_sort_order || 0)}"></div><label class="checkline"><input type="checkbox" name="showHonor" ${u.show_honorary_identity_on_about ? 'checked' : ''}> إظهار الهوية في وراء هذا العمل</label><button class="action secondary" data-honor-save="${u.user_id}">حفظ الهوية</button>${state.roles.includes('owner') ? `<div class="split" style="margin-top:14px"><div class="field"><label>تعديل الرصيد (زيادة أو خصم)</label><input name="pointDelta" type="number" step="0.01" placeholder="مثال: 10 أو -5"></div><div class="field"><label>سبب التعديل</label><input name="pointReason" maxlength="180" placeholder="سبب مختصر"></div></div><button class="action secondary" data-points-adjust="${u.user_id}">حفظ تعديل الرصيد</button><button class="action danger" style="margin-right:8px" data-delete-user="${u.user_id}" ${locked ? 'disabled' : ''}>حذف الحساب</button>` : ''}`}</article>`;
}

async function renderAdminProfileComments() {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ تحميل تعليقات الحسابات…</div>';
    const { data: comments, error } = await db.from('profile_comments').select('*').order('created_at', { ascending: false }).limit(300);
    if (error) throw error;
    const userIds = [...new Set((comments || []).map(x => x.user_id).filter(Boolean))];
    const { data: profiles, error: profileError } = userIds.length
        ? await db.from('profiles').select('id,display_name').in('id', userIds)
        : { data: [], error: null };
    if (profileError) throw profileError;
    const names = new Map((profiles || []).map(x => [x.id, x.display_name || 'مستخدم']));
    host.innerHTML = `<section class="panel"><div class="row"><div><h3 class="panel-title">تعليقات الحسابات</h3><p class="small muted">التعليقات التي يرسلها المستخدمون من صفحاتهم الشخصية. الرد يُعرض لصاحب التعليق وحده.</p></div><span class="pill">${comments?.length || 0} تعليق</span></div>
      ${(comments || []).length ? `<div class="stack">${comments.map(c => `<article class="item-card"><div class="row"><strong>${esc(names.get(c.user_id) || 'مستخدم')}</strong><span class="small dim">${c.created_at ? new Date(c.created_at).toLocaleString('ar') : ''}</span></div><p style="white-space:pre-wrap;line-height:1.9;margin:12px 0">${esc(c.comment_text || '')}</p><form data-profile-comment-reply="${c.id}"><div class="field"><label>الرد الإداري</label><textarea name="reply" rows="2" maxlength="3000" placeholder="اكتبي ردًا يظهر في حساب صاحب التعليق فقط" style="min-height:64px;resize:vertical">${esc(c.admin_reply || '')}</textarea></div><div class="row"><span class="small muted">${c.replied_at ? `آخر رد: ${new Date(c.replied_at).toLocaleString('ar')}` : 'لم يُرد عليه بعد'}</span><button class="action">${c.admin_reply ? 'تحديث الرد' : 'إرسال الرد'}</button></div><div class="notice" data-reply-notice></div></form></article>`).join('')}</div>` : empty('لا توجد تعليقات واردة حتى الآن.')}</section>`;
    host.querySelectorAll('[data-profile-comment-reply]').forEach(form => form.onsubmit = async e => {
        e.preventDefault();
        const button = form.querySelector('button');
        const notice = form.querySelector('[data-reply-notice]');
        const reply = form.elements.reply.value.trim();
        if (!reply) { notice.textContent = 'اكتبي الرد قبل الحفظ.'; notice.className = 'notice error'; return; }
        button.disabled = true;
        try {
            const { error } = await db.from('profile_comments').update({ admin_reply: reply, replied_by: state.user.id, replied_at: new Date().toISOString() }).eq('id', form.dataset.profileCommentReply);
            if (error) throw error;
            notify('تم حفظ الرد؛ سيظهر لصاحب التعليق في ملفه الشخصي فقط.', 'success');
            await renderAdminProfileComments();
        } catch (err) {
            notice.textContent = err.message || 'تعذر حفظ الرد.';
            notice.className = 'notice error';
            button.disabled = false;
        }
    });
}


async function renderAdminExams() {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ تحميل مساحة إعداد الاختبارات…</div>';
    const owner = state.roles.includes('owner'), supervisor = state.roles.includes('supervisor'), setter = state.roles.includes('question_setter'), manager = owner || supervisor, canEdit = manager || setter;
    const [{ data: exams, error: ee }, { data: subjects, error: se }] = await Promise.all([
        db.from('weekly_exams').select('*').order('week_number', { ascending: false }).order('group_key'),
        db.from('subjects').select('id,name_ar,group_key,max_points,sort_order').eq('is_active', true).order('sort_order')
    ]);
    if (ee)
        throw ee;
    if (se)
        throw se;
    let week = state.currentWeek || exams[0]?.week_number || 1;
    const { data: cycle, error: cycleError } = await db.from('site_week_cycle').select('current_week_number,prep_week_number').eq('id', 1).maybeSingle();
    if (cycleError) throw new Error(`إعداد دورة الأسبوع غير متاح: ${cycleError.message}. نفّذي ملف الترحيل المرفق أولًا.`);
    const currentWeekNumber = Number(cycle?.current_week_number || week);
    const prepWeekNumber = Number(cycle?.prep_week_number || currentWeekNumber + 1);
    week = activeAdminWeek();
    let assigned = [];
    if (setter && !manager) {
        const { data, error } = await db.from('subject_question_setters').select('subject_id').eq('user_id', state.user.id);
        if (error)
            throw error;
        assigned = (data || []).map(x => x.subject_id);
    }
    const editableSubjects = subjects.filter(s => manager || (setter && assigned.includes(s.id)));
    const visibleGroups = manager ? groups : groups.filter(g => editableSubjects.some(s => s.group_key === g.key));
    let groupKey = visibleGroups[0]?.key || 'basic', subjectId = '', exam = null, questionRows = [], editId = null;
    const groupFor = k => groups.find(g => g.key === k);
    const groupExams = () => exams.filter(e => e.week_number === week);
    const groupSubjects = () => subjects.filter(s => s.group_key === groupKey);
    const allowedForGroup = () => editableSubjects.filter(s => s.group_key === groupKey);
    function selectedExam() { return groupExams().find(e => e.group_key === groupKey) || null; }
    function statusLabel(e) { return !e ? 'غير مُنشأ' : e.status === 'published' ? 'منشور' : e.status === 'closed' ? 'مغلق' : 'قيد الإعداد'; }
    async function loadQuestions() {
        exam = selectedExam();
        if (!exam || !subjectId) {
            questionRows = [];
            return;
        }
        const q = await db.from('exam_questions').select('id,exam_id,subject_id,question_text,points,sort_order,image_path').eq('exam_id', exam.id).eq('subject_id', subjectId).order('sort_order');
        if (q.error)
            throw q.error;
        questionRows = q.data || [];
    }
    function render() {
        const g = groupFor(groupKey), e = selectedExam(), gSubjects = groupSubjects(), allowed = allowedForGroup();
        if (setter && !manager) {
            if (!allowed.length)
                subjectId = '';
            else if (!allowed.some(s => s.id === subjectId))
                subjectId = allowed[0].id;
        }
        else if (!subjectId || !gSubjects.some(s => s.id === subjectId)) {
            subjectId = gSubjects[0]?.id || '';
        }
        exam = e;
        const groupButtons = visibleGroups.map(x => `<button class="tab ${x.key === groupKey ? 'active' : ''}" data-exam-group="${x.key}">${esc(x.name)}</button>`).join('');
        const subjectOptions = gSubjects.filter(s => manager || !setter || assigned.includes(s.id)).map(s => `<option value="${s.id}" ${s.id === subjectId ? 'selected' : ''}>${esc(s.name_ar)} — ${s.max_points} درجات</option>`).join('');
        host.innerHTML = `<div class="row"><div><h3 class="panel-title">إدارة الاختبارات</h3><p class="small muted">${weekLabel(week)} · تحرير الأسئلة والإجابات والشروحات ومعاينة التجهيز.</p></div><span class="pill">${owner ? 'المالكة' : setter ? 'مسؤولة المادة' : 'مشرف'}</span></div>
   <div class="small muted" style="margin:8px 0 16px">${activeAdminWeekLabel()} · ${weekLabel(week)}</div><div class="tabs">${groupButtons}</div>
   <div class="panel soft"><div class="row"><div><div class="eyebrow">${esc(g.name)}</div><h3 class="panel-title" style="margin:6px 0">${e ? esc(e.title) : 'لم يُنشأ اختبار هذه المجموعة بعد'}</h3><p class="small muted">${e ? `${statusLabel(e)} · ${e.duration_minutes ? `${e.duration_minutes} دقيقة` : 'المدة لم تُحدد بعد'}` : 'يمكن تجهيز الاختبار الآن دون حسم مدة الاختبار.'}</p></div><span class="pill">${e ? statusLabel(e) : 'مسودة غير منشأة'}</span></div>
   ${manager && !e ? `<button class="action" id="createExamShell">إنشاء مسودة الاختبار</button><p class="small dim">سيُنشأ كمسودة بلا مدة؛ تحديد المدة سيكون عند اعتماد سياسة النشر.</p>` : ''}
   ${e ? `${owner ? `<div class="page-tools" style="margin-top:12px"><button type="button" class="action danger compact" id="deleteSelectedExam">حذف الاختبار نهائيًا</button></div>` : ''}${manager && e.status === 'draft' ? `<form id="publishExamForm" class="publish-exam-form"><div class="split"><div class="field"><label>مدة الاختبار بالدقائق</label><input id="publishExamDuration" type="number" min="1" max="600" required value="${e.duration_minutes || 30}"></div><div class="field"><label>آخر موعد لاستقبال التسليم</label><input id="publishExamClose" type="datetime-local" required></div></div><button class="action">نشر الاختبار</button><p class="small dim">لن يُنشر الاختبار إلا بعد اجتياز فحص الجاهزية.</p><div class="notice" id="publishExamNotice"></div></form>` : ''}<div class="field" style="margin-top:17px"><label>المادة</label><div id="examSubjectMark" class="selected-subject-mark">${subjectMark(subjectId,18)}</div><select id="examSubject">${subjectOptions || '<option value="">لا توجد مادة مسندة لهذا الحساب</option>'}</select></div><div id="examQuestionList" class="stack"><div class="loading">جارٍ تحميل الأسئلة…</div></div>
   ${canEdit && allowed.length ? `<div class="page-tools"><button class="action" id="newExamQuestion" ${e.status !== 'draft' ? 'disabled' : ''}>إضافة سؤال</button>${manager ? '<button class="action secondary" id="previewExam">معاينة الاختبار</button>' : setter ? '<button class="action secondary" id="previewExam">معاينة عامة</button>' : ''}</div><div id="examQuestionEditor"></div>` : ''}
   ` : ''}</div>
   <div id="examPreviewArea"></div>${owner ? `<div class="panel soft"><div class="row"><div><h3 class="panel-title">فحص جاهزية الأسبوع</h3><p class="small muted">فحص شامل للمواد والدرجات والخيارات والإجابات الصحيحة. هذه الأداة للمالكة فقط.</p></div><button class="action secondary" id="validateWeek">فحص الأسبوع</button></div><div id="weekValidation" class="small muted"></div></div>` : ''}`;
        host.querySelectorAll('[data-exam-group]').forEach(b => b.onclick = async () => { groupKey = b.dataset.examGroup; subjectId = ''; editId = null; await loadQuestions(); render(); });
        const subj = $('examSubject');
        if (subj)
            subj.onchange = async () => { subjectId = subj.value; const mark=$('examSubjectMark'); if(mark) mark.innerHTML=subjectMark(subjectId,18); editId = null; await loadQuestions(); renderQuestionList(); };
        const deleteSelectedExam = $('deleteSelectedExam');
        if (deleteSelectedExam && owner && e) deleteSelectedExam.onclick = async () => {
            if (!confirm(`سيُحذف اختبار «${e.title}» نهائيًا مع أسئلته وخياراته وإجاباته النموذجية ومحاولات جميع المشاركين وإجاباتهم ودرجاتهم المنشورة. لا يمكن التراجع. هل تؤكدين؟`)) return;
            deleteSelectedExam.disabled = true;
            try {
                const { error } = await db.rpc('owner_delete_weekly_exam', { p_exam_id: e.id });
                if (error) throw error;
                const idx = exams.findIndex(x => x.id === e.id); if (idx >= 0) exams.splice(idx, 1);
                questionRows = []; editId = null; notify('حُذف الاختبار وكل ما يتبعه نهائيًا.', 'success'); render();
            } catch (err) { deleteSelectedExam.disabled = false; notify(err.message || 'تعذر حذف الاختبار.', 'error'); }
        };
        const create = $('createExamShell');
        if (create)
            create.onclick = async () => { if (!confirm(`إنشاء مسودة ${g.name} لـ ${weekLabel(week)}؟`))
                return; create.disabled = true; try {
                const { data, error } = await db.from('weekly_exams').insert({ week_number: week, group_key: groupKey, title: `اختبار ${weekLabel(week)} — ${g.name}`, duration_minutes: null, status: 'draft' }).select('*').single();
                if (error)
                    throw error;
                exams.push(data);
                notify('أُنشئت مسودة الاختبار.', 'success');
                render();
            }
            catch (err) {
                notify(err.message, 'error');
                create.disabled = false;
            } };
        const validate = owner ? $('validateWeek') : null;
        if (validate)
            validate.onclick = async () => { validate.disabled = true; try {
                const { data, error } = await db.rpc('smart_eye_validate_week', { p_week_number: week });
                if (error)
                    throw error;
                const shownChecks = setter && !manager ? (data || []).map(x => ({ ...x, issues: (x.issues || []).filter(i => i.subject_id && assigned.includes(i.subject_id)) })).filter(x => editableSubjects.some(s => s.group_key === x.group_key)) : (data || []);
                $('weekValidation').innerHTML = shownChecks.map(x => { const issues = x.issues || []; const ready = issues.length === 0; return `<div class="panel soft"><strong>${esc(groupNames[x.group_key] || x.group_key)} — ${ready ? (setter && !manager ? 'مكتمل في موادك' : 'جاهز') : 'يحتاج استكمالًا'}</strong><div class="small" style="white-space:pre-wrap;margin-top:8px">${esc(issues.map(i => i.message + (i.subject_id ? ` (${subjects.find(s => s.id === i.subject_id)?.name_ar || i.subject_id})` : '')).join('\n') || (setter && !manager ? 'لا توجد نواقص ضمن المواد المسندة.' : 'لا توجد نواقص.'))}</div></div>`; }).join('') || empty('لا توجد مواد مسندة للفحص.');
            }
            catch (err) {
                $('weekValidation').textContent = err.message;
            }
            finally {
                validate.disabled = false;
            } };
        const publishForm = $('publishExamForm');
        if (publishForm) publishForm.onsubmit = async (ev) => { ev.preventDefault(); const btn=ev.submitter; btn.disabled=true; try {
            const closesAt = new Date($('publishExamClose').value);
            if (!Number.isFinite(closesAt.getTime()) || closesAt <= new Date()) throw new Error('حددي موعد إغلاق مستقبليًا.');
            const { data: checks, error: checkError } = await db.rpc('smart_eye_validate_week', { p_week_number: week });
            if (checkError) throw checkError;
            const groupCheck = (checks || []).find(x => x.group_key === groupKey);
            if (!groupCheck?.is_ready) throw new Error('لا يمكن نشر الاختبار قبل اكتمال جميع متطلبات هذه المجموعة. نفّذي فحص الجاهزية أولًا.');
            const { error } = await db.rpc('smart_eye_publish_weekly_exam', { p_exam_id: e.id, p_duration_minutes: Number($('publishExamDuration').value), p_closes_at: closesAt.toISOString() });
            if (error) throw error;
            notify('نُشر الاختبار بنجاح.', 'success'); await renderAdminExams();
        } catch(err) { $('publishExamNotice').textContent=err.message; $('publishExamNotice').className='notice error'; btn.disabled=false; } };
        if (e) {
            loadQuestions().then(renderQuestionList).catch(adminError);
        }
        const add = $('newExamQuestion');
        if (add)
            add.onclick = () => showQuestionEditor(null);
        const preview = $('previewExam');
        if (preview)
            preview.onclick = () => previewExamNow();
    }
    function renderQuestionList() {
        const box = $('examQuestionList');
        if (!box)
            return;
        const canManage = manager || (setter && assigned.includes(subjectId));
        box.innerHTML = questionRows.length ? questionRows.map((q, i) => `<article class="item-card"><div class="row"><div><span class="eyebrow">السؤال ${i + 1}</span><h3>${esc(q.question_text)}</h3>${q.image_path ? `<img class="question-image admin-question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="صورة السؤال" loading="lazy">` : ''}<p>${subjectMark(subjectId,15)} ${q.points} درجات · ترتيب ${q.sort_order}</p></div><div class="page-tools">${canManage ? `<button class="action secondary" data-edit-question="${q.id}">تعديل</button>${exam?.status === 'draft' ? `<button class="action danger" data-delete-question="${q.id}">حذف</button>` : ''}` : ''}</div></div></article>`).join('') : empty('لا توجد أسئلة لهذه المادة بعد.');
        box.querySelectorAll('[data-edit-question]').forEach(b => b.onclick = () => showQuestionEditor(b.dataset.editQuestion).catch(adminError));
        box.querySelectorAll('[data-delete-question]').forEach(b => b.onclick = async () => { if (!confirm('حذف هذا السؤال من المسودة؟'))
            return; const { error } = await db.from('exam_questions').delete().eq('id', b.dataset.deleteQuestion); if (error)
            throw error; notify('تم حذف السؤال.', 'success'); await loadQuestions(); renderQuestionList(); });
    }
    async function showQuestionEditor(questionId) {
        if (!canEdit || !exam || !(manager || assigned.includes(subjectId)))
            return;
        if (!questionId && exam.status !== 'draft')
            return notify('لا يمكن إضافة سؤال جديد بعد نشر الاختبار؛ يمكن تصحيح الأسئلة الموجودة.', 'error');
        let q = null, options = [], key = null;
        if (questionId) {
            const a = await db.from('exam_questions').select('id,question_text,points,image_path').eq('id', questionId).single();
            if (a.error)
                throw a.error;
            q = a.data;
            const [o, k] = await Promise.all([db.from('question_options').select('id,option_text,sort_order').eq('question_id', questionId).order('sort_order'), db.from('question_answer_keys').select('correct_option_id,explanation').eq('question_id', questionId).maybeSingle()]);
            if (o.error)
                throw o.error;
            if (k.error)
                throw k.error;
            options = o.data || [];
            key = k.data;
        }
        editId = questionId;
        const box = $('examQuestionEditor');
        box.innerHTML = `<form id="examQuestionForm" class="panel"><div class="row"><h3 class="panel-title">${q ? 'تصحيح السؤال' : 'إضافة سؤال جديد'}</h3><span class="eyebrow">${subjectMark(subjectId,16)}${esc(subjects.find(s => s.id === subjectId)?.name_ar || '')}</span></div><div class="field"><label>نص السؤال</label><textarea id="qeText" required maxlength="3000">${esc(q?.question_text || '')}</textarea></div><div class="field"><label>صورة السؤال — اختيارية</label><input id="qeImage" type="file" accept="image/png,image/jpeg,image/webp">${q?.image_path ? `<img class="question-image admin-question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(q.image_path).data.publicUrl)}" alt="الصورة الحالية">` : ''}<p class="small dim">PNG أو JPG أو WebP، بحد أقصى 8MB.</p></div><div class="field"><label>درجة السؤال</label><input id="qePoints" type="number" min="0.25" step="0.25" required value="${q?.points ?? 1}"></div><div class="field"><label>الخيارات — اكتبي كل خيار في سطر مستقل (من 2 إلى 6)</label><textarea id="qeOptions" required>${esc(options.map(o => o.option_text).join('\n') || '\n\n\n')}</textarea></div><div class="field"><label>رقم الإجابة الصحيحة</label><select id="qeCorrect">${Array.from({ length: Math.max(2, options.length || 4) }, (_, i) => `<option value="${i + 1}" ${(options[i]?.id === key?.correct_option_id) ? 'selected' : ''}>الخيار ${i + 1}</option>`).join('')}</select></div><div class="field"><label>شرح الإجابة (اختياري)</label><textarea id="qeExplanation" maxlength="1500">${esc(key?.explanation || '')}</textarea></div><div class="page-tools"><button class="action">حفظ السؤال</button><button type="button" class="action secondary" id="cancelQuestionEdit">إلغاء</button></div><div id="qeNotice" class="notice"></div></form>`;
        $('cancelQuestionEdit').onclick = () => { $('examQuestionEditor').innerHTML = ''; editId = null; };
        $('qeOptions').addEventListener('input', () => { const count = $('qeOptions').value.split('\n').map(x => x.trim()).filter(Boolean).length; const sel = $('qeCorrect'), old = Number(sel.value) || 1; sel.innerHTML = Array.from({ length: Math.max(2, Math.min(6, count || 2)) }, (_, i) => `<option value="${i + 1}" ${i + 1 === Math.min(old, Math.max(2, count || 2)) ? 'selected' : ''}>الخيار ${i + 1}</option>`).join(''); });
        $('examQuestionForm').onsubmit = async (ev) => { ev.preventDefault(); const b = ev.submitter; b.disabled = true; const notice = $('qeNotice'); try {
            const opts = $('qeOptions').value.split('\n').map(x => x.trim()).filter(Boolean);
            if (opts.length < 2 || opts.length > 6)
                throw new Error('أدخلي خيارين إلى ستة خيارات.');
            const correct = Number($('qeCorrect').value);
            if (correct > opts.length)
                throw new Error('رقم الإجابة الصحيحة أكبر من عدد الخيارات.');
            const { data, error } = await db.rpc('smart_eye_save_exam_question', { p_question_id: questionId, p_exam_id: exam.id, p_subject_id: subjectId, p_question_text: $('qeText').value.trim(), p_points: Number($('qePoints').value), p_options: opts, p_correct_option_index: correct, p_explanation: $('qeExplanation').value.trim() });
            if (error) throw error;
            const savedQuestionId = questionId || data; const imageFile=$('qeImage').files?.[0]; if(imageFile){ if(imageFile.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(imageFile.type)) throw new Error('الصورة يجب أن تكون PNG أو JPG أو WebP وألا تتجاوز 8MB.'); const ext=imageFile.type==='image/png'?'png':imageFile.type==='image/webp'?'webp':'jpg'; const path=`questions/${subjectId}/${Date.now()}-${crypto.randomUUID()}.${ext}`; const up=await db.storage.from('smart-eye-assets').upload(path,imageFile,{contentType:imageFile.type}); if(up.error)throw up.error; const imageUpdate=await db.from('exam_questions').update({image_path:path}).eq('id',savedQuestionId); if(imageUpdate.error)throw imageUpdate.error; }
            notice.textContent = 'تم حفظ السؤال والإجابة والشرح.';
            notice.className = 'notice success';
            notify('تم حفظ السؤال.', 'success');
            editId = null;
            await loadQuestions();
            renderQuestionList();
            $('examQuestionEditor').innerHTML = '';
        }
        catch (err) {
            notice.textContent = err.message;
            notice.className = 'notice error';
            b.disabled = false;
        } };
    }
    async function previewExamNow() {
        if (!(manager || setter) || !exam)
            return;
        const box = $('examPreviewArea');
        if (!box) return;
        box.innerHTML = '<div class="loading">جارٍ تجهيز المعاينة…</div>';
        const { data: q, error } = await db.from('exam_questions').select('id,subject_id,question_text,points,sort_order,image_path').eq('exam_id', exam.id).order('sort_order');
        if (error)
            throw error;
        const previewQuestions = setter && !manager ? (q || []).filter(x => x.subject_id === subjectId && assigned.includes(x.subject_id)) : (q || []);
        const ids = previewQuestions.map(x => x.id);
        const [op, keys] = await Promise.all([ids.length ? db.from('question_options').select('question_id,option_text,sort_order').in('question_id', ids) : Promise.resolve({ data: [], error: null }), manager && ids.length ? db.from('question_answer_keys').select('question_id,correct_option_id,explanation').in('question_id', ids) : Promise.resolve({ data: [], error: null })]);
        if (op.error)
            throw op.error;
        if (keys.error)
            throw keys.error;
        const byOpt = new Map();
        (op.data || []).forEach(o => { if (!byOpt.has(o.question_id))
            byOpt.set(o.question_id, []); byOpt.get(o.question_id).push(o); });
        const byKey = new Map((keys.data || []).map(k => [k.question_id, k]));
        box.innerHTML = `<div class="panel"><div class="row"><h3 class="panel-title">${manager ? 'معاينة إدارية' : 'معاينة عامة'} — ${esc(exam.title)}</h3><button class="action secondary" id="closeExamPreview">إغلاق المعاينة</button></div><p class="small muted">معاينة فقط؛ لا تنشئ محاولة ولا تحفظ إجابات.</p>${previewQuestions.map((x, i) => { const opts = (byOpt.get(x.id) || []).sort((a, b) => a.sort_order - b.sort_order), k = byKey.get(x.id); return `<article class="question"><h4>${i + 1}. ${esc(x.question_text)} <span class="small dim">(${x.points})</span></h4>${x.image_path ? `<img class="question-image admin-question-image" src="${esc(db.storage.from('smart-eye-assets').getPublicUrl(x.image_path).data.publicUrl)}" alt="صورة السؤال">` : ''}${opts.map((o, j) => `<div class="option" style="cursor:default"><span>${j + 1}.</span><span>${esc(o.option_text)}</span>${manager && k?.correct_option_id && opts[j] && k.correct_option_id === opts[j].id ? '<span class="pill">الصحيحة</span>' : ''}</div>`).join('')}${manager && k?.explanation ? `<p class="small muted">الشرح: ${esc(k.explanation)}</p>` : ''}</article>`; }).join('') || empty('لا توجد أسئلة للمعاينة.')}</div>`;
        $('closeExamPreview').onclick = () => { box.innerHTML = ''; };
    }
    render();
}

async function renderAdminLeaders() {
    const host = $('adminTabBody');
    const owner = state.roles.includes('owner');
    host.innerHTML = '<div class="loading">جارٍ تحميل لوحة الصدارة…</div>';
    const requests = [
        db.from('leaderboard').select('user_id,display_name,total_points,rank_number').order('total_points', { ascending: false }).order('display_name', { ascending: true }).limit(100),
        db.from('admin_user_directory').select('*').limit(1000)
    ];
    if (owner) requests.push(db.from('leaderboard_visibility_overrides').select('user_id,is_visible').eq('is_visible', false));
    const results = await Promise.all(requests);
    const [boardResult, directoryResult, hiddenResult] = results;
    if (boardResult.error) throw boardResult.error;
    if (directoryResult.error) throw directoryResult.error;
    if (hiddenResult?.error) throw hiddenResult.error;
    const rows = boardResult.data || [];
    const directory = directoryResult.data || [];
    const details = new Map(directory.map(x => [x.user_id, x]));
    const hidden = hiddenResult?.data || [];
    const hiddenIds = new Set(hidden.map(x => x.user_id));
    const byId = new Map(directory.map(x => [x.user_id, x]));
    const hiddenRows = hidden.map(x => ({ ...x, person: byId.get(x.user_id) })).filter(x => x.person);
    host.innerHTML = `<section class="panel">
      <div class="row"><div><h3 class="panel-title">المتصدرون</h3><p class="small muted">الترتيب نفسه الظاهر في لوحة الصدارة العامة؛ لا تُحذف نتائج الاختبارات أو التحديات عند إخفاء مشارك.</p></div><span class="pill">${rows.length} ظاهرًا</span></div>
      ${owner ? `<div class="leader-admin-tools"><h4>إضافة مشارك إلى اللوحة</h4><p class="small muted">اختاري حسابًا مخفيًا لإعادته إلى لوحة الصدارة. ستعود نقاطه وإنجازاته المحسوبة تلقائيًا.</p><div class="split"><div class="field"><label for="leaderboardAddUser">الحساب</label><select id="leaderboardAddUser"><option value="">اختاري حسابًا مخفيًا</option>${hiddenRows.map(x => `<option value="${esc(x.user_id)}">${esc(x.person.display_name || 'مشارك')}</option>`).join('')}</select></div><div class="field leader-admin-action"><label>&nbsp;</label><button type="button" class="action" id="leaderboardAddButton" ${hiddenRows.length ? '' : 'disabled'}>إضافة إلى اللوحة</button></div></div><div class="notice" id="leaderboardAdminNotice"></div></div>` : ''}
      ${rows.length ? `<div class="stack">${rows.map((x, i) => { const d = details.get(x.user_id) || {}; const rank = Number(x.rank_number ?? 0); const avatar = d.avatar_path ? db.storage.from('smart-eye-avatars').getPublicUrl(d.avatar_path).data.publicUrl : ''; return `<article class="item-card"><div class="row"><div class="identity"><div class="avatar">${avatar ? `<img src="${esc(avatar)}" alt="">` : '<img src="/owl.svg" alt="" class="avatar-default">'}</div><div><strong>${esc(x.display_name || 'مشارك')}</strong><div class="small muted">${d.honorary_identity ? esc(d.honorary_identity) : 'مشارك'}${d.account_created_at ? ` · انضم ${new Date(d.account_created_at).toLocaleDateString('ar')}` : ''}</div></div></div><div class="page-tools"><span class="leader-rank ${rank > 0 && rank <= 3 ? 'top' : ''}">#${rank}</span><strong class="leader-points">${formatPoints(x.total_points)}</strong></div></div>${d.bio ? `<p class="small muted" style="margin-top:10px">${esc(d.bio)}</p>` : ''}${d.staff_roles?.length ? `<div class="small dim" style="margin-top:8px">صلاحيات الفريق: ${esc(d.staff_roles.join('، '))}</div>` : ''}${owner ? `<div class="page-tools"><button type="button" class="action danger" data-hide-leader="${esc(x.user_id)}" data-leader-name="${esc(x.display_name || 'المشارك')}">إزالة من لوحة الصدارة</button></div>` : ''}</article>`; }).join('')}</div>` : empty('لا توجد نتائج منشورة بعد.')}
      ${owner && hiddenRows.length ? `<div class="leader-hidden-list"><h4>الحسابات المخفية (${hiddenRows.length})</h4><div class="stack">${hiddenRows.map(x => `<article class="item-card row"><div><strong>${esc(x.person.display_name || 'مشارك')}</strong><div class="small muted">مخفي من اللوحة العامة</div></div><button type="button" class="action secondary" data-show-leader="${esc(x.user_id)}">إعادة الإضافة</button></article>`).join('')}</div></div>` : ''}
    </section>`;
    if (owner) {
      const setVisibility = async (userId, visible, name) => {
        const buttons = host.querySelectorAll(`[data-hide-leader="${CSS.escape(userId)}"], [data-show-leader="${CSS.escape(userId)}"]`);
        buttons.forEach(b => b.disabled = true);
        try {
          const { error } = await db.rpc('owner_set_leaderboard_visibility', { p_user_id: userId, p_visible: visible });
          if (error) throw error;
          notify(visible ? `تمت إعادة ${name || 'المشارك'} إلى لوحة الصدارة.` : `تمت إزالة ${name || 'المشارك'} من لوحة الصدارة.`, 'success');
          await renderAdminLeaders();
        } catch (err) {
          buttons.forEach(b => b.disabled = false);
          notify(err.message || 'تعذّر تحديث لوحة الصدارة.', 'error');
        }
      };
      host.querySelectorAll('[data-hide-leader]').forEach(button => button.onclick = () => {
        const name = button.dataset.leaderName || 'المشارك';
        if (confirm(`إزالة ${name} من لوحة الصدارة العامة؟ لن تُحذف نتائجه أو نقاطه أو حسابه.`)) setVisibility(button.dataset.hideLeader, false, name);
      });
      host.querySelectorAll('[data-show-leader]').forEach(button => button.onclick = () => setVisibility(button.dataset.showLeader, true, 'المشارك'));
      const addButton = $('leaderboardAddButton');
      if (addButton) addButton.onclick = () => {
        const select = $('leaderboardAddUser');
        const userId = select?.value;
        if (!userId) { notify('اختاري حسابًا أولًا.', 'error'); return; }
        const name = select.selectedOptions[0]?.textContent || 'المشارك';
        setVisibility(userId, true, name);
      };
    }
}

async function renderAdminReports() {
    // التقارير تُحسب مباشرة من الجداول التشغيلية؛ لا تعتمد على Views تحليلية
    // غير موجودة مثل admin_exam_analytics أو admin_question_analytics.
    return renderAdminStatistics(true);
}

async function renderAdminStatistics(reportMode = false) {
    const host = $('adminTabBody');
    host.innerHTML = '<div class="loading">جارٍ حساب الإحصائيات من المحاولات والإجابات الفعلية…</div>';
    const [ar, er, qr, ansr, kr, sr] = await Promise.all([
        db.from('exam_attempts').select('*').limit(20000),
        db.from('weekly_exams').select('id,title,week_number,group_key,status,published_at').limit(2000),
        db.from('exam_questions').select('id,exam_id,subject_id,question_text,points').limit(20000),
        db.from('exam_answers').select('attempt_id,question_id,selected_option_id').limit(50000),
        db.from('question_answer_keys').select('question_id,correct_option_id').limit(20000),
        db.from('subjects').select('id,name_ar')
    ]);
    for (const r of [ar,er,qr,ansr,kr,sr]) if (r.error) throw r.error;
    const attempts=ar.data||[], exams=er.data||[], questions=qr.data||[], answers=ansr.data||[], keys=kr.data||[], subjects=sr.data||[];
    const keyMap=new Map(keys.map(x=>[x.question_id,x.correct_option_id]));
    const subjectMap=new Map(subjects.map(x=>[x.id,x.name_ar]));
    const examMap=new Map(exams.map(x=>[x.id,x]));
    const questionMap=new Map(questions.map(x=>[x.id,x]));
    const attemptsByExam=new Map();
    attempts.forEach(a=>{if(!attemptsByExam.has(a.exam_id))attemptsByExam.set(a.exam_id,[]);attemptsByExam.get(a.exam_id).push(a);});
    const answersByAttempt=new Map();
    answers.forEach(a=>{if(!answersByAttempt.has(a.attempt_id))answersByAttempt.set(a.attempt_id,[]);answersByAttempt.get(a.attempt_id).push(a);});
    const n=v=>Number(v||0), fmt=v=>n(v).toLocaleString('ar',{maximumFractionDigits:2});
    const pct=v=>v==null?'—':`${fmt(v)}%`;
    const metric=(label,value)=>`<div class="stat"><b>${value}</b><span>${label}</span></div>`;
    const submitted=attempts.filter(a=>a.status==='submitted');
    const abandoned=attempts.filter(a=>a.status==='abandoned');
    const totalAttempts=attempts.length;
    const durations=submitted.map(a=>{const start=new Date(a.started_at||a.created_at).getTime(),end=new Date(a.submitted_at||a.completed_at).getTime();return Number.isFinite(start)&&Number.isFinite(end)&&end>=start?(end-start)/60000:null;}).filter(v=>v!==null);
    const averageDuration=durations.length?durations.reduce((a,b)=>a+b,0)/durations.length:null;
    const examStats=exams.map(e=>{const rows=attemptsByExam.get(e.id)||[],done=rows.filter(a=>a.status==='submitted'),cancelled=rows.filter(a=>a.status==='abandoned'),scores=done.map(a=>n(a.score));return {...e,total:rows.length,done:done.length,cancelled:cancelled.length,completion:rows.length?100*done.length/rows.length:null,average:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null,highest:scores.length?Math.max(...scores):null,lowest:scores.length?Math.min(...scores):null};});
    const questionStats=new Map(); const subjectStats=new Map();
    for(const answer of answers){const q=questionMap.get(answer.question_id);if(!q)continue;const correct=keyMap.get(q.id);if(!correct)continue;const chosen=answer.selected_option_id;const row=questionStats.get(q.id)||{question:q.question_text,subject:q.subject_id,correct:0,incorrect:0};if(chosen===correct)row.correct++;else if(chosen)row.incorrect++;questionStats.set(q.id,row);const sub=subjectStats.get(q.subject_id)||{correct:0,incorrect:0};if(chosen===correct)sub.correct++;else if(chosen)sub.incorrect++;subjectStats.set(q.subject_id,sub);}
    const hardest=[...questionStats.values()].sort((a,b)=>b.incorrect-a.incorrect).slice(0,10);
    const bestSubjects=[...subjectStats.entries()].map(([id,x])=>({name:subjectMap.get(id)||id,...x,total:x.correct+x.incorrect,rate:(x.correct+x.incorrect)?100*x.correct/(x.correct+x.incorrect):0})).sort((a,b)=>b.rate-a.rate);
    const latestThree=examStats.filter(e=>e.done).sort((a,b)=>new Date(b.published_at||0)-new Date(a.published_at||0)).slice(0,3);
    const gradeBands=[{label:'أقل من 50%',min:0,max:50,count:0},{label:'50–69%',min:50,max:70,count:0},{label:'70–89%',min:70,max:90,count:0},{label:'90–100%',min:90,max:101,count:0}];
    for(const a of submitted){const e=examMap.get(a.exam_id);const qs=questions.filter(q=>q.exam_id===a.exam_id);const max=qs.reduce((sum,q)=>sum+n(q.points),0);if(!max)continue;const ratio=100*n(a.score)/max;const band=gradeBands.find(x=>ratio>=x.min&&ratio<x.max);if(band)band.count++;}
    const gradeTotal=gradeBands.reduce((sum,x)=>sum+x.count,0);
    host.innerHTML=`<section class="panel"><h3 class="panel-title">${reportMode ? 'التقارير والتحليل' : 'المؤشرات العامة'}</h3><div class="stat-grid">${metric('نسبة إكمال الاختبارات',pct(totalAttempts?100*submitted.length/totalAttempts:null))}${metric('نسبة إلغاء المحاولات',pct(totalAttempts?100*abandoned.length/totalAttempts:null))}${metric('متوسط الوقت المستغرق',averageDuration===null?'—':`${fmt(averageDuration)} دقيقة`)}${metric('إجمالي المحاولات',fmt(totalAttempts))}${metric('المكتملة',fmt(submitted.length))}${metric('الملغاة',fmt(abandoned.length))}</div></section>
    <section class="panel"><h3 class="panel-title">نسبة إكمال كل اختبار</h3><div class="report-list">${examStats.map(e=>`<article class="report-card"><div class="row"><strong>${esc(e.title||'اختبار')}</strong><strong>${pct(e.completion)}</strong></div><div class="small muted">${weekLabel(e.week_number)} · مكتملة ${fmt(e.done)} من ${fmt(e.total)} · ملغاة ${fmt(e.cancelled)} · متوسط الدرجة ${e.average===null?'—':fmt(e.average)}</div></article>`).join('')||empty('لا توجد اختبارات بعد.')}</div></section>
    <section class="panel"><h3 class="panel-title">أكثر الأسئلة التي أخطأ فيها المشاركون</h3><div class="report-list">${hardest.map((q,i)=>`<article class="report-card"><strong>${i+1}. ${esc(q.question)}</strong><p class="small muted">${esc(subjectMap.get(q.subject)||q.subject||'')} · إجابات خاطئة ${fmt(q.incorrect)} · صحيحة ${fmt(q.correct)}</p></article>`).join('')||empty('لا توجد إجابات مصححة كافية.')}</div></section>
    <section class="panel"><h3 class="panel-title">المواد الأعلى أداءً</h3><div class="report-list">${bestSubjects.map((x,i)=>`<article class="report-card"><div class="row"><strong>${i+1}. ${esc(x.name)}</strong><strong>${pct(x.rate)}</strong></div><div class="small muted">${fmt(x.correct)} إجابة صحيحة من ${fmt(x.total)}</div></article>`).join('')||empty('لا توجد إجابات مصححة كافية.')}</div></section>
    <section class="panel"><h3 class="panel-title">مقارنة أحدث ثلاثة اختبارات</h3><div class="report-list">${latestThree.map(e=>`<article class="report-card"><strong>${esc(e.title||'اختبار')}</strong><p class="small muted">${weekLabel(e.week_number)}</p><div class="stat-grid">${metric('متوسط الدرجة',e.average===null?'—':fmt(e.average))}${metric('نسبة الإكمال',pct(e.completion))}${metric('أعلى درجة',e.highest===null?'—':fmt(e.highest))}${metric('عدد المكتمل',fmt(e.done))}</div></article>`).join('')||empty('لا تتوفر اختبارات مكتملة للمقارنة بعد.')}</div></section>
    <section class="panel"><h3 class="panel-title">توزيع الدرجات</h3><p class="small muted">توزيع المحاولات المكتملة بحسب نسبة الدرجة من مجموع درجات أسئلة الاختبار.</p><div class="report-list">${gradeTotal?gradeBands.map(x=>`<article class="report-card"><div class="row"><strong>${x.label}</strong><strong>${fmt(x.count)} (${pct(100*x.count/gradeTotal)})</strong></div><div class="progress-track"><div class="progress-fill" style="width:${100*x.count/gradeTotal}%"></div></div></article>`).join(''):empty('لا توجد درجات مكتملة كافية لحساب التوزيع.')}</div></section>`;
}

async function renderPublishingSettings() {
    const host=$('adminTabBody');
    host.innerHTML='<div class="loading">جارٍ تحميل إعدادات النشر…</div>';
    const [{data:exams,error:ee},{data:items,error:ie},{data:challenges,error:ce}]=await Promise.all([
        db.from('weekly_exams').select('id,title,week_number,group_key,status,published_at,closes_at').order('week_number',{ascending:false}),
        db.from('content_items').select('id,title,week_number,subject_id,status,published_at').order('week_number',{ascending:false}),
        db.from('challenges').select('id,title,week_number,status,published_at,closes_at').order('week_number',{ascending:false})
    ]);
    if(ee)throw ee;if(ie)throw ie;if(ce)throw ce;
    const section=(title,rows,type)=>`<section class="panel"><h3 class="panel-title">${title}</h3><div class="stack">${rows.length?rows.map(x=>`<article class="item-card"><div class="row"><div><strong>${esc(x.title||'عنصر')}</strong><p class="small muted">${weekLabel(x.week_number)} · ${esc(x.status||'—')}${x.closes_at?` · الإغلاق ${new Date(x.closes_at).toLocaleString('ar')}`:''}</p></div>${type==='exam'?`<span class="pill">${esc(x.group_key||'')}</span>`:''}</div></article>`).join(''):empty('لا توجد عناصر.')}</div></section>`;
    host.innerHTML=`<div class="panel soft"><h3 class="panel-title">إعدادات النشر والظهور الفعلي</h3><p class="small muted">هذه الصفحة تجمع حالة نشر الاختبارات والمحتويات والتحديات في مكان واحد. تحرير الأسئلة والمحتوى يبقى في أقسامه.</p></div>${section('نشر الاختبارات',exams,'exam')}${section('نشر المحتويات',items,'content')}${section('نشر التحديات',challenges,'challenge')}`;
}

async function renderAdminArchive() {
    const host = $('adminTabBody');
    host.innerHTML = `<section class="panel"><div class="eyebrow">ARCHIVE</div><h3 class="panel-title" style="margin-top:8px">إدارة الأرشيف</h3><p class="small muted">سيبدأ الأرشيف بعد الأسبوع الأول. لا توجد عناصر مضافة هنا حاليًا.</p></section>`;
}

async function renderAdminAudit() { const host = $('adminTabBody'); const { data, error } = await db.from('audit_logs').select('*').order('occurred_at', { ascending: false }).limit(100); if (error)
    throw error; host.innerHTML = panel(`<h3 class="panel-title">سجل العمليات — آخر 100 عملية</h3>${(data || []).map(x => `<div class="achievement"><div><strong>${esc(x.action)} · ${esc(x.table_name)}</strong><div class="small dim">${esc(x.record_id || '')} · ${x.actor_id === state.user.id ? 'بواسطتك' : esc(x.actor_id || 'النظام')}</div></div><span class="small dim">${new Date(x.occurred_at).toLocaleString('ar')}</span></div>`).join('') || empty('لا توجد عمليات مسجلة.')}`); }

async function renderSiteSettings() {
    const host = $('adminTabBody');
    if (!state.roles.includes('owner')) { host.innerHTML = empty('هذه الإعدادات متاحة للمالكة فقط.'); return; }
    const [{ data: cycle, error: cycleError }, { data: setting, error: se }, { data: medalRows, error: medalError }] = await Promise.all([
      db.from('site_week_cycle').select('current_week_number,prep_week_number').eq('id',1).maybeSingle(),
      db.from('site_settings').select('setting_value').eq('setting_key','points_label').maybeSingle(),
      db.from('site_settings').select('setting_key,setting_value').in('setting_key',['medal_first','medal_second','medal_third','challenge_medal'])
    ]);
    if (cycleError) throw new Error(`تعذّر تحميل دورة الأسبوع: ${cycleError.message}. نفّذي ملف الترحيل SQL المرفق.`);
    if (se) throw se;
    if (medalError) throw medalError;
    const medalMap = new Map((medalRows || []).map(x => [x.setting_key, String(x.setting_value || '')]));
    const medalOptions = [
      ['rosette','وردة محفورة'],['laurel','غصنا غار'],['diamond','ماسة خطية'],['crown','تاج رفيع'],['star','نجمة نقشية'],
      ['sun','شمس مشعّة'],['crescent','هلال مزخرف'],['compass','وردة البوصلة'],['shield','درع كلاسيكي'],['fleur','زنبقة ملكية'],
      ['knot','عقدة زخرفية'],['orbit','مدارات'],['petal','بتلات متداخلة'],['spark','وميض رباعي'],['arch','قوس أثري']
    ];
    const medalLabels = Object.fromEntries(medalOptions);
    const medalSvg = kind => { const paths={
      rosette:'<path d="M12 2.5 14.5 5l3.4-.1 1 3.2 2.8 1.9-1.3 3.1 1.3 3.1-2.8 1.9-1 3.2-3.4-.1L12 23l-2.5-2.7-3.4.1-1-3.2-2.8-1.9 1.3-3.1-1.3-3.1 2.8-1.9 1-3.2 3.4-.1Z"/><circle cx="12" cy="12" r="3.2"/>',
      laurel:'<path d="M8 21C2 15 3 7 7 3c4 4 4 9 2 13M16 21c6-6 5-14 1-18-4 4-4 9-2 13M8 21l4-5 4 5"/>',
      diamond:'<path d="m12 2 9 9-9 11-9-11 9-9Z"/><path d="M3 11h18M8 6l4 16 4-16"/>',
      crown:'<path d="m3 7 5 4 4-7 4 7 5-4-2 13H5L3 7Z"/><path d="M6 16h12"/>',
      star:'<path d="m12 2 2.8 6.2 6.7.6-5.1 4.5 1.5 6.6-5.9-3.5-5.9 3.5 1.5-6.6-5.1-4.5 6.7-.6L12 2Z"/>',
      sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1m0-14.2L17 7M7 17l-2.1 2.1"/>',
      crescent:'<path d="M18.5 3.8A9 9 0 1 0 20 18.5 8 8 0 0 1 18.5 3.8Z"/><path d="m8 8 1 .8M7 13l1 .2"/>',
      compass:'<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.5 5.1-5.1 2.5 2.5-5.1 5.1-2.5Z"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>',
      shield:'<path d="M12 2.5 20 6v5.2c0 5-3.3 8.4-8 10.3-4.7-1.9-8-5.3-8-10.3V6l8-3.5Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/>',
      fleur:'<path d="M12 21V9m0 0C5 9 5 3 9 3c2 0 3 3 3 6Zm0 0c7 0 7-6 3-6-2 0-3 3-3 6ZM12 14c-5-4-8 1-5 4 2 1 4-1 5-4Zm0 0c5-4 8 1 5 4-2 1-4-1-5-4ZM8 21h8"/>',
      knot:'<path d="M7 7c3-3 7-3 10 0s3 7 0 10-7 3-10 0-3-7 0-10Zm0 0 10 10m0-10L7 17"/>',
      orbit:'<ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(35 12 12)"/><circle cx="12" cy="12" r="1.5"/>',
      petal:'<path d="M12 12C4 9 7 3 12 3c5 0 8 6 0 9Zm0 0c3-8 9-5 9 0 0 5-6 8-9 0Zm0 0c8 3 5 9 0 9-5 0-8-6 0-9Zm0 0c-3 8-9 5-9 0 0-5 6-8 9 0Z"/><circle cx="12" cy="12" r="1.5"/>',
      spark:'<path d="M12 2.5 14.2 9.8 21.5 12l-7.3 2.2L12 21.5l-2.2-7.3L2.5 12l7.3-2.2L12 2.5Z"/>',
      arch:'<path d="M4 21V11a8 8 0 0 1 16 0v10M2 21h20M8 21v-8a4 4 0 0 1 8 0v8"/>'
    };return `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind]||paths.rosette}</svg>`; };
    const current = Number(cycle?.current_week_number || state.currentWeek || 1);
    const prep = Number(cycle?.prep_week_number || current + 1);
    const label = setting?.setting_value ? (typeof setting.setting_value === 'string' ? setting.setting_value : String(setting.setting_value).replace(/^"|"$/g,'')) : state.pointsLabel;
    host.innerHTML = `<div class="panel soft"><div class="eyebrow">الهوية العامة</div><h3 class="panel-title" style="margin-top:8px">اسم وحدة النقاط</h3><p class="small muted">اسم واحد ينعكس على أرصدة النقاط في كامل الواجهة.</p><form id="pointsLabelForm"><div class="field"><label>اسم النقطة</label><input id="pointsLabelInput" maxlength="24" required value="${esc(label)}" placeholder="مثال: إيلو"></div><div class="small dim">معاينة: 20 ${esc(label)}</div><button class="action">حفظ الاسم</button><div id="pointsLabelNotice" class="notice"></div></form></div>
    <div class="panel soft"><div class="eyebrow">الدورة الأسبوعية المستقلة</div><h3 class="panel-title" style="margin-top:8px">الأسبوعان</h3><p class="small muted">الأسبوع الحالي هو المنشور للزوار والمشاركة، وأسبوع التحضير مساحة مستقلة لإعداد المحتوى والاختبارات. تعديل أحدهما لا يغيّر الآخر.</p>
    <form id="weekCycleForm"><div class="split"><div class="field"><label>الأسبوع الحالي المنشور</label><input id="currentWeekInput" type="text" required value="${weekLabel(current)}"></div><div class="field"><label>أسبوع التحضير القادم</label><input id="prepWeekInput" type="text" required value="${weekLabel(prep)}"></div></div><div class="page-tools"><button class="action" type="submit">حفظ الأسبوعين</button><button class="action secondary" type="button" id="publishPrepWeek">اعتماد أسبوع التحضير كحالي</button></div><div class="notice" id="weekCycleNotice"></div></form>
    <div class="stat-grid" style="margin-top:16px"><div class="stat"><b>${weekLabel(current)}</b><span>الحالي — ظاهر للزوار</span></div><div class="stat"><b>${weekLabel(prep)}</b><span>التحضير — غير منشور</span></div></div></div>
    <div class="panel soft"><div class="eyebrow">علامات لوحة الصدارة</div><h3 class="panel-title" style="margin-top:8px">النقوش المصغّرة للمراكز والتحديات</h3><p class="small muted">اختاري نقشًا خطّيًا صغيرًا محفورًا بهدوء بجانب رقم المركز، بعيدًا عن الإيموجي. يمكنك تخصيص نقش مستقل لكل مركز ولإنجازات التحديات.</p><form id="medalIconsForm"><div class="split">${[['medal_first','المركز الأول','rosette'],['medal_second','المركز الثاني','diamond'],['medal_third','المركز الثالث','star'],['challenge_medal','إنجازات التحديات','laurel']].map(([key,label,def])=>{const chosen=medalMap.get(key)||def;return `<div class="field medal-choice-field"><label>${label}</label><div class="medal-choice-preview" data-medal-preview="${key}">${medalSvg(chosen)}<span>${medalLabels[chosen]||medalLabels.rosette}</span></div><select name="${key}" data-medal-select="${key}">${medalOptions.map(([v,l])=>`<option value="${v}" ${chosen===v?'selected':''}>${l}</option>`).join('')}</select></div>`;}).join('')}</div><button class="action" type="submit">حفظ النقوش</button><div id="medalIconsNotice" class="notice"></div></form></div>
    <div class="panel soft"><div class="eyebrow">إعادة تهيئة الاختبارات والتحديات</div><h3 class="panel-title" style="margin-top:8px">البدء من جديد لأسبوع محدد</h3><p class="small muted">تصفير الاختبارات يحذف اختبارات الأسبوع نفسها من النشر، مع كل أسئلتها وخياراتها وإجاباتها النموذجية ومحاولات المشاركين وإجاباتهم ودرجاتهم؛ فيعود الأسبوع كأنه لم يُنشأ فيه اختبار. لا يمس التحديات أو تعديلات الكوينز. حذف اختبار منفرد متاح من بطاقة الاختبار نفسها.</p><div class="field"><label>رقم الأسبوع</label><input id="resetExamWeek" type="number" min="1" value="${current}"></div><div class="page-tools"><button type="button" class="action danger" id="resetExamAttempts">تصفير الاختبارات</button><button type="button" class="action danger" id="resetChallengeAttempts">تصفير التحديات</button></div><div id="resetExamNotice" class="notice"></div><div id="resetChallengeNotice" class="notice"></div></div>`;
    const medalForm = $('medalIconsForm');
    medalForm?.querySelectorAll('[data-medal-select]').forEach(select=>select.addEventListener('change',()=>{const key=select.dataset.medalSelect,preview=medalForm.querySelector(`[data-medal-preview="${key}"]`),kind=select.value;if(preview)preview.innerHTML=medalSvg(kind)+`<span>${medalLabels[kind]||medalLabels.rosette}</span>`;}));
    if (medalForm) medalForm.onsubmit = async e => {
      e.preventDefault();
      const form = e.currentTarget;
      const button = form.querySelector('button[type="submit"]');
      const notice = form.querySelector('#medalIconsNotice');
      // Read every field before the first await: Event.currentTarget becomes null after dispatch.
      const values = ['medal_first','medal_second','medal_third','challenge_medal'].map(key=>[key,form.elements.namedItem(key)?.value || '']);
      if(button) button.disabled=true;
      try {
        const {error}=await db.from('site_settings').upsert(
          values.map(([setting_key,setting_value])=>({setting_key,setting_value,updated_by:state.user.id})),
          {onConflict:'setting_key'}
        );
        if(error) throw error;
        if(notice){notice.textContent='تم حفظ النقوش المصغّرة.';notice.className='notice success';}
      } catch(err) {
        if(notice){notice.textContent=err.message||'تعذّر حفظ النقوش.';notice.className='notice error';}
      } finally { if(button) button.disabled=false; }
    };
    $('resetExamAttempts').onclick=async()=>{const week=Number($('resetExamWeek').value);if(!Number.isInteger(week)||week<1){$('resetExamNotice').textContent='أدخلي رقم أسبوع صحيحًا.';return;}if(!confirm(`سيتم حذف كل اختبارات الأسبوع ${week} نفسها، مع الأسئلة والخيارات والإجابات النموذجية وكل المحاولات والإجابات والدرجات المرتبطة بها. سيعود الأسبوع كأنه لم يُنشر فيه اختبار قط. لا يمكن التراجع. هل تؤكدين؟`))return;const b=$('resetExamAttempts');b.disabled=true;try{const {data,error}=await db.rpc('owner_reset_exam_week',{p_week_number:week});if(error)throw error;$('resetExamNotice').textContent=`اكتمل التصفير. عدد الاختبارات المحذوفة: ${Number(data||0)}.`;$('resetExamNotice').className='notice success';}catch(err){$('resetExamNotice').textContent=(err.code==='PGRST202'||/schema cache|Could not find the function/i.test(err.message))?'دالة التصفير غير موجودة في قاعدة البيانات أو لم تُحدّث الذاكرة المؤقتة. نفّذي ملف SQL المرفق ثم أعيدي تحميل الصفحة.':err.message;$('resetExamNotice').className='notice error';}finally{b.disabled=false;}};
    $('resetChallengeAttempts').onclick=async()=>{const week=Number($('resetExamWeek').value);if(!Number.isInteger(week)||week<1){$('resetChallengeNotice').textContent='أدخلي رقم أسبوع صحيحًا.';return;}if(!confirm(`سيتم حذف مشاركات ونتائج وجلسات تحديات الأسبوع ${week} نهائيًا وإعادة فتح التحديات المنشورة. هل تؤكدين؟`))return;const b=$('resetChallengeAttempts');b.disabled=true;try{const {data,error}=await db.rpc('owner_reset_challenge_week',{p_week_number:week});if(error)throw error;$('resetChallengeNotice').textContent=`اكتمل التصفير. عدد المشاركات المحذوفة: ${Number(data||0)}.`;$('resetChallengeNotice').className='notice success';}catch(err){$('resetChallengeNotice').textContent=(err.code==='PGRST202'||/schema cache|Could not find the function/i.test(err.message))?'دالة التصفير غير موجودة في قاعدة البيانات أو لم تُحدّث الذاكرة المؤقتة. نفّذي ملف SQL المرفق ثم أعيدي تحميل الصفحة.':err.message;$('resetChallengeNotice').className='notice error';}finally{b.disabled=false;}};
    $('pointsLabelForm').onsubmit = async e => { e.preventDefault(); const b=e.submitter;b.disabled=true;try{const v=$('pointsLabelInput').value.trim();if(!v)throw new Error('اكتبي اسمًا صالحًا.');const {error}=await db.from('site_settings').upsert({setting_key:'points_label',setting_value:v,updated_by:state.user.id},{onConflict:'setting_key'});if(error)throw error;state.pointsLabel=v;$('pointsLabelNotice').textContent='تم حفظ الاسم.';$('pointsLabelNotice').className='notice success';}catch(err){$('pointsLabelNotice').textContent=err.message;$('pointsLabelNotice').className='notice error';}finally{b.disabled=false;}};
    $('weekCycleForm').onsubmit = async e => { e.preventDefault(); const b=e.submitter;b.disabled=true;try{const c=parseWeekNumber($('currentWeekInput').value),p=parseWeekNumber($('prepWeekInput').value);if(!Number.isInteger(c)||c<1||!Number.isInteger(p)||p<1)throw new Error('اكتبي اسمَي أسبوع صحيحين.');if(c!==current){const {data:old,error:oe}=await db.from('site_weeks').select('week_number').eq('status','current').maybeSingle();if(oe)throw oe;await switchCurrentWeek(db,{nextWeekNumber:c,currentWeek:old,userId:state.user.id});}const {error}=await db.from('site_week_cycle').upsert({id:1,current_week_number:c,prep_week_number:p,updated_by:state.user.id,updated_at:new Date().toISOString()},{onConflict:'id'});if(error)throw error;state.currentWeek=c;adminWeekCycle={current_week_number:c,prep_week_number:p};syncAdminWeekHeader();window.dispatchEvent(new CustomEvent('smart-eye-week-updated',{detail:{week_number:c}}));$('weekCycleNotice').textContent='حُفظ الأسبوع الحالي وأسبوع التحضير كلٌّ على حدة. سيظهر الأسبوع الحالي للزوار، ويبقى القادم للتحضير.';$('weekCycleNotice').className='notice success';}catch(err){$('weekCycleNotice').textContent=err.message;$('weekCycleNotice').className='notice error';}finally{b.disabled=false;}};
    $('publishPrepWeek').onclick=async()=>{if(!confirm(`اعتماد ${weekLabel(prep)} أسبوعًا حاليًا؟ سيصبح الأسبوع الحالي السابق مؤرشفًا.`))return;const b=$('publishPrepWeek');b.disabled=true;try{const {data:old,error:oe}=await db.from('site_weeks').select('week_number').eq('status','current').maybeSingle();if(oe)throw oe;if(prep!==current) await switchCurrentWeek(db,{nextWeekNumber:prep,currentWeek:old,userId:state.user.id});const nextPrep=prep+1;const {error}=await db.from('site_week_cycle').upsert({id:1,current_week_number:prep,prep_week_number:nextPrep,updated_by:state.user.id,updated_at:new Date().toISOString()},{onConflict:'id'});if(error)throw error;state.currentWeek=prep;adminWeekCycle={current_week_number:prep,prep_week_number:nextPrep};syncAdminWeekHeader();window.dispatchEvent(new CustomEvent('smart-eye-week-updated',{detail:{week_number:prep}}));await renderSiteSettings();notify('نُشر أسبوع التحضير وأُنشئ الأسبوع التالي للتحضير.','success');}catch(err){$('weekCycleNotice').textContent=err.message;$('weekCycleNotice').className='notice error';b.disabled=false;}};
}


  return { renderAdmins, adminError, runAdminTab, renderAdminDashboard, renderAdminContent, renderAdminChallenges, renderChallengeReviews, renderAdminUsers, userAdminCard, renderAdminProfileComments, renderAdminExams, renderAdminLeaders, renderAdminStatistics, renderPublishingSettings, renderAdminReports, renderAdminAudit, renderAdminArchive, renderSiteSettings };
}
