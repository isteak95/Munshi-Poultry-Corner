import React, { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import axiosInstance from "./api/axiosInstance.js";
import { setUser, logoutUser } from "./store/slices/authSlice.js";
import PermissionGuard from "./components/common/PermissionGuard.jsx";
import MasterLayout from "./components/layout/MasterLayout.jsx";
import Login from "./pages/auth/Login.jsx";
import Dashboard from "./pages/dashboard/Dashboard.jsx";

// Step 2 Master Modules
import CategoryList from "./pages/categories/CategoryList.jsx";
import CategoryForm from "./pages/categories/CategoryForm.jsx";
import BrandList from "./pages/brands/BrandList.jsx";
import BrandForm from "./pages/brands/BrandForm.jsx";
import VariantList from "./pages/variants/VariantList.jsx";
import VariantForm from "./pages/variants/VariantForm.jsx";
import WarehouseList from "./pages/warehouse/WarehouseList.jsx";
import WarehouseForm from "./pages/warehouse/WarehouseForm.jsx";
import CountryList from "./pages/places/CountryList.jsx";
import CountryForm from "./pages/places/CountryForm.jsx";
import StateList from "./pages/places/StateList.jsx";
import StateForm from "./pages/places/StateForm.jsx";
import TaxList from "./pages/settings/TaxList.jsx";
import TaxForm from "./pages/settings/TaxForm.jsx";
import UnitList from "./pages/settings/UnitList.jsx";
import UnitForm from "./pages/settings/UnitForm.jsx";
import PaymentTypeList from "./pages/settings/PaymentTypeList.jsx";
import PaymentTypeForm from "./pages/settings/PaymentTypeForm.jsx";
import CurrencyList from "./pages/settings/CurrencyList.jsx";
import CurrencyForm from "./pages/settings/CurrencyForm.jsx";

// Step 3 Inventory & Stock Modules
import ItemList from "./pages/items/ItemList.jsx";
import ItemForm from "./pages/items/ItemForm.jsx";
import ImportItems from "./pages/items/ImportItems.jsx";
import PrintLabels from "./pages/items/PrintLabels.jsx";
import StockTransferList from "./pages/stock/StockTransferList.jsx";
import StockTransferForm from "./pages/stock/StockTransferForm.jsx";
import StockAdjustmentList from "./pages/stock/StockAdjustmentList.jsx";
import StockAdjustmentForm from "./pages/stock/StockAdjustmentForm.jsx";

// Step 4 Suppliers & Customers Modules
import SupplierList from "./pages/suppliers/SupplierList.jsx";
import SupplierForm from "./pages/suppliers/SupplierForm.jsx";
import ImportSuppliers from "./pages/suppliers/ImportSuppliers.jsx";
import SupplierBalanceWithdrawPage from "./pages/suppliers/SupplierBalanceWithdrawPage.jsx";
import AllSupplierHistoryPage from "./pages/suppliers/AllSupplierHistoryPage.jsx";
import CustomerList from "./pages/customers/CustomerList.jsx";
import CustomerForm from "./pages/customers/CustomerForm.jsx";
import ImportCustomers from "./pages/customers/ImportCustomers.jsx";
import CustomerBalanceTransferPage from "./pages/customers/CustomerBalanceTransferPage.jsx";
import AllCustomerHistoryPage from "./pages/customers/AllCustomerHistoryPage.jsx";
import CustomerDiscountsPage from "./pages/customers/CustomerDiscountsPage.jsx";

// Step 5 Purchase & Purchase Return Modules
import PurchaseList from "./pages/purchases/PurchaseList.jsx";
import PurchaseForm from "./pages/purchases/PurchaseForm.jsx";
import PurchaseInvoiceView from "./pages/purchases/PurchaseInvoiceView.jsx";
import PurchaseReturnList from "./pages/purchases/PurchaseReturnList.jsx";
import PurchaseReturnForm from "./pages/purchases/PurchaseReturnForm.jsx";
import PurchaseReturnInvoiceView from "./pages/purchases/PurchaseReturnInvoiceView.jsx";

// Step 6 Sales, Sales Return & Quotations
import SalesList from "./pages/sales/SalesList.jsx";
import SalesForm from "./pages/sales/SalesForm.jsx";
import SalesInvoiceView from "./pages/sales/SalesInvoiceView.jsx";
import SalesReturnList from "./pages/sales/SalesReturnList.jsx";
import SalesReturnForm from "./pages/sales/SalesReturnForm.jsx";
import SalesReturnInvoiceView from "./pages/sales/SalesReturnInvoiceView.jsx";

// Step 7 Accounts & Ledger Modules
import AccountList from "./pages/accounts/AccountList.jsx";
import AccountForm from "./pages/accounts/AccountForm.jsx";
import MoneyTransferList from "./pages/accounts/MoneyTransferList.jsx";
import MoneyTransferForm from "./pages/accounts/MoneyTransferForm.jsx";
import DepositList from "./pages/accounts/DepositList.jsx";
import DepositForm from "./pages/accounts/DepositForm.jsx";
import WithdrawalList from "./pages/accounts/WithdrawalList.jsx";
import WithdrawalForm from "./pages/accounts/WithdrawalForm.jsx";
import CashTransactionsPage from "./pages/accounts/CashTransactionsPage.jsx";
import AdvanceList from "./pages/advance/AdvanceList.jsx";
import AdvanceForm from "./pages/advance/AdvanceForm.jsx";
import BigChickPage from "./pages/bigChick/BigChickPage.jsx";
import BigChickSupplierList from "./pages/bigChick/BigChickSupplierList.jsx";
import BigChickPurchaseList from "./pages/bigChick/BigChickPurchaseList.jsx";
import BigChickEntriesPage from "./pages/bigChick/BigChickEntriesPage.jsx";
import RedirectKeepQuery from "./components/common/RedirectKeepQuery.jsx";
import TrashBoxPage from "./pages/trash/TrashBoxPage.jsx";
import EditHistoryPage from "./pages/editHistory/EditHistoryPage.jsx";

// Step 8 Expenses
import ExpenseCategoryList from "./pages/expenses/ExpenseCategoryList.jsx";
import ExpenseCategoryForm from "./pages/expenses/ExpenseCategoryForm.jsx";
import ExpenseList from "./pages/expenses/ExpenseList.jsx";
import ExpenseForm from "./pages/expenses/ExpenseForm.jsx";

// Step 9 SMS
import SendSmsPage from "./pages/sms/SendSmsPage.jsx";
import SmsTemplatesPage from "./pages/sms/SmsTemplatesPage.jsx";
import SmsApiConfigPage from "./pages/sms/SmsApiConfigPage.jsx";

// Step 10 Reports
import BusinessReportsPage from "./pages/reports/BusinessReportsPage.jsx";

// Step 11 Settings & Users
import CompanyProfilePage from "./pages/settings/CompanyProfilePage.jsx";
import SiteSettingsPage from "./pages/settings/SiteSettingsPage.jsx";
import SuperAdminGuard from "./components/common/SuperAdminGuard.jsx";
import ChangePasswordPage from "./pages/settings/ChangePasswordPage.jsx";
import BrandingMemoSettingsPage from "./pages/settings/BrandingMemoSettingsPage.jsx";
import UserList from "./pages/users/UserList.jsx";
import UserForm from "./pages/users/UserForm.jsx";
import RoleList from "./pages/users/RoleList.jsx";
import RoleForm from "./pages/users/RoleForm.jsx";

// Protected Layout Route Guard
function ProtectedRoute({ children }) {
  const { user } = useSelector((state) => state.auth);
  const token = localStorage.getItem("token") || localStorage.getItem("accessToken");

  if (!token && !user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default function App() {
  const dispatch = useDispatch();

  useEffect(() => {
    const token = localStorage.getItem("token") || localStorage.getItem("accessToken");
    if (token) {
      axiosInstance
        .get("/auth/me")
        .then((res) => {
          if (res.data?.data) {
            dispatch(setUser(res.data.data));
          }
        })
        .catch((err) => {
          console.error("Token invalid or expired", err);
          if (err.response?.status === 401) {
            dispatch(logoutUser());
          }
        });
    }
  }, [dispatch]);

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<Login />} />

        {/* Protected ERP Layout Routes */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <MasterLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />

          {/* Categories */}
          <Route element={<PermissionGuard module="categories" action="view" />}>
            <Route path="categories" element={<CategoryList />} />
            <Route path="categories/list" element={<CategoryList />} />
            <Route path="categories/create" element={<PermissionGuard module="categories" action="add"><CategoryForm /></PermissionGuard>} />
            <Route path="categories/new" element={<PermissionGuard module="categories" action="add"><CategoryForm /></PermissionGuard>} />
            <Route path="categories/edit/:id" element={<PermissionGuard module="categories" action="edit"><CategoryForm /></PermissionGuard>} />
          </Route>

          {/* Brands */}
          <Route element={<PermissionGuard module="brands" action="view" />}>
            <Route path="brands" element={<BrandList />} />
            <Route path="brands/list" element={<BrandList />} />
            <Route path="brands/create" element={<PermissionGuard module="brands" action="add"><BrandForm /></PermissionGuard>} />
            <Route path="brands/new" element={<PermissionGuard module="brands" action="add"><BrandForm /></PermissionGuard>} />
            <Route path="brands/edit/:id" element={<PermissionGuard module="brands" action="edit"><BrandForm /></PermissionGuard>} />
          </Route>

          {/* Variants */}
          <Route element={<PermissionGuard module="variants" action="view" />}>
            <Route path="variants" element={<VariantList />} />
            <Route path="variants/list" element={<VariantList />} />
            <Route path="variants/create" element={<PermissionGuard module="variants" action="add"><VariantForm /></PermissionGuard>} />
            <Route path="variants/new" element={<PermissionGuard module="variants" action="add"><VariantForm /></PermissionGuard>} />
            <Route path="variants/edit/:id" element={<PermissionGuard module="variants" action="edit"><VariantForm /></PermissionGuard>} />
          </Route>

          {/* Items */}
          <Route element={<PermissionGuard module="items" action="view" />}>
            <Route path="items" element={<ItemList />} />
            <Route path="items/list" element={<ItemList />} />
            <Route path="items/create" element={<PermissionGuard module="items" action="add"><ItemForm /></PermissionGuard>} />
            <Route path="items/new" element={<PermissionGuard module="items" action="add"><ItemForm /></PermissionGuard>} />
            <Route path="items/edit/:id" element={<PermissionGuard module="items" action="edit"><ItemForm /></PermissionGuard>} />
            <Route path="items/labels" element={<PrintLabels />} />
            <Route path="items/print-labels" element={<PrintLabels />} />
            <Route path="items/import" element={<PermissionGuard module="items" action="add"><ImportItems /></PermissionGuard>} />
          </Route>

          {/* Services & Visits: hidden (feature switched off). /services/* falls through to the catch-all
              redirect to the Dashboard. Pages stay in pages/services/ (not routed). */}

          {/* Warehouse (warehouse_view) */}
          <Route element={<PermissionGuard module="warehouses" action="view" />}>
            <Route path="warehouses" element={<WarehouseList />} />
            <Route path="warehouses/create" element={<PermissionGuard module="warehouses" action="add"><WarehouseForm /></PermissionGuard>} />
            <Route path="warehouses/edit/:id" element={<PermissionGuard module="warehouses" action="edit"><WarehouseForm /></PermissionGuard>} />
            <Route path="warehouse/list" element={<WarehouseList />} />
            <Route path="warehouse/add" element={<PermissionGuard module="warehouses" action="add"><WarehouseForm /></PermissionGuard>} />
          </Route>

          {/* Places (Countries & States): removed from the menu, Super Admin only (data kept) */}
          <Route element={<SuperAdminGuard />}>
            <Route path="places/countries" element={<CountryList />} />
            <Route path="places/countries/create" element={<PermissionGuard module="places" action="add"><CountryForm /></PermissionGuard>} />
            <Route path="places/countries/edit/:id" element={<PermissionGuard module="places" action="edit"><CountryForm /></PermissionGuard>} />
            <Route path="places/country/list" element={<CountryList />} />
            <Route path="places/country/new" element={<PermissionGuard module="places" action="add"><CountryForm /></PermissionGuard>} />

            <Route path="places/states" element={<StateList />} />
            <Route path="places/states/create" element={<PermissionGuard module="places" action="add"><StateForm /></PermissionGuard>} />
            <Route path="places/states/edit/:id" element={<PermissionGuard module="places" action="edit"><StateForm /></PermissionGuard>} />
            <Route path="places/state/list" element={<StateList />} />
            <Route path="places/state/new" element={<PermissionGuard module="places" action="add"><StateForm /></PermissionGuard>} />
          </Route>

          {/* Taxes */}
          <Route element={<PermissionGuard module="taxes" action="view" />}>
            <Route path="tax" element={<TaxList />} />
            <Route path="taxes" element={<TaxList />} />
            <Route path="settings/tax" element={<TaxList />} />
            <Route path="settings/tax/list" element={<TaxList />} />
            <Route path="settings/tax/create" element={<PermissionGuard module="taxes" action="add"><TaxForm /></PermissionGuard>} />
            <Route path="settings/tax/new" element={<PermissionGuard module="taxes" action="add"><TaxForm /></PermissionGuard>} />
            <Route path="settings/tax-group/create" element={<PermissionGuard module="taxes" action="add"><TaxForm /></PermissionGuard>} />
            <Route path="settings/tax-group/new" element={<PermissionGuard module="taxes" action="add"><TaxForm /></PermissionGuard>} />
            <Route path="settings/tax/edit/:id" element={<PermissionGuard module="taxes" action="edit"><TaxForm /></PermissionGuard>} />
          </Route>

          {/* Units */}
          <Route element={<PermissionGuard module="units" action="view" />}>
            <Route path="units" element={<UnitList />} />
            <Route path="units/list" element={<UnitList />} />
            <Route path="units/create" element={<PermissionGuard module="units" action="add"><UnitForm /></PermissionGuard>} />
            <Route path="units/edit/:id" element={<PermissionGuard module="units" action="edit"><UnitForm /></PermissionGuard>} />
            <Route path="settings/units" element={<UnitList />} />
            <Route path="settings/units/list" element={<UnitList />} />
            <Route path="settings/units/create" element={<PermissionGuard module="units" action="add"><UnitForm /></PermissionGuard>} />
            <Route path="settings/units/new" element={<PermissionGuard module="units" action="add"><UnitForm /></PermissionGuard>} />
            <Route path="settings/units/edit/:id" element={<PermissionGuard module="units" action="edit"><UnitForm /></PermissionGuard>} />
          </Route>

          {/* Payment Types */}
          <Route element={<PermissionGuard module="payment_types" action="view" />}>
            <Route path="payment-types" element={<PaymentTypeList />} />
            <Route path="settings/payment-types" element={<PaymentTypeList />} />
            <Route path="settings/payment-types/list" element={<PaymentTypeList />} />
            <Route path="settings/payment-types/create" element={<PermissionGuard module="payment_types" action="add"><PaymentTypeForm /></PermissionGuard>} />
            <Route path="settings/payment-types/new" element={<PermissionGuard module="payment_types" action="add"><PaymentTypeForm /></PermissionGuard>} />
            <Route path="settings/payment-types/edit/:id" element={<PermissionGuard module="payment_types" action="edit"><PaymentTypeForm /></PermissionGuard>} />
          </Route>

          {/* Memo header per company + app branding: Super Admin ONLY */}
          <Route element={<SuperAdminGuard />}>
            <Route path="settings/branding" element={<BrandingMemoSettingsPage />} />
          </Route>

          {/* Currencies & old Company/Site Settings: removed from the menu, Super Admin only (data kept) */}
          <Route element={<SuperAdminGuard />}>
            <Route path="currency" element={<CurrencyList />} />
            <Route path="currencies" element={<CurrencyList />} />
            <Route path="settings/currency" element={<CurrencyList />} />
            <Route path="settings/currencies" element={<CurrencyList />} />
            <Route path="settings/currencies/list" element={<CurrencyList />} />
            <Route path="settings/currencies/create" element={<PermissionGuard module="settings" action="add"><CurrencyForm /></PermissionGuard>} />
            <Route path="settings/currencies/new" element={<PermissionGuard module="settings" action="add"><CurrencyForm /></PermissionGuard>} />
            <Route path="settings/currencies/edit/:id" element={<PermissionGuard module="settings" action="edit"><CurrencyForm /></PermissionGuard>} />
            <Route path="settings/company" element={<CompanyProfilePage />} />
            <Route path="settings/site" element={<SiteSettingsPage />} />
          </Route>

          {/* Password (Available to all logged-in users) */}
          <Route path="settings/password" element={<ChangePasswordPage />} />
          <Route path="settings/change-password" element={<ChangePasswordPage />} />

          {/* Users */}
          <Route element={<PermissionGuard module="users" action="view" />}>
            <Route path="users" element={<UserList />} />
            <Route path="users/list" element={<UserList />} />
            <Route path="users/create" element={<PermissionGuard module="users" action="add"><UserForm /></PermissionGuard>} />
            <Route path="users/new" element={<PermissionGuard module="users" action="add"><UserForm /></PermissionGuard>} />
            <Route path="users/edit/:id" element={<PermissionGuard module="users" action="edit"><UserForm /></PermissionGuard>} />
          </Route>

          {/* Roles */}
          <Route element={<PermissionGuard module="roles" action="view" />}>
            <Route path="users/roles" element={<RoleList />} />
            <Route path="users/roles/list" element={<RoleList />} />
            <Route path="users/roles/create" element={<PermissionGuard module="roles" action="add"><RoleForm /></PermissionGuard>} />
            <Route path="users/roles/new" element={<PermissionGuard module="roles" action="add"><RoleForm /></PermissionGuard>} />
            <Route path="users/roles/edit/:id" element={<PermissionGuard module="roles" action="edit"><RoleForm /></PermissionGuard>} />
          </Route>

          {/* Customers */}
          <Route element={<PermissionGuard module="customers" action="view" />}>
            <Route path="customers" element={<CustomerList />} />
            <Route path="customers/list" element={<CustomerList />} />
            <Route path="customers/create" element={<PermissionGuard module="customers" action="add"><CustomerForm /></PermissionGuard>} />
            <Route path="customers/new" element={<PermissionGuard module="customers" action="add"><CustomerForm /></PermissionGuard>} />
            <Route path="customers/edit/:id" element={<PermissionGuard module="customers" action="edit"><CustomerForm /></PermissionGuard>} />
            <Route path="customers/import" element={<PermissionGuard module="customers" action="add"><ImportCustomers /></PermissionGuard>} />
            <Route path="customers/adjust-transfer" element={<PermissionGuard permission={["customer_money_add", "customer_money_withdraw", "customer_money_transfer"]}><CustomerBalanceTransferPage /></PermissionGuard>} />
            <Route path="customers/transfer" element={<PermissionGuard permission={["customer_money_add", "customer_money_withdraw", "customer_money_transfer"]}><CustomerBalanceTransferPage /></PermissionGuard>} />
            <Route path="customers/history" element={<AllCustomerHistoryPage />} />
            <Route path="customers/discounts" element={<PermissionGuard module="customers" action="view"><CustomerDiscountsPage /></PermissionGuard>} />
            <Route path="contacts/customers" element={<CustomerList />} />
            <Route path="contacts/customers/list" element={<CustomerList />} />
            <Route path="contacts/customers/create" element={<PermissionGuard module="customers" action="add"><CustomerForm /></PermissionGuard>} />
            <Route path="contacts/customers/add" element={<PermissionGuard module="customers" action="add"><CustomerForm /></PermissionGuard>} />
            <Route path="contacts/customers/import" element={<PermissionGuard module="customers" action="add"><ImportCustomers /></PermissionGuard>} />
          </Route>

          {/* Suppliers */}
          <Route element={<PermissionGuard module="suppliers" action="view" />}>
            <Route path="suppliers" element={<SupplierList />} />
            <Route path="suppliers/list" element={<SupplierList />} />
            <Route path="suppliers/create" element={<PermissionGuard module="suppliers" action="add"><SupplierForm /></PermissionGuard>} />
            <Route path="suppliers/new" element={<PermissionGuard module="suppliers" action="add"><SupplierForm /></PermissionGuard>} />
            <Route path="suppliers/edit/:id" element={<PermissionGuard module="suppliers" action="edit"><SupplierForm /></PermissionGuard>} />
            <Route path="suppliers/import" element={<PermissionGuard module="suppliers" action="add"><ImportSuppliers /></PermissionGuard>} />
            <Route path="suppliers/adjust-withdraw" element={<PermissionGuard permission={["supplier_money_add", "supplier_money_withdraw", "supplier_money_transfer"]}><SupplierBalanceWithdrawPage /></PermissionGuard>} />
            <Route path="suppliers/withdraw" element={<PermissionGuard permission={["supplier_money_add", "supplier_money_withdraw", "supplier_money_transfer"]}><SupplierBalanceWithdrawPage /></PermissionGuard>} />
            <Route path="suppliers/history" element={<AllSupplierHistoryPage />} />
            <Route path="contacts/suppliers" element={<SupplierList />} />
            <Route path="contacts/suppliers/list" element={<SupplierList />} />
            <Route path="contacts/suppliers/create" element={<PermissionGuard module="suppliers" action="add"><SupplierForm /></PermissionGuard>} />
            <Route path="contacts/suppliers/add" element={<PermissionGuard module="suppliers" action="add"><SupplierForm /></PermissionGuard>} />
            <Route path="contacts/suppliers/import" element={<PermissionGuard module="suppliers" action="add"><ImportSuppliers /></PermissionGuard>} />
          </Route>

          {/* Customer Advance (view_advance) */}
          <Route element={<PermissionGuard module="advances" action="view" />}>
            <Route path="advance" element={<AdvanceList />} />
            <Route path="advance/list" element={<AdvanceList />} />
            <Route path="advance/add" element={<PermissionGuard module="advances" action="add"><AdvanceForm /></PermissionGuard>} />
            <Route path="advance/create" element={<PermissionGuard module="advances" action="add"><AdvanceForm /></PermissionGuard>} />
            <Route path="advance/edit/:id" element={<PermissionGuard module="advances" action="edit"><AdvanceForm /></PermissionGuard>} />
            <Route path="customers_advance" element={<AdvanceList />} />
            <Route path="customers_advance/add" element={<PermissionGuard module="advances" action="add"><AdvanceForm /></PermissionGuard>} />
          </Route>

          {/* Big Chick (Bird Buyback / Customer Chick Credit) */}
          <Route element={<PermissionGuard module="big_chick" action="view" />}>
            <Route path="big-chick" element={<BigChickPage />} />
            {/* Big Chick Buyer List / All Big Chick Sell List / All Big Chick Entries (old URLs redirect) */}
            <Route path="big-chick/buyers" element={<BigChickSupplierList />} />
            <Route path="big-chick/sales" element={<BigChickPurchaseList />} />
            <Route path="big-chick/entries" element={<BigChickEntriesPage />} />
            <Route path="big-chick/suppliers" element={<RedirectKeepQuery to="/big-chick/buyers" />} />
            <Route path="big-chick/purchases" element={<RedirectKeepQuery to="/big-chick/sales" />} />
          </Route>

          {/* Sales */}
          <Route element={<PermissionGuard module="sales" action="view" />}>
            <Route path="sales" element={<SalesList />} />
            <Route path="sales/list" element={<SalesList />} />
            <Route path="sales/create" element={<PermissionGuard module="sales" action="add"><SalesForm /></PermissionGuard>} />
            <Route path="sales/new" element={<PermissionGuard module="sales" action="add"><SalesForm /></PermissionGuard>} />
            <Route path="sales/edit/:id" element={<PermissionGuard module="sales" action="edit"><SalesForm /></PermissionGuard>} />
            <Route path="sales/view/:id" element={<SalesInvoiceView />} />
          </Route>

          {/* Sales Returns */}
          <Route element={<PermissionGuard module="sales_returns" action="view" />}>
            <Route path="sales/returns" element={<SalesReturnList />} />
            <Route path="sales/returns/list" element={<SalesReturnList />} />
            <Route path="sales/return" element={<SalesReturnList />} />
            <Route path="sales/returns/create" element={<PermissionGuard module="sales_returns" action="add"><SalesReturnForm /></PermissionGuard>} />
            <Route path="sales/return/create" element={<PermissionGuard module="sales_returns" action="add"><SalesReturnForm /></PermissionGuard>} />
            <Route path="sales/returns/new" element={<PermissionGuard module="sales_returns" action="add"><SalesReturnForm /></PermissionGuard>} />
            <Route path="sales/returns/edit/:id" element={<PermissionGuard module="sales_returns" action="edit"><SalesReturnForm /></PermissionGuard>} />
            <Route path="sales/return/edit/:id" element={<PermissionGuard module="sales_returns" action="edit"><SalesReturnForm /></PermissionGuard>} />
            <Route path="sales/returns/view/:id" element={<SalesReturnInvoiceView />} />
            <Route path="sales/return/view/:id" element={<SalesReturnInvoiceView />} />
          </Route>

          {/* Price Estimate (Quote): hidden (feature switched off). /quotations/* falls through to the
              catch-all redirect to the Dashboard. Pages stay in pages/quotations/ (not routed). */}

          {/* Purchases */}
          <Route element={<PermissionGuard module="purchases" action="view" />}>
            <Route path="purchases" element={<PurchaseList />} />
            <Route path="purchases/list" element={<PurchaseList />} />
            <Route path="purchases/create" element={<PermissionGuard module="purchases" action="add"><PurchaseForm /></PermissionGuard>} />
            <Route path="purchases/new" element={<PermissionGuard module="purchases" action="add"><PurchaseForm /></PermissionGuard>} />
            <Route path="purchases/edit/:id" element={<PermissionGuard module="purchases" action="edit"><PurchaseForm /></PermissionGuard>} />
            <Route path="purchases/view/:id" element={<PurchaseInvoiceView />} />
          </Route>

          {/* Purchase Returns */}
          <Route element={<PermissionGuard module="purchase_returns" action="view" />}>
            <Route path="purchases/return" element={<PurchaseReturnList />} />
            <Route path="purchases/returns" element={<PurchaseReturnList />} />
            <Route path="purchases/returns/list" element={<PurchaseReturnList />} />
            <Route path="purchases/return/create" element={<PermissionGuard module="purchase_returns" action="add"><PurchaseReturnForm /></PermissionGuard>} />
            <Route path="purchases/returns/create" element={<PermissionGuard module="purchase_returns" action="add"><PurchaseReturnForm /></PermissionGuard>} />
            <Route path="purchases/returns/new" element={<PermissionGuard module="purchase_returns" action="add"><PurchaseReturnForm /></PermissionGuard>} />
            <Route path="purchases/return/edit/:id" element={<PermissionGuard module="purchase_returns" action="edit"><PurchaseReturnForm /></PermissionGuard>} />
            <Route path="purchases/returns/edit/:id" element={<PermissionGuard module="purchase_returns" action="edit"><PurchaseReturnForm /></PermissionGuard>} />
            <Route path="purchases/return/view/:id" element={<PurchaseReturnInvoiceView />} />
            <Route path="purchases/returns/view/:id" element={<PurchaseReturnInvoiceView />} />
          </Route>

          {/* Accounts */}
          <Route element={<PermissionGuard module="accounts" action="view" />}>
            <Route path="accounts" element={<AccountList />} />
            <Route path="accounts/list" element={<AccountList />} />
            <Route path="accounts/add" element={<PermissionGuard module="accounts" action="add"><AccountForm /></PermissionGuard>} />
            <Route path="accounts/create" element={<PermissionGuard module="accounts" action="add"><AccountForm /></PermissionGuard>} />
            <Route path="accounts/edit/:id" element={<PermissionGuard module="accounts" action="edit"><AccountForm /></PermissionGuard>} />
            <Route path="accounts/money-transfer" element={<MoneyTransferList />} />
            <Route path="accounts/money-transfer/list" element={<MoneyTransferList />} />
            <Route path="accounts/money-transfer/add" element={<PermissionGuard module="money_transfers" action="add"><MoneyTransferForm /></PermissionGuard>} />
            <Route path="accounts/money-transfer/create" element={<PermissionGuard module="money_transfers" action="add"><MoneyTransferForm /></PermissionGuard>} />
            <Route path="accounts/money-transfer/edit/:id" element={<PermissionGuard module="money_transfers" action="edit"><MoneyTransferForm /></PermissionGuard>} />
            <Route path="accounts/deposits" element={<DepositList />} />
            <Route path="accounts/deposits/list" element={<DepositList />} />
            <Route path="accounts/deposits/add" element={<PermissionGuard module="deposits" action="add"><DepositForm /></PermissionGuard>} />
            <Route path="accounts/deposits/create" element={<PermissionGuard module="deposits" action="add"><DepositForm /></PermissionGuard>} />
            <Route path="accounts/deposits/edit/:id" element={<PermissionGuard module="deposits" action="edit"><DepositForm /></PermissionGuard>} />
            <Route path="accounts/withdrawals" element={<WithdrawalList />} />
            <Route path="accounts/withdrawals/list" element={<WithdrawalList />} />
            <Route path="accounts/withdrawals/add" element={<PermissionGuard module="accounts" action="add"><WithdrawalForm /></PermissionGuard>} />
            <Route path="accounts/withdrawals/create" element={<PermissionGuard module="accounts" action="add"><WithdrawalForm /></PermissionGuard>} />
            <Route path="accounts/withdrawals/edit/:id" element={<PermissionGuard module="accounts" action="edit"><WithdrawalForm /></PermissionGuard>} />
            <Route path="accounts/cash-transactions" element={<CashTransactionsPage />} />
          </Route>

          {/* Stock Transfers & Adjustments */}
          <Route element={<PermissionGuard module="stock_transfers" action="view" />}>
            <Route path="stock/transfer" element={<StockTransferList />} />
            <Route path="stock/transfer/create" element={<PermissionGuard module="stock_transfers" action="add"><StockTransferForm /></PermissionGuard>} />
            <Route path="stock/transfer/edit/:id" element={<PermissionGuard module="stock_transfers" action="edit"><StockTransferForm /></PermissionGuard>} />
            <Route path="stock-transfer" element={<StockTransferList />} />
            <Route path="stock-transfer/list" element={<StockTransferList />} />
            <Route path="stock-transfer/new" element={<PermissionGuard module="stock_transfers" action="add"><StockTransferForm /></PermissionGuard>} />
            <Route path="stock-transfer/create" element={<PermissionGuard module="stock_transfers" action="add"><StockTransferForm /></PermissionGuard>} />
            <Route path="stock-transfer/edit/:id" element={<PermissionGuard module="stock_transfers" action="edit"><StockTransferForm /></PermissionGuard>} />
          </Route>

          <Route element={<PermissionGuard module="stock_adjustments" action="view" />}>
            <Route path="stock/adjustment" element={<StockAdjustmentList />} />
            <Route path="stock/adjustment/create" element={<PermissionGuard module="stock_adjustments" action="add"><StockAdjustmentForm /></PermissionGuard>} />
            <Route path="stock/adjustment/edit/:id" element={<PermissionGuard module="stock_adjustments" action="edit"><StockAdjustmentForm /></PermissionGuard>} />
            <Route path="stock-adjustment" element={<StockAdjustmentList />} />
            <Route path="stock-adjustment/list" element={<StockAdjustmentList />} />
            <Route path="stock-adjustment/new" element={<PermissionGuard module="stock_adjustments" action="add"><StockAdjustmentForm /></PermissionGuard>} />
            <Route path="stock-adjustment/create" element={<PermissionGuard module="stock_adjustments" action="add"><StockAdjustmentForm /></PermissionGuard>} />
            <Route path="stock-adjustment/edit/:id" element={<PermissionGuard module="stock_adjustments" action="edit"><StockAdjustmentForm /></PermissionGuard>} />
          </Route>

          {/* Expenses */}
          <Route element={<PermissionGuard module="expenses" action="view" />}>
            <Route path="expenses" element={<ExpenseList />} />
            <Route path="expenses/list" element={<ExpenseList />} />
            <Route path="expenses/create" element={<PermissionGuard module="expenses" action="add"><ExpenseForm /></PermissionGuard>} />
            <Route path="expenses/new" element={<PermissionGuard module="expenses" action="add"><ExpenseForm /></PermissionGuard>} />
            <Route path="expenses/edit/:id" element={<PermissionGuard module="expenses" action="edit"><ExpenseForm /></PermissionGuard>} />
          </Route>

          <Route element={<PermissionGuard module="expense_categories" action="view" />}>
            <Route path="expenses/categories" element={<ExpenseCategoryList />} />
            <Route path="expenses/categories/list" element={<ExpenseCategoryList />} />
            <Route path="expenses/categories/create" element={<PermissionGuard module="expense_categories" action="add"><ExpenseCategoryForm /></PermissionGuard>} />
            <Route path="expenses/categories/new" element={<PermissionGuard module="expense_categories" action="add"><ExpenseCategoryForm /></PermissionGuard>} />
            <Route path="expenses/categories/edit/:id" element={<PermissionGuard module="expense_categories" action="edit"><ExpenseCategoryForm /></PermissionGuard>} />
          </Route>

          {/* SMS (sms_view) */}
          <Route element={<PermissionGuard module="sms" action="view" />}>
            <Route path="sms" element={<SendSmsPage />} />
            <Route path="sms/send" element={<SendSmsPage />} />
            <Route path="sms/templates" element={<SmsTemplatesPage />} />
            <Route path="sms/api" element={<SmsApiConfigPage />} />
          </Route>

          {/* Executive Business Reports (reports_view) */}
          <Route element={<PermissionGuard module="reports" action="view" />}>
            <Route path="reports" element={<BusinessReportsPage />} />
            <Route path="reports/summary" element={<BusinessReportsPage />} />
            <Route path="reports/pnl" element={<BusinessReportsPage />} />
            <Route path="reports/due" element={<BusinessReportsPage />} />
            <Route path="reports/stock" element={<BusinessReportsPage />} />
          </Route>

          {/* Deleted History / Trash Box: "Delete Section (Trash Box)" permission (trash_view) */}
          <Route element={<PermissionGuard module="trash" action="view" />}>
            <Route path="trash" element={<TrashBoxPage />} />
          </Route>

          {/* Edit History Section: "Edit History Section" permission (edit_history_view) */}
          <Route element={<PermissionGuard module="edit_history" action="view" />}>
            <Route path="edit-history" element={<EditHistoryPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>

        {/* Global Catch-all */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
