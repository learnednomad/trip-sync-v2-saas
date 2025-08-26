import { AuthService } from './auth'
import { createCircuitBreaker } from '@/middleware/security'
import type { RegisterRequest, LoginRequest, RefreshRequest, LogoutRequest, PasswordResetRequest, AuthUser } from './auth'

/**
 * Resilient auth service with circuit breaker pattern for Supabase Auth
 * This wrapper adds resilience patterns around the core auth service
 */
export class ResilientAuthService extends AuthService {
  private supabaseCircuitBreaker = createCircuitBreaker('supabase-auth', {
    failureThreshold: 5, // Open after 5 failures
    recoveryTimeoutMs: 30000, // 30 seconds recovery time
    monitoringPeriodMs: 60000 // 1 minute monitoring window
  })

  private databaseCircuitBreaker = createCircuitBreaker('database', {
    failureThreshold: 3, // Open after 3 failures  
    recoveryTimeoutMs: 15000, // 15 seconds recovery time
    monitoringPeriodMs: 30000 // 30 seconds monitoring window
  })

  /**
   * Register with circuit breaker protection
   */
  async register(data: RegisterRequest) {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await this.databaseCircuitBreaker.execute(async () => {
        return await super.register(data)
      })
    })
  }

  /**
   * Login with circuit breaker protection
   */
  async login(data: LoginRequest) {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await this.databaseCircuitBreaker.execute(async () => {
        return await super.login(data)
      })
    })
  }

  /**
   * Token refresh with circuit breaker protection
   */
  async refreshToken(data: RefreshRequest) {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await super.refreshToken(data)
    })
  }

  /**
   * Logout with circuit breaker protection
   */
  async logout(data: LogoutRequest) {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await this.databaseCircuitBreaker.execute(async () => {
        return await super.logout(data)
      })
    })
  }

  /**
   * Password reset with circuit breaker protection
   */
  async requestPasswordReset(data: PasswordResetRequest) {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await super.requestPasswordReset(data)
    })
  }

  /**
   * Token verification with circuit breaker protection
   */
  async verifyToken(token: string): Promise<AuthUser | null> {
    return await this.supabaseCircuitBreaker.execute(async () => {
      return await super.verifyToken(token)
    })
  }

  /**
   * Get circuit breaker health status
   */
  getHealthStatus() {
    return {
      supabaseAuth: {
        state: this.supabaseCircuitBreaker.getState().state,
        failureCount: this.supabaseCircuitBreaker.getState().failureCount,
        lastFailure: this.supabaseCircuitBreaker.getState().lastFailureTime
          ? new Date(this.supabaseCircuitBreaker.getState().lastFailureTime).toISOString()
          : null
      },
      database: {
        state: this.databaseCircuitBreaker.getState().state,
        failureCount: this.databaseCircuitBreaker.getState().failureCount,
        lastFailure: this.databaseCircuitBreaker.getState().lastFailureTime
          ? new Date(this.databaseCircuitBreaker.getState().lastFailureTime).toISOString()
          : null
      }
    }
  }

  /**
   * Manual circuit breaker reset (for admin use)
   */
  resetCircuitBreakers() {
    // Reset states
    this.supabaseCircuitBreaker.getState().state = 'CLOSED'
    this.supabaseCircuitBreaker.getState().failureCount = 0
    this.supabaseCircuitBreaker.getState().nextAttempt = 0

    this.databaseCircuitBreaker.getState().state = 'CLOSED'
    this.databaseCircuitBreaker.getState().failureCount = 0
    this.databaseCircuitBreaker.getState().nextAttempt = 0

    return {
      message: 'Circuit breakers reset successfully',
      timestamp: new Date().toISOString()
    }
  }
}

// Export singleton instance
export const resilientAuthService = new ResilientAuthService()

// Re-export types for convenience
export type { RegisterRequest, LoginRequest, RefreshRequest, LogoutRequest, PasswordResetRequest, AuthUser }