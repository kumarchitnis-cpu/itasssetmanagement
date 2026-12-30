export type EscalationChannel = "in_app" | "email" | "slack" | "sms";

export type EscalationTemplate = {
  subject?: string;
  title?: string;
  body: string;
};

export type EscalationTemplates = Partial<Record<EscalationChannel, EscalationTemplate>>;

export const ESCALATION_VARIABLES: { key: string; label: string }[] = [
  { key: "vendor_name", label: "Vendor name" },
  { key: "invoice_number", label: "Invoice number" },
  { key: "invoice_amount", label: "Invoice amount" },
  { key: "due_date", label: "Due date" },
  { key: "days_overdue", label: "Days overdue" },
  { key: "escalation_level", label: "Escalation level" },
  { key: "level_label", label: "Level label" },
  { key: "recipient_name", label: "Recipient name" },
  { key: "invoice_link", label: "Invoice link" },
];

export const DEFAULT_ESCALATION_TEMPLATES: Record<EscalationChannel, EscalationTemplate> = {
  in_app: {
    title: "Escalation L{{escalation_level}}: Invoice {{invoice_number}} overdue {{days_overdue}}d",
    body: "{{level_label}} — {{vendor_name}} invoice was due on {{due_date}} ({{invoice_amount}}).",
  },
  email: {
    subject: "Escalation L{{escalation_level}}: Invoice {{invoice_number}} overdue {{days_overdue}} days",
    body: `<h2>Invoice {{invoice_number}} is overdue</h2>
<p>Hi {{recipient_name}},</p>
<p>{{level_label}} — the invoice from <strong>{{vendor_name}}</strong> is <strong>{{days_overdue}} days</strong> past due.</p>
<p>Amount: <strong>{{invoice_amount}}</strong><br/>Due date: {{due_date}}</p>
<p><a href="{{invoice_link}}">Open invoice</a></p>`,
  },
  slack: {
    body: ":rotating_light: *Escalation L{{escalation_level}}* — Invoice {{invoice_number}} ({{vendor_name}}) is {{days_overdue}} days overdue. Amount {{invoice_amount}}, due {{due_date}}.",
  },
  sms: {
    body: "Invoice {{invoice_number}} ({{vendor_name}}) is {{days_overdue}}d overdue. {{invoice_amount}} due {{due_date}}.",
  },
};

export function renderTemplate(tpl: string, vars: Record<string, string | number | undefined>): string {
  return String(tpl || "").replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) => {
    const v = vars[key.toLowerCase()];
    return v === undefined || v === null ? "" : String(v);
  });
}

export const SAMPLE_ESCALATION_VARS: Record<string, string> = {
  vendor_name: "Acme Technologies Pvt Ltd",
  invoice_number: "INV-2026-0142",
  invoice_amount: "₹2,45,000",
  due_date: "2026-07-10",
  days_overdue: "21",
  escalation_level: "2",
  level_label: "Escalate to backup",
  recipient_name: "Priya Sharma",
  invoice_link: "https://itasssetmanagement.lovable.app/invoices/abc123",
};
