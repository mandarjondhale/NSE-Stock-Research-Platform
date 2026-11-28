"use client";
import { useState, useEffect, useRef } from "react";
import nseEquities from "./nse_equities.json";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// ── Formatters & Helpers ──────────────────────────────────────────────────────

function cr(v) {
  if (v == null) return "—";
  if (v >= 10000000) return `₹${(v / 10000000).toFixed(1)} Cr`;
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)} L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(1)} K`;
  return `₹${v.toFixed(1)}`;
}

function pct(v, decimals = 1) {
  if (v == null) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(decimals)}%`;
}

function num(v, decimals = 2) {
  if (v == null) return "—";
  return v.toFixed(decimals);
}

function changeColor(v) {
  if (v == null) return "text-zinc-500";
  return v > 0 ? "text-emerald-400" : v < 0 ? "text-rose-400" : "text-zinc-500";
}

function changeBgBadge(v) {
  if (v == null) return "bg-zinc-800/50 text-zinc-400 border-zinc-700/50";
  return v > 0
    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
    : v < 0
    ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
    : "bg-zinc-800/50 text-zinc-400 border-zinc-700/50";
}


function searchNSEEquities(rawQuery, equities, limit = 8) {
  if (!rawQuery) return [];
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 1) return [];

  const scored = [];

  for (let i = 0; i < equities.length; i++) {
    const item = equities[i];
    const symbol = item.symbol.toLowerCase();
    const name = item.name.toLowerCase();

    let score = 0;

    if (symbol === q) {
      score = 10000;
    } else if (symbol.startsWith(q)) {
      score = 8000 - symbol.length;
    } else if (
      name.split(/\s+/).some((w) => w === q) ||
      symbol.split(/[-_]/).some((w) => w === q)
    ) {
      score = 6000;
    } else {
      const words = name.split(/\s+/);
      if (words[0] && words[0].startsWith(q)) {
        score = 5000 - words[0].length;
      } else {
        for (let j = 1; j < words.length; j++) {
          const w = words[j];
          if (["limited", "ltd", "inc", "corp", "corporation", "india"].includes(w) && q !== w) {
            continue;
          }
          if (w.startsWith(q)) {
            score = 3000 - j * 10 - w.length;
            break;
          }
        }
      }
    }

    if (score === 0 && symbol.includes(q)) {
      score = 1500 - symbol.length;
    }

    if (score === 0 && name.includes(q)) {
      const nameWithoutGeneric = name.replace(/\b(limited|ltd|india|corp)\b/gi, "");
      if (nameWithoutGeneric.includes(q) || q === "ltd" || q === "limited") {
        score = 500 - name.length;
      }
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}


function FormattedText({ text }) {
  if (!text) return null;
  const paragraphs = text.split("\n\n");
  return (
    <div className="space-y-3 text-sm text-zinc-300 leading-relaxed font-normal">
      {paragraphs.map((para, i) => {
        const parts = para.split(/(\*\*.*?\*\*)/g);
        return (
          <p key={i}>
            {parts.map((part, j) => {
              if (part.startsWith("**") && part.endsWith("**")) {
                return (
                  <strong key={j} className="font-bold text-zinc-100">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </div>
  );
}

// Card: title in sentence case, no uppercase forcing
function Card({ title, children, className = "" }) {
  return (
    <div
      className={`bg-zinc-900/90 backdrop-blur-md border border-zinc-800/60 hover:border-zinc-700/80 hover:shadow-[0_0_20px_rgba(168,85,247,0.12)] rounded-2xl overflow-hidden shadow-xl transition-all duration-200 ${className}`}
    >
      {title && (
        <div className="px-5 py-3 border-b border-zinc-800/60 bg-zinc-950/40 flex items-center justify-between">
          <span className="text-sm font-semibold text-zinc-300">
            {title}
          </span>
          <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

// Metric: larger value, tighter padding, label in sentence case
function Metric({ label, value, sub, color, badge }) {
  return (
    <div className="bg-zinc-950/60 rounded-xl px-4 py-3 border border-zinc-800/60 hover:border-zinc-700/80 transition-all duration-200 flex flex-col justify-between">
      <div className="text-[11px] font-medium text-zinc-500 mb-1">{label}</div>
      <div className={`text-2xl font-bold tracking-tight tabular-nums ${color || "text-zinc-100"}`}>
        {value}
      </div>
      {badge ? (
        <div className="mt-1">{badge}</div>
      ) : sub ? (
        <div className="text-[11px] text-zinc-400 mt-0.5 font-medium leading-snug">{sub}</div>
      ) : null}
    </div>
  );
}

function ScoreBar({ label, score, max, color = "bg-purple-500" }) {
  const pctWidth = max > 0 ? Math.round((score / max) * 100) : 0;
  return (
    <div className="mb-3">
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-zinc-300 font-medium">{label}</span>
        <span className="font-bold text-zinc-100 tabular-nums">
          {score}/{max}
        </span>
      </div>
      <div className="h-2 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800/80">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out shadow-sm ${color}`}
          style={{ width: `${pctWidth}%` }}
        />
      </div>
    </div>
  );
}

function Flag({ text, type }) {
  return (
    <div
      className={`flex gap-2.5 items-start text-sm py-2.5 px-3.5 border rounded-xl mb-2 font-medium leading-relaxed transition-all duration-200 ${
        type === "good"
          ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
          : "bg-rose-500/10 border-rose-500/20 text-rose-400"
      }`}
    >
      <span className="shrink-0">{type === "good" ? "✓" : "⚠"}</span>
      <span>{text}</span>
    </div>
  );
}


// ── 30-Day Price Trend Chart ─────────────────────────────────────────────────

function StockPriceChart({ history }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current || !history) return;
    let chartInstance = null;

    try {
      const Chart = require("chart.js/auto");
      const sortedDates = Object.keys(history).sort();
      const dataPoints = sortedDates.map((d) => history[d]);

      chartInstance = new Chart(canvasRef.current, {
        type: "line",
        data: {
          labels: sortedDates.map((d) => {
            const dateObj = new Date(d);
            return dateObj.toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
            });
          }),
          datasets: [
            {
              label: "Price (₹)",
              data: dataPoints,
              borderColor: "#a855f7",
              borderWidth: 2,
              pointRadius: 1,
              pointHoverRadius: 6,
              tension: 0.25,
              fill: "origin",
              backgroundColor: "rgba(168, 85, 247, 0.08)",
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: {
              grid: { display: false },
              ticks: { maxTicksLimit: 8, font: { size: 11 }, color: "#71717a" },
            },
            y: {
              grid: { color: "rgba(255, 255, 255, 0.03)" },
              ticks: { font: { size: 11 }, color: "#71717a" },
            },
          },
        },
      });
    } catch (err) {
      console.error("Chart initialization notice:", err);
    }

    return () => {
      if (chartInstance) chartInstance.destroy();
    };
  }, [history]);

  return (
    <div className="w-full h-72 bg-zinc-900/90 backdrop-blur-md border border-zinc-800/80 rounded-2xl p-5 shadow-xl">
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-semibold text-zinc-300">30-Day Price Trend</span>
      </div>
      <div className="w-full h-52">
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
}


function buildPlainLanguageSummary(data) {
  const name = data.company_name || data.ticker;
  const price = data.price || {};
  const fund = data.fundamentals || {};
  const piot = data.piotroski || {};
  const tech = data.technicals || {};
  const verdict = data.verdict || {};

  const s1 =
    price.current_price != null
      ? `**${name}** is currently trading at **₹${num(price.current_price)}**, ${
          price.change_1y_pct != null
            ? price.change_1y_pct >= 0
              ? `up **${price.change_1y_pct.toFixed(1)}%** over the past year`
              : `down **${Math.abs(price.change_1y_pct).toFixed(1)}%** over the past year`
            : "with steady recent activity"
        }.`
      : `**${name}** is listed on the NSE.`;

  const s2 =
    fund.revenue_growth_yoy_pct != null || fund.profit_growth_yoy_pct != null
      ? `Over the past year, the company's sales ${
          fund.revenue_growth_yoy_pct != null
            ? fund.revenue_growth_yoy_pct >= 0
              ? `grew by **${fund.revenue_growth_yoy_pct}%**`
              : `fell by **${Math.abs(fund.revenue_growth_yoy_pct)}%**`
            : "remained steady"
        } and its profits ${
          fund.profit_growth_yoy_pct != null
            ? fund.profit_growth_yoy_pct >= 0
              ? `increased by **${fund.profit_growth_yoy_pct}%**`
              : `dropped by **${Math.abs(fund.profit_growth_yoy_pct)}%**`
            : "stayed stable"
        }.`
      : `Recent yearly sales and profit figures are currently limited.`;

  const debtDesc =
    fund.debt_to_equity == null
      ? "Its debt level data is not available"
      : fund.debt_to_equity < 0.5
      ? "The company carries very low debt, keeping its finances safe"
      : fund.debt_to_equity <= 1.5
      ? "The company carries a moderate amount of debt"
      : "The company carries high debt, which adds financial risk";

  const healthDesc =
    piot.score == null
      ? ""
      : piot.score >= 7
      ? `, and it passed **${piot.score} out of 9** financial health checks`
      : piot.score >= 4
      ? `, and it passed **${piot.score} out of 9** financial health checks`
      : `, though it only passed **${piot.score} out of 9** financial health checks`;

  const s3 = `${debtDesc}${healthDesc}.`;

  const valDesc =
    fund.pe == null
      ? "In terms of price momentum, the stock currently shows "
      : fund.pe < 20
      ? `At a price-to-earnings ratio of **${num(fund.pe)}**, the stock looks reasonably priced, and its recent price trend shows `
      : fund.pe > 45
      ? `At a price-to-earnings ratio of **${num(fund.pe)}**, the stock is priced on the expensive side, and its recent price trend shows `
      : `At a price-to-earnings ratio of **${num(fund.pe)}**, the stock is fairly valued, and its recent price trend shows `;

  const momDesc =
    (tech.technical_score || 0) >= 60
      ? "positive upward strength."
      : (tech.technical_score || 0) >= 40
      ? "mixed, sideways movement."
      : "weak downward pressure.";

  const s4 = `${valDesc}${momDesc}`;

  const overall = verdict.overall || "Moderate Opportunity";
  const suitDesc =
    overall === "Strong Buy Zone"
      ? "Overall, this looks well-suited for long-term investors looking for a financially solid business."
      : overall === "Moderate Opportunity"
      ? "Overall, this may suit patient investors who are comfortable watching how the next few quarters perform."
      : "Overall, cautious investors may want to wait for stronger financial or price signals before investing.";

  return `${s1} ${s2}\n\n${s3} ${s4}\n\n${suitDesc}`;
}


// ── Stock Analysis Dashboard ─────────────────────────────────────────────────

function StockDashboard({ data }) {
  const [activeTab, setActiveTab] = useState("overview");
  const [aiSummary, setAiSummary] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const price = data.price || {};
  const fund = data.fundamentals || {};
  const tech = data.technicals || {};
  const piot = data.piotroski || {};
  const verdict = data.verdict || {};

  const flags = verdict.flags || [];
  const warnings = verdict.warnings || [];
  // Keep ticker as-is from backend (already stripped of .NS)
  const displayTicker = data.ticker || "";

  // Piotroski score: treat 0 as valid, only null/undefined as missing
  const piotScore = piot.score != null ? piot.score : null;

  useEffect(() => {
    setAiSummary(null);
  }, [data.ticker]);

  useEffect(() => {
    if (activeTab !== "ai_advisor" || aiSummary !== null) return;
    let cancelled = false;
    setAiLoading(true);
    fetch(`${API}/api/stock/summarize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker: displayTicker, analysis_data: data }),
    })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          setAiSummary(json.summary || buildPlainLanguageSummary(data));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAiSummary(buildPlainLanguageSummary(data));
        }
      })
      .finally(() => {
        if (!cancelled) setAiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, displayTicker, data, aiSummary]);

  return (
    <div className="space-y-5 animate-in fade-in duration-300 w-full">
      {/* Stock Header Card */}
      <div className="bg-zinc-900/90 backdrop-blur-md border border-zinc-800/80 rounded-2xl p-5 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-600/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
          <div>
            <div className="flex items-center gap-3">
              {/* Ticker in original uppercase as NSE stores it */}
              <h2 className="text-3xl font-extrabold tracking-tight text-white">
                {displayTicker}
              </h2>
              <span className="text-xs font-mono font-bold bg-zinc-800 text-zinc-300 px-2.5 py-1 rounded-lg border border-zinc-700/60">
                NSE
              </span>
            </div>
            <p className="text-sm text-zinc-400 font-medium mt-0.5">
              {data.company_name}{data.sector ? ` · ${data.sector}` : ""}
            </p>
          </div>

          <div className="text-left md:text-right">
            <div className="text-4xl font-extrabold tracking-tight tabular-nums text-white">
              ₹{num(price.current_price)}
            </div>
            <div
              className={`inline-flex items-center gap-1.5 text-sm font-bold px-2.5 py-1 rounded-lg border mt-1.5 tabular-nums ${changeBgBadge(
                price.change_1d_pct
              )}`}
            >
              <span>{pct(price.change_1d_pct)} today</span>
            </div>
          </div>
        </div>

        {/* 52-Week Range Bar */}
        <div className="bg-zinc-950/60 rounded-xl px-4 py-3 border border-zinc-800/60 mb-5">
          <div className="flex justify-between text-sm text-zinc-400 font-medium mb-2">
            <span>52W Low: ₹{price.low_52w || "—"}</span>
            <span className="text-purple-300 font-semibold">
              {price.position_in_52w_range_pct || 50}% of range
            </span>
            <span>52W High: ₹{price.high_52w || "—"}</span>
          </div>
          <div className="h-2 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800/80">
            <div
              className="h-full bg-gradient-to-r from-purple-600 to-indigo-500 rounded-full transition-all duration-700"
              style={{
                width: `${Math.max(
                  5,
                  Math.min(100, price.position_in_52w_range_pct || 50)
                )}%`,
              }}
            />
          </div>
        </div>

        {/* Performance Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          {[
            { label: "1D return", val: price.change_1d_pct },
            { label: "1M return", val: price.change_1m_pct },
            { label: "6M return", val: price.change_6m_pct },
            { label: "1Y return", val: price.change_1y_pct },
          ].map(({ label, val }) => (
            <div
              key={label}
              className="bg-zinc-950/60 rounded-xl p-3 border border-zinc-800/60 text-center"
            >
              <div className="text-[11px] font-medium text-zinc-500 mb-1">{label}</div>
              <div className={`text-lg font-bold tabular-nums ${changeColor(val)}`}>
                {pct(val)}
              </div>
            </div>
          ))}
        </div>

        {/* Tab Selection */}
        <div className="flex gap-2 border-b border-zinc-800/80 pb-3">
          {[
            { id: "overview", label: "Overview" },
            { id: "financials", label: "Financials" },
            { id: "technicals", label: "Technicals" },
            { id: "ai_advisor", label: "AI Rating" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                activeTab === t.id
                  ? "bg-purple-600 text-white shadow-md shadow-purple-950/40"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Overview Tab ── */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Metric
              label="Market cap"
              value={cr(fund.market_cap)}
              sub="Company valuation"
            />
            <Metric
              label="P/E ratio"
              value={num(fund.pe)}
              sub={
                fund.pe == null
                  ? "Data unavailable"
                  : fund.pe < 25
                  ? "Attractive"
                  : "Premium"
              }
            />
            <Metric
              label="ROE"
              value={pct(fund.roe)}
              color={fund.roe != null && fund.roe > 15 ? "text-emerald-400" : "text-zinc-100"}
              sub="Return on equity"
            />
            <Metric
              label="Piotroski F-Score"
              value={piotScore != null ? `${piotScore}/9` : "—/9"}
              color={piotScore != null && piotScore >= 7 ? "text-purple-300" : "text-zinc-100"}
              sub={piotScore != null ? piot.verdict : "Financial data unavailable"}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {price.price_history_30d && (
              <div className="lg:col-span-2">
                <StockPriceChart history={price.price_history_30d} />
              </div>
            )}

            <Card title="Verdict & analysis">
              <div className="mb-4">
                <span className="text-xs font-medium text-zinc-500 block mb-1">
                  Overall signal
                </span>
                <span className="inline-block px-3 py-1.5 rounded-xl bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold text-base">
                  {verdict.overall || "Moderate Opportunity"}
                </span>
              </div>

              <div className="space-y-2">
                {flags.map((f, i) => (
                  <Flag key={i} text={f} type="good" />
                ))}
                {warnings.map((w, i) => (
                  <Flag key={i} text={w} type="bad" />
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ── Financials Tab ── */}
      {activeTab === "financials" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
          <Card title="Valuation & profitability">
            <div className="space-y-3">
              <Metric label="Price to book (P/B)" value={num(fund.pb)} />
              <Metric label="Debt to equity" value={num(fund.debt_to_equity)} />
              <Metric label="Dividend yield" value={pct(fund.dividend_yield)} />
              <Metric label="Trailing EPS" value={fund.eps != null ? `₹${num(fund.eps)}` : "—"} />
            </div>
          </Card>

          <Card title="Growth & margins">
            <div className="space-y-3">
              <Metric
                label="Sales growth (YoY)"
                value={pct(fund.revenue_growth_yoy_pct)}
                color={changeColor(fund.revenue_growth_yoy_pct)}
              />
              <Metric
                label="Profit growth (YoY)"
                value={pct(fund.profit_growth_yoy_pct)}
                color={changeColor(fund.profit_growth_yoy_pct)}
              />
            </div>
          </Card>

          <Card title="Piotroski 9-point checklist">
            <ScoreBar
              label="Financial health score"
              score={piotScore || 0}
              max={9}
              color="bg-purple-500"
            />
            <div className="mt-4">
              {piot.criteria && Object.keys(piot.criteria).length > 0 ? (
                Object.entries(piot.criteria).map(([key, val]) => {
                  const label = key
                    .replace(/^F\d+_/, "")
                    .replace(/_/g, " ")
                    .replace(/^\w/, (c) => c.toUpperCase());
                  return (
                    <div key={key} className="flex items-start justify-between text-sm py-1.5 border-b border-zinc-800/40 last:border-0 gap-2">
                      <div>
                        <span className={val.pass ? "text-zinc-200 font-medium" : "text-zinc-500"}>{label}</span>
                        {val.detail && (
                          <span className="block text-xs text-zinc-600 mt-0.5">{val.detail}</span>
                        )}
                      </div>
                      <span className={`font-bold text-xs shrink-0 ${val.pass ? "text-emerald-400" : "text-rose-400/80"}`}>
                        {val.pass ? "PASSED" : "FAILED"}
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-zinc-500 mt-2">
                  {piot.verdict || "Financial statement data unavailable for this ticker."}
                </p>
              )}
            </div>
          </Card>

          <Card title="Company info">
            <div className="space-y-3">
              <Metric label="Sector" value={fund.sector || "—"} />
              <Metric label="Industry" value={fund.industry || "—"} />
              <Metric label="EPS (TTM)" value={fund.eps != null ? `₹${num(fund.eps)}` : "—"} />
              <Metric label="Dividend yield" value={pct(fund.dividend_yield)} />
            </div>
          </Card>
        </div>
      )}

      {/* ── Technicals Tab ── */}
      {activeTab === "technicals" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Moving averages & indicators">
            <div className="grid grid-cols-2 gap-4">
              <Metric label="50-day MA" value={tech.ma_50 != null ? `₹${num(tech.ma_50)}` : "—"} />
              <Metric label="200-day MA" value={tech.ma_200 != null ? `₹${num(tech.ma_200)}` : "—"} />
              <Metric
                label="RSI (14-day)"
                value={num(tech.rsi)}
                sub={
                  tech.rsi == null ? "Unavailable"
                  : tech.rsi < 30 ? "Oversold"
                  : tech.rsi > 70 ? "Overbought"
                  : "Neutral zone"
                }
              />
              <Metric label="Technical score" value={tech.technical_score != null ? `${tech.technical_score}/100` : "—"} />
            </div>
          </Card>

          <Card title="Technical momentum">
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/60">
                <span className="text-xs font-medium text-zinc-500 block mb-1">
                  Trend signal
                </span>
                <span className="text-lg font-bold text-purple-300">
                  {tech.verdict || "—"}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/60">
                <span className="text-xs font-medium text-zinc-500 block mb-1">
                  MACD status
                </span>
                <span className={`text-lg font-bold capitalize ${
                  (tech.macd_verdict || "").toLowerCase() === "bullish"
                    ? "text-emerald-400"
                    : "text-rose-400"
                }`}>
                  {tech.macd_verdict || tech.macd_signal || "—"}
                </span>
              </div>
              {tech.macd != null && (
                <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/60">
                  <span className="text-xs font-medium text-zinc-500 block mb-1">
                    MACD value / Signal
                  </span>
                  <span className="text-lg font-bold text-zinc-100 tabular-nums">
                    {num(tech.macd, 3)} / {num(tech.macd_signal, 3)}
                  </span>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ── AI Rating Tab ── */}
      {activeTab === "ai_advisor" && (
        <Card title="Simple summary">
          {aiLoading ? (
            <div className="flex items-center gap-3 text-sm text-zinc-400 py-2">
              <div className="w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>Writing a simple summary...</span>
            </div>
          ) : (
            <FormattedText text={aiSummary || buildPlainLanguageSummary(data)} />
          )}
        </Card>
      )}
    </div>
  );
}


// ── Main Page ─────────────────────────────────────────────────────────────────

export default function Page() {
  const [ticker, setTicker] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchContainerRef = useRef(null);

  const popular = [
    "RELIANCE", "TCS", "INFY", "HDFCBANK", "ITC",
    "WIPRO", "BAJFINANCE", "TATAMOTORS", "ASIANPAINT", "SUNPHARMA",
  ];

  const handleInputChange = (val) => {
    setTicker(val);
    if (!val.trim()) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const filtered = searchNSEEquities(val, nseEquities, 8);
    setSuggestions(filtered);
    setShowSuggestions(true);
  };

  useEffect(() => {
    function handleClickOutside(e) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target)
      ) {
        setShowSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function analyze(t) {
    const sym = (t || ticker).trim().toUpperCase();
    if (!sym) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch(`${API}/api/stock/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: sym }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || "Analysis failed");
      setResult(json.data);
    } catch (e) {
      if (e.name === "TypeError" || e.message === "Failed to fetch") {
        setError(`Unable to connect to backend at ${API}. Please ensure the FastAPI server is running.`);
      } else {
        setError(e.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-purple-500/30">

      {/* ── Main Content ── */}
      <main className="flex-1 px-6 py-6 w-full space-y-6">

        {/* ── Search Header ── */}
        <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-6 shadow-2xl shadow-purple-900/10 hover:border-zinc-700/90 transition-all">
          <div className="flex flex-col lg:flex-row gap-4 items-center justify-between">
            <div>
              {/* Larger title, normal sentence case */}
              <h1 className="text-3xl font-bold tracking-tight text-white mb-1">
                NSE Stock Research Terminal
              </h1>
              <p className="text-sm text-zinc-400 font-medium">
                Quantitative analysis — Piotroski F-Score, fundamentals, technicals & price data.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setShowSuggestions(false);
                analyze();
              }}
              className="flex gap-3 w-full lg:w-auto relative"
            >
              <div ref={searchContainerRef} className="relative flex-1 lg:w-96">
                <input
                  id="stock-search-input"
                  value={ticker}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onFocus={() => { if (ticker.trim()) setShowSuggestions(true); }}
                  placeholder="e.g. RELIANCE, TATAMOTORS..."
                  className="bg-zinc-950 border border-zinc-800/90 rounded-xl px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-purple-500 font-medium w-full"
                />
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-2 bg-zinc-900/95 backdrop-blur-md border border-zinc-800/90 rounded-xl shadow-2xl overflow-hidden z-50 max-h-72 overflow-y-auto">
                    {suggestions.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => {
                          setTicker(item.symbol);
                          setShowSuggestions(false);
                          analyze(item.symbol);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-zinc-800/80 transition-colors flex items-center justify-between border-b border-zinc-800/40 last:border-0 group"
                      >
                        <div>
                          {/* Symbol kept as-is from NSE data */}
                          <span className="font-bold text-sm text-purple-300 block">{item.symbol}</span>
                          <span className="text-xs text-zinc-400 truncate max-w-[200px] block">{item.name}</span>
                        </div>
                        <span className="text-xs text-purple-400/80 font-semibold">Select →</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                id="analyze-button"
                type="submit"
                disabled={loading}
                className="bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg shadow-purple-500/20 active:scale-95 transition-all text-sm tracking-wide shrink-0"
              >
                {loading ? "Analyzing..." : "Analyze →"}
              </button>
            </form>
          </div>

          {/* Quick Picks */}
          <div className="flex items-center gap-2 mt-5 overflow-x-auto pt-3 border-t border-zinc-800/40">
            <span className="text-xs font-medium text-zinc-500 shrink-0">Quick picks:</span>
            {popular.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setTicker(s);
                  analyze(s);
                }}
                className="rounded-full border border-zinc-800/80 bg-zinc-950 text-zinc-300 font-medium px-3.5 py-1 text-sm hover:scale-105 hover:border-purple-500/40 hover:text-purple-300 transition-all cursor-pointer shadow-sm shrink-0"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl p-4 text-sm font-semibold">
            ⚠ {error}
          </div>
        )}

        {loading && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-12 text-center">
            <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-zinc-400">
              Computing quantitative indicators and financial health ratios...
            </p>
          </div>
        )}

        {result && !loading && <StockDashboard data={result} />}
      </main>
    </div>
  );
}
