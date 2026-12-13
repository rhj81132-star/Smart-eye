import { db } from '../supabase.js';

export function createProfileModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, updateHomeProfile, subjectMark } = ctx;
  const { state } = ctx;
  const AVATAR_BUCKET = 'smart-eye-avatars';
  const MAX_AVATAR_SIZE = 3 * 1024 * 1024;
  const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  function avatarExtension(file) {
    return file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  }

  function validateAvatar(file) {
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      throw new Error('صيغة الصورة غير مدعومة. استخدم PNG أو JPG أو WebP.');
    }
    if (file.size > MAX_AVATAR_SIZE) {
      throw new Error('حجم الصورة يتجاوز 3MB.');
    }
  }

  function bindAvatarPicker({ input, preview, triggers, initialUrl = '/owl.svg' }) {
    let previewUrl = null;
    const openPicker = () => input?.click();
    triggers.forEach(trigger => {
      if (trigger) trigger.onclick = openPicker;
    });

    if (input) {
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          validateAvatar(file);
        } catch (err) {
          input.value = '';
          if (preview) preview.src = initialUrl;
          notify(err.message, 'error');
          return;
        }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(file);
        if (preview) {
          preview.src = previewUrl;
          preview.style.objectFit = 'cover';
        }
      };
    }
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }

  async function uploadAvatar(file) {
    validateAvatar(file);
    const path = `${state.user.id}/avatar-${Date.now()}.${avatarExtension(file)}`;
    const { error } = await db.storage.from(AVATAR_BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type
    });
    if (error) throw error;
    return path;
  }

  async function renderProfile(profileId) {
    const own = !profileId || profileId === state.user?.id;
    const id = own ? state.user?.id : profileId;
    const body = $('pageBody');

    if (!state.user) {
      body.innerHTML = empty('لم تكتمل تهيئة الحساب. أعد تحميل الصفحة وحاول مجددًا.');
      return;
    }
    if (own && !state.profileLoaded) {
      body.innerHTML = empty('جارٍ التحقق من بيانات حسابك…');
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
                <img id="createAvatarPreview" src="/owl.svg" alt="" style="width:100%;height:100%;object-fit:contain">
              </button>
              <button type="button" class="action secondary" id="createAvatarButton">إضافة صورة</button>
              <input id="createProfileAvatar" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            </div>
            <div class="field">
              <label>نبذة</label>
              <textarea id="createProfileBio" maxlength="500"></textarea>
            </div>
            <button class="action" type="submit">إنشاء الحساب</button>
            <div class="notice" id="createProfileNotice" aria-live="polite"></div>
          </form>
        `);

        const createAvatarInput = $('createProfileAvatar');
        const cleanupPreview = bindAvatarPicker({
          input: createAvatarInput,
          preview: $('createAvatarPreview'),
          triggers: [$('createAvatarTrigger'), $('createAvatarButton')]
        });

        $('createProfileForm').onsubmit = async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const button = form.querySelector('button[type="submit"]');
          const notice = $('createProfileNotice');
          button.disabled = true;
          button.textContent = 'جارٍ إنشاء الحساب…';
          let uploadedAvatarPath = null;
          try {
            const displayName = $('createProfileName').value.trim();
            if (!displayName) throw new Error('اكتب الاسم الذي سيظهر للمشاركين.');
            const file = createAvatarInput.files?.[0];
            let avatar_path = null;
            if (file) {
              uploadedAvatarPath = await uploadAvatar(file);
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
            cleanupPreview();
            updateHomeProfile();
            notify('تم إنشاء حسابك الشخصي.', 'success');
            await renderProfile();
          } catch (err) {
            if (uploadedAvatarPath) {
              const cleanup = await db.storage.from(AVATAR_BUCKET).remove([uploadedAvatarPath]);
              if (cleanup.error) console.warn('Avatar cleanup after profile creation failure', cleanup.error);
            }
            notice.textContent = err.message || 'تعذّر إنشاء الحساب.';
            notice.className = 'notice error';
          } finally {
            button.disabled = false;
            button.textContent = 'إنشاء الحساب';
          }
        };
      } else {
        body.innerHTML = empty('هذا الملف الشخصي غير متاح.');
      }
      return;
    }

    const [hon, notes, ach, lb, shares, subjects, staffRoles, subjectAssignments, profileComments] = await Promise.all([
      db.from('user_honorary_roles').select('label').eq('user_id', id).maybeSingle(),
      db.from('profile_notes').select('note_text,updated_at').eq('user_id', id).maybeSingle(),
      db.from('profile_achievements').select('*').eq('user_id', id).order('achieved_at', { ascending: false }),
      db.from('leaderboard').select('rank_number,total_points').eq('user_id', id).maybeSingle(),
      own
        ? db.from('exam_achievement_shares').select('attempt_id,subject_id,show_on_profile,show_on_leaderboard').order('subject_id')
        : Promise.resolve({ data: [], error: null }),
      db.from('subjects').select('id,name_ar').eq('is_active', true).order('sort_order'),
      db.from('staff_roles').select('*').eq('user_id', id),
      db.from('subject_question_setters').select('subject_id').eq('user_id', id),
      own ? db.from('profile_comments').select('id,comment_text,admin_reply,created_at,replied_at').eq('user_id', id).order('created_at', { ascending: false }).limit(30) : Promise.resolve({ data: [], error: null })
    ]);
    if (profileComments.error) throw profileComments.error;

    const rank = lb.data?.rank_number || 0;
    const noteUpdatedAt = notes.data?.updated_at ? new Date(notes.data.updated_at).getTime() : 0;
    const noteIsFresh = noteUpdatedAt > 0 && Date.now() - noteUpdatedAt < 24 * 60 * 60 * 1000;
    const note = noteIsFresh ? (notes.data?.note_text || '') : '';
    if (own && notes.data?.note_text && !noteIsFresh) {
      const expired = await db.from('profile_notes').delete().eq('user_id', state.user.id);
      if (expired.error) console.warn('Could not clean expired profile note', expired.error);
    }
    const honor = hon.data?.label || '';
    const achievements = ach.data || [];
    const shareRows = shares.data || [];
    const subjectRows = subjects.data || [];
    const assignedSubjectIds = (subjectAssignments.data || []).map(row => row.subject_id);
    const roleLabels = {
      owner: 'المالك',
      supervisor: 'المشرف',
      question_setter: 'مسؤول المادة'
    };
    const staffIdentityLabels = (staffRoles.data || []).map(row => {
      const customLabel = row.identity_label || row.display_label || row.label;
      const roleLabel = customLabel || roleLabels[row.role_key] || row.role_key;
      if (row.role_key !== 'question_setter') return roleLabel;
      const assignedNames = assignedSubjectIds
        .map(subjectId => subjectRows.find(subject => subject.id === subjectId)?.name_ar)
        .filter(Boolean);
      return assignedNames.length
        ? `${roleLabel}: ${assignedNames.join('، ')}`
        : roleLabel;
    }).filter(Boolean);
    const identities = [hon.data?.label, ...staffIdentityLabels].filter(Boolean);
    const avatarUrl = p.avatar_path
      ? db.storage.from(AVATAR_BUCKET).getPublicUrl(p.avatar_path).data.publicUrl
      : null;

    const profileCard = panel(`
      <div class="identity">
        <div class="avatar">
          ${avatarUrl
            ? `<img src="${esc(avatarUrl)}" alt="صورة ${esc(p.display_name)}">`
            : `<img src="/owl.svg" alt="" class="avatar-default">`}
        </div>
        <div class="profile-identity-text">
          <h2>${esc(p.display_name)}</h2>
          <p><span class="rank">#${rank}</span></p>
        </div>
      </div>
      ${identities.length ? `
        <div class="profile-identities" aria-label="هويات الحساب" style="display:flex;flex-wrap:wrap;gap:7px;margin-top:15px">
          ${identities.map((label, index) => `
            <span class="pill" style="${index === 0 && honor ? 'border-color:rgba(199,173,135,.38)' : ''}">
              ${index === 0 && honor ? '<span aria-hidden="true">✦</span>' : ''}${esc(label)}
            </span>
          `).join('')}
        </div>
      ` : ''}
      <div class="bio-view">${esc(p.bio || 'لم يضف نبذة شخصية بعد.')}</div>
      ${own ? `
        <div class="page-tools">
          <button class="action secondary" id="editProfileToggle" type="button">تعديل الملف</button>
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
                : `<img id="editAvatarPreview" src="/owl.svg" alt="" style="width:100%;height:100%;object-fit:contain">`}
            </button>
            <button type="button" class="action secondary" id="editAvatarButton">تغيير الصورة</button>
            <input id="profileAvatar" type="file" accept="image/png,image/jpeg,image/webp" hidden>
          </div>
          <div class="field">
            <label>النبذة</label>
            <textarea id="profileBio" maxlength="500">${esc(p.bio || '')}</textarea>
          </div>
          <button class="action" type="submit">حفظ التعديلات</button>
          <div class="notice" id="profileFormNotice" aria-live="polite"></div>
        </form>
      ` : ''}
    `);

    body.innerHTML = `
      ${profileCard}
      ${own ? panel(`
        <div class="profile-note-tools">
          <strong>${note ? 'ملاحظتك الشخصية' : 'إضافة ملاحظة قصيرة'}</strong>
          <button class="action secondary compact" id="toggleProfileNote" type="button">${note ? 'تعديل' : 'إضافة'}</button>
        </div>
        ${note ? `<p class="profile-note-current">${esc(note)}</p>` : ''}
        <form id="profileNoteForm" class="${note ? 'hidden' : ''}" style="margin-top:9px">
          <div class="field profile-compact-field">
            <textarea id="profileNoteText" maxlength="60" rows="1" placeholder="ملاحظة قصيرة…">${esc(note)}</textarea>
          </div>
          <div class="page-tools profile-compact-tools">
            <button class="action compact" type="submit">${note ? 'حفظ' : 'نشر'}</button>
            ${note ? '<button class="action secondary compact" id="deleteProfileNote" type="button">حذف</button>' : ''}
          </div>
          <div class="notice" id="profileNoteNotice" aria-live="polite"></div>
        </form>
      `, 'soft') : ''}
      ${own ? panel(`
        <div class="profile-note-tools"><strong>رسالة إلى الإدارة</strong><span class="small muted">الردود تظهر لك وحدك.</span></div>
        <form id="profileCommentForm" class="profile-comment-form">
          <div class="field profile-compact-field"><textarea name="comment" rows="2" maxlength="3000" required placeholder="اكتب رسالتك أو استفسارك…"></textarea></div>
          <div class="page-tools profile-compact-tools"><button class="action compact" type="submit">إرسال</button></div>
          <div class="notice" data-comment-notice aria-live="polite"></div>
        </form>
        ${(profileComments.data || []).length ? `<div class="profile-comment-list">${profileComments.data.map(c => `<article class="profile-comment-item"><p>${esc(c.comment_text || '')}</p><span class="small dim">${c.created_at ? new Date(c.created_at).toLocaleString('ar') : ''}</span>${c.admin_reply ? `<div class="profile-admin-reply"><strong>رد الإدارة</strong><p>${esc(c.admin_reply)}</p><span class="small dim">${c.replied_at ? new Date(c.replied_at).toLocaleString('ar') : ''}</span></div>` : `<div class="small dim">بانتظار رد الإدارة.</div>`}</article>`).join('')}</div>` : '<p class="small muted">لا توجد رسائل سابقة.</p>'}
      `, 'soft') : ''}
      ${own && shareRows.length ? panel(`
        <div class="row">
          <h3 class="panel-title">خصوصية الإنجازات</h3>
          <span class="eyebrow">تحكم بالظهور</span>
        </div>
        <p class="small muted">اختاري ما يظهر في ملفك الشخصي وما يمكن عرضه بجانب اسمك في لوحة الصدارة.</p>
        ${shareRows.map(sh => {
          const sub = subjectRows.find(x => x.id === sh.subject_id);
          return `
            <div class="share-row">
              <div>${subjectMark(sh.subject_id, 17)} <strong>${esc(sub?.name_ar || sh.subject_id)}</strong></div>
              <label class="checkline"><input type="checkbox" data-share-profile="${sh.attempt_id}::${sh.subject_id}" ${sh.show_on_profile ? 'checked' : ''}> الملف</label>
              <label class="checkline"><input type="checkbox" data-share-board="${sh.attempt_id}::${sh.subject_id}" ${sh.show_on_leaderboard ? 'checked' : ''}> الصدارة</label>
            </div>
          `;
        }).join('')}
      `, 'soft') : ''}
      <section class="panel">
        <div class="row">
          <h3 class="panel-title">السِجلّ</h3>
          <span class="eyebrow">${achievements.length} إنجاز</span>
        </div>
        ${achievements.length
          ? achievements.map(a => `
              <div class="achievement">
                <div>
                  <strong>${a.subject_id ? subjectMark(a.subject_id, 16) : ''} ${esc(a.title)}</strong>
                  <div class="small dim">${esc(a.subtitle || '')}${a.achievement_type === 'challenge' ? ' · تحدٍ' : ''}</div>
                </div>
                <span class="score">${Number(a.score).toLocaleString('en-US')} / ${Number(a.max_score).toLocaleString('en-US')}</span>
              </div>
            `).join('')
          : empty('لم يتم مشاركة أي إنجازات')}
      </section>
    `;

    if (own) {
      $('profileCommentForm').onsubmit = async e => {
        e.preventDefault();
        const form = e.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const notice = form.querySelector('[data-comment-notice]');
        const comment = form.elements.comment.value.trim();
        if (!comment) { notice.textContent = 'اكتب الرسالة أولًا.'; notice.className = 'notice error'; return; }
        button.disabled = true;
        try {
          const { error } = await db.from('profile_comments').insert({ user_id: state.user.id, comment_text: comment });
          if (error) throw error;
          await renderProfile();
          notify('تم إرسال رسالتك إلى الإدارة.', 'success');
        } catch (err) {
          notice.textContent = err.message || 'تعذّر إرسال الرسالة.';
          notice.className = 'notice error';
          button.disabled = false;
        }
      };
      $('toggleProfileNote').onclick = () => $('profileNoteForm').classList.toggle('hidden');
      $('profileNoteForm').onsubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const notice = $('profileNoteNotice');
        const noteText = $('profileNoteText').value.trim();
        if (noteText.length > 60) {
          notice.textContent = 'الملاحظة لا تتجاوز 60 حرفًا.';
          notice.className = 'notice error';
          return;
        }
        if (!noteText) {
          notice.textContent = 'اكتب الملاحظة أولًا، أو استخدم زر الحذف لإزالتها.';
          notice.className = 'notice error';
          return;
        }
        button.disabled = true;
        const oldText = button.textContent;
        button.textContent = 'جارٍ الحفظ…';
        try {
          const { error } = await db.from('profile_notes').upsert({
            user_id: state.user.id,
            note_text: noteText,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });
          if (error) throw error;
          await renderProfile();
          notify('تم حفظ ملاحظتك الشخصية.', 'success');
        } catch (err) {
          notice.textContent = err.message || 'تعذّر حفظ الملاحظة.';
          notice.className = 'notice error';
        } finally {
          button.disabled = false;
          button.textContent = oldText;
        }
      };

      const deleteNoteButton = $('deleteProfileNote');
      if (deleteNoteButton) {
        deleteNoteButton.onclick = async () => {
          if (!confirm('هل تريد حذف ملاحظتك الشخصية؟')) return;
          deleteNoteButton.disabled = true;
          deleteNoteButton.textContent = 'جارٍ الحذف…';
          const notice = $('profileNoteNotice');
          try {
            const { error } = await db.from('profile_notes').delete().eq('user_id', state.user.id);
            if (error) throw error;
            await renderProfile();
            notify('تم حذف الملاحظة.', 'success');
          } catch (err) {
            notice.textContent = err.message || 'تعذّر حذف الملاحظة.';
            notice.className = 'notice error';
          } finally {
            deleteNoteButton.disabled = false;
            deleteNoteButton.textContent = 'حذف الملاحظة';
          }
        };
      }

      $('editProfileToggle').onclick = () => $('editProfileForm').classList.toggle('hidden');
      const editAvatarInput = $('profileAvatar');
      bindAvatarPicker({
        input: editAvatarInput,
        preview: $('editAvatarPreview'),
        triggers: [$('editAvatarTrigger'), $('editAvatarButton')],
        initialUrl: avatarUrl || '/owl.svg'
      });

      body.querySelectorAll('[data-share-profile]').forEach(el => {
        el.onchange = async () => {
          const [attempt_id, subject_id] = el.dataset.shareProfile.split('::');
          el.disabled = true;
          const { error } = await db.from('exam_achievement_shares').update({
            show_on_profile: el.checked,
            updated_at: new Date().toISOString()
          }).eq('attempt_id', attempt_id).eq('subject_id', subject_id);
          if (error) {
            el.checked = !el.checked;
            notify(error.message, 'error');
          } else {
            notify('حُدّثت خصوصية الإنجاز.', 'success');
          }
          el.disabled = false;
        };
      });
      body.querySelectorAll('[data-share-board]').forEach(el => {
        el.onchange = async () => {
          const [attempt_id, subject_id] = el.dataset.shareBoard.split('::');
          el.disabled = true;
          const { error } = await db.from('exam_achievement_shares').update({
            show_on_leaderboard: el.checked,
            updated_at: new Date().toISOString()
          }).eq('attempt_id', attempt_id).eq('subject_id', subject_id);
          if (error) {
            el.checked = !el.checked;
            notify(error.message, 'error');
          } else {
            notify('حُدّثت خصوصية الإنجاز.', 'success');
          }
          el.disabled = false;
        };
      });

      $('editProfileForm').onsubmit = async (e) => {
        e.preventDefault();
        if (!confirm('حفظ تعديلات الملف الشخصي؟')) return;
        const form = e.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const notice = $('profileFormNotice');
        button.disabled = true;
        button.textContent = 'جارٍ الحفظ…';
        let uploadedPath = null;
        try {
          const displayName = $('profileName').value.trim();
          if (!displayName) throw new Error('اكتب الاسم الذي سيظهر للمشاركين.');
          let avatar_path = p.avatar_path || null;
          const file = editAvatarInput.files?.[0];
          if (file) {
            uploadedPath = await uploadAvatar(file);
            avatar_path = uploadedPath;
          }
          const { data, error } = await db.from('profiles').update({
            display_name: displayName,
            bio: $('profileBio').value.trim(),
            avatar_path
          }).eq('id', state.user.id).select().single();
          if (error) throw error;
          state.profile = data;
          if (file && p.avatar_path && p.avatar_path !== avatar_path) {
            const removed = await db.storage.from(AVATAR_BUCKET).remove([p.avatar_path]);
            if (removed.error) console.warn('Old avatar cleanup', removed.error);
          }
          updateHomeProfile();
          await renderProfile();
          notify('تم حفظ الملف الشخصي.', 'success');
        } catch (err) {
          if (uploadedPath) {
            const cleanup = await db.storage.from(AVATAR_BUCKET).remove([uploadedPath]);
            if (cleanup.error) console.warn('New avatar cleanup after profile update failure', cleanup.error);
          }
          notice.textContent = err.message || 'تعذّر حفظ الملف الشخصي.';
          notice.className = 'notice error';
        } finally {
          button.disabled = false;
          button.textContent = 'حفظ التعديلات';
        }
      };
    }
  }

  async function renderLeaders() {
    const body = $('pageBody');
    const [{ data: leaders, error }, { data: shared, error: sharedError }] = await Promise.all([
      db.from('leaderboard').select('user_id,display_name,total_points,rank_number').order('total_points', { ascending: false }).limit(500),
      db.from('leaderboard_shared_exam_achievements').select('user_id,title,subtitle,score,max_score,achieved_at,subject_id').order('achieved_at', { ascending: false }).limit(1000)
    ]);
    if (error) throw error;
    if (sharedError) throw sharedError;
    const grouped = new Map();
    (shared || []).forEach(a => {
      if (!grouped.has(a.user_id)) grouped.set(a.user_id, []);
      grouped.get(a.user_id).push(a);
    });
    body.innerHTML = panel(`
      <h3 class="panel-title">ترتيب الساحة</h3>
      ${(leaders || []).length ? (leaders || []).map(x => `
        <div class="leader-row">
          <span class="leader-rank ${x.rank_number > 0 && x.rank_number <= 3 ? 'top' : ''}">${x.rank_number === 1 ? 'Ⅰ' : x.rank_number === 2 ? 'Ⅱ' : x.rank_number === 3 ? 'Ⅲ' : `#${x.rank_number}`}</span>
          <div>
            <button class="leader-name" data-profile="${x.user_id}">${esc(x.display_name)}</button>
            ${(grouped.get(x.user_id) || []).length ? `<div class="leader-achievements">${grouped.get(x.user_id).map(a => `<span>${subjectMark(a.subject_id, 14)} ${esc(a.title)} · ${esc(a.subtitle || '')}</span>`).join('')}</div>` : ''}
          </div>
          <span class="leader-points">${formatPoints(x.total_points)}</span>
        </div>
      `).join('') : empty('لا توجد نتائج منشورة حتى الآن.')}
    `);
    body.querySelectorAll('[data-profile]').forEach(b => {
      b.onclick = () => location.hash = 'profile/' + b.dataset.profile;
    });
  }

  return { renderProfile, renderLeaders };
}
 
