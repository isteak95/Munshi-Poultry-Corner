import React, { useEffect } from "react";
import useMemoBrandVersion from "../../utils/useMemoBrands.js";
import { returnCashRefund, returnCredit } from "../../utils/returnDisplay.js";
import { useDispatch, useSelector } from "react-redux";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { fetchSalesReturnById } from "../../store/slices/salesSlice.js";
import { Printer, Edit, ArrowLeft, FileText } from "lucide-react";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import { memoShopName, memoBrandMobiles } from "../../utils/printBrand.js";

export default function SalesReturnInvoiceView() {
  useMemoBrandVersion();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const shouldPrint = searchParams.get("print") === "true";

  const dispatch = useDispatch();
  const { selectedSalesReturn: loadedRet, returnsLoading } = useSelector((state) => state.sales);
  // Only the memo of THIS url (never one cached from an earlier page / user)
  const ret = loadedRet && String(loadedRet._id) === String(id) ? loadedRet : null;

  useEffect(() => {
    if (id) {
      dispatch(fetchSalesReturnById(id));
    }
  }, [dispatch, id]);

  useEffect(() => {
    if (shouldPrint && ret && !returnsLoading) {
      setTimeout(() => {
        window.print();
      }, 500);
    }
  }, [shouldPrint, ret, returnsLoading]);

  if (returnsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-gray-500 text-sm">
        Loading sales return voucher...
      </div>
    );
  }

  if (!ret) {
    return (
      <div className="text-center py-12 text-gray-500">
        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-2" />
        <p className="text-sm">Sales return voucher not found</p>
        <button
          onClick={() => navigate("/sales/returns")}
          className="mt-4 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-xs font-medium rounded transition"
        >
          Back to Returns List
        </button>
      </div>
    );
  }

  const items = ret.items || [];
  const payments = ret.payments || [];

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Return Voucher</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; Sales Returns &gt; View Return
          </p>
        </div>
        <div className="flex items-center space-x-2 mt-2 sm:mt-0">
          <button
            type="button"
            onClick={() => navigate("/sales/returns")}
            className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium rounded transition flex items-center space-x-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      <PrintDoc
        type="sales_return"
        code={ret.returnCode}
        date={ret.returnDate}
        metaLines={[ret.originalSalesCode ? `Original Sales: ${ret.originalSalesCode}` : "", ret.referenceNo ? `Ref: ${ret.referenceNo}` : ""]}
        signatures={["Customer's Signature", "Received By (Store)", "Authorized Signatory"]}
      >
        <div className="pd-info grid grid-cols-1 md:grid-cols-3 print:grid-cols-3 gap-6 text-gray-700 mb-6">
          <div className="space-y-1">
            <div className="pd-label text-gray-400 uppercase text-xs tracking-wider">Store Details</div>
            <div className="text-sm font-bold text-gray-900">{memoShopName()}</div>
            {memoBrandMobiles() && <div>Phone: {memoBrandMobiles()}</div>}
            <div className="text-gray-900 text-base font-bold">Warehouse: {ret.warehouseName || ret.warehouseId?.name}</div>
          </div>

          <div className="space-y-1">
            <div className="pd-label text-gray-400 uppercase text-xs tracking-wider">Customer Details</div>
            <div className="pd-party-name text-gray-900">{ret.customerName || ret.customerId?.name}</div>
            {ret.customerId?.mobile && <div>Mobile: {ret.customerId.mobile}</div>}
            {ret.customerId?.address && <div>Address: {ret.customerId.address}</div>}
          </div>

          <div className="space-y-1 md:text-right">
            <div className="pd-code-val text-gray-900">Return #{ret.returnCode}</div>
            <div>Original Sales: <span className="font-semibold text-blue-600">{ret.originalSalesCode || "-"}</span></div>
            <div>Reference: {ret.referenceNo || "-"}</div>
            <div>Status: <span className="font-semibold text-blue-600">{ret.returnStatus}</span></div>
          </div>
        </div>

        <div className="overflow-x-auto border border-gray-200 rounded mb-6">
          <table className="pd-items w-full text-left border-collapse min-w-[640px] print:min-w-0">
            <thead>
              <tr className="bg-[#337ab7] text-white">
                <th className="py-2.5 px-3 font-semibold">#</th>
                <th className="py-2.5 px-3 font-semibold">Item Name</th>
                <th className="py-2.5 px-3 font-semibold text-right">Unit Price</th>
                <th className="py-2.5 px-3 font-semibold text-center">Returned Qty</th>
                <th className="py-2.5 px-3 font-semibold text-right">Discount</th>
                <th className="py-2.5 px-3 font-semibold text-right">Tax Amount</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((row, idx) => (
                <tr key={idx} className="hover:bg-gray-50/50">
                  <td className="py-2.5 px-3 text-gray-500">{idx + 1}</td>
                  <td className="pd-item-name py-2.5 px-3 text-gray-900">{row.itemName}</td>
                  <td className="pd-sb py-2.5 px-3 text-right">৳{Number(row.unitPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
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
                  ৳{(ret.subtotal || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="pd-note grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-8 mb-6">
          <div className="space-y-3">
            <div><span className="font-semibold text-gray-700">Note: </span><span className="italic">{ret.note || "N/A"}</span></div>
            {payments.length > 0 && (
              <div className="mt-4">
                <div className="font-semibold text-[#337ab7] uppercase tracking-wider mb-1">Refund History :</div>
                <div className="border rounded divide-y divide-gray-100">
                  {payments.map((p, idx) => (
                    <div key={idx} className="p-2 flex justify-between">
                      <span>{new Date(p.paymentDate).toLocaleDateString()} - {p.paymentTypeName || "Cash"}</span>
                      <span className="font-bold text-emerald-600">৳{p.amount?.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pd-totals space-y-2 bg-gray-50 p-4 rounded border">
            <div className="pd-sb flex justify-between"><span>Subtotal:</span><span>৳{(ret.subtotal || 0)?.toLocaleString()}</span></div>
            <div className="pd-sb flex justify-between"><span>Other Charges:</span><span>৳{(ret.otherCharges || 0)?.toLocaleString()}</span></div>
            <div className="flex justify-between"><span>Discount on All:</span><span>৳{(ret.discountOnAllAmount || 0)?.toLocaleString()}</span></div>
            <div className="pd-grand flex justify-between pt-2 border-t text-[#00a2d3]">
              <span>Grand Total:</span><span className="pd-grand-val">৳{(ret.grandTotal || 0)?.toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between text-emerald-700 pt-1">
              <span>Cash Refund (নগদ ফেরত):</span><span>৳{returnCashRefund(ret).toLocaleString()}</span>
            </div>
            <div className="pd-sb flex justify-between text-sky-700 pt-1 border-t border-dashed">
              <span>Credit / Due Adjusted (ক্রেডিট / বাকি সমন্বয়):</span><span>৳{returnCredit(ret).toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2 pt-4 border-t">
          <button
            type="button"
            onClick={() => navigate(`/sales/returns/edit/${ret._id}`)}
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
            <span>Print Credit Note</span>
          </button>
        </div>
      </PrintDoc>
    </div>
  );
}
