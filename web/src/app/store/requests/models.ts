export type RequestStatus =
  'Draft' | 'Submitted' | 'InReview' | 'Approved' | 'Rejected' | 'Cancelled';
export type RequestPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type SortField = 'submittedAt' | 'createdAt' | 'amount' | 'dueAt' | 'reference' | 'priority';

export interface RequestSummary {
  id: number;
  reference: string;
  typeCode: string;
  titleAr: string;
  titleEn: string;
  status: RequestStatus;
  priority: RequestPriority;
  amount: number | null;
  createdAt: string;
  submittedAt: string | null;
  dueAt: string | null;
  decidedAt: string | null;
  requesterNameAr: string;
  requesterNameEn: string;
  assigneeNameAr: string | null;
  assigneeNameEn: string | null;
}

export interface RequestItem {
  id: number;
  descriptionAr: string;
  descriptionEn: string;
  quantity: number;
  unitPrice: number;
}

export interface Attachment {
  id: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface TimelineEvent {
  id: number;
  type: string;
  actorNameAr: string;
  actorNameEn: string;
  noteAr: string | null;
  noteEn: string | null;
  createdAt: string;
}

export interface RequestDetail extends Omit<RequestSummary, 'amount'> {
  descriptionAr: string;
  descriptionEn: string;
  amount: number | null;
  decisionComment: string | null;
  items: RequestItem[];
  attachments: Attachment[];
  events: TimelineEvent[];
}

export interface PagedRequests {
  items: RequestSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface StatusCount {
  status: RequestStatus;
  count: number;
}

export interface RequestQuery {
  page: number;
  pageSize: number;
  sort: string;
  status: RequestStatus[];
  type: string[];
  priority: RequestPriority[];
  q: string;
  from: string | null;
  to: string | null;
  mine: boolean;
}

export const DEFAULT_QUERY: RequestQuery = {
  page: 1,
  pageSize: 10,
  sort: 'submittedAt:desc',
  status: [],
  type: [],
  priority: [],
  q: '',
  from: null,
  to: null,
  mine: false,
};

export interface CreateRequestPayload {
  typeCode: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  priority: RequestPriority;
  amount: number | null;
  items: { descriptionAr: string; descriptionEn: string; quantity: number; unitPrice: number }[];
  submit: boolean;
}

export interface DashboardSummary {
  total: number;
  open: number;
  awaitingDecision: number;
  decidedToday: number;
  breachingSla: number;
  avgDecisionHours: number;
  byStatus: StatusCount[];
  byPriority: StatusCount[];
}

export interface ThroughputPoint {
  date: string;
  created: number;
  decided: number;
}

export interface RequestTypeMeta {
  code: string;
  nameAr: string;
  nameEn: string;
  requiresAmount: boolean;
  requiresItems: boolean;
  descriptionAr: string;
  descriptionEn: string;
}
