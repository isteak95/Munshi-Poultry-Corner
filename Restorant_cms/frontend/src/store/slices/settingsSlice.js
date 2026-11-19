import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// SETTINGS THUNKS
// ==========================================

export const fetchSettings = createAsyncThunk(
  "settings/fetchSettings",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/settings");
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch settings");
    }
  }
);

export const updateCompanyProfile = createAsyncThunk(
  "settings/updateCompanyProfile",
  async (profileData, { rejectWithValue }) => {
    try {
      const response = await api.put("/settings/company-profile", profileData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update company profile");
    }
  }
);

export const updateSiteSettings = createAsyncThunk(
  "settings/updateSiteSettings",
  async (siteData, { rejectWithValue }) => {
    try {
      const response = await api.put("/settings/site-settings", siteData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update site settings");
    }
  }
);

// ==========================================
// ROLES THUNKS
// ==========================================

export const fetchRoles = createAsyncThunk(
  "settings/fetchRoles",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/users/roles");
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch roles");
    }
  }
);

export const createRole = createAsyncThunk(
  "settings/createRole",
  async (roleData, { rejectWithValue }) => {
    try {
      const response = await api.post("/users/roles", roleData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create role");
    }
  }
);

export const updateRole = createAsyncThunk(
  "settings/updateRole",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/users/roles/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update role");
    }
  }
);

export const toggleRoleStatus = createAsyncThunk(
  "settings/toggleRoleStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/users/roles/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update role status");
    }
  }
);

export const deleteRole = createAsyncThunk(
  "settings/deleteRole",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/users/roles/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete role");
    }
  }
);

// ==========================================
// USERS THUNKS
// ==========================================

export const fetchUsers = createAsyncThunk(
  "settings/fetchUsers",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/users", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch users");
    }
  }
);

export const createUser = createAsyncThunk(
  "settings/createUser",
  async (userData, { rejectWithValue }) => {
    try {
      const response = await api.post("/users", userData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create user");
    }
  }
);

export const updateUser = createAsyncThunk(
  "settings/updateUser",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/users/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update user");
    }
  }
);

export const toggleUserStatus = createAsyncThunk(
  "settings/toggleUserStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/users/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update user status");
    }
  }
);

export const deleteUser = createAsyncThunk(
  "settings/deleteUser",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/users/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete user");
    }
  }
);

export const changePassword = createAsyncThunk(
  "settings/changePassword",
  async (passwords, { rejectWithValue }) => {
    try {
      const response = await api.post("/users/change-password", passwords);
      return response.data?.message;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to change password");
    }
  }
);

// ==========================================
// SMS THUNKS
// ==========================================

export const fetchSmsTemplates = createAsyncThunk(
  "settings/fetchSmsTemplates",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/sms/templates");
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch SMS templates");
    }
  }
);

export const createSmsTemplate = createAsyncThunk(
  "settings/createSmsTemplate",
  async (templateData, { rejectWithValue }) => {
    try {
      const response = await api.post("/sms/templates", templateData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create SMS template");
    }
  }
);

export const updateSmsTemplate = createAsyncThunk(
  "settings/updateSmsTemplate",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/sms/templates/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update SMS template");
    }
  }
);

export const deleteSmsTemplate = createAsyncThunk(
  "settings/deleteSmsTemplate",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/sms/templates/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete SMS template");
    }
  }
);

export const fetchSmsConfig = createAsyncThunk(
  "settings/fetchSmsConfig",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/sms/config");
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch SMS config");
    }
  }
);

export const updateSmsConfig = createAsyncThunk(
  "settings/updateSmsConfig",
  async (configData, { rejectWithValue }) => {
    try {
      const response = await api.put("/sms/config", configData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update SMS config");
    }
  }
);

export const testSmsApi = createAsyncThunk(
  "settings/testSmsApi",
  async (testData, { rejectWithValue }) => {
    try {
      const response = await api.post("/sms/test", testData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to send test SMS");
    }
  }
);

export const sendSmsMessage = createAsyncThunk(
  "settings/sendSmsMessage",
  async (smsData, { rejectWithValue }) => {
    try {
      const response = await api.post("/sms/send", smsData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to dispatch SMS");
    }
  }
);

export const fetchSmsLogs = createAsyncThunk(
  "settings/fetchSmsLogs",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/sms/logs", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch SMS logs");
    }
  }
);

export const deleteSmsLog = createAsyncThunk(
  "settings/deleteSmsLog",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/sms/logs/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete SMS log");
    }
  }
);

// ==========================================
// REPORTS THUNKS
// ==========================================

export const fetchBusinessSummaryReport = createAsyncThunk(
  "settings/fetchBusinessSummaryReport",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/reports/summary", { params });
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to generate summary report");
    }
  }
);

export const fetchPartiesDueReport = createAsyncThunk(
  "settings/fetchPartiesDueReport",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/reports/parties-due", { params });
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch parties due report");
    }
  }
);

export const fetchStockHealthReport = createAsyncThunk(
  "settings/fetchStockHealthReport",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/reports/stock-health", { params });
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch stock health report");
    }
  }
);

// ==========================================
// INITIAL STATE & SLICE
// ==========================================

