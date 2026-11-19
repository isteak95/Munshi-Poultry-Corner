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

export default function CategoryList() {
  const { allowed: allowedBusiness } = useBusinessScope();
  const businessFilter = buildBusinessTypeFilter(allowedBusiness);
  const { activeBusiness } = useSelector((state) => state.business);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/categories", {
        params: { businessType: activeBusiness },
      });
      if (res.data?.success) {
        setCategories(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load categories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, [activeBusiness]);

  const handleToggleStatus = async (idOrRow) => {
    const id = typeof idOrRow === "object" ? (idOrRow?._id || idOrRow?.id) : idOrRow;
    if (!id) return;
    try {
      const res = await axiosInstance.patch(`/categories/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setCategories((prev) =>
          prev.map((c) => (c._id === id ? { ...c, status: res.data.data.status } : c))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    const result = await Swal.fire({
      title: "Are you sure? (আপনি কি নিশ্চিত?)",
      text: "Do you really want to delete this Category? (এই ক্যাটাগরিটি মুছে ফেলতে চান?)",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete it! (হ্যাঁ, মুছুন)",
      cancelButtonText: "Cancel (বাতিল)",
    });

    if (!result.isConfirmed) return;

    try {
      const res = await axiosInstance.delete(`/categories/${id}`);
      if (res.data?.success) {
        toast.success(res.data.message || "Category deleted successfully");
        setCategories((prev) => prev.filter((c) => c._id !== id));
      }
    } catch (err) {
      const errorMsg =
        err.response?.data?.message || "Failed to delete category";
      Swal.fire({
        title: "Cannot Delete (মুছে ফেলা যাবে না)",
        text: errorMsg,
        icon: "error",
      });
    }
  };

  const columns = [
    {
      header: "Category Name",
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
        title="Categories List"
        subtitle="View/Search Items Category"
        breadcrumbs={[{ label: "Categories List" }]}
      />

      <ERPDataTable
        title="Categories List"
        permissionModule="categories"
        addButtonLabel="+ Add Category"
        addButtonLink="/categories/create"
        editLinkPrefix="/categories/edit"
        columns={columns}
        data={categories}
        filters={[statusFilter, businessFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
