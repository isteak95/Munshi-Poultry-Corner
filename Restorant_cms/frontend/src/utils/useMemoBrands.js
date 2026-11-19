import { useSyncExternalStore } from "react";
import { subscribeMemoBrands, getMemoBrandVersion } from "./printBrand.js";

/** Re-renders the component whenever the memo headers (per company) are loaded or changed. */
export default function useMemoBrandVersion() {
  return useSyncExternalStore(subscribeMemoBrands, getMemoBrandVersion, getMemoBrandVersion);
}
