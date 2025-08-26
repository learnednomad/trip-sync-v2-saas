-- Enable Row-Level Security (RLS) for Trip Sync v2 - CORRECTED VERSION
-- This file contains all RLS policies with proper field mappings for the Prisma schema

-- ============================================
-- ENABLE RLS ON CORE TABLES
-- ============================================

-- Enable RLS on all core tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_records ENABLE ROW LEVEL SECURITY;

-- ============================================
-- USER ACCESS POLICIES
-- ============================================

-- Users can view their own profile
CREATE POLICY "Users can view own profile" ON users
    FOR SELECT
    USING (auth.uid()::text = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON users
    FOR UPDATE
    USING (auth.uid()::text = id);

-- Users can view profiles of other trip participants
CREATE POLICY "Users can view trip participant profiles" ON users
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp1
            JOIN trip_participants tp2 ON tp1.trip_id = tp2.trip_id
            WHERE tp1.user_id = auth.uid()::text
            AND tp2.user_id = users.id
            AND tp1.status = 'ACCEPTED'
            AND tp2.status = 'ACCEPTED'
        )
    );

-- ============================================
-- SESSION ACCESS POLICIES
-- ============================================

-- Users can view their own sessions
CREATE POLICY "Users can view own sessions" ON sessions
    FOR SELECT
    USING (auth.uid()::text = user_id);

-- Users can update their own sessions
CREATE POLICY "Users can update own sessions" ON sessions
    FOR UPDATE
    USING (auth.uid()::text = user_id);

-- Users can delete their own sessions
CREATE POLICY "Users can delete own sessions" ON sessions
    FOR DELETE
    USING (auth.uid()::text = user_id);

-- Users can insert their own sessions
CREATE POLICY "Users can create own sessions" ON sessions
    FOR INSERT
    WITH CHECK (auth.uid()::text = user_id);

-- ============================================
-- TRIP ACCESS POLICIES
-- ============================================

-- Users can view trips they participate in (ACCEPTED status)
CREATE POLICY "Users can view participated trips" ON trips
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trips.id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip owners can create trips
CREATE POLICY "Users can create trips" ON trips
    FOR INSERT
    WITH CHECK (auth.uid()::text = owner_id);

-- Trip owners and admins can update trips
CREATE POLICY "Owners and admins can update trips" ON trips
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trips.id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- Only trip owners can delete trips
CREATE POLICY "Only owners can delete trips" ON trips
    FOR DELETE
    USING (auth.uid()::text = owner_id);

-- ============================================
-- TRIP PARTICIPANT ACCESS POLICIES
-- ============================================

-- Users can view participants in trips they participate in
CREATE POLICY "Users can view trip participants" ON trip_participants
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trip_participants.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip owners and admins can add participants
CREATE POLICY "Owners and admins can add participants" ON trip_participants
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trip_participants.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
        OR 
        -- Allow owner to add themselves when creating trip
        (trip_participants.user_id = auth.uid()::text AND trip_participants.role = 'OWNER')
    );

-- Users can update their own participation status
CREATE POLICY "Users can update own participation" ON trip_participants
    FOR UPDATE
    USING (auth.uid()::text = user_id)
    WITH CHECK (auth.uid()::text = user_id);

-- Trip owners and admins can update participant roles/status
CREATE POLICY "Owners and admins can manage participants" ON trip_participants
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trip_participants.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip owners and admins can remove participants
CREATE POLICY "Owners and admins can remove participants" ON trip_participants
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = trip_participants.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- ITINERARY ITEM ACCESS POLICIES
-- ============================================

-- Users can view itinerary items in trips they participate in
CREATE POLICY "Users can view trip itinerary items" ON itinerary_items
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = itinerary_items.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip participants can add itinerary items
CREATE POLICY "Trip participants can add itinerary items" ON itinerary_items
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = itinerary_items.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip participants can update itinerary items
CREATE POLICY "Trip participants can update itinerary items" ON itinerary_items
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = itinerary_items.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip owners and admins can delete itinerary items
CREATE POLICY "Owners and admins can delete itinerary items" ON itinerary_items
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = itinerary_items.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- EXPENSE ACCESS POLICIES (FIXED)
-- ============================================

