/**
 * Switches the current SMART EYE week while compensating if creation fails.
 * The database's partial unique index permits only one current week, so the
 * previous row must be archived before the new row can be inserted.
 */
export async function switchCurrentWeek(db, { nextWeekNumber, currentWeek, userId }) {
  if (!Number.isInteger(nextWeekNumber) || nextWeekNumber < 1) {
    throw new Error('رقم الأسبوع غير صالح.');
  }
  if (!userId) throw new Error('تعذّر تحديد حساب الإدارة.');
  if (currentWeek && nextWeekNumber === currentWeek.week_number) {
    throw new Error('هذا الأسبوع هو الأسبوع الحالي بالفعل.');
  }

  let archived = false;
  if (currentWeek) {
    const { data, error } = await db
      .from('site_weeks')
      .update({ status: 'archived', ended_at: new Date().toISOString() })
      .eq('week_number', currentWeek.week_number)
      .eq('status', 'current')
      .select('week_number')
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('تعذّر أرشفة الأسبوع الحالي؛ لم يتم تغيير الدورة.');
    archived = true;
  }

  const { error: insertError } = await db.from('site_weeks').insert({
    week_number: nextWeekNumber,
    status: 'current',
    created_by: userId,
  });

  if (insertError) {
    if (archived) {
      const { error: restoreError } = await db
        .from('site_weeks')
        .update({ status: 'current', ended_at: null })
        .eq('week_number', currentWeek.week_number);

      if (restoreError) {
        throw new Error(
          `${insertError.message} كما تعذّر استرجاع الأسبوع السابق: ${restoreError.message}`,
        );
      }
    }
    throw insertError;
  }

  return { week_number: nextWeekNumber };
}
 
