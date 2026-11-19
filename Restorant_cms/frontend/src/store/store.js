import { configureStore, combineReducers } from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice.js";
import businessReducer from "./slices/businessSlice.js";
import catalogReducer from "./slices/catalogSlice.js";
import inventoryReducer from "./slices/inventorySlice.js";
import partyReducer from "./slices/partySlice.js";
import purchaseReducer from "./slices/purchaseSlice.js";
import salesReducer from "./slices/salesSlice.js";
import expenseReducer from "./slices/expenseSlice.js";
import settingsReducer from "./slices/settingsSlice.js";
import accountReducer from "./slices/accountSlice.js";

const appReducer = combineReducers({
  auth: authReducer,
  business: businessReducer,
  catalog: catalogReducer,
  inventory: inventoryReducer,
  party: partyReducer,
  purchase: purchaseReducer,
  sales: salesReducer,
  expense: expenseReducer,
  settings: settingsReducer,
  account: accountReducer,
});

// Logout drops EVERY slice: memos, lists and parties loaded by the previous user must never be shown
// (or printed / exported) to the next user signing in on the same tab.
const rootReducer = (state, action) => appReducer(action.type === "auth/logoutUser" ? undefined : state, action);

export const store = configureStore({
  reducer: rootReducer,
});

export default store;
