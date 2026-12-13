
import { db } from './supabase.js';
import { groups, groupNames, pages, subjectMark, subjectLabel } from './data.js';
import { $, esc, panel, empty } from './ui.js';
import { switchCurrentWeek } from './services/week-cycle.js';
import { createProfileModule } from './modules/profile.js';
import { createLearningModule } from './modules/learning.js';
import { createAboutModule } from './modules/about.js';
import { createAdminModule } from './modules/admin.js';
import { createSetupModule } from './modules/setup.js';

const APP_BUILD_ID = __SMART_EYE_BUILD_ID__;

const state = {
    user: null,
    profile: null,
    profileLoaded: false,
    roles: [],
    currentWeek: null,
    activeSection: null,
    activeExam: null,
    activeAttempt: null,
    activeChallenge: null,
    pointsLabel: 'نقطة'
};

let updateCheckInProgress = false;
let updateAvailable = false;

const notify = (msg, type = '') => {
    const n = $('globalNotice');
    n.className = 'wrap notice ' + type;
    n.textContent = msg || '';
};

function hasActiveWork() {
    return Boolean(
        state.activeExam ||
        state.activeAttempt ||
        state.activeChallenge
    );
}

function showSiteUpdateNotice() {
    if (!updateAvailable || hasActiveWork()) return;

    const notice = $('globalNotice');
    if (!notice) return;

    notice.replaceChildren();
    notice.className = 'wrap notice';

    const message = document.createElement('span');
    message.textContent =
        'توجد نسخة جديدة من SMART EYE. يمكنك تحديث الموقع الآن.';

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'تحديث الموقع';

    button.addEventListener('click', () => {
        location.reload();
    });

    notice.append(message, button);
}

async function checkForSiteUpdate() {
    if (updateCheckInProgress) return;

    updateCheckInProgress = true;

    try {
        const response = await fetch(
            `/build-version.json?check=${Date.now()}`,
            { cache: 'no-store' }
        );

        if (!response.ok) return;

        const latest = await response.json();

        if (
            latest.version &&
            latest.version !== APP_BUILD_ID
        ) {
            updateAvailable = true;
            showSiteUpdateNotice();
        }
    } catch (error) {
        console.warn('Site update check failed:', error);
    } finally {
        updateCheckInProgress = false;
    }
}

function startSiteUpdateChecker() {
    setTimeout(checkForSiteUpdate, 15000);

    setInterval(checkForSiteUpdate, 60000);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            checkForSiteUpdate();
        }
    });
}

async function boot() {
    try {
        let { data: { session }, error } = await db.auth.getSession();
        if (error) throw error;

        if (!session) {
            const { data, error: e } = await db.auth.signInAnonymously();
            if (e) throw e;
            session = data.session;
        }

        if (!session?.user) {
            throw new Error('لم يتم إنشاء جلسة مستخدم.');
        }

        state.user = session.user;

        // تحميل الملف الشخصي أولًا.
        await loadOwnProfile();

        // إظهار الملف فور اكتمال تحميل بياناته.
        render();

        // تحميل بقية بيانات الموقع دون تعطيل الملف الشخصي.
        await Promise.allSettled([
            loadStaff(),
            loadCurrentWeek(),
            loadSiteSettings()
        ]);

    } catch (e) {
        console.error('SMART EYE boot error:', e);

        if (!state.user) {
            showProfileLoadError();
        } else {
            notify(
                'تم تسجيل الدخول، لكن تعذّر تحميل بعض بيانات الموقع. يمكنك المحاولة مجددًا.',
                'error'
            );
        }
    }

    render();
}

async function loadOwnProfile() {
    if (!state.user) return;

    state.profileLoaded = false;

    const { data, error } = await db.from('profiles')
        .select('*')
        .eq('id', state.user.id)
        .maybeSingle();

    if (error) throw error;

    state.profile = data;
    state.profileLoaded = true;
    updateHomeProfile();
}

