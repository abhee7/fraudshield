import { MenuIcon, XIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useState } from 'react';
import { motion } from 'framer-motion';
import Logo from './Logo';
import { PrimaryLink } from './LinkButtons';

const navLinks = [
    { name: 'Home', to: '/' },
    { name: 'Overview', to: '/overview' },
    { name: 'Models', to: '/models' },
    { name: 'Cost simulator', to: '/simulator' },
    { name: 'Live predict', to: '/predict' },
    { name: 'Batch scoring', to: '/batch' },
];

export default function Navbar() {
    const [isOpen, setIsOpen] = useState(false);
    const linkClass = ({ isActive }: { isActive: boolean }) =>
        `transition ${isActive ? 'text-white' : 'hover:text-white'}`;

    return (
        <motion.nav className="fixed top-5 left-0 right-0 z-50 px-4"
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 250, damping: 70, mass: 1 }}
        >
            <div className="max-w-6xl mx-auto flex items-center justify-between bg-black/50 backdrop-blur-md border border-white/4 rounded-2xl p-3">
                <Logo />

                <div className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-300">
                    {navLinks.map((link) => (
                        <NavLink to={link.to} key={link.name} end className={linkClass}>
                            {link.name}
                        </NavLink>
                    ))}
                </div>

                <div className="hidden md:block">
                    <PrimaryLink to="/predict">Try it live</PrimaryLink>
                </div>

                <button onClick={() => setIsOpen(true)} className="md:hidden" aria-label="Open menu">
                    <MenuIcon className="size-6" />
                </button>
            </div>

            <div className={`flex flex-col items-center justify-center gap-6 text-lg font-medium fixed inset-0 bg-black/70 backdrop-blur-md z-50 transition-all duration-300 ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}>
                {navLinks.map((link) => (
                    <NavLink key={link.name} to={link.to} end onClick={() => setIsOpen(false)} className={linkClass}>
                        {link.name}
                    </NavLink>
                ))}
                <PrimaryLink to="/predict" onClick={() => setIsOpen(false)}>Try it live</PrimaryLink>
                <button
                    onClick={() => setIsOpen(false)}
                    aria-label="Close menu"
                    className="rounded-md bg-white p-2 text-gray-800 ring-white active:ring-2"
                >
                    <XIcon />
                </button>
            </div>
        </motion.nav>
    );
}
