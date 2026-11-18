import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2Icon, ShieldAlertIcon, ShieldCheckIcon } from 'lucide-react';
import Page from '../components/Page';
import { ApiError, Card, COLORS, Loading, PageHeader, axisTick, chartTooltip } from '../components/ui';
import { PrimaryButton } from '../components/Buttons';
import { money2, pct, post, useFetch } from '../lib/api';
import type { Explanation, Prediction, Sample } from '../lib/types';

export default function Predict() {
    const { data: samples, error } = useFetch<Sample[]>('/api/samples');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [pred, setPred] = useState<Prediction | null>(null);
    const [exp, setExp] = useState<Explanation | null>(null);

    if (error) return <Page><ApiError message={error} /></Page>;
    if (!samples) return <Page><Loading /></Page>;

    const load = (s: Sample) => {
        setText(JSON.stringify(s.transaction, null, 2));
        setPred(null);
        setExp(null);
        setErr(null);
    };

    const analyze = async () => {
        setBusy(true);
        setErr(null);
        try {
            const tx = JSON.parse(text);
            const [p, e] = await Promise.all([
                post<Prediction>('/api/predict', tx),
                post<Explanation>('/api/explain?top=8', tx),
            ]);
            setPred(p);
            setExp(e);
        } catch (ex) {
            setPred(null);
            setExp(null);
            setErr(ex instanceof SyntaxError ? "That isn't valid JSON." : (ex as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Page>
            <PageHeader
                title="Live prediction"
                subtitle="Load an example transaction (taken from the held-out test set) or paste your own with Time, V1 to V28 and Amount. The model service scores it and explains why."
            />

            <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Transaction">
                    <div className="flex flex-wrap gap-2 my-4">
                        {samples.map((s, i) => (
                            <button key={i} onClick={() => load(s)}
                                className="rounded-full px-4 py-1.5 text-sm border border-white/10 bg-white/3 hover:bg-white/8 transition">
                                Example {i + 1}: {s.label}
                            </button>
                        ))}
                    </div>
                    <textarea
                        data-lenis-prevent
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Pick an example above, or paste a transaction as JSON"
                        spellCheck={false}
                        className="w-full h-72 rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-xs text-gray-200 outline-none focus:border-indigo-400/60 resize-y"
                    />
                    <div className="mt-4 flex items-center gap-3">
                        <PrimaryButton onClick={analyze} disabled={busy || !text.trim()} className="disabled:opacity-50">
                            {busy && <Loader2Icon className="size-4 animate-spin" />}
                            {busy ? 'Analyzing…' : 'Analyze transaction'}
                        </PrimaryButton>
                    </div>
                    {err && <p className="text-rose-300 text-sm mt-3">{err}</p>}
                </Card>

                <Card title="Result" sub={pred ? `Model: ${pred.model}` : 'Run an analysis to see the verdict'} delay={0.1}>
                    {pred && exp && (
                        <div className="mt-4">
                            <div className={`flex items-center gap-3 text-2xl font-semibold ${pred.is_fraud ? 'text-rose-300' : pred.review_recommended ? 'text-amber-300' : 'text-emerald-300'}`}>
                                {pred.is_fraud || pred.review_recommended ? <ShieldAlertIcon className="size-7" /> : <ShieldCheckIcon className="size-7" />}
                                {pred.is_fraud ? 'Flagged as fraud' : pred.review_recommended ? 'Send for review' : 'Looks legitimate'}
                                <span className="text-sm font-normal text-gray-400">({pred.risk} risk)</span>
                            </div>
                            <p className="text-sm text-gray-400 mt-2">
                                Fraud probability {pct(pred.probability, 2)}. The decision threshold is {pred.threshold.toFixed(3)}.
                            </p>
                            <div className="relative h-3.5 rounded-full bg-white/8 overflow-hidden mt-4">
                                <div className="h-full transition-all duration-500"
                                    style={{ width: `${Math.min(100, pred.probability * 100)}%`, background: pred.is_fraud ? COLORS.fraud : COLORS.good }} />
                                <div className="absolute top-0 bottom-0 w-0.5 bg-white" style={{ left: `${Math.min(100, pred.threshold * 100)}%` }} title="Threshold" />
                            </div>

                            <div className="mt-5 rounded-xl border border-white/10 bg-white/4 p-4 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-gray-400">Expected loss if approved (probability x amount)</span>
                                    <span className="font-medium">{money2(pred.expected_loss)}</span>
                                </div>
                                <div className="flex justify-between mt-1">
                                    <span className="text-gray-400">Cost of a manual review</span>
                                    <span className="font-medium">{money2(pred.review_cost)}</span>
                                </div>
                                <p className={`mt-3 ${pred.review_recommended ? 'text-amber-200' : 'text-gray-300'}`}>
                                    {pred.review_recommended
                                        ? `A review is worth it: the expected loss is higher than the cost of checking.${pred.is_fraud ? '' : ' It is below the fraud threshold, but still a profitable check.'}`
                                        : 'Not worth a manual review: the expected loss is below the cost of checking.'}
                                </p>
                            </div>

                            <h3 className="font-semibold mt-6">Why: top feature contributions</h3>
                            <p className="text-sm text-gray-400">Pink pushes toward fraud, blue toward legit (SHAP, log-odds)</p>
                            <div className="h-72 mt-3">
                                <ResponsiveContainer>
                                    <BarChart data={exp.contributions} layout="vertical" margin={{ left: 10 }}>
                                        <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                                        <XAxis type="number" tick={axisTick} />
                                        <YAxis type="category" dataKey="feature" interval={0} tick={{ ...axisTick, fontSize: 12 }} width={80} />
                                        <Tooltip {...chartTooltip} formatter={(v: number) => v.toFixed(3)} />
                                        <ReferenceLine x={0} stroke="rgba(255,255,255,0.2)" />
                                        <Bar dataKey="contribution" name="Contribution">
                                            {exp.contributions.map((c, i) => (
                                                <Cell key={i} fill={c.contribution >= 0 ? COLORS.fraud : COLORS.legit} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    )}
                </Card>
            </div>
        </Page>
    );
}
