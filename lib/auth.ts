import { cookies } from "next/headers";
import { SESSION_COOKIE, adminPasswordConfigured, sessionIsValid } from "./session";

export { SESSION_COOKIE, adminPasswordConfigured };

export async function readSession(): Promise<boolean> {
  const store = await cookies();
  return sessionIsValid(store.get(SESSION_COOKIE)?.value);
}
