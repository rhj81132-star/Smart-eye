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
const ADMIN_ROLES = new Set(['owner', 'supervisor', 'question_setter']);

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
    if (!n) return;
    n.className = 'wrap notice ' + type;
    n.textContent = msg || '';
};

function hasAdminAccess() {
    return state.roles.some(role => ADMIN_ROLES.has(role));
}

function updateHomeAdminGate() {
    const footer = $('home')?.querySelector('.footer');
    const menu = $('homeMenu');
    if (!footer || !menu) return;

    let footerLink = $('adminHomeGate');
    let menuLink = $('adminMenuGate');
    const allowed = hasAdminAccess();

    if (!footerLink) {
        footerLink = document.createElement('a');
        footerLink.id = 'adminHomeGate';
        footerLink.className = 'action secondary compact admin-home-gate';
        footerLink.href = '#admins';
        footerLink.textContent = 'الذهاب إلى لوحة الإدارة ↗';
        footer.append(footerLink);
    }
    footerLink.hidden = !allowed;
    footerLink.setAttribute('aria-hidden', String(!allowed));

    if (!menuLink) {
        menuLink = document.createElement('a');
        menuLink.id = 'adminMenuGate';
        menuLink.href = '#admins';
        menuLink.textContent = 'لوحة الإدارة';
        menu.append(menuLink);
    }
    menuLink.hidden = !allowed;
    menuLink.setAttribute('aria-hidden', String(!allowed));
}

function ensurePageNavigation() {
    const page = $('page');
    if (!page || $('pageNavigation')) return;
    const nav = document.createElement('div');
    nav.id = 'pageNavigation';
    nav.className = 'page-navigation';
    nav.innerHTML = `
        <button type="button" class="action secondary compact" id="pageMenuToggle" aria-expanded="false">القائمة ☰</button>
        <nav class="home-menu" id="pageMenu" aria-label="التنقل بين الصفحات" hidden>
            <a href="#">الواجهة الرئيسية</a>
            <a href="#profile">الملف الشخصي</a>
            <a href="#content">المحتويات</a>
            <a href="#questions">الاختبارات</a>
            <a href="#challenges">التحديات</a>
            <a href="#leaders">المتصدّرون</a>
            <a href="#admins" id="pageAdminGate" hidden>لوحة الإدارة</a>
        </nav>`;
    const back = $('backHome');
    back?.insertAdjacentElement('afterend', nav);
    $('pageMenuToggle')?.addEventListener('click', () => {
        const menu = $('pageMenu');
        if (!menu) return;
        menu.hidden = !menu.hidden;
        $('pageMenuToggle')?.setAttribute('aria-expanded', String(!menu.hidden));
    });
}

function syncPageNavigation() {
    const link = $('pageAdminGate');
    if (link) {
        link.hidden = !hasAdminAccess();
        link.setAttribute('aria-hidden', String(!hasAdminAccess()));
    }
}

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
    button.addEventListener('click', () => location.reload());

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
        if (latest.version && latest.version !== APP_BUILD_ID) {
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
            const { data, error: signInError } = await db.auth.signInAnonymously();
            if (signInError) throw signInError;
            session = data.session;
        }

        if (!session?.user) {
            throw new Error('لم يتم إنشاء جلسة مستخدم.');
        }

        state.user = session.user;

        // تحميل الملف الشخصي والصلاحيات والأسبوع المنشور قبل إظهار الواجهة؛
        // حتى لا يظهر رابط إدارة خاطئ أو رقم أسبوع قديم عند الفتح.
        await Promise.allSettled([loadOwnProfile(), loadStaff(), loadCurrentWeek()]);
        render();

        // إعدادات الهوية لا ينبغي أن تؤخر ظهور الصفحة.
        await Promise.allSettled([loadSiteSettings()]);
    } catch (error) {
        console.error('SMART EYE boot error:', error);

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
    updateHomeAdminGate();
}

function showProfileLoadError() {
    const entry = $('profileEntry');
    if (entry) {
        entry.classList.remove('profile-loading');
        entry.setAttribute('aria-busy', 'false');
    }

    const title = $('profileGateTitle');
    const description = $('profileGateDesc');
    if (title) title.textContent = 'تعذّر تحميل الملف الشخصي';
    if (description) description.textContent = 'تحقق من الاتصال ثم أعد تحميل الصفحة.';
}

async function loadStaff({ strict = false } = {}) {
    if (!state.user) return;

    const { data, error } = await db.from('staff_roles')
        .select('role_key')
        .eq('user_id', state.user.id);

    if (error) {
        console.warn('Staff role lookup', error);
        state.roles = [];
        updateHomeAdminGate();
        syncPageNavigation();
        if (strict) {
            throw new Error(
                `تم تسجيل الدخول، لكن تعذّر التحقق من صلاحيات الحساب (staff_roles): ${error.message || 'خطأ في قاعدة البيانات'}`
            );
        }
    } else {
        state.roles = (data || []).map(row => row.role_key);
    }
    updateHomeAdminGate();
    syncPageNavigation();
}

async function loadCurrentWeek() {
    // لا ننتظر مهام الإغلاق المجدولة قبل قراءة الأسبوع المنشور؛
    // هذه المهام لا ينبغي أن تؤخر ظهور بيانات الصفحة الرئيسية.
    Promise.all([
        db.rpc('smart_eye_close_expired_exams'),
        db.rpc('smart_eye_close_expired_challenge_sessions')
    ]).catch(error => console.warn('Expire scheduled work', error));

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

    const weekLabel = $('weekLabel');
    if (weekLabel) weekLabel.textContent = weekText;

    for (const id of [
        'contentGateTitle',
        'questionsGateTitle',
        'challengesGateTitle'
    ]) {
        const element = $(id);
        if (!element) continue;

        const sectionName = id === 'contentGateTitle'
            ? 'محتويات'
            : id === 'questionsGateTitle'
                ? 'أسئلة'
                : 'تحديات';

        element.textContent = `${sectionName} ${weekText}`;
    }
}

