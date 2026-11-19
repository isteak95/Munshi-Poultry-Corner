import React, { useState, useEffect } from "react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter } from "../../components/common/tableFilters.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function TaxList() {
  const [taxes, setTaxes] = useState([]);
  const [taxGroups, setTaxGroups] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchTaxes = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/taxes");
      if (res.data?.success) {
        const all = res.data.data;
        setTaxes(all.filter((t) => !t.isGroup));
        setTaxGroups(all.filter((t) => t.isGroup));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load taxes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTaxes();
  }, []);

  const handleToggleStatus = async (id) => {
    try {
      const res = await axiosInstance.patch(`/taxes/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        const updated = res.data.data;
        setTaxes((prev) =>
          prev.map((t) => (t._id === id ? { ...t, status: updated.status } : t))
        );
        setTaxGroups((prev) =>
          prev.map((t) => (t._id === id ? { ...t, status: updated.status } : t))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this Tax entry?")) return;
    try {
      const res = await axiosInstance.delete(`/taxes/${id}`);
      if (res.data?.success) {
        toast.success("Tax deleted successfully");
        setTaxes((prev) => prev.filter((t) => t._id !== id));
        setTaxGroups((prev) => prev.filter((t) => t._id !== id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete tax");
    }
  };

  // Columns for single Tax List
  const singleTaxColumns = [
    {
      header: "Tax Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Tax(%)",
      accessor: "taxPercentage",
      align: "center",
      render: (row) => `${Number(row.taxPercentage || 0).toFixed(3)}%`,
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  // Columns for Tax Groups
  const taxGroupColumns = [
    {
      header: "Tax Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Tax(%)",
      accessor: "taxPercentage",
      align: "center",
      render: (row) => `${Number(row.taxPercentage || 0).toFixed(3)}%`,
    },
    {
      header: "Sub Taxes",
      render: (row) =>
        row.subTaxes && row.subTaxes.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {row.subTaxes.map((st, i) => (
              <span
                key={st._id || i}
                className="px-2 py-0.5 rounded text-xs bg-cyan-100 text-cyan-800 font-mono font-medium"
              >
                ({st.name || "Tax"})
              </span>
            ))}
          </div>
        ) : (
          <span className="text-gray-400 italic">None</span>
        ),
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title="Tax List"
        subtitle="View/Search Tax"
        breadcrumbs={[{ label: "Tax List" }]}
      />

      {/* Table 1: Single Tax List matching top of settings-8.png */}
      <ERPDataTable
        title="Tax List"
        permissionModule="taxes"
        addButtonLabel="+ New Tax"
        addButtonLink="/settings/tax/create"
        editLinkPrefix="/settings/tax/edit"
        columns={singleTaxColumns}
        data={taxes}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />

      {/* Table 2: Tax Groups matching bottom of settings-8.png */}
      <ERPDataTable
        title="Tax Groups"
        permissionModule="taxes"
        addButtonLabel="+ New Tax Group"
        addButtonLink="/settings/tax-group/create"
        editLinkPrefix="/settings/tax/edit"
        columns={taxGroupColumns}
        data={taxGroups}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
