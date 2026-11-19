import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { PackageSearch, Edit2, Trash2 } from "lucide-react";
import Swal from "sweetalert2";
import toast from "react-hot-toast";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { statusFilter } from "../../components/common/tableFilters.js";
import WarehouseStockModal from "./WarehouseStockModal.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function WarehouseList() {
  const { activeBusiness } = useSelector((state) => state.business);
  const { user: currentUser } = useSelector((state) => state.auth);
  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only

  const { t, isBn } = useLanguage();
  const { can } = usePermissions();
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adminList, setAdminList] = useState([]);
  const [selectedAdminFilter, setSelectedAdminFilter] = useState("all");
  const [selectedWarehouseForStock, setSelectedWarehouseForStock] = useState(null);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);

  useEffect(() => {
    if (isSuperAdmin) {
      axiosInstance
        .get("/users")
        .then((res) => {
          if (res.data?.success) {
            const allU = res.data.data || [];
            const admins = allU.filter(
              (u) => (u.roleName || "").toLowerCase().trim() === "admin"
            );
            setAdminList(admins);
          }
        })
        .catch((err) => console.error("Failed to load admin list:", err));
    }
  }, [isSuperAdmin]);

  const fetchWarehouses = async () => {
    try {
      setLoading(true);
      const params = { businessType: activeBusiness };
      if (isSuperAdmin && selectedAdminFilter && selectedAdminFilter !== "all") {
        params.adminId = selectedAdminFilter;
      }
      const res = await axiosInstance.get("/warehouses", { params });
      if (res.data?.success) {
        setWarehouses(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "গুদাম তালিকা লোড করা যায়নি");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWarehouses();
  }, [activeBusiness, selectedAdminFilter]);

  const handleToggleStatus = async (warehouse) => {
    const id = warehouse._id || warehouse;
    try {
      const res = await axiosInstance.patch(`/warehouses/${id}/status`);
      if (res.data?.success) {
        toast.success(res.data.message || "স্ট্যাটাস পরিবর্তন সফল হয়েছে");
        setWarehouses((prev) =>
          prev.map((w) => (w._id === id ? { ...w, status: res.data.data.status } : w))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে");
    }
  };

  const handleDelete = async (row) => {
    const id = row._id || row;
    const target = warehouses.find((w) => w._id === id) || row;
    const name = target.name || target.warehouseName || "গুদাম";

    if (target.isDefault || /Main Warehouse|প্রধান গুদাম/i.test(name)) {
      await Swal.fire({
        icon: "warning",
        title: "ডিফল্ট গুদাম সুরক্ষিত",
        text: "প্রধান গুদাম (Main Warehouse) সিস্টেমের প্রাথমিক গুদাম হওয়ায় এটি ডিলিট করা সম্ভব নয়।",
        confirmButtonColor: "#3c8dbc",
        confirmButtonText: "ঠিক আছে",
      });
      return;
    }

    if (target.availableStock > 0) {
      await Swal.fire({
        icon: "warning",
        title: "মজুত পণ্য রয়েছে",
        html: `এই গুদামে এখনো <b>${(target.availableStock || 0).toLocaleString()}</b> টি পণ্য মজুত রয়েছে।<br/>অনুগ্রহ করে পণ্য অন্য গুদামে স্থানান্তর (Stock Transfer) করে শূন্য করুন।`,
        confirmButtonColor: "#3c8dbc",
        confirmButtonText: "বুঝেছি",
      });
      return;
    }

    const result = await Swal.fire({
      title: "আপনি কি নিশ্চিত?",
      html: `গুদাম: <b>${name}</b> মুছে ফেলতে চান?<br/><span class="text-xs text-rose-500">এই কাজটির পর গুদামটি আর ফিরিয়ে আনা যাবে না!</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন!",
      cancelButtonText: "না, বাতিল",
    });

    if (result.isConfirmed) {
      try {
        const res = await axiosInstance.delete(`/warehouses/${id}`);
        if (res.data?.success) {
          toast.success("গুদাম সফলভাবে মুছে ফেলা হয়েছে");
          setWarehouses((prev) => prev.filter((w) => w._id !== id));
        }
      } catch (err) {
        Swal.fire({
          icon: "error",
          title: "ডিলিট করা যায়নি",
          text: err.response?.data?.message || "গুদাম ডিলিট ব্যর্থ হয়েছে",
          confirmButtonColor: "#3c8dbc",
        });
      }
    }
  };

  const handleOpenStock = (warehouse) => {
    setSelectedWarehouseForStock(warehouse);
    setIsStockModalOpen(true);
  };

  const formatCurrency = (val) => {
    return `৳ ${(Number(val) || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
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
      header: isBn ? "গুদামের নাম" : "Godown Name",
      accessor: "name",
      render: (row) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-gray-800">
              {row.name || row.warehouseName}
            </span>
            {row.isDefault && (
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-100 text-blue-700 font-bold uppercase">
                {isBn ? "প্রধান" : "Default"}
              </span>
            )}
          </div>
          <span className="text-xs text-gray-400 block">{row.address || "Main Branch"}</span>
        </div>
      ),
    },
    ...(isSuperAdmin
      ? [
          {
            header: isBn ? "কোম্পানি / এডমিন" : "Company / Admin",
            render: (row) => {
              const admin = row.adminId || row.createdBy;
              if (!admin) {
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                    {isBn ? "সিস্টেম সেন্ট্রাল" : "System Central"}
                  </span>
                );
              }
              return (
                <div>
                  <span className="font-semibold text-blue-900 block text-xs">
                    {admin.name || admin.username || "Admin"}
                  </span>
                  <span className="text-[11px] text-gray-400 block font-mono">
                    {admin.email || "-"}
                  </span>
                </div>
              );
            },
          },
        ]
      : []),
    {
      header: isBn ? "মোবাইল" : "Mobile",
      accessor: "mobile",
      render: (row) => row.mobile || "-",
    },
    {
      header: isBn ? "মোট পণ্য" : "Total Items",
      render: (row) => (
        <span className="font-semibold text-gray-700">
          {(row.totalItems || 0).toLocaleString()} {isBn ? "টি" : "Items"}
        </span>
      ),
    },
    {
      header: isBn ? "বর্তমান মজুত" : "Current Stock",
      render: (row) => (
        <span className="font-bold text-gray-800">
          {(row.availableStock || 0).toLocaleString()}
        </span>
      ),
    },
    {
      header: isBn ? "মজুত মূল্য (৳)" : "Stock Value (৳)",
      render: (row) => (
        <span className="font-bold text-emerald-700">
          {formatCurrency(row.worth || 0)}
        </span>
      ),
    },
    {
      header: isBn ? "ব্যবসার ধরন" : "Business Type",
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
          {row.businessType === "poultry"
            ? isBn ? "পোল্ট্রি" : "Poultry"
            : row.businessType === "medicine"
            ? isBn ? "মেডিসিন" : "Medicine"
            : isBn ? "উভয় ব্যবসা" : "Both"}
        </span>
      ),
    },
    {
      header: isBn ? "তৈরি করেছেন" : "Created By",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: isBn ? "স্ট্যাটাস" : "Status",
      accessor: "status",
    },
  ];

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={isBn ? "গুদাম ঘর (গোডাউন)" : "Godowns / Stores"}
        subtitle={isBn ? "গুদাম ও শাখা ব্যবস্থাপনা" : "Godown and branch inventory"}
        breadcrumbs={[{ label: isBn ? "গুদাম তালিকা" : "Godowns List" }]}
      />

      <ERPDataTable
        title={isBn ? "গুদাম তালিকা" : "Godowns List"}
        permissionModule="warehouses"
        addButtonLabel={!isSuperAdmin ? (isBn ? "+ নতুন গুদাম যোগ" : "+ Add New Godown") : null}
        addButtonLink={!isSuperAdmin ? "/warehouses/create" : null}
        extraHeaderControls={
          isSuperAdmin ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-600 whitespace-nowrap hidden sm:inline">
                {isBn ? "কোম্পানি ফিল্টার:" : "Filter by Admin:"}
              </span>
              <select
                value={selectedAdminFilter}
                onChange={(e) => setSelectedAdminFilter(e.target.value)}
                className="px-2.5 py-1 text-xs border border-blue-200 bg-blue-50/70 rounded font-medium text-blue-900 focus:ring-1 focus:ring-blue-500 shadow-2xs"
              >
                <option value="all">🏢 {isBn ? "সকল কোম্পানি / এডমিন" : "All Companies / Admins"}</option>
                {adminList.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name || a.username} ({a.email})
                  </option>
                ))}
                <option value="unassigned">⚙️ {isBn ? "সিস্টেম সেন্ট্রাল (Unassigned)" : "System Central"}</option>
              </select>
            </div>
          ) : null
        }
        columns={columns}
        data={warehouses}
        filters={[statusFilter]}
        loading={loading}
        onToggleStatus={handleToggleStatus}
        actionDropdownWidth="w-56"
        renderCustomActions={(row, close) => (
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                close();
                handleOpenStock(row);
              }}
              className="w-full flex items-center px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#f4f6f9] hover:text-[#3c8dbc] transition font-medium cursor-pointer"
            >
              <PackageSearch className="w-4 h-4 mr-2.5 text-[#3c8dbc]" />
              <span>{isBn ? "গোডাউন স্টক দেখুন" : "View Godown Stock"}</span>
            </button>

            {can("warehouses", "edit") && (
              <Link
                to={`/warehouses/edit/${row._id}`}
                onClick={close}
                className="flex items-center px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#f4f6f9] hover:text-[#00a65a] transition font-medium"
              >
                <Edit2 className="w-4 h-4 mr-2.5 text-[#00a65a]" />
                <span>{isBn ? "গুদাম তথ্য সংশোধন" : "Edit Godown"}</span>
              </Link>
            )}

            {can("warehouses", "delete") && (
              <>
                <div className="my-1 border-t border-gray-100" />
                <button
                  type="button"
                  onClick={() => {
                    close();
                    handleDelete(row);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-xs sm:text-sm text-rose-600 hover:bg-rose-50 transition font-medium cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 mr-2.5 text-rose-500" />
                  <span>{isBn ? "গুদাম মুছে ফেলুন" : "Delete Godown"}</span>
                </button>
              </>
            )}
          </div>
        )}
      />

      {/* Warehouse Stock Modal */}
      <WarehouseStockModal
        isOpen={isStockModalOpen}
        onClose={() => {
          setIsStockModalOpen(false);
          setSelectedWarehouseForStock(null);
        }}
        warehouse={selectedWarehouseForStock}
      />
    </div>
  );
}
