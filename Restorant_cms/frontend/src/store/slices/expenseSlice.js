import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// EXPENSE CATEGORIES THUNKS
// ==========================================

export const fetchExpenseCategories = createAsyncThunk(
  "expense/fetchExpenseCategories",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/expenses/categories", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch expense categories");
    }
  }
);

export const createExpenseCategory = createAsyncThunk(
  "expense/createExpenseCategory",
  async (categoryData, { rejectWithValue }) => {
    try {
      const response = await api.post("/expenses/categories", categoryData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create category");
    }
  }
);

export const updateExpenseCategory = createAsyncThunk(
  "expense/updateExpenseCategory",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/expenses/categories/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update category");
    }
  }
);

export const toggleExpenseCategoryStatus = createAsyncThunk(
  "expense/toggleExpenseCategoryStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/expenses/categories/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update status");
    }
  }
);

export const deleteExpenseCategory = createAsyncThunk(
  "expense/deleteExpenseCategory",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/expenses/categories/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete category");
    }
  }
);

// ==========================================
// EXPENSES THUNKS
// ==========================================

export const fetchExpenses = createAsyncThunk(
  "expense/fetchExpenses",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/expenses", { params });
      return response.data?.data || { expenses: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch expenses");
    }
  }
);

export const fetchExpenseById = createAsyncThunk(
  "expense/fetchExpenseById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/expenses/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch expense");
    }
  }
);

export const createExpense = createAsyncThunk(
  "expense/createExpense",
  async (expenseData, { rejectWithValue }) => {
    try {
      const response = await api.post("/expenses", expenseData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to record expense");
    }
  }
);

export const updateExpense = createAsyncThunk(
  "expense/updateExpense",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/expenses/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update expense");
    }
  }
);

export const deleteExpense = createAsyncThunk(
  "expense/deleteExpense",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/expenses/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete expense");
    }
  }
);

const initialState = {
  categories: [],
  categoriesLoading: false,
  categoriesError: null,

  expenses: [],
  expensesSummary: {
    totalExpenses: 0,
    totalExpenseAmount: 0,
    poultryExpenseAmount: 0,
    medicineExpenseAmount: 0,
  },
  selectedExpense: null,
  expensesLoading: false,
  expensesError: null,
};

const expenseSlice = createSlice({
  name: "expense",
  initialState,
  reducers: {
    clearSelectedExpense: (state) => {
      state.selectedExpense = null;
    },
  },
  extraReducers: (builder) => {
    // Categories
    builder
      .addCase(fetchExpenseCategories.pending, (state) => {
        state.categoriesLoading = true;
        state.categoriesError = null;
      })
      .addCase(fetchExpenseCategories.fulfilled, (state, action) => {
        state.categoriesLoading = false;
        state.categories = action.payload;
      })
      .addCase(fetchExpenseCategories.rejected, (state, action) => {
        state.categoriesLoading = false;
        state.categoriesError = action.payload;
      })
      .addCase(createExpenseCategory.fulfilled, (state, action) => {
        state.categories.unshift(action.payload);
      })
      .addCase(updateExpenseCategory.fulfilled, (state, action) => {
        const index = state.categories.findIndex((c) => c._id === action.payload._id);
        if (index !== -1) state.categories[index] = action.payload;
      })
      .addCase(toggleExpenseCategoryStatus.fulfilled, (state, action) => {
        const index = state.categories.findIndex((c) => c._id === action.payload._id);
        if (index !== -1) state.categories[index] = action.payload;
      })
      .addCase(deleteExpenseCategory.fulfilled, (state, action) => {
        state.categories = state.categories.filter((c) => c._id !== action.payload);
      });

    // Expenses
    builder
      .addCase(fetchExpenses.pending, (state) => {
        state.expensesLoading = true;
        state.expensesError = null;
      })
      .addCase(fetchExpenses.fulfilled, (state, action) => {
        state.expensesLoading = false;
        state.expenses = action.payload.expenses || [];
        state.expensesSummary = action.payload.summary || initialState.expensesSummary;
      })
      .addCase(fetchExpenses.rejected, (state, action) => {
        state.expensesLoading = false;
        state.expensesError = action.payload;
      })
      .addCase(fetchExpenseById.fulfilled, (state, action) => {
        state.selectedExpense = action.payload;
      })
      .addCase(createExpense.fulfilled, (state, action) => {
        state.expenses.unshift(action.payload);
      })
      .addCase(updateExpense.fulfilled, (state, action) => {
        const index = state.expenses.findIndex((e) => e._id === action.payload._id);
        if (index !== -1) state.expenses[index] = action.payload;
        if (state.selectedExpense?._id === action.payload._id) {
          state.selectedExpense = action.payload;
        }
      })
      .addCase(deleteExpense.fulfilled, (state, action) => {
        state.expenses = state.expenses.filter((e) => e._id !== action.payload);
        if (state.selectedExpense?._id === action.payload) {
          state.selectedExpense = null;
        }
      });
  },
});

export const { clearSelectedExpense } = expenseSlice.actions;
export default expenseSlice.reducer;
