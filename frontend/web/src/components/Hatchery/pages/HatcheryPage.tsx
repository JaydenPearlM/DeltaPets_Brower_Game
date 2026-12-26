import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../app/providers/useAuth";
import { apiFetch } from "@/lib/api/baseClient";
import { formatDuration } from "../../../lib/timers/time";
import { useNow } from "../../../lib/timers/useNow";
import { useServerCountdown } from "../../../lib/timers/useServerCountdown";
import { useDeltaTime } from "@/lib/timers/useDeltaTime";
import prismaticEggPng from "@/kith/assets/eggs/eggs/prismatic_egg/prismatic_egg.png";
import tideEggPng from "@/kith/assets/eggs/eggs/tide_egg/tide_normal.png";
import emberEggPng from "@/kith/assets/eggs/eggs/ember_egg/ember_normal.png";
import groveEggPng from "@/kith/assets/eggs/eggs/grove_egg/grove_normal.png";
import zephyrEggPng from "@/kith/assets/eggs/eggs/zephyr_egg/zephyr_normal.png";
import frostveilEggPng from "@/kith/assets/eggs/eggs/frostviel_egg/frostviel_normal.png";
import stormEggPng from "@/kith/assets/eggs/eggs/storm_egg/storm_normal.png";
import dawnshardEggPng from "@/kith/assets/eggs/eggs/light_egg/light_normal.png";
import eclipseEggPng from "@/kith/assets/eggs/eggs/eclipse_egg/eclipse_normal.png";
import voidborneEggPng from "@/kith/assets/eggs/eggs/Voidborne_egg/voidborne_normal.png";
import { PetStoragePanel } from "./storage/PetStoragePanel";

import {
  SHARED_SPECIES,
  ELEMENT_EGG_NAMES,
  VOIDBORNE_EGG_NAME,
  VELUNE,
} from "@shared/pets/species";
import { getStarterPortrait } from "@/kith/registry/starterPortraits";
import { preHatchlingDisplay } from "@/kith/registry/preHatchlingPortraits";
import { getKithnaPortrait } from "@/kith/registry/kithnaPortraits";
import "./HatcheryPage.css";

// ─── Constants ────────────────────────────────────────────────────────────────

const MYSTERY_EGG = {
  id: "mystery_egg",
  name: "Prismatic Egg",
  sprite: prismaticEggPng,
};

// How often to poll when the tab is visible (ms)
const POLL_INTERVAL_MS = 30_000;
const CRACK_ANIM_MS = 1_800;
const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

// ─── Types ────────────────────────────────────────────────────────────────────

type PetStatsRow = {
  pet_id: string;
  hp: number;
  atk: number;
  magi: number;
  def: number;
  spd: number;
  mana: number;
  base_total: number;
};

type PetElementsRow = {
  pet_id: string;
  null: number;
  water: number;
  fire: number;
  earth: number;
  air: number;
  ice: number;
  storm: number;
  light: number;
  shadow: number;
};

const STAT_ROWS = [
  { key: "hp", label: "HP" },
  { key: "atk", label: "ATK" },
  { key: "magi", label: "MAGI" },
  { key: "def", label: "DEF" },
  { key: "spd", label: "SPD" },
  { key: "mana", label: "MANA" },
] as const;

type EggStatKey = (typeof STAT_ROWS)[number]["key"];
type ElementalLineKey = keyof typeof ELEMENT_EGG_NAMES | "null_element";

type HatcherySlotResponse = {
  id: string;
  slot_index: number;
  unlocked: boolean;
  pet: {
    id: string;
    name?: string | null;
    stage?: string | null;
    line?: string | null;
    species?: string | null;
    growth_strong_stats?: EggStatKey[] | null;
    growth_weak_stat?: EggStatKey | null;
  } | null;
  hatch: {
    ready: boolean;
    hatch_ends_at: string | null;
    hatch_remaining_ms: number;
  } | null;
};

type HatcheryShelfSlotResponse = {
  id: string;
  slot_index: number;
  unlocked: boolean;
  item_key: string | null;
};

