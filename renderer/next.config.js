// Also read the .env at the project root (see .env.example), so one file configures
// both the desktop app and the pages. Variables already set are never overwritten.
try {
  process.loadEnvFile(new URL('../.env', import.meta.url))
} catch {}

/** @type {import('next').NextConfig} */
export default {
  // Electron loads static files -> must be a static export (required by nextron).
  output: 'export',
  distDir: process.env.NODE_ENV === 'production' ? '../app' : '.next',
  trailingSlash: true,
  images: {
    unoptimized: true, // no image server inside Electron
  },

  // Next 16: React Compiler is stable. Auto-memoizes components,
  // so you rarely need useMemo / useCallback / React.memo by hand.
  reactCompiler: true,

  // Don't auto-generate AGENTS.md when an AI coding tool runs `next dev`.
  agentRules: false,

  // Next 16: Turbopack is the default bundler for dev AND build (nothing to set).
  // Its filesystem cache makes restarts of `npm run dev` much faster.
}
