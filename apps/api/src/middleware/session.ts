import type { Context, Next } from 'hono'
import { env } from '@/config/env'

/**
 * Session configuration interface
 */
interface SessionConfig {
  name: string
  secret: string
  maxAge: number
  httpOnly: boolean
  secure: boolean
  sameSite: 'strict' | 'lax' | 'none'
  domain?: string
  path: string
}

/**
 * Default session configuration
 */
const defaultSessionConfig: SessionConfig = {
  name: 'trip-sync-session',
  secret: env.JWT_SECRET,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
  httpOnly: true, // Prevent XSS access to cookie
  secure: env.NODE_ENV === 'production', // HTTPS only in production
  sameSite: 'strict', // CSRF protection
  path: '/',
}

/**
 * Session data interface
 */
interface SessionData {
  userId?: string
  deviceFingerprint?: string
  issuedAt: number
  lastActivity: number
  [key: string]: any
}

/**
 * Simple session store interface
 * In production, use Redis or another persistent store
 */
interface SessionStore {
  get(sessionId: string): Promise<SessionData | null>
  set(sessionId: string, data: SessionData, maxAge: number): Promise<void>
  destroy(sessionId: string): Promise<void>
  cleanup(): Promise<void>
}

/**
 * Memory session store (for development)
 * Replace with Redis in production
 */
class MemorySessionStore implements SessionStore {
  private sessions = new Map<string, { data: SessionData; expires: number }>()

  async get(sessionId: string): Promise<SessionData | null> {
    const session = this.sessions.get(sessionId)
    if (!session || session.expires < Date.now()) {
      if (session) {
        this.sessions.delete(sessionId)
      }
      return null
    }
    return session.data
  }

  async set(sessionId: string, data: SessionData, maxAge: number): Promise<void> {
    this.sessions.set(sessionId, {
      data,
      expires: Date.now() + maxAge
    })
  }

  async destroy(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId)
  }

  async cleanup(): Promise<void> {
    const now = Date.now()
    for (const [id, session] of this.sessions.entries()) {
      if (session.expires < now) {
        this.sessions.delete(id)
      }
    }
  }
}

// Session store instance
const sessionStore: SessionStore = new MemorySessionStore()

/**
 * Generate secure session ID
 */
async function generateSessionId(): Promise<string> {
  const array = new Uint8Array(32)
  crypto.getRandomValues(array)
  return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Parse cookie string
 */
function parseCookie(cookieString: string): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!cookieString) return cookies
  
  cookieString.split(';').forEach(cookie => {
    const [name, value] = cookie.trim().split('=')
    if (name && value) {
      cookies[name] = decodeURIComponent(value)
    }
  })
  
  return cookies
}

/**
 * Create session middleware
 */
export function createSessionMiddleware(config?: Partial<SessionConfig>) {
  const sessionConfig = { ...defaultSessionConfig, ...config }

  return async (c: Context, next: Next) => {
    // Parse cookies
    const cookieHeader = c.req.header('Cookie') || ''
    const cookies = parseCookie(cookieHeader)
    const sessionId = cookies[sessionConfig.name]

    let sessionData: SessionData | null = null

    // Load existing session
    if (sessionId) {
      try {
        sessionData = await sessionStore.get(sessionId)
        if (sessionData) {
          // Update last activity
          sessionData.lastActivity = Date.now()
          await sessionStore.set(sessionId, sessionData, sessionConfig.maxAge)
        }
      } catch (error) {
        console.error('Session load error:', error)
      }
    }

    // Add session to context
    c.set('session', sessionData)
    c.set('sessionId', sessionId)

    // Session helper methods
    c.set('createSession', async (data: Partial<SessionData>) => {
      const newSessionId = await generateSessionId()
      const newSessionData: SessionData = {
        ...data,
        issuedAt: Date.now(),
        lastActivity: Date.now()
      }

      await sessionStore.set(newSessionId, newSessionData, sessionConfig.maxAge)

      // Set secure cookie
      const cookieValue = `${sessionConfig.name}=${newSessionId}; ` +
        `Max-Age=${Math.floor(sessionConfig.maxAge / 1000)}; ` +
        `Path=${sessionConfig.path}; ` +
        `SameSite=${sessionConfig.sameSite}; ` +
        `${sessionConfig.httpOnly ? 'HttpOnly; ' : ''}` +
        `${sessionConfig.secure ? 'Secure; ' : ''}` +
        `${sessionConfig.domain ? `Domain=${sessionConfig.domain}; ` : ''}`

      c.header('Set-Cookie', cookieValue)
      c.set('session', newSessionData)
      c.set('sessionId', newSessionId)

      return newSessionId
    })

    c.set('updateSession', async (data: Partial<SessionData>) => {
      if (!sessionId || !sessionData) {
        throw new Error('No active session to update')
      }

      const updatedData = {
        ...sessionData,
        ...data,
        lastActivity: Date.now()
      }

      await sessionStore.set(sessionId, updatedData, sessionConfig.maxAge)
      c.set('session', updatedData)
    })

    c.set('destroySession', async () => {
      if (sessionId) {
        await sessionStore.destroy(sessionId)
      }

      // Clear cookie
      const clearCookie = `${sessionConfig.name}=; ` +
        `Max-Age=0; ` +
        `Path=${sessionConfig.path}; ` +
        `SameSite=${sessionConfig.sameSite}; ` +
        `${sessionConfig.httpOnly ? 'HttpOnly; ' : ''}` +
        `${sessionConfig.secure ? 'Secure; ' : ''}`

      c.header('Set-Cookie', clearCookie)
      c.set('session', null)
      c.set('sessionId', null)
    })

    await next()
  }
}

/**
 * Session validation middleware
 * Checks device fingerprint and other security attributes
 */
export async function validateSession(c: Context, next: Next) {
  const session = c.get('session') as SessionData | null
  const deviceFingerprint = c.get('deviceFingerprint') as string

  if (session) {
    // Check device fingerprint consistency
    if (session.deviceFingerprint && deviceFingerprint && 
        session.deviceFingerprint !== deviceFingerprint) {
      console.warn('Device fingerprint mismatch detected', {
        sessionId: c.get('sessionId'),
        expected: session.deviceFingerprint,
        actual: deviceFingerprint
      })

      // Destroy potentially compromised session
      const destroySession = c.get('destroySession') as () => Promise<void>
      await destroySession()

      return c.json({
        success: false,
        error: {
          code: 'SESSION_INVALID',
          message: 'Session validation failed',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // Check session age (additional security layer)
    const maxSessionAge = 30 * 24 * 60 * 60 * 1000 // 30 days
    if (Date.now() - session.issuedAt > maxSessionAge) {
      const destroySession = c.get('destroySession') as () => Promise<void>
      await destroySession()

      return c.json({
        success: false,
        error: {
          code: 'SESSION_EXPIRED',
          message: 'Session expired due to age',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }
  }

  await next()
}

/**
 * Session cleanup job - run periodically
 */
export async function cleanupSessions() {
  try {
    await sessionStore.cleanup()
  } catch (error) {
    console.error('Session cleanup error:', error)
  }
}

// Export session store for admin endpoints
export { sessionStore }

// Extend Context type for session methods
declare module 'hono' {
  interface ContextVariableMap {
    session: SessionData | null
    sessionId: string | null
    createSession: (data: Partial<SessionData>) => Promise<string>
    updateSession: (data: Partial<SessionData>) => Promise<void>
    destroySession: () => Promise<void>
    deviceFingerprint: string
  }
}