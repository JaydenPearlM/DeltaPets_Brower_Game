import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api/baseClient";
import { useGame } from "@/app/providers/GameProvider";
import { getStarterPortrait } from "@/kith/registry/starterPortraits";
import { getKithnaPortrait } from "@/kith/registry/kithnaPortraits";
import prismatic from "@/kith/assets/eggs/eggs/prismatic_egg/prismatic_egg.png";
import water from "@/kith/assets/eggs/eggs/tide_egg/tide_normal.png";
import fire from "@/kith/assets/eggs/eggs/ember_egg/ember_normal.png";
import earth from "@/kith/assets/eggs/eggs/grove_egg/grove_normal.png";
import air from "@/kith/assets/eggs/eggs/zephyr_egg/zephyr_normal.png";
import ice from "@/kith/assets/eggs/eggs/frostviel_egg/frostviel_normal.png";
import storm from "@/kith/assets/eggs/eggs/storm_egg/storm_normal.png";
import light from "@/kith/assets/eggs/eggs/light_egg/light_normal.png";
import shadow from "@/kith/assets/eggs/eggs/eclipse_egg/eclipse_normal.png";
import voidEgg from "@/kith/assets/eggs/eggs/Voidborne_egg/voidborne_normal.png";

type Egg = { id: string; name: string; species: string; line: string; rarity: string | null; sale_dots: number };
type Adoption = { id: string; cost_dots: number; pet: {
  name: string; species: string; line: string; level: number;
  hp_max: number; atk: number; def: number; spd: number; magi: number; mana: number;
} };
const eggArt: Record<string, string> = { water, fire, earth, air, ice, storm, light, shadow, null_element: voidEgg, null: voidEgg };

