// Cliente único para hablar con el backend actual. No inventa endpoints:
// cada función de abajo corresponde 1:1 a una ruta que ya existe en el portal.

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Options = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

function irAlLogin() {
  location.href = '/auth/login';
}

export async function api<T = any>(url: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, credentials: 'same-origin', signal: opts.signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.', 0);
  }

  // Algunas rutas protegidas redirigen al login cuando la sesión expiró.
  if (res.redirected && new URL(res.url).pathname.startsWith('/auth/login')) {
    irAlLogin();
    throw new ApiError('Tu sesión terminó. Inicia sesión de nuevo.', 401);
  }

  const esJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = esJson ? await res.json().catch(() => null) : null;

  if (res.status === 401) {
    irAlLogin();
    throw new ApiError('Tu sesión terminó. Inicia sesión de nuevo.', 401);
  }
  if (!res.ok || (data && data.success === false)) {
    throw new ApiError(data?.error || data?.message || `El servidor respondió con un error (${res.status}).`, res.status);
  }
  return data as T;
}

/** Subida con progreso (XHR), para las imágenes de tooltip del panel de administración. */
export function uploadForm<T = any>(url: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError('No hay conexión con el servidor.', 0));
    xhr.onload = () => {
      const data = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300 && data?.success !== false) resolve(data);
      else reject(new ApiError(data?.error || data?.message || `Error ${xhr.status}`, xhr.status));
    };
    xhr.send(form);
  });
}

export function mensajeDe(e: unknown): string {
  if (e instanceof Error) return e.message;
  return 'Ocurrió un error inesperado.';
}

/* ----------------------------- Tipos del backend ----------------------------- */

export type Item = {
  entry: number;
  name: string;
  category: string | null;
  icon_url?: string | null;
  tooltip_image?: string | null;
  token_cost: number;
  times: number;
  stars: number | string;
  total_ratings: number;
  estado?: number | string;
};

export type ItemCharacter = { guid: number; name: string; race: number; class: number; level: number };
export type ServiceCharacter = ItemCharacter & { gender: number; online: number; money: number };

export type Service = {
  id: number;
  name: string;
  description: string | null;
  token_cost: number;
  service_type: string;
  category: string | null;
  at_login_flag?: number | null;
  gold_amount?: number | null;
  level_amount?: number | null;
  required_level?: number | null;
  max_level?: number | null;
  times?: number;
};

export type AccountInfo = {
  username: string;
  /** Vacío si la cuenta aún no tiene correo. */
  email: string;
  online: string;
  joindate: string;
  last_ip: string;
  expansion: string;
  os: string;
  totaltime: string;
  mutetime: string;
  mutereason: string;
  muteby: string;
};

/** Historial de Mi cuenta: objetos y servicios juntos. */
export type Purchase = {
  kind: 'item' | 'service';
  id: number;
  name: string;
  character_name: string;
  /** null en las compras de objetos anteriores al historial: su precio no se guardaba. */
  price_paid: number | null;
  /** failed: el servidor del juego no confirmó la entrega y un GM debe revisarla. */
  status: 'pending' | 'completed' | 'cancelled' | 'failed';
  created_at: string;
};
/** more: hay compras más antiguas que no se incluyen. */
export type PurchaseHistory = { purchases: Purchase[]; more: boolean };

/** automatic: se entrega al instante al comprar (el personaje debe estar desconectado).
 *  secondary: profesión secundaria (Cocina, Primeros auxilios, Pesca); no cuenta para el límite de 2.
 *  tokenCost: precio propio de la profesión; null = el precio del servicio. */
export type Profession = { key: string; name: string; automatic: boolean; secondary: boolean; tokenCost: number | null };

export type ProfessionPurchaseStatus = 'pending' | 'completed' | 'cancelled';
export type ProfessionPurchase = {
  id: number;
  accountId: number;
  account_name: string;
  character_guid: number;
  character_name: string;
  profession_name: string;
  price_paid: number;
  status: ProfessionPurchaseStatus;
  handled_by: string | null;
  completed_at: string | null;
  created_at: string;
};

