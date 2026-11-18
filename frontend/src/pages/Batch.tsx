import { useRef, useState } from 'react';
import { DownloadIcon, FileSpreadsheetIcon, Loader2Icon, UploadIcon } from 'lucide-react';
import Page from '../components/Page';
import { Card, PageHeader, Stat } from '../components/ui';
import { PrimaryButton } from '../components/Buttons';
import { money, money2, pct, postCsv } from '../lib/api';
import type { BatchResult } from '../lib/types';

const MAX_MB = 25;

function downloadFlagged(result: BatchResult) {
    const lines = ['row,time,amount,fraud_probability,expected_loss,top_reasons'];
    result.items.filter((i) => i.flagged).forEach((i) => {
        lines.push([i.row, i.time, i.amount, i.probability.toFixed(5), i.expected_loss.toFixed(2),
            `"${i.reasons.map((r) => r.feature).join(' ')}"`].join(','));
    });
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'flagged_transactions.csv' });
    a.click();
    URL.revokeObjectURL(url);
}

export default function Batch() {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [name, setName] = useState<string | null>(null);
    const [result, setResult] = useState<BatchResult | null>(null);
    const [onlyFlagged, setOnlyFlagged] = useState(false);

    const score = async (csv: string, label: string) => {
        setBusy(true);
        setErr(null);
        setName(label);
        try {
            setResult(await postCsv<BatchResult>('/api/batch?top=100', csv));
        } catch (e) {
            setResult(null);
            setErr(/failed to fetch|Request failed \(50\d\)/i.test((e as Error).message)
                ? 'The model API is not reachable. Start it with: uvicorn api.main:app --port 8000'
                : (e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const onFile = async (file?: File) => {
        if (!file) return;
        if (file.size > MAX_MB * 1_000_000) {
            setErr(`That file is larger than ${MAX_MB} MB.`);
            return;
        }
        await score(await file.text(), file.name);
        if (input.current) input.current.value = '';
    };

    const useSample = async () => {
        setBusy(true);
        setErr(null);
        try {
            const r = await fetch('/api/sample-batch');
            if (!r.ok) throw new Error('Could not load the sample file. Is the model API running?');
            await score(await r.text(), 'sample_batch.csv (2,000 held-out transactions)');
        } catch (e) {
            setBusy(false);
            setErr((e as Error).message);
        }
    };

    const s = result?.summary;
    const ev = result?.evaluation;
    const rows = result ? result.items.filter((i) => !onlyFlagged || i.flagged) : [];

    return (
        <Page>
            <PageHeader
                title="Batch scoring"
                subtitle="Upload a CSV of transactions and get them ranked by fraud risk, with the top reasons for each. Needs the columns Time, V1 to V28 and Amount. Add a Class column (0 or 1) to also check accuracy."
            />

            <Card title="Transactions file">
                <div className="flex flex-wrap items-center gap-3 mt-4">
                    <input ref={input} type="file" accept=".csv,text/csv" className="hidden"
                        onChange={(e) => onFile(e.target.files?.[0])} />
                    <PrimaryButton onClick={() => input.current?.click()} disabled={busy} className="disabled:opacity-50">
                        <UploadIcon className="size-4" /> Choose CSV file
                    </PrimaryButton>
                    <button onClick={useSample} disabled={busy}
                        className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm border border-white/10 bg-white/3 hover:bg-white/8 transition disabled:opacity-50">
                        <FileSpreadsheetIcon className="size-4" /> Use the sample file (2,000 transactions)
                    </button>
                    {busy && <span className="flex items-center gap-2 text-sm text-gray-400"><Loader2Icon className="size-4 animate-spin" /> Scoring…</span>}
                </div>
                {name && !busy && !err && <p className="text-sm text-gray-400 mt-3">Scored: {name}</p>}
                {err && <p className="text-rose-300 text-sm mt-3">{err}</p>}
                <p className="text-xs text-gray-500 mt-3">
                    The sample file is made of held-out transactions the model never trained on, 30 of them real frauds. Up to 50,000 rows and {MAX_MB} MB.
                </p>
            </Card>

            {s && result && (
                <>
                    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mt-4">
                        <Stat label="Transactions scored" value={s.rows.toLocaleString()} />
                        <Stat label="Flagged as fraud" value={s.flagged.toLocaleString()} hint={`${pct(s.flagged_rate, 2)} of the file`} delay={0.05} />
                        <Stat label="Amount flagged" value={money(s.flagged_amount)} hint="Sum of flagged transactions" delay={0.1} />
                        <Stat label="Expected loss avoided" value={money(s.expected_loss_flagged)} hint="Probability x amount, flagged only" delay={0.15} />
                    </div>

                    {ev && (
                        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mt-4">
                            <Stat label="Precision" value={pct(ev.precision)} hint={`${ev.fp} false alarms`} />
                            <Stat label="Fraud caught (recall)" value={pct(ev.recall)} hint={`${ev.tp} of ${ev.tp + ev.fn} frauds`} delay={0.05} />
                            <Stat label="Fraud amount caught" value={money2(ev.fraud_amount_caught)} delay={0.1} />
                            <Stat label="Fraud amount missed" value={money2(ev.fraud_amount_missed)} hint={`${ev.fn} missed`} delay={0.15} />
                        </div>
                    )}

                    <Card className="mt-4" title="Highest-risk transactions" sub={`Top ${s.shown} by fraud probability. Decision threshold ${s.threshold.toFixed(3)}.`}>
                        <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
                            <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                                <input type="checkbox" className="accent-indigo-500" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
                                Show only flagged
                            </label>
                            <button onClick={() => downloadFlagged(result)}
                                className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm border border-white/10 bg-white/3 hover:bg-white/8 transition">
                                <DownloadIcon className="size-4" /> Download flagged (CSV)
                            </button>
                        </div>
                        <div className="overflow-x-auto mt-3" data-lenis-prevent>
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-gray-400 text-xs">
                                        {['Row', 'Amount', 'Fraud probability', 'Expected loss', 'Decision', 'Why (top features)'].map((h, i) => (
                                            <th key={h} className={`py-2 px-3 font-medium whitespace-nowrap ${i === 0 || i === 4 || i === 5 ? 'text-left' : 'text-right'}`}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((i) => (
                                        <tr key={i.row} className="border-t border-white/6">
                                            <td className="py-2.5 px-3">{i.row}</td>
                                            <td className="py-2.5 px-3 text-right">{money2(i.amount)}</td>
                                            <td className="py-2.5 px-3 text-right">{pct(i.probability, 1)}</td>
                                            <td className="py-2.5 px-3 text-right">{money2(i.expected_loss)}</td>
                                            <td className="py-2.5 px-3">
                                                <span className={`text-xs px-2.5 py-1 rounded-full ${i.flagged ? 'bg-rose-500/20 text-rose-200' : 'bg-emerald-500/15 text-emerald-200'}`}>
                                                    {i.flagged ? 'Flagged' : 'Approved'}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                {i.reasons.map((r) => (
                                                    <span key={r.feature} className={`mr-1.5 text-xs px-2 py-0.5 rounded-md ${r.contribution >= 0 ? 'bg-rose-500/15 text-rose-200' : 'bg-sky-500/15 text-sky-200'}`}>
                                                        {r.feature} {r.contribution >= 0 ? '+' : ''}{r.contribution.toFixed(1)}
                                                    </span>
                                                ))}
                                            </td>
                                        </tr>
                                    ))}
                                    {rows.length === 0 && (
                                        <tr><td colSpan={6} className="py-8 text-center text-gray-400">No flagged transactions in the top results.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </>
            )}
        </Page>
    );
}
