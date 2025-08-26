import type { Context, Next } from 'hono'
import { resilientAuthService, type AuthUser } from '@/services/auth-resilient'

// Extend Hono context to include user
declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser
  }
}

/**
 * Authentication middleware - verify JWT token
 */
export async function authMiddleware(c: Context, next: Next) {
  try {
    const authHeader = c.req.header('Authorization')
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Missing or invalid authorization header',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    const token = authHeader.substring(7) // Remove 'Bearer ' prefix

    const user = await resilientAuthService.verifyToken(token)
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid or expired token',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // Add user to context
    c.set('user', user)
    
    await next()
  } catch (error) {
    console.error('Authentication middleware error:', error)
    return c.json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Authentication error',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
}

/**
 * Optional authentication middleware - does not require auth but adds user if present
 */
export async function optionalAuthMiddleware(c: Context, next: Next) {
  try {
    const authHeader = c.req.header('Authorization')
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7)
      const user = await resilientAuthService.verifyToken(token)
      
      if (user) {
        c.set('user', user)
      }
    }
    
    await next()
  } catch (error) {
    console.error('Optional authentication middleware error:', error)
    // Don't fail the request, just continue without user
    await next()
  }
}

/**
 * Get current user from context (helper function)
 */
export function getCurrentUser(c: Context): AuthUser | undefined {
  return c.get('user')
}

/**
 * Require user to be authenticated (helper function)
 */
export function requireAuth(c: Context): AuthUser {
  const user = c.get('user')
  if (!user) {
    throw new Error('Authentication required')
  }
  return user
}