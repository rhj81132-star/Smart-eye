import { createClient } from '@supabase/supabase-js';

// ضع بيانات مشروعك في ملف .env المحلي، ولا تضع مفاتيح service_role هنا.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('SMART EYE: أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY في ملف .env');
}

export const db = createClient(SUPABASE_URL || 'https://example.supabase.co', SUPABASE_KEY || 'missing-publishable-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