/** Solicitudes de "Olvidé mi contraseña". */
export type PasswordRequestStatus = 'pending' | 'reset' | 'discarded';
export type PasswordRequest = {
  id: number;
  accountId: number;
  /** null si la cuenta ya no existe. */
  account_name: string | null;
  email: string;
  registered_email: string | null;
  email_match: boolean;
  /** Cuenta que la tienda usa para SOAP: no se reinicia desde el panel. */
  is_soap: boolean;
  /** Cuenta GM o ID 1: no se reinicia desde el panel. */
  is_protected: boolean;
  status: PasswordRequestStatus;
  /** Clave temporal; null cuando el jugador ya la cambió. */
  new_password: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
};

/** Tokens desde Administración. */
export type TokenAccount = { accountId: number; username: string; tokens: number };
export type TokenLogEntry = {
  id: number;
  accountId: number;
  /** null si la cuenta ya no existe. */
  account_name: string | null;
  /** Positivo: se dieron. Negativo: se quitaron. */
  amount: number;
  /** Saldo que quedó en la cuenta. */
  balance: number;
  reason: string;
  handled_by: string;
  created_at: string;
};

/** Ranking PVP: clase y raza llegan como texto en español (así las guarda el script del juego). */
export type RankPlayer = {
  guid: number;
  name: string;
  level: number;
  className: string;
  raceName: string;
  /** 0 masculino, 1 femenino. Reservado para los íconos de raza. */
  gender: 0 | 1;
  won: number;
  lost: number;
  position: number;
};
export type RankPlayerDetail = RankPlayer & { rivals: number };
export type RankRival = { guid: number; name: string; className: string | null; times: number };
export type RankRivalsPage = { page: number; pages: number; total: number; rivals: RankRival[] };

/** Muertes totales (BG y mundo abierto): mismos datos de jugador que el ranking de duelos, con muertes dadas y recibidas. */
export type KillPlayer = Omit<RankPlayer, 'won' | 'lost'> & { kills: number; deaths: number };
export type KillPlayerDetail = KillPlayer & { rivals: number };

/** Arenas: tablas oficiales de AzerothCore. Raza y clase llegan como id (se traducen con lib/wow). */
export type ArenaType = 2 | 3 | 5;
export type ArenaRecord = { games: number; wins: number };
export type ArenaMember = {
  guid: number;
  name: string;
  race: number;
  class: number;
  gender: 0 | 1;
  level: number;
  captain: boolean;
  personalRating: number;
  /** MMR de la modalidad del equipo; null si el personaje aún no tiene registro. */
  mmr: number | null;
  maxMmr: number | null;
  season: ArenaRecord;
  week: ArenaRecord;
};
export type ArenaTeam = {
  id: number;
  name: string;
  type: ArenaType;
  rating: number;
  captainGuid: number;
  season: ArenaRecord;
  week: ArenaRecord;
  /** Colores del estandarte en #rrggbb. */
  colors: { background: string; emblem: string; border: string };
  /** Puesto en vivo por rating; null si el equipo no ha jugado esta temporada. */
  position: number | null;
  /** Promedio del MMR de los integrantes. */
  mmr: number | null;
  members: ArenaMember[];
};

/** PVP Rankings: qué periodo mostrar. 'actual' = temporada del mes en curso; un número = una temporada pasada. */
export type RankPeriod = 'actual' | 'historico' | number;
/** Filtros de los rankings. Arenas solo usa la facción. */
export type RankFilters = { faction?: 'alianza' | 'horda' | null; classId?: number | null; raceId?: number | null };
export type RankQuery = RankFilters & { period?: RankPeriod };
export type Season = { id: number; name: string };
export type SeasonList = { current: Season | null; past: Season[] };

/** Actividad reciente: a = quien mató o ganó el duelo; b = la víctima o el perdedor. */
export type ActivityPlayer = { guid: number; name: string; classId: number; className: string | null };
export type ActivityEvent = { kind: 'muerte' | 'duelo'; id: string; ago: number; a: ActivityPlayer; b: ActivityPlayer };

/** Ficha unificada. a/b = ganados/perdidos en duelos, asesinatos/muertes en muertes totales. */
export type PvpStanding = { position: number; a: number; b: number } | null;
export type PvpBlock = { historic: PvpStanding; season: PvpStanding; rivals: number };
export type PvpProfile = {
  /** classId/raceId 0 si no se conocen; entonces className/raceName traen el texto guardado por el ranking. */
  player: { guid: number; name: string; level: number; gender: 0 | 1; classId: number; raceId: number; className: string | null; raceName: string | null };
  season: Season | null;
  duels: PvpBlock;
  kills: PvpBlock;
  arenas: ArenaTeam[];
};

