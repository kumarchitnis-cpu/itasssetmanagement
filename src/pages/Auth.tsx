import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Server,
  Laptop,
  Cloud,
  Network,
  Shield,
  ShoppingCart,
  BadgeCheck,
  BarChart3,
  Sun,
  Moon,
  Globe,
  Loader2,
  Users,
  Building2,
  AlertTriangle,
  Boxes,
  Lock as LockIcon,
} from "lucide-react";
import { setRememberSession, supabase } from "@/integrations/supabase/client";
import { appUrl } from "@/lib/appUrl";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { z } from "zod";

const signInSchema = z.object({
  email: z.string().email("Invalid email address").max(255),
  // Existing accounts may use passwords that predate the current signup rules.
  password: z.string().min(1, "Enter your password").max(100),
});

const signUpSchema = z.object({
  email: z.string().email("Invalid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(100)
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character"),
});

const FLOATING_ICONS = [
  { Icon: Server, top: "8%", left: "10%", delay: 0, label: "Servers" },
  { Icon: Laptop, top: "18%", left: "70%", delay: 0.4, label: "Laptops" },
  { Icon: Cloud, top: "38%", left: "20%", delay: 0.8, label: "Cloud" },
  { Icon: Network, top: "55%", left: "62%", delay: 1.2, label: "Network" },
  { Icon: Shield, top: "70%", left: "12%", delay: 1.6, label: "Security" },
  { Icon: ShoppingCart, top: "78%", left: "48%", delay: 2.0, label: "Procurement" },
  { Icon: BadgeCheck, top: "28%", left: "45%", delay: 2.4, label: "Warranty" },
  { Icon: BarChart3, top: "60%", left: "82%", delay: 2.8, label: "Reports" },
];

// Office coordinates on a 100x50 viewBox (roughly world map projection)
const OFFICES = [
  { x: 20, y: 20, name: "SF" },
  { x: 30, y: 18, name: "NY" },
  { x: 47, y: 17, name: "London" },
  { x: 55, y: 22, name: "Dubai" },
  { x: 68, y: 25, name: "Bengaluru" },
  { x: 80, y: 22, name: "Tokyo" },
  { x: 85, y: 36, name: "Sydney" },
];

const KPIS = [
  { icon: Boxes, label: "Asset Lifecycle", value: "Complete" },
  { icon: Users, label: "Access Control", value: "Role based" },
  { icon: Building2, label: "Enterprise", value: "Multi-site" },
  { icon: BadgeCheck, label: "Warranty", value: "Tracked" },
  { icon: AlertTriangle, label: "Audit Trail", value: "Enabled" },
];

const SECURITY_BADGES = ["RLS Protected", "Role Based", "Audit Logged", "Session Secured"];

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function EnterpriseVisual({ compact = false }: { compact?: boolean }) {
  const reduceMotion = useReducedMotion();
  // Fewer particles/icons on small screens for perf & clarity
  const particleCount = compact ? 10 : 30;
  const floatingIcons = compact ? FLOATING_ICONS.slice(0, 4) : FLOATING_ICONS;
  const continentDots = compact ? 110 : 220;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Gradient background */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%)",
        }}
      />

      {/* Animated grid */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(rgba(148,163,184,0.15) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.15) 1px, transparent 1px)",
          backgroundSize: compact ? "28px 28px" : "40px 40px",
        }}
      />

      {/* Particles — skip entirely when reduced motion is preferred */}
      {!reduceMotion &&
        Array.from({ length: particleCount }).map((_, i) => {
          const top = Math.random() * 100;
          const left = Math.random() * 100;
          const dur = 6 + Math.random() * 8;
          return (
            <motion.span
              key={i}
              className="absolute w-1 h-1 rounded-full bg-cyan-300/60"
              style={{ top: `${top}%`, left: `${left}%` }}
              animate={{ y: [0, -30, 0], opacity: [0.2, 1, 0.2] }}
              transition={{ duration: dur, repeat: Infinity, delay: i * 0.2 }}
            />
          );
        })}

      {/* World map + connections */}
      <div className="absolute inset-0 flex items-center justify-center px-4 sm:px-8">
        <svg
          viewBox="0 0 100 50"
          className="w-full max-w-2xl opacity-90"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="dot" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
            </radialGradient>
          </defs>

          {Array.from({ length: continentDots }).map((_, i) => {
            const x = (i * 7.3) % 100;
            const y = ((i * 3.7) % 42) + 4;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r="0.25"
                fill="#94a3b8"
                opacity="0.35"
              />
            );
          })}

          {OFFICES.map((a, i) =>
            OFFICES.slice(i + 1).map((b, j) => (
              <motion.line
                key={`${i}-${j}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="#22d3ee"
                strokeWidth="0.15"
                strokeOpacity="0.4"
                initial={reduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={reduceMotion ? { pathLength: 1 } : { pathLength: [0, 1, 1] }}
                transition={{
                  duration: 3,
                  delay: (i + j) * 0.15,
                  repeat: reduceMotion ? 0 : Infinity,
                  repeatDelay: 4,
                }}
              />
            ))
          )}

          {OFFICES.map((o, i) => (
            <g key={o.name}>
              <motion.circle
                cx={o.x}
                cy={o.y}
                r="1.5"
                fill="url(#dot)"
                animate={
                  reduceMotion
                    ? { r: 1.5, opacity: 0.8 }
                    : { r: [1, 2.5, 1], opacity: [0.4, 1, 0.4] }
                }
                transition={{ duration: 2.5, repeat: reduceMotion ? 0 : Infinity, delay: i * 0.3 }}
              />
              <circle cx={o.x} cy={o.y} r="0.6" fill="#67e8f9" />
            </g>
          ))}
        </svg>
      </div>

      {/* Floating tech icons — hidden on compact (mobile hero) to keep it readable */}
      {!compact &&
        floatingIcons.map(({ Icon, top, left, delay, label }) => (
          <motion.div
            key={label}
            className="absolute hidden md:block"
            style={{ top, left }}
            initial={{ opacity: 0, y: 20 }}
            animate={
              reduceMotion
                ? { opacity: 1, y: 0 }
                : { opacity: 1, y: [0, -12, 0] }
            }
            transition={{
              opacity: { duration: 0.6, delay },
              y: { duration: 5, repeat: reduceMotion ? 0 : Infinity, delay },
            }}
            aria-hidden="true"
          >
            <div className="flex flex-col items-center gap-1">
              <div className="w-10 h-10 lg:w-11 lg:h-11 rounded-xl backdrop-blur-md bg-white/10 border border-white/20 flex items-center justify-center shadow-lg shadow-blue-950/40">
                <Icon className="w-5 h-5 text-cyan-200" />
              </div>
              <span className="text-[10px] font-medium text-slate-300/80 tracking-wide">
                {label}
              </span>
            </div>
          </motion.div>
        ))}

      {/* Header brand */}
      <div className={`absolute z-10 ${compact ? "top-4 left-4" : "top-6 left-6 lg:top-8 lg:left-10"}`}>
        <div className="flex items-center gap-2 text-white">
          <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg">
            <Boxes className="w-4 h-4 lg:w-5 lg:h-5 text-white" />
          </div>
          <div>
            <div className="text-xs lg:text-sm font-semibold tracking-wide">
              ProcureManage
            </div>
            <div className="text-[9px] lg:text-[10px] text-slate-300/80">
              Enterprise IT Asset Suite
            </div>
          </div>
        </div>
      </div>

      {/* KPI cards — only shown in full (lg+) variant; mobile/tablet gets a separate strip */}
      {!compact && (
        <div className="absolute bottom-6 lg:bottom-8 left-4 right-4 lg:left-8 lg:right-8 z-10 hidden md:block">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 lg:gap-3">
            {KPIS.map(({ icon: Icon, label, value }, i) => (
              <motion.div
                key={label}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.1, duration: 0.5 }}
                className="rounded-xl backdrop-blur-md bg-white/5 border border-white/10 p-2.5 lg:p-3 shadow-lg"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="text-[9px] lg:text-[10px] uppercase tracking-wider text-slate-300/80 truncate">
                    {label}
                  </span>
                </div>
                <div className="text-base lg:text-lg font-bold text-white">{value}</div>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Horizontal, swipeable KPI strip for mobile/tablet portrait. */
function MobileKpiStrip() {
  return (
    <div className="lg:hidden px-4 -mt-6 relative z-10">
      <div
        className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory"
        style={{ scrollbarWidth: "none" }}
        aria-label="Enterprise KPIs"
      >
        {KPIS.map(({ icon: Icon, label, value }) => (
          <div
            key={label}
            className="snap-start shrink-0 min-w-[130px] rounded-xl backdrop-blur-md bg-white/80 dark:bg-white/[0.04] border border-border/60 p-2.5 shadow-md"
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-300" />
              <span className="text-[9px] uppercase tracking-wider text-muted-foreground truncate">
                {label}
              </span>
            </div>
            <div className="text-sm font-bold text-foreground">{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton placeholders shown before the animated visual/KPIs mount, to prevent layout shift. */
function HeroSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className="absolute inset-0 overflow-hidden bg-gradient-to-br from-slate-900 to-blue-950 animate-pulse"
      aria-hidden="true"
      role="presentation"
    >
      <div className={`absolute ${compact ? "top-4 left-4" : "top-6 left-6 lg:top-8 lg:left-10"} flex items-center gap-2`}>
        <div className="w-8 h-8 rounded-lg bg-white/10" />
        <div className="h-4 w-32 rounded bg-white/10" />
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className={`rounded-full bg-white/5 ${compact ? "w-40 h-40" : "w-80 h-80"}`} />
      </div>
      {!compact && (
        <div className="absolute bottom-8 left-8 right-8 grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-white/5 border border-white/10" />
          ))}
        </div>
      )}
    </div>
  );
}

function MobileKpiSkeleton() {
  return (
    <div className="lg:hidden px-4 -mt-6 relative z-10" aria-hidden="true">
      <div className="flex gap-2 overflow-hidden pb-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="shrink-0 min-w-[130px] h-[52px] rounded-xl bg-muted/60 border border-border/60 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}


export default function Auth() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rawNext = params.get("next") || "/";
  const nextPath =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<string | null>(null);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [language, setLanguage] = useState("en");
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false
  );
  const [heroReady, setHeroReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) navigate(nextPath);
    });
    // Defer heavy animated visual/KPIs to next frame so initial paint is skeleton-first (no layout shift).
    const raf = requestAnimationFrame(() => setHeroReady(true));
    return () => cancelAnimationFrame(raf);
  }, [navigate, nextPath]);

  const toggleTheme = () => {
    const root = document.documentElement;
    const next = !isDark;
    root.classList.toggle("dark", next);
    setIsDark(next);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const validated = signInSchema.parse({ email, password });
      setLoading(true);
      setRememberSession(rememberMe);
      const { error } = await supabase.auth.signInWithPassword({
        email: validated.email,
        password: validated.password,
      });
      if (error) throw error;
      toast({
        title: "Welcome back!",
        description: "You've successfully signed in.",
      });
      navigate(nextPath);
    } catch (error: unknown) {
      if (error instanceof z.ZodError) {
        toast({
          title: "Validation Error",
          description: error.issues[0].message,
          variant: "destructive",
        });
      } else {
        const message = getErrorMessage(error, "");
        const isInvalidCredentials = message
          .toLowerCase()
          .includes("invalid login credentials");
        toast({
          title: "Sign in failed",
          description: isInvalidCredentials
            ? "No matching account was found. Use Sign Up first, or continue with an SSO provider."
            : getErrorMessage(error, "Invalid email or password"),
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    try {
      const validated = signUpSchema.parse({ email, password });
      setLoading(true);
      setRememberSession(rememberMe);
      const { error } = await supabase.auth.signUp({
        email: validated.email,
        password: validated.password,
        options: {
          emailRedirectTo: appUrl(nextPath),
        },
      });
      if (error) throw error;
      const { data: { session } } = await supabase.auth.getSession();
      toast({
        title: session ? "Account created" : "Check your email",
        description: session
          ? "Your account is ready."
          : "Confirm your email address, then sign in.",
      });
      if (session) navigate(nextPath);
    } catch (error: unknown) {
      if (error instanceof z.ZodError) {
        toast({
          title: "Validation Error",
          description: error.issues[0].message,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Sign up failed",
          description: getErrorMessage(error, "An error occurred"),
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const validated = z.string().email().parse(email);
      setLoading(true);
      const { error } = await supabase.auth.resetPasswordForEmail(validated, {
        redirectTo: appUrl("/auth"),
      });
      if (error) throw error;
      toast({
        title: "Password reset email sent",
        description: "Check your email for the reset link.",
      });
      setShowForgotPassword(false);
    } catch (error: unknown) {
      toast({
        title: "Error",
        description:
          error instanceof z.ZodError
            ? "Please enter a valid email address"
            : getErrorMessage(error, "Failed to send reset email"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthSignIn = async (provider: "google" | "microsoft") => {
    try {
      setOauthLoading(provider);
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: appUrl(nextPath),
      });
      if (result.error) throw result.error;
      if (result.redirected) return;
      navigate(nextPath);
    } catch (error: unknown) {
      toast({
        title: "Authentication failed",
        description: getErrorMessage(error, `Failed to sign in with ${provider}`),
        variant: "destructive",
      });
    } finally {
      setOauthLoading(null);
    }
  };

  const handleUnsupportedSSO = (name: string) => {
    toast({
      title: `${name} SSO`,
      description:
        "This provider requires additional enterprise configuration. Contact your administrator.",
    });
  };

  return (
    <div className="min-h-dvh w-full flex flex-col lg:flex-row bg-slate-950 text-foreground">
      {/* LEFT: Enterprise visual */}
      <div className="relative hidden lg:block lg:w-1/2 min-h-dvh">
        {heroReady ? <EnterpriseVisual /> : <HeroSkeleton />}
      </div>

      {/* Mobile / tablet hero strip — taller on tablet, compact variant reduces animation cost */}
      <div className="relative lg:hidden h-40 sm:h-52 md:h-72 w-full">
        {heroReady ? <EnterpriseVisual compact /> : <HeroSkeleton compact />}
      </div>
      {heroReady ? <MobileKpiStrip /> : <MobileKpiSkeleton />}

      {/* RIGHT: Login card */}
      <div
        className="relative flex-1 flex items-center justify-center p-4 sm:p-8"
        style={{
          background:
            "radial-gradient(1200px 600px at 100% 0%, rgba(30,58,138,0.15), transparent 60%), radial-gradient(800px 400px at 0% 100%, rgba(6,182,212,0.10), transparent 60%)",
        }}
      >
        {/* Top-right controls */}
        <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger
              aria-label="Select language"
              className="h-9 w-[110px] bg-background/60 backdrop-blur border-border/60"
            >
              <Globe className="w-4 h-4 mr-1 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="es">Español</SelectItem>
              <SelectItem value="fr">Français</SelectItem>
              <SelectItem value="de">Deutsch</SelectItem>
              <SelectItem value="ja">日本語</SelectItem>
              <SelectItem value="hi">हिन्दी</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="h-9 w-9 bg-background/60 backdrop-blur"
          >
            {isDark ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </Button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          <div className="relative rounded-2xl border border-white/10 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] backdrop-blur-xl shadow-2xl shadow-blue-950/10 p-6 sm:p-8">
            {/* Logo */}
            <div className="flex items-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg">
                <Boxes className="w-6 h-6 text-white" aria-hidden="true" />
              </div>
              <div>
                <div className="text-base font-semibold text-foreground">
                  ProcureManage
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Enterprise v4.0
                </div>
              </div>
            </div>

            {showForgotPassword ? (
              <>
                <h1 className="text-2xl font-bold text-foreground mb-1">
                  Reset Password
                </h1>
                <p className="text-sm text-muted-foreground mb-6">
                  Enter your email to receive a reset link
                </p>
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="reset-email">Email</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        id="reset-email"
                        type="email"
                        placeholder="your@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        maxLength={255}
                        className="pl-9"
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    className="w-full h-11 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white"
                    disabled={loading}
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Send Reset Link"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={() => setShowForgotPassword(false)}
                  >
                    Back to Sign In
                  </Button>
                </form>
              </>
            ) : (
              <>
                <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
                  Welcome Back
                </h1>
                <p className="text-sm text-muted-foreground mt-1 mb-6">
                  Secure Enterprise Asset Management Portal
                </p>

                <form onSubmit={handleSignIn} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="signin-email">Email</Label>
                    <div className="relative">
                      <Mail
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="signin-email"
                        type="email"
                        placeholder="you@company.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        maxLength={255}
                        autoComplete="email"
                        className="pl-9 h-11 bg-background/70 focus-visible:ring-2 focus-visible:ring-blue-500"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signin-password">Password</Label>
                    <div className="relative">
                      <Lock
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="signin-password"
                        type={showPassword ? "text" : "password"}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        maxLength={100}
                        autoComplete="current-password"
                        className="pl-9 pr-10 h-11 bg-background/70 focus-visible:ring-2 focus-visible:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        aria-pressed={showPassword}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
                      <Checkbox
                        checked={rememberMe}
                        onCheckedChange={(v) => setRememberMe(!!v)}
                        aria-label="Remember me"
                      />
                      Remember me
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 focus-visible:outline-none focus-visible:underline"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full h-11 text-base font-semibold bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white shadow-lg shadow-blue-600/20 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
                  >
                    {loading ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Signing in…
                      </span>
                    ) : (
                      "Sign In"
                    )}
                  </Button>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={handleSignUp}
                      disabled={loading}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      New user? Create an account
                    </button>
                  </div>
                </form>

                {/* Divider */}
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border/60" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-transparent px-3 text-[11px] font-semibold tracking-widest text-muted-foreground">
                      OR
                    </span>
                  </div>
                </div>

                {/* SSO */}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 justify-start gap-2 bg-background/60"
                    onClick={() => handleOAuthSignIn("microsoft")}
                    disabled={!!oauthLoading}
                    aria-label="Sign in with Microsoft Entra ID"
                  >
                    {oauthLoading === "microsoft" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#F25022" d="M1 1h10v10H1z" />
                        <path fill="#7FBA00" d="M13 1h10v10H13z" />
                        <path fill="#00A4EF" d="M1 13h10v10H1z" />
                        <path fill="#FFB900" d="M13 13h10v10H13z" />
                      </svg>
                    )}
                    <span className="text-xs font-medium">Entra ID</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 justify-start gap-2 bg-background/60"
                    onClick={() => handleOAuthSignIn("google")}
                    disabled={!!oauthLoading}
                    aria-label="Sign in with Google Workspace"
                  >
                    {oauthLoading === "google" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                      </svg>
                    )}
                    <span className="text-xs font-medium">Google</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 justify-start gap-2 bg-background/60"
                    onClick={() => handleUnsupportedSSO("Okta")}
                    aria-label="Sign in with Okta"
                  >
                    <span className="w-4 h-4 rounded-full border-2 border-[#007DC1]" aria-hidden="true" />
                    <span className="text-xs font-medium">Okta</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 justify-start gap-2 bg-background/60"
                    onClick={() => handleUnsupportedSSO("LDAP / Active Directory")}
                    aria-label="Sign in with LDAP or Active Directory"
                  >
                    <Network className="w-4 h-4 text-blue-600" aria-hidden="true" />
                    <span className="text-xs font-medium">LDAP / AD</span>
                  </Button>
                </div>
              </>
            )}

            {/* Security badges */}
            <div className="mt-6 pt-4 border-t border-border/50">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {SECURITY_BADGES.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <LockIcon className="w-2.5 h-2.5" aria-hidden="true" />
                    {b}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-[11px] text-muted-foreground">
            © {new Date().getFullYear()} ProcureManage · Enterprise v4.0 · All
            rights reserved
          </p>
        </motion.div>
      </div>
    </div>
  );
}
