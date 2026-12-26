'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  supabase,
  isSupabaseConfigured,
  sha256,
  normalizePhone,
  formatWaNumber,
  formatMoney,
  CrmUser,
  CrmCustomer,
  CrmQuoteItem,
  SegmentKey,
  StatusKey,
} from '@/lib/supabase';
import {
  Users,
  UserPlus,
  Search,
  Upload,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Eye,
  Pencil,
  Trash2,
  Star,
  UserX,
  Wallet,
  LogOut,
  Plus,
  X,
  Copy,
  Send,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

const SEGMENTS: Record<SegmentKey, { label: string; cls: string }> = {
  VIP: { label: 'VIP مميز', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  old: { label: 'عميل قديم', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  new: { label: 'عميل جديد', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  inactive: { label: 'متوقف', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
};

const STATUSES: Record<StatusKey, { label: string; cls: string; bar: string }> = {
  new: { label: 'جديد', cls: 'bg-slate-100 text-slate-700', bar: 'bg-slate-400' },
  contacted: { label: 'تم التواصل', cls: 'bg-blue-100 text-blue-700', bar: 'bg-blue-500' },
  quoted: { label: 'عرض سعر', cls: 'bg-violet-100 text-violet-700', bar: 'bg-violet-500' },
  won: { label: 'تم الشراء', cls: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-500' },
  followup: { label: 'متابعة لاحقة', cls: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
};

const SESSION_KEY = 'smart_crm_session_user';

export default function CrmAppPage() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<CrmUser | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [tab, setTab] = useState<'dashboard' | 'customers' | 'pipeline' | 'quotes' | 'campaigns' | 'settings'>('dashboard');
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' | 'warn' } | null>(null);

  const [users, setUsers] = useState<CrmUser[]>([]);
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [filterSeg, setFilterSeg] = useState<'all' | SegmentKey>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | StatusKey>('all');
  const [filterOwner, setFilterOwner] = useState('all');

  // Add/Edit Customer Modal
  const [showCustModal, setShowCustModal] = useState(false);
  const [editCustId, setEditCustId] = useState<string | null>(null);
  const [dupWarning, setDupWarning] = useState('');
  const [custForm, setCustForm] = useState({
    name: '',
    phone: '',
    whatsapp: '',
    city: '',
    source: 'واتساب',
    segment: 'new' as SegmentKey,
    status: 'new' as StatusKey,
    owner_name: 'الإدارة',
    next_follow_up: '',
    notes: '',
  });

  // Profile Modal
  const [profileId, setProfileId] = useState<string | null>(null);
  const [ordItems, setOrdItems] = useState('');
  const [ordTotal, setOrdTotal] = useState('');
  const [ordPaid, setOrdPaid] = useState('');
  const [noteText, setNoteText] = useState('');

  // Quote Builder
  const [quoteCustomerId, setQuoteCustomerId] = useState('');
  const [quoteValidity, setQuoteValidity] = useState(7);
  const [quoteItems, setQuoteItems] = useState<CrmQuoteItem[]>([{ name: '', qty: 1, price: 0 }]);

  // Campaigns
  const [campSeg, setCampSeg] = useState<'all' | SegmentKey>('inactive');
  const [campMsg, setCampMsg] = useState(
    'أهلاً يا أستاذ {name}، وحشتنا! بنفكرك إن عندنا عروض جديدة ومميزة الأسبوع ده لعملائنا. لو محتاج أي طلب أو عرض سعر ابعتلنا هنا وهنكون معاك فوراً.'
  );

  // Settings - Add User
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'مبيعات' | 'مدير'>('مبيعات');

  // Change Password Modal
  const [pwUser, setPwUser] = useState<CrmUser | null>(null);
  const [pwNewValue, setPwNewValue] = useState('');

  const notify = (msg: string, tone: 'ok' | 'err' | 'warn' = 'ok') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) setCurrentUser(JSON.parse(raw));
    } catch {}
    setAuthReady(true);
  }, []);

  const fetchAllData = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoadingData(true);
    try {
      const [uRes, cRes, oRes, qRes, aRes] = await Promise.all([
        supabase.from('crm_users').select('id,name,username,role,is_active,created_at').order('created_at', { ascending: true }),
        supabase.from('crm_customers').select('*').order('created_at', { ascending: false }),
        supabase.from('crm_orders').select('*').order('order_date', { ascending: false }),
        supabase.from('crm_quotes').select('*').order('quote_date', { ascending: false }),
        supabase.from('crm_activities').select('*').order('created_at', { ascending: false }),
      ]);

      if (uRes.data) setUsers(uRes.data as CrmUser[]);

      const ordersByCust = new Map<string, any[]>();
      (oRes.data || []).forEach((o) => {
        const arr = ordersByCust.get(o.customer_id) || [];
        arr.push(o);
        ordersByCust.set(o.customer_id, arr);
      });

      const quotesByCust = new Map<string, any[]>();
      (qRes.data || []).forEach((q) => {
        const arr = quotesByCust.get(q.customer_id) || [];
        arr.push(q);
        quotesByCust.set(q.customer_id, arr);
      });

      const actsByCust = new Map<string, any[]>();
      (aRes.data || []).forEach((a) => {
        const arr = actsByCust.get(a.customer_id) || [];
        arr.push(a);
        actsByCust.set(a.customer_id, arr);
      });

      const merged = ((cRes.data || []) as CrmCustomer[]).map((c) => ({
        ...c,
        orders: ordersByCust.get(c.id) || [],
        quotes: quotesByCust.get(c.id) || [],
        activities: actsByCust.get(c.id) || [],
      }));

      setCustomers(merged);
      if (merged.length && !quoteCustomerId) {
        setQuoteCustomerId(merged[0].id);
      }
    } catch (err) {
      notify('تعذر تحميل البيانات من Supabase', 'err');
    } finally {
      setLoadingData(false);
    }
  }, [quoteCustomerId]);

  useEffect(() => {
    if (currentUser) fetchAllData();
  }, [currentUser, fetchAllData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    if (!isSupabaseConfigured) {
      setLoginError('يرجى ربط متغيرات البيئة NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY في Vercel أولاً.');
      return;
    }
    setLoginLoading(true);
    try {
      const uname = loginUsername.trim().toLowerCase();
      const hashed = await sha256(loginPassword);
      const { data, error } = await supabase
        .from('crm_users')
        .select('id,name,username,role,is_active,password_hash')
        .eq('username', uname)
        .maybeSingle();

      if (error || !data || data.password_hash !== hashed || data.is_active === false) {
        setLoginError('اسم المستخدم أو كلمة المرور غير صحيحة.');
        return;
      }
      const userObj: CrmUser = {
        id: data.id,
        name: data.name,
        username: data.username,
        role: data.role,
        is_active: data.is_active,
      };
      setCurrentUser(userObj);
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(userObj));
      } catch {}
      setLoginPassword('');
    } catch {
      setLoginError('حدث خطأ أثناء تسجيل الدخول.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
  };

  const getCustomerTotals = (c: CrmCustomer) => {
    const orders = c.orders || [];
    const total = orders.reduce((s, o) => s + Number(o.total || 0), 0);
    const paid = orders.reduce((s, o) => s + Number(o.paid || 0), 0);
    return { total, paid, due: Math.max(0, total - paid) };
  };

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filterSeg !== 'all' && c.segment !== filterSeg) return false;
      if (filterStatus !== 'all' && c.status !== filterStatus) return false;
      if (filterOwner !== 'all' && (c.owner_name || '') !== filterOwner) return false;
      if (q) {
        const hay = `${c.name} ${c.phone} ${c.city || ''} ${c.source || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [customers, search, filterSeg, filterStatus, filterOwner]);

  const activeProfile = useMemo(() => customers.find((c) => c.id === profileId) || null, [customers, profileId]);

  const dashboardStats = useMemo(() => {
    let paid = 0;
    let due = 0;
    customers.forEach((c) => {
      const t = getCustomerTotals(c);
      paid += t.paid;
      due += t.due;
    });
    return {
      total: customers.length,
      vip: customers.filter((c) => c.segment === 'VIP').length,
      inactive: customers.filter((c) => c.segment === 'inactive').length,
      paid,
      due,
    };
  }, [customers]);

  const openAddCustomer = () => {
    setEditCustId(null);
    setDupWarning('');
    setCustForm({
      name: '',
      phone: '',
      whatsapp: '',
      city: '',
      source: 'واتساب',
      segment: 'new',
      status: 'new',
      owner_name: currentUser?.name || 'الإدارة',
      next_follow_up: '',
      notes: '',
    });
    setShowCustModal(true);
  };

  const openEditCustomer = (c: CrmCustomer) => {
    setEditCustId(c.id);
    setDupWarning('');
    setCustForm({
      name: c.name,
      phone: c.phone,
      whatsapp: c.whatsapp || '',
      city: c.city || '',
      source: c.source || 'واتساب',
      segment: c.segment,
      status: c.status,
      owner_name: c.owner_name || currentUser?.name || 'الإدارة',
      next_follow_up: c.next_follow_up || '',
      notes: c.notes || '',
    });
    setShowCustModal(true);
  };

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizePhone(custForm.phone);
    const dup = customers.find((c) => normalizePhone(c.phone) === norm && c.id !== editCustId);
    if (dup) {
      setDupWarning(`رقم الموبايل مسجل بالفعل باسم "${dup.name}". ممنوع تكرار الأرقام!`);
      return;
    }

    const payload = {
      name: custForm.name.trim(),
      phone: custForm.phone.trim(),
      whatsapp: custForm.whatsapp.trim() || custForm.phone.trim(),
      city: custForm.city.trim(),
      source: custForm.source,
      segment: custForm.segment,
      status: custForm.status,
      owner_name: custForm.owner_name,
      next_follow_up: custForm.next_follow_up || null,
      notes: custForm.notes.trim(),
      updated_at: new Date().toISOString(),
    };

    if (editCustId) {
      const { error } = await supabase.from('crm_customers').update(payload).eq('id', editCustId);
      if (error) {
        notify('حدث خطأ أثناء التحديث', 'err');
        return;
      }
      notify('تم تحديث بيانات العميل');
    } else {
      const { data, error } = await supabase.from('crm_customers').insert(payload).select().single();
      if (error) {
        setDupWarning('تعذر الحفظ — تأكد إن رقم الموبايل غير مكرر.');
        return;
      }
      if (data && payload.notes) {
        await supabase.from('crm_activities').insert({
          customer_id: data.id,
          author: currentUser?.name || 'الإدارة',
          text: payload.notes,
        });
      }
      notify('تم تسجيل العميل الجديد بنجاح');
    }

    setShowCustModal(false);
    await fetchAllData();
  };

  const deleteCustomer = async (id: string) => {
    const { error } = await supabase.from('crm_customers').delete().eq('id', id);
    if (error) {
      notify('تعذر حذف العميل', 'err');
      return;
    }
    if (profileId === id) setProfileId(null);
    notify('تم حذف العميل');
    await fetchAllData();
  };

  const moveStage = async (id: string, status: StatusKey) => {
    await supabase.from('crm_customers').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    await supabase.from('crm_activities').insert({
      customer_id: id,
      author: currentUser?.name || 'الإدارة',
      text: `تم نقل حالة العميل إلى: ${STATUSES[status].label}`,
    });
    notify('تم تحديث المرحلة');
    await fetchAllData();
  };

  const addOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;
    const total = Number(ordTotal || 0);
    const paid = Number(ordPaid || 0);
    const { error } = await supabase.from('crm_orders').insert({
      customer_id: activeProfile.id,
      items: ordItems.trim(),
      total,
      paid,
      created_by: currentUser?.name || 'الإدارة',
    });
    if (error) {
      notify('تعذر تسجيل الأوردر', 'err');
      return;
    }
    await supabase
      .from('crm_customers')
      .update({ status: 'won', segment: activeProfile.segment === 'inactive' ? 'old' : activeProfile.segment })
      .eq('id', activeProfile.id);
    await supabase.from('crm_activities').insert({
      customer_id: activeProfile.id,
      author: currentUser?.name || 'الإدارة',
      text: `تم تسجيل أوردر "${ordItems.trim()}" بقيمة ${formatMoney(total)} (المدفوع: ${formatMoney(paid)}).`,
    });
    setOrdItems('');
    setOrdTotal('');
    setOrdPaid('');
    notify('تم تسجيل الأوردر بنجاح');
    await fetchAllData();
  };

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !noteText.trim()) return;
    await supabase.from('crm_activities').insert({
      customer_id: activeProfile.id,
      author: currentUser?.name || 'الإدارة',
      text: noteText.trim(),
    });
    setNoteText('');
    notify('تمت إضافة الملاحظة');
    await fetchAllData();
  };

  const quoteTotal = useMemo(
    () => quoteItems.reduce((s, it) => s + Number(it.qty || 0) * Number(it.price || 0), 0),
    [quoteItems]
  );

  const saveQuote = async () => {
    const valid = quoteItems.filter((i) => i.name.trim());
    if (!quoteCustomerId || !valid.length) {
      notify('اختر العميل وأضف بنداً واحداً على الأقل', 'warn');
      return;
    }
    const { error } = await supabase.from('crm_quotes').insert({
      customer_id: quoteCustomerId,
      items: valid,
      total: quoteTotal,
      validity_days: quoteValidity,
      created_by: currentUser?.name || 'الإدارة',
    });
    if (error) {
      notify('تعذر حفظ عرض السعر', 'err');
      return;
    }
    await supabase.from('crm_customers').update({ status: 'quoted' }).eq('id', quoteCustomerId);
    await supabase.from('crm_activities').insert({
      customer_id: quoteCustomerId,
      author: currentUser?.name || 'الإدارة',
      text: `تم إنشاء عرض سعر بقيمة ${formatMoney(quoteTotal)}.`,
    });
    notify('تم حفظ عرض السعر');
    await fetchAllData();
  };

  const sendQuoteWhatsapp = () => {
    const c = customers.find((x) => x.id === quoteCustomerId);
    const valid = quoteItems.filter((i) => i.name.trim());
    if (!c || !valid.length) {
      notify('اختر العميل وأضف بنداً واحداً على الأقل', 'warn');
      return;
    }
    const lines = valid.map((it) => `- ${it.name}: ${it.qty} × ${it.price} = ${it.qty * it.price} ج.م`).join('\n');
    const text = `عرض سعر خاص لـ أ/ ${c.name}\n\n${lines}\n\nالإجمالي: ${quoteTotal} ج.م\nالعرض ساري لمدة ${quoteValidity} أيام.`;
    window.open(`https://wa.me/${formatWaNumber(c.whatsapp || c.phone)}?text=${encodeURIComponent(text)}`, '_blank');
  };

  const downloadCsv = (filename: string, rows: (string | number)[][]) => {
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
    const existingPhones = new Set(customers.map((c) => normalizePhone(c.phone)));
    const batch: any[] = [];
    let skipped = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((s) => s.replace(/^"|"$/g, '').trim());
      const [name, phone, city, segment, status, source, notes] = cols;
      if (!name || !phone) continue;
      const norm = normalizePhone(phone);
      if (existingPhones.has(norm)) {
        skipped++;
        continue;
      }
      existingPhones.add(norm);
      batch.push({
        name,
        phone,
        whatsapp: phone,
        city: city || '',
        segment: segment && segment in SEGMENTS ? segment : 'old',
        status: status && status in STATUSES ? status : 'new',
        source: source || 'استيراد CSV',
        owner_name: currentUser?.name || 'الإدارة',
        notes: notes || '',
      });
    }

    if (batch.length) {
      await supabase.from('crm_customers').insert(batch);
      await fetchAllData();
    }
    notify(`تم استيراد ${batch.length} عميل (وتجاهل ${skipped} رقم مكرر)`);
    e.target.value = '';
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newUserName.trim();
    const username = newUserUsername.trim().toLowerCase().replace(/\s+/g, '');
    if (!name || !username || !newUserPassword) return;
    const password_hash = await sha256(newUserPassword);
    const { error } = await supabase.from('crm_users').insert({
      name,
      username,
      password_hash,
      role: newUserRole,
      is_active: true,
    });
    if (error) {
      notify('اسم المستخدم مسجل بالفعل أو حدث خطأ', 'err');
      return;
    }
    setNewUserName('');
    setNewUserUsername('');
    setNewUserPassword('');
    notify(`تم إنشاء حساب ${name} (@${username})`);
    await fetchAllData();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwUser || !pwNewValue.trim()) return;
    const password_hash = await sha256(pwNewValue.trim());
    const { error } = await supabase.from('crm_users').update({ password_hash }).eq('id', pwUser.id);
    if (error) {
      notify('تعذر تحديث كلمة المرور', 'err');
      return;
    }
    setPwUser(null);
    setPwNewValue('');
    notify(`تم تحديث كلمة مرور ${pwUser.name}`);
  };

  const handleDeleteUser = async (u: CrmUser) => {
    if (u.id === currentUser?.id) {
      notify('لا يمكن حذف الحساب الذي تستخدمه حالياً', 'warn');
      return;
    }
    await supabase.from('crm_users').delete().eq('id', u.id);
    notify('تم حذف الحساب');
    await fetchAllData();
  };

  if (!authReady) return null;

  // Login Screen
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-brand-600 text-white flex items-center justify-center mx-auto shadow-md">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-black text-slate-900">تسجيل الدخول | Smart CRM</h1>
            <p className="text-xs text-slate-500">ادخل باسم المستخدم وكلمة المرور للوصول لبيانات العملاء</p>
          </div>

          {!isSupabaseConfigured && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold p-3 rounded-xl">
              تنبيه: لم يتم ضبط متغيرات Supabase بعد في ملف البيئة (.env.local) أو إعدادات Vercel.
            </div>
          )}

          {loginError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold p-3 rounded-xl">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">اسم المستخدم (Username)</label>
              <input
                type="text"
                required
                dir="ltr"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="admin"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور (Password)</label>
              <input
                type="password"
                required
                dir="ltr"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-bold text-sm py-3 rounded-xl transition"
            >
              {loginLoading ? 'جاري التحقق...' : 'دخول للنظام'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 left-4 z-50 text-xs font-bold px-4 py-3 rounded-xl shadow-lg ${
            toast.tone === 'err' ? 'bg-rose-600 text-white' : toast.tone === 'warn' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center font-black text-base">
              C
            </div>
            <div className="leading-tight">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900">Smart CRM</h1>
              <p className="text-[10px] text-slate-500 hidden sm:block">إدارة العملاء والمبيعات</p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {(
              [
                ['dashboard', 'لوحة التحكم'],
                ['customers', 'العملاء'],
                ['pipeline', 'مسار البيع'],
                ['quotes', 'عروض الأسعار'],
                ['campaigns', 'رسائل واتساب'],
                ['settings', 'الحسابات'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  tab === k ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button onClick={fetchAllData} title="تحديث" className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600">
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={openAddCustomer}
              className="bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>تسجيل عميل</span>
            </button>
            <button
              onClick={handleLogout}
              title={`تسجيل خروج (${currentUser.name})`}
              className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="lg:hidden border-t border-slate-100 bg-slate-50 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              ['dashboard', 'لوحة التحكم'],
              ['customers', 'العملاء'],
              ['pipeline', 'مسار البيع'],
              ['quotes', 'عروض الأسعار'],
              ['campaigns', 'واتساب'],
              ['settings', 'الحسابات'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold ${
                tab === k ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <KpiCard label="إجمالي العملاء" value={dashboardStats.total} icon={<Users className="w-5 h-5" />} tone="bg-brand-50 text-brand-700" />
              <KpiCard label="عملاء VIP" value={dashboardStats.vip} icon={<Star className="w-5 h-5" />} tone="bg-amber-50 text-amber-700" />
              <KpiCard label="عملاء متوقفين" value={dashboardStats.inactive} icon={<UserX className="w-5 h-5" />} tone="bg-rose-50 text-rose-700" />
              <KpiCard label="إجمالي المحصل" value={formatMoney(dashboardStats.paid)} icon={<Wallet className="w-5 h-5" />} tone="bg-emerald-50 text-emerald-700" />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-black text-slate-900">توزيع العملاء حسب الحالة</h3>
                {(Object.keys(STATUSES) as StatusKey[]).map((k) => {
                  const count = customers.filter((c) => c.status === k).length;
                  const pct = customers.length ? Math.round((count / customers.length) * 100) : 0;
                  return (
                    <div key={k} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold text-slate-700">
                        <span>{STATUSES[k].label}</span>
                        <span>{count} ({pct}%)</span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full ${STATUSES[k].bar} rounded-full`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900">مبالغ متبقية للتحصيل</h3>
                  <span className="text-xs font-extrabold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full">
                    {formatMoney(dashboardStats.due)}
                  </span>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {customers
                    .map((c) => ({ c, t: getCustomerTotals(c) }))
                    .filter((x) => x.t.due > 0)
                    .map(({ c, t }) => (
                      <div key={c.id} className="flex items-center justify-between bg-rose-50/50 border border-rose-100 rounded-xl p-3">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{c.name}</div>
                          <div className="text-xs font-bold text-rose-600">متبقي: {formatMoney(t.due)}</div>
                        </div>
                        <button onClick={() => setProfileId(c.id)} className="text-xs font-bold bg-white border border-rose-200 text-rose-700 px-3 py-1 rounded-lg">
                          الملف
                        </button>
                      </div>
                    ))}
                  {dashboardStats.due === 0 && <p className="text-xs text-slate-400 text-center py-6">لا توجد مبالغ متبقية حالياً.</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CUSTOMERS */}
        {tab === 'customers' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-black text-slate-900">قاعدة بيانات العملاء ({filteredCustomers.length})</h2>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer bg-white border border-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-brand-600" />
                  <span>استيراد CSV</span>
                  <input type="file" accept=".csv,.txt" onChange={handleImportCsv} className="hidden" />
                </label>
                <button
                  onClick={() =>
                    downloadCsv('crm_template.csv', [
                      ['الاسم', 'الموبايل', 'المدينة', 'التصنيف', 'الحالة', 'المصدر', 'ملاحظات'],
                      ['اسم عميل تجريبي', '01000000001', 'الإسكندرية', 'new', 'new', 'واتساب', ''],
                    ])
                  }
                  className="bg-white border border-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>نموذج CSV</span>
                </button>
                <button
                  onClick={() =>
                    downloadCsv('crm_customers.csv', [
                      ['الاسم', 'الموبايل', 'المدينة', 'التصنيف', 'الحالة', 'المسؤول', 'المدفوع', 'المتبقي'],
                      ...filteredCustomers.map((c) => {
                        const t = getCustomerTotals(c);
                        return [c.name, c.phone, c.city || '', SEGMENTS[c.segment].label, STATUSES[c.status].label, c.owner_name || '', t.paid, t.due];
                      }),
                    ])
                  }
                  className="bg-emerald-600 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>تصدير CSV</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="sm:col-span-2 relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو الرقم أو المدينة..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <select value={filterSeg} onChange={(e) => setFilterSeg(e.target.value as any)} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                <option value="all">كل التصنيفات</option>
                {(Object.keys(SEGMENTS) as SegmentKey[]).map((k) => (
                  <option key={k} value={k}>{SEGMENTS[k].label}</option>
                ))}
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as any)} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                <option value="all">كل الحالات</option>
                {(Object.keys(STATUSES) as StatusKey[]).map((k) => (
                  <option key={k} value={k}>{STATUSES[k].label}</option>
                ))}
              </select>
              <select value={filterOwner} onChange={(e) => setFilterOwner(e.target.value)} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                <option value="all">كل الموظفين</option>
                {users.map((u) => (
                  <option key={u.id} value={u.name}>{u.name}</option>
                ))}
              </select>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs font-extrabold">
                    <tr>
                      <th className="px-4 py-3">العميل</th>
                      <th className="px-4 py-3">الموبايل</th>
                      <th className="px-4 py-3">التصنيف</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">المسؤول</th>
                      <th className="px-4 py-3">المدفوع</th>
                      <th className="px-4 py-3">المتبقي</th>
                      <th className="px-4 py-3 text-center">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCustomers.map((c) => {
                      const t = getCustomerTotals(c);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <button onClick={() => setProfileId(c.id)} className="font-bold text-slate-900 hover:text-brand-600">
                              {c.name}
                            </button>
                            <div className="text-[11px] text-slate-400">{c.city || 'بدون مدينة'}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{c.phone}</td>
                          <td className="px-4 py-3">
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${SEGMENTS[c.segment].cls}`}>{SEGMENTS[c.segment].label}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUSES[c.status].cls}`}>{STATUSES[c.status].label}</span>
                          </td>
                          <td className="px-4 py-3 text-xs">{c.owner_name || '-'}</td>
                          <td className="px-4 py-3 text-xs font-bold text-emerald-700">{formatMoney(t.paid)}</td>
                          <td className="px-4 py-3 text-xs font-bold text-rose-600">{formatMoney(t.due)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-1">
                              <a href={`https://wa.me/${formatWaNumber(c.whatsapp || c.phone)}`} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                                <MessageCircle className="w-4 h-4" />
                              </a>
                              <button onClick={() => setProfileId(c.id)} className="p-1.5 rounded-lg bg-brand-50 text-brand-700">
                                <Eye className="w-4 h-4" />
                              </button>
                              <button onClick={() => openEditCustomer(c)} className="p-1.5 rounded-lg bg-slate-100 text-slate-700">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => deleteCustomer(c.id)} className="p-1.5 rounded-lg bg-rose-50 text-rose-600">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!filteredCustomers.length && (
                      <tr>
                        <td colSpan={8} className="text-center py-10 text-slate-400 text-sm">
                          لا يوجد عملاء مسجلين بعد. اضغط &quot;تسجيل عميل&quot; أو استورد ملف CSV.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* PIPELINE */}
        {tab === 'pipeline' && (
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
            {(Object.keys(STATUSES) as StatusKey[]).map((stKey) => {
              const list = customers.filter((c) => c.status === stKey);
              return (
                <div key={stKey} className="bg-slate-100 border border-slate-200 rounded-2xl p-3 space-y-2.5 min-h-[200px]">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span>{STATUSES[stKey].label}</span>
                    <span className="bg-white px-2 py-0.5 rounded-full border border-slate-200">{list.length}</span>
                  </div>
                  {list.map((c) => (
                    <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                      <button onClick={() => setProfileId(c.id)} className="text-xs font-bold text-slate-900 hover:text-brand-600 block text-right">
                        {c.name}
                      </button>
                      <div className="text-[11px] font-mono text-slate-500">{c.phone}</div>
                      <select
                        value={c.status}
                        onChange={(e) => moveStage(c.id, e.target.value as StatusKey)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold"
                      >
                        {(Object.keys(STATUSES) as StatusKey[]).map((k) => (
                          <option key={k} value={k}>نقل إلى: {STATUSES[k].label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {/* QUOTES */}
        {tab === 'quotes' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm max-w-3xl space-y-4">
            <h2 className="text-lg font-black text-slate-900">إنشاء عرض سعر سريع</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">العميل</label>
                <select value={quoteCustomerId} onChange={(e) => setQuoteCustomerId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                  <option value="">اختر عميلاً...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">صلاحية العرض (أيام)</label>
                <input type="number" min={1} value={quoteValidity} onChange={(e) => setQuoteValidity(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold" />
              </div>
            </div>
            <div className="space-y-2">
              {quoteItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={it.name}
                    onChange={(e) => setQuoteItems((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                    placeholder="اسم المنتج / الخدمة"
                    className="col-span-6 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={it.qty}
                    onChange={(e) => setQuoteItems((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))}
                    className="col-span-2 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    value={it.price}
                    onChange={(e) => setQuoteItems((prev) => prev.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) } : x)))}
                    className="col-span-3 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-xs text-center"
                  />
                  <button onClick={() => quoteItems.length > 1 && setQuoteItems((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-rose-500 font-bold">
                    ✕
                  </button>
                </div>
              ))}
              <button onClick={() => setQuoteItems((prev) => [...prev, { name: '', qty: 1, price: 0 }])} className="text-xs font-bold text-brand-600 flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> إضافة بند
              </button>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 flex items-center justify-between">
              <span className="text-sm font-bold">الإجمالي:</span>
              <span className="text-xl font-black text-brand-700">{formatMoney(quoteTotal)}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={saveQuote} className="flex-1 bg-brand-600 text-white text-xs font-bold py-2.5 rounded-xl">حفظ في ملف العميل</button>
              <button onClick={sendQuoteWhatsapp} className="flex-1 bg-emerald-600 text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5">
                <MessageCircle className="w-4 h-4" /> إرسال واتساب
              </button>
            </div>
          </div>
        )}

        {/* CAMPAIGNS */}
        {tab === 'campaigns' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-black">تجهيز رسالة واتساب جماعية</h2>
              <select value={campSeg} onChange={(e) => setCampSeg(e.target.value as any)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                <option value="all">جميع العملاء</option>
                <option value="inactive">العملاء المتوقفين</option>
                <option value="VIP">عملاء VIP</option>
                <option value="old">العملاء القدامى</option>
                <option value="new">العملاء الجدد</option>
              </select>
              <textarea rows={5} value={campMsg} onChange={(e) => setCampMsg(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs" />
              <button
                onClick={() => {
                  const phones = customers.filter((c) => campSeg === 'all' || c.segment === campSeg).map((c) => c.phone).join('\n');
                  navigator.clipboard?.writeText(phones);
                  notify('تم نسخ أرقام الشريحة');
                }}
                className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
              >
                <Copy className="w-4 h-4" /> نسخ كل الأرقام
              </button>
            </div>
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5 max-h-[500px] overflow-y-auto">
              {customers
                .filter((c) => campSeg === 'all' || c.segment === campSeg)
                .map((c) => (
                  <div key={c.id} className="flex items-center justify-between bg-slate-50 rounded-xl p-3">
                    <div>
                      <div className="text-sm font-bold">{c.name}</div>
                      <div className="text-xs font-mono text-slate-500">{c.phone}</div>
                    </div>
                    <a
                      href={`https://wa.me/${formatWaNumber(c.whatsapp || c.phone)}?text=${encodeURIComponent(campMsg.replace(/\{name\}/g, c.name))}`}
                      target="_blank"
                      rel="noreferrer"
                      className="bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" /> إرسال
                    </a>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* SETTINGS & USERS */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">إدارة حسابات الموظفين</h2>
                <p className="text-xs text-slate-500">أنشئ لكل موظف حساباً بـ Username و Password خاص به.</p>
              </div>
              <form onSubmit={handleAddUser} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input required value={newUserName} onChange={(e) => setNewUserName(e.target.value)} placeholder="الاسم الكامل" className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                  <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as any)} className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                    <option value="مبيعات">مبيعات</option>
                    <option value="مدير">مدير</option>
                  </select>
                  <input required dir="ltr" value={newUserUsername} onChange={(e) => setNewUserUsername(e.target.value)} placeholder="username" className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-left" />
                  <input required type="password" dir="ltr" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} placeholder="password" className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-left" />
                </div>
                <button type="submit" className="w-full bg-brand-600 text-white text-xs font-bold py-2.5 rounded-xl">إنشاء حساب جديد</button>
              </form>
              <div className="space-y-2">
                {users.map((u) => (
                  <div key={u.id} className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold flex items-center gap-2">
                        {u.name}
                        <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">{u.role}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">@{u.username}</div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setPwUser(u)} className="text-xs font-bold bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
                        تغيير الباسورد
                      </button>
                      {u.id !== currentUser.id && (
                        <button onClick={() => handleDeleteUser(u)} className="text-xs font-bold text-rose-600">حذف</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3 h-fit">
              <h2 className="text-lg font-black text-slate-900">معلومات الجلسة</h2>
              <p className="text-xs text-slate-600">الحساب النشط حالياً: <strong>{currentUser.name}</strong> (@{currentUser.username})</p>
              <button onClick={handleLogout} className="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold py-2.5 rounded-xl">
                تسجيل الخروج
              </button>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: Add/Edit Customer */}
      {showCustModal && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-black">{editCustId ? 'تعديل بيانات العميل' : 'تسجيل عميل جديد'}</h3>
              <button onClick={() => setShowCustModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <form onSubmit={saveCustomer} className="p-5 space-y-3.5">
              {dupWarning && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold p-3 rounded-xl">{dupWarning}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="اسم العميل *" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                <input required placeholder="رقم الموبايل الأساسي *" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono" />
                <input placeholder="رقم الواتساب (اختياري)" value={custForm.whatsapp} onChange={(e) => setCustForm({ ...custForm, whatsapp: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono" />
                <input placeholder="المدينة / المنطقة" value={custForm.city} onChange={(e) => setCustForm({ ...custForm, city: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                <select value={custForm.segment} onChange={(e) => setCustForm({ ...custForm, segment: e.target.value as SegmentKey })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                  {(Object.keys(SEGMENTS) as SegmentKey[]).map((k) => <option key={k} value={k}>{SEGMENTS[k].label}</option>)}
                </select>
                <select value={custForm.status} onChange={(e) => setCustForm({ ...custForm, status: e.target.value as StatusKey })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                  {(Object.keys(STATUSES) as StatusKey[]).map((k) => <option key={k} value={k}>{STATUSES[k].label}</option>)}
                </select>
                <select value={custForm.source} onChange={(e) => setCustForm({ ...custForm, source: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                  <option value="واتساب">واتساب</option>
                  <option value="فيسبوك">فيسبوك</option>
                  <option value="إنستجرام">إنستجرام</option>
                  <option value="داتا قديمة">داتا قديمة</option>
                  <option value="توصية">توصية / إحالة</option>
                  <option value="إعلان ممول">إعلان ممول</option>
                </select>
                <select value={custForm.owner_name} onChange={(e) => setCustForm({ ...custForm, owner_name: e.target.value })} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                  {users.map((u) => <option key={u.id} value={u.name}>{u.name}</option>)}
                </select>
                <input type="date" value={custForm.next_follow_up} onChange={(e) => setCustForm({ ...custForm, next_follow_up: e.target.value })} className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                <textarea rows={3} placeholder="ملاحظات..." value={custForm.notes} onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })} className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCustModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">إلغاء</button>
                <button type="submit" className="px-6 py-2 rounded-xl text-xs font-bold bg-brand-600 text-white">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Profile */}
      {activeProfile && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black">{activeProfile.name}</h3>
                <div className="text-xs font-mono text-slate-500">{activeProfile.phone}</div>
              </div>
              <button onClick={() => setProfileId(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div className="p-5 space-y-5">
              {(() => {
                const t = getCustomerTotals(activeProfile);
                return (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-50 rounded-xl p-3"><div className="text-[11px] text-slate-500">الإجمالي</div><div className="font-black text-sm">{formatMoney(t.total)}</div></div>
                    <div className="bg-emerald-50 rounded-xl p-3"><div className="text-[11px] text-emerald-700">المدفوع</div><div className="font-black text-sm text-emerald-700">{formatMoney(t.paid)}</div></div>
                    <div className="bg-rose-50 rounded-xl p-3"><div className="text-[11px] text-rose-700">المتبقي</div><div className="font-black text-sm text-rose-700">{formatMoney(t.due)}</div></div>
                  </div>
                );
              })()}

              <form onSubmit={addOrder} className="border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <h4 className="text-xs font-black">تسجيل أوردر جديد</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input required value={ordItems} onChange={(e) => setOrdItems(e.target.value)} placeholder="تفاصيل الأوردر" className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                  <input required type="number" min={1} value={ordTotal} onChange={(e) => setOrdTotal(e.target.value)} placeholder="الإجمالي" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                  <input required type="number" min={0} value={ordPaid} onChange={(e) => setOrdPaid(e.target.value)} placeholder="المدفوع" className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                </div>
                <button type="submit" className="w-full bg-brand-600 text-white text-xs font-bold py-2 rounded-xl">إضافة الأوردر</button>
              </form>

              <form onSubmit={addNote} className="flex gap-2">
                <input required value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="أضف ملاحظة متابعة..." className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs" />
                <button type="submit" className="bg-slate-900 text-white text-xs font-bold px-4 rounded-xl">حفظ</button>
              </form>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {(activeProfile.activities || []).map((a) => (
                  <div key={a.id} className="bg-slate-50 rounded-xl px-3 py-2 text-xs">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span className="font-bold text-slate-600">{a.author}</span>
                      <span>{a.activity_date}</span>
                    </div>
                    <div className="mt-0.5">{a.text}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Change Password */}
      {pwUser && (
        <div className="fixed inset-0 bg-slate-900/60 z-[60] flex items-center justify-center p-4">
          <form onSubmit={handleChangePassword} className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3 shadow-2xl">
            <h3 className="text-sm font-black">تغيير كلمة مرور: {pwUser.name}</h3>
            <input required dir="ltr" value={pwNewValue} onChange={(e) => setPwNewValue(e.target.value)} placeholder="كلمة المرور الجديدة" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono text-left" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPwUser(null)} className="flex-1 bg-slate-100 py-2 rounded-xl text-xs font-bold">إلغاء</button>
              <button type="submit" className="flex-1 bg-brand-600 text-white py-2 rounded-xl text-xs font-bold">حفظ</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, icon, tone }: { label: string; value: string | number; icon: React.ReactNode; tone: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl ${tone} flex items-center justify-center shrink-0`}>{icon}</div>
      <div className="min-w-0">
        <div className="text-[11px] font-bold text-slate-500 truncate">{label}</div>
        <div className="text-lg font-black text-slate-900">{value}</div>
      </div>
    </div>
  );
}
