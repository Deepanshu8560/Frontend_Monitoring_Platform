"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
  type ChartOptions,
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import {
  addSample,
  clearSamples,
  countSamples,
  getRecentSamples,
  getSetting,
  setSetting,
  type PerfBudgets,
  type VitalSample,
} from "@/lib/perf/db";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend
);

type VitalStatus = "waiting" | "good" | "needs-improvement" | "poor";

type WebVitalsSnapshot = {
  lcpSeconds?: number;
  fidMs?: number;
  cls?: number;
};

type SupportState = {
  lcp: boolean;
  fid: boolean;
  cls: boolean;
};

type BudgetStatus = "pass" | "fail" | "waiting";

function BudgetPill({ status }: { status: BudgetStatus }) {
  const styles: Record<BudgetStatus, string> = {
    waiting: "bg-neutral-800 text-neutral-200 ring-neutral-700",
    pass: "bg-emerald-500/15 text-emerald-200 ring-emerald-500/30",
    fail: "bg-rose-500/15 text-rose-200 ring-rose-500/30",
  };

  const label: Record<BudgetStatus, string> = {
    waiting: "Waiting",
    pass: "Pass",
    fail: "Fail",
  };

  return (
    <span
      className={[
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        styles[status],
      ].join(" ")}
    >
      {label[status]}
    </span>
  );
}

function StatusPill({ status }: { status: VitalStatus }) {
  const styles: Record<VitalStatus, string> = {
    waiting: "bg-neutral-800 text-neutral-200 ring-neutral-700",
    good: "bg-emerald-500/15 text-emerald-200 ring-emerald-500/30",
    "needs-improvement": "bg-amber-500/15 text-amber-200 ring-amber-500/30",
    poor: "bg-rose-500/15 text-rose-200 ring-rose-500/30",
  };

  const label: Record<VitalStatus, string> = {
    waiting: "Waiting",
    good: "Good",
    "needs-improvement": "Needs improvement",
    poor: "Poor",
  };

  return (
    <span
      className={[
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        styles[status],
      ].join(" ")}
    >
      {label[status]}
    </span>
  );
}

function MetricCard(props: {
  name: string;
  value: string;
  unit?: string;
  status: VitalStatus;
  target: string;
  note: string;
}) {
  const { name, value, unit, status, target, note } = props;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]">
      <div className="absolute inset-0 bg-gradient-to-br from-white/[0.06] to-transparent opacity-60" />
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-medium text-neutral-200">{name}</div>
          <div className="mt-2 flex items-baseline gap-2">
            <div className="text-3xl font-semibold tracking-tight">
              {value}
              {unit ? (
                <span className="ml-1 text-base font-medium text-neutral-300">
                  {unit}
                </span>
              ) : null}
            </div>
          </div>
          <div className="mt-2 text-xs text-neutral-400">
            Target: <span className="text-neutral-300">{target}</span>
          </div>
        </div>
        <StatusPill status={status} />
      </div>

      <div className="relative mt-4 text-sm text-neutral-300/90">{note}</div>
    </div>
  );
}

function SectionHeader(props: { title: string; description: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-lg font-semibold tracking-tight text-neutral-100">
        {props.title}
      </div>
      <div className="text-sm leading-relaxed text-neutral-400">
        {props.description}
      </div>
    </div>
  );
}

function Panel(props: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-base font-semibold tracking-tight">
            {props.title}
          </div>
          {props.subtitle ? (
            <div className="mt-1 text-sm text-neutral-400">
              {props.subtitle}
            </div>
          ) : null}
        </div>
        {props.right}
      </div>
      <div className="mt-4">{props.children}</div>
    </div>
  );
}

function MiniKpi(props: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-neutral-950/40 px-4 py-3">
      <div className="text-xs font-medium text-neutral-400">{props.label}</div>
      <div className="mt-1 text-lg font-semibold text-neutral-100">
        {props.value}
      </div>
      <div className="mt-1 text-xs text-neutral-400">{props.hint}</div>
    </div>
  );
}

function getLcpStatus(lcpSeconds: number): VitalStatus {
  if (lcpSeconds <= 2.5) return "good";
  if (lcpSeconds <= 4.0) return "needs-improvement";
  return "poor";
}

function getFidStatus(fidMs: number): VitalStatus {
  if (fidMs <= 100) return "good";
  if (fidMs <= 300) return "needs-improvement";
  return "poor";
}