function showProfileLoadError() {
    const entry = $('profileEntry');

    if (entry) {
        entry.classList.remove('profile-loading');
        entry.setAttribute('aria-busy', 'false');
    }

    $('profileGateTitle').textContent = 'تعذّر تحميل الملف الشخصي';
    $('profileGateDesc').textContent = 'تحقق من الاتصال ثم أعد تحميل الصفحة.';
}

async function loadStaff({ strict = false } = {}) {
    if (!state.user) return;

    const { data, error } = await db.from('staff_roles')
        .select('role_key')
        .eq('user_id', state.user.id);

    if (error) {
        console.warn('Staff role lookup', error);
        state.roles = [];

        if (strict) {
            throw new Error(`تم تسجيل الدخول، لكن تعذّر التحقق من صلاحيات الحساب (staff_roles): ${error.message || 'خطأ في قاعدة البيانات'}`);
        }
    } else {
        state.roles = (data || []).map(x => x.role_key);
    }
}

async function loadCurrentWeek() {
    try {
        await Promise.all([
            db.rpc('smart_eye_close_expired_exams'),
            db.rpc('smart_eye_close_expired_challenge_sessions')
        ]);
    } catch (e) {
        console.warn('Expire scheduled work', e);
    }

    let current = null;

    const publicWeek = await db.from('site_public_week')
        .select('week_number')
        .maybeSingle();

    if (!publicWeek.error) {
        current = publicWeek.data?.week_number || null;
    }

    if (!current) {
        const { data, error } = await db.from('weekly_exams')
            .select('week_number')
            .in('status', ['published', 'closed'])
            .order('week_number', { ascending: false })
            .limit(1);

        if (error) throw error;

        current = data?.[0]?.week_number || null;
    }

    if (!current) {
        const archive = await db.from('site_public_weeks')
            .select('week_number')
            .order('week_number', { ascending: false })
            .limit(1);

        if (archive.error) throw archive.error;

        current = archive.data?.[0]?.week_number || null;
    }

    state.currentWeek = current;

    const weekText = state.currentWeek
        ? `الأسبوع ${state.currentWeek}`
        : 'الأسبوع الأول';

    $('weekLabel').textContent = weekText;

    for (const id of [
        'contentGateTitle',
        'questionsGateTitle',
        'challengesGateTitle'
    ]) {
        const el = $(id);

        if (el) {
            el.textContent = `${id === 'contentGateTitle' ? 'محتويات' : id === 'questionsGateTitle' ? 'أسئلة' : 'تحديات'} ${weekText}`;
        }
    }
}

async function loadSiteSettings() {
    const { data, error } = await db.from('site_public_settings')
        .select('setting_key,setting_value');

    if (error) throw error;

    const row = (data || []).find(
        x => x.setting_key === 'points_label'
    );

    if (row) {
        const value = typeof row.setting_value === 'string'
            ? row.setting_value
            : String(row.setting_value ?? '').replace(/^"|"$/g, '');

        if (value.trim()) state.pointsLabel = value.trim();
    }
}

const formatPoints = value =>
    `${Number(value || 0).toLocaleString('en-US')} ${esc(state.pointsLabel)}`;

function updateHomeProfile() {
    const entry = $('profileEntry');

    if (entry) {
        entry.classList.remove('profile-loading');
        entry.setAttribute('aria-busy', 'false');
    }

    if (state.profile) {
        $('profileGateTitle').textContent = state.profile.display_name;
        $('profileGateDesc').textContent = 'ملفك الشخصي وسجلّ إنجازاتك في الساحة.';
    } else {
        $('profileGateTitle').textContent = 'أنشئ حسابك الشخصي';
        $('profileGateDesc').textContent = 'مساحتك الخاصة في الساحة؛ ملفّك وهويتك وسجلّ إنجازاتك.';
    }
}

