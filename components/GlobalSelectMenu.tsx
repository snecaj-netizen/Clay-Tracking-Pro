import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ParsedOption {
  kind: 'group' | 'option';
  label: string;
  value?: string;
  disabled?: boolean;
  index?: number;
}

interface MenuState {
  selectEl: HTMLSelectElement;
  items: ParsedOption[];
  selectedValue: string;
  activeIndex: number;
  rect: DOMRect;
  isLight: boolean;
}

function parseSelectItems(selectEl: HTMLSelectElement): { items: ParsedOption[]; options: HTMLOptionElement[] } {
  const items: ParsedOption[] = [];
  const options: HTMLOptionElement[] = [];

  Array.from(selectEl.children).forEach((child) => {
    if (child.tagName === 'OPTGROUP') {
      const group = child as HTMLOptGroupElement;
      if (group.label) {
        items.push({ kind: 'group', label: group.label });
      }
      Array.from(group.children).forEach((sub) => {
        if (sub.tagName === 'OPTION') {
          const opt = sub as HTMLOptionElement;
          const idx = options.length;
          options.push(opt);
          items.push({
            kind: 'option',
            label: opt.textContent?.trim() || opt.label || opt.value,
            value: opt.value,
            disabled: opt.disabled || group.disabled,
            index: idx,
          });
        }
      });
    } else if (child.tagName === 'OPTION') {
      const opt = child as HTMLOptionElement;
      const idx = options.length;
      options.push(opt);
      items.push({
        kind: 'option',
        label: opt.textContent?.trim() || opt.label || opt.value,
        value: opt.value,
        disabled: opt.disabled,
        index: idx,
      });
    }
  });

  return { items, options };
}

function shouldInterceptSelect(el: EventTarget | null): el is HTMLSelectElement {
  if (!(el instanceof HTMLSelectElement)) return false;
  if (el.disabled || el.multiple) return false;
  if (el.size > 1) return false;
  if (el.dataset.nativeSelect === 'true') return false;
  return true;
}

function commitSelectValue(selectEl: HTMLSelectElement, nextValue: string) {
  if (selectEl.value === nextValue) return;
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }
  selectEl.dispatchEvent(new Event('input', { bubbles: true }));
  selectEl.dispatchEvent(new Event('change', { bubbles: true }));
}

