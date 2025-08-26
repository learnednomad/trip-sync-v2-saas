import { getRedisClient, isRedisAvailable } from '@/config/redis'
import { isDevelopment } from '@/config/env'

/**
 * Cache configuration for different data types
 */
export const CACHE_CONFIG = {
  TRIP_LIST: {
    prefix: 'trips:list',
    ttl: 300, // 5 minutes
    warmpTime: 60, // Warm cache when 1 minute remaining
  },
  TRIP_DETAILS: {
    prefix: 'trips:details',
    ttl: 900, // 15 minutes  
    warmpTime: 180, // Warm cache when 3 minutes remaining
  },
  TRIP_PARTICIPANTS: {
    prefix: 'trips:participants',
    ttl: 600, // 10 minutes
    warmpTime: 120, // Warm cache when 2 minutes remaining
  },
  TRIP_STATISTICS: {
    prefix: 'trips:stats',
    ttl: 1800, // 30 minutes
    warmpTime: 300, // Warm cache when 5 minutes remaining
  },
  USER_TRIPS: {
    prefix: 'users:trips',
    ttl: 300, // 5 minutes
    warmpTime: 60, // Warm cache when 1 minute remaining
  },
  SEARCH_RESULTS: {
    prefix: 'search:trips',
    ttl: 120, // 2 minutes (shorter for search relevancy)
    warmpTime: 30, // Warm cache when 30 seconds remaining
  }
} as const

/**
 * In-memory cache as fallback when Redis is unavailable
 */
class InMemoryCache {
  private cache = new Map<string, { data: any; expiry: number; hits: number }>()
  private maxSize = 1000 // Maximum number of keys to store
  private cleanupInterval: NodeJS.Timeout | null = null

  constructor() {
    // Cleanup expired entries every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanup()
    }, 60000)
  }

  set(key: string, value: any, ttl: number): void {
    const expiry = Date.now() + (ttl * 1000)
    
    // Remove oldest entries if cache is full
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value
      this.cache.delete(oldestKey)
    }
    
    this.cache.set(key, { data: value, expiry, hits: 0 })
  }

  get(key: string): any | null {
    const entry = this.cache.get(key)
    if (!entry) return null
    
    if (Date.now() > entry.expiry) {
      this.cache.delete(key)
      return null
    }
    
    entry.hits++
    return entry.data
  }

  del(key: string): void {
    this.cache.delete(key)
  }

  delPattern(pattern: string): void {
    const regex = new RegExp(pattern.replace('*', '.*'))
    for (const key of this.cache.keys()) {
      if (regex.test(key)) {
        this.cache.delete(key)
      }
    }
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expiry) {
        this.cache.delete(key)
      }
    }
  }

  getStats() {
    const now = Date.now()
    const entries = Array.from(this.cache.values())
    return {
      totalKeys: this.cache.size,
      expiredKeys: entries.filter(entry => now > entry.expiry).length,
      totalHits: entries.reduce((sum, entry) => sum + entry.hits, 0),
      memoryUsage: `${Math.round(JSON.stringify(Array.from(this.cache.entries())).length / 1024)}KB`
    }
  }

  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
    }
    this.cache.clear()
  }
}

/**
 * Comprehensive cache service with Redis and in-memory fallback
 */
