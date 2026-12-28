"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  payoutApiService,
  PAYMENT_MODES,
  formatINR,
} from "@/services/payoutApiService";

export default function CreatePayoutModal({
  isOpen,
  onClose,
  onCreated,
  initialPayoutType = "DSA",
  permissions = new Set(),
}) {
  const [payoutType, setPayoutType] = useState(initialPayoutType);
  const [settlements, setSettlements] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");

  // Optional initial tranche fields
  const [recordInitialPayment, setRecordInitialPayment] = useState(false);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [paymentMode, setPaymentMode] = useState("NEFT");
  const [transactionId, setTransactionId] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [bankName, setBankName] = useState("");
  const [remarks, setRemarks] = useState("");
  const [proofFile, setProofFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const canAddPayment = permissions.has("ADD_PAYMENT_ENTRY");

  useEffect(() => {
    if (!isOpen) return;
    setPayoutType(initialPayoutType || "DSA");
    setSearchQuery("");
    setSelectedId("");
    setRecordInitialPayment(false);
    setAmount("");
    setTransactionId("");
    setPaymentReference("");
    setBankName("");
    setRemarks("");
    setProofFile(null);
    loadEligibleSettlements();
  }, [isOpen, initialPayoutType]);

  async function loadEligibleSettlements() {
    setLoadingList(true);
    try {
      const res = await payoutApiService.getEligibleSettlements();
      setSettlements(res.data || []);
    } catch (err) {
      toast.error(err.message || "Failed to load eligible paid settlements.");
    } finally {
      setLoadingList(false);
    }
  }

  const eligibleOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return settlements.filter((s) => {
      const typeEligible =
        payoutType === "SUB_DSA" ? s.canCreateSubDsa : s.canCreateDsa;
      if (!typeEligible) return false;
      if (!q) return true;
      return (
        String(s.caseNumber || "").toLowerCase().includes(q) ||
        String(s.customerName || "").toLowerCase().includes(q) ||
        String(s.companyName || "").toLowerCase().includes(q) ||
        String(s.dsaPartner?.name || "").toLowerCase().includes(q) ||
        String(s.subDsaPartner?.name || "").toLowerCase().includes(q)
      );
    });
  }, [settlements, payoutType, searchQuery]);

  const selectedSettlement = useMemo(
    () =>
      eligibleOptions.find((s) => String(s.settlementId) === String(selectedId)) ||
      null,
    [eligibleOptions, selectedId]
  );

  useEffect(() => {
    setSelectedId("");
  }, [payoutType]);

  const payableAmount = useMemo(() => {
    if (!selectedSettlement) return 0;
    return payoutType === "SUB_DSA"
      ? selectedSettlement.subDsaOutflow
      : selectedSettlement.dsaOutflow;
  }, [selectedSettlement, payoutType]);

  const applicablePct = useMemo(() => {
    if (!selectedSettlement) return 0;
    return payoutType === "SUB_DSA"
      ? selectedSettlement.subDsaApplicablePct
      : selectedSettlement.dsaApplicablePct;
  }, [selectedSettlement, payoutType]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedSettlement) {
      toast.error("Please select an eligible paid settlement.");
      return;
    }

    if (recordInitialPayment) {
      const amtNum = Number(amount);
      if (!Number.isFinite(amtNum) || amtNum <= 0) {
        toast.error("Enter a valid initial payment amount greater than zero.");
        return;
      }
      if (amtNum > payableAmount) {
        toast.error(
          `Initial payment cannot exceed total approved payout (${formatINR(payableAmount)}).`
        );
        return;
      }
      if (
        ["NEFT", "RTGS", "IMPS", "UPI", "Bank Transfer"].includes(paymentMode) &&
        !transactionId.trim()
      ) {
        toast.error(`Transaction ID / UTR number is required for ${paymentMode}.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        settlementId: selectedSettlement.settlementId,
        remarks: remarks.trim() || undefined,
      };
      if (recordInitialPayment) {
        payload.amount = Number(amount);
        payload.paymentDate = paymentDate;
        payload.paymentMode = paymentMode;
        payload.transactionId = transactionId.trim() || undefined;
        payload.paymentReference = paymentReference.trim() || undefined;
        payload.bankName = bankName.trim() || undefined;
      }

      const res = await payoutApiService.createPayout(
        payoutType,
        payload,
        recordInitialPayment ? proofFile : null
      );
      toast.success(res.message || "Payout voucher created successfully.");
      onCreated?.();
      onClose();
    } catch (err) {
      toast.error(err.message || "Failed to create payout record.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Create Independent Payout Voucher
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auto-populated from verified paid settlements (DSA & Sub-DSA ledgers remain strictly separate)
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto custom-scrollbar p-6 space-y-5">
              {/* Payout Type Switcher */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Select Beneficiary Payout Ledger
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    {
                      key: "DSA",
                      title: "DSA Payout",
                      desc: "Main DSA / Override commission voucher",
                    },
                    {
                      key: "SUB_DSA",
                      title: "Sub-DSA Payout",
                      desc: "Independent Sub-DSA partner voucher",
                    },
                  ].map((opt) => {
                    const active = payoutType === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setPayoutType(opt.key)}
                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? "border-[#9D46FF] bg-[#F5EDFF]/70 ring-2 ring-[#B063FF]/20"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">{opt.title}</span>
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              active ? "bg-[#9D46FF]" : "bg-slate-200"
                            }`}
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Searchable Eligible Settlements Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Eligible Paid Settlement ({eligibleOptions.length} available)
                  </label>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter case #, customer, DSA..."
                    className="w-56 px-2.5 py-1 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                  />
                </div>

                {loadingList ? (
                  <div className="h-11 rounded-xl bg-slate-100 animate-pulse" />
                ) : eligibleOptions.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-600 text-center">
                    No pending paid settlements are available for{" "}
                    <span className="font-semibold">
                      {payoutType === "SUB_DSA" ? "Sub-DSA Payout" : "DSA Payout"}
                    </span>{" "}
                    creation. (A settlement appears here once case status is Accepted and corporate inflow is Received.)
                  </div>
                ) : (
                  <select
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-[#9D46FF]"
                  >
                    <option value="">-- Select an Eligible Paid Settlement --</option>
                    {eligibleOptions.map((s) => (
                      <option key={s.settlementId} value={s.settlementId}>
                        {s.caseNumber} • {s.customerName} •{" "}
                        {payoutType === "SUB_DSA"
                          ? `${s.subDsaPartner?.name} (${s.subDsaPartner?.dsaCode}) — ${formatINR(s.subDsaOutflow)}`
                          : `${s.dsaPartner?.name} (${s.dsaPartner?.dsaCode}) — ${formatINR(s.dsaOutflow)}`}{" "}
                        [{s.companyName}]
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Auto-Populated Case & Financial Card */}
              {selectedSettlement && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                    <div>
                      <span className="text-xs font-bold text-[#7C3AED] bg-[#F3E8FF] px-2 py-0.5 rounded-md">
                        {selectedSettlement.caseNumber}
                      </span>
                      <span className="ml-2 text-sm font-bold text-slate-900">
                        {selectedSettlement.customerName}
                      </span>
                      <p className="text-xs text-slate-500 mt-1">
                        {selectedSettlement.companyName} • {selectedSettlement.bankName} •{" "}
                        {selectedSettlement.loanType}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] uppercase font-semibold text-slate-500 block">
                        Approved {payoutType === "SUB_DSA" ? "Sub-DSA" : "DSA"} Commission
                      </span>
                      <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                        {formatINR(payableAmount)}
                      </span>
                      <span className="text-xs text-[#7C3AED] font-semibold ml-1.5">
                        ({applicablePct}%)
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Disbursed Amount</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatINR(selectedSettlement.disbursedAmount)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Main DSA Partner</span>
                      <span className="font-semibold text-slate-800">
                        {selectedSettlement.dsaPartner?.name} ({selectedSettlement.dsaPartner?.dsaCode})
                      </span>
                    </div>
                    {payoutType === "SUB_DSA" && (
                      <div>
                        <span className="text-slate-500 block">Sub-DSA Partner</span>
                        <span className="font-semibold text-slate-800">
                          {selectedSettlement.subDsaPartner?.name} ({selectedSettlement.subDsaPartner?.dsaCode})
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 block">Inflow Settled</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {formatINR(selectedSettlement.inflowAmount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Remarks */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Voucher Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Approval notes or disbursement remarks..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                />
              </div>

              {/* Optional First Tranche Payment */}
              {selectedSettlement && canAddPayment && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <span className="text-sm font-semibold text-slate-900">
                        Record Initial Payment Entry Now
                      </span>
                      <p className="text-xs text-slate-500">
                        Leave unchecked to create the voucher in Pending status and add tranche payments later.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={recordInitialPayment}
                      onChange={(e) => {
                        setRecordInitialPayment(e.target.checked);
                        if (e.target.checked && !amount) {
                          setAmount(String(payableAmount));
                        }
                      }}
                      className="h-4 w-4 accent-[#9D46FF] cursor-pointer"
                    />
                  </label>

                  {recordInitialPayment && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Payment Amount (₹) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={payableAmount}
                          value={amount}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setAmount(e.target.value)}
                          required={recordInitialPayment}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 tabular-nums focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Payment Date *
                        </label>
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          required={recordInitialPayment}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Payment Mode *
                        </label>
                        <select
                          value={paymentMode}
                          onChange={(e) => setPaymentMode(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#9D46FF]"
                        >
                          {PAYMENT_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Transaction ID / UTR Number
                          {["NEFT", "RTGS", "IMPS", "UPI", "Bank Transfer"].includes(paymentMode)
                            ? " *"
                            : ""}
                        </label>
                        <input
                          type="text"
                          value={transactionId}
                          onChange={(e) => setTransactionId(e.target.value)}
                          placeholder="e.g. UTR00123456"
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Payout Reference # (Optional)
                        </label>
                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder="Auto-generated if blank"
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Bank Name (Optional)
                        </label>
                        <input
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          placeholder="Partner / Remitting Bank"
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Payment Proof Attachment (JPG / PNG / PDF)
                        </label>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                          className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#F3E8FF] file:text-[#7C3AED] file:font-semibold hover:file:bg-[#E9D5FF]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedSettlement}
                  className="px-5 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 disabled:opacity-50 transition-all cursor-pointer shadow-sm"
                >
                  {submitting
                    ? "Creating..."
                    : `Create ${payoutType === "SUB_DSA" ? "Sub-DSA" : "DSA"} Voucher`}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
