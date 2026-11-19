import React, { useState, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchSuppliers,
  toggleSupplierStatus,
  deleteSupplier,
  fetchSupplierPayments,
  fetchSupplierLedger,
} from "../../store/slices/partySlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildSelectFilter, buildBalanceFilter } from "../../components/common/tableFilters.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import PayDueModal from "./PayDueModal.jsx";
import PayReturnDueModal from "./PayReturnDueModal.jsx";
import PartyLedgerModal from "./PartyLedgerModal.jsx";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { useLanguage } from "../../context/LanguageContext.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import { formatContactBalance, partyBalanceParts } from "../../utils/balanceUtils.js";
import {
  Home,
  Plus,
  DollarSign,
  RotateCcw,
  Receipt,
  Edit2,
  Trash2,
  Eye,
  BookOpen,
  ArrowRightLeft,
  PlusCircle,
  ArrowDownLeft,
  History,
} from "lucide-react";

export default function SupplierList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { suppliers, supplierSummary, loading } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);
  const { t, isBn } = useLanguage();
  const { can } = usePermissions();

  const [onlyPayable, setOnlyPayable] = useState(false);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const { warehouses: scopedWarehouses } = useWarehouseScope();
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [isPayDueOpen, setIsPayDueOpen] = useState(false);
  const [isPayReturnDueOpen, setIsPayReturnDueOpen] = useState(false);
  const [isLedgerOpen, setIsLedgerOpen] = useState(false);
  const [ledgerInitialTab, setLedgerInitialTab] = useState("ledger");

  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);

  const loadData = () => {
    // withLedger: the Balance column shows the exact "View Full Account" closing balance
    dispatch(fetchSuppliers({ businessType: activeBusiness, warehouseId: warehouseFilter || undefined, supplierType: "regular", withLedger: true }));
    dispatch(fetchPaymentTypes());
  };

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, warehouseFilter]);

  // Filter if "View Account Payable Suppliers" is checked
  const displayedSuppliers = useMemo(() => {
    if (!onlyPayable) return suppliers;
    return suppliers.filter((s) => partyBalanceParts(s, "supplier").due > 0 || (s.purchaseReturnDue || 0) > 0);
  }, [suppliers, onlyPayable]);

  const handleToggleStatus = async (id) => {
    try {
      await dispatch(toggleSupplierStatus(id)).unwrap();
      toast.success("Supplier status updated");
    } catch (err) {
      toast.error(err || "Failed to update status");
    }
  };

  const handleDelete = async (row) => {
    const totalDue = (row.openingBalance || 0) + (row.purchaseDue || 0);
    const returnDue = row.purchaseReturnDue || 0;
    const activeBalance = totalDue + returnDue;

    if (activeBalance > 0) {
      Swal.fire({
        title: "মহাজন মুছে ফেলা যাবে না (Active Balance Detected)",
        html: `
          <div class="text-left text-sm space-y-2">
            <p>এই মহাজনের অ্যাকাউন্টে এখনো <b>৳ ${activeBalance.toLocaleString()}</b> সক্রিয় দেনা রয়েছে:</p>
            <ul class="list-disc pl-5 text-xs text-gray-600 space-y-1">
              ${totalDue > 0 ? `<li>বকেয়া দেনা (Purchase Due): <b>৳ ${totalDue.toLocaleString()}</b></li>` : ""}
              ${returnDue > 0 ? `<li>রিটার্ন বকেয়া (Return Due): <b>৳ ${returnDue.toLocaleString()}</b></li>` : ""}
            </ul>
            <p class="text-rose-600 font-medium text-xs mt-2">
              অ্যাকাউন্টিং সঠিক রাখতে প্রথমে সব দেনা-পাওনা পরিশোধ বা সমন্বয় করুন।
            </p>
          </div>
        `,
        icon: "error",
        confirmButtonColor: "#3c8dbc",
        confirmButtonText: "বুঝেছি (Got It)",
      });
      return;
    }

    const result = await Swal.fire({
      title: "মহাজন মুছে ফেলতে চান? (Delete Supplier)",
      text: `আপনি কি "${row.name || row.supplierName}" কে তালিকা থেকে স্থায়ীভাবে মুছে ফেলতে চান?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন (Yes, Delete)",
      cancelButtonText: "বাতিল (Cancel)",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteSupplier(row._id)).unwrap();
      toast.success("মহাজন সফলভাবে মুছে ফেলা হয়েছে");
      loadData();
    } catch (err) {
      Swal.fire({
        title: "মুছে ফেলা যায়নি (Delete Failed)",
        text: typeof err === "string" ? err : err?.message || "Failed to delete supplier",
        icon: "error",
        confirmButtonColor: "#3c8dbc",
      });
    }
  };

  const handleOpenPayDue = (supplier) => {
    const due = partyBalanceParts(supplier, "supplier").due;
    if (due <= 0) {
      toast.error("এই মহাজনের কোনো বকেয়া দেনা নেই (No Outstanding Due Balance)");
      return;
    }
    setSelectedSupplier(supplier);
    setIsPayDueOpen(true);
  };

  const handleOpenPayReturnDue = (supplier) => {
    if ((supplier.purchaseReturnDue || 0) <= 0) {
      toast.error("এই মহাজনের কাছে কোনো রিটার্ন ফেরত পাওনা নেই");
      return;
    }
    setSelectedSupplier(supplier);
    setIsPayReturnDueOpen(true);
  };

  const handleOpenLedger = (supplier, tab = "ledger") => {
    setSelectedSupplier(supplier);
    setLedgerInitialTab(tab);
    if (tab === "ledger") {
      dispatch(fetchSupplierLedger(supplier._id));
    } else {
      dispatch(fetchSupplierPayments(supplier._id));
    }
    setIsLedgerOpen(true);
  };

  // Table Columns
  const columns = [
    {
      header: "Supplier ID",
      accessor: "supplierCode",
      render: (row) => (
        <span className="font-mono text-cyan-800 font-semibold text-xs">
          {row.supplierCode || "-"}
        </span>
      ),
    },
    {
      header: "Supplier Name",
      accessor: "name",
      render: (row) => (
        <span className="font-semibold text-slate-800 whitespace-nowrap">
          {row.name || row.supplierName}
        </span>
      ),
    },
    {
      header: "Mobile",
      accessor: "mobile",
      render: (row) => row.mobile || "-",
    },
    {
      header: "Alternative Phone",
      accessor: "phone",
      render: (row) => row.phone || "-",
    },
    {
      header: "City / District",
      accessor: "city",
      render: (row) => row.city || "-",
    },
    {
      header: isBn ? "আগের খাতার বাকি (৳)" : "Old Due (৳)",
      accessor: "openingBalance",
      align: "right",
      render: (row) => (
        <span className="text-gray-700 tabular-nums">
          {(row.openingBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: isBn ? "ক্রয় চালান দেনা (৳)" : "Purchase Due (৳)",
      accessor: "purchaseDue",
      align: "right",
      render: (row) => (
        <span className="text-rose-600 font-medium tabular-nums">
          {(row.purchaseDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: isBn ? "ফেরত দেনা" : "Purchase Return Due",
      accessor: "purchaseReturnDue",
      align: "right",
      render: (row) => (
        <span className="text-blue-600 font-medium tabular-nums">
          {(row.purchaseReturnDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: isBn ? "হিসাব অবস্থা / দেনা (৳)" : "Balance / Payable (৳)",
      accessor: "totalDue",
      align: "right",
      render: (row) => {
        const parts = partyBalanceParts(row, "supplier");
        const bal = formatContactBalance(parts.due, parts.advance, isBn);
        return (
          <div className="text-right">
            <span className={`tabular-nums ${bal.badgeClass}`}>
              {bal.dueText}
            </span>
            <span className="block text-[10px] text-gray-500 font-medium">
              ({bal.label})
            </span>
          </div>
        );
      },
    },
    {
      header: isBn ? "তৈরি করেছেন" : "Created By",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: isBn ? "স্ট্যাটাস" : "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>{isBn ? "মহাজনদের তালিকা" : "Supplier List"}</span>
            <span className="text-xs font-normal text-gray-500">
              {isBn ? "মহাজন ও কোম্পানির পাওনা দেনার হিসাব" : "View/Search Suppliers & Purchase Payable Records"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            {isBn ? "মূল পাতা" : "Home"}
          </Link>
          <span>&gt;</span>
          {can("suppliers", "add") && (
            <>
              <Link to="/suppliers/import" className="hover:text-cyan-600">
                {isBn ? "একসাথে মহাজন আনুন" : "Import Suppliers"}
              </Link>
              <span>&gt;</span>
            </>
          )}
          <span className="text-gray-700 font-medium">{isBn ? "মহাজন তালিকা" : "Suppliers List"}</span>
        </div>
      </div>

      {/* Main Table with ERPDataTable */}
      <ERPDataTable
        title={isBn ? "মহাজনদের তালিকা" : "Suppliers List"}
        permissionModule="suppliers"
        addButtonLabel={can("suppliers", "add") ? (isBn ? "+ নতুন মহাজন" : "+ New Supplier") : null}
        addButtonLink={can("suppliers", "add") ? "/suppliers/create" : null}
        columns={columns}
        data={displayedSuppliers}
        filters={[
          statusFilter,
          buildBalanceFilter((r) => partyBalanceParts(r, "supplier").due, (r) => partyBalanceParts(r, "supplier").advance),
          buildSelectFilter("city", "City", displayedSuppliers, (r) => r.city),
        ]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        actionDropdownWidth="w-60"
        extraHeaderControls={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 outline-none"
            >
              <option value="">All Warehouses</option>
              {scopedWarehouses.map((w) => (
                <option key={w._id} value={w._id}>{w.name || w.warehouseName}</option>
              ))}
            </select>
            <label className="flex items-center space-x-2 text-xs text-gray-700 cursor-pointer select-none bg-gray-50 px-3 py-1.5 rounded border border-gray-200 hover:bg-gray-100">
            <input
              type="checkbox"
              checked={onlyPayable}
              onChange={(e) => setOnlyPayable(e.target.checked)}
              className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
            />
            <span className="font-semibold">
              {isBn ? "পাওনাদার মহাজন দেখুন" : "Show Due Suppliers Only"}
            </span>
          </label>
          </div>
        }
        renderCustomActions={(row, close) => (
          <div className="py-1">
            {/* 1. View Supplier Ledger */}
            <button
              type="button"
              onClick={() => {
                close();
                handleOpenLedger(row, "ledger");
              }}
              className="w-full flex items-center px-3.5 py-2 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 mr-2 text-indigo-600" />
              <span>{isBn ? "পুরো লেনদেনের খাতা দেখুন" : "View Full Account History"}</span>
            </button>

            {/* 2. Pay Purchase Due (supplier_money_pay) */}
            {can("supplier_money", "pay") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleOpenPayDue(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-emerald-700 hover:bg-emerald-50 text-xs font-bold cursor-pointer"
              >
                <DollarSign className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                <span>{isBn ? "মহাজনকে টাকা পরিশোধ করুন" : "Pay Supplier Due"}</span>
              </button>
            )}

            {/* 2.1 Deposit (Add) / Withdraw / Transfer - each opens its tab with this supplier selected */}
            {row.supplierType !== "big_chick" && (
              <>
                {can("supplier_money", "add") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/suppliers/adjust-withdraw?supplierId=${row._id}&tab=add`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 mr-2 text-indigo-600" />
                  <span>{isBn ? "অগ্রিম জমা (Deposit)" : "Deposit / Add Advance"}</span>
                </button>
                )}
                {can("supplier_money", "withdraw") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/suppliers/adjust-withdraw?supplierId=${row._id}&tab=withdraw`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 mr-2 text-rose-600" />
                  <span>{isBn ? "টাকা উত্তোলন (Withdraw)" : "Withdraw / Refund"}</span>
                </button>
                )}
                {can("supplier_money", "transfer") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/suppliers/adjust-withdraw?supplierId=${row._id}&tab=transfer`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-amber-700 hover:bg-amber-50 text-xs font-semibold cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 mr-2 text-amber-600" />
                  <span>{isBn ? "ব্যালেন্স ট্রান্সফার (Transfer)" : "Balance Transfer"}</span>
                </button>
                )}
              </>
            )}

            {/* 2.2 This supplier's transactions: Edit / Print / Delete each one */}
            {can("suppliers", "view") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/suppliers/history?supplierId=${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                <History className="w-3.5 h-3.5 mr-2 text-slate-500" />
                <span>{isBn ? "লেনদেন ইতিহাস (এডিট / ডিলিট)" : "Transactions (Edit / Delete)"}</span>
              </button>
            )}

            {/* 3. Payment History */}
            <button
              type="button"
              onClick={() => {
                close();
                handleOpenLedger(row, "payments");
              }}
              className="w-full flex items-center px-3.5 py-2 text-purple-700 hover:bg-purple-50 text-xs font-medium cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5 mr-2 text-purple-600" />
              <span>{isBn ? "টাকা পরিশোধের ইতিহাস" : "Payment History"}</span>
            </button>

            {/* Pay Return Due if any */}
            {Number(row.purchaseReturnDue || 0) > 0 && can("supplier_money", "receive") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleOpenPayReturnDue(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-blue-700 hover:bg-blue-50 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-2 text-blue-600" />
                <span>{isBn ? "ফেরত দেনা সমন্বয়" : "Pay Return Due"}</span>
              </button>
            )}

            {/* Attachment */}
            {row.attachment && (
              <a
                href={row.attachment}
                target="_blank"
                rel="noreferrer"
                onClick={close}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-50 text-xs font-medium cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 mr-2 text-slate-600" />
                <span>{isBn ? "ডকুমেন্ট দেখুন" : "View Document"}</span>
              </a>
            )}

            {/* 4. Edit Supplier */}
            {can("suppliers", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/suppliers/edit/${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-gray-700 hover:bg-gray-100 hover:text-cyan-700 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 mr-2 text-blue-500" />
                <span>{isBn ? "মহাজন তথ্য সংশোধন" : "Edit Supplier"}</span>
              </button>
            )}

            {/* 5. Delete Supplier */}
            {can("suppliers", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleDelete(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-rose-600 hover:bg-rose-50 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2 text-rose-500" />
                <span>{isBn ? "মহাজন মুছে ফেলুন" : "Delete Supplier"}</span>
              </button>
            )}
          </div>
        )}
        renderFooter={(paginated, allSorted) => {
          const totalPrev = allSorted.reduce((sum, r) => sum + (r.openingBalance || 0), 0);
          const totalPurchaseDue = allSorted.reduce((sum, r) => sum + (r.purchaseDue || 0), 0);
          const totalReturnDue = allSorted.reduce((sum, r) => sum + (r.purchaseReturnDue || 0), 0);
          const ledgerDue = allSorted.reduce((sum, r) => sum + partyBalanceParts(r, "supplier").due, 0);
          const ledgerAdv = allSorted.reduce((sum, r) => sum + partyBalanceParts(r, "supplier").advance, 0);
          const footerBal = formatContactBalance(ledgerDue, ledgerAdv, isBn);

          return (
            <tr>
              <td colSpan={6} className="px-3.5 py-3 text-right font-bold text-gray-800 uppercase tracking-wider">
                {isBn ? "সর্বমোট" : "Total"}
              </td>
              <td className="px-3.5 py-3 text-right font-bold text-gray-900 tabular-nums">
                {totalPrev.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-bold text-rose-600 tabular-nums">
                {totalPurchaseDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-bold text-blue-600 tabular-nums">
                {totalReturnDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right tabular-nums">
                <span className={`font-black text-sm ${footerBal.badgeClass}`}>
                  {footerBal.dueText}
                </span>
                <span className="block text-[10px] text-gray-500 font-medium">
                  ({footerBal.label})
                </span>
              </td>
              <td colSpan={2} className="px-3.5 py-3"></td>
            </tr>
          );
        }}
      />

      {/* Pay Due Modal */}
      <PayDueModal
        supplier={selectedSupplier}
        isOpen={isPayDueOpen}
        onClose={() => setIsPayDueOpen(false)}
        onSuccess={loadData}
      />

      {/* Pay Return Due Modal */}
      <PayReturnDueModal
        supplier={selectedSupplier}
        isOpen={isPayReturnDueOpen}
        onClose={() => setIsPayReturnDueOpen(false)}
        onSuccess={loadData}
      />

      {/* Supplier Ledger Modal */}
      <PartyLedgerModal
        party={selectedSupplier}
        partyType="Supplier"
        initialTab={ledgerInitialTab}
        isOpen={isLedgerOpen}
        onClose={() => setIsLedgerOpen(false)}
        onRefresh={loadData}
      />
    </div>
  );
}
