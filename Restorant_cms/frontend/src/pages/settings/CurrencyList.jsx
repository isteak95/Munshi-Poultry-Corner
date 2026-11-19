import React, { useState, useEffect } from "react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter } from "../../components/common/tableFilters.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function CurrencyList() {
  const [currencies, setCurrencies] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchCurrencies = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/currencies");
      if (res.data?.success) {
        setCurrencies(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load currencies");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCurrencies();
  }, []);

  const handleToggleStatus = async (id) => {
    try {
      const res = await axiosInstance.patch(`/currencies/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setCurrencies((prev) =>
          prev.map((c) => (c._id === id ? { ...c, status: res.data.data.status } : c))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this Currency?")) return;
    try {
      const res = await axiosInstance.delete(`/currencies/${id}`);
      if (res.data?.success) {
        toast.success("Currency deleted successfully");
        setCurrencies((prev) => prev.filter((c) => c._id !== id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete currency");
    }
  };

  const columns = [
    {
      header: "Currency Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Currency Code",
      accessor: "code",
      render: (row) => <span className="font-mono font-bold text-gray-700">{row.code}</span>,
    },
    {
      header: "Currency Symbol",
      accessor: "symbol",
      render: (row) => (
        <span className="text-base font-bold text-emerald-700 font-mono">
          {row.symbol}
        </span>
      ),
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Currencies List"
        subtitle="View/Search Items Currency"
        breadcrumbs={[{ label: "Currencies List" }]}
      />

      <ERPDataTable
        title="Currencies List"
        addButtonLabel="+ Add Currency"
        addButtonLink="/settings/currencies/create"
        editLinkPrefix="/settings/currencies/edit"
        columns={columns}
        data={currencies}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
