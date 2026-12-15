import { db } from '../supabase.js';

export function createProfileModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, updateHomeProfile, subjectMark } = ctx;
  const { state } = ctx;
  const AVATAR_BUCKET = 'smart-eye-avatars';
  const MAX_AVATAR_SIZE = 3 * 1024 * 1024;
  const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  function miniMedal(kind, size=15) {
    const shapes = {
      rosette:'<path d="M12 2.8 14.1 5l3-.1.8 2.9 2.5 1.7-1.2 2.8 1.2 2.8-2.5 1.7-.8 2.9-3-.1-2.1 2.2-2.1-2.2-3 .1-.8-2.9-2.5-1.7 1.2-2.8-1.2-2.8 2.5-1.7.8-2.9 3 .1Z"/><circle cx="12" cy="12" r="3.2"/>',
      laurel:'<path d="M8 20C3 15 3 8 7 4c3 3 4 7 2 11M16 20c5-5 5-12 1-16-3 3-4 7-2 11M8 20l4-5 4 5"/><path d="M7 8l3 2m-2 4 3 1m6-7-3 2m2 4-3 1"/>',
      diamond:'<path d="m12 2.8 8 8.2-8 10.2L4 11l8-8.2Z"/><path d="M4 11h16M8 6l4 15 4-15"/>',
      crown:'<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7Z"/><path d="M6 16h12"/>',
      star:'<path d="m12 2.5 2.7 6.1 6.6.6-5 4.4 1.5 6.5-5.8-3.4-5.8 3.4 1.5-6.5-5-4.4 6.6-.6L12 2.5Z"/>',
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
    };
    const key = Object.hasOwn(shapes,kind) ? kind : 'laurel';
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="engraved-medal" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${shapes[key]}</svg>`;
  }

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

    const [hon, notes, ach, totalShares, lb, profileComments, challengeMedalSetting] = await Promise.all([
      db.from('user_honorary_roles').select('label').eq('user_id', id).maybeSingle(),
      db.from('profile_notes').select('note_text,updated_at').eq('user_id', id).maybeSingle(),
      db.from('profile_achievements').select('*').eq('user_id', id).order('achieved_at', { ascending: false }),
      db.from('exam_total_achievement_shares').select('attempt_id,exam_attempts!inner(id,user_id,score,exam_id,weekly_exams(title))').eq('show_on_profile', true).eq('exam_attempts.user_id', id),
      db.from('leaderboard').select('rank_number,total_points').eq('user_id', id).maybeSingle(),
      own ? db.from('profile_comments').select('id,comment_text,admin_reply,created_at,replied_at').eq('user_id', id).order('created_at', { ascending: false }).limit(30) : Promise.resolve({ data: [], error: null }),
      db.from('site_public_settings').select('setting_value').eq('setting_key','challenge_medal').maybeSingle()
    ]);
    // غياب جدول الرسائل لا يمنع فتح الملف الشخصي؛ تظهر الرسائل فارغة ويظل الملف متاحًا.
    if (profileComments.error) {
      console.warn('تعذّر تحميل استفسارات الملف الشخصي:', profileComments.error);
      profileComments.data = [];
    }

    if (totalShares.error) throw totalShares.error;
    if (notes.error) throw notes.error;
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
    const challengeMedal = miniMedal(String(challengeMedalSetting.data?.setting_value || 'laurel'));
    // الملف يعرض الهويات الشرفية التي أضافها المستخدم/الإدارة يدويًا فقط؛
    // أدوار الصلاحيات (مثل مسؤول المادة) ليست هويات شخصية ولا تُعرض هنا.
    const identities = [hon.data?.label].filter(Boolean);
    const avatarUrl = p.avatar_path
      ? db.storage.from(AVATAR_BUCKET).getPublicUrl(p.avatar_path).data.publicUrl
      : null;

    const profileCard = panel(`
      <div class="identity">
        <div class="avatar profile-avatar-anchor">
          ${avatarUrl
            ? `<img src="${esc(avatarUrl)}" alt="صورة ${esc(p.display_name)}">`
            : `<img src="/owl.svg" alt="" class="avatar-default">`}
        </div>
        <div class="profile-identity-text">
          <h2>${esc(p.display_name)}</h2>
          <p><span class="rank">#${rank}</span></p>
          ${note ? `<button type="button" class="profile-note-extension" id="profileNoteCurrent" aria-expanded="false" aria-label="عرض النوت المنشورة">${esc(note)}</button>` : ''}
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
        <div class="profile-action-head">
          <div><strong>نوت الملف الشخصي</strong><span class="small muted">تمتد من الصورة وتختفي بعد 24 ساعة.</span></div>
          <button class="action secondary compact" id="toggleProfileNote" type="button">${note ? 'تعديل النوت' : 'إضافة نوت'}</button>
        </div>
        <form id="profileNoteForm" class="hidden profile-fold-form">
          <div class="field profile-compact-field"><textarea id="profileNoteText" rows="3" placeholder="اكتب النوت…">${esc(note)}</textarea></div>
          <div class="page-tools profile-compact-tools">
            <button class="action compact" type="submit">${note ? 'حفظ النوت' : 'نشر النوت'}</button>
            ${note ? '<button class="action secondary compact" id="deleteProfileNote" type="button">حذف</button>' : ''}
          </div>
          <div class="notice" id="profileNoteNotice" aria-live="polite"></div>
        </form>
      `, 'soft profile-action-panel') : ''}
      ${own ? panel(`
        <div class="profile-action-head">
          <div><strong>طرح سؤال أو استفسار</strong><span class="small muted">تصل إجابتك هنا بشكل خاص.</span></div>
          <button class="action secondary compact" id="toggleProfileComment" type="button">طرح سؤال</button>
        </div>
        <form id="profileCommentForm" class="profile-comment-form hidden profile-fold-form">
          <div class="field profile-compact-field"><textarea name="comment" rows="2" maxlength="3000" required placeholder="اكتب سؤالك أو استفسارك…"></textarea></div>
          <div class="page-tools profile-compact-tools"><button class="action compact" type="submit">إرسال</button></div>
          <div class="notice" data-comment-notice aria-live="polite"></div>
        </form>
        ${(profileComments.data || []).length ? `<div class="profile-comment-list">${profileComments.data.map(c => `<article class="profile-comment-item"><p>${esc(c.comment_text || '')}</p><span class="small dim">${c.created_at ? new Date(c.created_at).toLocaleString('ar') : ''}</span>${c.admin_reply ? `<div class="profile-admin-reply"><strong>رد الإدارة</strong><p>${esc(c.admin_reply)}</p><span class="small dim">${c.replied_at ? new Date(c.replied_at).toLocaleString('ar') : ''}</span></div>` : `<div class="small dim">بانتظار الرد.</div>`}</article>`).join('')}</div>` : '<p class="small muted profile-no-comments">لا توجد استفسارات سابقة.</p>'}
      `, 'soft profile-action-panel') : ''}
      <section class="panel">
        <div class="row">
          <h3 class="panel-title">السِجلّ</h3>
          <span class="eyebrow">${achievements.length + (totalShares.data || []).length} إنجاز</span>
        </div>
        ${((totalShares.data || []).length || achievements.length)
          ? `${(totalShares.data || []).map(x => `<div class="achievement achievement-exam" role="button" tabindex="0" data-review-attempt="${esc(x.attempt_id)}"><div><strong>${esc(x.exam_attempts?.weekly_exams?.title || 'نتيجة اختبار')}</strong><div class="small dim">الدرجة الكلية · اضغط لعرض إجابات الاختبار</div>${own ? `<button type="button" class="action secondary compact" data-remove-total-achievement="${esc(x.attempt_id)}">حذف من السجل</button>` : ''}</div><span class="score">${Number(x.exam_attempts?.score || 0).toLocaleString('en-US')}</span></div>`).join('')}` + achievements.map(a => `
              <div class="achievement ${a.achievement_type === 'exam' ? 'achievement-exam' : ''}" ${a.achievement_type === 'exam' ? `role="button" tabindex="0" data-review-attempt="${esc(a.source_id)}"` : ''}>
                <div>
                  <strong>${a.achievement_type === 'challenge' ? `<span class="challenge-medal-mini">${challengeMedal}</span> ` : ''}${a.subject_id ? subjectMark(a.subject_id, 16) : ''} ${esc(a.title)}</strong>
                  <div class="small dim">${esc(a.subtitle || '')}${a.achievement_type === 'challenge' ? ' · تحدٍ' : ''}</div>
                  ${a.achievement_type === 'exam' ? `<div class="small dim">اضغط لعرض إجابات الاختبار</div>${own ? `<button type="button" class="action secondary compact" data-remove-exam-achievement="${esc(a.source_id)}::${esc(a.subject_id)}">حذف من السجل</button>` : ''}` : ''}
                </div>
                <span class="score">${Number(a.score).toLocaleString('en-US')} / ${Number(a.max_score).toLocaleString('en-US')}</span>
              </div>
            `).join('')
          : empty('لم يتم مشاركة أي إنجازات')}
      </section>
    `;

    if (noteIsFresh) {
      const noteChip = $('profileNoteCurrent');
      if (noteChip) {
        let collapseTimer = null;
        const collapseNote = () => {
          noteChip.classList.remove('is-expanded');
          noteChip.setAttribute('aria-expanded', 'false');
        };
        noteChip.onclick = () => {
          const expanded = noteChip.classList.toggle('is-expanded');
          noteChip.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          if (collapseTimer) window.clearTimeout(collapseTimer);
          if (expanded) collapseTimer = window.setTimeout(collapseNote, 4800);
        };
      }
      const expiresIn = Math.max(0, 24 * 60 * 60 * 1000 - (Date.now() - noteUpdatedAt));
      window.setTimeout(async () => {
        const currentNote = $('profileNoteCurrent');
        if (currentNote) currentNote.remove();
        if (own) { const { error } = await db.from('profile_notes').delete().eq('user_id', state.user.id).eq('updated_at', notes.data.updated_at); if (error) console.warn('Could not expire profile note', error); }
      }, expiresIn);
    }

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
      $('toggleProfileNote').onclick = () => {
        const form = $('profileNoteForm');
        form.classList.toggle('hidden');
        $('toggleProfileNote').textContent = form.classList.contains('hidden') ? (note ? 'تعديل' : 'إضافة') : 'إغلاق';
      };
      $('toggleProfileComment').onclick = () => {
        const form = $('profileCommentForm');
        form.classList.toggle('hidden');
        $('toggleProfileComment').textContent = form.classList.contains('hidden') ? 'طرح سؤال' : 'إغلاق';
      };
      $('profileNoteForm').onsubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const button = form.querySelector('button[type="submit"]');
        const notice = $('profileNoteNotice');
        const noteText = $('profileNoteText').value.trim();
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

      body.querySelectorAll('[data-remove-exam-achievement]').forEach(button => {
        button.onclick = async (event) => {
          event.stopPropagation(); if (!confirm('حذف هذا الإنجاز من سجلك؟ لن تُحذف نتيجة الاختبار الأصلية.')) return;
          const [attempt_id, subject_id] = button.dataset.removeExamAchievement.split('::');
          button.disabled = true;
          const { error } = await db.from('exam_achievement_shares').delete().eq('attempt_id', attempt_id).eq('subject_id', subject_id);
          if (error) { button.disabled = false; notify(error.message, 'error'); return; }
          notify('حُذف الإنجاز من السجل.', 'success');
          await renderProfile();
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
    // مراجعة إجابات الاختبار متاحة لأي زائر يفتح السجل؛ العرض فقط دون تعديل.
    body.querySelectorAll('[data-review-attempt]').forEach(button => {
      button.onclick = () => window.dispatchEvent(new CustomEvent('smart-eye-review-attempt', { detail: { attemptId: button.dataset.reviewAttempt } })); if (button.getAttribute('role') === 'button') button.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); button.click(); } };
    });
    if (own) body.querySelectorAll('[data-remove-total-achievement]').forEach(button => { button.onclick = async (event) => { event.stopPropagation(); if (!confirm('حذف إنجاز الدرجة الكلية من سجلك؟ لن تُحذف نتيجة الاختبار الأصلية.')) return; button.disabled=true; const {error}=await db.from('exam_total_achievement_shares').update({show_on_profile:false,updated_at:new Date().toISOString()}).eq('attempt_id',button.dataset.removeTotalAchievement); if(error){button.disabled=false;notify(error.message,'error');return;} notify('حُذف الإنجاز من السجل.','success'); await renderProfile(); }; });
  }

  async function renderLeaders() {
    const body = $('pageBody');
    const [{ data: leaders, error }, { data: shared, error: sharedError }, { data: totalShared, error: totalSharedError }, { data: medalSettings, error: medalError }] = await Promise.all([
      db.from('leaderboard').select('user_id,display_name,total_points,rank_number').order('total_points', { ascending: false }).order('display_name', { ascending: true }).limit(500),
      db.from('leaderboard_shared_exam_achievements').select('user_id,title,subtitle,score,max_score,achieved_at,subject_id').order('achieved_at', { ascending: false }).limit(1000),
      db.from('exam_total_achievement_shares').select('exam_attempts!inner(user_id,score,weekly_exams(title))').eq('show_on_leaderboard',true),
      db.from('site_public_settings').select('setting_key,setting_value').in('setting_key',['medal_first','medal_second','medal_third','challenge_medal'])
    ]);
    if (error) throw error;
    if (sharedError) throw sharedError;
    if (totalSharedError) throw totalSharedError;
    if (medalError) throw medalError;
    const medals = new Map((medalSettings || []).map(x => [x.setting_key, String(x.setting_value || '')]));
    const grouped = new Map();
    (shared || []).forEach(a => {
      if (!grouped.has(a.user_id)) grouped.set(a.user_id, []);
      grouped.get(a.user_id).push(a);
    });
    (totalShared || []).forEach(x => { const a=x.exam_attempts; if(!a?.user_id)return; if(!grouped.has(a.user_id))grouped.set(a.user_id,[]); grouped.get(a.user_id).push({title:a.weekly_exams?.title || 'نتيجة اختبار',subtitle:'الدرجة الكلية',score:a.score,max_score:null,subject_id:null}); });
    body.innerHTML = panel(`
      <h3 class="panel-title">ترتيب الساحة</h3>
      ${(leaders || []).length ? (leaders || []).map(x => `
        <div class="leader-row">
          <span class="leader-rank ${x.rank_number > 0 && x.rank_number <= 3 ? 'top' : ''}">${x.rank_number === 1 ? `<span class="leader-medal-icon">${miniMedal(medals.get('medal_first') || 'rosette')}</span>` : x.rank_number === 2 ? `<span class="leader-medal-icon">${miniMedal(medals.get('medal_second') || 'diamond')}</span>` : x.rank_number === 3 ? `<span class="leader-medal-icon">${miniMedal(medals.get('medal_third') || 'star')}</span>` : ''}<span>#${Number(x.rank_number || 0)}</span></span>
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
