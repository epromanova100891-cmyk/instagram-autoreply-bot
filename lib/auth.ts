import { cookies } from "next/headers";
import {
  CLIENT_SESSION_COOKIE,
  SESSION_COOKIE,
  adminPasswordConfigured,
  clientSessionIsValid,
  sessionIsValid,
} from "./session";

export { CLIENT_SESSION_COOKIE, SESSION_COOKIE, adminPasswordConfigured };

export async function readSession(): Promise<boolean> {
  const store = await cookies();
  return sessionIsValid(store.get(SESSION_COOKIE)?.value);
}

export async function readClientSession(slug: string): Promise<boolean> {
  const store = await cookies();
  return clientSessionIsValid(store.get(CLIENT_SESSION_COOKIE)?.value, slug);
}
