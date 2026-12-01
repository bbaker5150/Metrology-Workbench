import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import DecisionRiskCards from "./DecisionRiskCards";

const formatValue = value => Number(value).toPrecision(4);
it("updates PFA with the session requirement and retains the independent PFR threshold", () => {
  const { rerender } = render(<DecisionRiskCards results={{ pfa: 3, pfr: 6 }} requiredPfa={2} formatValue={formatValue} />);
  expect(screen.getByText("PFA").parentElement).toHaveClass("is-bad");
  expect(screen.getByText("PFR").parentElement).toHaveClass("is-good");
  expect(screen.getByText("PFR").parentElement).toHaveAttribute("title", expect.stringContaining("PFR attention threshold: 15%"));
  rerender(<DecisionRiskCards results={{ pfa: 3, pfr: 6 }} requiredPfa={8} formatValue={formatValue} />);
  expect(screen.getByText("PFA").parentElement).toHaveClass("is-good");
  expect(screen.getByText("PFR").parentElement).toHaveClass("is-good");
  rerender(<DecisionRiskCards results={{ pfa: 3, pfr: 15.1 }} requiredPfa={20} formatValue={formatValue} />);
  expect(screen.getByText("PFR").parentElement).toHaveClass("is-bad");
});
it("labels boundary results and retains an unavailable PFR slot", () => {
  render(<DecisionRiskCards results={{ riskMethod: "risk8-pfa-boundary", pfa: 1.5, pfr: 0 }} formatValue={formatValue} />);
  expect(screen.getByText("PFA").parentElement).toHaveClass("is-neutral");
  expect(screen.getByLabelText("PFR: Unavailable")).toBeInTheDocument();
  expect(screen.getByText("PFR")).toBeInTheDocument();
});

it("retains uncalculated cards and preserves valid zero results", () => {
  const { rerender, container } = render(<DecisionRiskCards results={null} formatValue={formatValue} />);
  expect(screen.getByLabelText("PFA: Unavailable")).toBeInTheDocument();
  expect(screen.getByLabelText("PFR: Unavailable")).toBeInTheDocument();
  rerender(<DecisionRiskCards results={{ pfa: NaN, pfr: null }} formatValue={formatValue} />);
  expect(screen.getByLabelText("PFA: Unavailable")).toBeInTheDocument();
  expect(screen.getByLabelText("PFR: Unavailable")).toBeInTheDocument();
  rerender(<DecisionRiskCards results={{ pfa: 0, pfr: "" }} formatValue={formatValue} />);
  expect(screen.getByText("PFA")).toBeInTheDocument();
  expect(screen.getByText("PFR")).toBeInTheDocument();
});

it("opens the appropriate breakdown only on modified click or keyboard activation", () => {
  const show = vi.fn();
  const { container } = render(<DecisionRiskCards results={{ pfa: 1, pfr: 3 }} formatValue={formatValue} onShowBreakdown={show} />);
  const pfa = screen.getByText("PFA").parentElement;
  const pfr = screen.getByText("PFR").parentElement;
  fireEvent.click(pfa); expect(show).not.toHaveBeenCalled();
  fireEvent.click(pfa, { ctrlKey: true }); expect(show).toHaveBeenLastCalledWith("pfa");
  fireEvent.click(pfr, { metaKey: true }); expect(show).toHaveBeenLastCalledWith("pfr");
  fireEvent.keyDown(pfa, { key: "Enter" }); expect(show).toHaveBeenLastCalledWith("pfa");
  expect(container.querySelector(".budget-decision-caption")).toBeNull();
});

it('enables the click cursor only while Ctrl/Cmd is held, including stationary hover and window blur', () => {
  const {container}=render(<DecisionRiskCards results={{pfa:1,pfr:3}} formatValue={formatValue} onShowBreakdown={vi.fn()} />);
  const cards=container.querySelector('.budget-decision-results');
  expect(cards).not.toHaveAttribute('data-breakdown-enabled');
  fireEvent.keyDown(window,{key:'Control',ctrlKey:true});
  expect(cards).toHaveAttribute('data-breakdown-enabled');
  fireEvent.keyUp(window,{key:'Control',ctrlKey:false});
  expect(cards).not.toHaveAttribute('data-breakdown-enabled');
  fireEvent.keyDown(window,{key:'Meta',metaKey:true});
  expect(cards).toHaveAttribute('data-breakdown-enabled');
  fireEvent.blur(window);
  expect(cards).not.toHaveAttribute('data-breakdown-enabled');
});