/** ?period=...&faction=...&class=...&race=... (solo lo que venga). */
function rankParams(o: RankQuery = {}) {
  const p = new URLSearchParams();
  if (o.period !== undefined) p.set('period', String(o.period));
  if (o.faction) p.set('faction', o.faction);
  if (o.classId) p.set('class', String(o.classId));
  if (o.raceId) p.set('race', String(o.raceId));
  const s = p.toString();
  return s ? '&' + s : '';
}

/* ------------------------------- Endpoints ------------------------------- */

export const endpoints = {
  user: () => api<{ username: string }>('/api/user'),
  tokens: () => api<{ tokens: number }>('/api/items/user/tokens').then((r) => Number(r.tokens) || 0),
  isAdmin: () => api<{ isAdmin: boolean }>('/api/admin/check').then((r) => !!r.isAdmin).catch(() => false),

  items: () => api<{ items: Item[] }>('/api/items/all?limit=1000').then((r) => r.items || []),
  validateItem: (characterGuid: number, itemEntry: number, characterName: string) =>
    api<{ itemCost: number; itemName: string; currentTokens: number; characterName: string }>('/api/purchase/validate', {
      body: { characterGuid, itemEntry, characterName },
    }),
  confirmItem: (characterGuid: number, itemEntry: number, characterName: string, rating: number) =>
    api<{ newBalance: number; averageRating: string; message: string; uncertain?: boolean }>('/api/purchase/confirm', {
      body: { characterGuid, itemEntry, characterName, rating },
    }),

  services: () => api<{ services: Service[] }>('/api/services/all').then((r) => r.services || []),
  serviceCharacters: () => api<{ characters: ServiceCharacter[] }>('/api/services/characters').then((r) => r.characters || []),
  /** profession: solo para "Comprar profesión" (service_type 'spell'). */
  validateService: (characterGuid: number, serviceId: number, profession?: string) =>
    api('/api/services/validate', { body: { characterGuid, serviceId, profession } }),
  purchaseService: (characterGuid: number, serviceId: number, characterName: string, profession?: string) =>
    api<{ newBalance: number; message?: string; serviceName: string; serviceCost?: number; pending?: boolean; uncertain?: boolean }>('/api/services/purchase', {
      body: { characterGuid, serviceId, characterName, profession },
    }),
  professions: () => api<{ professions: Profession[] }>('/api/services/professions').then((r) => r.professions || []),

  purchases: () => api<PurchaseHistory>('/api/account/purchases'),
  accountInfo: () => api<{ account: AccountInfo }>('/api/account/info').then((r) => r.account),
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) =>
    api<{ message: string }>('/api/account/change-password', { body: { currentPassword, newPassword, confirmPassword } }),
  saveEmail: (currentPassword: string, email: string) => api<{ email: string }>('/api/account/email', { body: { currentPassword, email } }),

  rankings: (top: 10 | 50, o?: RankQuery) => api<{ players: RankPlayer[] }>(`/api/rankings?top=${top}${rankParams(o)}`).then((r) => r.players || []),
  rankingSearch: (q: string, o?: RankQuery) => api<{ players: RankPlayer[] }>(`/api/rankings/search?q=${encodeURIComponent(q)}${rankParams(o)}`).then((r) => r.players || []),
  rankingPlayer: (guid: number) => api<{ player: RankPlayerDetail }>(`/api/rankings/player/${guid}`).then((r) => r.player),
  /** side 'won': a quién ha derrotado más veces. side 'lost': quién lo ha derrotado más veces. */
  rankingRivals: (guid: number, side: 'won' | 'lost', page: number) =>
    api<RankRivalsPage>(`/api/rankings/player/${guid}/rivals?side=${side}&page=${page}`),

  kills: (top: 10 | 50, o?: RankQuery) => api<{ players: KillPlayer[] }>(`/api/kills?top=${top}${rankParams(o)}`).then((r) => r.players || []),
  killSearch: (q: string, o?: RankQuery) => api<{ players: KillPlayer[] }>(`/api/kills/search?q=${encodeURIComponent(q)}${rankParams(o)}`).then((r) => r.players || []),
  killPlayer: (guid: number) => api<{ player: KillPlayerDetail }>(`/api/kills/player/${guid}`).then((r) => r.player),
  /** side 'kills': a quién ha matado más veces. side 'deaths': quién lo ha matado más veces. */
  killRivals: (guid: number, side: 'kills' | 'deaths', page: number) =>
    api<RankRivalsPage>(`/api/kills/player/${guid}/rivals?side=${side}&page=${page}`),

  arena: (type: ArenaType, top: 10 | 30, faction?: RankFilters['faction']) =>
    api<{ teams: ArenaTeam[] }>(`/api/arena?type=${type}&top=${top}${rankParams({ faction })}`).then((r) => r.teams || []),
  /** Busca en todas las modalidades, por nombre de equipo o de integrante. Incluye equipos sin partidos. */
  arenaSearch: (q: string) => api<{ teams: ArenaTeam[] }>(`/api/arena/search?q=${encodeURIComponent(q)}`).then((r) => r.teams || []),
  /** Equipos de los personajes de la cuenta con sesión. */
  arenaMine: () => api<{ teams: ArenaTeam[] }>('/api/arena/mine').then((r) => r.teams || []),
  arenaTeam: (id: number) => api<{ team: ArenaTeam }>(`/api/arena/team/${id}`).then((r) => r.team),

  pvpSeasons: () => api<SeasonList>('/api/pvp/seasons'),
  pvpActivity: () => api<{ events: ActivityEvent[] }>('/api/pvp/activity').then((r) => r.events || []),
  /** Ficha unificada: Duelos, Muertes totales y Arenas del mismo personaje. */
  pvpPlayer: (guid: number) => api<PvpProfile>(`/api/pvp/player/${guid}`),

  forgotPassword: (username: string, email: string) => api('/auth/forgot-password', { body: { username, email } }),
  register: (username: string, email: string, password: string, confirmPassword: string) =>
    api<{ message: string }>('/auth/register', { body: { username, email, password, confirmPassword } }),

  admin: {
    items: () => api<{ items: Item[] }>('/api/admin/items').then((r) => r.items || []),
    save: (form: FormData, onProgress?: (p: number) => void) => uploadForm<{ message: string }>('/api/admin/items/with-image', form, onProgress),
    deactivate: (entry: number) => api(`/api/admin/items/${entry}`, { method: 'DELETE' }),
    reactivate: (entry: number) => api(`/api/admin/items/${entry}/reactivate`, { method: 'PUT' }),
    removeTooltip: (entry: number) => api(`/api/admin/items/${entry}/remove-tooltip`, { method: 'DELETE' }),
    professionPurchases: (status: ProfessionPurchaseStatus) =>
      api<{ purchases: ProfessionPurchase[] }>(`/api/admin/profession-purchases?status=${status}`).then((r) => r.purchases || []),
    deliverProfession: (id: number) => api<{ message: string }>(`/api/admin/profession-purchases/${id}/deliver`, { method: 'POST' }),
    cancelProfession: (id: number) => api<{ message: string }>(`/api/admin/profession-purchases/${id}/cancel`, { method: 'POST' }),
    passwordRequestCount: () => api<{ pending: number }>('/api/admin/password-requests/count').then((r) => r.pending),
    passwordRequests: (status: PasswordRequestStatus) =>
      api<{ requests: PasswordRequest[] }>(`/api/admin/password-requests?status=${status}`).then((r) => r.requests || []),
    resetPassword: (id: number) => api<{ message: string }>(`/api/admin/password-requests/${id}/reset`, { method: 'POST' }),
    discardPasswordRequest: (id: number) => api<{ message: string }>(`/api/admin/password-requests/${id}/discard`, { method: 'POST' }),
    tokenAccounts: (q: string) => api<{ accounts: TokenAccount[] }>(`/api/admin/tokens/accounts?q=${encodeURIComponent(q)}`).then((r) => r.accounts || []),
    /** Sin cuenta: los movimientos de todas. */
    tokenLog: (accountId?: number) =>
      api<{ entries: TokenLogEntry[] }>(`/api/admin/tokens/log${accountId ? `?account=${accountId}` : ''}`).then((r) => r.entries || []),
    adjustTokens: (accountId: number, action: 'add' | 'remove', amount: number, reason: string) =>
      api<{ tokens: number; message: string }>('/api/admin/tokens/adjust', { body: { accountId, action, amount, reason } }),
  },
};
