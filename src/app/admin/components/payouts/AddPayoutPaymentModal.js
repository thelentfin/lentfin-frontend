"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import {
  payoutApiService,
  PAYMENT_MODES,
  formatINR,
} from "@/services/payoutApiService";

export default function AddPayoutPaymentModal({
  isOpen,
  payout,
  onClose,
  onSuccess,
  permissions = new Set(),
}) {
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
  const [allowOverpaymentAdjustment, setAllowOverpaymentAdjustment] = useState(false);
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canApproveOverpayment = permissions.has("APPROVE_OVERPAYMENT_ADJUSTMENT");

  useEffect(() => {
    if (!isOpen || !payout) return;
    setAmount(payout.remaining_amount > 0 ? String(payout.remaining_amount) : "");
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMode("NEFT");
    setTransactionId("");
    setPaymentReference("");
    setBankName("");
    setRemarks("");
    setProofFile(null);
    setAllowOverpaymentAdjustment(false);
    setAdjustmentNote("");
    setConfirmOpen(false);
  }, [isOpen, payout]);

  if (!payout) return null;

  const totalApproved = Number(payout.total_payout_amount || 0);
  const totalPaid = Number(payout.total_paid_amount || 0);
  const remaining = Number(payout.remaining_amount || 0);
  const enteredNum = Number(amount || 0);
  const exceedsRemaining = enteredNum > remaining + 0.001;
  const progressPct =
    totalApproved > 0 ? Math.min(100, Math.round((totalPaid / totalApproved) * 100)) : 0;

  function validateBeforeConfirm(e) {
    e.preventDefault();
    if (!Number.isFinite(enteredNum) || enteredNum <= 0) {
      toast.error("Payment amount must be greater than zero.");
      return;
    }
    if (exceedsRemaining && !allowOverpaymentAdjustment) {
      toast.error(
        `Amount exceeds remaining balance (${formatINR(remaining)}). Check authorized adjustment if intentional.`
      );
      return;
    }
    if (exceedsRemaining && allowOverpaymentAdjustment && !adjustmentNote.trim()) {
      toast.error("Adjustment reason is mandatory for overpayment approval.");
      return;
    }
    if (
      ["NEFT", "RTGS", "IMPS", "UPI", "Bank Transfer"].includes(paymentMode) &&
      !transactionId.trim()
    ) {
      toast.error(`Transaction ID / UTR number is required for ${paymentMode}.`);
      return;
    }
    setConfirmOpen(true);
  }

  async function submitConfirmedPayment() {
    setSubmitting(true);
    try {
      const payload = {
        amount: enteredNum,
        paymentDate,
        paymentMode,
        transactionId: transactionId.trim() || undefined,
        paymentReference: paymentReference.trim() || undefined,
        bankName: bankName.trim() || undefined,
        remarks: remarks.trim() || undefined,
        allowOverpaymentAdjustment: exceedsRemaining ? allowOverpaymentAdjustment : false,
        adjustmentNote: exceedsRemaining ? adjustmentNote.trim() : undefined,
      };

      const res = await payoutApiService.addPaymentEntry(
        payout.payout_type,
        payout.id,
        payload,
        proofFile
      );
      toast.success(res.message || "Payment entry recorded successfully.");
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err.message || "Failed to record payment entry.");
      setConfirmOpen(false);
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
            className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Add Payment Tranche
                  </h2>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#F3E8FF] text-[#7C3AED]">
                    {payout.voucher_number}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {payout.payout_type === "SUB_DSA"
                    ? `Sub-DSA: ${payout.sub_dsa_name}`
                    : `Main DSA: ${payout.dsa_name}`}{" "}
                  • {payout.case_number} ({payout.customer_name})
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

            <form
              onSubmit={validateBeforeConfirm}
              className="overflow-y-auto custom-scrollbar p-6 space-y-4"
            >
              {/* Balance Progress Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Total Payout</span>
                    <span className="font-bold text-slate-900 text-sm tabular-nums">
                      {formatINR(totalApproved)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Total Paid</span>
                    <span className="font-bold text-emerald-700 text-sm tabular-nums">
                      {formatINR(totalPaid)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block">Remaining</span>
                    <span className="font-bold text-[#7C3AED] text-sm tabular-nums">
                      {formatINR(remaining)}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#9D46FF] to-emerald-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Payment Progress: {progressPct}%</span>
                  <span>Status: {payout.payment_status}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onWheel={(e) => e.currentTarget.blur()}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm font-semibold rounded-xl border border-slate-200 tabular-nums focus:outline-none focus:border-[#9D46FF]"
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
                    required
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
                    Transaction ID / UTR #
                    {["NEFT", "RTGS", "IMPS", "UPI", "Bank Transfer"].includes(paymentMode)
                      ? " *"
                      : ""}
                  </label>
                  <input
                    type="text"
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g. UTR001234"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payout Reference #
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                  />
                </div>
              </div>

              {/* Overpayment Guard */}
              {exceedsRemaining && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-amber-800">
                    Entered amount exceeds remaining payout ({formatINR(remaining)}).
                  </div>
                  {canApproveOverpayment ? (
                    <>
                      <label className="flex items-center gap-2 text-xs text-amber-900 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowOverpaymentAdjustment}
                          onChange={(e) =>
                            setAllowOverpaymentAdjustment(e.target.checked)
                          }
                          className="accent-amber-600"
                        />
                        Approve authorized overpayment adjustment
                      </label>
                      {allowOverpaymentAdjustment && (
                        <input
                          type="text"
                          value={adjustmentNote}
                          onChange={(e) => setAdjustmentNote(e.target.value)}
                          placeholder="Mandatory adjustment approval reason *"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-amber-300 bg-white"
                        />
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-amber-700">
                      Your account does not hold APPROVE_OVERPAYMENT_ADJUSTMENT permission.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Tranche payment note..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#9D46FF]"
                />
              </div>

              <div>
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

              {/* Confirmation Banner */}
              {confirmOpen ? (
                <div className="rounded-xl border border-[#C084FC] bg-[#FAF5FF] p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Confirm recording {formatINR(enteredNum)} via {paymentMode} on{" "}
                    {paymentDate}?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={submitConfirmedPayment}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? "Recording..." : "Confirm & Save Payment"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 cursor-pointer shadow-sm"
                  >
                    Review & Record Payment
                  </button>
                </div>
              )}
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
