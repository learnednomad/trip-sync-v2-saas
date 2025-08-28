-- Function to handle new user registration
-- This automatically creates a user record in the users table when someone registers via Supabase Auth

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

-- Trigger to automatically create user profile on signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Function to handle updated_at timestamp
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger AS $$
BEGIN
  new.updated_at = timezone('utc'::text, now());
  RETURN new;
END;
$$ language plpgsql;

-- Apply updated_at trigger to users table
DROP TRIGGER IF EXISTS handle_updated_at ON public.users;
CREATE TRIGGER handle_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

-- Enable Row Level Security on users table
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view their own profile" ON users;
DROP POLICY IF EXISTS "Users can update their own profile" ON users;
DROP POLICY IF EXISTS "Users can insert their own profile" ON users;

-- Create RLS policies for users table
CREATE POLICY "Users can view their own profile"
  ON users FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
  ON users FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Users can insert their own profile"
  ON users FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Comment explaining the function
COMMENT ON FUNCTION public.handle_new_user() IS 'Automatically creates a user record in public.users when a user registers via Supabase Auth';