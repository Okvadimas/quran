import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const MAX_DEV_BODY_BYTES = 16 * 1024

function localApiRoutesPlugin(env) {
  return {
    name: 'local-api-routes',
    configureServer(server) {
      server.middlewares.use('/api/quran-chat', (req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0]
        if (cleanUrl !== '' && cleanUrl !== '/') {
          next()
          return
        }

        // Keep secret keys strictly inside Node.js process memory during dev
        if (!process.env.GEMINI_API_KEY) {
          const devKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || ''
          if (devKey) {
            process.env.GEMINI_API_KEY = devKey
          }
        }

        const chunks = []
        let totalBytes = 0
        let aborted = false

        req.on('data', (chunk) => {
          totalBytes += chunk.length
          if (totalBytes > MAX_DEV_BODY_BYTES) {
            aborted = true
            res.statusCode = 413
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'Ukuran permintaan terlalu besar.' }))
            req.destroy()
            return
          }
          chunks.push(chunk)
        })

        req.on('end', async () => {
          if (aborted) return
          req.body = Buffer.concat(chunks).toString('utf8')

          // Provide Vercel-compatible res.status() and res.json() helpers
          res.status = (code) => {
            res.statusCode = code
            return res
          }
          res.json = (payload) => {
            if (!res.getHeader('Content-Type')) {
              res.setHeader('Content-Type', 'application/json')
            }
            res.end(JSON.stringify(payload))
            return res
          }

          try {
            const mod = await server.ssrLoadModule('/api/quran-chat.js')
            await mod.default(req, res)
          } catch (err) {
            console.error('[local-api-routes] /api/quran-chat error:', err?.message)
            if (!res.writableEnded) {
              res.status(500).json({ error: 'Terjadi kesalahan pada server lokal.' })
            }
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    base: './',
    plugins: [
      tailwindcss(),
      react(),
      localApiRoutesPlugin(env),
    ],
  }
})
