"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  payoutApiService,
  PAYMENT_MODES,
  formatINR,
  formatDisplayDate,
} from "@/services/payoutApiService";
import PayoutVoucherPrintModal from "./PayoutVoucherPrintModal";
import { downloadVoucherPdf } from "./payoutPdfGenerator";

function PayoutPartyCard({
  partyType, // "DSA" | "SUB_DSA"
  settlement,
  payout,
  permissions,
  onMutated,
  onOpenVoucherPrint,
  onOpenIndividualReceipt,
}) {
  const isSub = partyType === "SUB_DSA";
  const partner = isSub ? settlement.subDsaPartner : settlement.dsaPartner;
  const approvedAmount = isSub
    ? Number(settlement.subDsaPayableAmount || 0)
    : Number(settlement.dsaPayableAmount || 0);
  const commissionPct = isSub
    ? Number(settlement.subDsaApplicablePct || 0)
    : Number(settlement.dsaApplicablePct || 0);

  const canCreate = permissions.has("CREATE_PAYOUT");
  const canAddPayment = permissions.has("ADD_PAYMENT_ENTRY");
  const canPrint = permissions.has("PRINT_RECEIPT");
  const canDownloadPdf = permissions.has("DOWNLOAD_PDF");
  const canReverse = permissions.has("REVERSE_PAYMENT");
  const canApproveOverpay = permissions.has("APPROVE_OVERPAYMENT_ADJUSTMENT");

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [paymentMode, setPaymentMode] = useState("NEFT");
  const [transactionId, setTransactionId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [allowOverpayment, setAllowOverpayment] = useState(false);
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [reverseTarget, setReverseTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reversing, setReversing] = useState(false);

  const remaining = payout ? Number(payout.remaining_amount || 0) : approvedAmount;
  const totalPaid = payout ? Number(payout.total_paid_amount || 0) : 0;
  const progressPct =
    approvedAmount > 0 ? Math.min(100, Math.round((totalPaid / approvedAmount) * 100)) : 0;

  useEffect(() => {
    setShowPaymentForm(false);
    setTransactionId("");
    setRemarks("");
    setAllowOverpayment(false);
    setAdjustmentNote("");
    setReverseTarget(null);
    setReverseReason("");
  }, [settlement?.caseId, payout?.id, payout?.total_paid_amount]);

  async function handleCreateEmptyVoucher() {
    setSubmitting(true);
    try {
      const res = await payoutApiService.createPayout(partyType, {
        settlementId: settlement.settlementId,
        remarks: remarks.trim() || undefined,
      });
      toast.success(res.message || `${isSub ? "Sub-DSA" : "DSA"} voucher created.`);
      await onMutated?.();
    } catch (err) {
      toast.error(err.message || "Failed to initialize payout voucher.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSavePayment(e) {
    e.preventDefault();
    const amtNum = Number(amount || 0);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      toast.error("Enter a valid payment amount greater than zero.");
      return;
    }
    if (amtNum > remaining + 0.001 && !allowOverpayment) {
      toast.error(`Amount exceeds remaining payout (${formatINR(remaining)}).`);
      return;
    }
    if (amtNum > remaining + 0.001 && allowOverpayment && !adjustmentNote.trim()) {
      toast.error("Adjustment reason is required to approve overpayment.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        amount: amtNum,
        paymentDate,
        paymentMode,
        transactionId: transactionId.trim() || undefined,
        remarks: remarks.trim() || undefined,
        allowOverpaymentAdjustment: amtNum > remaining + 0.001 ? allowOverpayment : false,
        adjustmentNote: amtNum > remaining + 0.001 ? adjustmentNote.trim() : undefined,
      };

      if (!payout) {
        // Initialize voucher + record initial tranche in one atomic transaction
        const res = await payoutApiService.createPayout(partyType, {
          settlementId: settlement.settlementId,
          ...payload,
        });
        toast.success(res.message || "Payout voucher created & payment recorded.");
      } else {
        const res = await payoutApiService.addPaymentEntry(
          partyType,
          payout.id,
          payload
        );
        toast.success(res.message || "Payment entry recorded.");
      }
      setShowPaymentForm(false);
      await onMutated?.();
    } catch (err) {
      toast.error(err.message || "Failed to record payment.");
    } finally {
      setSubmitting(false);
    }
  }

  async function executeReverse() {
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 5) {
      toast.error("Enter a detailed reversal reason (minimum 5 characters).");
      return;
    }
    setReversing(true);
    try {
      const res = await payoutApiService.reversePaymentEntry(
        reverseTarget.id,
        reverseReason.trim()
      );
      toast.success(res.message || "Payment entry reversed.");
      setReverseTarget(null);
      setReverseReason("");
      await onMutated?.();
    } catch (err) {
      toast.error(err.message || "Failed to reverse payment.");
    } finally {
      setReversing(false);
    }
  }

  const statusBadge = !payout
    ? "bg-slate-100 text-slate-600 border-slate-200"
    : payout.payment_status === "Fully Paid"
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : payout.payment_status === "Partially Paid"
    ? "bg-amber-50 text-amber-700 border-amber-200"
    : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
      {/* Section Header */}
      <div
        className={`px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 ${
          isSub ? "bg-indigo-50/60" : "bg-[#FAF5FF]"
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${
                isSub
                  ? "bg-indigo-100 text-indigo-700"
                  : "bg-[#EDE9FE] text-[#6D28D9]"
              }`}
            >
              {isSub ? "Sub-DSA Payout" : "Main DSA Payout"}
            </span>
            {payout && (
              <span className="text-xs font-bold text-slate-700">
                {payout.voucher_number}
              </span>
            )}
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${statusBadge}`}
            >
              {payout ? payout.payment_status : "Not Created"}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            <span className="font-bold text-slate-900">{partner?.name}</span>{" "}
            <span className="text-slate-500">({partner?.dsaCode})</span>
            {isSub && settlement.dsaPartner && (
              <span className="text-slate-400">
                {" "}
                • Under Main DSA: {settlement.dsaPartner.name}
              </span>
            )}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {payout && canPrint && (
            <>
              <button
                type="button"
                onClick={() => onOpenVoucherPrint(payout, "VOUCHER")}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Print {isSub ? "Sub-DSA" : "DSA"} Voucher
              </button>
              <button
                type="button"
                onClick={() => onOpenVoucherPrint(payout, "HISTORY")}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Print History
              </button>
            </>
          )}
          {payout && canDownloadPdf && (
            <button
              type="button"
              onClick={() => downloadVoucherPdf(payout, "VOUCHER")}
              className="px-2.5 py-1.5 text-[11px] font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-lg cursor-pointer"
            >
              Download PDF
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {approvedAmount <= 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            Approved {isSub ? "Sub-DSA" : "DSA Override"} commission on this settlement is{" "}
            <strong className="text-slate-900">₹0.00</strong>
            {!isSub && settlement.hasSubDsa
              ? " (full commission slab has been allocated to the Sub-DSA partner)."
              : "."}
          </div>
        ) : (
          <>
            {/* Financial Summary Bar */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="grid grid-cols-3 gap-4 flex-1 text-xs">
                  <div>
                    <span className="text-slate-500 block">Approved ({commissionPct}%)</span>
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatINR(approvedAmount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Total Paid</span>
                    <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                      {formatINR(totalPaid)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Remaining</span>
                    <span className="text-sm font-extrabold text-amber-700 tabular-nums">
                      {formatINR(remaining)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center sm:justify-end gap-2 shrink-0">
                  {!payout && canCreate && !showPaymentForm && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCreateEmptyVoucher}
                      className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      Create Voucher
                    </button>
                  )}
                  {((!payout && canCreate && canAddPayment) ||
                    (payout && canAddPayment && payout.payment_status !== "Fully Paid")) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmount(remaining > 0 ? String(remaining) : "");
                        setShowPaymentForm((v) => !v);
                      }}
                      className="h-9 px-4 text-xs font-semibold text-white bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 rounded-xl whitespace-nowrap shrink-0 cursor-pointer shadow-2xs transition-all"
                    >
                      {showPaymentForm ? "Close Form" : "+ Add Payment"}
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#9D46FF] to-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Smooth Inline Multi-Entry Payment Form */}
            <AnimatePresence initial={false}>
              {showPaymentForm && (
                <motion.form
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: "auto", y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  onSubmit={handleSavePayment}
                  className="overflow-hidden rounded-xl border border-[#DDD6FE] bg-[#FAF5FF]/60"
                >
                  <div className="p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-[#5B21B6]">
                        {payout
                          ? `Record New Payment Entry (${payout.voucher_number})`
                          : `Create ${isSub ? "Sub-DSA" : "DSA"} Voucher & Record Payment`}
                      </h4>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        Remaining: <strong className="tabular-nums">{formatINR(remaining)}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Amount (₹) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={amount}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => setAmount(e.target.value)}
                          required
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white font-semibold tabular-nums focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Payment Date *
                        </label>
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          required
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Payment Mode *
                        </label>
                        <select
                          value={paymentMode}
                          onChange={(e) => setPaymentMode(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#9D46FF]"
                        >
                          {PAYMENT_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          UTR / Transaction ID <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          value={transactionId}
                          onChange={(e) => setTransactionId(e.target.value)}
                          placeholder="e.g. UTR001234 (optional)"
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">
                          Remarks
                        </label>
                        <input
                          type="text"
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          placeholder="Optional payment note..."
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#9D46FF]"
                        />
                      </div>
                    </div>

                    {Number(amount || 0) > remaining + 0.001 && canApproveOverpay && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-1.5">
                        <label className="flex items-center gap-2 font-semibold text-amber-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowOverpayment}
                            onChange={(e) => setAllowOverpayment(e.target.checked)}
                          />
                          Approve authorized overpayment adjustment
                        </label>
                        {allowOverpayment && (
                          <input
                            type="text"
                            value={adjustmentNote}
                            onChange={(e) => setAdjustmentNote(e.target.value)}
                            placeholder="Mandatory overpayment adjustment reason *"
                            className="w-full h-9 px-3 rounded-xl border border-amber-300 bg-white"
                          />
                        )}
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowPaymentForm(false)}
                        className="h-9 px-3.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 rounded-xl cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="h-9 px-4 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {submitting ? "Saving..." : "Save Payment Entry"}
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Existing Tranche Entries Table */}
            {payout && (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                    <tr>
                      <th className="py-2 px-3">Entry</th>
                      <th className="py-2 px-3">Receipt #</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Mode</th>
                      <th className="py-2 px-3">UTR / Ref</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(payout.paymentEntries || []).length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-4 text-center text-slate-400">
                          No payment tranches recorded yet. Click + Add Payment above.
                        </td>
                      </tr>
                    ) : (
                      payout.paymentEntries.map((entry, idx) => (
                        <tr
                          key={entry.id}
                          className={entry.entry_status === "REVERSED" ? "bg-rose-50/40 text-slate-400" : ""}
                        >
                          <td className="py-2 px-3 font-medium">#{idx + 1}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">
                            {entry.receipt_number}
                          </td>
                          <td className="py-2 px-3">{formatDisplayDate(entry.payment_date)}</td>
                          <td className="py-2 px-3">{entry.payment_mode}</td>
                          <td className="py-2 px-3 font-mono text-[11px]">
                            {entry.transaction_id || entry.payment_reference}
                            {entry.payment_proof_url && (
                              <a
                                href={entry.payment_proof_url}
                                target="_blank"
                                rel="noreferrer"
                                className="ml-2 text-[#7C3AED] underline font-sans font-semibold"
                              >
                                Proof
                              </a>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-bold tabular-nums">
                            {formatINR(entry.amount)}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                                entry.entry_status === "REVERSED"
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {entry.entry_status}
                            </span>
                            {entry.reversal_reason && (
                              <div className="text-[10px] text-rose-600">{entry.reversal_reason}</div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                            {canPrint && (
                              <button
                                type="button"
                                onClick={() => onOpenIndividualReceipt(entry.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded cursor-pointer"
                              >
                                Receipt
                              </button>
                            )}
                            {canReverse && entry.entry_status === "COMPLETED" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReverseTarget(entry);
                                  setReverseReason("");
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded cursor-pointer"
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
            )}

            {/* Inline Reversal Confirmation */}
            {reverseTarget && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-rose-800">
                  Reverse {reverseTarget.receipt_number} ({formatINR(reverseTarget.amount)})?
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Mandatory reversal reason (min 5 chars) *"
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-rose-200 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setReverseTarget(null)}
                    className="px-3 py-1.5 text-slate-600 hover:bg-white rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={executeReverse}
                    className="px-3 py-1.5 font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {reversing ? "Reversing..." : "Confirm Reversal"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Unified Popup Modal triggered directly from a row in Admin Settlements & Ledger.
 * Automatically displays Main DSA Payout and (when present on the case) Sub-DSA Payout
 * as completely independent vouchers, payment ledgers, and printable receipts.
 */
export default function SettlementPayoutModal({
  isOpen,
  caseItem,
  onClose,
  onPayoutUpdated,
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [printState, setPrintState] = useState({
    isOpen: false,
    mode: "VOUCHER",
    voucherData: null,
    individualReceiptData: null,
  });

  const caseId = caseItem?.id;

  const fetchCaseWorkspace = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await payoutApiService.getByCase(caseId);
      setData(res);
    } catch (err) {
      setErrorMsg(err.message || "Failed to load payout details for this case.");
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    if (isOpen && caseId) {
      fetchCaseWorkspace();
    } else if (!isOpen) {
      setData(null);
      setErrorMsg("");
    }
  }, [isOpen, caseId, fetchCaseWorkspace]);

  async function handleMutated() {
    await fetchCaseWorkspace();
    onPayoutUpdated?.();
  }

  async function openVoucherPrint(payout, mode) {
    try {
      const res = await payoutApiService.getPayoutVoucher(payout.payout_type, payout.id);
      setPrintState({
        isOpen: true,
        mode,
        voucherData: res.voucher,
        individualReceiptData: null,
      });
    } catch (err) {
      toast.error(err.message || "Failed to open voucher.");
    }
  }

  async function openIndividualReceipt(entryId) {
    try {
      const res = await payoutApiService.getIndividualPaymentReceipt(entryId);
      setPrintState({
        isOpen: true,
        mode: "INDIVIDUAL",
        voucherData: null,
        individualReceiptData: res.receipt,
      });
    } catch (err) {
      toast.error(err.message || "Failed to open payment receipt.");
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !printState.isOpen) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, printState.isOpen, onClose]);

  const permissions = new Set(data?.permissions || []);
  const settlement = data?.settlement;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-50 border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-slate-900">
                      DSA & Sub-DSA Payout Management
                    </h2>
                    <span className="px-2 py-0.5 rounded-md bg-[#F3E8FF] text-[#7C3AED] text-xs font-bold">
                      {caseItem?.case_number || settlement?.caseNumber}
                    </span>
                    {settlement && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          settlement.isInflowSettled
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {settlement.isInflowSettled
                          ? "Corporate Inflow 100% Received"
                          : `Corporate Inflow ${settlement.corporatePaymentStatus || "Pending"}`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {caseItem?.customer_name || settlement?.customerName} •{" "}
                    {caseItem?.corporateCompanyName || settlement?.companyName} • Disbursed{" "}
                    {formatINR(
                      settlement?.disbursedAmount ?? caseItem?.disbursedAmount ?? caseItem?.baseAmount
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
                {loading && !data ? (
                  <div className="space-y-4">
                    <div className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
                    <div className="h-36 rounded-2xl bg-white border border-slate-200 animate-pulse" />
                  </div>
                ) : errorMsg ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-center text-xs text-rose-700">
                    {errorMsg}
                  </div>
                ) : settlement ? (
                  <>
                    {!settlement.isCaseApproved && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                        This settlement is currently <strong>{settlement.caseStatus}</strong>. Voucher creation unlocks once case status is Accepted/Approved.
                      </div>
                    )}

                    {/* Independent Main DSA Payout Card */}
                    <PayoutPartyCard
                      partyType="DSA"
                      settlement={settlement}
                      payout={data?.dsaPayout}
                      permissions={permissions}
                      onMutated={handleMutated}
                      onOpenVoucherPrint={openVoucherPrint}
                      onOpenIndividualReceipt={openIndividualReceipt}
                    />

                    {/* Independent Sub-DSA Payout Card (Shown automatically if Sub-DSA exists) */}
                    {settlement.hasSubDsa && (
                      <PayoutPartyCard
                        partyType="SUB_DSA"
                        settlement={settlement}
                        payout={data?.subDsaPayout}
                        permissions={permissions}
                        onMutated={handleMutated}
                        onOpenVoucherPrint={openVoucherPrint}
                        onOpenIndividualReceipt={openIndividualReceipt}
                      />
                    )}
                  </>
                ) : null}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Proforma Voucher & Receipt Print Modal */}
      <PayoutVoucherPrintModal
        isOpen={printState.isOpen}
        mode={printState.mode}
        voucherData={printState.voucherData}
        individualReceiptData={printState.individualReceiptData}
        onClose={() =>
          setPrintState({
            isOpen: false,
            mode: "VOUCHER",
            voucherData: null,
            individualReceiptData: null,
          })
        }
      />
    </>
  );
}
