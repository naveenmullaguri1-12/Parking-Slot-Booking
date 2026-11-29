CREATE TABLE public.parking_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  zone text NOT NULL,
  slot_type text NOT NULL DEFAULT 'car',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.parking_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id uuid NOT NULL REFERENCES public.parking_slots(id) ON DELETE CASCADE,
  vehicle_number text NOT NULL,
  owner_name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  vehicle_type text NOT NULL DEFAULT 'car',
  check_in timestamptz NOT NULL DEFAULT now(),
  check_out timestamptz,
  fee numeric(10,2)
);
CREATE UNIQUE INDEX parking_bookings_one_active ON public.parking_bookings(slot_id) WHERE check_out IS NULL;
CREATE INDEX parking_bookings_checkin ON public.parking_bookings(check_in DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.parking_slots TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.parking_bookings TO anon, authenticated;
GRANT ALL ON public.parking_slots, public.parking_bookings TO service_role;
ALTER TABLE public.parking_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parking_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "slots open access" ON public.parking_slots FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "bookings open access" ON public.parking_bookings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

INSERT INTO public.parking_slots (code, zone, slot_type)
SELECT 'A' || g, 'A', 'car' FROM generate_series(1,10) g
UNION ALL SELECT 'B' || g, 'B', 'car' FROM generate_series(1,10) g
UNION ALL SELECT 'C' || g, 'C', 'bike' FROM generate_series(1,8) g;