import { BadgeDollarSignIcon, ScaleIcon, SearchCheckIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import Title from './Title';

const features = [
    {
        icon: <ScaleIcon className="w-6 h-6" />,
        title: 'Built for rare events',
        desc: 'Fraud is only about 1 in 580 transactions. We compare class weights, SMOTE and anomaly detection, and judge models on precision-recall, not accuracy.',
    },
    {
        icon: <BadgeDollarSignIcon className="w-6 h-6" />,
        title: 'Priced decisions',
        desc: 'A missed fraud costs the money that was stolen; a false alarm costs a review. Calibrated probabilities and an amount-based cost pick the threshold that loses the least.',
    },
    {
        icon: <SearchCheckIcon className="w-6 h-6" />,
        title: 'Explains every score',
        desc: 'SHAP shows which features pushed a transaction toward fraud, so a reviewer can see why it was flagged instead of trusting a black box.',
    },
];

export default function Features() {
    return (
        <section id="features" className="py-20 2xl:py-32">
            <div className="max-w-6xl mx-auto px-4">
                <Title
                    title="Why FraudShield"
                    heading="Fraud detection that thinks about money"
                    description="Three ideas separate a useful fraud detector from one that only looks accurate."
                />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {features.map((feature, i) => (
                        <motion.div
                            key={feature.title}
                            initial={{ y: 100, opacity: 0 }}
                            whileInView={{ y: 0, opacity: 1 }}
                            viewport={{ once: true }}
                            transition={{ type: 'spring', stiffness: 250, damping: 70, mass: 1, delay: 0.1 + i * 0.1 }}
                            className="rounded-2xl p-6 bg-white/3 border border-white/6 transition duration-300 hover:border-white/15 hover:-translate-y-1"
                        >
                            <div className="w-12 h-12 rounded-lg bg-violet-900/20 flex items-center justify-center mb-4">
                                {feature.icon}
                            </div>
                            <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                            <p className="text-gray-300 text-sm leading-relaxed">{feature.desc}</p>
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    );
}
