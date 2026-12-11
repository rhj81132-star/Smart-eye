import { db } from '../supabase.js';

export function createAboutModule(ctx) {
  const { $, esc, panel } = ctx;
  const { state } = ctx;
async function renderAbout() { const body = $('pageBody'); const { data, error } = await db.from('user_honorary_roles').select('user_id,label,sort_order').eq('show_on_about', true).order('sort_order'); if (error)
    throw error; let html = `<section class="panel"><p class="muted" style="line-height:2">وراء هذا العمل فريقٌ جمع بين التخطيط والتطوير، ليُخرج SMART EYE إلى حيّز التنفيذ.</p><a class="identity about-brand" href="#" aria-label="العودة إلى الصفحة الرئيسية" style="margin-top:28px"><span class="wordmark">SMART <span>EYE</span></span><div class="owl" role="img" aria-label="بومة SMART EYE"><img src="/owl.svg" alt="" aria-hidden="true"></div></a></section>`; if (data?.length) {
    const ids = data.map(x => x.user_id);
    const { data: ps, error: pe } = await db.from('profiles').select('id,display_name').in('id', ids);
    if (pe)
        throw pe;
    const map = new Map((ps || []).map(p => [p.id, p.display_name]));
    html += panel(`<h3 class="panel-title">القائمون على العمل</h3>${data.map(x => `<div class="achievement"><strong>${esc(map.get(x.user_id) || '')}</strong><span class="small dim">${esc(x.label)}</span></div>`).join('')}`);
} body.innerHTML = html; }

  return { renderAbout };
}
 
