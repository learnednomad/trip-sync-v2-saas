/**
 * Setup RLS Policies Script
 * Applies all Row-Level Security policies to the database
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';
import { supabaseAdmin } from '../../../apps/api/src/config/supabase';

interface SetupResult {
  success: boolean;
  message: string;
  errors?: string[];
}

/**
 * Apply RLS policies to the database
 */
async function applyRLSPolicies(): Promise<SetupResult> {
  const prisma = new PrismaClient();
  const supabase = supabaseAdmin;

  try {
    console.log('🔒 Setting up Row-Level Security policies...\n');

    // Read the RLS SQL file
    const rlsSqlPath = join(__dirname, '..', 'sql', 'enable-rls.sql');
    const rlsSql = readFileSync(rlsSqlPath, 'utf8');

    console.log('📝 Read RLS policy file:', rlsSqlPath);

    // Split SQL into individual statements
    const statements = rlsSql
      .split(';')
      .map(stmt => stmt.trim())
      .filter(stmt => stmt.length > 0 && !stmt.startsWith('--'));

    console.log(`📊 Found ${statements.length} SQL statements to execute\n`);

    const errors: string[] = [];
    let successCount = 0;

    // Execute each statement directly with Prisma
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      
      try {
        console.log(`⏳ Executing statement ${i + 1}/${statements.length}...`);
        
        // Execute raw SQL via Prisma
        await prisma.$executeRawUnsafe(statement);
        
        successCount++;
        console.log(`✅ Statement ${i + 1} executed successfully`);
      } catch (error) {
        const errorMsg = `Statement ${i + 1} failed: ${error}`;
        console.error(`❌ ${errorMsg}`);
        errors.push(errorMsg);
        
        // Log the failed statement for debugging
        console.error('Failed statement:', statement.substring(0, 100) + '...');
      }
    }

    await prisma.$disconnect();

    if (errors.length === 0) {
      console.log(`\n🎉 Successfully applied all ${successCount} RLS policies!`);
      return {
        success: true,
        message: `Successfully applied ${successCount} RLS policies`,
      };
    } else {
      console.log(`\n⚠️  Applied ${successCount} policies with ${errors.length} errors`);
      return {
        success: false,
        message: `Applied ${successCount} policies with ${errors.length} errors`,
        errors,
      };
    }
  } catch (error) {
    console.error('\n💥 Failed to setup RLS policies:', error);
    await prisma.$disconnect();
    
    return {
      success: false,
      message: 'Failed to setup RLS policies',
      errors: [String(error)],
    };
  }
}

/**
 * Verify RLS is enabled on all tables
 */
async function verifyRLSSetup(): Promise<SetupResult> {
  const prisma = new PrismaClient();
  
  try {
    console.log('\n🔍 Verifying RLS setup...\n');

    // Tables that should have RLS enabled
    const expectedTables = [
      'users',
      'sessions', 
      'trips',
      'trip_participants',
      'itinerary_items',
      'expenses',
      'expense_splits',
      'messages',
      'notifications',
      'documents',
      'sync_records',
    ];

    const errors: string[] = [];

    for (const table of expectedTables) {
      try {
        // Check if RLS is enabled on table
        const result = await prisma.$queryRaw`
          SELECT schemaname, tablename, rowsecurity
          FROM pg_tables 
          WHERE tablename = ${table}
        ` as Array<{ schemaname: string; tablename: string; rowsecurity: boolean }>;

        if (result.length === 0) {
          errors.push(`Table '${table}' not found`);
          console.error(`❌ Table '${table}' not found`);
        } else if (!result[0].rowsecurity) {
          errors.push(`RLS not enabled on table '${table}'`);
          console.error(`❌ RLS not enabled on table '${table}'`);
        } else {
          console.log(`✅ RLS enabled on table '${table}'`);
        }
      } catch (error) {
        const errorMsg = `Failed to check RLS on table '${table}': ${error}`;
        errors.push(errorMsg);
        console.error(`❌ ${errorMsg}`);
      }
    }

    await prisma.$disconnect();

    if (errors.length === 0) {
      console.log(`\n🎉 RLS verification passed! All ${expectedTables.length} tables have RLS enabled.`);
      return {
        success: true,
        message: `RLS enabled on all ${expectedTables.length} tables`,
      };
    } else {
      console.log(`\n⚠️  RLS verification found ${errors.length} issues`);
      return {
        success: false,
        message: `RLS verification found ${errors.length} issues`,
        errors,
      };
    }
  } catch (error) {
    console.error('\n💥 Failed to verify RLS setup:', error);
    await prisma.$disconnect();
    
    return {
      success: false,
      message: 'Failed to verify RLS setup',
      errors: [String(error)],
    };
  }
}

/**
 * Main setup function
 */
async function setupRLS(): Promise<void> {
  console.log('🚀 Starting RLS setup process...\n');

  try {
    // Apply RLS policies
    const applyResult = await applyRLSPolicies();
    
    if (!applyResult.success) {
      console.error('❌ Failed to apply RLS policies');
      if (applyResult.errors) {
        applyResult.errors.forEach(error => console.error(`   ${error}`));
      }
      process.exit(1);
    }

    // Verify setup
    const verifyResult = await verifyRLSSetup();
    
    if (!verifyResult.success) {
      console.error('❌ RLS verification failed');
      if (verifyResult.errors) {
        verifyResult.errors.forEach(error => console.error(`   ${error}`));
      }
      process.exit(1);
    }

    console.log('\n🎉 RLS setup completed successfully!');
    console.log('\n📋 Next steps:');
    console.log('   1. Run RLS tests: npm run test:rls');
    console.log('   2. Configure authentication providers');
    console.log('   3. Set up Supabase Storage');
    
  } catch (error) {
    console.error('\n💥 RLS setup failed:', error);
    process.exit(1);
  }
}

// Export functions for testing
export { applyRLSPolicies, verifyRLSSetup, setupRLS };

// Run setup if this file is executed directly
if (require.main === module) {
  setupRLS()
    .then(() => {
      console.log('✅ RLS setup completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ RLS setup failed:', error);
      process.exit(1);
    });
}