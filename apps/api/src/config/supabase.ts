import { createClient } from '@supabase/supabase-js'
import { env } from './env'

// Create Supabase client for server-side operations
export const supabase = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    },
    global: {
      headers: {
        'User-Agent': 'TripSync-API/1.0.0'
      }
    }
  }
)

// Create Supabase admin client with service role
export const supabaseAdmin = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
)

// Create Supabase client for user-context operations
export const createUserSupabaseClient = (accessToken: string) => {
  return createClient(
    env.SUPABASE_URL,
    env.SUPABASE_ANON_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      },
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    }
  )
}

// Utility function to verify JWT token
export async function verifySupabaseJWT(token: string) {
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token)
    
    if (error) {
      throw new Error(`Token verification failed: ${error.message}`)
    }
    
    return user
  } catch (error) {
    console.error('JWT verification error:', error)
    return null
  }
}

// Test database connectivity
export async function testDatabaseConnection() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('count(*)')
      .limit(1)
    
    if (error) {
      throw error
    }
    
    console.log('✅ Database connection successful')
    return true
  } catch (error) {
    console.error('❌ Database connection failed:', error)
    return false
  }
}