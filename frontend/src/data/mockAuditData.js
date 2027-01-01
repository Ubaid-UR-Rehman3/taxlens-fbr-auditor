import { COMPLIANCE_RULES, HS_RULES } from "./catalog";

export const SAMPLE_OPTIONS = [
  { id: "clean", label: "Clean", detail: "A ready-to-submit invoice", tone: "good" },
  { id: "multi-error", label: "Multi-Error", detail: "Tax, unit and ID corrections", tone: "issue" },
  { id: "expired-72h", label: "72h Expired", detail: "Outside the 72-hour window", tone: "time" },
];

export const STAGE_NAMES = ["Intake", "FBR RAG", "Python Auditor", "Structured Output"];

export function getDemoSample(id) {
  const multi = id === "multi-error";
  const expired = id === "expired-72h";
  const now = new Date(Date.now() + (5 - (expired ? 120 : 0)) * 3600000).toISOString().slice(0, 10);
  const source = (ruleId) => COMPLIANCE_RULES.find((rule) => rule.id === ruleId)?.citation;
  const schema = source("FBR_DI_V112_REQUIRED_FIELDS");
  const build = (field, submitted_value, expected_value, status, rule_citation, short_reason_en, short_reason_ur) => ({
    field, submitted_value, expected_value, status, rule_citation, short_reason_en, short_reason_ur,
  });
  const findings = [
    build("invoice_date", now, "Within the 72-hour window", expired ? "CRITICAL" : "PASS", source("FBR_DI_72_HOUR_WINDOW"),
      expired ? "The standard modification window has elapsed." : "Invoice date is within the window.",
      expired ? "ترمیم یا منسوخی کی عام مدت گزر چکی ہے۔" : "انوائس کی تاریخ مقررہ مدت کے اندر ہے۔"),
    build("buyer_ntn_cnic", multi ? "1234512345671" : "12345-1234567-1", "12345-1234567-1", multi ? "CRITICAL" : "PASS",
      source("FBR_CNIC_FORMAT"), multi ? "Use the expected CNIC format." : "Buyer ID matches the expected format.",
      multi ? "شناختی کارڈ کا درست فارمیٹ استعمال کریں۔" : "خریدار کی شناخت کا فارمیٹ درست ہے۔"),
    build("items[0].hs_code", "8504.4090", "8504.4090", "PASS", schema, "The HS code matches the catalogue.", "ایچ ایس کوڈ قواعد کی فہرست سے مطابقت رکھتا ہے۔"),
    build("items[0].uom", multi ? "KG" : "PCS", "PCS", multi ? "WARNING" : "PASS", schema,
      multi ? "Replace the unit with PCS." : "The unit matches the HS rule.", multi ? "اکائی کو PCS سے تبدیل کریں۔" : "پیمائش کی اکائی قاعدے کے مطابق ہے۔"),
    build("items[0].sales_tax_rate", multi ? "12%" : "18%", "18%", multi ? "CRITICAL" : "PASS",
      HS_RULES.find((rule) => rule.id === "8504.4090")?.citation, multi ? "The expected sales tax rate is 18%." : "The tax rate matches the HS rule.",
      multi ? "سیلز ٹیکس کی متوقع شرح 18 فیصد ہے۔" : "سیلز ٹیکس کی شرح قاعدے کے مطابق ہے۔"),
    build("items[0].sales_tax_amount", multi ? "120.00" : "180.00", "180.00", multi ? "CRITICAL" : "PASS", schema,
      multi ? "Tax is short by Rs. 60.00." : "The sales tax amount matches.",
      multi ? "سیلز ٹیکس میں 60 روپے کی کمی ہے۔" : "سیلز ٹیکس کی رقم درست ہے۔"),
  ];

  return {
    sample_id: id,
    overall_status: multi || expired ? "BLOCKED" : "READY",
    findings,
    kpis: {
      total_checks: findings.length,
      errors_found: findings.filter((finding) => finding.status !== "PASS").length,
      critical_issues: findings.filter((finding) => finding.status === "CRITICAL").length,
      tax_difference_rs: multi ? 60 : 0,
    },
    pipeline_stages: STAGE_NAMES.map((stage_name, index) => ({ stage_name, status: "completed", duration_ms: [4, 12, 6, 2][index] })),
    corrected_fbr_json: {
      invoice_number: "DEMO-" + id.toUpperCase(), invoice_date: now, seller_ntn_cnic: "0123456",
      buyer_ntn_cnic: "12345-1234567-1", buyer_name: "TaxLens Sample Buyer", invoice_type: "Sale Invoice",
      sale_type: "Goods at standard rate (default)",
      items: [{ description: "Hybrid solar inverter", hs_code: "8504.4090", uom: "PCS", quantity: 1,
        value_excluding_tax: 1000, sales_tax_rate: 18, sales_tax_amount: 180, total_value: 1180 }],
    },
  };
}
