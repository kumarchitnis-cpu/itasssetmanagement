// Warranty Lookup edge function
// Architecture: manufacturer detection -> vendor connector -> normalized result
// Real vendor APIs (Apple GSX, Dell TechDirect, HP Warranty, Lenovo, Cisco SNTC, HPE)
// require enterprise partner credentials. Each connector below has a clearly marked
// integration point where the real API call should be plugged in. Until those creds
// are configured, connectors return deterministic mock data so the full UI workflow
// (loading, success, expiring-soon, expired, not-found, failed) is exercised end-to-end.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";

type WarrantyStatus = "Active" | "Expired" | "Expiring Soon" | "Not Found" | "";

interface WarrantyResult {
  serialNumber: string;
  brand: string;
  model: string;
  warranty: {
    status: WarrantyStatus;
    startDate: string;
    endDate: string;
    coverageType: string;
    supportLevel: string;
  };
  source: "api" | "mock" | "inferred" | "manual";
  lastChecked: string;
  notes: string;
}

// ---------- Manufacturer detection ----------
type Manufacturer = "Apple" | "Dell" | "HP" | "HPE" | "Aruba" | "Lenovo" | "Cisco" | "Fortinet" | "Unknown";

function detectManufacturer(serial: string, brandHint?: string): Manufacturer {
  const hint = (brandHint || "").toLowerCase().trim();
  if (hint.includes("apple")) return "Apple";
  if (hint.includes("dell")) return "Dell";
  if (hint === "hp" || hint.includes("hewlett-packard") || hint.includes("hewlett packard") || hint.includes("proliant")) {
    return hint.includes("hpe") || hint.includes("proliant") ? "HPE" : "HP";
  }
  if (hint.includes("aruba")) return "Aruba";
  if (hint.includes("hpe") || hint.includes("enterprise")) return "HPE";
  if (hint.includes("lenovo") || hint.includes("thinkpad")) return "Lenovo";
  if (hint.includes("cisco") || hint.includes("meraki")) return "Cisco";
  if (hint.includes("fortinet") || hint.includes("fortigate") || hint.includes("fortiswitch") || hint.includes("fortiap")) return "Fortinet";

  const s = serial.toUpperCase().trim();
  // Fortinet: model-prefixed serials e.g. FGT60ETK..., FG100E..., FS108E..., FAP..., FWF...
  if (/^(FGT|FG[0-9]|FS[0-9]|FSW|FAP|FWF|FAZ|FMG|FAC|FEX|FTK)[A-Z0-9]{6,20}$/.test(s)) return "Fortinet";
  // Aruba: instant AP / switch serials often CN..., SG..., or model-prefixed
  if (/^(CN[A-Z]{2}|SG[A-Z]{2}|TW[A-Z]{2})[A-Z0-9]{6,10}$/.test(s)) return "Aruba";
  // Apple: legacy 11/12-char serials starting with letter, or modern 10-char randomized
  if (/^[A-Z0-9]{10}$/.test(s) && /^[CDFGHJKMNPQRTVWXYZ]/.test(s)) return "Apple";
  if (/^C0[12][A-Z0-9]{8,10}$/.test(s)) return "Apple";
  // Dell Service Tag: 7 alphanumeric chars
  if (/^[A-Z0-9]{7}$/.test(s)) return "Dell";
  // HP: typical 10-char prefixed CN/SG/MX/USA etc.
  if (/^(CN|SG|MX|USA|TW|MY|CZ|5CD|5CG|2UA|MXL)[A-Z0-9]{6,9}$/.test(s)) return "HP";
  // Lenovo MTM: 4-char prefix then dash, but serial usually 7-8 alphanumeric
  if (/^(MJ|PC|R9|S1|PF|LR)[A-Z0-9]{6,8}$/.test(s)) return "Lenovo";
  // Cisco: FCH, FDO, FOC, FTX, JAB prefixes
  if (/^(FCH|FDO|FOC|FTX|JAB|JMX|SAL)[A-Z0-9]{7,9}$/.test(s)) return "Cisco";
  // HPE ProLiant/Aruba serial often starts with CZ, USE, SGH, MXQ
  if (/^(CZ|USE|SGH|MXQ|2M2)[A-Z0-9]{7,9}$/.test(s)) return "HPE";
  return "Unknown";
}

