import { notFound, redirect } from "next/navigation";
import { ClientDashboard } from "@/components/ClientDashboard";
import { readClientSession } from "@/lib/auth";
import { getClientBySlug } from "@/lib/clients";

export const dynamic = "force-dynamic";

export default async function ClientCabinetPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const client = getClientBySlug(slug);
  if (!client) notFound();
  if (!(await readClientSession(slug))) {
    redirect(`/c/${encodeURIComponent(slug)}/login`);
  }
  return <ClientDashboard slug={client.slug} initialName={client.name} />;
}
