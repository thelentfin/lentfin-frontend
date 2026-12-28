"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { socketService } from "@/services/socketService";
import {
  payoutApiService,
  formatINR,
  formatDisplayDate,
} from "@/services/payoutApiService";
import CreatePayoutModal from "./CreatePayoutModal";
import BulkPayoutModal from "./BulkPayoutModal";
import AddPayoutPaymentModal from "./AddPayoutPaymentModal";
import PayoutVoucherPrintModal from "./PayoutVoucherPrintModal";
import {
  downloadVoucherPdf,
  downloadBulkVouchersPdf,
} from "./payoutPdfGenerator";

const TABS = [
  { id: "all", label: "All Payouts" },
  { id: "dsa", label: "DSA Payouts" },
  { id: "sub_dsa", label: "Sub-DSA Payouts" },
  { id: "pending", label: "Pending Payouts" },
  { id: "completed", label: "Completed Payouts" },
];

export default function DsaPayoutsHub() {
  const [permissions, setPermissions] = useState(new Set());
  const [summary, setSummary] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 0,
  });

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingTable, setLoadingTable] = useState(true);

  // Tabs & Filters
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [caseNumber, setCaseNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [dsaPartner, setDsaPartner] = useState("");
  const [subDsaPartner, setSubDsaPartner] = useState("");
  const [companyId, setCompanyId] = useState("ALL");
  const [companySearch, setCompanySearch] = useState("");
  const [payoutTypeFilter, setPayoutTypeFilter] = useState("ALL");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("ALL");
  const [datePreset, setDatePreset] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  // Expanded Rows Cache (`DSA-1` => hydrated detail)
  const [expandedKey, setExpandedKey] = useState(null);
  const [detailCache, setDetailCache] = useState({});
  const [loadingDetailKey, setLoadingDetailKey] = useState(null);

  // Multi-select for Bulk PDF Download
  const [selectedRowKeys, setSelectedRowKeys] = useState(new Set());

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createInitialType, setCreateInitialType] = useState("DSA");
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [addPaymentTarget, setAddPaymentTarget] = useState(null);
  const [printModalState, setPrintModalState] = useState({
    isOpen: false,
    mode: "VOUCHER",
    voucherData: null,
    individualReceiptData: null,
  });
  const [reversalTarget, setReversalTarget] = useState(null);
  const [reversalReason, setReversalReason] = useState("");
  const [reversing, setReversing] = useState(false);

  const loadPermissionsAndSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const [permRes, sumRes] = await Promise.all([
        payoutApiService.getPermissions(),
        payoutApiService.getSummary(),
      ]);
      setPermissions(new Set(permRes.permissions || []));
      setSummary(sumRes.summary || {});
      setCompanies(sumRes.companies || []);
    } catch (err) {
      toast.error(err.message || "Failed to load payout dashboard metrics.");
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  const loadPayouts = useCallback(async () => {
    setLoadingTable(true);
    try {
      const res = await payoutApiService.listPayouts({
        tab: activeTab,
        search,
        caseNumber,
        customerName,
        dsaPartner,
        subDsaPartner,
        companyId,
        payoutType: payoutTypeFilter,
        paymentStatus: paymentStatusFilter,
        datePreset,
        fromDate: datePreset === "custom" ? fromDate : "",
        toDate: datePreset === "custom" ? toDate : "",
        page,
        limit: 15,
      });
      setPayouts(res.data || []);
      setPagination(
        res.pagination || { page: 1, limit: 15, total: 0, totalPages: 0 }
      );
    } catch (err) {
      toast.error(err.message || "Failed to load payout records.");
    } finally {
      setLoadingTable(false);
    }
  }, [
    activeTab,
    search,
    caseNumber,
    customerName,
    dsaPartner,
    subDsaPartner,
    companyId,
    payoutTypeFilter,
    paymentStatusFilter,
    datePreset,
    fromDate,
    toDate,
    page,
  ]);

  useEffect(() => {
    loadPermissionsAndSummary();
  }, [loadPermissionsAndSummary]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadPayouts();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadPayouts]);

  // Real-time Socket.IO listener
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return;

    const handleRefresh = () => {
      loadPermissionsAndSummary();
      loadPayouts();
      setDetailCache({});
    };

    socket.on("payout_updated", handleRefresh);
    return () => {
      socket.off("payout_updated", handleRefresh);
    };
  }, [loadPermissionsAndSummary, loadPayouts]);

  async function refreshAll() {
    setDetailCache({});
    await Promise.all([loadPermissionsAndSummary(), loadPayouts()]);
  }

  async function toggleExpandRow(row) {
    const key = `${row.payout_type}-${row.id}`;
    if (expandedKey === key) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(key);
    await fetchDetailIntoCache(row.payout_type, row.id);
  }

  async function fetchDetailIntoCache(payoutType, id, force = false) {
    const key = `${payoutType}-${id}`;
    if (!force && detailCache[key]) return detailCache[key];

    setLoadingDetailKey(key);
    try {
      const res = await payoutApiService.getPayoutDetail(payoutType, id);
      setDetailCache((prev) => ({ ...prev, [key]: res.data }));
      return res.data;
    } catch (err) {
      toast.error(err.message || "Failed to load payout history.");
      return null;
    } finally {
      setLoadingDetailKey(null);
    }
  }

  async function openVoucherPrint(row, mode = "VOUCHER") {
    try {
      const res = await payoutApiService.getPayoutVoucher(row.payout_type, row.id);
      setPrintModalState({
        isOpen: true,
        mode,
        voucherData: res.voucher,
        individualReceiptData: null,
      });
    } catch (err) {
      toast.error(err.message || "Failed to open payout voucher.");
    }
  }

  async function openVoucherPdfDirect(row, mode = "VOUCHER") {
    try {
      const res = await payoutApiService.getPayoutVoucher(row.payout_type, row.id);
      downloadVoucherPdf(res.voucher, mode);
      toast.success(`Downloaded ${res.voucher.voucher_number} PDF`);
    } catch (err) {
      toast.error(err.message || "Failed to generate PDF.");
    }
  }

  async function openIndividualReceipt(entryId) {
    try {
      const res = await payoutApiService.getIndividualPaymentReceipt(entryId);
      setPrintModalState({
        isOpen: true,
        mode: "INDIVIDUAL",
        voucherData: null,
        individualReceiptData: res.receipt,
      });
    } catch (err) {
      toast.error(err.message || "Failed to load individual payment receipt.");
    }
  }

  async function handleBulkPdfDownload(itemsOverride = null) {
    const items =
      itemsOverride ||
      Array.from(selectedRowKeys).map((k) => {
        const [payoutType, id] = k.split("-");
        return { payoutType, id: Number(id) };
      });
    if (items.length === 0) {
      toast.error("Select at least one payout record to download bulk PDF.");
      return;
    }
    try {
      const res = await payoutApiService.getBulkPdfVouchers(items);
      downloadBulkVouchersPdf(res.vouchers || []);
      toast.success(`Downloaded bulk PDF for ${res.vouchers?.length || 0} voucher(s).`);
    } catch (err) {
      toast.error(err.message || "Failed to export bulk PDF.");
    }
  }

  async function handleApprovePayout(row) {
    try {
      await payoutApiService.updatePayout(row.payout_type, row.id, { approve: true });
      toast.success(`Approved voucher ${row.voucher_number}`);
      await refreshAll();
      await fetchDetailIntoCache(row.payout_type, row.id, true);
    } catch (err) {
      toast.error(err.message || "Failed to approve payout.");
    }
  }

  async function confirmReversal() {
    if (!reversalTarget) return;
    if (reversalReason.trim().length < 5) {
      toast.error("Enter a detailed reversal reason (at least 5 characters).");
      return;
    }
    setReversing(true);
    try {
      const res = await payoutApiService.reversePaymentEntry(
        reversalTarget.entry.id,
        reversalReason.trim()
      );
      toast.success(res.message || "Payment entry reversed.");
      const { payoutType, payoutId } = reversalTarget;
      setReversalTarget(null);
      setReversalReason("");
      await refreshAll();
      await fetchDetailIntoCache(payoutType, payoutId, true);
    } catch (err) {
      toast.error(err.message || "Failed to reverse payment.");
    } finally {
      setReversing(false);
    }
  }

  function resetFilters() {
    setSearch("");
    setCaseNumber("");
    setCustomerName("");
    setDsaPartner("");
    setSubDsaPartner("");
    setCompanyId("ALL");
    setCompanySearch("");
    setPayoutTypeFilter("ALL");
    setPaymentStatusFilter("ALL");
    setDatePreset("all");
    setFromDate("");
    setToDate("");
    setPage(1);
  }

  const filteredCompanies = companies.filter((c) =>
    !companySearch.trim()
      ? true
      : String(c.company_name || "")
          .toLowerCase()
          .includes(companySearch.trim().toLowerCase())
  );

  const canCreate = permissions.has("CREATE_PAYOUT");
  const canBulkCreate = permissions.has("BULK_PAYOUT_CREATION");
  const canAddPayment = permissions.has("ADD_PAYMENT_ENTRY");
  const canPrint = permissions.has("PRINT_RECEIPT");
  const canDownloadPdf = permissions.has("DOWNLOAD_PDF");
  const canReverse = permissions.has("REVERSE_PAYMENT");
  const canApprove = permissions.has("APPROVE_PAYOUT");

  const summaryCards = [
    {
      label: "Total Paid Settlements",
      value: summary?.totalPaidSettlements ?? 0,
      isCount: true,
      sub: "Eligible for payout vouchers",
      accent: "text-slate-900",
    },
    {
      label: "Total DSA Payout Amount",
      value: formatINR(summary?.totalDsaPayoutAmount || 0),
      sub: `${summary?.totalDsaVouchers ?? 0} DSA voucher(s)`,
      accent: "text-[#7C3AED]",
    },
    {
      label: "Total Sub-DSA Payout Amount",
      value: formatINR(summary?.totalSubDsaPayoutAmount || 0),
      sub: `${summary?.totalSubDsaVouchers ?? 0} Sub-DSA voucher(s)`,
      accent: "text-indigo-600",
    },
    {
      label: "Total Payout Entries",
      value: summary?.totalPayoutEntries ?? 0,
      isCount: true,
      sub: "Verified payment tranches",
      accent: "text-slate-900",
    },
    {
      label: "Total Amount Paid",
      value: formatINR(summary?.totalAmountPaid || 0),
      sub: "Disbursed across vouchers",
      accent: "text-emerald-700",
    },
    {
      label: "Current Month Payout",
      value: formatINR(summary?.currentMonthPayout || 0),
      sub: "Paid in current calendar month",
      accent: "text-amber-700",
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            DSA & Sub-DSA Payouts
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Proforma voucher management, multi-tranche disbursements, and independent printable receipts for eligible paid settlements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedRowKeys.size > 0 && canDownloadPdf && (
            <button
              type="button"
              onClick={() => handleBulkPdfDownload()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl shadow-2xs cursor-pointer"
            >
              Download Selected PDF ({selectedRowKeys.size})
            </button>
          )}
          {canBulkCreate && (
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="px-3.5 py-2 text-xs font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-xl cursor-pointer transition-colors"
            >
              + Bulk Create Payouts
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setCreateInitialType(activeTab === "sub_dsa" ? "SUB_DSA" : "DSA");
                setCreateModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-semibold text-white rounded-xl bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 cursor-pointer shadow-sm"
            >
              + Create Payout Voucher
            </button>
          )}
        </div>
      </div>

      {/* 6 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {loadingSummary
          ? Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-2xl border border-slate-200 bg-white p-4 animate-pulse space-y-2"
              >
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-6 w-20 bg-slate-200 rounded" />
                <div className="h-2.5 w-28 bg-slate-100 rounded" />
              </div>
            ))
          : summaryCards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs hover:shadow-sm transition-shadow"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </p>
                <p className={`text-lg sm:text-xl font-extrabold mt-1 tabular-nums ${card.accent}`}>
                  {card.value}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">{card.sub}</p>
              </div>
            ))}
      </div>

      {/* Tabs + Filter Card */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {/* 5 Tabs */}
        <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 flex items-center gap-1 overflow-x-auto custom-scrollbar">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setPage(1);
                }}
                className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  active
                    ? "border-[#7C3AED] text-[#7C3AED]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Primary Search & Quick Filters */}
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search Case #, Voucher #, Customer, DSA, Sub-DSA..."
            className="flex-1 min-w-[230px] px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
          />

          <select
            value={payoutTypeFilter}
            onChange={(e) => {
              setPayoutTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
          >
            <option value="ALL">All Types (DSA & Sub-DSA)</option>
            <option value="DSA">DSA Payout Only</option>
            <option value="SUB_DSA">Sub-DSA Payout Only</option>
          </select>

          <select
            value={paymentStatusFilter}
            onChange={(e) => {
              setPaymentStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
          >
            <option value="ALL">All Payment Status</option>
            <option value="Pending">Pending</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Fully Paid">Fully Paid</option>
          </select>

          <select
            value={datePreset}
            onChange={(e) => {
              setDatePreset(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
          >
            <option value="all">All Time</option>
            <option value="this_month">This Month</option>
            <option value="last_30_days">Last 30 Days</option>
            <option value="custom">Custom Date Range</option>
          </select>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/70 rounded-xl cursor-pointer"
          >
            {showAdvancedFilters ? "Hide Filters" : "More Filters"}
          </button>

          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Reset
          </button>
        </div>

        {/* Advanced Filters Drawer */}
        {showAdvancedFilters && (
          <div className="p-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              value={caseNumber}
              onChange={(e) => {
                setCaseNumber(e.target.value);
                setPage(1);
              }}
              placeholder="Case Number..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                setPage(1);
              }}
              placeholder="Customer Name..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              value={dsaPartner}
              onChange={(e) => {
                setDsaPartner(e.target.value);
                setPage(1);
              }}
              placeholder="DSA Partner / Code..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            />
            <input
              type="text"
              value={subDsaPartner}
              onChange={(e) => {
                setSubDsaPartner(e.target.value);
                setPage(1);
              }}
              placeholder="Sub-DSA Partner / Code..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                placeholder="Search corporate..."
                className="w-1/2 px-2.5 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              />
              <select
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setPage(1);
                }}
                className="w-1/2 px-2.5 py-2 text-xs rounded-xl border border-slate-200 bg-white"
              >
                <option value="ALL">All Corporates</option>
                {filteredCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>

            {datePreset === "custom" && (
              <div className="sm:col-span-2 flex items-center gap-2">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                />
              </div>
            )}
          </div>
        )}

        {/* Payout Listing Table */}
        <div className="overflow-x-auto custom-scrollbar">
          {loadingTable ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : payouts.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">
                No payout records match the current filters
              </p>
              <p className="text-xs text-slate-500">
                Create a payout voucher from an eligible paid settlement to begin tracking tranches and receipts.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-3 w-9">
                    <input
                      type="checkbox"
                      checked={
                        payouts.length > 0 &&
                        payouts.every((r) =>
                          selectedRowKeys.has(`${r.payout_type}-${r.id}`)
                        )
                      }
                      onChange={() => {
                        const allSelected = payouts.every((r) =>
                          selectedRowKeys.has(`${r.payout_type}-${r.id}`)
                        );
                        setSelectedRowKeys((prev) => {
                          const next = new Set(prev);
                          payouts.forEach((r) => {
                            const key = `${r.payout_type}-${r.id}`;
                            if (allSelected) next.delete(key);
                            else next.add(key);
                          });
                          return next;
                        });
                      }}
                      className="h-4 w-4 accent-[#7C3AED] cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3">Case / Voucher</th>
                  <th className="py-3 px-3">Corporate</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">DSA Partner</th>
                  <th className="py-3 px-3">Sub-DSA Partner</th>
                  <th className="py-3 px-3">Payout Type</th>
                  <th className="py-3 px-3 text-right">Total Amount</th>
                  <th className="py-3 px-3 text-right">Paid Amount</th>
                  <th className="py-3 px-3 text-right">Remaining</th>
                  <th className="py-3 px-3">Payment Date</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((row) => {
                  const rowKey = `${row.payout_type}-${row.id}`;
                  const isExpanded = expandedKey === rowKey;
                  const detail = detailCache[rowKey];

                  const statusBadgeClass =
                    row.payment_status === "Fully Paid"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : row.payment_status === "Partially Paid"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-slate-100 text-slate-600 border-slate-200";

                  return (
                    <React.Fragment key={rowKey}>
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            checked={selectedRowKeys.has(rowKey)}
                            onChange={() =>
                              setSelectedRowKeys((prev) => {
                                const next = new Set(prev);
                                if (next.has(rowKey)) next.delete(rowKey);
                                else next.add(rowKey);
                                return next;
                              })
                            }
                            className="h-4 w-4 accent-[#7C3AED] cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900">{row.case_number}</div>
                          <div className="text-[11px] font-semibold text-[#7C3AED]">
                            {row.voucher_number}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">{row.company_name || "—"}</td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">{row.customer_name}</div>
                          <div className="text-[11px] text-slate-400">
                            {row.loan_type_label}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">{row.dsa_name}</div>
                          <div className="text-[11px] text-slate-400">{row.dsa_code}</div>
                        </td>
                        <td className="py-3 px-3">
                          {row.sub_dsa_name ? (
                            <>
                              <div className="font-medium text-slate-800">
                                {row.sub_dsa_name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {row.sub_dsa_code}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md font-bold text-[11px] ${
                              row.payout_type === "SUB_DSA"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-[#F3E8FF] text-[#7C3AED]"
                            }`}
                          >
                            {row.payout_type === "SUB_DSA" ? "Sub-DSA" : "DSA"}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums">
                          {formatINR(row.total_payout_amount)}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-emerald-700 tabular-nums">
                          {formatINR(row.total_paid_amount)}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-amber-700 tabular-nums">
                          {formatINR(row.remaining_amount)}
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(row.latest_payment_date)}
                          <div className="text-[10px] text-slate-400">
                            {row.entry_count || 0} entry(ies)
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full border font-semibold text-[11px] ${statusBadgeClass}`}
                          >
                            {row.payment_status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => toggleExpandRow(row)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            {isExpanded ? "Hide" : "View"}
                          </button>
                          {canAddPayment && row.payment_status !== "Fully Paid" && (
                            <button
                              type="button"
                              onClick={() => setAddPaymentTarget(row)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg cursor-pointer"
                            >
                              + Pay
                            </button>
                          )}
                          {canPrint && (
                            <button
                              type="button"
                              onClick={() => openVoucherPrint(row, "VOUCHER")}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-lg cursor-pointer"
                            >
                              Receipt
                            </button>
                          )}
                        </td>
                      </tr>

                      {/* Expandable Payment History & Audit Drawer */}
                      <AnimatePresence>
                        {isExpanded && (
                          <tr>
                            <td colSpan={13} className="bg-slate-50/90 p-0">
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="p-5 border-t border-b border-slate-200 space-y-4"
                              >
                                {loadingDetailKey === rowKey && !detail ? (
                                  <div className="h-20 rounded-xl bg-slate-200/70 animate-pulse" />
                                ) : detail ? (
                                  <>
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div className="space-y-0.5">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                          Payment Tranche History — {detail.voucher_number}
                                        </h4>
                                        <p className="text-[11px] text-slate-500">
                                          Commission {detail.commission_percentage}% • Disbursed{" "}
                                          {formatINR(detail.disbursed_amount)} • Bank{" "}
                                          {detail.partner_bank_name || "—"}{" "}
                                          {detail.partner_account_number
                                            ? `(${detail.partner_account_number})`
                                            : ""}
                                        </p>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        {canApprove && !detail.approved_by && (
                                          <button
                                            type="button"
                                            onClick={() => handleApprovePayout(row)}
                                            className="px-3 py-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                                          >
                                            Approve Voucher
                                          </button>
                                        )}
                                        {canAddPayment && (
                                          <button
                                            type="button"
                                            onClick={() => setAddPaymentTarget(row)}
                                            className="px-3 py-1.5 text-[11px] font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg cursor-pointer"
                                          >
                                            + Add Payment Entry
                                          </button>
                                        )}
                                        {canPrint && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => openVoucherPrint(row, "VOUCHER")}
                                              className="px-3 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                                            >
                                              Print {row.payout_type === "SUB_DSA" ? "Sub-DSA" : "DSA"} Receipt
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => openVoucherPrint(row, "HISTORY")}
                                              className="px-3 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                                            >
                                              Print Complete History
                                            </button>
                                          </>
                                        )}
                                        {canDownloadPdf && (
                                          <button
                                            type="button"
                                            onClick={() => openVoucherPdfDirect(row, "VOUCHER")}
                                            className="px-3 py-1.5 text-[11px] font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-lg cursor-pointer"
                                          >
                                            Download PDF
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Payment Entries Sub-table */}
                                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                                      <table className="w-full text-left text-xs">
                                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                                          <tr>
                                            <th className="py-2.5 px-3">Entry</th>
                                            <th className="py-2.5 px-3">Receipt #</th>
                                            <th className="py-2.5 px-3">Date</th>
                                            <th className="py-2.5 px-3">Mode</th>
                                            <th className="py-2.5 px-3">UTR / Ref</th>
                                            <th className="py-2.5 px-3 text-right">Amount</th>
                                            <th className="py-2.5 px-3">Proof</th>
                                            <th className="py-2.5 px-3">Status</th>
                                            <th className="py-2.5 px-3 text-right">Receipt / Action</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {(detail.paymentEntries || []).length === 0 ? (
                                            <tr>
                                              <td
                                                colSpan={9}
                                                className="py-4 text-center text-slate-400"
                                              >
                                                No payment entries recorded yet.
                                              </td>
                                            </tr>
                                          ) : (
                                            detail.paymentEntries.map((entry, idx) => (
                                              <tr
                                                key={entry.id}
                                                className={
                                                  entry.entry_status === "REVERSED"
                                                    ? "bg-rose-50/40 text-slate-400"
                                                    : ""
                                                }
                                              >
                                                <td className="py-2.5 px-3 font-medium">
                                                  Entry {idx + 1}
                                                </td>
                                                <td className="py-2.5 px-3 font-semibold text-slate-800">
                                                  {entry.receipt_number}
                                                </td>
                                                <td className="py-2.5 px-3">
                                                  {formatDisplayDate(entry.payment_date)}
                                                </td>
                                                <td className="py-2.5 px-3">{entry.payment_mode}</td>
                                                <td className="py-2.5 px-3 font-mono text-[11px]">
                                                  {entry.transaction_id || entry.payment_reference}
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                                                  {formatINR(entry.amount)}
                                                </td>
                                                <td className="py-2.5 px-3">
                                                  {entry.payment_proof_url ? (
                                                    <a
                                                      href={entry.payment_proof_url}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="text-[#7C3AED] underline font-semibold"
                                                    >
                                                      View Proof
                                                    </a>
                                                  ) : (
                                                    <span className="text-slate-400">—</span>
                                                  )}
                                                </td>
                                                <td className="py-2.5 px-3">
                                                  <span
                                                    className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                                      entry.entry_status === "REVERSED"
                                                        ? "bg-rose-100 text-rose-700"
                                                        : "bg-emerald-50 text-emerald-700"
                                                    }`}
                                                  >
                                                    {entry.entry_status}
                                                  </span>
                                                  {entry.reversal_reason && (
                                                    <div className="text-[10px] text-rose-600 mt-0.5">
                                                      {entry.reversal_reason}
                                                    </div>
                                                  )}
                                                </td>
                                                <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                                                  {canPrint && (
                                                    <button
                                                      type="button"
                                                      onClick={() => openIndividualReceipt(entry.id)}
                                                      className="px-2 py-1 text-[11px] font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-md cursor-pointer"
                                                    >
                                                      Individual Receipt
                                                    </button>
                                                  )}
                                                  {canReverse &&
                                                    entry.entry_status === "COMPLETED" && (
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          setReversalTarget({
                                                            entry,
                                                            payoutType: row.payout_type,
                                                            payoutId: row.id,
                                                          });
                                                          setReversalReason("");
                                                        }}
                                                        className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md cursor-pointer"
                                                      >
                                                        Reverse
                                                      </button>
                                                    )}
                                                </td>
                                              </tr>
                                            ))
                                          )}
                                        </tbody>
                                      </table>
                                    </div>

                                    {/* Audit History Strip */}
                                    {(detail.auditLogs || []).length > 0 && (
                                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                                          Financial Audit Trail ({detail.auditLogs.length})
                                        </p>
                                        <div className="space-y-1 max-h-32 overflow-y-auto custom-scrollbar text-[11px]">
                                          {detail.auditLogs.map((log) => (
                                            <div
                                              key={log.id}
                                              className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                                            >
                                              <div>
                                                <span className="font-bold text-slate-800">
                                                  {log.action}
                                                </span>{" "}
                                                <span className="text-slate-500">
                                                  by {log.performed_by_name || "Admin"}
                                                </span>
                                                {log.reason && (
                                                  <span className="text-slate-600 ml-1">
                                                    — {log.reason}
                                                  </span>
                                                )}
                                              </div>
                                              <span className="text-slate-400">
                                                {new Date(log.created_at).toLocaleString("en-IN")}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </>
                                ) : null}
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </AnimatePresence>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page <strong className="text-slate-900">{pagination.page}</strong> of{" "}
              <strong className="text-slate-900">{pagination.totalPages}</strong> (
              {pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <CreatePayoutModal
        isOpen={createModalOpen}
        initialPayoutType={createInitialType}
        permissions={permissions}
        onClose={() => setCreateModalOpen(false)}
        onCreated={refreshAll}
      />

      <BulkPayoutModal
        isOpen={bulkModalOpen}
        permissions={permissions}
        onClose={() => setBulkModalOpen(false)}
        onBulkCreated={refreshAll}
        onDownloadBulkPdf={(items) => handleBulkPdfDownload(items)}
      />

      <AddPayoutPaymentModal
        isOpen={Boolean(addPaymentTarget)}
        payout={addPaymentTarget}
        permissions={permissions}
        onClose={() => setAddPaymentTarget(null)}
        onSuccess={async () => {
          const target = addPaymentTarget;
          await refreshAll();
          if (target) await fetchDetailIntoCache(target.payout_type, target.id, true);
        }}
      />

      <PayoutVoucherPrintModal
        isOpen={printModalState.isOpen}
        mode={printModalState.mode}
        voucherData={printModalState.voucherData}
        individualReceiptData={printModalState.individualReceiptData}
        onClose={() =>
          setPrintModalState({
            isOpen: false,
            mode: "VOUCHER",
            voucherData: null,
            individualReceiptData: null,
          })
        }
      />

      {/* Payment Reversal Confirmation Modal */}
      <AnimatePresence>
        {reversalTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Reverse Completed Payment Entry
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Receipt <strong>{reversalTarget.entry.receipt_number}</strong> (
                  {formatINR(reversalTarget.entry.amount)}) will be marked as REVERSED
                  for audit preservation and excluded from total paid calculations.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mandatory Reversal Reason *
                </label>
                <textarea
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Enter reason for cancelling / reversing this transaction..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReversalTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={reversing}
                  onClick={confirmReversal}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl disabled:opacity-50 cursor-pointer"
                >
                  {reversing ? "Reversing..." : "Confirm Reversal"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
