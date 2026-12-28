"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { formatINR, formatDisplayDate } from "@/services/payoutApiService";
import {
  downloadVoucherPdf,
  downloadIndividualReceiptPdf,
} from "./payoutPdfGenerator";

/**
 * Formal Proforma Invoice / Payment Voucher Preview & A4 Print Modal.
 * Strictly separates DSA Payout Vouchers, Sub-DSA Payout Vouchers,
 * Individual Payment Receipts, and Complete Payment History views.
 */
export default function PayoutVoucherPrintModal({
  isOpen,
  mode = "VOUCHER", // "VOUCHER" | "HISTORY" | "INDIVIDUAL"
  voucherData,
  individualReceiptData,
  onClose,
}) {
  if (!isOpen) return null;

  const isIndividual = mode === "INDIVIDUAL" && Boolean(individualReceiptData);
  const payout = isIndividual ? individualReceiptData.payout : voucherData;
  if (!payout) return null;

  const isSubDsa = payout.payout_type === "SUB_DSA" || payout.payoutType === "SUB_DSA";
  const header = payout.companyHeader || {};
  const entriesRaw = payout.paymentEntries || [];
  const entries = isIndividual
    ? [individualReceiptData.entry]
    : mode === "HISTORY"
    ? entriesRaw
    : entriesRaw.filter((e) => e.entry_status === "COMPLETED");

  const docTitle = isIndividual
    ? isSubDsa
      ? "SUB-DSA INDIVIDUAL PAYMENT RECEIPT"
      : "DSA INDIVIDUAL PAYMENT RECEIPT"
    : mode === "HISTORY"
    ? isSubDsa
      ? "SUB-DSA COMPLETE PAYMENT HISTORY"
      : "DSA COMPLETE PAYMENT HISTORY"
    : isSubDsa
    ? "SUB-DSA PAYOUT VOUCHER"
    : "DSA PAYOUT VOUCHER";

  const financial = isIndividual
    ? individualReceiptData.financialSummary
    : {
        totalApprovedPayout: payout.total_payout_amount,
        commissionPercentage: payout.commission_percentage,
        previousPayments: null,
        currentPayment: null,
        totalPaidToDate: payout.total_paid_amount,
        remainingAmount: payout.remaining_amount,
      };

  function handleBrowserPrint() {
    window.print();
  }

  function handleDownloadPdf() {
    if (isIndividual) {
      downloadIndividualReceiptPdf(individualReceiptData);
    } else {
      downloadVoucherPdf(payout, mode === "HISTORY" ? "HISTORY" : "VOUCHER");
    }
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs print-modal-backdrop">
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 12 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden print-modal-shell"
        >
          {/* Screen-only Action Bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b border-slate-200 bg-slate-50">
            <div>
              <span className="text-sm font-bold text-slate-900">{docTitle}</span>
              <span className="ml-2 text-xs font-semibold text-[#7C3AED] bg-[#F3E8FF] px-2 py-0.5 rounded-md">
                {isIndividual ? individualReceiptData.receiptNumber : payout.voucher_number}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3.5 py-1.5 text-xs font-semibold text-[#7C3AED] bg-[#F3E8FF] hover:bg-[#E9D5FF] rounded-lg cursor-pointer transition-colors"
              >
                Download PDF
              </button>
              <button
                type="button"
                onClick={handleBrowserPrint}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#9D46FF] to-[#7C3AED] hover:opacity-95 rounded-lg cursor-pointer shadow-xs"
              >
                Print Voucher (A4)
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Printable Proforma Voucher Document */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 bg-slate-100/70 print:p-0 print:bg-white print:overflow-visible">
            <div className="print-voucher-root mx-auto max-w-[210mm] bg-white border border-slate-300 shadow-sm p-8 text-slate-900 print:border-0 print:shadow-none print:p-0">
              {/* Company Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b-2 border-[#6D28D9]">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/lentfinLogo.png"
                    alt="LentFin Logo"
                    className="h-10 w-auto object-contain"
                  />
                  <div>
                    <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                      {header.companyName || "LENTFIN FINANCIAL SERVICES"}
                    </h1>
                    <p className="text-xs text-slate-600">
                      {header.companyAddress || "Corporate Finance Division"}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {[header.companyPhone, header.companyEmail]
                        .filter(Boolean)
                        .join(" • ")}
                      {header.companyGstin ? ` • GSTIN: ${header.companyGstin}` : ""}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-block px-3 py-1 rounded-md bg-[#F5F3FF] border border-[#DDD6FE] text-[#5B21B6] text-xs font-extrabold tracking-wide uppercase">
                    {docTitle}
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Voucher No:{" "}
                    <span className="font-bold text-slate-900">
                      {payout.voucher_number}
                    </span>
                  </p>
                  {isIndividual && (
                    <p className="text-xs text-slate-500">
                      Receipt No:{" "}
                      <span className="font-bold text-slate-900">
                        {individualReceiptData.receiptNumber}
                      </span>
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Date:{" "}
                    <span className="font-semibold text-slate-800">
                      {formatDisplayDate(
                        isIndividual
                          ? individualReceiptData.entry?.payment_date
                          : payout.created_at
                      )}
                    </span>
                  </p>
                </div>
              </div>

              {/* Partner & Customer / Case Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-5 avoid-page-break">
                <div className="rounded-lg border border-slate-200 p-4 bg-slate-50/50">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9] mb-2">
                    {isSubDsa ? "Sub-DSA Partner Information" : "DSA Partner Information"}
                  </h3>
                  {isSubDsa ? (
                    <dl className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Sub-DSA Partner:</dt>
                        <dd className="font-bold text-slate-900">{payout.sub_dsa_name}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Sub-DSA Code:</dt>
                        <dd className="font-semibold">{payout.sub_dsa_code || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Main DSA Partner:</dt>
                        <dd className="font-medium">
                          {payout.main_dsa_name} ({payout.main_dsa_code})
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Contact:</dt>
                        <dd>{payout.sub_dsa_mobile || payout.sub_dsa_email || "—"}</dd>
                      </div>
                    </dl>
                  ) : (
                    <dl className="space-y-1 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">DSA Partner Name:</dt>
                        <dd className="font-bold text-slate-900">{payout.main_dsa_name}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">DSA Code:</dt>
                        <dd className="font-semibold">{payout.main_dsa_code || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Contact:</dt>
                        <dd>{payout.main_dsa_mobile || payout.main_dsa_email || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Bank / Account:</dt>
                        <dd className="font-medium">
                          {payout.partner_bank_name || "—"}{" "}
                          {payout.partner_account_number
                            ? `(${payout.partner_account_number})`
                            : ""}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 p-4 bg-slate-50/50">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9] mb-2">
                    Customer & Case Information
                  </h3>
                  <dl className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Case Number:</dt>
                      <dd className="font-bold text-slate-900">{payout.case_number}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Customer Name:</dt>
                      <dd className="font-semibold">{payout.customer_name}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Corporate:</dt>
                      <dd className="font-medium">{payout.company_name || "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Product / Loan Type:</dt>
                      <dd>
                        {payout.loan_type_label} ({payout.bank_name || "—"})
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Disbursed Amount:</dt>
                      <dd className="font-bold tabular-nums">
                        {formatINR(payout.disbursed_amount)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Financial Summary */}
              <div className="rounded-lg border border-[#DDD6FE] bg-[#FAF5FF]/60 p-4 mb-5 avoid-page-break">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#6D28D9] mb-2.5">
                  Financial Summary
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Total Approved Payout</span>
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {formatINR(financial.totalApprovedPayout)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Commission %</span>
                    <span className="text-sm font-bold text-[#6D28D9] tabular-nums">
                      {Number(financial.commissionPercentage || 0).toFixed(2)}%
                    </span>
                  </div>
                  {isIndividual ? (
                    <>
                      <div>
                        <span className="text-slate-500 block">Previous Payments</span>
                        <span className="text-sm font-bold text-slate-800 tabular-nums">
                          {formatINR(financial.previousPayments)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Current Payment</span>
                        <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          {formatINR(financial.currentPayment)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div>
                      <span className="text-slate-500 block">Total Amount Paid</span>
                      <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                        {formatINR(financial.totalPaidToDate)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 block">Remaining Amount</span>
                    <span className="text-sm font-extrabold text-amber-700 tabular-nums">
                      {formatINR(financial.remainingAmount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Details Table */}
              <div className="mb-6">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Payment Tranche Details
                </h3>
                <table className="w-full text-left border-collapse text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-[#6D28D9] text-white">
                      <th className="py-2 px-3 border border-[#5B21B6]">Sr. No.</th>
                      <th className="py-2 px-3 border border-[#5B21B6]">Receipt #</th>
                      <th className="py-2 px-3 border border-[#5B21B6]">Payment Date</th>
                      <th className="py-2 px-3 border border-[#5B21B6]">Payment Mode</th>
                      <th className="py-2 px-3 border border-[#5B21B6]">Transaction ID / UTR</th>
                      <th className="py-2 px-3 border border-[#5B21B6]">Status</th>
                      <th className="py-2 px-3 border border-[#5B21B6] text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-4 text-center text-slate-500 border border-slate-200"
                        >
                          No completed payment entries recorded yet.
                        </td>
                      </tr>
                    ) : (
                      entries.map((e, idx) => (
                        <tr
                          key={e.id}
                          className={
                            e.entry_status === "REVERSED"
                              ? "bg-rose-50/60 text-slate-500 line-through"
                              : idx % 2 === 1
                              ? "bg-slate-50"
                              : "bg-white"
                          }
                        >
                          <td className="py-2 px-3 border border-slate-200">{idx + 1}</td>
                          <td className="py-2 px-3 border border-slate-200 font-semibold">
                            {e.receipt_number}
                          </td>
                          <td className="py-2 px-3 border border-slate-200">
                            {formatDisplayDate(e.payment_date)}
                          </td>
                          <td className="py-2 px-3 border border-slate-200">
                            {e.payment_mode}
                          </td>
                          <td className="py-2 px-3 border border-slate-200 font-mono text-[11px]">
                            {e.transaction_id || e.payment_reference || "—"}
                          </td>
                          <td className="py-2 px-3 border border-slate-200">
                            {e.entry_status}
                          </td>
                          <td className="py-2 px-3 border border-slate-200 text-right font-bold tabular-nums">
                            {formatINR(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Remarks */}
              {(payout.remarks || (isIndividual && individualReceiptData.entry?.remarks)) && (
                <div className="mb-8 text-xs text-slate-600 border-l-2 border-[#9D46FF] pl-3">
                  <span className="font-semibold text-slate-800">Payment Remarks: </span>
                  {isIndividual
                    ? individualReceiptData.entry?.remarks || payout.remarks
                    : payout.remarks}
                </div>
              )}

              {/* Footer Signatures */}
              <div className="grid grid-cols-3 gap-6 pt-10 mt-6 border-t border-slate-200 text-xs avoid-page-break">
                <div>
                  <div className="h-8 border-b border-slate-300 mb-1.5" />
                  <p className="font-semibold text-slate-800">Prepared By</p>
                  <p className="text-[11px] text-slate-500">
                    {payout.created_by_name || "Admin Finance Desk"}
                  </p>
                </div>
                <div>
                  <div className="h-8 border-b border-slate-300 mb-1.5" />
                  <p className="font-semibold text-slate-800">Approved By</p>
                  <p className="text-[11px] text-slate-500">
                    {payout.approved_by_name || "Accounts Approver"}
                  </p>
                </div>
                <div>
                  <div className="h-8 border-b border-slate-300 mb-1.5" />
                  <p className="font-semibold text-slate-800">Authorized Signature</p>
                  <p className="text-[11px] text-slate-500">
                    {header.companyName || "LentFin Financial Services"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
