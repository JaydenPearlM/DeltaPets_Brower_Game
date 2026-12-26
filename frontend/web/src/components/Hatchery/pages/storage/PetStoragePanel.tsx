import { useEffect, useMemo, useState } from "react";
import {
  PARTY_SLOT_COUNT,
  type StoragePet,
  usePetStorage,
} from "./usePetStorage";
import MainTeam from "../../../MainTeam/mainTeam";
import {
  ELEMENT_EGG_NAMES,
  findNonStarterSpeciesById,
  SHARED_SPECIES,
  VELUNE,
} from "@shared/pets/species";
import prismaticEggPng from "@/kith/assets/eggs/eggs/prismatic_egg/prismatic_egg.png";
import velunePng from "@/kith/assets/legendary/velune.png";
import tideEggPng from "@/kith/assets/eggs/eggs/tide_egg/tide_normal.png";
import emberEggPng from "@/kith/assets/eggs/eggs/ember_egg/ember_normal.png";
import groveEggPng from "@/kith/assets/eggs/eggs/grove_egg/grove_normal.png";
import zephyrEggPng from "@/kith/assets/eggs/eggs/zephyr_egg/zephyr_normal.png";
import frostveilEggPng from "@/kith/assets/eggs/eggs/frostviel_egg/frostviel_normal.png";
import stormEggPng from "@/kith/assets/eggs/eggs/storm_egg/storm_normal.png";
import dawnshardEggPng from "@/kith/assets/eggs/eggs/light_egg/light_normal.png";
import eclipseEggPng from "@/kith/assets/eggs/eggs/eclipse_egg/eclipse_normal.png";
import voidborneEggPng from "@/kith/assets/eggs/eggs/Voidborne_egg/voidborne_normal.png";
import { getStarterPortrait } from "@/kith/registry/starterPortraits";
import { preHatchlingDisplay } from "@/kith/registry/preHatchlingPortraits";
import { getKithnaPortrait } from "@/kith/registry/kithnaPortraits";
import "./PetStoragePanel.css";

type PetStoragePanelProps = {
  userId?: string;
  refreshSignal?: number;
  onStorageChanged?: () => void;
};

type DragPayload = {
  petId: string;
  source: "team" | "storage";
  fromSlotIndex?: number | null;
  isEgg: boolean;
};

const STAT_ROWS = [
  { key: "hp", label: "HP" },
  { key: "atk", label: "ATK" },
  { key: "magi", label: "MAGI" },
  { key: "def", label: "DEF" },
  { key: "spd", label: "SPD" },
  { key: "mana", label: "MANA" },
] as const;

const ELEMENT_LINE_KEYS = new Set<string>(Object.keys(ELEMENT_EGG_NAMES));
const STARTER_SPECIES_IDS = new Set<string>(
  SHARED_SPECIES.map((species) => species.id),
);

const ELEMENT_EGG_IMAGES: Record<string, string> = {
  null: voidborneEggPng,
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

function formatStorageName(value: string) {
  return value.replace(/\s+Egg$/i, "");
}

function resolveEggIdentity(
  egg?: { line?: string | null; species?: string | null } | null,
): {
  label: string;
  toneClass: string;
} {
  if (egg?.species === VELUNE.id) {
    return { label: VELUNE.eggName, toneClass: "tone-air" };
  }

  if (STARTER_SPECIES_IDS.has(String(egg?.species ?? "").trim())) {
    return { label: "Prismatic Egg", toneClass: "tone-default" };
  }

  const value = String(egg?.line ?? "")
    .trim()
    .toLowerCase();

  if (ELEMENT_LINE_KEYS.has(value)) {
    return {
      label: ELEMENT_EGG_NAMES[value as keyof typeof ELEMENT_EGG_NAMES],
      toneClass: getToneClass(value),
    };
  }

  return { label: "Prismatic Egg", toneClass: "tone-default" };
}

function getToneClass(line?: string | null) {
  const value = String(line ?? "")
    .trim()
    .toLowerCase();

  switch (value) {
    case "fire":
      return "tone-fire";
    case "water":
      return "tone-water";
    case "earth":
      return "tone-earth";
    case "air":
      return "tone-air";
    case "ice":
      return "tone-ice";
    case "storm":
      return "tone-storm";
    case "light":
      return "tone-light";
    case "shadow":
      return "tone-shadow";
    case "null":
      return "tone-null";
    default:
      return "tone-default";
  }
}

function normalizeDragPayload(raw: string): DragPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<DragPayload>;

    if (!parsed.petId || !parsed.source) return null;
    if (parsed.source !== "team" && parsed.source !== "storage") return null;

    return {
      petId: parsed.petId,
      source: parsed.source,
      fromSlotIndex:
        typeof parsed.fromSlotIndex === "number" ? parsed.fromSlotIndex : null,
      isEgg: Boolean(parsed.isEgg),
    };
  } catch {
    return null;
  }
}