export const GlobalSelectMenu: React.FC = () => {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuStateRef = useRef<MenuState | null>(null);
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({ buffer: '', timer: null });
  const suppressNextClickRef = useRef<HTMLSelectElement | null>(null);

  menuStateRef.current = menu;

  const closeMenu = useCallback((restoreFocus = false) => {
    const current = menuStateRef.current;
    if (current) {
      current.selectEl.removeAttribute('data-custom-select-open');
      if (restoreFocus && current.selectEl.isConnected) {
        current.selectEl.focus({ preventScroll: true });
      }
    }
    setMenu(null);
  }, []);

  const openForSelect = useCallback((selectEl: HTMLSelectElement) => {
    const prev = menuStateRef.current;
    if (prev && prev.selectEl !== selectEl) {
      prev.selectEl.removeAttribute('data-custom-select-open');
    }

    const { items, options } = parseSelectItems(selectEl);
    if (options.length === 0) return;

    const selectedIdx = Math.max(
      0,
      options.findIndex((o) => o.value === selectEl.value && !o.disabled)
    );
    const firstEnabled = options.findIndex((o) => !o.disabled);
    const activeIndex = selectedIdx >= 0 && !options[selectedIdx]?.disabled ? selectedIdx : firstEnabled;

    selectEl.setAttribute('data-custom-select-open', 'true');
    setMenu({
      selectEl,
      items,
      selectedValue: selectEl.value,
      activeIndex: activeIndex >= 0 ? activeIndex : 0,
      rect: selectEl.getBoundingClientRect(),
      isLight: document.documentElement.classList.contains('light-theme'),
    });
  }, []);

  const selectOption = useCallback((value: string, disabled?: boolean) => {
    const current = menuStateRef.current;
    if (!current || disabled) return;
    const { selectEl } = current;
    commitSelectValue(selectEl, value);
    closeMenu(true);
  }, [closeMenu]);

  useEffect(() => {
    let touchStartInfo: { el: HTMLSelectElement; x: number; y: number; moved: boolean } | null = null;

    const markSuppressClick = (el: HTMLSelectElement) => {
      suppressNextClickRef.current = el;
      window.setTimeout(() => {
        if (suppressNextClickRef.current === el) {
          suppressNextClickRef.current = null;
        }
      }, 450);
    };

    const toggleForSelect = (el: HTMLSelectElement) => {
      const current = menuStateRef.current;
      if (current && current.selectEl === el) {
        closeMenu(false);
      } else {
        openForSelect(el);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      if (shouldInterceptSelect(e.target)) {
        const t = e.touches[0];
        if (t) {
          touchStartInfo = { el: e.target, x: t.clientX, y: t.clientY, moved: false };
        }
      } else {
        touchStartInfo = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!touchStartInfo) return;
      const t = e.touches[0];
      if (!t) return;
      if (Math.hypot(t.clientX - touchStartInfo.x, t.clientY - touchStartInfo.y) > 10) {
        touchStartInfo.moved = true;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!touchStartInfo) return;
      const { el, moved } = touchStartInfo;
      touchStartInfo = null;
      if (moved) return;
      if (shouldInterceptSelect(e.target) && e.target === el) {
        e.preventDefault();
        e.stopPropagation();
        markSuppressClick(el);
        toggleForSelect(el);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (menuRef.current && target instanceof Node && menuRef.current.contains(target)) {
        return;
      }

      if (shouldInterceptSelect(target)) {
        // Touch taps are handled in touchend so page scrolling still works
        if (e.pointerType === 'touch') return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        markSuppressClick(target);
        toggleForSelect(target);
        return;
      }

      if (menuStateRef.current) {
        closeMenu(false);
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (shouldInterceptSelect(e.target)) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleClick = (e: MouseEvent) => {
      if (shouldInterceptSelect(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        if (suppressNextClickRef.current === e.target) {
          suppressNextClickRef.current = null;
          return;
        }
        toggleForSelect(e.target);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const current = menuStateRef.current;

      if (!current) {
        if (
          shouldInterceptSelect(e.target) &&
          (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp')
        ) {
          e.preventDefault();
          openForSelect(e.target);
        }
        return;
      }

      const enabledItems = current.items.filter((it) => it.kind === 'option' && !it.disabled);
      if (enabledItems.length === 0) {
        closeMenu(true);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }

      if (e.key === 'Tab') {
        closeMenu(false);
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const pos = enabledItems.findIndex((it) => it.index === current.activeIndex);
        const nextPos = pos < 0 ? 0 : (pos + delta + enabledItems.length) % enabledItems.length;
        const nextIdx = enabledItems[nextPos].index ?? 0;
        setMenu((prev) => (prev ? { ...prev, activeIndex: nextIdx } : prev));
        return;
      }

      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        const nextIdx =
          e.key === 'Home'
            ? (enabledItems[0].index ?? 0)
            : (enabledItems[enabledItems.length - 1].index ?? 0);
        setMenu((prev) => (prev ? { ...prev, activeIndex: nextIdx } : prev));
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const activeItem = current.items.find(
          (it) => it.kind === 'option' && it.index === current.activeIndex
        );
        if (activeItem && activeItem.value !== undefined) {
          selectOption(activeItem.value, activeItem.disabled);
        } else {
          closeMenu(true);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ta = typeaheadRef.current;
        ta.buffer += e.key.toLowerCase();
        if (ta.timer) window.clearTimeout(ta.timer);
        ta.timer = window.setTimeout(() => {
          ta.buffer = '';
        }, 700);

        const match = enabledItems.find((it) => it.label.toLowerCase().startsWith(ta.buffer));
        if (match && match.index !== undefined) {
          setMenu((prev) => (prev ? { ...prev, activeIndex: match.index! } : prev));
        }
      }
    };

    const handleScroll = (e: Event) => {
      if (!menuStateRef.current) return;
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      closeMenu(false);
    };

    const handleResize = () => {
      if (menuStateRef.current) closeMenu(false);
    };

    document.addEventListener('touchstart', handleTouchStart, { capture: true, passive: true });
    document.addEventListener('touchmove', handleTouchMove, { capture: true, passive: true });
    document.addEventListener('touchend', handleTouchEnd, { capture: true, passive: false });
    document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: false });
    document.addEventListener('mousedown', handleMouseDown, { capture: true, passive: false });
    document.addEventListener('click', handleClick, { capture: true, passive: false });
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('touchstart', handleTouchStart, true);
      document.removeEventListener('touchmove', handleTouchMove, true);
      document.removeEventListener('touchend', handleTouchEnd, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      if (typeaheadRef.current.timer) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
      if (menuStateRef.current) {
        menuStateRef.current.selectEl.removeAttribute('data-custom-select-open');
      }
    };
  }, [closeMenu, openForSelect, selectOption]);

  useEffect(() => {
    if (!menu || !menuRef.current) return;
    const activeEl = menuRef.current.querySelector(`[data-option-index="${menu.activeIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [menu?.activeIndex, menu?.selectEl]);

  if (!menu) return null;

  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const margin = 12;
  const gap = 6;
  const width = Math.min(Math.max(menu.rect.width, 168), viewportW - margin * 2);
  const left = Math.min(Math.max(margin, menu.rect.left), viewportW - width - margin);
  const spaceBelow = viewportH - menu.rect.bottom - margin - gap;
  const spaceAbove = menu.rect.top - margin - gap;
  const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
  const maxHeight = Math.max(120, Math.min(320, openAbove ? spaceAbove : spaceBelow));

  const style: React.CSSProperties = {
    position: 'fixed',
    left,
    width,
    maxHeight,
    zIndex: 9999,
    ...(openAbove
      ? { bottom: viewportH - menu.rect.top + gap }
      : { top: menu.rect.bottom + gap }),
  };

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      style={style}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`rounded-2xl border p-1.5 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-150 ${
        menu.isLight
          ? 'bg-[#ffffff] border-neutral-200 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.22)]'
          : 'bg-[#0f172a] border-slate-700/90 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)]'
      }`}
    >
      {menu.items.map((item, i) => {
        if (item.kind === 'group') {
          return (
            <div
              key={`grp-${i}`}
              className={`px-3 pt-2.5 pb-1 text-[10px] font-black uppercase tracking-widest select-none ${
                menu.isLight ? 'text-neutral-400' : 'text-slate-500'
              }`}
            >
              {item.label}
            </div>
          );
        }

        const isSelected = item.value === menu.selectedValue;
        const isActive = item.index === menu.activeIndex;

        let itemClasses = '';
        if (item.disabled) {
          itemClasses = menu.isLight
            ? 'text-neutral-300 cursor-not-allowed'
            : 'text-slate-600 cursor-not-allowed';
        } else if (isSelected && isActive) {
          itemClasses = menu.isLight
            ? 'bg-orange-100 text-[#c2410c] cursor-pointer'
            : 'bg-orange-600/25 text-orange-400 cursor-pointer';
        } else if (isSelected) {
          itemClasses = menu.isLight
            ? 'bg-orange-50 text-[#c2410c] cursor-pointer'
            : 'bg-orange-600/15 text-orange-400 cursor-pointer';
        } else if (isActive) {
          itemClasses = menu.isLight
            ? 'bg-neutral-100 text-neutral-900 cursor-pointer'
            : 'bg-slate-800 text-[#ffffff] cursor-pointer';
        } else {
          itemClasses = menu.isLight
            ? 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer'
            : 'text-slate-200 hover:bg-slate-800 hover:text-[#ffffff] cursor-pointer';
        }

        return (
          <button
            key={`opt-${item.index}-${item.value}`}
            type="button"
            role="option"
            aria-selected={isSelected}
            disabled={item.disabled}
            data-option-index={item.index}
            onMouseEnter={() => {
              if (!item.disabled && item.index !== undefined) {
                setMenu((prev) => (prev ? { ...prev, activeIndex: item.index! } : prev));
              }
            }}
            onClick={() => {
              if (item.value !== undefined) {
                selectOption(item.value, item.disabled);
              }
            }}
            className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors ${itemClasses}`}
          >
            <span className="truncate">{item.label}</span>
            {isSelected && (
              <i
                className={`fas fa-check text-[10px] shrink-0 ${
                  menu.isLight ? 'text-[#c2410c]' : 'text-orange-500'
                }`}
              ></i>
            )}
          </button>
        );
      })}
    </div>,
    document.body
  );
};

export default GlobalSelectMenu;
