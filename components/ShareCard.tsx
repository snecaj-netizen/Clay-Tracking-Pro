import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Competition, User, getDisciplineAcronym } from '../types';
import { isMakeABreak } from '../lib/makeABreak';
import { resolveCategoryForDiscipline } from '../ratingUtils';
import { useUI } from '../contexts/UIContext';

interface ShareCardProps {
  competition: Competition;
  societies: any[];
  user: User;
  onClose: () => void;
  isPerfectSeries?: boolean;
  seriesIndex?: number;
}

const getSafeCrossOrigin = (src?: string): 'anonymous' | undefined =>
  src && /^https?:/i.test(src) ? 'anonymous' : undefined;

const ShareCard: React.FC<ShareCardProps> = ({ competition, societies, user, onClose, isPerfectSeries, seriesIndex: _seriesIndex }) => {
  const { triggerToast } = useUI();
  const cardRef = useRef<HTMLDivElement>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const isMB = isMakeABreak(competition.discipline);
  const effectiveTargets = isMB ? ((competition.scores && competition.scores.length > 0) ? competition.scores.length * 60 : Math.ceil((competition.totalTargets || 100) / 25) * 60) : competition.totalTargets;

  // Preload capture module so mobile share stays inside the browser's user-activation window
  useEffect(() => {
    void import('../lib/html2canvasSafe');
    void import('html2canvas');
  }, []);

  const handleShare = async (mode: 'share' | 'download' = 'share') => {
    if (!cardRef.current) return;
    setIsGenerating(true);

    const cardEl = cardRef.current;
    const originalWidth = cardEl.style.width;
    const originalMinWidth = cardEl.style.minWidth;
    const originalOverflow = cardEl.style.overflow;

    try {
      // Forza la larghezza a 480px per la cattura per garantire coerenza nell'immagine generata
      cardEl.style.width = '480px';
      cardEl.style.minWidth = '480px';
      cardEl.style.overflow = 'visible';

      const {
        captureElementToCanvas,
        canvasToPngBlob,
        shareOrDownloadImage,
        waitForTwoFrames,
      } = await import('../lib/html2canvasSafe');

      await waitForTwoFrames();

      const canvas = await captureElementToCanvas(cardEl, {
        useCORS: true,
        scale: 3,
        backgroundColor: '#ffffff',
        logging: false,
        width: 480,
        windowWidth: 480,
        scrollX: 0,
        scrollY: 0,
      });

      const blob = await canvasToPngBlob(canvas);
      const safeName = (competition.name || 'gara')
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'gara';
      const fileName = `risultato-${safeName}.png`;

      const outcome = await shareOrDownloadImage({
        blob,
        fileName,
        title: 'Il mio risultato su Clay Performance',
        text: isPerfectSeries
          ? (isMB ? `Ho fatto 60/60! 🎯 Guarda il mio risultato su Clay Performance.` : `Ho fatto 25/25! 🎯 Guarda il mio risultato su Clay Performance.`)
          : `Ho completato la gara ${competition.name} con un punteggio di ${competition.totalScore}/${effectiveTargets}! 🎯`,
        mode,
      });

      if (outcome === 'downloaded') {
        triggerToast?.('Immagine salvata!', 'success');
      } else if (outcome === 'fallback_downloaded') {
        triggerToast?.('Condivisione diretta non disponibile: l\'immagine è stata scaricata.', 'info');
      }
    } catch (error) {
      console.error('Error sharing:', error);
      triggerToast?.('Si è verificato un errore durante la generazione dell\'immagine.', 'error');
    } finally {
      cardEl.style.width = originalWidth;
      cardEl.style.minWidth = originalMinWidth;
      cardEl.style.overflow = originalOverflow;
      setIsGenerating(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1300] flex items-start justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-md animate-in slide-in-from-top-10 duration-300 py-8">
        {/* Card Container */}
        <div className="mb-6 overflow-hidden rounded-[2.5rem] shadow-2xl bg-[#ffffff] mx-auto w-full max-w-[480px]">
          <div 
            ref={cardRef}
            className="bg-[#ffffff] relative flex flex-col items-center justify-start w-full"
            style={{ 
              padding: '40px 24px 64px 24px',
              boxSizing: 'border-box', 
              textAlign: 'center',
              backgroundColor: '#ffffff',
              minHeight: '580px'
            }}
          >
            {/* Decorative Background Element */}
            <div className="absolute top-0 left-0 w-full h-32 rounded-b-[3rem] z-0" style={{ backgroundColor: 'rgba(248, 250, 252, 0.7)' }}></div>

            {/* Header */}
            <div className="mb-10 flex flex-col items-center relative z-10">
              <div className="flex items-center justify-center gap-4 mb-3">
                <div className="relative shrink-0">
                  {/* Decorative Frames */}
                  <div className="absolute inset-0 -m-2 border-2 border-[#ea580c]/15 rounded-2xl"></div>
                  <div className="absolute inset-0 -m-4 border border-[#ea580c]/10 rounded-[1.5rem]"></div>
                  <div className="absolute inset-0 -m-6 border border-[#ea580c]/5 rounded-[2rem]"></div>

                  {/* Pure CSS Clay Performance Target Icon (100% html2canvas-safe on all devices) */}
                  <div
                    aria-label="Clay Performance"
                    className="w-14 h-14 relative z-10 shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: '#ea580c',
                      borderRadius: '14px',
                      boxShadow: '0 10px 22px -6px rgba(234, 88, 12, 0.45)',
                    }}
                  >
                    <div
                      className="rounded-full flex items-center justify-center"
                      style={{
                        width: '48px',
                        height: '48px',
                        border: '4.5px solid #ffffff',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        className="rounded-full flex items-center justify-center"
                        style={{
                          width: '30px',
                          height: '30px',
                          border: '4.5px solid #ffffff',
                          boxSizing: 'border-box',
                        }}
                      >
                        <div
                          className="rounded-full"
                          style={{
                            width: '9px',
                            height: '9px',
                            backgroundColor: '#ffffff',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <span className="text-2xl font-black tracking-tighter text-[#0f172a] leading-none inline-flex items-center">
                  Clay <span className="text-[#ea580c] ml-1.5">Performance</span>
                </span>
              </div>
              <div className="h-1.5 w-16 bg-[#ea580c]/20 rounded-full mx-auto"></div>
            </div>

            {/* User Section */}
            <div className="mb-8 flex flex-col items-center relative z-10 w-full">

              {competition.position && competition.position >= 1 && competition.position <= 3 ? (
                /* Podium View */
                <div className="flex items-end justify-center gap-3.5 w-full max-w-[320px] mx-auto mb-6 mt-10">
                  
                  {/* 2nd Place Step (Left) */}
                  <div className="flex flex-col items-center flex-1">
                    <div className="relative">
                      {/* Avatar */}
                      <div className="w-14 h-14 rounded-full border-2 border-[#ffffff] overflow-hidden shadow-md bg-[#f1f5f9] flex items-center justify-center">
                        {competition.position === 2 ? (
                          user.avatar ? (
                            <img src={user.avatar} alt="Avatar 2nd" className="w-full h-full object-cover" crossOrigin={getSafeCrossOrigin(user.avatar)} />
                          ) : (
                            <span className="text-[#64748b] text-lg font-bold">{user.name?.[0] || ''}{user.surname?.[0] || ''}</span>
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#e2e8f0] text-[#94a3b8]">
                            <i className="fas fa-user text-sm opacity-50"></i>
                          </div>
                        )}
                      </div>
                      {competition.position === 2 && (
                        <div className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-[#94a3b8] text-[#ffffff] rounded-full flex items-center justify-center text-[10px] font-black border border-[#ffffff] shadow-sm">
                          🥈
                        </div>
                      )}
                    </div>
                    {/* Pedestal */}
                    <div className="w-full h-16 border-t border-[#ffffff] rounded-t-xl shadow-inner mt-2.5 flex items-center justify-center" style={{ background: 'linear-gradient(to bottom, #e2e8f0, #94a3b8)' }}>
                      <span className="text-[#475569] font-black text-2xl">2</span>
                    </div>
                  </div>

                  {/* 1st Place Step (Center) */}
                  <div className="flex flex-col items-center flex-1 z-10 scale-110">
                    <div className="relative">
                      {/* Crown icon above first place if it is the user */}
                      {competition.position === 1 && (
                        <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-yellow-500">
                          👑
                        </div>
                      )}
                      {/* Avatar */}
                      <div className="w-16 h-16 rounded-full border-4 border-yellow-400 overflow-hidden shadow-lg bg-[#f1f5f9] flex items-center justify-center ring-4 ring-yellow-400/20">
                        {competition.position === 1 ? (
                          user.avatar ? (
                            <img src={user.avatar} alt="Avatar 1st" className="w-full h-full object-cover" crossOrigin={getSafeCrossOrigin(user.avatar)} />
                          ) : (
                            <span className="text-amber-600 text-xl font-bold">{user.name?.[0] || ''}{user.surname?.[0] || ''}</span>
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#e2e8f0] text-[#94a3b8]">
                            <i className="fas fa-user text-base opacity-50"></i>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Pedestal */}
                    <div className="w-full h-24 border-t border-yellow-200 rounded-t-xl shadow-md mt-2.5 flex items-center justify-center" style={{ background: 'linear-gradient(to bottom, #fde047, #facc15, #f59e0b)' }}>
                      <span className="text-amber-950 font-black text-3xl">1</span>
                    </div>
                  </div>

                  {/* 3rd Place Step (Right) */}
                  <div className="flex flex-col items-center flex-1">
                    <div className="relative">
                      {/* Avatar */}
                      <div className="w-12 h-12 rounded-full border-2 border-[#ffffff] overflow-hidden shadow-md bg-[#f1f5f9] flex items-center justify-center">
                        {competition.position === 3 ? (
                          user.avatar ? (
                            <img src={user.avatar} alt="Avatar 3rd" className="w-full h-full object-cover" crossOrigin={getSafeCrossOrigin(user.avatar)} />
                          ) : (
                            <span className="text-[#94a3b8] text-sm font-bold">{user.name?.[0] || ''}{user.surname?.[0] || ''}</span>
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#e2e8f0] text-[#94a3b8]">
                            <i className="fas fa-user text-xs opacity-50"></i>
                          </div>
                        )}
                      </div>
                      {competition.position === 3 && (
                        <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-amber-700 text-[#ffffff] rounded-full flex items-center justify-center text-[8px] font-black border border-[#ffffff] shadow-sm">
                          🥉
                        </div>
                      )}
                    </div>
                    {/* Pedestal */}
                    <div className="w-full h-11 border-t border-amber-500 rounded-t-xl shadow-inner mt-2.5 flex items-center justify-center" style={{ background: 'linear-gradient(to bottom, #d97706, #92400e)' }}>
                      <span className="text-amber-100 font-black text-xl">3</span>
                    </div>
                  </div>

                </div>
              ) : (
                /* Default Single Avatar View */
                <div className="w-32 h-32 rounded-full border-4 border-[#ffffff] overflow-hidden mb-4 shadow-2xl bg-[#f8fafc] ring-8 ring-[#f1f5f9]/70">
                  {user.avatar ? (
                    <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" crossOrigin={getSafeCrossOrigin(user.avatar)} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#cbd5e1] text-5xl">
                      <i className="fas fa-user"></i>
                    </div>
                  )}
                </div>
              )}
              
              <h2 className="text-2xl font-black text-[#0f172a] uppercase tracking-tight leading-tight">
                {user.name} {user.surname}
              </h2>
              <div
                className="text-[10px] font-black text-[#ea580c] uppercase tracking-[0.22em] mt-2.5 bg-[#fff7ed] px-4 py-1.5 rounded-full inline-flex items-center justify-center leading-none"
                style={{ textIndent: '0.22em' }}
              >
                {(() => {
                  const snapshotCat = (competition as any).category_at_time;
                  const cat = (snapshotCat && snapshotCat !== 'N/D')
                    ? snapshotCat
                    : resolveCategoryForDiscipline(user, competition.discipline);
                  return `Tiratore${cat ? ` • ${cat}` : ''}`;
                })()}
              </div>
            </div>

            {/* Score Section (explicit hex colors so Light Theme overrides never invert it) */}
            <div
              className="w-full rounded-[2.5rem] p-10 mb-10 shadow-2xl relative overflow-hidden z-10"
              style={{ backgroundColor: '#0f172a' }}
            >
              {/* Soft radial glows (faster & safer than CSS blur filters in Android html2canvas) */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 100% 0%, rgba(234, 88, 12, 0.30) 0%, rgba(234, 88, 12, 0) 55%), radial-gradient(circle at 0% 100%, rgba(37, 99, 235, 0.22) 0%, rgba(37, 99, 235, 0) 55%)',
                }}
              />
              
              <div className="relative z-10 pb-2">
                <div className="text-xs font-bold uppercase tracking-[0.4em] mb-4" style={{ color: '#94a3b8' }}>Punteggio Finale</div>
                <div className="text-7xl font-black leading-tight flex items-baseline justify-center gap-1" style={{ color: '#ffffff' }}>
                  {isPerfectSeries ? (
                    <span style={{ color: '#f97316' }}>{isMB ? '60/60' : '25/25'}</span>
                  ) : (
                    <>
                      <span>{competition.totalScore}</span>
                      <span className="text-3xl font-bold" style={{ color: '#64748b' }}>/{effectiveTargets}</span>
                    </>
                  )}
                </div>
                {isPerfectSeries && (
                  <div className="text-[10px] font-black uppercase tracking-[0.4em] mt-6 flex items-center justify-center gap-2" style={{ color: '#fb923c' }}>
                    <div className="h-px w-8" style={{ backgroundColor: 'rgba(251, 146, 60, 0.35)' }}></div>
                    SERIE PERFETTA 🎯
                    <div className="h-px w-8" style={{ backgroundColor: 'rgba(251, 146, 60, 0.35)' }}></div>
                  </div>
                )}
              </div>
            </div>

            {/* Event Details Section */}
            <div className="w-full flex flex-col items-center relative z-10">
              <h3 className="text-2xl font-black text-[#0f172a] leading-tight mb-2 max-w-[320px]">
                {competition.name}
              </h3>
              
              <div className="text-[11px] font-black text-[#ea580c] uppercase tracking-[0.3em] mb-6">
                {getDisciplineAcronym(competition.discipline)}
              </div>
              
              <div className="grid grid-cols-2 gap-4 w-full mb-8">
                <div className="flex flex-col items-center p-4 bg-[#f8fafc] rounded-2xl border border-[#f1f5f9] min-h-[80px] justify-center">
                  <i className="fas fa-map-marker-alt text-[#ea580c] mb-2 text-sm"></i>
                  <span className="text-[10px] font-black text-[#94a3b8] uppercase tracking-widest mb-1">Località</span>
                  <span className="text-[11px] font-bold text-[#334155] w-full px-1 leading-[1.4] break-words pb-1">
                    {competition.location}
                    {societies.find(s => s.name === competition.location)?.code && (
                      <span className="text-[#ea580c] ml-1">({societies.find(s => s.name === competition.location)?.code})</span>
                    )}
                  </span>
                </div>
                <div className="flex flex-col items-center p-4 bg-[#f8fafc] rounded-2xl border border-[#f1f5f9] min-h-[80px] justify-center">
                  <i className="fas fa-calendar-alt text-[#ea580c] mb-2 text-sm"></i>
                  <span className="text-[10px] font-black text-[#94a3b8] uppercase tracking-widest mb-1">Data</span>
                  <span className="text-[11px] font-bold text-[#334155] leading-normal">
                    {new Date(competition.date).toLocaleDateString('it-IT')}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer Watermark */}
            <div className="mt-12 pt-6 border-t border-[#f1f5f9] w-full relative z-10">
              <p className="text-[9px] font-bold text-[#cbd5e1] uppercase tracking-[0.3em]">
                Generato con Clay Performance
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-3">
          <button 
            onClick={() => handleShare('share')}
            disabled={isGenerating}
            className="col-span-2 bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg shadow-orange-600/20 disabled:opacity-50"
          >
            {isGenerating ? (
              <i className="fas fa-spinner fa-spin"></i>
            ) : (
              <>
                <i className="fas fa-share-alt"></i>
                <span className="text-xs uppercase tracking-widest">Condividi Risultato</span>
              </>
            )}
          </button>
          <button 
            onClick={() => handleShare('download')}
            disabled={isGenerating}
            className="bg-[#ffffff] hover:bg-[#f8fafc] text-[#0f172a] font-black py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95 border border-[#e2e8f0] disabled:opacity-50"
          >
            <i className="fas fa-download text-xs"></i>
            <span className="text-[10px] uppercase tracking-widest">Salva</span>
          </button>
          <button 
            onClick={onClose}
            className="bg-[#1e293b] hover:bg-[#334155] text-[#ffffff] font-black py-3.5 rounded-2xl text-[10px] uppercase tracking-widest transition-all"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ShareCard;
