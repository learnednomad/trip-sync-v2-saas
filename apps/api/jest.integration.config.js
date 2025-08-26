/** @type {import('jest').Config} */
module.exports = {
  displayName: 'API Integration Tests',
  preset: 'ts-jest',
  testEnvironment: 'node',
  
  // Test file patterns
  testMatch: [
    '<rootDir>/src/__tests__/integration/**/*.test.ts'
  ],
  
  // Setup files
  setupFilesAfterEnv: ['<rootDir>/jest-setup.ts'],
  
  // Module resolution
  moduleNameMapping: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@trip-sync/database$': '<rootDir>/../../../packages/database/src/index.ts'
  },
  
  // Coverage settings
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/**/*.spec.ts',
    '!src/**/__tests__/**',
    '!src/**/types.ts'
  ],
  
  // Timeout settings for integration tests
  testTimeout: 30000, // 30 seconds default
  
  // Performance settings
  maxWorkers: 2, // Limit workers for integration tests to prevent resource exhaustion
  
  // Reporter configuration
  reporters: [
    'default',
    ['jest-junit', {
      outputDirectory: './test-results/integration',
      outputName: 'integration-results.xml',
      suiteName: 'API Integration Tests'
    }]
  ],
  
  // Verbose output for integration tests
  verbose: true,
  
  // Transform settings
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      tsconfig: 'tsconfig.json'
    }]
  },
  
  // Global setup/teardown
  globalSetup: '<rootDir>/jest.integration.setup.js',
  globalTeardown: '<rootDir>/jest.integration.teardown.js',
  
  // Environment variables for testing
  setupFiles: ['<rootDir>/jest.integration.env.js']
}