async function loadSiteSettings() {
    const { data, error } = await db.from('site_public_settings')
        .select('setting_key,setting_value');

    if (error) throw error;

    const row = (data || []).find(item => item.setting_key === 'points_label');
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

    const title = $('profileGateTitle');
    const description = $('profileGateDesc');

    if (state.profile) {
        if (title) title.textContent = state.profile.display_name || 'ملفك الشخصي';
        if (description) {
            description.textContent = 'ملفك الشخصي وسجلّ إنجازاتك في الساحة.';
        }
    } else {
        if (title) title.textContent = 'أنشئ حسابك الشخصي';
        if (description) {
            description.textContent = 'مساحتك الخاصة في الساحة؛ ملفّك وهويتك وسجلّ إنجازاتك.';
        }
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
            throw new Error(
                'تعذّر الوصول إلى خدمة تسجيل الدخول في Supabase. لم يصل طلب التحقق إلى الخادم؛ تحقّق من اتصال الشبكة وإمكانية فتح نطاق مشروع Supabase، ثم أعد المحاولة.'
            );
        }

        throw new Error(message || 'رفضت خدمة Supabase بيانات الدخول.');
    }

    state.user = data.user;
    state.profileLoaded = false;

    try {
        await loadOwnProfile();
    } catch (error) {
        console.error('SMART EYE profile lookup after sign-in failed:', error);
        throw new Error(
            `تم تسجيل الدخول بنجاح، لكن تعذّر تحميل الملف الشخصي: ${error.message || 'خطأ غير معروف'}`
        );
    }

    await loadStaff({ strict: true });
    updateHomeAdminGate();
    syncPageNavigation();
    return hasAdminAccess();
}

async function logoutAdmin() {
    const { error } = await db.auth.signOut();
    if (error) throw error;

    state.user = null;
    state.profile = null;
    state.profileLoaded = false;
    state.roles = [];
    updateHomeAdminGate();
    syncPageNavigation();

    const { data, error: anonymousError } = await db.auth.signInAnonymously();
    if (anonymousError) throw anonymousError;

    state.user = data.user;
    await Promise.allSettled([loadOwnProfile(), loadStaff()]);
    updateHomeAdminGate();
    syncPageNavigation();
    render();
}

function setPage(key, titleOverride) {
    state.activeSection = key;
    $('home').style.display = 'none';
    $('page').classList.add('active');
    ensurePageNavigation();
    syncPageNavigation();
    $('crumbHome').href = `#${key}`;
    $('crumbName').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE';
    $('pageTitle').textContent = titleOverride || pages[key]?.[0] || 'SMART EYE';
    $('pageLead').textContent = pages[key]?.[1] || '';
}

function goHome() {
    location.hash = '';
}

$('backHome')?.addEventListener('click', goHome);

const menuToggle = $('menuToggle');
const homeMenu = $('homeMenu');

menuToggle?.addEventListener('click', () => {
    if (!homeMenu) return;
    const open = homeMenu.hidden;
    homeMenu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
});

homeMenu?.querySelectorAll('a').forEach(anchor =>
    anchor.addEventListener('click', () => {
        homeMenu.hidden = true;
        menuToggle?.setAttribute('aria-expanded', 'false');
    })
);

$('crumbHome')?.addEventListener('click', event => {
    event.preventDefault();
    if (state.activeSection) {
        location.hash = `#${state.activeSection}`;
    } else {
        goHome();
    }
});

function render() {
    const raw = decodeURIComponent(location.hash.slice(1));

    if (!raw) {
        const home = $('home');
        const page = $('page');
        if (home) home.style.display = '';
        page?.classList.remove('active');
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
    if (body) body.innerHTML = '<div class="loading">جارٍ تحميل المحتوى…</div>';
    notify('');

    const renderers = {
        profile: profileModule.renderProfile,
        questions: learningModule.renderQuestions,
        challenges: learningModule.renderChallenges,
        content: learningModule.renderContent,
        leaders: profileModule.renderLeaders,
        about: aboutModule.renderAbout,
        admins: adminModule.renderAdmins,
        setup: setupModule.renderSetup,
        archive: learningModule.renderArchive
    };

    const renderer = renderers[key];
    if (typeof renderer !== 'function') {
        if (body) body.innerHTML = empty('هذه الصفحة غير متاحة حاليًا.');
        return;
    }

    Promise.resolve()
        .then(() => renderer(param))
        .catch(error => {
            console.error(`SMART EYE render error (${key}):`, error);
            if (body) body.innerHTML = empty('تعذّر تحميل البيانات. حاول تحديث الصفحة.');
            notify(error?.message || 'حدث خطأ غير متوقع.', 'error');
        });
}

window.addEventListener('hashchange', render);

const moduleContext = {
    db,
    $, esc, panel, empty,
    groups, groupNames, subjectMark, subjectLabel,
    state, notify, formatPoints, updateHomeProfile,
    hasAdminAccess, updateHomeAdminGate,
    switchCurrentWeek, loginAdmin, logoutAdmin, render
};

const profileModule = createProfileModule(moduleContext);
const learningModule = createLearningModule(moduleContext);
const aboutModule = createAboutModule(moduleContext);
const adminModule = createAdminModule(moduleContext);
const setupModule = createSetupModule(moduleContext);

startSiteUpdateChecker();
boot();
 