// ---------- Vendor connector abstraction ----------
abstract class VendorConnector {
  abstract readonly name: Manufacturer;
  abstract lookup(serial: string): Promise<WarrantyResult>;

  protected mockResult(
    serial: string,
    model: string,
    coverageType: string,
    supportLevel: string,
    yearsOffsetStart: number,
    yearsCoverage: number,
  ): WarrantyResult {
    const start = new Date();
    start.setFullYear(start.getFullYear() - yearsOffsetStart);
    const end = new Date(start);
    end.setFullYear(start.getFullYear() + yearsCoverage);
    const now = new Date();
    const daysToEnd = Math.floor((end.getTime() - now.getTime()) / 86400000);
    let status: WarrantyStatus = "Active";
    if (daysToEnd < 0) status = "Expired";
    else if (daysToEnd <= 30) status = "Expiring Soon";

    return {
      serialNumber: serial,
      brand: this.name,
      model,
      warranty: {
        status,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        coverageType,
        supportLevel,
      },
      source: "mock",
      lastChecked: now.toISOString(),
      notes: `Mock response (no live ${this.name} API credentials configured). Replace VendorConnector.lookup() with real API call.`,
    };
  }
}

class AppleConnector extends VendorConnector {
  readonly name = "Apple" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with real Apple GSX API call. GSX requires Apple-approved partner credentials.
    // Until then, return deterministic mock based on serial hash.
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    const yearsOffsetStart = (hash % 3); // 0-2 years ago
    return this.mockResult(serial, "MacBook Pro", "AppleCare+", "Premium", yearsOffsetStart, 3);
  }
}

class DellConnector extends VendorConnector {
  readonly name = "Dell" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with Dell TechDirect Warranty API (requires API key + client ID).
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "Latitude / OptiPlex", "ProSupport", "Next Business Day", (hash % 4), 4);
  }
}

class HPConnector extends VendorConnector {
  readonly name = "HP" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with HP Warranty Check API (requires partner key).
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "EliteBook / ProBook", "HP Care Pack", "Standard", (hash % 3), 3);
  }
}

class HPEConnector extends VendorConnector {
  readonly name = "HPE" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with HPE Pointnext / iLO support entitlement API.
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "ProLiant Server", "HPE Foundation Care", "24x7", (hash % 4), 5);
  }
}

class LenovoConnector extends VendorConnector {
  readonly name = "Lenovo" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with Lenovo Partner Warranty API.
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "ThinkPad / ThinkCentre", "Premier Support", "Onsite", (hash % 3), 3);
  }
}

class CiscoConnector extends VendorConnector {
  readonly name = "Cisco" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with Cisco Smart Net Total Care API (requires CCO + API client).
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "Catalyst / Meraki", "SmartNet", "24x7x4", (hash % 5), 5);
  }
}

class FortinetConnector extends VendorConnector {
  readonly name = "Fortinet" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with FortiCare Asset Management API (requires FortiCloud API token).
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    const model = serial.toUpperCase().startsWith("FGT") ? "FortiGate"
      : serial.toUpperCase().startsWith("FS") ? "FortiSwitch"
      : serial.toUpperCase().startsWith("FAP") ? "FortiAP"
      : "Fortinet Device";
    return this.mockResult(serial, model, "FortiCare", "24x7", (hash % 3), 3);
  }
}

class ArubaConnector extends VendorConnector {
  readonly name = "Aruba" as const;
  async lookup(serial: string): Promise<WarrantyResult> {
    // TODO: replace with HPE Aruba Support / Asset Management API (requires HPE Passport).
    const hash = serial.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return this.mockResult(serial, "Aruba AP / Switch", "Aruba Foundation Care", "Next Business Day", (hash % 3), 3);
  }
}

class WarrantyService {
  private connectors: Partial<Record<Manufacturer, VendorConnector>> = {
    Apple: new AppleConnector(),
    Dell: new DellConnector(),
    HP: new HPConnector(),
    HPE: new HPEConnector(),
    Aruba: new ArubaConnector(),
    Lenovo: new LenovoConnector(),
    Cisco: new CiscoConnector(),
    Fortinet: new FortinetConnector(),
  };


