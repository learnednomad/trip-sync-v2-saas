import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { resilientAuthService } from '@/services/auth-resilient'
import { auth0MigrationService } from '@/services/auth0-migration'
import { authMiddleware, getCurrentUser } from '@/middleware/auth'
import { authRateLimit } from '@/middleware/security'

const auth = new Hono()

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  phoneNumber: z.string().optional(),
  acceptTerms: z.boolean().refine(val => val === true, 'Terms must be accepted'),
  marketingConsent: z.boolean().optional()
})

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
  deviceId: z.string().optional(),
  deviceName: z.string().optional(),
  rememberMe: z.boolean().optional()
})

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required')
})

const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
  allDevices: z.boolean().optional()
})

const passwordResetSchema = z.object({
  email: z.string().email('Invalid email address')
})

const auth0MigrationSchema = z.object({
  auth0Token: z.string().min(1, 'Auth0 token is required'),
  deviceId: z.string().optional(),
  deviceName: z.string().optional()
})

const migrationStatusSchema = z.object({
  auth0Id: z.string().min(1, 'Auth0 ID is required')
})

// POST /auth/register
auth.post('/register', authRateLimit, zValidator('json', registerSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await resilientAuthService.register(data)
    
    return c.json({
      success: true,
      data: result
    }, 201)
  } catch (error) {
    console.error('Registration endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Registration failed'
    const isValidationError = message.includes('already exists') || message.includes('invalid')
    
    return c.json({
      success: false,
      error: {
        code: isValidationError ? 'VALIDATION_ERROR' : 'REGISTRATION_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, isValidationError ? 400 : 500)
  }
})

// POST /auth/login
auth.post('/login', authRateLimit, zValidator('json', loginSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await resilientAuthService.login(data)
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Login endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Login failed'
    const isAuthError = message.includes('Invalid') || message.includes('wrong')
    
    return c.json({
      success: false,
      error: {
        code: isAuthError ? 'INVALID_CREDENTIALS' : 'LOGIN_FAILED',
        message: isAuthError ? 'Invalid email or password' : message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, isAuthError ? 401 : 500)
  }
})

// POST /auth/refresh
auth.post('/refresh', authRateLimit, zValidator('json', refreshSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await resilientAuthService.refreshToken(data)
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Token refresh endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Token refresh failed'
    
    return c.json({
      success: false,
      error: {
        code: 'TOKEN_REFRESH_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 401)
  }
})

// POST /auth/logout
auth.post('/logout', authRateLimit, zValidator('json', logoutSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await resilientAuthService.logout(data)
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Logout endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Logout failed'
    
    return c.json({
      success: false,
      error: {
        code: 'LOGOUT_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /auth/password/reset
auth.post('/password/reset', authRateLimit, zValidator('json', passwordResetSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await resilientAuthService.requestPasswordReset(data)
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Password reset endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Password reset failed'
    
    return c.json({
      success: false,
      error: {
        code: 'PASSWORD_RESET_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// GET /auth/me - Get current user profile (protected route)
auth.get('/me', authMiddleware, async (c) => {
  try {
    const user = getCurrentUser(c)
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    return c.json({
      success: true,
      data: { user }
    })
  } catch (error) {
    console.error('Get user profile endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Failed to get user profile',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /auth/verify - Verify token (utility endpoint)
auth.post('/verify', zValidator('json', z.object({
  token: z.string().min(1, 'Token is required')
})), async (c) => {
  try {
    const { token } = c.req.valid('json')
    const user = await resilientAuthService.verifyToken(token)
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Token is invalid or expired',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    return c.json({
      success: true,
      data: {
        valid: true,
        user
      }
    })
  } catch (error) {
    console.error('Token verification endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'TOKEN_VERIFICATION_FAILED',
        message: 'Token verification failed',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /auth/migrate/auth0 - Migrate from Auth0 to Supabase
auth.post('/migrate/auth0', zValidator('json', auth0MigrationSchema), async (c) => {
  try {
    const data = c.req.valid('json')
    const result = await auth0MigrationService.migrateFromAuth0(data)
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Auth0 migration endpoint error:', error)
    
    const message = error instanceof Error ? error.message : 'Migration failed'
    
    return c.json({
      success: false,
      error: {
        code: 'MIGRATION_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 400)
  }
})

// GET /auth/migrate/status - Check migration readiness
auth.get('/migrate/status', async (c) => {
  try {
    const status = await auth0MigrationService.checkMigrationReadiness()
    
    return c.json({
      success: true,
      data: status
    })
  } catch (error) {
    console.error('Migration status endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'STATUS_CHECK_FAILED',
        message: 'Failed to check migration status',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /auth/migrate/check - Check specific user migration status
auth.post('/migrate/check', zValidator('json', migrationStatusSchema), async (c) => {
  try {
    const { auth0Id } = c.req.valid('json')
    const status = await auth0MigrationService.getMigrationStatus(auth0Id)
    
    return c.json({
      success: true,
      data: status
    })
  } catch (error) {
    console.error('User migration status check error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'USER_STATUS_CHECK_FAILED',
        message: 'Failed to check user migration status',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// GET /auth/config - Get JWT configuration (public endpoint for mobile app)
auth.get('/config', async (c) => {
  try {
    const config = resilientAuthService.getJwtConfig()
    
    return c.json({
      success: true,
      data: {
        tokenExpiration: {
          accessToken: config.accessTokenExpiration,
          refreshToken: config.refreshTokenExpiration,
          refreshThreshold: config.refreshThreshold
        },
        issuer: config.issuer,
        audience: config.audience,
        server: {
          environment: process.env.NODE_ENV,
          version: '2.0.0',
          timestamp: new Date().toISOString()
        }
      }
    })
  } catch (error) {
    console.error('JWT config endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'CONFIG_FETCH_FAILED',
        message: 'Failed to get JWT configuration',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /auth/token/check - Check token expiration status
auth.post('/token/check', zValidator('json', z.object({
  token: z.string().min(1, 'Token is required')
})), async (c) => {
  try {
    const { token } = c.req.valid('json')
    
    const isExpired = resilientAuthService.isTokenExpired(token)
    const shouldRefresh = resilientAuthService.shouldRefreshToken(token)
    
    return c.json({
      success: true,
      data: {
        valid: !isExpired,
        expired: isExpired,
        shouldRefresh: shouldRefresh,
        serverTime: new Date().toISOString()
      }
    })
  } catch (error) {
    console.error('Token check endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'TOKEN_CHECK_FAILED',
        message: 'Failed to check token status',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

export { auth }