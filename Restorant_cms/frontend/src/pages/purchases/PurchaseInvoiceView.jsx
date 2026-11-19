import React, { useEffect, useState } from "react";
import { purchaseStatusLabel, ADJUSTED_BY_RETURN } from "../../utils/returnDisplay.js";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchPurchaseById } from "../../store/slices/purchaseSlice.js";
import toast from "react-hot-toast";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import { formatBDDate } from "../../utils/exportUtils.js";
import {
  Printer,
  FileDown,
  Edit,
  ArrowLeft,
  Home,
  Building,
  CheckCircle,
  Clock,
  AlertCircle,
  Receipt,
} from "lucide-react";

export default function PurchaseInvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const { currentPurchase: loadedPurchase, loading } = useSelector((state) => state.purchase);
  // Only the memo of THIS url (never one cached from an earlier page / user)
  const currentPurchase = loadedPurchase && String(loadedPurchase._id) === String(id) ? loadedPurchase : null;

  const queryParams = new URLSearchParams(location.search);
  const shouldPrint = queryParams.get("print") === "true";

  useEffect(() => {
    if (id) {
      dispatch(fetchPurchaseById(id))
        .unwrap()
        .then(() => {
          if (shouldPrint) {
            setTimeout(() => window.print(), 600);
          }
        })
        .catch((err) => {
          toast.error(err || "Failed to load purchase invoice");
          navigate("/purchases");
        });
    }
  }, [dispatch, id, shouldPrint, navigate]);

  if (loading || !currentPurchase) {
    return (
      <div className="flex justify-center items-center h-64 text-gray-500 text-xs">
        Loading purchase invoice details...
      </div>
    );
  }

  const p = currentPurchase;
  const supplier = p.supplierId || {};
  const warehouse = p.warehouseId || {};

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-12">
      {/* Action Bar (Hidden when printing) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-gray-200 print:hidden">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => navigate("/purchases")}
            className="p-1.5 bg-gray-100 hover:bg-gray-200 rounded text-gray-600"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <span>Purchase Invoice</span>
            <span className="font-mono text-cyan-700">#{p.purchaseCode}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded text-xs font-semibold flex items-center space-x-1.5 shadow"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold flex items-center space-x-1.5 shadow"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF Export</span>
          </button>

          <Link
            to={`/purchases/edit/${p._id}`}
            className="px-3.5 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded text-xs font-semibold flex items-center space-x-1.5 shadow"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit</span>
          </Link>
        </div>
      </div>

      {/* A4 Printable Purchase Invoice matching purchases-3.png and purchases-4.png */}
      <PrintDoc
        type="purchase"
        code={p.purchaseCode}
        date={p.purchaseDate}
        metaLines={[p.referenceNo ? `Ref: ${p.referenceNo}` : "", `Status: ${p.purchaseStatus || "-"}`]}
        signatures={["Store / Warehouse Incharge", "Accounts Verification", "Authorized Signatory"]}
      >
        {/* Vendor & Warehouse Info Grid */}
        <div className="pd-info grid grid-cols-2 gap-6 bg-gray-50/70 p-4 rounded-lg border border-gray-200">
          <div>
            <h4 className="pd-label text-xs text-gray-400 uppercase tracking-wider mb-1">
              Supplier (Vendor) Information
            </h4>
            <div className="pd-party-name text-gray-900">
              {p.supplierName || supplier.name || "N/A"}
            </div>
            {supplier.mobile && <div className="text-gray-600">Mobile: {supplier.mobile}</div>}
            {supplier.email && <div className="text-gray-600">Email: {supplier.email}</div>}
            {supplier.address && <div className="text-gray-600">Address: {supplier.address}</div>}
            {supplier.gstNumber && (
              <div className="text-gray-600">GST/TIN: {supplier.gstNumber}</div>
            )}
          </div>

          <div>
            <h4 className="pd-label text-xs text-gray-400 uppercase tracking-wider mb-1">
              Delivery Warehouse Destination
            </h4>
            <div className="text-gray-900 text-base font-bold">
              {p.warehouseName || warehouse.name || "Default Warehouse"}
            </div>
            {warehouse.address && (
              <div className="text-gray-600">Location: {warehouse.address}</div>
            )}
            <div className="text-gray-600 mt-2">
              Payment Status:{" "}
              <span
                className={`font-bold ${
                  purchaseStatusLabel(p) === ADJUSTED_BY_RETURN
                    ? "text-sky-700"
                    : p.paymentStatus === "Paid"
                    ? "text-emerald-700"
                    : p.paymentStatus === "Partial"
                    ? "text-amber-700"
                    : "text-rose-700"
                }`}
              >
                {purchaseStatusLabel(p) === ADJUSTED_BY_RETURN ? ADJUSTED_BY_RETURN : p.paymentStatus}
              </span>
            </div>
          </div>
        </div>

        {/* Itemized Table matching screenshot purchases-3.png */}
        <div className="overflow-x-auto border border-gray-300 rounded">
          <table className="pd-items w-full text-left border-collapse min-w-[700px] print:min-w-0">
            <thead className="bg-[#2c3e50] text-white">
              <tr>
                <th className="px-3 py-2 w-8 text-center border-r border-gray-400">#</th>
                <th className="px-3 py-2 border-r border-gray-400">Item Name & Description</th>
                <th className="px-3 py-2 border-r border-gray-400">Lot / Expiry</th>
                <th className="px-3 py-2 text-center border-r border-gray-400">Qty</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Price</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Discount</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Tax</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Unit Cost</th>
                <th className="px-3 py-2 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {p.items?.map((item, idx) => (
                <tr key={idx} className={idx % 2 === 1 ? "bg-gray-50/50" : ""}>
                  <td className="px-3 py-2 text-center text-gray-500 border-r border-gray-200">
                    {idx + 1}
                  </td>
                  <td className="px-3 py-2 border-r border-gray-200">
                    <span className="pd-item-name text-gray-900">{item.itemName}</span>
                    {item.itemCode && (
                      <span className="block text-xs text-gray-500 font-mono">
                        Code: {item.itemCode}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 border-r border-gray-200 text-xs">
                    {item.lotNumber && (
                      <div>
                        Lot: <span className="font-mono">{item.lotNumber}</span>
                      </div>
                    )}
                    {item.expiryDate && (
                      <div>Exp: {new Date(item.expiryDate).toLocaleDateString()}</div>
                    )}
                    {!item.lotNumber && !item.expiryDate && <span className="text-gray-400">-</span>}
                  </td>
                  <td className="px-3 py-2 text-center font-bold text-gray-800 border-r border-gray-200">
                    {item.quantity} {item.unitName}
                  </td>
                  <td className="pd-sb px-3 py-2 text-right border-r border-gray-200">
                    ৳ {(item.purchasePrice || 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right border-r border-gray-200 text-gray-600">
                    ৳ {(item.discount || 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right border-r border-gray-200 text-gray-600">
                    {item.taxPercentage > 0 ? `${item.taxPercentage}%` : "0%"} (৳{" "}
                    {(item.taxAmount || 0).toLocaleString()})
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-gray-700 border-r border-gray-200">
                    ৳ {(item.unitCost || item.purchasePrice || 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-gray-900">
                    ৳ {(item.totalAmount || 0).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals & Notes Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-3">
            {p.note && (
              <div className="pd-note p-3 bg-gray-50 rounded border border-gray-200">
                <span className="font-bold text-gray-700 block mb-1">Purchase Remarks / Note:</span>
                <p className="text-gray-600 italic">{p.note}</p>
              </div>
            )}

            {/* Payments History on Invoice */}
            {p.payments && p.payments.length > 0 && (
              <div className="border border-gray-200 rounded overflow-hidden">
                <div className="bg-gray-100 px-3 py-1.5 font-bold text-gray-700 text-xs">
                  Payments Breakdown
                </div>
                <table className="w-full text-xs text-left">
                  <tbody className="divide-y divide-gray-200">
                    {p.payments.map((pm, i) => (
                      <tr key={i} className="hover:bg-gray-50">
                        <td className="px-3 py-1">
                          {new Date(pm.paymentDate).toLocaleDateString()}
                        </td>
                        <td className="px-3 py-1 font-mono">{pm.paymentCode}</td>
                        <td className="px-3 py-1">{pm.paymentTypeName || "Cash"}</td>
                        <td className="px-3 py-1 text-right font-bold text-emerald-700">
                          ৳ {(pm.amount || 0).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="pd-totals space-y-1.5">
            <div className="flex justify-between py-1 border-b border-gray-200">
              <span className="pd-sb text-gray-600">Subtotal:</span>
              <span className="pd-sb text-gray-800">৳ {(p.subtotal || 0).toLocaleString()}</span>
            </div>
            {p.otherCharges > 0 && (
              <div className="flex justify-between py-1 border-b border-gray-200">
                <span className="pd-sb text-gray-600">Other Charges (+ Tax):</span>
                <span className="pd-sb text-gray-800">
                  ৳ {((p.otherCharges || 0) + (p.otherChargesTaxAmount || 0)).toLocaleString()}
                </span>
              </div>
            )}
            {p.discountOnAll > 0 && (
              <div className="flex justify-between py-1 border-b border-gray-200">
                <span className="text-gray-600">Discount on All:</span>
                <span className="font-semibold text-rose-600">
                  - ৳ {(p.discountOnAllAmount || 0).toLocaleString()}
                </span>
              </div>
            )}
            {p.roundOff !== 0 && (
              <div className="flex justify-between py-1 border-b border-gray-200">
                <span className="text-gray-600">Round Off:</span>
                <span className="font-medium text-gray-700">৳ {p.roundOff}</span>
              </div>
            )}
            <div className="pd-grand flex justify-between py-2 border-b-2 border-gray-900 text-gray-900 bg-gray-50 px-2 rounded">
              <span>Grand Total:</span>
              <span className="pd-grand-val text-cyan-800">৳ {(p.grandTotal || 0).toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between py-1 border-b border-gray-200 text-emerald-700">
              <span>Paid Amount:</span>
              <span>৳ {(p.paidAmount || 0).toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between py-1 border-b border-gray-200 text-rose-700">
              <span>Remaining Due:</span>
              <span>৳ {(p.dueAmount || 0).toLocaleString()}</span>
            </div>
          </div>
        </div>

      </PrintDoc>
    </div>
  );
}
