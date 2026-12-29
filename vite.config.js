import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const MAX_CHAT_BODY_BYTES = 16 * 1024
const MAX_AUTH_BODY_BYTES = 1024

function syncDevSecrets(env) {
  // Keep server-only secrets strictly inside Node.js process memory during dev
  if (!process.env.GEMINI_API_KEY) {
    const devKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || ''
    if (devKey) {
      process.env.GEMINI_API_KEY = devKey
    }
  }

  if (!process.env.STUDIO_PASSWORD && env.STUDIO_PASSWORD) {
    process.env.STUDIO_PASSWORD = env.STUDIO_PASSWORD
  }
}

function mountLocalApiRoute(server, routePath, modulePath, maxBytes, env) {
  server.middlewares.use(routePath, (req, res, next) => {
    const cleanUrl = (req.url || '').split('?')[0]
    if (cleanUrl !== '' && cleanUrl !== '/') {
      next()
      return
    }

    syncDevSecrets(env)

    const chunks = []
    let totalBytes = 0
    let aborted = false

    req.on('data', (chunk) => {
      totalBytes += chunk.length
      if (totalBytes > maxBytes) {
        aborted = true
        res.statusCode = 413
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ ok: false, error: 'Ukuran permintaan terlalu besar.' }))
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
        const mod = await server.ssrLoadModule(modulePath)
        await mod.default(req, res)
      } catch (err) {
        console.error(`[local-api-routes] ${routePath} error:`, err?.message)
        if (!res.writableEnded) {
          res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server lokal.' })
        }
      }
    })
  })
}

function localApiRoutesPlugin(env) {
  return {
    name: 'local-api-routes',
    configureServer(server) {
      mountLocalApiRoute(
        server,
        '/api/quran-chat',
        '/api/quran-chat.js',
        MAX_CHAT_BODY_BYTES,
        env
      )
      mountLocalApiRoute(
        server,
        '/api/studio-auth',
        '/api/studio-auth.js',
        MAX_AUTH_BODY_BYTES,
        env
      )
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
