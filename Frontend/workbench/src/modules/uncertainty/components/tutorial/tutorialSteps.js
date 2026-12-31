// The tutorial's script: chapter by chapter copy, what to highlight, what the
// user has to do, and what "Do it for me" fills in. Text markup is limited to
// **labels**, [[keys]] and {icons}, rendered by GuidedTutorial.
import { STRING, STRING_SET, TAPE, AREA, CUSTOM_COLUMN, SOURCE_NAME, SET_TAG, READINGS, apply, check, customColumn,
  examplePoint, findString, findStringSet, findTape, hasStrayTerm, lengthAreaKey, pointsOf, repeatabilityOf, setPoints } from "./tutorialExample";
import { reveal } from "./tutorialLayout";

const all = selector => Array.from(document.querySelectorAll(selector));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const UUT_TABLE = '[data-tour="uut-table"]:not(.instrument-library-window *)';
const TMDE_TABLE = '[data-tour="tmde-table"]:not(.instrument-library-window *)';
// A whole table, title included.
const panelOf = table => `.panel-card:has(${table})`;
const BUDGET_PANEL = ".budget-stack-section.final";
const BUDGET_ADD = '[data-tour="budget-add-component"]';
const BUDGET_MENU = '[data-tour="budget-component-menu"]';
const SOURCE_ROW = `${UUT_TABLE} tr.instrument-uncertainty-row`;
const REPEATABILITY_ROW = `${BUDGET_PANEL} tr:has([aria-label="Edit repeatability measurements"])`;
const AREA_FIELDS = '[data-tour="uut-add-function"], [data-tour="tmde-add-function"], .sidebar-add-area-controls';
const REPEATABILITY_EDITOR = ".repeatability-modal";
const row = (table, item, cell = "") => item ? `${table} tr[data-instrument-id="${item.id}"]${cell && ":not([data-uncertainty-source-id])"} ${cell}`.trim() : "";
const uutCell = cell => ({ session }) => row(UUT_TABLE, findString(session), cell);
const tapeResolution = ({ session }) => row(TMDE_TABLE, findTape(session), ".cell-distribution + td");
const setCell = cell => ({ session }) => row(UUT_TABLE, findStringSet(session), cell);
const pointRow = (point, cell = "") => `.point-grid-item[data-point-id="${point.id}"] ${cell}`.trim();
// The first candidate on screen wins, so the spotlight follows an editor as it
// opens: cell, then button, then the field itself.
const firstVisible = (...selectors) => selectors.filter(Boolean).find(selector => all(selector).some(node => node.getClientRects().length));
const newPoints = session => pointsOf(session).filter(point => point !== examplePoint(session));
// The tables save their widths only when someone resizes a column.
const columnWidths = () => ["uut", "tmde"].map(kind => {
  try { return localStorage.getItem(`uncertalytics:${kind}:instrument-column-widths:v2`); } catch { return null; }
}).join();
const columnGap = () => {
  const beside = all(`${UUT_TABLE} th[data-instrument-column="tolerance"]`)[0], header = beside?.getBoundingClientRect();
  return header ? { beside, left: header.right - 24, right: header.right + 24, top: header.top - 22, bottom: header.bottom } : null;
};
// The app's own controls for whatever is collapsed around a lesson: measurement
// areas in the tables and in the points list, instruments in the simplified
// view, and the budget's section.
const inArea = selector => `[data-measurement-area="${lengthAreaKey}"] ${selector}[aria-expanded="false"]`;
const TABLE_VIEWS = [UUT_TABLE, TMDE_TABLE].flatMap(table => [`${table} ${inArea(".function-header-collapse-btn")}`,
  `${table} .instrument-simplified-row${inArea(".instrument-library-specifications")}`]);
const POINT_VIEWS = [`.area-header-sticky[aria-label="${AREA} measurement area" i] .function-sidebar-collapse-button[aria-expanded="false"]`];
const BUDGET_VIEWS = ['.detail-workspace-section-toggle--budget .detail-workspace-collapse-button[aria-expanded="false"]'];
// The value a collapsed cell shows, which expands the cell. Opening an empty one
// ("Not Set") is part of the lesson, unless the step starts inside the cell.
const collapsedCell = (selector, isEmptyToo) => selector
  && all(`${selector} :is(.inline-tolerance-summary, .inline-desc-combined)${isEmptyToo ? "" : ":not(.is-empty)"}`)[0];
