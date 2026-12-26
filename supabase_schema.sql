-- =========================================================================
-- Smart CRM — نظام إدارة العملاء والمبيعات
-- Supabase Full Database Schema
-- ملاحظة: يحتوي هذا الملف على حساب الإدارة فقط (admin) بدون أي حسابات أخرى.
-- =========================================================================

-- 1. جدول حسابات المستخدمين (Users)
CREATE TABLE IF NOT EXISTS crm_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'مبيعات', -- 'مدير' | 'مبيعات'
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. جدول العملاء (Customers)
CREATE TABLE IF NOT EXISTS crm_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  whatsapp TEXT,
  city TEXT DEFAULT '',
  source TEXT DEFAULT 'واتساب',
  segment TEXT NOT NULL DEFAULT 'new', -- VIP, old, new, inactive
  status TEXT NOT NULL DEFAULT 'new',  -- new, contacted, quoted, won, followup
  owner_name TEXT DEFAULT 'الإدارة',
  next_follow_up DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. جدول الأوردرات والمدفوعات (Orders)
CREATE TABLE IF NOT EXISTS crm_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES crm_customers(id) ON DELETE CASCADE,
  items TEXT NOT NULL,
  total NUMERIC NOT NULL DEFAULT 0,
  paid NUMERIC NOT NULL DEFAULT 0,
  order_date DATE DEFAULT CURRENT_DATE,
  created_by TEXT DEFAULT 'الإدارة',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. جدول عروض الأسعار (Quotes)
CREATE TABLE IF NOT EXISTS crm_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES crm_customers(id) ON DELETE CASCADE,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total NUMERIC NOT NULL DEFAULT 0,
  validity_days INTEGER NOT NULL DEFAULT 7,
  quote_date DATE DEFAULT CURRENT_DATE,
  created_by TEXT DEFAULT 'الإدارة',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. جدول سجل المتابعات والملاحظات (Activities)
CREATE TABLE IF NOT EXISTS crm_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES crm_customers(id) ON DELETE CASCADE,
  author TEXT DEFAULT 'الإدارة',
  text TEXT NOT NULL,
  activity_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- الفهارس لتسريع البحث
CREATE INDEX IF NOT EXISTS idx_crm_users_username ON crm_users(username);
CREATE INDEX IF NOT EXISTS idx_crm_customers_phone ON crm_customers(phone);
CREATE INDEX IF NOT EXISTS idx_crm_customers_segment ON crm_customers(segment);
CREATE INDEX IF NOT EXISTS idx_crm_customers_status ON crm_customers(status);
CREATE INDEX IF NOT EXISTS idx_crm_orders_customer ON crm_orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_crm_quotes_customer ON crm_quotes(customer_id);
CREATE INDEX IF NOT EXISTS idx_crm_activities_customer ON crm_activities(customer_id);

-- تفعيل سياسات الأمان (RLS)
ALTER TABLE crm_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all on crm_users" ON crm_users;
CREATE POLICY "Allow all on crm_users" ON crm_users FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on crm_customers" ON crm_customers;
CREATE POLICY "Allow all on crm_customers" ON crm_customers FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on crm_orders" ON crm_orders;
CREATE POLICY "Allow all on crm_orders" ON crm_orders FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on crm_quotes" ON crm_quotes;
CREATE POLICY "Allow all on crm_quotes" ON crm_quotes FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on crm_activities" ON crm_activities;
CREATE POLICY "Allow all on crm_activities" ON crm_activities FOR ALL TO public USING (true) WITH CHECK (true);

-- حساب الإدارة فقط (يمكنك تغيير كلمة المرور فوراً من تبويب الإعدادات بعد أول دخول)
-- Username: admin
-- Password: admin1234
INSERT INTO crm_users (name, username, password_hash, role, is_active)
VALUES ('الإدارة', 'admin', 'ac9689e2272427085e35b9d3e3e8bed88cb3434828b43b86fc0596cad4c6e270', 'مدير', true)
ON CONFLICT (username) DO NOTHING;
