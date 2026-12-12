import { db } from '../supabase.js';
import { owlIcon } from '../owl-icon.js';

export function createProfileModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, updateHomeProfile, subjectMark } = ctx;
  const { state } = ctx;

  async function renderProfile(profileId) {
    const own = !profileId || profileId === state.user?.id;
    const id = own ? state.user?.id : profileId;
    const body = $('pageBody');

    if (!id) {
      body.innerHTML = empty('أنشئ حسابك لعرض ملفك الشخصي.');
      return;
    }

    let p = own
      ? state.profile
      : (await db.from('profiles')
          .select('id,display_name,bio,avatar_path,created_at')
          .eq('id', id)
          .maybeSingle()).data;

    if (!p) {
      if (own) {
        body.innerHTML = panel(`
          <div class="eyebrow">YOUR IDENTITY</div>
          <h3 class="panel-title">أنشئ حسابك الشخصي</h3>

          <form id="createProfileForm">
            <div class="field">
              <label>الاسم</label>
              <input id="createProfileName" maxlength="70" required placeholder="الاسم الذي سيظهر للمشاركين">
            </div>

            <div class="avatar-picker-row" style="display:flex;align-items:center;gap:12px;margin:12px 0 20px">
              <button type="button" id="createAvatarTrigger" aria-label="إضافة صورة شخصية" style="width:54px;height:54px;border-radius:50%;border:1px solid var(--line);background:var(--surface-2);padding:0;overflow:hidden;display:grid;place-items:center;cursor:pointer">
                <span id="createAvatarPreview" class="profile-owl-mark">${owlIcon}</span>
              </button>

              <button type="button" class="action secondary" id="createAvatarButton">إضافة صورة</button>

              <input id="createProfileAvatar" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            </div>

            <div class="field">
              <label>نبذة</label>
              <textarea id="createProfileBio" maxlength="500"></textarea>
            </div>

            <button class="action">إنشاء الحساب</button>
            <div class="notice" id="createProfileNotice"></div>
          </form>
        `);

        const createAvatarInput = $('createProfileAvatar');
        const createAvatarPreview = $('createAvatarPreview');

        const openCreateAvatarPicker = () => createAvatarInput.click();

        $('createAvatarTrigger').onclick = openCreateAvatarPicker;
        $('createAvatarButton').onclick = openCreateAvatarPicker;

        let createAvatarPreviewUrl = null;

        createAvatarInput.onchange = () => {
          const file = createAvatarInput.files?.[0];

          if (createAvatarPreviewUrl) {
            URL.revokeObjectURL(createAvatarPreviewUrl);
          }

          createAvatarPreviewUrl = null;

          if (!file) {
            createAvatarPreview.innerHTML = owlIcon;
            return;
          }

          if (
            file.size > 3 * 1024 * 1024 ||
            !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
          ) {
            createAvatarInput.value = '';
            createAvatarPreview.innerHTML = owlIcon;
            notify('الصورة يجب أن تكون PNG أو JPG أو WebP وألا يتجاوز حجمها 3MB.', 'error');
            return;
          }

          createAvatarPreviewUrl = URL.createObjectURL(file);

          createAvatarPreview.innerHTML = `
            <img
              src="${createAvatarPreviewUrl}"
              alt="معاينة الصورة الشخصية"
              style="width:100%;height:100%;object-fit:cover"
            >
          `;
        };

        $('createProfileForm').onsubmit = async (e) => {
          e.preventDefault();

          const b = e.submitter;
          b.disabled = true;

          let uploadedAvatarPath = null;

          try {
            const displayName = $('createProfileName').value.trim();

            if (!displayName) {
              throw new Error('اكتب الاسم الذي سيظهر للمشاركين.');
            }

            const file = createAvatarInput.files?.[0];
            let avatar_path = null;

            if (file) {
              if (file.size > 3 * 1024 * 1024) {
                throw new Error('حجم الصورة يتجاوز 3MB.');
              }

              if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                throw new Error('صيغة الصورة غير مدعومة.');
              }

              const ext = file.type === 'image/png'
                ? 'png'
                : file.type === 'image/webp'
                  ? 'webp'
                  : 'jpg';

              uploadedAvatarPath = `${state.user.id}/avatar-${Date.now()}.${ext}`;

              const up = await db.storage
                .from('smart-eye-avatars')
                .upload(uploadedAvatarPath, file, {
                  upsert: false,
                  contentType: file.type
                });

              if (up.error) throw up.error;

              avatar_path = uploadedAvatarPath;
            }

            const { data, error } = await db.from('profiles').insert({
              id: state.user.id,
              display_name: displayName,
              bio: $('createProfileBio').value.trim(),
              avatar_path
            }).select().single();

            if (error) throw error;

            state.profile = data;
            updateHomeProfile();
            notify('تم إنشاء حسابك الشخصي.', 'success');
            renderProfile();

          } catch (err) {
            if (uploadedAvatarPath) {
              const cleanup = await db.storage
                .from('smart-eye-avatars')
                .remove([uploadedAvatarPath]);

              if (cleanup.error) {
                console.warn('Avatar cleanup after profile creation failure', cleanup.error);
              }
            }

            $('createProfileNotice').textContent =
              err.message || 'تعذّر إنشاء الحساب.';

            $('createProfileNotice').className = 'notice error';

          } finally {
            b.disabled = false;
          }
        };

        return;
      }

      body.innerHTML = empty('هذا الملف الشخصي غير متاح.');
      return;
    }

    const [hon, notes, ach, lb, shares, subjects] = await Promise.all([
      db.from('user_honorary_roles')
        .select('label')
        .eq('user_id', id)
        .maybeSingle(),

      db.from('profile_notes')
        .select('note_text')
        .eq('user_id', id)
        .maybeSingle(),

      db.from('profile_achievements')
        .select('*')
        .eq('user_id', id)
        .order('achieved_at', { ascending: false }),

      db.from('leaderboard')
        .select('rank_number,total_points')
        .eq('user_id', id)
        .maybeSingle(),

      own
        ? db.from('exam_achievement_shares')
            .select('attempt_id,subject_id,show_on_profile,show_on_leaderboard')
            .order('subject_id')
        : Promise.resolve({ data: [], error: null }),

      own
        ? db.from('subjects')
            .select('id,name_ar')
            .eq('is_active', true)
            .order('sort_order')
        : Promise.resolve({ data: [], error: null })
    ]);

    const rank = lb.data?.rank_number || 0;
    const note = notes.data?.note_text || '';
    const honor = hon.data?.label || '';
    const achievements = ach.data || [];
    const shareRows = shares.data || [];
    const subjectRows = subjects.data || [];

    const avatarUrl = p.avatar_path
      ? db.storage.from('smart-eye-avatars').getPublicUrl(p.avatar_path).data.publicUrl
      : null;

    const profileCard = panel(`
      <div class="identity">
        <div class="avatar">
          ${avatarUrl
            ? `<img src="${esc(avatarUrl)}" alt="صورة ${esc(p.display_name)}">`
            : `<span class="profile-owl-mark">${owlIcon}</span>`}
        </div>

        <div>
          <h2>${esc(p.display_name)}</h2>
          <p>
            <span class="rank">#${rank}</span>
            ${honor
              ? ` <span class="honorary-star" aria-label="هوية شرفية">✦</span> ${esc(honor)}`
              : ''}
          </p>
        </div>
      </div>

      <div class="bio-view">${esc(p.bio || 'لم يضف نبذة شخصية بعد.')}</div>

      ${own ? `
        <div class="page-tools">
          <button class="action secondary" id="editProfileToggle">تعديل الملف</button>
        </div>

        <form id="editProfileForm" class="hidden" style="margin-top:22px">
          <div class="field">
            <label>الاسم</label>
            <input id="profileName" maxlength="70" required value="${esc(p.display_name)}">
          </div>

          <div class="avatar-picker-row" style="display:flex;align-items:center;gap:12px;margin:12px 0 20px">
            <button type="button" id="editAvatarTrigger" aria-label="تغيير الصورة الشخصية" style="width:54px;height:54px;border-radius:50%;border:1px solid var(--line);background:var(--surface-2);padding:0;overflow:hidden;display:grid;place-items:center;cursor:pointer">
              ${avatarUrl
                ? `<img id="editAvatarPreview" src="${esc(avatarUrl)}" alt="الصورة الحالية" style="width:100%;height:100%;object-fit:cover">`
                : `<span id="editAvatarPreview" class="profile-owl-mark">${owlIcon}</span>`}
            </button>

            <button type="button" class="action secondary" id="editAvatarButton">تغيير الصورة</button>

            <input id="profileAvatar" type="file" accept="image/png,image/jpeg,image/webp" hidden>
          </div>

          <div class="field">
            <label>النبذة</label>
            <textarea id="profileBio" maxlength="500">${esc(p.bio || '')}</textarea>
          </div>

          <button class="action">حفظ التعديلات</button>
          <div class="notice" id="profileFormNotice"></div>
        </form>
      ` : ''}
    `);

    body.innerHTML = `
      ${note
        ? panel(`
            <details class="profile-note">
              <summary>
                <span class="eyebrow">ملاحظة</span>
                <span class="small muted">عرض الملاحظة</span>
              </summary>
              <p class="muted">${esc(note)}</p>
            </details>
          `, 'soft')
        : ''}

      ${profileCard}

      ${own && shareRows.length
        ? panel(`
            <div class="row">
              <h3 class="panel-title">خصوصية الإنجازات</h3>
              <span class="eyebrow">تحكم بالظهور</span>
            </div>

            <p class="small muted">
              اختاري ما يظهر في ملفك الشخصي وما يمكن عرضه بجانب اسمك في لوحة الصدارة.
            </p>

            ${shareRows.map(sh => {
              const sub = subjectRows.find(x => x.id === sh.subject_id);

              return `
                <div class="share-row">
                  <div>
                    ${subjectMark(sh.subject_id, 17)}
                    <strong>${esc(sub?.name_ar || sh.subject_id)}</strong>
                  </div>

                  <label class="checkline">
                    <input
                      type="checkbox"
                      data-share-profile="${sh.attempt_id}::${sh.subject_id}"
                      ${sh.show_on_profile ? 'checked' : ''}
                    >
                    الملف
                  </label>

                  <label class="checkline">
                    <input
                      type="checkbox"
                      data-share-board="${sh.attempt_id}::${sh.subject_id}"
                      ${sh.show_on_leaderboard ? 'checked' : ''}
                    >
                    الصدارة
                  </label>
                </div>
              `;
            }).join('')}
          `, 'soft')
        : ''}

      <section class="panel">
        <div class="row">
          <h3 class="panel-title">السِجلّ</h3>
          <span class="eyebrow">${achievements.length} إنجاز</span>
        </div>

        ${achievements.length
          ? achievements.map(a => `
              <div class="achievement">
                <div>
                  <strong>
                    ${a.subject_id ? subjectMark(a.subject_id, 16) : ''}
                    ${esc(a.title)}
                  </strong>

                  <div class="small dim">
                    ${esc(a.subtitle || '')}
                    ${a.achievement_type === 'challenge' ? ' · تحدٍ' : ''}
                  </div>
                </div>

                <span class="score">
                  ${Number(a.score).toLocaleString('en-US')} /
                  ${Number(a.max_score).toLocaleString('en-US')}
                </span>
              </div>
            `).join('')
          : empty('لم يتم مشاركة أي إنجازات')}
      </section>
    `;

    if (own) {
      $('editProfileToggle').onclick = () => {
        $('editProfileForm').classList.toggle('hidden');
      };

      const editAvatarInput = $('profileAvatar');

      const openEditAvatarPicker = () => editAvatarInput.click();

      $('editAvatarTrigger').onclick = openEditAvatarPicker;
      $('editAvatarButton').onclick = openEditAvatarPicker;

      let editAvatarPreviewUrl = null;

      editAvatarInput.onchange = () => {
        const file = editAvatarInput.files?.[0];

        if (!file) return;

        if (
          file.size > 3 * 1024 * 1024 ||
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
        ) {
          editAvatarInput.value = '';
          notify('تعذّر استخدام الصورة.', 'error');
          return;
        }

        if (editAvatarPreviewUrl) {
          URL.revokeObjectURL(editAvatarPreviewUrl);
        }

        editAvatarPreviewUrl = URL.createObjectURL(file);

        const currentPreview = $('editAvatarPreview');

        if (currentPreview.tagName === 'IMG') {
          currentPreview.src = editAvatarPreviewUrl;
        } else {
          const img = document.createElement('img');
          img.id = 'editAvatarPreview';
          img.alt = 'معاينة الصورة الشخصية';
          img.src = editAvatarPreviewUrl;
          img.style.cssText = 'width:100%;height:100%;object-fit:cover';
          currentPreview.replaceWith(img);
        }
      };

      body.querySelectorAll('[data-share-profile]').forEach(el => {
        el.onchange = async () => {
          const [attempt_id, subject_id] = el.dataset.shareProfile.split('::');

          const { error } = await db.from('exam_achievement_shares')
            .update({
              show_on_profile: el.checked,
              updated_at: new Date().toISOString()
            })
            .eq('attempt_id', attempt_id)
            .eq('subject_id', subject_id);

          if (error) {
            el.checked = !el.checked;
            notify(error.message, 'error');
          } else {
            notify('حُدّثت خصوصية الإنجاز.', 'success');
          }
        };
      });

      body.querySelectorAll('[data-share-board]').forEach(el => {
        el.onchange = async () => {
          const [attempt_id, subject_id] = el.dataset.shareBoard.split('::');

          const { error } = await db.from('exam_achievement_shares')
            .update({
              show_on_leaderboard: el.checked,
              updated_at: new Date().toISOString()
            })
            .eq('attempt_id', attempt_id)
            .eq('subject_id', subject_id);

          if (error) {
            el.checked = !el.checked;
            notify(error.message, 'error');
          } else {
            notify('حُدّثت خصوصية الإنجاز.', 'success');
          }
        };
      });

      $('editProfileForm').onsubmit = async (e) => {
        e.preventDefault();

        if (!confirm('حفظ تعديلات الملف الشخصي؟')) return;

        const b = e.submitter;
        b.disabled = true;

        try {
          let avatar_path = p.avatar_path || null;
          const file = $('profileAvatar').files?.[0];

          if (file) {
            if (file.size > 3 * 1024 * 1024) {
              throw new Error('حجم الصورة يتجاوز 3MB.');
            }

            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
              throw new Error('صيغة الصورة غير مدعومة.');
            }

            const ext = file.type === 'image/png'
              ? 'png'
              : file.type === 'image/webp'
                ? 'webp'
                : 'jpg';

            const path = `${state.user.id}/avatar-${Date.now()}.${ext}`;

            const up = await db.storage
              .from('smart-eye-avatars')
              .upload(path, file, {
                upsert: true,
                contentType: file.type
              });

            if (up.error) throw up.error;

            avatar_path = path;
          }

          const { data, error } = await db.from('profiles').update({
            display_name: $('profileName').value.trim(),
            bio: $('profileBio').value.trim(),
            avatar_path
          }).eq('id', state.user.id).select().single();

          if (error) throw error;

          state.profile = data;

          if (file && p.avatar_path && p.avatar_path !== avatar_path) {
            const removed = await db.storage
              .from('smart-eye-avatars')
              .remove([p.avatar_path]);

            if (removed.error) {
              console.warn('Old avatar cleanup', removed.error);
            }
          }

          updateHomeProfile();
          renderProfile();
          notify('تم حفظ الملف الشخصي.', 'success');

        } catch (err) {
          $('profileFormNotice').textContent = err.message;

        } finally {
          b.disabled = false;
        }
      };
    }
  }

  async function renderLeaders() {
    const body = $('pageBody');

    const [{ data: leaders, error }, { data: shared, error: sharedError }] =
      await Promise.all([
        db.from('leaderboard')
          .select('user_id,display_name,total_points,rank_number')
          .order('total_points', { ascending: false })
          .limit(500),

        db.from('leaderboard_shared_exam_achievements')
          .select('user_id,title,subtitle,score,max_score,achieved_at,subject_id')
          .order('achieved_at', { ascending: false })
          .limit(1000)
      ]);

    if (error) throw error;
    if (sharedError) throw sharedError;

    const grouped = new Map();

    (shared || []).forEach(a => {
      if (!grouped.has(a.user_id)) {
        grouped.set(a.user_id, []);
      }

      grouped.get(a.user_id).push(a);
    });

    body.innerHTML = panel(`
      <h3 class="panel-title">ترتيب الساحة</h3>

      ${(leaders || []).length
        ? (leaders || []).map(x => `
            <div class="leader-row">
              <span class="leader-rank ${x.rank_number > 0 && x.rank_number <= 3 ? 'top' : ''}">
                ${x.rank_number === 1
                  ? 'Ⅰ'
                  : x.rank_number === 2
                    ? 'Ⅱ'
                    : x.rank_number === 3
                      ? 'Ⅲ'
                      : `#${x.rank_number}`}
              </span>

              <div>
                <button class="leader-name" data-profile="${x.user_id}">
                  ${esc(x.display_name)}
                </button>

                ${(grouped.get(x.user_id) || []).length
                  ? `
                    <div class="leader-achievements">
                      ${grouped.get(x.user_id).map(a => `
                        <span>
                          ${subjectMark(a.subject_id, 14)}
                          ${esc(a.title)} · ${esc(a.subtitle || '')}
                        </span>
                      `).join('')}
                    </div>
                  `
                  : ''}
              </div>

              <span class="leader-points">${formatPoints(x.total_points)}</span>
            </div>
          `).join('')
        : empty('لا توجد نتائج منشورة حتى الآن.')}
    `);

    body.querySelectorAll('[data-profile]').forEach(b => {
      b.onclick = () => location.hash = 'profile/' + b.dataset.profile;
    });
  }

  return { renderProfile, renderLeaders };
} 
