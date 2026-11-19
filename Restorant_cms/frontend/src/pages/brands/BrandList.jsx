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

export default function BrandList() {
  const { allowed: allowedBusiness } = useBusinessScope();
  const businessFilter = buildBusinessTypeFilter(allowedBusiness);
  const { activeBusiness } = useSelector((state) => state.business);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchBrands = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/brands", {
        params: { businessType: activeBusiness },
      });
      if (res.data?.success) {
        setBrands(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load brands");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBrands();
  }, [activeBusiness]);

  const handleToggleStatus = async (idOrRow) => {
    const id = typeof idOrRow === "object" ? (idOrRow?._id || idOrRow?.id) : idOrRow;
    if (!id) return;
    try {
      const res = await axiosInstance.patch(`/brands/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setBrands((prev) =>
          prev.map((b) => (b._id === id ? { ...b, status: res.data.data.status } : b))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    const result = await Swal.fire({
      title: "Are you sure? (আপনি কি নিশ্চিত?)",
      text: "Do you really want to delete this Brand? (এই ব্র্যান্ডটি মুছে ফেলতে চান?)",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete it! (হ্যাঁ, মুছুন)",
      cancelButtonText: "Cancel (বাতিল)",
    });

    if (!result.isConfirmed) return;

    try {
      const res = await axiosInstance.delete(`/brands/${id}`);
      if (res.data?.success) {
        toast.success(res.data.message || "Brand deleted successfully");
        setBrands((prev) => prev.filter((b) => b._id !== id));
      }
    } catch (err) {
      const errorMsg =
        err.response?.data?.message || "Failed to delete brand";
      Swal.fire({
        title: "Cannot Delete (মুছে ফেলা যাবে না)",
        text: errorMsg,
        icon: "error",
      });
    }
  };

  const columns = [
    {
      header: "Brand Name",
      accessor: "name",
      render: (row) => (
        <div>
          <span className="font-semibold text-gray-800">{row.name}</span>
          <span className="text-xs text-gray-400 block font-mono">Code: {row.code || "-"}</span>
        </div>
      ),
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
        title="Brands List"
        subtitle="View/Search Items Brand"
        breadcrumbs={[{ label: "Brands List" }]}
      />

      <ERPDataTable
        title="Brands List"
        permissionModule="brands"
        addButtonLabel="+ Add Brand"
        addButtonLink="/brands/create"
        editLinkPrefix="/brands/edit"
        columns={columns}
        data={brands}
        filters={[statusFilter, businessFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
