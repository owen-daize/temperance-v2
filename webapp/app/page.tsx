import { getCurrentUser } from "@/lib/auth";
import { HomeView } from "@/components/HomeView";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const user = await getCurrentUser();
  return <HomeView isLoggedIn={Boolean(user)} />;
}
