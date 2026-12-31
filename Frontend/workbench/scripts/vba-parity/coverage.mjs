/** Why a workbook procedure has no port in the app. Every procedure needs a port or a reason. */
const SCREEN = 'Workbook screen, table or button handling. The app has its own interface.';
const UNUSED = 'Nothing in the workbook calls this.';
const SHEET = 'Reads, clears or formats worksheet cells. The app passes values directly.';
const UUT_EQUATION = 'The UUT Equation Tool is not in the app.';

const PROCEDURES = {
  'modRiskBackend.IsNumericOrBlankCell': UNUSED,
  'modRiskBackend.DetectToleranceMode': UNUSED,
  'modRiskBackend.ModeText': UNUSED,
  'modRiskBackend.LastUsedRowInColumn': UNUSED,
  'modRiskBackend.LastUsedRowInColumns': UNUSED,
  'modRiskBackend.MaxLong': UNUSED,
  'modRiskBackend.FindLastOutputRow': UNUSED,
  'modRiskBackend.ComputeAndPaste_FromSheet': UNUSED,
  'modRiskBackend.ComputeRiskForMainTable': 'Loops over the rows of MAIN. The app calculates one test point at a time.',
  'modTestPointUI.UpdateTARTURByID': 'Finds the row and calls UpdateTARTURForMainRow, which is ported.',
  'frmUUTTolerance.cmdDbToLinear_Click': 'dB entry helper. The app\'s unit converter covers dB, but was not compared here.',
  'frmUUTTolerance.cmdLinearToDb_Click': 'dB entry helper. The app\'s unit converter covers dB, but was not compared here.',
  'frmTMDETolerance.cmdDbToLinear_Click': 'dB entry helper. The app\'s unit converter covers dB, but was not compared here.',
  'frmTMDETolerance.cmdLinearToDb_Click': 'dB entry helper. The app\'s unit converter covers dB, but was not compared here.',
};
const MODULES = {
  modRiskBackend: SHEET, frmUUTEquationTolerance: UUT_EQUATION,
  modTestPointUI: SCREEN, modProtection: SCREEN, modSectionFilters: SCREEN, HelpButton: SCREEN, ThisWorkbook: SCREEN,
  Sheet1: SCREEN, Sheet10: SCREEN, frmUUTTolerance: SCREEN, frmTMDETolerance: SCREEN, frmUncertaintyBudget: SCREEN,
  frmCalEquationUncertainty: SCREEN, frmEqCorrelationMatrix: SCREEN, frmErrorSourceCorrelation: SCREEN,
};

export const whyNotPorted = (name) => PROCEDURES[name] ?? MODULES[name.split('.')[0]] ?? null;
