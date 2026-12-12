
// تهيئة حساب المالك الموجود مسبقًا دون إنشاء حساب جديد أو تعديل الصلاحيات.
export function createSetupModule(ctx) {
  const { $, state, loginAdmin } = ctx;
  const OWNER_USER_ID = '6e0d7f31-dbcf-4e8c-ae19-0f2762f8da11';

  async function renderSetup() {
    const body = $('pageBody');
    const isOwner = state.user?.id === OWNER_USER_ID && state.roles.includes('owner');

    if (isOwner) {
      body.innerHTML = `
        <section class="panel admin-login-panel">
          <div class="eyebrow">SMART EYE / SETUP</div>
          <h3 class="panel-title">اكتملت تهيئة المالك</h3>
          <p class="small muted">الحساب الحالي هو حساب المالك المعتمد، وصلاحية owner مرتبطة به بالفعل.</p>
          <div class="notice">تم التحقق بنجاح. لا حاجة لإنشاء حساب آخر أو إعادة إضافة الصلاحية.</div>
          <a class="action" href="#admins">الانتقال إلى لوحة الإدارة</a>
        </section>`;
      return;
    }

    body.innerHTML = `
      <section class="panel admin-login-panel">
        <div class="eyebrow">SMART EYE / ONE-TIME SETUP</div>
        <h3 class="panel-title">تهيئة حساب المالك</h3>
        <p class="small muted">استخدم بيانات الدخول للحساب الموجود في Supabase. ستتحقق الصفحة من هويته وصلاحية المالك دون إنشاء حساب جديد.</p>
        <form id="ownerSetupForm" class="admin-login-form">
          <div class="field">
            <label for="ownerSetupEmail">البريد الإلكتروني للحساب الحالي</label>
            <input id="ownerSetupEmail" name="email" type="email" autocomplete="username" required>
          </div>
          <div class="field">
            <label for="ownerSetupPassword">كلمة المرور</label>
            <input id="ownerSetupPassword" name="password" type="password" autocomplete="current-password" required>
          </div>
          <button class="action" type="submit">التحقق وتهيئة الحساب</button>
          <div id="ownerSetupNotice" class="notice" aria-live="polite"></div>
        </form>
      </section>`;

    const form = $('ownerSetupForm');

    form.onsubmit = async (event) => {
      event.preventDefault();

      const button = form.querySelector('button[type="submit"]');
      const notice = $('ownerSetupNotice');

      button.disabled = true;
      notice.className = 'notice';
      notice.textContent = 'جارٍ التحقق من الحساب…';

      try {
        await loginAdmin(
          form.elements.email.value.trim(),
          form.elements.password.value
        );

        if (state.user?.id !== OWNER_USER_ID) {
          notice.className = 'notice error';
          notice.textContent = 'هذا ليس حساب المالك المعتمد. لم تُجرَ أي تغييرات.';
          button.disabled = false;
          return;
        }

        if (!state.roles.includes('owner')) {
          notice.className = 'notice error';
          notice.textContent = 'تم التعرف على الحساب، لكن صلاحية owner غير ظاهرة في staff_roles. لم تُجرَ أي تغييرات.';
          button.disabled = false;
          return;
        }

        renderSetup();
      } catch (error) {
        notice.className = 'notice error';
        notice.textContent = error.message || 'تعذّر التحقق من الحساب.';
        button.disabled = false;
      }
    };
  }

  return { renderSetup };
}
