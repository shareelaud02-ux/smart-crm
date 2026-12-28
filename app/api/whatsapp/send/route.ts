import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabase, normalizeWaPhone } from '@/lib/supabase-server';

interface Recipient {
  customerId?: string | null;
  name: string;
  phone: string;
}

export async function POST(req: NextRequest) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return NextResponse.json(
      {
        error:
          'متغيرات الربط غير مضبوطة بعد. أضف WHATSAPP_TOKEN و WHATSAPP_PHONE_NUMBER_ID في إعدادات Vercel.',
      },
      { status: 400 }
    );
  }

  let payload: {
    recipients: Recipient[];
    messageType: 'text' | 'image' | 'video' | 'template';
    body?: string;
    mediaUrl?: string;
    templateName?: string;
    templateLang?: string;
    sentBy?: string;
  };

  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
  }

  const { recipients, messageType, body = '', mediaUrl = '', templateName = '', templateLang = 'ar', sentBy = 'الإدارة' } = payload;

  if (!Array.isArray(recipients) || recipients.length === 0) {
    return NextResponse.json({ error: 'اختر عميلاً واحداً على الأقل' }, { status: 400 });
  }

  const supabase = getServerSupabase();
  const endpoint = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;

  let sent = 0;
  let failed = 0;
  const results: Array<{ phone: string; ok: boolean; error?: string; waMessageId?: string }> = [];

  for (const r of recipients) {
    const to = normalizeWaPhone(r.phone);
    const personalizedBody = body.replace(/\{name\}/g, r.name || '');

    let graphBody: Record<string, any>;
    if (messageType === 'image') {
      graphBody = {
        messaging_product: 'whatsapp',
        to,
        type: 'image',
        image: { link: mediaUrl.trim(), ...(personalizedBody ? { caption: personalizedBody } : {}) },
      };
    } else if (messageType === 'video') {
      graphBody = {
        messaging_product: 'whatsapp',
        to,
        type: 'video',
        video: { link: mediaUrl.trim(), ...(personalizedBody ? { caption: personalizedBody } : {}) },
      };
    } else if (messageType === 'template') {
      const components: any[] = [];
      if (mediaUrl.trim()) {
        const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(mediaUrl.trim());
        components.push({
          type: 'header',
          parameters: [
            isVideo
              ? { type: 'video', video: { link: mediaUrl.trim() } }
              : { type: 'image', image: { link: mediaUrl.trim() } },
          ],
        });
      }
      if (personalizedBody.trim()) {
        components.push({
          type: 'body',
          parameters: [{ type: 'text', text: personalizedBody.trim() }],
        });
      }
      graphBody = {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName.trim(),
          language: { code: templateLang || 'ar' },
          ...(components.length ? { components } : {}),
        },
      };
    } else {
      graphBody = {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { preview_url: true, body: personalizedBody },
      };
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(graphBody),
      });

      const data = await res.json();
      if (!res.ok) {
        failed++;
        const errMsg = data?.error?.message || 'فشل الإرسال من Meta';
        results.push({ phone: to, ok: false, error: errMsg });
        await supabase.from('crm_whatsapp_messages').insert({
          customer_id: r.customerId || null,
          phone: to,
          direction: 'out',
          message_type: messageType,
          body: personalizedBody || (templateName ? `[Template: ${templateName}]` : ''),
          media_url: mediaUrl.trim() || null,
          status: 'failed',
          sent_by: sentBy,
        });
      } else {
        sent++;
        const waId = data?.messages?.[0]?.id || undefined;
        results.push({ phone: to, ok: true, waMessageId: waId });
        await supabase.from('crm_whatsapp_messages').insert({
          customer_id: r.customerId || null,
          phone: to,
          direction: 'out',
          message_type: messageType,
          body: personalizedBody || (templateName ? `[Template: ${templateName}]` : ''),
          media_url: mediaUrl.trim() || null,
          wa_message_id: waId || null,
          status: 'sent',
          sent_by: sentBy,
        });
      }
    } catch (err: any) {
      failed++;
      results.push({ phone: to, ok: false, error: err?.message || 'Network error' });
    }
  }

  return NextResponse.json({ sent, failed, results });
}
