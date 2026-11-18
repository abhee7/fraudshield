import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Page from '../components/Page';
import { ApiError, Card, COLORS, Loading, PageHeader, axisTick, chartTooltip } from '../components/ui';
import { money, pct, useFetch } from '../lib/api';
import type { Metrics } from '../lib/types';

const LINE_COLORS = ['#818cf8', '#fb7185', '#34d399', '#fbbf24', '#60a5fa', '#f472b6', '#a3e635', '#fb923c'];

export default function Models() {
    const { data: m, error } = useFetch<Metrics>('/api/metrics');
    if (error) return <Page><ApiError message={error} /></Page>;
    if (!m) return <Page><Loading /></Page>;

    const rows = [...m.models].sort((a, b) => b.pr_auc - a.pr_auc);
    const t = m.tuning;
    const gain = t.best_score - t.default_score;
    const cal = m.calibration;
    const reliability = (r: typeof cal.calibrated) => r.points.map((p) => ({ x: p.pred, y: p.observed }));

    return (
        <Page>
            <PageHeader
                title="Model comparison"
                subtitle={`Every model is cross-validated (${t.cv_folds}-fold, SMOTE inside each fold) and then scored once on a held-out test set. With ${pct(m.dataset.fraud_rate, 2)} fraud, PR-AUC is the honest metric; ROC-AUC looks flattering.`}
            />

            <Card title="Results" sub={`Thresholds are chosen on out-of-fold predictions by minimising amount-based cost: a missed fraud costs its transaction amount, a false alarm ${money(m.costs.fp)}. Test set: ${m.dataset.test_frauds} frauds.`}>
                <div className="overflow-x-auto mt-4" data-lenis-prevent>
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-gray-400 text-xs">
                                {['Model', 'CV PR-AUC (mean ± std)', 'Test PR-AUC', 'ROC-AUC', 'Precision', 'Recall', 'Missed', 'False alarms', 'Cost'].map((h, i) => (
                                    <th key={h} className={`py-2 px-3 font-medium whitespace-nowrap ${i === 0 ? 'text-left' : 'text-right'}`}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => {
                                const served = r.name === m.best_model;
                                return (
                                    <tr key={r.name} className={`border-t border-white/6 ${served ? 'bg-indigo-500/10' : ''}`}>
                                        <td className="py-3 px-3">
                                            {r.name}
                                            {served && <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-indigo-600">served</span>}
                                        </td>
                                        <td className="py-3 px-3 text-right whitespace-nowrap">
                                            {r.cv_pr_auc == null ? 'n/a' : `${r.cv_pr_auc.toFixed(3)} ± ${(r.cv_pr_auc_std ?? 0).toFixed(3)}`}
                                        </td>
                                        <td className="py-3 px-3 text-right">{r.pr_auc.toFixed(3)}</td>
                                        <td className="py-3 px-3 text-right">{r.roc_auc.toFixed(3)}</td>
                                        <td className="py-3 px-3 text-right">{pct(r.precision)}</td>
                                        <td className="py-3 px-3 text-right">{pct(r.recall)}</td>
                                        <td className="py-3 px-3 text-right">{r.fn}</td>
                                        <td className="py-3 px-3 text-right">{r.fp}</td>
                                        <td className="py-3 px-3 text-right whitespace-nowrap">{money(r.cost)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <p className="text-xs text-gray-500 mt-3">
                    Models whose cross-validated PR-AUC differ by less than one standard deviation cannot be ranked reliably with this few frauds. The served model is the tuned and calibrated XGBoost because its probabilities are meaningful, not because it wins by a wide margin.
                </p>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2 mt-4">
                <Card title="Hyper-parameter tuning" sub={`Randomized search: ${t.n_iter} candidates x ${t.cv_folds} folds, scored by PR-AUC`}>
                    <div className="grid grid-cols-2 gap-3 mt-4">
                        <div className="rounded-xl bg-white/4 p-3">
                            <div className="text-xs text-gray-400">Default XGBoost (CV)</div>
                            <div className="text-2xl font-semibold">{t.default_score.toFixed(3)}</div>
                        </div>
                        <div className="rounded-xl bg-white/4 p-3">
                            <div className="text-xs text-gray-400">Best tuned (CV)</div>
                            <div className="text-2xl font-semibold">{t.best_score.toFixed(3)}</div>
                        </div>
                    </div>
                    <p className="text-sm text-gray-300 mt-3">
                        {gain > 0.002
                            ? `Tuning improved cross-validated PR-AUC by ${gain.toFixed(3)}.`
                            : 'Tuning did not meaningfully beat the default settings. The default XGBoost was already near the optimum, which is a result worth stating, not hiding.'}
                    </p>
                    <p className="text-xs text-gray-400 mt-4 mb-2">Best parameters</p>
                    <div className="flex flex-wrap gap-2">
                        {Object.entries(t.best_params).map(([k, v]) => (
                            <span key={k} className="text-xs px-2.5 py-1 rounded-md bg-white/6 text-gray-200">{k}: {v}</span>
                        ))}
                    </div>
                </Card>

                <Card title="Probability calibration" sub="Predicted probability against the observed fraud rate (test set). On the diagonal is perfect." delay={0.1}>
                    <div className="h-64 mt-4">
                        <ResponsiveContainer>
                            <LineChart margin={{ left: -10 }}>
                                <CartesianGrid stroke={COLORS.grid} />
                                <XAxis type="number" dataKey="x" domain={[0, 1]} tick={axisTick} name="Predicted" />
                                <YAxis type="number" domain={[0, 1]} tick={axisTick} />
                                <Tooltip {...chartTooltip} formatter={(v: number) => v.toFixed(3)} />
                                <Legend wrapperStyle={{ fontSize: 11 }} />
                                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="rgba(255,255,255,0.3)" strokeDasharray="4 4" />
                                <Line data={reliability(cal.uncalibrated)} dataKey="y" name="Before calibration" stroke={COLORS.warn} strokeWidth={2} />
                                <Line data={reliability(cal.calibrated)} dataKey="y" name="After isotonic calibration" stroke={COLORS.good} strokeWidth={2} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                    <p className="text-sm text-gray-300 mt-2">
                        Brier score {cal.uncalibrated.brier.toFixed(5)} to {cal.calibrated.brier.toFixed(5)} (lower is better). Calibrated scores let us multiply probability by amount to get a real expected loss.
                    </p>
                </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2 mt-4">
                <Card title="Precision-recall curves" sub="Higher and further right is better">
                    <div className="h-96 mt-4">
                        <ResponsiveContainer>
                            <LineChart margin={{ left: -10 }}>
                                <CartesianGrid stroke={COLORS.grid} />
                                <XAxis type="number" dataKey="x" domain={[0, 1]} name="Recall" tick={axisTick} />
                                <YAxis type="number" domain={[0, 1]} tick={axisTick} />
                                <Tooltip {...chartTooltip} />
                                <Legend wrapperStyle={{ fontSize: 11 }} />
                                {rows.map((r, i) => (
                                    <Line key={r.name} data={m.curves.pr[r.name]} dataKey="y" name={r.name} stroke={LINE_COLORS[i % LINE_COLORS.length]} dot={false} strokeWidth={r.name === m.best_model ? 3 : 1.5} />
                                ))}
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </Card>

                <Card title="What drives the served model" sub="Mean absolute SHAP contribution (tuned XGBoost)" delay={0.1}>
                    <div className="h-96 mt-4">
                        <ResponsiveContainer>
                            <BarChart data={m.importance} layout="vertical" margin={{ left: 10 }}>
                                <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                                <XAxis type="number" tick={axisTick} />
                                <YAxis type="category" dataKey="feature" interval={0} tick={{ ...axisTick, fontSize: 12 }} width={80} />
                                <Tooltip {...chartTooltip} />
                                <Bar dataKey="value" name="Mean |SHAP|" fill={COLORS.accent} radius={[0, 3, 3, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </Card>
            </div>
        </Page>
    );
}
