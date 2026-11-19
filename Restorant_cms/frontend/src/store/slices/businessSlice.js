import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { createSlice } from "@reduxjs/toolkit";
import { isSuperAdminUser } from "../../utils/roles.js";

const initialBusiness = localStorage.getItem("activeBusiness") || "poultry";

const initialState = {
  activeBusiness: initialBusiness, // 'poultry' | 'medicine' | 'all'
};

const businessSlice = createSlice({
  name: "business",
  initialState,
  reducers: {
    setActiveBusiness: (state, action) => {
      state.activeBusiness = action.payload;
      localStorage.setItem("activeBusiness", action.payload);
    },
  },
  extraReducers: (builder) => {
    builder.addMatcher(
      (action) => action.type === "auth/loginSuccess" || action.type === "auth/setUser",
      (state, action) => {
        const user = action.payload?.user || action.payload;
        const assigned = getUserBusinessScope(user);
        const isSuper = isSuperAdminUser(user);
        if (!isSuper && assigned && assigned !== "both") {
          state.activeBusiness = assigned;
          localStorage.setItem("activeBusiness", assigned);
        }
      }
    );
  },
});

export const { setActiveBusiness } = businessSlice.actions;
export default businessSlice.reducer;
