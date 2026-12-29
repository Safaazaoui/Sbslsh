import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const MAX_BODY_BYTES = 50_000

// Forwards AI requests to OpenAI from the local server, so the API key
// never reaches the browser.
function openaiProxy(env) {
  const apiKey = env.OPENAI_API_KEY
  const baseUrl = env.OPENAI_BASE_URL || 'https://api.openai.com/v1'

  async function handler(req, res) {
    const send = (status, body) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json')
      res.end(body)
    }
    const fail = (status, message) => send(status, JSON.stringify({ error: { message } }))

    if (req.method !== 'POST') return fail(405, 'Use POST.')
    if (!apiKey) return fail(503, 'OPENAI_API_KEY is not set. Add it to .env and restart.')

    try {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > MAX_BODY_BYTES) return fail(413, 'Request is too large.')
      }
      const upstream = await fetch(`${baseUrl}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body,
      })
      send(upstream.status, await upstream.text())
    } catch {
      fail(502, 'Could not reach OpenAI.')
    }
  }

  const attach = server => { server.middlewares.use('/api/ai', handler) }
  return { name: 'openai-proxy', configureServer: attach, configurePreviewServer: attach }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), openaiProxy(loadEnv(mode, process.cwd(), 'OPENAI_'))],
  server: {
    port: 5173,
    open: true
  }
}))
