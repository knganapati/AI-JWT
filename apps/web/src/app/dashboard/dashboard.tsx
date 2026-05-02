"use client";
import { useEffect, useState } from "react";
import { Play, ArrowLeft, RefreshCw, BarChart2, Activity, Database, CheckCircle, AlertTriangle, AlertCircle, Eye } from "lucide-react";

const API = process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:8787";

interface Run {
  id: string;
  strategy: string;
  model: string;
  status: string;
  aggregateF1: number;
  totalCost: number;
  totalTokens: number;
  durationMs: number;
  createdAt: string;
  cases?: CaseResult[];
}

interface CaseResult {
  id: string;
  transcriptId: string;
  prediction: any;
  gold: any;
  scores: Record<string, number>;
  hallucinations: string[];
  schemaErrors: string[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

type View = "list" | "detail" | "case" | "compare";

export default function Dashboard() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [view, setView] = useState<View>("list");
  const [selectedRun, setSelectedRun] = useState<Run | null>(null);
  const [selectedCase, setSelectedCase] = useState<CaseResult | null>(null);
  const [transcript, setTranscript] = useState("");
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [compareData, setCompareData] = useState<{ a: Run; b: Run } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);

  const fetchRuns = async () => {
    try {
      const res = await fetch(`${API}/api/v1/runs`);
      const data = await res.json();
      setRuns(data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchRuns(); const i = setInterval(fetchRuns, 5000); return () => clearInterval(i); }, []);

  const startRun = async (strategy: string) => {
    setIsStarting(true);
    await fetch(`${API}/api/v1/runs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ strategy, model: "gemini-1.5-flash" }),
    });
    fetchRuns();
    setIsStarting(false);
  };

  const viewRunDetail = async (runId: string) => {
    const res = await fetch(`${API}/api/v1/runs/${runId}`);
    const data = await res.json();
    setSelectedRun(data);
    setView("detail");
  };

  const viewCase = async (c: CaseResult) => {
    setSelectedCase(c);
    try {
      const res = await fetch(`${API}/api/v1/transcripts/${c.transcriptId}`);
      const data = await res.json();
      setTranscript(data.content || "");
    } catch { setTranscript("Failed to load transcript"); }
    setView("case");
  };

  const doCompare = async () => {
    if (!compareA || !compareB) return;
    const [a, b] = await Promise.all([
      fetch(`${API}/api/v1/runs/${compareA}`).then(r => r.json()),
      fetch(`${API}/api/v1/runs/${compareB}`).then(r => r.json()),
    ]);
    setCompareData({ a, b });
    setView("compare");
  };

  // ── Styles ──
  const card = "bg-[#0B1120] border border-[#1e293b] rounded-2xl p-6 shadow-xl relative overflow-hidden group hover:border-[#334155] transition-all duration-300";
  const btn = "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
  const btnPrimary = `${btn} bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/20`;
  const btnOutline = `${btn} border border-[#334155] bg-[#0f172a] text-slate-300 hover:bg-[#1e293b] hover:text-white`;

  if (loading) return <div className="flex items-center justify-center min-h-screen bg-[#020617] text-white"><div className="flex flex-col items-center gap-4"><RefreshCw className="animate-spin text-blue-500" size={32} /><p className="text-lg font-medium text-slate-300">Connecting to HealosBench Server...</p></div></div>;

  // ── COMPARE VIEW ──
  if (view === "compare" && compareData) {
    const { a, b } = compareData;
    const fields = ["chief_complaint", "vitals", "medications", "diagnoses", "plan", "follow_up", "aggregate_f1"];
    const aScores: Record<string, number[]> = {};
    const bScores: Record<string, number[]> = {};
    fields.forEach(f => { aScores[f] = []; bScores[f] = []; });
    (a.cases || []).forEach((c: any) => { if (c.scores) fields.forEach(f => { if (c.scores[f] !== undefined) aScores[f].push(c.scores[f]); }); });
    (b.cases || []).forEach((c: any) => { if (c.scores) fields.forEach(f => { if (c.scores[f] !== undefined) bScores[f].push(c.scores[f]); }); });
    const avg = (arr: number[]) => arr.length ? arr.reduce((acc,val) => acc+val, 0) / arr.length : 0;

    return (
      <div className="p-8 bg-[#020617] min-h-screen text-slate-200 font-sans">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="flex items-center gap-4">
            <button onClick={() => setView("list")} className={btnOutline}><ArrowLeft size={16}/> Back</button>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent flex items-center gap-3"><BarChart2 className="text-blue-400"/> Compare Strategy Runs</h1>
          </div>
          
          <div className="grid grid-cols-2 gap-6">
            <div className={card}>
              <div className="absolute top-0 right-0 p-4 opacity-10"><Database size={64}/></div>
              <p className="text-sm text-slate-400 uppercase tracking-wider mb-1">Run A</p>
              <p className="text-2xl font-bold text-blue-400 capitalize">{a.strategy.replace('_', ' ')}</p>
              <p className="text-xs text-slate-500 mt-2 font-mono">{a.id.slice(0,8)}</p>
            </div>
            <div className={card}>
              <div className="absolute top-0 right-0 p-4 opacity-10"><Database size={64}/></div>
              <p className="text-sm text-slate-400 uppercase tracking-wider mb-1">Run B</p>
              <p className="text-2xl font-bold text-indigo-400 capitalize">{b.strategy.replace('_', ' ')}</p>
              <p className="text-xs text-slate-500 mt-2 font-mono">{b.id.slice(0,8)}</p>
            </div>
          </div>
          
          <div className={card}>
            <h2 className="text-xl font-semibold mb-6 flex items-center gap-2"><Activity size={20} className="text-emerald-400"/> Per-Field Score Comparison</h2>
            <div className="overflow-x-auto rounded-lg border border-[#1e293b]">
              <table className="w-full text-sm">
                <thead><tr className="bg-[#0f172a] border-b border-[#1e293b]">
                  <th className="text-left py-4 px-6 text-slate-400 font-medium">Field Evaluated</th>
                  <th className="text-right py-4 px-6 text-blue-400 font-medium">{a.strategy}</th>
                  <th className="text-right py-4 px-6 text-indigo-400 font-medium">{b.strategy}</th>
                  <th className="text-right py-4 px-6 text-slate-400 font-medium">Delta</th>
                  <th className="text-center py-4 px-6 text-slate-400 font-medium">Winner</th>
                </tr></thead>
                <tbody>
                  {fields.map(f => {
                    const aVal = avg(aScores[f]);
                    const bVal = avg(bScores[f]);
                    const delta = aVal - bVal;
                    const winner = Math.abs(delta) < 0.005 ? "Tie" : delta > 0 ? "A" : "B";
                    return (
                      <tr key={f} className="border-b border-[#1e293b]/50 hover:bg-[#0f172a]/80 transition-colors">
                        <td className="py-4 px-6 font-medium text-slate-300 capitalize">{f.replace('_', ' ')}</td>
                        <td className="py-4 px-6 text-right font-mono text-slate-400">{aVal.toFixed(3)}</td>
                        <td className="py-4 px-6 text-right font-mono text-slate-400">{bVal.toFixed(3)}</td>
                        <td className={`py-4 px-6 text-right font-mono font-medium ${delta > 0 ? "text-emerald-400" : delta < 0 ? "text-rose-400" : "text-slate-500"}`}>{delta > 0 ? "+" : ""}{delta.toFixed(3)}</td>
                        <td className="py-4 px-6 text-center">
                          {winner === "A" ? <span className="inline-flex items-center gap-1 text-blue-400 font-bold bg-blue-400/10 px-2 py-1 rounded"><CheckCircle size={14}/> A</span> : 
                           winner === "B" ? <span className="inline-flex items-center gap-1 text-indigo-400 font-bold bg-indigo-400/10 px-2 py-1 rounded"><CheckCircle size={14}/> B</span> : 
                           <span className="text-slate-500">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── CASE DETAIL VIEW ──
  if (view === "case" && selectedCase) {
    const c = selectedCase;
    return (
      <div className="p-8 bg-[#020617] min-h-screen text-slate-200">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex items-center gap-4 mb-8">
            <button onClick={() => setView("detail")} className={btnOutline}><ArrowLeft size={16}/> Back to Run</button>
            <h1 className="text-3xl font-bold flex items-center gap-3">Transcript ID: <span className="text-blue-400 font-mono">{c.transcriptId}</span></h1>
          </div>
          
          <div className={card}>
            <h2 className="text-lg font-semibold mb-4 text-slate-300">Source Transcript</h2>
            <div className="bg-[#0f172a] p-4 rounded-xl border border-[#1e293b]">
              <pre className="whitespace-pre-wrap text-sm text-slate-400 font-sans leading-relaxed max-h-64 overflow-y-auto">{transcript}</pre>
            </div>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={card}>
              <h2 className="text-lg font-semibold text-emerald-400 mb-4 flex items-center gap-2"><CheckCircle size={18}/> Gold (Ground Truth)</h2>
              <div className="bg-[#0f172a] p-4 rounded-xl border border-emerald-900/30">
                <pre className="whitespace-pre-wrap text-xs text-slate-400 font-mono max-h-96 overflow-y-auto">{JSON.stringify(c.gold, null, 2)}</pre>
              </div>
            </div>
            <div className={card}>
              <h2 className="text-lg font-semibold text-blue-400 mb-4 flex items-center gap-2"><Activity size={18}/> LLM Prediction</h2>
              <div className="bg-[#0f172a] p-4 rounded-xl border border-blue-900/30">
                <pre className="whitespace-pre-wrap text-xs text-slate-400 font-mono max-h-96 overflow-y-auto">{JSON.stringify(c.prediction, null, 2)}</pre>
              </div>
            </div>
          </div>
          
          <div className={card}>
            <h2 className="text-lg font-semibold mb-4">Per-Field Evaluation Scores</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {Object.entries(c.scores || {}).map(([k, v]) => (
                <div key={k} className="bg-[#0f172a] rounded-xl p-4 border border-[#1e293b] flex flex-col items-center justify-center text-center">
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-2">{k.replace('_', ' ')}</p>
                  <p className={`text-2xl font-mono font-bold ${(v as number) >= 0.8 ? "text-emerald-400" : (v as number) >= 0.5 ? "text-amber-400" : "text-rose-400"}`}>{(v as number).toFixed(3)}</p>
                </div>
              ))}
            </div>
          </div>
          
          {c.hallucinations?.length > 0 && (
            <div className={`${card} border-rose-500/30 bg-rose-500/5`}>
              <h2 className="text-lg font-semibold text-rose-400 mb-4 flex items-center gap-2"><AlertTriangle size={18}/> Hallucinations Detected ({c.hallucinations.length})</h2>
              <ul className="text-sm text-rose-300/80 space-y-2 bg-[#0f172a] p-4 rounded-xl border border-rose-900/30">
                {c.hallucinations.map((h, i) => <li key={i} className="flex gap-2"><span className="text-rose-500 mt-0.5">•</span> {h}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── RUN DETAIL VIEW ──
  if (view === "detail" && selectedRun) {
    const r = selectedRun;
    const cases = r.cases || [];
    const schemaFailures = cases.filter(c => c.schemaErrors?.length > 0).length;
    const totalHallucinations = cases.reduce((acc, c) => acc + (c.hallucinations?.length || 0), 0);
    
    return (
      <div className="p-8 bg-[#020617] min-h-screen text-slate-200">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex justify-between items-center flex-wrap gap-4 mb-8">
            <div className="flex items-center gap-4">
              <button onClick={() => setView("list")} className={btnOutline}><ArrowLeft size={16}/> Back</button>
              <h1 className="text-3xl font-bold flex items-center gap-3">
                Run Detail: <span className="text-blue-400 capitalize">{r.strategy.replace('_', ' ')}</span>
              </h1>
            </div>
            <span className={`px-4 py-1.5 rounded-full text-sm font-medium border flex items-center gap-2 ${r.status === "completed" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : r.status === "running" ? "bg-amber-500/10 text-amber-400 border-amber-500/20 animate-pulse" : "bg-rose-500/10 text-rose-400 border-rose-500/20"}`}>
              {r.status === "running" && <RefreshCw size={14} className="animate-spin"/>}
              {r.status === "completed" && <CheckCircle size={14} />}
              {r.status.toUpperCase()}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              ["Avg F1 Score", r.aggregateF1?.toFixed(3), "text-blue-400"],
              ["Total Cases", `${cases.length}`, "text-slate-200"],
              ["Est. Cost", `$${r.totalCost?.toFixed(4)}`, "text-emerald-400"],
              ["Total Tokens", r.totalTokens?.toLocaleString(), "text-slate-300"],
              ["Duration", `${((r.durationMs || 0)/1000).toFixed(1)}s`, "text-slate-400"],
            ].map(([label, val, colorClass]) => (
              <div key={label as string} className={`${card} text-center`}>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-2">{label}</p>
                <p className={`text-2xl font-mono font-bold ${colorClass}`}>{val}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`${card} flex items-center justify-between`}>
              <div>
                <p className="text-sm text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-2"><AlertCircle size={14}/> Schema Failures</p>
                <p className="text-sm text-slate-500">Outputs that failed Zod validation</p>
              </div>
              <p className={`text-3xl font-bold ${schemaFailures > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>{schemaFailures}</p>
            </div>
            <div className={`${card} flex items-center justify-between`}>
              <div>
                <p className="text-sm text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-2"><AlertTriangle size={14}/> Hallucinations</p>
                <p className="text-sm text-slate-500">Entities not grounded in transcript</p>
              </div>
              <p className={`text-3xl font-bold ${totalHallucinations > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>{totalHallucinations}</p>
            </div>
          </div>

          <div className={card}>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-semibold">Processed Transcripts</h2>
              <span className="text-sm text-slate-400 bg-[#0f172a] px-3 py-1 rounded-full border border-[#1e293b]">{cases.length} / 50</span>
            </div>
            
            <div className="overflow-x-auto rounded-lg border border-[#1e293b]">
              <table className="w-full text-sm">
                <thead><tr className="bg-[#0f172a] border-b border-[#1e293b]">
                  <th className="text-left py-4 px-6 text-slate-400 font-medium">Transcript ID</th>
                  <th className="text-right py-4 px-6 text-slate-400 font-medium">F1 Score</th>
                  <th className="text-right py-4 px-6 text-slate-400 font-medium">Hallucinations</th>
                  <th className="text-right py-4 px-6 text-slate-400 font-medium">Tokens</th>
                  <th className="text-right py-4 px-6 text-slate-400 font-medium">Time</th>
                  <th className="text-center py-4 px-6 text-slate-400 font-medium">Action</th>
                </tr></thead>
                <tbody>
                  {cases.sort((a,b) => a.transcriptId.localeCompare(b.transcriptId)).map(c => (
                    <tr key={c.id} className="border-b border-[#1e293b]/50 hover:bg-[#0f172a]/80 transition-colors">
                      <td className="py-3 px-6 font-mono text-slate-300">{c.transcriptId}</td>
                      <td className="py-3 px-6 text-right">
                        <span className={`px-2 py-1 rounded-md font-mono text-xs font-bold bg-[#020617] border ${(c.scores as any)?.aggregate_f1 >= 0.8 ? "text-emerald-400 border-emerald-900/50" : (c.scores as any)?.aggregate_f1 >= 0.5 ? "text-amber-400 border-amber-900/50" : "text-rose-400 border-rose-900/50"}`}>
                          {((c.scores as any)?.aggregate_f1 || 0).toFixed(3)}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right">
                        <span className={`${(c.hallucinations?.length || 0) > 0 ? "text-rose-400 font-bold" : "text-slate-500"}`}>{c.hallucinations?.length || 0}</span>
                      </td>
                      <td className="py-3 px-6 text-right text-slate-400 font-mono">{c.inputTokens + c.outputTokens}</td>
                      <td className="py-3 px-6 text-right text-slate-400 font-mono">{(c.durationMs/1000).toFixed(1)}s</td>
                      <td className="py-3 px-6 text-center">
                        <button onClick={() => viewCase(c)} className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 hover:underline text-xs font-medium bg-blue-500/10 px-3 py-1.5 rounded-lg transition-colors"><Eye size={14}/> View</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── RUNS LIST VIEW ──
  return (
    <div className="p-8 bg-[#020617] min-h-screen text-slate-200 font-sans">
      <div className="max-w-7xl mx-auto space-y-10">
        
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pb-6 border-b border-[#1e293b]">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent mb-2">
              HealosBench
            </h1>
            <p className="text-slate-400 text-sm">Clinical Structured Data Extraction Eval Harness</p>
          </div>
          <div className="flex gap-3 flex-wrap bg-[#0f172a] p-2 rounded-2xl border border-[#1e293b]">
            <button disabled={isStarting} onClick={() => startRun("zero_shot")} className={btnOutline}><Play size={14}/> Zero-Shot</button>
            <button disabled={isStarting} onClick={() => startRun("few_shot")} className={btnOutline}><Play size={14}/> Few-Shot</button>
            <button disabled={isStarting} onClick={() => startRun("cot")} className={btnPrimary}><Play size={14}/> CoT Eval</button>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {[
            ["Total Evaluation Runs", runs.length, <Database size={24} className="text-blue-500 opacity-50"/>],
            ["Average Global F1", (runs.reduce((a, r) => a + (r.aggregateF1||0), 0) / (runs.length || 1)).toFixed(3), <Activity size={24} className="text-emerald-500 opacity-50"/>],
            ["Total API Cost", `$${runs.reduce((a, r) => a + (r.totalCost||0), 0).toFixed(4)}`, <BarChart2 size={24} className="text-purple-500 opacity-50"/>],
            ["Total Tokens Used", runs.reduce((a, r) => a + (r.totalTokens||0), 0).toLocaleString(), <RefreshCw size={24} className="text-amber-500 opacity-50"/>],
          ].map(([label, val, icon], i) => (
            <div key={i} className={card}>
              <div className="flex justify-between items-start mb-4">
                <p className="text-xs text-slate-400 uppercase tracking-wider font-medium w-3/4">{label}</p>
                {icon}
              </div>
              <p className="text-3xl font-bold font-mono tracking-tight">{val}</p>
            </div>
          ))}
        </div>

        {runs.length >= 2 && (
          <div className={`${card} bg-gradient-to-br from-[#0B1120] to-[#0f172a]`}>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-xl font-semibold mb-1 text-slate-200">Compare Strategies</h2>
                <p className="text-sm text-slate-400">Select two completed runs to view per-field performance deltas.</p>
              </div>
              <div className="flex gap-4 items-end flex-wrap w-full md:w-auto">
                <div className="flex-1 md:w-48">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider mb-1.5 block">Run A</label>
                  <select value={compareA} onChange={e => setCompareA(e.target.value)} className="w-full bg-[#020617] border border-[#334155] rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-blue-500 transition-colors">
                    <option value="">Select run...</option>
                    {runs.filter(r => r.status === "completed").map(r => <option key={r.id} value={r.id}>{r.strategy.replace('_',' ')} — F1: {(r.aggregateF1||0).toFixed(3)}</option>)}
                  </select>
                </div>
                <div className="flex-1 md:w-48">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wider mb-1.5 block">Run B</label>
                  <select value={compareB} onChange={e => setCompareB(e.target.value)} className="w-full bg-[#020617] border border-[#334155] rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors">
                    <option value="">Select run...</option>
                    {runs.filter(r => r.status === "completed").map(r => <option key={r.id} value={r.id}>{r.strategy.replace('_',' ')} — F1: {(r.aggregateF1||0).toFixed(3)}</option>)}
                  </select>
                </div>
                <button onClick={doCompare} disabled={!compareA || !compareB || compareA === compareB} className={`${btnPrimary} py-2.5 w-full md:w-auto justify-center`}><BarChart2 size={16}/> Compare</button>
              </div>
            </div>
          </div>
        )}

        <div className={card}>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-semibold text-slate-200">Recent Evaluations</h2>
            <button onClick={fetchRuns} className="text-slate-400 hover:text-white transition-colors"><RefreshCw size={18}/></button>
          </div>
          
          <div className="overflow-x-auto rounded-xl border border-[#1e293b]">
            <table className="w-full text-sm">
              <thead><tr className="bg-[#0f172a] border-b border-[#1e293b]">
                <th className="text-left py-4 px-6 text-slate-400 font-medium whitespace-nowrap">Timestamp</th>
                <th className="text-left py-4 px-6 text-slate-400 font-medium">Prompt Strategy</th>
                <th className="text-left py-4 px-6 text-slate-400 font-medium">Status</th>
                <th className="text-right py-4 px-6 text-slate-400 font-medium">Avg F1</th>
                <th className="text-right py-4 px-6 text-slate-400 font-medium">Cost</th>
                <th className="text-right py-4 px-6 text-slate-400 font-medium">Tokens</th>
                <th className="text-center py-4 px-6 text-slate-400 font-medium">Actions</th>
              </tr></thead>
              <tbody>
                {runs.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-500">No runs found. Start an evaluation above.</td></tr>
                ) : runs.map(run => (
                  <tr key={run.id} className="border-b border-[#1e293b]/50 hover:bg-[#0f172a] transition-colors cursor-pointer group" onClick={() => viewRunDetail(run.id)}>
                    <td className="py-4 px-6 text-slate-400 font-mono text-xs">{new Date(run.createdAt).toLocaleString()}</td>
                    <td className="py-4 px-6">
                      <span className="capitalize px-3 py-1.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-lg text-xs font-semibold tracking-wide">
                        {run.strategy.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${run.status === "completed" ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : run.status === "running" ? "bg-amber-500 animate-pulse" : "bg-rose-500"}`}></div>
                        <span className={`text-xs font-medium ${run.status === "completed" ? "text-emerald-400" : run.status === "running" ? "text-amber-400" : "text-rose-400"}`}>{run.status.toUpperCase()}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-right font-mono font-medium text-slate-200">{(run.aggregateF1||0).toFixed(3)}</td>
                    <td className="py-4 px-6 text-right text-slate-400 font-mono">${(run.totalCost||0).toFixed(4)}</td>
                    <td className="py-4 px-6 text-right text-slate-400 font-mono">{(run.totalTokens||0).toLocaleString()}</td>
                    <td className="py-4 px-6 text-center">
                      <button className="text-slate-400 group-hover:text-blue-400 transition-colors inline-flex items-center gap-1 text-xs font-medium"><Eye size={16}/></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

