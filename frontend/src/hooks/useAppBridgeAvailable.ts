import { useContext, createContext } from "react";

/**
 * Context that provides a fetch function.
 * When inside Shopify App Bridge, this will be the authenticated fetch.
 * When outside (local dev), this falls back to native window.fetch.
 */
const defaultFetch: typeof fetch =
  typeof window !== "undefined" ? window.fetch.bind(window) : ((() => Promise.reject(new Error("fetch unavailable"))) as typeof fetch);

export const FetchContext = createContext<typeof fetch>(defaultFetch);

/**
 * Returns the fetch function from FetchContext.
 * Inside App Bridge: authenticated fetch with session tokens.
 * Outside App Bridge: native window.fetch for local development.
 */
export function useAppBridgeAvailable(): typeof fetch {
  return useContext(FetchContext);
}
