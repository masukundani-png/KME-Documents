export type Status = 'Draft' | 'In review' | 'Approved' | 'Archived';
export const CATEGORIES = ['Contract', 'Policy', 'Invoice', 'HR', 'Report', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];
/** Largest file accepted. Demo files live in browser storage, which is small. */
export const MAX_FILE_BYTES = 500_000;
/** With a Supabase project, files go to server storage instead, which allows larger files. */
export const MAX_LIVE_FILE_BYTES = 10_000_000;

export interface Version {
  number: number;
  by: string;
  at: string;
  note: string;
  /** Pasted or typed text, when the version is a note rather than a file. */
  text?: string;
  /** File name, with the file itself as a data URL. */
  fileName?: string;
  dataUrl?: string;
  /** Where the file sits in server storage (live mode). */
  storagePath?: string;
  size: number;
}

export interface AuditEvent {
  at: string;
  by: string;
  action: string;
}

export interface Doc {
  id: string;
  title: string;
  category: Category;
  owner: string;
  tags: string[];
  status: Status;
  /** Confidential documents are visible to the Owner only. */
  confidential: boolean;
  /** YYYY-MM-DD when the document should next be reviewed. */
  reviewBy?: string;
  /** Reference to a record in another app, such as a purchase order number. */
  linkedTo?: string;
  versions: Version[];
  audit: AuditEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface Db {
  docs: Doc[];
  seq: number;
}
export interface Actor {
  name: string;
  role: 'Owner' | 'Manager';
}
export type View = 'overview' | 'library';