function useRegistryList<T>(kind: "eggs" | "adoptions") {
  const { refreshKey } = useGame();
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const reload = useCallback(async () => {
    const version = ++request.current;
    setLoading(true);
    try {
      const data = await apiFetch<Record<string, T[]>>(`/api/kithna/registry/${kind}`);
      if (!Array.isArray(data[kind])) throw new Error("The Registry response could not be read.");
      if (version === request.current) { setItems(data[kind]); setError(""); }
    } catch (problem) {
      if (version === request.current) setError(problem instanceof Error ? problem.message : "Could not load the Registry.");
    } finally { if (version === request.current) setLoading(false); }
  }, [kind]);
  useEffect(() => {
    void reload();
    const refresh = () => { if (!document.hidden) void reload(); };
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => { ++request.current; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [reload, refreshKey]);
  return { items, error, loading, reload };
}

function useRegistryTrade() {
  const { bumpRefreshKey } = useGame();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function submit(action: "sell" | "adopt", id: string, onSuccess: () => void) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiFetch<{ success: boolean; egg_id?: string; pet_id?: string; dots: number }>(`/api/kithna/registry/${action}`, {
        method: "POST", json: action === "sell" ? { eggId: id } : { listingId: id },
      });
      if (result.success !== true || !Number.isSafeInteger(result.dots) || result.dots < 0 ||
        (action === "sell" ? result.egg_id !== id : !result.pet_id)) throw new Error("The transaction could not be confirmed. Refresh before retrying.");
      setMessage(action === "sell" ? `Egg sold for ${result.dots} Dots.` : "Your adopted Kith is now in Hatchery storage.");
      onSuccess(); bumpRefreshKey();
    } catch (problem) { setError(problem instanceof Error ? problem.message : "The transaction failed."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return { submit, busy, error, message };
}

export function RegistryWallet() {
  const { refreshKey } = useGame();
  const [dots, setDots] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setDots(null);
    void apiFetch<{ wallet: { dots: number } }>("/api/me/wallet").then(result => {
      if (active && Number.isSafeInteger(result.wallet?.dots) && result.wallet.dots >= 0) setDots(result.wallet.dots);
    }).catch(() => { if (active) setDots(null); });
    return () => { active = false; };
  }, [refreshKey]);
  return <p className="registryWallet" aria-live="polite">Dots: {dots === null ? "unavailable" : dots.toLocaleString()}</p>;
}

export function RegistryEggBuyer() {
  const list = useRegistryList<Egg>("eggs");
  const trade = useRegistryTrade();
  const [selected, setSelected] = useState<string | null>(null);
  return <section className="registrySection registryEggBuyer" aria-labelledby="registry-eggs-title">
    <h2 id="registry-eggs-title">Egg Exchange</h2>
    <p>Sell unwanted eggs from storage. Favorited, incubating, and protected eggs cannot be sold.</p>
    <p>Sale value: common 100, uncommon 250, rare 500, epic 1,000 Dots.</p>
    {list.error && <p role="alert">{list.error} <button onClick={() => void list.reload()}>Retry eggs</button></p>}
    {trade.error && <p role="alert">{trade.error}</p>}
    {trade.message && <p role="status">{trade.message}</p>}
    {list.loading ? <p>Loading eggs…</p> : !list.error && list.items.length === 0 ? <p>No eligible eggs in storage.</p> : null}
    <ul className="registryCards">{list.items.map(egg => <li key={egg.id} className="registryCard">
      <img src={eggArt[egg.line] ?? prismatic} alt="" />
      <div><strong>{egg.name}</strong><p>{egg.line} · {egg.rarity ?? "Rarity unknown"}</p><p>{egg.sale_dots} Dots</p>
        {selected === egg.id ? <div className="registryConfirm">
          <p>Sell this egg for {egg.sale_dots} Dots? It will leave your storage.</p>
          <button disabled={trade.busy || list.loading || !!list.error} onClick={() => void trade.submit("sell", egg.id, () => setSelected(null))}>{trade.busy ? "Selling…" : "Confirm sale"}</button>
          <button disabled={trade.busy} onClick={() => setSelected(null)}>Cancel</button>
        </div> : <button disabled={trade.busy || list.loading || !!list.error} onClick={() => setSelected(egg.id)}>Sell egg</button>}
      </div>
    </li>)}</ul>
  </section>;
}

export function RegistryAdoptionCenter() {
  const list = useRegistryList<Adoption>("adoptions");
  const trade = useRegistryTrade();
  const [selected, setSelected] = useState<string | null>(null);
  return <section className="registrySection registryAdoptionCenter" aria-labelledby="registry-adoption-title">
    <h2 id="registry-adoption-title">Adoption Center</h2>
    <p>A shared home for up to five Kith from sold eggs. One egg is processed every 24 hours when space is available.</p>
    <p>Adoption costs 10 Dots per raw stat point, from 100 to 1,000 Dots. Adopted Kith go to Hatchery storage.</p>
    {list.error && <p role="alert">{list.error} <button onClick={() => void list.reload()}>Retry adoptions</button></p>}
    {trade.error && <p role="alert">{trade.error} <button onClick={() => void list.reload()}>Refresh availability</button></p>}
    {trade.message && <p role="status">{trade.message}</p>}
    {list.loading ? <p>Loading available Kith…</p> : !list.error && list.items.length === 0 ? <p>No Kith awaiting adoption right now.</p> : null}
    <ul className="registryCards registryAdoptionCards">{list.items.slice(0, 5).map(listing => {
      const pet = listing.pet;
      const art = getStarterPortrait(pet.species, "hatchling") || getKithnaPortrait(pet.species);
      return <li key={listing.id} className="registryCard">
        {art && <img src={art} alt="" />}
        <div><strong>{pet.name}</strong><p>Level {pet.level} · {pet.line}</p>
          <p>HP {pet.hp_max} · ATK {pet.atk} · DEF {pet.def}<br />SPD {pet.spd} · MAGI {pet.magi} · MANA {pet.mana}</p>
          <p>{listing.cost_dots} Dots</p>
          {selected === listing.id ? <div className="registryConfirm">
            <p>Adopt {pet.name} for {listing.cost_dots} Dots?</p>
            <button disabled={trade.busy || list.loading || !!list.error} onClick={() => void trade.submit("adopt", listing.id, () => setSelected(null))}>{trade.busy ? "Adopting…" : "Confirm adoption"}</button>
            <button disabled={trade.busy} onClick={() => setSelected(null)}>Cancel</button>
          </div> : <button disabled={trade.busy || list.loading || !!list.error} onClick={() => setSelected(listing.id)}>Adopt</button>}
        </div>
      </li>;
    })}</ul>
  </section>;
}
