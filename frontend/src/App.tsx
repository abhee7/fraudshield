import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import SoftBackdrop from './components/SoftBackdrop';
import Footer from './components/Footer';
import LenisScroll from './components/lenis';
import Home from './pages/Home';
import Overview from './pages/Overview';
import Models from './pages/Models';
import Simulator from './pages/Simulator';
import Predict from './pages/Predict';
import Batch from './pages/Batch';

function ScrollToTop() {
    const { pathname } = useLocation();
    useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
    return null;
}

export default function App() {
    return (
        <>
            <SoftBackdrop />
            <LenisScroll />
            <ScrollToTop />
            <Navbar />
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/overview" element={<Overview />} />
                <Route path="/models" element={<Models />} />
                <Route path="/simulator" element={<Simulator />} />
                <Route path="/predict" element={<Predict />} />
                <Route path="/batch" element={<Batch />} />
                <Route path="*" element={<Home />} />
            </Routes>
            <Footer />
        </>
    );
}