function getClsStatus(cls: number): VitalStatus {
  if (cls <= 0.1) return "good";
  if (cls <= 0.25) return "needs-improvement";
  return "poor";
}

function formatNumber(value: number, digits: number) {
  return value.toFixed(digits);
}

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

export default function PerformanceDashboard() {
  const [vitals, setVitals] = useState<WebVitalsSnapshot>({});
  const [support, setSupport] = useState<SupportState>({
    lcp: true,
    fid: true,
    cls: true,
  });

  const clsTotalRef = useRef<number>(0);

  // In-memory history for charting (persisted in IndexedDB)
  const [samples, setSamples] = useState<VitalSample[]>([]);
  const [storedCount, setStoredCount] = useState<number>(0);

  const defaultBudgets: PerfBudgets = useMemo(
    () => ({ lcpSeconds: 2.5, fidMs: 100, cls: 0.1 }),
    []
  );
  const [budgets, setBudgets] = useState<PerfBudgets>(defaultBudgets);
  const [budgetDraft, setBudgetDraft] = useState<PerfBudgets>(defaultBudgets);
  const [budgetSaving, setBudgetSaving] = useState<boolean>(false);
  const [historyClearing, setHistoryClearing] = useState<boolean>(false);

  // Load persisted history + budgets
  useEffect(() => {
    if (typeof window === "undefined") return;

    (async () => {
      try {
        const [count, recent, savedBudgets] = await Promise.all([
          countSamples(),
          getRecentSamples({ limit: 90 }),
          getSetting<PerfBudgets>("budgets"),
        ]);

        setStoredCount(count);
        setSamples(recent);

        if (
          savedBudgets &&
          isFiniteNumber(savedBudgets.lcpSeconds) &&
          isFiniteNumber(savedBudgets.fidMs) &&
          isFiniteNumber(savedBudgets.cls)
        ) {
          setBudgets(savedBudgets);
          setBudgetDraft(savedBudgets);
        }
      } catch {
        // If IndexedDB fails (private mode etc.), keep in-memory only.
      }
    })();
  }, [defaultBudgets]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const PerfObs = window.PerformanceObserver;
    if (!PerfObs) {
      setSupport({ lcp: false, fid: false, cls: false });
      return;
    }

    let lcpObserver: PerformanceObserver | null = null;
    let fidObserver: PerformanceObserver | null = null;
    let clsObserver: PerformanceObserver | null = null;

    const markUnsupported = (key: keyof SupportState) => {
      setSupport((prev) => ({ ...prev, [key]: false }));
    };

    // LCP
    try {
      lcpObserver = new PerfObs((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (!last) return;
        // startTime is ms since navigation start
        const lcpSeconds = last.startTime / 1000;
        setVitals((prev) => ({ ...prev, lcpSeconds }));
      });
      lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      markUnsupported("lcp");
    }

    // FID
    try {
      fidObserver = new PerfObs((list) => {
        const entries = list.getEntries();
        const first = entries[0] as PerformanceEventTiming | undefined;
        if (!first) return;
        // FID = processingStart - startTime (ms)
        const processingStart =
          typeof first.processingStart === "number" ? first.processingStart : 0;
        const startTime = typeof first.startTime === "number" ? first.startTime : 0;
        const fidMs = Math.max(0, processingStart - startTime);
        setVitals((prev) => ({ ...prev, fidMs }));
      });
      fidObserver.observe({ type: "first-input", buffered: true });
    } catch {
      markUnsupported("fid");
    }

    // CLS
    try {
      clsObserver = new PerfObs((list) => {
        for (const entry of list.getEntries() as PerformanceEntry[]) {
          // LayoutShift is not in TS libdom in all versions; treat as unknown shape.
          const maybeShift = entry as unknown as {
            value?: number;
            hadRecentInput?: boolean;
          };
          if (maybeShift && maybeShift.value && !maybeShift.hadRecentInput) {
            clsTotalRef.current += maybeShift.value;
            setVitals((prev) => ({ ...prev, cls: clsTotalRef.current }));
          }
        }
      });
      clsObserver.observe({ type: "layout-shift", buffered: true });
    } catch {
      markUnsupported("cls");
    }

    const stop = () => {
      lcpObserver?.disconnect();
      fidObserver?.disconnect();
      clsObserver?.disconnect();
      lcpObserver = null;
      fidObserver = null;
      clsObserver = null;
    };

    const onVisChange = () => {
      if (document.visibilityState === "hidden") stop();
    };

    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", onVisChange);

    return () => {
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", onVisChange);
      stop();
    };
  }, []);

  // Sample vitals periodically for charting AND persist to IndexedDB.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const id = window.setInterval(() => {
      const ts = Date.now();
      const next: VitalSample = {
        ts,
        lcpSeconds:
          typeof vitals.lcpSeconds === "number" ? vitals.lcpSeconds : null,
        fidMs: typeof vitals.fidMs === "number" ? vitals.fidMs : null,
        cls: typeof vitals.cls === "number" ? vitals.cls : null,
      };

      setSamples((prev) => {
        const merged = [...prev, next];
        return merged.length > 90 ? merged.slice(merged.length - 90) : merged;
      });

      // Persist in background (best-effort)
      void (async () => {
        try {
          await addSample(next);
          const count = await countSamples();
          setStoredCount(count);
        } catch {
          // ignore
        }
      })();
    }, 1000);

    return () => window.clearInterval(id);
  }, [vitals]);

  const monitoringLabel = useMemo(() => {
    const anySupported = support.lcp || support.fid || support.cls;
    if (!anySupported) return "Unsupported";
    const anyValue =
      typeof vitals.lcpSeconds === "number" ||
      typeof vitals.fidMs === "number" ||
      typeof vitals.cls === "number";
    return anyValue ? "Live" : "Listening…";
  }, [support, vitals]);

  const vitalsCards = useMemo(() => {
    const lcpValue =
      support.lcp && typeof vitals.lcpSeconds === "number"
        ? formatNumber(vitals.lcpSeconds, 2)
        : support.lcp
        ? "—"
        : "N/A";
    const lcpStatus: VitalStatus =
      !support.lcp
        ? "poor"
        : typeof vitals.lcpSeconds === "number"
        ? getLcpStatus(vitals.lcpSeconds)
        : "waiting";

    const fidValue =
      support.fid && typeof vitals.fidMs === "number"
        ? formatNumber(vitals.fidMs, 0)
        : support.fid
        ? "—"
        : "N/A";
    const fidStatus: VitalStatus =
      !support.fid
        ? "poor"
        : typeof vitals.fidMs === "number"
        ? getFidStatus(vitals.fidMs)
        : "waiting";

    const clsValue =
      support.cls && typeof vitals.cls === "number"
        ? formatNumber(vitals.cls, 3)
        : support.cls
        ? "—"
        : "N/A";
    const clsStatus: VitalStatus =
      !support.cls
        ? "poor"
        : typeof vitals.cls === "number"
        ? getClsStatus(vitals.cls)
        : "waiting";

    return [
      {
        name: "Largest Contentful Paint (LCP)",
        value: lcpValue,
        unit: "s",
        status: lcpStatus,
        target: "≤ 2.5s",
        note: support.lcp
          ? "Updates as LCP candidates render; finalizes when the page is hidden."
          : "Not supported in this browser/environment.",
      },
      {
        name: "First Input Delay (FID)",
        value: fidValue,
        unit: "ms",
        status: fidStatus,
        target: "≤ 100ms",
        note: support.fid
          ? "Populates after the first user interaction (tap/click/key)."
          : "Not supported in this browser/environment.",
      },
      {
        name: "Cumulative Layout Shift (CLS)",
        value: clsValue,
        status: clsStatus,
        target: "≤ 0.1",
        note: support.cls
          ? "Accumulates layout shifts excluding recent input to avoid false positives."
          : "Not supported in this browser/environment.",
      },
    ];
  }, [support, vitals]);

  const vitalsLine = useMemo(() => {
    const labels = samples.map((s) =>
      new Date(s.ts).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" })
    );

    return {
      labels,
      datasets: [
        {
          label: "LCP (s)",
          data: samples.map((s) => s.lcpSeconds),
          borderColor: "rgba(96,165,250,0.95)",
          backgroundColor: "rgba(96,165,250,0.20)",
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.35,
          fill: true,
          spanGaps: true,
        },
        {
          label: "FID (ms)",
          data: samples.map((s) => s.fidMs),
          borderColor: "rgba(167,139,250,0.95)",
          backgroundColor: "rgba(167,139,250,0.16)",
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.35,
          fill: false,
          spanGaps: true,
        },
        {
          label: "CLS",
          data: samples.map((s) => s.cls),
          borderColor: "rgba(52,211,153,0.95)",
          backgroundColor: "rgba(52,211,153,0.14)",
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.35,
          fill: false,
          spanGaps: true,
        },
      ],
    };
  }, [samples]);

  const vitalsLineOptions: ChartOptions<"line"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          labels: { color: "rgba(229,229,229,0.9)" },
        },
        tooltip: {
          enabled: true,
          backgroundColor: "rgba(10,10,10,0.92)",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          titleColor: "rgba(255,255,255,0.95)",
          bodyColor: "rgba(255,255,255,0.88)",
        },
      },
      scales: {
        x: {
          ticks: { color: "rgba(212,212,212,0.75)", maxRotation: 0, autoSkip: true },
          grid: { color: "rgba(255,255,255,0.06)" },
        },
        y: {
          ticks: { color: "rgba(212,212,212,0.75)" },
          grid: { color: "rgba(255,255,255,0.06)" },
        },
      },
    }),
    []
  );

  const budgetStatus = useMemo<BudgetStatus>(() => {
    const hasAny =
      typeof vitals.lcpSeconds === "number" ||
      typeof vitals.fidMs === "number" ||
      typeof vitals.cls === "number";
    if (!hasAny) return "waiting";

    const lcpOk =
      typeof vitals.lcpSeconds !== "number" || vitals.lcpSeconds <= budgets.lcpSeconds;
    const fidOk =
      typeof vitals.fidMs !== "number" || vitals.fidMs <= budgets.fidMs;
    const clsOk =
      typeof vitals.cls !== "number" || vitals.cls <= budgets.cls;

    return lcpOk && fidOk && clsOk ? "pass" : "fail";
  }, [budgets, vitals]);

  const recentBreaches = useMemo(() => {
    const sinceTs = Date.now() - 5 * 60 * 1000;

    return samples
      .filter((s) => s.ts >= sinceTs)
      .map((s) => {
        const breaches: Array<"LCP" | "FID" | "CLS"> = [];
        if (typeof s.lcpSeconds === "number" && s.lcpSeconds > budgets.lcpSeconds)
          breaches.push("LCP");
        if (typeof s.fidMs === "number" && s.fidMs > budgets.fidMs)
          breaches.push("FID");
        if (typeof s.cls === "number" && s.cls > budgets.cls) breaches.push("CLS");

        return breaches.length
          ? { ts: s.ts, breaches, lcpSeconds: s.lcpSeconds, fidMs: s.fidMs, cls: s.cls }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(-8);
  }, [budgets, samples]);

  const breachCount5m = recentBreaches.length;

  const saveBudgets = async () => {
    setBudgetSaving(true);
    try {
      const sanitized: PerfBudgets = {
        lcpSeconds: Math.max(0, Number(budgetDraft.lcpSeconds)),
        fidMs: Math.max(0, Number(budgetDraft.fidMs)),
        cls: Math.max(0, Number(budgetDraft.cls)),
      };
      setBudgets(sanitized);
      await setSetting("budgets", sanitized);
    } finally {
      setBudgetSaving(false);
    }
  };

  const resetBudgets = async () => {
    setBudgetSaving(true);
    try {
      setBudgets(defaultBudgets);
      setBudgetDraft(defaultBudgets);
      await setSetting("budgets", defaultBudgets);
    } finally {
      setBudgetSaving(false);
    }
  };

  const clearHistory = async () => {
    setHistoryClearing(true);
    try {
      await clearSamples();
      setSamples([]);
      setStoredCount(0);
    } finally {
      setHistoryClearing(false);
    }
  };

  const bundleLegend = [
    { label: "App code", color: "#60a5fa" },
    { label: "Framework/runtime", color: "#a78bfa" },
    { label: "Vendors", color: "#34d399" },
    { label: "Styles/assets", color: "#fbbf24" },
  ];

  const bundleComposition = useMemo(() => {
    const values = [42, 20, 26, 12]; // mock %
    return {
      labels: bundleLegend.map((l) => l.label),
      datasets: [
        {
          data: values,
          backgroundColor: bundleLegend.map((l) => l.color),
          borderColor: "rgba(255,255,255,0.10)",
          borderWidth: 1,
          hoverOffset: 6,
        },
      ],
    };
  }, [bundleLegend]);

  const bundleCompositionOptions: ChartOptions<"doughnut"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: {
          position: "right",
          labels: { color: "rgba(229,229,229,0.9)", boxWidth: 10 },
        },
        tooltip: {
          enabled: true,
          backgroundColor: "rgba(10,10,10,0.92)",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          titleColor: "rgba(255,255,255,0.95)",
          bodyColor: "rgba(255,255,255,0.88)",
        },
      },
    }),
    []
  );

  const topModules = [
    { name: "react-dom/client", size: "34 KB", type: "framework" },
    { name: "next/dist/compiled", size: "58 KB", type: "runtime" },
    { name: "@/components/…", size: "21 KB", type: "app" },
    { name: "posthog-js", size: "72 KB", type: "vendor" },
  ];

  const topModulesBar = useMemo(() => {
    const labels = topModules.map((m) => m.name);
    const data = topModules.map((m) => {
      const n = Number.parseFloat(m.size.replace(/[^\d.]/g, ""));
      return Number.isFinite(n) ? n : 0;
    });

    return {
      labels,
      datasets: [
        {
          label: "Size (KB)",
          data,
          backgroundColor: "rgba(96,165,250,0.25)",
          borderColor: "rgba(96,165,250,0.65)",
          borderWidth: 1,
          borderRadius: 10,
        },
      ],
    };
  }, [topModules]);

  const topModulesBarOptions: ChartOptions<"bar"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: true,
          backgroundColor: "rgba(10,10,10,0.92)",
          borderColor: "rgba(255,255,255,0.12)",
          borderWidth: 1,
          titleColor: "rgba(255,255,255,0.95)",
          bodyColor: "rgba(255,255,255,0.88)",
        },
      },
      scales: {
        x: {
          ticks: {
            color: "rgba(212,212,212,0.75)",
            maxRotation: 0,
            autoSkip: true,
          },
          grid: { color: "rgba(255,255,255,0.06)" },
        },
        y: {
          ticks: { color: "rgba(212,212,212,0.75)" },
          grid: { color: "rgba(255,255,255,0.06)" },
        },
      },
    }),
    []
  );

  const imageRecs = [
    {
      asset: "/hero.png",
      finding: "Large PNG detected",
      recommendation: "Convert to AVIF/WebP and provide responsive sizes (srcset).",
      impact: "High",
    },
    {
      asset: "/avatars/*.jpg",
      finding: "Unoptimized JPEGs",
      recommendation: "Use Next/Image and set width/height to avoid layout shift.",
      impact: "Medium",
    },
    {
      asset: "/icons/*.svg",
      finding: "Inline opportunity",
      recommendation: "Inline critical SVGs and ensure they're minified.",
      impact: "Low",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      {/* Top bar */}
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-neutral-300">
            <span
              className={[
                "h-1.5 w-1.5 rounded-full",
                monitoringLabel === "Live"
                  ? "bg-emerald-400"
                  : monitoringLabel === "Unsupported"
                  ? "bg-rose-400"
                  : "bg-sky-400",
              ].join(" ")}
            />
            Monitoring: {monitoringLabel}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-50 md:text-4xl">
            Frontend Performance Monitor
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-neutral-300">
            A unified view of Core Web Vitals, bundle composition, and image
            optimization opportunities. Core Web Vitals are now collected in
            real time using Web Performance APIs.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled
            className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-neutral-200 opacity-70"
          >
            Start session (soon)
          </button>
          <button
            type="button"
            disabled
            className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-neutral-200 opacity-70"
          >
            Export report (soon)
          </button>
        </div>
      </div>

      {/* Highlights */}
      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        <MiniKpi
          label="Monitoring"
          value={monitoringLabel}
          hint="LCP updates while loading; FID updates after first interaction."
        />
        <MiniKpi
          label="Data retention"
          value={storedCount.toLocaleString()}
          hint="Local history via IndexedDB."
        />
        <MiniKpi
          label="Charts"
          value="Interactive"
          hint="Chart.js interactive visualizations."
        />
      </div>

      {/* Core Web Vitals */}
      <div className="mt-10">
        <SectionHeader
          title="Core Web Vitals"
          description="Live values captured via PerformanceObserver (LCP, FID, CLS)."
        />
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {vitalsCards.map((v) => (
            <MetricCard
              key={v.name}
              name={v.name}
              value={v.value}
              unit={v.unit}
              status={v.status}
              target={v.target}
              note={v.note}
            />
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title="Vitals over time"
            subtitle="Interactive Chart.js line chart (persisted locally via IndexedDB)."
            right={
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-neutral-300">
                Stored: {storedCount.toLocaleString()}
              </span>
            }
          >
            <div className="h-64 rounded-xl border border-white/10 bg-neutral-950/40 p-3">
              <Line data={vitalsLine} options={vitalsLineOptions} />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-neutral-400">
                Chart shows the most recent {Math.min(samples.length, 90)}s.
                Full history is retained in IndexedDB (until cleared).
              </div>
              <button
                type="button"
                onClick={() => void clearHistory()}
                disabled={historyClearing}
                className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-xs font-medium text-neutral-200 disabled:opacity-60"
              >
                {historyClearing ? "Clearing…" : "Clear history"}
              </button>
            </div>
          </Panel>

          <Panel
            title="Performance budgets"
            subtitle="Set thresholds and track budget compliance locally."
            right={<BudgetPill status={budgetStatus} />}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="rounded-xl border border-white/10 bg-neutral-950/40 px-4 py-3">
                <div className="text-xs font-medium text-neutral-400">
                  LCP budget (seconds)
                </div>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={budgetDraft.lcpSeconds}
                  onChange={(e) =>
                    setBudgetDraft((b) => ({
                      ...b,
                      lcpSeconds: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full rounded-lg border border-white/10 bg-neutral-950/60 px-3 py-2 text-sm text-neutral-100 outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <div className="mt-2 text-xs text-neutral-400">
                  Recommended: 2.5s
                </div>
              </label>

              <label className="rounded-xl border border-white/10 bg-neutral-950/40 px-4 py-3">
                <div className="text-xs font-medium text-neutral-400">
                  FID budget (ms)
                </div>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={budgetDraft.fidMs}
                  onChange={(e) =>
                    setBudgetDraft((b) => ({ ...b, fidMs: Number(e.target.value) }))
                  }
                  className="mt-2 w-full rounded-lg border border-white/10 bg-neutral-950/60 px-3 py-2 text-sm text-neutral-100 outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <div className="mt-2 text-xs text-neutral-400">
                  Recommended: 100ms
                </div>
              </label>

              <label className="rounded-xl border border-white/10 bg-neutral-950/40 px-4 py-3">
                <div className="text-xs font-medium text-neutral-400">
                  CLS budget
                </div>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={budgetDraft.cls}
                  onChange={(e) =>
                    setBudgetDraft((b) => ({ ...b, cls: Number(e.target.value) }))
                  }
                  className="mt-2 w-full rounded-lg border border-white/10 bg-neutral-950/60 px-3 py-2 text-sm text-neutral-100 outline-none focus:ring-2 focus:ring-sky-500/40"
                />
                <div className="mt-2 text-xs text-neutral-400">
                  Recommended: 0.10
                </div>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void saveBudgets()}
                disabled={budgetSaving}
                className="rounded-xl border border-white/10 bg-white/[0.08] px-4 py-2 text-sm font-medium text-neutral-100 disabled:opacity-60"
              >
                {budgetSaving ? "Saving…" : "Save budgets"}
              </button>
              <button
                type="button"
                onClick={() => void resetBudgets()}
                disabled={budgetSaving}
                className="rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-neutral-200 disabled:opacity-60"
              >
                Reset defaults
              </button>

              <div className="ml-auto text-xs text-neutral-400">
                Breaches (last 5m):{" "}
                <span className="text-neutral-200">{breachCount5m}</span>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-neutral-950/40 p-4">
              <div className="text-sm font-medium text-neutral-200">
                Recent breaches (last 5 minutes)
              </div>
              {recentBreaches.length === 0 ? (
                <div className="mt-2 text-sm text-neutral-400">
                  No budget breaches detected in the recent window (or metrics not yet available).
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {recentBreaches.map((b) => (
                    <li
                      key={b.ts}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-neutral-950/30 px-3 py-2"
                    >
                      <div className="text-xs text-neutral-300">
                        {new Date(b.ts).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </div>
                      <div className="text-xs text-neutral-200">
                        {b.breaches.join(", ")} over budget
                      </div>
                      <div className="text-xs text-neutral-400">
                        LCP {b.lcpSeconds ?? "—"}s · FID {b.fidMs ?? "—"}ms · CLS{" "}
                        {b.cls ?? "—"}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </div>
      </div>

      {/* Bundle Analysis + Image Optimization */}
      <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="Bundle analysis"
          subtitle="Interactive Chart.js visualizations (mock data for now)."
          right={
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-neutral-300">
              Chart.js enabled
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-neutral-950/40 p-4">
              <div className="text-sm font-medium text-neutral-200">
                Composition
              </div>
              <div className="mt-3 h-52">
                <Doughnut
                  data={bundleComposition}
                  options={bundleCompositionOptions}
                />
              </div>
              <div className="mt-3 text-xs text-neutral-400">
                Mock composition percentages until bundle parsing is added.
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-neutral-950/40 p-4">
              <div className="text-sm font-medium text-neutral-200">
                Biggest modules
              </div>
              <div className="mt-3 h-52">
                <Bar data={topModulesBar} options={topModulesBarOptions} />
              </div>
              <div className="mt-3 text-xs text-neutral-400">
                Mock module sizes; hover to inspect values.
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-white/10 bg-neutral-950/40 p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="text-sm font-medium text-neutral-200">
                Top modules (mock)
              </div>
              <div className="text-xs text-neutral-400">Sorted by size</div>
            </div>

            <div className="mt-3 overflow-hidden rounded-lg border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/[0.04] text-xs text-neutral-300">
                  <tr>
                    <th className="px-3 py-2 font-medium">Module</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-neutral-200">
                  {topModules.map((m) => (
                    <tr key={m.name} className="bg-neutral-950/20">
                      <td className="px-3 py-2 font-mono text-xs text-neutral-200">
                        {m.name}
                      </td>
                      <td className="px-3 py-2 text-xs text-neutral-300">
                        {m.type}
                      </td>
                      <td className="px-3 py-2 text-right text-xs text-neutral-200">
                        {m.size}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>

        <Panel
          title="Image optimization"
          subtitle="Find opportunities to reduce bytes and improve LCP/CLS. (Recommendations placeholder)"
        >
          <div className="space-y-3">
            {imageRecs.map((r) => (
              <div
                key={r.asset}
                className="rounded-xl border border-white/10 bg-neutral-950/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs text-neutral-200">
                      {r.asset}
                    </div>
                    <div className="mt-1 text-sm text-neutral-300">
                      {r.finding}
                    </div>
                  </div>

                  <span
                    className={[
                      "rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                      r.impact === "High"
                        ? "bg-rose-500/15 text-rose-200 ring-rose-500/30"
                        : r.impact === "Medium"
                        ? "bg-amber-500/15 text-amber-200 ring-amber-500/30"
                        : "bg-emerald-500/15 text-emerald-200 ring-emerald-500/30",
                    ].join(" ")}
                  >
                    Impact: {r.impact}
                  </span>
                </div>

                <div className="mt-3 text-sm leading-relaxed text-neutral-300">
                  {r.recommendation}
                </div>

                <div className="mt-3">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={[
                        "h-full rounded-full",
                        r.impact === "High"
                          ? "w-[78%] bg-rose-400/60"
                          : r.impact === "Medium"
                          ? "w-[52%] bg-amber-400/60"
                          : "w-[28%] bg-emerald-400/60",
                      ].join(" ")}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="mt-2 text-xs text-neutral-400">
                    Placeholder "opportunity score" visualization.
                  </div>
                </div>
              </div>
            ))}

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-sm font-medium text-neutral-200">
                What you'll see here later
              </div>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-neutral-300">
                <li>Detected image formats, sizes, and responsive coverage</li>
                <li>Next/Image usage hints and CLS-safe dimension checks</li>
                <li>Priority candidates that affect LCP the most</li>
              </ul>
            </div>
          </div>
        </Panel>
      </div>

      {/* Footer note */}
      <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="text-sm text-neutral-300">
          Core Web Vitals are measured locally using browser Performance APIs,
          visualized with Chart.js, and persisted to IndexedDB with budget tracking.
        </div>
        <div className="mt-2 text-xs text-neutral-400">
          Step 4 complete.
        </div>
      </div>
    </div>
  );
}
