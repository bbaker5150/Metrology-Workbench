import { createDynamicDefinition, createDynamicComponent, resolveDynamicComponent } from "../../../utils/dynamicBudgetComponents";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UncertaintyBudgetTable from "./UncertaintyBudgetTable";

const contributionShares = (container) =>
  Object.fromEntries(
    Array.from(container.querySelectorAll("[data-contribution-label]")).map(
      (row) => [
        row.dataset.contributionLabel,
        Number(row.dataset.contributionPercentage),
      ],
    ),
  );

const renderDirectBudget = (overrides = {}) => {
  const props = {
    components: [
      {
        id: "measurement-equation",
        name: "Measurement Equation Uncertainty",
        sourcePointLabel: "Measurement Equation",
        type: "B",
        value: 1,
        unit: "in-oz",
        distribution: "Other (Std. Unc.)",
        isCore: true,
      },
    ],
    calcResults: {
      combined_uncertainty: 1,
      effective_dof: Infinity,
      k_value: 2,
      expanded_uncertainty: 2,
    },
    referencePoint: { name: "Torque", unit: "in-oz" },
    uncertaintyConfidence: 95,
    measurementType: "direct",
    hasTmde: true,
    onAddManualComponent: vi.fn(),
    onOpenRepeatability: vi.fn(),
    ...overrides,
  };

  const view = render(<UncertaintyBudgetTable {...props} />);
  return { ...props, ...view };
};

const derivedApproximationGroups = (finalOverrides = {}) => [
  {
    id: "equation_approximation",
    kind: "equation",
    label: "Measurement Equation Approximation",
    unit: "V",
    rows: [],
    results: {},
  },
  {
    id: "final_budget",
    kind: "final",
    label: "Voltage Uncertainty Budget",
    unit: "V",
    components: [],
    results: {
      combined: 1,
      effective_dof: Infinity,
      k_value: 2,
      expanded: 2,
    },
    ...finalOverrides,
  },
];

