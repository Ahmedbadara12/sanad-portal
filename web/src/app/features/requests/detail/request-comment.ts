export interface RequestComment {
  id: number;
  requestId: number;
  parentId: number | null;
  authorId: number;
  authorNameAr: string;
  authorNameEn: string;
  authorRole: string;
  body: string;
  createdAt: string;
  canDelete: boolean;
}
