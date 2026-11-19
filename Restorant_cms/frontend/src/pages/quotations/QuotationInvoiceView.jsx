import React, { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { fetchQuotationById } from "../../store/slices/salesSlice.js";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import { Printer, Edit, Zap, ArrowLeft, FileText } from "lucide-react";

export default function QuotationInvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const shouldPrint = searchParams.get("print") === "true";

  const dispatch = useDispatch();
  const { selectedQuotation: loadedQt, quotationsLoading } = useSelector((state) => state.sales);
  // Only the memo of THIS url (never one cached from an earlier page / user)
  const qt = loadedQt && String(loadedQt._id) === String(id) ? loadedQt : null;

  useEffect(() => {
    if (id) {
      dispatch(fetchQuotationById(id));
    }
  }, [dispatch, id]);

  useEffect(() => {
    if (shouldPrint && qt && !quotationsLoading) {
      setTimeout(() => {
        window.print();
      }, 500);
    }
  }, [shouldPrint, qt, quotationsLoading]);

  if (quotationsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-gray-500 text-sm">
        Loading quotation document...
      </div>
    );
  }

  if (!qt) {
    return (
      <div className="text-center py-12 text-gray-500">
        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-2" />
        <p className="text-sm">Quotation not found</p>
        <button
          onClick={() => navigate("/quotations")}
          className="mt-4 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-xs font-medium rounded transition"
        >
          Back to Quotations List
        </button>
      </div>
    );
  }

  const items = qt.items || [];

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Quotation Document</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; Quotations &gt; View Quotation
          </p>
        </div>
        <div className="flex items-center space-x-2 mt-2 sm:mt-0">
          <button
            type="button"
            onClick={() => navigate("/quotations")}
            className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium rounded transition flex items-center space-x-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      <PrintDoc
        type="quotation"
        code={qt.quotationCode}
        date={qt.quotationDate}
        signatures={["ক্রেতার স্বাক্ষর (Customer's Signature)", "বিক্রেতার স্বাক্ষর (Authorized Signature)"]}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-gray-700 mb-6">
          <div className="space-y-1">
            <div className="text-gray-900 text-base font-bold">Warehouse: {qt.warehouseName || qt.warehouseId?.name}</div>
          </div>

          <div className="space-y-1">
            <div className="text-gray-400 uppercase text-xs font-bold tracking-wider">Quotation For</div>
            <div className="text-sm font-bold text-gray-900">{qt.customerName || qt.customerId?.name}</div>
            {qt.customerId?.mobile && <div>Mobile: {qt.customerId.mobile}</div>}
            {qt.customerId?.address && <div>Address: {qt.customerId.address}</div>}
          </div>

          <div className="space-y-1 md:text-right">
            <div className="text-sm font-bold text-gray-900">Quotation #{qt.quotationCode}</div>
            <div>Reference: {qt.referenceNo || "-"}</div>
            {qt.expireDate && (
              <div className="text-rose-600 font-semibold">
                Valid Until: {new Date(qt.expireDate).toLocaleDateString()}
              </div>
            )}
            <div>
              Status:{" "}
              <span className="font-semibold text-blue-600">{qt.quotationStatus}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-gray-200 rounded mb-6">
          <table className="w-full text-left text-xs border-collapse min-w-[640px] print:min-w-0">
            <thead>
              <tr className="bg-[#337ab7] text-white">
                <th className="py-2.5 px-3 font-semibold">#</th>
                <th className="py-2.5 px-3 font-semibold">Item Description</th>
                <th className="py-2.5 px-3 font-semibold text-right">Unit Price</th>
                <th className="py-2.5 px-3 font-semibold text-center">Quantity</th>
                <th className="py-2.5 px-3 font-semibold text-right">Discount</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tax Amount</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((row, idx) => (
                <tr key={idx} className="hover:bg-gray-50/50">
                  <td className="py-2.5 px-3 text-gray-500">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-medium text-gray-900">{row.itemName}</td>
                  <td className="py-2.5 px-3 text-right">৳{Number(row.unitPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                  <td className="py-2.5 px-3 text-center font-bold">{row.quantity}</td>
                  <td className="py-2.5 px-3 text-right">৳{(row.discount || 0)?.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right">৳{(row.taxAmount || 0)?.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                    ৳{(row.totalAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-100 font-bold border-t">
              <tr>
                <td colSpan="3" className="py-2.5 px-3 text-right">Total :</td>
                <td className="py-2.5 px-3 text-center">{items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0)}</td>
                <td colSpan="2"></td>
                <td className="py-2.5 px-3 text-right text-emerald-700">
                  ৳{(qt.subtotal || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-xs mb-6">
          <div className="space-y-3">
            <div><span className="font-semibold text-gray-700">Note: </span><span className="italic">{qt.note || "N/A"}</span></div>
            {qt.termsAndConditions && (
              <div>
                <span className="font-semibold text-gray-700">Terms & Conditions: </span>
                <p className="text-gray-600 mt-0.5">{qt.termsAndConditions}</p>
              </div>
            )}
          </div>

          <div className="space-y-2 bg-gray-50 p-4 rounded border text-xs">
            <div className="flex justify-between"><span>Subtotal:</span><span className="font-bold">৳{(qt.subtotal || 0)?.toLocaleString()}</span></div>
            <div className="flex justify-between"><span>Other Charges:</span><span>৳{(qt.otherCharges || 0)?.toLocaleString()}</span></div>
            <div className="flex justify-between"><span>Discount on All:</span><span>৳{(qt.discountOnAllAmount || 0)?.toLocaleString()}</span></div>
            <div className="flex justify-between pt-2 border-t font-bold text-base text-[#00a2d3]">
              <span>Estimated Grand Total:</span><span>৳{(qt.grandTotal || 0)?.toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2 pt-4 border-t">
          {qt.quotationStatus !== "Converted" && (
            <button
              type="button"
              onClick={() => navigate(`/sales/create?quotationId=${qt._id}`)}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded transition flex items-center space-x-1.5 shadow"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Convert to Sales Invoice</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(`/quotations/edit/${qt._id}`)}
            className="px-4 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-medium rounded transition flex items-center space-x-1"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 bg-[#f39c12] hover:bg-[#e08e0b] text-white text-xs font-medium rounded transition flex items-center space-x-1"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Quotation</span>
          </button>
        </div>
      </PrintDoc>
    </div>
  );
}