type HatcheryResponse = {
  server_now: string;
  slots?: HatcherySlotResponse[];
  shelf_slots?: HatcheryShelfSlotResponse[];
  pet: {
    id: string;
    name?: string | null;
    stage?: string | null;
    line?: string | null;
    species?: string | null;
    growth_strong_stats?: EggStatKey[] | null;
    growth_weak_stat?: EggStatKey | null;
  } | null;
  hatch: {
    ready: boolean;
    hatch_ends_at: string | null;
    hatch_remaining_ms: number;
  } | null;
  stats: PetStatsRow | null;
  elements: PetElementsRow | null;
};

type HatchActionResponse = {
  server_now: string;
  egg_lost?: boolean;
  corruption_event?: { outcome?: string; message?: string } | null;
  pet: {
    id: string;
    name?: string | null;
    stage?: string | null;
    line?: string | null;
    is_active?: boolean | null;
    location?: string | null;
  } | null;
  awarded_points?: number;
  iv?: unknown;
  points?: unknown;
  gender?: string | null;
  personality_key?: string | null;
  party_slot_assigned?: number | null;
  post_hatch_destination?: string | null;
  storage_result?: "party" | "storage" | null;
  is_mystery_starter_hatch?: boolean;
  mythical_legendary?: boolean;
  trainer_level?: number;
  required_trainer_level?: number | null;
  active_gameplay_locked?: boolean;
};

type HatchEgg = {
  id: string;
  name: string;
  hatch_ends_at: string;
  line?: string;
  species?: string | null;
  growth_strong_stats?: EggStatKey[] | null;
  growth_weak_stat?: EggStatKey | null;
};

type HatchSlot = {
  index: number;
  locked: boolean;
  egg?: HatchEgg;
};

type ShelfSlot = {
  id: string;
  index: number;
  locked: boolean;
  itemKey: string | null;
};

