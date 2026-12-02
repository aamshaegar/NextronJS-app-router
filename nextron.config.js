// Read by nextron when it builds the main process (dev and production).
// Bakes the desktop settings from .env (see .env.example) into main/main.js at build time,
// so they also apply to the installed app, where users can't set environment variables.
import { createRequire } from 'node:module'

try {
  process.loadEnvFile('.env')
} catch {}

// webpack comes with nextron: load it from there so it is found with any package manager.
const webpack = createRequire(createRequire(import.meta.url).resolve('nextron/package.json'))('webpack')

const BAKED = ['DEVTOOLS', 'SPLASH']

export default {
  webpack: (config) => {
    config.plugins.push(
      new webpack.DefinePlugin(
        Object.fromEntries(BAKED.map((k) => [`process.env.${k}`, JSON.stringify(process.env[k] ?? '')])),
      ),
    )
    return config
  },
}
