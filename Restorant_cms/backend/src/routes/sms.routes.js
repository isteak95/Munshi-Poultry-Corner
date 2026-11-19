import { Router } from "express";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";
import {
  getSmsTemplates,
  createSmsTemplate,
  updateSmsTemplate,
  deleteSmsTemplate,
  getSmsConfig,
  updateSmsConfig,
  testSmsApi,
  sendSms,
  getSmsLogs,
  deleteSmsLog,
} from "../controllers/sms.controller.js";

const router = Router();

router.use(verifyJWT);

// Each route checks the action of its Role & Permission column:
//   View -> sms_view | Send -> sms_send | Templates -> sms_templates | API -> sms_api
// (older roles holding sms_add / sms_edit keep working - see the SMS variants in permissionHelper)

// Templates
router.route("/templates")
  .get(checkPermission("sms", "view"), getSmsTemplates)
  .post(checkPermission("sms", "templates"), createSmsTemplate);

router.route("/templates/:id")
  .put(checkPermission("sms", "templates"), updateSmsTemplate)
  .delete(checkPermission("sms", "delete"), deleteSmsTemplate);

// Config (SMS API settings)
router.route("/config")
  .get(checkPermission("sms", "view"), getSmsConfig)
  .put(checkPermission("sms", "api"), updateSmsConfig);

router.route("/test")
  .post(checkPermission("sms", "api"), testSmsApi);

// Send & Logs
router.route("/send")
  .post(checkPermission("sms", "send"), sendSms);

router.route("/logs")
  .get(checkPermission("sms", "view"), getSmsLogs);

router.route("/logs/:id")
  .delete(checkPermission("sms", "delete"), deleteSmsLog);

export default router;
