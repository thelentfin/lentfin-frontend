const RAW_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NEXT_PUBLIC_BACKEND_URL &&
  /^https?:\/\//i.test(process.env.NEXT_PUBLIC_BACKEND_URL)
    ? process.env.NEXT_PUBLIC_BACKEND_URL
    : "http://localhost:5000");

const PAYOUTS_BASE = `${RAW_BASE.replace(/\/api\/?$/, "").replace(/\/+$/, "")}/api/payouts`;

function getAuthHeaders(isMultipart = false) {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") || "" : "";
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isMultipart) headers["Content-Type"] = "application/json";
  return headers;
}

async function handleJsonResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.status === false) {
    throw new Error(data?.message || `Request failed (${res.status})`);
  }
  return data;
}

export const payoutApiService = {
  async getPermissions() {
    const res = await fetch(`${PAYOUTS_BASE}/permissions`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getSummary() {
    const res = await fetch(`${PAYOUTS_BASE}/summary`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getCaseStatuses() {
    const res = await fetch(`${PAYOUTS_BASE}/case-statuses`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getByCase(caseId) {
    const res = await fetch(`${PAYOUTS_BASE}/by-case/${caseId}`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getEligibleSettlements(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const res = await fetch(`${PAYOUTS_BASE}/eligible-settlements?${qs.toString()}`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async listPayouts(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const res = await fetch(`${PAYOUTS_BASE}?${qs.toString()}`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getPayoutDetail(payoutType, id) {
    const typeSlug = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    const res = await fetch(`${PAYOUTS_BASE}/${typeSlug}/${id}`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async createPayout(payoutType, payload, file = null) {
    const endpoint = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    let body;
    let isMultipart = false;

    if (file) {
      isMultipart = true;
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") fd.append(k, String(v));
      });
      fd.append("paymentProof", file);
      body = fd;
    } else {
      body = JSON.stringify(payload);
    }

    const res = await fetch(`${PAYOUTS_BASE}/${endpoint}`, {
      method: "POST",
      headers: getAuthHeaders(isMultipart),
      body,
    });
    return handleJsonResponse(res);
  },

  async bulkCreatePayouts(payload) {
    const res = await fetch(`${PAYOUTS_BASE}/bulk-create`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJsonResponse(res);
  },

  async updatePayout(payoutType, id, payload) {
    const typeSlug = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    const res = await fetch(`${PAYOUTS_BASE}/${typeSlug}/${id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleJsonResponse(res);
  },

  async addPaymentEntry(payoutType, id, payload, file = null) {
    const typeSlug = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    let body;
    let isMultipart = false;

    if (file) {
      isMultipart = true;
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") fd.append(k, String(v));
      });
      fd.append("paymentProof", file);
      body = fd;
    } else {
      body = JSON.stringify(payload);
    }

    const res = await fetch(`${PAYOUTS_BASE}/${typeSlug}/${id}/payments`, {
      method: "POST",
      headers: getAuthHeaders(isMultipart),
      body,
    });
    return handleJsonResponse(res);
  },

  async getPaymentHistory(payoutType, id) {
    const typeSlug = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    const res = await fetch(`${PAYOUTS_BASE}/${typeSlug}/${id}/payments`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async reversePaymentEntry(paymentId, reason) {
    const res = await fetch(`${PAYOUTS_BASE}/payments/${paymentId}/reverse`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ reason }),
    });
    return handleJsonResponse(res);
  },

  async getPayoutVoucher(payoutType, id) {
    const typeSlug = payoutType === "SUB_DSA" ? "sub-dsa" : "dsa";
    const res = await fetch(`${PAYOUTS_BASE}/${typeSlug}/${id}/receipt`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getIndividualPaymentReceipt(paymentId) {
    const res = await fetch(`${PAYOUTS_BASE}/payments/${paymentId}/receipt`, {
      headers: getAuthHeaders(),
    });
    return handleJsonResponse(res);
  },

  async getBulkPdfVouchers(items) {
    const res = await fetch(`${PAYOUTS_BASE}/bulk-pdf`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ items }),
    });
    return handleJsonResponse(res);
  },
};

export const PAYMENT_MODES = [
  "NEFT",
  "RTGS",
  "IMPS",
  "UPI",
  "Bank Transfer",
  "Cheque",
  "Cash",
  "Other",
];

export function formatINR(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return "₹0";
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDisplayDate(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
