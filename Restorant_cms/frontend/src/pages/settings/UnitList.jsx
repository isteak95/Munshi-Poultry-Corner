import React, { useState, useEffect } from "react";
import { useSelector } from "react-redux";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter, buildBusinessTypeFilter } from "../../components/common/tableFilters.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";

export default function UnitList() {
  const { allowed: allowedBusiness } = useBusinessScope();
  const businessFilter = buildBusinessTypeFilter(allowedBusiness);
  const { activeBusiness } = useSelector((state) => state.business);
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchUnits = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/units", {
        params: { businessType: activeBusiness },
      });
      if (res.data?.success) {
        setUnits(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "পরিমাপ একক লোড করা যায়নি");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUnits();
  }, [activeBusiness]);

  const handleToggleStatus = async (unit) => {
    const id = unit._id || unit;
    try {
      const res = await axiosInstance.patch(`/units/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message || "স্ট্যাটাস পরিবর্তন হয়েছে");
        setUnits((prev) =>
          prev.map((u) => (u._id === id ? { ...u, status: res.data.data.status } : u))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে");
    }
  };

  const handleDelete = async (row) => {
    const id = row._id || row;
    const target = units.find((u) => u._id === id) || row;
    const name = target.name || "পরিমাপ একক";

    const result = await Swal.fire({
      title: "আপনি কি নিশ্চিত?",
      html: `পরিমাপ একক: <b>${name}</b> মুছে ফেলতে চান?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন!",
      cancelButtonText: "না, বাতিল",
    });

    if (result.isConfirmed) {
      try {
        const res = await axiosInstance.delete(`/units/${id}`);
        if (res.data?.success) {
          toast.success("পরিমাপ একক সফলভাবে মুছে ফেলা হয়েছে");
          setUnits((prev) => prev.filter((u) => u._id !== id));
        }
      } catch (err) {
        Swal.fire({
          icon: "error",
          title: "ডিলিট করা যায়নি",
          text: err.response?.data?.message || "একক ডিলিট ব্যর্থ হয়েছে",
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
      header: "পরিমাপ এককের নাম (Unit Name)",
      accessor: "name",
      render: (row) => (
        <div>
          <span className="font-semibold text-gray-800">{row.name}</span>
          {row.shortName && row.shortName.toLowerCase().trim() !== row.name.toLowerCase().trim() && (
            <span className="text-xs text-cyan-700 block font-mono font-bold">
              ({row.shortName})
            </span>
          )}
        </div>
      ),
    },
    {
      header: "বিবরণ (Description)",
      accessor: "description",
      render: (row) => row.description || <span className="text-gray-400 italic">—</span>,
    },
    {
      header: "ব্যবসা (Business)",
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
      header: "Created By (তৈরি করেছেন)",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: "স্ট্যাটাস",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="পরিমাপ একক তালিকা (Units List)"
        subtitle="বস্তা, কেজি, পিস, লিটার, ভায়াল ইত্যাদি একক ব্যবস্থাপনা"
        breadcrumbs={[{ label: "পরিমাপ একক" }]}
      />

      <ERPDataTable
        title="Units"
        permissionModule="units"
        addButtonLabel="+ নতুন একক তৈরি করুন"
        addButtonLink="/settings/units/create"
        editLinkPrefix="/settings/units/edit"
        columns={columns}
        data={units}
        filters={[statusFilter, businessFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        onDelete={handleDelete}
      />
    </div>
  );
}
