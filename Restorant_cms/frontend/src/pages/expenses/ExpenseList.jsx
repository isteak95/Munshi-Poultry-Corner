import React, { useEffect, useState } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import { bdDateTime } from "../../utils/bdTime.js";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchExpenses,
  deleteExpense,
  fetchExpenseCategories,
} from "../../store/slices/expenseSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import ActionDropdownPortal from "../../components/common/ActionDropdownPortal.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import ExpenseVoucherModal from "./ExpenseVoucherModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import { printCleanTable } from "../../utils/exportUtils.js";
import {
  Plus,
  DollarSign,
  Edit2,
  Trash2,
  Search,
  Filter,
  RotateCcw,
  Tag,
  Building,
  TrendingDown,
  Activity,
  Eye,
  Printer,
  ChevronDown,
} from "lucide-react";

export default function ExpenseList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { expenses, expensesSummary, expensesLoading, categories } = useSelector(
    (state) => state.expense
  );
  const { warehouses } = useSelector((state) => state.catalog);
  const { activeBusiness } = useSelector((state) => state.business);

  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterWarehouse, setFilterWarehouse] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [openActionId, setOpenActionId] = useState(null);
  const [selectedVoucherExpense, setSelectedVoucherExpense] = useState(null);

  const loadData = () => {
    const params = {
      businessType: activeBusiness,
    };
    if (filterCategory !== "all") params.categoryId = filterCategory;
    if (filterWarehouse !== "all") params.warehouseId = filterWarehouse;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (search.trim()) params.search = search.trim();

    dispatch(fetchExpenses(params));
  };

  useEffect(() => {
    dispatch(fetchExpenseCategories({ businessType: activeBusiness }));
    dispatch(fetchWarehouses());
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, filterCategory, filterWarehouse, startDate, endDate]);

  const handleResetFilters = () => {
    setSearch("");
    setFilterCategory("all");
    setFilterWarehouse("all");
    setStartDate("");
    setEndDate("");
    dispatch(fetchExpenses({ businessType: activeBusiness }));
  };

  const handleDelete = async (row) => {
    const res = await Swal.fire({
      title: "খরচের হিসাব ডিলিট করতে চান?",
      html: `ভাউচার <b>${row.expenseCode}</b> (৳${Number(row.amount || 0).toLocaleString()}) মুছে ফেললে এই টাকা স্বয়ংক্রিয়ভাবে সংশ্লিষ্ট একাউন্টে <b>(${row.accountName || "ক্যাশ"})</b> ফেরত/রিফান্ড (Refund) হয়ে যাবে।<br/><span class="text-xs text-gray-500 mt-1 block">Are you sure you want to delete this expense and refund the amount to the account?</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dd4b39",
      cancelButtonColor: "#64748b",
      confirmButtonText: "হ্যাঁ, ডিলিট ও রিফান্ড করুন",
      cancelButtonText: "বাতিল (Cancel)",
    });

    if (res.isConfirmed) {
      try {
        await dispatch(deleteExpense(row._id)).unwrap();
        toast.success("Expense record deleted and account balance refunded successfully!");
        loadData();
      } catch (err) {
        toast.error(err || "Failed to delete expense");
      }
    }
  };

  const filteredExpenses = expenses.filter((e) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      e.expenseCode?.toLowerCase().includes(term) ||
      e.expenseFor?.toLowerCase().includes(term) ||
      e.categoryName?.toLowerCase().includes(term) ||
      e.referenceNo?.toLowerCase().includes(term) ||
      e.paymentTypeName?.toLowerCase().includes(term)
    );
  });

  const totalTableAmount = filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const handleCopy = () => {
    if (filteredExpenses.length === 0) {
      toast.error("No data to copy");
      return;
    }
    const headers = ["Date", "Expense Code", "Category", "Payment Account", "Amount", "Reference", "Note", "Created at"].join("\t");
    const rows = filteredExpenses
      .map((r) =>
        [
          r.expenseDate ? new Date(r.expenseDate).toLocaleDateString() : "",
          r.expenseCode,
          r.categoryName || "",
          r.accountName || "",
          r.amount || 0,
          r.referenceNo || "",
          r.note || "",
          r.createdAt ? bdDateTime(r.createdAt) : "",
        ].join("\t")
      )
      .join("\n");
    navigator.clipboard.writeText(`${headers}\n${rows}`);
    toast.success("Expenses copied to clipboard!");
  };

  const handleExportCSV = () => {
    if (filteredExpenses.length === 0) {
      toast.error("No data to export");
      return;
    }
    const headers = ["Date", "Expense Code", "Category", "Payment Account", "Amount", "Reference", "Note", "Created at"];
    const rows = filteredExpenses.map((r) => [
      r.expenseDate ? new Date(r.expenseDate).toLocaleDateString() : "",
      r.expenseCode,
      r.categoryName || "",
      r.accountName || "",
      r.amount || 0,
      r.referenceNo || "",
      r.note || "",
      r.createdAt ? bdDateTime(r.createdAt) : "",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `expenses_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV Export downloaded!");
  };

  const handlePrintClean = () => {
    const columns = [
      {
        header: "Date",
        accessor: "expenseDate",
        render: (row) =>
          row.expenseDate ? new Date(row.expenseDate).toLocaleDateString("en-GB") : "-",
      },
      { header: "Expense Code", accessor: "expenseCode" },
      { header: "Category", accessor: "categoryName", render: (row) => row.categoryName || "-" },
      { header: "Payment Account", accessor: "accountName", render: (row) => row.accountName || "Cash" },
      {
        header: "Amount (৳)",
        accessor: "amount",
        align: "right",
        render: (row) => `৳ ${Number(row.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      },
      { header: "Reference No", accessor: "referenceNo" },
      { header: "Note", accessor: "note" },
      { header: "Created by", accessor: "createdBy", render: (row) => row.createdBy?.name || "Admin" },
      createdAtColumn(),
    ];

    printCleanTable({
      title: "Expenses List (খরচ তালিকা)",
      subtitle: `Total: ${filteredExpenses.length} records | Total Spent: ৳ ${totalTableAmount.toLocaleString()}`,
      columns,
      data: filteredExpenses,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-blue-600" />
            Expenses List
          </h1>
          <p className="text-xs text-gray-500">
            View, track, and audit operational business expenditures across stores
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/expenses/categories"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
          >
            <Tag className="w-3.5 h-3.5 text-gray-500" /> Categories
          </Link>
          {can("expenses", "add") && (
            <Link
              to="/expenses/create"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> + New Expense
            </Link>
          )}
        </div>
      </div>

      {/* 4 Summary Cards (expenses-4.png) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Total Expenses</p>
            <h3 className="text-xl font-bold text-gray-800 mt-1">
              {expensesSummary.totalExpenses || 0}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">Recorded vouchers</p>
          </div>
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Total Expense Amount</p>
            <h3 className="text-xl font-bold text-red-600 mt-1">
              ৳{(expensesSummary.totalExpenseAmount || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">Cumulative expenditures</p>
          </div>
          <div className="p-2.5 bg-red-50 text-red-600 rounded-lg">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Poultry Expenses</p>
            <h3 className="text-xl font-bold text-amber-700 mt-1">
              ৳{(expensesSummary.poultryExpenseAmount || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">Feed van, farm labor & rent</p>
          </div>
          <div className="p-2.5 bg-amber-50 text-amber-600 rounded-lg">
            <Building className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-3.5 rounded border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Medicine Expenses</p>
            <h3 className="text-xl font-bold text-emerald-700 mt-1">
              ৳{(expensesSummary.medicineExpenseAmount || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">Chiller electricity & storage</p>
          </div>
          <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-lg">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Table & Filters Card */}
      <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
        {/* Filters Toolbar */}
        <div className="p-3 border-b border-gray-200 bg-gray-50/70 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search code, for, ref..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            </div>

            {/* Category Filter */}
            <div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Warehouse Filter */}
            <div>
              <select
                value={filterWarehouse}
                onChange={(e) => setFilterWarehouse(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                <option value="all">All Stores / Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name || w.warehouseName}
                  </option>
                ))}
              </select>
            </div>

            {/* Start Date */}
            <div>
              <DateFilterInput
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-600"
                title="Start Date"
              />
            </div>

            {/* End Date */}
            <div className="flex items-center gap-1.5">
              <DateFilterInput
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-600"
                title="End Date"
              />
              <button
                type="button"
                onClick={handleResetFilters}
                className="p-1.5 text-gray-600 hover:text-gray-900 bg-white border border-gray-300 rounded hover:bg-gray-100 transition-colors"
                title="Reset Filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Export Toolbar */}
        <div className="flex items-center justify-between p-3 bg-gray-50/80 border-b border-gray-200 export-toolbar print:hidden">
          <div className="text-xs text-gray-500 font-medium">
            Showing <span className="font-bold text-gray-800">{filteredExpenses.length}</span> expenses
          </div>
          <div className="flex items-center flex-wrap gap-1">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Copy to clipboard"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Export Excel"
            >
              Excel
            </button>
            <button
              type="button"
              onClick={handlePrintClean}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Export / Save as PDF"
            >
              PDF
            </button>
            <button
              type="button"
              onClick={handlePrintClean}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Print Clean Table"
            >
              Print
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Export CSV"
            >
              CSV
            </button>
          </div>
        </div>

        {/* Expenses Table */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-xs">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Expense Code</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Expense For</th>
                <th className="py-2.5 px-3">Reference No</th>
                <th className="py-2.5 px-3">Payment Type</th>
                <th className="py-2.5 px-3 text-right">Amount (৳)</th>
                <th className="py-2.5 px-3">Business</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created by</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center w-24 action-column print:hidden" data-action-col="true">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {expensesLoading ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-gray-400">
                    Loading expenses...
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-gray-400">
                    No expense records found matching current criteria.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp, idx) => (
                  <tr key={exp._id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="py-2.5 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {new Date(exp.expenseDate).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 font-semibold font-mono text-blue-600">
                      {exp.expenseCode}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-gray-900">
                      {exp.categoryName || exp.categoryId?.name || "General"}
                    </td>
                    <td className="py-2.5 px-3 text-gray-600 max-w-xs truncate">
                      {exp.expenseFor || "—"}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-gray-500 text-xs">
                      {exp.referenceNo || "—"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-block px-2 py-0.5 text-xs bg-gray-100 text-gray-700 rounded font-medium">
                        {exp.paymentTypeName || "Cash"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-red-600 font-mono">
                      ৳{(Number(exp.amount) || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-1.5 py-0.5 text-xs font-semibold rounded ${
                          exp.businessType === "poultry"
                            ? "bg-amber-100 text-amber-800"
                            : exp.businessType === "medicine"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-purple-100 text-purple-800"
                        }`}
                      >
                        {exp.businessType === "poultry"
                          ? "Poultry"
                          : exp.businessType === "medicine"
                          ? "Medicine"
                          : "Both"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <CreatedByCell row={exp} />
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap"><CreatedAtCell value={exp.createdAt} /></td>
                    <td className="py-2 px-3 text-center action-column print:hidden" data-action-col="true">
                      <ActionDropdownPortal
                        isOpen={openActionId === exp._id}
                        onToggle={() =>
                          setOpenActionId(openActionId === exp._id ? null : exp._id)
                        }
                        onClose={() => setOpenActionId(null)}
                        menuClassName="w-52"
                      >
                        {(close) => (
                          <div className="py-1">
                            {/* 1. View & Print Voucher */}
                            <button
                              type="button"
                              onClick={() => {
                                close();
                                setSelectedVoucherExpense(exp);
                              }}
                              className="w-full text-left px-3.5 py-2 text-gray-700 hover:bg-[#f4f6f9] hover:text-amber-700 flex items-center text-xs font-medium cursor-pointer"
                            >
                              <Eye className="w-4 h-4 mr-2.5 text-amber-600" />
                              <span>ভাউচার দেখুন / প্রিন্ট (View Voucher)</span>
                            </button>

                            {/* 2. Edit Expense */}
                            {can("expenses", "edit") && (
                              <Link
                                to={`/expenses/edit/${exp._id}`}
                                onClick={close}
                                className="flex items-center px-3.5 py-2 text-xs text-gray-700 hover:bg-[#f4f6f9] hover:text-blue-600 font-medium cursor-pointer"
                              >
                                <Edit2 className="w-4 h-4 mr-2.5 text-blue-600" />
                                <span>এডিট (Edit Expense)</span>
                              </Link>
                            )}

                            {/* 3. Delete Expense */}
                            {can("expenses", "delete") && (
                              <>
                                <div className="my-1 border-t border-gray-100" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    close();
                                    handleDelete(exp);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-rose-600 hover:bg-rose-50 flex items-center text-xs font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4 mr-2.5 text-rose-600" />
                                  <span>ডিলিট (Delete Expense)</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </ActionDropdownPortal>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredExpenses.length > 0 && (
              <tfoot>
                <tr className="bg-gray-100 font-bold text-gray-800 border-t-2 border-gray-300">
                  <td colSpan={7} className="py-2.5 px-3 text-right text-xs uppercase">
                    Total Displayed Expenses:
                  </td>
                  <td className="py-2.5 px-3 text-right text-red-600 font-mono text-sm">
                    ৳{totalTableAmount.toLocaleString()}
                  </td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>

      {/* Expense Voucher Modal */}
      {selectedVoucherExpense && (
        <ExpenseVoucherModal
          expense={selectedVoucherExpense}
          onClose={() => setSelectedVoucherExpense(null)}
        />
      )}
    </div>
  );
}
