'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { supabase, CrmCustomer, SegmentKey } from '@/lib/supabase';
import {
  Send,
  MessageCircle,
  RefreshCw,
  Image as ImageIcon,
  Video,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
} from 'lucide-react';

function toWhatsAppPhone(raw: string): string {
  let p = (raw || '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('01') && p.length === 11) return '2' + p; // مصر
  if (p.startsWith('05') && p.length === 10) return '966' + p.slice(1); // السعودية
  if (p.startsWith('5') && p.length === 9) return '966' + p; // السعودية بدون 0
  return p;
}

interface WaMsg {
  id: string;
  customer_id: string | null;
  phone: string;
  direction: 'in' | 'out';
  message_type: 'text' | 'image' | 'video' | 'template';
  body: string;
  media_url: string | null;
  status: string;
  sent_by: string;
  created_at: string;
}

interface Props {
  customers: CrmCustomer[];
  currentUserName: string;
  notify: (msg: string, tone?: 'ok' | 'err' | 'warn') => void;
}

export default function WhatsAppHub({ customers, currentUserName, notify }: Props) {
  const [subTab, setSubTab] = useState<'inbox' | 'campaign'>('campaign');
  const [messages, setMessages] = useState<WaMsg[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Campaign state
  const [seg, setSeg] = useState<'all' | SegmentKey>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [msgType, setMsgType] = useState<'text' | 'image' | 'video' | 'template'>('text');
  const [body, setBody] = useState('أهلاً يا أستاذ {name}، عندنا عرض جديد ومميز ليك! لو محتاج التفاصيل رد علينا هنا.');
  const [mediaUrl, setMediaUrl] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [templateLang, setTemplateLang] = useState('ar');
  const [sending, setSending] = useState(false);
  const [lastReport, setLastReport] = useState<{ sent: number; failed: number; firstError?: string } | null>(null);

  // Inbox state
  const [activePhone, setActivePhone] = useState<string | null>(null);
  const [replyType, setReplyType] = useState<'text' | 'image' | 'video'>('text');
  const [replyText, setReplyText] = useState('');
  const [replyMediaUrl, setReplyMediaUrl] = useState('');
  const [inboxFilter, setInboxFilter] = useState<'all' | 'unanswered'>('all');

  const fetchMessages = useCallback(async () => {
    setLoadingMsgs(true);
    try {
      const { data, error } = await supabase
        .from('crm_whatsapp_messages')
        .select('*')
        .order('created_at', { ascending: true })
        .limit(1000);
      if (!error && data) {
        setMessages(data as WaMsg[]);
      }
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  const segCustomers = useMemo(
    () => customers.filter((c) => seg === 'all' || c.segment === seg),
    [customers, seg]
  );

  useEffect(() => {
    setSelectedIds(new Set(segCustomers.map((c) => c.id)));
  }, [seg, customers.length]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === segCustomers.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(segCustomers.map((c) => c.id)));
  };

  const handleBulkSend = async () => {
    const targets = segCustomers.filter((c) => selectedIds.has(c.id));
    if (!targets.length) {
      notify('اختار عميل واحد على الأقل', 'warn');
      return;
    }
    if ((msgType === 'image' || msgType === 'video') && !mediaUrl.trim()) {
      notify('أضف رابط الصورة أو الفيديو المباشر (HTTPS)', 'warn');
      return;
    }
    if (msgType === 'template' && !templateName.trim()) {
      notify('اكتب اسم الـ Template المعتمد من Meta', 'warn');
      return;
    }

    setSending(true);
    setLastReport(null);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipients: targets.map((c) => ({
            customerId: c.id,
            name: c.name,
            phone: toWhatsAppPhone(c.whatsapp || c.phone),
          })),
          messageType: msgType,
          body,
          mediaUrl,
          templateName,
          templateLang,
          sentBy: currentUserName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'تعذر الإرسال', 'err');
        setLastReport({ sent: 0, failed: targets.length, firstError: data.error });
        return;
      }
      const firstErr = (data.results || []).find((x: any) => !x.ok)?.error;
      setLastReport({ sent: data.sent, failed: data.failed, firstError: firstErr });
      notify(`تم إرسال ${data.sent} رسالة بنجاح${data.failed ? ` (فشل ${data.failed})` : ''}`, data.failed ? 'warn' : 'ok');
      await fetchMessages();
    } catch {
      notify('حدث خطأ في الاتصال بالسيرفر', 'err');
    } finally {
      setSending(false);
    }
  };

  // Group conversations for Shared Inbox
  const conversations = useMemo(() => {
    const map = new Map<string, { phone: string; name: string; customerId: string | null; msgs: WaMsg[] }>();
    messages.forEach((m) => {
      const p = toWhatsAppPhone(m.phone);
      const cust = customers.find((c) => c.id === m.customer_id || toWhatsAppPhone(c.whatsapp || c.phone) === p);
      if (!map.has(p)) {
        map.set(p, {
          phone: p,
          name: cust?.name || p,
          customerId: cust?.id || null,
          msgs: [],
        });
      }
      map.get(p)!.msgs.push(m);
    });
    return Array.from(map.values())
      .map((conv) => {
        const last = conv.msgs[conv.msgs.length - 1];
        const unanswered = last?.direction === 'in';
        return { ...conv, last, unanswered };
      })
      .sort((a, b) => (b.last?.created_at || '').localeCompare(a.last?.created_at || ''));
  }, [messages, customers]);

  const unansweredCount = conversations.filter((c) => c.unanswered).length;
  const visibleConvs = conversations.filter((c) => inboxFilter === 'all' || c.unanswered);
  const activeConv = conversations.find((c) => c.phone === activePhone) || visibleConvs[0] || null;

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    if (replyType === 'text' && !replyText.trim()) return;
    if ((replyType === 'image' || replyType === 'video') && !replyMediaUrl.trim()) {
      notify('أضف رابط الصورة أو الفيديو', 'warn');
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipients: [{ customerId: activeConv.customerId, name: activeConv.name, phone: activeConv.phone }],
          messageType: replyType,
          body: replyText,
          mediaUrl: replyMediaUrl,
          sentBy: currentUserName,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.failed > 0) {
        const errMsg = data.error || data.results?.[0]?.error || 'فشل إرسال الرد';
        notify(errMsg, 'err');
        return;
      }
      setReplyText('');
      setReplyMediaUrl('');
      notify('تم إرسال الرد');
      await fetchMessages();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation + Manager Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-white border border-slate-200 p-1 rounded-xl w-fit">
          <button
            onClick={() => setSubTab('campaign')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${subTab === 'campaign' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}
          >
            إرسال جماعي (نص / صورة / فيديو)
          </button>
          <button
            onClick={() => setSubTab('inbox')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${subTab === 'inbox' ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}
          >
            <span>صندوق المحادثات والمتابعة</span>
            {unansweredCount > 0 && (
              <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">{unansweredCount}</span>
            )}
          </button>
        </div>

        <button onClick={fetchMessages} className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 w-fit">
          <RefreshCw className={`w-3.5 h-3.5 ${loadingMsgs ? 'animate-spin' : ''}`} />
          <span>تحديث الرسائل</span>
        </button>
      </div>

      {/* BULK CAMPAIGN TAB */}
      {subTab === 'campaign' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-900">تجهيز وإرسال الحملة</h3>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">الشريحة المستهدفة</label>
              <select value={seg} onChange={(e) => setSeg(e.target.value as any)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold">
                <option value="all">جميع العملاء</option>
                <option value="VIP">عملاء VIP المميزين</option>
                <option value="inactive">العملاء المتوقفين</option>
                <option value="old">العملاء القدامى</option>
                <option value="new">العملاء الجدد</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">نوع الرسالة</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {([
                  ['text', 'نص', FileText],
                  ['image', 'صورة', ImageIcon],
                  ['video', 'فيديو', Video],
                  ['template', 'Template', Send],
                ] as const).map(([k, label, Icon]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMsgType(k)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1 ${
                      msgType === k ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {msgType === 'template' && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  dir="ltr"
                  placeholder="template_name"
                  className="col-span-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-left"
                />
                <input
                  value={templateLang}
                  onChange={(e) => setTemplateLang(e.target.value)}
                  dir="ltr"
                  placeholder="ar"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-center"
                />
              </div>
            )}

            {(msgType === 'image' || msgType === 'video' || msgType === 'template') && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  رابط {msgType === 'video' ? 'الفيديو' : msgType === 'image' ? 'الصورة' : 'الصورة/الفيديو (اختياري)'} (HTTPS مباشر)
                </label>
                <input
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  dir="ltr"
                  placeholder="https://.../offer.mp4"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-left"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {msgType === 'text' ? 'نص الرسالة' : msgType === 'template' ? 'متغير النص {1} (اختياري)' : 'التعليق مع الصورة/الفيديو (Caption)'}
              </label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs"
              />
            </div>

            {lastReport && (
              <div className={`p-3 rounded-xl text-xs font-bold border ${lastReport.failed > 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
                تم إرسال: {lastReport.sent} | فشل: {lastReport.failed}
                {lastReport.firstError && <div className="mt-1 font-normal text-rose-700">{lastReport.firstError}</div>}
              </div>
            )}

            <button
              onClick={handleBulkSend}
              disabled={sending || selectedIds.size === 0}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'جاري الإرسال...' : `إرسال مباشر لـ ${selectedIds.size} عميل`}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const phones = segCustomers.filter((c) => selectedIds.has(c.id)).map((c) => toWhatsAppPhone(c.whatsapp || c.phone)).join('\n');
                navigator.clipboard?.writeText(phones);
                notify('تم نسخ الأرقام المحددة');
              }}
              className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
            >
              <Copy className="w-4 h-4" /> نسخ الأرقام المحددة
            </button>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={segCustomers.length > 0 && selectedIds.size === segCustomers.length}
                  onChange={toggleAll}
                  className="rounded"
                />
                <span>تحديد الكل ({selectedIds.size} / {segCustomers.length})</span>
              </label>
              <span className="text-[11px] text-slate-400">يمكنك أيضاً الإرسال اليدوي السريع عبر واتساب ويب</span>
            </div>

            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {segCustomers.map((c) => {
                const waNum = toWhatsAppPhone(c.whatsapp || c.phone);
                const finalMsg = body.replace(/\{name\}/g, c.name) + (mediaUrl.trim() && (msgType === 'image' || msgType === 'video') ? `\n${mediaUrl.trim()}` : '');
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-100 rounded-xl p-3">
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        className="rounded shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{c.name}</div>
                        <div className="text-xs font-mono text-slate-500">{c.phone}</div>
                      </div>
                    </label>
                    <a
                      href={`https://api.whatsapp.com/send?phone=${waNum}&text=${encodeURIComponent(finalMsg)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-700 text-xs font-bold px-2.5 py-1.5 rounded-lg shrink-0 flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> يدوي
                    </a>
                  </div>
                );
              })}
              {!segCustomers.length && (
                <div className="text-center py-12 text-slate-400 text-sm">لا يوجد عملاء في هذه الشريحة.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SHARED INBOX + MANAGER MONITORING TAB */}
      {subTab === 'inbox' && (
        <div className="space-y-3">
          {/* Manager KPI strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center gap-2.5">
              <MessageCircle className="w-5 h-5 text-brand-600 shrink-0" />
              <div>
                <div className="text-[11px] font-bold text-slate-500">إجمالي المحادثات</div>
                <div className="text-base font-black">{conversations.length}</div>
              </div>
            </div>
            <div className="bg-white border border-rose-200 rounded-2xl p-3.5 flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <div>
                <div className="text-[11px] font-bold text-rose-600">بانتظار رد</div>
                <div className="text-base font-black text-rose-700">{unansweredCount}</div>
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-3.5 flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-[11px] font-bold text-emerald-600">تم الرد عليها</div>
                <div className="text-base font-black text-emerald-700">{Math.max(0, conversations.length - unansweredCount)}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[460px]">
            {/* Conversations List */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-3 flex flex-col gap-2">
              <div className="flex gap-1.5">
                <button
                  onClick={() => setInboxFilter('all')}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold ${inboxFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  الكل
                </button>
                <button
                  onClick={() => setInboxFilter('unanswered')}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold ${inboxFilter === 'unanswered' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700'}`}
                >
                  بانتظار رد ({unansweredCount})
                </button>
              </div>
              <div className="space-y-1.5 overflow-y-auto max-h-[390px]">
                {visibleConvs.map((conv) => (
                  <button
                    key={conv.phone}
                    onClick={() => setActivePhone(conv.phone)}
                    className={`w-full text-right p-3 rounded-xl border transition ${
                      activeConv?.phone === conv.phone ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-100 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900 truncate">{conv.name}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${conv.unanswered ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {conv.unanswered ? 'بانتظار رد' : 'تم الرد'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-1">{conv.last?.body || '[ميديا]'}</div>
                  </button>
                ))}
                {!visibleConvs.length && (
                  <div className="text-center py-10 text-xs text-slate-400">
                    لا توجد محادثات مسجلة بعد. بمجرد ربط Meta Webhook وبدء الإرسال ستظهر هنا فوراً.
                  </div>
                )}
              </div>
            </div>

            {/* Active Chat Thread */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
              {activeConv ? (
                <>
                  <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <div>
                      <div className="text-sm font-black text-slate-900">{activeConv.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{activeConv.phone}</div>
                    </div>
                    <a
                      href={`https://api.whatsapp.com/send?phone=${toWhatsAppPhone(activeConv.phone)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg"
                    >
                      فتح في واتساب
                    </a>
                  </div>

                  <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[320px] bg-slate-50/50">
                    {activeConv.msgs.map((m) => (
                      <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs shadow-xs ${
                            m.direction === 'out' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-900'
                          }`}
                        >
                          {m.media_url && (
                            <a href={m.media_url} target="_blank" rel="noreferrer" className="block underline text-[11px] mb-1 opacity-90">
                              [{m.message_type === 'video' ? 'مشاهدة الفيديو' : 'عرض الصورة'}]
                            </a>
                          )}
                          <div className="whitespace-pre-wrap">{m.body}</div>
                          <div className={`flex items-center gap-1.5 mt-1 text-[10px] ${m.direction === 'out' ? 'text-emerald-100' : 'text-slate-400'}`}>
                            <Clock className="w-3 h-3" />
                            <span>{new Date(m.created_at).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</span>
                            {m.direction === 'out' && <span>• {m.sent_by || 'موظف'} • {m.status}</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSendReply} className="p-3 border-t border-slate-100 space-y-2 bg-white">
                    <div className="flex gap-1.5">
                      {(['text', 'image', 'video'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setReplyType(t)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${replyType === t ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                        >
                          {t === 'text' ? 'نص' : t === 'image' ? 'صورة' : 'فيديو'}
                        </button>
                      ))}
                    </div>
                    {(replyType === 'image' || replyType === 'video') && (
                      <input
                        value={replyMediaUrl}
                        onChange={(e) => setReplyMediaUrl(e.target.value)}
                        dir="ltr"
                        placeholder="https://... رابط الصورة أو الفيديو"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-left"
                      />
                    )}
                    <div className="flex gap-2">
                      <input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="اكتب ردك للعميل..."
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
                      />
                      <button disabled={sending} type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1">
                        <Send className="w-3.5 h-3.5" /> إرسال
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-400 p-8">
                  اختر محادثة من القائمة لعرض الرسائل والرد عليها.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
