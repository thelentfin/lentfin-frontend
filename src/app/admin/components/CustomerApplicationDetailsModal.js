"use client";

import React, { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { exportCustomerApplicationToExcel } from "./customerApplicationExcelExport";
import { companyLocationService } from "@/services/companyLocationService";
import { customerApiService } from "@/services/customerApiService";

export default function CustomerApplicationDetailsModal({
  item,
  onClose = () => { },
  onActionSuccess = () => { },
}) {
  // Verification checkbox state (document review before Accept)
  const [checkedDocs, setCheckedDocs] = useState({});

  // Reject Modal State
  const [showRejectConfirm, setShowRejectConfirm] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectError, setRejectError] = useState("");

  // Accept Modal State
  const [showAcceptConfirm, setShowAcceptConfirm] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState("");
  const [smAsmData, setSmAsmData] = useState({
    sm: null,
    asm: null,
    isLoading: true,
    error: "",
  });

  const [paymentData, setPaymentData] = useState({
    payment: null,
    isLoading: true,
    error: "",
  });

  const [loanCaseDetailData, setLoanCaseDetailData] = useState({
    caseData: null,
    bankData: null,
    companyData: null,
    sanctionDoc: null,
    isLoading: true,
    error: "",
  });

  const [allCompanies, setAllCompanies] = useState([]);

  const [verificationDocData, setVerificationDocData] = useState({
    doc: null,
    isLoading: true,
    error: "",
  });

  // Corporate Rate & Settlement state (Admin manual entry)
  const [corporateRate, setCorporateRate] = useState("");
  const [corporateStatus, setCorporateStatus] = useState("PENDING");
  const [corporateReceivedAt, setCorporateReceivedAt] = useState("");
  const [isSavingCorpRate, setIsSavingCorpRate] = useState(false);
  const [corpRateFeedback, setCorpRateFeedback] = useState(null);

  // Corporate Inflow Tranche & Recovery State
  const [inflowTrancheInput, setInflowTrancheInput] = useState("");
  const [trancheMode, setTrancheMode] = useState("add"); // "add" or "set_total"
  const [inflowTrancheDate, setInflowTrancheDate] = useState(new Date().toISOString().slice(0, 10));
  const [isRecordingTranche, setIsRecordingTranche] = useState(false);
  const [trancheFeedback, setTrancheFeedback] = useState(null);

  // Disbursal Tranches & Settlement State
  const [showTrancheModal, setShowTrancheModal] = useState(false);
  const [liveDisbursement, setLiveDisbursement] = useState(item?.disbursement || {});
  const [tranchesList, setTranchesList] = useState([]);
  const [isLoadingTranches, setIsLoadingTranches] = useState(false);
  const [trancheAmountInput, setTrancheAmountInput] = useState("");
  const [trancheDateInput, setTrancheDateInput] = useState(new Date().toISOString().slice(0, 10));
  const [trancheChequeInput, setTrancheChequeInput] = useState("");
  const [trancheRemarksInput, setTrancheRemarksInput] = useState("");
  const [isSavingTranche, setIsSavingTranche] = useState(false);
  const [trancheError, setTrancheError] = useState("");

  const API_BASE_URL =
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

  // Lock background scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, []);

  // Fetch company master records for fallback lookup by company_id
  useEffect(() => {
    let isMounted = true;
    companyLocationService
      .getCompanies(true)
      .then((res) => {
        if (isMounted && res?.data && Array.isArray(res.data)) {
          setAllCompanies(res.data);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const { dsa = {}, loan_case = {}, disbursement = {}, sub_dsa = null } = item || {};

  const effectiveSubDsa =
    sub_dsa ||
    loanCaseDetailData.subDsaData ||
    paymentData.payment?.sub_dsa ||
    (item?.sub_dsa_name
      ? {
          name: item.sub_dsa_name,
          dsa_code: item.sub_dsa_code,
          mobile: item.sub_dsa_mobile,
          email: item.sub_dsa_email,
        }
      : null);

  const caseId =
    loan_case?.case_id ||
    loan_case?.id ||
    disbursement?.case_id ||
    item?.case_id ||
    item?.id;

  const targetCaseNumber = loan_case?.case_number || item?.case_number;

  // Fetch SM / ASM details, Payment details, and extended Case/Bank/Sanction details by matching case_id / case_number
  useEffect(() => {
    if (!caseId && !targetCaseNumber) return;

    let isMounted = true;

    const fetchSmAsmDetails = async () => {
      if (!caseId) return;
      setSmAsmData((prev) => ({ ...prev, isLoading: true, error: "" }));
      try {
        const token = localStorage.getItem("token");
        if (!token) throw new Error("Token missing");

        const response = await fetch(
          `${API_BASE_URL}/loan-case-sm-asm/${caseId}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) {
          if (response.status === 404) {
            if (isMounted) {
              setSmAsmData({ sm: null, asm: null, isLoading: false, error: "" });
            }
            return;
          }
          throw new Error(`Status ${response.status}`);
        }

        const json = await response.json();
        if (json.status && Array.isArray(json.data)) {
          const sm = json.data.find((d) => d.role === "SM") || null;
          const asm = json.data.find((d) => d.role === "ASM") || null;
          if (isMounted) {
            setSmAsmData({ sm, asm, isLoading: false, error: "" });
          }
        } else {
          if (isMounted) {
            setSmAsmData({ sm: null, asm: null, isLoading: false, error: "" });
          }
        }
      } catch (err) {
        if (isMounted) {
          setSmAsmData({
            sm: null,
            asm: null,
            isLoading: false,
            error: err.message || "Failed to load SM/ASM details",
          });
        }
      }
    };

    const fetchPaymentDetails = async () => {
      setPaymentData((prev) => ({ ...prev, isLoading: true, error: "" }));
      try {
        const token = localStorage.getItem("token");
        if (!token) throw new Error("Token missing");

        const response = await fetch(`${API_BASE_URL}/loan-payment/admin/all`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }

        const json = await response.json();
        if (json.status && Array.isArray(json.data)) {
          // Strictly match related payment record by case_id
          const matchedItem = json.data.find(
            (p) =>
              String(p.loan_case?.case_id || p.loan_case?.id || p.payment?.case_id) ===
              String(caseId)
          );
          if (isMounted) {
            const p = matchedItem ? matchedItem.payment : null;
            setPaymentData({
              payment: p,
              isLoading: false,
              error: "",
            });
            if (p) {
              const slabRate =
                p.corporate_rate !== null && p.corporate_rate !== undefined && p.corporate_rate !== ""
                  ? String(p.corporate_rate)
                  : loan_case?.payout_percentage !== null && loan_case?.payout_percentage !== undefined
                  ? String(loan_case.payout_percentage)
                  : "";
              setCorporateRate(slabRate);
              setCorporateStatus(p.corporate_payment_status || "PENDING");
              setCorporateReceivedAt(
                p.corporate_received_at ? String(p.corporate_received_at).slice(0, 10) : ""
              );
            }
          }
        } else {
          if (isMounted) {
            setPaymentData({ payment: null, isLoading: false, error: "" });
          }
        }
      } catch (err) {
        if (isMounted) {
          setPaymentData({
            payment: null,
            isLoading: false,
            error: err.message || "Failed to load payment details",
          });
        }
      }
    };

    const fetchLoanCaseDetails = async () => {
      setLoanCaseDetailData((prev) => ({ ...prev, isLoading: true, error: "" }));
      try {
        const token = localStorage.getItem("token");
        if (!token) throw new Error("Token missing");

        const response = await fetch(`${API_BASE_URL}/loan-case/admin/all`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          throw new Error(`Status ${response.status}`);
        }

        const json = await response.json();
        if (json.status && Array.isArray(json.data)) {
          // Match related loan case record by case_id or case_number
          const matchedCase = json.data.find((c) => {
            const cId =
              c.loan_case?.id ||
              c.loan_case?.case_id ||
              c.id ||
              c.case_id;
            const cCaseNum =
              c.loan_case?.case_number || c.case_number;

            const matchesId =
              caseId !== undefined &&
              cId !== undefined &&
              String(cId) === String(caseId);

            const matchesCaseNum =
              targetCaseNumber &&
              cCaseNum &&
              String(cCaseNum) === String(targetCaseNumber);

            return matchesId || matchesCaseNum;
          });

          if (isMounted) {
            if (matchedCase) {
              setLoanCaseDetailData({
                caseData: matchedCase.loan_case || matchedCase,
                bankData: matchedCase.bank || matchedCase.bank_name || null,
                companyData: matchedCase.company || matchedCase.company_name || null,
                sanctionDoc: matchedCase.document || matchedCase.sanction_doc || null,
                subDsaData: matchedCase.sub_dsa || null,
                isLoading: false,
                error: "",
              });
            } else {
              setLoanCaseDetailData({
                caseData: null,
                bankData: null,
                companyData: null,
                sanctionDoc: null,
                subDsaData: null,
                isLoading: false,
                error: "",
              });
            }
          }
        }
      } catch (err) {
        if (isMounted) {
          setLoanCaseDetailData({
            caseData: null,
            bankData: null,
            sanctionDoc: null,
            isLoading: false,
            error: err.message || "Failed to load case details",
          });
        }
      }
    };

    const fetchVerificationDoc = async () => {
      if (!caseId) return;
      setVerificationDocData((prev) => ({ ...prev, isLoading: true, error: "" }));
      try {
        const token = localStorage.getItem("token");
        if (!token) throw new Error("Token missing");

        const response = await fetch(
          `${API_BASE_URL}/admin-verification/${caseId}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) {
          if (response.status === 404) {
            if (isMounted) {
              setVerificationDocData({ doc: null, isLoading: false, error: "" });
            }
            return;
          }
          throw new Error(`Status ${response.status}`);
        }

        const json = await response.json();
        if (json.status && json.data) {
          if (isMounted) {
            setVerificationDocData({ doc: json.data, isLoading: false, error: "" });
          }
        } else {
          if (isMounted) {
            setVerificationDocData({ doc: null, isLoading: false, error: "" });
          }
        }
      } catch (err) {
        if (isMounted) {
          setVerificationDocData({
            doc: null,
            isLoading: false,
            error: err.message || "Failed to load verification document",
          });
        }
      }
    };

    fetchSmAsmDetails();
    fetchPaymentDetails();
    fetchLoanCaseDetails();
    fetchVerificationDoc();

    return () => {
      isMounted = false;
    };
  }, [caseId, targetCaseNumber, API_BASE_URL]);

  if (!item) return null;

  const formatDate = (dateStr, includeTime = false) => {
    if (!dateStr) return "N/A";
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      const options = {
        day: "2-digit",
        month: "short",
        year: "numeric",
      };
      if (includeTime) {
        options.hour = "2-digit";
        options.minute = "2-digit";
      }
      return date.toLocaleDateString("en-IN", options);
    } catch (e) {
      return dateStr;
    }
  };

  const formatDateOnly = (dateStr) => formatDate(dateStr, false);

  const formatCurrency = (amount) => {
    if (amount === undefined || amount === null || amount === "") return "N/A";
    const num = Number(amount);
    if (isNaN(num)) return amount;
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(num);
  };

  const formatFileSize = (bytes) => {
    if (!bytes || isNaN(bytes)) return "N/A";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatPaymentOptionLabel = (option) => {
    if (!option) return "N/A";
    const map = {
      SPOT_48_HOURS: "Spot (48 Hours)",
      AFTER_5_DAYS: "After 5 Days",
    };
    return map[option] || option;
  };

  // Robust field extraction across Admin & DSA API structures
  const customerMobile =
    loanCaseDetailData.caseData?.mobile_number ||
    loanCaseDetailData.caseData?.mobile ||
    loan_case?.mobile_number ||
    loan_case?.mobile ||
    item?.mobile_number ||
    item?.mobile;

  const applicationNumber =
    loanCaseDetailData.caseData?.application_number ||
    loanCaseDetailData.caseData?.applicationNo ||
    loan_case?.application_number ||
    loan_case?.applicationNo ||
    item?.application_number ||
    item?.applicationNo;

  const loanAccountNumber =
    loanCaseDetailData.caseData?.loan_account_number ||
    loanCaseDetailData.caseData?.loanAccountNo ||
    loan_case?.loan_account_number ||
    loan_case?.loanAccountNo ||
    item?.loan_account_number ||
    item?.loanAccountNo;

  const bankName =
    (typeof loanCaseDetailData.bankData === "string"
      ? loanCaseDetailData.bankData
      : loanCaseDetailData.bankData?.bank_name) ||
    (typeof loanCaseDetailData.caseData?.bank === "string"
      ? loanCaseDetailData.caseData.bank
      : loanCaseDetailData.caseData?.bank?.bank_name ||
      loanCaseDetailData.caseData?.bank_name) ||
    (typeof loan_case?.bank === "string"
      ? loan_case.bank
      : loan_case?.bank?.bank_name || loan_case?.bank_name) ||
    (typeof item?.bank === "string"
      ? item.bank
      : item?.bank?.bank_name || item?.bank_name);

  const rawCompanyId =
    loanCaseDetailData.companyData?.id ||
    loanCaseDetailData.caseData?.company_id ||
    loan_case?.company_id ||
    item?.company_id ||
    item?.loan_case?.company_id;

  const matchedFromCompanyList = allCompanies.find(
    (c) => String(c.id) === String(rawCompanyId)
  )?.company_name;

  const companyName =
    (typeof loanCaseDetailData.companyData === "string"
      ? loanCaseDetailData.companyData
      : loanCaseDetailData.companyData?.company_name) ||
    (typeof loanCaseDetailData.caseData?.company === "string"
      ? loanCaseDetailData.caseData.company
      : loanCaseDetailData.caseData?.company?.company_name ||
        loanCaseDetailData.caseData?.company_name) ||
    matchedFromCompanyList ||
    (typeof loan_case?.company === "string"
      ? loan_case.company
      : loan_case?.company?.company_name ||
        loan_case?.company_name) ||
    (typeof item?.company === "string"
      ? item.company
      : item?.company?.company_name ||
        item?.company_name ||
        item?.corporate_partner ||
        item?.corporate_company);

  // Sanction Letter Document Resolution
  let sanctionDocObj =
    loanCaseDetailData.sanctionDoc ||
    item?.sanctionDoc ||
    item?.sanction_letter_doc;

  if (!sanctionDocObj && Array.isArray(loanCaseDetailData.caseData?.documents)) {
    sanctionDocObj = loanCaseDetailData.caseData.documents.find((d) =>
      (d?.document_type || "").toLowerCase().includes("sanction")
    );
  }

  if (!sanctionDocObj && Array.isArray(item?.documents)) {
    sanctionDocObj = item.documents.find((d) =>
      (d?.document_type || "").toLowerCase().includes("sanction")
    );
  }

  if (!sanctionDocObj && Array.isArray(loan_case?.documents)) {
    sanctionDocObj = loan_case.documents.find((d) =>
      (d?.document_type || "").toLowerCase().includes("sanction")
    );
  }

  const sanctionDocUrl =
    sanctionDocObj?.secure_url ||
    sanctionDocObj?.cloudinary_url ||
    sanctionDocObj?.url ||
    loanCaseDetailData.caseData?.sanctionLetterUrl ||
    item?.sanctionLetterUrl ||
    item?.sanction_letter_url;

  const sanctionDocName =
    sanctionDocObj?.original_name ||
    sanctionDocObj?.name ||
    loanCaseDetailData.caseData?.sanctionLetterName ||
    item?.sanctionLetterName ||
    "sanction_letter.pdf";

  // Robust evaluation of PDD Cleared status (handles YES, yes, 1, true, etc.)
  const rawPddCleared =
    disbursement?.pdd_cleared ??
    disbursement?.pddCleared ??
    item?.disbursement?.pdd_cleared ??
    item?.disbursement?.pddCleared ??
    item?.pdd_cleared ??
    item?.pddCleared ??
    loan_case?.pdd_cleared ??
    loan_case?.pddCleared;

  const isPddClearedYes =
    rawPddCleared !== undefined &&
    rawPddCleared !== null &&
    (String(rawPddCleared).trim().toUpperCase() === "YES" ||
      String(rawPddCleared).trim().toUpperCase() === "Y" ||
      String(rawPddCleared).trim() === "1" ||
      rawPddCleared === 1 ||
      rawPddCleared === true ||
      String(rawPddCleared).trim().toLowerCase() === "true");

  // Robust PDD Document object and URL extraction across API response variants
  let pddDocObj =
    item?.document ||
    disbursement?.document ||
    item?.disbursement?.document ||
    item?.pddDoc ||
    item?.pddDocument;

  if (!pddDocObj && Array.isArray(item?.documents)) {
    pddDocObj = item.documents.find((d) =>
      (d?.document_type || "").toUpperCase().includes("PDD")
    );
  }

  if (!pddDocObj && Array.isArray(loan_case?.documents)) {
    pddDocObj = loan_case.documents.find((d) =>
      (d?.document_type || "").toUpperCase().includes("PDD")
    );
  }

  const pddDocUrl =
    pddDocObj?.secure_url ||
    pddDocObj?.cloudinary_url ||
    pddDocObj?.url ||
    item?.pddDocumentUrl ||
    item?.pdd_document_url;

  const pddDocName =
    pddDocObj?.original_name ||
    pddDocObj?.name ||
    item?.pddDocumentName ||
    "pdd_document.pdf";

  // Collapsible section states
  const [isExtendedDetailsExpanded, setIsExtendedDetailsExpanded] = useState(false);
  const [isPaymentDetailsExpanded, setIsPaymentDetailsExpanded] = useState(false);

  // Live Reconciled Spread Preview calculations
  const effectiveDisbursedAmount = useMemo(() => {
    return Number(
      disbursement?.disbursement_amount ||
      paymentData.payment?.loan_amount ||
      loan_case?.sanction_amount ||
      item?.sanction_amount ||
      0
    );
  }, [disbursement, paymentData.payment, loan_case, item]);

  const effectiveRateNum = useMemo(() => {
    if (corporateRate) return Number(corporateRate);
    if (paymentData.payment?.corporate_rate) return Number(paymentData.payment.corporate_rate);
    const benchmark = loan_case?.bank_benchmark_rate || loanCaseDetailData.caseData?.bank_benchmark_rate;
    return benchmark ? Math.round(((Number(benchmark) * 95) / 100) * 10000) / 10000 : 0;
  }, [corporateRate, paymentData.payment, loan_case, loanCaseDetailData.caseData]);

  const calculatedCorpInflow = useMemo(() => {
    if (paymentData.payment?.corporate_amount !== null && paymentData.payment?.corporate_amount !== undefined) {
      return Number(paymentData.payment.corporate_amount);
    }
    if (!effectiveRateNum || effectiveDisbursedAmount <= 0) return 0;
    return Math.round(((effectiveDisbursedAmount * effectiveRateNum) / 100) * 100) / 100;
  }, [effectiveRateNum, effectiveDisbursedAmount, paymentData.payment]);

  const dsaPayoutAmount = useMemo(() => {
    if (paymentData.payment?.payment_amount !== null && paymentData.payment?.payment_amount !== undefined) {
      return Number(paymentData.payment.payment_amount);
    }
    const dsaPct = Number(
      paymentData.payment?.payment_percentage ||
      loan_case?.payout_percentage ||
      loanCaseDetailData.caseData?.payout_percentage ||
      item?.payout_percentage ||
      0
    );
    return Math.round(((effectiveDisbursedAmount * dsaPct) / 100) * 100) / 100;
  }, [paymentData.payment, effectiveDisbursedAmount, loan_case, loanCaseDetailData.caseData, item]);

  const calculatedProfit = useMemo(() => {
    return Math.round((calculatedCorpInflow - dsaPayoutAmount) * 100) / 100;
  }, [calculatedCorpInflow, dsaPayoutAmount]);

  const corporateReceivedSoFar = useMemo(() => {
    return Number(paymentData.payment?.corporate_received_amount || 0);
  }, [paymentData.payment]);

  const recoveryPendingBalance = useMemo(() => {
    return Math.max(0, Math.round((calculatedCorpInflow - corporateReceivedSoFar) * 100) / 100);
  }, [calculatedCorpInflow, corporateReceivedSoFar]);

  const is00Settled = calculatedCorpInflow > 0 && recoveryPendingBalance === 0;

  const handleSaveCorporateRate = async () => {
    if (!caseId) return;
    setIsSavingCorpRate(true);
    setCorpRateFeedback(null);
    try {
      const res = await customerApiService.updateCorporateRate(caseId, {
        corporate_rate: corporateRate === "" ? null : Number(corporateRate),
        corporate_payment_status: corporateStatus,
        corporate_received_at: corporateStatus === "RECEIVED" ? corporateReceivedAt : null,
      });

      if (res && res.status) {
        setCorpRateFeedback({
          type: "success",
          message: "Corporate settlement saved successfully!",
        });
        toast.success("Corporate rate and status updated!");
        if (res.data) {
          setPaymentData((prev) => ({
            ...prev,
            payment: {
              ...(prev.payment || {}),
              ...res.data,
            },
          }));
        }
        setTimeout(() => setCorpRateFeedback(null), 3000);
      } else {
        setCorpRateFeedback({
          type: "error",
          message: res?.message || "Failed to update corporate rate.",
        });
        toast.error(res?.message || "Failed to save corporate rate");
      }
    } catch (err) {
      setCorpRateFeedback({
        type: "error",
        message: err.message || "Failed to update corporate rate.",
      });
      toast.error(err.message || "Failed to save corporate rate");
    } finally {
      setIsSavingCorpRate(false);
    }
  };

  const handleRecordTranche = async () => {
    if (!caseId || !inflowTrancheInput || Number(inflowTrancheInput) <= 0) return;
    setIsRecordingTranche(true);
    setTrancheFeedback(null);
    try {
      const res = await customerApiService.recordCorporateInflow({
        case_id: caseId,
        received_amount: Number(inflowTrancheInput),
        corporate_received_at: inflowTrancheDate,
        mode: trancheMode,
      });

      if (res && res.status) {
        setTrancheFeedback({
          type: "success",
          message: trancheMode === "set_total" ? "Corporate total updated successfully!" : "Corporate payment recorded successfully!",
        });
        toast.success(trancheMode === "set_total" ? "Corporate total updated!" : "Corporate payment recorded!");
        setInflowTrancheInput("");
        setTrancheMode("add");
        if (res.data) {
          setPaymentData((prev) => ({
            ...prev,
            payment: {
              ...(prev.payment || {}),
              corporate_received_amount: res.data.corporate_received_amount,
              corporate_payment_status: res.data.corporate_payment_status,
              corporate_received_at: res.data.corporate_received_at,
              corporate_amount: res.data.corporate_amount,
              admin_profit: res.data.admin_profit,
              ...(res.data.payment_amount !== undefined ? { payment_amount: res.data.payment_amount } : {}),
              ...(res.data.dsa_override_amount !== undefined ? { dsa_override_amount: res.data.dsa_override_amount } : {}),
            },
          }));
          setCorporateStatus(res.data.corporate_payment_status);
        }
        if (typeof onActionSuccess === "function") {
          onActionSuccess();
        }
        setTimeout(() => setTrancheFeedback(null), 3500);
      } else {
        setTrancheFeedback({
          type: "error",
          message: res?.message || "Failed to record corporate inflow.",
        });
        toast.error(res?.message || "Failed to record tranche");
      }
    } catch (err) {
      setTrancheFeedback({
        type: "error",
        message: err.message || "Network error recording tranche.",
      });
      toast.error(err.message || "Network error");
    } finally {
      setIsRecordingTranche(false);
    }
  };

  // Sync live disbursement when item changes
  useEffect(() => {
    if (disbursement && Object.keys(disbursement).length > 0) {
      setLiveDisbursement(disbursement);
    } else if (item?.disbursement) {
      setLiveDisbursement(item.disbursement);
    }
  }, [disbursement, item]);

  const effectiveSanctionAmount = useMemo(() => {
    return Number(
      loanCaseDetailData.caseData?.sanction_amount ||
      loan_case?.sanction_amount ||
      item?.sanction_amount ||
      0
    );
  }, [loanCaseDetailData.caseData, loan_case, item]);

  const effectiveCurrentDisbursed = useMemo(() => {
    return Number(liveDisbursement?.disbursement_amount ?? disbursement?.disbursement_amount ?? 0);
  }, [liveDisbursement, disbursement]);

  const effectivePendingDisbursal = useMemo(() => {
    return Math.max(0, Math.round((effectiveSanctionAmount - effectiveCurrentDisbursed) * 100) / 100);
  }, [effectiveSanctionAmount, effectiveCurrentDisbursed]);

  const isPartDisbursement = useMemo(() => {
    const dType = String(liveDisbursement?.disbursement_type || disbursement?.disbursement_type || "").toUpperCase();
    return dType === "PART" || (effectiveSanctionAmount > 0 && effectiveCurrentDisbursed < effectiveSanctionAmount);
  }, [liveDisbursement, disbursement, effectiveSanctionAmount, effectiveCurrentDisbursed]);

  // Fetch tranches for this case
  const fetchTranches = async () => {
    if (!caseId) return;
    setIsLoadingTranches(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE_URL}/loan-disbursement/${caseId}/tranches`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok && json.status && json.data) {
        setTranchesList(json.data.tranches || []);
        if (json.data.total_disbursed_amount !== undefined) {
          setLiveDisbursement((prev) => ({
            ...prev,
            disbursement_amount: json.data.total_disbursed_amount,
            disbursement_type: json.data.disbursement_type,
          }));
        }
      }
    } catch (err) {
      console.error("Error fetching tranches:", err);
    } finally {
      setIsLoadingTranches(false);
    }
  };

  // Automatically fetch disbursement tranches when case loads
  useEffect(() => {
    if (caseId) {
      fetchTranches();
    }
  }, [caseId]);

  // Submit next tranche
  const handleTrancheSubmit = async (e) => {
    if (e) e.preventDefault();
    setTrancheError("");
    const amountNum = parseFloat(trancheAmountInput);
    if (!amountNum || amountNum <= 0) {
      setTrancheError("Please enter a valid positive tranche amount");
      return;
    }
    if (amountNum > effectivePendingDisbursal) {
      setTrancheError(`Tranche amount cannot exceed the pending balance of ${formatCurrency(effectivePendingDisbursal)}`);
      return;
    }

    setIsSavingTranche(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE_URL}/loan-disbursement/tranche/add`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          case_id: caseId,
          tranche_amount: amountNum,
          disbursement_date: trancheDateInput,
          cheque_reference: trancheChequeInput,
          remarks: trancheRemarksInput,
        }),
      });

      const json = await res.json();
      if (res.ok && json.status) {
        toast.success(json.message || "Tranche recorded successfully!");
        const newTotal = json.data?.total_disbursed_amount || (effectiveCurrentDisbursed + amountNum);
        const newType = json.data?.disbursement_type || (newTotal >= effectiveSanctionAmount ? "FULL" : "PART");
        setLiveDisbursement((prev) => ({
          ...prev,
          disbursement_amount: newTotal,
          disbursement_type: newType,
        }));
        await fetchTranches();
        setTrancheAmountInput("");
        setTrancheRemarksInput("");
        setTrancheChequeInput("");
        if (json.data?.is_fully_disbursed) {
          setShowTrancheModal(false);
          setModalStatus("DISBURSED");
          onActionSuccess(caseId, "DISBURSED");
        }
      } else {
        throw new Error(json.message || "Failed to record tranche");
      }
    } catch (err) {
      console.error("Tranche save error:", err);
      setTrancheError(err.message || "Failed to record tranche");
      toast.error(err.message || "Failed to record tranche");
    } finally {
      setIsSavingTranche(false);
    }
  };

  // ==================================================
  // ACCEPT / REJECT LOGIC (mirrors DSA Application flow)
  // ==================================================

  // Documents that need to be reviewed before Accept is allowed
  const verificationDocs = [
    sanctionDocUrl
      ? { id: "sanction", label: "Sanction Letter", url: sanctionDocUrl, name: sanctionDocName }
      : null,
    isPddClearedYes && pddDocUrl
      ? { id: "pdd", label: "PDD Document", url: pddDocUrl, name: pddDocName }
      : null,
  ].filter(Boolean);

  const totalAllDocs = verificationDocs.length;
  const allDocsVerified =
    totalAllDocs === 0 ||
    verificationDocs.every((doc) => !!checkedDocs[doc.id]);
  const verifiedCount = verificationDocs.filter((doc) => !!checkedDocs[doc.id]).length;

  // Bank Confirmation / Sanction PDF Upload State
  const [bankConfirmationPdf, setBankConfirmationPdf] = useState(null);
  const fileInputSectionRef = React.useRef(null);

  const handleBankPdfChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Please upload a PDF file only.");
      if (e.target) e.target.value = "";
      return;
    }
    setBankConfirmationPdf(file);
    toast.success(`Bank Confirmation PDF attached: ${file.name}`);
  };

  const handleRemoveBankPdf = () => {
    setBankConfirmationPdf(null);
    if (fileInputSectionRef.current) fileInputSectionRef.current.value = "";
  };

  // Gating condition: Both all documents verified AND Bank Confirmation PDF attached (or already stored in DB)
  const hasBankPdf = !!bankConfirmationPdf || !!verificationDocData.doc;
  const isApprovalAllowed = allDocsVerified && hasBankPdf;

  const [modalStatus, setModalStatus] = useState(null);

  useEffect(() => {
    setModalStatus(null);
    setBankConfirmationPdf(null);
    setCheckedDocs({});
    setVerificationDocData({ doc: null, isLoading: true, error: "" });
  }, [item]);

  const handleDocCheckboxToggle = (docId) => {
    setCheckedDocs((prev) => ({
      ...prev,
      [docId]: !prev[docId],
    }));
  };

  const currentStatus = (
    modalStatus ||
    loan_case?.status ||
    loanCaseDetailData?.caseData?.status ||
    item?.status ||
    "SUBMITTED"
  ).toUpperCase();

  const isSubmitted = currentStatus === "SUBMITTED" || currentStatus === "PENDING";
  const isAccepted = currentStatus === "ACCEPTED" || currentStatus === "APPROVED";
  const isRejected = currentStatus === "REJECTED";

  // Excel Export Staged SaaS State
  // stage: "idle" | "gathering" | "formatting" | "ready"
  const [exportStage, setExportStage] = useState("idle");

  const handleExportExcel = async () => {
    if (exportStage !== "idle") return;

    // Stage 1: Gathering records (0ms)
    setExportStage("gathering");
    const toastId = toast.loading("Compiling customer application data...");

    try {
      // Stage 2: Formatting workbook (after 700ms)
      await new Promise((resolve) => setTimeout(resolve, 700));
      setExportStage("formatting");
      toast.loading("Applying brand styling & document links...", { id: toastId });

      // Stage 3: Ready & Trigger download (after 1400ms)
      await new Promise((resolve) => setTimeout(resolve, 700));
      setExportStage("ready");

      // Generate & download workbook
      await exportCustomerApplicationToExcel({
        item,
        loanCaseDetailData,
        smAsmData,
        verificationDocs,
        customerMobile,
        applicationNumber,
        loanAccountNumber,
        bankName,
        companyName,
        sanctionDocName,
        sanctionDocUrl,
        isPddClearedYes,
        pddDocName,
        pddDocUrl,
        currentStatus,
        productName:
          loan_case?.product_name ||
          item?.product_name ||
          loanCaseDetailData?.caseData?.product_name ||
          "N/A",
        customerEmail:
          loan_case?.customer_email ||
          loan_case?.email ||
          item?.customer_email ||
          item?.email ||
          loanCaseDetailData?.caseData?.customer_email ||
          loanCaseDetailData?.caseData?.email ||
          "N/A",
        panNumber:
          loan_case?.pan_number ||
          loan_case?.pan ||
          item?.pan_number ||
          item?.pan ||
          loanCaseDetailData?.caseData?.pan_number ||
          "N/A",
        city:
          loan_case?.city ||
          item?.city ||
          loanCaseDetailData?.caseData?.city ||
          "",
        sanctionDate:
          loan_case?.sanction_date ||
          loanCaseDetailData?.caseData?.sanction_date ||
          item?.sanction_date ||
          null,
        approvalDate:
          item?.approved_at ||
          loan_case?.approved_at ||
          loanCaseDetailData?.caseData?.approved_at ||
          null,
        effectiveSubDsa,
        dsaMobile:
          dsa?.mobile_number ||
          dsa?.mobile ||
          item?.dsa_mobile ||
          "N/A",
        tranchesList,
        effectivePendingDisbursal,
        effectiveCurrentDisbursed,
        effectiveSanctionAmount,
      });

      // Morphing toast to success
      toast.success("Excel file downloaded successfully!", { id: toastId });

      // Return button to idle after 1.5s
      setTimeout(() => {
        setExportStage("idle");
      }, 1500);
    } catch (err) {
      console.error("Excel export error:", err);
      toast.error(err?.message || "Failed to export Excel file.", { id: toastId });
      setExportStage("idle");
    }
  };

  const handleAcceptSubmit = async () => {
    setAcceptError("");
    if (!caseId) {
      setAcceptError("Unable to identify loan case. Please close and try again.");
      return;
    }

    setIsAccepting(true);

    try {
      const token = localStorage.getItem("token");
      if (!token) throw new Error("Authentication token missing. Please log in again.");

      // If a bank confirmation PDF was newly attached by the admin, upload it to the verification table first
      if (bankConfirmationPdf) {
        const formData = new FormData();
        formData.append("verification_document", bankConfirmationPdf);

        const uploadRes = await fetch(
          `${API_BASE_URL}/admin-verification/upload/${caseId}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body: formData,
          }
        );

        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok || !uploadJson.status) {
          throw new Error(uploadJson.message || "Failed to upload Bank Confirmation PDF.");
        }
      }

      const response = await fetch(
        `${API_BASE_URL}/loan-case/admin/status/${caseId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: "ACCEPTED" }),
        }
      );

      const json = await response.json();

      if (response.ok && json.status) {
        setShowAcceptConfirm(false);
        setModalStatus("ACCEPTED");
        toast.success("Customer application approved and Bank Confirmation PDF saved.");
        onActionSuccess(caseId, "ACCEPTED");
        onClose();
      } else {
        throw new Error(json.message || "Failed to accept application.");
      }
    } catch (err) {
      const errMsg = err.message || "An error occurred while accepting the application.";
      setAcceptError(errMsg);
      toast.error(errMsg);
    } finally {
      setIsAccepting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    if (e) e.preventDefault();
    setRejectError("");

    const trimmedReason = rejectionReason.trim();
    if (trimmedReason.length < 5) {
      setRejectError("Rejection reason must be at least 5 characters long.");
      return;
    }

    if (!caseId) {
      setRejectError("Unable to identify loan case. Please close and try again.");
      return;
    }

    setIsRejecting(true);

    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `${API_BASE_URL}/loan-case/admin/status/${caseId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: "REJECTED",
            reject_reason: trimmedReason,
          }),
        }
      );

      const json = await response.json();

      if (response.ok && json.status) {
        setShowRejectConfirm(false);
        setModalStatus("REJECTED");
        toast.success("Customer application rejected.");
        onActionSuccess(caseId, "REJECTED");
        onClose();
      } else {
        throw new Error(json.message || "Failed to reject application.");
      }
    } catch (err) {
      const errMsg = err.message || "An error occurred while rejecting the application.";
      setRejectError(errMsg);
      toast.error(errMsg);
    } finally {
      setIsRejecting(false);
    }
  };

  return (
    <>
      {/* Backdrop overlay (extended -inset-6 to eliminate edge blur gap / unblurred line at bottom) */}
      <div
        className="fixed -inset-6 z-40 bg-slate-950/40 backdrop-blur-sm"
        onClick={onClose}
        onWheel={(e) => e.preventDefault()}
        onTouchMove={(e) => e.preventDefault()}
      />

      {/* Slide-over Drawer Workspace Container */}
      <div className="fixed inset-y-0 right-0 z-50 w-full max-w-2xl bg-white border-l border-slate-200/80 shadow-xl flex flex-col overflow-hidden h-full max-h-screen overscroll-contain">
        {/* Drawer Header (Sticky Top) */}
        <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 border-b border-slate-200/80 bg-white flex items-center justify-between shrink-0 sticky top-0 z-10">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900 tracking-tight truncate">
                <span className="hidden sm:inline">Customer </span>Application Details
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 font-normal truncate">
                <span className="font-semibold text-slate-900">
                  {loan_case.customer_name || "N/A"}
                </span>
                {" · "}
                <span>
                  DSA: {dsa.name || "N/A"}{" "}
                  {dsa.dsa_code ? `(${dsa.dsa_code})` : ""}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-2 sm:ml-4">
            <button
              onClick={handleExportExcel}
              disabled={exportStage !== "idle"}
              type="button"
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-xs font-semibold transition-all disabled:opacity-80 disabled:cursor-not-allowed cursor-pointer shrink-0"
              title="Export complete application data to Excel"
            >
              {exportStage === "gathering" ? (
                <>
                  <svg className="animate-spin w-3.5 h-3.5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span className="hidden sm:inline">Gathering Records...</span>
                  <span className="sm:hidden">Gathering...</span>
                </>
              ) : exportStage === "formatting" ? (
                <>
                  <svg className="animate-spin w-3.5 h-3.5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span className="hidden sm:inline">Formatting Excel...</span>
                  <span className="sm:hidden">Formatting...</span>
                </>
              ) : exportStage === "ready" ? (
                <>
                  <span className="w-3.5 h-3.5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[9px] font-bold shrink-0">
                    ✓
                  </span>
                  <span className="hidden sm:inline">Download Ready!</span>
                  <span className="sm:hidden">Ready!</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <span className="hidden sm:inline">Export Excel</span>
                  <span className="sm:hidden">Excel</span>
                </>
              )}
            </button>

            <button
              onClick={onClose}
              type="button"
              className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer text-sm"
              aria-label="Close drawer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Drawer Scrollable Body (Independent Scroll Area) */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-3.5 sm:space-y-5 custom-scrollbar bg-[#F8FAFC]">
          {/* REJECTION REASON CARD (shown only for REJECTED applications) */}
          {isRejected && (
            <div className="rounded-lg border border-red-200 bg-red-50/60 p-3.5 sm:p-4 space-y-2 shadow-2xs">
              <div className="flex items-center gap-2 text-red-700 font-semibold text-xs border-b border-red-200/80 pb-2">
                <span className="text-sm">⚠️</span>
                <h4 className="uppercase tracking-wider">Rejection Reason</h4>
              </div>
              <p className="text-xs text-red-900 font-medium leading-relaxed">
                {loanCaseDetailData?.caseData?.reject_reason ||
                  loan_case?.reject_reason ||
                  item?.reject_reason ||
                  item?.loan_case?.reject_reason ||
                  "No specific reason provided."}
              </p>
            </div>
          )}

          {/* SECTION 1: CUSTOMER & CASE INFORMATION */}
          <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2 sm:pb-2.5">
              <span className="text-sm">👤</span>
              <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Customer & Case Overview
              </h4>
            </div>
            <div className="grid grid-cols-2 gap-x-3 sm:gap-x-6 gap-y-2.5 sm:gap-y-3.5 text-xs">
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Customer Name</span>
                <span className="font-semibold text-slate-900 text-xs block truncate">
                  {loan_case.customer_name || "N/A"}
                </span>
              </div>


              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Application No</span>
                <span className="font-mono font-medium text-slate-900 text-xs block tabular-nums truncate">
                  {applicationNumber || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Loan Account No</span>
                <span className="font-mono font-medium text-slate-900 text-xs block tabular-nums truncate">
                  {loanAccountNumber || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Corporate Company</span>
                <span className="font-semibold text-slate-900 text-xs block truncate">
                  {companyName || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Lending Bank</span>
                <span className="font-semibold text-slate-900 text-xs block truncate">
                  {bankName || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Case Number</span>
                <span className="font-mono font-medium text-slate-900 text-xs block tabular-nums truncate">
                  {loan_case.case_number || applicationNumber || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sanction Amount</span>
                <span className="font-semibold text-slate-900 text-xs block tabular-nums truncate">
                  {formatCurrency(loan_case.sanction_amount)}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Loan Product &amp; Slab</span>
                <span className="font-semibold text-[#B063FF] text-xs block truncate">
                  {loan_case.product_name || loanCaseDetailData.caseData?.product_name || "Loan"}
                  {(loan_case.option_label || loanCaseDetailData.caseData?.option_label) ? ` — ${loan_case.option_label || loanCaseDetailData.caseData?.option_label}` : ""}
                  {(loan_case.payout_percentage || loanCaseDetailData.caseData?.payout_percentage) ? ` (${loan_case.payout_percentage || loanCaseDetailData.caseData?.payout_percentage}%)` : ""}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Submitted Date</span>
                <span className="font-normal text-slate-700 text-xs block tabular-nums truncate">
                  {formatDate(
                    disbursement.created_at || disbursement.disbursement_date
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 2: DSA PARTNER DETAILS */}
          <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 sm:pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-sm">🤝</span>
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Partner & Attribution Details
                </h4>
              </div>
              {effectiveSubDsa ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Sub-DSA Referred Case
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                  Direct DSA Case
                </span>
              )}
            </div>

            {/* Master DSA */}
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Master DSA Partner
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-12 gap-x-3 sm:gap-x-4 gap-y-2.5 sm:gap-y-3.5 text-xs">
                <div className="min-w-0 sm:col-span-2">
                  <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">DSA Name</span>
                  <span className="font-semibold text-slate-900 text-xs block truncate">
                    {dsa.name || "N/A"}
                  </span>
                </div>

                <div className="min-w-0 sm:col-span-2">
                  <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">DSA Code</span>
                  <span className="font-mono font-medium text-slate-900 text-xs block whitespace-nowrap tabular-nums">
                    {dsa.dsa_code || "N/A"}
                  </span>
                </div>

                <div className="min-w-0 sm:col-span-3">
                  <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">DSA Mobile</span>
                  <span className="font-medium text-slate-900 text-xs tabular-nums block truncate">
                    {dsa.mobile || dsa.mobile_number || item?.dsa_mobile || "N/A"}
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-5 min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">DSA Email</span>
                  <span className="font-medium text-slate-900 text-xs block break-all">
                    {dsa.email || "N/A"}
                  </span>
                </div>
              </div>
            </div>

            {/* Sub-DSA (if case was referred) */}
            {effectiveSubDsa && (
              <div className="pt-3 border-t border-slate-100">
                <div className="flex items-center gap-1.5 mb-2">
                  <span className="text-xs">🔗</span>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    Sub-DSA (Referral Partner) Details
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-x-3 sm:gap-x-4 gap-y-2.5 text-xs bg-indigo-50/40 p-2.5 rounded-lg border border-indigo-100">
                  <div className="min-w-0 sm:col-span-2">
                    <span className="block text-[11px] font-medium text-indigo-900/70 mb-0.5 truncate">Sub-DSA Name</span>
                    <span className="font-bold text-indigo-950 text-xs block truncate">
                      {effectiveSubDsa.name || "N/A"}
                    </span>
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <span className="block text-[11px] font-medium text-indigo-900/70 mb-0.5 truncate">Sub-DSA Code</span>
                    <span className="font-mono font-medium text-indigo-950 text-xs block whitespace-nowrap tabular-nums">
                      {effectiveSubDsa.dsa_code || "N/A"}
                    </span>
                  </div>

                  <div className="min-w-0 sm:col-span-3">
                    <span className="block text-[11px] font-medium text-indigo-900/70 mb-0.5 truncate">Sub-DSA Mobile</span>
                    <span className="font-medium text-slate-800 text-xs tabular-nums block truncate">
                      {effectiveSubDsa.mobile || effectiveSubDsa.mobile_number || "—"}
                    </span>
                  </div>

                  <div className="col-span-2 sm:col-span-5 min-w-0">
                    <span className="block text-[11px] font-medium text-indigo-900/70 mb-0.5 truncate">Sub-DSA Email</span>
                    <span className="font-medium text-slate-800 text-xs block break-all">
                      {effectiveSubDsa.email || "—"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ROW 1: SANCTION DETAILS (70%) & PDD STATUS (30%) */}
          <div className="grid grid-cols-1 md:grid-cols-10 gap-3 sm:gap-4">
            {/* SANCTION DETAILS (70%) */}
            <div className="md:col-span-7 rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2 sm:pb-2.5">
                  <span className="text-sm">📜</span>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Sanction Details
                  </h4>
                </div>
                <div className="grid grid-cols-2 gap-x-3.5 sm:gap-x-4 gap-y-2 text-xs mt-2.5">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sanction Amount</span>
                    <span className="font-semibold text-slate-900 text-xs tabular-nums block truncate">
                      {formatCurrency(loan_case.sanction_amount)}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sanction Status</span>
                    <span className="font-medium text-slate-800 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/80 text-[11px] inline-block">
                      {loan_case.status || "Active"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sanction Document Container */}
              <div className="pt-2 border-t border-slate-200/80 mt-1">
                <span className="block text-[11px] font-medium text-slate-500 mb-1">
                  Sanction Letter
                </span>
                <div className="bg-slate-50 p-2 sm:p-2.5 rounded-md border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm shrink-0">📄</span>
                    <span className="block text-xs font-medium text-slate-900 truncate">
                      {sanctionDocName}
                    </span>
                  </div>

                  {sanctionDocUrl ? (
                    <a
                      href={sanctionDocUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-white border border-slate-200/80 hover:bg-slate-100 text-slate-700 transition-colors text-[11px] font-medium shrink-0"
                    >
                      View
                    </a>
                  ) : (
                    <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                      Unavailable
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* PDD STATUS (30%) */}
            <div className="md:col-span-3 rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2 sm:pb-2.5">
                  <span className="text-sm">🔍</span>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    PDD Status
                  </h4>
                </div>

                <div className="pt-3 space-y-2">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                      PDD Cleared
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                        isPddClearedYes
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                          : "bg-amber-50 text-amber-700 border-amber-200/80"
                      }`}
                    >
                      {isPddClearedYes ? "✓ Cleared (YES)" : "⏳ Pending (NO)"}
                    </span>
                  </div>
                </div>
              </div>

              {isPddClearedYes && pddDocUrl && (
                <div className="pt-2 border-t border-slate-200/80">
                  <a
                    href={pddDocUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-1.5 px-2 rounded-md bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>📜</span>
                    <span className="truncate">View Doc</span>
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* ROW 2: DISBURSEMENT DETAILS (FULL WIDTH) */}
          <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2 sm:pb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm">💸</span>
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Disbursement Details
                </h4>
                {isPartDisbursement && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                    Part Disbursed
                  </span>
                )}
                {!isPartDisbursement && effectiveCurrentDisbursed > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Fully Disbursed
                  </span>
                )}
              </div>

              {isPartDisbursement && effectivePendingDisbursal > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTrancheError("");
                    setTrancheAmountInput("");
                    setTrancheRemarksInput("");
                    setTrancheChequeInput("");
                    setShowTrancheModal(true);
                    fetchTranches();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#B063FF] hover:bg-[#9E4BE8] transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
                  title="Record subsequent tranches and settle balance"
                >
                  <span>⚖️</span>
                  <span>Settle Disbursal</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-x-4 gap-y-2.5 text-xs">
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Type</span>
                <span className="font-semibold text-slate-900 text-xs truncate block">
                  {liveDisbursement.disbursement_type || disbursement.disbursement_type || "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Total Disbursed</span>
                <span className="font-semibold text-emerald-700 text-xs tabular-nums truncate block">
                  {formatCurrency(liveDisbursement.disbursement_amount ?? disbursement.disbursement_amount)}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Disbursal Date</span>
                <span className="font-normal text-slate-700 text-xs tabular-nums truncate block">
                  {formatDateOnly(liveDisbursement.disbursement_date || disbursement.disbursement_date)}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Interest Rate</span>
                <span className="font-normal text-slate-700 text-xs tabular-nums truncate block">
                  {disbursement.rate ? `${disbursement.rate}%` : "N/A"}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Processing Fee</span>
                <span className="font-normal text-slate-700 text-xs tabular-nums truncate block">
                  {formatCurrency(disbursement.pf)}
                </span>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Tenure</span>
                <span className="font-normal text-slate-700 text-xs tabular-nums truncate block">
                  {disbursement.tenure ? `${disbursement.tenure} months` : "N/A"}
                </span>
              </div>
            </div>

            {isPartDisbursement && effectivePendingDisbursal > 0 && (
              <div className="pt-2.5 border-t border-slate-100 mt-2">
                <div className="flex flex-wrap items-center justify-between text-[11px] mb-1.5 gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 font-medium">
                      Disbursed: <strong className="text-emerald-700 font-mono text-xs">{formatCurrency(effectiveCurrentDisbursed)}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="text-slate-500 font-medium">
                      Pending: <strong className="text-amber-700 font-mono text-xs">{formatCurrency(effectivePendingDisbursal)}</strong>
                    </span>
                  </div>
                  <span className="text-slate-500 font-medium text-[11px]">
                    {Math.min(100, Math.round((effectiveCurrentDisbursed / (effectiveSanctionAmount || 1)) * 100))}% of {formatCurrency(effectiveSanctionAmount)} Sanctioned
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600 rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((effectiveCurrentDisbursed / (effectiveSanctionAmount || 1)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* SECTION 5B: DOCUMENT VERIFICATION CHECKLIST (only while SUBMITTED / pending review) */}
          {isSubmitted && (
            <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 sm:pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm">📁</span>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Document Verification ({verificationDocs.length})
                  </h4>
                </div>
                {verificationDocs.length > 0 && (
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium border tabular-nums ${allDocsVerified
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                      : "bg-amber-50 text-amber-700 border-amber-200/80"
                      }`}
                  >
                    {verifiedCount} of {verificationDocs.length} Verified
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-500 font-normal">
                Inspect each document link, check the verification box, and attach the Bank Approval PDF to unlock Accept & Approve.
              </p>

              {/* Bank Confirmation / Approval PDF Upload Card */}
              <div
                className={`rounded-md border p-2.5 sm:p-3 transition-colors flex items-center justify-between gap-2.5 sm:gap-3 ${
                  bankConfirmationPdf || verificationDocData.doc
                    ? "bg-emerald-50/30 border-emerald-300"
                    : "bg-purple-50/40 border-purple-200/80"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="text-base sm:text-lg shrink-0 p-1.5 bg-white rounded border border-slate-200/80">
                    🏦
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        Bank Confirmation
                      </span>
                    </div>
                    <p className="text-[11px] font-normal text-slate-500 mt-0.5 leading-snug">
                      {bankConfirmationPdf ? (
                        <span className="truncate block font-medium text-slate-700">
                          {bankConfirmationPdf.name} ({(bankConfirmationPdf.size / 1024).toFixed(0)} KB)
                        </span>
                      ) : verificationDocData.doc ? (
                        <span className="truncate block font-medium text-slate-700">
                          {verificationDocData.doc.original_name} ({(verificationDocData.doc.file_size / 1024).toFixed(0)} KB) • In database
                        </span>
                      ) : (
                        <>
                          <span className="block sm:inline">
                            Upload the sanction/approval PDF received from
                          </span>{" "}
                          <span className="block sm:inline">
                            the bank (PDF only)
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  {bankConfirmationPdf ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded border border-emerald-300">
                        ✓ Attached
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveBankPdf}
                        className="text-xs text-slate-400 hover:text-red-600 p-1 rounded hover:bg-white transition-colors cursor-pointer"
                        title="Remove PDF"
                      >
                        ✕
                      </button>
                    </div>
                  ) : verificationDocData.doc ? (
                    <div className="flex items-center gap-1.5">
                      <a
                        href={verificationDocData.doc.secure_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-white border border-slate-200/80 hover:bg-slate-100 text-slate-700 transition-colors text-[11px] font-medium shrink-0 inline-flex items-center gap-1"
                      >
                        <span>View</span>
                      </a>
                      <label
                        htmlFor="bank-pdf-upload-section"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-medium cursor-pointer transition-colors shadow-2xs select-none"
                      >
                        <span>Replace</span>
                        <input
                          id="bank-pdf-upload-section"
                          ref={fileInputSectionRef}
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={handleBankPdfChange}
                        />
                      </label>
                    </div>
                  ) : (
                    <label
                      htmlFor="bank-pdf-upload-section"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer transition-colors shadow-2xs select-none"
                    >
                      <span>Upload PDF</span>
                      <input
                        id="bank-pdf-upload-section"
                        ref={fileInputSectionRef}
                        type="file"
                        accept="application/pdf"
                        className="hidden"
                        onChange={handleBankPdfChange}
                      />
                    </label>
                  )}
                </div>
              </div>

              {verificationDocs.length === 0 ? (
                <div className="py-6 text-center bg-slate-50 rounded-md border border-slate-200/80">
                  <p className="text-xs text-slate-400 font-normal">
                    No documents uploaded for this application.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  {verificationDocs.map((doc) => {
                    const isChecked = !!checkedDocs[doc.id];
                    return (
                      <div
                        key={doc.id}
                        className={`rounded-md border p-2 sm:p-3 transition-colors flex flex-col justify-between space-y-2 sm:space-y-3 ${isChecked
                          ? "bg-emerald-50/20 border-emerald-200/80"
                          : "bg-slate-50/50 border-slate-200/80 hover:border-slate-300"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-1.5 sm:gap-2.5">
                          <div className="flex items-start gap-1.5 sm:gap-2.5 min-w-0">
                            <div className="text-base sm:text-lg shrink-0 p-1 sm:p-1.5 bg-white rounded border border-slate-200/80">
                              📄
                            </div>
                            <div className="min-w-0">
                              <span className="block text-[11px] sm:text-xs font-semibold text-slate-900 truncate">
                                {doc.label}
                              </span>
                              <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 truncate mt-0.5">
                                {doc.name}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`shrink-0 text-[10px] sm:text-[11px] font-medium flex items-center gap-0.5 ${isChecked ? "text-emerald-700" : "text-slate-400"
                              }`}
                          >
                            {isChecked ? "✓" : ""}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1.5 sm:pt-2 border-t border-slate-200/80 gap-1">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] sm:text-[11px] font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 transition-colors shrink-0 underline sm:no-underline"
                          >
                            <span>View</span>
                          </a>

                          <label
                            htmlFor={`custdoc-check-${doc.id}`}
                            className="text-[10px] sm:text-[11px] font-medium flex items-center gap-1 cursor-pointer select-none text-slate-700 hover:text-slate-900"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleDocCheckboxToggle(doc.id)}
                              className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer accent-emerald-600"
                              id={`custdoc-check-${doc.id}`}
                            />
                            <span className={isChecked ? "font-semibold text-emerald-700" : "font-normal text-slate-600"}>
                              {isChecked ? "Verified" : "Verify"}
                            </span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* BANK CONFIRMATION DOCUMENT (Shown for Accepted Applications) */}
          {isAccepted && (
            <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 sm:pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm">🏦</span>
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Bank Confirmation Document
                  </h4>
                </div>
                {verificationDocData.doc && (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                    ✓ Attached on Approval
                  </span>
                )}
              </div>

              {verificationDocData.isLoading ? (
                <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <svg className="animate-spin w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Loading Bank Confirmation PDF...</span>
                </div>
              ) : verificationDocData.doc ? (
                <div className="bg-slate-50 p-2.5 sm:p-3 rounded-md border border-slate-200/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="text-base sm:text-lg shrink-0 p-1.5 bg-white rounded border border-slate-200/80">
                      📄
                    </div>
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-900 truncate">
                        {verificationDocData.doc.original_name || "Bank_Confirmation.pdf"}
                      </span>
                      <p className="text-[11px] text-slate-500 font-normal truncate mt-0.5">
                        {verificationDocData.doc.file_size
                          ? `${(verificationDocData.doc.file_size / 1024).toFixed(0)} KB • `
                          : ""}
                        Uploaded on {formatDate(verificationDocData.doc.created_at)}
                      </p>
                    </div>
                  </div>

                  {verificationDocData.doc.secure_url ? (
                    <a
                      href={verificationDocData.doc.secure_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-md bg-white border border-slate-200/80 hover:bg-slate-100 text-slate-700 transition-colors text-xs font-semibold shrink-0 shadow-2xs inline-flex items-center gap-1.5"
                    >
                      <span>View PDF</span>
                      <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Unavailable</span>
                  )}
                </div>
              ) : (
                <div className="py-3 px-3.5 text-center bg-slate-50 rounded-md border border-slate-200/80">
                  <p className="text-xs text-slate-500 font-normal">
                    No bank confirmation document found in database for this case.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* SECTION 6: PAYMENT / COMMISSION DETAILS (Collapsible Section) */}
          <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 shadow-2xs">
            <button
              type="button"
              onClick={() => setIsPaymentDetailsExpanded(!isPaymentDetailsExpanded)}
              className="w-full flex items-center justify-between border-b border-slate-200/80 pb-2 sm:pb-2.5 cursor-pointer select-none text-left"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm">💳</span>
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Payment & Commission Details
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 font-medium">
                  {isPaymentDetailsExpanded ? "Collapse" : "Expand"}
                </span>
                <svg
                  className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${isPaymentDetailsExpanded ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </button>

            {isPaymentDetailsExpanded && (
              <div className="pt-1 animate-fadeIn">
                {paymentData.isLoading ? (
                  <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-400">
                    <span>Fetching payment details...</span>
                  </div>
                ) : paymentData.payment ? (
                  <div className="space-y-3.5 pt-1">
                    {/* Leg 1: Master DSA Commission */}
                    <div className="bg-slate-50/80 rounded-lg p-3.5 border border-slate-200/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs">💼</span>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                            Master DSA Commission
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            {effectiveSubDsa && paymentData.payment.dsa_override_percentage !== null && paymentData.payment.dsa_override_percentage !== undefined
                              ? `${paymentData.payment.dsa_override_percentage}% Net DSA`
                              : `${paymentData.payment.payment_percentage || 0.9}% Payout`}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {isAccepted ? "PAID" : "ELIGIBLE"}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white p-2.5 rounded border border-slate-200/70">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Payment Option</span>
                          <span className="font-semibold text-slate-900 text-xs block truncate">
                            {formatPaymentOptionLabel(paymentData.payment.payment_option)}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">DSA Commission Rate</span>
                          <span className="font-medium text-slate-900 text-xs tabular-nums block truncate">
                            {effectiveSubDsa && paymentData.payment.dsa_override_percentage !== null && paymentData.payment.dsa_override_percentage !== undefined
                              ? `${paymentData.payment.dsa_override_percentage}% (Override)`
                              : paymentData.payment.payment_percentage
                              ? `${paymentData.payment.payment_percentage}%`
                              : "N/A"}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Disbursed Amount</span>
                          <span className="font-medium text-slate-900 text-xs tabular-nums block truncate">
                            {formatCurrency(paymentData.payment.loan_amount || effectiveDisbursedAmount)}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">
                            {effectiveSubDsa ? "Net DSA Payout" : "DSA Payout Amount"}
                          </span>
                          <span className="font-bold text-emerald-700 text-xs tabular-nums block truncate">
                            {effectiveSubDsa && paymentData.payment.dsa_override_amount !== null && paymentData.payment.dsa_override_amount !== undefined
                              ? formatCurrency(paymentData.payment.dsa_override_amount)
                              : formatCurrency(paymentData.payment.payment_amount)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Leg 2: Sub-DSA Commission (If Sub-DSA involved) */}
                    {effectiveSubDsa && (
                      <div className="bg-indigo-50/50 rounded-lg p-3.5 border border-indigo-200/80 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs">🔗</span>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-950">
                              Sub-DSA Commission ({effectiveSubDsa.name || "Referral Partner"})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {paymentData.payment.sub_dsa_percentage !== null && paymentData.payment.sub_dsa_percentage !== undefined && (
                              <span className="text-[10px] font-semibold text-indigo-700 bg-white border border-indigo-200 px-2 py-0.5 rounded">
                                {paymentData.payment.sub_dsa_percentage}% Split Rate
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
                                paymentData.payment.sub_dsa_payout_status === "PAID" || isAccepted
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : "bg-amber-100 text-amber-800 border-amber-300"
                              }`}
                            >
                              {paymentData.payment.sub_dsa_payout_status === "PAID" || isAccepted ? "PAID" : "PENDING"}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white p-2.5 rounded border border-indigo-100">
                          <div className="min-w-0">
                            <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sub-DSA Partner</span>
                            <span className="font-semibold text-indigo-950 text-xs block truncate">
                              {effectiveSubDsa.name || "N/A"}
                            </span>
                            {effectiveSubDsa.dsa_code && (
                              <span className="text-[10px] font-mono text-indigo-600 block">
                                {effectiveSubDsa.dsa_code}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sub-DSA Rate</span>
                            <span className="font-semibold text-indigo-900 text-xs tabular-nums block truncate">
                              {paymentData.payment.sub_dsa_percentage !== null && paymentData.payment.sub_dsa_percentage !== undefined
                                ? `${paymentData.payment.sub_dsa_percentage}%`
                                : "—"}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Payout Status</span>
                            <span className="font-semibold text-slate-800 text-xs block truncate">
                              {paymentData.payment.sub_dsa_payout_status === "PAID" || isAccepted
                                ? "Auto-Paid on Acceptance"
                                : "Pending Approval"}
                            </span>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-[11px] font-medium text-slate-500 mb-0.5 truncate">Sub-DSA Payout</span>
                            <span className="font-bold text-indigo-700 text-xs tabular-nums block truncate">
                              {paymentData.payment.sub_dsa_amount !== null && paymentData.payment.sub_dsa_amount !== undefined
                                ? formatCurrency(paymentData.payment.sub_dsa_amount)
                                : "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-4 text-center bg-slate-50 rounded-md border border-slate-200/80">
                    <p className="text-xs text-slate-500 font-normal">
                      No payment / commission details submitted for this case.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION 7: SM & ASM DETAILS (Collapsible Section) */}
          <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 shadow-2xs">
            <button
              type="button"
              onClick={() => setIsExtendedDetailsExpanded(!isExtendedDetailsExpanded)}
              className="w-full flex items-center justify-between border-b border-slate-200/80 pb-2 sm:pb-2.5 cursor-pointer select-none text-left"
            >
              <div className="flex items-center gap-2">
                <span className="text-sm">👥</span>
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Sales Manager (SM) & Area Sales Manager (ASM) Details
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 font-medium">
                  {isExtendedDetailsExpanded ? "Collapse" : "Expand"}
                </span>
                <svg
                  className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${isExtendedDetailsExpanded ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </button>

            {isExtendedDetailsExpanded && (
              <div className="pt-1 animate-fadeIn">
                {smAsmData.isLoading ? (
                  <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-400">
                    <span>Fetching SM & ASM details...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 text-xs">
                    {/* SM Details */}
                    <div className="bg-slate-50 p-3 sm:p-3.5 rounded-md border border-slate-200/80 space-y-2">
                      <span className="font-semibold text-slate-900 text-xs block border-b border-slate-200/80 pb-1">
                        Sales Manager (SM)
                      </span>

                      {smAsmData.sm ? (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div className="min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Name</span>
                            <span className="font-semibold text-slate-900 text-xs block truncate">{smAsmData.sm.name || "N/A"}</span>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Mobile</span>
                            <span className="font-medium text-slate-900 text-xs tabular-nums block truncate">{smAsmData.sm.mobile_number || "N/A"}</span>
                          </div>
                          <div className="col-span-2 min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Email</span>
                            <span className="font-medium text-slate-700 text-xs block truncate">{smAsmData.sm.email || "N/A"}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-slate-400 italic py-1 text-center text-xs font-normal">
                          No SM details recorded for this case.
                        </p>
                      )}
                    </div>

                    {/* ASM Details */}
                    <div className="bg-slate-50 p-3 sm:p-3.5 rounded-md border border-slate-200/80 space-y-2">
                      <span className="font-semibold text-slate-900 text-xs block border-b border-slate-200/80 pb-1">
                        Area Sales Manager (ASM)
                      </span>

                      {smAsmData.asm ? (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div className="min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Name</span>
                            <span className="font-semibold text-slate-900 text-xs block truncate">{smAsmData.asm.name || "N/A"}</span>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Mobile</span>
                            <span className="font-medium text-slate-900 text-xs tabular-nums block truncate">{smAsmData.asm.mobile_number || "N/A"}</span>
                          </div>
                          <div className="col-span-2 min-w-0">
                            <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 mb-0.5 truncate">Email</span>
                            <span className="font-medium text-slate-700 text-xs block truncate">{smAsmData.asm.email || "N/A"}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-slate-400 italic py-1 text-center text-xs font-normal">
                          No ASM details recorded for this case.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Fixed Sticky Bottom Action Footer */}
        {(isSubmitted || isAccepted || isRejected) && (
          <div className="px-4 sm:px-6 py-2.5 sm:py-3 border-t border-slate-200/80 bg-slate-50/50 shrink-0 sticky bottom-0 z-10">
            {isSubmitted ? (
              <>
                {/* Mobile warning text (stacked lines) */}
                <div className="sm:hidden w-full text-center mb-2 leading-tight">
                  {isApprovalAllowed ? (
                    <>
                      <p className="text-[11px] font-semibold text-emerald-700">
                        Ready to approve application
                      </p>
                      <p className="text-[10px] font-medium text-emerald-600 mt-0.5">
                        (All {totalAllDocs} documents verified & Bank PDF uploaded ✓)
                      </p>
                    </>
                  ) : !allDocsVerified && !hasBankPdf ? (
                    <>
                      <p className="text-[11px] font-medium text-amber-700">
                        Verify all {totalAllDocs} documents & upload Bank PDF to approve
                      </p>
                      <p className="text-[10px] font-semibold text-amber-600 mt-0.5">
                        ({verifiedCount} of {totalAllDocs} verified)
                      </p>
                    </>
                  ) : allDocsVerified && !hasBankPdf ? (
                    <>
                      <p className="text-[11px] font-medium text-amber-700">
                        Upload Bank Approval PDF in document section to approve
                      </p>
                      <p className="text-[10px] font-semibold text-amber-600 mt-0.5">
                        ({verifiedCount} of {totalAllDocs} verified • PDF pending)
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[11px] font-medium text-amber-700">
                        Verify remaining documents to approve
                      </p>
                      <p className="text-[10px] font-semibold text-amber-600 mt-0.5">
                        ({verifiedCount} of {totalAllDocs} verified • PDF uploaded ✓)
                      </p>
                    </>
                  )}
                </div>

                {/* Mobile Footer Buttons (no Close button) */}
                <div className="w-full sm:hidden flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRejectError("");
                      setRejectionReason("");
                      setShowRejectConfirm(true);
                    }}
                    className="flex-1 py-1.5 rounded-md bg-white hover:bg-red-50 text-red-600 font-medium text-xs border border-slate-200/80 hover:border-red-200 transition-colors cursor-pointer text-center"
                  >
                    Reject
                  </button>

                  <button
                    type="button"
                    disabled={!isApprovalAllowed}
                    onClick={() => {
                      if (!isApprovalAllowed) return;
                      setAcceptError("");
                      setShowAcceptConfirm(true);
                    }}
                    className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-colors text-center ${
                      isApprovalAllowed
                        ? "btn-primary cursor-pointer text-white shadow-2xs"
                        : "bg-slate-100 text-slate-400 border border-slate-200/80 cursor-not-allowed"
                    }`}
                  >
                    Accept & Approve
                  </button>
                </div>

                {/* Desktop Footer: Stacked Status Line & Action Buttons */}
                <div className="hidden sm:flex w-full items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight">
                    {isApprovalAllowed ? (
                      <>
                        <span className="text-[11px] font-semibold text-emerald-700 truncate">
                          Ready to approve application
                        </span>
                        <span className="text-[10px] font-medium text-emerald-600 truncate mt-0.5">
                          (All {totalAllDocs} documents verified & Bank PDF uploaded ✓)
                        </span>
                      </>
                    ) : !allDocsVerified && !hasBankPdf ? (
                      <>
                        <span className="text-[11px] font-medium text-amber-700 truncate">
                          Verify all {totalAllDocs} documents & upload Bank PDF to approve
                        </span>
                        <span className="text-[10px] font-semibold text-amber-600 truncate mt-0.5">
                          ({verifiedCount} of {totalAllDocs} verified)
                        </span>
                      </>
                    ) : allDocsVerified && !hasBankPdf ? (
                      <>
                        <span className="text-[11px] font-medium text-amber-700 truncate">
                          Upload Bank Approval PDF in document section to approve
                        </span>
                        <span className="text-[10px] font-semibold text-amber-600 truncate mt-0.5">
                          ({verifiedCount} of {totalAllDocs} verified • PDF pending)
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] font-medium text-amber-700 truncate">
                          Verify remaining documents to approve
                        </span>
                        <span className="text-[10px] font-semibold text-amber-600 truncate mt-0.5">
                          ({verifiedCount} of {totalAllDocs} verified • PDF uploaded ✓)
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRejectError("");
                        setRejectionReason("");
                        setShowRejectConfirm(true);
                      }}
                      className="px-3.5 py-1.5 rounded-md bg-white hover:bg-red-50 text-red-600 font-medium text-xs border border-slate-200/80 hover:border-red-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Reject Application
                    </button>

                    <button
                      type="button"
                      disabled={!isApprovalAllowed}
                      onClick={() => {
                        if (!isApprovalAllowed) return;
                        setAcceptError("");
                        setShowAcceptConfirm(true);
                      }}
                      className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                        isApprovalAllowed
                          ? "btn-primary cursor-pointer text-white shadow-2xs"
                          : "bg-slate-100 text-slate-400 border border-slate-200/80 cursor-not-allowed"
                      }`}
                    >
                      Accept & Approve
                    </button>
                  </div>
                </div>
              </>
            ) : isAccepted ? (
              <div className="w-full inline-flex items-center justify-center sm:justify-start gap-2 px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-medium">
                <span className="w-4 h-4 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center text-[10px] font-bold shrink-0">✓</span>
                <span>This application has already been approved.</span>
              </div>
            ) : isRejected ? (
              <div className="w-full inline-flex items-center justify-center sm:justify-start gap-2 px-3 py-1.5 rounded-md bg-red-50 text-red-700 border border-red-200/80 text-xs font-medium">
                <span className="w-4 h-4 rounded-full bg-red-600 text-white inline-flex items-center justify-center text-[10px] font-bold shrink-0">✕</span>
                <span>This application has been rejected.</span>
              </div>
            ) : null}
          </div>
        )}

        {/* TRANCHE DISBURSAL / SETTLEMENT PANEL (Full Drawer Height & Width) */}
        {showTrancheModal && (
          <div className="absolute inset-0 z-40 bg-white flex flex-col h-full w-full animate-fadeIn overflow-hidden">
            {/* Header (Sticky Top) */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 bg-white flex items-center justify-between shrink-0 sticky top-0 z-10 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowTrancheModal(false)}
                  className="p-1.5 -ml-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                  title="Back to Customer Application Overview"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                      Disbursement Settlement &amp; Tranches
                    </h3>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-[#B063FF] border border-purple-200/80 shrink-0">
                      ⚖️ Settlement
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal truncate mt-0.5">
                    <span className="font-semibold text-slate-800">{loan_case?.customer_name || "Applicant"}</span>
                    {" · "}
                    <span>Sanction: <strong className="text-slate-800">{formatCurrency(effectiveSanctionAmount)}</strong></span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowTrancheModal(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer text-sm shrink-0"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Form wrapping scrollable body and sticky footer */}
            <form onSubmit={handleTrancheSubmit} className="flex flex-col flex-1 overflow-hidden">
              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 bg-[#F8FAFC] custom-scrollbar">
                {/* 3-Stat KPI Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
                    <div className="flex items-center justify-between text-slate-500 mb-1">
                      <span className="text-[11px] font-medium uppercase tracking-wider">Sanctioned</span>
                      <span className="text-xs">📜</span>
                    </div>
                    <span className="text-base sm:text-lg font-bold text-slate-900 block tabular-nums">
                      {formatCurrency(effectiveSanctionAmount)}
                    </span>
                    <span className="text-[10px] text-slate-400 font-normal mt-0.5 block">Approved Limit</span>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-emerald-200/80 shadow-2xs">
                    <div className="flex items-center justify-between text-emerald-600 mb-1">
                      <span className="text-[11px] font-medium uppercase tracking-wider">Disbursed</span>
                      <span className="text-xs">💸</span>
                    </div>
                    <span className="text-base sm:text-lg font-bold text-emerald-700 block tabular-nums">
                      {formatCurrency(effectiveCurrentDisbursed)}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-semibold mt-0.5 block">
                      {Math.min(100, Math.round((effectiveCurrentDisbursed / (effectiveSanctionAmount || 1)) * 100))}% of Sanctioned
                    </span>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-amber-200/80 shadow-2xs">
                    <div className="flex items-center justify-between text-amber-600 mb-1">
                      <span className="text-[11px] font-medium uppercase tracking-wider">Pending</span>
                      <span className="text-xs">⏳</span>
                    </div>
                    <span className="text-base sm:text-lg font-bold text-amber-700 block tabular-nums">
                      {formatCurrency(effectivePendingDisbursal)}
                    </span>
                    <span className="text-[10px] text-amber-600 font-semibold mt-0.5 block">
                      {effectivePendingDisbursal > 0 ? "Remaining to Disburse" : "Fully Settled ✓"}
                    </span>
                  </div>
                </div>

                {/* Progress Bar Container */}
                <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Disbursal Progress</span>
                    <span className="font-mono font-bold text-purple-700 text-xs">
                      {Math.min(100, Math.round((effectiveCurrentDisbursed / (effectiveSanctionAmount || 1)) * 100))}% Complete
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 via-emerald-600 to-[#B063FF] rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((effectiveCurrentDisbursed / (effectiveSanctionAmount || 1)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>₹0</span>
                    <span>Goal: {formatCurrency(effectiveSanctionAmount)}</span>
                  </div>
                </div>

                {/* Form Section to Record Next Tranche */}
                {effectivePendingDisbursal > 0 ? (
                  <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">✍️</span>
                        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Record Tranche #{tranchesList.length + 1}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTrancheAmountInput(String(effectivePendingDisbursal))}
                        className="text-xs text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200/80 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer"
                        title="Auto-fill with remaining pending balance"
                      >
                        ⚡ Disburse Full Balance ({formatCurrency(effectivePendingDisbursal)})
                      </button>
                    </div>

                    {trancheError && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                        <span className="shrink-0 text-sm">⚠️</span>
                        <span>{trancheError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tranche Amount (₹) <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">
                            ₹
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="1"
                            max={effectivePendingDisbursal}
                            required
                            value={trancheAmountInput}
                            onChange={(e) => setTrancheAmountInput(e.target.value)}
                            placeholder={`Max ${effectivePendingDisbursal}`}
                            className="w-full bg-white border border-slate-200 rounded-lg pl-7 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600 font-mono placeholder:text-slate-400"
                          />
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">
                          Maximum balance: {formatCurrency(effectivePendingDisbursal)}
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Disbursal Date <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={trancheDateInput}
                          onChange={(e) => setTrancheDateInput(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                          Date on which tranche was released
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Cheque / UTR Ref <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={50}
                          value={trancheChequeInput}
                          onChange={(e) => setTrancheChequeInput(e.target.value)}
                          placeholder="e.g. UTR-938491823"
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600 font-mono placeholder:text-slate-400"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Remarks / Notes <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={trancheRemarksInput}
                          onChange={(e) => setTrancheRemarksInput(e.target.value)}
                          placeholder="e.g. Foundation stage draw"
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600 placeholder:text-slate-400"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 bg-emerald-50 rounded-xl border border-emerald-200/80 text-center space-y-1.5 shadow-2xs">
                    <span className="text-2xl block">🎉</span>
                    <h4 className="text-sm font-bold text-emerald-900">Loan Fully Disbursed</h4>
                    <p className="text-xs text-emerald-700">
                      The full sanction amount of <strong>{formatCurrency(effectiveSanctionAmount)}</strong> has been disbursed in full. No pending balance remains.
                    </p>
                  </div>
                )}

                {/* Tranches History Card */}
                <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">📋</span>
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Disbursement History ({tranchesList.length} Tranche{tranchesList.length !== 1 ? "s" : ""})
                      </h4>
                    </div>
                    {isLoadingTranches && (
                      <span className="text-[11px] text-purple-600 font-medium animate-pulse">
                        Refreshing...
                      </span>
                    )}
                  </div>

                  {isLoadingTranches ? (
                    <div className="p-6 text-center text-xs text-slate-400 space-y-2">
                      <div className="animate-spin w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full mx-auto" />
                      <p>Loading disbursement tranches...</p>
                    </div>
                  ) : tranchesList.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 space-y-1">
                      <p className="font-medium text-slate-700">No subsequent tranches logged yet.</p>
                      <p className="text-slate-400">The first tranche amount of {formatCurrency(effectiveCurrentDisbursed)} is reflected above.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {tranchesList.map((tranche, idx) => (
                        <div key={tranche.id || idx} className="p-3.5 sm:p-4 flex items-center justify-between text-xs hover:bg-slate-50/60 transition-colors">
                          <div className="space-y-1 min-w-0 pr-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-purple-700 font-mono text-xs bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200/60">
                                Tranche #{tranche.tranche_number || idx + 1}
                              </span>
                              <span className="text-slate-500 text-xs tabular-nums font-medium">
                                📅 {formatDateOnly(tranche.disbursement_date)}
                              </span>
                            </div>
                            {tranche.remarks && (
                              <p className="text-[11px] text-slate-600 truncate">{tranche.remarks}</p>
                            )}
                            {tranche.cheque_reference && (
                              <p className="text-[10px] text-slate-400 font-mono">
                                Ref / UTR: <strong className="text-slate-700">{tranche.cheque_reference}</strong>
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-bold text-emerald-700 text-sm tabular-nums block">
                              {formatCurrency(tranche.amount)}
                            </span>
                            <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60 font-medium inline-block mt-0.5">
                              Settled ✓
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Dedicated Sticky Bottom Footer */}
              <div className="px-4 sm:px-6 py-3 border-t border-slate-200/80 bg-white flex items-center justify-between shrink-0 sticky bottom-0 z-10 shadow-lg">
                <div>
                  {effectivePendingDisbursal > 0 ? (
                    <div className="text-xs">
                      <span className="text-slate-500">Pending: </span>
                      <strong className="text-amber-700 font-mono">{formatCurrency(effectivePendingDisbursal)}</strong>
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                      <span>✓</span>
                      <span>Settled 100%</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowTrancheModal(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  {effectivePendingDisbursal > 0 && (
                    <button
                      type="submit"
                      disabled={isSavingTranche || !trancheAmountInput || Number(trancheAmountInput) <= 0}
                      className="px-5 py-2 rounded-lg text-white font-semibold text-xs bg-[#B063FF] hover:bg-[#9E4BE8] transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-sm active:scale-95"
                    >
                      {isSavingTranche ? (
                        <>
                          <svg className="animate-spin w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          <span>Saving Tranche...</span>
                        </>
                      ) : (
                        <span>Save Tranche Disbursal</span>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* REJECT APPLICATION CONFIRMATION MODAL */}
      {showRejectConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-lg border border-slate-200/80 shadow-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-200/80 pb-3">
              <div className="w-8 h-8 rounded-md bg-red-50 text-red-600 border border-red-200/80 flex items-center justify-center text-sm font-semibold shrink-0">
                ⚠️
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirm Application Rejection
                </h3>
                <p className="text-xs text-slate-500 font-normal">
                  Customer Loan Case • {loan_case?.customer_name || "Applicant"}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed font-normal">
              Are you sure you want to reject this customer loan case? This action will mark the case as <strong className="text-slate-900 font-semibold">REJECTED</strong>.
            </p>

            {rejectError && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200/80 text-red-700 text-xs flex items-center gap-2">
                <span>⚠️ {rejectError}</span>
              </div>
            )}

            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Rejection Reason <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Enter reason for rejection (minimum 5 characters)..."
                  className="w-full bg-white border border-slate-200 rounded-md p-2.5 text-xs text-slate-900 focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-colors resize-none"
                />
                <div className="flex justify-between items-center mt-1 text-[11px] text-slate-400 font-normal">
                  <span>Minimum 5 characters required</span>
                  <span className="tabular-nums">{rejectionReason.trim().length}/500</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80">
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={() => setShowRejectConfirm(false)}
                  className="px-3.5 py-1.5 rounded-md border border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRejecting || rejectionReason.trim().length < 5}
                  className={`px-4 py-1.5 rounded-md text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${isRejecting || rejectionReason.trim().length < 5
                    ? "bg-red-300 cursor-not-allowed"
                    : "bg-red-600 hover:bg-red-700"
                    }`}
                >
                  {isRejecting ? (
                    <>
                      <svg className="animate-spin w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      <span>Rejecting...</span>
                    </>
                  ) : (
                    <span>Confirm Rejection</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM ACCEPT APPLICATION MODAL */}
      {showAcceptConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-lg border border-slate-200/80 shadow-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-200/80 pb-3">
              <div className="w-8 h-8 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center text-sm font-semibold shrink-0">
                ✓
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirm Application Acceptance
                </h3>
                <p className="text-xs text-slate-500 font-normal">
                  Customer Loan Case • {loan_case?.customer_name || "Applicant"}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200/80 text-slate-700 text-xs space-y-1.5 font-normal">
              <p className="font-semibold text-slate-900">
                Acceptance Notice
              </p>
              <p className="leading-relaxed">
                Accepting this loan case will mark it as <strong>ACCEPTED</strong>.
              </p>
            </div>

            {(bankConfirmationPdf || verificationDocData.doc) && (
              <div className="p-2.5 rounded-md bg-purple-50 border border-purple-200/80 text-purple-900 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2 truncate min-w-0">
                  <span className="text-base">🏦</span>
                  <div className="min-w-0">
                    <span className="font-semibold block truncate">
                      {bankConfirmationPdf?.name || verificationDocData.doc?.original_name}
                    </span>
                    <span className="text-[10px] text-purple-600 block">
                      {bankConfirmationPdf
                        ? `Bank Confirmation PDF Attached (${(bankConfirmationPdf.size / 1024).toFixed(0)} KB)`
                        : `Bank Confirmation PDF in Database (${((verificationDocData.doc?.file_size || 0) / 1024).toFixed(0)} KB)`}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] bg-purple-100 text-purple-800 font-semibold px-2 py-0.5 rounded border border-purple-200 shrink-0">Attached ✓</span>
              </div>
            )}

            {acceptError && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200/80 text-red-700 text-xs flex items-center gap-2">
                <span>⚠️ {acceptError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80">
              <button
                type="button"
                disabled={isAccepting}
                onClick={() => setShowAcceptConfirm(false)}
                className="px-3.5 py-1.5 rounded-md border border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAcceptSubmit}
                disabled={isAccepting}
                className="px-4 py-1.5 rounded-md btn-primary text-white font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isAccepting ? (
                  <>
                    <svg className="animate-spin w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span>Accepting...</span>
                  </>
                ) : (
                  <span>Confirm & Accept</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
