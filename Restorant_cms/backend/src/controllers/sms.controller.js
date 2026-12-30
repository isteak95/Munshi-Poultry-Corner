import { SmsTemplate, SmsLog } from "../models/sms.model.js";
import { Settings } from "../models/settings.model.js";
import { Customer } from "../models/customer.model.js";
import { Supplier } from "../models/supplier.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

// ============================================================
// HELPER: PLACEHOLDER REPLACEMENT
// ============================================================
export const replaceSmsPlaceholders = (templateText, data = {}) => {
  if (!templateText) return "";
  let text = String(templateText);
  const shopName = data.shop_name || data.company_name || "মুন্সি পোল্ট্রি কর্ণার";
  const customerName = data.customer_name || data.name || "সম্মানিত গ্রাহক";
  const totalDue =
    data.total_due !== undefined
      ? Number(data.total_due).toLocaleString("en-IN")
      : data.due_amount !== undefined
        ? Number(data.due_amount).toLocaleString("en-IN")
        : "0";
  const invoiceCode = data.invoice_code || data.invoice_id || "";
  const invoiceTotal =
    data.invoice_total !== undefined
      ? Number(data.invoice_total).toLocaleString("en-IN")
      : "";
  const paidAmount =
    data.paid_amount !== undefined
      ? Number(data.paid_amount).toLocaleString("en-IN")
      : "0";

  const map = {
    customer_name: customerName,
    name: customerName,
    supplier_name: customerName,
    total_due: totalDue,
    due_amount: totalDue,
    invoice_code: invoiceCode,
    invoice_id: invoiceCode,
    invoice_total: invoiceTotal,
    paid_amount: paidAmount,
    shop_name: shopName,
    company_name: shopName,
  };

  for (const [key, val] of Object.entries(map)) {
    const singleRegex = new RegExp(`\\{${key}\\}`, "gi");
    const doubleRegex = new RegExp(`\\{\\{${key}\\}\\}`, "gi");
    text = text.replace(singleRegex, val).replace(doubleRegex, val);
  }
  return text;
};

// ============================================================
// ALPHA NET SMS GATEWAY HELPER
// ============================================================
const dispatchAlphaNetSms = async ({ cfg, mobile, message }) => {
  if (!cfg.apiKey) {
    throw new Error("Alpha Net API Key is missing");
  }

  const params = new URLSearchParams({
    api_key: cfg.apiKey,
    to: String(mobile).trim(),
    msg: String(message).trim(),
  });

  if (cfg.senderId?.trim()) {
    params.append("sender_id", cfg.senderId.trim());
  }

  const response = await fetch("https://api.sms.net.bd/sendsms", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const result = await response.json();

  if (!response.ok || Number(result?.error) !== 0) {
    throw new Error(
      `Alpha Net Error ${result?.error}: ${result?.msg || `HTTP ${response.status}`}`
    );
  }

  return result;
};


// ============================================================
// SMS TEMPLATES CONTROLLERS
// ============================================================

// GET /api/v1/sms/templates
export const getSmsTemplates = asyncHandler(async (req, res) => {
  const templates = await SmsTemplate.find().sort({ createdAt: 1 });

  // Auto-seeding of default templates removed (clean production handover).

  return res
    .status(200)
    .json(new apiResponse(200, "SMS templates fetched successfully", templates));
});

// POST /api/v1/sms/templates
export const createSmsTemplate = asyncHandler(async (req, res) => {
  const { templateName, content, variables, status = "Active" } = req.body;

  if (!templateName || !content) {
    throw new apiError(400, "Template name and content are required");
  }

  const existing = await SmsTemplate.findOne({
    templateName: templateName.trim(),
  });
  if (existing) {
    throw new apiError(409, "Template with this name already exists");
  }

  const template = await SmsTemplate.create({
    templateName: templateName.trim(),
    content: content.trim(),
    variables:
      Array.isArray(variables) && variables.length > 0
        ? variables
        : ["customer_name", "total_due", "shop_name"],
    status,
    createdBy: req.user ? req.user._id : null,
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Template created successfully", template));
});

// PUT /api/v1/sms/templates/:id
export const updateSmsTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { templateName, content, variables, status } = req.body;

  const template = await SmsTemplate.findById(id);
  if (!template) {
    throw new apiError(404, "SMS template not found");
  }

  if (templateName !== undefined) template.templateName = templateName.trim();
  if (content !== undefined) template.content = content.trim();
  if (variables !== undefined && Array.isArray(variables))
    template.variables = variables;
  if (status !== undefined) template.status = status;

  await template.save();
  return res
    .status(200)
    .json(new apiResponse(200, "Template updated successfully", template));
});

// DELETE /api/v1/sms/templates/:id
export const deleteSmsTemplate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const template = await SmsTemplate.findByIdAndDelete(id);
  if (!template) {
    throw new apiError(404, "SMS template not found");
  }
  await logDeletion(req, "SMS Template", template);
  return res
    .status(200)
    .json(new apiResponse(200, "SMS template deleted successfully", null));
});

