import { NextResponse } from "next/server";
import { createClient, isValidPlan, listClients, toClientPublic } from "@/lib/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ clients: listClients() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const plan = isValidPlan(body.plan) ? body.plan : "self";
  const instagramAccessToken =
    typeof body.instagramAccessToken === "string" ? body.instagramAccessToken.trim() : "";
  const expiresAt = typeof body.expiresAt === "string" && body.expiresAt.trim() ? body.expiresAt.trim() : null;

  if (!name) return NextResponse.json({ error: "Укажите имя клиента" }, { status: 400 });
  if (!slug) return NextResponse.json({ error: "Укажите slug клиента (латиницей)" }, { status: 400 });
  if (password.length < 4) {
    return NextResponse.json({ error: "Пароль должен быть не короче 4 символов" }, { status: 400 });
  }

  try {
    const client = createClient({
      name,
      slug,
      password,
      plan,
      instagramAccessToken,
      expiresAt,
    });
    return NextResponse.json({ client: toClientPublic(client, 0) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось создать клиента";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