describe("UncertaintyBudgetTable direct budget actions", () => {
  it.each([['rho', 'ρ'], ['alpha', 'α'], ['omega', 'ω'], ['Theta', 'Θ'], ['rho_water', 'ρ_water'], ['ρ', 'ρ'], ['a', 'a']])(
    'uses the displayed symbol for unnamed %s budgets without renaming the input binding', (symbol, displayed) => {
      const add = vi.fn();
      const group = { id: `input_${symbol}_0`, kind: 'input', variable: symbol, variableType: '',
        label: ' Uncertainty Budget', unit: 'V', components: [], results: {} };
      const { rerender } = render(<UncertaintyBudgetTable measurementType="derived" onAddTmdeToBudget={add}
        calcResults={{ calculatedBudgetGroups: [group] }} />);
      expect(screen.getByRole('heading', { name: `${displayed} Uncertainty Budget` })).toHaveClass('budget-symbol-heading');
      fireEvent.click(screen.getByRole('button', { name: 'Add component to budget' }));
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ variableSymbol: symbol, variableType: '',
        label: displayed, tableLabel: `${displayed} Uncertainty Budget` }), expect.anything());
      // Incomplete calculations use the other group producer and retain the
      // same rendered symbol even when its saved label contains the raw name.
      rerender(<UncertaintyBudgetTable measurementType="derived" calcResults={{ calculatedBudgetGroups: [{ ...group,
        id: `input_${symbol}`, variableSymbol: symbol, label: `${symbol} Uncertainty Budget` }] }} />);
      expect(screen.getByRole('heading', { name: `${displayed} Uncertainty Budget` })).toHaveClass('budget-symbol-heading');
    });

  it('keeps an explicitly assigned variable name as the budget title', () => {
    render(<UncertaintyBudgetTable measurementType="derived" calcResults={{ calculatedBudgetGroups: [{
      id: 'input_rho', kind: 'input', variable: 'rho', variableType: 'Density',
      label: 'Density Uncertainty Budget', unit: 'kg/m^3', components: [], results: {},
    }] }} />);
    expect(screen.getByRole('heading', { name: 'Density Uncertainty Budget' })).not.toHaveClass('budget-symbol-heading');
  });

  it('preserves the input budget section and its menu anchor as calculations become pending or empty', () => {
    const source = { id: 'reader', name: 'Reader uncertainty', type: 'B', value_native: 1, unit_native: 'V', isCore: true };
    const group = { id: 'input_v_0', kind: 'input', variable: 'v', variableType: 'Voltage',
      label: 'Voltage Uncertainty Budget', nominalPoint: { value: 10, unit: 'V' }, unit: 'V', components: [source], results: {} };
    const props = { measurementType: 'derived', referencePoint: { value: 10, unit: 'V' }, onAddTmdeToBudget: vi.fn() };
    const { rerender } = render(<UncertaintyBudgetTable {...props} calcResults={{ calculatedBudgetGroups: [group] }} />);
    const anchor = screen.getByRole('button', { name: 'Add component to budget' });
    const section = anchor.closest('.budget-section-row');
    anchor.focus();
    rerender(<UncertaintyBudgetTable {...props} calcResults={{ calculatedBudgetGroups: [{ ...group,
      id: 'input_v', variableSymbol: 'v', components: [{ ...source, value_native: null, pendingReason: 'Unit mismatch' }] }] }} />);
    expect(screen.getByRole('button', { name: 'Add component to budget' })).toBe(anchor);
    expect(anchor).toHaveFocus();
    rerender(<UncertaintyBudgetTable {...props} calcResults={{ calculatedBudgetGroups: [{ ...group, components: [] }] }} />);
    expect(screen.getByRole('button', { name: 'Add component to budget' })).toBe(anchor);
    expect(anchor.closest('.budget-section-row')).toBe(section);
    expect(anchor).toHaveFocus();
  });

  it.each(['final', 'input'])('renders a saved %s budget with null original inputs and preserves its distribution controls', kind => {
    // The session API serializes absent original_input fields as explicit null.
    const components = JSON.parse(JSON.stringify([
      { id: 'divisor-source', name: 'Saved divisor source', type: 'B', value_native: .1, unit_native: 'V',
        originalInput: null, distributionDivisor: '2.000', distribution: 'Normal' },
      { id: 'named-source', name: 'Saved named source', type: 'B', value_native: .2, unit_native: 'V',
        originalInput: null, distribution: 'Triangular' },
    ]));
    const onComponentUpdate = vi.fn();
    renderDirectBudget({ components, onComponentUpdate,
      measurementType: kind === 'input' ? 'derived' : 'direct',
      referencePoint: { value: 10, unit: 'V' },
      calcResults: { calculatedBudgetGroups: [{ id: 'saved-budget', kind, label: 'Voltage Uncertainty Budget',
        variable: 'v', variableType: 'Voltage', nominalPoint: { value: 10, unit: 'V' }, unit: 'V', components, results: {} }] },
    });
    const divisor = screen.getByRole('button', {name:'Error limit distribution for Saved divisor source'});
    const named = screen.getByRole('button', {name:'Error limit distribution for Saved named source'});
    expect(divisor).toHaveTextContent('Normal (95.45%');
    expect(named).toHaveTextContent('Triangular');
    fireEvent.click(divisor);
    expect(screen.getByRole('listbox').closest('.inline-menu-select-menu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', {name:'Rectangular', exact:true}));
    expect(onComponentUpdate).toHaveBeenCalledWith('divisor-source', { distribution: '1.732' }, expect.objectContaining({ originalInput: null }));
    fireEvent.keyDown(named, {key:'ArrowDown'});
    expect(screen.getByRole('option', {name:'Triangular'})).toHaveFocus();
    fireEvent.keyDown(document.activeElement, {key:'Home'});
    fireEvent.keyDown(document.activeElement, {key:'ArrowDown'});
    fireEvent.keyDown(document.activeElement, {key:'Enter'});
    expect(onComponentUpdate).toHaveBeenCalledWith('named-source', { distribution: 'Rectangular' }, expect.objectContaining({ originalInput: null }));
    expect(named).toHaveFocus();
  });
  it("always shows the final contribution chart even with an old hidden preference", async () => {
    const view = renderDirectBudget({ showContribution: false, calcResults: {
      combined_uncertainty: 1, expanded_uncertainty: 2, k_value: 2,
      calculatedBudgetComponents: [{ id: 'source', name: 'Source', value_native: 1 }],
    } });
    expect(screen.queryByRole('button', { name: /contribution chart/i })).toBeNull();
    await waitFor(() => expect(view.container.querySelector('.budget-final-support .bargraph-container')).toBeInTheDocument());
  });
  it("shows propagation details in the table warning triangle", () => {
    const warning = 'The linear budget may understate this input.';
    renderDirectBudget({ measurementType: 'derived', propagationWarnings: [warning],
      calcResults: { calculatedBudgetGroups: derivedApproximationGroups() } });
    expect(screen.getByRole('img', { name: `Calculation warning: ${warning}` })).toHaveAttribute('title', warning);
    expect(screen.queryByRole('button', { name: 'Re-evaluate with Monte Carlo' })).not.toBeInTheDocument();
  });
  it("keeps manually added components at the bottom of the budget", () => {
    const { container } = renderDirectBudget({
      components: [
        {
          id: "manual-saved",
          name: "Operator influence",
          type: "B",
          value: 0.1,
          value_native: 0.1,
          unit_native: "V",
          distribution: "Rectangular",
          distributionDivisor: "1.732",
          isManual: true,
          isInlineManual: true,
          inlineDraft: false,
          originalInput: {
            inputMode: "standard",
            standardUncertainty: "0.1",
            unit: "V",
          },
        },
        {
          id: "uut-resolution",
          name: "UUT Resolution",
          type: "B",
          value: 0.02,
          value_native: 0.02,
          unit_native: "V",
          distribution: "Rectangular (resolution)",
          isResolution: true,
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    const rows = Array.from(
      container.querySelectorAll(".uncertainty-budget-table tbody > tr"),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("UUT Resolution");
    expect(rows[1]).toHaveTextContent("Operator influence");
  });

  it("numbers repeated resolution rows immediately without another source type", () => {
    const makeComponent = (id, name) => ({
      id,
      componentId: id,
      name,
      type: "B",
      value: 0.01,
      value_native: 0.01,
      unit_native: "V",
      distribution: "Rectangular (resolution)",
      isResolution: name === "UUT Resolution",
      isBudgetInstance: true,
      quantity: 1,
    });
    const { container } = renderDirectBudget({
      components: [
        makeComponent("resolution-1", "UUT Resolution"),
        makeComponent("resolution-2", "UUT Resolution"),
        makeComponent("resolution-3", "UUT Resolution"),
        makeComponent("accuracy-1", "Reference DMM - Tolerance"),
        makeComponent("accuracy-2", "Reference DMM - Tolerance"),
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    const labels = Array.from(
      container.querySelectorAll(
        ".uncertainty-budget-table tbody > tr > td:first-child",
      ),
      (cell) => cell.textContent.trim(),
    );
    expect(labels).toEqual([
      "UUT Resolution",
      "UUT Resolution (2)",
      "UUT Resolution (3)",
      "Reference DMM - Tolerance",
      "Reference DMM - Tolerance (2)",
    ]);
  });

  it("explains distribution deviations with spec and current values", () => {
    renderDirectBudget({
      components: [
        {
          id: "accuracy",
          name: "DMM Accuracy",
          sourcePointLabel: "10 V",
          type: "B",
          value: 1,
          unit: "V",
          distribution: "Normal",
          distributionDivisor: "2",
          isCore: true,
          specOverride: true,
          specBaseline: {
            distributionOverridden: true,
            distributionLabel: "Rectangular",
          },
        },
      ],
    });

    expect(
      screen.getByTitle(
        /Distribution changed from Rectangular \(spec\) to Normal \(current\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("adds budget components through one 'Add component to budget' button", () => {
    const onAddTmdeToBudget = vi.fn();
    renderDirectBudget({ onAddTmdeToBudget });

    // The separate settings cog is gone; Add / Repeatability / manual component
    // now live in the single Add menu (owned by the panel picker).
    expect(
      screen.queryByTitle("Settings for Torque Uncertainty Budget"),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Add component to budget" }),
    );
    expect(onAddTmdeToBudget).toHaveBeenCalledOnce();
    // The scope tells that menu it may offer a manual component and repeatability
    // for this direct final budget.
    expect(onAddTmdeToBudget.mock.calls[0][0]).toMatchObject({
      kind: "final",
      canAddManual: true,
      canAddRepeatability: true,
    });
    expect(onAddTmdeToBudget.mock.calls[0][0]).not.toHaveProperty(
      "canAddPropagation",
    );
  });

  it("shows a range warning beside the add-component button", () => {
    renderDirectBudget({
      onAddTmdeToBudget: vi.fn(),
      rangeWarningsByGroup: {
        final: [{ componentId: "outside-range", name: "Voltage accuracy", reason: "Test Point 5 V does not fall within error source range: 10 to 20 V." }],
      },
    });

    const addButton = screen.getByRole("button", {
      name: "Add component to budget",
    });
    const warning = screen.getByLabelText(
      "Voltage accuracy: Test Point 5 V does not fall within error source range: 10 to 20 V.",
    );
    expect(warning).toHaveAttribute("title", "Voltage accuracy: Test Point 5 V does not fall within error source range: 10 to 20 V.");
    expect(warning.parentElement).toBe(addButton.parentElement);
  });

  it("renders uncertainty at a fixed precision without nominal table data", () => {
    renderDirectBudget({
      components: [
        {
          id: "measurement-equation",
          name: "Measurement Equation Uncertainty",
          sourcePointLabel: "Nominal 12.34567",
          type: "B",
          value: 1.234567,
          unit: "V",
          distribution: "Other (Std. Unc.)",
          isCore: true,
        },
      ],
      referencePoint: { name: "Voltage", unit: "V" },
    });

    expect(screen.getByText("±1.235 V")).toBeInTheDocument();
    expect(screen.queryByText("Nominal 12.34567")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: "Source / Nominal" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: "DOF" }),
    ).not.toBeInTheDocument();

    // Sig figs are no longer user-configurable — no per-table settings cog.
    expect(
      screen.queryByTitle("Settings for Voltage Uncertainty Budget"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Uncertainty Sig Figs"),
    ).not.toBeInTheDocument();
  });

  it("shows clean instrument descriptions and DOF only for Type A rows", () => {
    renderDirectBudget({
      components: [
        {
          id: "tmde-accuracy",
          name: "Mock DMM - Accuracy",
          sourceDisplayName: "Cox Flowmeter CPT-84-AN-C-C02",
          sourcePointLabel: "10 V",
          type: "B",
          value: 1,
          unit: "V",
          distribution: "Normal",
          distributionDivisor: "2",
          sourceTmdeId: "tmde-1",
        },
        {
          id: "repeatability",
          name: "Repeatability",
          sourcePointLabel: "N=10",
          type: "A",
          value: 0.2,
          unit: "V",
          value_native: 0.2,
          unit_native: "V",
          distribution: "Normal",
          dof: 9,
        },
      ],
    });

    expect(screen.getByText("Cox Flowmeter CPT-84-AN-C-C02")).toBeInTheDocument();
    expect(screen.queryByText("Mock DMM - Accuracy")).not.toBeInTheDocument();
    expect(screen.queryByText("10 V")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "DOF" })).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
  });

  it("renders every budget table at the same fixed precision", () => {
    renderDirectBudget({
      measurementType: "derived",
      referencePoint: { name: "Power", unit: "W" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "voltage-input",
            kind: "input",
            label: "Voltage Uncertainty Budget",
            variableType: "Voltage",
            unit: "V",
            components: [
              {
                id: "voltage-source",
                name: "Voltage source",
                sourcePointLabel: "10 V",
                type: "B",
                value: 1.234567,
                unit: "V",
                distribution: "Other (Std. Unc.)",
                isCore: true,
              },
            ],
            results: {
              combined: 1.234567,
              effective_dof: Infinity,
              k_value: 2,
              expanded: 2.469134,
            },
          },
          {
            id: "current-input",
            kind: "input",
            label: "Current Uncertainty Budget",
            variableType: "Current",
            unit: "A",
            components: [
              {
                id: "current-source",
                name: "Current source",
                sourcePointLabel: "2 A",
                type: "B",
                value: 7.654321,
                unit: "A",
                distribution: "Other (Std. Unc.)",
                isCore: true,
              },
            ],
            results: {
              combined: 7.654321,
              effective_dof: Infinity,
              k_value: 2,
              expanded: 15.308642,
            },
          },
        ],
      },
    });

    expect(screen.getAllByText("±1.235 V")).toHaveLength(1);
    expect(screen.getAllByText("±7.654 A")).toHaveLength(1);
    expect(screen.getByText("1.234567 V")).toBeInTheDocument();
    expect(screen.getByText("7.654321 A")).toBeInTheDocument();

    // No per-table sig-fig control remains — precision is fixed for every table.
    expect(
      screen.queryByLabelText("Uncertainty Sig Figs"),
    ).not.toBeInTheDocument();
  });

  it("switches derived propagation methods and shows the fixed Type B approximation", () => {
    const onTrials = vi.fn();
    const onMethod = vi.fn();
    renderDirectBudget({
      measurementType: "derived",
      calcResults: {
        calculatedBudgetGroups: derivedApproximationGroups({
            components: [
              {
                id: "risk8_monte_carlo_uncertainty",
                name: "Monte Carlo Approximation",
                type: "B",
                value_native: 1.5,
                unit_native: "V",
                dof: 24,
                distribution: "Standard uncertainty (k=1)",
                distributionDivisor: 1,
                isCore: true,
                isPropagationSummary: true,
                propagationMethod: "montecarlo",
                trials: 25000,
              },
            ],
            results: {
              combined: 1.5,
              effective_dof: 24,
              k_value: 2.064,
              expanded: 3.096,
            },
          }),
      },
      referencePoint: { name: "Voltage", unit: "V" },
      budgetPropagationMethod: "montecarlo",
      monteCarloTrials: 25000,
      onMonteCarloTrialsChange: onTrials,
      onPropagationMethodChange: onMethod,
    });

    expect(screen.queryByText("Risk 8.0 Monte Carlo")).not.toBeInTheDocument();
    expect(screen.getByText("Monte Carlo Approximation")).toBeInTheDocument();
    expect(screen.getByText("Standard uncertainty (k=1)")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByLabelText("Use Monte Carlo approximation")).toBeChecked();
    expect(screen.getByLabelText("Monte Carlo trials")).toHaveValue(25000);
    expect(screen.getByLabelText("Monte Carlo trials")).toBeEnabled();
    expect(screen.getAllByText("24.00")).toHaveLength(2);
    // k=1 means the approximation's tolerance limit and standard uncertainty
    // are intentionally identical. Results cards retain calculation precision
    // separately from the table's fixed four-significant-digit formatting.
    expect(screen.getAllByText("±1.500 V")).toHaveLength(2);
    expect(screen.getByText("1.5 V")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Monte Carlo trials"), {
      target: { value: "50000" },
    });
    fireEvent.blur(screen.getByLabelText("Monte Carlo trials"));
    expect(onTrials).toHaveBeenCalledWith(50000);
    fireEvent.change(screen.getByLabelText("Monte Carlo trials"), { target: { value: "100.5" } });
    fireEvent.blur(screen.getByLabelText("Monte Carlo trials"));
    expect(onTrials).toHaveBeenLastCalledWith(100);
    expect(screen.getByLabelText("Monte Carlo trials")).toHaveValue(100);
    fireEvent.change(screen.getByLabelText("Monte Carlo trials"), { target: { value: "101.5" } });
    fireEvent.blur(screen.getByLabelText("Monte Carlo trials"));
    expect(onTrials).toHaveBeenLastCalledWith(102);
    fireEvent.click(screen.getByLabelText("Use Monte Carlo approximation"));
    expect(onMethod).toHaveBeenCalledWith("equation");
    expect(
      screen.queryByRole("button", { name: /Remove Monte Carlo/i }),
    ).not.toBeInTheDocument();
  });

  it("defaults a newly enabled Monte Carlo method to 10,000 trials", () => {
    renderDirectBudget({
      measurementType: "derived",
      calcResults: {
        calculatedBudgetGroups: derivedApproximationGroups(),
      },
      budgetPropagationMethod: "montecarlo",
      onPropagationMethodChange: vi.fn(),
    });

    expect(screen.getByLabelText("Monte Carlo trials")).toHaveValue(10000);
    expect(screen.getByLabelText("Monte Carlo trials")).toBeEnabled();
  });

  it("shows the true expanded result and simplified derived headings", () => {
    renderDirectBudget({
      measurementType: "derived",
      referencePoint: { name: "Torque", unit: "in-oz" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "length-input",
            kind: "input",
            label: "Length (l) Uncertainty Budget",
            variableType: "Length",
            unit: "in",
            components: [],
            results: {
              combined: 0.00102,
              effective_dof: Infinity,
              k_value: 1.96,
              expanded: 0.00102 * 1.96,
            },
          },
        ],
      },
    });

    expect(
      screen.queryByRole("heading", { name: "Uncertainty Budget", level: 3 }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Length Uncertainty Budget", level: 4 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Length \(l\) Uncertainty Budget/i)).not.toBeInTheDocument();
    expect(screen.getByText("0.0019992 in.")).toBeInTheDocument();
    expect(screen.queryByText("0.002000 in.")).not.toBeInTheDocument();
  });

  it("limits result-card readouts to eight significant digits", () => {
    renderDirectBudget({
      calcResults: {
        combined_uncertainty: 0.00999981624765,
        effective_dof: Infinity,
        k_value: 2,
        expanded_uncertainty: 0.0199996324953,
      },
    });

    expect(screen.getByText("0.0099998162 in\u00b7ozf")).toBeInTheDocument();
    expect(screen.getByText("0.019999632 in\u00b7ozf")).toBeInTheDocument();
    expect(screen.queryByText(/0\.00999981624765/)).not.toBeInTheDocument();
    expect(
      screen.getByTitle("0.00999981624765"),
    ).toBeInTheDocument();
    expect(
      screen.getByTitle("0.0199996324953"),
    ).toBeInTheDocument();
  });

  it("keeps the Monte Carlo trial count visible but disabled for Taylor Series", () => {
    renderDirectBudget({
      measurementType: "derived",
      calcResults: {
        calculatedBudgetGroups: derivedApproximationGroups(),
      },
      budgetPropagationMethod: "linear",
      monteCarloTrials: 25000,
      onMonteCarloTrialsChange: vi.fn(),
      onPropagationMethodChange: vi.fn(),
    });

    const trials = screen.getByLabelText("Monte Carlo trials");
    expect(trials).toHaveValue(25000);
    expect(trials).toBeDisabled();
    expect(trials.closest(".budget-mc-trials")).toHaveClass("is-disabled");
  });

  it("does not offer Monte Carlo for direct budgets", () => {
    renderDirectBudget({
      measurementType: "direct",
      budgetPropagationMethod: "montecarlo",
      monteCarloTrials: 25000,
      onPropagationMethodChange: vi.fn(),
      onMonteCarloTrialsChange: vi.fn(),
    });

    expect(
      screen.queryByLabelText("Use Monte Carlo approximation"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Monte Carlo trials")).not.toBeInTheDocument();
    expect(screen.queryByText("Taylor Series")).not.toBeInTheDocument();
  });

  it("shows contribution graph from the bottom display setting", async () => {
    const view = renderDirectBudget({
      showContribution: true,
      setShowContribution: vi.fn(),
      components: [
        {
          id: "accuracy",
          name: "DMM Accuracy",
          type: "B",
          value: 10,
          value_native: 0.01,
          unit_native: "V",
          distribution: "Rectangular",
          isCore: true,
        },
      ],
      calcResults: {
        combined_uncertainty: 10,
        effective_dof: Infinity,
        k_value: 2,
        expanded_uncertainty: 20,
        calculatedBudgetComponents: [
          {
            id: "accuracy",
            name: "DMM Accuracy",
            value: 10,
            value_native: 0.01,
          },
          {
            id: "resolution",
            name: "UUT Resolution",
            value: 20,
            value_native: 0.02,
          },
        ],
      },
      referencePoint: { name: "Voltage", unit: "V" },
    });

    await waitFor(() => {
      expect(view.container.querySelector(".bargraph-container")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /contribution chart/i })).toBeNull();
    expect(contributionShares(view.container)).toEqual({
      "UUT Resolution": 80,
      "DMM Accuracy": 20,
    });
    expect(
      view.container.querySelector('[data-contribution-label="DMM Accuracy"]'),
    ).toHaveAttribute("title", expect.stringContaining("Variance contribution"));
  });

  it("keeps repeated sources as separate contribution rows", async () => {
    const view = renderDirectBudget({
      showContribution: true,
      setShowContribution: vi.fn(),
      calcResults: {
        combined_uncertainty: 1,
        effective_dof: Infinity,
        k_value: 2,
        expanded_uncertainty: 2,
        calculatedBudgetComponents: [
          {
            id: "resolution-1",
            name: "UUT Resolution",
            value_native: 0.01,
          },
          {
            id: "resolution-2",
            name: "UUT Resolution",
            value_native: 0.01,
          },
          {
            id: "accuracy-1",
            name: "DMM Accuracy",
            value_native: 0.02,
          },
        ],
      },
    });

    await waitFor(() =>
      expect(Object.keys(contributionShares(view.container))).toEqual(
        expect.arrayContaining([
          "DMM Accuracy",
          "UUT Resolution",
          "UUT Resolution (2)",
        ]),
      ),
    );
    const shares = contributionShares(view.container);
    expect(shares["DMM Accuracy"]).toBeCloseTo(66.6666666667, 8);
    expect(shares["UUT Resolution"]).toBeCloseTo(16.6666666667, 8);
    expect(shares["UUT Resolution (2)"]).toBeCloseTo(16.6666666667, 8);
  });

  it("updates an open contribution graph when the calculated budget changes", async () => {
    const baseProps = {
      components: [],
      showContribution: true,
      setShowContribution: vi.fn(),
      measurementType: "direct",
      referencePoint: { name: "Voltage", unit: "V" },
    };
    const makeResults = (accuracy) => ({
      combined_uncertainty: 1,
      effective_dof: Infinity,
      k_value: 2,
      expanded_uncertainty: 2,
      calculatedBudgetComponents: [
        {
          id: "accuracy",
          name: "DMM Accuracy",
          value_native: accuracy,
        },
        {
          id: "resolution",
          name: "UUT Resolution",
          value_native: 0.02,
        },
      ],
    });

    const view = render(
      <UncertaintyBudgetTable {...baseProps} calcResults={makeResults(0.01)} />,
    );
    await waitFor(() =>
      expect(contributionShares(view.container)).toEqual({
        "UUT Resolution": 80,
        "DMM Accuracy": 20,
      }),
    );

    view.rerender(
      <UncertaintyBudgetTable {...baseProps} calcResults={makeResults(0.02)} />,
    );

    await waitFor(() =>
      expect(contributionShares(view.container)).toEqual({
        "DMM Accuracy": 50,
        "UUT Resolution": 50,
      }),
    );
  });

  it("charts each Taylor Series input instead of the derived summary row", async () => {
    const view = renderDirectBudget({
      measurementType: "derived",
      budgetPropagationMethod: "equation",
      showContribution: true,
      setShowContribution: vi.fn(),
      referencePoint: { name: "Torque", unit: "in-oz" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "measurement_equation",
            kind: "equation",
            label: "Taylor Series Approximation",
            method: "equation",
            unit: "in-oz",
            rows: [
              {
                id: "length",
                name: "Length (l)",
                standardUncertainty: 0.001,
                unit: "in",
                sensitivityCoefficient: 2,
                contribution: 0.002,
              },
              {
                id: "weight",
                name: "Weight (w)",
                standardUncertainty: 0.0004,
                unit: "ozf",
                sensitivityCoefficient: 1,
                contribution: 0.0004,
              },
            ],
            results: { combined: 0.002 },
          },
          {
            id: "final_budget",
            kind: "final",
            label: "Torque Uncertainty Budget",
            unit: "in-oz",
            components: [
              {
                id: "taylor-summary",
                name: "Taylor Series Approximation",
                value_native: 0.00204,
                isPropagationSummary: true,
                distribution: "Standard uncertainty (k=1)",
              },
              {
                id: "uut-resolution",
                name: "UUT Resolution",
                contribution: 0.0001,
                distribution: "Rectangular (resolution)",
              },
            ],
            results: {},
          },
        ],
      },
    });

    await waitFor(() =>
      expect(view.container.querySelector(".contribution-plot-native")).toBeInTheDocument(),
    );
    const shares = contributionShares(view.container);
    expect(Object.keys(shares)).toEqual(
      expect.arrayContaining(["Length (l)", "Weight (w)", "UUT Resolution"]),
    );
    expect(shares).not.toHaveProperty("Taylor Series Approximation");
    const rawEquationVariance = 0.002 ** 2 + 0.0004 ** 2;
    const displayedEquationVariance = 0.00204 ** 2;
    const resolutionVariance = 0.0001 ** 2;
    const totalVariance = displayedEquationVariance + resolutionVariance;
    expect(shares["Length (l)"]).toBeCloseTo(
      ((0.002 ** 2 / rawEquationVariance) * displayedEquationVariance /
        totalVariance) *
        100,
      8,
    );
    expect(shares["Weight (w)"]).toBeCloseTo(
      ((0.0004 ** 2 / rawEquationVariance) * displayedEquationVariance /
        totalVariance) *
        100,
      8,
    );
    expect(shares["UUT Resolution"]).toBeCloseTo(
      (resolutionVariance / totalVariance) * 100,
      8,
    );
    expect(
      screen.getByRole("region", {
        name: "Taylor series uncertainty contribution",
      }),
    ).toBeInTheDocument();
  });

  it("allocates a derived input's contribution across each budget component", async () => {
    const view = renderDirectBudget({
      measurementType: "derived",
      budgetPropagationMethod: "equation",
      showContribution: true,
      setShowContribution: vi.fn(),
      referencePoint: { name: "Torque", unit: "in-oz" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "input_weight",
            kind: "input",
            variable: "w",
            variableType: "Weight",
            unit: "ozf",
            components: [
              {
                id: "weight-accuracy-1",
                name: "F-Class Weight - Accuracy",
                value_native: 0.002,
                unit_native: "ozf",
              },
              {
                id: "weight-accuracy-2",
                name: "F-Class Weight - Accuracy",
                value_native: 0.001,
                unit_native: "ozf",
              },
            ],
          },
          {
            id: "measurement_equation",
            kind: "equation",
            method: "equation",
            rows: [
              {
                id: "weight",
                variable: "w",
                variableType: "Weight",
                name: "Weight (w)",
                contribution: 0.01,
              },
            ],
            results: { combined: 0.01 },
          },
          {
            id: "final_budget",
            kind: "final",
            components: [
              {
                id: "taylor-summary",
                name: "Taylor Series Approximation",
                value_native: 0.01,
                isPropagationSummary: true,
              },
            ],
          },
        ],
      },
    });

    await waitFor(() =>
      expect(contributionShares(view.container)).toEqual({
        "F-Class Weight - Accuracy": 80,
        "F-Class Weight - Accuracy (2)": 20,
      }),
    );
  });

  it("charts Monte Carlo variable influence percentages", async () => {
    const view = renderDirectBudget({
      measurementType: "derived",
      budgetPropagationMethod: "montecarlo",
      showContribution: true,
      setShowContribution: vi.fn(),
      referencePoint: { name: "Torque", unit: "in-oz" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "measurement_equation",
            kind: "equation",
            label: "Monte Carlo Approximation",
            method: "montecarlo",
            unit: "in-oz",
            rows: [
              {
                id: "length",
                name: "Length (l)",
                standardUncertainty: 0.001,
                unit: "in",
                sensitivityCoefficient: 2,
                contribution: 0.002,
                influence: 0.25,
              },
              {
                id: "weight",
                name: "Weight (w)",
                standardUncertainty: 0.0004,
                unit: "ozf",
                sensitivityCoefficient: 1,
                contribution: 0.0004,
                influence: 0.75,
              },
            ],
            results: {},
          },
          {
            id: "final_budget",
            kind: "final",
            label: "Torque Uncertainty Budget",
            unit: "in-oz",
            components: [
              {
                id: "mc-summary",
                name: "Monte Carlo Approximation",
                value_native: 0.002,
                isPropagationSummary: true,
                distribution: "Standard uncertainty (k=1)",
              },
              {
                id: "uut-resolution",
                name: "UUT Resolution",
                contribution: 0.001,
                distribution: "Rectangular (resolution)",
              },
            ],
            results: {},
          },
        ],
      },
    });

    await waitFor(() =>
      expect(view.container.querySelector(".contribution-plot-native")).toBeInTheDocument(),
    );
    const shares = contributionShares(view.container);
    expect(shares["Length (l)"]).toBeCloseTo(20, 10);
    expect(shares["UUT Resolution"]).toBeCloseTo(20, 10);
    expect(shares["Weight (w)"]).toBeCloseTo(60, 10);
    expect(shares).not.toHaveProperty("Monte Carlo Approximation");
    expect(
      screen.getByRole("region", {
        name: "Monte Carlo uncertainty contribution",
      }),
    ).toBeInTheDocument();
  });

  it("keeps risk cards out of the budget table and labels final results in the point unit", () => {
    renderDirectBudget({
      referencePoint: { name: "Voltage", unit: "V" },
      riskResults: { pfa: 1, pfr: 2, tur: 3 },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "final_budget",
            kind: "final",
            label: "Voltage Uncertainty Budget",
            unit: "ppm",
            components: [],
            results: { combined: 0.001, effective_dof: Infinity, k_value: 2, expanded: 0.002 },
          },
        ],
      },
    });

    expect(document.querySelector(".budget-risk-strip")).not.toBeInTheDocument();
    expect(screen.getByText("0.001 V")).toBeInTheDocument();
    expect(screen.queryByText("0.001000 ppm")).not.toBeInTheDocument();
  });

  it("keeps instrument-linked Type B distribution read-only in the budget table", () => {
    renderDirectBudget({
      components: [
        {
          id: "instr-typeb",
          name: "Head Pressure",
          type: "B",
          value: 10,
          value_native: 0.01,
          unit_native: "psig",
          distribution: "Rectangular (resolution)",
          distributionDivisor: "3.464",
          typeBSourceId: "typeb-1",
          typeBSourceTmdeId: "tmde-1",
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit: "0.03464",
            errorDistributionDivisor: "3.464",
            unit: "psig",
          },
        },
      ],
    });

    expect(screen.getByText("Head Pressure")).toBeInTheDocument();
    expect(screen.getByText("Rectangular (resolution)")).toBeInTheDocument();
    expect(within(screen.getByText("Head Pressure").closest('tr')).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(screen.getByText("Head Pressure").closest('tr')).queryByRole("button", {name:/distribution/i})).not.toBeInTheDocument();
    expect(screen.queryByTitle("Edit Component")).not.toBeInTheDocument();
    expect(screen.getByTitle("Remove Component")).toBeInTheDocument();
  });

  it("renders imported linked TMDE limits as source data, not an empty manual editor", () => {
    const { container } = renderDirectBudget({ components: [{
      id: "linked", name: "Imported reference - Error Limit", type: "B",
      tmdeBudgetSourceId: "reference", tmdeBudgetRangeId: "range", tmdeBudgetComponentKind: "Accuracy",
      value: 10000, value_native: .1, unit_native: "V", toleranceLimit_native: .2,
      distribution: "Normal", distributionDivisor: "2", isCore: false,
      originalInput: { toleranceLimit: .2, unit: "V", errorDistributionDivisor: "2" },
    }] });
    const row = container.querySelector('.uncertainty-budget-table tbody tr');
    expect(row.cells[1].textContent).toMatch(/±0\.2000+ V/);
    expect(row.cells[2].textContent).toBe("Normal");
    expect(row.cells[1].querySelector('button,input')).toBeNull();
    expect(screen.queryByTitle('Edit Component')).toBeNull();
  });

  it("keeps TMDE accuracy distribution read-only in the budget table", () => {
    renderDirectBudget({
      components: [
        {
          id: "tmde-accuracy",
          name: "F-Class Weight - Accuracy",
          sourceTmdeId: "tmde-weight",
          sourcePointLabel: "10 ozf",
          type: "B",
          value: NaN,
          value_native: NaN,
          unit_native: "ozf",
          distribution: "Not Set",
          distributionDivisor: "not_set",
          isCore: true,
        },
      ],
    });

    const row = screen.getByText("F-Class Weight - TMDE Error").closest("tr");
    expect(within(row).getAllByText("Not Set")).toHaveLength(2);
    expect(within(row).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", {name:/distribution/i})).not.toBeInTheDocument();
  });

  it("authors a new manual component directly in an expanded budget row", async () => {
    const onComponentUpdate = vi.fn();
    const ToleranceEditorComponent = ({ onCommit, openRequested }) => (
      <button
        type="button"
        aria-label="Author IV tolerance"
        data-open={String(openRequested)}
        onClick={() =>
          onCommit("reading", {
            high: "0.5",
            low: "-0.5",
            unit: "%",
            distribution: "1.732",
            symmetric: true,
          })
        }
      >
        Tolerance editor
      </button>
    );
    renderDirectBudget({
      onComponentUpdate,
      ToleranceEditorComponent,
      applyToleranceChange: (tolerance, key, term) => ({
        ...tolerance,
        [key]: term,
      }),
      formatToleranceSummary: () => ["Not Set"],
      components: [
        {
          id: "manual-inline",
          name: "",
          type: "B",
          value: 0,
          value_native: 0,
          unit_native: "V",
          distribution: "Rectangular",
          distributionDivisor: "1.732",
          isManual: true,
          isInlineManual: true,
          inlineDraft: true,
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit: "",
            standardUncertainty: "",
            errorDistributionDivisor: "1.732",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    expect(screen.queryByText("Manual Component", { selector: "h3" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Error source name")).not.toHaveAttribute(
      "placeholder",
    );
    fireEvent.change(screen.getByLabelText("Error source name"), {
      target: { value: "Thermal drift" },
    });
    fireEvent.click(screen.getByLabelText("Author IV tolerance"));
    expect(screen.getByLabelText("Author IV tolerance")).toHaveAttribute(
      "data-open",
      "true",
    );
    fireEvent.click(screen.getByLabelText("Author IV tolerance"));
    fireEvent.pointerDown(document.body);

    await waitFor(() => expect(onComponentUpdate).toHaveBeenCalledOnce());
    expect(onComponentUpdate.mock.calls[0][0]).toBe("manual-inline");
    expect(onComponentUpdate.mock.calls[0][1]).toMatchObject({
      inlineManualDraft: {
        name: "Thermal drift",
        type: "B",
        inputMode: "tolerance",
        toleranceLimit: "",
        tolerance: {
          reading: {
            high: "0.5",
            low: "-0.5",
            unit: "%",
            distribution: "1.732",
            symmetric: true,
          },
        },
        unit: "V",
      },
      referencePoint: { value: 10, unit: "V" },
    });
  });

  it("edits a derived final-budget manual tolerance against the test point", async () => {
    const onComponentUpdate = vi.fn();
    const ToleranceEditorComponent = ({ onCommit }) => (
      <button
        type="button"
        aria-label="Set final IV tolerance"
        onClick={() =>
          onCommit("reading", {
            high: "1",
            low: "-1",
            value: "1",
            unit: "%",
            symmetric: true,
          })
        }
      >
        Tolerance editor
      </button>
    );
    const manual = {
      id: "derived-final-manual",
      name: "Fixture effect",
      type: "B",
      value: 0,
      value_native: 0,
      unit_native: "V",
      distribution: "Rectangular",
      distributionDivisor: "1.732",
      isManual: true,
      isInlineManual: true,
      inlineDraft: true,
      originalInput: {
        inputMode: "tolerance",
        toleranceLimit: "",
        tolerance: { bandDistribution: "1.732" },
        standardUncertainty: "",
        errorDistributionDivisor: "1.732",
        unit: "V",
      },
    };

    renderDirectBudget({
      measurementType: "derived",
      onComponentUpdate,
      ToleranceEditorComponent,
      applyToleranceChange: (tolerance, key, term) => ({
        ...tolerance,
        [key]: term,
      }),
      formatToleranceSummary: () => ["Not Set"],
      referencePoint: { name: "Voltage", value: 20, unit: "V" },
      calcResults: {
        calculatedBudgetGroups: [
          {
            id: "final_budget",
            kind: "final",
            label: "Voltage Uncertainty Budget",
            unit: "V",
            // This summary nominal must never replace the actual point nominal.
            nominalPoint: { value: 999, unit: "A" },
            components: [manual],
            results: {},
          },
        ],
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit distribution" }));
    const distribution = screen.getByRole("button", {name:"Error limit distribution"});
    fireEvent.click(distribution);
    fireEvent.click(screen.getByRole("option", {name:"Normal (95%, k=1.960)", exact:true}));
    expect(distribution).toHaveTextContent("Normal (95%, k=1.960)");
    // Closing a portaled selector with Escape must preserve this manual draft.
    fireEvent.keyDown(distribution, {key:"ArrowDown"});
    fireEvent.keyDown(document.activeElement, {key:"Escape"});
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(distribution).toHaveFocus();
    expect(onComponentUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Set final IV tolerance"));
    fireEvent.pointerDown(document.body);

    await waitFor(() => expect(onComponentUpdate).toHaveBeenCalledOnce());
    expect(onComponentUpdate.mock.calls[0][1]).toMatchObject({
      inlineManualDraft: {
        tolerance: {
          bandDistribution: "1.960",
          reading: {
            high: "1",
            low: "-1",
            unit: "%",
            distribution: "1.960",
          },
        },
      },
      referencePoint: { name: "Voltage", value: 20, unit: "V" },
    });
  });

  it("persists a tolerance committed by blur before an outside click closes the row", async () => {
    const onComponentUpdate = vi.fn();
    const ToleranceEditorComponent = ({ onCommit }) => {
      const [value, setValue] = useState("");
      return (
        <input
          aria-label="Manual IV term"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() =>
            onCommit("reading", {
              high: value,
              low: `-${value}`,
              value,
              unit: "%",
              symmetric: true,
            })
          }
        />
      );
    };

    renderDirectBudget({
      onComponentUpdate,
      ToleranceEditorComponent,
      applyToleranceChange: (tolerance, key, term) => ({
        ...tolerance,
        [key]: term,
      }),
      formatToleranceSummary: () => ["Not Set"],
      components: [
        {
          id: "manual-blur-order",
          name: "Thermal drift",
          type: "B",
          value: 0,
          value_native: 0,
          unit_native: "V",
          distribution: "Rectangular",
          distributionDivisor: "1.732",
          isManual: true,
          isInlineManual: true,
          inlineDraft: true,
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit: "",
            standardUncertainty: "",
            errorDistributionDivisor: "1.732",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    const input = screen.getByLabelText("Manual IV term");
    fireEvent.change(input, { target: { value: "0.5" } });
    // Browsers dispatch pointerdown outside before the focused input blurs.
    fireEvent.pointerDown(document.body);
    fireEvent.blur(input);

    await waitFor(() => expect(onComponentUpdate).toHaveBeenCalledOnce());
    expect(onComponentUpdate.mock.calls[0][1]).toMatchObject({
      inlineManualDraft: {
        tolerance: {
          reading: {
            high: "0.5",
            low: "-0.5",
            value: "0.5",
            unit: "%",
          },
        },
      },
    });
  });

  it("calculates manual standard uncertainty from tolerance and distribution", async () => {
    const onComponentUpdate = vi.fn();
    renderDirectBudget({
      onComponentUpdate,
      components: [
        {
          id: "manual-standard",
          name: "Environmental effect",
          type: "B",
          value: 0,
          value_native: 0,
          unit_native: "V",
          distribution: "Rectangular",
          isManual: true,
          isInlineManual: true,
          inlineDraft: true,
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit: "0.6",
            standardUncertainty: "",
            errorDistributionDivisor: "2",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    expect(screen.queryByLabelText("Standard uncertainty")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Calculated standard uncertainty")).toHaveTextContent("0.3");
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(onComponentUpdate).toHaveBeenCalledOnce());
    expect(onComponentUpdate.mock.calls[0][1].inlineManualDraft.inputMode).toBe("tolerance");
  });

  it("keeps a saved manual row clean until the user clicks it", () => {
    renderDirectBudget({
      onComponentUpdate: vi.fn(),
      components: [
        {
          id: "manual-saved",
          name: "Operator influence",
          type: "B",
          value: 25000,
          value_native: 0.25,
          unit_native: "V",
          distribution: "Standard uncertainty (k=1)",
          isManual: true,
          isInlineManual: true,
          inlineDraft: false,
          originalInput: {
            inputMode: "standard",
            toleranceLimit: "",
            standardUncertainty: "0.25",
            errorDistributionDivisor: "1",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    expect(screen.getByText("Operator influence")).toBeInTheDocument();
    expect(screen.queryByLabelText("Error source name")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Operator influence"));
    expect(screen.getByLabelText("Error source name")).toHaveValue(
      "Operator influence",
    );
  });

  it("keeps a unit mismatch visible while editing and clears it when the floor matches", () => {
    const floor = { high: "1", low: "-1", distribution: "1", unit: "V" };
    const reason = "Unit mismatch: V cannot be combined in a in uncertainty budget.";
    const ToleranceEditorComponent = ({ editable, activeRange, onCommit }) => editable
      ? <button onClick={() => onCommit("floor", { ...floor, unit: "in" })}>FS in {activeRange.unit}</button>
      : <span>±1 V</span>;
    renderDirectBudget({
      components: [{ id: "manual-mismatch", name: "Manual floor", type: "B", isInlineManual: true,
        pendingReason: reason, originalInput: { unit: "V", inputMode: "tolerance", tolerance: { floor } } }],
      referencePoint: { value: 10, unit: "in" }, ToleranceEditorComponent, onComponentUpdate: vi.fn(),
    });
    expect(screen.getByRole("img", { name: reason })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit tolerance" }));
    expect(screen.getByRole("img", { name: reason })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "FS in V" }));
    expect(screen.queryByRole("img", { name: reason })).toBeNull();
    expect(screen.getByLabelText("Calculated standard uncertainty")).toHaveTextContent("in.");
  });

  it("presents an incomplete collapsed manual component with table-style Not Set labels", () => {
    const { container } = renderDirectBudget({
      onComponentUpdate: vi.fn(),
      components: [
        {
          id: "manual-incomplete",
          name: "",
          type: "B",
          value: 0,
          value_native: 0,
          unit_native: "V",
          distribution: "Not Set",
          isManual: true,
          isInlineManual: true,
          inlineDraft: false,
          originalInput: {
            inputMode: "tolerance",
            toleranceLimit: "",
            standardUncertainty: "",
            errorDistributionDivisor: "1.732",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    const row = container.querySelector(".budget-inline-manual-row");
    expect(row).not.toBeNull();
    expect(screen.getByRole("button", { name: "Edit error source name" })).toHaveTextContent("Not Set");
    expect(row.querySelector(".budget-inline-not-set")).toHaveTextContent("Not Set");
    expect(row.textContent).not.toContain("Manual component");

    fireEvent.click(row.querySelector(".budget-inline-not-set"));
    expect(screen.getByLabelText("Error source name")).toHaveValue("");
  });

  it("uses the instrument tolerance formatter in a collapsed manual row", () => {
    renderDirectBudget({
      onComponentUpdate: vi.fn(),
      formatToleranceSummary: (tolerance) =>
        tolerance.reading ? ["±0.5% IV"] : ["Not Set"],
      components: [
        {
          id: "manual-shaped-saved",
          name: "Display effect",
          type: "B",
          value: 2500,
          value_native: 0.025,
          unit_native: "V",
          distribution: "Normal (95.45%)",
          isManual: true,
          isInlineManual: true,
          inlineDraft: false,
          originalInput: {
            inputMode: "tolerance",
            tolerance: {
              reading: {
                high: "0.5",
                low: "-0.5",
                unit: "%",
                distribution: "2.000",
                symmetric: true,
              },
            },
            toleranceLimit: "",
            standardUncertainty: "",
            errorDistributionDivisor: "2.000",
            unit: "V",
          },
        },
      ],
      referencePoint: { name: "Voltage", value: 10, unit: "V" },
    });

    expect(screen.getByText("±0.5% IV")).toBeInTheDocument();
    expect(screen.queryByLabelText("Error source name")).not.toBeInTheDocument();
  });
});

it("shows explanations in place of unresolved component and total uncertainties", () => {
  const reason = "Enter a measurement value to calculate this value-dependent uncertainty.";
  renderDirectBudget({ components: [], calcResults: { calculatedBudgetGroups: [{ id: "final_budget", kind: "final", label: "Length Uncertainty Budget", unit: "um", components: [{ id: "pending", name: "Reference accuracy", isCore: true, value: null, value_native: null, unit_native: "um", pendingReason: reason }], results: { combined: null, expanded: null, pendingReason: reason } }] }, referencePoint: { value: "", unit: "um" } });
  expect(screen.getAllByRole("img", { name: reason })).toHaveLength(1);
  const results = document.querySelector(".budget-results-card");
  const pending = results.querySelectorAll(`strong > span[title="${reason}"]`);
  expect([...pending].map(node => node.parentElement.textContent)).toEqual(["–", "–"]);
  expect(screen.getByText("Reference accuracy")).toBeInTheDocument();
});

 it.each([["degF", "\u00b0F"], ["Ohm", "\u03a9"], ["Ohms", "\u03a9"], ["um", "\u00b5m"]])("formats final result units consistently (%s)", (unit, label) => {
   const { container } = renderDirectBudget({ referencePoint: { name: "Measurement", unit } });
   const result = container.querySelector(".budget-results-card");
   expect(result).toHaveTextContent(`1 ${label}`);
   expect(result).toHaveTextContent(`2 ${label}`);
 });


it("uses the full live instrument identity and error-limit terminology for legacy budget links", () => {
  renderDirectBudget({
    budgetInstruments: [{ id: "tmde-1", name: "Torque Transducer", description: "Old instrument description", nickname: "Reference", instrument: { manufacturer: "HBM", model: "K-T40B-200Q-MF-S-M-DU2-0-U" } }],
    components: [{ id: "linked", sourceTmdeId: "tmde-1", isBudgetInstance: true,
      tmdeBudgetComponentKind: "Accuracy", name: "Model 123 - Accuracy",
      type: "B", value_native: 1, unit_native: "V", distribution: "Rectangular" }],
  });
  expect(screen.getByText("(Reference) HBM K-T40B-200Q-MF-S-M-DU2-0-U Torque Transducer - TMDE Error")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Error Limit", exact: true })).toBeInTheDocument();
  expect(screen.queryByText("Model 123 - Accuracy")).not.toBeInTheDocument();
});

it("shows only the evaluated greatest tolerance in a manual budget row", () => {
  const term = (high, unit) => ({ high, low: -high, unit, distribution: "1.732", symmetric: true });
  const tolerance = { whicheverIsGreater: true, reading: term(1, "%"), floor: term(.3, "V") };
  renderDirectBudget({ referencePoint: { value: 2, unit: "V" }, components: [{
    id: "max-spec", name: "Maximum specification", type: "B", isManual: true, isInlineManual: true,
    value: 86602.54, value_native: .3 / Math.sqrt(3), unit_native: "V", distribution: "Rectangular", distributionDivisor: "1.732",
    originalInput: { inputMode: "tolerance", tolerance, unit: "V", errorDistributionDivisor: "1.732" },
  }] });
  expect(screen.getByText("±0.300 V")).toBeInTheDocument();
  expect(screen.queryByText(/whichever is greater/)).not.toBeInTheDocument();
});


it("uses the current point for an equation row even when a copied result contains its old reference", () => {
  const definition = { ...createDynamicDefinition("equation", { unit: "degF" }),
    mode: "standard", distribution: "1", equation: "x/10", pointVariable: "x", variables: { x: { name: "Test point", value: 1 } } };
  const component = resolveDynamicComponent(createDynamicComponent(definition), definition, { value: 1, unit: "degF" });
  const props = { components: [component], referencePoint: { value: 4, unit: "degF" }, measurementType: "direct", calcResults: {} };
  const { rerender } = render(<UncertaintyBudgetTable {...props} />);
  fireEvent.click(document.querySelector('.dynamic-tolerance-cell button'));
  expect(document.querySelector('.dynamic-bound-value')).toHaveTextContent('4 °F');
  expect(screen.getByRole('status')).toHaveTextContent('0.4 °F');
  expect(document.querySelector('.budget-standard-uncertainty')).toHaveTextContent('0.4 °F');
  rerender(<UncertaintyBudgetTable {...props} referencePoint={{ value: 7, unit: 'degF' }} />);
  expect(document.querySelector('.dynamic-bound-value')).toHaveTextContent('7 °F');
  expect(screen.getByRole('status')).toHaveTextContent('0.7 °F');
});


it("shows the variable nominal in a derived input-budget equation binding", () => {
  const definition = { ...createDynamicDefinition('equation', { unit: 'degF' }), mode: 'standard', equation: 'x/10', pointVariable: 'x', variables: { x: { value: 1 } } };
  const component = createDynamicComponent(definition, null, { kind: 'input', variableType: 'Sensor' });
  const props = { referencePoint: { value: 20, unit: 'degF' }, measurementType: 'derived', calcResults: { calculatedBudgetGroups: [{ id: 'input', kind: 'input', label: 'Sensor Uncertainty Budget', nominalPoint: { value: 1, unit: 'degF' }, unit: 'degF', components: [component], results: {} }] } };
  const { rerender } = render(<UncertaintyBudgetTable {...props} />);
  fireEvent.click(document.querySelector('.dynamic-tolerance-cell button'));
  expect(document.querySelector('.dynamic-bound-value')).toHaveTextContent('1 °F');
  expect(document.querySelector('.budget-standard-uncertainty')).toHaveTextContent('0.1 °F');
  rerender(<UncertaintyBudgetTable {...props} referencePoint={{ value: 40, unit: 'degF' }} />);
  expect(document.querySelector('.dynamic-bound-value')).toHaveTextContent('1 °F');
  expect(document.querySelector('.budget-standard-uncertainty')).toHaveTextContent('0.1 °F');
});

it("displays a unitless native standard uncertainty without a ppm fallback", () => {
  const {container}=renderDirectBudget({referencePoint:{value:10,unit:""},components:[
    {id:"unitless",name:"Unitless error",type:"B",value:2,value_native:2,unit_native:"",isBaseUnitValue:true,distribution:"Normal",dof:Infinity}
  ]});
  const row=screen.getByText("Unitless error").closest("tr");
  expect(row).toHaveTextContent("2");
  expect(row).not.toHaveTextContent(/ppm|Unitless error Unitless/);
});


it("edits repeatability from its error limit and locks its standard distribution", () => {
  const onEdit = vi.fn();
  const component = {id:"repeatability_1",name:"Repeatability",type:"A",value_native:.25,unit_native:"V",value:.25,dof:12,distribution:"Normal",distributionDivisor:"2",savedInputs:{readings:[1,2]}};
  renderDirectBudget({components:[component],onEdit});
  const row = screen.getByText("Repeatability").closest("tr");
  const edit = within(row).getByRole("button",{name:"Edit repeatability measurements"});
  expect(edit).toHaveTextContent("0.2500 V");
  fireEvent.click(edit);
  expect(onEdit).toHaveBeenCalledWith(expect.anything(),component);
  expect(within(row).getByText("Normal (Std. Unc.)")).toBeInTheDocument();
  expect(within(row).queryByRole("combobox")).toBeNull();
  expect(within(row).queryByTitle("Edit Component")).toBeNull();
  expect(within(row).getByText("12")).toBeInTheDocument();
});
