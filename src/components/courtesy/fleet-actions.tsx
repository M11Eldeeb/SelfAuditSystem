"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addCourtesyVehicle, addVehicleNote, editCourtesyVehicle, moveTransfer, recordVehicleService, requestVehicleTransfer, saveVehicleRegistration, setVehicleCondition, updateVehicleKm } from "@/app/actions/courtesy-fleet";
import { CONDITIONS, type Condition } from "@/lib/courtesy/fleet";

/** Warranty officer: "+ Add a car" to the fleet. */
export function AddVehicleButton({ branches }: { branches: { id: string; name: string }[] }) {
  const router = useRouter();
  const blank = { plate: "", branchId: "", model: "", vin: "", km: "", lastServiceKm: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<typeof blank>) => setF((x) => ({ ...x, ...p }));
  const input = "h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none focus:border-neutral-900";
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-xl bg-neutral-900 px-3 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-neutral-800">
        + Add a car
      </button>
    );
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Add a courtesy car">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          setBusy(true);
          const r = await addCourtesyVehicle(f);
          setBusy(false);
          if (r.error) return setErr(r.error);
          setF(blank);
          setOpen(false);
          router.refresh();
        }}
        className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <h2 className="text-lg font-bold text-neutral-900">Add a courtesy car</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">Plate</span>
            <input required autoFocus value={f.plate} onChange={(e) => set({ plate: e.target.value })} placeholder="e.g. ABC 1234" className={input} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">Branch</span>
            <select required value={f.branchId} onChange={(e) => set({ branchId: e.target.value })} className={input}>
              <option value="">Choose…</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">Model</span>
            <input value={f.model} onChange={(e) => set({ model: e.target.value })} placeholder="e.g. MG5" className={input} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">
              VIN <span className="font-normal text-neutral-500">(optional)</span>
            </span>
            <input value={f.vin} onChange={(e) => set({ vin: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17) })} dir="ltr" className={`${input} font-mono`} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">
              Mileage now (km) <span className="font-normal text-neutral-500">(optional)</span>
            </span>
            <input value={f.km} onChange={(e) => set({ km: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" className={input} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-neutral-700">
              Last service at (km) <span className="font-normal text-neutral-500">(optional)</span>
            </span>
            <input value={f.lastServiceKm} onChange={(e) => set({ lastServiceKm: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" className={input} />
          </label>
        </div>
        {err && <p className="text-sm text-red-700">{err}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => (setOpen(false), setErr(null))} className="flex-1 rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-semibold text-neutral-700">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? "Saving…" : "Add the car"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Warranty officer: correct the car's plate, model or VIN. */
export function EditVehicleButton({ vehicle }: { vehicle: { id: string; plate: string; model: string | null; vin: string | null } }) {
  const router = useRouter();
  const start = { plate: vehicle.plate, model: vehicle.model ?? "", vin: vehicle.vin ?? "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = "h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none focus:border-neutral-900";
  if (!open)
    return (
      <button type="button" onClick={() => (setF(start), setErr(null), setOpen(true))} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">
        ✎ Edit car details
      </button>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        setBusy(true);
        const r = await editCourtesyVehicle(vehicle.id, f);
        setBusy(false);
        if (r.error) return setErr(r.error);
        setOpen(false);
        router.refresh();
      }}
      className="w-full space-y-3 rounded-xl bg-neutral-50 p-4 ring-1 ring-neutral-200"
    >
      <p className="font-bold text-neutral-900">Edit car details</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-neutral-700">Plate</span>
          <input required value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} className={input} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-neutral-700">Model</span>
          <input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} className={input} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-neutral-700">VIN</span>
          <input value={f.vin} onChange={(e) => setF({ ...f, vin: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17) })} dir="ltr" className={`${input} font-mono`} />
        </label>
      </div>
      <p className="text-xs text-neutral-500">The change is kept in the car&apos;s history. A changed plate still matches the courtesy cars sheet under the old plate.</p>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-100">
          Cancel
        </button>
      </div>
    </form>
  );
}

type Mode = null | "condition" | "service" | "km" | "transfer" | "note" | "registration";

/**
 * What can be done with one car: the reception manager / warranty officer sets its condition, records a service or its
 * mileage, sends or receives a transfer; warranty officers / national managers ask for a transfer; anyone adds a note.
 */
export function VehicleActions({
  vehicle,
  branches,
  canManage,
  canStatus = canManage,
  canRequest,
  canNote,
  transfer,
  myBranchId,
  compact = false,
  sheetLoan = false,
  registration,
}: {
  vehicle: { id: string; condition: Condition; km: number | null; branch_id: string | null };
  branches: { id: string; name: string }[];
  canManage: boolean;
  /** Sets the condition (and "It's back"); by default whoever manages the car. */
  canStatus?: boolean;
  canRequest: boolean;
  canNote: boolean;
  transfer: { id: string; status: string; from_branch: string; to_branch: string } | null;
  myBranchId: string | null;
  compact?: boolean;
  /** On loan only because the old application says so: one click marks it back and available. */
  sheetLoan?: boolean;
  /** Given when the person may edit the registration card (warranty officer, national manager). */
  registration?: { expiry: string; serial: string; type: string; year: string; color: string };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [cond, setCond] = useState<Condition>(vehicle.condition);
  const [text, setText] = useState("");
  const [km, setKm] = useState("");
  const [date, setDate] = useState("");
  const [to, setTo] = useState("");
  const [reg, setReg] = useState(registration ?? { expiry: "", serial: "", type: "", year: "", color: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<{ error?: string }>) => {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (r.error) return setError(r.error);
    setMode(null);
    setText("");
    setKm("");
    router.refresh();
  };
  const mine = (b: string) => !myBranchId || myBranchId === b;
  const btn = "rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50";
  const input = "w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm";

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <div className="flex flex-wrap gap-1.5">
        {canStatus && sheetLoan && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!window.confirm("This car is back with us? It shows as Available from now on (the old application still says on loan).")) return;
              void run(() => setVehicleCondition(vehicle.id, "available", "Back with us - the old application still showed it on loan."));
            }}
            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            It’s back – mark available
          </button>
        )}
        {canStatus && (
          <button type="button" className={btn} onClick={() => setMode(mode === "condition" ? null : "condition")}>
            Condition
          </button>
        )}
        {canManage && (
          <>
            <button type="button" className={btn} onClick={() => setMode(mode === "service" ? null : "service")}>
              Record service
            </button>
            <button type="button" className={btn} onClick={() => setMode(mode === "km" ? null : "km")}>
              Mileage
            </button>
          </>
        )}
        {canRequest && !transfer && (
          <button type="button" className={btn} onClick={() => setMode(mode === "transfer" ? null : "transfer")}>
            Request transfer
          </button>
        )}
        {transfer?.status === "requested" && canManage && mine(transfer.from_branch) && (
          <button type="button" disabled={busy} className={`${btn} border-blue-300 bg-blue-50 text-blue-800`} onClick={() => void run(() => moveTransfer(transfer.id, "sent"))}>
            Mark sent
          </button>
        )}
        {transfer?.status === "sent" && canManage && mine(transfer.to_branch) && (
          <button type="button" disabled={busy} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800`} onClick={() => void run(() => moveTransfer(transfer.id, "received"))}>
            Mark received
          </button>
        )}
        {transfer && (canRequest || (canManage && mine(transfer.from_branch))) && (
          <button type="button" disabled={busy} className={btn} onClick={() => window.confirm("Cancel this transfer?") && void run(() => moveTransfer(transfer.id, "cancelled"))}>
            Cancel transfer
          </button>
        )}
        {registration && (
          <button
            type="button"
            className={btn}
            onClick={() => {
              setReg(registration);
              setMode(mode === "registration" ? null : "registration");
            }}
          >
            Registration
          </button>
        )}
        {canNote && !compact && (
          <button type="button" className={btn} onClick={() => setMode(mode === "note" ? null : "note")}>
            Add note
          </button>
        )}
      </div>

      {mode === "condition" && (
        <div className="space-y-2 rounded-lg bg-neutral-50 p-2.5">
          <div className="flex flex-wrap gap-1">
            {CONDITIONS.map((c) => (
              <button key={c.id} type="button" onClick={() => setCond(c.id)} aria-pressed={cond === c.id} className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${cond === c.id ? "text-white" : "bg-white"}`} style={cond === c.id ? { backgroundColor: c.color, borderColor: c.color } : { color: c.color }}>
                {c.label}
              </button>
            ))}
          </div>
          <input className={input} placeholder={cond === "available" ? "Note (optional)" : "What happened / until when - required"} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => void run(() => setVehicleCondition(vehicle.id, cond, text))} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? "Saving…" : "Save condition"}
          </button>
        </div>
      )}
      {mode === "service" && (
        <div className="grid gap-2 rounded-lg bg-neutral-50 p-2.5 sm:grid-cols-[8rem_9rem_1fr_auto]">
          <input className={input} inputMode="numeric" placeholder="Mileage (km)" value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, "").slice(0, 7))} />
          <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Service date" />
          <input className={input} placeholder="Note (WIP, work done)" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => void run(() => recordVehicleService(vehicle.id, Number(km), date, text))} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            Save
          </button>
        </div>
      )}
      {mode === "km" && (
        <div className="flex gap-2 rounded-lg bg-neutral-50 p-2.5">
          <input className={input} inputMode="numeric" placeholder={vehicle.km != null ? `Now ${vehicle.km.toLocaleString("en-US")} km` : "Mileage (km)"} value={km} onChange={(e) => setKm(e.target.value.replace(/\D/g, "").slice(0, 7))} />
          <button type="button" disabled={busy} onClick={() => void run(() => updateVehicleKm(vehicle.id, Number(km)))} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            Save
          </button>
        </div>
      )}
      {mode === "transfer" && (
        <div className="space-y-2 rounded-lg bg-neutral-50 p-2.5">
          <select className={input} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To branch">
            <option value="">Transfer to branch…</option>
            {branches
              .filter((b) => b.id !== vehicle.branch_id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
          <input className={input} placeholder="Reason / instructions for the branch" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" disabled={busy || !to} onClick={() => void run(() => requestVehicleTransfer(vehicle.id, to, text))} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? "Sending…" : "Ask the branch to transfer it"}
          </button>
        </div>
      )}
      {mode === "registration" && (
        <div className="space-y-2 rounded-lg bg-neutral-50 p-2.5">
          <label className="block text-xs font-semibold text-neutral-600">
            Registration (istimara) expiry date
            <input className={`${input} mt-1 font-normal`} type="date" value={reg.expiry} onChange={(e) => setReg({ ...reg, expiry: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input className={input} placeholder="Serial number" aria-label="Serial number" value={reg.serial} onChange={(e) => setReg({ ...reg, serial: e.target.value })} />
            <input className={input} placeholder="Type (Private)" aria-label="Registration type" value={reg.type} onChange={(e) => setReg({ ...reg, type: e.target.value })} />
            <input className={input} inputMode="numeric" placeholder="Model year" aria-label="Model year" value={reg.year} onChange={(e) => setReg({ ...reg, year: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
            <input className={input} placeholder="Colour" aria-label="Colour" value={reg.color} onChange={(e) => setReg({ ...reg, color: e.target.value })} />
          </div>
          <button type="button" disabled={busy || !reg.expiry} onClick={() => void run(() => saveVehicleRegistration(vehicle.id, reg))} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? "Saving…" : "Save registration"}
          </button>
        </div>
      )}
      {mode === "note" && (
        <div className="flex gap-2 rounded-lg bg-neutral-50 p-2.5">
          <input className={input} placeholder="Note for the car's history" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" disabled={busy} onClick={() => void run(() => addVehicleNote(vehicle.id, text))} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            Add
          </button>
        </div>
      )}
      {error && <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{error}</p>}
    </div>
  );
}
