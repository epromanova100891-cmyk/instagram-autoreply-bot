import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!(await readSession())) redirect("/login");
  return <Dashboard />;
}
