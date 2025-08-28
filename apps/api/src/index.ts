import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { compress } from 'hono/compress'
import { env, allowedOrigins } from '@/config/env'
import { testDatabaseConnection } from '@/config/supabase'
import { initializeRedis, getRedisHealth, shutdownRedis } from '@/config/redis'
import { prisma } from '@trip-sync/database'
import { auth } from '@/routes/auth'
import { storage } from '@/routes/storage'
import { trips } from '@/routes/trips'
import { metrics } from '@/routes/metrics'
import realtimeRoutes from '@/routes/realtime'
import invitationRoutes from '@/routes/invitations'
import flights from '@/routes/flights'
import transportation from '@/routes/transportation'
import accommodations from '@/routes/accommodations'
import { tripRealtimeManager } from '@/utils/realtime'
import { 
  securityHeaders, 
  requestId, 
  apiRateLimit, 
  deviceFingerprint, 
  securityEventLogger 
} from '@/middleware/security'
import { createSessionMiddleware, validateSession } from '@/middleware/session'

// Create Hono app
const app = new Hono()

// Security middleware stack (order matters!)
app.use('*', requestId)
app.use('*', securityHeaders)
app.use('*', logger())
app.use('*', cors({
  origin: allowedOrigins,
  credentials: true,
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
}))
app.use('*', compress())
app.use('*', deviceFingerprint)
app.use('*', createSessionMiddleware())
app.use('*', validateSession)
app.use('*', securityEventLogger)
app.use('*', apiRateLimit)

// Health check endpoint
app.get('/health', async (c) => {
  try {
    // Test database connectivity
    const dbHealthy = await testDatabaseConnection()
    
    // Test Prisma connection
    let prismaHealthy = false
    try {
      await prisma.$queryRaw`SELECT 1`
      prismaHealthy = true
    } catch (error) {
      console.error('Prisma connection test failed:', error)
    }

    // Get circuit breaker status
    const { resilientAuthService } = await import('@/services/auth-resilient')
    const circuitBreakerStatus = resilientAuthService.getHealthStatus()

    // Get Redis health status
    const redisHealth = await getRedisHealth()

    const allHealthy = dbHealthy && prismaHealthy && 
      circuitBreakerStatus.supabaseAuth.state === 'CLOSED' &&
      circuitBreakerStatus.database.state === 'CLOSED' &&
      (redisHealth.available || env.REDIS_URL === undefined) // Redis is optional

    const status = allHealthy ? 'healthy' : 'degraded'
    const statusCode = allHealthy ? 200 : 206 // 206 Partial Content for degraded

    return c.json({
      status,
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
      services: {
        database: dbHealthy ? 'connected' : 'disconnected',
        prisma: prismaHealthy ? 'connected' : 'disconnected',
        redis: redisHealth.available ? 'connected' : (env.REDIS_URL ? 'disconnected' : 'not_configured'),
        supabaseAuth: circuitBreakerStatus.supabaseAuth.state.toLowerCase(),
        databaseCircuit: circuitBreakerStatus.database.state.toLowerCase(),
      },
      circuitBreakers: circuitBreakerStatus,
      redis: redisHealth,
      security: {
        rateLimiting: 'active',
        securityHeaders: 'active',
        deviceFingerprinting: 'active',
        sessionManagement: 'active'
      },
      version: '1.0.0'
    }, statusCode)
  } catch (error) {
    console.error('Health check failed:', error)
    return c.json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Internal server error',
      version: '1.0.0'
    }, 500)
  }
})

// API version info
app.get('/api/v2/info', (c) => {
  return c.json({
    name: 'Trip Sync API',
    version: '2.0.0',
    description: 'Trip Sync v2 Backend API',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString()
  })
})

// Routes
app.route('/api/v2/auth', auth)
app.route('/api/v2/storage', storage)
app.route('/api/v2/trips', trips)
app.route('/api/v2/metrics', metrics)
app.route('/api/v2/realtime', realtimeRoutes)
app.route('/api/v2/invitations', invitationRoutes)
app.route('/api/v2/flights', flights)
app.route('/api/v2/transportation', transportation)
app.route('/api/v2/accommodations', accommodations)

// 404 handler
app.notFound((c) => {
  return c.json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested endpoint does not exist',
      timestamp: new Date().toISOString(),
      path: c.req.url
    }
  }, 404)
})

// Error handler
app.onError((err, c) => {
  console.error('Unhandled error:', err)
  return c.json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      timestamp: new Date().toISOString(),
      path: c.req.url
    }
  }, 500)
})

// Initialize services
async function initializeServices() {
  console.log(`🚀 Starting Trip Sync API server...`)
  console.log(`📡 Environment: ${env.NODE_ENV}`)
  console.log(`🌍 CORS Origins: ${allowedOrigins.join(', ')}`)
  
  // Initialize Redis (non-blocking)
  if (env.REDIS_URL) {
    console.log(`📦 Initializing Redis cache...`)
    initializeRedis().catch(console.error)
  } else {
    console.log(`⚠️  Redis not configured, using in-memory cache fallback`)
  }
}

// Start server
const port = env.PORT
initializeServices()

serve({
  fetch: app.fetch,
  port: port,
}, (info) => {
  console.log(`✅ Server is running on http://localhost:${info.port}`)
  console.log(`🔍 Health check: http://localhost:${info.port}/health`)
  console.log(`📊 API info: http://localhost:${info.port}/api/v2/info`)
  console.log(`📈 Cache metrics: http://localhost:${info.port}/api/v2/metrics/cache`)
})

// Graceful shutdown handling
process.on('SIGINT', async () => {
  console.log('\n🛑 Received SIGINT. Gracefully shutting down...')
  try {
    await tripRealtimeManager.cleanup()
    await shutdownRedis()
    await prisma.$disconnect()
    console.log('✅ Cleanup complete')
    process.exit(0)
  } catch (error) {
    console.error('❌ Error during cleanup:', error)
    process.exit(1)
  }
})

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received SIGTERM. Gracefully shutting down...')
  try {
    await tripRealtimeManager.cleanup()
    await shutdownRedis()
    await prisma.$disconnect()
    console.log('✅ Cleanup complete')
    process.exit(0)
  } catch (error) {
    console.error('❌ Error during cleanup:', error)
    process.exit(1)
  }
})

export default app