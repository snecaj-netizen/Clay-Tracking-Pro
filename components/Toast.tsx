import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ToastProps {
  message: string;
  isOpen: boolean;
  onClose: () => void;
  type?: 'success' | 'error' | 'info';
}

const Toast: React.FC<ToastProps> = ({ message, isOpen, onClose, type = 'success' }) => {
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        onClose();
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isSuccess = type === 'success';
  const isError = type === 'error';

  return createPortal(
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[2000] animate-in slide-in-from-bottom-8 duration-300 max-w-[92vw]">
      <div className={`flex items-center gap-3 px-5 py-3.5 rounded-2xl border backdrop-blur-md shadow-xl ${
        isSuccess ? 'bg-[#ffffff] dark:bg-emerald-950/90 border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 
        isError ? 'bg-[#ffffff] dark:bg-red-950/90 border-red-500/40 text-red-700 dark:text-red-300' : 
        'bg-[#ffffff] dark:bg-neutral-900/95 border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200'
      }`}>
        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          isSuccess ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 
          isError ? 'bg-red-500/15 text-red-600 dark:text-red-400' : 
          'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
        }`}>
          <i className={`fas ${isSuccess ? 'fa-check-circle' : isError ? 'fa-exclamation-circle' : 'fa-info-circle'}`}></i>
        </div>
        <p className="text-xs sm:text-sm font-bold tracking-tight">{message}</p>
      </div>
    </div>,
    document.body
  );
};

export default Toast;
