import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true, // also reachable from phones and other computers on the same Wi-Fi
    // The browser calls /api on the same address; Vite passes it to the backend on this PC.
    // So other devices only need port 5173, and the backend can stay private (127.0.0.1:8000).
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // Development only: phones must never reuse an old copy of a file, so every refresh shows the latest changes.
    headers: { 'Cache-Control': 'no-store' },
  },
})
