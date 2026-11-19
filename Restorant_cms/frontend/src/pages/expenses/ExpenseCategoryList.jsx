import React, { useEffect, useState } from "react";
import { bdDateTime } from "../../utils/bdTime.js";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchExpenseCategories,
  deleteExpenseCategory,
  toggleExpenseCategoryStatus,
} from "../../store/slices/expenseSlice.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import usePermissions from "../../hooks/usePermissions.js";
import { Plus, Tag, Edit, Trash2, Search, CheckCircle, XCircle, Copy, Printer, Download, RotateCcw } from "lucide-react";
import { printCleanTable } from "../../utils/exportUtils.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";

export default function ExpenseCategoryList() {
  const bizScope = useBusinessScope();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { categories, categoriesLoading } = useSelector((state) => state.expense);
  const { activeBusiness } = useSelector((state) => state.business);

  const [search, setSearch] = useState("");
  const [statusSel, setStatusSel] = useState("all");
  const [businessSel, setBusinessSel] = useState("all");

  const loadData = () => {
    dispatch(fetchExpenseCategories({ businessType: activeBusiness }));
  };

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness]);

  const handleDelete = async (id, name) => {
    const confirmRes = await Swal.fire({
      title: "খরচ ক্যাটাগরি ডিলিট করবেন?",
      html: `আপনি কি নিশ্চিত যে <b>"${name}"</b> ক্যাটাগরিটি মুছে ফেলতে চান?<br/><span class="text-xs text-gray-500 mt-1 block">Are you sure you want to delete this expense category?</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dd4b39",
      cancelButtonColor: "#64748b",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন",
      cancelButtonText: "বাতিল (Cancel)",
    });

    if (confirmRes.isConfirmed) {
      try {
        await dispatch(deleteExpenseCategory(id)).unwrap();
        toast.success("Expense category deleted successfully");
        loadData();
      } catch (err) {
        Swal.fire({
          icon: "error",
          title: "মুছে ফেলা সম্ভব নয় (Cannot Delete)",
          html: `<div class="text-sm text-rose-700 font-semibold p-2 bg-rose-50 rounded border border-rose-200">${err}</div><p class="text-xs text-slate-500 mt-2">পূর্বে এই ক্যাটাগরিতে খরচ নথিভুক্ত থাকার কারণে ডাটাবেজের সুরক্ষার্থে এটি ডিলিট করা নিষিদ্ধ।</p>`,
          confirmButtonColor: "#3085d6",
          confirmButtonText: "বুঝেছি (OK)",
        });
      }
    }
  };

  const handleToggleStatus = async (id) => {
    try {
      await dispatch(toggleExpenseCategoryStatus(id)).unwrap();
      toast.success("Category status updated");
    } catch (err) {
      toast.error(err || "Failed to toggle status");
    }
  };

  const filteredCategories = (Array.isArray(categories) ? categories : []).filter((c) => {
    if (statusSel !== "all" && (c.status || "Active") !== statusSel) return false;
    if (businessSel !== "all" && (c.businessType || "") !== businessSel) return false;
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      c.name?.toLowerCase().includes(term) ||
      c.categoryCode?.toLowerCase().includes(term) ||
      c.description?.toLowerCase().includes(term)
    );
  });

  // Export handlers
  const handleCopy = () => {
    if (filteredCategories.length === 0) {
      toast.error("No data to copy");
      return;
    }
    const headers = ["#", "Category Code", "Category Name", "Description", "Business Unit", "Status", "Created at"].join("\t");
    const rows = filteredCategories
      .map((c, i) =>
        [
          i + 1,
          c.categoryCode,
          c.name,
          c.description || "",
          c.businessType || "both",
          c.status || "Active",
          c.createdAt ? bdDateTime(c.createdAt) : "",
        ].join("\t")
      )
      .join("\n");
    navigator.clipboard.writeText(`${headers}\n${rows}`);
    toast.success("Categories copied to clipboard!");
  };

  const handleExportCSV = () => {
    if (filteredCategories.length === 0) {
      toast.error("No data to export");
      return;
    }
    const headers = ["#", "Category Code", "Category Name", "Description", "Business Unit", "Status", "Created at"];
    const rows = filteredCategories.map((c, i) => [
      i + 1,
      c.categoryCode,
      c.name,
      c.description || "",
      c.businessType || "both",
      c.status || "Active",
      c.createdAt ? bdDateTime(c.createdAt) : "",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `expense_categories_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV Export downloaded!");
  };

  const handlePrintClean = () => {
    const columns = [
      { header: "#", accessor: "_id", render: (_, __, i) => i + 1, align: "center" },
      { header: "Category Code", accessor: "categoryCode" },
      { header: "Category Name", accessor: "name" },
      { header: "Description", accessor: "description", render: (r) => r.description || "—" },
      { header: "Business Unit", accessor: "businessType", render: (r) => r.businessType?.toUpperCase() || "BOTH" },
      { header: "Status", accessor: "status", render: (r) => r.status || "Active", align: "center" },
      createdAtColumn(),
    ];

    printCleanTable({
      title: "Expense Categories Report",
      subtitle: `Total Categories: ${filteredCategories.length} | Scope: ${activeBusiness || "All"}`,
      columns,
      data: filteredCategories,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Tag className="w-5 h-5 text-blue-600" />
            Expense Category List (খরচ ক্যাটাগরি তালিকা)
          </h1>
          <p className="text-xs text-gray-500">
            দোকান ও গুদামের দৈনন্দিন ব্যয়ের শ্রেণিবিভাগ পরিচালনা করুন
          </p>
        </div>
        {can("expenses", "add") && (
          <Link
            to="/expenses/categories/create"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors shadow-sm self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> + New Category (নতুন ক্যাটাগরি)
          </Link>
        )}
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
        {/* Table Toolbar & Export Actions */}
        <div className="p-3 border-b border-gray-200 bg-gray-50/60 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Copy table data"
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
              title="Export PDF"
            >
              PDF
            </button>
            <button
              type="button"
              onClick={handlePrintClean}
              className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
              title="Print Table"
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

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <select
              value={statusSel}
              onChange={(e) => setStatusSel(e.target.value)}
              className="w-full sm:w-32 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
            <select
              value={businessSel}
              onChange={(e) => setBusinessSel(e.target.value)}
              className="w-full sm:w-36 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
            >
              {!bizScope.isLocked && <option value="all">All Business</option>}
              {bizScope.isAllowed("poultry") && <option value="poultry">Poultry</option>}
              {bizScope.isAllowed("medicine") && <option value="medicine">Medicine</option>}
              {bizScope.isAllowed("both") && <option value="both">Both</option>}
            </select>
            {(search || statusSel !== "all" || businessSel !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusSel("all");
                  setBusinessSel("all");
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search category code, name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            </div>
            <div className="text-xs text-gray-500 whitespace-nowrap">
              Total: <span className="font-bold text-gray-800">{filteredCategories.length}</span>
            </div>
          </div>
        </div>

        {/* Categories Table */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-xs">
                <th className="py-2.5 px-4 w-12 text-center">#</th>
                <th className="py-2.5 px-4">Category Code</th>
                <th className="py-2.5 px-4">Category Name</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4">Business Unit</th>
                <th className="py-2.5 px-4 text-center">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-4 text-center w-28 action-column print:hidden" data-action-col="true">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {categoriesLoading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-400">
                    Loading expense categories...
                  </td>
                </tr>
              ) : filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-400">
                    No expense categories found. Click "+ New Category" to add one.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((cat, idx) => (
                  <tr key={cat._id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="py-2.5 px-4 text-center font-mono text-gray-400">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-semibold font-mono text-blue-600">
                      {cat.categoryCode}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-gray-900">{cat.name}</td>
                    <td className="py-2.5 px-4 text-gray-500 max-w-xs truncate">
                      {cat.description || "—"}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 text-xs font-semibold rounded ${
                          cat.businessType === "poultry"
                            ? "bg-amber-100 text-amber-800"
                            : cat.businessType === "medicine"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-purple-100 text-purple-800"
                        }`}
                      >
                        {cat.businessType === "poultry"
                          ? "Poultry (মুরগি)"
                          : cat.businessType === "medicine"
                          ? "Medicine (ওষুধ)"
                          : "Both (সবার জন্য)"}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(cat._id)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium cursor-pointer transition ${
                          cat.status === "Active"
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200"
                        }`}
                      >
                        {cat.status === "Active" ? (
                          <>
                            <CheckCircle className="w-3 h-3 text-emerald-600" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3 h-3 text-gray-400" />
                            <span>Inactive</span>
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap"><CreatedAtCell value={cat.createdAt} /></td>
                    <td className="py-2.5 px-4 text-center action-column print:hidden" data-action-col="true">
                      {!can("expenses", "edit") && !can("expenses", "delete") ? (
                        <span className="text-gray-400 text-xs italic">—</span>
                      ) : (
                        <div className="flex items-center justify-center gap-1.5">
                          {can("expenses", "edit") && (
                            <Link
                              to={`/expenses/categories/edit/${cat._id}`}
                              className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded transition-colors"
                              title="Edit Category"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Link>
                          )}
                          {can("expenses", "delete") && (
                            <button
                              type="button"
                              onClick={() => handleDelete(cat._id, cat.name)}
                              className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors cursor-pointer"
                              title="Delete Category"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}
