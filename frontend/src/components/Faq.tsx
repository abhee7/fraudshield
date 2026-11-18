import { ChevronDownIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import Title from './Title';

const faqs = [
    {
        question: 'Why not just use accuracy?',
        answer: 'Only about 0.17% of transactions are fraud, so a model that never flags anything is 99.8% accurate and catches nothing. FraudShield is judged on precision-recall and on the money lost to missed fraud and false alarms.',
    },
    {
        question: 'Why PR-AUC instead of ROC-AUC?',
        answer: 'With so few frauds, ROC-AUC looks excellent for almost every model because true negatives dominate. PR-AUC only looks at the fraud class, so it separates good models from mediocre ones.',
    },
    {
        question: 'How do you avoid data leakage?',
        answer: 'The data is split into stratified train, validation and test sets. SMOTE runs inside the training pipeline only. The model and threshold are chosen on validation data, and the test set is used once.',
    },
    {
        question: 'Why calibrate the probabilities?',
        answer: 'Class-weighted models like XGBoost give scores that rank well but are not true probabilities. Isotonic calibration makes a score of 0.2 mean about a 20% chance of fraud, so probability times amount becomes a real expected loss that can be compared with the cost of a manual review.',
    },
    {
        question: 'What are V1 to V28?',
        answer: 'They are anonymised PCA components in the public dataset, so explanations name components such as V14 rather than human-readable reasons. This is a known limitation of the data, not of the method.',
    },
];

export default function Faq() {
    return (
        <section id="faq" className="py-20 2xl:py-32">
            <div className="max-w-3xl mx-auto px-4">
                <Title
                    title="FAQ"
                    heading="Questions you might be asked"
                    description="The short answers behind the design decisions."
                />

                <div className="space-y-3">
                    {faqs.map((faq, i) => (
                        <motion.details
                            key={faq.question}
                            initial={{ y: 100, opacity: 0 }}
                            whileInView={{ y: 0, opacity: 1 }}
                            viewport={{ once: true }}
                            transition={{ type: 'spring', stiffness: 250, damping: 70, mass: 1, delay: 0.1 + i * 0.1 }}
                            className="group bg-white/6 rounded-xl select-none"
                        >
                            <summary className="flex items-center justify-between p-4 cursor-pointer">
                                <h4 className="font-medium">{faq.question}</h4>
                                <ChevronDownIcon className="w-5 h-5 text-gray-300 group-open:rotate-180 transition-transform" />
                            </summary>
                            <p className="p-4 pt-0 text-sm text-gray-300 leading-relaxed">{faq.answer}</p>
                        </motion.details>
                    ))}
                </div>
            </div>
        </section>
    );
}