// ============================================================
// SMS CONFIGURATION CONTROLLERS
// ============================================================

// GET /api/v1/sms/config
export const getSmsConfig = asyncHandler(async (req, res) => {
  let settings = await Settings.findOne();
  if (!settings) {
    settings = await Settings.create({});
  }

  // Ensure defaults exist
  const cfg = settings.smsConfig || {};
  const enrichedConfig = {
    activeProvider: cfg.activeProvider || "BulkSMSBD",
    apiKey: cfg.apiKey || "",
    senderId: cfg.senderId || "",
    apiUrl: cfg.apiUrl || cfg.httpGateway?.url || "https://api.bulksmsbd.net/smsapi",
    isSimulation: cfg.isSimulation !== false,
    isActive: cfg.isActive !== false,
    httpGateway: cfg.httpGateway || {
      url: "https://api.bulksmsbd.net/smsapi",
      method: "POST",
      mobileParam: "number",
      messageParam: "message",
      customParams: "",
    },
    twilio: cfg.twilio || {
      accountSid: "",
      authToken: "",
      fromNumber: "",
    },
  };

  return res
    .status(200)
    .json(new apiResponse(200, "SMS configuration fetched", enrichedConfig));
});

// PUT /api/v1/sms/config
export const updateSmsConfig = asyncHandler(async (req, res) => {
  const {
    activeProvider,
    apiKey,
    senderId,
    apiUrl,
    isSimulation,
    isActive,
    httpGateway,
    twilio,
  } = req.body;

  let settings = await Settings.findOne();
  if (!settings) {
    settings = await Settings.create({});
  }

  if (!settings.smsConfig) settings.smsConfig = {};

  if (activeProvider !== undefined)
    settings.smsConfig.activeProvider = activeProvider;
  if (apiKey !== undefined) settings.smsConfig.apiKey = apiKey;
  if (senderId !== undefined) settings.smsConfig.senderId = senderId;
  if (apiUrl !== undefined) settings.smsConfig.apiUrl = apiUrl;
  if (isSimulation !== undefined)
    settings.smsConfig.isSimulation = Boolean(isSimulation);
  if (isActive !== undefined)
    settings.smsConfig.isActive = Boolean(isActive);

  if (httpGateway !== undefined) {
    settings.smsConfig.httpGateway = {
      ...settings.smsConfig.httpGateway,
      ...httpGateway,
    };
  }
  if (twilio !== undefined) {
    settings.smsConfig.twilio = {
      ...settings.smsConfig.twilio,
      ...twilio,
    };
  }

  settings.updatedBy = req.user ? req.user._id : null;
  await settings.save();

  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        "SMS configuration updated successfully",
        settings.smsConfig
      )
    );
});


