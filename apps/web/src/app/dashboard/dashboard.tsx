"use client";
import { useEffect, useState } from "react";
import { Button } from "@test-evals/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@test-evals/ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@test-evals/ui/components/table";

interface Run {
  id: string;
  strategy: string;
  model: string;
  status: string;
  aggregateF1: number;
  totalCost: number;
  totalTokens: number;
  createdAt: string;
}

export default function Dashboard() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRuns = async () => {
    try {
      const res = await fetch("http://localhost:8787/api/v1/runs");
      const data = await res.json();
      setRuns(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRuns();
    const interval = setInterval(fetchRuns, 5000);
    return () => clearInterval(interval);
  }, []);

  const startRun = async (strategy: string) => {
    await fetch("http://localhost:8787/api/v1/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ strategy, model: "claude-3-5-haiku" }),
    });
    fetchRuns();
  };

  return (
    <div className="p-8 space-y-8 bg-slate-950 min-h-screen text-white">
      <div className="flex justify-between items-center">
        <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
          HealosBench Eval Harness
        </h1>
        <div className="space-x-4">
          <Button onClick={() => startRun("zero_shot")} variant="outline">Run Zero-Shot</Button>
          <Button onClick={() => startRun("few_shot")} variant="outline">Run Few-Shot</Button>
          <Button onClick={() => startRun("cot")} variant="outline">Run CoT</Button>
          <Button onClick={() => startRun("mock")} className="bg-gradient-to-r from-blue-600 to-purple-600 border-none">Run Mock Eval</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader><CardTitle className="text-sm font-medium text-slate-400">Total Runs</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{runs.length}</div></CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader><CardTitle className="text-sm font-medium text-slate-400">Avg F1 Score</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {(runs.reduce((acc, r) => acc + r.aggregateF1, 0) / (runs.length || 1)).toFixed(3)}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader><CardTitle className="text-sm font-medium text-slate-400">Total Cost</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">${runs.reduce((acc, r) => acc + r.totalCost, 0).toFixed(4)}</div></CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800 text-white">
          <CardHeader><CardTitle className="text-sm font-medium text-slate-400">Total Tokens</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{runs.reduce((acc, r) => acc + r.totalTokens, 0).toLocaleString()}</div></CardContent>
        </Card>
      </div>

      <Card className="bg-slate-900 border-slate-800">
        <CardHeader><CardTitle className="text-white">Recent Evaluation Runs</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow className="border-slate-800">
                <TableHead className="text-slate-400">Date</TableHead>
                <TableHead className="text-slate-400">Strategy</TableHead>
                <TableHead className="text-slate-400">Status</TableHead>
                <TableHead className="text-slate-400">Avg F1</TableHead>
                <TableHead className="text-slate-400">Cost</TableHead>
                <TableHead className="text-slate-400">Tokens</TableHead>
                <TableHead className="text-slate-400">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((run) => (
                <TableRow key={run.id} className="border-slate-800 hover:bg-slate-800/50">
                  <TableCell className="text-slate-300">{new Date(run.createdAt).toLocaleString()}</TableCell>
                  <TableCell><span className="capitalize px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-xs">{run.strategy}</span></TableCell>
                  <TableCell>
                    <span className={`px-2 py-1 rounded text-xs ${
                      run.status === 'completed' ? 'bg-green-500/20 text-green-400' : 
                      run.status === 'running' ? 'bg-yellow-500/20 text-yellow-400 animate-pulse' : 
                      'bg-red-500/20 text-red-400'
                    }`}>
                      {run.status}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-white">{run.aggregateF1.toFixed(3)}</TableCell>
                  <TableCell className="text-slate-300">${run.totalCost.toFixed(4)}</TableCell>
                  <TableCell className="text-slate-300">{run.totalTokens.toLocaleString()}</TableCell>
                  <TableCell><Button variant="link" className="text-blue-400 p-0">View Details</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
