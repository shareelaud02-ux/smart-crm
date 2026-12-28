import { createClient } from '@supabase/supabase-js';

export function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return createClient(url, key, { auth: { persistSession: false } });
}

export function normalizeWaPhone(phone: string): string {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('01') && digits.length === 11) return '2' + digits; // Egypt mobile
  if (digits.startsWith('05') && digits.length === 10) return '966' + digits.slice(1); // KSA mobile
  return digits;
}
