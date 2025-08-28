import { createClient } from '@supabase/supabase-js'
import { env } from './env'

// Create Supabase client for server-side operations with anonymous key
// This client is used for JWT token validation from client apps
export const supabase = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_ANON_KEY, // Use anonymous key for JWT validation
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
    // Use the anonymous client for JWT token validation - this is the correct approach
    const { data: { user }, error } = await supabase.auth.getUser(token)
    
    if (error) {
      console.log('❌ JWT verification failed:', error.message)
      throw new Error(`Token verification failed: ${error.message}`)
    }
    
    if (!user) {
      console.log('❌ JWT verification failed: No user returned')
      return null
    }
    
    console.log('✅ JWT verification successful for user:', user.id)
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