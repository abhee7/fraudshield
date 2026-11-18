import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangleIcon, Loader2Icon } from 'lucide-react';

export const COLORS = {
    legit: '#60a5fa',
    fraud: '#fb7185',
    accent: '#818cf8',
    good: '#34d399',
    warn: '#fbbf24',
    grid: 'rgba(255,255,255,0.08)',
    axis: '#9ca3af',
};

export const axisTick = { fontSize: 11, fill: COLORS.axis };

export const chartTooltip = {
    contentStyle: {
        background: 'rgba(15,23,42,0.95)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 12,
        fontSize: 13,
        color: '#fff',
    },
    labelStyle: { color: '#9ca3af' },
    itemStyle: { color: '#e5e7eb' },
};

const spring = { type: 'spring', stiffness: 250, damping: 70, mass: 1 } as const;

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
    return (
        <motion.div
            className="mb-8"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={spring}
        >
            <h1 className="text-3xl md:text-4xl font-semibold">{title}</h1>
            <p className="text-gray-400 mt-2 max-w-3xl text-sm md:text-base">{subtitle}</p>
        </motion.div>
    );
}

export function Card({ title, sub, children, className = '', delay = 0 }: {
    title?: string; sub?: string; children: ReactNode; className?: string; delay?: number;
}) {
    return (
        <motion.div
            className={`rounded-2xl p-5 bg-white/3 border border-white/6 min-w-0 ${className}`}
            initial={{ y: 40, opacity: 0 }}
            whileInView={{ y: 0, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ ...spring, delay }}
        >
            {title && <h2 className="font-semibold">{title}</h2>}
            {sub && <p className="text-sm text-gray-400 mt-1">{sub}</p>}
            {children}
        </motion.div>
    );
}

export function Stat({ label, value, hint, delay = 0 }: { label: string; value: string; hint?: string; delay?: number }) {
    return (
        <Card delay={delay}>
            <div className="text-sm text-gray-400">{label}</div>
            <div className="text-3xl font-semibold mt-1">{value}</div>
            {hint && <div className="text-xs text-gray-500 mt-1">{hint}</div>}
        </Card>
    );
}

export function Loading() {
    return (
        <div className="flex items-center gap-2 text-gray-400 py-20 justify-center">
            <Loader2Icon className="size-5 animate-spin" /> Loading…
        </div>
    );
}

export function ApiError({ message }: { message: string }) {
    return (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            <AlertTriangleIcon className="size-5 shrink-0 mt-0.5" />
            <div><strong className="font-semibold">Couldn't load data.</strong> {message}</div>
        </div>
    );
}
