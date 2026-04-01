import { useState, useEffect, useCallback } from "react";

/**
 * SLO Dashboard — Admin frontend page
 *
 * Fetches GET /api/admin/slo every 30 s and renders:
 *  - Overall status badge (healthy / at_risk / breached)
 *  - 6 SLI cards with current vs target, progress bar, error budget
 *  - Alerts section when any SLO is at risk or breached
 */

const STATUS_COLORS = {
  met: "#22c55e",
  at_risk: "#f59e0b",
  breached: "#ef4444",
  healthy: "#22c55e",
};

const STATUS_BG = {
  met: "#f0fdf4",
  at_risk: "#fffbeb",
  breached: "#fef2f2",
  healthy: "#f0fdf4",
};

function StatusBadge({ status }) {
  return (
    <span
      style={{
        display: "inline-block",
        padding: "4px 12px",
        borderRadius: "12px",
        fontSize: "13px",
        fontWeight: 600,
        color: "#fff",
        backgroundColor: STATUS_COLORS[status] || "#6b7280",
        textTransform: "uppercase",
      }}
    >
      {status.replace("_", " ")}
    </span>
  );
}

function ProgressBar({ value, max }) {
  const pct = max === 0 ? 0 : Math.min(100, (value / max) * 100);
  const color = pct >= 100 ? "#ef4444" : pct >= 80 ? "#f59e0b" : "#22c55e";
  return (
    <div
      style={{
        height: "8px",
        width: "100%",
        backgroundColor: "#e5e7eb",
        borderRadius: "4px",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          height: "100%",
          width: `${pct}%`,
          backgroundColor: color,
          borderRadius: "4px",
          transition: "width 0.4s ease",
        }}
      />
    </div>
  );
}

function SLICard({ sli }) {
  const isLatency = sli.unit === "ms";
  const displayCurrent = isLatency
    ? `${sli.current.toFixed(1)} ms`
    : `${sli.current.toFixed(2)}%`;
  const displayTarget = isLatency ? `< ${sli.target} ms` : `> ${sli.target}%`;

  return (
    <div
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: "12px",
        padding: "20px",
        backgroundColor: STATUS_BG[sli.status],
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: "12px",
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: "15px", color: "#111827" }}>
            {sli.sloName}
          </div>
          <div style={{ fontSize: "13px", color: "#6b7280", marginTop: "2px" }}>
            {sli.description}
          </div>
        </div>
        <StatusBadge status={sli.status} />
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "14px",
          marginBottom: "8px",
        }}
      >
        <span>
          Current: <strong>{displayCurrent}</strong>
        </span>
        <span style={{ color: "#6b7280" }}>Target: {displayTarget}</span>
      </div>

      <ProgressBar value={sli.errorBudgetPct} max={100} />

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: "8px",
          fontSize: "12px",
          color: "#9ca3af",
        }}
      >
        <span>Error budget: {sli.errorBudgetPct.toFixed(1)}% consumed</span>
        <span>
          {sli.sampleCount} sample{sli.sampleCount !== 1 ? "s" : ""} ({sli.window})
        </span>
      </div>
    </div>
  );
}

export default function SLODashboard() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchReport = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/slo");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setReport(data);
      setError(null);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
    const interval = setInterval(fetchReport, 30_000);
    return () => clearInterval(interval);
  }, [fetchReport]);

  if (loading) {
    return (
      <div style={{ padding: "40px", textAlign: "center", color: "#6b7280" }}>
        Loading SLO dashboard...
      </div>
    );
  }

  if (error && !report) {
    return (
      <div
        style={{
          padding: "40px",
          textAlign: "center",
          color: "#ef4444",
          backgroundColor: "#fef2f2",
          borderRadius: "12px",
          margin: "20px",
        }}
      >
        Failed to load SLO data: {error}
      </div>
    );
  }

  const alerts = (report?.slis || []).filter(
    (s) => s.status === "at_risk" || s.status === "breached"
  );

  return (
    <div style={{ maxWidth: "960px", margin: "0 auto", padding: "24px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "24px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "24px", fontWeight: 700, margin: 0 }}>
            SLO Dashboard
          </h1>
          <p style={{ color: "#6b7280", fontSize: "14px", margin: "4px 0 0" }}>
            Service Level Objectives — Agentic Commerce Engine
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <StatusBadge status={report?.overallStatus || "healthy"} />
          <div style={{ fontSize: "12px", color: "#9ca3af", marginTop: "6px" }}>
            Uptime: {Math.floor((report?.uptimeSeconds || 0) / 3600)}h{" "}
            {Math.floor(((report?.uptimeSeconds || 0) % 3600) / 60)}m
          </div>
          {lastUpdated && (
            <div style={{ fontSize: "11px", color: "#d1d5db" }}>
              Updated {lastUpdated.toLocaleTimeString()}
            </div>
          )}
        </div>
      </div>

      {alerts.length > 0 && (
        <div
          style={{
            backgroundColor: alerts.some((a) => a.status === "breached")
              ? "#fef2f2"
              : "#fffbeb",
            border: `1px solid ${
              alerts.some((a) => a.status === "breached")
                ? "#fca5a5"
                : "#fcd34d"
            }`,
            borderRadius: "12px",
            padding: "16px",
            marginBottom: "24px",
          }}
        >
          <div style={{ fontWeight: 600, fontSize: "14px", marginBottom: "8px" }}>
            Alerts ({alerts.length})
          </div>
          {alerts.map((a) => (
            <div
              key={a.sloName}
              style={{
                fontSize: "13px",
                padding: "6px 0",
                borderBottom: "1px solid rgba(0,0,0,0.06)",
              }}
            >
              <StatusBadge status={a.status} />{" "}
              <strong>{a.sloName}</strong> — Error budget{" "}
              {a.errorBudgetPct.toFixed(1)}% consumed (current:{" "}
              {a.unit === "ms"
                ? `${a.current.toFixed(1)} ms`
                : `${a.current.toFixed(2)}%`}
              , target:{" "}
              {a.unit === "ms" ? `< ${a.target} ms` : `> ${a.target}%`})
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))",
          gap: "16px",
        }}
      >
        {(report?.slis || []).map((sli) => (
          <SLICard key={sli.sloName} sli={sli} />
        ))}
      </div>
    </div>
  );
}
