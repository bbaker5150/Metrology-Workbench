import useExclusiveMenu from "../../hooks/useExclusiveMenu";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { getUnitDisplayLabel, unitSystem } from "../../utils/uncertaintyMath";
import { SI_PREFIX_OPTIONS, prefixedUnitKey } from "../../utils/siPrefixes";
import InlineMenuSelect from "./InlineMenuSelect";
import "./UnitPicker.css";


import { getAnchoredMenuPlacement } from "../../utils/anchoredMenuPosition";
import {
  flattenUnitGroups,
  rankUnitOptions,
} from "../../utils/unitSearch";

/**
 * Compact, searchable unit picker shared by the universal builder's function
 * and Type B editors. The menu is portaled so it can never be clipped by a
 * builder card or table, while the trigger stays at the same fixed width as
 * the inline unit controls.
 */
const UnitPicker = ({
  value = "",
  onChange,
  options = [],
  ariaLabel = "Unit",
  width = "72px",
  controlLabels = false,
  onCustom,
  anchorElement = null,
  onDismiss,
}) => {
  const anchored = Boolean(anchorElement);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuRect, setMenuRect] = useState(null);
  const [activeValue, setActiveValue] = useState(value || "");


  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const selectedRef = useRef(null);
  const activeRef = useRef(null);
  const baseOptions = useMemo(() => {
    const seen = new Set();
    return [...(anchored ? [] : [{value: "", label: "Units"}]), ...flattenUnitGroups(options)].flatMap(option => {
      if (anchored) {
        if (!option.value || seen.has(option.value)) return [];
        seen.add(option.value);
        return [{ ...option, label: getUnitDisplayLabel(option.value) || option.label }];
      }
      const root = unitSystem.units[option.value]?.prefixBase || option.value;
      const base = root === "Units" ? "" : root;
      if (seen.has(base)) return [];
      seen.add(base);
      return [{ ...option, value: base, label: base ? getUnitDisplayLabel(base) : "Units" }];
    });
  }, [options, anchored]);
  const flatOptions = baseOptions;
  const model = unitSystem.units[value || "Units"];
  const prefixBase = model?.prefixBase || value;
  const baseValue = anchored ? value : prefixBase === "Units" ? "" : prefixBase;
  const prefix = model?.prefixKey || "";
  const selectedOption =
    flatOptions.find((option) => option.value === baseValue) ||
    (value ? { value, label: getUnitDisplayLabel(value) || value } : null);
  // One ranked list rather than a stack of function groups: a search puts the
  // units that answer it at the top, and each row names its own function.
  const rankVisibleOptions = nextQuery => {
    // The equation's unit symbol is the trigger. Prefix variants can be typed
    // straight into the same search, without adding controls to the equation.
    const ranked = rankUnitOptions(anchored && !nextQuery.trim()
      ? baseOptions.filter(option => !unitSystem.units[option.value]?.prefixKey || option.value === value)
      : baseOptions, nextQuery);
    if (!anchored || !nextQuery.trim()) return ranked;
    // SI symbols are case-sensitive: MV must never select mV on Enter.
    const symbol = text => String(text).trim().replace(/[µμ]/g, 'u');
    const exact = option => [option.value, option.label].some(text => symbol(text) === symbol(nextQuery));
    return [...ranked.filter(exact), ...ranked.filter(option => !exact(option))];
  };
  const visibleOptions = useMemo(
    () => rankVisibleOptions(query),
    [baseOptions, query, anchored, value],
  );

  const closeMenu = reason => { setIsOpen(false); if (anchored) onDismiss?.(reason); };
  useExclusiveMenu(isOpen, () => closeMenu({ restoreFocus: false }));
  const openMenu = () => {
    const rect = (anchorElement || rootRef.current)?.getBoundingClientRect();
    if (rect) {
      const visualViewport = window.visualViewport;
      setMenuRect(getAnchoredMenuPlacement({
        anchorRect: rect,
        viewportWidth: visualViewport?.width || window.innerWidth,
        viewportHeight: visualViewport?.height || window.innerHeight,
        preferredWidth: Math.max(rect.width, 240),
        preferredMaxHeight: 320,
        gap: 4,
      }));
    }
    setQuery("");
    setActiveValue(baseValue || flatOptions[0]?.value || "");
    setIsOpen(true);
  };

  const returnToField = () => {
    closeMenu();
    if (!anchored) rootRef.current?.querySelector(".inline-unit-base-button")?.focus({ preventScroll: true });
  };
  const chooseUnit = (option) => {
    onChange(option?.value || "");
    returnToField();
  };

  useLayoutEffect(() => {
    if (anchorElement) openMenu();
    // An equation term supplies the visible trigger and its anchor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorElement]);

  useEffect(() => {
    if (!anchored || !isOpen) return undefined;
    const reposition = () => {
      const rect = anchorElement.getBoundingClientRect();
      setMenuRect(getAnchoredMenuPlacement({ anchorRect: rect,
        viewportWidth: window.visualViewport?.width || window.innerWidth,
        viewportHeight: window.visualViewport?.height || window.innerHeight,
        preferredWidth: Math.max(rect.width, 240), preferredMaxHeight: 320, gap: 4 }));
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [anchored, anchorElement, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (
        rootRef.current?.contains(target) ||
        anchorElement?.contains(target) ||
        target?.closest?.(".inline-unit-menu")
      ) {
        return;
      }
      closeMenu({ restoreFocus: false });
    };
    document.addEventListener("mousedown", onPointerDown, anchored);
    return () => document.removeEventListener("mousedown", onPointerDown, anchored);
  }, [isOpen, anchorElement]);

  useEffect(() => {
    if (!isOpen) return;
    if (
      visibleOptions.length > 0 &&
      !visibleOptions.some((option) => option.value === activeValue)
    ) {
      setActiveValue(visibleOptions[0].value);
    }
  }, [activeValue, isOpen, visibleOptions]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    searchRef.current?.focus({ preventScroll: true });
    const scrollTarget = activeRef.current || selectedRef.current;
    if (typeof scrollTarget?.scrollIntoView === "function") {
      scrollTarget.scrollIntoView({ block: "nearest" });
    }
  }, [activeValue, isOpen, query]);

  return (
    <div
      ref={rootRef}
      className={`inline-unit-select builder-unit-select${model?.prefixBase ? " inline-unit-split-select" : ""}${controlLabels ? " builder-unit-select--labeled" : ""}`}
      onMouseDown={(event) => event.stopPropagation()}
      aria-label={ariaLabel}
      style={anchored ? { display: "contents" } : { "--inline-unit-width": width }}
    >
      {!anchored && <><div className="builder-unit-control-field">
      {controlLabels && <span className="builder-unit-control-label analysis-tool-label">Unit</span>}
      <button
        type="button"
        className={`inline-unit-combobox inline-unit-base-button${
          isOpen ? " is-open" : ""
        }`}
        aria-label={`${ariaLabel} base unit`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title={selectedOption?.label || value || "Unit"}
        onClick={(event) => {
          event.stopPropagation();
          if (isOpen) closeMenu();
          else openMenu();
        }}
      >
        <span>{selectedOption?.label || value || "Unit"}</span>
        <FontAwesomeIcon icon={faChevronDown} size="xs" />
      </button>
      </div>
      {model?.prefixBase && <div className="builder-unit-control-field">
      {controlLabels && <span className="builder-unit-control-label analysis-tool-label">Prefix</span>}
      <InlineMenuSelect ariaLabel={`${ariaLabel} prefix`} value={prefix}
        width="58px" prefixTable options={SI_PREFIX_OPTIONS.map(item => ({ value: item.key, label: item.label, shortLabel: item.shortLabel, power: item.power }))}
        onChange={nextPrefix => {
          const key = prefixedUnitKey(prefixBase, nextPrefix);
          onChange(prefixBase === "Units" && !nextPrefix ? "" : unitSystem.units[key]?.prefixBase === prefixBase ? key : `${nextPrefix}(${prefixBase})`);
        }} /></div>}</>}
      {isOpen &&
        menuRect &&
        ReactDOM.createPortal(
          <div
            className="inline-unit-menu"
            style={{
              top: menuRect.top,
              bottom: menuRect.bottom,
              left: menuRect.left,
              width: menuRect.width,
              maxHeight: menuRect.maxHeight,
              ...(anchored ? { zIndex: 10030 } : {}),
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <input
              ref={searchRef}
              className="inline-unit-search"
              value={query}
              placeholder="Search units..."
              onChange={(event) => {
                const nextQuery = event.target.value;
                setQuery(nextQuery);
                setActiveValue(rankVisibleOptions(nextQuery)[0]?.value || "");
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                event.stopPropagation();
                if (event.key === "Tab") {
                  if (anchored) {
                    event.preventDefault();
                    closeMenu({ tabDirection: event.shiftKey ? -1 : 1 });
                    return;
                  }
                  returnToField();
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  returnToField();
                  return;
                }
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  if (visibleOptions.length === 0) return;
                  const currentIndex = Math.max(
                    0,
                    visibleOptions.findIndex(
                      (option) => option.value === activeValue,
                    ),
                  );
                  const offset = event.key === "ArrowDown" ? 1 : -1;
                  const nextIndex =
                    (currentIndex + offset + visibleOptions.length) %
                    visibleOptions.length;
                  setActiveValue(visibleOptions[nextIndex].value);
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  const activeOption =
                    visibleOptions.find(
                      (option) => option.value === activeValue,
                    ) || visibleOptions[0];
                  if (activeOption) chooseUnit(activeOption);
                }
              }}
            />
            <div
              className="inline-unit-options"
              role="listbox"
              aria-label={ariaLabel}
              style={{ maxHeight: Math.max(1, menuRect.maxHeight - 90) }}
            >
              {visibleOptions.length === 0 ? (
                <div className="inline-unit-empty">No matching units</div>
              ) : (
                visibleOptions.map((option) => {
                  const isSelected = option.value === baseValue;
                  const isActive = option.value === activeValue;
                  return (
                    <button
                      key={option.value}
                      ref={
                        isActive ? activeRef : isSelected ? selectedRef : null
                      }
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`inline-unit-option${
                        isSelected ? " is-selected" : ""
                      }${isActive ? " is-active" : ""}`}
                      onMouseEnter={() => setActiveValue(option.value)}
                      onClick={() => chooseUnit(option)}
                    >
                      <span>{option.label}</span>
                      {/* The unit key used to sit here, which just repeated the
                          label. Its function is the useful thing to know. */}
                      <small>{option.functionName}</small>
                    </button>
                  );
                })
              )}
            </div>
            {onCustom && <button type="button" className="inline-unit-option" onClick={() => { closeMenu(); onCustom(returnToField); }}>Custom</button>}
          </div>,
          document.body,
        )}
    </div>
  );
};

export default UnitPicker;
