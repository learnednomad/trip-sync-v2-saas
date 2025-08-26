import type { Context, Next } from 'hono'
import { env } from '@/config/env'

// Rate limiting store - In production, use Redis
interface RateLimitEntry {
  count: number
  resetTime: number
}

const rateLimitStore = new Map<string, RateLimitEntry>()

/**
 * Security headers middleware
 */
export async function securityHeaders(c: Context, next: Next) {
  // Set security headers
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('X-XSS-Protection', '1; mode=block')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()')
  
  // Content Security Policy
  c.header('Content-Security-Policy', 
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline'; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: https:; " +
    "connect-src 'self'; " +
    "font-src 'self'; " +
    "object-src 'none'; " +
    "media-src 'self'; " +
    "frame-src 'none';"
  )

  // HSTS for HTTPS in production
  if (env.NODE_ENV === 'production') {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')
  }

  await next()
}

/**
 * Request ID middleware for tracing
 */
export async function requestId(c: Context, next: Next) {
  const id = crypto.randomUUID()
  c.set('requestId', id)
  c.header('X-Request-ID', id)
  await next()
}

/**
 * Rate limiting middleware - Basic implementation
 * In production, use Redis-based distributed rate limiting
 */
export function rateLimit(options: {
  windowMs: number
  maxRequests: number
  skipSuccessfulRequests?: boolean
}) {
  return async (c: Context, next: Next) => {
    const key = getClientKey(c)
    const now = Date.now()
    
    // Clean expired entries
    cleanExpiredEntries(now)
    
    const entry = rateLimitStore.get(key)
    
    if (!entry || now > entry.resetTime) {
      // First request or window expired
      rateLimitStore.set(key, {
        count: 1,
        resetTime: now + options.windowMs
      })
    } else if (entry.count >= options.maxRequests) {
      // Rate limit exceeded
      return c.json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Too many requests. Limit: ${options.maxRequests} per ${options.windowMs}ms`,
          timestamp: new Date().toISOString(),
          path: c.req.url,
          retryAfter: Math.ceil((entry.resetTime - now) / 1000)
        }
      }, 429)
    } else {
      // Increment counter
      entry.count++
    }

    // Add rate limit headers
    const remaining = Math.max(0, options.maxRequests - (rateLimitStore.get(key)?.count || 0))
    const resetTime = Math.ceil((rateLimitStore.get(key)?.resetTime || now) / 1000)
    
    c.header('X-RateLimit-Limit', options.maxRequests.toString())
    c.header('X-RateLimit-Remaining', remaining.toString())
    c.header('X-RateLimit-Reset', resetTime.toString())

    await next()
  }
}

/**
 * Authentication rate limiting - stricter limits for auth endpoints
 */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 10, // 10 attempts per 15 minutes
  skipSuccessfulRequests: true
})

/**
 * General API rate limiting
 */
export const apiRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000, // 15 minutes default
  maxRequests: env.RATE_LIMIT_MAX_REQUESTS || 100 // 100 requests per window default
})

/**
 * Circuit breaker pattern for external service dependencies
 */
interface CircuitBreakerState {
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN'
  failureCount: number
  nextAttempt: number
  lastFailureTime: number
}

const circuitBreakers = new Map<string, CircuitBreakerState>()

export function createCircuitBreaker(
  serviceName: string,
  options: {
    failureThreshold: number
    recoveryTimeoutMs: number
    monitoringPeriodMs: number
  }
) {
  return {
    async execute<T>(operation: () => Promise<T>): Promise<T> {
      const breaker = getOrCreateBreakerState(serviceName, options)
      
      // Check if circuit is open
      if (breaker.state === 'OPEN') {
        if (Date.now() < breaker.nextAttempt) {
          throw new Error(`Circuit breaker OPEN for ${serviceName}. Next attempt in ${Math.ceil((breaker.nextAttempt - Date.now()) / 1000)}s`)
        }
        // Transition to half-open
        breaker.state = 'HALF_OPEN'
      }
      
      try {
        const result = await operation()
        
        // Success - reset or keep closed
        if (breaker.state === 'HALF_OPEN') {
          breaker.state = 'CLOSED'
          breaker.failureCount = 0
        }
        
        return result
      } catch (error) {
        breaker.failureCount++
        breaker.lastFailureTime = Date.now()
        
        // Check if threshold exceeded
        if (breaker.failureCount >= options.failureThreshold) {
          breaker.state = 'OPEN'
          breaker.nextAttempt = Date.now() + options.recoveryTimeoutMs
        }
        
        throw error
      }
    },
    
    getState(): CircuitBreakerState {
      return getOrCreateBreakerState(serviceName, options)
    }
  }
}

/**
 * Device fingerprinting middleware for enhanced security
 */
export async function deviceFingerprint(c: Context, next: Next) {
  const userAgent = c.req.header('User-Agent') || 'unknown'
  const acceptLanguage = c.req.header('Accept-Language') || 'unknown'
  const acceptEncoding = c.req.header('Accept-Encoding') || 'unknown'
  const ip = getClientIP(c)
  
  // Create a simple fingerprint hash
  const fingerprintData = `${userAgent}:${acceptLanguage}:${acceptEncoding}:${ip}`
  const fingerprint = await hashString(fingerprintData)
  
  c.set('deviceFingerprint', fingerprint)
  
  await next()
}

/**
 * Security event logging middleware
 */
export async function securityEventLogger(c: Context, next: Next) {
  const startTime = Date.now()
  const requestId = c.get('requestId') || 'unknown'
  const ip = getClientIP(c)
  const userAgent = c.req.header('User-Agent') || 'unknown'
  const path = c.req.path
  const method = c.req.method
  
  try {
    await next()
    
    // Log successful auth events
    if (path.startsWith('/api/v2/auth/') && c.res.status === 200) {
      console.log(JSON.stringify({
        event: 'AUTH_SUCCESS',
        requestId,
        ip,
        userAgent,
        path,
        method,
        timestamp: new Date().toISOString(),
        duration: Date.now() - startTime
      }))
    }
  } catch (error) {
    // Log security events
    if (path.startsWith('/api/v2/auth/')) {
      console.error(JSON.stringify({
        event: 'AUTH_FAILURE',
        requestId,
        ip,
        userAgent,
        path,
        method,
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
        duration: Date.now() - startTime
      }))
    }
    throw error
  }
}

// Helper functions

function getClientKey(c: Context): string {
  // In production, consider using a more sophisticated key
  return getClientIP(c)
}

function getClientIP(c: Context): string {
  return c.req.header('CF-Connecting-IP') || // Cloudflare
         c.req.header('X-Forwarded-For')?.split(',')[0] ||
         c.req.header('X-Real-IP') ||
         'unknown'
}

function cleanExpiredEntries(now: number) {
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now > entry.resetTime) {
      rateLimitStore.delete(key)
    }
  }
}

function getOrCreateBreakerState(
  serviceName: string, 
  options: { failureThreshold: number; recoveryTimeoutMs: number; monitoringPeriodMs: number }
): CircuitBreakerState {
  if (!circuitBreakers.has(serviceName)) {
    circuitBreakers.set(serviceName, {
      state: 'CLOSED',
      failureCount: 0,
      nextAttempt: 0,
      lastFailureTime: 0
    })
  }
  return circuitBreakers.get(serviceName)!
}

async function hashString(input: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(input)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}