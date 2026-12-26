# Smart CRM — نظام إدارة العملاء والمبيعات

مشروع متكامل لإدارة العملاء، الأوردرات والمدفوعات، عروض الأسعار، مسار البيع (Pipeline)، ورسائل واتساب، مبني بـ **Next.js 14 + Supabase + Tailwind CSS** مع دعم كامل للغة العربية (RTL) وتسجيل دخول بـ **Username & Password**.

## حساب الدخول الافتراضي (الإدارة فقط)
- **Username:** `admin`
- **Password:** `admin1234`

> لا توجد أي حسابات أخرى مضافة مسبقاً — يمكنك إنشاء باقي حسابات الموظفين من تبويب **الحسابات** داخل النظام، وتغيير كلمة مرور الإدارة فوراً بعد أول دخول.

## خطوات التشغيل (Supabase + GitHub + Vercel)

### 1. قاعدة البيانات (Supabase)
1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com) باسم `smart-crm`.
2. افتح **SQL Editor** والصق كامل محتوى ملف `supabase_schema.sql` ثم اضغط **Run**.
3. من **Project Settings → API** انسخ:
   - `Project URL`
   - `anon / public key`

### 2. رفع الكود على GitHub
1. فك ضغط `smart-crm.zip`.
2. أنشئ Repository جديد على GitHub باسم `smart-crm` وارفع الملفات.

### 3. النشر على Vercel
1. ادخل على [Vercel](https://vercel.com) → **Add New Project** → اختر `smart-crm`.
2. في **Environment Variables** أضف:
   - `NEXT_PUBLIC_SUPABASE_URL` = رابط مشروع Supabase
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = مفتاح anon العام
3. اضغط **Deploy**.