const MENU_HINT = "Press {plus} to open the menu again.";
// The menu closes when its button moves, so wait for scrolling to settle first.
const openBudgetMenu = async () => {
  let previous = null;
  for (let tries = 0; tries < 30; tries += 1) {
    const button = all(BUDGET_ADD).find(node => node.getClientRects().length);
    const top = button?.getBoundingClientRect().top ?? null;
    if (top !== null && top === previous) {
      if (all(BUDGET_MENU).length) return;
      if (top >= 0 && top < window.innerHeight - 20) { button.click(); return; }
      reveal(button);
    }
    previous = top;
    await pause(100);
  }
};
const setPanels = open => ({ api }) => api.editView({ isSessionInfoOpen: open, isRequirementsOpen: open });
const identityGoals = (find, expected) => [["MFR.", "manufacturer"], ["MODEL", "model"], ["NAME", "description"]]
  .map(([label, field]) => ({ label: `**${label}** ${expected[field]}`, done: ({ session }) => check.identity(find(session), expected, field) }));

const CHAPTERS = [
  { title: "Site Overview", intro: "In this chapter, you will learn the basic layout of Uncertalytics.", steps: [
    { id: "analysis-sessions", title: "Analysis Sessions",
      targets: () => ".results-sidebar > .sidebar-header",
      body: ["The **ANALYSIS SESSION** section is where you select, create new, or delete analysis sessions."],
      goals: [{ label: "Click {plus} to create a new session for this tutorial.", done: ({ session }) => Boolean(session) }],
      note: "The tutorial works only in this new session. Your other sessions are left alone.",
      createsSession: true },
    { id: "session-info", title: "Session Info",
      targets: () => ".session-info-block",
      body: ["The **SESSION INFO** panel is where you name your session and enter other information about it. It can be collapsed or expanded."],
      enter: ({ api, stepDone }) => { if (!stepDone) api.editView({ isSessionInfoOpen: true }); },
      goals: [{ label: "Collapse the **SESSION INFO** panel by clicking its arrow.", done: ({ view }) => !view.isSessionInfoOpen }],
      run: ({ api }) => api.editView({ isSessionInfoOpen: false }) },
    { id: "risk-inputs", title: "Risk & Mitigation Inputs",
      targets: () => '[data-tour="session-requirements"]',
      body: ["The **RISK & MITIGATION INPUTS** panel is where you define risk requirements and assumptions for the session, including the calibration interval. It can be collapsed or expanded."],
      enter: ({ api, stepDone }) => { if (!stepDone) api.editView({ isRequirementsOpen: true }); },
      goals: [{ label: "Collapse the **RISK & MITIGATION INPUTS** panel.", done: ({ view }) => !view.isRequirementsOpen }],
      run: ({ api }) => api.editView({ isRequirementsOpen: false }) },
    { id: "test-points-table", title: "Test Points Table",
      targets: () => ".measurement-points-zoom-surface",
      body: ["The **TEST POINTS** table is where you create test points and view resulting risk metrics like TUR, PFA, and PFR."] },
    { id: "instrument-overview", title: "Instrument Overview", workspace: "overview",
      targets: () => ['[data-tour="tab-overview"]', "main.results-content"],
      body: ["The **INSTRUMENT OVERVIEW** is where you will create and edit instruments involved in your measurements."] },
    { id: "splitter-bar", title: "Splitter Bar", workspace: "overview",
      targets: () => ".sidebar-resizer",
      body: ["The splitter bar divides the workspace into two panes. Drag it to resize the panes as needed.",
        "Double-click it to auto-fit the Test Points table. Double-click again to fully expand the left pane, and once more to bring the right pane back, fitted to the instrument tables."] },
  ] },
  { title: "Instrument Creation", workspace: "overview", isRoomy: true, views: TABLE_VIEWS,
    intro: "In this chapter, you will learn how to create and edit instruments. As an example, imagine you are measuring the length of a piece of string using a tape measure.", steps: [
    { id: "measurement-areas", title: "Measurement Areas",
      targets: () => AREA_FIELDS,
      body: ["The first step in any analysis is to create a **Measurement Area**, which is used to group instruments and test points by the physical quantity associated with the unit under test (UUT).",
        "In this example, the UUT is a piece of string, and the quantity of interest is its length."],
      goals: [{ label: `Create a new Measurement Area called **${AREA}**. Type the name in any of the three highlighted fields, then press {plus} or hit [[Enter]].`, done: ({ session }) => check.area(session) }],
      apply: apply.area },
    { id: "uut-creation", title: "UUT Creation",
      targets: ({ session }) => check.uut(session) ? row(UUT_TABLE, findString(session)) : '[data-tour="uut-add-instrument"]',
      body: ["The **Unit Under Test (UUT)** is the instrument being calibrated."],
      goals: [{ label: "Create a new UUT by pressing {add} on the **UNIT UNDER TEST** table.", done: ({ session }) => check.uut(session) }],
      apply: apply.uut },
    { id: "description", title: "Description",
      targets: uutCell(".cell-description"),
      opens: ctx => collapsedCell(uutCell(".cell-description")(ctx)),
      body: ["The **DESCRIPTION** is the instrument’s basic identifying information."],
      lead: "Click the UUT **DESCRIPTION** cell, enter the following, then press [[Enter]] to save:",
      goals: identityGoals(findString, STRING),
      note: "Hint: Use the [[Tab]] key to navigate between fields.",
      apply: apply.uutDescription },
    { id: "range", title: "Range",
      targets: uutCell("[data-range-cell]"),
      opens: ctx => collapsedCell(uutCell("[data-range-cell]")(ctx)),
      body: ["The **RANGE** is the measurement range of the instrument. An instrument may have multiple measurement ranges associated with different tolerances or uncertainties.",
        "A range can be either an interval (e.g. 0 to 100 V) or a fixed value (e.g. 10 lb). In this example, the string has a single nominal length of 5 meters, so its range is fixed."],
      lead: "Set the UUT range to 5 meters. Click **Not Set** in the RANGE cell, then:",
      goals: [{ label: "Enter **5** in either the min or max field", done: ({ session }) => check.rangeValue(findString(session), 5) },
        { label: "Open the Units drop-down menu and select **m**. You can type **m** to find it.", done: ({ session }) => check.fixedRange(findString(session), 5) }],
      note: "Note: Additional ranges can be added to an instrument by pressing {plus} within the RANGE cell.",
      apply: apply.uutRange },
    { id: "tolerance", title: "Tolerance/Uncertainty",
      targets: uutCell(".cell-tolerance"),
      opens: ctx => collapsedCell(uutCell(".cell-tolerance")(ctx)),
      body: ["You may define four **TOLERANCE/UNCERTAINTY** types in this cell:"],
      list: ["**Indicated Value (IV)**: a percentage of the reading", "**Full Scale (FS)**: a percentage of the full-scale reading",
        "**Floor**: a fixed value regardless of the reading", "**dB**: expressed in decibels"],
      after: ["Sliders choose between symmetric (±) and asymmetric (+/-) limits, and between single-sided (SS) and double-sided (DS) limits."],
      lead: "Set the UUT tolerance to **±50 mm**. Click **Not Set** in the TOLERANCE cell, then:",
      goals: [{ label: "Enter **50** in the Floor field: the third one, beside the **m** and **Base** drop-downs", done: ({ session }) => check.floorValue(session) },
        { label: "Leave the units drop-down on **m**, then set **Base** to **Milli** for resulting units of mm", done: ({ session }) => check.stringTolerance(session) }],
      hint: ({ session }) => hasStrayTerm(findString(session), "floor") && "There is a value in another tolerance field. Clear it, because only the Floor field is used here.",
      note: "Note: Press [[Esc]] to exit editing mode.",
      apply: apply.uutTolerance },
    { id: "tmde-creation", title: "TMDE Creation",
      targets: () => panelOf(TMDE_TABLE),
      body: ["The **test, measurement, and diagnostic equipment (TMDE)** are the standards used to calibrate the UUT. In our example, the TMDE is a tape measure."],
      lead: "Create a new TMDE by pressing {add} on its table. Enter the following as you did for the UUT, pressing [[Enter]] to save each cell:",
      goals: [...identityGoals(findTape, TAPE),
        { label: "**RANGE** 0 to 8 m", done: ({ session }) => check.tapeRange(session) },
        { label: "**UNCERTAINTY** ±0.1% IV", done: ({ session }) => check.tapeUncertainty(session) }],
      hint: ({ session }) => hasStrayTerm(findTape(session), "reading") && "There is a value in another uncertainty field. Clear it, because only % IV is used here.",
      apply: apply.tape },
    { id: "distribution", title: "Distribution",
      targets: ({ session }) => row(TMDE_TABLE, findTape(session), ".cell-distribution"),
      body: ["The **DISTRIBUTION** is the probability distribution of an uncertainty and determines how the entered uncertainty is converted to standard uncertainty.",
        "For our example, assume that the OEM specifies a normal distribution with 95% coverage (k = 2)."],
      goals: [{ label: "Set the DISTRIBUTION to **Normal (95.45%)** using the drop-down menu.", done: ({ session }) => check.tapeDistribution(session) }],
      apply: apply.tapeDistribution },
    { id: "resolution", title: "Resolution",
      targets: tapeResolution,
      opens: ctx => collapsedCell(tapeResolution(ctx), true),
      body: ["The **RESOLUTION** is the minimum difference between instrument indications or graduations. It is not applicable to instruments that do not provide indications and have no graduations.",
        "A distribution must be selected for resolution uncertainty. Typically, Rectangular (resolution) is used for digital indications and Triangular (resolution) is used for analog indications.",
        "In this example, the tape measure has a resolution of one millimeter."],
      goals: [{ label: "Set the RESOLUTION to **1 mm**: enter **1**, then set **Base** to **Milli**", done: ({ session }) => check.tapeResolution(session) },
        { label: "Select the **Triangular (resolution)** distribution", done: ({ session }) => check.tapeResolutionDistribution(session) }],
      apply: apply.tapeResolution },
    { id: "biases", title: "Biases",
      targets: ctx => firstVisible(uutCell(".instrument-bias-editor")(ctx), uutCell('[title="Edit bias"]')(ctx)) || uutCell(".cell-tolerance")(ctx),
      opens: ctx => collapsedCell(uutCell(".cell-tolerance")(ctx), true),
      body: ["A **bias** is a systematic difference between a measurement and the true value of the quantity being measured. Bias tends to shift results in one direction, and both UUTs and TMDEs may exhibit bias.",
        "The tape measure lies straight, but let us say the string unavoidably has a few slight bends in it, so the measurement will likely underestimate its actual length by about 0.2 percent. We will treat this as a UUT bias.",
        "We could correct for this by adding 0.2 percent to the measured length. Correcting is not always practical, so bias can instead be incorporated into the uncertainty analysis at the cost of increased risk."],
      lead: "Set a UUT bias of **−0.2%**. We expanded the TOLERANCE cell for you, which you can also do by clicking its value. Click its **Bias** button, then:",
      goals: [{ label: "Enter **-0.2** in the Bias field and press [[Enter]]", done: ({ session }) => check.biasValue(session) },
        { label: "Open the unit drop-down next to it and select **%**", done: ({ session }) => check.bias(session) }],
      apply: apply.bias,
      // Expanding the cell again shows the bias that was just filled in.
      run: async ctx => { await pause(120); collapsedCell(uutCell(".cell-tolerance")(ctx), true)?.click(); } },
    { id: "additional-uncertainties", title: "Additional Uncertainties",
      targets: ctx => firstVisible(uutCell(".instrument-source-settings")(ctx), SOURCE_ROW,
        uutCell('[aria-label="Add a secondary uncertainty"]')(ctx)) || uutCell(".cell-tolerance")(ctx),
      opens: ctx => !all(SOURCE_ROW).length && collapsedCell(uutCell(".cell-tolerance")(ctx), true),
      body: ["You may assign **additional uncertainties** to any instrument. This will make it easier to create an uncertainty budget later on.",
        "In the previous step, we approximated a UUT bias of −0.2% due to slight bends in the string. Because we do not know exactly how much bias there is, let us say that this contributes an additional 0.2% uncertainty to the measurement."],
      lead: "In the expanded UUT TOLERANCE cell, click {plus} to create an additional uncertainty with the following specifications:",
      goals: [{ label: `**RANGE (Name)** ${SOURCE_NAME} (click **Uncertainty**)`, done: ({ session }) => check.sourceName(session) },
        { label: "**UNCERTAINTY** ±0.2% IV (the upper **Not Set**)", done: ({ session }) => check.sourceValue(session) },
        { label: "**DISTRIBUTION** Rectangular (the lower **Not Set**)", done: ({ session }) => check.sourceDistribution(session) }],
      apply: apply.source },
  ] },
  { title: "Uncertainty Budgets", workspace: "overview", isRoomy: true, views: BUDGET_VIEWS,
    intro: "In this chapter, you will learn how to create an uncertainty budget using the instruments we created in the previous chapter.", steps: [
    { id: "test-point-creation", title: "Test Point Creation", expandArea: true, views: POINT_VIEWS,
      targets: ({ session }) => check.point(session) ? pointRow(examplePoint(session)) : '[data-tour="add-measurement-point"]',
      body: ["A **TEST POINT** is a nominal value at which the quantity of interest is measured. Each test point is associated with a specific UUT and measurement area.",
        "In our example, the quantity of interest is the string’s length, and the test point is 5 meters."],
      goals: [{ label: `Create a new ${AREA} test point by clicking {plus}`, done: ({ session }) => check.point(session) },
        { label: "Set the test point VALUE to **5 m**: enter **5**, then select **m** in the Units drop-down menu", done: ({ session }) => check.pointValue(session) },
        { label: "Assign a UUT by clicking **Unassigned** and selecting the **Payne Scientific CS-5 Cotton String**", done: ({ session }) => check.pointUut(session) }],
      apply: apply.point },
    { id: "budget-tab", title: "Uncertainty Budget Tab", workspace: "budget", panel: BUDGET_PANEL,
      targets: () => firstVisible(BUDGET_MENU) || BUDGET_ADD,
      body: ["The **UNCERTAINTY BUDGET** tab is where you can create uncertainty budgets and view results for the selected test point."],
      goals: [{ label: `Open the error source menu for the ${AREA} uncertainty budget by clicking {plus}.`, done: () => all(BUDGET_MENU).length > 0 }],
      run: openBudgetMenu },
    { id: "error-sources", title: "Error Sources", workspace: "budget", panel: BUDGET_PANEL, usesMenu: true, enter: openBudgetMenu,
      targets: () => firstVisible(BUDGET_MENU) || BUDGET_ADD,
      body: ["This menu allows you to add error sources to your uncertainty budget."],
      lead: "Click each of the three error sources we defined in Chapter 2 to add them to the uncertainty budget. Scroll down in the menu to find them all:",
      goals: [{ label: `The CS-5 Cotton String’s **${SOURCE_NAME}**`, done: ({ session }) => check.sourceInBudget(session) },
        { label: "The **LT08 Tape Measure**’s uncertainty", done: ({ session }) => check.tapeInBudget(session) },
        { label: "The **LT08 Tape Measure**’s resolution", done: ({ session }) => check.resolutionInBudget(session) }],
      hint: () => !all(BUDGET_MENU).length && MENU_HINT,
      apply: apply.errorSources },
    { id: "repeatability", title: "Repeatability", workspace: "budget", panel: BUDGET_PANEL, usesMenu: true,
      enter: ({ stepDone }) => { if (!stepDone) openBudgetMenu(); },
      targets: () => firstVisible(REPEATABILITY_EDITOR, BUDGET_MENU, REPEATABILITY_ROW) || BUDGET_ADD,
      body: ["**REPEATABILITY** is the consistency of successive measurements of the same quantity under the same conditions. Its uncertainty is the sample standard deviation of the measurement results.",
        "For this example, let us say that you repeatedly measured the length of the string and obtained the following results, in meters:"],
      readings: READINGS.map(value => value.toFixed(3)),
      goals: [{ label: "Click the **Repeatability** error source. Enter each measurement in the Observations field and press {plus} or [[Enter]], then click {check} to save the uncertainty to the budget.", done: ({ session }) => check.repeatability(session) }],
      hint: ({ session }) => {
        const count = repeatabilityOf(session).length;
        if (count > 1) return "The budget has more than one Repeatability. Remove the extra one.";
        if (!count) return !all(`${BUDGET_MENU}, ${REPEATABILITY_EDITOR}`).length && MENU_HINT;
        return count === 1 && "The saved measurements do not match the ten above. Click the error limit in the highlighted row to correct them.";
      },
      apply: apply.repeatability,
      // A calculator already open would cover the results that come next.
      run: () => all(`${REPEATABILITY_EDITOR} [aria-label="Close repeatability"]`)[0]?.click() },
    { id: "results", title: "Results", workspace: "budget", panel: BUDGET_PANEL,
      targets: () => [".budget-results-card.final", ".contribution-plot", ".budget-decision-results"],
      body: ["The **FINAL RESULTS** table shows the combined uncertainty and expanded uncertainty of the measurement result.",
        "The bar chart shows the relative contribution of each error source to the resulting uncertainty.",
        "**PFA** and **PFR** results are displayed at the bottom of the page."] },
  ] },
  { title: "Instrument Tables", workspace: "overview", isRoomy: true, views: TABLE_VIEWS,
    intro: "In Chapter 2, you learned how to create instruments. In this chapter, you will learn how to copy and paste instruments and customize the instrument tables.", steps: [
    { id: "duplicate-instruments", title: "Duplicate Instruments",
      targets: () => panelOf(UUT_TABLE),
      body: ["Instruments can be copied and pasted by right-clicking anywhere on the instrument row and selecting **Copy Instrument**, then right-clicking again and selecting **Paste Instrument**.",
        "Let us say that you would like to create a new UUT which is a set of three cotton strings."],
      lead: "Copy and paste the existing UUT, then change the new instrument and press [[Enter]]:",
      goals: [{ label: "Paste a copy of the CS-5 Cotton String", done: ({ session }) => check.secondUut(session) },
        { label: "**MODEL** change CS-5 to **CS-567**", done: ({ session }) => check.identity(findStringSet(session), STRING_SET, "model") },
        { label: "**NAME** change Cotton String to **Cotton String Set**", done: ({ session }) => check.identity(findStringSet(session), STRING_SET, "description") }],
      note: "Note: You may use [[Ctrl]]+[[C]] to copy and [[Ctrl]]+[[V]] to paste. First select the entire instrument row by clicking the empty area of its DESCRIPTION cell.",
      apply: apply.duplicateUut },
    { id: "duplicate-ranges", title: "Duplicate Ranges",
      targets: setCell(""),
      body: ["Ranges can be copied and pasted by right-clicking the Range cell and selecting **Copy Range**, then right-clicking again and selecting **Paste Range**.",
        "Let us use the existing range to create two more ranges for 6-meter and 7-meter cotton strings."],
      lead: "Copy the range of the CS-567 Cotton String Set and paste it two times, then change the new ranges, pressing [[Enter]] to save each one:",
      goals: [{ label: "Paste two more ranges, for a total of three", done: ({ session }) => check.threeRanges(session) },
        { label: "**RANGE (2)** 6 m", done: ({ session }) => check.fixedRange(findStringSet(session), 6) },
        { label: "**RANGE (3)** 7 m", done: ({ session }) => check.fixedRange(findStringSet(session), 7) }],
      note: "Note: You may use [[Ctrl]]+[[C]] to copy and [[Ctrl]]+[[V]] to paste. First select the range by clicking the empty area of its RANGE cell.",
      apply: apply.duplicateRanges },
    { id: "reorder-instruments", title: "Reorder Instruments",
      targets: setCell(".instrument-order-controls"),
      body: ["Instruments can be reordered within their measurement areas by clicking the {up} and {down} buttons to the left of their DESCRIPTION."],
      goals: [{ label: "Move the CS-567 Cotton String Set to the top of the UUT table by clicking {up}.", done: ({ session }) => check.setOnTop(session) }],
      apply: apply.reorder },
    { id: "custom-columns", title: "Custom Columns",
      targets: ({ session }) => check.column(session) ? `${UUT_TABLE} th[data-instrument-column="custom:${customColumn(session).key}"]` : columnGap(),
      body: ["You can add custom columns to the instrument tables by hovering between columns above the header row and clicking the {plus} button that appears.",
        "Rename custom columns by clicking on the column name."],
      goals: [{ label: "Hover above the border between the TOLERANCE and RESOLUTION columns and press {plus}", done: ({ session }) => check.column(session) },
        { label: `Rename the column to **${CUSTOM_COLUMN}**`, done: ({ session }) => check.columnName(session) }],
      apply: apply.column },
    { id: "merge-custom-cells", title: "Merge Custom Cells",
      targets: ({ session }) => `${UUT_TABLE} [data-instrument-column="custom:${customColumn(session)?.key}"], ${UUT_TABLE} [data-custom-column="custom:${customColumn(session)?.key}"]`,
      body: ["When an instrument has two adjacent cells within a custom column that are the same, they automatically merge to reduce clutter.",
        "Let us say that the CS-5 Cotton String and the CS-567 Cotton String Set both have ICP Use Codes of “A”."],
      lead: `Enter **A** into each of the ${CUSTOM_COLUMN} fields, pressing [[Enter]] to save each one:`,
      goals: [{ label: "All three CS-567 ranges. Notice that the cells merge together.", done: ({ session }) => check.columnValue(session, findStringSet(session)) },
        { label: "The CS-5 Cotton String", done: ({ session }) => check.columnValue(session, findString(session)) }],
      apply: apply.columnValues },
    { id: "resize-columns", title: "Resize Columns", isAnyTarget: true,
      targets: () => `${UUT_TABLE} .instrument-column-resize-handle, ${TMDE_TABLE} .instrument-column-resize-handle`,
      body: ["The columns of the instrument tables can be resized by clicking and dragging the border between two column headers."],
      enter: ({ memo }) => { memo.columnWidths = columnWidths(); },
      goals: [{ label: "Resize any column.", done: ({ memo }) => memo.columnWidths !== undefined && columnWidths() !== memo.columnWidths }],
      run: async () => {
        for (let count = 0; count < 5; count += 1) {
          all(`${UUT_TABLE} th[data-instrument-column="description"] .instrument-column-resize-handle`)[0]
            ?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
          await pause(30);
        }
      } },
  ] },
  { title: "Test Points Table", expandArea: true, views: POINT_VIEWS,
    intro: "In Chapter 3, you learned how to create a single test point. In this chapter, you will learn how to edit, copy, and paste test points, as well as customize the Test Points table.", steps: [
    { id: "enlarge-table", title: "Enlarge Test Points Table",
      targets: () => [".session-info-block .session-section-toggle", '[data-tour="session-requirements"] .session-section-toggle', ".sidebar-resizer"],
      body: ["Remember that you can minimize the **SESSION INFO** and **RISK & MITIGATION INPUTS** sections to give the Test Points table more vertical space.",
        "Additionally, you can drag the splitter bar to the right for more horizontal space."],
      enter: ({ memo, view }) => { memo.sidebarWidth = view.sidebarWidth; },
      goals: [{ label: "Minimize the **SESSION INFO** section", done: ({ view }) => !view.isSessionInfoOpen },
        { label: "Minimize the **RISK & MITIGATION INPUTS** section", done: ({ view }) => !view.isRequirementsOpen },
        { label: "Drag the splitter bar to the right", done: ({ view, memo }) => view.sidebarAutoFit || view.workspacePane === "points" || view.sidebarWidth > memo.sidebarWidth + 10 }],
      run: ctx => {
        setPanels(false)(ctx);
        ctx.api.editView({ workspacePane: "split", sidebarAutoFit: false, instrumentAutoFit: false,
          sidebarWidth: Math.max(ctx.view.sidebarWidth, Math.min(ctx.view.sidebarWidth + 200, window.innerWidth - 560)) });
      } },
    { id: "duplicate-points", title: "Duplicate Test Points",
      targets: ({ session }) => pointsOf(session).map(point => pointRow(point)),
      body: ["Test points can be copied and pasted by right-clicking anywhere on the test point row and selecting **Copy Point**, then right-clicking again and selecting **Paste Point**.",
        "Let us say we want to evaluate each of the strings in the new CS-567 Cotton String Set. We will use some shortcuts to create the 3 new test points that we need."],
      goals: [{ label: "Copy the existing test point and paste it to create a duplicate test point.", done: ({ session }) => check.points(session, 5, 2) }],
      note: "Note: You may use [[Ctrl]]+[[C]] to copy and [[Ctrl]]+[[V]] to paste.",
      apply: apply.duplicatePoint },
    { id: "point-shortcut", title: "New Test Point Shortcut",
      targets: ({ session }) => newPoints(session).map(point => pointRow(point, '[data-sidebar-column="value"]')),
      // On the original, Ctrl+Enter moves down into the copy instead.
      needs: ({ session }) => !check.points(session, 5, 2) && "The new 5 m test point was changed. [[Ctrl]]+[[Enter]] adds a test point only from the last row; from the row above, it moves down to the next one.",
      body: ["Another way to create test points is by pressing [[Ctrl]]+[[Enter]] while the Value field is selected on the last test point.",
        "Test points created in this way are assigned to the same UUT as the preceding test point."],
      goals: [{ label: "Click the VALUE field of the new 5 m test point, the highlighted one in the last row. Press [[Ctrl]]+[[Enter]] and enter **6**", done: ({ session }) => check.points(session, 5, 2) && check.points(session, 6) },
        { label: "With the value field still selected, press [[Ctrl]]+[[Enter]] again, enter **7**, and press [[Enter]]", done: ({ session }) => check.points(session, 7) }],
      apply: apply.morePoints },
    { id: "select-points", title: "Select Multiple Test Points",
      targets: ({ session }) => setPoints(session).map(point => pointRow(point)),
      needs: ({ session }) => setPoints(session).length < 3 && "One of the three new test points is missing.",
      body: ["Multiple test points can be selected at the same time. Hold [[Ctrl]] while clicking on test points to select each one.",
        "Alternatively, select a single test point, then [[Shift]]+click another to select that point and each point in between."],
      // The last point typed in 5.3 is still selected, and Ctrl+click would deselect it.
      enter: ({ api, stepDone }) => { if (!stepDone) api.deselectPoints(); },
      hint: ({ session, selectedPointIds }) => {
        const points = setPoints(session), left = points.filter(point => !selectedPointIds.includes(point.id));
        if (points.length < 3 || left.length === 3 || check.setAssigned(session, 7)) return null;
        if (left.length) return `Still to select: ${left.map(point => `**${5 + points.indexOf(point)} m**`).join(" and ")}. Hold [[Ctrl]] and click.`;
        return selectedPointIds.includes(examplePoint(session).id) && "The first 5 m test point is selected too. Hold [[Ctrl]] and click its row to leave it out.";
      },
      goals: [{ label: "Select the three new test points: the highlighted **5 m**, **6 m**, and **7 m**",
          done: ({ session, selectedPointIds }) => check.setAssigned(session, 7) || (!selectedPointIds.includes(examplePoint(session)?.id)
            && setPoints(session).filter(point => selectedPointIds.includes(point.id)).length === 3) },
        { label: "Click the name in their UUT field and select **Payne Scientific CS-567 Cotton String Set**", done: ({ session }) => [5, 6, 7].every(meters => check.setAssigned(session, meters)) }],
      apply: apply.assignSet },
    { id: "instrument-tags", title: "Instrument Tags", workspace: "overview", views: [...POINT_VIEWS, ...TABLE_VIEWS],
      targets: ({ session }) => [pointsOf(session).map(point => pointRow(point, '[data-sidebar-column="uut"]')), setCell(".cell-description")({ session })],
      body: ["We have reassigned the UUT for these three points, but because the UUTs have similar descriptions it is difficult to tell them apart at a glance.",
        "For this reason, you may assign a **TAG** to any instrument, which is simply a nickname to assist with identification."],
      goals: [{ label: `Click on the DESCRIPTION of the Cotton String Set, then enter **${SET_TAG}** in the TAG field and press [[Enter]].`, done: ({ session }) => check.tag(session) }],
      apply: apply.tag },
    { id: "delete-points", title: "Delete Test Points", temporary: true,
      targets: ({ session }) => pointsOf(session).map(point => pointRow(point)),
      body: ["Delete a test point by right-clicking it and selecting **Delete 1 Point**, or by selecting it and pressing the [[Delete]] key. Multiple points can be deleted at the same time."],
      enter: ({ memo, session, stepDone }) => { if (!stepDone) memo.pointCount = pointsOf(session).length; },
      goals: [{ label: "Delete any of the test points.", done: ({ session, memo }) => pointsOf(session).length < (memo.pointCount ?? 4) }],
      note: "Note: Don’t worry, we will undo this!",
      apply: apply.deletePoint },
    { id: "undo-redo", title: "Undo and Redo",
      targets: ({ session }) => pointsOf(session).map(point => pointRow(point)),
      body: ["Undo any action by pressing [[Ctrl]]+[[Z]]. Redo any action by pressing [[Ctrl]]+[[Y]]."],
      // Arriving here without a deletion to undo, from the chapter list or after
      // undoing it early, would leave Ctrl+Z to undo something else.
      enter: ({ api, memo, session, stepDone }) => {
        const count = pointsOf(session).length;
        if (!stepDone && !(count < memo.pointCount)) { memo.pointCount = count; api.updateSession(apply.deletePoint(session)); }
        memo.canUndo = true;
      },
      goals: [{ label: "Press [[Ctrl]]+[[Z]] to bring back the test point you deleted.", done: ({ session, memo }) => Boolean(memo.canUndo) && pointsOf(session).length >= memo.pointCount }],
      run: ({ api }) => api.undo(), rebuild: true },
  ] },
];

