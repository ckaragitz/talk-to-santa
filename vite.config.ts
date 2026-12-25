import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => ({
  server: { host: true },
  // santa's own files live in /assets, bundled code in /built, so each can be cached differently
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsDir: 'built', rollupOptions: { input: 'index.html' } },
  plugins: [{
    name: 'santa-api',
    configureServer(s) {
      for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ''))) process.env[k] ??= v
      s.middlewares.use((req, res, next) => { if (!/^\/api(\/|\?|$)/.test(req.url ?? '')) return next(); s.ssrLoadModule('/server/adapter.ts').then((m) => m.api(req, res), next) })
    },
  }],
}))
