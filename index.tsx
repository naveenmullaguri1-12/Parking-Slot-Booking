import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { calculateFee, formatDuration, HOURLY_RATE } from "@/lib/parking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Slot = { id: string; code: string; zone: string; slot_type: string };
type Booking = {
  id: string; slot_id: string; vehicle_number: string; owner_name: string; phone: string;
  vehicle_type: string; check_in: string; check_out: string | null; fee: number | null;
};

const parkingQuery = queryOptions({
  queryKey: ["parking"],
  queryFn: async () => {
    const [s, b] = await Promise.all([
      supabase.from("parking_slots").select("id,code,zone,slot_type").order("zone").order("created_at"),
      supabase.from("parking_bookings").select("*").order("check_in", { ascending: false }).limit(200),
    ]);
    if (s.error) throw s.error;
    if (b.error) throw b.error;
    return { slots: s.data as Slot[], bookings: b.data as Booking[] };
  },
});

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ParkSpot — Parking Slot Booking" },
      { name: "description", content: "Live parking slot map: see free and occupied spaces, park vehicles and check them out." },
      { property: "og:title", content: "ParkSpot — Parking Slot Booking" },
      { property: "og:description", content: "Live parking slot map with vehicle check-in and check-out." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(parkingQuery),
  component: Index,
  errorComponent: ({ error }) => (
    <div className="p-10 text-center text-destructive">Couldn't load parking data: {error instanceof Error ? error.message : "unknown error"}</div>
  ),
  notFoundComponent: () => <div className="p-10 text-center">Not found</div>,
});

