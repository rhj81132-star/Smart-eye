import { db } from './supabase.js';
import { groups, groupNames, pages } from './data.js';
import { $, esc, panel, empty } from './ui.js';
import { switchCurrentWeek } from './services/week-cycle.js';
import { owlIcon } from './owl-icon.js';
import { createProfileModule } from './modules/profile.js';
import { createLearningModule } from './modules/learning.js';
import { createAboutModule } from './modules/about.js';
import { createAdminModule } from './modules/admin.js';


const state = { user:null, profile:null, roles:[], currentWeek:null, activeExam:null, activeAttempt:null, activeChallenge:null, pointsLabel:'نقطة' };
$('owlMark').innerHTML=owlIcon;

const notify = (msg, type = '') => { const n = $('globalNotice'); n.className = 'wrap notice ' + type; n.textContent = msg || ''; };

async function boot() { try {
    let { data: { session }, error } = await db.auth.getSession();
    if (error)
        throw error;
    if (!session) {
        const { data, error: e } = await db.auth.signInAnonymously();
        if (e)
            throw e;
        session = data.session;
    }
    state.user = session.user;
    await loadOwnProfile();
    await loadStaff();
    await loadCurrentWeek();
    await loadSiteSettings();
}
catch (e) {
    console.error(e);
    notify('تعذّر الاتصال بالخدمة. تأكد من تفعيل Anonymous Sign-ins في إعدادات Supabase.', 'error');
} render(); }

async function loadOwnProfile() { if (!state.user)
    return; const { data, error } = await db.from('profiles').select('*').eq('id', state.user.id).maybeSingle(); if (error)
    throw error; state.profile = data; updateHomeProfile(); }

async function loadStaff() { if (!state.user)
    return; const { data, error } = await db.from('staff_roles').select('role_key').eq('user_id', state.user.id); if (error) {
    console.warn('Staff role lookup', error);
    state.roles = [];
}
else
    state.roles = (data || []).map(x => x.role_key); }

async function loadCurrentWeek() { let current = null; const publicWeek = await db.from('site_public_week').select('week_number').maybeSingle(); if (!publicWeek.error)
    current = publicWeek.data?.week_number || null; if (!current) {
    const { data, error } = await db.from('weekly_exams').select('week_number').in('status', ['published', 'closed']).order('week_number', { ascending: false }).limit(1);
    if (error)
        throw error;
    current = data?.[0]?.week_number || null;
} state.currentWeek = current; $('weekLabel').textContent = state.currentWeek ? `الأسبوع ${state.currentWeek}` : 'الساحة المعرفية'; }

async function loadSiteSettings() { const { data, error } = await db.from('site_public_settings').select('setting_key,setting_value'); if (error)
    throw error; const row = (data || []).find(x => x.setting_key === 'points_label'); if (row) {
    const value = typeof row.setting_value === 'string' ? row.setting_value : String(row.setting_value ?? '').replace(/^"|"$/g, '');
    if (value.trim())
        state.pointsLabel = value.trim();
} }

const formatPoints = value => `${Number(value || 0).toLocaleString('en-US')} ${esc(state.pointsLabel)}`;

function updateHomeProfile() { if (state.profile) {
    $('profileGateTitle').textContent = state.profile.display_name;
    $('profileGateDesc').textContent = 'ملفك الشخصي وسجلّ إنجازاتك في الساحة.';
}
else {
    $('profileGateTitle').textContent = 'أنشئ حسابك الشخصي';
    $('profileGateDesc').textContent = 'مساحتك الخاصة في الساحة؛ ملفّك وهويتك وسجلّ إنجازاتك.';
} }

function setPage(key, titleOverride) { $('home').style.display = 'none'; $('page').classList.add('active'); $('crumbName').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE'; $('pageTitle').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE'; $('pageLead').textContent = pages[key]?.[1] || ''; }

function goHome() { location.hash = ''; }

$('backHome').addEventListener('click', goHome);

$('crumbHome').addEventListener('click', e => { e.preventDefault(); goHome(); });

function render() { const raw = decodeURIComponent(location.hash.slice(1)); if (!raw) {
    $('home').style.display = '';
    $('page').classList.remove('active');
    notify('');
    return;
} const [key, param] = raw.split('/'); if (!pages[key]) {
    goHome();
    return;
} setPage(key); const body = $('pageBody'); body.innerHTML = '<div class="loading">جارٍ تحميل المحتوى…</div>'; notify(''); ({ profile: profileModule.renderProfile, questions: learningModule.renderQuestions, challenges: learningModule.renderChallenges, content: learningModule.renderContent, leaders: profileModule.renderLeaders, about: aboutModule.renderAbout, admins: adminModule.renderAdmins }[key] || (() => { }))(param).catch(e => { console.error(e); body.innerHTML = empty('تعذّر تحميل البيانات. حاول تحديث الصفحة.'); notify(e.message || 'حدث خطأ غير متوقع.', 'error'); }); }

window.addEventListener('hashchange', render);

const moduleContext = { db, $, esc, panel, empty, groups, groupNames, state, notify, formatPoints, updateHomeProfile, switchCurrentWeek };
const profileModule = createProfileModule(moduleContext);
const learningModule = createLearningModule(moduleContext);
const aboutModule = createAboutModule(moduleContext);
const adminModule = createAdminModule(moduleContext);

boot();
