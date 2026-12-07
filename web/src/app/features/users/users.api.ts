import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient, QueryValue } from '../../core/api/api-client';

export type UserRole = 'Requester' | 'Officer' | 'Admin';

export interface UserRow {
  id: number;
  email: string;
  fullNameAr: string;
  fullNameEn: string;
  role: UserRole;
  isActive: boolean;
}

export interface UserCounts {
  total: number;
  active: number;
  requesters: number;
  officers: number;
  admins: number;
}

export interface UsersPage {
  items: UserRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  counts: UserCounts;
  viewerRole: UserRole;
}

export interface UsersQuery {
  search?: string;
  role?: string;
  status?: string;
  sort?: string;
  dir?: string;
  page?: number;
}

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly api = inject(ApiClient);

  list(query: UsersQuery): Observable<UsersPage> {
    const params: Record<string, QueryValue> = {
      search: query.search ?? '',
      role: query.role ?? '',
      status: query.status ?? '',
      sort: query.sort ?? 'name',
      dir: query.dir ?? 'asc',
      page: query.page ?? 1,
      pageSize: 20,
    };
    return this.api.get<UsersPage>('/api/users', { params });
  }

  setRole(id: number, role: UserRole): Observable<UserRow> {
    return this.api.patch<UserRow>(`/api/users/${id}/role`, { role });
  }

  setStatus(id: number, isActive: boolean): Observable<UserRow> {
    return this.api.patch<UserRow>(`/api/users/${id}/status`, { isActive });
  }
}
