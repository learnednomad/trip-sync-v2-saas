import { config } from 'dotenv'
import { z } from 'zod'

// Load environment variables from .env file
config()

// Environment validation schema
const envSchema = z.object({
  // App Configuration
  NODE_ENV: z.enum(['development', 'staging', 'production', 'test']).default('development'),
  PORT: z.string().transform((val) => parseInt(val, 10)).default('3000'),

  // Database Configuration
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid URL'),
  DIRECT_URL: z.string().url('DIRECT_URL must be a valid URL'),

  // Supabase Configuration
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_ANON_KEY: z.string().min(1, 'SUPABASE_ANON_KEY is required'),
  SUPABASE_SERVICE_KEY: z.string().min(1, 'SUPABASE_SERVICE_KEY is required'),

  // JWT Configuration
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_ACCESS_EXPIRATION: z.string().default('3600'), // 1 hour in seconds
  JWT_REFRESH_EXPIRATION: z.string().default('604800'), // 7 days in seconds
  JWT_ISSUER: z.string().default('trip-sync-api'),
  JWT_AUDIENCE: z.string().default('trip-sync-mobile'),

  // CORS Configuration
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.string().transform((val) => parseInt(val, 10)).default('900000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().transform((val) => parseInt(val, 10)).default('100'),

  // Optional: Redis Configuration
  REDIS_URL: z.string().optional(),

  // Optional: Auth0 Configuration (for migration support)
  AUTH0_DOMAIN: z.string().optional(),
  AUTH0_CLIENT_ID: z.string().optional(),
  AUTH0_CLIENT_SECRET: z.string().optional(),
})

// Parse and validate environment variables
function validateEnv() {
  try {
    return envSchema.parse(process.env)
  } catch (error) {
    if (error instanceof z.ZodError) {
      const missingVars = error.errors.map(
        (err) => `${err.path.join('.')}: ${err.message}`
      )
      
      console.error('❌ Environment validation failed:')
      console.error(missingVars.join('\n'))
      console.error('\n💡 Please check your .env file and ensure all required variables are set.')
      
      process.exit(1)
    }
    throw error
  }
}

// Export validated environment configuration
export const env = validateEnv()

// Export types
export type Environment = z.infer<typeof envSchema>

// Utility functions
export const isDevelopment = env.NODE_ENV === 'development'
export const isProduction = env.NODE_ENV === 'production'
export const isStaging = env.NODE_ENV === 'staging'

// CORS origins as array
export const allowedOrigins = env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim())

// Console log environment info in development
if (isDevelopment) {
  console.log('🔧 Environment Configuration:')
  console.log(`   • NODE_ENV: ${env.NODE_ENV}`)
  console.log(`   • PORT: ${env.PORT}`)
  console.log(`   • Database: ${env.DATABASE_URL.split('@')[1] || 'configured'}`)
  console.log(`   • Supabase: ${new URL(env.SUPABASE_URL).hostname}`)
  console.log(`   • Allowed Origins: ${allowedOrigins.join(', ')}`)
}