export const testSmsApi = asyncHandler(async (req, res) => {
  const { mobile, message } = req.body;

  if (!mobile || !String(mobile).trim()) {
    throw new apiError(400, "Test mobile number is required");
  }

  const settings = await Settings.findOne();
  const cfg = settings?.smsConfig || {};
  const provider = cfg.activeProvider || "BulkSMSBD";

  const isSim = cfg.isSimulation !== false || !cfg.apiKey;

  const testMsg =
    message && String(message).trim()
      ? String(message).trim()
      : "টেস্ট মেসেজ: আপনার দোকানের SMS গেটওয়ে পরীক্ষা করা হচ্ছে।";

  let status = "Simulated (Logged)";
  let gatewayResponse = null;
  let errorMessage = "";

  if (!isSim && provider === "AlphaSMS") {
    try {
      gatewayResponse = await dispatchAlphaNetSms({
        cfg,
        mobile,
        message: testMsg,
      });
      status = "Sent";
    } catch (error) {
      status = "Failed";
      errorMessage = error.message;
    }
  }

  const log = await SmsLog.create({
    recipientType: "Custom",
    recipientName: "Gateway Test",
    mobile: String(mobile).trim(),
    message: testMsg,
    provider,
    status,
    sentAt: new Date(),
    businessType: "both",
    createdBy: req.user ? req.user._id : null,
  });

  return res.status(status === "Failed" ? 502 : 200).json(
    new apiResponse(
      status === "Failed" ? 502 : 200,
      errorMessage || "Test SMS executed successfully",
      {
        status,
        provider,
        gatewayResponse,
        error: errorMessage,
        log,
      }
    )
  );
});


// ============================================================
// SEND SMS & SMS LOGS CONTROLLERS
// ============================================================


