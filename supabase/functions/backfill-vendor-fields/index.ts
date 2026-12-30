import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function u8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

const VENDOR_FIELDS = [
  'vendor_contact_person','vendor_contact_email','vendor_contact_phone',
  'vendor_address_line1','vendor_address_line2','vendor_city','vendor_state',
  'vendor_country','vendor_zip_code',
] as const;

async function extractWithAI(fileBase64: string, vendorHint: string | null) {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  if (!LOVABLE_API_KEY) throw new Error('LOVABLE_API_KEY not configured');

  const prompt = `From this business document, extract the seller/vendor's contact and address details${vendorHint ? ` (vendor name: "${vendorHint}")` : ''}. The seller is the company issuing the document — NOT the buyer/bill-to. Return only fields visibly present; leave the rest blank.`;

  const resp = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:application/pdf;base64,${fileBase64}` } },
        ],
      }],
      tools: [{
        type: 'function',
        function: {
          name: 'extract_vendor_details',
          description: 'Extract seller vendor contact and address details',
          parameters: {
            type: 'object',
            properties: Object.fromEntries(VENDOR_FIELDS.map(f => [f, { type: 'string' }])),
            additionalProperties: false,
          },
        },
      }],
      tool_choice: { type: 'function', function: { name: 'extract_vendor_details' } },
    }),
  });

  if (!resp.ok) {
    const txt = await resp.text();
    if (resp.status === 429) throw new Error('rate_limited');
    if (resp.status === 402) throw new Error('credits_exhausted');
    throw new Error(`ai_${resp.status}: ${txt.slice(0, 200)}`);
  }
  const data = await resp.json();
  const args = data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) return {};
  try { return JSON.parse(args); } catch { return {}; }
}

type TableSpec = {
  table: 'invoices' | 'quotations';
  bucket: string;
  fileCol: string;
  refCol: string;
};

const TABLES: TableSpec[] = [
  { table: 'invoices', bucket: 'invoices', fileCol: 'invoice_file_url', refCol: 'invoice_number' },
  { table: 'quotations', bucket: 'quotations', fileCol: 'quotation_file_url', refCol: 'quotation_number' },
];

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const body = await req.json().catch(() => ({} as any));
    const isCronCall = body?.cron === true;

    // Cron mode: callable without a user JWT, but throttled server-side
    // to at most one successful run per 20 minutes to bound AI cost.
    let supabase;
    if (isCronCall) {
      const expected = Deno.env.get('BACKFILL_CRON_SECRET') ?? '';
      const provided = req.headers.get('x-cron-secret') ?? body?.cron_secret ?? '';
      if (!expected || provided !== expected) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!SERVICE_ROLE_KEY) {
        return new Response(JSON.stringify({ error: 'Service role unavailable' }), {
          status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', SERVICE_ROLE_KEY);

      // Throttle: check last successful cron run timestamp in audit_logs
      const cutoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();
      const { data: recent } = await supabase
        .from('audit_logs')
        .select('id')
        .eq('action', 'backfill_vendor_fields_cron')
        .gte('created_at', cutoff)
        .limit(1);
      if (recent && recent.length > 0) {
        return new Response(JSON.stringify({ success: true, skipped: 'throttled' }), {
          status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    } else {
      supabase = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
      );
      const { data: { user }, error: userErr } = await supabase.auth.getUser();
      if (userErr || !user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: roleRow } = await supabase
        .from('user_roles').select('role').eq('user_id', user.id)
        .in('role', ['admin', 'manager']).maybeSingle();
      if (!roleRow) {
        return new Response(JSON.stringify({ error: 'Only admins and managers can run backfill' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const batchSize: number = Math.min(Math.max(Number(body?.batch_size ?? (isCronCall ? 5 : 10)), 1), 25);
    const requested: string[] = Array.isArray(body?.tables) ? body.tables : ['invoices', 'quotations'];

    const summary: Record<string, any> = {};

    for (const spec of TABLES) {
      if (!requested.includes(spec.table)) continue;

      let countQ = supabase
        .from(spec.table)
        .select('id', { count: 'exact', head: true })
        .not(spec.fileCol, 'is', null);
      for (const f of VENDOR_FIELDS) countQ = countQ.is(f, null);
      const { count: pending } = await countQ;

      let listQ = supabase
        .from(spec.table)
        .select(`id,vendor_name,${spec.fileCol},${spec.refCol}`)
        .not(spec.fileCol, 'is', null);
      for (const f of VENDOR_FIELDS) listQ = listQ.is(f, null);
      const { data: rows, error: listErr } = await listQ
        .order('created_at', { ascending: false })
        .limit(batchSize);

      if (listErr) {
        summary[spec.table] = { error: listErr.message };
        continue;
      }

      const tableSummary = {
        pendingBeforeRun: pending ?? null,
        processed: 0,
        updated: 0,
        skipped: 0,
        errors: [] as { id: string; ref?: string; message: string }[],
      };

      for (const row of rows || []) {
        const id = (row as any).id as string;
        const ref = (row as any)[spec.refCol] as string | null;
        const fileKey = (row as any)[spec.fileCol] as string;
        tableSummary.processed++;
        try {
          const { data: file, error: dlErr } = await supabase.storage
            .from(spec.bucket).download(fileKey);
          if (dlErr || !file) throw new Error(`download_failed: ${dlErr?.message || 'no file'}`);
          const buf = new Uint8Array(await file.arrayBuffer());
          if (buf.byteLength > 12 * 1024 * 1024) throw new Error('file_too_large');
          const b64 = u8ToBase64(buf);
          const extracted = await extractWithAI(b64, (row as any).vendor_name || null);

          const update: Record<string, string> = {};
          for (const f of VENDOR_FIELDS) {
            const v = extracted[f];
            if (typeof v === 'string' && v.trim()) update[f] = v.trim();
          }
          if (Object.keys(update).length === 0) {
            tableSummary.skipped++;
            continue;
          }

          const { error: upErr } = await supabase
            .from(spec.table).update(update).eq('id', id);
          if (upErr) throw new Error(`update_failed: ${upErr.message}`);
          tableSummary.updated++;
        } catch (e: any) {
          tableSummary.errors.push({ id, ref: ref ?? undefined, message: e?.message || 'unknown' });
          // Stop early if credits exhausted or rate limited
          if (e?.message === 'credits_exhausted' || e?.message === 'rate_limited') break;
        }
      }

      summary[spec.table] = tableSummary;
    }

    if (isCronCall) {
      await supabase.from('audit_logs').insert({
        action: 'backfill_vendor_fields_cron',
        table_name: 'invoices',
        record_id: null,
        new_data: { batchSize, summary },
      }).then(() => {}, () => {});
    }

    return new Response(JSON.stringify({ success: true, batchSize, summary }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    console.error('backfill-vendor-fields error:', error);
    return new Response(JSON.stringify({ error: error.message || 'Unknown error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
