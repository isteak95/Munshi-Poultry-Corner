import React, { useState, useEffect } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { buildSelectFilter } from "../../components/common/tableFilters.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import AdvanceReceiptModal from "./AdvanceReceiptModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  Plus,
  Edit2,
  Trash2,
  Printer,
  DollarSign,
  ChevronRight,
  Home,
  CheckCircle2,
  MoreVertical,
} from "lucide-react";

export default function AdvanceList() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedAdvanceForReceipt, setSelectedAdvanceForReceipt] =
    useState(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  const fetchAdvances = async () => {
    try {
      setLoading(true);
      const res = await api.get("/advances");
      const raw = res.data?.data;
      const list = Array.isArray(raw) ? raw : raw?.advances || [];
      setAdvances(list);
    } catch (err) {
      toast.error(
        err.response?.data?.message || "Failed to fetch advance payments"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdvances();
  }, [activeBusiness]);

  const handleDelete = async (id, code, customerName) => {
    const result = await Swal.fire({
      title: "অগ্রিম পেমেন্ট ডিলিট করবেন?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">আপনি কি নিশ্চিত যে অগ্রিম পেমেন্ট <b>${code}</b> (${customerName}) ডিলিট করতে চান?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2 text-xs text-amber-900 space-y-1">
            <p>• গ্রাহকের অগ্রিম জমা ব্যালেন্স থেকে এ পরিমাণ টাকা কেটে নেওয়া হবে।</p>
            <p>• সংশ্লিষ্ট ক্যাশ/ব্যাংক অ্যাকাউন্ট ব্যালেন্স স্বয়ংক্রিয়ভাবে রিভার্স হবে।</p>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন!",
      cancelButtonText: "বাতিল",
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    try {
      await api.delete(`/advances/${id}`);
      Swal.fire({
        icon: "success",
        title: "ডিলিট সফল!",
        text: `অগ্রিম পেমেন্ট ${code} সফলভাবে ডিলিট ও ব্যালেন্স রিভার্স হয়েছে।`,
        timer: 1500,
        showConfirmButton: false,
      });
      fetchAdvances();
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: "ব্যর্থ হয়েছে!",
        text: err.response?.data?.message || "Failed to delete advance payment",
      });
    }
  };

  const handlePrintReceipt = (advance) => {
    setSelectedAdvanceForReceipt(advance);
    setIsReceiptOpen(true);
  };

  const columns = [
    {
      header: "ID",
      accessor: "advanceCode",
      render: (row) => (
        <span className="font-mono font-bold text-cyan-800 text-xs">
          {row.advanceCode}
        </span>
      ),
    },
    {
      header: "Date",
      accessor: "advanceDate",
      render: (row) => (
        <div className="text-xs whitespace-nowrap">
          <span className="block text-gray-700 font-medium">
            {new Date(row.advanceDate).toLocaleDateString("en-GB", {
              timeZone: "Asia/Dhaka",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
          </span>
          <span className="block text-[11px] text-gray-500 font-mono">
            {new Date(row.advanceDate).toLocaleTimeString("en-GB", {
              timeZone: "Asia/Dhaka",
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })}
          </span>
        </div>
      ),
    },
    {
      header: "Customer Name",
      accessor: "customerName",
      render: (row) => (
        <div className="font-semibold text-gray-800 text-xs">
          {row.customerName}
        </div>
      ),
    },
    {
      header: "Amount",
      accessor: "amount",
      align: "right",
      render: (row) => {
        const amt = Number(row.amount || 0);
        return (
          <span className="font-bold text-emerald-700 text-xs font-mono">
            ৳ {amt.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        );
      },
    },
    {
      header: "Payment Type",
      accessor: "paymentTypeName",
      render: (row) => (
        <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800 uppercase">
          {row.paymentTypeName || "Cash"}
        </span>
      ),
    },
    {
      header: "Account",
      accessor: "accountName",
      render: (row) => (
        <span className="text-gray-600 text-xs">
          {row.accountName || "Main Cash"}
        </span>
      ),
    },
    {
      header: "Note",
      accessor: "note",
      render: (row) => (
        <span
          className="text-gray-500 text-xs truncate max-w-xs block"
          title={row.note}
        >
          {row.note || "-"}
        </span>
      ),
    },
    {
      header: "Created By (তৈরি করেছেন)",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb (Screenshot_1.png) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <span>Advance Payments List</span>
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
            <Link
              to="/dashboard"
              className="hover:text-cyan-600 flex items-center gap-1"
            >
              <Home className="w-3.5 h-3.5" />
              Home
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <Link to="/contacts/customers" className="hover:text-cyan-600">
              Customers List
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <span className="text-gray-700 font-medium">
              Advance Payments List
            </span>
          </div>
        </div>

        {can("advances", "add") && (
          <div>
            <Link
              to="/advance/add"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00c0ef] hover:bg-[#00acd6] text-white rounded text-xs font-bold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              Add Advance
            </Link>
          </div>
        )}
      </div>

      {/* Advance Payments Table */}
      <ERPDataTable
        title="Advance Payments List"
        permissionModule="advances"
        columns={columns}
        data={advances}
        filters={[
          { key: "date", label: "Date", type: "dateRange", getValue: (r) => r.advanceDate },
          buildSelectFilter("customer", "Customer", advances, (r) => r.customerName),
          buildSelectFilter("paymentType", "Payment Type", advances, (r) => r.paymentTypeName || "Cash"),
          buildSelectFilter("account", "Account", advances, (r) => r.accountName),
        ]}
        loading={loading}
        actionDropdownWidth="w-44"
        searchPlaceholder="Search Advance ID, Customer, Payment Type, Account..."
        exportFileName="Advance_Payments_List"
        renderCustomActions={(row, close) => (
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                close();
                handlePrintReceipt(row);
              }}
              className="w-full text-left px-3.5 py-2 hover:bg-gray-100 flex items-center gap-2 text-slate-700 text-xs font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-600" />
              <span>প্রিন্ট রশিদ (Print Receipt)</span>
            </button>
            {can("advances", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/advance/edit/${row._id}`);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-gray-100 flex items-center gap-2 text-slate-700 text-xs font-medium cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                <span>এডিট (Edit Advance)</span>
              </button>
            )}
            {can("advances", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleDelete(row._id, row.advanceCode, row.customerName);
                }}
                className="w-full text-left px-3.5 py-2 hover:bg-rose-50 flex items-center gap-2 text-rose-600 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>ডিলিট (Delete Advance)</span>
              </button>
            )}
          </div>
        )}
      />

      {/* Printable Receipt Modal */}
      <AdvanceReceiptModal
        advance={selectedAdvanceForReceipt}
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
      />
    </div>
  );
}

