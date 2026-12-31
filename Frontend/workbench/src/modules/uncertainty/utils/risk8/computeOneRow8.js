/**
 * computeOneRow8.js — pure port of modRiskBackend › ComputeOneRow
 * =============================================================================
 * SOURCE OF TRUTH: V8.02 `modRiskBackend` › ComputeOneRow and its row-output helpers
 * (HandleUnknownMeasuredValue, CoreStatusText, StatusWithIssue, the interval
 * read helpers). The worksheet macro reads a fixed-column scratch row and writes
 * results back into cells; this port takes a plain inputs object and returns a
 * plain outputs object keyed by meaning, so the bridge can map to/from
 * the app's data and the RISK_DATA / MAIN tables.
 *
 * The fixed-column contract (matches RB_CopyMainInputsToScratch /
 * RB_CopyScratchOutputsToMain):
 *   inputs : nominal(F) lowerLimit(G) upperLimit(H) initialGB(I) uCal(J) mu(K)
 *            xcal(L) tur(S) reop(T) turNeeded(U) originalInterval(Z)
 *            pfaTarget(AA) reopTarget(AB) decayModel(AC) weibullBeta(AD) resolution(AE)
 *   outputs: obs(AG) pfa(AH) pfr(AI) maxReop(AJ) trueReop(AK) gbMult(AL)
 *            physGbLower(AM) physGbUpper(AN) mitPfa(AO) mitPfr(AP)
 *            gbInterval(AQ) mitReop(AR) intPfa(AS) intPfr(AT) intInterval(AU)
 *            intReop(AV) statusCore(AX) statusMit(AY) statusInt(AZ)
 *            mitObs(BA) intObs(BB)
 *   plus the VBA-controlled tolerance outputs asymmetry(M) and tolType(N).
 *
 * Blank/cleared cells are represented by "" (empty string); flag strings like
 * "check inputs" / "input error" pass through as strings; numeric outputs are
 * numbers. The workbook integrates inward resolution rounding into mitigation and
 * re-solves reliability/probabilities before publishing any recommendation.
 * This behavior was already ported from Beta.7; it must not regress to Beta.4's
 * display-only rounding. See resolutionMitigation8.js and FINAL_V8_AUDIT.md for
 * the source fingerprint, procedure crosswalk, and evidence.
 *
 * To compare this file with a workbook line by line, or to check a newer
 * workbook, run `npm run parity:vba -- <workbook.xlsm>` (scripts/vba-parity).
 */

import {
  EPS,
  MODE_TWO_SIDED,
  MODE_SS_LOWER,
  MODE_SS_UPPER,
  evaluateCaseDS,
  evaluateCaseSS,
  recommendMitigationDS,
  recommendMitigationSS,
  recommendREOPOnlyDS,
  recommendREOPOnlySS,
  clamp01,
  maxAchievableSinglePass,
  probBetween,
  sigmaCalFromTUR,
  actualReferenceREOPForInterval,
  validateDecayModel,
  intervalFromFinalRisk,
} from "./riskEngine8";
import {
  TOLTYPE_DS_SYM,
  TOLTYPE_DS_ASYM,
  TOLTYPE_SS_LOWER,
  TOLTYPE_SS_UPPER,
  TOLTYPE_SS_LOWER_UNKNOWN,
  TOLTYPE_SS_UPPER_UNKNOWN,
  SYM_CENTER_LIMIT,
  isBlankCell,
  isNumericCell,
  updateToleranceOutputs,
  safeToleranceType,
  safeAsymmetry,
  safeInitialGB,
  safeOptionalDouble,
  writePhysicalGBForUnknownMeasuredValue,
  writePhysicalGBFromMultiplier,
} from "./toleranceTypes8";

import { applyResolutionToMitigation } from "./resolutionMitigation8";

// Sentinel used to model the VBA `GoTo badInput` (mirrors riskEngine8's _FAIL).
const _BAD_INPUT = Symbol("ComputeOneRow.badInput");

/** Status written when the GB + Interval answer is replaced by Interval-only. */
export const INTERVAL_ONLY_FALLBACK_STATUS = "interval-only fallback; original GB retained";

// VBA CDbl raises "Type mismatch" on text, which ComputeOneRow sends to badInput.
// JS Number() would return NaN and carry on.
function cDbl(v) {
  if (!isNumericCell(v)) throw _BAD_INPUT;
  return Number(v);
}

