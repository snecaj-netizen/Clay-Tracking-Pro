import type { Express, Request, Response, NextFunction } from 'express';
import type { Pool } from 'pg';
import {
  CommunityConfig,
  DEFAULT_COMMUNITY_CONFIG,
  normalizeCommunityConfig,
} from './communityConfig';
import { resolveCategoryForDiscipline, formatCategoryDisplay } from '../ratingUtils';

interface CommunityRouteDeps {
  pool: Pool;
  authenticateToken: (req: any, res: Response, next: NextFunction) => any;
  requireAdmin: (req: any, res: Response, next: NextFunction) => any;
  createRateLimiter: (keyPrefix: string, maxRequests: number, windowMs: number) => any;
  sendPushNotification: (
    userIds: (number | string)[],
    title: string | { it: string; en: string },
    body: string | { it: string; en: string },
    url: string,
    recipientType?: 'all' | 'society' | 'team',
    eventId?: string
  ) => Promise<void>;
  sendAppEmail: (mailOptions: {
    from?: string;
    to: string | string[];
    subject: string;
    html: string;
    text?: string;
  }) => Promise<any>;
  isSafeUserEmailForSend: (email?: string | null) => boolean;
  normalizeDisciplineBackend: (discipline: any) => string;
  getAppBaseUrl: (hostHeader?: string) => string;
}

