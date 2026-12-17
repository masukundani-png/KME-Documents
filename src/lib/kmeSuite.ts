/**
 * KME suite hub: shared sign-in and shared data for every KME app.
 *
 * All KME apps are served from the same origin (masukundani-png.github.io), so they share
 * browser storage. This file is copied verbatim into each app; keep the copies identical.
 *
 * - Session: one sign-in (key `kme-suite:session`) is valid in every app.
 * - Data: each app publishes a summary of its own records to a domain (`crm`, `projects`,
 *   `hr`, `books`) and any app can read the others. KME BI reads all of them.
 *
 * This is demo infrastructure: data stays in this browser and nothing is sent anywhere.
 * To go live, replace the bodies of signIn/publish/read with Supabase calls; callers keep working.
 */

export interface SuiteUser {
  email: string
  name: string
  role: string
}

export interface DemoAccount extends SuiteUser {
  password: string
}

/** Fictional demo accounts, shown on every sign-in screen. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: 'owner@kme.app', password: 'demo1234', name: 'Naledi Owner', role: 'Owner' },
  { email: 'manager@kme.app', password: 'demo1234', name: 'Sipho Manager', role: 'Manager' },
]

export interface SuiteApp {
  key: 'crm' | 'projects' | 'hr' | 'bi' | 'books' | 'inventory' | 'procurement' | 'support' | 'payroll' | 'documents'
  name: string
  short: string
  href: string
}

export const SUITE_APPS: SuiteApp[] = [
  { key: 'crm', name: 'CRM', short: 'Sales and customers', href: '/CRM/' },
  { key: 'projects', name: 'KME Projects', short: 'Projects and tasks', href: '/KMEP/' },
  { key: 'hr', name: 'KME HR', short: 'People and leave', href: '/peopleman-hr/' },
  { key: 'inventory', name: 'KME Inventory', short: 'Stock and loans', href: '/laptop-loans/' },
  { key: 'procurement', name: 'KME Procurement', short: 'Suppliers and purchase orders', href: '/KME-Procurement/' },
  { key: 'support', name: 'KME Support', short: 'Tickets and complaints', href: '/KME-Support/' },
  { key: 'payroll', name: 'KME Payroll', short: 'Pay runs and payslips', href: '/KME-Payroll/' },
  { key: 'documents', name: 'KME Documents', short: 'Files, versions and approval', href: '/KME-Documents/' },
  { key: 'books', name: 'Accounting', short: 'Income, tax and books', href: '/salary-expense-calculator/' },
  { key: 'bi', name: 'KME BI', short: 'Executive intelligence', href: '/KMEBI/' },
]

export type Domain = 'crm' | 'projects' | 'hr' | 'books' | 'inventory' | 'procurement' | 'support' | 'payroll' | 'documents'

export interface Envelope<T> {
  data: T
  updatedAt: number
  source: string
}

const SESSION_KEY = 'kme-suite:session'
const DATA_PREFIX = 'kme-suite:data:'
const SESSION_EVENT = 'kme-suite:session-change'
const DATA_EVENT = 'kme-suite:data-change'

const safe = <T,>(raw: string | null): T | null => {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

// ---- Sign-in ----------------------------------------------------------------

export function getUser(): SuiteUser | null {
  const u = safe<SuiteUser>(localStorage.getItem(SESSION_KEY))
  return u && typeof u.email === 'string' ? u : null
}

function setUser(u: SuiteUser): SuiteUser {
  localStorage.setItem(SESSION_KEY, JSON.stringify(u))
  window.dispatchEvent(new Event(SESSION_EVENT))
  return u
}

/** Checks a demo account. Returns the user, or null when the email or password is wrong. */
export function signIn(email: string, password: string): SuiteUser | null {
  const a = DEMO_ACCOUNTS.find((x) => x.email === email.trim().toLowerCase() && x.password === password)
  return a ? setUser({ email: a.email, name: a.name, role: a.role }) : null
}

/** One-click demo sign-in (the first demo account). */
export function signInDemo(): SuiteUser {
  const { password: _p, ...u } = DEMO_ACCOUNTS[0]
  void _p
  return setUser(u)
}

export function signOut(): void {
  localStorage.removeItem(SESSION_KEY)
  window.dispatchEvent(new Event(SESSION_EVENT))
}

// ---- Shared data ------------------------------------------------------------

/** Publishes this app's summary for a domain so the other apps can use it. */
export function publish<T>(domain: Domain, data: T, source: string): void {
  const env: Envelope<T> = { data, updatedAt: Date.now(), source }
  try {
    localStorage.setItem(DATA_PREFIX + domain, JSON.stringify(env))
    window.dispatchEvent(new Event(DATA_EVENT))
  } catch {
    /* storage full or blocked: the app keeps working without sharing */
  }
}