async function loginAdmin(email, password) {
    let data;

    try {
        const result = await db.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        data = result.data;
    } catch (error) {
        console.error('SMART EYE password sign-in failed:', error);

        const message = error?.message || '';

        if (error instanceof TypeError || /failed to fetch|network|fetch/i.test(message)) {
            throw new Error('تعذّر الوصول إلى خدمة تسجيل الدخول في Supabase. لم يصل طلب التحقق إلى الخادم؛ تحقّق من اتصال الشبكة وإمكانية فتح نطاق مشروع Supabase، ثم أعد المحاولة.');
        }

        throw new Error(message || 'رفضت خدمة Supabase بيانات الدخول.');
    }

    state.user = data.user;
    state.profileLoaded = false;

    try {
        await loadOwnProfile();
    } catch (error) {
        console.error('SMART EYE profile lookup after sign-in failed:', error);
        throw new Error(`تم تسجيل الدخول بنجاح، لكن تعذّر تحميل الملف الشخصي: ${error.message || 'خطأ غير معروف'}`);
    }

    await loadStaff({ strict: true });

    return state.roles.some(
        r => ['owner', 'supervisor', 'question_setter'].includes(r)
    );
}

async function logoutAdmin() {
    const { error } = await db.auth.signOut();
    if (error) throw error;

    state.user = null;
    state.profile = null;
    state.profileLoaded = false;
    state.roles = [];

    const { data, error: anonError } = await db.auth.signInAnonymously();
    if (anonError) throw anonError;

    state.user = data.user;

    await loadOwnProfile();
    await loadStaff();
}

function setPage(key, titleOverride) {
    state.activeSection = key;
    $('home').style.display = 'none';
    $('page').classList.add('active');
    $('crumbHome').href = `#${key}`;
    $('crumbName').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE';
    $('pageTitle').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE';
    $('pageLead').textContent = pages[key]?.[1] || '';
}

function goHome() {
    location.hash = '';
}

$('backHome').addEventListener('click', goHome);

const menuToggle = $('menuToggle'), homeMenu = $('homeMenu');

menuToggle?.addEventListener('click', () => {
    const open = homeMenu.hidden;
    homeMenu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
});

homeMenu?.querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => {
        homeMenu.hidden = true;
        menuToggle?.setAttribute('aria-expanded', 'false');
    })
);

$('crumbHome').addEventListener('click', e => {
    e.preventDefault();

    if (state.activeSection) {
        location.hash = `#${state.activeSection}`;
    } else {
        goHome();
    }
});

function render() {
    const raw = decodeURIComponent(location.hash.slice(1));

    if (!raw) {
        $('home').style.display = '';
        $('page').classList.remove('active');
        notify('');
        showSiteUpdateNotice();
        return;
    }

    const [key, param] = raw.split('/');

    if (!pages[key]) {
        goHome();
        return;
    }

    setPage(key);

    const body = $('pageBody');
    body.innerHTML = '<div class="loading">جارٍ تحميل المحتوى…</div>';
    notify('');

    ({
        profile: profileModule.renderProfile,
        questions: learningModule.renderQuestions,
        challenges: learningModule.renderChallenges,
        content: learningModule.renderContent,
        leaders: profileModule.renderLeaders,
        about: aboutModule.renderAbout,
        admins: adminModule.renderAdmins,
        setup: setupModule.renderSetup,
        archive: learningModule.renderArchive
    }[key] || (() => { }))(param).catch(e => {
        console.error(e);
        body.innerHTML = empty('تعذّر تحميل البيانات. حاول تحديث الصفحة.');
        notify(e.message || 'حدث خطأ غير متوقع.', 'error');
    });
}

window.addEventListener('hashchange', render);

const moduleContext = {
    db, $, esc, panel, empty,
    groups, groupNames, subjectMark, subjectLabel,
    state, notify, formatPoints, updateHomeProfile,
    switchCurrentWeek, loginAdmin, logoutAdmin, render
};

const profileModule = createProfileModule(moduleContext);
const learningModule = createLearningModule(moduleContext);
const aboutModule = createAboutModule(moduleContext);
const adminModule = createAdminModule(moduleContext);
const setupModule = createSetupModule(moduleContext);

startSiteUpdateChecker();
boot();
 
