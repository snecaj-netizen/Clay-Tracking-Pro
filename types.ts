
export enum Discipline {
  CK = 'CK',
  DCK = 'DCK',
  SP = 'SP',
  ES = 'ES',
  PC = 'PC',
  SK = 'SK',
  FO = 'FO',
  FU = 'FU',
  TC = 'TC',
  EL = 'EL',
  SK_ISSF = 'SK ISSF',
  TR1 = 'TR1',
  DT = 'DT',
  MB = 'MB',
  TRAINING = 'Allenamento'
}

export const DISCIPLINE_TO_ACRONYM: Partial<Record<Discipline, string>> = {
  [Discipline.DT]: 'DT',
  [Discipline.EL]: 'EL',
  [Discipline.FO]: 'FO',
  [Discipline.FU]: 'FU',
  [Discipline.PC]: 'PC',
  [Discipline.SK]: 'SK',
  [Discipline.SP]: 'SP',
  [Discipline.TC]: 'TC',
  [Discipline.CK]: 'CK',
  [Discipline.DCK]: 'DCK',
  [Discipline.ES]: 'ES',
  [Discipline.SK_ISSF]: 'SK ISSF',
  [Discipline.TR1]: 'TR1',
  [Discipline.MB]: 'MB',
};

export function normalizeDiscipline(disc: string | Discipline | undefined | null): string {
  if (!disc) return '';
  const s = String(disc).trim();
  const upper = s.toUpperCase();
  const clean = upper.replace(/\s*\(.*?\)\s*/g, '').trim();

  if (
    upper === 'ALLENAMENTO' ||
    clean === 'ALLENAMENTO' ||
    upper === 'TRAINING' ||
    upper === 'ALLENAMENTO / PRATICA'
  ) {
    return Discipline.TRAINING;
  }

  if (upper === 'DCK' || clean === 'DCK' || clean.includes('DOPPIETTO')) {
    return Discipline.DCK;
  }

  if (upper === 'ES' || clean === 'ES' || clean.includes('ENGLISH SPORTING')) {
    return Discipline.ES;
  }

  if (
    upper === 'CK' ||
    upper === 'CS' ||
    clean === 'CK' ||
    clean === 'CS' ||
    clean.includes('COMPAK')
  ) {
    return Discipline.CK;
  }

  if (
    upper === 'PC' ||
    upper === 'PK' ||
    clean === 'PC' ||
    clean === 'PK' ||
    upper.includes('(PC)') ||
    clean.includes('CLUB CUP')
  ) {
    return Discipline.PC;
  }

  if (
    upper === 'SP' ||
    upper === 'PV' ||
    clean === 'SP' ||
    clean === 'PV' ||
    clean.includes('SPORTING') ||
    clean.includes('PERCORSO')
  ) {
    return Discipline.SP;
  }

  if (
    upper === 'SK ISSF' ||
    upper === 'SK_ISSF' ||
    clean === 'SK ISSF' ||
    clean === 'SK_ISSF' ||
    clean.includes('SKEET ISSF')
  ) {
    return Discipline.SK_ISSF;
  }

  if (upper === 'SK' || clean === 'SK' || clean.includes('SKEET')) {
    return Discipline.SK;
  }

  if (upper === 'DT' || clean === 'DT' || clean.includes('DOUBLE TRAP')) {
    return Discipline.DT;
  }

  if (upper === 'TR1' || upper === 'TA' || clean === 'TR1' || clean === 'TA' || clean.includes('TRAP 1')) {
    return Discipline.TR1;
  }

  if (upper === 'FU' || clean === 'FU' || clean.includes('UNIVERSALE') || clean.includes('UNIVERSAL')) {
    return Discipline.FU;
  }

  if (
    upper === 'FO' ||
    clean === 'FO' ||
    clean.includes('FOSSA OLIMPICA') ||
    clean.includes('OLYMPIC TRAP') ||
    clean === 'TRAP'
  ) {
    return Discipline.FO;
  }

  if (upper === 'TC' || clean === 'TC' || clean.includes('COMBINATO') || clean.includes('COMBINED')) {
    return Discipline.TC;
  }

  if (upper === 'EL' || clean === 'EL' || clean.includes('ELICA') || clean.includes('HELICE')) {
    return Discipline.EL;
  }

  if (upper === 'MB' || clean === 'MB' || clean.includes('MAKE A BREAK')) {
    return Discipline.MB;
  }

  return s;
}

export function getDisciplineAcronym(disc: string | Discipline | undefined | null): string {
  const norm = normalizeDiscipline(disc);
  if (!norm) return '';
  if (norm === Discipline.TRAINING) return 'Allenamento';
  if ((Object.values(Discipline) as string[]).includes(norm)) {
    return norm;
  }
  return String(disc || '').trim();
}

export function isTrapDiscipline(disc: string | Discipline | undefined | null): boolean {
  const norm = normalizeDiscipline(disc);
  return (
    norm === Discipline.FO ||
    norm === Discipline.FU ||
    norm === Discipline.TR1 ||
    norm === Discipline.DT
  );
}

