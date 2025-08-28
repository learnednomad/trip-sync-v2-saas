const { createClient } = require('@supabase/supabase-js')

// Create Supabase admin client
const supabase = createClient(
  'https://trdizrlxtflmjrxnnici.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRyZGl6cmx4dGZsbWpyeG5uaWNpIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NjExMzY3NywiZXhwIjoyMDcxNjg5Njc3fQ.UuaTT4qyCSCcFkT12rHq7CNNJx6SxZAB01zFgGo1HzE',
  { auth: { persistSession: false } }
)

async function setupUserCreation() {
  console.log('🚀 Setting up automatic user creation...')
  
  try {
    // Step 1: Create the function
    console.log('📝 Creating handle_new_user function...')
    const { error: functionError } = await supabase.rpc('sql', {
      query: `
        CREATE OR REPLACE FUNCTION public.handle_new_user()
        RETURNS trigger AS $$
        BEGIN
          INSERT INTO public.users (
            id,
            email,
            first_name,
            last_name,
            username,
            status,
            preferences
          ) VALUES (
            new.id,
            new.email,
            new.raw_user_meta_data->>'firstName',
            new.raw_user_meta_data->>'lastName', 
            COALESCE(
              new.raw_user_meta_data->>'username',
              LOWER(CONCAT(
                COALESCE(new.raw_user_meta_data->>'firstName', 'user'),
                '_',
                COALESCE(new.raw_user_meta_data->>'lastName', substring(new.id::text, 1, 8))
              ))
            ),
            'ACTIVE',
            jsonb_build_object(
              'emailNotifications', true,
              'marketingConsent', COALESCE((new.raw_user_meta_data->>'marketingConsent')::boolean, false),
              'language', 'en',
              'timezone', 'UTC'
            )
          );
          RETURN new;
        END;
        $$ language plpgsql security definer set search_path = public;
      `
    })
    
    if (functionError) {
      console.error('❌ Error creating function:', functionError)
      return
    }
    console.log('✅ Function created successfully')
    
    // Step 2: Create the trigger
    console.log('📝 Creating trigger...')
    const { error: triggerError } = await supabase.rpc('sql', {
      query: `
        DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
        CREATE TRIGGER on_auth_user_created
          AFTER INSERT ON auth.users
          FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
      `
    })
    
    if (triggerError) {
      console.error('❌ Error creating trigger:', triggerError)
      return
    }
    console.log('✅ Trigger created successfully')
    
    // Step 3: Enable RLS
    console.log('📝 Setting up RLS policies...')
    const { error: rlsError } = await supabase.rpc('sql', {
      query: `
        ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
        
        DROP POLICY IF EXISTS "Users can view their own profile" ON users;
        DROP POLICY IF EXISTS "Users can update their own profile" ON users;
        DROP POLICY IF EXISTS "Users can insert their own profile" ON users;
        
        CREATE POLICY "Users can view their own profile"
          ON users FOR SELECT
          USING (auth.uid() = id);
        
        CREATE POLICY "Users can update their own profile"  
          ON users FOR UPDATE
          USING (auth.uid() = id);
        
        CREATE POLICY "Users can insert their own profile"
          ON users FOR INSERT
          WITH CHECK (auth.uid() = id);
      `
    })
    
    if (rlsError) {
      console.error('❌ Error setting up RLS:', rlsError)
      return
    }
    console.log('✅ RLS policies created successfully')
    
    console.log('🎉 User creation setup complete!')
    console.log('📋 Summary:')
    console.log('   • Automatic user creation function created')
    console.log('   • Trigger on auth.users table created')
    console.log('   • RLS policies enabled for user data security')
    
  } catch (error) {
    console.error('❌ Setup failed:', error)
  }
}

// Run the setup
setupUserCreation()