function writeDragPayload(
  event: React.DragEvent<HTMLElement | HTMLDivElement>,
  payload: DragPayload,
) {
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("application/json", JSON.stringify(payload));
}

function StoragePetStatsTooltip(props: { pet: StoragePet }) {
  const { pet } = props;

  return (
    <div className="storagePetTooltip" role="tooltip">
      <div className="storagePetTooltipGrid">
        {STAT_ROWS.map((row) => (
          <div key={row.key} className="storagePetTooltipRow">
            <span>{row.label}</span>
            <strong>{pet[row.key] ?? 0}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function storageName(pet: StoragePet) {
  return preHatchlingDisplay(pet.stage, pet.line)?.name ?? pet.name?.trim();
}

function StoragePetCard(props: {
  pet: StoragePet;
  isDragging: boolean;
  onDragStart: (event: React.DragEvent<HTMLElement>, pet: StoragePet) => void;
  onDragEnd: () => void;
  onMoveEggToIncubator?: (petId: string) => void;
  onMovePetToParty?: (petId: string) => void;
  onSelectPet?: (pet: StoragePet) => void;
  targetSlot: number | null;
  isWorking: boolean;
  incubatorBusy: boolean;
  favoriteBusy: boolean;
  onFavorite: (petId: string, favorite: boolean) => void;
}) {
  const {
    pet,
    isDragging,
    onDragStart,
    onDragEnd,
    onMoveEggToIncubator,
    onSelectPet,
    isWorking,
    incubatorBusy,
    favoriteBusy,
    onFavorite,
  } = props;

  const isEgg =
    String(pet.stage ?? "")
      .trim()
      .toLowerCase() === "egg";
  const draggable = !isEgg;
  const eggIdentity = isEgg ? resolveEggIdentity(pet) : null;
  const isStarterEgg = isEgg && eggIdentity?.label === "Prismatic Egg";
  const isStarterPet =
    !isEgg && STARTER_SPECIES_IDS.has(String(pet.species ?? "").trim());
  const isVelune = pet.species === VELUNE.id;
  const rarity = String(
    pet.rarity || findNonStarterSpeciesById(pet.species)?.rarity ||
      (isStarterEgg || isStarterPet ? "epic" : ""),
  ).trim().toLowerCase();
  const rarityLabel = ["common", "uncommon", "rare", "epic"].includes(rarity)
    ? rarity.charAt(0).toUpperCase() + rarity.slice(1)
    : null;

  const pre = preHatchlingDisplay(pet.stage, pet.line);
  const displayName = storageName(pet);
  const petPortrait = pre ? pre.portrait :
    getStarterPortrait(pet.species, pet.stage) ||
    getKithnaPortrait(pet.species, pet.stage) ||
    getKithnaPortrait(pet.name) ||
    getStarterPortrait(pet.name) ||
    pet.portrait_url ||
    null;

  return (
    <article
      className={[
        "storagePetCard",
        "storagePetCardWithTooltip",
        isEgg ? eggIdentity!.toneClass : getToneClass(pet.line),
        pet.is_active ? "isActivePet" : "",
        isDragging ? "isDragging" : "",
      ].join(" ")}
      draggable={draggable}
      onDragStart={(event) => {
        if (!draggable) return;
        onDragStart(event, pet);
      }}
      onDragEnd={onDragEnd}
      onClick={(event) => {
        if (
          isEgg ||
          (event.target instanceof Element && event.target.closest("button"))
        ) {
          return;
        }
        onSelectPet?.(pet);
      }}
      title={
        isEgg
          ? "Eggs stay out of Main Team. Use the incubator button."
          : "Drag pet to team or move it back from team."
      }
    >
      <button
        type="button"
        className="storageFavorite"
        draggable={false}
        disabled={favoriteBusy || pet.is_favorite === undefined}
        aria-pressed={pet.is_favorite === true}
        aria-label={pet.is_favorite === undefined ? "Favorite status unavailable" :
          `${pet.is_favorite ? "Unfavorite" : "Favorite"} ${displayName || "Kith"}`}
        title={pet.is_favorite ? "Favorited and protected" : "Favorite to protect this Kith"}
        onClick={(event) => {
          event.stopPropagation();
          onFavorite(pet.id, !pet.is_favorite);
        }}
      >
        {pet.is_favorite ? "★" : "☆"}
      </button>
      <div className="storagePetBody">
        <div className={["storagePetOrb", isEgg ? "isEgg" : "isPet"].join(" ")}>
          {isEgg ? (
            <img
              className="storageEggImage"
              src={
                isStarterEgg
                  ? prismaticEggPng
                  : (ELEMENT_EGG_IMAGES[
                      String(pet.line ?? "")
                        .trim()
                        .toLowerCase()
                    ] ?? prismaticEggPng)
              }
              alt={eggIdentity!.label}
            />
          ) : petPortrait || isVelune ? (
            <img
              className="storagePetPortrait"
              src={petPortrait || velunePng}
              alt={displayName || "Stored pet"}
            />
          ) : (
            <div className="storagePetOrbInner">
              {displayName?.charAt(0).toUpperCase() || "D"}
            </div>
          )}
        </div>

        <div className="storagePetIdentity">
          <div className="storagePetName">
            {isEgg
              ? formatStorageName(eggIdentity!.label)
              : displayName || "Unnamed Delta"}
          </div>

          {!isVelune && rarityLabel ? (
            <span className={`storageRarityBadge ${rarity}`}>{rarityLabel}</span>
          ) : null}
          {isVelune ? (
            <span className="storageRarityBadge epic">
              Mythical Legendary · Trainer Lv. {VELUNE.requiredTrainerLevel}
            </span>
          ) : null}
        </div>
      </div>

      <div className="storageActionRow">
        {isEgg ? (
          <button
            type="button"
            className="btn btn-blue storageActionBtn"
            disabled={incubatorBusy}
            onClick={() => onMoveEggToIncubator?.(pet.id)}
          >
            {incubatorBusy ? "Incubator Busy" : "Incubate"}
          </button>
        ) : (
          <>
            <div className="dragHandleHint">Drag to team</div>

            <button
              type="button"
              className="btn btn-pearl storageActionBtn storageActionBtn--options"
              disabled={isWorking}
              onClick={() => onSelectPet?.(pet)}
            >
              {isWorking ? "Moving..." : "Options"}
            </button>
          </>
        )}
      </div>

      {!isEgg ? <StoragePetStatsTooltip pet={pet} /> : null}
    </article>
  );
}

export function PetStoragePanel(props: PetStoragePanelProps) {
  const { userId, refreshSignal, onStorageChanged } = props;
  const [search, setSearch] = useState("");
  const [selectedPartySlot, setSelectedPartySlot] = useState<number | null>(1);
  const [mobilePetAction, setMobilePetAction] = useState<{
    pet: StoragePet;
    source: "team" | "storage";
    slotIndex?: number;
  } | null>(null);
  const [mobilePetActionError, setMobilePetActionError] = useState("");

  const [draggingPetId, setDraggingPetId] = useState<string | null>(null);
  const [dragOverSlotIndex, setDragOverSlotIndex] = useState<number | null>(
    null,
  );
  const [isStorageDragOver, setIsStorageDragOver] = useState(false);

  const {
    pets,
    partySlots,
    firstEmptyPartySlot,
    loading,
    error,
    favoriteError,
    favoriteBusy,
    setFavorite,
    workingPetId,
    workingSlotIndex,
    incubatingEggs,
    assignPetToParty,
    storePet,
    moveEggToIncubator,
    normalizeStage,
    reload,
  } = usePetStorage({ userId, onMutated: onStorageChanged });

  useEffect(() => {
    if (!refreshSignal) return;
    void reload();
  }, [refreshSignal, reload]);

  const filteredPets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pets;

    return pets.filter((pet) => {
      const haystack = [
        storageName(pet) ?? "",
        pet.stage ?? "",
        pet.line ?? "",
        pet.location ?? "",
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [pets, search]);

  const partyCount = partySlots.filter((slot) => slot.petId).length;
  const targetSlot = firstEmptyPartySlot ?? selectedPartySlot;
  const incubatingEgg = incubatingEggs[0] ?? null;

  function clearDragState() {
    setDraggingPetId(null);
    setDragOverSlotIndex(null);
    setIsStorageDragOver(false);
  }

  function handleStorageDragStart(
    event: React.DragEvent<HTMLElement>,
    pet: StoragePet,
  ) {
    setDraggingPetId(pet.id);

    writeDragPayload(event, {
      petId: pet.id,
      source: "storage",
      fromSlotIndex: null,
      isEgg: normalizeStage(pet.stage) === "egg",
    });
  }

  function handleTeamDragStart(
    event: React.DragEvent<HTMLDivElement>,
    pet: StoragePet,
    slotIndex: number,
  ) {
    setDraggingPetId(pet.id);

    writeDragPayload(event, {
      petId: pet.id,
      source: "team",
      fromSlotIndex: slotIndex,
      isEgg: normalizeStage(pet.stage) === "egg",
    });
  }

  async function handleMoveStoredPetToTeam(petId: string) {
    if (!targetSlot) return;

    await assignPetToParty(petId, targetSlot);
    setSelectedPartySlot(targetSlot);
  }

  function openMobilePetAction(
    pet: StoragePet,
    source: "team" | "storage",
    slotIndex?: number,
  ) {
    if (!window.matchMedia("(max-width: 430px)").matches) return;
    setMobilePetActionError("");
    setMobilePetAction({ pet, source, slotIndex });
  }

  async function handleMobileMoveToSlot(slotIndex: number) {
    if (!mobilePetAction) return;

    try {
      setMobilePetActionError("");
      await assignPetToParty(mobilePetAction.pet.id, slotIndex);
      setSelectedPartySlot(slotIndex);
      setMobilePetAction(null);
    } catch (moveError) {
      setMobilePetActionError(
        moveError instanceof Error
          ? moveError.message
          : "Failed to move pet to Kith Team.",
      );
    }
  }

  async function handleMobileMoveToStorage() {
    if (!mobilePetAction || mobilePetAction.source !== "team") return;

    try {
      setMobilePetActionError("");
      await storePet(mobilePetAction.pet.id);
      setMobilePetAction(null);
    } catch (moveError) {
      setMobilePetActionError(
        moveError instanceof Error
          ? moveError.message
          : "Failed to move pet to storage.",
      );
    }
  }

  async function handleDropToTeam(
    event: React.DragEvent<HTMLElement>,
    slotIndex: number,
  ) {
    event.preventDefault();

    const payload = normalizeDragPayload(
      event.dataTransfer.getData("application/json"),
    );

    clearDragState();

    if (!payload) return;

    if (payload.isEgg) {
      window.alert("Eggs cannot be dragged into the Main Team.");
      return;
    }

    try {
      await assignPetToParty(payload.petId, slotIndex);
      setSelectedPartySlot(slotIndex);
    } catch (dropError) {
      window.alert(
        dropError instanceof Error
          ? dropError.message
          : "Failed to move pet to Main Team.",
      );
    }
  }

  async function handleDropToStorage(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();

    const payload = normalizeDragPayload(
      event.dataTransfer.getData("application/json"),
    );

    clearDragState();

    if (!payload) return;
    if (payload.source !== "team") return;

    try {
      await storePet(payload.petId);
    } catch (dropError) {
      window.alert(
        dropError instanceof Error
          ? dropError.message
          : "Failed to move pet to storage.",
      );
    }
  }

  function allowDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }

  return (
    <aside className="storagePanel">
      <div className="panelHeader storageHeader">
        <div>
          <div className="panelTitle">Main Team + Storage</div>
          <div className="panelSubtext">
            Drag pets between Main Team and Storage. Eggs never enter the Main
            Team.
          </div>
        </div>

        <div className="storageHeaderMeta">
          <div className="storageHeaderMetaTop">
            {partyCount}/{PARTY_SLOT_COUNT} Filled
          </div>
          <div className="storageHeaderMetaBottom">
            Selected Slot: <strong>{targetSlot ?? ""}</strong>
          </div>
        </div>
      </div>

      <section className="mainPartyInlineSection">
        <MainTeam
          partySlots={partySlots}
          selectedPartySlot={selectedPartySlot}
          workingPetId={workingPetId}
          workingSlotIndex={workingSlotIndex}
          dragOverSlotIndex={dragOverSlotIndex}
          onSelectSlot={setSelectedPartySlot}
          onSelectPet={(pet, slotIndex) =>
            openMobilePetAction(pet, "team", slotIndex)
          }
          onDragStartPet={handleTeamDragStart}
          onDragEndPet={clearDragState}
          onDragOverSlot={allowDrop}
          onDragEnterSlot={(slotIndex) => setDragOverSlotIndex(slotIndex)}
          onDragLeaveSlot={(slotIndex) => {
            if (dragOverSlotIndex === slotIndex) {
              setDragOverSlotIndex(null);
            }
          }}
          onDropOnSlot={handleDropToTeam}
        />
      </section>

      <div className="storageSectionDivider" />

      <section
        className={[
          "storedPetsInlineSection",
          isStorageDragOver ? "dragOverStorage" : "",
        ].join(" ")}
        onDragOver={allowDrop}
        onDragEnter={() => setIsStorageDragOver(true)}
        onDragLeave={() => setIsStorageDragOver(false)}
        onDrop={handleDropToStorage}
      >
        <div className="storageSectionTop">
          <div className="storedPetsSectionHeader storageSectionCopy">
            <div className="panelTitle panelTitleSmall">Storage</div>
            <div className="panelSubtext">
              Pets and eggs currently held in storage.
            </div>
          </div>
        </div>

        <div className="storageSearchWrap">
          <input
            type="text"
            className="storageSearchInput"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search pets or eggs..."
          />
        </div>

        {!loading && !error && search.trim().length > 0 && filteredPets.length === 0 && (
          <div role="status">
            <div className="storageEmptyTitle">Nothing matches that search.</div>
            <div className="storageEmptyText">Try a different search.</div>
          </div>
        )}

        <div className="storageGridScroll">
          {loading ? (
            <div className="storageEmptyState">
              <div className="storageEmptyTitle">Loading storage...</div>
              <div className="storageEmptyText">
                Pulling your Deltas out of the database cave.
              </div>
            </div>
          ) : (
            <div className="storagePetGrid">
              {filteredPets.map((pet) => (
                <StoragePetCard
                  key={pet.id}
                  pet={pet}
                  favoriteBusy={favoriteBusy}
                  onFavorite={(petId, favorite) => void setFavorite(petId, favorite)}
                  isDragging={draggingPetId === pet.id}
                  onDragStart={handleStorageDragStart}
                  onDragEnd={clearDragState}
                  onMoveEggToIncubator={(petId) =>
                    void moveEggToIncubator(petId)
                  }
                  onMovePetToParty={(petId) =>
                    void handleMoveStoredPetToTeam(petId)
                  }
                  onSelectPet={(selectedPet) =>
                    openMobilePetAction(selectedPet, "storage")
                  }
                  targetSlot={targetSlot}
                  isWorking={workingPetId === pet.id}
                  incubatorBusy={Boolean(incubatingEgg)}
                />
              ))}
            </div>
          )}
        </div>

        {error ? <div className="storageErrorText">Error: {error}</div> : null}
        {favoriteError ? <div className="storageErrorText" role="alert">{favoriteError}</div> : null}
      </section>

      {mobilePetAction ? (
        <div
          className="mobilePetActionBackdrop"
          role="presentation"
          onClick={() => setMobilePetAction(null)}
        >
          <section
            className="mobilePetActionMenu dp-blue-grid-panel"
            role="dialog"
            aria-modal="true"
            aria-label={`Move ${storageName(mobilePetAction.pet) || "pet"}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobilePetActionHeader">
              <div>
                <div className="mobilePetActionTitle">
                  {storageName(mobilePetAction.pet) || "Unnamed Delta"}
                </div>
                <div className="mobilePetActionSubtext">
                  Choose where this pet should go.
                </div>
              </div>
            </div>

            {mobilePetAction.source === "team" ? (
              <button
                type="button"
                className="btn btn-gold mobilePetActionButton mobilePetActionStorageButton"
                disabled={workingPetId !== null}
                onClick={() => void handleMobileMoveToStorage()}
              >
                Put in Storage
              </button>
            ) : null}

            <div className="mobilePetActionSlots">
              {Array.from({ length: PARTY_SLOT_COUNT }, (_, index) => {
                const slotIndex = index + 1;
                const slotPet = partySlots[index]?.pet ?? null;
                const isCurrentSlot =
                  mobilePetAction.source === "team" &&
                  mobilePetAction.slotIndex === slotIndex;

                return (
                  <button
                    key={slotIndex}
                    type="button"
                    className="btn mobilePetActionButton mobilePetActionSlotButton"
                    disabled={isCurrentSlot || workingPetId !== null}
                    onClick={() => void handleMobileMoveToSlot(slotIndex)}
                  >
                    Slot {slotIndex}
                    <span>
                      {isCurrentSlot
                        ? "Current slot"
                        : slotPet
                          ? `Swap with ${slotPet.name?.trim() || "pet"}`
                          : "Empty"}
                    </span>
                  </button>
                );
              })}
            </div>

            {mobilePetActionError ? (
              <div className="mobilePetActionError">{mobilePetActionError}</div>
            ) : null}

            <button
              type="button"
              className="btn btn-pearl mobilePetActionPearlClose"
              onClick={() => setMobilePetAction(null)}
            >
              Close
            </button>
          </section>
        </div>
      ) : null}
    </aside>
  );
}
