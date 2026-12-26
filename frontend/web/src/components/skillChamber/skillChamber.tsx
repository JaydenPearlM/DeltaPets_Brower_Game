import type { ReactNode, CSSProperties } from "react";
import type { useKithProgression } from "../Skills/useKithProgression";
import { ALL_SKILLS, type SkillId } from "../Skills/skillsRegistry";
import "./skillChamber.css";
import { getStarterPortrait } from "@/kith/registry/starterPortraits";
import { getKithnaPortrait } from "@/kith/registry/kithnaPortraits";
import { maximumMp, hasBattleMp, type BattleMp } from "@shared/battle/mana";
import type { BattleAction } from "@shared/battle/wildwoodTypes";

type Progression = ReturnType<typeof useKithProgression>;

export type CombatCommands = {
  progression?: Progression;
  selected: Extract<BattleAction, { action: "skill" }>["skillId"] | "guard";
  disabled: boolean;
  mendDisabled: boolean;
  onSelect: (id: CombatCommands["selected"]) => void;
  controls: ReactNode;
  commandAction?: ReactNode;
};

type SkillChamberProps = {
  progressionControl?: ReactNode;
  progression?: Progression;
  combat?: CombatCommands;
  battleMp?: BattleMp;
  battleHp?: { hpCur: number; hpMax: number };
  manaStatus?: "ready" | "loading" | "unavailable";
  pet?: Record<string, any> | null;
  stats?: {
    hp?: number | null;
    atk?: number | null;
    def?: number | null;
    spd?: number | null;
    magi?: number | null;
    mana?: number | null;
  } | null;
};

type SkillCommandStyle = CSSProperties & {
  "--skill-command-bg"?: string;
  "--skill-command-border"?: string;
  "--skill-command-text"?: string;
  "--skill-command-value"?: string;
};

const SLOT_CAP = 4;

const COMMAND_SKILL_IDS: SkillId[] = ["basic-strike", "guard", "mend"];

const ELEMENT_COMMAND_COLORS: Record<
  string,
  Pick<
    SkillCommandStyle,
    | "--skill-command-bg"
    | "--skill-command-border"
    | "--skill-command-text"
    | "--skill-command-value"
  >
> = {
  air: {
    "--skill-command-bg":
      "linear-gradient(180deg, #ffffff 0%, #eef9ff 48%, #ccecff 100%)",
    "--skill-command-border": "#d7f4ff",
    "--skill-command-text": "#24344a",
    "--skill-command-value": "#24344a",
  },
  fire: {
    "--skill-command-bg":
      "linear-gradient(180deg, #ff9a78 0%, #ff4d2f 52%, #a82312 100%)",
    "--skill-command-border": "#ffb19d",
    "--skill-command-text": "#ffffff",
    "--skill-command-value": "#ffffff",
  },
  water: {
    "--skill-command-bg":
      "linear-gradient(180deg, #87ddff 0%, #2f9cff 52%, #1556b8 100%)",
    "--skill-command-border": "#9ad7ff",
    "--skill-command-text": "#ffffff",
    "--skill-command-value": "#ffffff",
  },
  earth: {
    "--skill-command-bg":
      "linear-gradient(180deg, #c8f29a 0%, #7ac35a 52%, #3a7a27 100%)",
    "--skill-command-border": "#c9f3ad",
    "--skill-command-text": "#17300e",
    "--skill-command-value": "#17300e",
  },
  ice: {
    "--skill-command-bg":
      "linear-gradient(180deg, #ffffff 0%, #bdf3ff 48%, #64cae8 100%)",
    "--skill-command-border": "#ffffff",
    "--skill-command-text": "#17445a",
    "--skill-command-value": "#17445a",
  },

  storm: {
    "--skill-command-bg":
      "linear-gradient(180deg, #fffce0 0%, #f5ef36 52%, #b8a900 100%)",
    "--skill-command-border": "#fff9b0",
    "--skill-command-text": "#3a3300",
    "--skill-command-value": "#3a3300",
  },
  light: {
    "--skill-command-bg":
      "linear-gradient(180deg, #fffbd1 0%, #fff06f 48%, #d8a812 100%)",
    "--skill-command-border": "#fff8be",
    "--skill-command-text": "#3f3100",
    "--skill-command-value": "#3f3100",
  },
  shadow: {
    "--skill-command-bg":
      "linear-gradient(180deg, #9b5acc 0%, #522174 52%, #241033 100%)",
    "--skill-command-border": "#c58cff",
    "--skill-command-text": "#ffffff",
    "--skill-command-value": "#ffffff",
  },
  voidborne: {
    "--skill-command-bg":
      "linear-gradient(180deg, #53587f 0%, #1f203a 52%, #0b0c18 100%)",
    "--skill-command-border": "#aab2ff",
    "--skill-command-text": "#ffffff",
    "--skill-command-value": "#ffffff",
  },
  null_element: {
    "--skill-command-bg":
      "linear-gradient(180deg, #53587f 0%, #1f203a 52%, #0b0c18 100%)",
    "--skill-command-border": "#aab2ff",
    "--skill-command-text": "#ffffff",
    "--skill-command-value": "#ffffff",
  },
};

