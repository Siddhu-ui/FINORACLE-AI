/**
 * FinOracle AI — Self-Contained FastAPI REST & Auth Client
 * Zero external database dependencies. Uses local FastAPI JWT persisted in localStorage.
 */
import {
  clearPrivateCache,
  dedupeRequest,
  invalidateCachePrefix,
  readCache,
  writeCache,
} from '@/services/dataCache';
import type {
  Budget,
  BudgetFormData,
  ChatMessage,
  ChatSession,
  DashboardData,
  FinancialGoal,
  GoalFormData,
  PaginatedResponse,
  Scenario,
  StatementImportResponse,
  StatementParseResult,
  Transaction,
  TransactionFormData,
  UserProfile,
} from '@/types';

const TOKEN_STORAGE_KEY = 'finoracle_auth_token';

// Always clear any legacy demo user key on module load
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('finoracle_demo_user');
  } catch {
    // ignore storage access issues
  }
}

const RAW_API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  '/api'
).replace(/\/$/, '');

export const API_BASE = RAW_API_BASE.endsWith('/api') ? RAW_API_BASE : `${RAW_API_BASE}/api`;
export const HEALTH_URL =
  RAW_API_BASE === '/api' ? '/api/health' : `${RAW_API_BASE.replace(/\/api$/, '')}/health`;

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    clearPrivateCache();
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.removeItem('finoracle_demo_user');
  } catch {
    // ignore
  }
}

export function clearAuthToken(): void {
  try {
    clearPrivateCache();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem('finoracle_demo_user');
  } catch {
    // ignore
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { requireAuth?: boolean } = {}
): Promise<T> {
  const { requireAuth = true, headers: extraHeaders, ...rest } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((extraHeaders as Record<string, string>) || {}),
  };

  const token = getAuthToken();
  if (requireAuth) {
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else {
      throw new Error('Please sign in to access FinOracle AI.');
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      `Unable to reach the FinOracle AI backend at ${API_BASE}. Ensure FastAPI is running on port 8000.`
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    let parsedJson = false;
    try {
      const errBody = await response.json();
      parsedJson = true;
      if (typeof errBody?.detail === 'string' && errBody.detail.trim()) {
        detail = errBody.detail;
      } else if (Array.isArray(errBody?.detail) && errBody.detail.length > 0) {
        detail = errBody.detail
          .map((item: { loc?: unknown[]; msg?: string }) => {
            const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : '';
            return field ? `${String(field)}: ${item.msg || 'Invalid value'}` : item.msg || 'Invalid input';
          })
          .join('; ');
      } else if (typeof errBody?.message === 'string' && errBody.message.trim()) {
        detail = errBody.message;
      }
    } catch {
      if (response.status >= 500) {
        detail =
          'Unable to reach the FinOracle AI backend on port 8000. Ensure FastAPI is running (`uvicorn backend.main:app --port 8000`).';
      }
    }
    if (!parsedJson && response.status === 502) {
      detail = 'Unable to reach the FinOracle AI backend on port 8000. Ensure FastAPI is running.';
    }
    if (response.status === 401 && requireAuth) {
      clearAuthToken();
    }
    throw new Error(detail);
  }

  return response.json() as Promise<T>;
}

// ============================================================
// Auth API
// ============================================================
export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export const authApi = {
  register: (payload: { full_name: string; email: string; password: string }) =>
    apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      requireAuth: false,
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      requireAuth: false,
    }),

  me: () => apiRequest<{ user: UserProfile }>('/auth/me'),

  completeOnboarding: (payload: {
    occupation: string;
    income_mode: string;
    income_value: number;
    income_type?: string;
    currency: string;
    primary_goal?: string;
  }) =>
    apiRequest<{ user: UserProfile; onboarding_completed: boolean }>('/auth/onboarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePassword: (newPassword: string) =>
    apiRequest<{ updated: boolean }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ new_password: newPassword }),
    }),
};

