import React, { useState, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchCustomers,
  toggleCustomerStatus,
  deleteCustomer,
  fetchCustomerPayments,
  fetchCustomerLedger,
} from "../../store/slices/partySlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildSelectFilter, buildBalanceFilter } from "../../components/common/tableFilters.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import ReceiveDueModal from "./ReceiveDueModal.jsx";
import PayCustomerReturnDueModal from "./PayCustomerReturnDueModal.jsx";
import PartyLedgerModal from "../suppliers/PartyLedgerModal.jsx";
import CustomerDiscountModal from "./CustomerDiscountModal.jsx";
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
  MapPin,
  ExternalLink,
  Eye,
  BookOpen,
  Banknote,
  ArrowRightLeft,
  BadgePercent,
  History,
} from "lucide-react";

// Search box: Customer Name, Customer ID (code) and Mobile Number (incl. alternative phone)
const customerSearchText = (c) =>
  [c.name, c.customerName, c.customerCode, c.mobile, c.phone].filter(Boolean).join(" ");

export default function CustomerList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { customers, customerSummary, loading } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);
  const { t, isBn } = useLanguage();
  const { can } = usePermissions();

  const [onlyReceivable, setOnlyReceivable] = useState(false);
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const { warehouses: scopedWarehouses } = useWarehouseScope();
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [isReceiveDueOpen, setIsReceiveDueOpen] = useState(false);
  const [isPayReturnDueOpen, setIsPayReturnDueOpen] = useState(false);
  const [isLedgerOpen, setIsLedgerOpen] = useState(false);
  const [isDiscountOpen, setIsDiscountOpen] = useState(false);
  const [ledgerInitialTab, setLedgerInitialTab] = useState("ledger");

  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);

  const loadData = () => {
    // withLedger: the Balance column shows the exact "View Full Account" closing balance
    dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId: warehouseFilter || undefined, withLedger: true }));
    dispatch(fetchPaymentTypes());
  };

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, warehouseFilter]);

  // Filter if "View Account Receivable Customers" is checked
  const displayedCustomers = useMemo(() => {
    if (!onlyReceivable) return customers;
    return customers.filter(
      (c) => partyBalanceParts(c, "customer").due > 0 || (c.salesReturnDue || 0) > 0
    );
  }, [customers, onlyReceivable]);

  const handleToggleStatus = async (id) => {
    try {
      await dispatch(toggleCustomerStatus(id)).unwrap();
      toast.success("Customer status updated");
    } catch (err) {
      toast.error(err || "Failed to update status");
    }
  };

  const handleDelete = async (row) => {
    const isWalkIn =
      row.customerCode === "CU0000" ||
      /walk-in/i.test(row.name || row.customerName || "");

    if (isWalkIn) {
      Swal.fire({
        title: "Walk-in Customer মুছে ফেলা যাবে না!",
        text: "The system POS Default walk-in customer cannot be deleted.",
        icon: "warning",
        confirmButtonColor: "#3c8dbc",
      });
      return;
    }

    const totalDue = (row.openingBalance || 0) + (row.salesDue || 0);
    const returnDue = row.salesReturnDue || 0;
    const advanceBalance = row.advanceBalance || 0;
    const activeBalance = totalDue + returnDue + advanceBalance;

    if (activeBalance > 0) {
      Swal.fire({
        title: "গ্রাহক মুছে ফেলা যাবে না (Active Balance Detected)",
        html: `
          <div class="text-left text-sm space-y-2">
            <p>এই গ্রাহকের অ্যাকাউন্টে এখনো <b>৳ ${activeBalance.toLocaleString()}</b> সক্রিয় ব্যালেন্স রয়েছে:</p>
            <ul class="list-disc pl-5 text-xs text-gray-600 space-y-1">
              ${totalDue > 0 ? `<li>বকেয়া বাকি (Due): <b>৳ ${totalDue.toLocaleString()}</b></li>` : ""}
              ${returnDue > 0 ? `<li>রিটার্ন বকেয়া (Return Due): <b>৳ ${returnDue.toLocaleString()}</b></li>` : ""}
              ${advanceBalance > 0 ? `<li>অগ্রিম জমা (Advance): <b>৳ ${advanceBalance.toLocaleString()}</b></li>` : ""}
            </ul>
            <p class="text-rose-600 font-medium text-xs mt-2">
              অ্যাকাউন্টিং সঠিক রাখতে প্রথমে সব দেনা-পাওনা শূন্য (0) করুন।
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
      title: "গ্রাহক মুছে ফেলতে চান? (Delete Customer)",
      text: `আপনি কি "${row.name || row.customerName}" কে তালিকা থেকে স্থায়ীভাবে মুছে ফেলতে চান?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন (Yes, Delete)",
      cancelButtonText: "বাতিল (Cancel)",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteCustomer(row._id)).unwrap();
      toast.success("গ্রাহক সফলভাবে মুছে ফেলা হয়েছে");
      loadData();
    } catch (err) {
      Swal.fire({
        title: "মুছে ফেলা যায়নি (Delete Failed)",
        text: typeof err === "string" ? err : err?.message || "Failed to delete customer",
        icon: "error",
        confirmButtonColor: "#3c8dbc",
      });
    }
  };

  const handleOpenReceiveDue = (customer) => {
    const due = partyBalanceParts(customer, "customer").due;
    if (due <= 0) {
      toast.error("এই গ্রাহকের কোনো বকেয়া পাওনা নেই (No Outstanding Due)");
      return;
    }
    setSelectedCustomer(customer);
    setIsReceiveDueOpen(true);
  };

  const handleOpenPayReturnDue = (customer) => {
    if ((customer.salesReturnDue || 0) <= 0) {
      toast.error("এই গ্রাহকের কোনো সেলস রিটার্ন ফেরত পাওনা নেই");
      return;
    }
    setSelectedCustomer(customer);
    setIsPayReturnDueOpen(true);
  };

  const handleOpenLedger = (customer, tab = "ledger") => {
    setSelectedCustomer(customer);
    setLedgerInitialTab(tab);
    if (tab === "ledger") {
      dispatch(fetchCustomerLedger(customer._id));
    } else {
      dispatch(fetchCustomerPayments(customer._id));
    }
    setIsLedgerOpen(true);
  };

  // Table Columns
  const columns = [
    {
      header: "Customer ID",
      accessor: "customerCode",
      render: (row) => (
        <span className="font-mono text-cyan-800 font-semibold text-xs">
          {row.customerCode || "-"}
        </span>
      ),
    },
    {
      header: "Customer Name",
      accessor: "name",
      render: (row) => {
        const isWalkIn =
          row.customerCode === "CU0000" ||
          /walk-in/i.test(row.name || row.customerName || "");

        return (
          <div className="flex flex-wrap items-center gap-1.5 min-w-[180px] sm:min-w-[220px]">
            <span className="font-semibold text-slate-800 whitespace-nowrap">
              {row.name || row.customerName}
            </span>
            {isWalkIn && (
              <span className="text-xs px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-semibold whitespace-nowrap">
                POS Default
              </span>
            )}
            {row.creditLimit > 0 && (
              <span className="text-xs px-1 bg-red-50 text-red-700 border border-red-200 rounded whitespace-nowrap">
                Limit: ৳{row.creditLimit.toLocaleString()}
              </span>
            )}
          </div>
        );
      },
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
      header: "City / Upazila",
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
      header: isBn ? "ফেরত বাকি" : "Sales Return Due",
      accessor: "salesReturnDue",
      align: "right",
      render: (row) => (
        <span className="text-blue-600 font-medium tabular-nums">
          {(row.salesReturnDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: isBn ? "হিসাব অবস্থা / বাকি (৳)" : "Balance / Due (৳)",
      accessor: "totalDue",
      align: "right",
      render: (row) => {
        const parts = partyBalanceParts(row, "customer");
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
            <span>{isBn ? "কাস্টমারদের তালিকা" : "Customer List"}</span>
            <span className="text-xs font-normal text-gray-500">
              {isBn ? "কাস্টমার ও হালখাতা বাকি রেকর্ড" : "View/Search Customers & Hal-khata Records"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            {isBn ? "মূল পাতা" : "Home"}
          </Link>
          <span>&gt;</span>
          {can("customers", "add") && (
            <>
              <Link to="/customers/import" className="hover:text-cyan-600">
                {isBn ? "একসাথে কাস্টমার আনুন" : "Import Customers"}
              </Link>
              <span>&gt;</span>
            </>
          )}
          <span className="text-gray-700 font-medium">{isBn ? "কাস্টমার তালিকা" : "Customers List"}</span>
        </div>
      </div>

      {/* Quick links: Overall Discount list & all customer transactions (each one editable) */}
      {can("customers", "view") && (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/customers/discounts"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-fuchsia-800 bg-fuchsia-50 border border-fuchsia-200 rounded hover:bg-fuchsia-100 shadow-2xs"
          >
            <BadgePercent className="w-3.5 h-3.5" />
            {isBn ? "সার্বিক ছাড়ের তালিকা (Overall Discounts)" : "Overall Discount List"}
          </Link>
          <Link
            to="/customers/history"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 shadow-2xs"
          >
            <History className="w-3.5 h-3.5" />
            {isBn ? "সকল কাস্টমার লেনদেন (এডিট / প্রিন্ট / ডিলিট)" : "All Customer Transactions (Edit / Print / Delete)"}
          </Link>
        </div>
      )}

      {/* Main Table with ERPDataTable */}
      <ERPDataTable
        title={isBn ? "কাস্টমার তালিকা" : "Customers List"}
        permissionModule="customers"
        addButtonLabel={can("customers", "add") ? (isBn ? "+ নতুন কাস্টমার" : "+ New Customer") : null}
        addButtonLink={can("customers", "add") ? "/customers/create" : null}
        columns={columns}
        data={displayedCustomers}
        filters={[
          statusFilter,
          buildBalanceFilter((r) => partyBalanceParts(r, "customer").due, (r) => partyBalanceParts(r, "customer").advance),
          buildSelectFilter("city", "City", displayedCustomers, (r) => r.city),
        ]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        getSearchText={customerSearchText}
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
              checked={onlyReceivable}
              onChange={(e) => setOnlyReceivable(e.target.checked)}
              className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
            />
            <span className="font-semibold">
              {isBn ? "বাকিওয়ালা কাস্টমার দেখুন" : "Show Due Customers Only"}
            </span>
          </label>
          </div>
        }
        renderCustomActions={(row, close) => {
          const isWalkIn =
            row.customerCode === "CU0000" ||
            /walk-in/i.test(row.name || row.customerName || "");

          return (
            <div className="py-1">
              {/* 1. View Ledger / Statement */}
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

              {/* 2. Receive Due Payment (customer_money_receive) */}
              {can("customer_money", "receive") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    handleOpenReceiveDue(row);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-emerald-700 hover:bg-emerald-50 text-xs font-bold cursor-pointer"
                >
                  <DollarSign className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                  <span>{isBn ? "বকেয়া টাকা জমা নিন" : "Collect Due Payment"}</span>
                </button>
              )}

              {/* 3. Receive Advance */}
              {can("advances", "add") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/advance/create?customerId=${row._id}`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-cyan-700 hover:bg-cyan-50 text-xs font-semibold cursor-pointer"
                >
                  <Banknote className="w-3.5 h-3.5 mr-2 text-cyan-600" />
                  <span>{isBn ? "অগ্রিম জমা নিন" : "Add Advance Money"}</span>
                </button>
              )}

              {/* 3.1 Balance Top-up & Transfer (any customer money Add / Withdraw / Transfer key) */}
              {(can("customer_money", "add") || can("customer_money", "withdraw") || can("customer_money", "transfer")) && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/customers/adjust-transfer?customerId=${row._id}`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-teal-700 hover:bg-teal-50 text-xs font-semibold cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 mr-2 text-teal-600" />
                  <span>{isBn ? "ব্যালেন্স যোগ ও ট্রান্সফার" : "Balance Top-up & Transfer"}</span>
                </button>
              )}

              {/* 3.2 Overall Discount (no Cash Box movement) - customer_money_discount */}
              {can("customer_money", "discount") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    setSelectedCustomer(row);
                    setIsDiscountOpen(true);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-amber-700 hover:bg-amber-50 text-xs font-semibold cursor-pointer"
                >
                  <BadgePercent className="w-3.5 h-3.5 mr-2 text-amber-600" />
                  <span>{isBn ? "সার্বিক ছাড়" : "Overall Discount (সার্বিক ছাড়)"}</span>
                </button>
              )}

              {/* 3.3 This customer's discounts / transactions, each one editable */}
              {can("customers", "view") && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      navigate(`/customers/discounts?customerId=${row._id}`);
                    }}
                    className="w-full flex items-center px-3.5 py-2 text-fuchsia-700 hover:bg-fuchsia-50 text-xs font-semibold cursor-pointer"
                  >
                    <BadgePercent className="w-3.5 h-3.5 mr-2 text-fuchsia-600" />
                    <span>{isBn ? "ছাড়ের তালিকা (এডিট / ডিলিট)" : "Discount List (Edit / Delete)"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      navigate(`/customers/history?customerId=${row._id}`);
                    }}
                    className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 mr-2 text-slate-500" />
                    <span>{isBn ? "লেনদেন ইতিহাস (এডিট / ডিলিট)" : "Transactions (Edit / Delete)"}</span>
                  </button>
                </>
              )}

              {/* 4. Payment History */}
              <button
                type="button"
                onClick={() => {
                  close();
                  handleOpenLedger(row, "payments");
                }}
                className="w-full flex items-center px-3.5 py-2 text-purple-700 hover:bg-purple-50 text-xs font-medium cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 mr-2 text-purple-600" />
                <span>{isBn ? "টাকা জমার ইতিহাস" : "Payment History"}</span>
              </button>

              {/* Return Due Settlement if any */}
              {Number(row.salesReturnDue || 0) > 0 && can("customer_money", "pay") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    handleOpenPayReturnDue(row);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-blue-700 hover:bg-blue-50 text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-2 text-blue-600" />
                  <span>{isBn ? "ফেরত বাকি সমন্বয়" : "Pay Return Due"}</span>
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

              {/* 5. Edit Customer */}
              {can("customers", "edit") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/customers/edit/${row._id}`);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-gray-700 hover:bg-gray-100 hover:text-cyan-700 text-xs font-medium border-t border-gray-100 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5 mr-2 text-blue-500" />
                  <span>{isBn ? "কাস্টমার তথ্য সংশোধন" : "Edit Customer"}</span>
                </button>
              )}

              {/* 6. Delete Customer */}
              {!isWalkIn && can("customers", "delete") && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    handleDelete(row);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-rose-600 hover:bg-rose-50 text-xs font-medium border-t border-gray-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-2 text-rose-500" />
                  <span>{isBn ? "কাস্টমার মুছে ফেলুন" : "Delete Customer"}</span>
                </button>
              )}
            </div>
          );
        }}
        renderFooter={(paginated, allSorted) => {
          const totalPrev = allSorted.reduce((sum, r) => sum + (r.openingBalance || 0), 0);
          const totalReturnDue = allSorted.reduce((sum, r) => sum + (r.salesReturnDue || 0), 0);
          const totalSalesDue = allSorted.reduce((sum, r) => sum + (r.salesDue || 0), 0);
          const ledgerDue = allSorted.reduce((sum, r) => sum + partyBalanceParts(r, "customer").due, 0);
          const ledgerAdv = allSorted.reduce((sum, r) => sum + partyBalanceParts(r, "customer").advance, 0);
          const footerBal = formatContactBalance(ledgerDue, ledgerAdv, isBn);

          return (
            <tr>
              <td colSpan={6} className="px-3.5 py-3 text-right font-bold text-gray-800 uppercase tracking-wider">
                {isBn ? "সর্বমোট" : "Total"}
              </td>
              <td className="px-3.5 py-3 text-right font-bold text-gray-900 tabular-nums">
                {totalPrev.toLocaleString(undefined, { minimumFractionDigits: 2 })}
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

      {/* Receive Due Modal */}
      <ReceiveDueModal
        customer={selectedCustomer}
        isOpen={isReceiveDueOpen}
        onClose={() => setIsReceiveDueOpen(false)}
        onSuccess={loadData}
      />

      {/* Pay Return Due Modal */}
      <PayCustomerReturnDueModal
        customer={selectedCustomer}
        isOpen={isPayReturnDueOpen}
        onClose={() => setIsPayReturnDueOpen(false)}
        onSuccess={loadData}
      />

      {/* Overall Discount Modal */}
      <CustomerDiscountModal
        customer={selectedCustomer}
        isOpen={isDiscountOpen}
        onClose={() => setIsDiscountOpen(false)}
        onSuccess={loadData}
      />

      {/* Customer Ledger / হালখাতা Modal */}
      <PartyLedgerModal
        party={selectedCustomer}
        partyType="Customer"
        initialTab={ledgerInitialTab}
        isOpen={isLedgerOpen}
        onClose={() => setIsLedgerOpen(false)}
        onRefresh={loadData}
      />
    </div>
  );
}
