import useExclusiveMenu from "../../hooks/useExclusiveMenu";
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { getDocumentZoom } from '../../utils/anchoredMenuPosition';
import { useMenuClassName } from './menuScale';

const ContextMenu = ({ menu, onClose, coordinateSpace = 'page' }) => {
    useExclusiveMenu(Boolean(menu), onClose);
    const menuRef = useRef(null);
    const menuClassName = useMenuClassName('context-menu');
    const [position, setPosition] = useState({ x: menu?.x || 0, y: menu?.y || 0 });

    useLayoutEffect(() => {
        if (!menu || !menuRef.current) return;
        const place = () => {
            const node = menuRef.current;
            const zoom = getDocumentZoom();
            const viewport = window.visualViewport;
            const width = (viewport?.width || window.innerWidth) / zoom;
            const height = (viewport?.height || window.innerHeight) / zoom;
            const margin = 8 / zoom;
            const maxWidth = Math.max(1, width - margin * 2);
            const maxHeight = Math.max(1, height - margin * 2);
            const minWidth = Math.min(220, maxWidth);
            // Size before measuring; offset dimensions ignore the opening
            // animation's scale, unlike getBoundingClientRect().
            Object.assign(node.style, { maxWidth: `${maxWidth}px`, maxHeight: `${maxHeight}px`, minWidth: `${minWidth}px` });
            const viewportX = (Number(menu.x || 0) - (coordinateSpace === 'page' ? window.scrollX : 0)) / zoom;
            const viewportY = (Number(menu.y || 0) - (coordinateSpace === 'page' ? window.scrollY : 0)) / zoom;
            setPosition({
                x: Math.max(margin, Math.min(viewportX, width - node.offsetWidth - margin)),
                y: Math.max(margin, Math.min(viewportY, height - node.offsetHeight - margin)),
                maxWidth, maxHeight, minWidth,
            });
        };
        place();
        menuRef.current.querySelector('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
        window.addEventListener('resize', place);
        window.visualViewport?.addEventListener('resize', place);
        return () => {
            window.removeEventListener('resize', place);
            window.visualViewport?.removeEventListener('resize', place);
        };
    }, [menu, coordinateSpace]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (menuRef.current && !menuRef.current.contains(event.target)) {
                onClose();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        const handleEscape = event => { if (menu && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } };
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [menu, onClose]);

    if (!menu) return null;

    const style = {
        top: `${position.y}px`,
        left: `${position.x}px`,
        maxWidth: position.maxWidth,
        maxHeight: position.maxHeight,
        minWidth: position.minWidth,
    };

    return ReactDOM.createPortal(
        <>
            <div className="context-menu-overlay" onClick={onClose}></div>
            <div ref={menuRef} className={menuClassName} style={style} role="menu" aria-label="Actions"
                onKeyDown={event => {
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault(); event.stopPropagation();
                    const items = [...menuRef.current.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])')];
                    const index = items.indexOf(document.activeElement);
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
                        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
                    items[next]?.focus();
                }}>
                <ul role="none">
                    {menu.items.map((item, index) => {
                        if (item.type === 'divider') {
                            return <li key={index} className="context-menu-divider" role="separator"></li>;
                        }
                        return (
                            <li
                                key={index}
                                className={item.className || ''}
                                role="menuitem"
                                tabIndex={item.disabled ? -1 : 0}
                                aria-disabled={item.disabled || undefined}
                                style={item.disabled ? { opacity: .45, cursor: 'default' } : undefined}
                                onClick={() => { if (!item.disabled) { item.action(); onClose(); } }}
                                onKeyDown={event => {
                                    if (event.key !== 'Enter' && event.key !== ' ') return;
                                    event.preventDefault(); event.stopPropagation();
                                    if (!item.disabled) { item.action(); onClose(); }
                                }}
                            >
                                {item.icon && <FontAwesomeIcon icon={item.icon} className="context-menu-icon" />}
                                <span>{item.label}</span>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </>,
        document.body
    );
};

export default ContextMenu;
