// A budget row can be linked to an additional uncertainty on a TMDE or on a UUT.
// TMDE links predate the marker, so an unmarked link is always a TMDE.
export const isUutBudgetSource = (component) => component?.budgetSourceKind === "uut";

export const findBudgetSourceInstrument = (component, session = {}) => {
  const id = component?.tmdeBudgetSourceId;
  if (id == null) return undefined;
  const items = (isUutBudgetSource(component) ? session.uuts : session.tmdes) || [];
  return items.find((item) =>
    [item.id, item.sourceId].some((candidate) => candidate != null && String(candidate) === String(id)));
};
