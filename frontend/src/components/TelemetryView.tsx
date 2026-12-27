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
    <div className="mx-auto w-full max-w-[960px] px-6 py-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-serif text-[28px] font-normal tracking-[-0.02em] text-[#141413]">
            Telemetry
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[#6b6b68]">
            Redacted session metrics, warnings, request IDs, and spend.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1 rounded-full border border-[#e6e6e4] bg-white px-3 py-1 text-[11.5px] font-medium text-[#141413] hover:bg-[#f4f4f3]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <a
            href="/api/feedback-export"
            download="directors-cut-beta-feedback.md"
            className="inline-flex items-center gap-1 rounded-full bg-[#141413] px-3 py-1 text-[11.5px] font-medium text-white hover:bg-[#2c2c2a]"
          >
            <Download className="h-3 w-3" />
            Export .md
          </a>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          { label: "Calls", val: s?.total_requests ?? 0 },
          { label: "Avg latency", val: `${s?.avg_latency_sec ?? 0}s` },
          { label: "Warnings", val: s?.warnings_count ?? 0 },
          { label: "Errors", val: s?.error_requests ?? 0 },
          { label: "Est. spend", val: `₹${(s?.estimated_inr ?? 0).toFixed(3)}` },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-[12px] border border-[#e8e8e6] bg-white px-3 py-2.5"
          >
            <div className="text-[10.5px] text-[#8a8a86]">{kpi.label}</div>
            <div className="mt-0.5 font-mono text-[17px] font-medium text-[#141413]">
              {kpi.val}
            </div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex items-center justify-between rounded-[12px] border border-[#e2e7dc] bg-[#f4f7f1] px-3.5 py-2">
        <span className="text-[11.5px] text-[#425833]">
          API keys and private model identifiers are redacted from exports.
        </span>
        <button
          type="button"
          onClick={loadReport}
          className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#425833] ring-1 ring-[#dce4d3] hover:bg-[#eef2e9]"
        >
          {markdown ? "Reload" : "Preview"}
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
