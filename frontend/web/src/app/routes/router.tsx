import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate, useLocation } from "react-router-dom";
import App from "../App";
import PublicPage from "../../pages/Public/PublicPage";
import { useAuth } from "../providers/useAuth";
import AuthCallback from "./AuthCallback";
import FirstEntry from "./FirstEntry";
import { AlphaAccessGate } from "../../components/AlphaAccess_temp/AlphaAccessGate";

const ParkPage = lazy(() => import("../../pages/park/park"));
const KithnaMap = lazy(() => import("../../pages/Cities/Kithna/KithnaMap"));
const WildwoodPage = lazy(
  () => import("../../pages/Cities/Kithna/Wildwood/WildwoodPage"),
);
const Homepage = lazy(() => import("../../pages/Homepage/homepage"));
const CreatePage = lazy(() => import("../../pages/cutscene/create"));
const RescueEggReveal = lazy(
  () => import("../../pages/cutscene/rescueEggReveal"),
);
const KithnaRegistry = lazy(() => import("../../pages/Cities/Kithna/KithnaRegistry"));
const PetPage = lazy(() => import("../../pages/petsPage/PetPage"));
const PetPlayTest = lazy(() => import("../../pages/dev/PetPlayTest"));
const FarmPage = lazy(() => import("../../pages/farm/petFarmFood"));
const HatcheryPage = lazy(
  () => import("../../components/Hatchery/pages/HatcheryPage"),
);

const ProfilePage = lazy(() => import("../../pages/profile/ProfilePage"));
const PlayerProfilePage = lazy(
  () => import("../../pages/profile/PlayerProfilePage"),
);
const BattleArenaPage = lazy(
  () => import("../../pages/battleArena/BattleArenaPage"),
);
const BattleDungeonsPage = lazy(
  () => import("../../pages/battleDungeons/BattleDungeonsPage"),
);
const GymPage = lazy(() => import("../../pages/gym/gym"));
const FirstRevealTrailer = lazy(
  () => import("../../components/Video_hatch/FirstRevealTrailer"),
);

const ComingSoonPage = lazy(() =>
  import("../../pages/Soon/ComingSoonPage").then((module) => ({
    default: module.ComingSoonPage,
  })),
);

const FoodMerchantPage = lazy(
  () => import("../../pages/Cities/Kithna/merchant/kithna_Food_Shop"),
);
const KithnaThriftShop = lazy(
  () => import("../../pages/Cities/Kithna/merchant/Kithna_Thrift_Shop"),
);

function PageLoader() {
  return <div style={{ padding: 16 }}>Loading...</div>;
}

function withSuspense(element: React.ReactNode) {
  return <Suspense fallback={<PageLoader />}>{element}</Suspense>;
}

function NotFound() {
  return <div style={{ padding: 16 }}>404 — Page not found</div>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader />;
  }

  if (!user) {
    return <Navigate to="/signin" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}

export const router = createBrowserRouter([
  ...(["support", "privacy-policy", "terms-of-service"] as const).map((page) => ({
    path: `/${page}`,
    element: <PublicPage page={page} />,
  })),
  {
    path: "/showcase",
    element: withSuspense(<FirstRevealTrailer />),
  },
  {
    path: "authcallback",
    element: <AuthCallback />,
  },
  {
    path: "/",
    element: (
      <AlphaAccessGate>
        <App />
      </AlphaAccessGate>
    ),
    children: [
      { index: true, element: withSuspense(<Homepage />) },
      { path: "home", element: withSuspense(<Homepage />) },

      { path: "signup", element: withSuspense(<Homepage />) },
      { path: "signin", element: withSuspense(<Homepage />) },

      {
        path: "first-entry",
        element: (
          <ProtectedRoute>
            <FirstEntry />
          </ProtectedRoute>
        ),
      },
      {
        path: "create",
        element: withSuspense(
          <ProtectedRoute>
            <CreatePage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "rescue-reveal",
        element: withSuspense(
          <ProtectedRoute>
            <RescueEggReveal />
          </ProtectedRoute>,
        ),
      },

      {
        path: "pets",
        element: withSuspense(
          <ProtectedRoute>
            <PetPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "pet",
        element: withSuspense(
          <ProtectedRoute>
            <PetPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "dev/pet-play-test",
        element: withSuspense(
          <ProtectedRoute>
            <PetPlayTest />
          </ProtectedRoute>,
        ),
      },
      {
        path: "hatchery",
        element: withSuspense(
          <ProtectedRoute>
            <HatcheryPage />
          </ProtectedRoute>,
        ),
      },

      {
        path: "farm",
        element: withSuspense(
          <ProtectedRoute>
            <FarmPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "gym",
        element: withSuspense(
          <ProtectedRoute>
            <GymPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "battle-arena",
        element: withSuspense(
          <ProtectedRoute>
            <BattleArenaPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "battle-dungeons",
        element: withSuspense(
          <ProtectedRoute>
            <BattleDungeonsPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "park",
        element: withSuspense(
          <ProtectedRoute>
            <ParkPage />
          </ProtectedRoute>,
        ),
      },

      {
        path: "cities",
        element: withSuspense(
          <ProtectedRoute>
            <ComingSoonPage pageName="Cities" />
          </ProtectedRoute>,
        ),
      },
      {
        path: "profile",
        element: withSuspense(
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>,
        ),
      },

      {
        path: "profile/:playerId",
        element: withSuspense(
          <ProtectedRoute>
            <PlayerProfilePage />
          </ProtectedRoute>,
        ),
      },

      {
        path: "cities/kithna",
        element: withSuspense(
          <ProtectedRoute>
            <KithnaMap />
          </ProtectedRoute>,
        ),
      },

      {
        path: "kithna/food",
        element: withSuspense(
          <ProtectedRoute>
            <FoodMerchantPage />
          </ProtectedRoute>,
        ),
      },

      {
        path: "kithna/registry",
        element: withSuspense(
          <ProtectedRoute>
            <KithnaRegistry />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/thriftstore",
        element: withSuspense(
          <ProtectedRoute>
            <KithnaThriftShop />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/wildwood",
        element: withSuspense(
          <ProtectedRoute>
            <WildwoodPage />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/health",
        element: withSuspense(
          <ProtectedRoute>
            <ComingSoonPage pageName="Health Merchant" />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/relics",
        element: withSuspense(
          <ProtectedRoute>
            <ComingSoonPage pageName="Relic Store" />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/armor",
        element: withSuspense(
          <ProtectedRoute>
            <ComingSoonPage pageName="Armor Merchant" />
          </ProtectedRoute>,
        ),
      },
      {
        path: "kithna/weapons",
        element: withSuspense(
          <ProtectedRoute>
            <ComingSoonPage pageName="Weapon Merchant" />
          </ProtectedRoute>,
        ),
      },
    ],
  },

  { path: "*", element: <NotFound /> },
]);
