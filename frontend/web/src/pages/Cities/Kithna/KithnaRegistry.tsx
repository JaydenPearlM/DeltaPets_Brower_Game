import { useNavigate } from "react-router-dom";
import { useGame } from "@/app/providers/GameProvider";
import LostKithRegistry from "@/pages/petsPage/components/LostKithRegistry/LostKithRegistry";
import { RegistryAdoptionCenter, RegistryEggBuyer, RegistryWallet } from "./RegistryExchange";

export default function KithnaRegistry() {
  const navigate = useNavigate();
  const { bumpRefreshKey } = useGame();

  return (
    <LostKithRegistry
      open
      onClose={() => navigate("/cities/kithna")}
      onRecovered={bumpRefreshKey}
      wallet={<RegistryWallet />}
      eggBuyer={<RegistryEggBuyer />}
      adoptionCenter={<RegistryAdoptionCenter />}
    />
  );
}
