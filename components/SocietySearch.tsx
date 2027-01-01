import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface SocietySearchProps {
  value: string | number;
  onChange: (value: string, id?: number) => void;
  societies: any[];
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  useId?: boolean;
}

interface DropdownPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  isLight: boolean;
}

const SocietySearch: React.FC<SocietySearchProps> = ({ 
  value, 
  onChange, 
  societies, 
  placeholder = "Cerca società o codice...", 
  className = "",
  required = false,
  disabled = false,
  useId = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownPos, setDropdownPos] = useState<DropdownPosition | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const resetSearchTermToValue = useCallback(() => {
    if (useId) {
      const soc = societies.find(s => s.id === value);
      setSearchTerm(soc ? `${soc.name}${soc.code ? ` (${soc.code})` : ''}` : '');
    } else {
      const soc = societies.find(s => s.name === value);
      setSearchTerm(soc ? `${soc.name}${soc.code ? ` (${soc.code})` : ''}` : (value as string));
    }
  }, [value, societies, useId]);

  useEffect(() => {
    resetSearchTermToValue();
  }, [resetSearchTermToValue]);

  const updatePosition = useCallback(() => {
    const anchor = inputRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 6;
    const width = Math.min(Math.max(rect.width, 220), viewportW - margin * 2);
    const left = Math.min(Math.max(margin, rect.left), viewportW - width - margin);
    const spaceBelow = viewportH - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, openAbove ? spaceAbove : spaceBelow));

    setDropdownPos({
      left,
      width,
      maxHeight,
      isLight: document.documentElement.classList.contains('light-theme'),
      ...(openAbove
        ? { bottom: viewportH - rect.top + gap }
        : { top: rect.bottom + gap }),
    });
  }, []);

  useEffect(() => {
    if (!isOpen || disabled) return;
    updatePosition();

    const handleScroll = (e: Event) => {
      if (dropdownRef.current && e.target instanceof Node && dropdownRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const handleResize = () => updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        resetSearchTermToValue();
      }
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, disabled, updatePosition, resetSearchTermToValue]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        wrapperRef.current && !wrapperRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
        resetSearchTermToValue();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [resetSearchTermToValue]);

  const filteredSocieties = societies.filter(soc => {
    const term = searchTerm.toLowerCase();
    const name = soc.name?.toLowerCase() || '';
    const code = soc.code?.toLowerCase() || '';
    const city = soc.city?.toLowerCase() || '';
    
    return name.includes(term) || code.includes(term) || city.includes(term);
  });

  const handleSelect = (soc: any) => {
    if (useId) {
      onChange(soc.id.toString(), soc.id);
    } else {
      onChange(soc.name, soc.id);
    }
    setSearchTerm(`${soc.name}${soc.code ? ` (${soc.code})` : ''}`);
    setIsOpen(false);
  };

  const isLight = dropdownPos?.isLight ?? (typeof document !== 'undefined' && document.documentElement.classList.contains('light-theme'));

  return (
    <div className="relative" ref={wrapperRef}>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="other"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setIsOpen(true);
            updatePosition();
          }}
          onFocus={() => {
            if (!disabled) {
              setIsOpen(true);
              updatePosition();
            }
          }}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-500 outline-none transition-colors ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
        />
        <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2 pointer-events-none">
          {searchTerm && !disabled && (
            <button 
              type="button" 
              className="pointer-events-auto text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-[#ffffff]"
              onClick={(e) => {
                e.stopPropagation();
                setSearchTerm('');
                onChange('');
                setIsOpen(true);
                updatePosition();
              }}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
          <i className="fas fa-search text-neutral-400 dark:text-neutral-500 text-xs"></i>
        </div>
      </div>

      {isOpen && !disabled && dropdownPos && createPortal(
        <div
          ref={dropdownRef}
          role="listbox"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: dropdownPos.left,
            width: dropdownPos.width,
            maxHeight: dropdownPos.maxHeight,
            top: dropdownPos.top,
            bottom: dropdownPos.bottom,
            zIndex: 9999,
          }}
          className={`rounded-2xl border p-1.5 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-150 ${
            isLight
              ? 'bg-[#ffffff] border-neutral-200 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.22)]'
              : 'bg-neutral-950 border-neutral-800 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)]'
          }`}
        >
          {filteredSocieties.length > 0 ? (
            filteredSocieties.map((soc) => {
              const isSelected = useId ? value === soc.id : value === soc.name;
              return (
                <button
                  key={soc.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? isLight
                        ? 'bg-orange-50 text-[#c2410c]'
                        : 'bg-orange-500/15 text-[#fb923c]'
                      : isLight
                        ? 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900'
                        : 'text-neutral-200 hover:bg-neutral-800 hover:text-[#ffffff]'
                  }`}
                  onClick={() => handleSelect(soc)}
                >
                  <span className="truncate">
                    {soc.name}
                    {soc.code && (
                      <span className={`font-bold ml-1 ${isLight ? 'text-[#c2410c]' : 'text-[#fb923c]'}`}>
                        ({soc.code})
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    {soc.city && (
                      <span className={`text-[10px] font-semibold uppercase ${isLight ? 'text-neutral-400' : 'text-neutral-500'}`}>
                        {soc.city}
                      </span>
                    )}
                    {isSelected && (
                      <i className={`fas fa-check text-[10px] ${isLight ? 'text-[#c2410c]' : 'text-[#fb923c]'}`}></i>
                    )}
                  </span>
                </button>
              );
            })
          ) : (
            <div className={`px-3 py-3 text-xs italic ${isLight ? 'text-neutral-400' : 'text-neutral-500'}`}>
              Nessuna società trovata
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};

export default SocietySearch;
