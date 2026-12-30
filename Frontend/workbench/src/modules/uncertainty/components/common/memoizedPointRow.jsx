import React, { memo, useLayoutEffect, useRef } from "react";

// Every keystroke in a growing editor can change these shared track sizes. They
// only affect the row's grid template, which PointRow applies without rendering.
const TRACK_PROPS = new Set(["columnWidths", "valueColumnWidth"]);
// Compared by meaning below rather than by identity.
const DERIVED_PROPS = new Set(["highlightedPointIdSet", "preferredSharedEditPointId", "cellGroups"]);
const GROUPED_COLUMNS = ["uut", "section", "qualifier"];

// Selection sets are shared by every row, but a row only reads them to decide
// whether one of its merged cells contains a selected point.
const mergedCellsSelected = ({ cellGroups, highlightedPointIdSet }) => GROUPED_COLUMNS.map(column => {
  const group = cellGroups?.[column];
  return Boolean(group?.span > 1 && highlightedPointIdSet && group.pointIds.some(id => highlightedPointIdSet.has(String(id))));
}).join();

// The preferred member redirects an edit only when it is part of the run.
const preferredMember = ({ cellGroups, preferredSharedEditPointId }) => {
  const id = String(preferredSharedEditPointId ?? "");
  return id && GROUPED_COLUMNS.some(column => cellGroups?.[column]?.span > 1 && cellGroups[column].pointIdSet.has(id)) ? id : "";
};

// Runs are rebuilt whenever a point is saved. Their key lists every member.
const sameRuns = (a = {}, b = {}) => GROUPED_COLUMNS.every(column => {
  const x = a[column], y = b[column];
  return x === y || Boolean(x && y && x.isStart === y.isStart && x.isEnd === y.isEnd && x.span === y.span && x.key === y.key);
});

export const pointRowPropsEqual = (previous, next) => {
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(previous).length) return false;
  for (const key of keys) {
    if (TRACK_PROPS.has(key) || DERIVED_PROPS.has(key)) continue;
    if (!Object.is(previous[key], next[key])) return false;
  }
  return sameRuns(previous.cellGroups, next.cellGroups) && mergedCellsSelected(previous) === mergedCellsSelected(next) && preferredMember(previous) === preferredMember(next);
};

/**
 * Selecting or editing one point used to rerender every row in the session.
 * Skip rows whose own data did not change. Callbacks close over the current
 * session, so an old one must never run: rows receive permanent delegates that
 * always call the newest callback, even when the row itself was skipped.
 * Callback props must therefore be event handlers, not values read in render.
 */
export default function memoizedPointRow(Row, getGridTemplate) {
  const MemoRow = memo(Row, pointRowPropsEqual);
  return function PointRow(props) {
    const latest = useRef(props);
    const delegates = useRef({});
    const rowRef = useRef(null);
    useLayoutEffect(() => {
      latest.current = props;
      const row = rowRef.current, template = getGridTemplate(props);
      if (row && row.style.gridTemplateColumns !== template) row.style.gridTemplateColumns = template;
    });
    const stable = { ...props };
    for (const key of Object.keys(props)) {
      if (typeof props[key] !== "function") continue;
      delegates.current[key] ||= (...args) => latest.current[key]?.(...args);
      stable[key] = delegates.current[key];
    }
    return <MemoRow {...stable} rowRef={rowRef} />;
  };
}
