/**
 * riskAdapter8.js — app-data adapter for the 8.0 risk engine
 * =============================================================================
 * This is the ONLY risk8 module that knows about the app's risk inputs. It maps
 * the same native-unit quantities `useRiskCalculation` already assembles onto
 * the 8.0 fixed-column contract (computeOneRow8 / riskBridge8), runs the engine,
 * and returns the outputs. It is the app-side equivalent of the workbook's
 * front-end tolerance/uncertainty forms that populate tblMain before the risk
 * back-end runs.
 *
 * Two mapping decisions are baked in here (confirmed with the product owner) and
 * are the things the workbook author should scrutinize during the 1:1 check:
 *
 *   1. AVERAGE -> mu.  8.0 centers the UUT truth distribution with a normalized
 *      UUT bias `mu` and cal bias `xcal` (both in units of the tolerance
 *      half-span). We map the app's modeled UUT mean (riskAverage) to
 *      mu by normalizing its offset from nominal:
 *          mu = (riskAverage - center) / halfSpan
 *      and default xcal to calBias/halfSpan (0 unless a cal-bias field is set).
 *      Explicit UUT bias sets riskAverage = nominal + bUUT; without an authored
 *      bias the existing calculated/MC mean is retained for saved-session parity.
 *      The physical measurementAverage used for TUR/TAR is kept separately by
 *      callers: a population-mean shift must not change the tolerance geometry.
 *
 *   2. FIELD SEMANTICS.  The 8.0 workbook separates the reliability used to
 *      evaluate the current point (`Assumed_REOP`) from the required reliability
 *      used by mitigation (`REOP_Required`). The app has both values: the
 *      "Calculated/Assumed Meas. Reliability" requirement maps to the former,
 *      while "Measurement Reliability Target" maps to the latter. Callers should
 *      pass them as `assumedReop` and `requiredReop`; the legacy
 *      `reliability`/`reopTarget` names remain as compatibility fallbacks only.
 *
 * Coordinate origin: nominal is zero for both symmetric and asymmetric cases.
 * Type 2 uses delta=(L+U-2N)/(U-L), LTL=delta-1, UTL=delta+1.
 * Changing nominal while preserving the same physical mean changes mu and delta
 * together. Since V8.02 guardbands contract toward the NOMINAL, so for a fixed
 * pair of limits the recommended guardband depends on where the nominal sits.
 */

import { computeRiskRow8 } from "./riskBridge8";
import {
  updateToleranceOutputs,
  TOLTYPE_DS_SYM,
  TOLTYPE_DS_ASYM,
  TOLTYPE_SS_LOWER,
  TOLTYPE_SS_UPPER,
  isBlankCell,
} from "./toleranceTypes8";

const num = (v, dflt = NaN) => {
  if (isBlankCell(v)) return dflt;
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
};

/**
 * Derive the { center, halfSpan } that define the engine's normalized (+/-1)
 * frame for a given tolerance geometry, so a physical value can be mapped to a
 * normalized offset (value - center) / halfSpan.
 *
 *   - two-sided (1,2): center = nominal, halfSpan = (upper-lower)/2
 *   - single-sided lower (3): center = nominal, halfSpan = nominal - lower
 *   - single-sided upper (4): center = nominal, halfSpan = upper - nominal
 *
 * The center is the NOMINAL, not the band midpoint — the engine measures mu from
 * the nominal (its normalized "0"), and for an asymmetric tolerance it encodes
 * the band's offset from the nominal in `delta` (LTL=delta-1, UTL=delta+1). So
 * mu = (value - nominal) / halfSpan places the UUT mean correctly for both
 * symmetric (nominal == band center) and asymmetric (nominal off-center) specs.
 * For two-sided tolerances, halfSpan is (upper - lower)/2.
 *
 * Returns null when the frame is undefined (unknown-value types 5/6, or a
 * degenerate/zero span) — callers then use mu = 0.
 */
