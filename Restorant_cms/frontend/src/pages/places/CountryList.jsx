import React, { useState, useEffect } from "react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter } from "../../components/common/tableFilters.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function CountryList() {
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchCountries = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/places/countries");
      if (res.data?.success) {
        setCountries(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load countries");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCountries();
  }, []);

  const handleToggleStatus = async (id) => {
    try {
      const res = await axiosInstance.patch(`/places/countries/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message);
        setCountries((prev) =>
          prev.map((c) => (c._id === id ? { ...c, status: res.data.data.status } : c))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle status");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure? This will delete the country and its related states.")) return;
    try {
      const res = await axiosInstance.delete(`/places/countries/${id}`);
      if (res.data?.success) {
        toast.success("Country deleted successfully");
        setCountries((prev) => prev.filter((c) => c._id !== id));
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete country");
    }
  };

  const columns = [
    {
      header: "Country Name",
      accessor: "name",
      render: (row) => <span className="font-semibold text-gray-800">{row.name}</span>,
    },
    {
      header: "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Countries List"
        subtitle="View/Search Countries"
        breadcrumbs={[{ label: "Countries List" }]}
      />

      <ERPDataTable
        title="Countries List"
        permissionModule="places"
        addButtonLabel="+ New Country"
        addButtonLink="/places/countries/create"
        editLinkPrefix="/places/countries/edit"
        columns={columns}
        data={countries}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