export function read<T>(domain: Domain): Envelope<T> | null {
  return safe<Envelope<T>>(localStorage.getItem(DATA_PREFIX + domain))
}

/** Calls cb when the sign-in changes (here, or in another tab or app). Safe to use from code that publishes. */
export function onSessionChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === SESSION_KEY) cb()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(SESSION_EVENT, cb)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(SESSION_EVENT, cb)
  }
}

/** Calls cb when any shared domain is published (here, or in another tab or app). Do not publish from cb. */
export function onDataChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key && e.key.startsWith(DATA_PREFIX)) cb()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(DATA_EVENT, cb)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(DATA_EVENT, cb)
  }
}

// ---- Shapes shared between apps ---------------------------------------------

export interface SharedDeal {
  id: string
  account: string
  dealName: string
  owner: string
  stage: 'Lead' | 'Qualified' | 'Proposal' | 'Negotiation' | 'Closed Won' | 'Closed Lost'
  value: number
  probability: number
  expectedClose: string
}
export interface CrmShare {
  deals: SharedDeal[]
  companies: number
  contacts: number
}

export interface SharedProject {
  id: string
  code: string
  name: string
  manager: string
  progressPct: number
  taskCount: number
  doneCount: number
  points: number
  donePoints: number
  nextTask: string
  teamSize: number
  status: 'nominal' | 'warning' | 'critical'
  dueDate: string
}
export interface ProjectsShare {
  items: SharedProject[]
}

export interface SharedDepartment {
  department: string
  headcount: number
  onLeave: number
  openRequisitions: number
  monthlyPayroll: number
  lead: string
}
export interface SharedRequisition {
  id: string
  role: string
  department: string
  daysOpen: number
}
export interface HrShare {
  departments: SharedDepartment[]
  requisitions: SharedRequisition[]
  pendingLeave: number
}

export interface BooksShare {
  /** Annual figures from the accounting app, in the currency shown by that app. */
  currency: string
  income: number
  expenses: number
  tax: number
  netSurplus: number
}

export interface SharedStockItem {
  id: string
  sku: string
  name: string
  category: string
  warehouse: string
  onHand: number
  /** Units currently out on loan or otherwise held back. */
  reserved: number
  reorderPoint: number
  unitCost: number
  /** Units on open purchase orders. */
  incomingPoUnits: number
}
export interface InventoryShare {
  items: SharedStockItem[]
}

export interface SharedPurchaseOrder {
  id: string
  number: string
  supplier: string
  status: 'Issued' | 'Part received' | 'Received' | 'Cancelled'
  total: number
  issuedOn: string
  /** Payment due date. */
  dueOn: string
  /** Paid orders stop counting as payables. */
  paid: boolean
}
/** Goods received against a purchase order. Inventory applies each receipt once, by id. */
export interface SharedReceipt {
  id: string
  orderNumber: string
  sku: string
  qty: number
  receivedAt: string
}
export interface ProcurementShare {
  orders: SharedPurchaseOrder[]
  receipts: SharedReceipt[]
  pendingApprovals: number
}

export interface SharedTicket {
  id: string
  number: string
  customer: string
  kind: 'Ticket' | 'Complaint' | 'Service request'
  priority: 'Low' | 'Normal' | 'High' | 'Urgent'
  status: 'Open' | 'In progress' | 'Waiting on customer' | 'Resolved' | 'Closed'
  createdAt: string
  /** SLA deadline for a first resolution. */
  dueAt: string
  resolvedAt?: string
}
export interface SupportShare {
  tickets: SharedTicket[]
}

/** One monthly pay run, totals only. Individual salaries and payslips are never shared. */
export interface SharedPayRun {
  id: string
  /** Month the run pays for, YYYY-MM. */
  period: string
  status: 'Draft' | 'Approved' | 'Paid'
  headcount: number
  gross: number
  net: number
  /** Income tax withheld for the tax authority. */
  paye: number
  /** Gross plus employer contributions. */
  employerCost: number
  paidOn?: string
}
export interface PayrollShare {
  runs: SharedPayRun[]
}

/** Document metadata only. File contents and confidential documents are never shared. */
export interface SharedDocument {
  id: string
  title: string
  category: string
  status: 'Draft' | 'In review' | 'Approved' | 'Archived'
  version: number
  updatedAt: string
  /** Date a review is due, YYYY-MM-DD. */
  reviewBy?: string
  /** Reference to a record in another app, such as a PO number. */
  linkedTo?: string
}
export interface DocumentsShare {
  documents: SharedDocument[]
}