export function normalizeToleranceFrame(tolType, nominal, lowerLimit, upperLimit) {
  switch (tolType) {
    case TOLTYPE_DS_SYM:
    case TOLTYPE_DS_ASYM: {
      if (!Number.isFinite(nominal) || !Number.isFinite(lowerLimit) || !Number.isFinite(upperLimit)) return null;
      const halfSpan = (upperLimit - lowerLimit) / 2;
      if (!(halfSpan > 0)) return null;
      return { center: nominal, halfSpan };
    }
    case TOLTYPE_SS_LOWER: {
      if (!Number.isFinite(nominal) || !Number.isFinite(lowerLimit)) return null;
      const halfSpan = nominal - lowerLimit;
      if (!(halfSpan > 0)) return null;
      return { center: nominal, halfSpan };
    }
    case TOLTYPE_SS_UPPER: {
      if (!Number.isFinite(nominal) || !Number.isFinite(upperLimit)) return null;
      const halfSpan = upperLimit - nominal;
      if (!(halfSpan > 0)) return null;
      return { center: nominal, halfSpan };
    }
    default:
      return null;
  }
}

// ── modRiskBackend › RB_CopyMainInputsToScratch / RB_UUTResolutionByID ─────
/**
 * Assemble the 8.0 fixed-column contract from app-shaped, native-unit risk
 * inputs. All physical quantities (nominal, limits, riskAverage, calBias, uCal,
 * resolution) must share the same native unit; TUR and the REOP/PFA fractions
 * are dimensionless.
 *
 * V8.02 field mapping. The engine uses RISK_CALC_SCRATCH row 7; MAIN row 5
 * has different column letters. Keep both in view during the workbook audit:
 *
 * App input           MAIN field/column             Scratch column
 * nominal             MeasurementPoint / I          F
 * uutLowerLimit       UUT_LL / M                    G
 * uutUpperLimit       UUT_UL / N                    H
 * initialGB           Initial_GB / AB               I
 * uCalNative          ExpandedUncertainty / U       J (types 5/6)
 * mu (derived)        UUT_Bias / AC                 K (normalized)
 * xcal (derived)      Cal_Bias / AD                 L (normalized)
 * tur                 TUR / W                      S
 * assumedReop         Assumed_REOP / AF            T
 * turNeeded           TUR_Needed / AG              U (blank -> actual TUR)
 * originalInterval    Original_Interval / AK       Z
 * reqPFA              PFA_Required / AI            AA
 * requiredReop        REOP_Required / AJ           AB
 * decayModel          Decay_Model / AL             AC (blank -> E1)
 * weibullBeta         Weibull_Beta / AM            AD
 * resolution          UUT_TOL_DATA.Resolution      AE
 *
 * Resolution is a physical grid spacing in the same units as the limits, not
 * a normalized fraction. V8.02 ComputeRiskForMainRow loads AE before
 * ComputeOneRow; the recommendation therefore re-solves after inward rounding.
 * The extra measurement selector is app-only: "unknown" leaves nominal blank
 * and selects the workbook's type-5/6 boundary method.
 *
 * Compatibility note: early comparison-panel builds supplied `reliability` and
 * `reopTarget`. They are still accepted so saved diagnostic fixtures continue to
 * run, but new/live callers must use the explicit names above. This keeps the
 * mapping auditable against MAIN AF/AJ (scratch T/AB) instead of overloading one
 * ambiguous "reliability" value.
 */
