import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import Logo from './Logo';

const columns = [
    {
        title: 'Explore',
        links: [
            { name: 'Overview', to: '/overview' },
            { name: 'Models', to: '/models' },
            { name: 'Cost simulator', to: '/simulator' },
            { name: 'Live predict', to: '/predict' },
            { name: 'Batch scoring', to: '/batch' },
        ],
    },
];

export default function Footer() {
    return (
        <motion.footer className="bg-white/6 border-t border-white/6 pt-10 text-gray-300"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ type: 'spring', duration: 0.5 }}
        >
            <div className="max-w-6xl mx-auto px-6">
                <div className="flex flex-col md:flex-row items-start justify-between gap-10 py-10 border-b border-white/10">
                    <div>
                        <Logo />
                        <p className="max-w-[410px] mt-6 text-sm leading-relaxed">
                            A credit card fraud detection system built for a Data Science course project. It scores
                            transactions, explains each decision, and picks the threshold that loses the least money.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-16">
                        {columns.map((section) => (
                            <div key={section.title}>
                                <h3 className="font-semibold text-base text-white md:mb-5 mb-2">{section.title}</h3>
                                <ul className="text-sm space-y-1">
                                    {section.links.map((link) => (
                                        <li key={link.name}>
                                            <Link to={link.to} className="hover:text-white transition">{link.name}</Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                        <div>
                            <h3 className="font-semibold text-base text-white md:mb-5 mb-2">Stack</h3>
                            <ul className="text-sm space-y-1 text-gray-400">
                                <li>Python, XGBoost, SHAP</li>
                                <li>FastAPI</li>
                                <li>React, Tailwind</li>
                            </ul>
                        </div>
                    </div>
                </div>

                <p className="py-4 text-center text-sm text-gray-400">
                    © {new Date().getFullYear()} FraudShield. Data Science course project.
                </p>
            </div>
        </motion.footer>
    );
}
