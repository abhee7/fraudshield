import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Page from '../components/Page';
import { ApiError, Card, COLORS, Loading, PageHeader, Stat, axisTick, chartTooltip } from '../components/ui';
import { money, pct, useFetch } from '../lib/api';
import type { Metrics } from '../lib/types';

export default function Overview() {
    const { data: m, error } = useFetch<Metrics>('/api/metrics');
    if (error) return <Page><ApiError message={error} /></Page>;
    if (!m) return <Page><Loading /></Page>;

    const best = m.models.find((x) => x.name === m.best_model)!;
    const ratio = Math.round(m.eda.class_counts.legit / m.eda.class_counts.fraud);

    return (
        <Page>
            <PageHeader
                title="Overview"
                subtitle={`Explainable, cost-sensitive detection judged on money saved, not accuracy. Test set: ${m.dataset.test_rows.toLocaleString()} transactions, ${m.dataset.test_frauds} frauds.`}
            />

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Transactions" value={m.dataset.rows.toLocaleString()} hint={`${m.dataset.frauds} frauds`} />
                <Stat label="Fraud rate" value={pct(m.dataset.fraud_rate, 3)} hint={`about 1 in ${ratio}`} delay={0.05} />
                <Stat label="Accuracy of 'always legit'" value={pct(m.baseline.always_legit_accuracy, 2)} hint="Catches 0% of fraud: the accuracy trap" delay={0.1} />
                <Stat label="Served model: fraud caught" value={pct(best.recall)} hint={`${m.best_model}. ${money(best.cost)} lost vs ${money(m.baseline.cost)} if nothing is flagged`} delay={0.15} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2 mt-4">
                <Card title="Transaction amount" sub="Share of each class in every amount band (USD)">
                    <div className="h-64 mt-4">
                        <ResponsiveContainer>
                            <BarChart data={m.eda.amount_hist}>
                                <CartesianGrid stroke={COLORS.grid} vertical={false} />
                                <XAxis dataKey="bin" tick={axisTick} />
                                <YAxis unit="%" tick={axisTick} />
                                <Tooltip {...chartTooltip} formatter={(v: number) => `${v}%`} />
                                <Legend />
                                <Bar dataKey="legit" name="Legit" fill={COLORS.legit} radius={[3, 3, 0, 0]} />
                                <Bar dataKey="fraud" name="Fraud" fill={COLORS.fraud} radius={[3, 3, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </Card>

                <Card title="Time of day" sub="Share of each class by hour of day" delay={0.1}>
                    <div className="h-64 mt-4">
                        <ResponsiveContainer>
                            <LineChart data={m.eda.hourly}>
                                <CartesianGrid stroke={COLORS.grid} vertical={false} />
                                <XAxis dataKey="hour" tick={axisTick} />
                                <YAxis unit="%" tick={axisTick} />
                                <Tooltip {...chartTooltip} formatter={(v: number) => `${v}%`} labelFormatter={(h) => `Hour ${h}`} />
                                <Legend />
                                <Line dataKey="legit" name="Legit" stroke={COLORS.legit} dot={false} strokeWidth={2} />
                                <Line dataKey="fraud" name="Fraud" stroke={COLORS.fraud} dot={false} strokeWidth={2} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </Card>
            </div>

            <Card className="mt-4" title="Features that separate fraud from legit" sub="Mean difference between fraud and legit, in standard deviations of legit traffic (top 10 components)">
                <div className="h-80 mt-4">
                    <ResponsiveContainer>
                        <BarChart data={m.eda.feature_shift} layout="vertical" margin={{ left: 10 }}>
                            <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                            <XAxis type="number" tick={axisTick} />
                            <YAxis type="category" dataKey="feature" interval={0} tick={{ ...axisTick, fontSize: 12 }} width={44} />
                            <Tooltip {...chartTooltip} formatter={(v: number) => `${v} σ`} />
                            <Bar dataKey="shift" name="Shift" fill={COLORS.accent} radius={[0, 3, 3, 0]} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </Card>
        </Page>
    );
}
