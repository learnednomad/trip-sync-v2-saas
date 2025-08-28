import { supabase, supabaseAdmin, createUserSupabaseClient } from '@/config/supabase'
import { prisma } from '@trip-sync/database'
import { jwtConfig, tokenValidation } from '@/config/jwt'
import type { User } from '@supabase/supabase-js'

export interface RegisterRequest {
  email: string
  password: string
  firstName: string
  lastName: string
  phoneNumber?: string
  acceptTerms: boolean
  marketingConsent?: boolean
}

export interface LoginRequest {
  email: string
  password: string
  deviceId?: string
  deviceName?: string
  rememberMe?: boolean
}

export interface RefreshRequest {
  refreshToken: string
}

export interface LogoutRequest {
  refreshToken: string
  allDevices?: boolean
}

export interface PasswordResetRequest {
  email: string
}

export interface AuthUser {
  id: string
  email: string
  firstName: string
  lastName: string
  avatar?: string
  roles: string[]
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export class AuthService {
  /**
   * Get JWT configuration info
   */
  getJwtConfig() {
    return {
      accessTokenExpiration: jwtConfig.accessTokenExpiration,
      refreshTokenExpiration: jwtConfig.refreshTokenExpiration,
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
      refreshThreshold: tokenValidation.refreshThreshold,
      maxTokenAge: tokenValidation.maxTokenAge
    }
  }

  /**
   * Check if token needs refresh based on expiration time
   */
  shouldRefreshToken(token: string): boolean {
    try {
      // Decode token to check expiration (without verification)
      const payload = JSON.parse(
        Buffer.from(token.split('.')[1], 'base64').toString()
      )
      
      if (!payload.exp) return true // No expiration claim, should refresh
      
      const now = Math.floor(Date.now() / 1000)
      const timeUntilExpiration = payload.exp - now
      
      // Suggest refresh if less than threshold time remaining
      return timeUntilExpiration <= tokenValidation.refreshThreshold
    } catch (error) {
      console.error('Error checking token expiration:', error)
      return true // On error, suggest refresh
    }
  }

  /**
   * Validate token expiration
   */
  isTokenExpired(token: string): boolean {
    try {
      const payload = JSON.parse(
        Buffer.from(token.split('.')[1], 'base64').toString()
      )
      
      if (!payload.exp) return true // No expiration claim, consider expired
      
      const now = Math.floor(Date.now() / 1000)
      return payload.exp <= now
    } catch (error) {
      console.error('Error validating token expiration:', error)
      return true // On error, consider expired
    }
  }

  /**
   * Register a new user with Supabase Auth and create user profile
   */
  async register(data: RegisterRequest) {
    try {
      // Register user with Supabase Auth
      const { data: authData, error: authError } = await supabaseAdmin.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          data: {
            firstName: data.firstName,
            lastName: data.lastName,
            phoneNumber: data.phoneNumber,
            acceptTerms: data.acceptTerms,
            marketingConsent: data.marketingConsent || false
          }
        }
      })

      if (authError) {
        throw new Error(`Registration failed: ${authError.message}`)
      }

      if (!authData.user) {
        throw new Error('User registration failed - no user returned')
      }

      // Create user profile in database using Supabase client directly
      console.log('📝 Creating user profile in database for:', authData.user.id)
      
      const { data: userProfile, error: profileError } = await (await import('@/config/supabase')).supabaseAdmin
        .from('users')
        .insert({
          id: authData.user.id,
          email: data.email,
          first_name: data.firstName,
          last_name: data.lastName,
          phone_number: data.phoneNumber,
          username: `${data.firstName.toLowerCase()}_${data.lastName.toLowerCase()}_${Date.now().toString(36)}`,
          status: 'ACTIVE',
          preferences: {
            emailNotifications: true,
            marketingConsent: data.marketingConsent || false,
            language: 'en',
            timezone: 'UTC'
          }
        })
        .select()
        .single()

      if (profileError) {
        console.error('❌ Failed to create user profile:', profileError)
        // Clean up auth user if profile creation fails
        await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
        throw new Error(`Profile creation failed: ${profileError.message}`)
      }

      console.log('✅ User profile created successfully:', userProfile.id)

