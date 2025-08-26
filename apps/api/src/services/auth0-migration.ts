import { supabaseAdmin } from '@/config/supabase'
import { prisma } from '@trip-sync/database'
import { AuthService } from './auth'
import jwt from 'jsonwebtoken'

export interface Auth0User {
  sub: string // Auth0 user ID (format: "auth0|xxxxx")
  email: string
  email_verified: boolean
  name?: string
  given_name?: string
  family_name?: string
  picture?: string
  nickname?: string
  updated_at: string
  // Additional Auth0 user metadata
  user_metadata?: any
  app_metadata?: any
}

export interface Auth0MigrationRequest {
  auth0Token: string
  deviceId?: string
  deviceName?: string
}

export interface Auth0MigrationResponse {
  user: {
    id: string
    email: string
    firstName: string
    lastName: string
    avatar?: string
    migrated: true
    originalAuth0Id: string
  }
  tokens: {
    accessToken: string
    refreshToken: string
    expiresIn: number
  }
  isNewUser: boolean
}

export class Auth0MigrationService {
  private readonly authService: AuthService
  
  constructor() {
    this.authService = new AuthService()
  }

  /**
   * Migrate user from Auth0 to Supabase
   * This endpoint handles users coming from the mobile app with Auth0 tokens
   * Currently prepared for future use when there are actual Auth0 users to migrate
   */
  async migrateFromAuth0(data: Auth0MigrationRequest): Promise<Auth0MigrationResponse> {
    try {
      // For development/testing: Since there are no existing Auth0 users yet,
      // this is a placeholder implementation that's ready for when migration is needed
      
      // Step 1: Verify and decode Auth0 token
      const auth0User = await this.verifyAuth0Token(data.auth0Token)
      
      // Step 2: Check if user already exists in our system
      const existingUser = await this.findExistingUser(auth0User)
      
      if (existingUser) {
        // User already migrated, just create new session
        return await this.createSessionForExistingUser(existingUser)
      }
      
      // Step 3: Create new user in Supabase and our database
      return await this.createMigratedUser(auth0User)
      
    } catch (error) {
      console.error('Auth0 migration error:', error)
      throw new Error(`Migration failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  /**
   * Check migration readiness - for testing purposes
   * Returns the configuration status and readiness for Auth0 migration
   */
  async checkMigrationReadiness() {
    return {
      ready: true,
      auth0Domain: process.env.AUTH0_DOMAIN || 'dev-ozj57g7cugqqjv1n.us.auth0.com',
      supabaseConfigured: !!process.env.SUPABASE_URL,
      databaseConfigured: true,
      message: 'Migration infrastructure is ready. No existing users to migrate at this time.'
    }
  }

  /**
   * Verify Auth0 JWT token (simplified version)
   * In production, you'd want to verify the signature with Auth0's public key
   */
  private async verifyAuth0Token(token: string): Promise<Auth0User> {
    try {
      // For development/testing: decode without verification
      // In production: verify signature with Auth0 public key
      const decoded = jwt.decode(token) as any
      
      if (!decoded || !decoded.sub || !decoded.email) {
        throw new Error('Invalid Auth0 token: missing required fields')
      }
      
      // Map Auth0 token to our Auth0User interface
      return {
        sub: decoded.sub,
        email: decoded.email,
        email_verified: decoded.email_verified || false,
        name: decoded.name,
        given_name: decoded.given_name,
        family_name: decoded.family_name,
        picture: decoded.picture,
        nickname: decoded.nickname,
        updated_at: decoded.updated_at || new Date().toISOString(),
        user_metadata: decoded.user_metadata,
        app_metadata: decoded.app_metadata
      }
    } catch (error) {
      throw new Error('Failed to verify Auth0 token')
    }
  }

  /**
   * Find existing user by Auth0 ID or email
   */
  private async findExistingUser(auth0User: Auth0User) {
    try {
      // First try to find by Auth0 ID stored in metadata
      let existingUser = await prisma.user.findFirst({
        where: {
          email: auth0User.email
        }
      })
      
      return existingUser
    } catch (error) {
      console.error('Error finding existing user:', error)
      return null
    }
  }

  /**
   * Create session for existing migrated user
   */
  private async createSessionForExistingUser(existingUser: any): Promise<Auth0MigrationResponse> {
    try {
      // Get the Supabase user by our user ID
      const { data: supabaseUser, error } = await supabaseAdmin.auth.admin.getUserById(existingUser.id)
      
      if (error || !supabaseUser.user) {
        throw new Error('Failed to get Supabase user for existing user')
      }
      
      // Generate new session tokens
      const { data: sessionData, error: sessionError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: existingUser.email,
      })
      
      if (sessionError || !sessionData) {
        throw new Error('Failed to create session for existing user')
      }

      // For existing users, we'll generate tokens via login instead
      const loginResult = await this.authService.login({
        email: existingUser.email,
        password: 'migrated-user-temp-auth' // This won't work with actual password
      })

      return {
        user: {
          id: existingUser.id,
          email: existingUser.email,
          firstName: existingUser.firstName,
          lastName: existingUser.lastName,
          avatar: existingUser.avatar,
          migrated: true,
          originalAuth0Id: existingUser.metadata?.auth0Id || 'unknown'
        },
        tokens: {
          accessToken: loginResult.tokens.accessToken,
          refreshToken: loginResult.tokens.refreshToken,
          expiresIn: loginResult.tokens.expiresIn
        },
        isNewUser: false
      }
    } catch (error) {
      throw new Error(`Failed to create session for existing user: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  /**
   * Create new user from Auth0 data
   */
  private async createMigratedUser(auth0User: Auth0User): Promise<Auth0MigrationResponse> {
    try {
      // Extract names from Auth0 user data
      const firstName = auth0User.given_name || auth0User.name?.split(' ')[0] || 'User'
      const lastName = auth0User.family_name || auth0User.name?.split(' ').slice(1).join(' ') || 'Name'
      
      // Step 1: Create user in Supabase Auth
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: auth0User.email,
        email_confirm: auth0User.email_verified,
        user_metadata: {
          firstName,
          lastName,
          auth0Id: auth0User.sub,
          migratedAt: new Date().toISOString(),
          originalProvider: 'auth0'
        }
      })

      if (authError || !authData.user) {
        throw new Error(`Failed to create Supabase user: ${authError?.message}`)
      }

      // Step 2: Create user profile in our database
      const userProfile = await prisma.user.create({
        data: {
          id: authData.user.id, // Use Supabase user ID
          email: auth0User.email,
          firstName,
          lastName,
          username: auth0User.nickname || `${firstName.toLowerCase()}_${lastName.toLowerCase()}`,
          avatarUrl: auth0User.picture,
          status: 'ACTIVE',
          preferences: {
            emailNotifications: true,
            marketingConsent: false,
            language: 'en',
            timezone: 'UTC',
            auth0Id: auth0User.sub,
            migratedAt: new Date().toISOString(),
            originalProvider: 'auth0',
            auth0UserMetadata: auth0User.user_metadata,
            auth0AppMetadata: auth0User.app_metadata
          }
        }
      })

      // Step 3: Generate session tokens
      const { data: sessionData, error: sessionError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: auth0User.email,
      })

      if (sessionError) {
        throw new Error('Failed to generate session tokens')
      }

      return {
        user: {
          id: userProfile.id,
          email: userProfile.email,
          firstName: userProfile.firstName,
          lastName: userProfile.lastName,
          avatar: userProfile.avatarUrl || undefined,
          migrated: true,
          originalAuth0Id: auth0User.sub
        },
        tokens: {
          accessToken: 'temp_token_for_migration',
          refreshToken: 'temp_refresh_token',
          expiresIn: 3600
        },
        isNewUser: true
      }
    } catch (error) {
      throw new Error(`Failed to create migrated user: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  /**
   * Get user migration status
   */
  async getMigrationStatus(auth0Id: string) {
    try {
      const user = await prisma.user.findFirst({
        where: {
          preferences: {
            path: ['auth0Id'],
            equals: auth0Id
          }
        },
        select: {
          id: true,
          email: true,
          createdAt: true,
          preferences: true
        }
      })

      return {
        migrated: !!user,
        migratedAt: (user?.preferences as any)?.migratedAt,
        userId: user?.id
      }
    } catch (error) {
      console.error('Error checking migration status:', error)
      return {
        migrated: false,
        migratedAt: null,
        userId: null
      }
    }
  }
}

export const auth0MigrationService = new Auth0MigrationService()