-- Storage Policies for Trip Sync v2
-- This file contains all the storage bucket policies for secure file access
-- Run this after creating the storage buckets

-- ===========================================
-- USER AVATARS BUCKET POLICIES (PUBLIC BUCKET)
-- ===========================================

-- Policy: Users can upload their own avatars
CREATE POLICY "Users can upload own avatars" ON storage.objects
FOR INSERT 
TO authenticated 
WITH CHECK (
  bucket_id = 'user-avatars' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Users can update their own avatars
CREATE POLICY "Users can update own avatars" ON storage.objects
FOR UPDATE 
TO authenticated 
USING (
  bucket_id = 'user-avatars' 
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'user-avatars' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Users can delete their own avatars
CREATE POLICY "Users can delete own avatars" ON storage.objects
FOR DELETE 
TO authenticated 
USING (
  bucket_id = 'user-avatars' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Policy: Anyone can view avatars (public bucket)
CREATE POLICY "Anyone can view avatars" ON storage.objects
FOR SELECT 
TO public 
USING (bucket_id = 'user-avatars');

-- ===========================================
-- TRIP IMAGES BUCKET POLICIES (PUBLIC BUCKET)
-- ===========================================

-- Policy: Trip participants can upload images to their trips
CREATE POLICY "Trip participants can upload images" ON storage.objects
FOR INSERT 
TO authenticated 
WITH CHECK (
  bucket_id = 'trip-images'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2] -- trips/trip-id/...
    AND (storage.foldername(name))[1] = 'trips'
  )
);

-- Policy: Trip participants can update images in their trips
CREATE POLICY "Trip participants can update images" ON storage.objects
FOR UPDATE 
TO authenticated 
USING (
  bucket_id = 'trip-images'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
  )
)
WITH CHECK (
  bucket_id = 'trip-images'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
  )
);

-- Policy: Trip owners and admins can delete trip images
CREATE POLICY "Trip owners and admins can delete images" ON storage.objects
FOR DELETE 
TO authenticated 
USING (
  bucket_id = 'trip-images'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND (tp.role = 'OWNER' OR tp.role = 'ADMIN')
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
  )
);

-- Policy: Anyone can view trip images (public bucket)
CREATE POLICY "Anyone can view trip images" ON storage.objects
FOR SELECT 
TO public 
USING (bucket_id = 'trip-images');

-- ===========================================
-- TRIP DOCUMENTS BUCKET POLICIES (PRIVATE BUCKET)  
-- ===========================================

-- Policy: Trip participants can upload documents to their trips
CREATE POLICY "Trip participants can upload documents" ON storage.objects
FOR INSERT 
TO authenticated 
WITH CHECK (
  bucket_id = 'trip-documents'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2] -- trips/trip-id/documents/...
    AND (storage.foldername(name))[1] = 'trips'
    AND (storage.foldername(name))[3] = 'documents'
  )
);

-- Policy: Trip participants can update documents in their trips
CREATE POLICY "Trip participants can update documents" ON storage.objects
FOR UPDATE 
TO authenticated 
USING (
  bucket_id = 'trip-documents'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
    AND (storage.foldername(name))[3] = 'documents'
  )
)
WITH CHECK (
  bucket_id = 'trip-documents'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
    AND (storage.foldername(name))[3] = 'documents'
  )
);

-- Policy: Trip owners and admins can delete trip documents
CREATE POLICY "Trip owners and admins can delete documents" ON storage.objects
FOR DELETE 
TO authenticated 
USING (
  bucket_id = 'trip-documents'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND (tp.role = 'OWNER' OR tp.role = 'ADMIN')
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
    AND (storage.foldername(name))[3] = 'documents'
  )
);

-- Policy: Only trip participants can view documents (private bucket)
CREATE POLICY "Trip participants can view documents" ON storage.objects
FOR SELECT 
TO authenticated 
USING (
  bucket_id = 'trip-documents'
  AND EXISTS (
    SELECT 1 FROM public.trip_participants tp
    JOIN public.trips t ON t.id = tp.trip_id
    WHERE tp.user_id = auth.uid()
    AND tp.status = 'ACCEPTED'
    AND t.id::text = (storage.foldername(name))[2]
    AND (storage.foldername(name))[1] = 'trips'
    AND (storage.foldername(name))[3] = 'documents'
  )
);

-- ===========================================
-- HELPER FUNCTIONS FOR STORAGE POLICIES
-- ===========================================

-- Function: Check if user is trip participant
CREATE OR REPLACE FUNCTION public.is_trip_participant_for_storage(user_id uuid, file_path text)
RETURNS boolean AS $$
BEGIN
  -- Extract trip ID from file path (assuming format: trips/trip-id/...)
  IF NOT (file_path ~ '^trips/[0-9a-f-]{36}/') THEN
    RETURN false;
  END IF;
  
  RETURN EXISTS (
    SELECT 1 FROM public.trip_participants tp
    WHERE tp.user_id = user_id
    AND tp.status = 'ACCEPTED'
    AND tp.trip_id = substring(file_path from 'trips/([0-9a-f-]{36})/')::uuid
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Check if user can manage trip files (owner/admin)
CREATE OR REPLACE FUNCTION public.can_manage_trip_files(user_id uuid, file_path text)
RETURNS boolean AS $$
BEGIN
  -- Extract trip ID from file path
  IF NOT (file_path ~ '^trips/[0-9a-f-]{36}/') THEN
    RETURN false;
  END IF;
  
  RETURN EXISTS (
    SELECT 1 FROM public.trip_participants tp
    WHERE tp.user_id = user_id
    AND tp.status = 'ACCEPTED'
    AND (tp.role = 'OWNER' OR tp.role = 'ADMIN')
    AND tp.trip_id = substring(file_path from 'trips/([0-9a-f-]{36})/')::uuid
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions on helper functions
GRANT EXECUTE ON FUNCTION public.is_trip_participant_for_storage(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_trip_files(uuid, text) TO authenticated;