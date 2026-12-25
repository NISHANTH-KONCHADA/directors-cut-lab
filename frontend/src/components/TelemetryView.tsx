import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import type { TelemetryResponse } from "../types";
import { api } from "../api";

export function TelemetryView() {
  const [data, setData] = useState<TelemetryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const res = await api.telemetry();
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const loadReport = async () => {
    const md = await api.feedbackMarkdown();
    setMarkdown(md);
  };

  const s = data?.summary;

  return (
    <div className="mx-auto w-full max-w-[1040px] px-8 py-10">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-[32px] font-normal tracking-[-0.02em] text-[#141413]">
            Telemetry & Feedback Pack
          </h2>
          <p className="mt-1 text-[13.5px] text-[#6b6b68]">
            Redacted session metrics, warnings, request IDs, and observed spend — ready for Sarvam's Product Feedback Form.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e6e6e4] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#141413] hover:bg-[#f4f4f3]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <a
            href="/api/feedback-export"
            download="directors-cut-beta-feedback.md"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white hover:bg-[#2c2c2a]"
          >
            <Download className="h-3.5 w-3.5" />
            Export .md
          </a>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Total calls", val: s?.total_requests ?? 0 },
          { label: "Avg latency", val: `${s?.avg_latency_sec ?? 0}s` },
          { label: "Warnings", val: s?.warnings_count ?? 0 },
          { label: "Errors", val: s?.error_requests ?? 0 },
          { label: "Est. spend", val: `₹${(s?.estimated_inr ?? 0).toFixed(3)}` },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-[16px] border border-[#e8e8e6] bg-white px-4 py-3.5"
          >
            <div className="text-[11px] text-[#8a8a86]">{kpi.label}</div>
            <div className="mt-1 font-mono text-[20px] font-medium text-[#141413]">
              {kpi.val}
            </div>
          </div>
        ))}
      </div>

      {/* Preview Feedback Report */}
      <div className="mb-6 flex items-center justify-between rounded-[16px] border border-[#e2e7dc] bg-[#f4f7f1] px-4 py-3">
        <span className="text-[12.5px] text-[#425833]">
          API keys and private model identifiers are automatically redacted from exports.
        </span>
        <button
          type="button"
          onClick={loadReport}
          className="rounded-full bg-white px-3 py-1 text-[12px] font-medium text-[#425833] shadow-xs ring-1 ring-[#dce4d3] hover:bg-[#eef2e9]"
        >
          {markdown ? "Reload preview" : "Preview report"}
        </button>
      </div>

      {markdown && (
        <pre className="mb-6 max-h-[260px] overflow-auto rounded-[16px] border border-[#e8e8e6] bg-[#fafaf9] p-4 font-mono text-[11.5px] leading-relaxed text-[#2d2d2a]">
          {markdown}
        </pre>
      )}

      {/* Telemetry Table */}
      <div className="overflow-hidden rounded-[18px] border border-[#e8e8e6] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#ececea] bg-[#fafaf9] text-[10.5px] uppercase tracking-wider text-[#8a8a86]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Latency</th>
                <th className="px-4 py-2.5 font-medium">Chars</th>
                <th className="px-4 py-2.5 font-medium">Warnings</th>
                <th className="px-4 py-2.5 font-medium">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f2f2f0]">
              {(data?.entries || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#9c9c98]">
                    No API calls logged yet.
                  </td>
                </tr>
              ) : (
                (data?.entries || []).map((row) => (
                  <tr key={row.id} className="hover:bg-[#fcfcfb]">
                    <td className="px-4 py-2.5 font-medium text-[#141413]">{row.product}</td>
                    <td className="px-4 py-2.5 font-mono">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10.5px] ${
                          row.ok
                            ? "bg-[#eef2e9] text-[#425833]"
                            : "bg-[#fdf1ef] text-[#b43c2c]"
                        }`}
                      >
                        {row.status ?? "ERR"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#6b6b68]">
                      {row.elapsed_sec ?? "-"}s
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#6b6b68]">
                      {row.chars ?? "-"}
                    </td>
                    <td className="px-4 py-2.5 text-[#6b6b68]">
                      {row.warnings && row.warnings.length > 0 ? row.warnings.join("; ") : "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10.5px] text-[#9c9c98]">
                      {row.request_id ? `${row.request_id.slice(0, 18)}…` : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
