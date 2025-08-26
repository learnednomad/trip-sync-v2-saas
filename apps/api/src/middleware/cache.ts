import type { Context, Next } from 'hono'
import { cacheService } from '@/services/cache.service'
import { isDevelopment } from '@/config/env'

/**
 * Cache middleware options
 */
interface CacheOptions {
  ttl: number
  keyGenerator?: (c: Context) => string
  skipCache?: (c: Context) => boolean
  skipCacheOnError?: boolean
  vary?: string[] // Headers that affect caching
}

/**
 * Create a caching middleware for GET requests
 */
export function createCacheMiddleware(options: CacheOptions) {
  return async (c: Context, next: Next) => {
    // Only cache GET requests
    if (c.req.method !== 'GET') {
      await next()
      return
    }

    // Skip caching if condition is met
    if (options.skipCache?.(c)) {
      await next()
      return
    }

    // Generate cache key
    const cacheKey = options.keyGenerator 
      ? options.keyGenerator(c)
      : generateDefaultCacheKey(c, options.vary)

    try {
      // Try to get cached response
      const cached = await cacheService.get<{
        status: number
        data: any
        headers: Record<string, string>
        timestamp: number
      }>(cacheKey)

      if (cached) {
        // Add cache headers
        c.header('X-Cache', 'HIT')
        c.header('X-Cache-Age', Math.floor((Date.now() - cached.timestamp) / 1000).toString())
        
        // Set cached headers
        if (cached.headers) {
          Object.entries(cached.headers).forEach(([key, value]) => {
            c.header(key, value)
          })
        }

        if (isDevelopment) {
          console.log(`🎯 Cache HIT: ${cacheKey}`)
        }

        return c.json(cached.data, cached.status)
      }

      // Cache miss - execute the request
      await next()

      // Cache the response if it's successful
      const response = c.res
      const status = response.status

      if (status >= 200 && status < 300) {
        try {
          // Get response data
          const responseClone = response.clone()
          const data = await responseClone.json()

          // Get relevant headers to cache
          const headersToCache: Record<string, string> = {}
          const cacheableHeaders = ['content-type', 'etag', 'last-modified']
          
          cacheableHeaders.forEach(header => {
            const value = response.headers.get(header)
            if (value) {
              headersToCache[header] = value
            }
          })

          // Store in cache
          await cacheService.set(cacheKey, {
            status,
            data,
            headers: headersToCache,
            timestamp: Date.now()
          }, options.ttl)

          // Add cache headers
          c.header('X-Cache', 'MISS')

          if (isDevelopment) {
            console.log(`📦 Cache STORED: ${cacheKey} (TTL: ${options.ttl}s)`)
          }

        } catch (error) {
          console.error('❌ Failed to cache response:', error)
          
          if (!options.skipCacheOnError) {
            // Add cache miss header even on cache error
            c.header('X-Cache', 'ERROR')
          }
        }
      } else {
        c.header('X-Cache', 'SKIP')
        
        if (isDevelopment) {
          console.log(`⏩ Cache SKIPPED: ${cacheKey} (Status: ${status})`)
        }
      }

    } catch (error) {
      console.error('❌ Cache middleware error:', error)
      
      // Continue with request execution
      c.header('X-Cache', 'ERROR')
      await next()
    }
  }
}

/**
 * Generate default cache key based on request
 */
function generateDefaultCacheKey(c: Context, vary?: string[]): string {
  const url = new URL(c.req.url)
  const path = url.pathname
  const searchParams = url.searchParams
  
  // Base key components
  let keyParts = [
    'api_cache',
    c.req.method.toLowerCase(),
    path.replace(/\//g, ':')
  ]

  // Add query parameters
  if (searchParams.toString()) {
    keyParts.push(`params:${searchParams.toString()}`)
  }

  // Add varying headers if specified
  if (vary && vary.length > 0) {
    const varyValues = vary
      .map(header => {
        const value = c.req.header(header)
        return value ? `${header}:${value}` : null
      })
      .filter(Boolean)
      .join('|')
    
    if (varyValues) {
      keyParts.push(`vary:${varyValues}`)
    }
  }

  // Add user context if available
  const userId = c.get('userId')
  if (userId) {
    keyParts.push(`user:${userId}`)
  }

  return keyParts.join('::')
}

/**
 * Predefined cache middleware for trip list endpoints
 */
export const tripListCache = createCacheMiddleware({
  ttl: 300, // 5 minutes
  keyGenerator: (c) => {
    const userId = c.get('userId') || 'anonymous'
    const url = new URL(c.req.url)
    const filters = {
      status: url.searchParams.get('status'),
      search: url.searchParams.get('search'),
      page: url.searchParams.get('page'),
      limit: url.searchParams.get('limit'),
      sort: url.searchParams.get('sort')
    }
    return cacheService.getTripListKey(userId, filters)
  },
  skipCache: (c) => {
    // Skip caching if force-refresh header is present
    return c.req.header('x-force-refresh') === 'true'
  }
})

/**
 * Predefined cache middleware for trip details endpoints
 */
export const tripDetailsCache = createCacheMiddleware({
  ttl: 900, // 15 minutes
  keyGenerator: (c) => {
    const userId = c.get('userId')
    const tripId = c.req.param('id')
    return cacheService.getTripDetailsKey(tripId, userId)
  },
  skipCache: (c) => {
    return c.req.header('x-force-refresh') === 'true'
  }
})

/**
 * Predefined cache middleware for trip participants endpoints
 */
export const tripParticipantsCache = createCacheMiddleware({
  ttl: 600, // 10 minutes
  keyGenerator: (c) => {
    const tripId = c.req.param('id')
    return cacheService.getTripParticipantsKey(tripId)
  },
  skipCache: (c) => {
    return c.req.header('x-force-refresh') === 'true'
  }
})

/**
 * Predefined cache middleware for search endpoints
 */
export const searchCache = createCacheMiddleware({
  ttl: 120, // 2 minutes
  keyGenerator: (c) => {
    const userId = c.get('userId') || 'anonymous'
    const query = c.req.query('q') || ''
    return cacheService.getSearchKey(query, userId)
  },
  skipCache: (c) => {
    const query = c.req.query('q')
    // Skip caching for empty queries or force refresh
    return !query || c.req.header('x-force-refresh') === 'true'
  }
})

/**
 * Cache warming middleware - triggers background cache refresh
 */
export function createCacheWarmingMiddleware(warmThresholdPercent = 20) {
  return async (c: Context, next: Next) => {
    await next()

    // Only warm cache for successful GET responses
    if (c.req.method !== 'GET' || !c.res || c.res.status < 200 || c.res.status >= 300) {
      return
    }

    const cacheHit = c.res.headers.get('X-Cache') === 'HIT'
    if (!cacheHit) {
      return
    }

    // Check if cache needs warming (async, don't block response)
    setImmediate(async () => {
      try {
        const cacheAge = parseInt(c.res.headers.get('X-Cache-Age') || '0')
        const originalTTL = 300 // Default TTL, should be made configurable
        
        const agePercent = (cacheAge / originalTTL) * 100
        
        if (agePercent >= (100 - warmThresholdPercent)) {
          // Cache is nearing expiration, trigger refresh in background
          console.log(`🔥 Cache warming triggered for: ${c.req.url}`)
          
          // This would need to be implemented based on the specific endpoint
          // For now, we'll just log the warming trigger
        }
      } catch (error) {
        console.error('❌ Cache warming error:', error)
      }
    })
  }
}