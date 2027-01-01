import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { User } from '../types';

interface TourStep {
  tag: string;
  title: string;
  description: string;
  highlights: string[];
  icon: string;
  color: string; // Tailwinds color key e.g. 'orange', 'blue', 'emerald', 'amber', 'purple', 'sky', 'rose'
}

interface OnboardingTourProps {
  role: 'admin' | 'society' | 'user';
  user?: User;
  societyName?: string;
  onClose: () => void;
}

const OnboardingTour: React.FC<OnboardingTourProps> = ({ role, user, societyName, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const { language, t } = useLanguage();

  const isItalian = language === 'it';

  // Determine personalized society display name
  const displaySocietyName = (
    societyName?.trim() ||
    user?.society?.trim() ||
    (user?.name ? `${user.name} ${user.surname || ''}`.trim() : '') ||
    "TAV VETRALLA"
  );

  // STEPS FOR SHOOTERS (TIRATORI)
  const shooterSteps: TourStep[] = isItalian ? [
    {
      tag: "INIZIA IL TUO PERCORSO",
      title: "Benvenuto su Clay Performance!",
      description: "L'app completa per il tiratore a volo moderno. Monitora le tue prestazioni, analizza le medie, gestisci le cartucce e resta connesso con i TAV e il Portale Risultati Live.",
      highlights: [
        "Calcolo e aggiornamento automatico della media",
        "Supporto per tutte le discipline (Trap, Skeet, Compak, Make a Break, DCK)",
        "Sincronizzazione in cloud sicura e installazione come app (PWA)"
      ],
      icon: "fa-bullseye",
      color: "orange"
    },
    {
      tag: "I TUOI NUMERI A PORTATA DI MANO",
      title: "Dashboard & AI Coach",
      description: "Analizza il tuo rendimento con grafici dinamici e statistiche avanzate. Ottieni consigli tattici dal Report AI Coach basato sui tuoi ultimi risultati.",
      highlights: [
        "Medie dettagliate su 25 piattelli e punteggi speciali (60 pt Make a Break)",
        "Report strategico AI personalizzato sui tuoi ultimi risultati",
        "Suggerimenti tecnici mirati per affinare prima e seconda canna"
      ],
      icon: "fa-chart-line",
      color: "emerald"
    },
    {
      tag: "PIANIFICA E CONDIVIDI",
      title: "Le Mie Gare & Schede 25/25 e 60/60",
      description: "Conserva lo storico completo delle tue competizioni e allenamenti. Consulta ogni serie piattello per piattello e genera le grafiche delle tue serie perfette per i social.",
      highlights: [
        "Analisi dettagliata di ogni serie e piattello prima/seconda canna",
        "Generazione automatica schede 25/25 e 60/60 per Instagram e WhatsApp",
        "Filtri per stagione, disciplina e livello agonistico"
      ],
      icon: "fa-trophy",
      color: "amber"
    },
    {
      tag: "GARE, LIVE & TABELLONE TV",
      title: "Eventi, Portale Live & Tabellone TV",
      description: "Esplora le gare in tutta Italia e iscriviti online. Nel Portale Risultati Live trovi Regioni e Società/TAV in ordine alfabetico, gare dalla più recente e badge P sui premi. Durante le gare segui anche il Tabellone TV Live via schermo o QR in sola lettura.",
      highlights: [
        "Iscrizione online diretta con scelta della giornata e turno",
        "ODT e classifiche live con badge P dei premi, badge PRO e Sponsor Ufficiale",
        "Tabellone TV Live: parziali aggiornati, 25 in rosso e classifica squadre via QR"
      ],
      icon: "fa-tv",
      color: "sky"
    },
    {
      tag: "CONTROLLO ATTREZZATURA",
      title: "Magazzino Cartucce & Strozzatori",
      description: "Non rimanere mai senza colpi. Carica il tuo magazzino e l'app scarica automaticamente le cartucce ad ogni serie, aiutandoti a tracciare il rendimento di ogni abbinamento.",
      highlights: [
        "Scarico automatico munizioni al salvataggio della serie",
        "Avviso scorta minima e costo medio al piattello",
        "Correlazione tra tipo cartuccia, piombo, strozzatura e punteggi"
      ],
      icon: "fa-boxes-stacked",
      color: "purple"
    },
    {
      tag: "COMPETI CON LA COMMUNITY",
      title: "Sfide Amichevoli & Hall of Fame",
      description: "Sfida i tuoi compagni di pedana in duelli 1vs1 o sfide di gruppo. Scala la Hall of Fame nazionale, ottieni distintivi e dimostra la tua costanza nei campionati.",
      highlights: [
        "Sfide amichevoli 1vs1 o di gruppo sui risultati di gara",
        "Hall of Fame e classifiche nazionali sempre aggiornate",
        "Coppe e trofei virtuali al raggiungimento di traguardi"
      ],
      icon: "fa-award",
      color: "rose"
    },
    {
      tag: "CAMPI & SICUREZZA ACCOUNT",
      title: "Mappa Campi TAV & Profilo Sicuro",
      description: "Trova i campi del network nazionale con orari, contatti e navigazione Google Maps. Nel tuo Profilo gestisci attrezzatura, lingua e Cambio Password verificato.",
      highlights: [
        "Mappa interattiva dei TAV con badge PRO, Sponsor e indicazioni GPS",
        "Scheda profilo con armi, cartucce preferite e preferenze notifiche",
        "Cambio Password sicuro con password attuale e doppia conferma"
      ],
      icon: "fa-map-location-dot",
      color: "blue"
    }
  ] : [
    {
      tag: "START YOUR JOURNEY",
      title: "Welcome to Clay Performance!",
      description: "The complete platform for the modern clay shooter. Track your scores, analyze averages, manage cartridge supplies, and follow TAV clubs and the Live Results Portal.",
      highlights: [
        "Automatic score calculation & average tracking",
        "Support for all disciplines (Trap, Skeet, Compak, Make a Break, DCK)",
        "Secure cloud synchronization and installable web app (PWA)"
      ],
      icon: "fa-bullseye",
      color: "orange"
    },
    {
      tag: "YOUR STATS AT A GLANCE",
      title: "Dashboard & AI Coach",
      description: "Analyze your shooting metrics with dynamic charts and advanced analytics. Get tactical guidance from the AI Coach report based on your recent matches.",
      highlights: [
        "Detailed averages for 25 targets and special points (60 pt Make a Break)",
        "Personalized strategic AI report on your recent matches",
        "Targeted tips to sharpen first and second barrel shooting"
      ],
      icon: "fa-chart-line",
      color: "emerald"
    },
    {
      tag: "PLAN AND SHARE",
      title: "My Competitions & 25/25 / 60/60 Cards",
      description: "Keep a complete history of all your competitions and practices. Review target-by-target details and generate social share cards for perfect series.",
      highlights: [
        "Target-by-target analytical breakdown (first vs second barrel)",
        "Auto-generation of 25/25 and 60/60 share graphics for Instagram & WhatsApp",
        "Filters by season, discipline, and competitive level"
      ],
      icon: "fa-trophy",
      color: "amber"
    },
    {
      tag: "EVENTS, LIVE & TV BOARD",
      title: "Events, Live Portal & TV Scoreboard",
      description: "Explore tournaments nationwide and sign up online. In the Live Results Portal, Regions and Clubs are alphabetical with events newest first and P prize badges. During matches, follow the Live TV Scoreboard on range screens or via read-only QR.",
      highlights: [
        "Direct online registration with preferred day and slot",
        "ODT and live rankings with P prize badges, PRO badge, and Official Sponsor",
        "Live TV Scoreboard: live splits, red 25 highlights, and team standings via QR"
      ],
      icon: "fa-tv",
      color: "sky"
    },
    {
      tag: "EQUIPMENT MANAGEMENT",
      title: "Cartridge Warehouse & Chokes",
      description: "Never run out of ammunition. Load your virtual stock and the app automatically deducts shots fired after each series.",
      highlights: [
        "Automatic ammo deduction when saving a series",
        "Low stock alerts and average cost per clay",
        "Performance correlation between cartridge brands, chokes, and scores"
      ],
      icon: "fa-boxes-stacked",
      color: "purple"
    },
    {
      tag: "COMMUNITY COMPETITION",
      title: "Friendly Challenges & Hall of Fame",
      description: "Challenge fellow shooters in 1vs1 duels or group matches. Climb the national Hall of Fame and unlock virtual trophies.",
      highlights: [
        "1vs1 and group friendly challenges based on match results",
        "Up-to-date national Hall of Fame leaderboard",
        "Badges and trophies earned through consistent performance"
      ],
      icon: "fa-award",
      color: "rose"
    },
    {
      tag: "RANGES & ACCOUNT SECURITY",
      title: "TAV Map & Secure Profile",
      description: "Locate shooting ranges nationwide with opening hours, contacts, and Google Maps navigation. Manage equipment, language, and verified password changes in your Profile.",
      highlights: [
        "Interactive range map with PRO badge, Sponsor, and GPS directions",
        "Profile card with shotgun, cartridges, and notification settings",
        "Secure Password Change requiring current password and double entry"
      ],
      icon: "fa-map-location-dot",
      color: "blue"
    }
  ];

  // STEPS FOR SOCIETIES (SOCIETÀ TAV)
  const societySteps: TourStep[] = isItalian ? [
    {
      tag: "CONSOLE SOCIETÀ & PIANI",
      title: `Benvenuto, ${displaySocietyName}!`,
      description: "Tutta la gestione del tuo circolo è riunita in un'unica Console Società dedicata. Parti gratis con il Piano Base oppure attiva il Piano PRO per gli strumenti avanzati e lo Sponsor Ufficiale.",
      highlights: [
        "Piano Base gratuito: gare, caricamento risultati, Portale Risultati Live e tiratori",
        "Piano PRO: KPI & Analytics, RTE, Squadre, Hall of Fame, AI Coach, QR e Sponsor",
        "Navigazione completa da PC e menu mobile sempre sincronizzato"
      ],
      icon: "fa-building-columns",
      color: "orange"
    },
    {
      tag: "GARE & CALENDARIO",
      title: "Vista Lista & Tasto + Nuovo Evento",
      description: "Crea e pubblica i tuoi trofei in pochi secondi. Sia in «Gare & Calendario» che in «Gestisci Gare» trovi di default la vista Lista e il tasto flottante «+ Nuovo Evento» in basso a destra.",
      highlights: [
        "Vista Lista predefinita più ordinata su PC e smartphone",
        "Tasto flottante «+ Nuovo Evento» in entrambe le sezioni gare",
        "Locandina, discipline, numero di piattelli e iscrizioni online"
      ],
      icon: "fa-calendar-plus",
      color: "emerald"
    },
    {
      tag: "PEDANE, STAMPE & SQUADRE",
      title: "Batterie, Fogli Campo & Squadre PRO",
      description: "Organizza i turni di tiro e stampa i documenti ufficiali con il logo del club. Con il Piano PRO gestisci anche le Squadre societarie (Squadra A/B) collegate automaticamente ai punteggi.",
      highlights: [
        "Stampa immediata di Fogli Campo e Pettorali ad alta risoluzione",
        "Gestione rapida delle iscrizioni e dei turni di pedana",
        "Squadre societarie collegate alle classifiche (Piano PRO)"
      ],
      icon: "fa-users-gear",
      color: "sky"
    },
    {
      tag: "GESTISCI GARE (PIANO BASE)",
      title: "Punteggi Live, Premi (P), Convalida & Portal",
      description: "Inserisci i piattelli un tiratore alla volta, serie per serie, in «Gestisci Gare» e convalida la classifica. I premi impostati compaiono con il badge P sia in Console che nel Portale Online e nel PDF, e con un clic pubblichi o rimuovi la gara dal portale.",
      highlights: [
        "Inserimento rapido per singolo tiratore e convalida ufficiale delle classifiche",
        "Badge P dei premi visibile in Console, Portale Live, Vetrina e PDF",
        "Pubblicazione o rimozione dal Portale Online con un clic (import massivo solo Admin)"
      ],
      icon: "fa-list-check",
      color: "purple"
    },
    {
      tag: "PORTALE LIVE, QR & TABELLONE TV",
      title: "Portale, Tabellone TV Live & Locandina QR",
      description: "Il Portale Risultati Live è aperto a tutti (Base e PRO). Con «Configura Tabellone TV» imposti schermate (Generale + Squadre o Solo Squadre), avviso segreteria, schermo intero automatico, badge P sui premi e link/QR pubblico in sola lettura.",
      highlights: [
        "Configurazione Tabellone TV con schermo intero automatico e rotazione slide",
        "Badge P dei premi, 25 in rosso e QR pubblico bloccato in sola lettura",
        "Locandina PDF con QR Code e Sponsor Ufficiale (Piano PRO)"
      ],
      icon: "fa-tv",
      color: "rose"
    },
    {
      tag: "ANALISI & STRUMENTI PRO",
      title: "KPI & Analytics, RTE, Hall of Fame & AI Coach",
      description: "In «Tiratori Società» (Base) consulti l'elenco completo dei soci (inclusi Cacciatori/Amatori con codici CAC/AMA e profili in attesa di attivazione). Con PRO sblocchi KPI & Analytics, RTE, Hall of Fame societaria e AI Coach.",
      highlights: [
        "Anagrafica «Tiratori Società» con codici automatici CAC/AMA e stato attivazione",
        "KPI & Analytics con affluenza, trend stagionali e medie del club (PRO)",
        "Indice RTE, Hall of Fame e AI Coach per seguire i tuoi atleti (PRO)"
      ],
      icon: "fa-chart-pie",
      color: "amber"
    },
    {
      tag: "PROFILO & SISTEMA",
      title: "Modifica Società & Sponsor Ufficiale",
      description: "In «Profilo & Sistema» trovi il modulo completo «Modifica Società». Nome ufficiale e codice FITAV restano sempre bloccati. Con il Piano PRO modifichi tutti i dati del campo, logo e Sponsor Ufficiale.",
      highlights: [
        "Nome società e codice FITAV protetti (modificabili solo dall'Admin)",
        "Piano Base: scheda campo e Sponsor in sola lettura",
        "Piano PRO: contatti, orari, GPS, discipline, logo e Sponsor (con logo)"
      ],
      icon: "fa-handshake",
      color: "blue"
    },
    {
      tag: "SICUREZZA, EXPORT & SNAPSHOT PRO",
      title: "Password, Export & Archivio Snapshot PRO",
      description: "Proteggi l'account del circolo con il «Cambio Password» verificato, scarica i dati della società in Excel (5 fogli) o JSON e, con il Piano PRO, salva fino a 5 Snapshot compressi dei soli dati del club.",
      highlights: [
        "Cambio Password sicuro: password attuale + nuova password due volte",
        "Export Excel (5 fogli) e JSON esclusivi della tua società",
        "Archivio Snapshot PRO (max 5): ripristino con backup automatico di sicurezza"
      ],
      icon: "fa-shield-halved",
      color: "emerald"
    }
  ] : [
    {
      tag: "SOCIETY CONSOLE & PLANS",
      title: `Welcome, ${displaySocietyName}!`,
      description: "Everything your club needs lives inside a single dedicated Society Console. Start free with the Base Plan or unlock advanced analytics and Official Sponsor tools with PRO.",
      highlights: [
        "Free Base Plan: events, score entry, Live Results Portal, and Club Shooters",
        "PRO Plan: KPI & Analytics, RTE, Squads, Hall of Fame, AI Coach, QR & Sponsor",
        "Full desktop workspace and synchronized mobile navigation bar"
      ],
      icon: "fa-building-columns",
      color: "orange"
    },
    {
      tag: "EVENTS & CALENDAR",
      title: "List View & + New Event Button",
      description: "Create and publish your trophies in seconds. Both «Events & Calendar» and «Manage Events» default to List view and include the floating «+ New Event» button.",
      highlights: [
        "Clean default List view on desktop and mobile",
        "Floating «+ New Event» button available in both event sections",
        "Flyer upload, disciplines, target count, and online registrations"
      ],
      icon: "fa-calendar-plus",
      color: "emerald"
    },
    {
      tag: "STANDS, PRINTS & SQUADS",
      title: "Field Sheets, Bibs & PRO Squads",
      description: "Organize shooting slots and print official sheets featuring your club logo. On the PRO Plan, build club squads (Team A/B) linked automatically to scores.",
      highlights: [
        "Instant high-resolution Field Sheets and Bib Numbers printing",
        "Fast management of online registrations and stand turns",
        "Club teams automatically linked to standings (PRO Plan)"
      ],
      icon: "fa-users-gear",
      color: "sky"
    },
    {
      tag: "MANAGE EVENTS (BASE PLAN)",
      title: "Live Scoring, Prizes (P), Validation & Portal",
      description: "Enter targets one shooter at a time, series by series, inside «Manage Events» and validate the standings. Configured prize spots show the P badge in Console, Live Portal, and PDF, and one click publishes or unpublishes the event.",
      highlights: [
        "Fast single-shooter score entry and official validation for rankings",
        "P prize badges displayed in Console, Live Portal, Showcase, and PDF",
        "One-click Portal publishing (bulk imports are Admin-only)"
      ],
      icon: "fa-list-check",
      color: "purple"
    },
    {
      tag: "LIVE PORTAL, QR & TV BOARD",
      title: "Live Portal, TV Scoreboard & QR Flyer",
      description: "The Live Results Portal is open to all clubs (Base and PRO). Use «Configure TV Board» to choose slide modes (Overall + Teams or Teams Only), secretariat notice banner, auto-fullscreen, P prize badges, and a read-only public QR/link.",
      highlights: [
        "TV Scoreboard configuration with auto-fullscreen and slide timing",
        "P prize badges, red 25 highlights, and read-only public QR viewer",
        "QR Code PDF Flyer with Official Sponsor logo (PRO Plan)"
      ],
      icon: "fa-tv",
      color: "rose"
    },
    {
      tag: "ANALYTICS & PRO TOOLS",
      title: "KPI & Analytics, RTE, Hall of Fame & AI Coach",
      description: "Browse «Club Shooters» on the Base Plan (including Hunters/Amateurs with auto CAC/AMA codes and accounts awaiting activation). PRO unlocks KPI & Analytics, Shooter Results & RTE, Hall of Fame, and AI Coach.",
      highlights: [
        "Complete «Club Shooters» roster with auto CAC/AMA codes and status",
        "KPI & Analytics with turnout, seasonal trends, and averages (PRO)",
        "RTE rating, Hall of Fame, and AI Coach for your athletes (PRO)"
      ],
      icon: "fa-chart-pie",
      color: "amber"
    },
    {
      tag: "PROFILE & SYSTEM",
      title: "Edit Club & Official Sponsor",
      description: "In «Profile & System», use the full inline «Edit Club» form. Official club name and FITAV code are always locked. On PRO, edit all club details, logo, and Official Sponsor.",
      highlights: [
        "Club name and FITAV code locked (Admin only)",
        "Base Plan: club card and Sponsor are read-only",
        "PRO Plan: contacts, hours, GPS, disciplines, logo & Sponsor (with logo)"
      ],
      icon: "fa-handshake",
      color: "blue"
    },
    {
      tag: "SECURITY, EXPORT & PRO SNAPSHOTS",
      title: "Password, Export & PRO Snapshot Archive",
      description: "Protect your club account with verified «Change Password», export your club's data as Excel (5 sheets) or JSON anytime, and with PRO store up to 5 compressed club-only snapshots.",
      highlights: [
        "Secure Password Change: current password + new password twice",
        "5-sheet Excel workbook and JSON backup for your club only",
        "PRO Snapshot Archive (max 5): safe restore with auto pre-restore backup"
      ],
      icon: "fa-shield-halved",
      color: "emerald"
    }
  ];

  // STEPS FOR ADMIN & SUPER ADMIN
  const adminSteps: TourStep[] = isItalian ? [
    {
      tag: "CONSOLE ADMIN & RUOLI",
      title: "Gestione Completa della Piattaforma",
      description: "Dalla Console Admin controlli gare, risultati, società, utenti, verifiche settimanali FITAV e notifiche. Solo il Super Admin può modificare i ruoli o gestire altri account Admin.",
      highlights: [
        "Panoramica KPI, gestione utenti con filtro Stato Dati e barra orizzontale PC",
        "Controllo omonimie nei caricamenti massivi Excel/PDF",
        "Notifiche persistenti nel database per attivazioni profilo e avvisi critici"
      ],
      icon: "fa-user-shield",
      color: "orange"
    },
    {
      tag: "TABELLONE TV LIVE",
      title: "Configurazione Schermo & QR Pubblico",
      description: "Prima di lanciare il Tabellone TV Live personalizzi modalità slide (Generale + Squadre o Solo Squadre/Società), raggruppamento Categoria/Qualifica, timer, messaggio della segreteria e avvio automatico a schermo intero.",
      highlights: [
        "Badge P per i tiratori a premio e punteggi 25 evidenziati in rosso",
        "Link di avvio con schermo intero automatico (con tasto rapido di fallback)",
        "QR condiviso pulito e bloccato in sola lettura per il pubblico"
      ],
      icon: "fa-tv",
      color: "sky"
    },
    {
      tag: "RILASCIO SEZIONI",
      title: "Controllo Accessi Granulare",
      description: "In «Rilascio Sezioni» attivi o nascondi ogni modulo per ruolo, società o singolo tiratore. Tutte le schede partono chiuse per una consultazione rapida e ordinata.",
      highlights: [
        "Rilascio globale, selettivo o Solo Admin salvato istantaneamente",
        "Sezioni PRO riservate automaticamente alle società con piano PRO",
        "Salvataggio centrale con riepilogo immediato dello stato"
      ],
      icon: "fa-sliders",
      color: "purple"
    },
    {
      tag: "BACKUP & SNAPSHOT",
      title: "Archivio Snapshot Admin (max 10)",
      description: "Oltre all'export/import JSON completo, in «Profilo & Sistema» disponi dell'Archivio Snapshot compresso fino a 10 salvataggi automatici/manuali. Le società PRO hanno un archivio separato fino a 5 snapshot dei propri dati.",
      highlights: [
        "Compressione leggera senza immagini base64 pesanti né password/token",
        "Ripristino transazionale con snapshot preventivo di sicurezza automatico",
        "Download JSON, eliminazione guidata e rotazione automatica dei più vecchi"
      ],
      icon: "fa-database",
      color: "emerald"
    }
  ] : [
    {
      tag: "ADMIN CONSOLE & ROLES",
      title: "Complete Platform Control",
      description: "Manage events, results, clubs, users, weekly FITAV checks, and notifications from the Admin Console. Only Super Admins can change roles or manage other Admin accounts.",
      highlights: [
        "KPI overview, Data Status filter, and desktop horizontal scrollbar pill",
        "Homonym verification during bulk Excel/PDF imports",
        "Persistent database notifications for profile activations and critical alerts"
      ],
      icon: "fa-user-shield",
      color: "orange"
    },
    {
      tag: "LIVE TV SCOREBOARD",
      title: "Screen Config & Public QR Viewer",
      description: "Before launching the Live TV Scoreboard, configure slide modes (Overall + Teams or Teams Only), Category/Qualification grouping, rotation timing, secretariat notice banner, and auto-fullscreen.",
      highlights: [
        "P prize badges and red 25 highlights on live standings",
        "Auto-fullscreen launch link with quick fallback button",
        "Clean read-only public QR viewer link"
      ],
      icon: "fa-tv",
      color: "sky"
    },
    {
      tag: "SECTION RELEASES",
      title: "Granular Access Control",
      description: "In «Section Releases», enable or hide any module by role, club, or individual shooter. All cards start collapsed for a cleaner overview.",
      highlights: [
        "Global, selective, or Admin-only rollout rules",
        "PRO modules strictly limited to PRO Plan clubs",
        "Centralized save bar with live summary counters"
      ],
      icon: "fa-sliders",
      color: "purple"
    },
    {
      tag: "BACKUP & SNAPSHOTS",
      title: "Admin Snapshot Archive (max 10)",
      description: "Alongside full JSON backup/import, «Profile & System» includes a compressed Snapshot Archive keeping up to 10 snapshots. PRO clubs have a separate isolated archive of up to 5 club-only snapshots.",
      highlights: [
        "Lightweight compression excluding heavy base64 images and credentials",
        "Transactional restore with automatic pre-restore safety snapshot",
        "JSON download, guarded delete, and automatic oldest-snapshot pruning"
      ],
      icon: "fa-database",
      color: "emerald"
    }
  ];

  const steps = role === 'admin' ? adminSteps : role === 'society' ? societySteps : shooterSteps;

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const step = steps[currentStep];

  // Render dedicated visual mockups for each step with high contrast and readable elements
  const renderVisualPreview = () => {
    if (role === 'admin') {
      switch (currentStep) {
        case 0: // Admin Console & Roles
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-5 shadow-2xl text-left space-y-3">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <div className="w-11 h-11 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-300 text-xl">
                  <i className="fas fa-user-shield"></i>
                </div>
                <div>
                  <div className="text-white font-black text-base">Console Admin</div>
                  <span className="text-slate-300 text-xs">Controllo piattaforma &amp; ruoli</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Stato Dati</span>
                  <span className="text-emerald-300 font-black">Verificato</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Notifiche DB</span>
                  <span className="text-orange-300 font-black">Persistenti</span>
                </div>
              </div>
            </div>
          );
        case 1: // Live TV Scoreboard
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-sky-300 uppercase flex items-center gap-1.5">
                  <i className="fas fa-tv"></i> Tabellone TV Live
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 px-2 py-0.5 rounded font-bold">Auto-Fullscreen</span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-white font-bold flex items-center gap-2">
                    <span className="text-amber-300 font-black">1°</span>
                    <span className="px-1 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[9px] font-black leading-none">P</span>
                    <span>Rossi M.</span>
                  </span>
                  <span className="font-mono"><span className="text-red-400 font-black">25</span> · 24</span>
                </div>
                <div className="text-[11px] text-slate-400 border-t border-slate-800 pt-2 flex items-center justify-between">
                  <span>QR Pubblico</span>
                  <span className="text-sky-300 font-bold">Sola lettura</span>
                </div>
              </div>
            </div>
          );
        case 2: // Section Releases
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-purple-300 uppercase flex items-center gap-1.5">
                  <i className="fas fa-sliders"></i> Rilascio Sezioni
                </span>
                <span className="text-[10px] text-slate-400 font-bold">Tutte chiuse di default</span>
              </div>
              {['Risultati Gare & Classifiche', 'Vetrina Pubblica', 'Sponsor Ufficiale'].map((item, idx) => (
                <div key={idx} className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
                  <span className="text-slate-200 font-semibold truncate">{item}</span>
                  <i className="fas fa-chevron-down text-slate-500 text-[10px] shrink-0"></i>
                </div>
              ))}
            </div>
          );
        case 3: // Snapshot Archive
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-emerald-300 uppercase flex items-center gap-1.5">
                  <i className="fas fa-database"></i> Archivio Snapshot
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 px-2 py-0.5 rounded font-bold">Admin 10 · PRO 5</span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-white font-bold">Snapshot pre-gara</span>
                  <span className="text-slate-400 font-mono text-[11px]">gzip</span>
                </div>
                <div className="flex gap-2 text-[10px] font-bold">
                  <span className="px-2 py-1 rounded bg-slate-800 text-slate-200">JSON</span>
                  <span className="px-2 py-1 rounded bg-amber-500/20 text-amber-300">Ripristino sicuro</span>
                </div>
              </div>
            </div>
          );
        default:
          return null;
      }
    }
    if (role === 'society') {
      switch (currentStep) {
        case 0: // Welcome Club
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-5 shadow-2xl text-left relative overflow-hidden">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3 mb-3">
                <div className="w-11 h-11 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-300 font-black text-xl shadow-inner">
                  <i className="fas fa-shield-halved"></i>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-white font-black text-base">{displaySocietyName}</span>
                    <i className="fas fa-circle-check text-sky-400 text-xs"></i>
                  </div>
                  <span className="text-slate-300 font-medium text-xs">Gestione TAV • Portale Ufficiale</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-3 shadow-inner">
                  <span className="text-[10px] text-slate-300 uppercase font-bold tracking-wider block">Tesserati Club</span>
                  <span className="text-2xl font-black text-orange-300">148</span>
                </div>
                <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-3 shadow-inner">
                  <span className="text-[10px] text-slate-300 uppercase font-bold tracking-wider block">Gare Attive</span>
                  <span className="text-2xl font-black text-emerald-300">4 Eventi</span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-orange-950/50 border border-orange-500/40 rounded-xl p-2.5 text-xs">
                <span className="text-orange-200 font-bold flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Segreteria Online
                </span>
                <span className="bg-orange-500 text-slate-950 font-black text-[10px] px-2.5 py-1 rounded-md uppercase tracking-wider">Attivo</span>
              </div>
            </div>
          );
        case 1: // Create Events
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <i className="fas fa-plus-circle text-emerald-400"></i> Nuova Gara
                </span>
                <span className="bg-emerald-600 text-white border border-emerald-400 text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-sm">Iscrizioni Aperte</span>
              </div>
              <div className="bg-slate-900 rounded-xl p-3.5 border border-slate-700/80 space-y-2.5">
                <div className="text-sm font-black text-white">4° Trofeo Estivo {displaySocietyName}</div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="bg-slate-800 text-slate-200 font-semibold px-2.5 py-1 rounded-md border border-slate-700"><i className="fas fa-crosshairs text-orange-400 mr-1.5"></i>Fossa Olimpica</span>
                  <span className="bg-slate-800 text-slate-200 font-semibold px-2.5 py-1 rounded-md border border-slate-700"><i className="fas fa-layer-group text-sky-400 mr-1.5"></i>50 Piattelli</span>
                  <span className="bg-amber-500 text-slate-950 font-black border border-amber-300 px-2.5 py-1 rounded-md shadow-sm"><i className="fas fa-award mr-1.5 text-slate-950"></i>Montepremi €1.500</span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800 text-xs text-slate-300 font-medium">
                <span>Locandina ufficiale caricata</span>
                <i className="fas fa-circle-check text-emerald-400 text-sm"></i>
              </div>
            </div>
          );
        case 2: // Squads & Timetable
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-sky-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-users-viewfinder"></i> Squadra 1 • Campo 2
                </span>
                <span className="text-xs font-mono font-bold text-slate-200 bg-slate-800 px-2.5 py-0.5 rounded-md border border-slate-700">Ore 09:30</span>
              </div>
              <div className="space-y-2 font-mono text-xs">
                {[
                  { bib: "101", name: "Rossi Mario", cat: "1ª", club: displaySocietyName },
                  { bib: "102", name: "Bianchi Luca", cat: "Ecc", club: "TAV Lazio" },
                  { bib: "103", name: "Verdi Giuseppe", cat: "2ª", club: displaySocietyName }
                ].map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-md bg-orange-500/30 border border-orange-500/40 text-orange-300 font-black text-[11px] flex items-center justify-center">#{m.bib}</span>
                      <span className="text-white font-bold text-xs">{m.name}</span>
                    </div>
                    <span className="text-[10px] font-bold bg-slate-800 text-slate-200 border border-slate-700 px-2 py-0.5 rounded">{m.cat}</span>
                  </div>
                ))}
              </div>
              <div className="pt-1 flex gap-2">
                <button className="flex-1 bg-sky-600/30 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 text-xs font-bold py-2 rounded-xl flex items-center justify-center gap-1.5 transition-all">
                  <i className="fas fa-print"></i> Fogli Campo
                </button>
                <button className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold py-2 rounded-xl flex items-center justify-center gap-1.5 transition-all">
                  <i className="fas fa-ticket"></i> Pettorali
                </button>
              </div>
            </div>
          );
        case 3: // Live score entry
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-purple-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-keyboard"></i> Inserimento Risultati
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-bold">Live Synced</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white font-black text-sm">Rossi Mario (1ª Serie)</span>
                  <span className="text-emerald-300 font-black text-base">24 / 25</span>
                </div>
                <div className="grid grid-cols-10 gap-1 pt-1">
                  {Array.from({ length: 25 }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-4 rounded-sm flex items-center justify-center text-[9px] font-black ${
                        i === 17 ? 'bg-rose-600 text-white border border-rose-400' : 'bg-emerald-500 text-slate-950 font-black'
                      }`}
                    >
                      {i === 17 ? '0' : '1'}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Media Calcolata: <strong className="text-white">24.0</strong></span>
                <span className="text-purple-300 font-bold flex items-center gap-1.5"><i className="fas fa-lock"></i> Convalidato</span>
              </div>
            </div>
          );
        case 4: // Live Portal embedded + PRO QR PDF
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-rose-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-qrcode"></i> Portale Risultati Live
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 px-2 py-0.5 rounded font-bold">BASE &amp; PRO</span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-black text-white uppercase border-b border-slate-800 pb-1 flex items-center justify-between">
                  <span><i className="fas fa-map-marker-alt text-orange-400 mr-1.5"></i>Lazio</span>
                  <span className="text-slate-400 font-bold">Più recenti</span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between bg-slate-800/80 border border-slate-700 p-2 rounded-lg">
                    <span className="text-white font-bold truncate">{displaySocietyName}</span>
                    <span className="text-[10px] text-amber-300 font-black uppercase">PRO</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300 px-2 py-1 text-[11px]">
                    <span className="flex items-center gap-1.5">
                      <span>4° Trofeo Estivo</span>
                      <span className="px-1 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[9px] font-black leading-none">P</span>
                    </span>
                    <span className="text-emerald-300 font-bold">ODT · Classifica</span>
                  </div>
                </div>
              </div>
              <div className="bg-amber-500/15 border border-amber-400/40 text-amber-200 font-bold text-xs py-2 px-3 rounded-xl flex items-center justify-between">
                <span><i className="fas fa-file-pdf mr-1.5"></i>Locandina QR + Sponsor</span>
                <span className="text-[10px] font-black uppercase">PRO</span>
              </div>
            </div>
          );
        case 5: // KPI & Analytics, RTE, Hall of Fame, AI Coach
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-amber-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-chart-pie"></i> KPI &amp; Analytics
                </span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded font-black uppercase">PRO</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <div className="text-xs text-slate-200 font-bold">Affluenza &amp; Rendimento Club</div>
                <div className="flex items-end justify-between h-14 gap-2 pt-1 border-b border-slate-800 pb-1">
                  {[
                    { m: "MAG", val: "60%" },
                    { m: "GIU", val: "85%" },
                    { m: "LUG", val: "100%" },
                    { m: "AGO", val: "75%" }
                  ].map((bar, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div className="w-full bg-amber-500 rounded-t-md" style={{ height: bar.val }}></div>
                      <span className="text-[10px] font-mono font-bold text-slate-300">{bar.m}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-200">
                <span><i className="fas fa-medal text-amber-400 mr-1"></i>RTE &amp; Hall of Fame</span>
                <span className="text-emerald-300 font-bold"><i className="fas fa-robot mr-1"></i>AI Coach</span>
              </div>
            </div>
          );
        case 6: // Modifica Società & Sponsor Ufficiale
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-blue-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-building"></i> Modifica Società
                </span>
                <span className="text-[10px] bg-blue-500/20 text-blue-200 border border-blue-500/30 px-2 py-0.5 rounded font-bold">Profilo &amp; Sistema</span>
              </div>
              <div className="space-y-2 text-xs">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between">
                  <span className="text-slate-300 font-bold truncate">{displaySocietyName}</span>
                  <span className="text-[10px] text-slate-400 font-bold flex items-center gap-1 shrink-0">
                    <i className="fas fa-lock"></i> Bloccato
                  </span>
                </div>
                <div className="bg-amber-500/10 border border-amber-400/40 rounded-xl p-2.5 flex items-center justify-between">
                  <span className="text-amber-200 font-bold flex items-center gap-1.5">
                    <i className="fas fa-handshake"></i> Sponsor Ufficiale + Logo
                  </span>
                  <span className="text-[10px] text-amber-300 font-black uppercase">PRO</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <span className="bg-slate-800 text-slate-200 border border-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded">Contatti &amp; Orari</span>
                  <span className="bg-slate-800 text-slate-200 border border-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded">Discipline</span>
                  <span className="bg-slate-800 text-slate-200 border border-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded">GPS</span>
                </div>
              </div>
            </div>
          );
        case 7: // Cambio Password & Export Dati
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-emerald-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-shield-halved"></i> Sicurezza &amp; Export
                </span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 px-2 py-0.5 rounded font-bold">BASE &amp; PRO</span>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5 text-[11px]">
                <div className="text-white font-bold flex items-center gap-1.5 mb-1">
                  <i className="fas fa-key text-orange-400"></i> Cambio Password
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400">• Password attuale</div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400">• Nuova password (×2)</div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-emerald-600/25 border border-emerald-500/40 text-emerald-200 font-bold py-2 px-2 rounded-xl text-center">
                  <i className="fas fa-file-excel mr-1"></i> Excel (5 fogli)
                </div>
                <div className="bg-slate-800 border border-slate-700 text-slate-200 font-bold py-2 px-2 rounded-xl text-center">
                  <i className="fas fa-file-code mr-1 text-orange-400"></i> JSON Club
                </div>
              </div>
            </div>
          );
        default:
          return null;
      }
    } else {
      // Shooter / User steps
      switch (currentStep) {
        case 0: // Welcome Shooter
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-5 shadow-2xl text-left relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                <div className="flex items-center gap-3">
                  <img src="/icon.svg" alt="Clay Performance" className="w-12 h-12 rounded-2xl shrink-0 shadow-lg shadow-orange-600/20" />
                  <div>
                    <h4 className="text-white font-black text-base tracking-tight">Clay Performance Pro</h4>
                    <p className="text-slate-300 font-medium text-xs">Piattaforma Tiratori TAV</p>
                  </div>
                </div>
                <span className="bg-orange-600 text-white font-black border border-orange-400 text-[10px] px-2.5 py-1 rounded-full uppercase shadow-sm">Attivo</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center mb-3">
                <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-300 uppercase block font-bold">Trap</span>
                  <span className="text-sm font-black text-orange-300">23.8</span>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-300 uppercase block font-bold">Skeet</span>
                  <span className="text-sm font-black text-sky-300">24.1</span>
                </div>
                <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                  <span className="text-[10px] text-slate-300 uppercase block font-bold">Make a Break</span>
                  <span className="text-sm font-black text-emerald-300">54.2 pt</span>
                </div>
              </div>
              <div className="bg-slate-900 rounded-xl p-2.5 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-200 font-semibold"><i className="fas fa-cloud-arrow-up text-sky-400 mr-2"></i>Sincronizzazione Cloud</span>
                <span className="text-emerald-300 font-black">Online</span>
              </div>
            </div>
          );
        case 1: // Dashboard & AI
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-emerald-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-chart-line"></i> Media & Performance
                </span>
                <span className="text-[10px] bg-emerald-600 text-white border border-emerald-400 font-black px-2.5 py-0.5 rounded-full shadow-sm">Media: 24.2 / 25</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-200 font-bold">Andamento Ultime Serie</span>
                  <span className="text-emerald-300 font-mono font-black">+1.5%</span>
                </div>
                <div className="h-12 flex items-end justify-between gap-1.5 pt-1">
                  {[22, 23, 24, 24, 25, 25].map((s, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div className="w-full bg-emerald-500 rounded-t-sm" style={{ height: `${(s / 25) * 100}%` }}></div>
                      <span className="text-[9px] font-mono font-bold text-slate-300">{s}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-xl p-3 text-xs text-emerald-100 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                  <i className="fas fa-robot text-sm"></i> Report AI Coach:
                </div>
                <p className="text-[11px] text-emerald-100/90 leading-relaxed">
                  "Ottima costanza sulle prime canne. Mantieni la stessa fluidità nei piattelli sinistri."
                </p>
              </div>
            </div>
          );
        case 2: // Le Mie Gare & 25/25 60/60
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-amber-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-trophy"></i> Scheda Serie Perfetta
                </span>
                <span className="text-[10px] bg-amber-500 text-slate-950 font-black px-2.5 py-0.5 rounded-full shadow-sm">🎯 25 / 25</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2 text-center">
                <div className="text-xs font-black text-white uppercase tracking-wide">3ª Prova Campionato Regionale</div>
                <div className="grid grid-cols-10 gap-1 my-2">
                  {Array.from({ length: 25 }).map((_, i) => (
                    <div key={i} className="h-4 bg-emerald-500 rounded-sm flex items-center justify-center text-[9px] font-black text-slate-950">
                      ✓
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-2 pt-1 text-xs text-amber-300 font-extrabold">
                  <span>Make a Break: 60 / 60 pt</span>
                  <span className="bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded text-[10px] uppercase shadow-sm">RECORD</span>
                </div>
              </div>
              <button className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25">
                <i className="fas fa-share-nodes"></i> Condividi Scheda Risultato
              </button>
            </div>
          );
        case 3: // Event Registration & Live Portal
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-sky-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-calendar-check"></i> Portale Risultati Live
                </span>
                <span className="text-[10px] bg-sky-600 text-[#ffffff] font-black border border-sky-400 px-2.5 py-0.5 rounded-full shadow-sm">Più recenti</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                <div className="text-xs font-black text-white">Lazio (A–Z) → TAV → Gare recenti</div>
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span><i className="far fa-calendar mr-1 text-slate-400"></i>Gran Premio Primavera</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="px-1 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[9px] font-black leading-none">P</span>
                    <span className="text-amber-300 font-black text-[10px] uppercase">PRO</span>
                  </span>
                </div>
                <div className="bg-sky-950/60 border border-sky-500/40 rounded-lg p-2.5 text-xs text-sky-100 flex items-center justify-between font-medium">
                  <span>ODT &amp; Classifica Ufficiale</span>
                  <span className="font-mono font-black text-[#ffffff] bg-sky-600 px-2.5 py-0.5 rounded">Live</span>
                </div>
              </div>
            </div>
          );
        case 4: // Cartridge Warehouse & Chokes
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-purple-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-boxes-stacked"></i> Magazzino Cartucce
                </span>
                <span className="text-[10px] bg-purple-600 text-white font-mono font-black border border-purple-400 px-2.5 py-0.5 rounded-md shadow-sm">Auto-Scarico</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white font-black">Fiocchi Official 24g 7.5</span>
                  <span className="text-purple-300 font-mono font-black">380 / 500</span>
                </div>
                <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden border border-slate-700">
                  <div className="bg-purple-500 h-full rounded-full" style={{ width: '76%' }}></div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-300 pt-1">
                  <span>Strozzatura: <strong className="text-white">**** (0.25) / ** (0.75)</strong></span>
                  <span className="text-emerald-300 font-bold">-25 colpi salvati</span>
                </div>
              </div>
            </div>
          );
        case 5: // Friendly Challenges & Hall of Fame
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-rose-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-award"></i> Hall of Fame & Sfide 1vs1
                </span>
                <span className="text-[10px] bg-rose-600 text-white font-black border border-rose-400 px-2.5 py-0.5 rounded-md shadow-sm">Classifica Nazionale</span>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 space-y-2">
                {[
                  { pos: "1°", name: "Rossi M.", avg: "24.6", badge: "🥇", isUser: false },
                  { pos: "2°", name: "Tu (Clay Performance)", avg: "24.2", badge: "🥈", isUser: true },
                  { pos: "3°", name: "Bianchi L.", avg: "23.9", badge: "🥉", isUser: false }
                ].map((row, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center justify-between text-xs p-2.5 rounded-xl border ${
                      row.isUser
                        ? 'bg-orange-600 text-white border-orange-400 font-black shadow-md'
                        : 'bg-slate-800 text-white border-slate-700 font-bold'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-base">{row.badge}</span>
                      <span className="font-bold text-white">{row.name}</span>
                    </span>
                    <span className={`font-mono ${row.isUser ? 'text-[#fef3c7] font-black' : 'text-amber-300 font-bold'}`}>
                      {row.avg} media
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        case 6: // Shooting Clubs Network Map & Password Security
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-2xl p-4 shadow-2xl text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-black text-blue-300 flex items-center gap-1.5 uppercase">
                  <i className="fas fa-map-location-dot"></i> Campi TAV &amp; Profilo
                </span>
                <span className="text-[10px] bg-blue-600 text-[#ffffff] font-black border border-blue-400 px-2.5 py-0.5 rounded-md shadow-sm">GPS &amp; Sicuro</span>
              </div>
              <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-500/40 text-blue-300 flex items-center justify-center font-bold mt-0.5">
                    <i className="fas fa-location-dot text-base"></i>
                  </div>
                  <div>
                    <div className="text-xs font-black text-white">TAV Bottaccia • Roma</div>
                    <div className="text-[11px] text-slate-300">Badge PRO • Sponsor • Google Maps</div>
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-[11px] text-emerald-300 font-bold flex items-center gap-2">
                  <i className="fas fa-key text-orange-400"></i>
                  <span>Cambio Password verificato (attuale + ×2)</span>
                </div>
              </div>
            </div>
          );
        default:
          return null;
      }
    }
  };

  // Color classes map for theme dynamic styling
  const colorClasses: Record<string, { bg: string; text: string; border: string; glow: string }> = {
    orange: { bg: 'bg-orange-600/20', text: 'text-orange-400', border: 'border-orange-500/30', glow: 'bg-orange-600/15' },
    emerald: { bg: 'bg-emerald-600/20', text: 'text-emerald-400', border: 'border-emerald-500/30', glow: 'bg-emerald-600/15' },
    amber: { bg: 'bg-amber-600/20', text: 'text-amber-400', border: 'border-amber-500/30', glow: 'bg-amber-600/15' },
    sky: { bg: 'bg-sky-600/20', text: 'text-sky-400', border: 'border-sky-500/30', glow: 'bg-sky-600/15' },
    purple: { bg: 'bg-purple-600/20', text: 'text-purple-400', border: 'border-purple-500/30', glow: 'bg-purple-600/15' },
    rose: { bg: 'bg-rose-600/20', text: 'text-rose-400', border: 'border-rose-500/30', glow: 'bg-rose-600/15' },
    blue: { bg: 'bg-blue-600/20', text: 'text-blue-400', border: 'border-blue-500/30', glow: 'bg-blue-600/15' }
  };

  const theme = colorClasses[step.color] || colorClasses.orange;

  return createPortal(
    <div className="fixed inset-0 z-[2000] bg-black/80 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 md:p-6 overflow-hidden">
      {/* Outer Card Container: Fullscreen on mobile, centered modal dialog on tablet/desktop */}
      <div className="relative w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-4xl bg-[#ffffff] dark:bg-neutral-950 border-0 sm:border sm:border-neutral-200 dark:sm:border-neutral-800 sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">

        {/* Top Header Bar */}
        <div className="relative z-20 flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl ${theme.bg} ${theme.text} flex items-center justify-center font-bold text-sm border ${theme.border}`}>
              <i className={`fas ${step.icon}`}></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                  {role === 'admin'
                    ? (isItalian ? 'Tour Admin' : 'Admin Tour')
                    : role === 'society'
                      ? (isItalian ? 'Tour Società TAV' : 'Shooting Club Tour')
                      : (isItalian ? 'Tour Tiratore' : 'Shooter Tour')}
                </span>
                <span className="text-neutral-400 dark:text-neutral-600 text-[10px]">•</span>
                <span className={`text-[10px] font-bold ${theme.text}`}>
                  {currentStep + 1} / {steps.length}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-[#ffffff] transition-all text-xs font-black uppercase tracking-wider border border-neutral-200 dark:border-neutral-700 active:scale-95"
          >
            <span>{t('skip')}</span>
            <i className="fas fa-times text-xs text-orange-500"></i>
          </button>
        </div>

        {/* Progress Bar Header */}
        <div className="w-full bg-neutral-200 dark:bg-neutral-900 h-1 relative shrink-0">
          <motion.div
            className="bg-gradient-to-r from-orange-500 to-amber-500 h-full"
            initial={{ width: 0 }}
            animate={{ width: `${((currentStep + 1) / steps.length) * 100}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>

        {/* Content Body (Scrollable on mobile) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-8 relative z-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center h-full"
            >
              {/* Left Column: Visual Preview Card */}
              <div className="md:col-span-5 flex flex-col justify-center">
                <div className="relative group">
                  <div className="relative">
                    {renderVisualPreview()}
                  </div>
                </div>
              </div>

              {/* Right Column: Step Info & Highlights */}
              <div className="md:col-span-7 flex flex-col justify-between text-left space-y-4 sm:space-y-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/10 border border-orange-500/25 text-[10px] font-black tracking-widest text-[#c2410c] dark:text-[#fb923c] uppercase mb-3">
                    <i className={`fas ${step.icon}`}></i>
                    <span>{step.tag}</span>
                  </div>

                  <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight mb-3">
                    {step.title}
                  </h2>

                  <p className="text-neutral-700 dark:text-neutral-300 text-sm sm:text-base leading-relaxed mb-4">
                    {step.description}
                  </p>
                </div>

                {/* Bullet Highlights */}
                <div className="space-y-2.5 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                    <i className="fas fa-check-double text-orange-500"></i>
                    <span>{isItalian ? "In evidenza in questa sezione:" : "Highlights:"}</span>
                  </div>
                  {step.highlights.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-neutral-800 dark:text-neutral-200 font-medium">
                      <span className={`w-2 h-2 rounded-full ${theme.bg} ${theme.text} mt-1.5 shrink-0 border ${theme.border}`}></span>
                      <span className="leading-snug">{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer Navigation Bar */}
        <div className="relative z-20 px-5 py-4 border-t border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 flex items-center justify-between gap-4 shrink-0">
          {/* Step Dots */}
          <div className="flex items-center gap-1.5">
            {steps.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrentStep(i)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  i === currentStep ? 'w-6 bg-orange-500' : 'w-2 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400 dark:hover:bg-neutral-600'
                }`}
                title={`Vai al passaggio ${i + 1}`}
              />
            ))}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5">
            {currentStep > 0 && (
              <button
                onClick={handlePrev}
                className="bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wider transition-all border border-neutral-200 dark:border-neutral-700 active:scale-95 flex items-center gap-1.5"
              >
                <i className="fas fa-arrow-left"></i>
                <span className="hidden sm:inline">{isItalian ? 'Precedente' : 'Previous'}</span>
              </button>
            )}

            <button
              onClick={handleNext}
              className="bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black py-2.5 px-6 sm:px-8 rounded-xl transition-all active:scale-95 text-xs uppercase tracking-wider flex items-center gap-2"
            >
              <span>{currentStep === steps.length - 1 ? t('start_now') : t('stepper_next')}</span>
              <i className={`fas ${currentStep === steps.length - 1 ? 'fa-rocket' : 'fa-arrow-right'}`}></i>
            </button>
          </div>
        </div>

      </div>
    </div>,
    document.body
  );
};

export default OnboardingTour;
