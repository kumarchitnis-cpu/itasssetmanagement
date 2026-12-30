import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['application/pdf'];

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function parseQuotationWithAI(fileBase64: string): Promise<any> {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  if (!LOVABLE_API_KEY) throw new Error('LOVABLE_API_KEY not configured');

  const prompt = `Analyze this quotation/quote PDF and extract ALL of the following information:
- Quotation Number
- Quotation Date
- Vendor Name (the company issuing the quotation — the seller, NOT the buyer)
- Vendor Contact Person, Email, Phone (the seller's contact info)
- Vendor Address: Address Line 1, Address Line 2, City, State/Province, Country, Zip/Postal Code (the seller's address — do NOT use the buyer/bill-to address)
- Description of Goods/Items (combined description of all line items)
- HSN code(s)
- Quantity / QTY
- Unit Price / Rate
- Total Amount (the grand total)
- Billing Address (if present, the bill-to/buyer address — kept for reference)
- Shipping Address (if present)`;

  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:application/pdf;base64,${fileBase64}` } }
          ]
        }
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'extract_quotation_data',
            description: 'Extract structured quotation data from the PDF',
            parameters: {
              type: 'object',
              properties: {
                quotation_number: { type: 'string', description: 'The quotation number' },
                quotation_date: { type: 'string', description: 'The quotation date in YYYY-MM-DD format' },
                vendor_name: { type: 'string', description: 'The seller/vendor company name' },
                vendor_contact_person: { type: 'string', description: "Seller's contact person name" },
                vendor_contact_email: { type: 'string', description: "Seller's contact email" },
                vendor_contact_phone: { type: 'string', description: "Seller's contact phone" },
                vendor_address_line1: { type: 'string', description: "Seller's address line 1" },
                vendor_address_line2: { type: 'string', description: "Seller's address line 2" },
                vendor_city: { type: 'string', description: "Seller's city" },
                vendor_state: { type: 'string', description: "Seller's state or province" },
                vendor_country: { type: 'string', description: "Seller's country" },
                vendor_zip_code: { type: 'string', description: "Seller's ZIP or postal code" },
                item_description: { type: 'string', description: 'Description of goods/items' },
                hsn: { type: 'string', description: 'HSN code(s)' },
                quantity: { type: 'number', description: 'Total quantity' },
                unit_price: { type: 'number', description: 'Unit price / rate' },
                total_amount: { type: 'number', description: 'Grand total amount' },
                billing_address: { type: 'string', description: 'Buyer/bill-to address (kept for reference)' },
                shipping_address: { type: 'string', description: 'Shipping address' },
              },
              required: ['quotation_number'],
              additionalProperties: false
            }
          }
        }
      ],
      tool_choice: { type: 'function', function: { name: 'extract_quotation_data' } },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('AI API error:', response.status, errorText);
    if (response.status === 429) throw new Error('AI rate limit exceeded, please try again later');
    if (response.status === 402) throw new Error('AI credits exhausted, please add funds');
    throw new Error('Failed to parse quotation with AI');
  }

  const data = await response.json();
  const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];

  if (toolCall?.function?.arguments) {
    return JSON.parse(toolCall.function.arguments);
  }

  const content = data.choices?.[0]?.message?.content || '{}';
  const jsonMatch = content.match(/```json\n?([\s\S]*?)\n?```/) || content.match(/({[\s\S]*})/);
  const jsonStr = jsonMatch ? jsonMatch[1] : content;
  return JSON.parse(jsonStr.trim());
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: roleCheck } = await supabaseClient
      .from('user_roles').select('role').eq('user_id', user.id)
      .in('role', ['admin', 'manager']).single();

    if (!roleCheck) {
      return new Response(JSON.stringify({ error: 'Only admins and managers can upload quotations' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return new Response(JSON.stringify({ error: 'Missing file' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (file.size > MAX_FILE_SIZE) {
      return new Response(JSON.stringify({ error: 'File size exceeds 10MB limit' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return new Response(JSON.stringify({ error: 'Only PDF files are allowed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const fileBuffer = await file.arrayBuffer();
    const base64File = uint8ArrayToBase64(new Uint8Array(fileBuffer));

    console.log('Parsing quotation with AI...');
    const parsedData = await parseQuotationWithAI(base64File);
    console.log('Parsed quotation data:', parsedData);

    const timestamp = Date.now();
    const sanitizedFileName = `quotation-${timestamp}.pdf`;

    const { error: uploadError } = await supabaseClient.storage
      .from('quotations')
      .upload(sanitizedFileName, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      console.error('Upload error:', uploadError);
      throw uploadError;
    }

    const quotationData = {
      quotation_number: parsedData.quotation_number || `QT-${timestamp}`,
      quotation_date: parsedData.quotation_date || new Date().toISOString().split('T')[0],
      vendor_name: parsedData.vendor_name || null,
      vendor_contact_person: parsedData.vendor_contact_person || null,
      vendor_contact_email: parsedData.vendor_contact_email || null,
      vendor_contact_phone: parsedData.vendor_contact_phone || null,
      vendor_address_line1: parsedData.vendor_address_line1 || null,
      vendor_address_line2: parsedData.vendor_address_line2 || null,
      vendor_city: parsedData.vendor_city || null,
      vendor_state: parsedData.vendor_state || null,
      vendor_country: parsedData.vendor_country || null,
      vendor_zip_code: parsedData.vendor_zip_code || null,
      item_description: parsedData.item_description || null,
      hsn: parsedData.hsn || null,
      quantity: parsedData.quantity || null,
      unit_price: parsedData.unit_price || null,
      total_amount: parsedData.total_amount || null,
      billing_address: parsedData.billing_address || null,
      shipping_address: parsedData.shipping_address || null,
      quotation_file_url: sanitizedFileName,
      status: 'pending',
    };

    const { data: quotationRecord, error: insertError } = await supabaseClient
      .from('quotations').insert([quotationData]).select().single();

    if (insertError) {
      await supabaseClient.storage.from('quotations').remove([sanitizedFileName]);
      throw insertError;
    }

    return new Response(
      JSON.stringify({ success: true, quotationData: quotationRecord, parsedData }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('Error in upload-quotation:', error);
    return new Response(JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
