"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  payoutApiService,
  PAYMENT_MODES,
  formatINR,
} from "@/services/payoutApiService";

export default function BulkPayoutModal({
  isOpen,
  onClose,
  onBulkCreated,
  onDownloadBulkPdf,
  permissions = new Set(),
}) {
  const [payoutType, setPayoutType] = useState("DSA");
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedMap, setSelectedMap] = useState({});
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [paymentMode, setPaymentMode] = useState("NEFT");
  const [submitting, setSubmitting] = useState(false);

  const canAddPayment = permissions.has("ADD_PAYMENT_ENTRY");
  const canDownloadPdf = permissions.has("DOWNLOAD_PDF");

  useEffect(() => {
    if (!isOpen) return;
    setSelectedMap({});
    setSearch("");
    loadEligible();
  }, [isOpen]);

  async function loadEligible() {
    setLoading(true);
    try {
      const res = await payoutApiService.getEligibleSettlements();
      setSettlements(res.data || []);
    } catch (err) {
      toast.error(err.message || "Failed to load eligible settlements.");
    } finally {
      setLoading(false);
    }
  }

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settlements.filter((s) => {
      const ok = payoutType === "SUB_DSA" ? s.canCreateSubDsa : s.canCreateDsa;
      if (!ok) return false;
      if (!q) return true;
      return (
        String(s.caseNumber || "").toLowerCase().includes(q) ||
        String(s.customerName || "").toLowerCase().includes(q) ||
        String(s.dsaPartner?.name || "").toLowerCase().includes(q) ||
        String(s.subDsaPartner?.name || "").toLowerCase().includes(q)
      );
    });
  }, [settlements, payoutType, search]);

  useEffect(() => {
    setSelectedMap({});
  }, [payoutType]);

  function toggleRow(s) {
    const maxPayable = payoutType === "SUB_DSA" ? s.subDsaOutflow : s.dsaOutflow;
    setSelectedMap((prev) => {
      const copy = { ...prev };
      if (copy[s.settlementId]) {
        delete copy[s.settlementId];
      } else {
        copy[s.settlementId] = {
          settlementId: s.settlementId,
          maxPayable,
          amount: "",
          transactionId: "",
          remarks: "",
        };
      }
      return copy;
    });
  }

  function toggleSelectAll() {
    if (rows.length === 0) return;
    const allSelected = rows.every((r) => Boolean(selectedMap[r.settlementId]));
    if (allSelected) {
      setSelectedMap({});
    } else {
      const next = {};
      rows.forEach((s) => {
        next[s.settlementId] = {
          settlementId: s.settlementId,
          maxPayable: payoutType === "SUB_DSA" ? s.subDsaOutflow : s.dsaOutflow,
          amount: "",
          transactionId: "",
          remarks: "",
        };
      });
      setSelectedMap(next);
    }
  }

  function updateRowField(settlementId, field, value) {
    setSelectedMap((prev) => ({
      ...prev,
      [settlementId]: {
        ...prev[settlementId],
        [field]: value,
      },
    }));
  }

  function fillFullAmounts() {
    setSelectedMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        next[k] = { ...next[k], amount: String(next[k].maxPayable) };
      });
      return next;
    });
  }

  const selectedItems = Object.values(selectedMap);

  async function handleSubmit(generatePdfAfter = false) {
    if (selectedItems.length === 0) {
      toast.error("Select at least one eligible settlement.");
      return;
    }

    for (const item of selectedItems) {
      if (item.amount !== "" && Number(item.amount) > 0) {
        if (Number(item.amount) > item.maxPayable) {
          toast.error(
            `Settlement #${item.settlementId}: initial amount exceeds ${formatINR(item.maxPayable)}.`
          );
          return;
        }
        if (
          ["NEFT", "RTGS", "IMPS", "UPI", "Bank Transfer"].includes(paymentMode) &&
          !item.transactionId?.trim()
        ) {
          toast.error(
            `UTR / Transaction ID is required for Settlement #${item.settlementId} when recording ${paymentMode} payment.`
          );
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        payoutType,
        items: selectedItems.map((it) => ({
          settlementId: it.settlementId,
          amount: it.amount && Number(it.amount) > 0 ? Number(it.amount) : undefined,
          paymentDate: it.amount && Number(it.amount) > 0 ? paymentDate : undefined,
          paymentMode: it.amount && Number(it.amount) > 0 ? paymentMode : undefined,
          transactionId: it.transactionId?.trim() || undefined,
          remarks: it.remarks?.trim() || undefined,
        })),
      };

      const res = await payoutApiService.bulkCreatePayouts(payload);
      toast.success(res.message || "Bulk payout records created.");
      const createdList = res.data || [];
      onBulkCreated?.();
      onClose();

      if (generatePdfAfter && canDownloadPdf && createdList.length > 0) {
        onDownloadBulkPdf?.(
          createdList.map((c) => ({ id: c.id, payoutType: c.payoutType }))
        );
      }
    } catch (err) {
      toast.error(err.message || "Bulk creation failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Bulk Payout Voucher Creation
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Each selected settlement generates its own independent payout record and unique voucher number. Partners are never combined.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Toolbar */}
            <div className="px-6 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutType("DSA")}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-all ${
                    payoutType === "DSA"
                      ? "bg-[#7C3AED] text-white border-[#7C3AED]"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  DSA Payouts
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutType("SUB_DSA")}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-all ${
                    payoutType === "SUB_DSA"
                      ? "bg-[#7C3AED] text-white border-[#7C3AED]"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Sub-DSA Payouts
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search case, customer, partner..."
                  className="w-56 px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                />
                {canAddPayment && (
                  <>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                    />
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    {selectedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={fillFullAmounts}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#7C3AED] bg-[#F3E8FF] rounded-lg hover:bg-[#E9D5FF] cursor-pointer"
                      >
                        Fill Full Amounts
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-auto custom-scrollbar">
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Loading eligible paid settlements...
                </div>
              ) : rows.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No eligible paid settlements available for bulk{" "}
                  {payoutType === "SUB_DSA" ? "Sub-DSA" : "DSA"} creation.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={
                            rows.length > 0 &&
                            rows.every((r) => Boolean(selectedMap[r.settlementId]))
                          }
                          onChange={toggleSelectAll}
                          className="h-4 w-4 accent-[#7C3AED] cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-3">Case / Corporate</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Beneficiary Partner</th>
                      <th className="py-3 px-3 text-right">Approved Payout</th>
                      {canAddPayment && (
                        <>
                          <th className="py-3 px-3 w-36">Initial Paid (₹)</th>
                          <th className="py-3 px-3 w-44">UTR / Ref (If paying)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((s) => {
                      const sel = selectedMap[s.settlementId];
                      const maxPayable =
                        payoutType === "SUB_DSA" ? s.subDsaOutflow : s.dsaOutflow;
                      const partner =
                        payoutType === "SUB_DSA" ? s.subDsaPartner : s.dsaPartner;

                      return (
                        <tr
                          key={s.settlementId}
                          className={sel ? "bg-[#FAF5FF]" : "hover:bg-slate-50"}
                        >
                          <td className="py-3 px-4">
                            <input
                              type="checkbox"
                              checked={Boolean(sel)}
                              onChange={() => toggleRow(s)}
                              className="h-4 w-4 accent-[#7C3AED] cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{s.caseNumber}</div>
                            <div className="text-[11px] text-slate-500">{s.companyName}</div>
                          </td>
                          <td className="py-3 px-3 font-medium text-slate-800">
                            {s.customerName}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-800">{partner?.name}</div>
                            <div className="text-[11px] text-slate-500">{partner?.dsaCode}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums">
                            {formatINR(maxPayable)}
                          </td>
                          {canAddPayment && (
                            <>
                              <td className="py-3 px-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={maxPayable}
                                  disabled={!sel}
                                  value={sel?.amount || ""}
                                  placeholder="Optional"
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onChange={(e) =>
                                    updateRowField(s.settlementId, "amount", e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 tabular-nums"
                                />
                              </td>
                              <td className="py-3 px-3">
                                <input
                                  type="text"
                                  disabled={!sel || !sel.amount}
                                  value={sel?.transactionId || ""}
                                  placeholder={sel?.amount ? "UTR / Txn ID *" : "—"}
                                  onChange={(e) =>
                                    updateRowField(
                                      s.settlementId,
                                      "transactionId",
                                      e.target.value
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
                                />
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Selected:{" "}
                <span className="font-bold text-slate-900">{selectedItems.length}</span>{" "}
                settlement(s) • Total Approved:{" "}
                <span className="font-bold text-[#7C3AED] tabular-nums">
                  {formatINR(
                    selectedItems.reduce((sum, it) => sum + Number(it.maxPayable || 0), 0)
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedItems.length === 0}
                  onClick={() => handleSubmit(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-xl disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Creating..." : "Create Separate Vouchers"}
                </button>
                {canDownloadPdf && (
                  <button
                    type="button"
                    disabled={submitting || selectedItems.length === 0}
                    onClick={() => handleSubmit(true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 rounded-xl disabled:opacity-50 cursor-pointer shadow-sm"
                  >
                    Create & Download Bulk PDF
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
