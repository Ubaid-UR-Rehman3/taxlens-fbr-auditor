function save(name, text, type) {
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type }));
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reportName(result) {
  const invoice = result.corrected_fbr_json;
  const name = String(invoice?.invoice_number ?? invoice?.invoiceNumber ?? "taxlens-audit")
    .replace(/[^a-z0-9_.-]/gi, "-").slice(0, 80);
  return result.demo && !/^demo-/i.test(name) ? "demo-" + name : name;
}

export function saveJson(result) {
  if (result.corrected_fbr_json) {
    save(reportName(result) + "-corrected.json", JSON.stringify(result.corrected_fbr_json, null, 2), "application/json");
  }
}

export function saveCsv(result) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[\t\r\n]|^\s*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const rows = [
    ["Field", "Submitted", "Expected", "Status", "Citation", "Reason (English)", "Reason (Urdu)", "Source"],
    ...(result.findings ?? []).map((finding) => [
      finding.field, finding.submitted_value, finding.expected_value, finding.status, finding.rule_citation ?? finding.citation,
      finding.short_reason_en, finding.short_reason_ur, result.demo ? "Offline sample" : "API",
    ]),
  ];
  save(reportName(result) + "-audit.csv", "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n"), "text/csv");
}