type EggGrowthTraits = {
  strongStats: EggStatKey[];
  weakStat: EggStatKey | null;
  flavorText: string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const EMPTY_STATS: PetStatsRow = {
  pet_id: "",
  hp: 0,
  atk: 0,
  magi: 0,
  def: 0,
  spd: 0,
  mana: 0,
  base_total: 0,
};

const STAT_KEYS: EggStatKey[] = STAT_ROWS.map((row) => row.key);

const STAT_STYLE_WORDS: Record<EggStatKey, string> = {
  hp: "vitality",
  atk: "ferocity",
  magi: "mystic power",
  def: "resilience",
  spd: "speed",
  mana: "arcane flow",
};

// ─── Pure helpers ─────────────────────────────────────────────────────────────

const ELEMENT_LINE_KEYS = new Set<string>([
  ...Object.keys(ELEMENT_EGG_NAMES),
  "null_element",
]);

const ELEMENT_EGG_IMAGES: Record<ElementalLineKey, string> = {
  null_element: voidborneEggPng,
  water: tideEggPng,
  fire: emberEggPng,
  earth: groveEggPng,
  air: zephyrEggPng,
  ice: frostveilEggPng,
  storm: stormEggPng,
  light: dawnshardEggPng,
  shadow: eclipseEggPng,
};

const STARTER_SPECIES_IDS = new Set<string>(
  SHARED_SPECIES.map((species) => species.id),
);

// Eggs with a resolved element line show their real name and an
// Eggs with a resolved element line show their real name and an
// element-tinted placeholder. Eggs without a resolved line (true unknowns)
// fall back to the generic Prismatic Egg look.
function resolveEggIdentity(
  egg?: {
    name?: string | null;
    line?: string | null;
    species?: string | null;
  } | null,
): {
  label: string;
  elementKey: ElementalLineKey | null;
} {
  if (egg?.species === VELUNE.id) {
    return { label: VELUNE.eggName, elementKey: VELUNE.primaryElement };
  }

  if (
    STARTER_SPECIES_IDS.has(String(egg?.species ?? "").trim()) ||
    egg?.name?.trim().toLowerCase() === MYSTERY_EGG.name.toLowerCase()
  ) {
    return { label: MYSTERY_EGG.name, elementKey: null };
  }

  const line = String(egg?.line ?? "")
    .trim()
    .toLowerCase();

  if (ELEMENT_LINE_KEYS.has(line)) {
    const key = line as ElementalLineKey;
    return {
      label:
        key === "null_element" ? VOIDBORNE_EGG_NAME : ELEMENT_EGG_NAMES[key],
      elementKey: key,
    };
  }

  return { label: MYSTERY_EGG.name, elementKey: null };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function formatTraitList(words: string[]) {
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

function buildEggFlavorText(
  strongStats: EggStatKey[],
  weakStat: EggStatKey | null,
): string {
  const strongWords = strongStats.map((stat) => STAT_STYLE_WORDS[stat]);
  const strongText = formatTraitList(strongWords);
  const weakWord = weakStat ? STAT_STYLE_WORDS[weakStat] : null;

  if (strongStats.length === 2 && weakWord) {
    return `This egg carries strong signs of ${strongText}, but something in its shell feels slightly fragile. Its inner aura is bright, though its ${weakWord} may take longer to fully awaken.`;
  }

  if (strongStats.length === 2) {
    return `This egg gives off a powerful aura. Its shell hums with ${strongText}, and the life inside feels unusually promising for future growth.`;
  }

  if (strongStats.length === 1 && weakWord) {
    return `This egg shows a natural gift for ${strongText}, though its energy is not perfectly balanced. Beneath the shell, its ${weakWord} feels quieter and less developed than the rest.`;
  }

  if (strongStats.length === 1) {
    return `This egg has a steady and focused aura. The life within seems especially attuned to ${strongText}, giving it a clear natural strength even before hatch.`;
  }

  if (weakWord) {
    return `This egg feels a little unstable. Nothing about it seems especially empowered yet, and its ${weakWord} appears softer and less certain than the rest of its growing aura.`;
  }

  return `This egg feels calm and ordinary. Its aura is balanced, with no especially strong or weak pull showing through the shell just yet.`;
}

function getEggGrowthTraits(egg: HatchEgg | null): EggGrowthTraits {
  if (!egg) {
    return {
      strongStats: [],
      weakStat: null,
      flavorText: "Select an egg to inspect its aura.",
    };
  }

  const strongStats = Array.isArray(egg.growth_strong_stats)
    ? egg.growth_strong_stats.filter((stat): stat is EggStatKey =>
        STAT_KEYS.includes(stat),
      )
    : [];

  const weakStat =
    typeof egg.growth_weak_stat === "string" &&
    STAT_KEYS.includes(egg.growth_weak_stat as EggStatKey)
      ? (egg.growth_weak_stat as EggStatKey)
      : null;

  return {
    strongStats,
    weakStat,
    flavorText: buildEggFlavorText(strongStats, weakStat),
  };
}

function normalizeSpeciesMatch(value?: string | null) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function getSharedEggStats(egg: HatchEgg): PetStatsRow | null {
  if (egg.species === VELUNE.id) {
    return {
      pet_id: egg.id,
      hp: VELUNE.eggBaseStats.hp,
      atk: VELUNE.eggBaseStats.atk,
      magi: VELUNE.eggBaseStats.magi,
      def: VELUNE.eggBaseStats.def,
      spd: VELUNE.eggBaseStats.spd,
      mana: VELUNE.eggBaseStats.mana,
      base_total: VELUNE.eggBaseStats.base_total,
    };
  }

  const eggKeys = new Set(
    [egg.species, egg.name, egg.line]
      .map(normalizeSpeciesMatch)
      .filter(Boolean),
  );

  const species = SHARED_SPECIES.find((entry) => {
    const possibleKeys = [
      entry.id,
      entry.line,
      entry.evolution.egg,
      entry.evolution.hatchling,
      entry.evolution.lowform,
      entry.evolution.highform,
      entry.evolution.legion,
      entry.evolution.mythical_legendary,
    ]
      .map(normalizeSpeciesMatch)
      .filter(Boolean);

    return possibleKeys.some((key) => eggKeys.has(key));
  });

  if (!species) return null;

  return {
    pet_id: egg.id,
    hp: species.eggBaseStats.hp,
    atk: species.eggBaseStats.atk,
    magi: species.eggBaseStats.magi,
    def: species.eggBaseStats.def,
    spd: species.eggBaseStats.spd,
    mana: species.eggBaseStats.mana,
    base_total: species.eggBaseStats.base_total,
  };
}

// ─── API calls — now use apiFetch from baseClient ─────────────────────────────
// getAccessToken + fetchJsonAuthed removed. apiFetch handles auth automatically.

async function fetchHatchery(): Promise<HatcheryResponse> {
  return apiFetch<HatcheryResponse>("/api/pets/hatchery");
}

async function hatchEgg(eggId: string): Promise<HatchActionResponse> {
  return apiFetch<HatchActionResponse>("/api/pets/hatch", {
    method: "POST",
    json: { eggId },
  });
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function EggSlotButton(props: {
  slot: HatchSlot;
  isSelected: boolean;
  serverNowIso: string;
  onSelect: () => void;
  onHatch: () => void;
  isHatching: boolean;
}) {
  const { slot, isSelected, serverNowIso, onSelect, onHatch, isHatching } =
    props;

  const cd = useServerCountdown(
    slot.egg ? { serverNowIso, endsAtIso: slot.egg.hatch_ends_at } : null,
  );

  const timerLabel = slot.locked
    ? "LOCKED"
    : slot.egg
      ? cd.done
        ? "READY"
        : formatDuration(cd.remainingMs ?? 0)
      : "EMPTY";

  const canHatch = Boolean(slot.egg && cd.done && !slot.locked && !isHatching);
  const eggIdentity = slot.egg ? resolveEggIdentity(slot.egg) : null;

  return (
    <div
      className={[
        "eggSlotCard",
        isSelected ? "selected" : "",
        slot.locked ? "locked" : "",
        slot.egg ? "hasEgg" : "",
      ].join(" ")}
    >
      <button
        type="button"
        className="eggSlot"
        onClick={() => {
          if (!slot.locked) onSelect();
        }}
        disabled={slot.locked}
        title={eggIdentity ? eggIdentity.label : `Egg ${slot.index}`}
      >
        <div className="eggSlotLeft">
          {eggIdentity ? (
            eggIdentity.elementKey ? (
              <img
                className={`eggIconImg${cd.done ? " eggIconReady" : ""}`}
                src={ELEMENT_EGG_IMAGES[eggIdentity.elementKey]}
                alt={eggIdentity.label}
              />
            ) : (
              <img
                className={`eggIconImg${cd.done ? " eggIconReady" : ""}`}
                src={MYSTERY_EGG.sprite}
                alt={eggIdentity.label}
              />
            )
          ) : (
            <div className="eggIcon" />
          )}
        </div>

        <div className="eggSlotMain">
          <div className="eggSlotTop">
            <div className="eggSlotTitle">
              {eggIdentity ? eggIdentity.label : `Egg ${slot.index}`}
            </div>
            <div className="eggSlotTimer">{timerLabel}</div>
          </div>
        </div>
      </button>

      <button
        type="button"
        className="primaryBtn rackHatchBtn"
        disabled={!canHatch}
        onClick={onHatch}
      >
        {isHatching && canHatch ? "Hatching..." : "Hatch Egg"}
      </button>
    </div>
  );
}

function ItemSlotButton(props: { slot: ShelfSlot }) {
  const { slot } = props;

  return (
    <div
      className={[
        "itemSlot",
        "itemSlotStatic",
        slot.locked ? "locked" : "unlocked",
      ].join(" ")}
    >
      <div className="itemSlotInner">
        <div className="itemSlotIndex">Shelf {slot.index}</div>
        <div className="itemSlotEmpty">
          {slot.locked ? "Locked" : slot.itemKey ? slot.itemKey : "Empty shelf"}
        </div>
      </div>
    </div>
  );
}

// ─── Star Particles ───────────────────────────────────────────────────────────

function StarParticles() {
  const stars = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const baseAngle = (i / 14) * 2 * Math.PI;
      const jitter = (Math.random() - 0.5) * 0.5;
      const angle = baseAngle + jitter;
      const dist = 80 + Math.random() * 55;
      const size = 10 + Math.random() * 10;
      const delay = Math.random() * 0.45;
      const duration = 1.4 + Math.random() * 0.9;
      return {
        id: i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        size,
        delay,
        duration,
      };
    });
  }, []);

  return (
    <div className="hatchRevealStarField" aria-hidden="true">
      {stars.map((s) => (
        <span
          key={s.id}
          className="hatchRevealStar"
          style={{
            left: `calc(50% + ${s.x}px)`,
            top: `calc(50% + ${s.y}px)`,
            fontSize: `${s.size}px`,
            animationDuration: `${s.duration}s`,
            animationDelay: `${s.delay}s`,
          }}
        >
          ★
        </span>
      ))}
    </div>
  );
}

