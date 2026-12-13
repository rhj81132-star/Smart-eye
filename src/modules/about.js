import { db } from '../supabase.js';

export function createAboutModule(ctx) {
  const { $, esc } = ctx;

  async function renderAbout() {
    const body = $('pageBody');
    const { data, error } = await db
      .from('user_honorary_roles')
      .select('user_id,label,sort_order')
      .eq('show_on_about', true)
      .order('sort_order');

    if (error) throw error;

    let people = [];
    if (data?.length) {
      const ids = data.map(item => item.user_id);
      const { data: profiles, error: profileError } = await db
        .from('profiles')
        .select('id,display_name')
        .in('id', ids);

      if (profileError) throw profileError;

      const names = new Map((profiles || []).map(profile => [profile.id, profile.display_name]));
      people = data.map(item => ({
        id: item.user_id,
        name: names.get(item.user_id) || 'مستخدم SMART EYE',
        identity: item.label
      }));
    }

    body.innerHTML = `
      <section class="panel about-panel">
        <div class="about-intro-row">
          <a class="identity about-brand" href="#" aria-label="العودة إلى الصفحة الرئيسية">
            <span class="wordmark">SMART <span>EYE</span></span>
            <div class="owl" role="img" aria-label="بومة SMART EYE">
              <img src="/owl.svg" alt="" aria-hidden="true">
            </div>
          </a>
          <div class="about-intro-copy">
            <p class="muted about-intro-text">SMART EYE مساحةٌ معرفية صُمّمت لتجعل التعلّم أكثر تفاعلاً؛ تجمع الأسئلة والتحديات في تجربة واحدة، وتمنح الاجتهاد مساحةً ليظهر أثره.</p>
            <p class="small dim about-intro-detail">من الفكرة إلى تنظيم المحتوى وتجهيز التجربة، يقف خلف هذه المساحة عملٌ متكامل يواصل التطور مع كل أسبوع جديد.</p>
          </div>
        </div>

        <div class="about-people">
          <h3 class="panel-title about-people-title">القائمون على العمل</h3>
          ${people.length ? `
            <div class="about-people-list">
              ${people.map(person => `
                <a class="achievement about-person" href="#profile/${encodeURIComponent(person.id)}" aria-label="فتح الملف الشخصي لـ ${esc(person.name)}">
                  <strong>${esc(person.name)}</strong>
                  <span class="small dim">${esc(person.identity || '')}</span>
                  <span class="about-person-arrow" aria-hidden="true">↗</span>
                </a>
              `).join('')}
            </div>
          ` : '<p class="small dim about-empty">تُضاف الأسماء إلى هذه القائمة من الهويات الشرفية المعتمدة في لوحة الإدارة، ويمكن فتح الملف الشخصي لكل اسم عند ظهوره هنا.</p>'}
        </div>
      </section>
    `;
  }

  return { renderAbout };
}
