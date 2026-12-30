import { applyPointQualifierChoice, getPointQualifierChoices, validatePointQualifierChoice } from "./pointQualifierSelection";
import { choosePointRange, getPointUutRanges, matchingPointRanges, samePointRange } from "./pointUutRange";

const pointUutId = point => String(point.activeUutId || point.associatedUutIds?.[0] || "");

// An edit made on one highlighted point applies to every highlighted point. An
// edit on a point outside the selection applies to that point alone.
export function pointsToAssign(selectedIds, editedIds) {
  const edited = editedIds.map(String), selected = selectedIds.map(String);
  return new Set(selected.some(id => edited.includes(id)) ? selected : edited.slice(0, 1));
}

// Choosing a UUT range (directly or through its qualifier) on one highlighted
// point chooses it for the others that use the same UUT. Points whose value
// lies outside that range keep their own choice.
export function shareRangeChoice(points, selectedIds, previous, updated, uut) {
  const range = updated.uutTolerance;
  if (!uut || range?.rangeSelection !== "explicit" || samePointRange(previous?.uutTolerance, range)) return points;
  const ids = pointsToAssign(selectedIds, [updated.id]);
  if (ids.size < 2) return points;
  const qualifier = updated.testPointInfo?.qualifier;
  const byQualifier = JSON.stringify(previous?.testPointInfo?.qualifier) !== JSON.stringify(qualifier);
  return points.map(point => {
    if (point.id === updated.id || !ids.has(String(point.id)) || pointUutId(point) !== String(uut.id)) return point;
    if (byQualifier) {
      const choice = getPointQualifierChoices(uut, point.testPointInfo).find(entry => samePointRange(entry.range, range));
      return choice && validatePointQualifierChoice(choice, qualifier).compatible ? applyPointQualifierChoice(point, choice, qualifier) : point;
    }
    const match = matchingPointRanges(getPointUutRanges(uut), point.testPointInfo).find(row => samePointRange(row, range));
    return match ? { ...point, uutTolerance: choosePointRange(match, point.uutTolerance) } : point;
  });
}
