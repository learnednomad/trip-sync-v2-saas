import { supabaseAdmin } from '../../../apps/api/src/config/supabase'
import { readFileSync } from 'fs'
import { join } from 'path'

async function setupUserTrigger() {
  try {
    console.log('🚀 Setting up automatic user creation trigger...')
    
    // Read the SQL file
    const sqlFilePath = join(__dirname, '../sql/handle_new_user.sql')
    const sql = readFileSync(sqlFilePath, 'utf8')
    
    // Execute the SQL
    const { error } = await supabaseAdmin.rpc('exec_sql', { sql })
    
    if (error) {
      console.error('❌ Failed to setup user trigger:', error)
      process.exit(1)
    }
    
    console.log('✅ Successfully set up automatic user creation trigger!')
    console.log('📋 The following was configured:')
    console.log('   • handle_new_user() function created')
    console.log('   • on_auth_user_created trigger created')
    console.log('   • handle_updated_at() function created') 
    console.log('   • RLS policies enabled on users table')
    
  } catch (error) {
    console.error('❌ Error during setup:', error)
    process.exit(1)
  }
}

// Execute if run directly
if (require.main === module) {
  setupUserTrigger()
}