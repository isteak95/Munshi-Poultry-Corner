import React, { useEffect } from "react";
import { returnCashRefund, returnCredit } from "../../utils/returnDisplay.js";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchPurchaseReturnById } from "../../store/slices/purchaseSlice.js";
import toast from "react-hot-toast";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import {
  Printer,
  FileDown,
  Edit,
  ArrowLeft,
  RotateCcw,
} from "lucide-react";

export default function PurchaseReturnInvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const { currentPurchaseReturn: loadedPurchaseReturn, loading } = useSelector((state) => state.purchase);
  // Only the memo of THIS url (never one cached from an earlier page / user)
  const currentPurchaseReturn = loadedPurchaseReturn && String(loadedPurchaseReturn._id) === String(id) ? loadedPurchaseReturn : null;

  const queryParams = new URLSearchParams(location.search);
  const shouldPrint = queryParams.get("print") === "true";

  useEffect(() => {
    if (id) {
      dispatch(fetchPurchaseReturnById(id))
        .unwrap()
        .then(() => {
          if (shouldPrint) {
            setTimeout(() => window.print(), 600);
          }
        })
        .catch((err) => {
          toast.error(err || "Failed to load purchase return invoice");
          navigate("/purchases/returns");
        });
    }
  }, [dispatch, id, shouldPrint, navigate]);

  if (loading || !currentPurchaseReturn) {
    return (
      <div className="flex justify-center items-center h-64 text-gray-500 text-xs">
        Loading purchase return voucher...
      </div>
    );
  }

  const ret = currentPurchaseReturn;
  const supplier = ret.supplierId || {};
  const warehouse = ret.warehouseId || {};

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-12">
      {/* Action Bar (Hidden when printing) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-gray-200 print:hidden">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => navigate("/purchases/returns")}
            className="p-1.5 bg-gray-100 hover:bg-gray-200 rounded text-gray-600"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <span>Purchase Return Voucher</span>
            <span className="font-mono text-blue-700">#{ret.returnCode}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded text-xs font-semibold flex items-center space-x-1.5 shadow"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Voucher</span>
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
            to={`/purchases/returns/edit/${ret._id}`}
            className="px-3.5 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded text-xs font-semibold flex items-center space-x-1.5 shadow"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit</span>
          </Link>
        </div>
      </div>

      {/* Printable Purchase Return Voucher matching purchases-return-3.png and purchases-return-4.png */}
      <PrintDoc
        type="purchase_return"
        code={ret.returnCode}
        date={ret.returnDate}
        metaLines={[ret.originalPurchaseCode ? `Original Purchase: ${ret.originalPurchaseCode}` : "", ret.referenceNo ? `Ref: ${ret.referenceNo}` : ""]}
        signatures={["Returned By (Store Staff)", "Supplier Representative / Driver", "Authorized Signatory"]}
      >
        {/* Vendor & Warehouse Info Grid */}
        <div className="pd-info grid grid-cols-2 gap-6 bg-blue-50/40 p-4 rounded-lg border border-blue-100">
          <div>
            <h4 className="pd-label text-xs text-gray-400 uppercase tracking-wider mb-1">
              Supplier (Vendor)
            </h4>
            <div className="pd-party-name text-gray-900">{ret.supplierName}</div>
            {supplier.mobile && <div className="text-gray-600">Mobile: {supplier.mobile}</div>}
            {supplier.address && <div className="text-gray-600">Address: {supplier.address}</div>}
          </div>

          <div>
            <h4 className="pd-label text-xs text-gray-400 uppercase tracking-wider mb-1">
              Dispatched From Warehouse
            </h4>
            <div className="text-gray-900 text-base font-bold">{ret.warehouseName}</div>
            <div className="text-gray-600 mt-2">
              Settlement Status:{" "}
              <span
                className={`font-bold ${
                  ret.paymentStatus === "Paid"
                    ? "text-emerald-700"
                    : ret.paymentStatus === "Partial"
                    ? "text-amber-700"
                    : "text-blue-700"
                }`}
              >
                {ret.paymentStatus === "Paid"
                  ? "Fully Refunded"
                  : ret.paymentStatus === "Partial"
                  ? "Partially Refunded"
                  : "Pending Return Due"}
              </span>
            </div>
            <div className="text-gray-600 mt-1">
              Cash refund received: <b>৳{returnCashRefund(ret).toLocaleString()}</b> · Supplier credit: <b>৳{returnCredit(ret).toLocaleString()}</b>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto border border-gray-300 rounded">
          <table className="pd-items w-full text-left border-collapse min-w-[700px] print:min-w-0">
            <thead className="bg-[#2c3e50] text-white">
              <tr>
                <th className="px-3 py-2 w-8 text-center border-r border-gray-400">#</th>
                <th className="px-3 py-2 border-r border-gray-400">Returned Item</th>
                <th className="px-3 py-2 border-r border-gray-400">Lot / Expiry</th>
                <th className="px-3 py-2 text-center border-r border-gray-400">Return Qty</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Unit Price</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Discount</th>
                <th className="px-3 py-2 text-right border-r border-gray-400">Tax</th>
                <th className="px-3 py-2 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ret.items?.map((item, idx) => (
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
                    {item.lotNumber ? `Lot: ${item.lotNumber}` : "-"}
                  </td>
                  <td className="px-3 py-2 text-center font-bold text-gray-800 border-r border-gray-200">
                    {item.quantity} {item.unitName}
                  </td>
                  <td className="pd-sb px-3 py-2 text-right border-r border-gray-200">
                    ৳ {(item.purchasePrice || 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right border-r border-gray-200">
                    ৳ {(item.discount || 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right border-r border-gray-200">
                    {item.taxPercentage || 0}% (৳ {(item.taxAmount || 0).toLocaleString()})
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-blue-900">
                    ৳ {(item.totalAmount || 0).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Section */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div>
            {ret.note && (
              <div className="pd-note p-3 bg-gray-50 rounded border border-gray-200">
                <span className="font-bold text-gray-700 block mb-1">Return Reason:</span>
                <p className="text-gray-600 italic">{ret.note}</p>
              </div>
            )}
          </div>

          <div className="pd-totals space-y-1.5">
            <div className="flex justify-between py-1 border-b border-gray-200">
              <span className="pd-sb text-gray-600">Subtotal:</span>
              <span className="pd-sb text-gray-800">
                ৳ {(ret.subtotal || 0).toLocaleString()}
              </span>
            </div>
            {ret.otherCharges > 0 && (
              <div className="flex justify-between py-1 border-b border-gray-200">
                <span className="pd-sb text-gray-600">Other Charges:</span>
                <span className="pd-sb text-gray-800">
                  ৳ {(ret.otherCharges || 0).toLocaleString()}
                </span>
              </div>
            )}
            <div className="pd-grand flex justify-between py-2 border-b-2 border-gray-900 text-gray-900 bg-blue-50 px-2 rounded">
              <span>Grand Total:</span>
              <span className="pd-grand-val text-blue-800">৳ {(ret.grandTotal || 0).toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between py-1 border-b border-gray-200 text-emerald-700">
              <span>Refund Received:</span>
              <span>৳ {(ret.paidAmount || 0).toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between py-1 border-b border-gray-200 text-blue-700">
              <span>Pending Return Due:</span>
              <span>৳ {(ret.dueAmount || 0).toLocaleString()}</span>
            </div>
          </div>
        </div>

      </PrintDoc>
    </div>
  );
}
