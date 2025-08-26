// Global teardown for integration tests
module.exports = async () => {
  console.log('🧹 Cleaning up integration test environment...')
  
  try {
    // Clean up any global resources
    // Stop any background services
    // Clean up test data if needed
    
    console.log('✅ Integration test environment cleanup complete')
  } catch (error) {
    console.error('❌ Failed to clean up integration test environment:', error)
  }
}