  async lookupWarranty(serial: string, manufacturer: Manufacturer): Promise<WarrantyResult> {
    const c = this.connectors[manufacturer];
    if (!c) {
      return {
        serialNumber: serial,
        brand: manufacturer,
        model: "",
        warranty: { status: "Not Found", startDate: "", endDate: "", coverageType: "", supportLevel: "" },
        source: "inferred",
        lastChecked: new Date().toISOString(),
        notes: `Manufacturer "${manufacturer}" not supported. Add a VendorConnector to enable lookup.`,
      };
    }
    // Connection timeout guard
    return await Promise.race([
      c.lookup(serial),
      new Promise<WarrantyResult>((_, reject) =>
        setTimeout(() => reject(new Error("Connection timeout")), 15000)
      ),
    ]);
  }
}

// ---------- HTTP handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized", fallback: true }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userRes.user) return json({ error: "Unauthorized", fallback: true }, 401);
    const userId = userRes.user.id;

    // Role check: only admin/manager may write warranty updates to asset records
    const { data: roleRow } = await userClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin", "manager"])
      .maybeSingle();
    const isPrivileged = !!roleRow;

    const body = await req.json().catch(() => ({}));
    const serialNumber: string = (body.serialNumber || "").toString().trim();
    const brandHint: string = (body.manufacturer || body.brand || "").toString().trim();
    const assetId: string | undefined = body.assetId;

    if (!serialNumber || serialNumber.length < 3 || serialNumber.length > 64) {
      return json({
        error: "Invalid Serial Number",
        fallback: true,
        result: {
          serialNumber, brand: "", model: "",
          warranty: { status: "Not Found", startDate: "", endDate: "", coverageType: "", supportLevel: "" },
          source: "manual", lastChecked: new Date().toISOString(),
          notes: "Serial number must be 3-64 characters.",
        } satisfies WarrantyResult,
      }, 400);
    }

    const manufacturer = detectManufacturer(serialNumber, brandHint);
    const service = new WarrantyService();

    let result: WarrantyResult;
    try {
      result = await service.lookupWarranty(serialNumber, manufacturer);
    } catch (e) {
      const msg = (e as Error).message || "Vendor lookup failed";
      const errorType = msg.includes("timeout") ? "Connection Timeout"
        : msg.includes("rate") ? "Rate Limit Exceeded"
        : "Vendor API Unavailable";
      // Persist failure state (only for privileged users; RLS would otherwise block writes)
      if (assetId && isPrivileged) {
        const admin = createClient(supabaseUrl, serviceKey);
        await admin.from("assets").update({
          warranty_lookup_status: "failed",
          warranty_error_message: errorType,
        }).eq("id", assetId);
      }
      return json({ error: errorType, fallback: true, detail: msg }, 200);
    }

    // Persist on asset
    if (assetId && isPrivileged) {
      const admin = createClient(supabaseUrl, serviceKey);
      const lookupStatus = result.warranty.status === "Not Found" || !result.warranty.status
        ? "not_found" : "success";
      await admin.from("assets").update({
        warranty_start: result.warranty.startDate || null,
        warranty_end: result.warranty.endDate || null,
        warranty_status: result.warranty.status || null,
        warranty_lookup_status: lookupStatus,
        support_level: result.warranty.supportLevel || result.warranty.coverageType || null,
        service_tag_coverage: result.notes || null,
        warranty_error_message: null,
        make: result.brand || undefined,
        model: result.model || undefined,
      }).eq("id", assetId);

      // Audit log
      await admin.rpc("log_audit_entry", {
        _action: "warranty_lookup",
        _table_name: "assets",
        _record_id: assetId,
        _old_data: null,
        _new_data: {
          serialNumber, manufacturer, source: result.source,
          status: result.warranty.status, endDate: result.warranty.endDate,
        },
        _user_agent: req.headers.get("user-agent") || null,
      } as any).then(() => {}).catch(() => {});
    }

    return json({ result });
  } catch (e) {
    return json({ error: (e as Error).message, fallback: true }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
