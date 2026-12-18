import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

function fmtPdfINR(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "Rs. 0.00";
  return `Rs. ${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPdfDate(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function drawVoucherPage(doc, voucher, options = {}) {
  const { mode = "VOUCHER", singleEntry = null, financialSummary = null } = options;
  const pageWidth = doc.internal.pageSize.getWidth();
  const isSubDsa = voucher.payout_type === "SUB_DSA" || voucher.payoutType === "SUB_DSA";
  const header = voucher.companyHeader || {};

  let docTitle = isSubDsa ? "SUB-DSA PAYOUT VOUCHER" : "DSA PAYOUT VOUCHER";
  if (mode === "INDIVIDUAL") {
    docTitle = isSubDsa
      ? "SUB-DSA INDIVIDUAL PAYMENT RECEIPT"
      : "DSA INDIVIDUAL PAYMENT RECEIPT";
  } else if (mode === "HISTORY") {
    docTitle = isSubDsa
      ? "SUB-DSA COMPLETE PAYMENT HISTORY"
      : "DSA COMPLETE PAYMENT HISTORY";
  }

  // Company Header Banner
  doc.setFillColor(109, 40, 217);
  doc.rect(14, 12, pageWidth - 28, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(String(header.companyName || "LENTFIN FINANCIAL SERVICES"), 18, 20);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const subHeaderParts = [
    header.companyAddress || "Corporate Finance Division",
    header.companyEmail || "finance@lentfin.com",
    header.companyPhone || "",
    header.companyGstin ? `GSTIN: ${header.companyGstin}` : "",
  ].filter(Boolean);
  doc.text(subHeaderParts.join("  |  "), 18, 26.5);

  // Document Title Strip
  doc.setFillColor(245, 243, 255);
  doc.rect(14, 36, pageWidth - 28, 10, "F");
  doc.setDrawColor(216, 180, 254);
  doc.rect(14, 36, pageWidth - 28, 10, "S");
  doc.setTextColor(91, 33, 182);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(docTitle, pageWidth / 2, 42.5, { align: "center" });

  // Document & Case Metadata Grid
  const metaRows = [
    [
      "Voucher Number",
      voucher.voucher_number || "-",
      "Voucher Date",
      fmtPdfDate(voucher.created_at),
    ],
    [
      "Payout Type",
      isSubDsa ? "Sub-DSA Payout" : "Main DSA Payout",
      "Case Number",
      voucher.case_number || "-",
    ],
    [
      "Corporate Name",
      voucher.company_name || "-",
      "Payment Status",
      voucher.payment_status || "Pending",
    ],
    [
      "Customer Name",
      voucher.customer_name || "-",
      "Product / Loan Type",
      `${voucher.loan_type_label || voucher.product_name || "Loan"} (${voucher.bank_name || "-"})`,
    ],
    [
      "Disbursed Amount",
      fmtPdfINR(voucher.disbursed_amount),
      mode === "INDIVIDUAL" ? "Receipt Number" : "Approved Commission %",
      mode === "INDIVIDUAL"
        ? singleEntry?.receipt_number || "-"
        : `${Number(voucher.commission_percentage || 0).toFixed(2)}%`,
    ],
  ];

  autoTable(doc, {
    startY: 49,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      1: { cellWidth: 57 },
      2: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 36 },
      3: { cellWidth: 55 },
    },
    body: metaRows,
  });

  let nextY = doc.lastAutoTable.finalY + 5;

  // Partner Information Table (Strictly separated DSA vs Sub-DSA)
  const partnerRows = isSubDsa
    ? [
        [
          "Sub-DSA Partner",
          `${voucher.sub_dsa_name || "-"} (${voucher.sub_dsa_code || "-"})`,
          "Main DSA Partner",
          `${voucher.main_dsa_name || "-"} (${voucher.main_dsa_code || "-"})`,
        ],
        [
          "Sub-DSA Contact",
          `${voucher.sub_dsa_mobile || "-"} | ${voucher.sub_dsa_email || "-"}`,
          "Bank Account",
          `${voucher.partner_bank_name || "-"} | A/C: ${voucher.partner_account_number || "-"}`,
        ],
      ]
    : [
        [
          "DSA Partner Name",
          `${voucher.main_dsa_name || "-"} (${voucher.main_dsa_code || "-"})`,
          "Firm / Entity",
          voucher.main_dsa_firm_name || "-",
        ],
        [
          "Contact Details",
          `${voucher.main_dsa_mobile || "-"} | ${voucher.main_dsa_email || "-"}`,
          "Bank Account",
          `${voucher.partner_bank_name || "-"} | A/C: ${voucher.partner_account_number || "-"}`,
        ],
      ];

  autoTable(doc, {
    startY: nextY,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    head: [[{ content: isSubDsa ? "SUB-DSA BENEFICIARY DETAILS" : "DSA BENEFICIARY DETAILS", colSpan: 4 }]],
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      1: { cellWidth: 57 },
      2: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      3: { cellWidth: 57 },
    },
    body: partnerRows,
  });

  nextY = doc.lastAutoTable.finalY + 5;

  // Financial Summary Table
  const summaryRows =
    mode === "INDIVIDUAL" && financialSummary
      ? [
          ["Total Approved Payout", fmtPdfINR(financialSummary.totalApprovedPayout), "Commission Percentage", `${Number(financialSummary.commissionPercentage || 0).toFixed(2)}%`],
          ["Previous Payments", fmtPdfINR(financialSummary.previousPayments), "Current Payment", fmtPdfINR(financialSummary.currentPayment)],
          ["Total Paid to Date", fmtPdfINR(financialSummary.totalPaidToDate), "Remaining Balance", fmtPdfINR(financialSummary.remainingAmount)],
        ]
      : [
          ["Total Approved Payout", fmtPdfINR(voucher.total_payout_amount), "Commission Percentage", `${Number(voucher.commission_percentage || 0).toFixed(2)}%`],
          ["Total Amount Paid", fmtPdfINR(voucher.total_paid_amount), "Remaining Balance", fmtPdfINR(voucher.remaining_amount)],
        ];

  autoTable(doc, {
    startY: nextY,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [237, 233, 254], textColor: [91, 33, 182], fontStyle: "bold" },
    head: [[{ content: "FINANCIAL SUMMARY", colSpan: 4 }]],
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 42 },
      1: { fontStyle: "bold", cellWidth: 49 },
      2: { fontStyle: "bold", cellWidth: 42 },
      3: { fontStyle: "bold", cellWidth: 49 },
    },
    body: summaryRows,
  });

  nextY = doc.lastAutoTable.finalY + 6;

  // Payment Details Table
  const rawEntries = voucher.paymentEntries || [];
  const entriesToPrint =
    mode === "INDIVIDUAL" && singleEntry
      ? [singleEntry]
      : mode === "HISTORY"
      ? rawEntries
      : rawEntries.filter((e) => e.entry_status === "COMPLETED");

  const entryRows =
    entriesToPrint.length > 0
      ? entriesToPrint.map((e, idx) => [
          idx + 1,
          e.receipt_number || "-",
          fmtPdfDate(e.payment_date),
          e.payment_mode || "-",
          e.transaction_id || e.payment_reference || "-",
          e.entry_status === "REVERSED" ? "REVERSED" : "COMPLETED",
          fmtPdfINR(e.amount),
        ])
      : [["-", "No payment tranches recorded yet", "-", "-", "-", "-", "Rs. 0.00"]];

  autoTable(doc, {
    startY: nextY,
    margin: { left: 14, right: 14 },
    theme: "striped",
    styles: { fontSize: 8, cellPadding: 2.4, textColor: [30, 41, 59] },
    headStyles: { fillColor: [109, 40, 217], textColor: [255, 255, 255], fontStyle: "bold" },
    head: [["Sr.", "Receipt #", "Date", "Mode", "UTR / Ref #", "Status", "Amount"]],
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      6: { halign: "right", fontStyle: "bold" },
    },
    body: entryRows,
  });

  nextY = Math.min(doc.lastAutoTable.finalY + 10, 252);

  // Remarks & Footer Signatures
  if (voucher.remarks || singleEntry?.remarks) {
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Remarks: ${singleEntry?.remarks || voucher.remarks}`,
      14,
      nextY
    );
    nextY += 8;
  }

  const sigY = Math.max(nextY + 12, 260);
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 64, sigY);
  doc.line(82, sigY, 132, sigY);
  doc.line(148, sigY, 196, sigY);

  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Prepared By: ${voucher.created_by_name || "Admin"}`, 14, sigY + 5);
  doc.text(`Approved By: ${voucher.approved_by_name || "Authorized Signatory"}`, 82, sigY + 5);
  doc.text("Authorized Signature", 154, sigY + 5);

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated on ${new Date().toLocaleString("en-IN")} | System-generated Proforma Payout Voucher`,
    pageWidth / 2,
    287,
    { align: "center" }
  );
}

export function downloadVoucherPdf(voucher, mode = "VOUCHER") {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  drawVoucherPage(doc, voucher, { mode });
  const prefix = mode === "HISTORY" ? "PaymentHistory" : "PayoutVoucher";
  doc.save(`${prefix}-${voucher.voucher_number || "Document"}.pdf`);
}

export function downloadIndividualReceiptPdf(receiptPayload) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  drawVoucherPage(doc, receiptPayload.payout, {
    mode: "INDIVIDUAL",
    singleEntry: receiptPayload.entry,
    financialSummary: receiptPayload.financialSummary,
  });
  doc.save(`Receipt-${receiptPayload.receiptNumber || "Payment"}.pdf`);
}

export function downloadBulkVouchersPdf(vouchers = []) {
  if (!Array.isArray(vouchers) || vouchers.length === 0) return;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  vouchers.forEach((voucher, index) => {
    if (index > 0) doc.addPage();
    drawVoucherPage(doc, voucher, { mode: "VOUCHER" });
  });
  const dateTag = new Date().toISOString().slice(0, 10);
  doc.save(`Bulk-Payout-Vouchers-${dateTag}.pdf`);
}