// ─── Hatch Reveal Overlay ─────────────────────────────────────────────────────

function HatchRevealOverlay({
  result,
  eggRef,
  onDismiss,
}: {
  result: HatchActionResponse;
  eggRef: HatchEgg | null;
  onDismiss: () => void;
}) {
  if (result.egg_lost || result.corruption_event?.outcome === "egg_lost" || !result.pet) {
    const eggLost = result.egg_lost || result.corruption_event?.outcome === "egg_lost";
    return (
      <div className="hatchRevealOverlay">
        <div className="hatchRevealCard">
          <div className="hatchRevealMessage" role="status">
            {eggLost
              ? result.corruption_event?.message || "Aliune Signal interference corrupted the egg. The egg was lost."
              : "No Kith was returned. Continue to refresh the Hatchery."}
          </div>
          <button type="button" className="primaryBtn hatchRevealContinueBtn" onClick={onDismiss}>
            Continue
          </button>
        </div>
      </div>
    );
  }
  const pre = preHatchlingDisplay(result.pet?.stage, result.pet?.line ?? eggRef?.line);
  const petName = pre?.name ?? result.pet?.name ?? "Unknown Kith";
  const portrait = pre ? pre.portrait :
    getKithnaPortrait(eggRef?.species) ||
    getKithnaPortrait(petName) ||
    getStarterPortrait(eggRef?.species) ||
    getStarterPortrait(petName) ||
    getStarterPortrait(`${result.pet?.line ?? eggRef?.line}_starter`);
  const destinationText = result.active_gameplay_locked
    ? "Sent to Storage"
    : result.storage_result === "party"
      ? "Joined your Main Team!"
      : "Sent to Storage";

  return (
    <div className="hatchRevealOverlay">
      <div className="hatchRevealCard">
        <div className="hatchRevealCreatureWrap">
          <StarParticles />
          <div
            className={`hatchRevealCreature${portrait ? " hatchRevealCreature--portrait" : ""}`}
          >
            {portrait ? (
              <img
                className="hatchRevealCreatureImage"
                src={portrait}
                alt={pre ? petName : `${petName} hatchling`}
              />
            ) : (
              <>
                <span className="hatchRevealEye hatchRevealEyeLeft" />
                <span className="hatchRevealEye hatchRevealEyeRight" />
                <span className="hatchRevealSmile" />
              </>
            )}
          </div>
        </div>
        <div className="hatchRevealCongrats">Congratulations!</div>
        <div className="hatchRevealMessage">
          You hatched <span className="hatchRevealPetName">{petName}</span>!
        </div>
        <div className="hatchRevealDestination">{destinationText}</div>
        {result.mythical_legendary ? (
          <div className="hatchRevealLegendaryDetails">
            <strong>Mythical Legendary</strong>
            <span>Light · Ice · Air · Storm</span>
            <span>Elemental Training: 5% each</span>
            {result.active_gameplay_locked ? (
              <span>
                Trainer Level {result.required_trainer_level ?? 10} required to
                use this Kith. Your bond with this Kith isn&apos;t strong enough
                yet.
              </span>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className="primaryBtn hatchRevealContinueBtn"
          onClick={onDismiss}
        >
          Continue
        </button>
      </div>
    </div>
  );
}

// ─── Page component ───────────────────────────────────────────────────────────

export default function HatcheryPage() {
  const { phase } = useDeltaTime();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<HatcheryResponse | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [isHatching, setIsHatching] = useState(false);
  const [hatchPhase, setHatchPhase] = useState<"cracking" | "reveal" | null>(
    null,
  );
  const [hatchResult, setHatchResult] = useState<HatchActionResponse | null>(
    null,
  );
  const [hatchingEgg, setHatchingEgg] = useState<HatchEgg | null>(null);

  const [serverNowBaseMs, setServerNowBaseMs] = useState<number | null>(null);
  const [fetchedAtLocalMs, setFetchedAtLocalMs] = useState<number | null>(null);
  const [storageRefreshSignal, setStorageRefreshSignal] = useState(0);
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const localNowMs = useNow(1000);

  const serverNowIso = useMemo(() => {
    if (serverNowBaseMs == null || fetchedAtLocalMs == null) {
      return new Date().toISOString();
    }

    const driftedMs = serverNowBaseMs + (localNowMs - fetchedAtLocalMs);
    return new Date(driftedMs).toISOString();
  }, [serverNowBaseMs, fetchedAtLocalMs, localNowMs]);

  function syncServerClock(serverNow: string) {
    const serverMs = Date.parse(serverNow);

    if (Number.isFinite(serverMs)) {
      setServerNowBaseMs(serverMs);
      setFetchedAtLocalMs(Date.now());
      return;
    }

    setServerNowBaseMs(Date.now());
    setFetchedAtLocalMs(Date.now());
  }

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/", { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (authLoading || !user) return;

    let alive = true;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    async function load() {
      if (!alive) return;

      setLoadErr(null);

      try {
        const next = await fetchHatchery();
        if (!alive) return;

        setData(next);
        syncServerClock(next.server_now);
      } catch (e: unknown) {
        if (!alive) return;
        setLoadErr(getErrorMessage(e));
      }
    }

    loadRef.current = load;

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void load();
      }
    }

    void load();

    intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, POLL_INTERVAL_MS);

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      alive = false;

      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }

      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [authLoading, user]);

  const slots: HatchSlot[] = useMemo(() => {
    if (data?.slots && data.slots.length > 0) {
      return data.slots.map((slot) => {
        const pet = slot.pet;
        const hatchEndsAt = slot.hatch?.hatch_ends_at ?? null;

        return {
          index: slot.slot_index,
          locked: !slot.unlocked,
          egg:
            pet && pet.stage === "egg" && hatchEndsAt
              ? {
                  id: pet.id,
                  name: pet.name?.trim() || "Mystery Egg",
                  hatch_ends_at: hatchEndsAt,
                  line: pet.line ?? undefined,
                  species: pet.species ?? null,
                  growth_strong_stats: pet.growth_strong_stats ?? [],
                  growth_weak_stat: pet.growth_weak_stat ?? null,
                }
              : undefined,
        };
      });
    }

    const pet = data?.pet;
    const hatchEndsAt = data?.hatch?.hatch_ends_at ?? null;

    const slot1Egg =
      pet && pet.stage === "egg" && hatchEndsAt
        ? {
            id: pet.id,
            name: pet.name?.trim() || "Mystery Egg",
            hatch_ends_at: hatchEndsAt,
            line: pet.line ?? undefined,
            growth_strong_stats: pet.growth_strong_stats ?? [],
            growth_weak_stat: pet.growth_weak_stat ?? null,
          }
        : undefined;

    return Array.from({ length: 10 }, (_, idx) => ({
      index: idx + 1,
      locked: idx !== 0,
      egg: idx === 0 ? slot1Egg : undefined,
    }));
  }, [data]);
  const shelfSlots: ShelfSlot[] = useMemo(() => {
    if (data?.shelf_slots && data.shelf_slots.length > 0) {
      return data.shelf_slots.slice(0, 6).map((slot) => ({
        id: slot.id,
        index: slot.slot_index,
        locked: !slot.unlocked,
        itemKey: slot.item_key,
      }));
    }

    return Array.from({ length: 6 }, (_, idx) => ({
      id: `fallback-shelf-${idx + 1}`,
      index: idx + 1,
      locked: idx !== 0,
      itemKey: null,
    }));
  }, [data]);

  const [selectedSlot, setSelectedSlot] = useState<number | null>(1);

  useEffect(() => {
    if (slots.length === 0) {
      setSelectedSlot(1);
      return;
    }

    const currentStillExists = slots.some(
      (slot) => slot.index === selectedSlot,
    );

    if (!currentStillExists) {
      setSelectedSlot(1);
    }
  }, [slots, selectedSlot]);

  const selected =
    selectedSlot == null
      ? null
      : (slots.find((slot) => slot.index === selectedSlot) ?? null);

  const selectedEgg = selected?.egg ?? null;

  const selectedCd = useServerCountdown(
    selectedEgg ? { serverNowIso, endsAtIso: selectedEgg.hatch_ends_at } : null,
  );

  const countdownText = selectedEgg
    ? selectedCd.done
      ? "Ready to hatch"
      : `Hatches in ${formatDuration(selectedCd.remainingMs ?? 0)}`
    : "";

  const canHatchSelected = Boolean(
    selectedEgg &&
    selectedCd.done &&
    selected &&
    !selected.locked &&
    !isHatching,
  );

  const displayedStats = useMemo(() => {
    if (!selectedEgg) return EMPTY_STATS;

    const sharedStats = getSharedEggStats(selectedEgg);

    if (selectedEgg.id !== data?.pet?.id && sharedStats) {
      return sharedStats;
    }

    return data?.stats ?? sharedStats ?? EMPTY_STATS;
  }, [selectedEgg, data?.pet?.id, data?.stats]);

  const selectedEggTraits = useMemo(() => {
    return getEggGrowthTraits(selectedEgg);
  }, [selectedEgg]);

  const selectedEggIdentity = useMemo(() => {
    return resolveEggIdentity(selectedEgg);
  }, [selectedEgg]);

  const selectedEggRarity =
    selectedEggIdentity.label === MYSTERY_EGG.name ? "Epic" : null;

  async function refreshAfterHatch() {
    const next = await fetchHatchery();
    setData(next);
    setSelectedSlot(1);
    syncServerClock(next.server_now);
  }

  async function dismissReveal() {
    const dest = hatchResult?.post_hatch_destination;
    setHatchPhase(null);
    setHatchResult(null);
    setHatchingEgg(null);
    setIsHatching(false);
    if (dest) {
      navigate(dest, { replace: true });
      return;
    }
    await refreshAfterHatch();
    setStorageRefreshSignal((n) => n + 1);
  }

  async function onHatchFromSlot(slot: HatchSlot) {
    if (!slot.egg || slot.locked || isHatching) return;
    const endsAtMs = Date.parse(slot.egg.hatch_ends_at);
    const nowMs = Date.parse(serverNowIso);
    if (!Number.isFinite(endsAtMs) || nowMs < endsAtMs) return;
    setSelectedSlot(slot.index);
    setIsHatching(true);
    setHatchingEgg(slot.egg);
    setHatchPhase("cracking");
    try {
      const [result] = await Promise.all([
        hatchEgg(slot.egg.id),
        sleep(CRACK_ANIM_MS),
      ]);
      syncServerClock(result.server_now);
      setHatchResult(result);
      setHatchPhase("reveal");
    } catch (e: unknown) {
      alert(getErrorMessage(e));
      setHatchPhase(null);
      setHatchingEgg(null);
      setIsHatching(false);
    }
  }

  if (authLoading) return null;

  return (
    <div className="hatcheryPage" data-phase={phase}>
      <div className="hatcheryWorkbenchLayout">
        <div className="hatcheryLeftColumn">
          <section className="selectedEggPanel selectedEggPanelMain">
            <div className="panelHeader">
              <div>
                <div className="panelTitle">Selected Egg</div>
                <div className="panelSubtext">
                  Incubator chamber for the egg currently on your rack.
                </div>
              </div>
            </div>

            <div className="selectedEggPreviewArea">
              <div className="incubatorGlass" />

              {!selectedEgg ? (
                <div className="selectedPreviewEmpty" />
              ) : (
                <div
                  className={`selectedPreviewFilled${hatchPhase === "cracking" ? " eggBursting" : ""}`}
                >
                  <div className="selectedEggHalo" />

                  {selectedEggIdentity.elementKey ? (
                    <img
                      className={[
                        "eggBigImg",
                        selectedCd.done && hatchPhase === null
                          ? "eggReady"
                          : "",
                        hatchPhase === "cracking" ? "eggCracking" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      src={ELEMENT_EGG_IMAGES[selectedEggIdentity.elementKey]}
                      alt={selectedEggIdentity.label}
                    />
                  ) : (
                    <img
                      className={[
                        "eggBigImg",
                        selectedCd.done && hatchPhase === null
                          ? "eggReady"
                          : "",
                        hatchPhase === "cracking" ? "eggCracking" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      src={MYSTERY_EGG.sprite}
                      alt={selectedEggIdentity.label}
                    />
                  )}

                  <div className="selectedText">
                    <div className="selectedPreviewEyebrow">
                      Incubator Core Activated.
                    </div>

                    <div className="selectedName">
                      {selectedEggIdentity.label}
                    </div>

                    {selectedEggRarity ? (
                      <div className="selectedEggRarity">
                        {selectedEggRarity}
                      </div>
                    ) : null}

                    <div className="selectedSub">{countdownText}</div>

                    <button
                      type="button"
                      className="primaryBtn selectedPreviewHatchBtn"
                      disabled={!canHatchSelected}
                      onClick={() => {
                        if (selected) {
                          void onHatchFromSlot(selected);
                        }
                      }}
                    >
                      {isHatching ? "Hatching..." : "Hatch Egg"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
          <div className="hatcheryBottomRow">
            <div className="hatcheryBottomRowInner">
              <section className="selectedEggStatsInset statsPanelBottom">
                <div className="panelTitle panelTitleSmall">
                  Selected Egg Stats
                </div>

                <div className="statsIntro">
                  {selectedEgg ? (
                    <span className="muted">Base Stats as an Egg</span>
                  ) : (
                    <span className="muted">Select an egg.</span>
                  )}
                </div>

                <div className="statsGrid compactStatsGrid">
                  {STAT_ROWS.map((row) => {
                    const isStrong = selectedEggTraits.strongStats.includes(
                      row.key,
                    );
                    const isWeak = selectedEggTraits.weakStat === row.key;

                    return (
                      <div
                        className={[
                          "statRow",
                          isStrong ? "statRowStrong" : "",
                          isWeak ? "statRowWeak" : "",
                        ].join(" ")}
                        key={row.key}
                      >
                        <div className="statLabel">{row.label}</div>
                        <div className="statValue">
                          {displayedStats[row.key]}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="eggTraitFlavorText">
                  {selectedEggTraits.flavorText}
                </div>
              </section>

              <aside className="incubationInsetPanel shelfPanelBottom">
                <div className="incubationInsetHeader">
                  <div className="panelTitle panelTitleSmall">
                    Incubation Shelf
                  </div>
                  <div className="panelSubtext">Hatch Items!</div>
                </div>

                <div className="itemsGrid">
                  {shelfSlots.map((slot) => (
                    <ItemSlotButton key={slot.id} slot={slot} />
                  ))}
                </div>
              </aside>
            </div>
          </div>
        </div>

        <section className="rackPanel rackPanelSide">
          <div className="panelHeader">
            <div>
              <div className="panelTitle">Egg Rack</div>
              <div className="panelSubtext">
                Put your egg on the rack and see what happens!
              </div>
            </div>
          </div>

          <div className="panelBody eggRackBody">
            <div className="eggGrid eggGridCompact">
              {slots.map((slot) => (
                <EggSlotButton
                  key={slot.index}
                  slot={slot}
                  isSelected={slot.index === selectedSlot}
                  serverNowIso={serverNowIso}
                  isHatching={isHatching}
                  onSelect={() => setSelectedSlot(slot.index)}
                  onHatch={() => void onHatchFromSlot(slot)}
                />
              ))}
            </div>

            {loadErr ? (
              <div className="muted hatcheryError">Error: {loadErr}</div>
            ) : null}
          </div>
        </section>

        <PetStoragePanel
          userId={user?.id}
          refreshSignal={storageRefreshSignal}
          onStorageChanged={() => {
            void loadRef.current();
          }}
        />
      </div>

      {hatchPhase === "reveal" && hatchResult && (
        <HatchRevealOverlay
          result={hatchResult}
          eggRef={hatchingEgg}
          onDismiss={() => {
            void dismissReveal();
          }}
        />
      )}
    </div>
  );
}
