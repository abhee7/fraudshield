import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Props = { to: string; children: ReactNode; className?: string; onClick?: () => void };

export const PrimaryLink = ({ to, children, className = '', onClick }: Props) => (
    <Link
        to={to}
        onClick={onClick}
        className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-medium bg-linear-to-br from-indigo-500 to-indigo-600 hover:opacity-90 active:scale-95 transition-all ${className}`}
    >
        {children}
    </Link>
);

export const GhostLink = ({ to, children, className = '', onClick }: Props) => (
    <Link
        to={to}
        onClick={onClick}
        className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium border border-white/10 bg-white/3 hover:bg-white/6 backdrop-blur-sm active:scale-95 transition ${className}`}
    >
        {children}
    </Link>
);
