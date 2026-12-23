import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage<Headers>();

export const currentRequest = () => storage.getStore() ?? new Headers();

type Outcome<T> =
  { result: T } | { redirect: string } | { status: 404 } | { crash: unknown };

/**
 * Runs server code as the person with this session cookie. Next.js signals
 * redirects and "not found" by throwing, so this turns them into plain values.
 */
export async function as<T>(
  cookie: string,
  work: () => Promise<T>,
): Promise<Outcome<T>> {
  try {
    return { result: await storage.run(new Headers({ cookie }), work) };
  } catch (error) {
    const digest = String((error as { digest?: unknown })?.digest);
    if (digest.startsWith("NEXT_REDIRECT;")) {
      return { redirect: digest.split(";")[2] };
    }
    if (digest === "NEXT_HTTP_ERROR_FALLBACK;404") return { status: 404 };
    return { crash: error };
  }
}
