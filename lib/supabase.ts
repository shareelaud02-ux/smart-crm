import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-id')
);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
);

export type SegmentKey = 'VIP' | 'old' | 'new' | 'inactive';
export type StatusKey = 'new' | 'contacted' | 'quoted' | 'won' | 'followup';

export interface CrmUser {
  id: string;
  name: string;
  username: string;
  password_hash?: string;
  role: 'مدير' | 'مبيعات' | string;
  is_active?: boolean;
  created_at?: string;
}

export interface CrmOrder {
  id: string;
  customer_id: string;
  items: string;
  total: number;
  paid: number;
  order_date: string;
  created_by: string;
  created_at?: string;
}

export interface CrmQuoteItem {
  name: string;
  qty: number;
  price: number;
}

export interface CrmQuote {
  id: string;
  customer_id: string;
  items: CrmQuoteItem[];
  total: number;
  validity_days: number;
  quote_date: string;
  created_by: string;
  created_at?: string;
}

export interface CrmActivity {
  id: string;
  customer_id: string;
  author: string;
  text: string;
  activity_date: string;
  created_at?: string;
}

export interface CrmCustomer {
  id: string;
  name: string;
  phone: string;
  whatsapp?: string | null;
  city?: string;
  source?: string;
  segment: SegmentKey;
  status: StatusKey;
  owner_name?: string;
  next_follow_up?: string | null;
  notes?: string;
  created_at?: string;
  updated_at?: string;
  orders?: CrmOrder[];
  quotes?: CrmQuote[];
  activities?: CrmActivity[];
}

export async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizePhone(phone: string): string {
  return String(phone || '').replace(/[^\d]/g, '');
}

export function formatWaNumber(phone: string): string {
  let p = normalizePhone(phone);
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('01') && p.length === 11) return '2' + p; // مصر
  if (p.startsWith('05') && p.length === 10) return '966' + p.slice(1); // السعودية
  if (p.startsWith('5') && p.length === 9) return '966' + p; // السعودية بدون 0
  return p;
}

export function formatMoney(val: number): string {
  return Number(val || 0).toLocaleString('ar-EG') + ' ج.م';
}
