import React from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  variant?: 'danger' | 'primary';
  showCancel?: boolean;
}

const ConfirmModal: React.FC<ConfirmModalProps> = ({ 
  isOpen, 
  title, 
  message, 
  onConfirm, 
  onCancel,
  confirmText,
  variant = 'danger',
  showCancel = true
}) => {
  const { t } = useLanguage();
  if (!isOpen) return null;

  const resolvedConfirmText = confirmText || t('confirm_btn');
  const isDanger = variant === 'danger';

  return createPortal(
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, onCancel)}>
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-7 w-full max-w-sm shadow-xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3.5 mb-5">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-lg shrink-0 ${isDanger ? 'bg-red-500/15 text-red-600 dark:text-red-400' : 'bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c]'}`}>
            <i className={`fas ${isDanger ? 'fa-exclamation-triangle' : 'fa-info-circle'}`}></i>
          </div>
          <h3 className="text-lg font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">{title}</h3>
        </div>
        <p className="text-neutral-600 dark:text-neutral-300 text-sm mb-6 leading-relaxed font-medium">
          {message}
        </p>
        <div className="flex gap-3">
          {showCancel && (
            <button 
              onClick={onCancel}
              className="flex-1 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold py-3 rounded-xl transition-all active:scale-95 text-xs uppercase tracking-wider"
            >
              {t('cancel_label')}
            </button>
          )}
          <button 
            onClick={() => { onConfirm(); onCancel(); }}
            className={`flex-1 ${isDanger ? 'bg-red-600 hover:bg-red-700 dark:hover:bg-red-500' : 'bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500'} text-white font-bold py-3 rounded-xl transition-all active:scale-95 text-xs uppercase tracking-wider`}
          >
            {resolvedConfirmText}
          </button>
        </div>
      </div>
    </div>
,
    document.body
  );
};

export default ConfirmModal;
