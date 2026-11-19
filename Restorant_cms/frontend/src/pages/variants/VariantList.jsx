import React, { useState, useEffect } from "react";
import { useSelector } from "react-redux";
import Swal from "sweetalert2";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildBusinessTypeFilter } from "../../components/common/tableFilters.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function VariantList() {
  const { allowed: allowedBusiness } = useBusinessScope();
  const businessFilter = buildBusinessTypeFilter(allowedBusiness);
  const { activeBusiness } = useSelector((state) => state.business);
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchVariants = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/variants", {
        params: { businessType: activeBusiness },
      });
      if (res.data?.success) {
        setVariants(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load variants");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVariants();
  }, [activeBusiness]);

  const handleToggleStatus = async (idOrRow) => {
    const id = typeof idOrRow === "object" ? (idOrRow?._id || idOrRow?.id) : idOrRow;
    if (!id) return;
    try {
      const res = await axiosInstance.patch(`/variants/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setVariants((prev) =>
          prev.map((v) => (v._id === id ? { ...v, status: res.data.data.status } : v))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    const result = await Swal.fire({
      title: "Are you sure? (আপনি কি নিশ্চিত?)",
      text: "Do you really want to delete this Variant / Unit? (এই ভ্যারিয়েন্ট/একক মুছে ফেলতে চান?)",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete it! (হ্যাঁ, মুছুন)",
      cancelButtonText: "Cancel (বাতিল)",
    });

    if (!result.isConfirmed) return;

    try {
      const res = await axiosInstance.delete(`/variants/${id}`);
      if (res.data?.success) {
        toast.success(res.data.message || "Variant deleted successfully");
        setVariants((prev) => prev.filter((v) => v._id !== id));
      }
    } catch (err) {
      const errorMsg =
        err.response?.data?.message || "Failed to delete variant";
      Swal.fire({
        title: "Cannot Delete (মুছে ফেলা যাবে না)",
        text: errorMsg,
        icon: "error",
      });
    }
  };

  const columns = [
    {
      header: "Variant Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Description",
      accessor: "description",
      render: (row) => row.description || <span className="text-gray-400 italic">No description</span>,
    },
    {
      header: "Business",
      accessor: "businessType",
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${
            row.businessType === "poultry"
              ? "bg-amber-100 text-amber-800"
              : row.businessType === "medicine"
              ? "bg-sky-100 text-sky-800"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {row.businessType}
        </span>
      ),
    },
    {
      header: "Created By",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Variants List"
        subtitle="View/Search Items Variant"
        breadcrumbs={[{ label: "Variants List" }]}
      />

      <ERPDataTable
        title="Variant List"
        permissionModule="variants"
        addButtonLabel="+ Add Variant"
        addButtonLink="/variants/create"
        editLinkPrefix="/variants/edit"
        columns={columns}
        data={variants}
        filters={[statusFilter, businessFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