export const TUTORIAL_CHAPTERS = CHAPTERS.map((chapter, index) => ({ number: index + 1, title: chapter.title, intro: chapter.intro }));

// Each chapter opens with its own introduction card, then its numbered steps.
export const TUTORIAL_STEPS = CHAPTERS.flatMap((chapter, chapterIndex) => {
  const shared = { chapter: chapterIndex + 1, workspace: chapter.workspace, isRoomy: chapter.isRoomy, expandArea: chapter.expandArea, views: chapter.views };
  return [
    { ...shared, id: `chapter-${chapterIndex + 1}`, isIntro: true, title: chapter.title, body: [chapter.intro] },
    ...chapter.steps.map((step, index) => ({ ...shared, ...step, number: `${chapterIndex + 1}.${index + 1}` })),
  ];
});
// The control to press next so that a step's part of the app is expanded, from
// the outside in, or nothing when all of it already is.
export const nextToExpand = (step, ctx) => (step.views || []).flatMap(all)[0] || step.opens?.(ctx) || null;
export const stepIndexOf = id => TUTORIAL_STEPS.findIndex(step => step.id === id);

// Everything the steps before `index` would have left behind. Each apply only
// fills in what is missing, so this never overwrites work that already counts.
export const buildExample = (session, index) => TUTORIAL_STEPS.slice(0, index)
  .reduce((next, step) => step.apply && !step.temporary ? step.apply(next) : next, session);
export { lengthAreaKey };