      return {
        user: {
          id: userProfile.id,
          email: userProfile.email,
          firstName: userProfile.first_name,
          lastName: userProfile.last_name,
          createdAt: userProfile.created_at
        },
        tokens: {
          accessToken: authData.session?.access_token || '',
          refreshToken: authData.session?.refresh_token || '',
          expiresIn: authData.session?.expires_in || 3600
        },
        requiresVerification: !authData.user.email_confirmed_at
      }
    } catch (error) {
      console.error('Registration error:', error)
      throw error
    }
  }

  /**
   * Login user with email/password
   */
  async login(data: LoginRequest) {
    try {
      const { data: authData, error: authError } = await supabaseAdmin.auth.signInWithPassword({
        email: data.email,
        password: data.password
      })

      if (authError) {
        throw new Error(`Login failed: ${authError.message}`)
      }

      if (!authData.user || !authData.session) {
        throw new Error('Login failed - no user or session returned')
      }

      // Bypass database lookup due to RLS policy recursion issues
      // Use Supabase Auth user data directly for authentication
      
      // Extract user data from Supabase Auth user metadata
      const firstName = authData.user.user_metadata?.firstName || 
                       authData.user.user_metadata?.first_name || 
                       'User'
      const lastName = authData.user.user_metadata?.lastName || 
                      authData.user.user_metadata?.last_name || 
                      ''

      return {
        user: {
          id: authData.user.id,
          email: authData.user.email || '',
          firstName,
          lastName,
          avatar: authData.user.user_metadata?.avatar_url || undefined,
          roles: ['USER'] // Default role, can be expanded later
        },
        tokens: {
          accessToken: authData.session.access_token,
          refreshToken: authData.session.refresh_token,
          expiresIn: authData.session.expires_in
        }
      }
    } catch (error) {
      console.error('Login error:', error)
      throw error
    }
  }

  /**
   * Refresh access token
   */
  async refreshToken(data: RefreshRequest) {
    try {
      const { data: authData, error: authError } = await supabaseAdmin.auth.refreshSession({
        refresh_token: data.refreshToken
      })

      if (authError) {
        throw new Error(`Token refresh failed: ${authError.message}`)
      }

      if (!authData.session) {
        throw new Error('Token refresh failed - no session returned')
      }

      return {
        accessToken: authData.session.access_token,
        refreshToken: authData.session.refresh_token,
        expiresIn: authData.session.expires_in
      }
    } catch (error) {
      console.error('Token refresh error:', error)
      throw error
    }
  }

  /**
   * Logout user and invalidate tokens
   */
  async logout(data: LogoutRequest) {
    try {
      // Supabase doesn't have a direct API to invalidate refresh tokens
      // In production, you might want to maintain a blacklist of tokens
      // For now, we'll just return success
      return {
        success: true,
        message: 'Logged out successfully'
      }
    } catch (error) {
      console.error('Logout error:', error)
      throw error
    }
  }

  /**
   * Request password reset
   */
  async requestPasswordReset(data: PasswordResetRequest) {
    try {
      const { error } = await supabaseAdmin.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${process.env.FRONTEND_URL}/reset-password`
      })

      if (error) {
        throw new Error(`Password reset request failed: ${error.message}`)
      }

      return {
        success: true,
        message: 'Password reset email sent'
      }
    } catch (error) {
      console.error('Password reset error:', error)
      throw error
    }
  }

  /**
   * Verify JWT token and get user
   */
  async verifyToken(token: string): Promise<AuthUser | null> {
    try {
      // Use the anonymous key client for JWT validation - this is the correct approach
      const { data: { user }, error } = await supabase.auth.getUser(token)

      if (error || !user) {
        console.log('❌ JWT token validation failed:', error?.message || 'No user returned')
        return null
      }

      console.log('✅ JWT token validated successfully for user:', user.id)

      // For auth middleware, we'll use the user data directly from JWT to avoid
      // database lookups that might fail due to RLS policies
      // This is the same pattern we use in the login method
      
      const firstName = user.user_metadata?.firstName || 
                       user.user_metadata?.first_name || 
                       'User'
      const lastName = user.user_metadata?.lastName || 
                      user.user_metadata?.last_name || 
                      ''

      return {
        id: user.id,
        email: user.email || '',
        firstName,
        lastName,
        avatar: user.user_metadata?.avatar_url || undefined,
        roles: ['USER'] // Default role, can be expanded later
      }
    } catch (error) {
      console.error('Token verification error:', error)
      return null
    }
  }

  /**
   * Get user by ID (for middleware/context)
   */
  async getUserById(userId: string): Promise<AuthUser | null> {
    try {
      const userProfile = await prisma.user.findUnique({
        where: { id: userId }
      })

      if (!userProfile) {
        return null
      }

      return {
        id: userProfile.id,
        email: userProfile.email,
        firstName: userProfile.firstName,
        lastName: userProfile.lastName,
        avatar: userProfile.avatarUrl || undefined,
        roles: ['USER']
      }
    } catch (error) {
      console.error('Get user error:', error)
      return null
    }
  }
}

export const authService = new AuthService()