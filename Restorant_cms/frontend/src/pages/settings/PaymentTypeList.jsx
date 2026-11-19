import React, { useState, useEffect } from "react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter } from "../../components/common/tableFilters.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";

export default function PaymentTypeList() {
  const [paymentTypes, setPaymentTypes] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchPaymentTypes = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/payment-types");
      if (res.data?.success) {
        setPaymentTypes(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "পেমেন্ট টাইপ লোড করা যায়নি");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentTypes();
  }, []);

  const handleToggleStatus = async (paymentType) => {
    const id = paymentType._id || paymentType;
    try {
      const res = await axiosInstance.patch(`/payment-types/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message || "স্ট্যাটাস পরিবর্তন হয়েছে");
        setPaymentTypes((prev) =>
          prev.map((pt) => (pt._id === id ? { ...pt, status: res.data.data.status } : pt))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে");
    }
  };

  const handleDelete = async (row) => {
    const id = row._id || row;
    const target = paymentTypes.find((pt) => pt._id === id) || row;
    const name = (target.name || "").trim();

    if (/^(cash|নগদ)$/i.test(name)) {
      await Swal.fire({
        icon: "warning",
        title: "ডিফল্ট পেমেন্ট মাধ্যম",
        text: "নগদ (Cash) হলো সিস্টেমের প্রাথমিক পেমেন্ট মাধ্যম। এটি ডিলিট করা যাবে না।",
        confirmButtonColor: "#3c8dbc",
        confirmButtonText: "ঠিক আছে",
      });
      return;
    }

    const result = await Swal.fire({
      title: "আপনি কি নিশ্চিত?",
      html: `পেমেন্ট মাধ্যম: <b>${name}</b> ডিলিট করতে চান?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন!",
      cancelButtonText: "না, বাতিল",
    });

    if (result.isConfirmed) {
      try {
        const res = await axiosInstance.delete(`/payment-types/${id}`);
        if (res.data?.success) {
          toast.success("পেমেন্ট মাধ্যম সফলভাবে মুছে ফেলা হয়েছে");
          setPaymentTypes((prev) => prev.filter((pt) => pt._id !== id));
        }
      } catch (err) {
        Swal.fire({
          icon: "error",
          title: "ডিলিট করা যায়নি",
          text: err.response?.data?.message || "পেমেন্ট টাইপ ডিলিট ব্যর্থ হয়েছে",
          confirmButtonColor: "#3c8dbc",
        });
      }
    }
  };

  const columns = [
    {
      header: "#",
      render: (row, val, idx) => {
        const num = typeof val === "number" && !isNaN(val) ? val : (typeof idx === "number" && !isNaN(idx) ? idx : 0);
        return <span className="font-semibold text-gray-500">{num + 1}</span>;
      },
    },
    {
      header: "পেমেন্ট মাধ্যমের নাম (Payment Type)",
      accessor: "name",
      render: (row) => (
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-gray-800">{row.name}</span>
          {/^(cash|নগদ)$/i.test(row.name?.trim()) && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 font-bold uppercase">
              Primary
            </span>
          )}
        </div>
      ),
    },
    {
      header: "স্ট্যাটাস (Status)",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="পেমেন্ট মাধ্যম তালিকা (Payment Types)"
        subtitle="বিল ও খরচের পেমেন্ট মেথড ব্যবস্থাপনা"
        breadcrumbs={[{ label: "পেমেন্ট মাধ্যম" }]}
      />

      <ERPDataTable
        title="Payment Types"
        permissionModule="payment_types"
        addButtonLabel="+ নতুন পেমেন্ট মাধ্যম যোগ করুন"
        addButtonLink="/settings/payment-types/create"
        editLinkPrefix="/settings/payment-types/edit"
        columns={columns}
        data={paymentTypes}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