const escapeHtml = (input: any): string =>
  String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const safeShortText = (val: any, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

export async function initCommunityTables(pool: Pool): Promise<void> {
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_community_invites BOOLEAN DEFAULT true;

    CREATE TABLE IF NOT EXISTS community_groups (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      creator_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS community_group_members (
      group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      status TEXT NOT NULL DEFAULT 'pending',
      invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      joined_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (group_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_comm_members_user ON community_group_members (user_id, status);

    CREATE TABLE IF NOT EXISTS community_proposals (
      id SERIAL PRIMARY KEY,
      group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
      creator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      discipline TEXT,
      location TEXT NOT NULL,
      proposed_date TEXT NOT NULL,
      proposed_time TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      linked_challenge_id TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_comm_proposals_group ON community_proposals (group_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS community_proposal_responses (
      proposal_id INTEGER NOT NULL REFERENCES community_proposals(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      response TEXT NOT NULL,
      alternative_date TEXT,
      alternative_time TEXT,
      alternative_location TEXT,
      note TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (proposal_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS community_proposal_alt_votes (
      proposal_id INTEGER NOT NULL REFERENCES community_proposals(id) ON DELETE CASCADE,
      alt_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      voter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vote TEXT NOT NULL CHECK (vote IN ('accepted', 'declined')),
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (proposal_id, alt_user_id, voter_id)
    );

    CREATE TABLE IF NOT EXISTS community_messages (
      id SERIAL PRIMARY KEY,
      group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
      sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      message_type TEXT NOT NULL DEFAULT 'text',
      content TEXT NOT NULL,
      metadata JSONB,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_comm_messages_group ON community_messages (group_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_comm_messages_sender_date ON community_messages (sender_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS community_direct_threads (
      id SERIAL PRIMARY KEY,
      user_a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_message_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      last_email_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_a_id, user_b_id)
    );
    CREATE INDEX IF NOT EXISTS idx_comm_dm_threads_a ON community_direct_threads (user_a_id, last_message_at DESC);
    CREATE INDEX IF NOT EXISTS idx_comm_dm_threads_b ON community_direct_threads (user_b_id, last_message_at DESC);

    CREATE TABLE IF NOT EXISTS community_direct_messages (
      id SERIAL PRIMARY KEY,
      thread_id INTEGER NOT NULL REFERENCES community_direct_threads(id) ON DELETE CASCADE,
      sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      is_read BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_comm_dm_msgs_thread ON community_direct_messages (thread_id, id DESC);

    CREATE TABLE IF NOT EXISTS community_blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS community_reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      group_id INTEGER REFERENCES community_groups(id) ON DELETE SET NULL,
      message_id INTEGER,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `).catch((err: any) => {
    console.error('Error creating community tables:', err?.message || err);
  });
}

const getCommunityConfig = async (pool: Pool): Promise<CommunityConfig> => {
  try {
    const { rows } = await pool.query(
      "SELECT value FROM app_settings WHERE key = 'community_config' LIMIT 1"
    );
    if (rows.length === 0) return { ...DEFAULT_COMMUNITY_CONFIG };
    const parsed = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    return normalizeCommunityConfig(parsed);
  } catch {
    return { ...DEFAULT_COMMUNITY_CONFIG };
  }
};

const hasCommunityAccessServer = async (pool: Pool, user: any): Promise<boolean> => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'society') return false;
  try {
    const { rows } = await pool.query(
      "SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1"
    );
    if (rows.length === 0) return false;
    const releases = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    const cfg = releases?.community;
    if (!cfg || !cfg.globalEnabled) return false;
    const rule = cfg.tiratori;
    if (!rule || !rule.enabled) return false;
    if (rule.mode === 'all') return true;
    const socNorm = String(user.society || '').trim().toLowerCase();
    const userIdNum = Number(user.id);
    const socMatch = Boolean(socNorm) && Array.isArray(rule.allowedSocieties) &&
      rule.allowedSocieties.some((s: any) => String(s || '').trim().toLowerCase() === socNorm);
    const userMatch = Number.isFinite(userIdNum) && Array.isArray(rule.allowedUserIds) &&
      rule.allowedUserIds.map(Number).includes(userIdNum);
    return socMatch || userMatch;
  } catch {
    return false;
  }
};

const countTodayMessages = async (pool: Pool, userId: number): Promise<number> => {
  const { rows } = await pool.query(
    `SELECT (
       (SELECT COUNT(*)::int FROM community_messages WHERE sender_id = $1 AND message_type IN ('text', 'event_share', 'result_share') AND DATE(created_at) = CURRENT_DATE) +
       (SELECT COUNT(*)::int FROM community_direct_messages WHERE sender_id = $1 AND DATE(created_at) = CURRENT_DATE)
     ) AS total`,
    [userId]
  );
  return Number(rows[0]?.total || 0);
};

const isBlockedBetween = async (pool: Pool, userA: number, userB: number): Promise<boolean> => {
  const { rows } = await pool.query(
    `SELECT 1 FROM community_blocks
     WHERE (blocker_id = $1 AND blocked_id = $2)
        OR (blocker_id = $2 AND blocked_id = $1)
     LIMIT 1`,
    [userA, userB]
  );
  return rows.length > 0;
};

const pruneGroupMessages = async (pool: Pool, groupId: number, config: CommunityConfig): Promise<void> => {
  try {
    // Keep only the latest N messages per group and remove text messages older than retentionDays
    await pool.query(
      `DELETE FROM community_messages
       WHERE group_id = $1
         AND message_type = 'text'
         AND created_at < NOW() - ($2::int * INTERVAL '1 day')`,
      [groupId, config.retentionDays]
    );
    await pool.query(
      `DELETE FROM community_messages
       WHERE group_id = $1
         AND id NOT IN (
           SELECT id FROM community_messages
           WHERE group_id = $1
           ORDER BY id DESC
           LIMIT $2
         )`,
      [groupId, config.maxMessagesPerGroupKept]
    );
  } catch (err: any) {
    console.warn('pruneGroupMessages failed:', err?.message || err);
  }
};

const buildCommunityEmailHtml = (opts: {
  title: string;
  bodyText: string;
  ctaLabel: string;
  ctaUrl: string;
}): string => {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden;">
      <div style="background: #0f172a; padding: 20px 24px;">
        <div style="font-size: 16px; font-weight: 800; color: #f97316; letter-spacing: 0.04em; text-transform: uppercase;">Clay Performance</div>
        <div style="font-size: 12px; color: #cbd5e1; margin-top: 2px;">Community &amp; Gruppi</div>
      </div>
      <div style="padding: 24px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a;">${escapeHtml(opts.title)}</h2>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.55; color: #334155;">${escapeHtml(opts.bodyText)}</p>
        <a href="${escapeHtml(opts.ctaUrl)}" style="display: inline-block; padding: 11px 22px; background: #ea580c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; border-radius: 10px;">
          ${escapeHtml(opts.ctaLabel)}
        </a>
      </div>
      <div style="padding: 14px 24px; background: #f8fafc; border-top: 1px solid #e5e7eb; font-size: 11px; color: #64748b;">
        Puoi disattivare inviti e messaggi diretti in qualsiasi momento dal tuo profilo nella sezione Privacy Community.
      </div>
    </div>
  `;
};

export function registerCommunityRoutes(app: Express, deps: CommunityRouteDeps): void {
  const {
    pool,
    authenticateToken,
    requireAdmin,
    createRateLimiter,
    sendPushNotification,
    sendAppEmail,
    isSafeUserEmailForSend,
    normalizeDisciplineBackend,
    getAppBaseUrl,
  } = deps;

  const communityWriteLimiter = createRateLimiter('community_write', 60, 10 * 60 * 1000);

  const requireCommunityAccess = async (req: any, res: Response, next: NextFunction) => {
    const allowed = await hasCommunityAccessServer(pool, req.user);
    if (!allowed) {
      return res.status(403).json({ error: 'La sezione Community & Gruppi non è attualmente abilitata per il tuo account.' });
    }
    return next();
  };

  const sendEssentialEmailToUsers = async (
    targetIds: number[],
    subject: string,
    title: string,
    bodyText: string,
    ctaLabel: string,
    hostHeader?: string
  ) => {
    if (targetIds.length === 0) return;
    try {
      const { rows } = await pool.query(
        'SELECT id, email, email_verified, status FROM users WHERE id = ANY($1)',
        [targetIds]
      );
      const ctaUrl = `${getAppBaseUrl(hostHeader)}/le-tue-gare?tab=community`;
      const html = buildCommunityEmailHtml({ title, bodyText, ctaLabel, ctaUrl });
      for (const u of rows) {
        if (!u.email || !u.email_verified || u.status === 'suspended' || u.status === 'preloaded') continue;
        if (!isSafeUserEmailForSend(u.email)) continue;
        sendAppEmail({
          to: u.email,
          subject,
          html,
          text: `${title}\n\n${bodyText}\n\n${ctaUrl}`,
        }).catch((err: any) => console.warn('Community email failed:', err?.message || err));
      }
    } catch (err: any) {
      console.warn('sendEssentialEmailToUsers error:', err?.message || err);
    }
  };

  // --- Config & Privacy ---
  app.get('/api/community/config', authenticateToken, async (req: any, res: Response) => {
    try {
      const allowed = await hasCommunityAccessServer(pool, req.user);
      const [config, userRowRes, todaySent, pendingInvitesRes, unreadDmRes, blocksRes] = await Promise.all([
        getCommunityConfig(pool),
        pool.query('SELECT COALESCE(allow_community_invites, true) AS allow_community_invites FROM users WHERE id = $1 LIMIT 1', [req.user.id]),
        allowed ? countTodayMessages(pool, req.user.id) : Promise.resolve(0),
        allowed
          ? pool.query("SELECT COUNT(*)::int AS cnt FROM community_group_members WHERE user_id = $1 AND status = 'pending'", [req.user.id])
          : Promise.resolve({ rows: [{ cnt: 0 }] }),
        allowed
          ? pool.query(
              `SELECT COUNT(*)::int AS cnt
               FROM community_direct_messages m
               JOIN community_direct_threads t ON t.id = m.thread_id
               WHERE (t.user_a_id = $1 OR t.user_b_id = $1)
                 AND m.sender_id <> $1
                 AND m.is_read = false`,
              [req.user.id]
            )
          : Promise.resolve({ rows: [{ cnt: 0 }] }),
        pool.query(
          `SELECT u.id, u.name, u.surname, u.society
           FROM community_blocks b
           JOIN users u ON u.id = b.blocked_id
           WHERE b.blocker_id = $1
           ORDER BY u.surname, u.name`,
          [req.user.id]
        ),
      ]);

      return res.json({
        allowed,
        config,
        allow_community_invites: userRowRes.rows[0]?.allow_community_invites !== false,
        todayMessagesSent: todaySent,
        pendingInvites: Number(pendingInvitesRes.rows[0]?.cnt || 0),
        unreadDirectMessages: Number(unreadDmRes.rows[0]?.cnt || 0),
        blockedUsers: blocksRes.rows,
      });
    } catch (err: any) {
      console.error('Error in GET /api/community/config:', err);
      return res.status(500).json({ error: 'Errore nel caricamento delle impostazioni Community.' });
    }
  });

  app.put('/api/community/privacy', authenticateToken, async (req: any, res: Response) => {
    try {
      const allow = req.body?.allow_community_invites !== false;
      await pool.query('UPDATE users SET allow_community_invites = $1 WHERE id = $2', [allow, req.user.id]);
      return res.json({ success: true, allow_community_invites: allow });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel salvataggio della preferenza privacy.' });
    }
  });

  app.put('/api/community/admin/config', authenticateToken, requireAdmin, async (req: any, res: Response) => {
    try {
      const normalized = normalizeCommunityConfig(req.body);
      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('community_config', $1, CURRENT_TIMESTAMP)
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP`,
        [JSON.stringify(normalized)]
      );
      return res.json({ success: true, config: normalized });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel salvataggio dei limiti Community.' });
    }
  });

  app.get('/api/community/admin/reports', authenticateToken, requireAdmin, async (_req: Request, res: Response) => {
    try {
      const { rows } = await pool.query(
        `SELECT r.id, r.reason, r.status, r.group_id, r.message_id, r.created_at,
                rep.name AS reporter_name, rep.surname AS reporter_surname,
                tgt.name AS target_name, tgt.surname AS target_surname,
                g.name AS group_name
         FROM community_reports r
         LEFT JOIN users rep ON rep.id = r.reporter_id
         LEFT JOIN users tgt ON tgt.id = r.target_user_id
         LEFT JOIN community_groups g ON g.id = r.group_id
         ORDER BY r.created_at DESC
         LIMIT 100`
      );
      return res.json(rows);
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento delle segnalazioni.' });
    }
  });

  app.put('/api/community/admin/reports/:id', authenticateToken, requireAdmin, async (req: any, res: Response) => {
    const id = parseInt(req.params.id, 10);
    const status = String(req.body?.status || '').trim();
    if (!Number.isInteger(id) || id <= 0 || !['open', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Parametri non validi.' });
    }
    try {
      await pool.query('UPDATE community_reports SET status = $1 WHERE id = $2', [status, id]);
      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore aggiornamento segnalazione.' });
    }
  });

  // --- Privacy-safe Shooter Search (NO email / phone / birth_date!) ---
  app.get('/api/community/shooters', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    try {
      const q = safeShortText(req.query?.q, 80).toLowerCase();
      const params: any[] = [req.user.id];
      let where = `u.role IN ('user', 'admin') AND u.id <> $1 AND COALESCE(u.status, 'active') <> 'suspended'`;
      where += ` AND NOT EXISTS (
        SELECT 1 FROM community_blocks b
        WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
           OR (b.blocker_id = u.id AND b.blocked_id = $1)
      )`;
      if (q) {
        params.push(`%${q}%`);
        where += ` AND (LOWER(COALESCE(u.name, '') || ' ' || COALESCE(u.surname, '')) LIKE $${params.length}
                     OR LOWER(COALESCE(u.surname, '') || ' ' || COALESCE(u.name, '')) LIKE $${params.length}
                     OR LOWER(COALESCE(u.society, '')) LIKE $${params.length})`;
      }
      const { rows } = await pool.query(
        `SELECT u.id, u.name, u.surname, u.society, u.category, u.qualification,
                COALESCE(u.allow_community_invites, true) AS allow_community_invites
         FROM users u
         WHERE ${where}
         ORDER BY COALESCE(u.allow_community_invites, true) DESC, u.surname ASC, u.name ASC
         LIMIT 30`,
        params
      );
      return res.json(rows);
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nella ricerca tiratori.' });
    }
  });

  // --- Share Sources (upcoming official events + own recent competitions/trainings) ---
  app.get('/api/community/share-sources', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    try {
      const [eventsRes, compsRes] = await Promise.all([
        pool.query(
          `SELECT id, name, discipline, location, start_date, end_date, type
           FROM events
           WHERE COALESCE(status, 'active') <> 'cancelled'
             AND (end_date IS NULL OR end_date >= TO_CHAR(CURRENT_DATE - INTERVAL '1 day', 'YYYY-MM-DD'))
           ORDER BY start_date ASC
           LIMIT 40`
        ),
        pool.query(
          `SELECT id, name, discipline, location, date, type, totalscore, totaltargets, position
           FROM competitions
           WHERE user_id = $1 AND COALESCE(totalscore, 0) > 0
           ORDER BY date DESC
           LIMIT 25`,
          [req.user.id]
        ),
      ]);
      return res.json({ events: eventsRes.rows, competitions: compsRes.rows });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento degli elementi condivisibili.' });
    }
  });

  // --- Groups ---
  app.get('/api/community/groups', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    try {
      const { rows } = await pool.query(
        `SELECT g.id, g.name, g.description, g.creator_id, g.created_at, g.updated_at,
                m.role AS my_role, m.status AS my_status,
                (SELECT COUNT(*)::int FROM community_group_members gm WHERE gm.group_id = g.id AND gm.status = 'accepted') AS member_count,
                (SELECT COUNT(*)::int FROM community_group_members gm WHERE gm.group_id = g.id AND gm.status = 'pending') AS pending_count,
                (SELECT COUNT(*)::int FROM community_proposals p WHERE p.group_id = g.id AND p.linked_challenge_id IS NOT NULL) AS completed_meetups,
                (SELECT u.name || ' ' || u.surname FROM users u WHERE u.id = g.creator_id) AS creator_name,
                (SELECT cm.content FROM community_messages cm WHERE cm.group_id = g.id ORDER BY cm.id DESC LIMIT 1) AS last_message,
                (SELECT cm.created_at FROM community_messages cm WHERE cm.group_id = g.id ORDER BY cm.id DESC LIMIT 1) AS last_message_at
         FROM community_groups g
         JOIN community_group_members m ON m.group_id = g.id AND m.user_id = $1
         WHERE m.status IN ('accepted', 'pending')
         ORDER BY m.status = 'pending' DESC, COALESCE((SELECT cm.created_at FROM community_messages cm WHERE cm.group_id = g.id ORDER BY cm.id DESC LIMIT 1), g.updated_at) DESC`,
        [req.user.id]
      );
      return res.json(rows);
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento dei gruppi.' });
    }
  });

  app.post('/api/community/groups', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    try {
      const config = await getCommunityConfig(pool);
      const name = safeShortText(req.body?.name, 80);
      const description = safeShortText(req.body?.description, 220);
      const inviteIds: number[] = Array.isArray(req.body?.memberIds)
        ? Array.from(new Set(req.body.memberIds.map((id: any) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0 && id !== req.user.id)))
        : [];

      if (!name || name.length < 2) {
        return res.status(400).json({ error: 'Inserisci un nome valido per il gruppo (almeno 2 caratteri).' });
      }

      const { rows: groupCountRows } = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM community_groups WHERE creator_id = $1',
        [req.user.id]
      );
      if (Number(groupCountRows[0]?.cnt || 0) >= config.maxGroupsPerUser && req.user.role !== 'admin') {
        return res.status(400).json({ error: `Hai raggiunto il limite massimo di ${config.maxGroupsPerUser} gruppi creati.` });
      }

      if (inviteIds.length + 1 > config.maxMembersPerGroup) {
        return res.status(400).json({ error: `Un gruppo può avere al massimo ${config.maxMembersPerGroup} membri.` });
      }

      // Filter invitees by privacy & blocks
      const validInviteIds: number[] = [];
      if (inviteIds.length > 0) {
        const { rows: candidateRows } = await pool.query(
          `SELECT id, COALESCE(allow_community_invites, true) AS allow_community_invites
           FROM users
           WHERE id = ANY($1) AND role IN ('user', 'admin') AND COALESCE(status, 'active') <> 'suspended'`,
          [inviteIds]
        );
        for (const cand of candidateRows) {
          if (!cand.allow_community_invites) continue;
          if (await isBlockedBetween(pool, req.user.id, Number(cand.id))) continue;
          validInviteIds.push(Number(cand.id));
        }
      }

      const { rows: createdRows } = await pool.query(
        'INSERT INTO community_groups (name, description, creator_id) VALUES ($1, $2, $3) RETURNING *',
        [name, description || null, req.user.id]
      );
      const group = createdRows[0];

      await pool.query(
        `INSERT INTO community_group_members (group_id, user_id, role, status, invited_by, joined_at)
         VALUES ($1, $2, 'admin', 'accepted', $2, CURRENT_TIMESTAMP)`,
        [group.id, req.user.id]
      );

      for (const uid of validInviteIds) {
        await pool.query(
          `INSERT INTO community_group_members (group_id, user_id, role, status, invited_by)
           VALUES ($1, $2, 'member', 'pending', $3)
           ON CONFLICT (group_id, user_id) DO NOTHING`,
          [group.id, uid, req.user.id]
        );
      }

      const creatorLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Un tiratore';
      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'system', $3, $4)`,
        [group.id, req.user.id, `${creatorLabel} ha creato il gruppo "${name}".`, JSON.stringify({ event: 'group_created' })]
      );

      if (validInviteIds.length > 0) {
        void sendPushNotification(
          validInviteIds,
          { it: `Invito nel gruppo "${name}"`, en: `Group invite: "${name}"` },
          { it: `${creatorLabel} ti ha invitato nel gruppo tiratori.`, en: `${creatorLabel} invited you to a shooter group.` },
          '/le-tue-gare?tab=community'
        );
        if (config.emailOnGroupInvite) {
          void sendEssentialEmailToUsers(
            validInviteIds,
            `Invito al gruppo "${name}" - Clay Performance`,
            `Sei stato invitato nel gruppo "${name}"`,
            `${creatorLabel} ti ha invitato a partecipare al gruppo tiratori "${name}" su Clay Performance per organizzare allenamenti, sfide e condividere risultati.`,
            'Apri invito in app',
            req.get('host')
          );
        }
      }

      return res.status(201).json({ group, invitedCount: validInviteIds.length, skippedCount: inviteIds.length - validInviteIds.length });
    } catch (err: any) {
      console.error('Error creating community group:', err);
      return res.status(500).json({ error: 'Errore nella creazione del gruppo.' });
    }
  });

  app.get('/api/community/groups/:id', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const afterId = parseInt(String(req.query?.afterId || '0'), 10) || 0;
    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'ID gruppo non valido.' });
    }
    try {
      const { rows: groupRows } = await pool.query('SELECT * FROM community_groups WHERE id = $1 LIMIT 1', [groupId]);
      if (groupRows.length === 0) return res.status(404).json({ error: 'Gruppo non trovato.' });

      const { rows: memberCheck } = await pool.query(
        'SELECT status, role FROM community_group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1',
        [groupId, req.user.id]
      );
      const isAccepted = memberCheck[0]?.status === 'accepted';
      if (!isAccepted && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Accetta prima l\'invito per accedere al gruppo.' });
      }

      const [membersRes, proposalsRes, responsesRes, altVotesRes, messagesRes, config, todaySent] = await Promise.all([
        pool.query(
          `SELECT m.user_id, m.role, m.status, m.joined_at,
                  u.name, u.surname, u.society, u.category, u.qualification
           FROM community_group_members m
           JOIN users u ON u.id = m.user_id
           WHERE m.group_id = $1
           ORDER BY m.status = 'accepted' DESC, m.role = 'admin' DESC, u.surname ASC, u.name ASC`,
          [groupId]
        ),
        pool.query(
          `SELECT p.*, u.name AS creator_name, u.surname AS creator_surname
           FROM community_proposals p
           LEFT JOIN users u ON u.id = p.creator_id
           WHERE p.group_id = $1
           ORDER BY p.created_at DESC
           LIMIT 25`,
          [groupId]
        ),
        pool.query(
          `SELECT pr.*, u.name, u.surname
           FROM community_proposal_responses pr
           JOIN community_proposals p ON p.id = pr.proposal_id
           JOIN users u ON u.id = pr.user_id
           WHERE p.group_id = $1`,
          [groupId]
        ),
        pool.query(
          `SELECT av.proposal_id, av.alt_user_id, av.voter_id, av.vote, u.name, u.surname
           FROM community_proposal_alt_votes av
           JOIN community_proposals p ON p.id = av.proposal_id
           JOIN users u ON u.id = av.voter_id
           WHERE p.group_id = $1`,
          [groupId]
        ),
        afterId > 0
          ? pool.query(
              `SELECT m.id, m.group_id, m.sender_id, m.message_type, m.content, m.metadata, m.created_at,
                      u.name AS sender_name, u.surname AS sender_surname, u.society AS sender_society
               FROM community_messages m
               LEFT JOIN users u ON u.id = m.sender_id
               WHERE m.group_id = $1 AND m.id > $2
               ORDER BY m.id ASC
               LIMIT 100`,
              [groupId, afterId]
            )
          : pool.query(
              `SELECT * FROM (
                 SELECT m.id, m.group_id, m.sender_id, m.message_type, m.content, m.metadata, m.created_at,
                        u.name AS sender_name, u.surname AS sender_surname, u.society AS sender_society
                 FROM community_messages m
                 LEFT JOIN users u ON u.id = m.sender_id
                 WHERE m.group_id = $1
                 ORDER BY m.id DESC
                 LIMIT 80
               ) sub ORDER BY sub.id ASC`,
              [groupId]
            ),
        getCommunityConfig(pool),
        countTodayMessages(pool, req.user.id),
      ]);

      const altVotesByKey = new Map<string, any[]>();
      for (const v of altVotesRes.rows) {
        const key = `${v.proposal_id}:${v.alt_user_id}`;
        if (!altVotesByKey.has(key)) altVotesByKey.set(key, []);
        altVotesByKey.get(key)!.push(v);
      }

      const responsesByProposal = new Map<number, any[]>();
      for (const r of responsesRes.rows) {
        if (!responsesByProposal.has(r.proposal_id)) responsesByProposal.set(r.proposal_id, []);
        responsesByProposal.get(r.proposal_id)!.push({
          ...r,
          alt_votes: r.response === 'alternative' ? (altVotesByKey.get(`${r.proposal_id}:${r.user_id}`) || []) : [],
        });
      }

      const proposals = proposalsRes.rows.map((p: any) => ({
        ...p,
        responses: responsesByProposal.get(p.id) || [],
      }));

      return res.json({
        group: groupRows[0],
        myRole: memberCheck[0]?.role || (req.user.role === 'admin' ? 'admin' : 'viewer'),
        members: membersRes.rows,
        proposals,
        messages: messagesRes.rows,
        limits: config,
        todayMessagesSent: todaySent,
      });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento del gruppo.' });
    }
  });

  app.post('/api/community/groups/:id/respond', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const accept = Boolean(req.body?.accept);
    if (!Number.isInteger(groupId) || groupId <= 0) return res.status(400).json({ error: 'ID gruppo non valido.' });
    try {
      const { rows } = await pool.query(
        'SELECT status, invited_by FROM community_group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1',
        [groupId, req.user.id]
      );
      if (rows.length === 0) return res.status(404).json({ error: 'Invito non trovato.' });

      const userLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Un tiratore';
      const { rows: groupRows } = await pool.query('SELECT name, creator_id FROM community_groups WHERE id = $1 LIMIT 1', [groupId]);
      const groupName = groupRows[0]?.name || 'Gruppo';
      const notifyTarget = rows[0].invited_by || groupRows[0]?.creator_id;

      if (accept) {
        await pool.query(
          `UPDATE community_group_members SET status = 'accepted', joined_at = CURRENT_TIMESTAMP
           WHERE group_id = $1 AND user_id = $2`,
          [groupId, req.user.id]
        );
        await pool.query(
          `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
           VALUES ($1, $2, 'system', $3, $4)`,
          [groupId, req.user.id, `${userLabel} è entrato nel gruppo.`, JSON.stringify({ event: 'member_joined' })]
        );
        if (notifyTarget && Number(notifyTarget) !== Number(req.user.id)) {
          void sendPushNotification(
            [notifyTarget],
            { it: `Invito accettato — ${groupName}`, en: `Invite accepted — ${groupName}` },
            { it: `${userLabel} ha accettato l'invito nel gruppo.`, en: `${userLabel} joined the group.` },
            '/le-tue-gare?tab=community'
          );
        }
      } else {
        await pool.query('DELETE FROM community_group_members WHERE group_id = $1 AND user_id = $2', [groupId, req.user.id]);
        if (notifyTarget && Number(notifyTarget) !== Number(req.user.id)) {
          void sendPushNotification(
            [notifyTarget],
            { it: `Invito rifiutato — ${groupName}`, en: `Invite declined — ${groupName}` },
            { it: `${userLabel} ha rifiutato l'invito nel gruppo.`, en: `${userLabel} declined the group invite.` },
            '/le-tue-gare?tab=community'
          );
        }
      }

      return res.json({ success: true, accepted: accept });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nella risposta all\'invito.' });
    }
  });

  app.post('/api/community/groups/:id/invite', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const inviteIds: number[] = Array.isArray(req.body?.memberIds)
      ? Array.from(new Set(req.body.memberIds.map((id: any) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)))
      : [];
    if (!Number.isInteger(groupId) || groupId <= 0 || inviteIds.length === 0) {
      return res.status(400).json({ error: 'Seleziona almeno un tiratore da invitare.' });
    }
    try {
      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [groupId, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      const config = await getCommunityConfig(pool);
      const { rows: groupRows } = await pool.query('SELECT name FROM community_groups WHERE id = $1 LIMIT 1', [groupId]);
      if (groupRows.length === 0) return res.status(404).json({ error: 'Gruppo non trovato.' });
      const groupName = groupRows[0].name;

      const { rows: existingMembers } = await pool.query(
        'SELECT user_id FROM community_group_members WHERE group_id = $1',
        [groupId]
      );
      const existingSet = new Set(existingMembers.map((m: any) => Number(m.user_id)));
      const newCandidates = inviteIds.filter((id) => !existingSet.has(id));
      if (existingSet.size + newCandidates.length > config.maxMembersPerGroup) {
        return res.status(400).json({ error: `Limite massimo di ${config.maxMembersPerGroup} membri per gruppo raggiunto.` });
      }

      const invited: number[] = [];
      if (newCandidates.length > 0) {
        const { rows: candRows } = await pool.query(
          `SELECT id, COALESCE(allow_community_invites, true) AS allow_community_invites
           FROM users
           WHERE id = ANY($1) AND role IN ('user', 'admin') AND COALESCE(status, 'active') <> 'suspended'`,
          [newCandidates]
        );
        for (const cand of candRows) {
          if (!cand.allow_community_invites) continue;
          if (await isBlockedBetween(pool, req.user.id, Number(cand.id))) continue;
          await pool.query(
            `INSERT INTO community_group_members (group_id, user_id, role, status, invited_by)
             VALUES ($1, $2, 'member', 'pending', $3)
             ON CONFLICT (group_id, user_id) DO NOTHING`,
            [groupId, cand.id, req.user.id]
          );
          invited.push(Number(cand.id));
        }
      }

      const inviterLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Un tiratore';
      if (invited.length > 0) {
        void sendPushNotification(
          invited,
          { it: `Invito nel gruppo "${groupName}"`, en: `Group invite: "${groupName}"` },
          { it: `${inviterLabel} ti ha invitato nel gruppo tiratori.`, en: `${inviterLabel} invited you to the group.` },
          '/le-tue-gare?tab=community'
        );
        if (config.emailOnGroupInvite) {
          void sendEssentialEmailToUsers(
            invited,
            `Invito al gruppo "${groupName}" - Clay Performance`,
            `Invito nel gruppo "${groupName}"`,
            `${inviterLabel} ti ha invitato a unirti al gruppo "${groupName}" su Clay Performance.`,
            'Apri invito in app',
            req.get('host')
          );
        }
      }

      return res.json({ success: true, invitedCount: invited.length, skippedCount: newCandidates.length - invited.length });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'invio degli inviti.' });
    }
  });

  app.delete('/api/community/groups/:id/members/:userId', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const targetUserId = parseInt(req.params.userId, 10);
    if (!Number.isInteger(groupId) || !Number.isInteger(targetUserId)) {
      return res.status(400).json({ error: 'Parametri non validi.' });
    }
    try {
      const { rows: groupRows } = await pool.query('SELECT creator_id FROM community_groups WHERE id = $1 LIMIT 1', [groupId]);
      if (groupRows.length === 0) return res.status(404).json({ error: 'Gruppo non trovato.' });
      const isSelf = Number(req.user.id) === targetUserId;
      const isCreator = Number(groupRows[0].creator_id) === Number(req.user.id);
      if (!isSelf && !isCreator && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non hai i permessi per rimuovere questo membro.' });
      }
      await pool.query('DELETE FROM community_group_members WHERE group_id = $1 AND user_id = $2', [groupId, targetUserId]);
      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nella rimozione del membro.' });
    }
  });

  app.delete('/api/community/groups/:id', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    if (!Number.isInteger(groupId) || groupId <= 0) return res.status(400).json({ error: 'ID gruppo non valido.' });
    try {
      const { rows: groupRows } = await pool.query('SELECT creator_id FROM community_groups WHERE id = $1 LIMIT 1', [groupId]);
      if (groupRows.length === 0) return res.status(404).json({ error: 'Gruppo non trovato.' });
      if (Number(groupRows[0].creator_id) !== Number(req.user.id) && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Solo chi ha creato il gruppo può eliminarlo.' });
      }
      await pool.query('DELETE FROM community_groups WHERE id = $1', [groupId]);
      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'eliminazione del gruppo.' });
    }
  });

  // --- Group Messages & Lightweight Share Cards ---
  app.post('/api/community/groups/:id/messages', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const messageType = String(req.body?.message_type || 'text').trim();
    if (!Number.isInteger(groupId) || groupId <= 0 || !['text', 'event_share', 'result_share'].includes(messageType)) {
      return res.status(400).json({ error: 'Messaggio non valido.' });
    }
    try {
      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [groupId, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      const config = await getCommunityConfig(pool);
      const todaySent = await countTodayMessages(pool, req.user.id);
      if (todaySent >= config.maxMessagesPerDay && req.user.role !== 'admin') {
        return res.status(429).json({ error: `Hai raggiunto il limite giornaliero di ${config.maxMessagesPerDay} messaggi.` });
      }

      let content = safeShortText(req.body?.content, config.maxMessageLength);
      let metadata: any = null;

      if (messageType === 'text') {
        if (!content) return res.status(400).json({ error: 'Scrivi un messaggio prima di inviare.' });
      } else if (messageType === 'event_share') {
        const eventId = safeShortText(req.body?.eventId, 120);
        const squadNote = safeShortText(req.body?.squadNote, 120);
        if (!eventId) return res.status(400).json({ error: 'Seleziona una gara da condividere.' });
        const { rows: evRows } = await pool.query(
          'SELECT id, name, discipline, location, start_date, end_date, type FROM events WHERE id = $1 LIMIT 1',
          [eventId]
        );
        if (evRows.length === 0) return res.status(404).json({ error: 'Gara non trovata.' });
        const ev = evRows[0];
        metadata = {
          eventId: ev.id,
          name: ev.name,
          discipline: ev.discipline,
          location: ev.location,
          start_date: ev.start_date,
          end_date: ev.end_date,
          type: ev.type,
          squadNote: squadNote || null,
        };
        if (!content) content = squadNote ? `Cerco compagni di batteria per ${ev.name}: ${squadNote}` : `Ha condiviso la gara: ${ev.name}`;
      } else if (messageType === 'result_share') {
        const competitionId = safeShortText(req.body?.competitionId, 120);
        if (!competitionId) return res.status(400).json({ error: 'Seleziona un risultato da condividere.' });
        const { rows: cRows } = await pool.query(
          'SELECT id, name, discipline, location, date, type, totalscore, totaltargets, position FROM competitions WHERE id = $1 AND user_id = $2 LIMIT 1',
          [competitionId, req.user.id]
        );
        if (cRows.length === 0) return res.status(404).json({ error: 'Risultato non trovato.' });
        const c = cRows[0];
        metadata = {
          competitionId: c.id,
          name: c.name,
          discipline: c.discipline,
          location: c.location,
          date: c.date,
          type: c.type,
          score: c.totalscore,
          targets: c.totaltargets,
          position: c.position,
        };
        if (!content) content = `Ha condiviso un risultato: ${c.totalscore}/${c.totaltargets} a ${c.name}`;
      }

      const { rows: inserted } = await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, group_id, sender_id, message_type, content, metadata, created_at`,
        [groupId, req.user.id, messageType, content, metadata ? JSON.stringify(metadata) : null]
      );
      await pool.query('UPDATE community_groups SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [groupId]);
      void pruneGroupMessages(pool, groupId, config);

      // Push ONLY for group chat messages (no email to preserve quota!)
      const [{ rows: members }, { rows: groupRows }] = await Promise.all([
        pool.query(
          "SELECT user_id FROM community_group_members WHERE group_id = $1 AND status = 'accepted' AND user_id <> $2",
          [groupId, req.user.id]
        ),
        pool.query('SELECT name FROM community_groups WHERE id = $1 LIMIT 1', [groupId]),
      ]);
      const recipientIds = members.map((m: any) => Number(m.user_id));
      if (recipientIds.length > 0) {
        const senderLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Tiratore';
        const groupName = groupRows[0]?.name || 'Gruppo';
        void sendPushNotification(
          recipientIds,
          { it: `${groupName} — ${senderLabel}`, en: `${groupName} — ${senderLabel}` },
          { it: content.slice(0, 120), en: content.slice(0, 120) },
          '/le-tue-gare?tab=community'
        );
      }

      return res.status(201).json({
        message: {
          ...inserted[0],
          sender_name: req.user.name,
          sender_surname: req.user.surname,
          sender_society: req.user.society,
        },
        todayMessagesSent: todaySent + 1,
      });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'invio del messaggio.' });
    }
  });

  app.delete('/api/community/groups/:id/messages/:messageId', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const messageId = parseInt(req.params.messageId, 10);
    if (!Number.isInteger(groupId) || groupId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
      return res.status(400).json({ error: 'Parametri non validi.' });
    }
    try {
      const [{ rows: msgRows }, { rows: grpRows }] = await Promise.all([
        pool.query('SELECT id, group_id, sender_id, message_type FROM community_messages WHERE id = $1 AND group_id = $2 LIMIT 1', [messageId, groupId]),
        pool.query('SELECT creator_id FROM community_groups WHERE id = $1 LIMIT 1', [groupId]),
      ]);
      if (msgRows.length === 0) return res.status(404).json({ error: 'Messaggio non trovato.' });
      const msg = msgRows[0];
      if (msg.message_type === 'system') {
        return res.status(403).json({ error: 'I messaggi di sistema non possono essere eliminati.' });
      }
      const isSender = Number(msg.sender_id) === Number(req.user.id);
      const isCreator = grpRows.length > 0 && Number(grpRows[0].creator_id) === Number(req.user.id);
      const isAdmin = req.user.role === 'admin';
      if (!isSender && !isCreator && !isAdmin) {
        return res.status(403).json({ error: 'Puoi eliminare solo i tuoi messaggi.' });
      }
      await pool.query('DELETE FROM community_messages WHERE id = $1 AND group_id = $2', [messageId, groupId]);
      return res.json({ success: true, deletedId: messageId });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'eliminazione del messaggio.' });
    }
  });

  // --- Proposals (Allenamento / Sfida) ---
  app.post('/api/community/groups/:id/proposals', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const groupId = parseInt(req.params.id, 10);
    const title = safeShortText(req.body?.title, 100);
    const discipline = safeShortText(req.body?.discipline, 60);
    const location = safeShortText(req.body?.location, 120);
    const proposedDate = safeShortText(req.body?.proposed_date, 20);
    const proposedTime = safeShortText(req.body?.proposed_time, 10);
    const notes = safeShortText(req.body?.notes, 250);

    if (!Number.isInteger(groupId) || !title || !location || !proposedDate) {
      return res.status(400).json({ error: 'Compila titolo, campo TAV e data della proposta.' });
    }
    try {
      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [groupId, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      const config = await getCommunityConfig(pool);
      const { rows: propRows } = await pool.query(
        `INSERT INTO community_proposals (group_id, creator_id, title, discipline, location, proposed_date, proposed_time, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [groupId, req.user.id, title, discipline ? normalizeDisciplineBackend(discipline) : null, location, proposedDate, proposedTime || null, notes || null]
      );
      const proposal = propRows[0];

      // Auto-mark creator as accepted
      await pool.query(
        `INSERT INTO community_proposal_responses (proposal_id, user_id, response)
         VALUES ($1, $2, 'accepted')
         ON CONFLICT (proposal_id, user_id) DO NOTHING`,
        [proposal.id, req.user.id]
      );

      const creatorLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Tiratore';
      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'proposal', $3, $4)`,
        [
          groupId,
          req.user.id,
          `Nuova proposta: ${title} (${location} — ${proposedDate}${proposedTime ? ` ${proposedTime}` : ''})`,
          JSON.stringify({ proposalId: proposal.id, title, location, proposedDate, proposedTime, discipline: proposal.discipline }),
        ]
      );
      await pool.query('UPDATE community_groups SET updated_at = CURRENT_TIMESTAMP WHERE id = $1', [groupId]);

      const [{ rows: members }, { rows: groupRows }] = await Promise.all([
        pool.query(
          "SELECT user_id FROM community_group_members WHERE group_id = $1 AND status = 'accepted' AND user_id <> $2",
          [groupId, req.user.id]
        ),
        pool.query('SELECT name FROM community_groups WHERE id = $1 LIMIT 1', [groupId]),
      ]);
      const recipientIds = members.map((m: any) => Number(m.user_id));
      const groupName = groupRows[0]?.name || 'Gruppo';
      if (recipientIds.length > 0) {
        void sendPushNotification(
          recipientIds,
          { it: `Nuova proposta — ${groupName}`, en: `New proposal — ${groupName}` },
          { it: `${creatorLabel}: ${title} @ ${location} (${proposedDate})`, en: `${creatorLabel}: ${title} @ ${location} (${proposedDate})` },
          '/le-tue-gare?tab=community'
        );
        if (config.emailOnProposal) {
          void sendEssentialEmailToUsers(
            recipientIds,
            `Nuova proposta "${title}" — ${groupName}`,
            `Nuova proposta nel gruppo "${groupName}"`,
            `${creatorLabel} propone "${title}" presso ${location} il ${proposedDate}${proposedTime ? ` alle ${proposedTime}` : ''}.${notes ? ` Note: ${notes}` : ''}`,
            'Accetta, rifiuta o proponi alternativa',
            req.get('host')
          );
        }
      }

      return res.status(201).json({ proposal });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nella creazione della proposta.' });
    }
  });

  app.post('/api/community/proposals/:proposalId/respond', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const proposalId = parseInt(req.params.proposalId, 10);
    const response = String(req.body?.response || '').trim();
    const alternativeDate = safeShortText(req.body?.alternative_date, 20);
    const alternativeTime = safeShortText(req.body?.alternative_time, 10);
    const alternativeLocation = safeShortText(req.body?.alternative_location, 120);
    const note = safeShortText(req.body?.note, 200);

    if (!Number.isInteger(proposalId) || !['accepted', 'declined', 'alternative'].includes(response)) {
      return res.status(400).json({ error: 'Risposta non valida.' });
    }
    try {
      const { rows: propRows } = await pool.query('SELECT * FROM community_proposals WHERE id = $1 LIMIT 1', [proposalId]);
      if (propRows.length === 0) return res.status(404).json({ error: 'Proposta non trovata.' });
      const prop = propRows[0];

      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [prop.group_id, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      await pool.query(
        `INSERT INTO community_proposal_responses (proposal_id, user_id, response, alternative_date, alternative_time, alternative_location, note, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
         ON CONFLICT (proposal_id, user_id) DO UPDATE
         SET response = $3, alternative_date = $4, alternative_time = $5, alternative_location = $6, note = $7, updated_at = CURRENT_TIMESTAMP`,
        [proposalId, req.user.id, response, alternativeDate || null, alternativeTime || null, alternativeLocation || null, note || null]
      );

      const userLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Tiratore';
      const statusText = response === 'accepted'
        ? 'ha accettato'
        : response === 'declined'
          ? 'non può partecipare a'
          : 'propone un\'alternativa per';
      const altDetail = response === 'alternative'
        ? [alternativeLocation, alternativeDate, alternativeTime, note].filter(Boolean).join(' · ')
        : note;
      const summary = `${userLabel} ${statusText} "${prop.title}"${altDetail ? `: ${altDetail}` : ''}`;

      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'system', $3, $4)`,
        [prop.group_id, req.user.id, summary, JSON.stringify({ event: 'proposal_response', proposalId, response })]
      );

      // Push ONLY (no email spam on RSVP)
      const { rows: members } = await pool.query(
        "SELECT user_id FROM community_group_members WHERE group_id = $1 AND status = 'accepted' AND user_id <> $2",
        [prop.group_id, req.user.id]
      );
      const recipientIds = members.map((m: any) => Number(m.user_id));
      if (recipientIds.length > 0) {
        void sendPushNotification(
          recipientIds,
          { it: `Risposta a "${prop.title}"`, en: `Reply to "${prop.title}"` },
          { it: summary.slice(0, 120), en: summary.slice(0, 120) },
          '/le-tue-gare?tab=community'
        );
      }

      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel salvataggio della risposta.' });
    }
  });

  app.post('/api/community/proposals/:proposalId/alternatives/:altUserId/vote', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const proposalId = parseInt(req.params.proposalId, 10);
    const altUserId = parseInt(req.params.altUserId, 10);
    const vote = String(req.body?.vote || '').trim();
    if (!Number.isInteger(proposalId) || !Number.isInteger(altUserId) || !['accepted', 'declined'].includes(vote)) {
      return res.status(400).json({ error: 'Risposta alternativa non valida.' });
    }
    try {
      const { rows: propRows } = await pool.query('SELECT * FROM community_proposals WHERE id = $1 LIMIT 1', [proposalId]);
      if (propRows.length === 0) return res.status(404).json({ error: 'Proposta non trovata.' });
      const prop = propRows[0];

      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [prop.group_id, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      const { rows: altRows } = await pool.query(
        `SELECT pr.*, u.name AS alt_name, u.surname AS alt_surname
         FROM community_proposal_responses pr
         LEFT JOIN users u ON u.id = pr.user_id
         WHERE pr.proposal_id = $1 AND pr.user_id = $2 AND pr.response = 'alternative'
         LIMIT 1`,
        [proposalId, altUserId]
      );
      if (altRows.length === 0) return res.status(404).json({ error: 'Alternativa non trovata.' });

      await pool.query(
        `INSERT INTO community_proposal_alt_votes (proposal_id, alt_user_id, voter_id, vote, updated_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         ON CONFLICT (proposal_id, alt_user_id, voter_id) DO UPDATE
         SET vote = $4, updated_at = CURRENT_TIMESTAMP`,
        [proposalId, altUserId, req.user.id, vote]
      );

      const userLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Tiratore';
      const altAuthor = `${altRows[0].alt_name || ''} ${altRows[0].alt_surname || ''}`.trim() || 'tiratore';
      const voteText = vote === 'accepted' ? 'approva' : 'non può partecipare a';
      const summary = `${userLabel} ${voteText} l'alternativa di ${altAuthor} per "${prop.title}"`;

      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'system', $3, $4)`,
        [prop.group_id, req.user.id, summary, JSON.stringify({ event: 'alternative_vote', proposalId, altUserId, vote })]
      );

      const { rows: members } = await pool.query(
        "SELECT user_id FROM community_group_members WHERE group_id = $1 AND status = 'accepted' AND user_id <> $2",
        [prop.group_id, req.user.id]
      );
      const recipientIds = members.map((m: any) => Number(m.user_id));
      if (recipientIds.length > 0) {
        void sendPushNotification(
          recipientIds,
          { it: `Alternativa: "${prop.title}"`, en: `Alternative: "${prop.title}"` },
          { it: summary.slice(0, 120), en: summary.slice(0, 120) },
          '/le-tue-gare?tab=community'
        );
      }

      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel voto dell\'alternativa.' });
    }
  });

  app.post('/api/community/proposals/:proposalId/alternatives/:altUserId/apply', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const proposalId = parseInt(req.params.proposalId, 10);
    const altUserId = parseInt(req.params.altUserId, 10);
    if (!Number.isInteger(proposalId) || !Number.isInteger(altUserId)) {
      return res.status(400).json({ error: 'Parametri non validi.' });
    }
    try {
      const { rows: propRows } = await pool.query('SELECT * FROM community_proposals WHERE id = $1 LIMIT 1', [proposalId]);
      if (propRows.length === 0) return res.status(404).json({ error: 'Proposta non trovata.' });
      const prop = propRows[0];

      if (Number(prop.creator_id) !== Number(req.user.id) && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Solo chi ha creato la proposta o l\'Admin può applicare un\'alternativa.' });
      }

      const { rows: altRows } = await pool.query(
        `SELECT pr.*, u.name AS alt_name, u.surname AS alt_surname
         FROM community_proposal_responses pr
         LEFT JOIN users u ON u.id = pr.user_id
         WHERE pr.proposal_id = $1 AND pr.user_id = $2 AND pr.response = 'alternative'
         LIMIT 1`,
        [proposalId, altUserId]
      );
      if (altRows.length === 0) return res.status(404).json({ error: 'Alternativa non trovata.' });
      const alt = altRows[0];

      const nextLocation = safeShortText(alt.alternative_location, 120) || prop.location;
      const nextDate = safeShortText(alt.alternative_date, 20) || prop.proposed_date;
      const nextTime = safeShortText(alt.alternative_time, 10) || prop.proposed_time || null;
      const nextNotes = safeShortText(alt.note, 250) || prop.notes || null;

      await pool.query(
        `UPDATE community_proposals
         SET location = $1, proposed_date = $2, proposed_time = $3, notes = $4
         WHERE id = $5`,
        [nextLocation, nextDate, nextTime, nextNotes, proposalId]
      );

      // Reset old responses & alternative votes so everyone confirms the updated proposal
      await pool.query('DELETE FROM community_proposal_alt_votes WHERE proposal_id = $1', [proposalId]);
      await pool.query('DELETE FROM community_proposal_responses WHERE proposal_id = $1', [proposalId]);

      // Automatically mark both the applier and the alternative proposer as accepted
      const autoAcceptIds = Array.from(new Set([Number(req.user.id), altUserId]));
      for (const uid of autoAcceptIds) {
        await pool.query(
          `INSERT INTO community_proposal_responses (proposal_id, user_id, response, updated_at)
           VALUES ($1, $2, 'accepted', CURRENT_TIMESTAMP)
           ON CONFLICT (proposal_id, user_id) DO UPDATE SET response = 'accepted', updated_at = CURRENT_TIMESTAMP`,
          [proposalId, uid]
        );
      }

      const userLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Organizzatore';
      const detail = [nextLocation, nextDate, nextTime].filter(Boolean).join(' · ');
      const summary = `${userLabel} ha aggiornato "${prop.title}" con l'alternativa: ${detail}. Confermate la vostra presenza!`;

      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'system', $3, $4)`,
        [prop.group_id, req.user.id, summary, JSON.stringify({ event: 'alternative_applied', proposalId, altUserId })]
      );

      // Push ONLY (no email, per user preference)
      const { rows: members } = await pool.query(
        "SELECT user_id FROM community_group_members WHERE group_id = $1 AND status = 'accepted' AND user_id <> $2",
        [prop.group_id, req.user.id]
      );
      const recipientIds = members.map((m: any) => Number(m.user_id));
      if (recipientIds.length > 0) {
        void sendPushNotification(
          recipientIds,
          { it: `Proposta aggiornata: "${prop.title}"`, en: `Proposal updated: "${prop.title}"` },
          { it: `${detail} — Conferma la tua presenza!`, en: `${detail} — Confirm your attendance!` },
          '/le-tue-gare?tab=community'
        );
      }

      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'applicazione dell\'alternativa.' });
    }
  });

  app.post('/api/community/proposals/:proposalId/launch-challenge', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const proposalId = parseInt(req.params.proposalId, 10);
    if (!Number.isInteger(proposalId)) return res.status(400).json({ error: 'ID proposta non valido.' });
    try {
      const { rows: propRows } = await pool.query('SELECT * FROM community_proposals WHERE id = $1 LIMIT 1', [proposalId]);
      if (propRows.length === 0) return res.status(404).json({ error: 'Proposta non trovata.' });
      const prop = propRows[0];

      const { rows: memCheck } = await pool.query(
        "SELECT 1 FROM community_group_members WHERE group_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1",
        [prop.group_id, req.user.id]
      );
      if (memCheck.length === 0 && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non fai parte di questo gruppo.' });
      }

      if (prop.linked_challenge_id) {
        return res.json({ challengeId: prop.linked_challenge_id, alreadyLaunched: true });
      }

      const { rows: acceptedRows } = await pool.query(
        `SELECT u.id, u.name, u.surname, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification
         FROM community_proposal_responses pr
         JOIN users u ON u.id = pr.user_id
         WHERE pr.proposal_id = $1 AND pr.response = 'accepted'
         ORDER BY u.surname, u.name`,
        [proposalId]
      );

      const disciplineNorm = normalizeDisciplineBackend(prop.discipline || 'Fossa Olimpica');
      const shootersPayload = acceptedRows.map((u: any) => {
        const categoryLabel = formatCategoryDisplay(resolveCategoryForDiscipline(u, disciplineNorm), 'N/D');
        return {
          id: u.id,
          name: `${u.surname || ''} ${u.name || ''}`.trim() || `Tiratore #${u.id}`,
          category: categoryLabel,
          qualification: u.qualification || '',
          scores: [],
          hit_misses: [],
        };
      });

      const challengeId = Math.random().toString(36).slice(2, 11);
      await pool.query(
        `INSERT INTO friendly_challenges (id, creator_id, name, discipline, location, group_by_category, shooters, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'ongoing')`,
        [challengeId, req.user.id, prop.title, disciplineNorm, prop.location || 'Campo Privato', false, JSON.stringify(shootersPayload)]
      );

      await pool.query(
        `UPDATE community_proposals SET linked_challenge_id = $1, status = 'launched' WHERE id = $2`,
        [challengeId, proposalId]
      );

      const userLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Tiratore';
      await pool.query(
        `INSERT INTO community_messages (group_id, sender_id, message_type, content, metadata)
         VALUES ($1, $2, 'system', $3, $4)`,
        [prop.group_id, req.user.id, `${userLabel} ha avviato la Sfida tra Amici "${prop.title}" con ${shootersPayload.length} partecipanti!`, JSON.stringify({ event: 'challenge_launched', challengeId })]
      );

      const otherIds = acceptedRows.map((u: any) => Number(u.id)).filter((id: number) => id !== Number(req.user.id));
      if (otherIds.length > 0) {
        void sendPushNotification(
          otherIds,
          { it: `Sfida avviata: ${prop.title}`, en: `Challenge started: ${prop.title}` },
          { it: `Apri "Sfide tra Amici" per seguire e inserire i punteggi live.`, en: `Open Friend Challenges to track live scores.` },
          '/le-tue-gare?tab=challenges'
        );
      }

      return res.json({ challengeId, alreadyLaunched: false, participantsCount: shootersPayload.length });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'avvio della sfida.' });
    }
  });

  // --- Direct Messages (1-a-1 Privacy-Safe) ---
  app.get('/api/community/direct-threads', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    try {
      const { rows } = await pool.query(
        `SELECT t.id, t.user_a_id, t.user_b_id, t.last_message_at,
                CASE WHEN t.user_a_id = $1 THEN t.user_b_id ELSE t.user_a_id END AS other_user_id,
                u.name AS other_name, u.surname AS other_surname, u.society AS other_society,
                (SELECT m.content FROM community_direct_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message,
                (SELECT m.sender_id FROM community_direct_messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_sender_id,
                (SELECT COUNT(*)::int FROM community_direct_messages m WHERE m.thread_id = t.id AND m.sender_id <> $1 AND m.is_read = false) AS unread_count
         FROM community_direct_threads t
         JOIN users u ON u.id = (CASE WHEN t.user_a_id = $1 THEN t.user_b_id ELSE t.user_a_id END)
         WHERE t.user_a_id = $1 OR t.user_b_id = $1
         ORDER BY t.last_message_at DESC`,
        [req.user.id]
      );
      return res.json(rows);
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento delle conversazioni.' });
    }
  });

  app.post('/api/community/direct-threads', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const targetUserId = parseInt(String(req.body?.targetUserId || ''), 10);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === Number(req.user.id)) {
      return res.status(400).json({ error: 'Seleziona un altro tiratore valido.' });
    }
    try {
      const { rows: targetRows } = await pool.query(
        `SELECT id, name, surname, society, COALESCE(allow_community_invites, true) AS allow_community_invites
         FROM users WHERE id = $1 AND role IN ('user', 'admin') AND COALESCE(status, 'active') <> 'suspended' LIMIT 1`,
        [targetUserId]
      );
      if (targetRows.length === 0) return res.status(404).json({ error: 'Tiratore non trovato.' });
      if (!targetRows[0].allow_community_invites) {
        return res.status(403).json({ error: 'Questo tiratore ha disattivato i messaggi diretti e gli inviti.' });
      }
      if (await isBlockedBetween(pool, req.user.id, targetUserId)) {
        return res.status(403).json({ error: 'Non è possibile avviare una conversazione con questo utente.' });
      }

      const a = Math.min(Number(req.user.id), targetUserId);
      const b = Math.max(Number(req.user.id), targetUserId);
      const { rows: existing } = await pool.query(
        'SELECT * FROM community_direct_threads WHERE user_a_id = $1 AND user_b_id = $2 LIMIT 1',
        [a, b]
      );
      if (existing.length > 0) {
        return res.json({ thread: existing[0], otherUser: targetRows[0] });
      }
      const { rows: created } = await pool.query(
        'INSERT INTO community_direct_threads (user_a_id, user_b_id) VALUES ($1, $2) RETURNING *',
        [a, b]
      );
      return res.status(201).json({ thread: created[0], otherUser: targetRows[0] });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nella creazione della conversazione.' });
    }
  });

  app.get('/api/community/direct-threads/:threadId/messages', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const threadId = parseInt(req.params.threadId, 10);
    if (!Number.isInteger(threadId) || threadId <= 0) return res.status(400).json({ error: 'ID conversazione non valido.' });
    try {
      const { rows: threadRows } = await pool.query(
        'SELECT * FROM community_direct_threads WHERE id = $1 LIMIT 1',
        [threadId]
      );
      if (threadRows.length === 0) return res.status(404).json({ error: 'Conversazione non trovata.' });
      const t = threadRows[0];
      if (Number(t.user_a_id) !== Number(req.user.id) && Number(t.user_b_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Non hai accesso a questa conversazione.' });
      }

      await pool.query(
        'UPDATE community_direct_messages SET is_read = true WHERE thread_id = $1 AND sender_id <> $2 AND is_read = false',
        [threadId, req.user.id]
      );

      const { rows: messages } = await pool.query(
        `SELECT * FROM (
           SELECT m.id, m.thread_id, m.sender_id, m.content, m.is_read, m.created_at,
                  u.name AS sender_name, u.surname AS sender_surname
           FROM community_direct_messages m
           LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.thread_id = $1
           ORDER BY m.id DESC
           LIMIT 100
         ) sub ORDER BY sub.id ASC`,
        [threadId]
      );

      return res.json({ messages });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel caricamento dei messaggi.' });
    }
  });

  app.post('/api/community/direct-threads/:threadId/messages', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const threadId = parseInt(req.params.threadId, 10);
    if (!Number.isInteger(threadId) || threadId <= 0) return res.status(400).json({ error: 'ID conversazione non valido.' });
    try {
      const { rows: threadRows } = await pool.query(
        'SELECT * FROM community_direct_threads WHERE id = $1 LIMIT 1',
        [threadId]
      );
      if (threadRows.length === 0) return res.status(404).json({ error: 'Conversazione non trovata.' });
      const t = threadRows[0];
      if (Number(t.user_a_id) !== Number(req.user.id) && Number(t.user_b_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Non hai accesso a questa conversazione.' });
      }
      const otherUserId = Number(t.user_a_id) === Number(req.user.id) ? Number(t.user_b_id) : Number(t.user_a_id);
      if (await isBlockedBetween(pool, req.user.id, otherUserId)) {
        return res.status(403).json({ error: 'Non puoi inviare messaggi a questo utente.' });
      }

      const config = await getCommunityConfig(pool);
      const content = safeShortText(req.body?.content, config.maxMessageLength);
      if (!content) return res.status(400).json({ error: 'Scrivi un messaggio.' });

      const todaySent = await countTodayMessages(pool, req.user.id);
      if (todaySent >= config.maxMessagesPerDay && req.user.role !== 'admin') {
        return res.status(429).json({ error: `Hai raggiunto il limite giornaliero di ${config.maxMessagesPerDay} messaggi.` });
      }

      const { rows: inserted } = await pool.query(
        `INSERT INTO community_direct_messages (thread_id, sender_id, content)
         VALUES ($1, $2, $3)
         RETURNING id, thread_id, sender_id, content, is_read, created_at`,
        [threadId, req.user.id, content]
      );

      // Decide if an essential email should be sent (ONLY if never sent or > 12h since last email for this thread)
      const lastEmailMs = t.last_email_at ? new Date(t.last_email_at).getTime() : 0;
      const shouldSendEmail = config.emailOnDirectMessage && (!lastEmailMs || (Date.now() - lastEmailMs) > 12 * 60 * 60 * 1000);

      await pool.query(
        shouldSendEmail
          ? 'UPDATE community_direct_threads SET last_message_at = CURRENT_TIMESTAMP, last_email_at = CURRENT_TIMESTAMP WHERE id = $1'
          : 'UPDATE community_direct_threads SET last_message_at = CURRENT_TIMESTAMP WHERE id = $1',
        [threadId]
      );

      const senderLabel = `${req.user.name || ''} ${req.user.surname || ''}`.trim() || 'Un tiratore';
      void sendPushNotification(
        [otherUserId],
        { it: `Messaggio da ${senderLabel}`, en: `Message from ${senderLabel}` },
        { it: content.slice(0, 120), en: content.slice(0, 120) },
        '/le-tue-gare?tab=community'
      );

      if (shouldSendEmail) {
        void sendEssentialEmailToUsers(
          [otherUserId],
          `Nuovo messaggio da ${senderLabel} - Clay Performance`,
          `${senderLabel} ti ha scritto su Clay Performance`,
          `Hai ricevuto un messaggio privato in app (il tuo indirizzo email non viene mai mostrato al mittente): "${content.slice(0, 160)}${content.length > 160 ? '…' : ''}"`,
          'Rispondi in app',
          req.get('host')
        );
      }

      return res.status(201).json({
        message: {
          ...inserted[0],
          sender_name: req.user.name,
          sender_surname: req.user.surname,
        },
        todayMessagesSent: todaySent + 1,
      });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'invio del messaggio diretto.' });
    }
  });

  app.delete('/api/community/direct-threads/:threadId/messages/:messageId', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const threadId = parseInt(req.params.threadId, 10);
    const messageId = parseInt(req.params.messageId, 10);
    if (!Number.isInteger(threadId) || threadId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
      return res.status(400).json({ error: 'Parametri non validi.' });
    }
    try {
      const { rows: threadRows } = await pool.query(
        'SELECT user_a_id, user_b_id FROM community_direct_threads WHERE id = $1 LIMIT 1',
        [threadId]
      );
      if (threadRows.length === 0) return res.status(404).json({ error: 'Conversazione non trovata.' });
      const t = threadRows[0];
      const isParticipant = Number(t.user_a_id) === Number(req.user.id) || Number(t.user_b_id) === Number(req.user.id);
      const isAdmin = req.user.role === 'admin';
      if (!isParticipant && !isAdmin) {
        return res.status(403).json({ error: 'Non hai accesso a questa conversazione.' });
      }
      const { rows: msgRows } = await pool.query(
        'SELECT id, sender_id FROM community_direct_messages WHERE id = $1 AND thread_id = $2 LIMIT 1',
        [messageId, threadId]
      );
      if (msgRows.length === 0) return res.status(404).json({ error: 'Messaggio non trovato.' });
      if (Number(msgRows[0].sender_id) !== Number(req.user.id) && !isAdmin) {
        return res.status(403).json({ error: 'Puoi eliminare solo i tuoi messaggi.' });
      }
      await pool.query('DELETE FROM community_direct_messages WHERE id = $1 AND thread_id = $2', [messageId, threadId]);
      await pool.query(
        `UPDATE community_direct_threads
         SET last_message_at = COALESCE((SELECT MAX(created_at) FROM community_direct_messages WHERE thread_id = $1), created_at)
         WHERE id = $1`,
        [threadId]
      );
      return res.json({ success: true, deletedId: messageId });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'eliminazione del messaggio diretto.' });
    }
  });

  app.delete('/api/community/direct-threads/:threadId', authenticateToken, requireCommunityAccess, async (req: any, res: Response) => {
    const threadId = parseInt(req.params.threadId, 10);
    if (!Number.isInteger(threadId) || threadId <= 0) {
      return res.status(400).json({ error: 'ID conversazione non valido.' });
    }
    try {
      const { rows: threadRows } = await pool.query(
        'SELECT user_a_id, user_b_id FROM community_direct_threads WHERE id = $1 LIMIT 1',
        [threadId]
      );
      if (threadRows.length === 0) return res.status(404).json({ error: 'Conversazione non trovata.' });
      const t = threadRows[0];
      const isParticipant = Number(t.user_a_id) === Number(req.user.id) || Number(t.user_b_id) === Number(req.user.id);
      if (!isParticipant && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Non hai accesso a questa conversazione.' });
      }
      await pool.query('DELETE FROM community_direct_messages WHERE thread_id = $1', [threadId]);
      await pool.query('DELETE FROM community_direct_threads WHERE id = $1', [threadId]);
      return res.json({ success: true, deletedThreadId: threadId });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'eliminazione della conversazione.' });
    }
  });

  // --- Blocks & Reports ---
  app.post('/api/community/blocks', authenticateToken, async (req: any, res: Response) => {
    const blockedId = parseInt(String(req.body?.blockedId || ''), 10);
    if (!Number.isInteger(blockedId) || blockedId <= 0 || blockedId === Number(req.user.id)) {
      return res.status(400).json({ error: 'Utente non valido.' });
    }
    try {
      await pool.query(
        'INSERT INTO community_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, blockedId]
      );
      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nel blocco utente.' });
    }
  });

  app.delete('/api/community/blocks/:blockedId', authenticateToken, async (req: any, res: Response) => {
    const blockedId = parseInt(req.params.blockedId, 10);
    if (!Number.isInteger(blockedId) || blockedId <= 0) return res.status(400).json({ error: 'ID non valido.' });
    try {
      await pool.query('DELETE FROM community_blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.user.id, blockedId]);
      return res.json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nello sblocco utente.' });
    }
  });

  app.post('/api/community/reports', authenticateToken, requireCommunityAccess, communityWriteLimiter, async (req: any, res: Response) => {
    const targetUserId = req.body?.targetUserId ? parseInt(String(req.body.targetUserId), 10) : null;
    const groupId = req.body?.groupId ? parseInt(String(req.body.groupId), 10) : null;
    const messageId = req.body?.messageId ? parseInt(String(req.body.messageId), 10) : null;
    const reason = safeShortText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ error: 'Indica brevemente il motivo della segnalazione.' });
    try {
      await pool.query(
        `INSERT INTO community_reports (reporter_id, target_user_id, group_id, message_id, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [req.user.id, targetUserId, groupId, messageId, reason]
      );
      const { rows: admins } = await pool.query("SELECT id FROM users WHERE role = 'admin'");
      const adminIds = admins.map((a: any) => Number(a.id));
      if (adminIds.length > 0) {
        void sendPushNotification(
          adminIds,
          { it: 'Nuova segnalazione Community', en: 'New Community report' },
          { it: `Motivo: ${reason.slice(0, 100)}`, en: `Reason: ${reason.slice(0, 100)}` },
          '/le-tue-gare?tab=community'
        );
      }
      return res.status(201).json({ success: true });
    } catch (_err: any) {
      return res.status(500).json({ error: 'Errore nell\'invio della segnalazione.' });
    }
  });
}
