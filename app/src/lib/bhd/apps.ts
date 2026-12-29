export type BhdAppMode = "identity" | "sso" | "browse";

export type BhdApp = {
  id: string;
  clientId: string | null;
  nameAr: string;
  nameEn: string;
  origin: string;
  /** مسار نسبي داخل المنتج بعد SSO — مساحة عمل العميل وليس الصفحة التسويقية. */
  workspacePath: string;
  /** الصفحة الرئيسية العلنية. من بوابة www تُفتح هذه لا لوحة التحكم. */
  homePath?: string;
  startUrl: string | null;
  mode: BhdAppMode;
  enabled: boolean;
  mark: string;
  accent: string;
  soft: string;
  logoUrl?: string | null;
  homeUrl?: string;
  workspaceUrl?: string;
  sortOrder?: number;
};

export const BHD_APP_SWITCHER_SPEC = "bhd-appswitcher.v1";

function ssoStart(origin: string, workspacePath: string) {
  const path = workspacePath.startsWith("/") ? workspacePath : `/${workspacePath}`;
  return `${origin.replace(/\/$/, "")}/api/auth/bhd/start?returnTo=${encodeURIComponent(path)}`;
}

/**
 * كتالوج المصدر على الهوية. المنتجات تقرأه من GET /api/bhd/runtime و /api/bhd/catalog.
 * workspacePath = لوحة العميل بعد SSO (ليس /admin إلا للمكتب الداخلي).
 * من www.bhd-om.com تُفتح homePath (الصفحة الرئيسية). من الهوية/المنتج يُفتح workspacePath.
 * انظر docs/BHD-IDENTITY-RUNTIME.md و docs/BHD-APP-SWITCHER.md
 */