// ============================================================
// Profile Service
// ============================================================
export const profileService = {
  getCached(): UserProfile | null {
    return readCache<UserProfile>(getAuthToken(), 'profile');
  },

  async get(): Promise<UserProfile | null> {
    const token = getAuthToken();
    if (!token) return null;
    try {
      return await dedupeRequest(token, 'profile', async () => {
        const prof = await apiRequest<UserProfile>('/profile');
        writeCache(token, 'profile', prof);
        return prof;
      });
    } catch {
      return null;
    }
  },

  async upsert(profile: Partial<UserProfile>): Promise<UserProfile> {
    const updated = await apiRequest<UserProfile>('/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    writeCache(getAuthToken(), 'profile', updated);
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('ai:insights');
    return updated;
  },
};

// ============================================================
// Transaction Service
// ============================================================
function buildTransactionListQuery(params?: {
  page?: number;
  per_page?: number;
  type?: string;
  category?: string;
  start_date?: string;
  end_date?: string;
  search?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}): string {
  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.per_page) query.set('per_page', String(params.per_page));
  if (params?.type) query.set('type', params.type);
  if (params?.category) query.set('category', params.category);
  if (params?.start_date) query.set('start_date', params.start_date);
  if (params?.end_date) query.set('end_date', params.end_date);
  if (params?.search) query.set('search', params.search);
  if (params?.sort_by) query.set('sort_by', params.sort_by);
  if (params?.sort_order) query.set('sort_order', params.sort_order);
  return query.toString();
}

