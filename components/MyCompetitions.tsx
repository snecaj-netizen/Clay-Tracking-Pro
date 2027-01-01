import React, { useState } from 'react';
import HistoryList from './HistoryList';
import Dashboard from './Dashboard';
import AICoachPage from './AICoachPage';
import { Competition, Cartridge } from '../types';

interface MyCompetitionsProps {
  competitions: Competition[];
  events?: any[];
  societies: any[];
  cartridges: Cartridge[];
  user: any;
  token?: string;
  onDelete: (id: string) => void;
  onEdit: (comp: Competition) => void;
  onUpdate: (comp: Competition) => void;
  onSocietyClick: (name: string) => void;
  onNavigate: (view: any, tab?: string) => void;
  onAddClick: () => void;
  initialTab?: 'history' | 'report' | 'coach';
}

export const MyCompetitions: React.FC<MyCompetitionsProps> = ({
  competitions, events, societies, cartridges, user, token,
  onDelete, onEdit, onUpdate, onSocietyClick, onNavigate, onAddClick, initialTab
}) => {
  const [activeTab, setActiveTab] = useState<'history' | 'report' | 'coach'>(initialTab || 'history');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [showFilters, setShowFilters] = useState(false);

  return (
    <div className="space-y-4">
      {/* Sticky Header Section for Le Tue Gare */}
      <div className="sticky top-[var(--header-top)] z-30 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-xl -mx-4 px-4 py-2 sm:py-3 space-y-2 sm:space-y-3 border-b border-neutral-200 dark:border-neutral-800 transition-colors">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
            <i className="fas fa-list-ul text-[#c2410c] dark:text-[#fb923c]"></i>
            Le Tue Gare
          </h2>
          <div className="flex items-center gap-2">
            <div className="bg-neutral-50 dark:bg-neutral-900 px-2.5 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 border-l-2 border-l-orange-600">
              <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">Gare</p>
              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff]">{competitions.length} <span className="text-[9px] text-neutral-500 dark:text-neutral-400 uppercase font-semibold">Tot</span></p>
            </div>
            {activeTab === 'history' && (
              <>
                <button 
                  onClick={() => setShowFilters(!showFilters)} 
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-colors border relative ${showFilters ? 'bg-orange-500/10 border-orange-500/40 text-[#c2410c] dark:text-[#fb923c]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c]'}`}
                  title="Filtri"
                >
                  <i className={`fas ${showFilters ? 'fa-filter-slash' : 'fa-filter'}`}></i>
                  <span className="hidden sm:inline">Filtri</span>
                </button>
                <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0">
                  <button 
                    onClick={() => setViewMode('list')} 
                    className={`flex items-center justify-center w-9 sm:w-auto sm:px-3 h-8 sm:h-9 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c]'}`}
                    title="Elenco"
                  >
                    <i className="fas fa-list text-sm"></i>
                    <span className="text-xs font-bold hidden sm:inline ml-2">Elenco</span>
                  </button>
                  <button 
                    onClick={() => setViewMode('calendar')} 
                    className={`flex items-center justify-center w-9 sm:w-auto sm:px-3 h-8 sm:h-9 rounded-lg transition-colors ${viewMode === 'calendar' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c]'}`}
                    title="Calendario"
                  >
                    <i className="fas fa-calendar-alt text-sm"></i>
                    <span className="text-xs font-bold hidden sm:inline ml-2">Calendario</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
          <button 
            onClick={() => { setActiveTab('history'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} 
            className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'history' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
          >
            GARE/ALLENAMENTI
          </button>
          <button 
            onClick={() => { setActiveTab('report'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} 
            className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'report' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
          >
            REPORT
          </button>
          <button 
            onClick={() => { setActiveTab('coach'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} 
            className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'coach' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
          >
            COACH AI
          </button>
        </div>
      </div>

      <div className="pt-2">
        {activeTab === 'history' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <HistoryList 
              competitions={competitions} 
              events={events}
              societies={societies}
              onDelete={onDelete}
              onEdit={onEdit}
              onUpdate={onUpdate}
              onSocietyClick={onSocietyClick}
              user={user}
              token={token}
              viewModeProp={viewMode}
              showFiltersProp={showFilters}
              onViewModeChange={setViewMode}
              onShowFiltersChange={setShowFilters}
            />
          </div>
        )}
        {activeTab === 'report' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <Dashboard 
              competitions={competitions} 
              societies={societies}
              events={events || []}
              onAddClick={onAddClick}
              user={user} 
              onCoachClick={() => setActiveTab('coach')}
              onNavigate={onNavigate}
            />
          </div>
        )}
        {activeTab === 'coach' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <AICoachPage 
              competitions={competitions} 
              cartridges={cartridges} 
              user={user} 
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default MyCompetitions;
