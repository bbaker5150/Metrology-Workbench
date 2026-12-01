import { pfaPassesAtDisplayedPrecision } from "./risk8/riskEngine8";

export const decisionRiskLimit = (requiredPfa) => {
  const limit = Number(requiredPfa);
  return requiredPfa != null && requiredPfa !== "" && Number.isFinite(limit) && limit >= 0 ? limit : 2;
};

export const PFR_ATTENTION_THRESHOLD = 15;

// PFA uses the session requirement and Risk 8's displayed-precision rule.
// False rejection has its own attention threshold, independent of Required PFA.
export const decisionRiskStatus = (value, requiredPfa, metric = "pfa") => {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "neutral";
  const numeric = Number(value);
  const limit = metric === "pfr" ? PFR_ATTENTION_THRESHOLD : decisionRiskLimit(requiredPfa);
  if (numeric <= limit || (metric === "pfa" && pfaPassesAtDisplayedPrecision(numeric / 100, limit / 100))) return "good";
  return "bad";
};

export const decisionRiskColor = (value, requiredPfa, metric) => {
  const status = decisionRiskStatus(value, requiredPfa, metric);
  return status === "neutral" ? "var(--text-color-muted)" : `var(--status-${status})`;
};
