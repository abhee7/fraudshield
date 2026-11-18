import { ShieldCheckIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Logo() {
    return (
        <Link to="/" className="flex items-center gap-2" aria-label="FraudShield home">
            <span className="grid place-items-center size-8 rounded-lg bg-linear-to-br from-indigo-500 to-indigo-600">
                <ShieldCheckIcon className="size-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">
                Fraud<span className="text-indigo-400">Shield</span>
            </span>
        </Link>
    );
}
