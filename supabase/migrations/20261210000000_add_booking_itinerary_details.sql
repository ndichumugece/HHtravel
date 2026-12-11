alter table public.booking_vouchers
    add column if not exists itinerary_details jsonb;

-- Keep the additional itinerary fields out of public booking voucher responses.
DROP POLICY IF EXISTS "Public read booking vouchers" ON booking_vouchers;

-- 2. Create a secure function to fetch ONLY a single booking by ID
-- SECURITY DEFINER allows this function to bypass RLS, but the logic restricts it to one record.
CREATE OR REPLACE FUNCTION get_public_booking(booking_id UUID)
RETURNS SETOF booking_vouchers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT (jsonb_populate_record(NULL::booking_vouchers, to_jsonb(booking) - 'itinerary_details')).*
  FROM booking_vouchers AS booking
  WHERE booking.id = booking_id;
END;
$$;

-- 3. Allow public (anon) and logged-in users to call this function
GRANT EXECUTE ON FUNCTION get_public_booking(UUID) TO anon, authenticated;
