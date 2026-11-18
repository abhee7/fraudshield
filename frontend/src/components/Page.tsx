import type { ReactNode } from 'react';

export default function Page({ children }: { children: ReactNode }) {
    return <div className="relative z-10 max-w-6xl mx-auto px-4 pt-32 pb-20 min-h-screen">{children}</div>;
}