function Index() {
  const { data } = useSuspenseQuery(parkingQuery);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "available" | "occupied">("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Slot | null>(null);
  const [form, setForm] = useState({ vehicle_number: "", owner_name: "", phone: "" });

  const active = useMemo(() => {
    const m = new Map<string, Booking>();
    for (const b of data.bookings) if (!b.check_out) m.set(b.slot_id, b);
    return m;
  }, [data.bookings]);
  const slotById = useMemo(() => new Map(data.slots.map((s) => [s.id, s])), [data.slots]);

  const occupied = active.size;
  const total = data.slots.length;
  const revenueToday = data.bookings
    .filter((b) => b.check_out && new Date(b.check_out).toDateString() === new Date().toDateString())
    .reduce((sum, b) => sum + Number(b.fee ?? 0), 0);

  const zones = [...new Set(data.slots.map((s) => s.zone))];
  const selectedBooking = selected ? active.get(selected.id) : undefined;
  const refresh = () => qc.invalidateQueries({ queryKey: ["parking"] });

  const park = useMutation({
    mutationFn: async (slot: Slot) => {
      const vehicle_number = form.vehicle_number.trim().toUpperCase();
      const owner_name = form.owner_name.trim();
      if (!vehicle_number || !owner_name) throw new Error("Vehicle number and owner name are required");
      if ([...active.values()].some((b) => b.vehicle_number === vehicle_number))
        throw new Error(`${vehicle_number} is already parked`);
      const { error } = await supabase.from("parking_bookings").insert({
        slot_id: slot.id, vehicle_number, owner_name, phone: form.phone.trim(), vehicle_type: slot.slot_type,
      });
      if (error) throw new Error(error.code === "23505" ? "This slot was just taken" : error.message);
      return slot;
    },
    onSuccess: (slot) => { toast.success(`Vehicle parked in ${slot.code}`); setSelected(null); setForm({ vehicle_number: "", owner_name: "", phone: "" }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const checkout = useMutation({
    mutationFn: async (b: Booking) => {
      const fee = calculateFee(b.vehicle_type, new Date(b.check_in), new Date());
      const { error } = await supabase.from("parking_bookings").update({ check_out: new Date().toISOString(), fee }).eq("id", b.id);
      if (error) throw error;
      return fee;
    },
    onSuccess: (fee) => { toast.success(`Checked out — fee ₹${fee}`); setSelected(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const q = search.trim().toUpperCase();
  const history = data.bookings.filter((b) => !q || b.vehicle_number.includes(q) || b.owner_name.toUpperCase().includes(q));

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <header className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground font-mono text-xl font-bold">P</div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">ParkSpot</h1>
              <p className="text-xs text-muted-foreground">Parking slot booking system</p>
            </div>
          </div>
          <p className="font-mono text-xs text-muted-foreground">Car ₹{HOURLY_RATE["car"]}/hr · Bike ₹{HOURLY_RATE["bike"]}/hr</p>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 space-y-10">
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Total slots" value={total} />
          <Stat label="Available" value={total - occupied} tone="text-available" />
          <Stat label="Occupied" value={occupied} tone="text-occupied" />
          <Stat label="Revenue today" value={`₹${revenueToday}`} tone="text-primary" />
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Parking map</h2>
            <div className="flex gap-1 rounded-md bg-secondary p-1">
              {(["all", "available", "occupied"] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)}
                  className={`rounded px-3 py-1 text-sm capitalize transition-colors ${filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-6">
            {zones.map((zone) => {
              const slots = data.slots.filter((s) => s.zone === zone).filter((s) =>
                filter === "all" ? true : filter === "occupied" ? active.has(s.id) : !active.has(s.id));
              if (!slots.length) return null;
              return (
                <div key={zone} className="rounded-lg border border-border bg-card p-4">
                  <p className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    Zone {zone} · {slots[0]?.slot_type === "bike" ? "Two-wheelers" : "Cars"}
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-10 gap-2">
                    {slots.map((s) => {
                      const b = active.get(s.id);
                      return (
                        <button key={s.id} onClick={() => setSelected(s)} aria-label={`Slot ${s.code} ${b ? "occupied" : "available"}`}
                          className={`group relative aspect-[3/4] rounded-md border-2 border-dashed p-2 text-left transition-all hover:-translate-y-0.5 ${b ? "border-occupied bg-occupied/15" : "border-available/60 bg-available/5 hover:bg-available/15"}`}>
                          <span className="font-mono text-sm font-bold">{s.code}</span>
                          <span className={`absolute bottom-2 left-2 right-2 truncate font-mono text-[10px] ${b ? "text-occupied" : "text-available"}`}>
                            {b ? b.vehicle_number : "FREE"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Vehicle records</h2>
            <Input placeholder="Search vehicle or owner…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
          </div>
          <div className="rounded-lg border border-border bg-card overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Vehicle</TableHead><TableHead>Owner</TableHead><TableHead>Slot</TableHead><TableHead>Check-in</TableHead><TableHead>Duration</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Fee</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {history.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No vehicle records yet</TableCell></TableRow>}
                {history.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono font-bold">{b.vehicle_number}</TableCell>
                    <TableCell>{b.owner_name}<div className="text-xs text-muted-foreground">{b.phone}</div></TableCell>
                    <TableCell className="font-mono">{slotById.get(b.slot_id)?.code ?? "—"}</TableCell>
                    <TableCell className="text-sm">{new Date(b.check_in).toLocaleString()}</TableCell>
                    <TableCell className="text-sm">{formatDuration(new Date(b.check_in), b.check_out ? new Date(b.check_out) : new Date())}</TableCell>
                    <TableCell>
                      {b.check_out ? <span className="text-xs text-muted-foreground">Checked out</span>
                        : <Button size="sm" variant="outline" disabled={checkout.isPending} onClick={() => checkout.mutate(b)}>Check out</Button>}
                    </TableCell>
                    <TableCell className="text-right font-mono">{b.fee != null ? `₹${b.fee}` : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      </main>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="font-mono">Slot {selected.code}</DialogTitle>
                <DialogDescription>{selectedBooking ? "Occupied" : `Available · ${selected.slot_type} · ₹${HOURLY_RATE[selected.slot_type] ?? 40}/hr`}</DialogDescription>
              </DialogHeader>
              {selectedBooking ? (
                <>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <Info k="Vehicle" v={selectedBooking.vehicle_number} />
                    <Info k="Owner" v={selectedBooking.owner_name} />
                    <Info k="Phone" v={selectedBooking.phone || "—"} />
                    <Info k="Parked for" v={formatDuration(new Date(selectedBooking.check_in), new Date())} />
                    <Info k="Fee so far" v={`₹${calculateFee(selectedBooking.vehicle_type, new Date(selectedBooking.check_in), new Date())}`} />
                  </dl>
                  <DialogFooter>
                    <Button onClick={() => checkout.mutate(selectedBooking)} disabled={checkout.isPending}>Check out vehicle</Button>
                  </DialogFooter>
                </>
              ) : (
                <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); park.mutate(selected); }}>
                  <div className="space-y-1"><Label htmlFor="vn">Vehicle number</Label>
                    <Input id="vn" placeholder="AP 09 AB 1234" value={form.vehicle_number} onChange={(e) => setForm({ ...form, vehicle_number: e.target.value })} /></div>
                  <div className="space-y-1"><Label htmlFor="on">Owner name</Label>
                    <Input id="on" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} /></div>
                  <div className="space-y-1"><Label htmlFor="ph">Phone</Label>
                    <Input id="ph" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
                  <DialogFooter><Button type="submit" disabled={park.isPending}>Park vehicle</Button></DialogFooter>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-1 font-mono text-3xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (<div><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-mono">{v}</dd></div>);
}
