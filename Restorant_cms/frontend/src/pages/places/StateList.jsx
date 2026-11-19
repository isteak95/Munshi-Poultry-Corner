import React, { useState, useEffect } from "react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildSelectFilter } from "../../components/common/tableFilters.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function StateList() {
  const [states, setStates] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchStates = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/places/states");
      if (res.data?.success) {
        setStates(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load states");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStates();
  }, []);

  const handleToggleStatus = async (id) => {
    try {
      const res = await axiosInstance.patch(`/places/states/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setStates((prev) =>
          prev.map((s) => (s._id === id ? { ...s, status: res.data.data.status } : s))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this State?")) return;
    try {
      const res = await axiosInstance.delete(`/places/states/${id}`);
      if (res.data?.success) {
        toast.success("State deleted successfully");
        setStates((prev) => prev.filter((s) => s._id !== id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete state");
    }
  };

  const columns = [
    {
      header: "State Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Country Name",
      accessor: "countryName",
      render: (row) => row.countryName || "-",
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="States List"
        subtitle="View/Search States"
        breadcrumbs={[{ label: "States List" }]}
      />

      <ERPDataTable
        title="States List"
        permissionModule="places"
        addButtonLabel="+ New State"
        addButtonLink="/places/states/create"
        editLinkPrefix="/places/states/edit"
        columns={columns}
        data={states}
        filters={[
          buildSelectFilter("country", "Country", states, (r) => r.countryName),
          statusFilter,
        ]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
