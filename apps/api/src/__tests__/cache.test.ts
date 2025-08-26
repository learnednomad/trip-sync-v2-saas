import { describe, test, expect, beforeEach, afterEach, beforeAll, afterAll, jest } from '@jest/globals'
import RedisMock from 'ioredis-mock'
import { CacheService, CACHE_CONFIG } from '@/services/cache.service'

// Mock ioredis to use ioredis-mock for tests
jest.mock('ioredis', () => RedisMock)
jest.mock('@/config/redis', () => ({
  getRedisClient: () => new RedisMock(),
  isRedisAvailable: () => true,
  getRedisHealth: () => ({ available: true, status: 'ready', latency: 1 }),
  initializeRedis: jest.fn(),
  shutdownRedis: jest.fn()
}))

describe('Cache Service', () => {
  let cacheService: CacheService
  
  beforeAll(() => {
    // Mock environment
    process.env.NODE_ENV = 'test'
    process.env.REDIS_URL = 'redis://localhost:6379'
  })

  beforeEach(() => {
    cacheService = new CacheService()
    cacheService.resetMetrics()
  })

  afterEach(async () => {
    cacheService.destroy()
  })

  describe('Basic Cache Operations', () => {
    test('should set and get a value from cache', async () => {
      const key = 'test:key'
      const value = { data: 'test data', number: 42 }
      
      await cacheService.set(key, value, 60)
      const retrieved = await cacheService.get(key)
      
      expect(retrieved).toEqual(value)
    })

    test('should return null for non-existent keys', async () => {
      const result = await cacheService.get('nonexistent:key')
      expect(result).toBeNull()
    })

    test('should delete a key from cache', async () => {
      const key = 'test:delete'
      const value = 'delete me'
      
      await cacheService.set(key, value, 60)
      expect(await cacheService.get(key)).toBe(value)
      
      await cacheService.del(key)
      expect(await cacheService.get(key)).toBeNull()
    })

    test('should check if key exists', async () => {
      const key = 'test:exists'
      const value = 'exists'
      
      expect(await cacheService.exists(key)).toBe(false)
      
      await cacheService.set(key, value, 60)
      expect(await cacheService.exists(key)).toBe(true)
      
      await cacheService.del(key)
      expect(await cacheService.exists(key)).toBe(false)
    })
  })

  describe('Pattern-based Operations', () => {
    test('should delete keys matching a pattern', async () => {
      await cacheService.set('trips:1:details', { id: '1' }, 60)
      await cacheService.set('trips:2:details', { id: '2' }, 60)
      await cacheService.set('users:1:trips', { trips: [] }, 60)
      
      await cacheService.delPattern('trips:*:details')
      
      expect(await cacheService.get('trips:1:details')).toBeNull()
      expect(await cacheService.get('trips:2:details')).toBeNull()
      expect(await cacheService.get('users:1:trips')).not.toBeNull()
    })
  })

  describe('Cache Key Generators', () => {
    test('should generate correct trip list key', () => {
      const userId = 'user123'
      const filters = {
        status: 'CONFIRMED',
        search: 'vacation',
        page: 1,
        limit: 10
      }
      
      const key = cacheService.getTripListKey(userId, filters)
      expect(key).toContain(`${CACHE_CONFIG.TRIP_LIST.prefix}:${userId}:`)
      expect(key).toContain('eyJzdGF0dXMiOiJDT05GSVJNR') // base64 encoded filters
    })

    test('should generate correct trip details key', () => {
      const tripId = 'trip123'
      const userId = 'user456'
      
      const keyWithUser = cacheService.getTripDetailsKey(tripId, userId)
      const keyWithoutUser = cacheService.getTripDetailsKey(tripId)
      
      expect(keyWithUser).toBe(`${CACHE_CONFIG.TRIP_DETAILS.prefix}:${tripId}:${userId}`)
      expect(keyWithoutUser).toBe(`${CACHE_CONFIG.TRIP_DETAILS.prefix}:${tripId}`)
    })

    test('should generate correct search key', () => {
      const query = 'beach vacation'
      const userId = 'user789'
      
      const key = cacheService.getSearchKey(query, userId)
      expect(key).toContain(`${CACHE_CONFIG.SEARCH_RESULTS.prefix}:${userId}:`)
      expect(key).toContain('YmVhY2ggdmFjYXRpb24=') // base64 encoded query
    })
  })

  describe('Cache Invalidation', () => {
    beforeEach(async () => {
      // Set up test data
      await cacheService.set('trips:details:trip123', { id: 'trip123' }, 300)
      await cacheService.set('trips:participants:trip123', [{ id: 'user1' }], 300)
      await cacheService.set('trips:stats:trip123', { cost: 1000 }, 300)
      await cacheService.set('trips:list:user1:all', [{ id: 'trip123' }], 300)
      await cacheService.set('users:trips:user1', [{ id: 'trip123' }], 300)
      await cacheService.set('search:trips:user1:beach', [{ id: 'trip123' }], 300)
    })

    test('should invalidate all trip-related caches', async () => {
      await cacheService.invalidateTripCache('trip123')
      
      // Trip-specific caches should be cleared
      expect(await cacheService.get('trips:details:trip123')).toBeNull()
      expect(await cacheService.get('trips:participants:trip123')).toBeNull()
      expect(await cacheService.get('trips:stats:trip123')).toBeNull()
      expect(await cacheService.get('trips:list:user1:all')).toBeNull()
      expect(await cacheService.get('users:trips:user1')).toBeNull()
      expect(await cacheService.get('search:trips:user1:beach')).toBeNull()
    })

    test('should invalidate user-specific caches', async () => {
      await cacheService.invalidateUserCache('user1')
      
      // User-specific caches should be cleared
      expect(await cacheService.get('trips:list:user1:all')).toBeNull()
      expect(await cacheService.get('users:trips:user1')).toBeNull()
      expect(await cacheService.get('search:trips:user1:beach')).toBeNull()
      
      // Trip-specific caches should remain
      expect(await cacheService.get('trips:details:trip123')).not.toBeNull()
    })
  })

  describe('Cache Metrics', () => {
    test('should track cache hits and misses', async () => {
      // Reset metrics
      cacheService.resetMetrics()
      
      // Cache miss
      await cacheService.get('nonexistent')
      
      // Cache set
      await cacheService.set('test', 'value', 60)
      
      // Cache hit
      await cacheService.get('test')
      
      const metrics = cacheService.getMetrics()
      expect(metrics.hits).toBe(1)
      expect(metrics.misses).toBe(1)
      expect(metrics.sets).toBe(1)
      expect(metrics.hitRate).toBe('50.00%')
    })

    test('should track cache operations', async () => {
      cacheService.resetMetrics()
      
      await cacheService.set('key1', 'value1', 60)
      await cacheService.set('key2', 'value2', 60)
      await cacheService.del('key1')
      
      const metrics = cacheService.getMetrics()
      expect(metrics.sets).toBe(2)
      expect(metrics.deletes).toBe(1)
    })

    test('should reset metrics', () => {
      // Generate some metrics
      cacheService.get('test')
      cacheService.set('test', 'value', 60)
      
      // Verify metrics exist
      let metrics = cacheService.getMetrics()
      expect(metrics.misses).toBeGreaterThan(0)
      expect(metrics.sets).toBeGreaterThan(0)
      
      // Reset and verify
      cacheService.resetMetrics()
      metrics = cacheService.getMetrics()
      expect(metrics.hits).toBe(0)
      expect(metrics.misses).toBe(0)
      expect(metrics.sets).toBe(0)
      expect(metrics.deletes).toBe(0)
    })
  })

  describe('In-Memory Fallback', () => {
    let cacheServiceWithoutRedis: CacheService

    beforeEach(() => {
      // Mock Redis as unavailable
      jest.doMock('@/config/redis', () => ({
        getRedisClient: () => null,
        isRedisAvailable: () => false,
      }))
      
      cacheServiceWithoutRedis = new CacheService()
    })

    afterEach(() => {
      cacheServiceWithoutRedis.destroy()
      jest.clearAllMocks()
    })

    test('should use in-memory cache when Redis is unavailable', async () => {
      const key = 'memory:test'
      const value = 'in memory value'
      
      await cacheServiceWithoutRedis.set(key, value, 60)
      const retrieved = await cacheServiceWithoutRedis.get(key)
      
      expect(retrieved).toBe(value)
    })

    test('should handle pattern deletion with in-memory cache', async () => {
      await cacheServiceWithoutRedis.set('test:1', 'value1', 60)
      await cacheServiceWithoutRedis.set('test:2', 'value2', 60)
      await cacheServiceWithoutRedis.set('other:1', 'value3', 60)
      
      await cacheServiceWithoutRedis.delPattern('test:*')
      
      expect(await cacheServiceWithoutRedis.get('test:1')).toBeNull()
      expect(await cacheServiceWithoutRedis.get('test:2')).toBeNull()
      expect(await cacheServiceWithoutRedis.get('other:1')).toBe('value3')
    })
  })

  describe('Cache Configuration', () => {
    test('should have correct TTL values for different cache types', () => {
      expect(CACHE_CONFIG.TRIP_LIST.ttl).toBe(300) // 5 minutes
      expect(CACHE_CONFIG.TRIP_DETAILS.ttl).toBe(900) // 15 minutes
      expect(CACHE_CONFIG.TRIP_PARTICIPANTS.ttl).toBe(600) // 10 minutes
      expect(CACHE_CONFIG.TRIP_STATISTICS.ttl).toBe(1800) // 30 minutes
      expect(CACHE_CONFIG.SEARCH_RESULTS.ttl).toBe(120) // 2 minutes
    })

    test('should have appropriate cache prefixes', () => {
      expect(CACHE_CONFIG.TRIP_LIST.prefix).toBe('trips:list')
      expect(CACHE_CONFIG.TRIP_DETAILS.prefix).toBe('trips:details')
      expect(CACHE_CONFIG.TRIP_PARTICIPANTS.prefix).toBe('trips:participants')
      expect(CACHE_CONFIG.TRIP_STATISTICS.prefix).toBe('trips:stats')
      expect(CACHE_CONFIG.USER_TRIPS.prefix).toBe('users:trips')
      expect(CACHE_CONFIG.SEARCH_RESULTS.prefix).toBe('search:trips')
    })
  })

  describe('Error Handling', () => {
    test('should handle cache errors gracefully', async () => {
      // This test would require mocking Redis to throw errors
      // For now, just verify the service doesn't crash
      const key = 'error:test'
      const value = 'test value'
      
      // Should not throw
      await expect(cacheService.set(key, value, 60)).resolves.not.toThrow()
      await expect(cacheService.get(key)).resolves.not.toThrow()
      await expect(cacheService.del(key)).resolves.not.toThrow()
    })
  })

  describe('Cache Warming Indicators', () => {
    test('should have correct cache warming thresholds', () => {
      expect(CACHE_CONFIG.TRIP_LIST.warmpTime).toBe(60) // 1 minute before expiration
      expect(CACHE_CONFIG.TRIP_DETAILS.warmpTime).toBe(180) // 3 minutes before expiration
      expect(CACHE_CONFIG.SEARCH_RESULTS.warmpTime).toBe(30) // 30 seconds before expiration
    })

    test('cache warming threshold should be less than TTL', () => {
      Object.values(CACHE_CONFIG).forEach(config => {
        expect(config.warmpTime).toBeLessThan(config.ttl)
      })
    })
  })
})