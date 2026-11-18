import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

// The browser talks only to this app; /api/* is forwarded to the FastAPI model service.
// Override the target with FASTAPI_URL if the API runs elsewhere.
const proxy = {
    '/api': {
        target: process.env.FASTAPI_URL ?? 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
};

export default defineConfig({
    plugins: [tailwindcss(), react()],
    server: { proxy },
    preview: { proxy },
});
