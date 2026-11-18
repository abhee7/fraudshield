import { Check } from 'lucide-react';
import { motion } from 'framer-motion';
import Title from './Title';
import { PrimaryLink, GhostLink } from './LinkButtons';
import { useFetch, money, pct } from '../lib/api';
import type { Metrics } from '../lib/types';

export default function ModelCards() {
    const { data: m } = useFetch<Metrics>('/api/metrics');
    if (!m) return null;

    // Show the served model in the middle (highlighted), flanked by the two best other supervised models
    const served = m.models.find((r) => r.name === m.best_model)!;
    const others = [...m.models]
        .filter((r) => r.name !== m.best_model && r.family !== 'unsupervised')
        .sort((a, b) => b.pr_auc - a.pr_auc)
        .slice(0, 2);
    const top = [others[0], served, others[1]];

    return (
        <section id="models" className="py-20 bg-white/3 border-t border-white/6">
            <div className="max-w-6xl mx-auto px-4">
                <Title
                    title="Scoreboard"
                    heading={`${m.models.length} models, one honest comparison`}
                    description="Cross-validated, then scored once on a held-out test set. Thresholds come from out-of-fold predictions, never from the test set."
                />

                <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
                    {top.map((r, i) => {
                        const served = r.name === m.best_model;
                        return (
                            <motion.div
                                key={r.name}
                                initial={{ y: 150, opacity: 0 }}
                                whileInView={{ y: 0, opacity: 1 }}
                                viewport={{ once: true }}
                                transition={{ type: 'spring', stiffness: 250, damping: 70, mass: 1, delay: 0.1 + i * 0.1 }}
                                className={`relative p-6 rounded-xl border backdrop-blur transition duration-500 hover:scale-102 ${served ? 'border-indigo-500/50 bg-indigo-900/30' : 'border-white/8 bg-indigo-950/30'}`}
                            >
                                {served && (
                                    <p className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-indigo-600 rounded-md text-xs">
                                        Serving live predictions
                                    </p>
                                )}
                                <div className="mb-6">
                                    <p>{r.name}</p>
                                    <div className="flex items-end gap-3">
                                        <span className="text-3xl font-extrabold">{r.pr_auc.toFixed(3)}</span>
                                        <span className="text-sm text-gray-400">/ PR-AUC</span>
                                    </div>
                                    <p className="text-sm text-gray-300 mt-2">ROC-AUC {r.roc_auc.toFixed(3)}</p>
                                </div>
                                <ul className="space-y-3 mb-6">
                                    {[
                                        `Fraud caught: ${pct(r.recall)}`,
                                        `Precision: ${pct(r.precision)}`,
                                        `${r.fp.toLocaleString()} false alarms`,
                                        `Money lost: ${money(r.cost)}`,
                                    ].map((feat) => (
                                        <li key={feat} className="flex items-center gap-3 text-sm text-gray-300">
                                            <Check className="w-4 h-4 text-indigo-400" /> {feat}
                                        </li>
                                    ))}
                                </ul>
                                {served
                                    ? <PrimaryLink to="/predict" className="w-full">Try it live</PrimaryLink>
                                    : <GhostLink to="/models" className="w-full">Compare models</GhostLink>}
                            </motion.div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
