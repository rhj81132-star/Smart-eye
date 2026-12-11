import { db } from '../supabase.js';

export function createProfileModule(ctx) {
  const { $, esc, panel, empty, formatPoints, notify, updateHomeProfile } = ctx;
  const { state } = ctx;
async function renderProfile(profileId) {
    const own = !profileId || profileId === state.user?.id;
    const id = own ? state.user?.id : profileId;
    const body = $('pageBody');
    if (!id) {
        body.innerHTML = empty('أنشئ حسابك لعرض ملفك الشخصي.');
        return;
    }
    let p = own ? state.profile : (await db.from('profiles').select('id,display_name,bio,avatar_path,created_at').eq('id', id).maybeSingle()).data;
    if (!p) {
        if (own) {
            body.innerHTML = panel(`<div class="eyebrow">YOUR IDENTITY</div><h3 class="panel-title">أنشئ حسابك الشخصي</h3><p class="small muted">اختر اسمك الظاهر في الساحة. النبذة اختيارية ويمكن تعديل بياناتك لاحقًا.</p><form id="createProfileForm"><div class="field"><label>الاسم</label><input id="createProfileName" maxlength="70" required placeholder="الاسم الذي سيظهر للمشاركين"></div><div class="field"><label>نبذة شخصية — اختيارية</label><textarea id="createProfileBio" maxlength="500"></textarea></div><button class="action">إنشاء الحساب</button><div class="notice" id="createProfileNotice"></div></form>`);
            $('createProfileForm').onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; try {
                const { data, error } = await db.from('profiles').insert({ id: state.user.id, display_name: $('createProfileName').value.trim(), bio: $('createProfileBio').value.trim() }).select().single();
                if (error)
                    throw error;
                state.profile = data;
                updateHomeProfile();
                notify('تم إنشاء حسابك الشخصي.', 'success');
                renderProfile();
            }
            catch (err) {
                $('createProfileNotice').textContent = err.message;
                $('createProfileNotice').className = 'notice error';
            }
            finally {
                b.disabled = false;
            } };
            return;
        }
        body.innerHTML = empty('هذا الملف الشخصي غير متاح.');
        return;
    }
    const [hon, notes, ach, lb] = await Promise.all([db.from('user_honorary_roles').select('label').eq('user_id', id).maybeSingle(), db.from('profile_notes').select('note_text').eq('user_id', id).maybeSingle(), db.from('profile_achievements').select('*').eq('user_id', id).order('achieved_at', { ascending: false }), db.from('leaderboard').select('rank_number,total_points').eq('user_id', id).maybeSingle()]);
    const rank = lb.data?.rank_number || 0;
    const note = notes.data?.note_text || '';
    const honor = hon.data?.label || '';
    const achievements = ach.data || [];
    body.innerHTML = `${note ? panel(`<div class="eyebrow">ملاحظة</div><p class="muted" style="line-height:2;margin:8px 0 0">${esc(note)}</p>`, 'soft') : ''}${panel(`<div class="identity"><div class="avatar">${esc((p.display_name || 'S').trim().charAt(0))}</div><div><h2>${esc(p.display_name)}</h2><p><span class="rank">#${rank}</span>${honor ? ` <span class="dim">·</span> ${esc(honor)}` : ''}</p></div></div><div class="bio-view">${esc(p.bio || 'لم يضف نبذة شخصية بعد.')}</div>${own ? `<div class="page-tools"><button class="action secondary" id="editProfileToggle">تعديل الملف</button></div><form id="editProfileForm" class="hidden" style="margin-top:22px"><div class="field"><label>الاسم</label><input id="profileName" maxlength="70" required value="${esc(p.display_name)}"></div><div class="field"><label>النبذة</label><textarea id="profileBio" maxlength="500">${esc(p.bio || '')}</textarea></div><button class="action">حفظ التعديلات</button><div class="notice" id="profileFormNotice"></div></form>` : ''}`)}<section class="panel"><div class="row"><h3 class="panel-title">السِجلّ</h3><span class="eyebrow">${achievements.length} إنجاز</span></div>${achievements.length ? achievements.map(a => `<div class="achievement"><div><strong>${esc(a.title)}</strong><div class="small dim">${esc(a.subtitle || '')}${a.achievement_type === 'challenge' ? ' · تحدٍ' : ''}</div></div><span class="score">${Number(a.score).toLocaleString('en-US')} / ${Number(a.max_score).toLocaleString('en-US')}</span></div>`).join('') : empty('لم يتم مشاركة أي إنجازات')}</section>`;
    if (own) {
        $('editProfileToggle').onclick = () => $('editProfileForm').classList.toggle('hidden');
        $('editProfileForm').onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; try {
            const { data, error } = await db.from('profiles').update({ display_name: $('profileName').value.trim(), bio: $('profileBio').value.trim() }).eq('id', state.user.id).select().single();
            if (error)
                throw error;
            state.profile = data;
            updateHomeProfile();
            renderProfile();
            notify('تم حفظ الملف الشخصي.', 'success');
        }
        catch (err) {
            $('profileFormNotice').textContent = err.message;
        }
        finally {
            b.disabled = false;
        } };
    }
}

async function renderLeaders() { const body = $('pageBody'); const { data, error } = await db.from('leaderboard').select('user_id,display_name,total_points,rank_number').order('total_points', { ascending: false }).limit(100); if (error)
    throw error; body.innerHTML = panel(`<h3 class="panel-title">ترتيب الساحة</h3>${(data || []).length ? (data || []).map(x => `<div class="leader-row"><span class="leader-rank ${x.rank_number <= 3 && x.rank_number > 0 ? 'top' : ''}">#${x.rank_number}</span><button class="leader-name" data-profile="${x.user_id}">${esc(x.display_name)}</button><span class="leader-points">${formatPoints(x.total_points)}</span></div>`).join('') : empty('لا توجد نتائج منشورة حتى الآن.')}`); body.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => location.hash = 'profile/' + b.dataset.profile); }

  return { renderProfile, renderLeaders };
}
