import { Hono } from 'hono'
import { authMiddleware, requireAuth } from '@/middleware/auth'
import { cacheService } from '@/services/cache.service'
import { getRedisHealth } from '@/config/redis'

// Create metrics router
const metrics = new Hono()

/**
 * GET /api/v2/metrics/cache - Get cache performance metrics
 */
metrics.get('/cache', 
  authMiddleware,
  async (c) => {
    try {
      const user = requireAuth(c)
      
      // Simple authorization check - only allow authenticated users for now
      // In production, you might want to restrict this to admin users
      if (!user) {
        return c.json({
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
            timestamp: new Date().toISOString(),
            path: c.req.url
          }
        }, 401)
      }

      // Get cache metrics
      const cacheMetrics = cacheService.getMetrics()
      
      // Get Redis health if available
      const redisHealth = await getRedisHealth()

      return c.json({
        success: true,
        data: {
          cache: cacheMetrics,
          redis: redisHealth,
          timestamp: new Date().toISOString()
        }
      })
    } catch (error) {
      console.error('Cache metrics error:', error)
      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to retrieve cache metrics',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/metrics/cache/reset - Reset cache metrics
 */
metrics.post('/cache/reset', 
  authMiddleware,
  async (c) => {
    try {
      const user = requireAuth(c)
      
      // Simple authorization check
      if (!user) {
        return c.json({
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
            timestamp: new Date().toISOString(),
            path: c.req.url
          }
        }, 401)
      }

      // Reset cache metrics
      cacheService.resetMetrics()

      return c.json({
        success: true,
        data: {
          message: 'Cache metrics reset successfully',
          timestamp: new Date().toISOString()
        }
      })
    } catch (error) {
      console.error('Reset cache metrics error:', error)
      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to reset cache metrics',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * DELETE /api/v2/metrics/cache/clear - Clear all cache entries (admin only)
 */
metrics.delete('/cache/clear',
  authMiddleware,
  async (c) => {
    try {
      const user = requireAuth(c)
      
      // TODO: Add admin role check when RBAC is implemented
      if (!user) {
        return c.json({
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
            timestamp: new Date().toISOString(),
            path: c.req.url
          }
        }, 401)
      }

      // Clear all cache patterns
      await Promise.all([
        cacheService.delPattern('trips:*'),
        cacheService.delPattern('users:*'),
        cacheService.delPattern('search:*'),
        cacheService.delPattern('api_cache:*')
      ])

      return c.json({
        success: true,
        data: {
          message: 'All cache entries cleared successfully',
          timestamp: new Date().toISOString()
        }
      })
    } catch (error) {
      console.error('Clear cache error:', error)
      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to clear cache',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

export { metrics }