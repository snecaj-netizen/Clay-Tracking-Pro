/**
 * Shared configuration defaults and normalizers for the Community & Gruppi module.
 * Stored in `app_settings` under key `'community_config'`, editable by Admins.
 */

export interface CommunityConfig {
  maxMessageLength: number;
  maxMessagesPerDay: number;
  maxGroupsPerUser: number;
  maxMembersPerGroup: number;
  maxMessagesPerGroupKept: number;
  retentionDays: number;
  emailOnGroupInvite: boolean;
  emailOnProposal: boolean;
  emailOnDirectMessage: boolean;
}

export const DEFAULT_COMMUNITY_CONFIG: CommunityConfig = {
  maxMessageLength: 350,
  maxMessagesPerDay: 30,
  maxGroupsPerUser: 10,
  maxMembersPerGroup: 20,
  maxMessagesPerGroupKept: 200,
  retentionDays: 90,
  emailOnGroupInvite: true,
  emailOnProposal: true,
  emailOnDirectMessage: true,
};

const clampInt = (raw: any, fallback: number, min: number, max: number): number => {
  const n = parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};

export const normalizeCommunityConfig = (raw: any): CommunityConfig => {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    maxMessageLength: clampInt(src.maxMessageLength, DEFAULT_COMMUNITY_CONFIG.maxMessageLength, 80, 2000),
    maxMessagesPerDay: clampInt(src.maxMessagesPerDay, DEFAULT_COMMUNITY_CONFIG.maxMessagesPerDay, 5, 300),
    maxGroupsPerUser: clampInt(src.maxGroupsPerUser, DEFAULT_COMMUNITY_CONFIG.maxGroupsPerUser, 1, 50),
    maxMembersPerGroup: clampInt(src.maxMembersPerGroup, DEFAULT_COMMUNITY_CONFIG.maxMembersPerGroup, 2, 100),
    maxMessagesPerGroupKept: clampInt(src.maxMessagesPerGroupKept, DEFAULT_COMMUNITY_CONFIG.maxMessagesPerGroupKept, 50, 1000),
    retentionDays: clampInt(src.retentionDays, DEFAULT_COMMUNITY_CONFIG.retentionDays, 14, 365),
    emailOnGroupInvite: src.emailOnGroupInvite !== false,
    emailOnProposal: src.emailOnProposal !== false,
    emailOnDirectMessage: src.emailOnDirectMessage !== false,
  };
};
