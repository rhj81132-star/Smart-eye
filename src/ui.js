export const $ = (id) => document.getElementById(id);

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[char]));

export const panel = (html, extra = '') => `<section class="panel ${extra}">${html}</section>`;
export const empty = (message) => `<div class="empty">${esc(message)}</div>`;