export enum TargetCount {
  T50 = 50,
  T75 = 75,
  T100 = 100,
  T150 = 150,
  T200 = 200
}

export enum CompetitionLevel {
  PROVINCIAL = 'Provinciale',
  REGIONAL = 'Regionale',
  NATIONAL = 'Nazionale',
  INTERNATIONAL = 'Internazionale',
  TRAINING = 'Allenamento / Pratica'
}

export interface UsedCartridge {
  cartridgeId: string;
  producer: string;
  model: string;
  leadNumber: string;
  grams?: number;
  imageUrl?: string;
}

export interface WeatherInfo {
  temp?: number;
  condition?: string;
  icon?: string; // FontAwesome class
}

export interface Competition {
  id: string;
  userId?: number;
  name: string;
  location: string;
  date: string;
  endDate?: string;
  discipline: Discipline;
  totalTargets: number;
  level: CompetitionLevel;
  scores: number[];
  detailedScores?: boolean[][]; // true = hit, false = miss
  seriesImages?: string[]; // array of base64 images or URLs for each series
  seriesFields?: string[]; // array of layout/field names/numbers for each series
  totalScore: number;
  averagePerSeries: number;
  position?: number;
  society?: string;
  cost: number;
  win: number;
  notes?: string;
  chokes?: {
    firstBarrel: string;
    secondBarrel: string;
  };
  usedCartridges?: UsedCartridge[];
  weather?: WeatherInfo;
  userName?: string;
  userSurname?: string;
  teamName?: string;
  status?: string;
  ranking_preference?: 'categoria' | 'qualifica';
  ranking_preference_override?: 'categoria' | 'qualifica';
  is_registered_only?: boolean;
  registration_id?: number;
  registration_day?: string;
  registration_type?: string;
  shotgun_brand?: string;
  shotgun_model?: string;
  cartridge_brand?: string;
  cartridge_model?: string;
  shooting_session?: string;
  registration_notes?: string;
  registration_phone?: string;
  bib_number?: number;
}

export interface Cartridge {
  id: string;
  typeId?: string; // Link to CartridgeType
  purchaseDate: string;
  producer: string;
  model: string;
  leadNumber: string;
  grams?: number;
  quantity: number; // Current stock
  initialQuantity: number; // Purchased quantity
  cost: number;
  armory?: string;
  imageUrl?: string;
}

export interface CartridgeType {
  id: string;
  producer: string;
  model: string;
  leadNumber: string;
  grams?: number;
  imageUrl?: string;
  createdBy?: number;
  createdByName?: string;
  createdBySurname?: string;
}

export enum UserRole {
  ADMIN = 'admin',
  SHOOTER = 'user', // Renamed from 'Utente' to 'Tiratore' in UI, but keeping 'user' for DB compatibility if needed, or I can change it to 'shooter'
  SOCIETY = 'society'
}

export interface User {
  id: number;
  name: string;
  surname: string;
  email: string;
  role: UserRole;
  is_super_admin?: boolean;
  category?: string;
  qualification?: string;
  discipline_categories?: string;
  society?: string;
  shooter_code?: string;
  avatar?: string;
  birth_date?: string;
  phone?: string;
  shotgun_brand?: string;
  shotgun_model?: string;
  cartridge_brand?: string;
  cartridge_model?: string;
  is_logged_in?: boolean;
  is_international?: boolean;
  is_cacciatore?: boolean;
  is_amatore?: boolean;
  nationality?: string;
  international_id?: string;
  original_club?: string;
  email_verified?: boolean;
}

export interface DashboardStats {
  onlineUsersCount: number;
  onlineSocietiesCount: number;
  topUserName: string;
  topUserTraffic: number;
  topSocName: string;
  topSocTraffic: number;
  topUserByResultsName: string;
  topUserResultsCount: number;
  topSocByResultsName: string;
  topSocResultsCount: number;
  topUserByTargetsName: string;
  topUserTargetsTotal: number;
}

export interface SocietyEvent {
  id: string;
  event_code?: string;
  name: string;
  type: string; // Regionale, Nazionale, Internazionale
  visibility: string; // Gara di Società, Pubblica
  discipline: string;
  location: string;
  targets: number;
  start_date: string;
  end_date: string;
  cost?: string;
  notes?: string;
  poster_url?: string;
  registration_link?: string;
  created_by?: number;
  is_from_competition?: boolean;
  result_count?: number;
  prize_settings?: string; // JSON string of PrizeSetting[]
  status?: string;
  ranking_logic?: 'individual' | 'best_placement' | 'absolute_score';
  ranking_preference_override?: 'categoria' | 'qualifica' | null;
  has_society_ranking?: boolean;
  has_team_ranking?: boolean;
  registration_count?: number;
  is_registered?: boolean;
  is_management_enabled?: boolean;
  is_ongoing?: boolean;
  is_next?: boolean;
  is_public?: boolean;
  is_odt_public?: boolean;
  region?: string;
  society_code?: string;
  total_fields?: number;
  total_rounds?: number;
  use_fields_capacity?: boolean;
  start_time?: string;
  end_time?: string;
  show_time_slot_to_shooters?: boolean;
}

