import React, { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { Wrench, Plus, FileSpreadsheet } from "lucide-react";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildBusinessTypeFilter, buildSelectFilter } from "../../components/common/tableFilters.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import {
  fetchServices,
  deleteService,
} from "../../store/slices/inventorySlice.js";
import api from "../../services/api.js";

export default function ServiceList() {
  const { allowed: allowedBusiness } = useBusinessScope();
  const businessFilter = buildBusinessTypeFilter(allowedBusiness);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { can } = usePermissions();

  const { services, loading } = useSelector((state) => state.inventory);
  const { activeBusiness } = useSelector((state) => state.business);

  useEffect(() => {
    const params = {};
    if (activeBusiness && activeBusiness !== "all") {
      params.businessType = activeBusiness;
    }
    dispatch(fetchServices(params));
  }, [dispatch, activeBusiness]);

  const handleDelete = async (row) => {
    const serviceName = row.name || row.serviceName || "this service";
    const result = await Swal.fire({
      title: "Delete Service?",
      text: `Are you sure you want to delete service "${serviceName}"?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteService(row._id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: `Service "${serviceName}" deleted successfully.`,
        timer: 1800,
        showConfirmButton: false,
      });
      toast.success("Service deleted successfully");
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete service";
      Swal.fire({
        icon: "error",
        title: "Error",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  const handleToggleStatus = async (row) => {
    try {
      await api.patch(`/services/${row._id}/status`);
      toast.success("Service status updated");
      dispatch(fetchServices());
    } catch (err) {
      toast.error("Failed to update status");
    }
  };

  const columns = [
    {
      header: "Service Code",
      accessor: "serviceCode",
      sortable: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
          {row.serviceCode || "—"}
        </span>
      ),
    },
    {
      header: "Service Name",
      accessor: "name",
      sortable: true,
      render: (row) => (
        <div>
          <span className="font-bold text-gray-900 text-xs">{row.name || row.serviceName}</span>
          {row.description && (
            <div className="text-xs text-gray-500 line-clamp-1">{row.description}</div>
          )}
        </div>
      ),
    },
    {
      header: "Category",
      accessor: "categoryId",
      sortable: true,
      render: (row) => row.categoryId?.name || "—",
    },
    {
      header: "Business Scope",
      accessor: "businessType",
      sortable: true,
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-semibold ${
            row.businessType === "poultry"
              ? "bg-amber-100 text-amber-800"
              : row.businessType === "medicine"
              ? "bg-blue-100 text-blue-800"
              : "bg-purple-100 text-purple-800"
          }`}
        >
          {row.businessType === "poultry"
            ? "🐔 Poultry Only"
            : row.businessType === "medicine"
            ? "💊 Medicine Only"
            : "🌐 Universal"}
        </span>
      ),
    },
    {
      header: "Service Charge (৳)",
      accessor: "salesPrice",
      sortable: true,
      align: "right",
      render: (row) => (
        <span className="font-mono font-bold text-emerald-800">
          ৳ {Number(row.salesPrice ?? row.priceWithoutTax ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Created By (তৈরি করেছেন)",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: "Status",
      accessor: "status",
      sortable: true,
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-semibold ${
            row.status === "Active"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-gray-100 text-gray-600"
          }`}
        >
          {row.status || "Active"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title="Services List"
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Services", link: "/services" },
          { label: "Services List" },
        ]}
        actionButton={
          can("services", "add") ? (
            <div className="flex items-center space-x-2">
              <Link
                to="/services/import"
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded shadow-sm transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Services</span>
              </Link>
              <Link
                to="/services/create"
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>+ New Service</span>
              </Link>
            </div>
          ) : null
        }
      />

      <ERPDataTable
        title="Services Directory"
        permissionModule="services"
        data={services}
        filters={[
          buildSelectFilter("category", "Category", services, (r) => r.categoryId?.name),
          businessFilter,
          statusFilter,
        ]}
        columns={columns}
        loading={loading}
        onEdit={(row) => navigate(`/services/edit/${row._id}`)}
        onDelete={handleDelete}
        onToggleStatus={handleToggleStatus}
        exportFileName="services_catalog"
      />
    </div>
  );
}
