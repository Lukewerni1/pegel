import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Sicherheitsregeln für den Browser: Skripte nur von Pegel selbst, Verbindungen nur zu den bekannten Kurs-/Konto-Diensten.
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://data-api.binance.vision wss://data-stream.binance.vision https://fapi.binance.com wss://fstream.binance.com https://api.kraken.com wss://ws.kraken.com",
  "worker-src 'self' blob:", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "upgrade-insecure-requests",
].join('; ');
export default defineConfig({
  base: './',
  plugins: [react(), {
    name: 'pegel-csp', apply: 'build',
    transformIndexHtml: h => h.replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n  <meta http-equiv="Content-Security-Policy" content="' + CSP + '" />\n  <meta name="referrer" content="strict-origin-when-cross-origin" />'),
  }],
  worker: { format: 'es' }, build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
