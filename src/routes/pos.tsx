import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import Sidebar from "../components/Sidebar";
import { getCurrentShopId } from "@/lib/currentShop";
import { listIncoming, scanReceipt, submitReceipt, type StockDispatch } from "@/lib/api/portal";

export const Route = createFileRoute("/pos")({
  ssr: false,
  component: ShopArrivalScanPage,
});

type LastScan = {
  tone: "ok" | "bad" | "warn";
  title: string;
  detail: string;
};

type ScanLine = { cartonId: string; productName: string; outcome: string };

function cleanBarcode(raw: string) {
  return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

function openDispatches(rows: StockDispatch[]) {
  return rows.filter((row) => row.status !== "draft" && row.status !== "accepted");
}

function ShopArrivalScanPage() {
  const [rows, setRows] = useState<StockDispatch[]>([]);
  const [dispatchId, setDispatchId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [scans, setScans] = useState<ScanLine[]>([]);
  const [last, setLast] = useState<LastScan | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dispatchRef = useRef("");
  const idle = useRef<number | undefined>(undefined);
  const wedge = useRef("");
  const wedgeTimer = useRef<number | undefined>(undefined);

  const selected = rows.find((row) => row.id === dispatchId) ?? null;
  dispatchRef.current = dispatchId;

  useEffect(() => {
    let shopId = "";
    try {
      shopId = getCurrentShopId();
    } catch {
      setError("Select a shop before scanning.");
      return;
    }
    void listIncoming(shopId)
      .then((data) => {
        setRows(data.dispatches);
        const waiting = openDispatches(data.dispatches);
        if (waiting.length === 1) setDispatchId(waiting[0]!.id);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load incoming stock"));
  }, []);

  async function addBarcode(raw: string) {
    const value = cleanBarcode(raw);
    const currentId = dispatchRef.current;
    if (!value) return;
    if (!currentId) {
      setLast({ tone: "warn", title: "No dispatch selected", detail: "Choose the warehouse release that just arrived." });
      return;
    }
    setError("");
    try {
      const scanned = await scanReceipt(getCurrentShopId(), currentId, value, crypto.randomUUID());
      setRows((current) => current.map((row) => (row.id === scanned.dispatch.id ? scanned.dispatch : row)));
      setScans((current) => [
        { cartonId: scanned.cartonId || value, productName: scanned.productName || "", outcome: scanned.outcome },
        ...current,
      ]);
      const carton = scanned.cartonId || value;
      if (scanned.outcome === "matched") {
        setLast({ tone: "ok", title: carton, detail: `${scanned.productName || "Carton"} is on this dispatch.` });
      } else if (scanned.outcome === "duplicate") {
        setLast({ tone: "warn", title: carton, detail: "That carton was already scanned for this arrival." });
      } else if (scanned.outcome === "unexpected") {
        setLast({ tone: "bad", title: carton, detail: "This carton was not on the warehouse dispatch." });
      } else if (scanned.outcome === "unauthorized") {
        setLast({ tone: "bad", title: carton, detail: "This carton belongs to another dispatch." });
      } else if (scanned.outcome === "invalid" || scanned.outcome === "not-carton") {
        setLast({ tone: "bad", title: "Not a unique carton barcode", detail: "Scan the carton barcode the warehouse scanned. A product barcode alone is not a carton." });
      } else {
        setLast({ tone: "bad", title: carton, detail: scanned.outcome });
      }
    } catch (err) {
      setLast({ tone: "bad", title: "Scan not saved", detail: err instanceof Error ? err.message : "Could not record that carton" });
    } finally {
      inputRef.current?.focus();
    }
  }

  const addRef = useRef(addBarcode);
  addRef.current = addBarcode;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLSelectElement || target instanceof HTMLButtonElement || target instanceof HTMLTextAreaElement) return;
      if (target === inputRef.current) return;
      if (event.key === "Enter") {
        if (wedge.current.length >= 3) {
          event.preventDefault();
          addRef.current(wedge.current);
        }
        wedge.current = "";
        return;
      }
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
      wedge.current += event.key;
      window.clearTimeout(wedgeTimer.current);
      wedgeTimer.current = window.setTimeout(() => {
        if (wedge.current.length >= 4) addRef.current(wedge.current);
        wedge.current = "";
      }, 50);
    }
    window.addEventListener("keydown", onKey);
    const timer = window.setInterval(() => {
      const active = document.activeElement;
      if (active instanceof HTMLButtonElement || active instanceof HTMLSelectElement) return;
      if (active !== inputRef.current) inputRef.current?.focus();
    }, 400);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(timer);
    };
  }, []);

  function takeBarcode() {
    window.clearTimeout(idle.current);
    const value = inputRef.current?.value ?? "";
    if (inputRef.current) inputRef.current.value = "";
    setBarcode("");
    return value;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    void addBarcode(takeBarcode());
  }

  function onBarcodeChange(value: string) {
    setBarcode(value);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      const live = cleanBarcode(inputRef.current?.value ?? "");
      if (live.length >= 4) void addBarcode(takeBarcode());
    }, 120);
  }

  async function finishReceiving() {
    if (!dispatchId) return;
    setSubmitting(true);
    setError("");
    try {
      const submitted = await submitReceipt(getCurrentShopId(), dispatchId);
      setRows((current) => current.map((row) => (row.id === submitted.id ? submitted : row)));
      const matched = submitted.matchedCartonCount ?? 0;
      const missing = submitted.missingCartonCount ?? 0;
      const unexpected = submitted.unexpectedCartonCount ?? 0;
      if (submitted.verificationStatus === "verified" || submitted.status === "accepted") {
        setLast({
          tone: "ok",
          title: "Arrival verified",
          detail: `${matched} cartons matched. Stock was added to this shop once.`,
        });
      } else {
        setLast({
          tone: "warn",
          title: "Mismatch",
          detail: `Matched ${matched}. Missing ${missing}. Unexpected ${unexpected}. Stock was not added.`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the cartons");
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  }

  const waiting = openDispatches(rows);
  const toneClass =
    last?.tone === "ok"
      ? "border-emerald-700 bg-emerald-950 text-emerald-200"
      : last?.tone === "warn"
        ? "border-amber-700 bg-amber-950 text-amber-200"
        : "border-red-800 bg-red-950 text-red-200";
  const canScan = Boolean(selected && selected.status !== "accepted" && selected.status !== "draft");

  return (
    <div className="min-h-screen bg-black text-white">
      <Sidebar />
      <main className="space-y-6 p-6 pt-24">
        <h1 className="mb-8 text-5xl font-bold">Stock Arrival Scan</h1>
        <p className="text-zinc-400">Scan every unique carton barcode on the arrival. Use the same barcode the warehouse scanned for that carton.</p>
        {error ? <p className="text-sm text-red-300">{error}</p> : null}

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <label className="text-sm text-zinc-400">
            Arriving dispatch
            <select
              value={dispatchId}
              onChange={(event) => {
                setDispatchId(event.target.value);
                setScans([]);
                setLast(null);
              }}
              className="mt-1 block w-full rounded-xl border border-zinc-700 bg-black px-3 py-3 text-base text-white"
            >
              <option value="">Select</option>
              {waiting.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.code} · {row.dispatchedCartonCount ?? 0} cartons · {row.status}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-3 text-sm text-zinc-400">
            {selected
              ? `${selected.code} · ${selected.dispatchedCartonCount ?? 0} expected · ${selected.receivedCartonCount ?? scans.length} scanned`
              : waiting.length === 0
                ? "No confirmed warehouse release is waiting."
                : "Select the dispatch that is being unloaded."}
          </p>
        </section>

        <section className="relative rounded-2xl border border-orange-500 bg-zinc-900 p-8 text-center">
          <p className="text-sm uppercase tracking-widest text-orange-300">
            {canScan ? (barcode ? "Reading scan" : "POS scanner ready") : "Waiting for a dispatch"}
          </p>
          <p className="mt-3 text-4xl font-bold">{barcode || "Scan a unique carton barcode"}</p>
          <p className="mt-3 text-zinc-400">Each carton has its own barcode. Scan that barcode once for this arrival.</p>
          <form onSubmit={onSubmit} className="absolute inset-0">
            <input
              ref={inputRef}
              autoFocus
              value={barcode}
              aria-label="Stock arrival scanner"
              onChange={(event) => onBarcodeChange(event.target.value)}
              disabled={!canScan}
              autoComplete="off"
              className="h-full w-full cursor-default bg-transparent text-transparent caret-transparent outline-none"
            />
          </form>
        </section>

        {last ? (
          <section className={`rounded-2xl border p-6 ${toneClass}`}>
            <p className="text-3xl font-bold">{last.title}</p>
            <p className="mt-2 text-lg">{last.detail}</p>
          </section>
        ) : null}

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="font-semibold">Warehouse carton barcodes</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {(selected?.cartonBarcodes ?? []).map((code) => (
              <li key={code} className="flex justify-between rounded-xl bg-black px-3 py-3">
                <span>{code}</span>
                <span>{(selected?.receivedCartonBarcodes ?? []).includes(code) ? "Scanned" : "Not scanned"}</span>
              </li>
            ))}
            {(selected?.cartonBarcodes ?? []).length === 0 ? <li className="text-zinc-500">This dispatch has no unique carton barcodes yet.</li> : null}
          </ul>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="font-semibold">Cartons scanned this arrival</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {scans.map((scan, index) => (
              <li key={`${scan.cartonId}-${index}`} className="flex justify-between rounded-xl bg-black px-3 py-3">
                <span>{scan.cartonId} · {scan.productName || "Unknown"}</span>
                <span>{scan.outcome}</span>
              </li>
            ))}
            {scans.length === 0 ? <li className="text-zinc-500">No cartons scanned yet.</li> : null}
          </ul>
          {canScan ? (
            <button
              type="button"
              disabled={submitting || (scans.length === 0 && (selected?.receivedCartonCount ?? 0) === 0)}
              onClick={() => void finishReceiving()}
              className="mt-4 rounded-xl bg-orange-500 px-4 py-3 font-semibold text-black disabled:opacity-40"
            >
              {submitting ? "Checking..." : "Finish receiving"}
            </button>
          ) : selected?.status === "accepted" ? (
            <p className="mt-4 text-sm text-green-300">This arrival is already verified and the stock was added once.</p>
          ) : null}
        </section>

        {(selected?.cartonRows?.length ?? 0) > 0 ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <h2 className="font-semibold">Carton comparison</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Matched {selected?.matchedCartonCount ?? 0} · Missing {selected?.missingCartonCount ?? 0} · Unexpected {selected?.unexpectedCartonCount ?? 0}
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {selected?.cartonRows?.map((line) => (
                <li key={`${line.cartonId}-${line.status}`} className="flex justify-between rounded-xl bg-black px-3 py-2">
                  <span>{line.cartonId} · {line.productName || "Unknown"}</span>
                  <span>{line.depotScan ? "Warehouse" : "—"} / {line.shopScan ? "Shop" : "—"} · {line.status}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}
