import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabase, normalizeWaPhone } from '@/lib/supabase-server';

// Meta Webhook Verification
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || 'smart_crm_verify_2026';

  if (mode === 'subscribe' && token === verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

// Incoming Messages & Delivery/Read Status Updates
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = getServerSupabase();

    const entries = body?.entry || [];
    for (const entry of entries) {
      const changes = entry?.changes || [];
      for (const change of changes) {
        const value = change?.value;
        if (!value) continue;

        // 1. Update statuses (sent / delivered / read / failed)
        const statuses = value.statuses || [];
        for (const st of statuses) {
          if (st?.id && st?.status) {
            await supabase
              .from('crm_whatsapp_messages')
              .update({ status: st.status })
              .eq('wa_message_id', st.id);
          }
        }

        // 2. Save incoming messages
        const messages = value.messages || [];
        for (const msg of messages) {
          const from = normalizeWaPhone(msg?.from || '');
          if (!from) continue;

          const type = msg?.type || 'text';
          let textBody = '';
          let msgType: 'text' | 'image' | 'video' = 'text';

          if (type === 'text') {
            textBody = msg?.text?.body || '';
          } else if (type === 'image') {
            msgType = 'image';
            textBody = msg?.image?.caption || '[صورة واردة من العميل]';
          } else if (type === 'video') {
            msgType = 'video';
            textBody = msg?.video?.caption || '[فيديو وارد من العميل]';
          } else {
            textBody = `[رسالة من نوع: ${type}]`;
          }

          // Try to match existing customer by phone tail
          const tail = from.slice(-10);
          const { data: matched } = await supabase
            .from('crm_customers')
            .select('id')
            .or(`phone.ilike.%${tail}%,whatsapp.ilike.%${tail}%`)
            .limit(1)
            .maybeSingle();

          await supabase.from('crm_whatsapp_messages').upsert(
            {
              customer_id: matched?.id || null,
              phone: from,
              direction: 'in',
              message_type: msgType,
              body: textBody,
              wa_message_id: msg?.id || null,
              status: 'received',
              sent_by: 'عميل',
            },
            { onConflict: 'wa_message_id' }
          );
        }
      }
    }

    return NextResponse.json({ status: 'ok' });
  } catch (err) {
    console.error('WhatsApp webhook error:', err);
    return NextResponse.json({ status: 'error' }, { status: 200 });
  }
}
