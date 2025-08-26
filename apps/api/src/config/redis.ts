import Redis from 'ioredis'
import { env, isDevelopment, isProduction } from '@/config/env'

let redis: Redis | null = null
let connectionAttempts = 0
const maxConnectionAttempts = 3
const reconnectDelay = 5000

// Redis connection configuration
const redisConfig = {
  // Connection options
  maxRetriesPerRequest: 3,
  retryDelayOnFailover: 100,
  lazyConnect: true,
  
  // Performance options
  enableOfflineQueue: false,
  keepAlive: 30000,
  
  // Logging options
  showFriendlyErrorStack: isDevelopment,
}

/**
 * Initialize Redis connection with error handling and fallback
 */
export async function initializeRedis(): Promise<void> {
  if (!env.REDIS_URL) {
    console.warn('⚠️  REDIS_URL not configured. Caching will use in-memory fallback.')
    return
  }

  try {
    connectionAttempts++
    console.log(`🔄 Attempting Redis connection (attempt ${connectionAttempts}/${maxConnectionAttempts})...`)
    
    redis = new Redis(env.REDIS_URL, redisConfig)
    
    // Connection event handlers
    redis.on('connect', () => {
      console.log('✅ Redis connected successfully')
      connectionAttempts = 0
    })
    
    redis.on('ready', () => {
      console.log('🚀 Redis is ready to receive commands')
    })
    
    redis.on('error', (error) => {
      console.error('❌ Redis connection error:', error.message)
      
      // Attempt reconnection if within retry limit
      if (connectionAttempts < maxConnectionAttempts) {
        console.log(`🔄 Retrying Redis connection in ${reconnectDelay / 1000}s...`)
        setTimeout(() => {
          initializeRedis().catch(console.error)
        }, reconnectDelay)
      } else {
        console.error('💥 Max Redis connection attempts reached. Falling back to in-memory cache.')
        redis = null
      }
    })
    
    redis.on('close', () => {
      console.log('🔌 Redis connection closed')
    })
    
    redis.on('reconnecting', (ms) => {
      console.log(`🔄 Redis reconnecting in ${ms}ms...`)
    })
    
    // Test the connection
    await redis.connect()
    await redis.ping()
    
  } catch (error) {
    console.error('❌ Failed to initialize Redis:', error)
    
    if (connectionAttempts < maxConnectionAttempts) {
      console.log(`🔄 Retrying Redis connection in ${reconnectDelay / 1000}s...`)
      setTimeout(() => {
        initializeRedis().catch(console.error)
      }, reconnectDelay)
    } else {
      console.error('💥 Max Redis connection attempts reached. Using in-memory cache.')
      redis = null
    }
  }
}

/**
 * Get Redis client instance (may return null if Redis is unavailable)
 */
export function getRedisClient(): Redis | null {
  return redis
}

/**
 * Check if Redis is available and connected
 */
export function isRedisAvailable(): boolean {
  return redis !== null && redis.status === 'ready'
}

/**
 * Get Redis connection health status
 */
export async function getRedisHealth(): Promise<{
  available: boolean
  status: string
  latency?: number
  memory?: { used: string; peak: string }
}> {
  if (!redis) {
    return {
      available: false,
      status: 'disconnected'
    }
  }
  
  try {
    const startTime = Date.now()
    await redis.ping()
    const latency = Date.now() - startTime
    
    // Get memory info in production
    let memory: { used: string; peak: string } | undefined
    if (isProduction) {
      const info = await redis.call('INFO', 'memory') as string
      const memoryInfo = info.split('\r\n').reduce((acc, line) => {
        const [key, value] = line.split(':')
        if (key && value) acc[key] = value
        return acc
      }, {} as Record<string, string>)
      
      memory = {
        used: memoryInfo.used_memory_human || 'unknown',
        peak: memoryInfo.used_memory_peak_human || 'unknown'
      }
    }
    
    return {
      available: true,
      status: redis.status,
      latency,
      memory
    }
  } catch (error) {
    return {
      available: false,
      status: 'error'
    }
  }
}

/**
 * Graceful Redis shutdown
 */
export async function shutdownRedis(): Promise<void> {
  if (redis) {
    try {
      await redis.quit()
      console.log('✅ Redis connection closed gracefully')
    } catch (error) {
      console.error('❌ Error closing Redis connection:', error)
    } finally {
      redis = null
    }
  }
}

// Export singleton pattern for Redis client
export { redis as redisClient }