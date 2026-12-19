import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await readSession())) redirect("/login");
  return <Dashboard />;
}
