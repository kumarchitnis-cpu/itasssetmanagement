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

async function extractWithAI(fileBase64: string, vendorName: string) {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  if (!LOVABLE_API_KEY) throw new Error('LOVABLE_API_KEY not configured');

  const prompt = `From this business document, extract the contact and address details for the VENDOR/SUPPLIER named "${vendorName}" (the company issuing/selling — not the buyer/bill-to). Only return fields you can clearly see on the document. Leave unknown fields blank.`;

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
          description: 'Extract vendor contact and address details',
          parameters: {
            type: 'object',
            properties: {
              vendor_name: { type: 'string' },
              contact_person: { type: 'string' },
              contact_email: { type: 'string' },
              contact_phone: { type: 'string' },
              address_line1: { type: 'string' },
              address_line2: { type: 'string' },
              city: { type: 'string' },
              state: { type: 'string' },
              country: { type: 'string' },
              zip_code: { type: 'string' },
            },
            additionalProperties: false,
          },
        },
      }],
      tool_choice: { type: 'function', function: { name: 'extract_vendor_details' } },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    console.error('AI error:', resp.status, errText);
    if (resp.status === 429) throw new Error('AI rate limit exceeded, please retry shortly');
    if (resp.status === 402) throw new Error('AI credits exhausted');
    throw new Error('AI extraction failed');
  }
  const data = await resp.json();
  const args = data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) return {};
  try { return JSON.parse(args); } catch { return {}; }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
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

    const body = await req.json().catch(() => ({}));
    const vendorName: string = (body.vendor_name || '').toString().trim();
    if (!vendorName) {
      return new Response(JSON.stringify({ error: 'vendor_name is required' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const pattern = `%${vendorName}%`;

    // Gather candidate files across quotations and invoices
    type Cand = { source: 'quotation' | 'invoice'; bucket: string; path: string; ref: string };
    const candidates: Cand[] = [];

    const { data: quotes } = await supabase
      .from('quotations')
      .select('id,quotation_number,vendor_name,quotation_file_url,created_at')
      .ilike('vendor_name', pattern)
      .order('created_at', { ascending: false })
      .limit(5);
    for (const q of quotes || []) {
      if (q.quotation_file_url) candidates.push({
        source: 'quotation', bucket: 'quotations', path: q.quotation_file_url,
        ref: q.quotation_number || q.id,
      });
    }

    const { data: invs } = await supabase
      .from('invoices')
      .select('id,invoice_number,vendor_name,invoice_file_url,created_at')
      .ilike('vendor_name', pattern)
      .order('created_at', { ascending: false })
      .limit(5);
    for (const i of invs || []) {
      if (i.invoice_file_url) candidates.push({
        source: 'invoice', bucket: 'invoices', path: i.invoice_file_url,
        ref: i.invoice_number || i.id,
      });
    }

    if (candidates.length === 0) {
      return new Response(JSON.stringify({
        success: false,
        message: 'No quotation or invoice files found for this vendor to scan.',
      }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Merge results from up to 3 candidate documents
    const merged: Record<string, string> = {};
    const sourcesUsed: { source: string; ref: string }[] = [];
    const errors: string[] = [];
    const setIfBlank = (k: string, v?: string) => {
      const val = (v || '').toString().trim();
      if (val && !merged[k]) merged[k] = val;
    };

    for (const c of candidates.slice(0, 3)) {
      try {
        const { data: file, error: dlErr } = await supabase.storage
          .from(c.bucket).download(c.path);
        if (dlErr || !file) { errors.push(`${c.source} ${c.ref}: download failed`); continue; }
        const buf = new Uint8Array(await file.arrayBuffer());
        if (buf.byteLength > 12 * 1024 * 1024) { errors.push(`${c.source} ${c.ref}: file too large`); continue; }
        const b64 = u8ToBase64(buf);
        const extracted = await extractWithAI(b64, vendorName);
        let added = false;
        for (const k of ['contact_person','contact_email','contact_phone','address_line1','address_line2','city','state','country','zip_code']) {
          if (!merged[k] && extracted[k]) { merged[k] = String(extracted[k]).trim(); added = true; }
        }
        if (extracted.vendor_name) setIfBlank('vendor_name', extracted.vendor_name);
        if (added) sourcesUsed.push({ source: c.source, ref: c.ref });
        // Stop once we have a reasonable set of fields
        const have = ['address_line1','city','country','contact_email','contact_phone'].filter(k => merged[k]).length;
        if (have >= 4) break;
      } catch (e: any) {
        errors.push(`${c.source} ${c.ref}: ${e.message || 'extraction failed'}`);
      }
    }

    const filledCount = Object.keys(merged).filter(k => k !== 'vendor_name').length;

    return new Response(JSON.stringify({
      success: filledCount > 0,
      extracted: merged,
      sourcesUsed,
      candidatesScanned: Math.min(candidates.length, 3),
      errors,
      message: filledCount > 0
        ? `Extracted ${filledCount} field${filledCount > 1 ? 's' : ''} from ${sourcesUsed.length} document${sourcesUsed.length > 1 ? 's' : ''}.`
        : 'Scanned available documents but no vendor details could be extracted.',
    }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error: any) {
    console.error('rescan-vendor-details error:', error);
    return new Response(JSON.stringify({ error: error.message || 'Unknown error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
