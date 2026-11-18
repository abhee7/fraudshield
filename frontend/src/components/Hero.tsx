import { ArrowRightIcon, ShieldCheckIcon, ScaleIcon, SearchCheckIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { PrimaryLink, GhostLink } from './LinkButtons';
import { useFetch, money, pct } from '../lib/api';
import type { Metrics } from '../lib/types';

const spring = { type: 'spring', stiffness: 250, damping: 70, mass: 1 } as const;
const techStack = ['XGBoost', 'SHAP', 'scikit-learn', 'imbalanced-learn', 'FastAPI', 'React', 'Tailwind', 'Recharts'];

function Meter({ label, value, display, color }: { label: string; value: number; display: string; color: string }) {
    return (
        <div>
            <div className="flex justify-between text-sm mb-1.5">
                <span className="text-gray-300">{label}</span>
                <span className="font-medium">{display}</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/8 overflow-hidden">
                <motion.div
                    className="h-full rounded-full"
                    style={{ background: color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }}
                    transition={{ duration: 0.9, delay: 0.6 }}
                />
            </div>
        </div>
    );
}

function TrapCard() {
    const { data: m } = useFetch<Metrics>('/api/metrics');
    const best = m?.models.find((x) => x.name === m.best_model);
    const neverFlagCost = m ? m.baseline.cost : 0;

    return (
        <div className="rounded-3xl border border-white/6 shadow-2xl bg-linear-to-b from-black/50 to-transparent p-6">
            <div className="flex items-center justify-between mb-5">
                <p className="font-semibold">The accuracy trap</p>
                <span className="text-xs px-3 py-1 rounded-full bg-white/8 text-gray-300">
                    {m ? 'Kaggle data' : 'Live results'}
                </span>
            </div>

            {!m || !best ? (
                <p className="text-sm text-gray-400 py-10 text-center">
                    Start the model API to see live results here.
                </p>
            ) : (
                <div className="space-y-6">
                    <div>
                        <p className="text-xs uppercase tracking-wide text-gray-400 mb-3">
                            Model that never flags fraud
                        </p>
                        <div className="space-y-3">
                            <Meter label="Accuracy" value={m.baseline.always_legit_accuracy} display={pct(m.baseline.always_legit_accuracy, 2)} color="#fb7185" />
                            <Meter label="Fraud caught" value={0} display="0%" color="#fb7185" />
                        </div>
                        <p className="text-sm text-rose-300 mt-3">Money lost: {money(neverFlagCost)}</p>
                    </div>

                    <div className="h-px bg-white/8" />

                    <div>
                        <p className="text-xs uppercase tracking-wide text-gray-400 mb-3">
                            FraudShield: {m.best_model}
                        </p>
                        <div className="space-y-3">
                            <Meter label="Accuracy" value={(best.tp + best.tn) / (best.tp + best.tn + best.fp + best.fn)} display={pct((best.tp + best.tn) / (best.tp + best.tn + best.fp + best.fn), 2)} color="#34d399" />
                            <Meter label="Fraud caught" value={best.recall} display={pct(best.recall)} color="#34d399" />
                        </div>
                        <p className="text-sm text-emerald-300 mt-3">Money lost: {money(best.cost)}</p>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function Hero() {
    return (
        <>
            <section id="home" className="relative z-10">
                <div className="max-w-6xl mx-auto px-4 min-h-screen max-md:w-screen max-md:overflow-hidden pt-32 md:pt-26 flex items-center justify-center">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center w-full">
                        <div className="text-left">
                            <motion.div className="inline-flex items-center gap-3 pl-3 pr-4 py-1.5 rounded-full bg-white/10 mb-6"
                                initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring}>
                                <ShieldCheckIcon className="size-4 text-indigo-300" />
                                <span className="text-xs text-gray-200/90">Credit card fraud detection system</span>
                            </motion.div>

                            <motion.h1 className="text-4xl md:text-5xl font-bold leading-tight mb-6 max-w-xl"
                                initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.1 }}>
                                Catch fraud. <br />
                                <span className="bg-clip-text text-transparent bg-linear-to-r from-indigo-300 to-indigo-400">
                                    Lose less money.
                                </span>
                            </motion.h1>

                            <motion.p className="text-gray-300 max-w-lg mb-8"
                                initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.2 }}>
                                FraudShield scores every transaction, explains why it was flagged, and picks the
                                decision threshold that costs the least, not the one with the prettiest accuracy.
                            </motion.p>

                            <motion.div className="flex flex-col sm:flex-row items-center gap-4 mb-8"
                                initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.3 }}>
                                <PrimaryLink to="/predict" className="max-sm:w-full py-3 px-7">
                                    Try live prediction <ArrowRightIcon className="size-4" />
                                </PrimaryLink>
                                <GhostLink to="/overview" className="max-sm:w-full py-3 px-5">
                                    Explore the results
                                </GhostLink>
                            </motion.div>

                            <motion.div className="flex sm:inline-flex overflow-hidden items-center max-sm:justify-center text-sm text-gray-200 bg-white/10 rounded"
                                initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.4 }}>
                                <div className="flex items-center gap-2 p-2 px-3 sm:px-6.5">
                                    <ScaleIcon className="size-4 text-sky-500" />
                                    <div>
                                        <div>Cost-based threshold</div>
                                        <div className="text-xs text-gray-400">Judged on money lost</div>
                                    </div>
                                </div>
                                <div className="hidden sm:block h-6 w-px bg-white/6" />
                                <div className="flex items-center gap-2 p-2 px-3 sm:px-6.5">
                                    <SearchCheckIcon className="size-4 text-cyan-500" />
                                    <div>
                                        <div>Explainable with SHAP</div>
                                        <div className="text-xs text-gray-400">Every score has a reason</div>
                                    </div>
                                </div>
                            </motion.div>
                        </div>

                        <motion.div className="mx-auto w-full max-w-lg"
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...spring, delay: 0.5 }}>
                            <TrapCard />
                        </motion.div>
                    </div>
                </div>
            </section>

            <motion.section className="border-y border-white/6 bg-white/1 max-md:mt-10"
                initial={{ y: 60, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true }} transition={spring}>
                <div className="max-w-6xl mx-auto px-6">
                    <div className="w-full overflow-hidden py-6">
                        <div className="flex gap-14 items-center justify-center animate-marquee whitespace-nowrap">
                            {techStack.concat(techStack).map((name, i) => (
                                <span key={i} className="mx-6 text-sm md:text-base font-semibold text-gray-400 hover:text-gray-300 tracking-wide transition-colors">
                                    {name}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            </motion.section>
        </>
    );
}