function safeNumber(value: unknown, fallback = 0) {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : fallback;
}

function getPetLevel(pet?: Record<string, any> | null) {
  return Math.max(1, safeNumber(pet?.level, 1));
}

function getPetElementLabel(pet?: Record<string, any> | null) {
  const element = String(pet?.line ?? pet?.element ?? "Element").replace(
    /_/g,
    " ",
  );

  return element
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function getPetElementKey(pet?: Record<string, any> | null) {
  return String(pet?.line ?? pet?.element ?? "air")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

const GUARD_STYLE: React.CSSProperties = {
  background: "linear-gradient(180deg, #fff880 0%, #ffd84c 48%, #efb218 100%)",
  color: "#3c2a00",
};

const MEND_STYLE: React.CSSProperties = {
  background: "linear-gradient(180deg, #b7ffc9 0%, #4ee979 48%, #20994d 100%)",
  color: "#073b18",
};

function getCommandButtonStyle(
  skillId: SkillId,
  pet?: Record<string, any> | null,
): React.CSSProperties | undefined {
  if (skillId === "guard") return GUARD_STYLE;
  if (skillId === "mend") return MEND_STYLE;

  const elementKey = getPetElementKey(pet);
  const vars = ELEMENT_COMMAND_COLORS[elementKey] ?? ELEMENT_COMMAND_COLORS.air;
  return {
    background: vars["--skill-command-bg"],
    color: vars["--skill-command-text"],
  };
}

function getPetName(pet?: Record<string, any> | null) {
  return String(
    pet?.nickname?.trim?.() ||
      pet?.species_name?.trim?.() ||
      pet?.speciesName?.trim?.() ||
      pet?.name?.trim?.() ||
      pet?.species?.replace?.(/_/g, " ") ||
      "Wistpip",
  );
}

function getDisplayName(skillId: SkillId, pet?: Record<string, any> | null) {
  const elementLabel = getPetElementLabel(pet);

  switch (skillId) {
    case "basic-strike":
      return `${elementLabel} Strike`;
    case "species-skill":
      return "Hatchling Species Skill";
    case "lowform-skill":
      return "Lowform Species Skill";
    case "highform-skill":
      return "Highform Species Skill";
    case "legion-skill":
      return "Legion Species Skill";
    case "mythic-legendary-skill":
      return "Mythical Legendary Species Skill";
    default:
      return ALL_SKILLS.find((skill) => skill.id === skillId)?.name ?? skillId;
  }
}

export default function SkillChamber({
  progressionControl,
  progression,
  pet = null,
  stats = null,
  manaStatus = "ready",
  battleMp,
  battleHp,
  combat,
}: SkillChamberProps) {
  const commandSkills = COMMAND_SKILL_IDS.map(id => ({ id, displayName: getDisplayName(id, pet) }));
  const slots = progression?.state?.equippedSlots;
  const unavailable = !progression || progression.error ? "Unavailable" : "Loading...";

  const petName = getPetName(pet);
  const petLevel = getPetLevel(pet);
  const petPreviewUrl =
    getStarterPortrait(pet?.species, pet?.stage) ||
    getKithnaPortrait(pet?.species, pet?.stage) ||
    getKithnaPortrait(pet?.name) ||
    getStarterPortrait(pet?.name) ||
    pet?.portrait_url ||
    pet?.sprite_url ||
    pet?.image_url;

  // Saved Mana excludes passive modifiers in both existing data paths.
  const savedMana: unknown = stats?.mana ?? pet?.mana;
  const effects: unknown = pet?.passive_trait_effects;
  const passiveMana =
    effects && typeof effects === "object" && "mana" in effects
      ? effects.mana
      : 0;
  const resource = battleMp && hasBattleMp(battleMp) ? battleMp : null;
  const maxMp = battleMp
    ? (resource?.mpMax ?? null)
    : manaStatus === "ready"
      ? maximumMp(savedMana, passiveMana)
      : null;
  const mpLabel = resource
    ? `${resource.mpCur} / ${resource.mpMax}`
    : battleMp
      ? "MP unavailable"
      : manaStatus === "loading"
        ? "Loading MP…"
        : `Max ${maxMp ?? "Unavailable"}`;
  const portraitTransform =
    petPreviewUrl === getStarterPortrait("earth_starter", "hatchling")
      ? "translateY(-22%) scale(1.5)"
      : petPreviewUrl === getKithnaPortrait("kithna_magmado")
        ? "translate(12%, 12%) scale(1.1)"
        : petPreviewUrl === getKithnaPortrait("kithna_clodian")
          ? "translate(28%, 24%) scale(1.5)"
          : petPreviewUrl === getKithnaPortrait("kithna_pebelin")
            ? "translateY(8%) scale(1.15)"
            : "none";

  return (
    <section
      className="skillsPanel dp-standard-panel"
      aria-label="Skills Chamber"
    >
      <header className="skillsPanelHeader">
        <div className="skillsHeaderTopRow">
          <div className="skillsPanelHeaderCopy">
            <h2 className="skillsTitle">Skills Chamber</h2>
            {progressionControl}
          </div>
        </div>
      </header>

      <div className="skillChamberControlsRow">
        <div className="skillChamberCommandGrid" aria-label="Starter commands">
          {commandSkills.map((skill) => {
            return (
              <button
                type="button"
                key={skill.id}
                className={`skillChamberCommand skillChamberCommand--${skill.id}`}
                style={getCommandButtonStyle(skill.id as SkillId, pet)}
                disabled={
                  combat
                    ? combat.disabled ||
                      (skill.id === "mend" && combat.mendDisabled)
                    : true
                }
                aria-pressed={combat ? combat.selected === skill.id : undefined}
                onClick={() => {
                  if (combat) {
                    if (
                      !combat.disabled &&
                      (skill.id === "basic-strike" ||
                        skill.id === "guard" ||
                        (skill.id === "mend" && !combat.mendDisabled))
                    )
                      combat.onSelect(skill.id);
                  }
                }}
              >
                <span>
                  {skill.displayName}
                  {combat && skill.id === "mend" ? " (1 MP)" : ""}
                </span>
              </button>
            );
          })}
          {combat?.commandAction}
        </div>

      </div>

      <section className="skillInventoryPanel" aria-label="Battle skills">
        <div className="skillChamberStatusRow">
          <div className="skillChamberPetBadge">
            <strong
              className={
                petName.toLowerCase() === "novawhisp"
                  ? "is-novawhisp"
                  : undefined
              }
            >
              {petName.toUpperCase()}
            </strong>
            <span>LV {petLevel}</span>
          </div>

          <div className="skillChamberBars" aria-label="Pet battle vitals">
            <div className="skillChamberBarLine">
              <span>HP</span>
              <div className="skillChamberMp">
                <div className="skillChamberBarTrack">
                  <i
                    className="skillChamberBarFill skillChamberBarFill--hp"
                    style={
                      battleHp
                        ? {
                            width:
                              battleHp.hpMax > 0
                                ? (battleHp.hpCur / battleHp.hpMax) * 100 + "%"
                                : "0%",
                          }
                        : undefined
                    }
                  />
                </div>
                {battleHp && (
                  <small>
                    {battleHp.hpCur} / {battleHp.hpMax}
                  </small>
                )}
              </div>
            </div>

            <div className="skillChamberBarLine">
              <span>MP</span>
              <div className="skillChamberMp" aria-label={`MP: ${mpLabel}`}>
                <div className="skillChamberBarTrack" aria-hidden="true">
                  <i
                    className="skillChamberBarFill skillChamberBarFill--mp"
                    style={{
                      width:
                        resource && resource.mpMax > 0
                          ? `${(resource.mpCur / resource.mpMax) * 100}%`
                          : "0%",
                    }}
                  />
                </div>
                <small>{mpLabel}</small>
              </div>
            </div>
          </div>
        </div>

        <div className="skillChamberCommandPanel">
          <div
            className="skillChamberCommandOrb"
            style={getCommandButtonStyle("basic-strike", pet)}
            aria-label="Pet battle image slot"
          >
            {petPreviewUrl ? (
              <img
                className="skillChamberCommandOrbImage"
                style={{ transform: portraitTransform }}
                src={petPreviewUrl}
                alt={petName}
              />
            ) : null}
          </div>

          <div
            className="skillChamberBattleSlots"
            aria-label="Learned skill slots"
          >
            {Array.from({ length: SLOT_CAP }).map((_, index) => {
              const entry = slots?.find(row => row.slot === index + 1);
              const skill = entry?.skill;
              const label = !entry ? unavailable : skill ? skill.definition?.name ?? "Saved skill" : "Empty";
              return (
                <div
                  key={index}
                  className={`skillChamberBattleSlot ${skill ? "is-filled" : "is-empty"}`}
                >
                  <span>Slot {index + 1}</span>
                  <strong>{label}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {combat?.controls}

      {progression?.error && !combat?.progression && (
        <button type="button" className="dp-btn dp-btn--blue" onClick={progression.reload}>Retry saved skills</button>
      )}
    </section>
  );
}