export const BHD_APPS_FALLBACK: BhdApp[] = [
  {
    id: "account",
    clientId: null,
    nameAr: "الحساب",
    nameEn: "Account",
    origin: "https://id.bhd-om.com",
    workspacePath: "/account",
    homePath: "/account",
    startUrl: null,
    mode: "identity",
    enabled: true,
    mark: "حـ",
    accent: "#092d24",
    soft: "#e8f4f1",
  },
  {
    id: "portal",
    clientId: "bhd-portal",
    nameAr: "بوابة بن حمود",
    nameEn: "Bin Hamood Portal",
    origin: "https://www.bhd-om.com",
    workspacePath: "/company",
    homePath: "/",
    startUrl: ssoStart("https://www.bhd-om.com", "/company"),
    mode: "sso",
    enabled: true,
    mark: "B",
    accent: "#075c45",
    soft: "#e6f1ec",
  },
  {
    id: "wazen",
    clientId: "bhd-wazen",
    nameAr: "وازن",
    nameEn: "WAZEN",
    origin: "https://wazen.bhd-om.com",
    workspacePath: "/dashboard",
    homePath: "/",
    startUrl: ssoStart("https://wazen.bhd-om.com", "/dashboard"),
    mode: "sso",
    enabled: true,
    mark: "و",
    accent: "#126b63",
    soft: "#e8f4f1",
  },
  {
    id: "hisaby",
    clientId: "bhd-hisaby",
    nameAr: "حسابي",
    nameEn: "HISAB",
    origin: "https://hisaby.bhd-om.com",
    workspacePath: "/dashboard",
    homePath: "/",
    startUrl: ssoStart("https://hisaby.bhd-om.com", "/dashboard"),
    mode: "sso",
    enabled: true,
    mark: "ح",
    accent: "#075c45",
    soft: "#e6f1ec",
  },
  {
    id: "nasab",
    clientId: "bhd-nasab",
    nameAr: "نَسَب",
    nameEn: "NASAB",
    origin: "https://nasab.bhd-om.com",
    workspacePath: "/app",
    homePath: "/",
    startUrl: ssoStart("https://nasab.bhd-om.com", "/app"),
    mode: "sso",
    enabled: true,
    mark: "ن",
    accent: "#8a3c45",
    soft: "#f6e9eb",
  },
  {
    id: "bhd-r",
    clientId: "bhd-r",
    nameAr: "BHD R",
    nameEn: "BHD R",
    origin: "https://r.bhd-om.com",
    workspacePath: "/ar/portal",
    homePath: "/ar",
    startUrl: ssoStart("https://r.bhd-om.com", "/ar/portal"),
    mode: "sso",
    enabled: true,
    mark: "R",
    accent: "#a66b2d",
    soft: "#f8efe4",
  },
  {
    id: "store",
    clientId: "bhd-store",
    nameAr: "المتجر",
    nameEn: "BHD Store",
    origin: "https://bhdstor.bhd-om.com",
    workspacePath: "/dashboard",
    homePath: "/",
    startUrl: ssoStart("https://bhdstor.bhd-om.com", "/dashboard"),
    mode: "sso",
    enabled: true,
    mark: "م",
    accent: "#315d89",
    soft: "#e9f0f7",
  },
  {
    id: "office",
    clientId: "bhd-office",
    nameAr: "المكتب",
    nameEn: "BHD Office",
    origin: "https://baitak.bhd-om.com",
    workspacePath: "/ar",
    homePath: "/",
    startUrl: ssoStart("https://baitak.bhd-om.com", "/ar"),
    mode: "sso",
    enabled: true,
    mark: "B",
    accent: "#283b4d",
    soft: "#e9edf0",
  },
  {
    id: "hr",
    clientId: "bhd-hr",
    nameAr: "الموارد البشرية",
    nameEn: "BHD HR",
    origin: "https://hr.bhd-om.com",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://hr.bhd-om.com", "/"),
    mode: "sso",
    enabled: true,
    mark: "HR",
    accent: "#3d5a45",
    soft: "#e7efe9",
  },
  {
    id: "legal",
    clientId: "bhd-legal",
    nameAr: "المكتب القانوني",
    nameEn: "Legal Practice",
    origin: "https://legal-office-web.vercel.app",
    workspacePath: "/app",
    homePath: "/",
    startUrl: ssoStart("https://legal-office-web.vercel.app", "/app"),
    mode: "sso",
    enabled: true,
    mark: "ق",
    accent: "#3b4f6b",
    soft: "#eef1f6",
  },
  {
    id: "work",
    clientId: "bhd-work",
    nameAr: "إدارة الأعمال",
    nameEn: "Business Management",
    origin: "https://business-management-sigma.vercel.app",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://business-management-sigma.vercel.app", "/"),
    mode: "sso",
    enabled: true,
    mark: "ع",
    accent: "#2f5d50",
    soft: "#e8f2ee",
  },
  {
    id: "cars",
    clientId: "bhd-cars",
    nameAr: "BHD سيارات",
    nameEn: "BHD Cars",
    origin: "https://bhd-cars.vercel.app",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://bhd-cars.vercel.app", "/"),
    mode: "sso",
    enabled: true,
    mark: "س",
    accent: "#8a4b2d",
    soft: "#f7eee8",
  },
  {
    id: "hikaya",
    clientId: "bhd-hikaya",
    nameAr: "حكاية",
    nameEn: "Hikaya",
    origin: "https://hikaya.bhd-om.com",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://hikaya.bhd-om.com", "/"),
    mode: "sso",
    enabled: true,
    mark: "حـك",
    accent: "#215b4c",
    soft: "#eef6f2",
  },
  {
    id: "ain",
    clientId: "bhd-ain",
    nameAr: "عين عُمان",
    nameEn: "Ain Oman",
    origin: "https://ain-oman-web.vercel.app",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://ain-oman-web.vercel.app", "/"),
    mode: "sso",
    enabled: true,
    mark: "عـ",
    accent: "#1f6b5c",
    soft: "#e8f4f1",
  },
  {
    id: "boilerplate",
    clientId: "bhd-boilerplate",
    nameAr: "قالب BHD",
    nameEn: "BHD Boilerplate",
    origin: "https://nextjs-boilerplate-one-inky-2ze1912p3b.vercel.app",
    workspacePath: "/",
    homePath: "/",
    startUrl: ssoStart("https://nextjs-boilerplate-one-inky-2ze1912p3b.vercel.app", "/"),
    mode: "sso",
    enabled: true,
    mark: "Nx",
    accent: "#355c4a",
    soft: "#e9f1ed",
  },
  {
    id: "ahhha",
    clientId: null,
    nameAr: "AHHHA",
    nameEn: "AHHHA",
    origin: "https://ahhha.bhd-om.com",
    workspacePath: "/",
    homePath: "/",
    startUrl: null,
    mode: "browse",
    enabled: true,
    mark: "A",
    accent: "#4a5568",
    soft: "#edf0f3",
  },
  {
    id: "sakinah",
    clientId: null,
    nameAr: "سكينة",
    nameEn: "Sakinah",
    origin: "https://sakinah-swart.vercel.app",
    workspacePath: "/",
    homePath: "/",
    startUrl: null,
    mode: "browse",
    enabled: true,
    mark: "سـ",
    accent: "#1b5e50",
    soft: "#e8f3f0",
  },
];

