/** @type {import('next').NextConfig} */
const path = require('path');
const packageJson = require('./package.json');

const isDev = process.env.NODE_ENV !== 'production';

// Enforcing CSP. 'unsafe-inline' stays for scripts (Next hydration + JSON-LD) until nonces are adopted;
// see SECURITY_NOTES.md. 'unsafe-eval' is development only (React refresh).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "connect-src 'self' https://huggingface.co https://*.huggingface.co https://cdn.jsdelivr.net https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "worker-src 'self' blob:",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const nextConfig = {
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=()' },
        ],
      },
    ];
  },
  env: {
    APP_VERSION: packageJson.version,
  },
  // pdf-parse/mammoth (mock interview resume parsing) do dynamic
  // requires/fs access that don't play well with webpack bundling -
  // keep them as plain Node requires in the serverless function
  // instead of being bundled.
  serverExternalPackages: ["pdf-parse", "mammoth"],
  // The kokoro worker (lib/interview/kokoroWorker.ts, loads kokoro-js) is
  // only constructed in the browser. Alias it to an empty module in the
  // server/SSR compilation so it never lands in .next/server. (The
  // sharp/onnxruntime-node client aliases recommended by transformers.js
  // were tested and are not needed for this build.)
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        [path.resolve(__dirname, "lib/interview/kokoroWorker.ts")]: false,
      };
    }
    return config;
  },
};

module.exports = nextConfig;
