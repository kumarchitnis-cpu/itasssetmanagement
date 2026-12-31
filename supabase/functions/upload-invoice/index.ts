import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = ['application/pdf'];

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function parseInvoiceWithAI(fileBase64: string): Promise<any> {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  
  if (!LOVABLE_API_KEY) {
    throw new Error('LOVABLE_API_KEY not configured');
  }

  const prompt = `Analyze this invoice PDF and extract ALL of the following information:
- Invoice Number
- PO Number (Purchase Order Number)
- Invoice Date, Due Date / Payment Due Date
- Vendor Name (the company issuing the invoice — the seller/supplier, NOT the bill-to/buyer)
- Vendor Contact Person, Email, Phone (printed on the invoice for the seller)
- Vendor Billing Address: Address Line 1, Address Line 2, City, State/Province, Country, Zip/Postal Code (the seller's address — do NOT use the bill-to/buyer address)
- Description of Goods/Items (combined description of all line items)
- HSN code(s)
- Quantity / QTY (total quantity or comma-separated if multiple)
- Unit Price / Rate
- Taxable Amount / Subtotal (before taxes)
- Discount, Freight / Shipping charges
- CGST percent and amount, SGST percent and amount, IGST percent and amount (Indian GST breakdown when present)
- TDS percent and TDS amount (Tax Deducted at Source, if any)
- Round-off adjustment
- Total Amount (the grand total / net payable amount)
- Bank Details: Bank Name, Account Number, IFSC Code, Branch Name
- Physical hardware asset details only: manufacturer/brand, model, and serial number. Never place software product names, publishers, activation codes, license keys, or subscription identifiers in these hardware fields.
- Software license details for every software/license line item, when present: Product Name, Publisher, License Key or Activation Code, License Type/Plan, Number of Seats/Users, Start/Activation Date, Expiry/Renewal Date, Support/Subscription Term, and line item cost. Do not infer missing values; return an empty array when the invoice contains no software license.`;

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
            { 
              type: 'image_url', 
              image_url: {
                url: `data:application/pdf;base64,${fileBase64}`
              }
            }
          ]
        }
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'extract_invoice_data',
            description: 'Extract structured invoice data from the PDF',
            parameters: {
              type: 'object',
              properties: {
                invoice_number: { type: 'string', description: 'The invoice number' },
                po_number: { type: 'string', description: 'The purchase order number' },
                invoice_date: { type: 'string', description: 'The invoice date in YYYY-MM-DD format' },
                vendor_name: { type: 'string', description: 'The vendor/company name issuing the invoice (seller, not buyer)' },
                vendor_contact_person: { type: 'string', description: 'Seller contact person name on the invoice' },
                vendor_contact_email: { type: 'string', description: 'Seller contact email on the invoice' },
                vendor_contact_phone: { type: 'string', description: 'Seller contact phone on the invoice' },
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
                taxable_amount: { type: 'number', description: 'Subtotal before taxes' },
                discount: { type: 'number', description: 'Discount amount' },
                freight: { type: 'number', description: 'Freight / shipping charges' },
                cgst_pct: { type: 'number', description: 'CGST percentage' },
                cgst_amount: { type: 'number', description: 'CGST amount' },
                sgst_pct: { type: 'number', description: 'SGST percentage' },
                sgst_amount: { type: 'number', description: 'SGST amount' },
                igst_pct: { type: 'number', description: 'IGST percentage' },
                igst_amount: { type: 'number', description: 'IGST amount' },
                tds_pct: { type: 'number', description: 'TDS percentage' },
                tds_amount: { type: 'number', description: 'TDS amount' },
                round_off: { type: 'number', description: 'Round-off adjustment' },
                total_amount: { type: 'number', description: 'Grand total / net payable amount' },
                due_date: { type: 'string', description: 'Payment due date in YYYY-MM-DD format' },
                bank_name: { type: 'string', description: 'Bank name for payment' },
                bank_account_number: { type: 'string', description: 'Bank account number' },
                bank_ifsc: { type: 'string', description: 'Bank IFSC code' },
                bank_branch: { type: 'string', description: 'Bank branch name' },
                make: { type: 'string', description: 'Make/Brand of the asset' },
                model: { type: 'string', description: 'Model of the asset' },
                serial_number: { type: 'string', description: 'Serial number of the asset' },
                software_licenses: {
                  type: 'array',
                  description: 'Software license products explicitly listed on the invoice. Empty when none are present.',
                  items: {
                    type: 'object',
                    properties: {
                      product_name: { type: 'string', description: 'Software product or plan name' },
                      publisher: { type: 'string', description: 'Software publisher/vendor brand' },
                      license_key: { type: 'string', description: 'Activation/license key exactly as printed, if present' },
                      license_type: { type: 'string', description: 'Perpetual, subscription, volume, OEM, trial, or printed plan type' },
                      seats_total: { type: 'integer', description: 'Number of users/seats/licenses purchased' },
                      start_date: { type: 'string', description: 'License activation/start date in YYYY-MM-DD format' },
                      expiry_date: { type: 'string', description: 'License expiry/end date in YYYY-MM-DD format' },
                      support_term: { type: 'string', description: 'Printed subscription/support duration or renewal terms' },
                      cost: { type: 'number', description: 'Invoice amount for this license line item' }
                    },
                    required: ['product_name'],
                    additionalProperties: false
                  }
                }
              },
              required: ['invoice_number', 'software_licenses'],
              additionalProperties: false
            }
          }
        }
      ],
      tool_choice: { type: 'function', function: { name: 'extract_invoice_data' } },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('AI API error:', response.status, errorText);
    if (response.status === 429) throw new Error('AI rate limit exceeded, please try again later');
    if (response.status === 402) throw new Error('AI credits exhausted, please add funds');
    throw new Error('Failed to parse invoice with AI');
  }

  const data = await response.json();
  const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
  
  if (toolCall?.function?.arguments) {
    return JSON.parse(toolCall.function.arguments);
  }
  
  // Fallback: try parsing content directly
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

    // Verify user is authenticated
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    
    if (userError || !user) {
      console.error('Auth error:', userError);
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if user is admin or manager
    const { data: roleCheck } = await supabaseClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .in('role', ['admin', 'manager'])
      .single();

    if (!roleCheck) {
      return new Response(
        JSON.stringify({ error: 'Only admins and managers can upload invoices' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const formData = await req.formData();
    const invoiceId = String(formData.get('invoice_id') || '');
    const action = String(formData.get('action') || '');
    let file = formData.get('file') as File | null;

    // Existing invoices can be re-scanned from their private storage object so
    // license import also works for invoices uploaded before this extraction feature.
    if (action === 'extract-software-license' && !invoiceId) {
      return new Response(JSON.stringify({ error: 'Missing invoice_id for license extraction' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (action === 'extract-software-license') {
      const { data: existingInvoice, error: invoiceLookupError } = await supabaseClient
        .from('invoices')
        .select('id, invoice_file_url')
        .eq('id', invoiceId)
        .maybeSingle();
      if (invoiceLookupError) throw invoiceLookupError;
      if (!existingInvoice) {
        return new Response(JSON.stringify({ error: 'Invoice was not found. Refresh the license dialog and try again.' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (!existingInvoice.invoice_file_url) {
        return new Response(JSON.stringify({ error: 'This invoice does not have an uploaded PDF attached.' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const { data: invoicePdf, error: downloadError } = await supabaseClient.storage
        .from('invoices')
        .download(existingInvoice.invoice_file_url);
      if (downloadError || !invoicePdf) {
        console.error('Invoice PDF download failed:', downloadError);
        throw new Error(`Unable to read the uploaded invoice PDF: ${downloadError?.message || 'file not found in invoices storage'}`);
      }
      file = new File([invoicePdf], existingInvoice.invoice_file_url, { type: 'application/pdf' });
    }

    if (!file) {
      return new Response(
        JSON.stringify({ error: 'Missing file' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return new Response(
        JSON.stringify({ error: `File size exceeds maximum of ${MAX_FILE_SIZE / 1024 / 1024}MB` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return new Response(
        JSON.stringify({ error: 'Only PDF files are allowed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Reading file buffer...');
    const fileBuffer = await file.arrayBuffer();
    
    // Convert to base64 properly
    console.log('Converting to base64...');
    const base64File = uint8ArrayToBase64(new Uint8Array(fileBuffer));
    
    // Parse invoice with AI using vision
    console.log('Parsing invoice with AI vision...');
    const parsedData = await parseInvoiceWithAI(base64File);
    const { software_licenses: extractedLicenses = [], ...safeParsedData } = parsedData;
    console.log('Parsed invoice data:', safeParsedData);

    if (action === 'extract-software-license') {
      const softwareLicenseDetails = Array.isArray(extractedLicenses) ? extractedLicenses : [];
      const { error: updateError } = await supabaseClient
        .from('invoices')
        .update({ software_license_details: softwareLicenseDetails })
        .eq('id', invoiceId);
      if (updateError) throw updateError;
      return new Response(JSON.stringify({ success: true, software_license_details: softwareLicenseDetails }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Find matching PO by po_number if provided (also resolves vendor_id)
    let po_id = null;
    let vendor_id: string | null = null;
    if (parsedData.po_number) {
      const { data: poData } = await supabaseClient
        .from('purchase_orders')
        .select('id, vendor_id')
        .eq('po_number', parsedData.po_number)
        .maybeSingle();

      if (poData) {
        po_id = poData.id;
        vendor_id = poData.vendor_id;
        console.log('Found matching PO:', po_id);
      }
    }

    // Fallback vendor match by name
    if (!vendor_id && parsedData.vendor_name) {
      const { data: vRow } = await supabaseClient
        .from('vendors')
        .select('id')
        .ilike('vendor_name', parsedData.vendor_name.trim())
        .maybeSingle();
      if (vRow) vendor_id = vRow.id;
    }

    // Duplicate invoice detection (same vendor + invoice number)
    let duplicate_of: string | null = null;
    if (parsedData.invoice_number && vendor_id) {
      const { data: existingInv } = await supabaseClient
        .from('invoices')
        .select('id, invoice_number')
        .eq('vendor_id', vendor_id)
        .ilike('invoice_number', parsedData.invoice_number.trim())
        .maybeSingle();
      if (existingInv) {
        duplicate_of = existingInv.id;
        console.warn('Duplicate invoice detected:', existingInv.id);
      }
    }


    // Sanitize filename
    const fileExt = file.name.split('.').pop()?.toLowerCase();
    const timestamp = Date.now();
    const sanitizedFileName = `invoice-${timestamp}.${fileExt}`;
    
    if (sanitizedFileName.includes('..') || sanitizedFileName.includes('/') || sanitizedFileName.includes('\\')) {
      return new Response(
        JSON.stringify({ error: 'Invalid filename' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Upload file to storage
    console.log('Uploading file to storage...');
    const { error: uploadError } = await supabaseClient.storage
      .from('invoices')
      .upload(sanitizedFileName, file, {
        contentType: file.type,
        upsert: false
      });

    if (uploadError) {
      console.error('Upload error:', uploadError);
      throw uploadError;
    }

    // Create invoice record with parsed data and processing status
    const invoiceData: any = {
      invoice_number: parsedData.invoice_number || `INV-${timestamp}`,
      po_id: po_id,
      invoice_date: parsedData.invoice_date || new Date().toISOString().split('T')[0],
      invoice_file_url: sanitizedFileName,
      status: 'processing',
      po_number_text: parsedData.po_number || null,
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
      taxable_amount: parsedData.taxable_amount ?? null,
      discount: parsedData.discount ?? 0,
      freight: parsedData.freight ?? 0,
      cgst_pct: parsedData.cgst_pct ?? null,
      cgst_amount: parsedData.cgst_amount ?? null,
      sgst_pct: parsedData.sgst_pct ?? null,
      sgst_amount: parsedData.sgst_amount ?? null,
      igst_pct: parsedData.igst_pct ?? null,
      igst_amount: parsedData.igst_amount ?? null,
      tds_pct: parsedData.tds_pct ?? null,
      tds_amount: parsedData.tds_amount ?? null,
      round_off: parsedData.round_off ?? 0,
      due_date: parsedData.due_date || null,
      vendor_id: vendor_id,
      duplicate_of_invoice_id: duplicate_of,
      approval_status: 'pending',
      bank_name: parsedData.bank_name || null,
      bank_account_number: parsedData.bank_account_number || null,
      bank_ifsc: parsedData.bank_ifsc || null,
      bank_branch: parsedData.bank_branch || null,
      make: parsedData.make || null,
      model: parsedData.model || null,
      serial_number: parsedData.serial_number || null,
      software_license_details: Array.isArray(extractedLicenses) ? extractedLicenses : [],
    };

    console.log('Creating invoice record:', {
      invoice_number: invoiceData.invoice_number,
      vendor_id: invoiceData.vendor_id,
      software_license_count: invoiceData.software_license_details.length,
    });
    const { data: invoiceRecord, error: insertError } = await supabaseClient
      .from('invoices')
      .insert([invoiceData])
      .select()
      .single();

    if (insertError) {
      console.error('Insert error:', insertError);
      // Clean up uploaded file
      await supabaseClient.storage.from('invoices').remove([sanitizedFileName]);
      throw insertError;
    }

    // Do not turn software-only license details into a hardware asset.
    let assetRecord = null;
    const hasSoftwareLicenses = Array.isArray(extractedLicenses) && extractedLicenses.length > 0;
    const hasPhysicalHardware = Boolean(parsedData.serial_number)
      || (!hasSoftwareLicenses && Boolean(parsedData.make || parsedData.model));
    if (hasPhysicalHardware) {
      console.log('Auto-creating asset from extracted invoice data...');
      const assetData = {
        invoice_id: invoiceRecord.id,
        make: parsedData.make || null,
        model: parsedData.model || null,
        serial_number: parsedData.serial_number || null,
        status: 'Active',
        warranty_lookup_status: 'pending',
      };
      
      const { data: createdAsset, error: assetError } = await supabaseClient
        .from('assets')
        .insert([assetData])
        .select()
        .single();
      
      if (assetError) {
        console.error('Error creating asset:', assetError);
        // Continue - asset creation failure won't fail the invoice upload
      } else {
        assetRecord = createdAsset;
        console.log('Asset auto-created:', assetRecord.id);
        
        // Log asset creation in audit_logs
        await supabaseClient.from('audit_logs').insert({
          user_id: user.id,
          action: 'asset_auto_create',
          table_name: 'assets',
          record_id: assetRecord.id,
          new_data: { 
            auto_created_from_invoice: invoiceRecord.id,
            source: 'invoice_upload',
            extracted_data: {
              make: parsedData.make,
              model: parsedData.model,
              serial_number: parsedData.serial_number,
            }
          },
        });

        // Trigger warranty lookup asynchronously
        if (parsedData.make && parsedData.serial_number) {
          console.log('Queueing warranty lookup for auto-created asset...');
          // Queue warranty lookup as a background task
          const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
          const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY');
          
          try {
            // Send warranty lookup request asynchronously
            fetch(`${SUPABASE_URL}/functions/v1/warranty-lookup`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
              },
              body: JSON.stringify({
                asset_id: assetRecord.id,
                make: parsedData.make,
                serial_number: parsedData.serial_number,
              }),
            }).catch(err => console.error('Failed to queue warranty lookup:', err));
          } catch (error) {
            console.error('Error queueing warranty lookup:', error);
          }
        }
      }
    }

    // Create signed URL
    const { data: signedUrlData, error: signedUrlError } = await supabaseClient.storage
      .from('invoices')
      .createSignedUrl(sanitizedFileName, 3600);

    if (signedUrlError) {
      console.error('Signed URL error:', signedUrlError);
    }

    // Log the upload in audit_logs
    await supabaseClient.from('audit_logs').insert({
      user_id: user.id,
      action: 'invoice_upload',
      table_name: 'invoices',
      record_id: invoiceRecord.id,
      new_data: { 
        file_name: sanitizedFileName, 
        file_size: file.size,
        parsed_data: { ...safeParsedData, software_license_count: Array.isArray(extractedLicenses) ? extractedLicenses.length : 0 }
      },
    });

    console.log(`Invoice uploaded and processed successfully: ${sanitizedFileName} by user ${user.id}`);

    const messages: string[] = ['Invoice uploaded successfully'];
    if (duplicate_of) messages.push(`⚠️ Possible duplicate of existing invoice (${duplicate_of})`);
    if (assetRecord) messages.push(`Asset auto-created (${assetRecord.id})`);

    return new Response(
      JSON.stringify({
        success: true,
        signedUrl: signedUrlData?.signedUrl,
        fileName: sanitizedFileName,
        invoiceData: invoiceRecord,
        assetData: assetRecord,
        parsedData,
        duplicateOfInvoiceId: duplicate_of,
        message: messages.join('. '),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('Error in upload-invoice function:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
