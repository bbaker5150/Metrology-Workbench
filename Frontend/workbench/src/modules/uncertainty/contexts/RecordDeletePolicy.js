import { createContext, useContext } from "react";

// Record deletes are immediate in both deployments. Session deletion retains
// its own confirmation because it removes the complete working session.
// Permissions and storage failures remain enforced by the data provider.
export const ConfirmRecordDeletesContext = createContext(false);
export const useConfirmRecordDeletes = () => useContext(ConfirmRecordDeletesContext);
