import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RepeatabilityModal, { calculateRepeatabilityStats } from "./RepeatabilityModal";

describe("RepeatabilityModal", () => {
  it("calculates sample repeatability statistics", () => {
    expect(calculateRepeatabilityStats([1, 3])).toEqual({
      mean: 2,
      stdDev: Math.sqrt(2),
      dof: 1,
    });
  });

  it("uses the compact modal controls and saves entered readings", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <RepeatabilityModal
        isOpen
        onClose={onClose}
        onSave={onSave}
        uutNominal={{ value: 2, unit: "V" }}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Repeatability" });
    expect(dialog).toHaveClass("repeatability-modal");
    expect(screen.queryByText("Repeatability Calculator")).not.toBeInTheDocument();

    expect(screen.getByText("Each observation is the average of")).toBeInTheDocument();
    expect(screen.getByText("sample(s)")).toBeInTheDocument();
    expect(screen.getByText("Unit")).toBeInTheDocument();
    expect(screen.getByText("Prefix")).toBeInTheDocument();
    expect(screen.getByLabelText("Samples per observation")).toHaveValue(1);
    const input = screen.getByLabelText("Observations");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add measurement" }));
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.keyDown(input, { key: "Enter" });

    const applyButton = screen.getByRole("button", { name: "Add repeatability" });
    expect(applyButton).toHaveClass("correlation-modal-icon-button", "is-primary");
    expect(applyButton).not.toBeDisabled();
    fireEvent.click(applyButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        readings: [1, 3],
        mean: 2,
        stdDev: Math.sqrt(2),
        dof: 1,
        unit: "V",
      }),
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("matches the tasking example for reported averages and preserves observation DOF", () => {
    const onSave = vi.fn();
    // Ten observations: mean 17, sample variance 40/9 (the tasking example).
    const readings = [13, 15, 17, 17, 17, 17, 17, 17, 19, 21];
    render(<RepeatabilityModal isOpen onSave={onSave} onClose={vi.fn()}
      existingData={{ savedInputs: { readings, unit: "V", samplesPerObservation: 5 } }} />);
    expect(screen.getByLabelText("Samples per observation")).toHaveValue(5);
    expect(screen.getByLabelText("Average of Observation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add repeatability" }));
    const saved = onSave.mock.calls[0][0];
    expect(saved.mean).toBe(17);
    expect(saved.stdDev).toBeCloseTo(2.108185107, 9);
    expect(saved.standardUncertainty).toBeCloseTo(0.942809042, 9);
    expect(saved.dof).toBe(9);
    expect(saved.samplesPerObservation).toBe(5);
  });

  it("switches the observation field label without discarding a reading being entered", () => {
    render(<RepeatabilityModal isOpen onSave={vi.fn()} onClose={vi.fn()}
      uutNominal={{ value: 2, unit: "V" }} />);
    const input = screen.getByLabelText("Observations");
    fireEvent.change(input, { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("Samples per observation"), { target: { value: "5" } });
    expect(screen.getByLabelText("Average of Observation")).toBe(input);
    expect(input).toHaveValue(2.5);
    fireEvent.change(screen.getByLabelText("Samples per observation"), { target: { value: "1" } });
    expect(screen.getByLabelText("Observations")).toBe(input);
    expect(input).toHaveValue(2.5);
  });

  it("defaults older data to one sample and rejects invalid average counts", () => {
    const onSave = vi.fn();
    render(<RepeatabilityModal isOpen onSave={onSave} onClose={vi.fn()}
      existingData={{ savedInputs: { readings: [1, 3], unit: "V" } }} />);
    const count = screen.getByLabelText("Samples per observation");
    expect(count).toHaveValue(1);
    const save = screen.getByRole("button", { name: "Add repeatability" });
    for (const value of ["", "0", "-1", "1.5"]) {
      fireEvent.change(count, { target: { value } });
      expect(save).toBeDisabled();
      fireEvent.click(save);
    }
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(count, { target: { value: "4" } });
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      stdDev: Math.sqrt(2), standardUncertainty: Math.sqrt(2) / 2,
      samplesPerObservation: 4, dof: 1,
    }));
  });
});


it.each([[[]], [[5]]])("allows repeatability with zero standard deviation for %j readings", readings => {
  const onSave = vi.fn();
  render(<RepeatabilityModal isOpen onSave={onSave} onClose={vi.fn()} uutNominal={{value:5,unit:"V"}} existingData={{savedInputs:{readings,unit:"A"}}} />);
  expect(screen.queryByText(/at least two/)).toBeNull();
  expect(screen.queryByText(/unit mismatch/i)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Add repeatability"}));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({readings,stdDev:0,dof:0,unit:"A"}));
});
