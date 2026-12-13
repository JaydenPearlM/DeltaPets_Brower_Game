import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "@/lib/api/baseClient";
import DpPopupWindow from "@/pages/petsPage/components/DpPopupWindow";
import "./LostKithRegistry.css";

type LostKithEntry = {
  pet_id: string;
  name: string | null;
  species: string | null;
  line: string | null;
  level: number | null;
  bond: number | null;
  stage: string | null;
  runaway_at: string;
  expires_at: string;
  hours_remaining: number;
  dots_cost: number;
  crystals_cost: number;
};

type LostKithRegistryProps = {
  open: boolean;
  onClose: () => void;
  onRecovered: () => void;
  wallet?: ReactNode;
  eggBuyer?: ReactNode;
  adoptionCenter?: ReactNode;
};

function getRemainingMs(expiresAt: string, now: number): number {
  const expiresMs = Date.parse(expiresAt);
  return Number.isFinite(expiresMs) ? Math.max(0, expiresMs - now) : 0;
}

function formatRemainingTime(remainingMs: number): string {
  if (remainingMs <= 0) return "Recovery expired";

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${hours}h ${minutes}m left to recover`;
}

export default function LostKithRegistry({
  open,
  onClose,
  onRecovered,
  wallet,
  eggBuyer,
  adoptionCenter,
}: LostKithRegistryProps) {
  const [entries, setEntries] = useState<LostKithEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const recoveryInFlight = useRef(false);
  const listRequest = useRef(0);

  const loadEntries = useCallback(async () => {
    if (recoveryInFlight.current) return;
    const request = ++listRequest.current;
    setLoading(true);
    setError(null);

    try {
      const data = await apiFetch<{ entries: LostKithEntry[] }>(
        "/api/kithna/lost-registry",
      );
      if (!Array.isArray(data.entries)) throw new Error("The Registry response could not be read.");
      if (request === listRequest.current) setEntries(data.entries);
    } catch (err) {
      if (request !== listRequest.current) return;
      setError(
        err instanceof Error
          ? err.message
          : "Could not load the Lost Kith Registry.",
      );
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, []);

  const [now, setNow] = useState(() => Date.now());
  const refreshedExpiredIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;

    refreshedExpiredIds.current.clear();
    setNow(Date.now());
    void loadEntries();

    const intervalId = window.setInterval(() => {
      setNow(Date.now());
    }, 30_000);

    return () => { ++listRequest.current; window.clearInterval(intervalId); };
  }, [open, loadEntries]);

  useEffect(() => {
    if (!open || loading) return;

    const newlyExpired = entries.filter(
      (entry) =>
        getRemainingMs(entry.expires_at, now) === 0 &&
        !refreshedExpiredIds.current.has(entry.pet_id),
    );

    if (newlyExpired.length === 0) return;

    for (const entry of newlyExpired) {
      refreshedExpiredIds.current.add(entry.pet_id);
    }

    void loadEntries();
  }, [open, loading, entries, now, loadEntries]);

  async function recover(petId: string, currency: "dots" | "crystals") {
    if (recoveryInFlight.current) return;
    recoveryInFlight.current = true;
    setRecoveringId(petId);
    setError(null);
    setRecoveryMessage(null);

    try {
      const result = await apiFetch<{
        success: boolean;
        pet_id: string;
        destination: "storage" | "party";
      }>("/api/kithna/lost-registry/recover", {
        method: "POST",
        json: { petId, currency },
      });

      if (result.success !== true || result.pet_id !== petId ||
          !["storage", "party"].includes(result.destination)) {
        throw new Error("Recovery could not be confirmed. Refresh the Registry before retrying.");
      }

      ++listRequest.current;
      setLoading(false);
      setEntries((prev) => prev.filter((entry) => entry.pet_id !== petId));
      setRecoveryMessage(result.destination === "storage"
        ? "Your Kith has returned to storage."
        : "Your Kith has returned to the main team.");
      onRecovered();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not recover that Delta.",
      );
    } finally {
      setRecoveringId(null);
      recoveryInFlight.current = false;
    }
  }

  return (
    <DpPopupWindow
      open={open}
      onClose={onClose}
      label="Lost Kith Registry"
      size="large"
      className={`lostKithRegistryWindow${eggBuyer ? " lostKithRegistryWindow--exchange" : ""}`}
    >
      <div className="registryToolbar"><button type="button" onClick={onClose}>← Back to Kithna</button>{wallet}</div>
      <div className="registryLayout">
      <section className="registrySection registryRecovery" aria-label="Recover runaway Kith">
      <div className="lostKithRegistryHeader">
        <h2>Lost Kith Registry</h2>
        <p>
          Deltas that have run away stay recoverable here for 48 hours before
          they're gone for good.
        </p>
      </div>

      {error ? <p className="lostKithRegistryError" role="alert">{error}</p> : null}
      {recoveryMessage ? <p role="status">{recoveryMessage} <Link to="/hatchery">Open Hatchery storage</Link></p> : null}

      {loading ? (
        <p className="lostKithRegistryEmpty">Loading...</p>
      ) : !error && entries.length === 0 ? (
        <p className="lostKithRegistryEmpty">
          No runaway Deltas waiting for recovery right now.
        </p>
      ) : (
        <ul className="lostKithRegistryList">
          {entries.map((entry) => {
            const remainingMs = getRemainingMs(entry.expires_at, now);
            const expired = remainingMs === 0;

            return (
              <li key={entry.pet_id} className="lostKithRegistryEntry">
                <div className="lostKithRegistryEntryInfo">
                  <strong>{entry.name || "Unnamed Delta"}</strong>
                  <span className="lostKithRegistryMeta">
                    Level {entry.level ?? 1} · Bond {entry.bond ?? 0}
                  </span>
                  <span className="lostKithRegistryMeta">
                    {formatRemainingTime(remainingMs)}
                  </span>
                </div>

                <div className="lostKithRegistryActions">
                  <button
                    type="button"
                    disabled={expired || recoveringId !== null}
                    onClick={() => recover(entry.pet_id, "dots")}
                  >
                    {recoveringId === entry.pet_id
                      ? "Recovering..."
                      : `${entry.dots_cost} Dots`}
                  </button>
                  <button
                    type="button"
                    className="lostKithRegistryCrystalButton"
                    disabled={expired || recoveringId !== null}
                    onClick={() => recover(entry.pet_id, "crystals")}
                  >
                    {recoveringId === entry.pet_id
                      ? "Recovering..."
                      : `${entry.crystals_cost} Crystals`}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      </section>
      {eggBuyer}
      {adoptionCenter}
      </div>
    </DpPopupWindow>
  );
}
