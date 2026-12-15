// بيانات ثابتة للمواد ومجموعاتها ونصوص الصفحات
export const groups = [{key:'basic',name:'المواد الأساسية',points:20,subjects:['islamic','arabic','math','english']},{key:'literary',name:'المواد الأدبية',points:15,subjects:['national','entrepreneurship','history','geography','art']},{key:'scientific',name:'المواد العلمية',points:25,subjects:['physics','chemistry','biology','engineering','ict']}];
export const groupNames = {basic:'الأساسية',literary:'الأدبية',scientific:'العلمية'};
export const subjectMarks = {
  islamic:'<path d="M12 3v18M5 8h14M7 8l-2 4h4L7 8Zm10 0-2 4h4l-2-4ZM7 16h10"/>',
  arabic:'<path d="M5 7h14M5 12h9M5 17h6M18 15c0 2-1 3-3 3"/>',
  math:'<path d="M5 7h14M12 3v18M6 17l12-10"/>',
  english:'<path d="M6 19 12 5l6 14M8.5 14h7"/>',
  national:'<path d="M4 7h16M6 7v12h12V7M9 11h6M9 15h6"/>',
  entrepreneurship:'<path d="M4 19h16M6 16l4-5 3 2 5-7M15 6h3v3"/>',
  history:'<path d="M4 7h16M6 7v12h12V7M9 11h6M9 15h3"/>',
  geography:'<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
  art:'<path d="M12 4a8 8 0 1 0 0 16h1.2a1.8 1.8 0 0 0 1.3-3c-.8-.9-.2-2.2 1-2.2H17a3 3 0 0 0 3-3A8 8 0 0 0 12 4Z"/><circle cx="8" cy="10" r=".8"/><circle cx="12" cy="8" r=".8"/><circle cx="16" cy="10" r=".8"/>',
  physics:'<ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="1"/>',
  chemistry:'<path d="M9 4h6M10 4v6l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V4M7 16h10"/>',
  biology:'<path d="M19 5C9 5 5 9 5 15c0 3 2 5 5 5 6 0 9-6 9-15Z M4 20c3-5 7-8 12-11"/>',
  engineering:'<path d="M5 5h14v14H5zM9 9h6v6H9zM2 12h3M19 12h3M12 2v3M12 19v3"/>',
  ict:'<rect x="4" y="5" width="16" height="12" rx="1"/><path d="M9 21h6M12 17v4M8 9h8M8 13h5"/>'
};
export const subjectMark = (id, size=18) => `<span class="subject-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${subjectMarks[id] || '<circle cx="12" cy="12" r="8"/>'}</svg></span>`;
export const subjectLabel = (subject, size=18) => `${subjectMark(subject?.id, size)}<span>${String(subject?.name_ar || subject?.id || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</span>`;

export const pages = {archive:['الأرشيف الأسبوعي','سجلّ الأسابيع السابقة وما نُشر فيها من محتويات واختبارات وتحديات.'],profile:['الملف الشخصي','مساحتك الخاصة في الساحة؛ ملفّك وهويتك وسجلّ إنجازاتك.'],questions:['الأسئلة','أسئلةٌ تُمحّص الحصيلة، وتكشف دقّة المعرفة وسرعة البديهة، وتُترجم الإجابات إلى نقاطٍ تُضاف إلى رصيد المنافسة.'],challenges:['التحديات','ميادينٌ للمنافسة تتجاوز حدود المألوف، ولكلّ إنجازٍ نقاطه.'],'challenge-results':['نتائج التحدي','النتائج المعتمدة ومشاركات المتنافسين.'],content:['المحتويات','حيث تُعرّف المجالات التي تتوزّع عليها الأسئلة والتحديات؛ ثلاث ميادين، تتنوّع فيها المعارف وتتعدّد وجوه الاختبار.'],leaders:['المتصدّرون','حيث تُرصد حصيلة المنافسة وتُرتّب المراتب وفق ما حُصد من نقاط؛ أسماءٌ تتقدّم، وفوارقُ تُحسم، وصدارةٌ لا تُنال إلا بالجدارة.'],about:['وراء هذا العمل','وراء هذا العمل فريقٌ جمع بين التخطيط والتطوير، ليُخرج SMART EYE إلى حيّز التنفيذ.'],admins:['لوحة الإدارة','مساحة العمل المخصصة للفريق المخوّل.']};