export function buildRisk8Contract(appInputs) {
  const measurementUnknown =
    String(appInputs.measurement ?? "").trim().toLowerCase() === "unknown" ||
    appInputs.measurementUnknown === true;
  const suppliedNominal = num(appInputs.nominal);
  // Workbook types 5/6 are selected by leaving MeasurementPoint blank. The app
  // still owns a nominal test-point value for display and uncertainty math, so
  // the explicit measurement selector—not destruction of that app value—must
  // decide what is sent to the risk engine.
  const nominal = measurementUnknown ? NaN : suppliedNominal;
  const lowerLimit = num(appInputs.uutLowerLimit);
  const upperLimit = num(appInputs.uutUpperLimit);
  const riskAverage = num(appInputs.riskAverage, nominal);
  const calBias = num(appInputs.calBias, 0);

  // Detect the tolerance type the same way the engine will, so the normalization
  // frame matches the branch computeOneRow takes.
  const tol = updateToleranceOutputs(
    Number.isFinite(nominal) ? nominal : "",
    Number.isFinite(lowerLimit) ? lowerLimit : "",
    Number.isFinite(upperLimit) ? upperLimit : ""
  );
  const tolType = tol.ok ? tol.tolType : null;

  const frame = normalizeToleranceFrame(tolType, nominal, lowerLimit, upperLimit);

  // AVERAGE -> mu: normalized offset of the modeled UUT mean from the tolerance
  // nominal. xcal: normalized cal bias. Both 0 when there is no usable frame.
  let mu = "";
  let xcal = "";
  if (frame) {
    mu = (riskAverage - frame.center) / frame.halfSpan;
    xcal = calBias / frame.halfSpan;
  }

  const assumedReopSource = isBlankCell(appInputs.assumedReop)
    ? appInputs.reliability
    : appInputs.assumedReop;
  const requiredReopSource = isBlankCell(appInputs.requiredReop)
    ? appInputs.reopTarget
    : appInputs.requiredReop;
  const assumedReop = num(assumedReopSource);
  // App compatibility default, not a workbook solver rule: old saved app rows
  // supplied one reliability. Live callers supply both values explicitly. The
  // fixed-column bridge still requires reopTarget; it never fills this blank.
  const reqReop = isBlankCell(requiredReopSource)
    ? assumedReop
    : num(requiredReopSource);

  const input = {
    nominal: Number.isFinite(nominal) ? nominal : "",
    lowerLimit: Number.isFinite(lowerLimit) ? lowerLimit : "",
    upperLimit: Number.isFinite(upperLimit) ? upperLimit : "",
    initialGB: isBlankCell(appInputs.initialGB) ? "" : num(appInputs.initialGB),
    uCal: isBlankCell(appInputs.uCalNative) ? "" : num(appInputs.uCalNative),
    mu,
    xcal,
    // The approved type-5/6 path deliberately has no TUR. Ignore a stale TUR
    // supplied by a previous known-measurement calculation when the user flips
    // this tolerance to measurement unknown.
    tur: measurementUnknown || isBlankCell(appInputs.tur) ? "" : num(appInputs.tur),
    reop:
      !measurementUnknown && Number.isFinite(assumedReop) ? assumedReop : "",
    turNeeded: isBlankCell(appInputs.turNeeded) ? "" : num(appInputs.turNeeded),
    originalInterval: isBlankCell(appInputs.originalInterval) ? "" : num(appInputs.originalInterval),
    pfaTarget: isBlankCell(appInputs.reqPFA) ? "" : num(appInputs.reqPFA),
    reopTarget:
      !measurementUnknown && Number.isFinite(reqReop) ? reqReop : "",
    decayModel: isBlankCell(appInputs.decayModel) ? "" : String(appInputs.decayModel),
    weibullBeta: isBlankCell(appInputs.weibullBeta) ? "" : num(appInputs.weibullBeta),
    resolution: isBlankCell(appInputs.resolution) ? "" : num(appInputs.resolution),
  };

  return {
    input,
    resolution: isBlankCell(appInputs.resolution) ? "" : num(appInputs.resolution),
    // Surface the derived normalization so the comparison UI / reviewer can see
    // exactly what was fed to the engine.
    meta: { tolType, frame, mu, xcal, measurementUnknown },
  };
}

/**
 * Run the 8.0 engine from app-shaped inputs. Returns the bridge result
 * ({ out, fields, computed }) plus the derived normalization meta.
 *
 * @param {object} appInputs   see buildRisk8Contract
 * @param {object} [options]   forwarded to computeRiskRow8 (e.g. enforceMinimumInputs)
 */
export function runRisk8FromApp(appInputs, options = {}) {
  const { input, resolution, meta } = buildRisk8Contract(appInputs);
  const result = computeRiskRow8(input, { resolution, ...options });
  return { ...result, input, meta };
}