// VBA Format$ works on the value as Excel shows it (15 significant digits) and
// rounds halves away from zero. These cover the two patterns used by the
// "Assumed REOP exceeds" message; that message is text only.
const roundHalfUp = (x, digits) =>
  Math.round(Number((x * 10 ** digits).toPrecision(15))) / 10 ** digits;
/** Format$(x, "0.00%") */
const formatPercent2 = (x) => `${roundHalfUp(x * 100, 2).toFixed(2)}%`;
/** Format$(x, "0.###"): VBA keeps the decimal point on whole numbers, "4." */
const formatUpTo3 = (x) => roundHalfUp(x, 3).toFixed(3).replace(/0+$/, "");

// ── modRiskBackend › ClearCoreOutputs / ClearGBMitigationOutputs / ClearIntervalOutputs / ClearStatusOutputs / ClearRowOutputs / ClearMitigationOutputs / ClearToleranceOutputs ──
/** All output cells cleared — the blank/empty row state. */
export function blankOutput() {
  return {
    tolType: "",
    asymmetry: "",
    obs: "",
    pfa: "",
    pfr: "",
    maxReop: "",
    trueReop: "",
    gbMult: "",
    physGbLower: "",
    physGbUpper: "",
    mitPfa: "",
    mitPfr: "",
    mitReop: "",
    gbInterval: "",
    intPfa: "",
    intPfr: "",
    intInterval: "",
    intReop: "",
    mitObs: "",
    intObs: "",
    statusCore: "",
    statusMit: "",
    statusInt: "",
  };
}

// ── modRiskBackend › CoreStatusText ──────────────────────────────────────────
// VBA:
//   Private Function CoreStatusText(r As RiskResult) As String
//       If r.reopMet Then CoreStatusText = "OK" Else CoreStatusText = "input exceeds MAX REOP"
//   End Function
function coreStatusText(r) {
  return r.reopMet ? "OK" : "input exceeds MAX REOP";
}

// ── modRiskBackend › StatusWithIssue ─────────────────────────────────────────
// VBA:
//   Private Function StatusWithIssue(baseStatus As String, issueText As String) As String
//       If Len(Trim$(baseStatus)) = 0 Then StatusWithIssue = issueText
//       ElseIf Len(Trim$(issueText)) = 0 Then StatusWithIssue = baseStatus
//       Else StatusWithIssue = baseStatus & "; " & issueText
//       End If
//   End Function
function statusWithIssue(baseStatus, issueText) {
  if (String(baseStatus ?? "").trim().length === 0) return issueText;
  if (String(issueText ?? "").trim().length === 0) return baseStatus;
  return `${baseStatus}; ${issueText}`;
}

// ── modRiskBackend › ReadOriginalInterval (validation half) ──────────────────
// V8.02 ReadOriginalInterval: blank -> "interval missing";
// non-numeric -> "interval input error"; <= 0 -> "interval input error".
function readOriginalInterval(v) {
  if (isBlankCell(v)) return { ok: false, value: 0, issue: "interval missing" };
  if (!isNumericCell(v)) return { ok: false, value: 0, issue: "interval input error" };
  const value = Number(v);
  if (value <= 0) return { ok: false, value: 0, issue: "interval input error" };
  return { ok: true, value, issue: "" };
}

// ── modRiskBackend › ReadWeibullBeta (validation half) ───────────────────────
// V8.02 ReadWeibullBeta: blank -> "beta missing";
// non-numeric -> "beta input error"; <= 0 -> "beta input error".
function readWeibullBeta(v) {
  if (isBlankCell(v)) return { ok: false, value: 0, issue: "beta missing" };
  if (!isNumericCell(v)) return { ok: false, value: 0, issue: "beta input error" };
  const value = Number(v);
  if (value <= 0) return { ok: false, value: 0, issue: "beta input error" };
  return { ok: true, value, issue: "" };
}

// ── modRiskBackend › RowInputsBlank ──────────────────────────────────────────
// V8.02 RowInputsBlank: true when every physical input
// column is blank (M/N and the calculated outputs are excluded).
function rowInputsBlank(input) {
  const cols = [
    input.nominal, input.lowerLimit, input.upperLimit, input.initialGB, input.uCal,
    input.mu, input.xcal, input.tur, input.reop, input.turNeeded,
    input.originalInterval, input.pfaTarget, input.reopTarget, input.decayModel, input.weibullBeta,
  ];
  return cols.every((v) => isBlankCell(v));
}