export const sendSms = asyncHandler(async (req, res) => {
  const {
    recipientType = "Custom",
    recipientId,
    recipientName = "",
    mobile,
    message,
    businessType = req.businessLocked ? req.businessType : "poultry",
    recipients = [],
    templateContent,
  } = req.body;

  const settings = await Settings.findOne();
  const cfg = settings?.smsConfig || {};
  const provider = cfg.activeProvider || "BulkSMSBD";
  const shopName =
    settings?.shopName ||
    settings?.generalSettings?.companyName ||
    "মুন্সি পোল্ট্রি কর্ণার";

  const isSim = cfg.isSimulation !== false || !cfg.apiKey;

  const sendOneSms = async (rMobile, finalMsg) => {
    if (isSim) return "Simulated (Logged)";

    if (provider === "AlphaSMS") {
      await dispatchAlphaNetSms({
        cfg,
        mobile: rMobile,
        message: finalMsg,
      });
      return "Sent";
    }

    return "Failed";
  };

  // Case 1: Bulk Recipients
  if (Array.isArray(recipients) && recipients.length > 0) {
    const createdLogs = [];
    let sentCount = 0;
    let failedCount = 0;

    for (const r of recipients) {
      const rMobile = r.mobile ? String(r.mobile).trim() : "";
      if (!rMobile) continue;

      const rName = r.name || r.customerName || r.recipientName || "গ্রাহক";
      const rDue =
        r.totalDue !== undefined
          ? r.totalDue
          : (Number(r.salesDue) || 0) + (Number(r.openingBalance) || 0);

      const rawText = r.message || message || templateContent || "";
      const finalMsg = replaceSmsPlaceholders(rawText, {
        customer_name: rName,
        total_due: rDue,
        shop_name: shopName,
        ...r,
      });

      let status = "Failed";
      let errorMessage = "";

      try {
        status = await sendOneSms(rMobile, finalMsg);
        if (status === "Sent") sentCount++;
      } catch (error) {
        errorMessage = error.message;
        failedCount++;
      }

      if (status === "Failed") failedCount++;

      const log = await SmsLog.create({
        recipientType: r.recipientType || recipientType || "Customer",
        recipientId: r._id || r.id || r.recipientId || null,
        recipientName: rName,
        mobile: rMobile,
        message: finalMsg,
        provider,
        status,
        sentAt: new Date(),
        businessType: r.businessType || businessType || "poultry",
        createdBy: req.user ? req.user._id : null,
      });

      createdLogs.push({ log, error: errorMessage });
    }

    return res.status(200).json(
      new apiResponse(200, "Bulk SMS processing completed", {
        count: createdLogs.length,
        sentCount,
        failedCount,
        status: isSim ? "Simulated (Logged)" : "Completed",
        provider,
        logs: createdLogs,
      })
    );
  }

  // Case 2: Single Recipient
  if (!mobile || !String(mobile).trim()) {
    throw new apiError(400, "Recipient mobile number is required");
  }

  if (!message || !String(message).trim()) {
    throw new apiError(400, "SMS message text is required");
  }

  let finalRecipientName = (recipientName || "").trim();
  let liveDue = 0;

  if (recipientId) {
    if (recipientType === "Customer") {
      const c = await Customer.findById(recipientId);
      if (c) {
        finalRecipientName = c.customerName || c.name || finalRecipientName;
        liveDue = (c.salesDue || 0) + (c.openingBalance || 0);
      }
    } else if (recipientType === "Supplier") {
      const s = await Supplier.findById(recipientId);
      if (s) {
        finalRecipientName = s.supplierName || s.name || finalRecipientName;
        liveDue = (s.purchaseDue || 0) + (s.openingBalance || 0);
      }
    }
  }

  const finalMsg = replaceSmsPlaceholders(message.trim(), {
    customer_name: finalRecipientName || "গ্রাহক",
    total_due: liveDue,
    shop_name: shopName,
  });

  let status = "Failed";
  let errorMessage = "";

  try {
    status = await sendOneSms(String(mobile).trim(), finalMsg);
  } catch (error) {
    errorMessage = error.message;
  }

  const smsLog = await SmsLog.create({
    recipientType,
    recipientId: recipientId || null,
    recipientName: finalRecipientName || "Valued Contact",
    mobile: String(mobile).trim(),
    message: finalMsg,
    provider,
    status,
    sentAt: new Date(),
    businessType,
    createdBy: req.user ? req.user._id : null,
  });

  return res.status(status === "Failed" ? 502 : 200).json(
    new apiResponse(
      status === "Failed" ? 502 : 200,
      errorMessage || "SMS processing completed",
      {
        smsLog,
        status,
        provider,
        error: errorMessage,
      }
    )
  );
});


// GET /api/v1/sms/logs
export const getSmsLogs = asyncHandler(async (req, res) => {
  const { businessType, recipientType, search, limit = 100 } = req.query;
  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (recipientType && recipientType !== "all") {
    query.recipientType = recipientType;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [
      { mobile: searchRegex },
      { recipientName: searchRegex },
      { message: searchRegex },
    ];
  }

  const logs = await SmsLog.find(query)
    .populate("createdBy", "name email")
    .sort({ sentAt: -1 })
    .limit(Number(limit));

  return res
    .status(200)
    .json(new apiResponse(200, "SMS logs fetched successfully", logs));
});

// DELETE /api/v1/sms/logs/:id
export const deleteSmsLog = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (id === "all") {
    await logDeletion(req, "SMS Log", { count: await SmsLog.countDocuments({}) }, { title: "All SMS logs cleared" });
    await SmsLog.deleteMany({});
    return res
      .status(200)
      .json(new apiResponse(200, "All SMS logs deleted successfully", null));
  }
  const log = await SmsLog.findByIdAndDelete(id);
  if (!log) {
    throw new apiError(404, "SMS log not found");
  }
  await logDeletion(req, "SMS Log", log);
  return res
    .status(200)
    .json(new apiResponse(200, "SMS log deleted successfully", null));
});
