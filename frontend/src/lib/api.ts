import { useEffect, useState } from 'react';

export function useFetch<T>(url: string) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(url)
            .then(async (r) => {
                const body = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Request failed (${r.status})`);
                return body as T;
            })
            .then((d) => { if (!cancelled) setData(d); })
            .catch((e: Error) => {
                if (cancelled) return;
                // A dead proxy target yields a 500/empty body in Vite; give a useful hint
                setError(/failed to fetch|Request failed \(50\d\)/i.test(e.message)
                    ? 'The model API is not reachable. Start it with: uvicorn api.main:app --port 8000'
                    : e.message);
            });
        return () => { cancelled = true; };
    }, [url]);

    return { data, error };
}

export async function post<T>(url: string, body: unknown): Promise<T> {
    const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
        const d = data.detail;
        throw new Error(
            Array.isArray(d)
                ? d.map((e: { loc: string[]; msg: string }) => `${e.loc.slice(1).join('.')}: ${e.msg}`).join('; ')
                : d ?? `Request failed (${r.status})`,
        );
    }
    return data as T;
}

export async function postCsv<T>(url: string, csv: string): Promise<T> {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/csv' }, body: csv });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (${r.status})`);
    return data as T;
}

export const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
export const money = (v: number) => `$${Math.round(v).toLocaleString()}`;
export const money2 = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
