import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faFilePdf, faSave } from "@fortawesome/free-solid-svg-icons";
import useExclusiveMenu from "../../hooks/useExclusiveMenu";
import { getAnchoredMenuPlacement } from "../../utils/anchoredMenuPosition";
import { isFirepitHosted } from "../../../../standalone/sharepoint/spContext";

export default function SessionExportMenu({ onPdf, onBackup }) {
  const hosted = isFirepitHosted();
  const [placement, setPlacement] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const close = () => setPlacement(null);
  const restoreFocus = () => triggerRef.current?.focus({ preventScroll: true });
  useExclusiveMenu(Boolean(placement), close);

  useLayoutEffect(() => {
    if (placement) menuRef.current?.querySelector('[role="menuitem"]')?.focus();
  }, [placement]);

  useEffect(() => {
    if (!placement) return undefined;
    const outside = event => {
      if (!menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) close();
    };
    const escape = event => {
      if (event.key === "Escape") { event.preventDefault(); close(); restoreFocus(); }
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
    };
  }, [placement]);

  const open = () => setPlacement(getAnchoredMenuPlacement({
    anchorRect: triggerRef.current.getBoundingClientRect(),
    viewportWidth: window.innerWidth, viewportHeight: window.innerHeight,
    preferredWidth: 290, preferredMaxHeight: 180, gap: 4,
  }));
  const choose = action => { close(); restoreFocus(); action(); };

  return <>
    <button ref={triggerRef} type="button" className={`app-chrome-meta-icon${placement ? " is-active" : ""}`}
      aria-label="Export session" title="Export session" aria-haspopup="menu" aria-expanded={Boolean(placement)}
      onClick={() => placement ? close() : open()}
      onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); open(); } }}>
      <FontAwesomeIcon icon={faDownload} />
    </button>
    {placement && createPortal(<div ref={menuRef} role="menu" aria-label="Export session"
      className="inline-unit-menu session-export-menu" style={{ top: placement.top, bottom: placement.bottom,
        left: placement.left, width: placement.width, maxHeight: placement.maxHeight, overflowY: "auto" }}
      onKeyDown={event => {
        if (event.key === "Tab") { close(); restoreFocus(); return; }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const items = [...menuRef.current.querySelectorAll('[role="menuitem"]')];
        const index = items.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
          : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
        items[next]?.focus();
      }}>
      <button type="button" role="menuitem" className="inline-unit-option" onClick={() => choose(onPdf)}>
        <FontAwesomeIcon icon={faFilePdf} /><span>PDF report<small>Report with an editable session</small></span>
      </button>
      <button type="button" role="menuitem" className="inline-unit-option" onClick={() => choose(onBackup)}>
        <FontAwesomeIcon icon={faSave} /><span>Session backup (.json)<small>{hosted ? "Full copy, with images and formatted notes" : "Restores the editable session"}</small></span>
      </button>
      {hosted && <p>The PDF ends with readable session data pages, so you can import it later. Images and notes formatting are only in the backup.</p>}
    </div>, document.body)}
  </>;
}
