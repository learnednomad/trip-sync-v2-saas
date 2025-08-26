import { env } from './env'

/**
 * JWT Configuration for Trip Sync API
 * 
 * This configuration works alongside Supabase Auth JWT tokens.
 * Supabase handles the primary JWT token generation and validation,
 * but we can use these settings for custom JWT operations if needed.
 */
export const jwtConfig = {
  // JWT Secret (used for custom JWT operations, if needed)
  secret: env.JWT_SECRET,
  
  // Token Expiration Settings
  accessTokenExpiration: parseInt(env.JWT_ACCESS_EXPIRATION, 10), // seconds
  refreshTokenExpiration: parseInt(env.JWT_REFRESH_EXPIRATION, 10), // seconds
  
  // Token Issuer and Audience
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
  
  // Algorithm used for signing (matches Supabase default)
  algorithm: 'HS256' as const,
  
  // Token options for jsonwebtoken library
  signOptions: {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    algorithm: 'HS256' as const,
    expiresIn: env.JWT_ACCESS_EXPIRATION + 's', // Convert to string format
  },
  
  // Verify options for jsonwebtoken library
  verifyOptions: {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    algorithms: ['HS256' as const],
  },
}

/**
 * Supabase JWT Configuration
 * 
 * These are the settings that Supabase uses for its JWT tokens.
 * We don't control these directly, but we can reference them for compatibility.
 */
export const supabaseJwtConfig = {
  // Supabase uses its own JWT secret (configured in Supabase dashboard)
  // We use SUPABASE_SERVICE_KEY for server-side operations
  
  // Default Supabase token expiration
  defaultExpiration: 3600, // 1 hour (matches our access token)
  
  // Supabase JWT algorithm
  algorithm: 'HS256' as const,
  
  // Supabase token refresh handling
  refreshTokenExpiration: 604800, // 7 days (matches our refresh token)
}

/**
 * Token Type Definitions
 */
export interface JwtPayload {
  sub: string // User ID
  email: string
  role?: string
  iat?: number
  exp?: number
  iss?: string
  aud?: string | string[]
}

export interface CustomJwtPayload extends JwtPayload {
  // Custom claims for Trip Sync
  userId: string
  roles: string[]
  permissions?: string[]
  sessionId?: string
  deviceId?: string
}

/**
 * Token Validation Rules
 */
export const tokenValidation = {
  // Maximum token age before requiring refresh (in seconds)
  maxTokenAge: jwtConfig.accessTokenExpiration,
  
  // Minimum time remaining before suggesting refresh (in seconds) 
  refreshThreshold: 300, // 5 minutes
  
  // Grace period for clock skew (in seconds)
  clockTolerance: 30,
  
  // Maximum number of refresh attempts
  maxRefreshAttempts: 3,
}

/**
 * Security Settings
 */
export const securityConfig = {
  // Rate limiting for token endpoints
  tokenRateLimit: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 attempts per window
    message: 'Too many token requests, please try again later',
  },
  
  // Password requirements (for custom auth, if needed)
  passwordRequirements: {
    minLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecialChars: true,
  },
  
  // Session security
  sessionConfig: {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    maxAge: jwtConfig.refreshTokenExpiration * 1000, // Convert to milliseconds
  },
}

/**
 * Development/Testing Utilities
 */
export const devConfig = {
  // In development, we might want longer-lived tokens for testing
  developmentTokenExpiration: env.NODE_ENV === 'development' ? 86400 : jwtConfig.accessTokenExpiration, // 24 hours in dev
  
  // Debug logging for JWT operations
  enableJwtDebugLogging: env.NODE_ENV === 'development',
  
  // Allow insecure operations in development (like HTTP cookies)
  allowInsecureInDev: env.NODE_ENV === 'development',
}

/**
 * Export default configuration
 */
export default {
  jwt: jwtConfig,
  supabase: supabaseJwtConfig,
  validation: tokenValidation,
  security: securityConfig,
  dev: devConfig,
}