-- Users can view expenses in trips they participate in
CREATE POLICY "Users can view trip expenses" ON expenses
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = expenses.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip participants can add expenses (FIXED: use payer_id column)
CREATE POLICY "Trip participants can add expenses" ON expenses
    FOR INSERT
    WITH CHECK (
        auth.uid()::text = payer_id
        AND EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = expenses.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Expense payers and trip admins can update expenses (FIXED: use payer_id column)
CREATE POLICY "Payers and admins can update expenses" ON expenses
    FOR UPDATE
    USING (
        auth.uid()::text = payer_id
        OR EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = expenses.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- Expense payers and trip admins can delete expenses (FIXED: use payer_id column)
CREATE POLICY "Payers and admins can delete expenses" ON expenses
    FOR DELETE
    USING (
        auth.uid()::text = payer_id
        OR EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = expenses.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- EXPENSE SPLIT ACCESS POLICIES (FIXED)
-- ============================================

-- Users can view expense splits in trips they participate in
CREATE POLICY "Users can view expense splits" ON expense_splits
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM expenses e
            JOIN trip_participants tp ON e.trip_id = tp.trip_id
            WHERE e.id = expense_splits.expense_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Expense creators can add splits (FIXED: use payer_id column)
CREATE POLICY "Expense creators can add splits" ON expense_splits
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM expenses e
            WHERE e.id = expense_splits.expense_id
            AND e.payer_id = auth.uid()::text
        )
    );

-- Users can update their own expense split settlement status
CREATE POLICY "Users can update own expense splits" ON expense_splits
    FOR UPDATE
    USING (auth.uid()::text = user_id)
    WITH CHECK (auth.uid()::text = user_id);

-- Expense creators and trip admins can update splits (FIXED: use payer_id column)
CREATE POLICY "Expense creators and admins can update splits" ON expense_splits
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM expenses e
            WHERE e.id = expense_splits.expense_id
            AND e.payer_id = auth.uid()::text
        )
        OR EXISTS (
            SELECT 1 FROM expenses e
            JOIN trip_participants tp ON e.trip_id = tp.trip_id
            WHERE e.id = expense_splits.expense_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- MESSAGE ACCESS POLICIES (FIXED)
-- ============================================

-- Users can view messages in trips they participate in
CREATE POLICY "Users can view trip messages" ON messages
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = messages.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip participants can send messages (FIXED: use sender_id column)
CREATE POLICY "Trip participants can send messages" ON messages
    FOR INSERT
    WITH CHECK (
        auth.uid()::text = sender_id
        AND EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = messages.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Message senders can update their own messages (FIXED: use sender_id column)
CREATE POLICY "Senders can update own messages" ON messages
    FOR UPDATE
    USING (auth.uid()::text = sender_id);

-- Message senders and trip admins can delete messages (FIXED: use sender_id column)
CREATE POLICY "Senders and admins can delete messages" ON messages
    FOR DELETE
    USING (
        auth.uid()::text = sender_id
        OR EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = messages.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- NOTIFICATION ACCESS POLICIES
-- ============================================

-- Users can view their own notifications
CREATE POLICY "Users can view own notifications" ON notifications
    FOR SELECT
    USING (auth.uid()::text = user_id);

-- System can create notifications for users
CREATE POLICY "System can create notifications" ON notifications
    FOR INSERT
    WITH CHECK (true); -- System operations only

-- Users can update their own notifications (mark as read)
CREATE POLICY "Users can update own notifications" ON notifications
    FOR UPDATE
    USING (auth.uid()::text = user_id);

-- Users can delete their own notifications
CREATE POLICY "Users can delete own notifications" ON notifications
    FOR DELETE
    USING (auth.uid()::text = user_id);

-- ============================================
-- DOCUMENT ACCESS POLICIES (FIXED)
-- ============================================

-- Users can view documents in trips they participate in
CREATE POLICY "Users can view trip documents" ON documents
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = documents.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Trip participants can upload documents (FIXED: use uploaded_by column)
CREATE POLICY "Trip participants can upload documents" ON documents
    FOR INSERT
    WITH CHECK (
        auth.uid()::text = uploaded_by
        AND EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = documents.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.status = 'ACCEPTED'
        )
    );

-- Document uploaders can update their own documents (FIXED: use uploaded_by column)
CREATE POLICY "Uploaders can update own documents" ON documents
    FOR UPDATE
    USING (auth.uid()::text = uploaded_by);

-- Document uploaders and trip admins can delete documents (FIXED: use uploaded_by column)
CREATE POLICY "Uploaders and admins can delete documents" ON documents
    FOR DELETE
    USING (
        auth.uid()::text = uploaded_by
        OR EXISTS (
            SELECT 1 FROM trip_participants tp
            WHERE tp.trip_id = documents.trip_id
            AND tp.user_id = auth.uid()::text
            AND tp.role IN ('OWNER', 'ADMIN')
            AND tp.status = 'ACCEPTED'
        )
    );

-- ============================================
-- SYNC RECORD ACCESS POLICIES
-- ============================================

-- Users can view their own sync records
CREATE POLICY "Users can view own sync records" ON sync_records
    FOR SELECT
    USING (auth.uid()::text = user_id);

-- Users can create their own sync records
CREATE POLICY "Users can create own sync records" ON sync_records
    FOR INSERT
    WITH CHECK (auth.uid()::text = user_id);

-- Users can update their own sync records
CREATE POLICY "Users can update own sync records" ON sync_records
    FOR UPDATE
    USING (auth.uid()::text = user_id);

-- ============================================
-- HELPER FUNCTIONS FOR RLS POLICIES
-- ============================================

-- Function to check if user is trip participant
CREATE OR REPLACE FUNCTION is_trip_participant(trip_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM trip_participants
    WHERE trip_id = trip_uuid::text
    AND user_id = user_uuid::text
    AND status = 'ACCEPTED'
  );
$$;

-- Function to check if user has admin role in trip
CREATE OR REPLACE FUNCTION is_trip_admin(trip_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM trip_participants
    WHERE trip_id = trip_uuid::text
    AND user_id = user_uuid::text
    AND role IN ('OWNER', 'ADMIN')
    AND status = 'ACCEPTED'
  );
$$;

-- Function to check if user owns trip
CREATE OR REPLACE FUNCTION is_trip_owner(trip_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM trips
    WHERE id = trip_uuid::text
    AND owner_id = user_uuid::text
  );
$$;

-- Create indexes to optimize RLS policy performance
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_trip_participants_user_trip_status 
ON trip_participants (user_id, trip_id, status);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_trip_participants_trip_role_status 
ON trip_participants (trip_id, role, status);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_users_auth_lookup 
ON users (id) WHERE status = 'ACTIVE';

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_trips_owner_lookup 
ON trips (owner_id, id);