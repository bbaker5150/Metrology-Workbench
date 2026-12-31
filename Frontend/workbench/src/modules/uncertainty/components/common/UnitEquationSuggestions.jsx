import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useExclusiveMenu from '../../hooks/useExclusiveMenu';
import { getAnchoredMenuPlacement } from '../../utils/anchoredMenuPosition';
import { useMenuClassName } from './menuScale';

// The equation field remains the combobox. Only its list of completions is
// portaled; all row, hover, focus, and theme styling comes from the unit menus.
export default function UnitEquationSuggestions({ anchorElement, options, activeIndex, listId, onActiveChange, onChoose, onDismiss }) {
  const menuRef = useRef(null), activeRef = useRef(null);
  const [placement, setPlacement] = useState(null);
  useExclusiveMenu(true, onDismiss);
  const menuClassName = useMenuClassName('inline-unit-menu custom-unit-suggestions');

  useLayoutEffect(() => {
    if (!anchorElement) return undefined;
    let frame;
    const position = () => {
      const rect = anchorElement.getBoundingClientRect();
      setPlacement(getAnchoredMenuPlacement({ anchorRect: rect,
        viewportWidth: window.visualViewport?.width || window.innerWidth,
        viewportHeight: window.visualViewport?.height || window.innerHeight,
        preferredWidth: Math.max(rect.width, 240), preferredMaxHeight: 280, gap: 4 }));
    };
    const reposition = event => {
      if (menuRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    };
    const outside = event => {
      if (anchorElement.contains(event.target) || menuRef.current?.contains(event.target)) return;
      onDismiss();
    };
    position();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    document.addEventListener('mousedown', outside, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      document.removeEventListener('mousedown', outside, true);
    };
  }, [anchorElement, onDismiss]);

  useLayoutEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  if (!placement) return null;
  return createPortal(<div ref={menuRef} className={menuClassName}
    style={{ top: placement.top, bottom: placement.bottom, left: placement.left,
      width: placement.width, maxHeight: placement.maxHeight, zIndex: 10030 }}
    onMouseDown={event => { event.preventDefault(); event.stopPropagation(); }}>
    <div id={listId} role="listbox" aria-label="Unit suggestions" className="inline-unit-options"
      style={{ maxHeight: Math.max(1, placement.maxHeight - 12) }}>
      {options.map((option, index) => <button key={option.value} id={`${listId}-${index}`}
        ref={index === activeIndex ? activeRef : null} type="button" role="option" tabIndex={-1}
        aria-selected={index === activeIndex} className={`inline-unit-option${index === activeIndex ? ' is-active' : ''}`}
        onMouseEnter={() => onActiveChange(index)} onClick={() => onChoose(option)}>
        <span>{option.label}</span><small>{option.functionName}</small>
      </button>)}
    </div>
  </div>, document.body);
}