const initialState = {
  settings: null,
  settingsLoading: false,

  roles: [],
  rolesLoading: false,

  users: [],
  usersLoading: false,

  smsTemplates: [],
  smsConfig: null,
  smsLogs: [],
  smsLoading: false,

  reportSummary: null,
  partiesDueReport: null,
  stockHealthReport: null,
  reportsLoading: false,
  // Latest request per report (requestId) + which ones are still running. Switching Poultry /
  // Medicine / All quickly fires overlapping requests; only the LATEST response of each report is
  // stored, and the page shows "loading" until all three latest requests have finished.
  reportRequests: { summary: null, due: null, stock: null },
  reportPending: { summary: false, due: false, stock: false },
};

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    // Settings
    builder
      .addCase(fetchSettings.pending, (state) => {
        state.settingsLoading = true;
      })
      .addCase(fetchSettings.fulfilled, (state, action) => {
        state.settingsLoading = false;
        state.settings = action.payload;
      })
      .addCase(fetchSettings.rejected, (state) => {
        state.settingsLoading = false;
      })
      .addCase(updateCompanyProfile.fulfilled, (state, action) => {
        if (state.settings) state.settings.companyProfile = action.payload;
      })
      .addCase(updateSiteSettings.fulfilled, (state, action) => {
        if (state.settings) state.settings.siteSettings = action.payload;
      });

    // Roles
    builder
      .addCase(fetchRoles.pending, (state) => {
        state.rolesLoading = true;
      })
      .addCase(fetchRoles.fulfilled, (state, action) => {
        state.rolesLoading = false;
        state.roles = action.payload;
      })
      .addCase(fetchRoles.rejected, (state) => {
        state.rolesLoading = false;
      })
      .addCase(createRole.fulfilled, (state, action) => {
        state.roles.unshift(action.payload);
      })
      .addCase(updateRole.fulfilled, (state, action) => {
        const idx = state.roles.findIndex((r) => r._id === action.payload._id);
        if (idx !== -1) state.roles[idx] = action.payload;
      })
      .addCase(toggleRoleStatus.fulfilled, (state, action) => {
        const idx = state.roles.findIndex((r) => r._id === action.payload._id);
        if (idx !== -1) state.roles[idx] = action.payload;
      })
      .addCase(deleteRole.fulfilled, (state, action) => {
        state.roles = state.roles.filter((r) => r._id !== action.payload);
      });

    // Users
    builder
      .addCase(fetchUsers.pending, (state) => {
        state.usersLoading = true;
      })
      .addCase(fetchUsers.fulfilled, (state, action) => {
        state.usersLoading = false;
        state.users = action.payload;
      })
      .addCase(fetchUsers.rejected, (state) => {
        state.usersLoading = false;
      })
      .addCase(createUser.fulfilled, (state, action) => {
        state.users.unshift(action.payload);
      })
      .addCase(updateUser.fulfilled, (state, action) => {
        const idx = state.users.findIndex((u) => u._id === action.payload._id);
        if (idx !== -1) state.users[idx] = action.payload;
      })
      .addCase(toggleUserStatus.fulfilled, (state, action) => {
        const idx = state.users.findIndex((u) => u._id === action.payload._id);
        if (idx !== -1) state.users[idx] = action.payload;
      })
      .addCase(deleteUser.fulfilled, (state, action) => {
        state.users = state.users.filter((u) => u._id !== action.payload);
      });

    // SMS
    builder
      .addCase(fetchSmsTemplates.fulfilled, (state, action) => {
        state.smsTemplates = action.payload;
      })
      .addCase(createSmsTemplate.fulfilled, (state, action) => {
        state.smsTemplates.push(action.payload);
      })
      .addCase(updateSmsTemplate.fulfilled, (state, action) => {
        const idx = state.smsTemplates.findIndex((t) => t._id === action.payload._id);
        if (idx !== -1) state.smsTemplates[idx] = action.payload;
      })
      .addCase(deleteSmsTemplate.fulfilled, (state, action) => {
        state.smsTemplates = state.smsTemplates.filter((t) => t._id !== action.payload);
      })
      .addCase(fetchSmsConfig.fulfilled, (state, action) => {
        state.smsConfig = action.payload;
      })
      .addCase(updateSmsConfig.fulfilled, (state, action) => {
        state.smsConfig = action.payload;
      })
      .addCase(fetchSmsLogs.fulfilled, (state, action) => {
        state.smsLogs = action.payload;
      })
      .addCase(deleteSmsLog.fulfilled, (state, action) => {
        if (action.payload === "all") {
          state.smsLogs = [];
        } else {
          state.smsLogs = state.smsLogs.filter((l) => l._id !== action.payload);
        }
      })
      .addCase(sendSmsMessage.fulfilled, (state, action) => {
        if (action.payload?.smsLog) {
          state.smsLogs.unshift(action.payload.smsLog);
        } else if (Array.isArray(action.payload?.logs)) {
          state.smsLogs = [...action.payload.logs, ...state.smsLogs];
        }
      });

    // Reports: latest-request-wins (stale responses of an earlier business / date are dropped)
    const reportCases = [
      [fetchBusinessSummaryReport, "summary", "reportSummary"],
      [fetchPartiesDueReport, "due", "partiesDueReport"],
      [fetchStockHealthReport, "stock", "stockHealthReport"],
    ];
    const syncReportsLoading = (state) => {
      state.reportsLoading = Object.values(state.reportPending).some(Boolean);
    };
    for (const [thunk, key, field] of reportCases) {
      builder
        .addCase(thunk.pending, (state, action) => {
          state.reportRequests[key] = action.meta.requestId;
          state.reportPending[key] = true;
          syncReportsLoading(state);
        })
        .addCase(thunk.fulfilled, (state, action) => {
          if (state.reportRequests[key] !== action.meta.requestId) return; // stale
          state[field] = action.payload;
          state.reportPending[key] = false;
          syncReportsLoading(state);
        })
        .addCase(thunk.rejected, (state, action) => {
          if (state.reportRequests[key] !== action.meta.requestId) return; // stale
          state.reportPending[key] = false;
          syncReportsLoading(state);
        });
    }
  },
});

export default settingsSlice.reducer;