// ── modRiskBackend › HandleUnknownMeasuredValue ──────────────────────────────
// V8.02 HandleUnknownMeasuredValue: Types 5/6 are a PFA-only
// worst-case boundary method: no core risk is computed, AL (gbMult) is left
// blank, and AM/AN hold the physical guard-band acceptance limit. The PFA target
// (AA) supplies boundary alpha; AO is the achieved PFA after resolution rounding.
function handleUnknownMeasuredValue(input, tolType, out) {
  const vPFATarget = input.pfaTarget;

  const writeCheckInputs = () => {
    if (tolType === TOLTYPE_SS_LOWER_UNKNOWN) out.physGbLower = "check inputs";
    else if (tolType === TOLTYPE_SS_UPPER_UNKNOWN) out.physGbUpper = "check inputs";
  };

  if (isBlankCell(vPFATarget) || !isNumericCell(vPFATarget)) {
    writeCheckInputs();
    out.statusMit = "PFA target missing";
    out.statusInt = "not used";
    return out;
  }

  const alpha = Number(vPFATarget);

  if (!(alpha > 0 && alpha < 0.5)) {
    writeCheckInputs();
    out.statusMit = "target input error";
    out.statusInt = "not used";
    return out;
  }

  const gb = writePhysicalGBForUnknownMeasuredValue(
    tolType,
    {
      uCal: input.uCal,
      resolution: input.resolution,
      lowerLimit: input.lowerLimit,
      upperLimit: input.upperLimit,
      turBlank: isBlankCell(input.tur),
    },
    alpha
  );

  if (!gb.ok) {
    writeCheckInputs();
    out.statusCore = "check inputs";
    out.statusMit = "check inputs";
    out.statusInt = "not used";
    return out;
  }

  if (gb.gbLower !== undefined) out.physGbLower = gb.gbLower;
  if (gb.gbUpper !== undefined) out.physGbUpper = gb.gbUpper;

  // Type 5/6 remains a PFA-only worst-case boundary method.
  out.mitPfa = gb.actualPFA;
  out.statusMit = "OK";
  out.statusInt = "not used";
  return out;
}

// ── modRiskBackend › ComputeOneRow ─────────────────────────────────────────
/**
 * computeOneRow — pure port of modRiskBackend › ComputeOneRow.
 *
 * @param {object} input  fixed-column inputs (see file header for keys/columns)
 * @returns {object} outputs keyed by meaning (see blankOutput for the shape)
 */
