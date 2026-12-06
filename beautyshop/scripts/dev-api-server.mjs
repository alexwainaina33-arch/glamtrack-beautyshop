import { createServer } from 'node:http'
import currentHandler from '../api/shops/current.js'
import publicHandler from '../api/shops/public.js'

const server = createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, 'http://127.0.0.1')
  const pathname = parsedUrl.pathname
  req.query = Object.fromEntries(parsedUrl.searchParams.entries())
  const handlers = {
    '/api/shops/current': currentHandler,
    '/api/shops/public': publicHandler,
  }
  const handler = handlers[pathname]
  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'Route not found' }))
    return
  }
  const response = {
    statusCode: 200, headers: {},
    setHeader(name, value) { this.headers[name] = value },
    status(code) { this.statusCode = code; return this },
    json(body) {
      if (res.writableEnded) return
      res.writeHead(this.statusCode, { ...this.headers, 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    },
  }
  try { await handler(req, response) }
  catch (error) {
    console.error('[local-api]', error.message)
    if (!res.writableEnded) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: 'Local API execution failed.' }))
    }
  }
})

server.listen(8787, '127.0.0.1', () => {
  console.log('SalesTrack local API ready at http://127.0.0.1:8787')
})