export class CacheService {
  private inMemoryCache = new InMemoryCache()
  private metrics = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    errors: 0,
    redisAvailable: false
  }

  /**
   * Set a value in cache with TTL
   */
  async set(key: string, value: any, ttl: number): Promise<void> {
    try {
      const serializedValue = JSON.stringify({
        data: value,
        timestamp: Date.now(),
        ttl
      })

      const redis = getRedisClient()
      if (redis && isRedisAvailable()) {
        await redis.setex(key, ttl, serializedValue)
        this.metrics.redisAvailable = true
      } else {
        this.inMemoryCache.set(key, value, ttl)
        this.metrics.redisAvailable = false
      }
      
      this.metrics.sets++
      
      if (isDevelopment) {
        console.log(`💾 Cache SET: ${key} (TTL: ${ttl}s)`)
      }
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache set error:', error)
      
      // Fallback to in-memory cache
      this.inMemoryCache.set(key, value, ttl)
    }
  }

  /**
   * Get a value from cache
   */
  async get<T = any>(key: string): Promise<T | null> {
    try {
      const redis = getRedisClient()
      let cachedValue: string | null = null
      
      if (redis && isRedisAvailable()) {
        cachedValue = await redis.get(key)
        this.metrics.redisAvailable = true
      }
      
      // Fallback to in-memory cache if Redis is unavailable
      if (!cachedValue) {
        const memoryValue = this.inMemoryCache.get(key)
        if (memoryValue) {
          this.metrics.hits++
          if (isDevelopment) {
            console.log(`💾 Cache HIT (memory): ${key}`)
          }
          return memoryValue
        }
      }
      
      if (!cachedValue) {
        this.metrics.misses++
        if (isDevelopment) {
          console.log(`💾 Cache MISS: ${key}`)
        }
        return null
      }
      
      const parsed = JSON.parse(cachedValue)
      this.metrics.hits++
      
      if (isDevelopment) {
        console.log(`💾 Cache HIT (Redis): ${key}`)
      }
      
      return parsed.data as T
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache get error:', error)
      
      // Try in-memory fallback
      const memoryValue = this.inMemoryCache.get(key)
      if (memoryValue) {
        this.metrics.hits++
        return memoryValue
      }
      
      return null
    }
  }

  /**
   * Delete a specific key from cache
   */
  async del(key: string): Promise<void> {
    try {
      const redis = getRedisClient()
      if (redis && isRedisAvailable()) {
        await redis.del(key)
      }
      
      this.inMemoryCache.del(key)
      this.metrics.deletes++
      
      if (isDevelopment) {
        console.log(`💾 Cache DELETE: ${key}`)
      }
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache delete error:', error)
      
      // Still delete from memory cache
      this.inMemoryCache.del(key)
    }
  }

  /**
   * Delete keys matching a pattern
   */
  async delPattern(pattern: string): Promise<void> {
    try {
      const redis = getRedisClient()
      if (redis && isRedisAvailable()) {
        const keys = await redis.keys(pattern)
        if (keys.length > 0) {
          await redis.del(...keys)
        }
      }
      
      this.inMemoryCache.delPattern(pattern)
      this.metrics.deletes++
      
      if (isDevelopment) {
        console.log(`💾 Cache DELETE PATTERN: ${pattern}`)
      }
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache delete pattern error:', error)
      
      // Still delete from memory cache
      this.inMemoryCache.delPattern(pattern)
    }
  }

  /**
   * Check if key exists in cache
   */
  async exists(key: string): Promise<boolean> {
    try {
      const redis = getRedisClient()
      if (redis && isRedisAvailable()) {
        const exists = await redis.exists(key)
        return exists === 1
      }
      
      return this.inMemoryCache.get(key) !== null
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache exists error:', error)
      return false
    }
  }

  /**
   * Get remaining TTL for a key
   */
  async ttl(key: string): Promise<number> {
    try {
      const redis = getRedisClient()
      if (redis && isRedisAvailable()) {
        return await redis.ttl(key)
      }
      
      // For in-memory cache, we'd need to track TTL separately
      return -1
    } catch (error) {
      this.metrics.errors++
      console.error('❌ Cache TTL error:', error)
      return -1
    }
  }

  /**
   * Generate cache key for trips list based on filters
   */
  getTripListKey(userId: string, filters?: {
    status?: string
    search?: string
    page?: number
    limit?: number
  }): string {
    const filterString = filters ? JSON.stringify(filters) : 'all'
    return `${CACHE_CONFIG.TRIP_LIST.prefix}:${userId}:${Buffer.from(filterString).toString('base64')}`
  }

  /**
   * Generate cache key for trip details
   */
  getTripDetailsKey(tripId: string, userId?: string): string {
    const userPart = userId ? `:${userId}` : ''
    return `${CACHE_CONFIG.TRIP_DETAILS.prefix}:${tripId}${userPart}`
  }

  /**
   * Generate cache key for trip participants
   */
  getTripParticipantsKey(tripId: string): string {
    return `${CACHE_CONFIG.TRIP_PARTICIPANTS.prefix}:${tripId}`
  }

  /**
   * Generate cache key for trip statistics
   */
  getTripStatisticsKey(tripId: string): string {
    return `${CACHE_CONFIG.TRIP_STATISTICS.prefix}:${tripId}`
  }

  /**
   * Generate cache key for user's trips
   */
  getUserTripsKey(userId: string): string {
    return `${CACHE_CONFIG.USER_TRIPS.prefix}:${userId}`
  }

  /**
   * Generate cache key for search results
   */
  getSearchKey(query: string, userId: string): string {
    const queryHash = Buffer.from(query).toString('base64')
    return `${CACHE_CONFIG.SEARCH_RESULTS.prefix}:${userId}:${queryHash}`
  }

  /**
   * Invalidate all cache entries related to a trip
   */
  async invalidateTripCache(tripId: string): Promise<void> {
    await Promise.all([
      this.delPattern(`${CACHE_CONFIG.TRIP_DETAILS.prefix}:${tripId}*`),
      this.delPattern(`${CACHE_CONFIG.TRIP_PARTICIPANTS.prefix}:${tripId}*`),
      this.delPattern(`${CACHE_CONFIG.TRIP_STATISTICS.prefix}:${tripId}*`),
      this.delPattern(`${CACHE_CONFIG.TRIP_LIST.prefix}:*`), // Invalidate all trip lists
      this.delPattern(`${CACHE_CONFIG.USER_TRIPS.prefix}:*`), // Invalidate user trip lists
      this.delPattern(`${CACHE_CONFIG.SEARCH_RESULTS.prefix}:*`) // Invalidate search results
    ])
  }

  /**
   * Invalidate cache entries for a specific user
   */
  async invalidateUserCache(userId: string): Promise<void> {
    await Promise.all([
      this.delPattern(`${CACHE_CONFIG.TRIP_LIST.prefix}:${userId}*`),
      this.delPattern(`${CACHE_CONFIG.USER_TRIPS.prefix}:${userId}*`),
      this.delPattern(`${CACHE_CONFIG.SEARCH_RESULTS.prefix}:${userId}*`)
    ])
  }

  /**
   * Get cache performance metrics
   */
  getMetrics() {
    const hitRate = this.metrics.hits + this.metrics.misses > 0 
      ? (this.metrics.hits / (this.metrics.hits + this.metrics.misses) * 100).toFixed(2)
      : '0.00'
    
    return {
      ...this.metrics,
      hitRate: `${hitRate}%`,
      inMemoryStats: this.inMemoryCache.getStats(),
      timestamp: new Date().toISOString()
    }
  }

  /**
   * Reset metrics (useful for testing)
   */
  resetMetrics(): void {
    this.metrics = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      errors: 0,
      redisAvailable: false
    }
  }

  /**
   * Cleanup resources
   */
  destroy(): void {
    this.inMemoryCache.destroy()
  }
}

// Export singleton instance
export const cacheService = new CacheService()