# Editable escalation message templates

Add a template editor so admins control the wording of escalation messages per channel (in-app, email, Slack, SMS), with variable placeholders that get substituted at send time.

## Variables

Supported placeholders (inserted as `{{name}}`):

- `{{vendor_name}}`, `{{invoice_number}}`, `{{invoice_amount}}`, `{{due_date}}`
- `{{days_overdue}}`, `{{escalation_level}}`, `{{level_label}}`
- `{{recipient_name}}`, `{{invoice_link}}`

## Settings UI (Settings → AP Escalation)

A new "Message Templates" section below the escalation levels:

- Tabs or accordion per channel: In-app, Email, Slack, SMS.
- In-app: Title + Message fields. Email: Subject + Body (HTML allowed). Slack: single message field. SMS: single short message field with a character counter.
- A clickable list of available variables that inserts the placeholder into the focused field.
- Live preview rendered with sample data.
- "Reset to default" per channel.
- Templates are stored inside the existing `ap_escalation` settings record (new `templates` key), so no schema change is required. Missing/empty templates fall back to the current hardcoded wording.

## Escalation delivery

`payment-reminders` edge function:

- Load `templates` from the `ap_escalation` setting.
- Fetch vendor names for the invoices being processed (currently only `vendor_id` is selected) so `{{vendor_name}}` resolves; fall back to "Vendor" when unavailable.
- Render templates with a small substitution helper (unknown placeholders resolve to an empty string) and use the results for in-app notification title/message, email subject/HTML, Slack text, and the SMS record.
- Keep existing behaviour unchanged when no templates are configured, and keep audit logging as-is.

## Technical notes

- `src/pages/Settings.tsx`: extend `APEscalationValue` with `templates?: Record<'in_app'|'email'|'slack'|'sms', { subject?: string; title?: string; body: string }>`; add the editor component and defaults; save through the existing `app_settings` upsert.
- New `src/lib/escalationTemplates.ts`: default templates, variable metadata, and the `renderTemplate(str, vars)` helper used by the Settings preview.
- `supabase/functions/payment-reminders/index.ts`: mirror the defaults and renderer locally (edge functions cannot import from `src/`), then redeploy the function.
