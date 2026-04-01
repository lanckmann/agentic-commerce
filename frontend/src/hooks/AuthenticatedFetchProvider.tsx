import { ReactNode } from "react";
import { useAuthenticatedFetch } from "@shopify/app-bridge-react";
import { FetchContext } from "./useAppBridgeAvailable";

/**
 * Provides authenticated fetch from Shopify App Bridge to the FetchContext.
 * Must be rendered inside an App Bridge <Provider>.
 */
export function AuthenticatedFetchProvider({ children }: { children: ReactNode }) {
  const authenticatedFetch = useAuthenticatedFetch();
  return (
    <FetchContext.Provider value={authenticatedFetch}>
      {children}
    </FetchContext.Provider>
  );
}