export interface PrizeSetting {
  type: 'categoria' | 'qualifica';
  name: string;
  count: number;
}

export interface EventRegistration {
  id: number;
  event_id: string;
  user_id: number;
  registration_day: string;
  registration_type: string;
  shotgun_brand: string;
  shotgun_model?: string;
  cartridge_brand: string;
  cartridge_model?: string;
  shooting_session: string;
  notes?: string;
  phone?: string;
  created_at: string;
  // Joined fields
  first_name?: string;
  last_name?: string;
  shooter_code?: string;
  society?: string;
  category?: string;
  qualification?: string;
  email?: string;
  bib_number?: number;
  original_registration_day?: string;
  original_shooting_session?: string;
}

export interface EventSquadMember {
  id?: number;
  position: number;
  bib_number?: number;
  registration_id: number;
  first_name: string;
  last_name: string;
  shooter_code?: string;
  society?: string;
  category?: string;
  qualification?: string;
}

export interface EventSquad {
  id: number;
  event_id: string;
  squad_number: number;
  field_number: number;
  round_number?: number;
  start_time: string;
  squad_day?: string;
  members: EventSquadMember[];
  is_locked?: boolean;
}

export interface AppData {
  competitions: Competition[];
  cartridges: Cartridge[];
  cartridgeTypes: CartridgeType[];
}

export enum ChallengeMode {
  BEST_SCORE = 'Miglior Risultato',
  AVERAGE = 'Media Totale',
  TOP_THREE_AVG = 'Media Migliori 3',
  TOTAL_HITS = 'Totale Piattelli Rotti',
  ACCURACY = 'Precisione (%)',
  CONSISTENCY = 'Costanza (Serie)',
  BEST_SERIES = 'Miglior Serie Singola',
  PARTICIPATION = 'Numero di Gare',
  TOP_FIVE_AVG = 'Media Migliori 5',
  CLUTCH_PERFORMANCE = 'Performance Finale (Ultima Serie)',
  PERFECT_SERIES = 'Numero Serie Perfette (25/25)',
  POINTS_RANKING = 'Ranking a Punti (Stile F1)',
  HANDICAP = 'Sfida Handicap (Bonus Categoria)',
  SUM_BEST_THREE = 'Somma Migliori 3',
  SUM_BEST_FIVE = 'Somma Migliori 5'
}

export interface Challenge {
  id: string;
  societyId: number;
  societyName: string;
  name: string;
  discipline: Discipline;
  mode: ChallengeMode;
  startDate: string;
  endDate: string;
  prize: string;
  createdAt: string;
}

export interface ChallengeRankingEntry {
  userId: number;
  userName: string;
  userSurname: string;
  category: string;
  qualification: string;
  value: number;
  competitionCount: number;
  bestScore: number;
  totalHits: number;
}

export interface Stats {
  totalCompetitions: number;
  overallAverage: number;
  bestScore: number;
  disciplineAverages: Record<string, number>;
}

export const getSeriesLayout = (discipline: Discipline | string) => {
  switch (normalizeDiscipline(discipline)) {
    case Discipline.SP: // Sporting (Percorso di Caccia) - 3 stations
      return {
        label: 'Piazzola',
        layout: [9, 9, 7]
      };
    case Discipline.CK: // Compak Sporting
    case Discipline.ES: // English Sporting
    case Discipline.PC: // Club Cup
      return {
        label: 'Piazzola',
        layout: [5, 5, 5, 5, 5]
      };
    case Discipline.DCK: // Doppietto Compak
      return {
        label: 'Piazzola',
        layout: [10, 10, 10, 10, 10]
      };
    case Discipline.FO: // Fossa Olimpica
    case Discipline.FU: // Fossa Universale
    case Discipline.TR1: // Trap 1
      return {
        label: 'Pedana',
        layout: [5, 5, 5, 5, 5]
      };
    case Discipline.SK: // Skeet
    case Discipline.SK_ISSF: // Skeet ISSF
      return {
        label: 'Stazione',
        layout: [3, 3, 3, 3, 3, 3, 3, 4] // Breakdown for 25 targets across 8 stations
      };
    case Discipline.DT: // Double Trap
      return {
        label: 'Pedana',
        layout: [6, 6, 6, 6, 6] // 30 targets (15 doubles)
      };
    case Discipline.EL: // Elica
      return {
        label: 'Serie',
        layout: [12]
      };
    case Discipline.TC: // Tiro Combinato
      return {
        label: 'Serie',
        layout: [5, 5, 5, 5] // 20 targets total
      };
    case Discipline.MB: // Make a Break
      return {
        label: 'Piazzola',
        layout: [8, 8, 9] // 3 stations: Piazzola 1 (8), Piazzola 2 (8), Piazzola 3 (9) = 25 targets
      };
    default:
      return {
        label: 'Pedana',
        layout: [5, 5, 5, 5, 5]
      };
  }
};