export const transactionService = {
  getCachedList(params?: {
    page?: number;
    per_page?: number;
    type?: string;
    category?: string;
    start_date?: string;
    end_date?: string;
    search?: string;
    sort_by?: string;
    sort_order?: 'asc' | 'desc';
  }): PaginatedResponse<Transaction> | null {
    const qs = buildTransactionListQuery(params);
    return readCache<PaginatedResponse<Transaction>>(getAuthToken(), `tx:list:${qs}`);
  },

  async list(
    params?: {
      page?: number;
      per_page?: number;
      type?: string;
      category?: string;
      start_date?: string;
      end_date?: string;
      search?: string;
      sort_by?: string;
      sort_order?: 'asc' | 'desc';
    },
    options?: { signal?: AbortSignal }
  ): Promise<PaginatedResponse<Transaction>> {
    const token = getAuthToken();
    const qs = buildTransactionListQuery(params);
    const cacheKey = `tx:list:${qs}`;
    const fetcher = async () => {
      const res = await apiRequest<PaginatedResponse<Transaction>>(
        `/transactions${qs ? `?${qs}` : ''}`,
        { signal: options?.signal }
      );
      writeCache(token, cacheKey, res);
      return res;
    };
    // When caller passes an AbortSignal, run directly so cancellation affects only that caller
    if (options?.signal) {
      return fetcher();
    }
    return dedupeRequest(token, cacheKey, fetcher);
  },

  async create(transaction: TransactionFormData): Promise<Transaction> {
    const created = await apiRequest<Transaction>('/transactions', {
      method: 'POST',
      body: JSON.stringify(transaction),
    });
    invalidateCachePrefix('tx:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('ai:insights');
    invalidateCachePrefix('sample_status');
    return created;
  },

  async update(id: string, transaction: Partial<TransactionFormData>): Promise<Transaction> {
    const updated = await apiRequest<Transaction>(`/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(transaction),
    });
    invalidateCachePrefix('tx:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('ai:insights');
    invalidateCachePrefix('ml_preds:');
    return updated;
  },

  async delete(id: string): Promise<void> {
    await apiRequest(`/transactions/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('tx:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('ai:insights');
    invalidateCachePrefix('sample_status');
  },

  async bulkCreate(transactions: TransactionFormData[]): Promise<Transaction[]> {
    const res = await apiRequest<{ data: Transaction[] }>('/transactions/bulk', {
      method: 'POST',
      body: JSON.stringify({ transactions }),
    });
    invalidateCachePrefix('tx:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('ai:insights');
    invalidateCachePrefix('sample_status');
    return res.data;
  },

  async parseStatement(file: File, password?: string): Promise<StatementParseResult> {
    const token = getAuthToken();
    if (!token) {
      throw new Error('Please sign in to upload a transaction statement.');
    }
    const formData = new FormData();
    formData.append('file', file);
    if (password && password.trim()) {
      formData.append('password', password.trim());
    }
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/transactions/parse-statement`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });
    } catch {
      throw new Error(
        `Unable to reach the FinOracle AI backend at ${API_BASE}. Ensure FastAPI is running on port 8000.`
      );
    }
    if (!response.ok) {
      let detail = `Statement parsing failed (${response.status})`;
      try {
        const errBody = await response.json();
        if (typeof errBody?.detail === 'string' && errBody.detail.trim()) {
          detail = errBody.detail;
        }
      } catch {
        // keep default message
      }
      throw new Error(detail);
    }
    return response.json() as Promise<StatementParseResult>;
  },

  async importStatement(payload: {
    transactions: TransactionFormData[];
    replace_existing?: boolean;
    clear_sample_data?: boolean;
    create_budget?: boolean;
    budget?: BudgetFormData | null;
    update_income_baseline?: boolean;
  }): Promise<StatementImportResponse> {
    const res = await apiRequest<StatementImportResponse>('/transactions/import-statement', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateCachePrefix();
    return res;
  },

  async resetAll(clearBudgets = true): Promise<{
    reset: boolean;
    transactions_removed: number;
    corrections_removed: number;
    budgets_removed: number;
  }> {
    const res = await apiRequest<{
      reset: boolean;
      transactions_removed: number;
      corrections_removed: number;
      budgets_removed: number;
    }>(`/transactions/reset?clear_budgets=${clearBudgets ? 'true' : 'false'}`, {
      method: 'DELETE',
    });
    invalidateCachePrefix();
    return res;
  },

  async getSummary(startDate: string, endDate: string) {
    const token = getAuthToken();
    const qs = new URLSearchParams({ start_date: startDate, end_date: endDate }).toString();
    const cacheKey = `tx:summary:${startDate}:${endDate}`;
    return dedupeRequest(token, cacheKey, async () => {
      const res = await apiRequest<{
        income: number;
        expenses: number;
        savings: number;
        spendingByCategory: { category: string; amount: number; color: string }[];
      }>(`/transactions/summary?${qs}`);
      writeCache(token, cacheKey, res);
      return res;
    });
  },
};

// ============================================================
// Budget Service
// ============================================================
export const budgetService = {
  getCachedList(): Budget[] | null {
    return readCache<Budget[]>(getAuthToken(), 'budgets:list');
  },

  async list(): Promise<Budget[]> {
    const token = getAuthToken();
    return dedupeRequest(token, 'budgets:list', async () => {
      const res = await apiRequest<Budget[]>('/budgets');
      writeCache(token, 'budgets:list', res);
      return res;
    });
  },

  async getForMonth(month: string): Promise<Budget | null> {
    const all = await budgetService.list();
    return all.find((b) => b.month === month) || null;
  },

  async create(budget: BudgetFormData): Promise<Budget> {
    const created = await apiRequest<Budget>('/budgets', {
      method: 'POST',
      body: JSON.stringify(budget),
    });
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
    return created;
  },

  async update(id: string, budget: Partial<BudgetFormData>): Promise<void> {
    await apiRequest(`/budgets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(budget),
    });
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
  },

  async delete(id: string): Promise<void> {
    await apiRequest(`/budgets/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('budgets:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
  },
};

// ============================================================
// Goal Service
// ============================================================
export const goalService = {
  getCachedList(): FinancialGoal[] | null {
    return readCache<FinancialGoal[]>(getAuthToken(), 'goals:list');
  },

  async list(): Promise<FinancialGoal[]> {
    const token = getAuthToken();
    return dedupeRequest(token, 'goals:list', async () => {
      const res = await apiRequest<FinancialGoal[]>('/goals');
      writeCache(token, 'goals:list', res);
      return res;
    });
  },

  async create(goal: GoalFormData): Promise<FinancialGoal> {
    const res = await apiRequest<FinancialGoal>('/goals', {
      method: 'POST',
      body: JSON.stringify(goal),
    });
    invalidateCachePrefix('goals:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
    return res;
  },

  async update(id: string, goal: Partial<GoalFormData & { status: string }>): Promise<FinancialGoal> {
    const res = await apiRequest<FinancialGoal>(`/goals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(goal),
    });
    invalidateCachePrefix('goals:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
    return res;
  },

  async addContribution(goalId: string, amount: number): Promise<FinancialGoal> {
    const res = await apiRequest<FinancialGoal>(`/goals/${goalId}/contribute`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
    invalidateCachePrefix('goals:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
    return res;
  },

  async delete(id: string): Promise<void> {
    await apiRequest(`/goals/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('goals:');
    invalidateCachePrefix('dashboard:');
    invalidateCachePrefix('ai:insights');
  },
};

export interface SavedLoan {
  id: string;
  user_id: string;
  name: string;
  principal: number;
  interest_rate: number;
  tenure_months: number;
  emi: number;
  created_at: string;
}

export const loanService = {
  getCachedList(): SavedLoan[] | null {
    return readCache<SavedLoan[]>(getAuthToken(), 'loans:list');
  },

  async list(): Promise<SavedLoan[]> {
    const token = getAuthToken();
    return dedupeRequest(token, 'loans:list', async () => {
      const res = await apiRequest<SavedLoan[]>('/loans');
      writeCache(token, 'loans:list', res);
      return res;
    });
  },

  async create(payload: {
    name: string;
    principal: number;
    interest_rate: number;
    tenure_months: number;
    emi: number;
  }): Promise<SavedLoan> {
    const res = await apiRequest<SavedLoan>('/loans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    invalidateCachePrefix('loans:');
    return res;
  },

  async delete(id: string): Promise<void> {
    await apiRequest(`/loans/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('loans:');
  },
};

// ============================================================
// Scenario Service
// ============================================================
export const scenarioService = {
  getCachedList(): Scenario[] | null {
    return readCache<Scenario[]>(getAuthToken(), 'scenarios:list');
  },

  async list(): Promise<Scenario[]> {
    const token = getAuthToken();
    return dedupeRequest(token, 'scenarios:list', async () => {
      const res = await apiRequest<Scenario[]>('/scenarios');
      writeCache(token, 'scenarios:list', res);
      return res;
    });
  },

  async create(scenario: {
    name: string;
    description?: string;
    baseline: object;
    modified: object;
    impact: object;
  }): Promise<Scenario> {
    const res = await apiRequest<Scenario>('/scenarios', {
      method: 'POST',
      body: JSON.stringify(scenario),
    });
    invalidateCachePrefix('scenarios:');
    return res;
  },

  async delete(id: string): Promise<void> {
    await apiRequest(`/scenarios/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('scenarios:');
  },
};

// ============================================================
// Chat Session Service (local session index + FastAPI AI Copilot)
// ============================================================
export const chatService = {
  async listSessions(): Promise<ChatSession[]> {
    const raw = localStorage.getItem('finoracle_chat_sessions');
    if (!raw) return [];
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  },

  async createSession(title: string): Promise<ChatSession> {
    const sessions = await chatService.listSessions();
    const newSession: ChatSession = {
      id: `session-${Date.now()}`,
      user_id: 'authenticated',
      title,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    localStorage.setItem('finoracle_chat_sessions', JSON.stringify([newSession, ...sessions]));
    return newSession;
  },

  async getMessages(sessionId: string): Promise<ChatMessage[]> {
    const raw = localStorage.getItem(`finoracle_msgs_${sessionId}`);
    return raw ? JSON.parse(raw) : [];
  },

  async deleteSession(id: string): Promise<void> {
    const sessions = await chatService.listSessions();
    localStorage.setItem(
      'finoracle_chat_sessions',
      JSON.stringify(sessions.filter((s) => s.id !== id))
    );
  },
};

// ============================================================
// Dashboard Service (FastAPI SQLite Deterministic Aggregation)
// ============================================================
export const dashboardService = {
  getCached(startDate?: string, endDate?: string): DashboardData | null {
    const key = `dashboard:${startDate || 'default'}:${endDate || 'default'}`;
    return readCache<DashboardData>(getAuthToken(), key);
  },

  async getData(startDate?: string, endDate?: string): Promise<DashboardData> {
    const token = getAuthToken();
    const key = `dashboard:${startDate || 'default'}:${endDate || 'default'}`;
    return dedupeRequest(token, key, async () => {
      const query = new URLSearchParams();
      if (startDate) query.set('start_date', startDate);
      if (endDate) query.set('end_date', endDate);
      const qs = query.toString();
      const res = await apiRequest<DashboardData>(`/dashboard${qs ? `?${qs}` : ''}`);
      writeCache(token, key, res);
      return res;
    });
  },
};

// ============================================================
// Sample Indian Ledger Service (explicitly tagged demo data)
// ============================================================
export interface SampleDataStatus {
  total_count: number;
  sample_count: number;
  real_count: number;
  can_load_sample: boolean;
}

export const sampleDataService = {
  getCachedStatus: () => readCache<SampleDataStatus>(getAuthToken(), 'sample_status'),
  status: async () => {
    const token = getAuthToken();
    return dedupeRequest(token, 'sample_status', async () => {
      const res = await apiRequest<SampleDataStatus>('/sample-data/status');
      writeCache(token, 'sample_status', res);
      return res;
    });
  },
  load: async () => {
    const res = await apiRequest<{ loaded: boolean; transactions_created: number; message: string }>(
      '/sample-data/load',
      { method: 'POST' }
    );
    invalidateCachePrefix();
    return res;
  },
  clear: async () => {
    const res = await apiRequest<{ cleared: boolean; transactions_removed: number }>('/sample-data', {
      method: 'DELETE',
    });
    invalidateCachePrefix();
    return res;
  },
};