export function gatewayApps(): BhdApp[] {
  return BHD_APPS.filter((app) => app.enabled && app.id !== "account");
}

function samePortalOrigin(pageOrigin?: string) {
  if (!pageOrigin) return false;
  const here = pageOrigin.replace(/\/$/, "");
  return (
    here === "https://www.bhd-om.com" ||
    here === "https://bhd-om.com" ||
    here.endsWith(".vercel.app") ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(here)
  );
}

function joinOriginPath(origin: string, path: string) {
  const base = origin.replace(/\/$/, "");
  const suffix = path.startsWith("/") ? path : `/${path}`;
  if (suffix === "/") return `${base}/`;
  return `${base}${suffix}`;
}

/** مساحة العمل بعد الدخول — ليست الصفحة التسويقية. */
export function workspaceUrlForApp(app: BhdApp, pageOrigin?: string): string {
  if (app.mode === "identity") {
    if (pageOrigin?.replace(/\/$/, "") === "https://id.bhd-om.com") return app.workspacePath;
    return joinOriginPath(app.origin, app.workspacePath);
  }
  if (app.id === "portal" && samePortalOrigin(pageOrigin)) {
    return app.workspacePath;
  }
  if (app.origin) {
    return joinOriginPath(app.origin, app.workspacePath || "/");
  }
  return app.workspacePath || "/";
}

/** الصفحة الرئيسية العلنية للموقع. */
export function publicUrlForApp(app: BhdApp, pageOrigin?: string): string {
  if (app.id === "portal") {
    return samePortalOrigin(pageOrigin) ? app.workspacePath : joinOriginPath(app.origin, app.workspacePath);
  }
  const path = app.homePath || "/";
  if (app.mode === "identity") {
    return workspaceUrlForApp(app, pageOrigin);
  }
  return joinOriginPath(app.origin, path);
}

/**
 * من بوابة www/bhd-om: الصفحة الرئيسية.
 * من الهوية أو منتج آخر: مساحة العمل.
 */
export function launchUrlForApp(app: BhdApp, pageOrigin?: string): string {
  if (samePortalOrigin(pageOrigin) && app.mode !== "identity") {
    return publicUrlForApp(app, pageOrigin);
  }
  return workspaceUrlForApp(app, pageOrigin);
}

export function startUrlForApp(app: BhdApp): string | null {
  return app.startUrl;
}

export const BHD_APPS = BHD_APPS_FALLBACK;

export function hopOrigins(apps: BhdApp[] = BHD_APPS_FALLBACK): string[] {
  return [...new Set(apps.filter((app) => app.enabled && app.origin).map((app) => app.origin.replace(/\/$/, "")))];
}

export function hopUrls(pageOrigin?: string): string[] {
  return BHD_APPS.filter((app) => app.enabled).map((app) => launchUrlForApp(app, pageOrigin));
}
