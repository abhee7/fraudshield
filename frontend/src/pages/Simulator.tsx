import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Page from '../components/Page';
import { ApiError, Card, COLORS, Loading, PageHeader, Stat, axisTick, chartTooltip } from '../components/ui';
import { money, pct, useFetch } from '../lib/api';
import type { Metrics } from '../lib/types';

type Mode = 'amount' | 'fixed';

export default function Simulator() {
    const { data: m, error } = useFetch<Metrics>('/api/metrics');
    if (error) return <Page><ApiError message={error} /></Page>;
    if (!m) return <Page><Loading /></Page>;
    return <Sim m={m} />;
}

function Slider({ label, value, min, max, step, onChange, display }: {
    label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display: string;
}) {
    return (
        <div className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <label className="w-full sm:w-52 text-gray-300">{label}</label>
            <input type="range" className="flex-1 accent-indigo-500" min={min} max={max} step={step} value={value}
                onChange={(e) => onChange(+e.target.value)} />
            <output className="w-20 text-right font-medium">{display}</output>
        </div>
    );
}

function Sim({ m }: { m: Metrics }) {
    const sweep = m.threshold_sweep;
    const [mode, setMode] = useState<Mode>('amount');
    const [idx, setIdx] = useState(() => {
        let best = 0;
        sweep.forEach((s, i) => { if (Math.abs(s.t - m.threshold) < Math.abs(sweep[best].t - m.threshold)) best = i; });
        return best;
    });
    const [cfn, setCfn] = useState(m.costs.fn);
    const [cfp, setCfp] = useState(m.costs.fp);

    const curve = useMemo(
        () => sweep.map((s) => ({ ...s, cost: (mode === 'amount' ? s.fn_amount : s.fn * cfn) + s.fp * cfp })),
        [sweep, cfn, cfp, mode],
    );
    const cheapest = curve.reduce((a, b) => (b.cost < a.cost ? b : a));
    const cur = curve[idx];
    const total = cur.tp + cur.fn;
    const precision = cur.tp + cur.fp ? cur.tp / (cur.tp + cur.fp) : 1;
    const accuracy = (cur.tp + cur.tn) / (cur.tp + cur.tn + cur.fp + cur.fn);
    const saving = ((cur.cost - cheapest.cost) / Math.max(cur.cost, 1)) * 100;
    const neverFlag = mode === 'amount' ? m.baseline.cost : total * cfn;

    return (
        <Page>
            <PageHeader
                title="Cost simulator"
                subtitle={`The best threshold is the one that loses the least money, not the one with the highest accuracy. Move the threshold, and compare two ways of pricing a missed fraud. Model: ${m.best_model}.`}
            />

            <Card title="Decision settings">
                <div className="flex flex-wrap items-center gap-3 mt-3 text-sm">
                    <span className="text-gray-300">Cost of a missed fraud:</span>
                    <div className="inline-flex rounded-full border border-white/10 bg-white/3 p-1">
                        {([['amount', 'Its transaction amount'], ['fixed', 'A flat amount']] as [Mode, string][]).map(([k, label]) => (
                            <button key={k} onClick={() => setMode(k)}
                                className={`rounded-full px-4 py-1.5 transition ${mode === k ? 'bg-indigo-600 text-white' : 'text-gray-300 hover:text-white'}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="mt-2">
                    <Slider label="Threshold" value={idx} min={0} max={sweep.length - 1} step={1} onChange={setIdx} display={cur.t.toFixed(3)} />
                    {mode === 'fixed' && (
                        <Slider label="Flat cost of a missed fraud" value={cfn} min={50} max={2000} step={50} onChange={setCfn} display={money(cfn)} />
                    )}
                    <Slider label="Cost of a false alarm" value={cfp} min={1} max={100} step={1} onChange={setCfp} display={money(cfp)} />
                </div>
                <p className="text-xs text-gray-500 mt-1">
                    {mode === 'amount'
                        ? 'Amount-based: a missed fraud costs the money that was actually stolen, so small frauds matter less than large ones.'
                        : 'Flat: every missed fraud costs the same, whatever its size. Simpler, but less realistic.'}
                </p>
            </Card>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mt-4">
                <Stat label="Accuracy" value={pct(accuracy, 2)} hint="Looks great at almost any threshold" />
                <Stat label="Fraud caught (recall)" value={pct(cur.tp / total)} hint={`${cur.tp} of ${total}`} delay={0.05} />
                <Stat label="Precision" value={pct(precision)} hint={`${cur.fp} false alarms`} delay={0.1} />
                <Stat
                    label="Total cost"
                    value={money(cur.cost)}
                    hint={`Never flagging costs ${money(neverFlag)}. ${cur.t === cheapest.t ? 'This is the cheapest threshold.' : `Cheapest: ${money(cheapest.cost)} at ${cheapest.t.toFixed(3)}${saving > 0.5 ? ` (${saving.toFixed(0)}% saving)` : ''}.`}`}
                    delay={0.15}
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-2 mt-4">
                <Card title="Total cost by threshold" sub="Pink: your threshold. Green dashed: cheapest.">
                    <div className="h-72 mt-4">
                        <ResponsiveContainer>
                            <LineChart data={curve} margin={{ left: 10 }}>
                                <CartesianGrid stroke={COLORS.grid} />
                                <XAxis type="number" dataKey="t" domain={[0, 1]} tick={axisTick} />
                                <YAxis tickFormatter={(v) => (v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${Math.round(v)}`)} tick={axisTick} />
                                <Tooltip {...chartTooltip} formatter={(v: number) => money(v)} labelFormatter={(t) => `Threshold ${t}`} />
                                <Line dataKey="cost" name="Total cost" stroke={COLORS.accent} dot={false} strokeWidth={2} />
                                <ReferenceLine x={cur.t} stroke={COLORS.fraud} strokeWidth={2} />
                                <ReferenceLine x={cheapest.t} stroke={COLORS.good} strokeDasharray="4 4" strokeWidth={2} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </Card>

                <Card title="Confusion matrix" sub={`${m.dataset.test_rows.toLocaleString()} test transactions at threshold ${cur.t.toFixed(3)}`} delay={0.1}>
                    <div className="grid grid-cols-[auto_1fr_1fr] gap-2 mt-5 text-sm max-w-md">
                        <div />
                        <div className="text-xs text-gray-400 text-center">Predicted legit</div>
                        <div className="text-xs text-gray-400 text-center">Predicted fraud</div>
                        <div className="text-xs text-gray-400 self-center">Actually legit</div>
                        <div className="rounded-lg bg-emerald-500/15 p-3 text-center">{cur.tn.toLocaleString()}<div className="text-xs text-gray-400">true negative</div></div>
                        <div className="rounded-lg bg-amber-500/15 p-3 text-center">{cur.fp.toLocaleString()}<div className="text-xs text-gray-400">false alarm</div></div>
                        <div className="text-xs text-gray-400 self-center">Actually fraud</div>
                        <div className="rounded-lg bg-rose-500/15 p-3 text-center">{cur.fn.toLocaleString()}<div className="text-xs text-gray-400">missed fraud</div></div>
                        <div className="rounded-lg bg-emerald-500/15 p-3 text-center">{cur.tp.toLocaleString()}<div className="text-xs text-gray-400">caught fraud</div></div>
                    </div>
                </Card>
            </div>
        </Page>
    );
}
