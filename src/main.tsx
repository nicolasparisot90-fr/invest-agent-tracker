import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type WatchItem = { name: string; symbol: string; sector: string };
type Analysis = {
  symbol: string; name: string; date: string; currency: string; current: number;
  trend: string; mm20: number | null; mm50: number | null; mm200: number | null;
  rsi: number | null; macd: number | null; bollinger: { upper: number | null; lower: number | null };
  atr: number | null; volume: number; volume20: number | null; support: number; resistance: number;
  performance: { fiveDays: number | null; oneMonth: number | null; threeMonths: number | null; sixMonths: number | null };
  fundamental: any; scores: { trend: number; momentum: number; volume: number; fundamental: number; valuation: number; macro: number; global: number };
  buyZone: Array<number | null>; stop: number; target1: number; target2: number; riskReward: number; decision: string; reasons: string[];
};

function value(v: number | null | undefined, suffix = "") {
  return v == null ? "N/A" : `${v.toLocaleString("fr-FR")}${suffix}`;
}

function App() {
  const [watchlist, setWatchlist] = useState<WatchItem[]>([]);
  const [selected, setSelected] = useState("MSFT");
  const [data, setData] = useState<Analysis | null>(null);
  const [market, setMarket] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [capital, setCapital] = useState(10000);
  const [riskPercent, setRiskPercent] = useState(1);

  useEffect(() => {
    fetch("/api/watchlist").then(r => r.json()).then(setWatchlist).catch(() => setError("Watchlist indisponible"));
    fetch("/api/market").then(r => r.ok ? r.json() : Promise.reject()).then(setMarket).catch(() => setMarket([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    setError("");
    fetch(`/api/analysis/${selected}`).then(async r => {
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      return body;
    }).then(setData).catch((e: Error) => { setData(null); setError(e.message); }).finally(() => setLoading(false));
  }, [selected]);

  const chosen = useMemo(() => watchlist.find(w => w.symbol === selected), [watchlist, selected]);
  const positionRisk = data ? capital * (riskPercent / 100) : 0;
  const perShareRisk = data ? Math.max(data.current - data.stop, 0) : 0;
  const sharesByRisk = data && perShareRisk > 0 ? Math.floor(positionRisk / perShareRisk) : 0;
  const maxLineShares = data ? Math.floor((capital * 0.15) / data.current) : 0;
  const shares = Math.max(0, Math.min(sharesByRisk, maxLineShares));
  const positionValue = data ? shares * data.current : 0;

  return (
    <main>
      <aside>
        <div className="brand"><span>I</span><div><b>INVEST</b><small>AGENT TRACKER</small></div></div>
        <nav>{watchlist.map(w => (
          <button key={w.symbol} className={selected === w.symbol ? "active" : ""} onClick={() => setSelected(w.symbol)}>
            <span className="ticker">{w.symbol}</span>
            <span>{w.name}</span>
            <small>{w.sector}</small>
          </button>
        ))}</nav>
        <div className="risk-controls">
          <label>Capital disponible
            <input type="number" min="0" step="100" value={capital} onChange={e => setCapital(Number(e.target.value) || 0)} />
          </label>
          <label>Risque par position
            <select value={riskPercent} onChange={e => setRiskPercent(Number(e.target.value))}>
              <option value="1">1 %</option>
              <option value="1.5">1.5 %</option>
              <option value="2">2 %</option>
            </select>
          </label>
        </div>
        <div className="risk-banner"><span>PROTECTION CAPITAL</span><b>ALERTE -15%</b></div>
      </aside>

      <section className="content">
        <header>
          <div><p>Analyse de portefeuille</p><h1>{chosen?.name || selected}</h1></div>
          <div className="market-strip">
            {market.map(m => <div key={m.symbol}><span>{m.symbol.replace("^", "")}</span><b>{value(m.current)} <em className={m.change >= 0 ? "up" : "down"}>{m.change == null ? "" : `${m.change > 0 ? "+" : ""}${m.change}%`}</em></b></div>)}
          </div>
        </header>

        {loading && <div className="notice">Analyse des cotations en cours...</div>}
        {error && <div className="notice error">{error}</div>}
        {data && (
          <>
            <div className="summary">
              <div className="quote"><span>Cours actuel</span><h2>{value(data.current)} <small>{data.currency}</small></h2><p>Au {data.date}</p></div>
              <div className="trend"><span>Tendance</span><h3>{data.trend}</h3><p>ATR14 {value(data.atr)}</p></div>
              <div className="score"><span>Score global</span><h2>{data.scores.global}<small>/100</small></h2><div className="bar"><i style={{ width: `${data.scores.global}%` }} /></div></div>
              <div className={`decision ${data.decision === "ACHAT" ? "buy" : ""}`}><span>Decision</span><h2>{data.decision}</h2></div>
            </div>

            <div className="grid">
              <article>
                <h3>Indicateurs techniques</h3>
                <table><tbody>
                  <tr><td>MM20 / MM50 / MM200</td><td>{value(data.mm20)} / {value(data.mm50)} / {value(data.mm200)}</td></tr>
                  <tr><td>RSI 14</td><td>{value(data.rsi)}</td></tr>
                  <tr><td>MACD</td><td>{value(data.macd)}</td></tr>
                  <tr><td>Bandes de Bollinger</td><td>{value(data.bollinger.lower)} - {value(data.bollinger.upper)}</td></tr>
                  <tr><td>Volume / Moy.20</td><td>{data.volume.toLocaleString("fr-FR")} / {value(data.volume20)}</td></tr>
                  <tr><td>Support / Resistance</td><td>{value(data.support)} / {value(data.resistance)}</td></tr>
                </tbody></table>
              </article>

              <article>
                <h3>Performances</h3>
                <div className="perf">{[
                  ["5 jours", data.performance.fiveDays], ["1 mois", data.performance.oneMonth],
                  ["3 mois", data.performance.threeMonths], ["6 mois", data.performance.sixMonths]
                ].map(([label, val]) => <div key={label as string}><span>{label as string}</span><b className={Number(val) >= 0 ? "up" : "down"}>{val == null ? "N/A" : `${Number(val) > 0 ? "+" : ""}${val}%`}</b></div>)}</div>
              </article>

              <article>
                <h3>Plan de swing trading</h3>
                <table><tbody>
                  <tr><td>Zone d'achat</td><td>{value(data.buyZone[0])} - {value(data.buyZone[1])}</td></tr>
                  <tr><td>Stop-loss indicatif</td><td>{value(data.stop)}</td></tr>
                  <tr><td>Objectif 1</td><td>{value(data.target1)}</td></tr>
                  <tr><td>Objectif 2</td><td>{value(data.target2)}</td></tr>
                  <tr><td>Rendement / risque</td><td>{value(data.riskReward, " : 1")}</td></tr>
                  <tr><td>Capital / taille maximale</td><td>{shares} titres - {value(positionValue, ` ${data.currency}`)}</td></tr>
                </tbody></table>
              </article>

              <article>
                <h3>Fondamentaux disponibles</h3>
                {data.fundamental ? <table><tbody>
                  <tr><td>PER / PER avance</td><td>{value(data.fundamental.pe)} / {value(data.fundamental.forwardPe)}</td></tr>
                  <tr><td>ROE</td><td>{value(data.fundamental.roe != null ? data.fundamental.roe * 100 : null, "%")}</td></tr>
                  <tr><td>Marge operationnelle</td><td>{value(data.fundamental.operatingMargin != null ? data.fundamental.operatingMargin * 100 : null, "%")}</td></tr>
                  <tr><td>Free Cash Flow</td><td>{value(data.fundamental.freeCashFlow)}</td></tr>
                  <tr><td>Croissance revenu</td><td>{value(data.fundamental.revenueGrowth != null ? data.fundamental.revenueGrowth * 100 : null, "%")}</td></tr>
                </tbody></table> : <p className="muted">Donnees fondamentales non disponibles chez le fournisseur actuel.</p>}
              </article>
            </div>

            <section className="reasoning">
              <h3>Justification de la decision</h3>
              <ul>{data.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
            </section>
          </>
        )}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
