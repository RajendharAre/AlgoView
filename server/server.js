/**
 * Main server file for AlgoView backend
 */

require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const leetcodeRoutes = require('./routes/leetcodeRoutes')
const supportRoutes = require('./routes/supportRoutes')
const { acceptRouter, interviewRoutes } = require('./routes/interviewRoutes')

const app = express()
const PORT = process.env.PORT || 5000

const DEFAULT_ALLOWED_ORIGINS = [
  'https://algovieww.me',
  'https://www.algovieww.me',
  'https://algorithm-visualizer-b963c.web.app',
  'https://algorithm-visualizer-b963c.firebaseapp.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]

const allowedOrigins = (
  process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : DEFAULT_ALLOWED_ORIGINS
)
  .map(origin => origin.trim())
  .filter(Boolean)

app.disable('x-powered-by')
// Behind a hosting proxy the client IP lives in X-Forwarded-For; rate limiting
// needs it. Set TRUST_PROXY=false when the server is exposed directly.
if (process.env.TRUST_PROXY !== 'false') {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1)
}

app.use(helmet())

const acceptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
})
app.use('/api/interview/accept', acceptLimiter, acceptRouter)

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true)
      }
      return callback(new Error('CORS_ORIGIN_DENIED'))
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
)
app.use(express.json({ limit: '100kb' }))

// Request logging middleware (never log bodies: they can carry reset codes)
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`)
  next()
})

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Endpoints that send email get a much tighter budget.
const emailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

app.use('/api', apiLimiter)
app.use(['/api/support/contact', '/api/interview/request'], emailLimiter)

// Routes
app.use('/api/leetcode', leetcodeRoutes)
app.use('/api/support', supportRoutes)
app.use('/api/interview', interviewRoutes)

// Health check route
app.get('/', (req, res) => {
  res.json({ message: 'AlgoView Backend API' })
})

// Liveness probe for the hosting platform; it touches no external service.
app.get('/healthz', (req, res) => {
  res.json({ status: 'ok' })
})

// Error handling middleware
app.use((err, req, res, _next) => {
  if (err.message === 'CORS_ORIGIN_DENIED') {
    return res.status(403).json({ error: 'Origin not allowed' })
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' })
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' })
  }

  console.error(err.stack)
  res.status(500).json({ error: 'Something went wrong!' })
})

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' })
})

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`)
  })
}

module.exports = app