export function computeOneRow(input) {
  const out = blankOutput();

  try {
    // RowInputsBlank -> clear tolerance + row outputs and exit.
    if (rowInputsBlank(input)) {
      return out;
    }

    // UpdateToleranceOutputs: detect tolType (N) and asymmetry (M).
    const tol = updateToleranceOutputs(input.nominal, input.lowerLimit, input.upperLimit);
    if (!tol.ok) {
      out.tolType = "input error";
      throw _BAD_INPUT;
    }
    out.tolType = tol.tolType;
    if (tol.asymmetry !== null) out.asymmetry = tol.asymmetry;

    // SafeToleranceType(N) — validates the just-written type.
    const tolType = safeToleranceType(tol.tolType);

    // Types 5/6: unknown measured value -> PFA-only boundary method.
    if (tolType === TOLTYPE_SS_LOWER_UNKNOWN || tolType === TOLTYPE_SS_UPPER_UNKNOWN) {
      return handleUnknownMeasuredValue(input, tolType, out);
    }

    // VBA: 'TUR and tolerance geometry are sufficient to compute MAX REOP.
    if (!isNumericCell(input.tur)) {
      out.statusCore = "TUR missing or invalid";
      return out;
    }

    const TUR_in = Number(input.tur);
    if (TUR_in <= 0) throw _BAD_INPUT;
    const vTURNeeded = input.turNeeded;
    const gInit = safeInitialGB(input.initialGB);
    const mu = safeOptionalDouble(input.mu, 0);
    const XCAL = safeOptionalDouble(input.xcal, 0);

    let mode;
    let LTL;
    let UTL;
    let GB_L;
    let GB_H;
    let activeGB;
    let activeUUT;

    switch (tolType) {
      case TOLTYPE_DS_SYM:
        mode = MODE_TWO_SIDED;
        LTL = -1;
        UTL = 1;
        GB_L = -gInit;
        GB_H = gInit;
        if (Math.abs(mu + XCAL) >= SYM_CENTER_LIMIT) throw _BAD_INPUT;
        break;

      case TOLTYPE_DS_ASYM: {
        mode = MODE_TWO_SIDED;
        // VBA reads SafeAsymmetry(M); UpdateToleranceOutputs already wrote it.
        const delta = safeAsymmetry(tol.asymmetry);
        LTL = delta - 1;
        UTL = delta + 1;
        GB_L = gInit * LTL;
        GB_H = gInit * UTL;
        break;
      }

      case TOLTYPE_SS_LOWER:
        mode = MODE_SS_LOWER;
        activeUUT = -1;
        activeGB = -gInit;
        break;

      case TOLTYPE_SS_UPPER:
        mode = MODE_SS_UPPER;
        activeUUT = 1;
        activeGB = gInit;
        break;

      default:
        throw _BAD_INPUT;
    }

    // VBA: 'Independent theoretical maximum at the actual test-point TUR.
    //      'Use the same GB boundaries/bias as EvaluateCase_DS/SS; no Assumed REOP needed.
    const muObserved = mu + XCAL;
    let maxAtTest;
    if (mode === MODE_TWO_SIDED) {
      if (!(LTL < muObserved && muObserved < UTL)) throw _BAD_INPUT;
      maxAtTest = probBetween(GB_L, GB_H, muObserved, sigmaCalFromTUR(TUR_in));
    } else {
      maxAtTest = maxAchievableSinglePass(activeGB, mode, muObserved, sigmaCalFromTUR(TUR_in));
    }
    maxAtTest = clamp01(maxAtTest);

    if (isBlankCell(input.reop)) {
      out.maxReop = maxAtTest;
      out.statusCore = "Assumed REOP missing; MAX REOP only";
      return out;
    }

    if (!isNumericCell(input.reop)) throw _BAD_INPUT;
    const REOP_ref = Number(input.reop);

    // TUR needed (U): defaults to the actual TUR when blank.
    let TUR_solve;
    let useTURNeeded;
    if (isBlankCell(vTURNeeded)) {
      useTURNeeded = false;
      TUR_solve = TUR_in;
    } else {
      TUR_solve = cDbl(vTURNeeded);
      if (TUR_solve <= 0) throw _BAD_INPUT;
      useTURNeeded = true;
    }

    // Core evaluation.
    let r;
    if (mode === MODE_TWO_SIDED) {
      r = evaluateCaseDS(TUR_in, REOP_ref, TUR_solve, GB_L, GB_H, mu, LTL, UTL, XCAL);
    } else {
      r = evaluateCaseSS(TUR_in, REOP_ref, TUR_solve, activeGB, activeUUT, mode, mu, XCAL);
    }

    if (!r.OK) throw _BAD_INPUT;

    // VBA: 'The reference reliability must be feasible at TUR Needed (if supplied).
    //      'MAX REOP on MAIN is always for the actual test-point TUR.
    if (REOP_ref > r.maxREOP_solve + EPS) {
      out.maxReop = r.maxREOP_input;
      out.statusCore = (useTURNeeded
        ? `Assumed REOP (${formatPercent2(REOP_ref)}) exceeds maximum achievable REOP (${formatPercent2(r.maxREOP_solve)}) at TUR Needed = ${formatUpTo3(TUR_solve)}.`
        : `Assumed REOP (${formatPercent2(REOP_ref)}) exceeds MAX REOP (${formatPercent2(r.maxREOP_solve)}) at test-point TUR = ${formatUpTo3(TUR_in)}.`)
        + ` MAX REOP at actual test-point TUR = ${formatPercent2(r.maxREOP_input)}.`;
      out.statusMit = out.statusInt = "not calculated";
      return out;
    }

    out.obs = r.pObs;
    out.pfa = r.pPFA;
    out.pfr = r.pPFR;
    out.maxReop = r.maxREOP_input;
    out.trueReop = r.pTrue;
    out.statusCore = coreStatusText(r);

    // Interval read/validation (used by the interval writers below).
    const model = validateDecayModel(input.decayModel);
    const origInt = readOriginalInterval(input.originalInterval);
    const beta = readWeibullBeta(input.weibullBeta);
    const originalReferenceREOP = actualReferenceREOPForInterval(REOP_ref, r);

    // Mitigation is active only when BOTH targets are present.
    const vPFATarget = input.pfaTarget;
    const vREOPTarget = input.reopTarget;

    if (isBlankCell(vPFATarget) || isBlankCell(vREOPTarget)) {
      out.statusMit = "mitigation target missing";
      out.statusInt = "mitigation target missing";
      return out;
    }

    if (!isNumericCell(vPFATarget) || !isNumericCell(vREOPTarget)) {
      out.statusMit = "target input error";
      out.statusInt = "target input error";
      return out;
    }

    const reqPFA = Number(vPFATarget);
    const reqREOP = Number(vREOPTarget);

    // A finite one-sided recommendation requires a target above the 50% limit.
    if (mode !== MODE_TWO_SIDED && reqREOP <= 0.5) {
      out.statusMit = out.statusInt = "REOP target must exceed 50% for Type 3/4";
      return out;
    }

    // ---- GB + REOP mitigation ------------------------------------------------
    let RR;
    if (mode === MODE_TWO_SIDED) {
      RR = recommendMitigationDS(TUR_in, REOP_ref, TUR_solve, GB_L, GB_H, mu, LTL, UTL, XCAL, reqPFA, reqREOP);
    } else {
      RR = recommendMitigationSS(TUR_in, REOP_ref, TUR_solve, activeGB, activeUUT, mode, mu, XCAL, reqPFA, reqREOP);
    }

    // Excel order is essential: continuous candidate -> physical resolution ->
    // revised RR -> outputs -> aging interval. Rounding only AM/AN after this
    // block recreates the Beta.4 mismatch documented in FINAL_V8_AUDIT.md.
    let gb;
    if (RR.Found) {
      gb = applyResolutionToMitigation(input, tolType, RR, {
        mode, TUR_in, TUR_solve, reqPFA, reqREOP, mu, XCAL, LTL, UTL, activeUUT,
      });
      if (!gb.ok) {
        RR.Found = false;
        RR.Status = "solution not found";
      }
    }
    if (RR.Found) {
      out.gbMult = RR.recGB;
      if (gb.gbLower !== undefined) out.physGbLower = gb.gbLower;
      if (gb.gbUpper !== undefined) out.physGbUpper = gb.gbUpper;
      out.mitObs = RR.pObs;
      out.mitPfa = RR.pPFA;
      out.mitPfr = RR.pPFR;
      out.mitReop = RR.recREOP;
      out.statusMit = RR.Status;

      // Excel ComputeOneRow / WriteIntervalFromFinalRisk: re-evaluate the revised
      // reference REOP on the ORIGINAL acceptance curve for aging. RR.pObs is
      // acceptance at the new GB and belongs in mitObs, not the E1 log ratio.
      // At the saved 160 point: original obs=.794505986866, aging final
      // obs=.945063333083 -> 18*ln(final)/ln(original)=4.42133194649,
      // while mitObs remains .85 at the final rounded [.75*-1, .75] limits.
      let RFinalGB;
      if (mode === MODE_TWO_SIDED) {
        RFinalGB = evaluateCaseDS(TUR_in, RR.recREOP, TUR_solve, GB_L, GB_H, mu, LTL, UTL, XCAL);
      } else {
        RFinalGB = evaluateCaseSS(TUR_in, RR.recREOP, TUR_solve, activeGB, activeUUT, mode, mu, XCAL);
      }

      const iv = intervalFromFinalRisk(
        model.modelCode, model.ok, model.issue,
        origInt.ok, origInt.value, origInt.issue,
        beta.ok, beta.value, beta.issue,
        originalReferenceREOP, RR.recREOP,
        r, RFinalGB, mode !== MODE_TWO_SIDED
      );
      if (iv.ok) {
        out.gbInterval = iv.interval;
        out.statusMit = RR.Status;
      } else {
        out.gbInterval = "";
        out.statusMit = statusWithIssue(RR.Status, iv.issue);
      }
    } else {
      out.statusMit = RR.Status;
    }

    // ---- REOP-only mitigation (current GB held fixed) ------------------------
    let RR2;
    if (mode === MODE_TWO_SIDED) {
      RR2 = recommendREOPOnlyDS(TUR_in, REOP_ref, TUR_solve, GB_L, GB_H, mu, LTL, UTL, XCAL, reqPFA, reqREOP);
    } else {
      RR2 = recommendREOPOnlySS(TUR_in, REOP_ref, TUR_solve, activeGB, activeUUT, mode, mu, XCAL, reqPFA, reqREOP);
    }

    if (RR2.Found) {
      out.intObs = RR2.pObs;
      out.intPfa = RR2.pPFA;
      out.intPfr = RR2.pPFR;
      out.intReop = RR2.recREOP;
      out.statusInt = RR2.Status;

      let RFinalInt;
      if (mode === MODE_TWO_SIDED) {
        RFinalInt = evaluateCaseDS(TUR_in, RR2.recREOP, TUR_solve, GB_L, GB_H, mu, LTL, UTL, XCAL);
      } else {
        RFinalInt = evaluateCaseSS(TUR_in, RR2.recREOP, TUR_solve, activeGB, activeUUT, mode, mu, XCAL);
      }

      const iv = intervalFromFinalRisk(
        model.modelCode, model.ok, model.issue,
        origInt.ok, origInt.value, origInt.issue,
        beta.ok, beta.value, beta.issue,
        originalReferenceREOP, RR2.recREOP,
        r, RFinalInt, mode !== MODE_TWO_SIDED
      );
      if (iv.ok) {
        out.intInterval = iv.interval;
        out.statusInt = RR2.Status;
      } else {
        out.intInterval = "";
        out.statusInt = statusWithIssue(RR2.Status, iv.issue);
      }
    } else {
      out.statusInt = RR2.Status;
    }

    // ---- Interval-only fallback (new in V8.02) -------------------------------
    // VBA: 'Fallback: GB + interval must not recommend a shorter interval than
    //      'the valid interval-only solution.  Both solutions were already
    //      'calculated above using their existing resolution-handling rules.
    //      'Retain the ORIGINAL acceptance limits used by interval-only (gInit),
    //      'which are 100% GB when the initial GB input is blank/default.
    //   If RR_REOPOnly.Found Then
    //     If IsNumeric(COL_INT_INTERVAL) Then
    //       If CDbl(COL_INT_INTERVAL) > 0# Then
    //         useIntervalOnlyFallback = (CDbl(COL_GB_INTERVAL) <= CDbl(COL_INT_INTERVAL) + _
    //             0.000000001 * Application.Max(1#, CDbl(COL_INT_INTERVAL)))
    // An empty cell is numeric and equals 0 in VBA. So a missing interval-only
    // interval never triggers the fallback, and a missing GB interval (no GB
    // solution, or no interval for it) always does.
    if (RR2.Found) {
      const intInterval = out.intInterval === "" ? 0 : out.intInterval;
      const gbInterval = out.gbInterval === "" ? 0 : out.gbInterval;
      if (intInterval > 0) {
        const useIntervalOnlyFallback =
          gbInterval <= intInterval + 0.000000001 * Math.max(1, intInterval);
        if (useIntervalOnlyFallback) {
          const original = writePhysicalGBFromMultiplier(tolType, input, gInit);
          if (original.ok) {
            // These are the original limits. The workbook does not round them
            // to the UUT resolution here.
            out.physGbLower = original.gbLower ?? "";
            out.physGbUpper = original.gbUpper ?? "";
            out.gbMult = gInit;
            out.mitPfa = RR2.pPFA;
            out.mitPfr = RR2.pPFR;
            out.mitReop = RR2.recREOP;
            out.mitObs = RR2.pObs;
            out.gbInterval = out.intInterval;
            out.statusMit = INTERVAL_ONLY_FALLBACK_STATUS;
          }
        }
      }
    }

    return out;
  } catch (e) {
    // VBA badInput: clear outputs, set the three bad-input statuses. tolType (N)
    // keeps whatever UpdateToleranceOutputs wrote (e.g. "input error").
    const tolTypeSoFar = out.tolType;
    const blanked = blankOutput();
    blanked.tolType = tolTypeSoFar;
    blanked.asymmetry = out.asymmetry;
    blanked.statusCore = "bad input";
    blanked.statusMit = "solution not found";
    blanked.statusInt = "solution not found";
    return blanked;
  }
}
