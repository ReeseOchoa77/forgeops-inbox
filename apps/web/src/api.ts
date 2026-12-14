import type { JobMatchRunnablePolicyId } from '@forgeops/shared/jobs/job-match-policy-registry'

const BASE = (import.meta.env.VITE_API_URL ?? '') + '/api/v1'

/** API error that preserves status/code/cause for SCHEMA_DRIFT diagnosis. */
export class ApiRequestError extends Error {
  readonly status: number
  readonly code?: string
  readonly causePayload?: unknown
  readonly stage?: string
  readonly errorName?: string

  constructor(input: {
    message: string
    status: number
    code?: string
    cause?: unknown
    stage?: string
    errorName?: string
  }) {
    super(input.message)
    this.name = 'ApiRequestError'
    this.status = input.status
    if (input.code !== undefined) this.code = input.code
    if (input.cause !== undefined) this.causePayload = input.cause
    if (input.stage !== undefined) this.stage = input.stage
    if (input.errorName !== undefined) this.errorName = input.errorName
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string> ?? {})
  };

  if (options?.body) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
  }

  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ message: res.statusText }))) as {
      message?: string
      error?: string
      code?: string
      cause?: unknown
      stage?: string
      name?: string
    }
    throw new ApiRequestError({
      message: body.message ?? body.error ?? `Request failed: ${res.status}`,
      status: res.status,
      ...(body.code ? { code: body.code } : {}),
      ...(body.cause !== undefined ? { cause: body.cause } : {}),
      ...(body.stage ? { stage: body.stage } : {}),
      ...(body.name ? { errorName: body.name } : {}),
    })
  }
  return res.json() as Promise<T>;
}

export interface SessionResponse {
  authenticated: boolean;
  accessRevoked?: boolean;
  microsoftAuthAvailable?: boolean;
  user: { id: string; email: string; name: string | null; avatarUrl: string | null; isPlatformAdmin?: boolean; platformRole?: string } | null;
  memberships: Array<{
    id: string;
    role: string;
    workspaceRole: string;
    pinnedInboxConnectionId?: string | null;
    workspace: { id: string; name: string; slug: string };
  }>;
}

/** ForgeOps-managed compose draft (not Gmail/Outlook synced). */
export interface ComposeDraftSummary {
  id: string
  inboxConnectionId: string
  fromEmail: string
  fromDisplayName: string | null
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  snippet: string
  businessTypeKey: string
  hasAttachments: boolean
  attachmentCount: number
  updatedAt: string
  createdAt: string
}

export interface ComposeDraftDetail extends ComposeDraftSummary {
  bodyHtml: string
  existingAttachmentIds: string[]
  existingAttachments: Array<{
    id: string
    filename: string
    sizeBytes: number
    mimeType: string
  }>
  draftAttachments: Array<{
    id: string
    filename: string
    sizeBytes: number
    mimeType: string
  }>
}

export type AiControlSubsystemState = {
  enabled: boolean
  productionModelId: string
}

export type AiControlConfigPayload = {
  configVersion: number
  subsystems: Record<string, AiControlSubsystemState>
  updatedAt: string | null
  updatedByUserId: string | null
}

export type AiControlCenterDto = {
  config: AiControlConfigPayload
  definitions: Array<{
    id: string
    name: string
    description: string
    dependencies: string[]
    disableBehavior: string
    models: Array<{
      id: string
      displayName: string
      description: string
      status: 'production' | 'experimental' | 'retired'
      selectable: boolean
    }>
  }>
}

export type AuthorizationStatus =
  | 'REQUIRED'
  | 'CONNECTED'
  | 'REAUTHORIZATION_REQUIRED';

export interface InboxConnectionCapabilities {
  emailIngestion: boolean;
  directProviderAccess: boolean;
  attachmentIngestion: boolean;
  emailSending: boolean;
}

export interface ConnectionSummary {
  id: string
  provider: string
  email: string
  displayName: string | null
  status: string
  connectedAt: string | null
  lastSyncedAt: string | null
  lastProcessedAt?: string | null
  lastReceivedAt?: string | null
  lastSyncError?: string | null
  ingestionSource?: 'NATIVE' | 'N8N' | 'SHADOW'
  nativeListeningEnabled?: boolean
  listenIncoming?: boolean
  listenSent?: boolean
  excludeJunk?: boolean
  excludeTrash?: boolean
  /** Derived OAuth capability — never token material. */
  authorizationStatus: AuthorizationStatus
  capabilities: InboxConnectionCapabilities
  counts: { messages: number; threads: number }
}

export interface MailboxListenerSettings {
  connectionId: string
  email: string
  provider: string
  status: string
  ingestionSource: 'NATIVE' | 'N8N' | 'SHADOW'
  processingMode: 'NATIVE' | 'N8N' | 'SHADOW'
  shadowSupported: boolean
  nativeListeningEnabled: boolean
  deleteFromProviderOnDelete: boolean
  providerSupportsDeleteFromProvider: boolean
  listener: {
    listenIncoming: boolean
    listenSent: boolean
    excludeJunk: boolean
    excludeTrash: boolean
    deleteFromProviderOnDelete: boolean
  }
  activity: {
    lastSyncedAt: string | null
    lastReceivedAt: string | null
    lastProcessedAt: string | null
    lastError: string | null
  }
}

export interface MailboxHistoricalImportStatus {
  id: string
  workspaceId: string
  inboxConnectionId: string
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | string
  requestedLimit: number
  sinceDate: string | null
  processedCount: number
  importedCount: number
  duplicateCount: number
  businessCount: number
  personalCount: number
  failedCount: number
  errorMessage: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EmailContactSuggestion {
  name: string | null;
  email: string;
  organization: string | null;
  source: 'CONTACT' | 'CUSTOMER' | 'VENDOR' | 'MEMBER' | 'EMAIL_HISTORY';
}

export interface Classification {
  id: string;
  businessCategory: string | null;
  emailType: string;
  priority: string | null;
  summary: string | null;
  confidence: number;
  requiresReview: boolean;
  reviewStatus: string;
  containsActionRequest: boolean;
  businessTypeKey: string | null;
  businessTypeConfidence: number | null;
  /** Legacy weighted or new flags+cumulative evidence JSON from n8n. */
  classificationEvidence: Record<string, unknown> | null;
  routingHints?: Record<string, unknown> | null;
}

export interface TaskUserLite {
  id: string;
  name: string | null;
  email: string;
}

export interface TaskSummary {
  id: string;
  title: string;
  summary: string | null;
  description?: string | null;
  assigneeGuess: string | null;
  assigneeUserId?: string | null;
  requesterUserId?: string | null;
  source?: 'EMAIL' | 'MANUAL';
  dueAt: string | null;
  priority: string;
  status: string;
  confidence: number;
  requiresReview: boolean;
  reviewStatus: string;
  isPinned?: boolean;
  createdAt: string;
  /** Canonical timeline date (email date for email-sourced tasks). */
  sourceDate?: string;
  jobId?: string | null;
  assignee?: TaskUserLite | null;
  requester?: TaskUserLite | null;
}

export interface MessageJobSummary {
  id: string;
  jobNumber: string | null;
  name: string;
  status: string;
}

export interface MessageSummary {
  id: string;
  providerMessageId: string;
  providerThreadId: string;
  subject: string | null;
  snippet: string | null;
  senderName: string | null;
  senderEmail: string;
  receivedAt: string | null;
  sentAt: string;
  priority: string | null;
  itemStatus: string;
  isRead: boolean;
  isImportant: boolean;
  isSpam: boolean;
  isTrashed: boolean;
  isPinned?: boolean;
  hasAttachments?: boolean;
  mailboxCategory: 'BUSINESS' | 'PERSONAL' | 'SPAM' | 'TRASH';
  previousCategory?: 'BUSINESS' | 'PERSONAL' | 'SPAM' | 'TRASH' | null;
  /** Owning mailbox — present on All Mailboxes list rows. */
  inboxConnectionId?: string;
  classification: Classification | null;
  taskCandidate: TaskSummary | null;
  job?: MessageJobSummary | null;
  suggestedJob?: MessageJobSummary | null;
  /** Inbox sync, Import Previous Emails, or project-folder analysis. */
  emailOrigin?: 'INBOX' | 'HISTORICAL_IMPORT' | 'PROJECT_FOLDER';
  jobAssignmentSource?: string | null;
  jobAssignmentIsManual?: boolean;
  jobMatchConfidence?: number | null;
  classificationStatus?: 'PENDING' | 'PROCESSING' | 'CLASSIFIED' | 'FAILED' | null;
  classificationLastAttemptAt?: string | null;
  classificationAttemptCount?: number;
  classificationError?: string | null;
}

export interface Participant { name: string | null; email: string; role: string }

export interface AttachmentMeta {
  attachmentId: string | null;
  contentId: string | null;
  filename: string | null;
  inline: boolean;
  mimeType: string | null;
  size: number | null;
}

export interface ThreadMessage {
  id: string;
  providerMessageId: string;
  providerThreadId: string;
  subject: string | null;
  senderName: string | null;
  senderEmail: string;
  toAddresses: Array<{ name: string | null; email: string }>;
  ccAddresses: Array<{ name: string | null; email: string }>;
  bccAddresses: Array<{ name: string | null; email: string }>;
  replyToAddresses: Array<{ name: string | null; email: string }>;
  snippet: string | null;
  bodyText: string | null;
  bodyHtml: string | null;
  bodyTruncated?: boolean;
  labelIds: string[];
  hasAttachments: boolean;
  attachmentMetadata: AttachmentMeta[];
  sentAt: string;
  receivedAt: string | null;
  priority: string | null;
  itemStatus: string;
  mailboxCategory?: string | null;
  previousCategory?: string | null;
  jobAssignmentSource?: string | null;
  jobAssignmentIsManual?: boolean;
  jobMatchConfidence?: number | null;
  job?: { id: string; jobNumber: string; name: string; status: string } | null;
  suggestedJob?: MessageJobSummary | null;
  classification: Classification | null;
  taskCandidate: TaskSummary | null;
}

export interface ThreadDetail {
  thread: { id: string; providerThreadId: string; subject: string | null; normalizedSubject: string | null; messageCount: number };
  messages: ThreadMessage[];
}

export interface MessageDetail {
  message: {
    id: string;
    providerMessageId: string;
    providerThreadId: string;
    subject: string | null;
    senderName: string | null;
    senderEmail: string;
    toAddresses: Array<{ name: string | null; email: string }>;
    ccAddresses: Array<{ name: string | null; email: string }>;
    bodyText: string | null;
    bodyHtml: string | null;
    sentAt: string;
    receivedAt: string | null;
    priority: string | null;
    itemStatus: string;
    hasAttachments: boolean;
    attachmentMetadata: AttachmentMeta[];
    labelIds: string[];
    mailboxCategory: 'BUSINESS' | 'PERSONAL' | 'SPAM' | 'TRASH';
    previousCategory?: 'BUSINESS' | 'PERSONAL' | 'SPAM' | 'TRASH' | null;
  };
  thread: { id: string; providerThreadId: string; subject: string | null; normalizedSubject: string | null; messageCount: number };
  normalizedEmail: {
    cleanTextBody: string | null;
    sender: Participant;
    recipients: Participant[];
    labelHints: string[];
    categoryHints: string[];
    senderDomain: string | null;
  } | null;
  classification: Classification | null;
  taskCandidate: TaskSummary | null;
  job?: MessageJobSummary | null;
  jobAssignmentSource?: string | null;
  jobAssignmentIsManual?: boolean;
  jobMatchConfidence?: number | null;
}

export interface ReviewItem {
  message: MessageSummary;
  reviewReasons: string[];
}

export interface SubtypeValidationSampleItem {
  classificationId: string;
  messageId: string;
  inboxConnectionId: string;
  subject: string | null;
  senderEmail: string;
  senderName: string | null;
  date: string | null;
}

export interface BlindSubtypePacket {
  classificationId: string;
  subject: string;
  currentMessage: string;
  thread: Array<{ senderEmail: string; subject: string; snippet: string }>;
  attachmentNames: string[];
  sender: { name: string; email: string; domain: string };
  job: { name: string; jobNumber: string } | null;
}

export interface SubtypeVerificationResult {
  correctionId: string;
  action: 'confirm' | 'change' | 'blind' | 'ambiguous';
  humanLabel: string | null;
  ambiguous: boolean;
  ambiguityReason: string | null;
  productionSubtype: string | null;
  matchesProduction: boolean | null;
  confidence: number | null;
  competingType: string | null;
  evidence: string[];
  classifierVersion: string | null;
  classificationUnchanged?: boolean;
}

export interface SubtypeShadowCase {
  classificationId: string;
  expected: string;
  predicted: string;
  confidence: number;
  competingType: string | null;
  evidence: string[];
  classifierVersion: string;
  inputChars: number;
  subject: string;
  currentExcerpt: string;
  threadExcerpts: string[];
  attachmentNames: string[];
}

export interface SubtypeShadowScore {
  total: number;
  correct: number;
  incorrect: number;
  accuracy: number | null;
  perSubtype: Array<{
    subtype: string;
    sampleCount: number;
    predictedCount: number;
    correct: number;
    precision: number | null;
    recall: number | null;
  }>;
  bands: Array<{ band: 'HIGH' | 'MEDIUM' | 'LOW'; sampleCount: number; correct: number; accuracy: number | null }>;
  confusion: Array<{ expected: string; predicted: string; count: number }>;
  competing: { wrongPrimary: number; expectedWasCompeting: number; percentage: number | null };
  otherBusiness: {
    predicted: number;
    expected: number;
    predictedAndCorrect: number;
    whenPredictedHumanExpected: Array<{ subtype: string; count: number }>;
  };
  input: { modelCalls: number; averageInputChars: number | null; totalInputChars: number };
  reviewed: number;
  humanLabeled: number;
  humanAmbiguous: number;
}

export interface ClassificationAuditItem {
  classificationId: string;
  messageId: string;
  inboxConnectionId: string;
  mailboxEmail: string | null;
  date: string;
  senderName: string | null;
  senderEmail: string;
  subject: string | null;
  snippet: string | null;
  predictedCategory: string;
  finalCategory: string;
  businessTypeKey?: string | null;
  priority?: string | null;
  job?: { id: string; jobNumber: string | null; name: string } | null;
  confidence: number;
  reviewStatus: string;
  historyStatus?: 'AUTO' | 'CONFIRMED' | 'CORRECTED' | 'DISMISSED';
  /** @deprecated alias of historyStatus — never NEEDS_REVIEW */
  auditStatus: 'AUTO' | 'CONFIRMED' | 'CORRECTED' | 'DISMISSED' | string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ClassificationInspection {
  classification: {
    id: string;
    messageId: string;
    mailboxCategory: string | null;
    businessTypeKey: string | null;
    businessTypeConfidence: number | null;
    priority: string | null;
    confidence: number;
    containsActionRequest: boolean;
    summary: string | null;
    modelName: string | null;
    modelVersion: string | null;
    reviewStatus: string;
    historyStatus: 'AUTO' | 'CONFIRMED' | 'CORRECTED' | 'DISMISSED';
    createdAt: string;
    processedAt: string | null;
  };
  decision: {
    rule: string | null;
    title: string | null;
    summary: string | null;
    category: 'BUSINESS' | 'PERSONAL' | null;
    format: string | null;
    cumulative: {
      contentPoints: number | null;
      subjectPoints: number | null;
      jobPoints: number | null;
      senderAdjustment: number | null;
      total: number | null;
      threshold: number | null;
    } | null;
  } | null;
  signals: Array<{
    key: string;
    label: string;
    direction: 'BUSINESS' | 'PERSONAL' | null;
    probabilityPct: number | null;
    strongFlag: boolean | null;
    points: number | null;
    explanation: string | null;
    includedInDecision: boolean;
    status: string | null;
    cumulativeAdjustment: number | null;
  }>;
  priorityDecision: {
    displayLabel: string;
    reason: string;
    jobConfidencePct: number | null;
    jobThresholdPct: number | null;
    actionRequestedLabel: string | null;
    deadlineLabel: string | null;
    showJobConfidence: boolean;
    showActionRequested: boolean;
    showDeadline: boolean;
  } | null;
  entities: {
    customer: { id: string; name: string } | null;
    vendor: { id: string; name: string } | null;
    job: { id: string; jobNumber: string | null; name: string } | null;
    entityMatchConfidence: number | null;
    matchEvidence: unknown[];
  };
  jobAssociation:
    | {
        status: 'CONFIRMED';
        jobId: string;
        jobNumber: string | null;
        name: string;
        decisionEffect: string;
        source: string;
        forcedDecision: boolean;
      }
    | { status: 'NONE' };
  jobCandidate:
    | {
        status: 'CANDIDATE';
        confidencePct: number | null;
        explanation: string | null;
        hintedJobId: string | null;
      }
    | { status: 'NONE' };
  tasks: Array<{
    id: string;
    title: string;
    summary: string | null;
    dueAt: string | null;
    priority: string;
    status: string;
    confidence: number;
  }>;
  senderEvidence: {
    email: string;
    status: string;
    confidence: number;
    displayName: string | null;
    businessEvidenceCount: number;
    personalEvidenceCount: number;
    manualBusinessConfirmations: number;
    manualPersonalConfirmations: number;
  } | null;
  domainEvidence: {
    domain: string;
    status: string;
    confidence: number;
    isPublicDomain: boolean;
    businessEvidenceCount: number;
    personalEvidenceCount: number;
  } | null;
  subtypeDecision: {
    classifierVersion: string;
    businessType: string;
    confidence: number;
    band: 'HIGH' | 'MEDIUM' | 'LOW';
    competingType: string | null;
    evidence: string[];
  } | null;
  corrections: Array<{
    id: string;
    originalMailboxCategory: string | null;
    correctedMailboxCategory: string | null;
    originalBusinessType: string | null;
    correctedBusinessType: string | null;
    originalJobId: string | null;
    correctedJobId: string | null;
    originalPriority: string | null;
    correctedPriority: string | null;
    reason: string | null;
    reviewedAt: string;
  }>;
  email: {
    fromName: string | null;
    fromEmail: string;
    to: unknown;
    subject: string | null;
    date: string | null;
    snippet: string | null;
    bodyText?: string | null;
  };
  availableStages: string[];
}

export interface TaskSourceEmail {
  id: string;
  subject: string | null;
  senderName: string | null;
  senderAddress: string;
  sentAt: string | null;
  receivedAt: string | null;
  mailboxCategory: string | null;
  businessSubtype: string | null;
  priority: string | null;
  jobId: string | null;
  jobNumber: string | null;
  jobName: string | null;
  inboxConnectionId?: string | null;
}

export interface TaskListItem {
  task: TaskSummary;
  sourceMessage: {
    id: string;
    subject: string | null;
    senderEmail: string;
    receivedAt: string | null;
  } | null;
  /** Canonical provenance DTO — prefer over sourceMessage for UI. */
  sourceEmail?: TaskSourceEmail | null;
  classification: Classification | null;
}

export type TaskListFilters = {
  /** MY = assignee me; REQUESTS = requester me ∧ assignee ≠ me; ALL = workspace (admin) */
  view?: 'MY' | 'REQUESTS' | 'ALL'
  /** Admin/Owner Tasks-for scope: userId | UNASSIGNED | omit for all */
  assigneeUserId?: string
  statusFilter?: 'OPEN' | 'COMPLETED' | 'ALL'
  due?: 'ALL' | 'OVERDUE' | 'TODAY' | 'WEEK' | 'MONTH' | 'NONE'
  priority?: 'ALL' | 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
  source?: 'ALL' | 'EMAIL' | 'MANUAL'
  emailClassification?: 'ALL' | 'BUSINESS' | 'PERSONAL' | 'UNCLASSIFIED'
  businessTypeKey?: string
  sender?: string
  /** Email direction filter (separate from ownership Requests). */
  direction?: 'ALL' | 'INCOMING' | 'SENT'
  jobId?: string
  sort?: 'DUE_DATE' | 'NEWEST' | 'OLDEST' | 'PRIORITY'
  /** Legacy sourceDate window */
  dateRange?: 'TODAY' | 'WEEK' | 'MONTH'
  timezone?: string
  pinnedOnly?: boolean
  inboxConnectionId?: string
}

export interface ApprovedAccessEntry {
  id: string;
  email: string;
  role: string;
  status: string;
  invitedBy: { id: string; email: string; name: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveredFolderItem {
  id: string;
  workspaceId: string;
  mailboxEmail: string;
  inboxConnectionId?: string | null;
  provider: string;
  providerFolderId: string;
  parentProviderFolderId: string | null;
  folderPath: string | null;
  rawFolderName: string;
  normalizedFolderName: string;
  detectedJobNumber: string | null;
  detectedJobName: string | null;
  matchedJobId: string | null;
  matchedJob: { id: string; name: string; jobNumber: string | null; status?: string } | null;
  status: 'DISCOVERED' | 'MATCHED' | 'APPROVED' | 'IGNORED' | 'ARCHIVED';
  matchConfidence?: number | string | null;
  matchReason?: string | null;
  missingFromProvider?: boolean;
  childFolderCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  approvedAt: string | null;
  approvedByUserId: string | null;
  ignoredAt: string | null;
  ignoredByUserId: string | null;
  createdAt: string;
}

export interface ProjectFolderScanSummary {
  status?: string;
  projectsRoot: { id: string; path: string; displayName: string };
  totalUnderProjects: number;
  candidates: number;
  created: number;
  updated: number;
  missingMarked: number;
  verified: number;
  suggested: number;
  unmatched: number;
}

export interface BidEmailAnalyzeProgressView {
  bidInvitesFolderFound: boolean;
  quotesFolderFound: boolean;
  bidInvitesFolderName: string | null;
  quotesFolderName: string | null;
  bidInvitesScanned: number;
  bidInvitesTotalEstimate: number | null;
  quotesScanned: number;
  quotesTotalEstimate: number | null;
  bidInvitesFound?: number;
  quotesFound?: number;
  messagesCreated: number;
  messagesExisting: number;
  candidatesCreated: number;
  candidatesUpdated: number;
  quotesExtracted?: number;
  quotesMatched: number;
  quotesUnmatched: number;
  quotesNeedsReview?: number;
  quotesLinkedToJob: number;
  quoteProjectsIdentified?: number;
  originalBidFromInvites?: number;
  originalBidFromInbox?: number;
  originalBidNotFound?: number;
  bidInviteSearchSinceAt?: string | null;
  existingJobsStrong?: number;
  existingJobsPossible?: number;
  existingJobsNone?: number;
  aiCalls: number;
  scanRangePreset?: string | null;
  scanSinceAt?: string | null;
  currentPhase: string | null;
  currentFolderName: string | null;
  warning: string | null;
  operation?: 'scan' | 'analyze' | 'scan_bids' | null;
}

export interface BidFolderDiscoveryItem {
  discoveryId: string;
  role: 'BID_INVITE' | 'QUOTE';
  lastSeenAt: string;
  firstDiscoveredAt: string;
  email: {
    id: string;
    subject: string | null;
    senderName: string | null;
    senderEmail: string;
    sentAt: string;
    receivedAt: string | null;
    hasAttachments: boolean;
    attachmentCount: number;
    jobId: string | null;
  };
}

export interface BiddingScopeItemView {
  name: string;
  details?: string | null;
  kind?: string;
  source?: string;
}

export interface BiddingScopeDetailView {
  tradeCategory?: string | null;
  items?: BiddingScopeItemView[];
  work?: BiddingScopeItemView[];
  exclusions?: BiddingScopeItemView[];
  qualifications?: BiddingScopeItemView[];
  summary?: string | null;
  detailedComplete?: boolean;
  extractionMethod?: string | null;
}

export interface BidQuoteStagingSummary {
  id: string;
  emailMessageId: string;
  sourceSubject: string | null;
  displayName?: string | null;
  extractedScope: string | null;
  extractedScopeDetail?: BiddingScopeDetailView | null;
  extractedAmount: number | null;
  currency: string | null;
  extractedNotes: string | null;
  extractionEvidence?: unknown;
  extractionConfidence?: number | null;
  userEditedFields?: unknown;
  matchStatus: string;
  matchConfidence: number | null;
  bidCandidateId: string | null;
  bidCandidateName: string | null;
  userConfirmedMatch: boolean;
  rejectedAt?: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface BidCandidateSummary {
  id: string;
  status: string;
  proposedProjectName: string | null;
  proposedCustomerName: string | null;
  proposedBidDueAt: string | null;
  proposedJobNumber: string | null;
  proposedScope?: string | null;
  proposedScopeDetail?: BiddingScopeDetailView | null;
  scopeItemCount?: number;
  proposedNotes?: string | null;
  /** NONE | BID_INVITES_FOLDER | INBOX_FALLBACK */
  originalBidSource?: string;
  proposedExistingJobId?: string | null;
  proposedExistingJob?: {
    id: string;
    name: string;
    jobNumber: string | null;
    status: string;
  } | null;
  existingJobMatchStatus?: string;
  existingJobMatchConfidence?: number | null;
  importBlockedReason?: string | null;
  quoteAmount?: number | null;
  quoteCurrency?: string | null;
  confidence: number | null;
  inviteCount: number;
  quoteCount: number;
  canonicalJobId: string | null;
  canonicalJob: {
    id: string;
    name: string;
    jobNumber: string | null;
    status: string;
  } | null;
  updatedAt: string;
  createdAt: string;
}

export interface BidCandidateDetail extends BidCandidateSummary {
  identityKey: string;
  evidence: unknown;
  reviewNotes: string | null;
  confirmedAt: string | null;
  confirmedByUserId: string | null;
  existingJobMatchEvidence?: unknown;
  userEditedFields?: unknown;
  quotes?: Array<{
    id: string;
    sourceSubject: string | null;
    extractedScope: string | null;
    extractedScopeDetail?: BiddingScopeDetailView | null;
    extractedAmount: number | null;
    currency: string | null;
    extractedNotes: string | null;
    extractionEvidence?: unknown;
    matchStatus: string;
    matchConfidence: number | null;
  }>;
  emails: Array<{
    id: string;
    role: string;
    matchConfidence: number | null;
    matchEvidence: unknown;
    isPrimary: boolean;
    email: {
      id: string;
      subject: string | null;
      senderName: string | null;
      senderEmail: string | null;
      receivedAt: string | null;
      sentAt: string | null;
      hasAttachments: boolean;
      attachmentMetadata: unknown;
      jobId: string | null;
    };
  }>;
}

export interface FolderSummaryMetrics {
  total: number;
  discovered: number;
  matched: number;
  approved: number;
  ignored: number;
  archived: number;
  lastSyncAt: string | null;
  mailboxes: string[];
}

export interface FolderDetailResponse {
  folder: DiscoveredFolderItem;
  auditHistory: Array<{
    id: string;
    action: string;
    actorUser: { id: string; email: string; name: string | null } | null;
    metadata: unknown;
    createdAt: string;
  }>;
  alias: { id: string; alias: string; normalizedAlias: string; createdAt: string } | null;
}

export interface JobFolderRootItem {
  id: string;
  workspaceId: string;
  rootName: string;
  normalizedName: string;
  mailboxEmail: string | null;
  folderPath: string | null;
  active: boolean;
  createdAt: string;
}

export interface CalendarJobBadge {
  id: string;
  name: string;
  jobNumber: string | null;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string | null;
  allDay: boolean;
  type: string;
  source: string;
  externalEventId?: string | null;
  linkedJobId: string | null;
  linkedTaskId: string | null;
  linkedEmailMessageId: string | null;
  linkedJob: CalendarJobBadge | null;
  createdByUserId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CalendarTaskDueItem {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: null;
  allDay: true;
  type: 'TASK';
  source: 'FORGEOPS';
  linkedJobId: string | null;
  linkedTaskId: string;
  linkedEmailMessageId: string | null;
  linkedJob: CalendarJobBadge | null;
  taskStatus?: string;
  taskPriority?: string;
  assigneeUserId?: string | null;
  assignee?: TaskUserLite | null;
}

/** Synthesized from Job.status=BIDDING + Job.bidDueAt (canonical active-bid deadline). */
export interface CalendarBidDueItem {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: null;
  allDay: true;
  type: 'BID_DUE';
  source: 'JOB_BID_DUE';
  linkedJobId: string;
  linkedTaskId: null;
  linkedEmailMessageId: null;
  linkedJob: CalendarJobBadge;
}

export type CalendarFeedItem =
  | (CalendarEventItem & { kind: 'event' })
  | (CalendarTaskDueItem & { kind: 'task' })
  | (CalendarBidDueItem & { kind: 'bid_due' });

export const api = {
  getSession: () => request<SessionResponse>('/auth/session'),

  logout: () => request<{ status: string }>('/auth/logout', { method: 'POST', body: JSON.stringify({}) }),

  getConnections: (workspaceId: string, opts?: { includeCounts?: boolean }) => {
    const q = opts?.includeCounts ? '?includeCounts=true' : '';
    return request<{ connections: ConnectionSummary[] }>(
      `/workspaces/${workspaceId}/inbox-connections${q}`
    );
  },

  getDashboardSummary: (workspaceId: string, inboxConnectionId: string) =>
    request<{
      openTasks: number;
      overdueTasks: number;
      dueToday: number;
      openRequests: number;
      unreadBusiness: number;
      activeJobs: number;
      reviewCount: number;
    }>(
      `/workspaces/${workspaceId}/dashboard-summary?inboxConnectionId=${encodeURIComponent(inboxConnectionId)}`
    ),

  getWorkspacePreferences: (workspaceId: string) =>
    request<{ pinnedInboxConnectionId: string | null }>(
      `/workspaces/${workspaceId}/me/preferences`
    ),

  patchWorkspacePreferences: (
    workspaceId: string,
    body: { pinnedInboxConnectionId: string | null }
  ) =>
    request<{ pinnedInboxConnectionId: string | null }>(
      `/workspaces/${workspaceId}/me/preferences`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  getMailboxListenerSettings: (workspaceId: string, connectionId: string) =>
    request<{ settings: MailboxListenerSettings }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/listener-settings`
    ),

  patchMailboxListenerSettings: (
    workspaceId: string,
    connectionId: string,
    body: Partial<{
      nativeListeningEnabled: boolean
      listenIncoming: boolean
      listenSent: boolean
      excludeJunk: boolean
      excludeTrash: boolean
      deleteFromProviderOnDelete: boolean
      ingestionSource: 'NATIVE' | 'N8N' | 'SHADOW'
    }>
  ) =>
    request<{ settings: MailboxListenerSettings }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/listener-settings`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  startHistoricalImport: (
    workspaceId: string,
    connectionId: string,
    body: { preset?: '25' | '50' | '100' | '250'; limit?: number; sinceDate?: string }
  ) =>
    request<{ import: MailboxHistoricalImportStatus; message: string }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/historical-imports`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getHistoricalImport: (workspaceId: string, connectionId: string, importId: string) =>
    request<{ import: MailboxHistoricalImportStatus }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/historical-imports/${importId}`
    ),

  listHistoricalImports: (workspaceId: string, connectionId: string) =>
    request<{ imports: MailboxHistoricalImportStatus[] }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/historical-imports`
    ),

  getUnclassifiedCount: (workspaceId: string, connectionId: string) =>
    request<{ eligibleCount: number }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/unclassified-count`
    ),

  requeueUnclassified: (
    workspaceId: string,
    connectionId: string,
    body?: { limit?: number }
  ) =>
    request<{
      eligibleCount: number
      enqueuedCount: number
      skippedCount: number
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/requeue-unclassified`,
      { method: 'POST', body: JSON.stringify(body ?? {}) }
    ),

  reclassifyMeta: (workspaceId: string, connectionId: string) =>
    request<{
      mailbox: {
        id: string
        email: string
        provider: string
        ingestionSource: string
        status: string
      }
      businessSubtypeKeys: string[]
      priorityValues: string[]
    }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/meta`),

  reclassifySearchSenders: (
    workspaceId: string,
    connectionId: string,
    q: string
  ) =>
    request<{ senders: Array<{ senderEmail: string; count: number }> }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/senders?q=${encodeURIComponent(q)}`
    ),

  reclassifyPreview: (
    workspaceId: string,
    connectionId: string,
    body: {
      filters: Record<string, unknown>
      messageIds?: string[]
      taskMode?: 'REMOVE_ONLY' | 'REGENERATE'
    }
  ) =>
    request<{
      totalMatched: number
      classifierTasksToRemove: number
      taskMode: 'REMOVE_ONLY' | 'REGENERATE'
      breakdown: {
        byProcessingStatus: Record<string, number>
        byMailboxCategory: Record<string, number>
        read: number
        unread: number
      }
      sample: Array<{
        id: string
        subject: string | null
        senderEmail: string
        receivedAt: string | null
        sentAt: string
        mailboxCategory: string
        classificationStatus: string | null
        priority: string | null
        jobId: string | null
        businessTypeKey: string | null
        isRead: boolean
      }>
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/preview`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  reclassifyStart: (
    workspaceId: string,
    connectionId: string,
    body: {
      filters: Record<string, unknown>
      messageIds?: string[]
      taskMode?: 'REMOVE_ONLY' | 'REGENERATE'
      confirm: true
    }
  ) =>
    request<{
      run: {
        id: string
        status: string
        taskMode: string
        totalMatched: number
        queued: number
        completed: number
        failed: number
        skipped: number
        tasksRemoved: number
        tasksGenerated: number
        taskPersistFailures: number
      }
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/runs`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  reclassifyGetRun: (
    workspaceId: string,
    connectionId: string,
    runId: string
  ) =>
    request<{
      run: {
        id: string
        status: string
        taskMode: string
        totalMatched: number
        queued: number
        completed: number
        failed: number
        skipped: number
        tasksRemoved: number
        tasksGenerated: number
        taskPersistFailures: number
        errorMessage: string | null
        startedAt: string | null
        completedAt: string | null
        createdAt: string
      }
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/runs/${runId}`
    ),

  reclassifyCancel: (
    workspaceId: string,
    connectionId: string,
    runId: string
  ) =>
    request<{ run: { id: string; status: string } }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/reclassify/runs/${runId}/cancel`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  retryClassification: (workspaceId: string, messageId: string) =>
    request<{
      messageId: string
      outcome: 'queued' | 'already_processing' | 'already_classified' | 'failed_to_enqueue'
    }>(
      `/workspaces/${workspaceId}/messages/${messageId}/retry-classification`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  retryClassificationBulk: (
    workspaceId: string,
    body: {
      inboxConnectionId?: string
      messageIds?: string[]
      allUnclassified?: boolean
      limit?: number
    }
  ) =>
    request<{
      totalFound: number
      queued: number
      alreadyProcessing: number
      alreadyClassified: number
      failed: number
    }>(
      `/workspaces/${workspaceId}/retry-classification`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  previewClearInbox: (workspaceId: string, connectionId: string) =>
    request<{
      unassignedCount: number
      jobAssociatedCount: number
      nonProjectFolderCount: number
      projectFolderCount: number
      bidCandidateCount: number
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/clear-inbox-preview`
    ),

  clearInbox: (
    workspaceId: string,
    connectionId: string,
    mode: 'NON_JOB_ONLY' | 'ALL_EMAILS' | 'HISTORICAL_IMPORT_ONLY' = 'NON_JOB_ONLY',
    options?: { includeBidCandidates?: boolean }
  ) =>
    request<{
      status: string
      mode: 'NON_JOB_ONLY' | 'ALL_EMAILS' | 'HISTORICAL_IMPORT_ONLY'
      includeBidCandidates: boolean
      deletedCount: number
      preservedJobEmailCount: number
      removedJobEmailCount: number
      bidCandidatesDeleted: number
      quoteStagingsRemovedWithCandidates: number
      inboxClearedAt: string | null
      listenerEnabled: boolean
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/clear-inbox`,
      {
        method: 'POST',
        body: JSON.stringify({
          mode,
          includeBidCandidates: options?.includeBidCandidates === true,
        }),
      }
    ),

  getMessages: (
    workspaceId: string,
    connectionId: string,
    page = 1,
    pageSize = 25,
    filters?: {
      search?: string;
      searchIn?: 'all' | 'sender' | 'id';
      businessCategory?: 'BUSINESS' | 'NON_BUSINESS';
      classificationType?: string;
      hasTaskCandidate?: boolean;
      category?: 'important' | 'spam' | 'trash';
      businessTypeGroup?: string;
      businessTypeKey?: string;
      excludeBusinessTypeGroups?: string[];
      jobId?: string;
      reclassifiedOnly?: boolean;
      sentOnly?: boolean;
      unreadOnly?: boolean;
      unclassifiedOnly?: boolean;
      pinnedOnly?: boolean;
      dateRange?: 'TODAY' | 'WEEK' | 'MONTH';
      timezone?: string;
      includeTotal?: boolean;
      fromEmails?: string[];
      toEmails?: string[];
    },
    opts?: { signal?: AbortSignal }
  ) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filters?.search) params.set('search', filters.search);
    // Only exact id lookup still uses searchIn; unified search omits it (OR participant+content).
    if (filters?.searchIn === 'id') params.set('searchIn', 'id');
    if (filters?.businessCategory) params.set('businessCategory', filters.businessCategory);
    if (filters?.classificationType) params.set('classificationType', filters.classificationType);
    if (filters?.hasTaskCandidate !== undefined) params.set('hasTaskCandidate', String(filters.hasTaskCandidate));
    if (filters?.category) params.set('category', filters.category);
    if (filters?.businessTypeGroup) params.set('businessTypeGroup', filters.businessTypeGroup);
    if (filters?.businessTypeKey) params.set('businessTypeKey', filters.businessTypeKey);
    if (filters?.excludeBusinessTypeGroups?.length) {
      params.set('excludeBusinessTypeGroups', filters.excludeBusinessTypeGroups.join(','));
    }
    if (filters?.jobId) params.set('jobId', filters.jobId);
    if (filters?.reclassifiedOnly) params.set('reclassifiedOnly', 'true');
    if (filters?.sentOnly) params.set('sentOnly', 'true');
    if (filters?.unreadOnly) params.set('unreadOnly', 'true');
    if (filters?.unclassifiedOnly) params.set('unclassifiedOnly', 'true');
    if (filters?.pinnedOnly) params.set('pinnedOnly', 'true');
    if (filters?.dateRange) params.set('dateRange', filters.dateRange);
    if (filters?.timezone) params.set('timezone', filters.timezone);
    if (filters?.includeTotal) params.set('includeTotal', 'true');
    if (filters?.fromEmails?.length) params.set('fromEmails', filters.fromEmails.join(','));
    if (filters?.toEmails?.length) params.set('toEmails', filters.toEmails.join(','));
    return request<{
      messages: MessageSummary[];
      pagination: {
        page: number;
        pageSize: number;
        totalCount: number | null;
        totalPages: number | null;
        hasMore: boolean;
      };
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages?${params.toString()}`,
      opts?.signal ? { signal: opts.signal } : undefined
    );
  },

  markAsRead: (workspaceId: string, connectionId: string, messageId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}/read`, {
      method: 'PATCH',
      body: JSON.stringify({})
    }),

  trashMessage: (workspaceId: string, connectionId: string, messageId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}/trash`, {
      method: 'PATCH',
      body: JSON.stringify({})
    }),

  trashPersonalMessages: (workspaceId: string, connectionId: string, opts?: {
    search?: string;
    messageIds?: string[];
  }) =>
    request<{ status: string; trashed: number }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/trash-personal`,
      { method: 'PATCH', body: JSON.stringify(opts ?? {}) }
    ),

  untrashMessage: (workspaceId: string, connectionId: string, messageId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}/untrash`, {
      method: 'PATCH',
      body: JSON.stringify({})
    }),

  pinMessage: (workspaceId: string, connectionId: string, messageId: string, pinned: boolean) =>
    request<{ id: string; isPinned: boolean }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned })
    }),

  pinTask: (workspaceId: string, taskId: string, pinned: boolean) =>
    request<{ id: string; isPinned: boolean }>(`/workspaces/${workspaceId}/tasks/${taskId}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned })
    }),

  confirmSenderEvidence: (workspaceId: string, senderEmail: string, senderName: string | null, classification: 'BUSINESS' | 'PERSONAL') =>
    request<{ status: string }>(`/workspaces/${workspaceId}/sender-evidence/confirm-by-email`, {
      method: 'POST',
      body: JSON.stringify({ senderEmail, senderName, classification })
    }),

  reclassifyMessage: (workspaceId: string, messageId: string, data: {
    mailboxCategory: 'BUSINESS' | 'PERSONAL';
    businessType?: string | null;
    customerId?: string | null;
    vendorId?: string | null;
    jobId?: string | null;
    priority?: string;
    reason?: string;
  }) =>
    request<{ status: string; from: string; to: string }>(`/workspaces/${workspaceId}/messages/${messageId}/reclassify`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getCorrections: (workspaceId: string, messageId: string) =>
    request<{ corrections: Array<Record<string, unknown>> }>(`/workspaces/${workspaceId}/messages/${messageId}/corrections`),

  getSubtypeValidationCounts: (workspaceId: string) =>
    request<{
      subtypeChanges: Array<{ original: string | null; corrected: string | null; count: number }>;
      sameSubtypeCorrections: number;
      reviewStatus: Array<{ reviewStatus: string; count: number }>;
      productionSubtypes: Array<{ subtype: string; count: number }>;
      verifications: Array<{ action: 'confirm' | 'change'; category: string | null; expected: string | null; count: number }>;
    }>(`/workspaces/${workspaceId}/subtype-validation/counts`),

  getSubtypeValidationSample: (workspaceId: string, connectionId: string, target = 200) =>
    request<{
      classificationIds: string[];
      target: number;
      available: number;
      items: SubtypeValidationSampleItem[];
      progress: { reviewed: number; labeled: number; ambiguous: number; target: number; remaining: number };
    }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/subtype-validation/sample?target=${target}`),

  getBlindSubtypePacket: (workspaceId: string, classificationId: string) =>
    request<BlindSubtypePacket>(
      `/workspaces/${workspaceId}/classifications/${classificationId}/subtype-validation/packet`
    ),

  verifySubtype: (
    workspaceId: string,
    classificationId: string,
    body: { action: 'confirm' | 'change' | 'blind' | 'ambiguous'; businessType?: string; ambiguityReason?: string }
  ) =>
    request<SubtypeVerificationResult & { status: string }>(
      `/workspaces/${workspaceId}/classifications/${classificationId}/subtype-verification`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  setSubtypeErrorCategory: (workspaceId: string, classificationId: string, category: string) =>
    request<{ correctionId: string; category: string }>(
      `/workspaces/${workspaceId}/classifications/${classificationId}/subtype-verification/category`,
      { method: 'POST', body: JSON.stringify({ category }) }
    ),

  listVerifiedSubtypes: (workspaceId: string) =>
    request<{ total: number; items: Array<{ classificationId: string; expected: string; action: 'confirm' | 'change' }> }>(
      `/workspaces/${workspaceId}/subtype-validation/verified`
    ),

  runSubtypeShadow: (workspaceId: string, classificationIds: string[]) =>
    request<{
      cases: SubtypeShadowCase[];
      skipped: Array<{ classificationId: string; reason: string }>;
      elapsedMs: number;
      persistedToClassification: boolean;
      model: string;
    }>(`/workspaces/${workspaceId}/subtype-validation/shadow`, {
      method: 'POST',
      body: JSON.stringify({ classificationIds }),
    }),

  scoreSubtypeShadow: (
    workspaceId: string,
    predictions: Array<{
      classificationId: string;
      expected: string;
      predicted: string;
      confidence: number;
      competingType: string | null;
      inputChars?: number;
    }>
  ) =>
    request<SubtypeShadowScore>(`/workspaces/${workspaceId}/subtype-validation/score`, {
      method: 'POST',
      body: JSON.stringify({ predictions }),
    }),

  getMessageDetail: (workspaceId: string, connectionId: string, messageId: string) =>
    request<{ data: MessageDetail }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}`
    ),

  getThreadMessages: (workspaceId: string, connectionId: string, threadId: string, expandAll?: boolean) =>
    request<ThreadDetail>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/threads/${threadId}/messages${expandAll ? '?expandAll=true' : ''}`
    ),

  getMessageThread: (workspaceId: string, connectionId: string, messageId: string) =>
    request<ThreadDetail>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/messages/${messageId}/thread`
    ),

  getAttachmentUrl: (workspaceId: string, connectionId: string, messageId: string, attachmentId: string) =>
    `${BASE}/workspaces/${encodeURIComponent(workspaceId)}/inbox-connections/${encodeURIComponent(connectionId)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/download`,

  /**
   * Workspace-scoped tasks (ownership views). Prefer over mailbox-scoped list.
   * `connectionId` is optional and only used as an email-direction filter hint.
   */
  getTasks: (
    workspaceId: string,
    connectionId: string,
    page = 1,
    pageSize = 25,
    filters?: TaskListFilters
  ) => {
    const p = new URLSearchParams()
    p.set('page', String(page))
    p.set('pageSize', String(pageSize))
    if (filters?.view) p.set('view', filters.view)
    if (filters?.assigneeUserId) p.set('assigneeUserId', filters.assigneeUserId)
    if (filters?.statusFilter) p.set('statusFilter', filters.statusFilter)
    if (filters?.due && filters.due !== 'ALL') p.set('due', filters.due)
    if (filters?.priority && filters.priority !== 'ALL') p.set('priority', filters.priority)
    if (filters?.source && filters.source !== 'ALL') p.set('source', filters.source)
    if (filters?.emailClassification && filters.emailClassification !== 'ALL') {
      p.set('emailClassification', filters.emailClassification)
    }
    if (filters?.businessTypeKey) p.set('businessTypeKey', filters.businessTypeKey)
    if (filters?.sender) p.set('sender', filters.sender)
    if (filters?.direction && filters.direction !== 'ALL') p.set('direction', filters.direction)
    if (filters?.jobId) p.set('jobId', filters.jobId)
    if (filters?.sort) p.set('sort', filters.sort)
    if (filters?.dateRange) p.set('dateRange', filters.dateRange)
    if (filters?.timezone) p.set('timezone', filters.timezone)
    if (filters?.pinnedOnly) p.set('pinnedOnly', 'true')
    if (connectionId) p.set('inboxConnectionId', connectionId)
    return request<{
      tasks: TaskListItem[]
      pagination: {
        page: number
        pageSize?: number
        totalCount: number | null
        totalPages: number | null
        hasMore: boolean
      }
    }>(`/workspaces/${workspaceId}/tasks?${p}`)
  },

  getTaskAssignees: (workspaceId: string) =>
    request<{
      members: Array<{ id: string; name: string | null; email: string; role: string }>
    }>(`/workspaces/${workspaceId}/task-assignees`),

  createTask: (
    workspaceId: string,
    body: {
      title: string
      description?: string | null
      assigneeUserId: string
      jobId?: string | null
      dueAt?: string | null
      priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
    }
  ) =>
    request<TaskListItem>(`/workspaces/${workspaceId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setTaskStatus: (
    workspaceId: string,
    taskId: string,
    status: 'OPEN' | 'DONE'
  ) =>
    request<TaskListItem>(`/workspaces/${workspaceId}/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getReviewQueue: (workspaceId: string, connectionId: string, page = 1) =>
    request<{ items: ReviewItem[]; pagination: { page: number; totalCount: number; totalPages: number }; thresholds: { classification: number; task: number } }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/review?page=${page}&pageSize=25`
    ),

  getClassificationAudit: (
    workspaceId: string,
    connectionId: string,
    opts?: {
      page?: number;
      pageSize?: number;
      status?: 'ALL' | 'CORRECTED' | 'CONFIRMED';
      category?: 'ALL' | 'BUSINESS' | 'PERSONAL';
    }
  ) => {
    const p = new URLSearchParams();
    p.set('page', String(opts?.page ?? 1));
    p.set('pageSize', String(opts?.pageSize ?? 50));
    if (opts?.status) p.set('status', opts.status);
    if (opts?.category) p.set('category', opts.category);
    return request<{
      summary: { total: number; corrected: number; confirmed: number };
      pagination: { page: number; pageSize: number; totalCount: number; totalPages: number };
      filters: { status: string; category: string };
      items: ClassificationAuditItem[];
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/classification-audit?${p.toString()}`
    );
  },

  getClassificationInspection: (
    workspaceId: string,
    connectionId: string,
    classificationId: string,
    opts?: { includeBody?: boolean }
  ) => {
    const p = new URLSearchParams();
    if (opts?.includeBody) p.set('includeBody', 'true');
    const q = p.toString();
    return request<ClassificationInspection>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/classification-audit/${classificationId}${q ? `?${q}` : ''}`
    );
  },

  reviewClassification: (workspaceId: string, classificationId: string, reviewStatus: 'APPROVED' | 'REJECTED') =>
    request<{ status: string }>(`/workspaces/${workspaceId}/classifications/${classificationId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus })
    }),

  reviewTask: (workspaceId: string, taskId: string, reviewStatus: 'APPROVED' | 'REJECTED') =>
    request<{ status: string }>(`/workspaces/${workspaceId}/tasks/${taskId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus })
    }),

  /** @deprecated Prefer setTaskStatus — review is orthogonal to completion. */
  completeTask: (workspaceId: string, taskId: string) =>
    request<TaskListItem>(`/workspaces/${workspaceId}/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'DONE' }),
    }),

  reopenTask: (workspaceId: string, taskId: string) =>
    request<TaskListItem>(`/workspaces/${workspaceId}/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'OPEN' }),
    }),

  getApprovedAccess: (workspaceId: string) =>
    request<{ entries: ApprovedAccessEntry[] }>(`/workspaces/${workspaceId}/approved-access`),

  addApprovedAccess: (workspaceId: string, email: string, role = 'MEMBER') =>
    request<{ status: string; entry: ApprovedAccessEntry }>(`/workspaces/${workspaceId}/approved-access`, {
      method: 'POST',
      body: JSON.stringify({ email, role })
    }),

  revokeApprovedAccess: (workspaceId: string, accessId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/approved-access/${accessId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'REVOKED' })
    }),

  updateAccessRole: (workspaceId: string, accessId: string, role: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/approved-access/${accessId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role })
    }),

  disconnectConnection: (workspaceId: string, connectionId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}`, {
      method: 'DELETE'
    }),

  /**
   * Manual native inbox sync. Backend contract is POST only
   * (`POST /api/v1/workspaces/:workspaceId/inbox-connections/:connectionId/sync`).
   * GET is not registered and returns Fastify "Route not found".
   */
  syncConnection: (workspaceId: string, connectionId: string, wait = true) =>
    request<{ status: string; jobId: string; sync?: unknown }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/sync?wait=${wait}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    ),

  analyzeConnection: (workspaceId: string, connectionId: string, wait = true) =>
    request<{ status: string; jobId: string; analysis?: unknown }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/analyze?wait=${wait}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }
    ),

  reconnectConnection: (workspaceId: string, connectionId: string) =>
    request<{ status: string; authorizationUrl: string; flow?: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/reconnect`, {
      method: 'POST',
      body: JSON.stringify({})
    }),

  /** Targeted Microsoft OAuth for an existing tokenless (e.g. n8n) Outlook connection. */
  authorizeConnection: (workspaceId: string, connectionId: string) =>
    request<{ status: string; authorizationUrl: string; flow?: string }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/authorize`, {
      method: 'POST',
      body: JSON.stringify({})
    }),

  /** Register a monitored mailbox for an active team member (ADMIN/OWNER). Does not start OAuth. */
  registerMonitoredMailbox: (
    workspaceId: string,
    body: { email: string; provider: 'GMAIL' | 'OUTLOOK'; displayName?: string }
  ) =>
    request<{
      alreadyExists: boolean
      connection: {
        id: string
        workspaceId: string
        provider: string
        email: string
        displayName: string | null
        status: string
        ingestionSource: 'NATIVE' | 'N8N' | 'SHADOW'
        nativeListeningEnabled: boolean
        authorizationStatus: AuthorizationStatus
        capabilities: InboxConnectionCapabilities
      }
    }>(`/workspaces/${workspaceId}/monitored-mailboxes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  startInboxConnection: (workspaceId: string, provider: 'google' | 'outlook') =>
    request<{ status: string; authorizationUrl: string }>(`/workspaces/${workspaceId}/inbox-connections/${provider}/start`, {
      method: 'POST',
      body: JSON.stringify({})
    }),

  importCsv: (workspaceId: string, entity: 'customers' | 'vendors' | 'jobs', csvText: string) =>
    fetch(`${BASE}/workspaces/${workspaceId}/import/${entity}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'text/csv' },
      body: csvText
    }).then(async res => {
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? 'Import failed');
      return body as ImportResult;
    }),

  importJson: (workspaceId: string, entity: 'customers' | 'vendors' | 'jobs', rows: Array<Record<string, unknown>>) =>
    request<ImportResult>(`/workspaces/${workspaceId}/import/${entity}`, {
      method: 'POST',
      body: JSON.stringify({ rows })
    }),

  sendMessage: async (
    workspaceId: string,
    connectionId: string,
    payload: {
      action: 'reply' | 'forward' | 'new';
      originalMessageId?: string;
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      body: string;
      bodyFormat?: 'text' | 'html';
      files?: File[];
      /** Non-inline EmailAttachment IDs to include (forward). */
      existingAttachmentIds?: string[];
      /** Compose Email Type — canonical subtype (USER_EXPLICIT). */
      businessTypeKey?: string;
      /** ForgeOps saved draft to attach + delete after send. */
      composeDraftId?: string;
    }
  ) => {
    const files = payload.files ?? [];
    const existingIds = payload.existingAttachmentIds ?? [];
    const useMultipart =
      files.length > 0 || existingIds.length > 0 || Boolean(payload.composeDraftId);

    if (!useMultipart) {
      return request<{
        status: string;
        action: string;
        providerMessageId: string;
        emailMessageId?: string | null;
        attachmentCount?: number;
      }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/send`, {
        method: 'POST',
        body: JSON.stringify({
          action: payload.action,
          originalMessageId: payload.originalMessageId,
          to: payload.to,
          cc: payload.cc ?? [],
          bcc: payload.bcc ?? [],
          subject: payload.subject,
          body: payload.body,
          bodyFormat: payload.bodyFormat ?? 'html',
          businessTypeKey: payload.businessTypeKey ?? 'GENERAL',
          composeDraftId: payload.composeDraftId,
        }),
      });
    }

    const form = new FormData();
    form.append('action', payload.action);
    if (payload.originalMessageId) {
      form.append('originalMessageId', payload.originalMessageId);
    }
    form.append('to', JSON.stringify(payload.to));
    form.append('cc', JSON.stringify(payload.cc ?? []));
    form.append('bcc', JSON.stringify(payload.bcc ?? []));
    form.append('subject', payload.subject);
    form.append('body', payload.body);
    form.append('bodyFormat', payload.bodyFormat ?? 'html');
    form.append('businessTypeKey', payload.businessTypeKey ?? 'GENERAL');
    if (payload.composeDraftId) {
      form.append('composeDraftId', payload.composeDraftId);
    }
    if (existingIds.length > 0) {
      form.append('existingAttachmentIds', JSON.stringify(existingIds));
    }
    for (const file of files) {
      form.append('file', file, file.name);
    }

    const res = await fetch(
      `${BASE}/workspaces/${workspaceId}/inbox-connections/${connectionId}/send`,
      { method: 'POST', credentials: 'include', body: form }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? `Send failed: ${res.status}`);
    }
    return res.json() as Promise<{
      status: string;
      action: string;
      providerMessageId: string;
      emailMessageId?: string | null;
      attachmentCount?: number;
    }>;
  },

  getSendableMailboxes: (workspaceId: string) =>
    request<{
      mailboxes: Array<{
        id: string;
        email: string;
        displayName: string | null;
        provider: string;
      }>;
    }>(`/workspaces/${workspaceId}/sendable-mailboxes`),

  listComposeDrafts: (workspaceId: string, inboxConnectionId?: string) => {
    const q = inboxConnectionId
      ? `?inboxConnectionId=${encodeURIComponent(inboxConnectionId)}`
      : '';
    return request<{
      drafts: ComposeDraftSummary[];
      total: number;
    }>(`/workspaces/${workspaceId}/compose-drafts${q}`);
  },

  getComposeDraft: (workspaceId: string, draftId: string) =>
    request<{ draft: ComposeDraftDetail }>(
      `/workspaces/${workspaceId}/compose-drafts/${encodeURIComponent(draftId)}`
    ),

  saveComposeDraft: async (
    workspaceId: string,
    payload: {
      draftId?: string | null;
      inboxConnectionId: string;
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      bodyHtml: string;
      businessTypeKey?: string;
      existingAttachmentIds?: string[];
      keepDraftAttachmentIds?: string[];
      files?: File[];
    }
  ) => {
    const files = payload.files ?? [];
    const useMultipart = files.length > 0;
    if (!useMultipart) {
      return request<{ draft: ComposeDraftDetail }>(
        `/workspaces/${workspaceId}/compose-drafts`,
        {
          method: 'POST',
          body: JSON.stringify({
            draftId: payload.draftId ?? null,
            inboxConnectionId: payload.inboxConnectionId,
            to: payload.to,
            cc: payload.cc ?? [],
            bcc: payload.bcc ?? [],
            subject: payload.subject,
            bodyHtml: payload.bodyHtml,
            businessTypeKey: payload.businessTypeKey ?? 'GENERAL',
            existingAttachmentIds: payload.existingAttachmentIds ?? [],
            keepDraftAttachmentIds: payload.keepDraftAttachmentIds ?? null,
          }),
        }
      );
    }
    const form = new FormData();
    if (payload.draftId) form.append('draftId', payload.draftId);
    form.append('inboxConnectionId', payload.inboxConnectionId);
    form.append('to', JSON.stringify(payload.to));
    form.append('cc', JSON.stringify(payload.cc ?? []));
    form.append('bcc', JSON.stringify(payload.bcc ?? []));
    form.append('subject', payload.subject);
    form.append('bodyHtml', payload.bodyHtml);
    form.append('businessTypeKey', payload.businessTypeKey ?? 'GENERAL');
    form.append(
      'existingAttachmentIds',
      JSON.stringify(payload.existingAttachmentIds ?? [])
    );
    if (payload.keepDraftAttachmentIds) {
      form.append(
        'keepDraftAttachmentIds',
        JSON.stringify(payload.keepDraftAttachmentIds)
      );
    }
    for (const file of files) {
      form.append('file', file, file.name);
    }
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/compose-drafts`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? `Save draft failed: ${res.status}`);
    }
    return res.json() as Promise<{ draft: ComposeDraftDetail }>;
  },

  deleteComposeDraft: (workspaceId: string, draftId: string) =>
    request<{ status: string }>(
      `/workspaces/${workspaceId}/compose-drafts/${encodeURIComponent(draftId)}`,
      { method: 'DELETE' }
    ),

  searchEmailContacts: (workspaceId: string, q: string, limit = 10) =>
    request<{
      contacts: EmailContactSuggestion[];
    }>(
      `/workspaces/${workspaceId}/email-contacts?q=${encodeURIComponent(q)}&limit=${limit}`
    ),

  searchEmailParticipants: (
    workspaceId: string,
    q: string,
    opts?: { role?: 'sender' | 'recipient'; limit?: number; signal?: AbortSignal }
  ) => {
    const params = new URLSearchParams({ q })
    params.set('role', opts?.role ?? 'sender')
    if (opts?.limit) params.set('limit', String(opts.limit))
    return request<{
      participants: Array<{ email: string; name: string | null }>
    }>(
      `/workspaces/${workspaceId}/email-participants/search?${params.toString()}`,
      opts?.signal ? { signal: opts.signal } : undefined
    )
  },

  /**
   * Calendar feed. `calendarFor`: ME | ALL | UNASSIGNED | userId
   * Only OWNER/ADMIN may use non-ME scopes (enforced server-side).
   */
  getCalendar: (
    workspaceId: string,
    from: string,
    to: string,
    calendarFor: string = 'ME'
  ) => {
    const p = new URLSearchParams()
    p.set('from', from)
    p.set('to', to)
    p.set('calendarFor', calendarFor)
    return request<{
      from: string
      to: string
      calendarFor: string
      events: CalendarEventItem[]
      taskDueItems: CalendarTaskDueItem[]
      bidDueItems: CalendarBidDueItem[]
    }>(`/workspaces/${workspaceId}/calendar?${p}`)
  },

  createCalendarEvent: (
    workspaceId: string,
    data: {
      title: string;
      description?: string | null;
      startAt: string;
      endAt?: string | null;
      allDay?: boolean;
      type?: 'MEETING' | 'EVENT' | 'NOTE' | 'DEADLINE';
      linkedJobId?: string | null;
    }
  ) =>
    request<{ event: CalendarEventItem }>(`/workspaces/${workspaceId}/calendar/events`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCalendarEvent: (
    workspaceId: string,
    eventId: string,
    data: Partial<{
      title: string;
      description: string | null;
      startAt: string;
      endAt: string | null;
      allDay: boolean;
      type: 'MEETING' | 'EVENT' | 'NOTE' | 'DEADLINE';
      linkedJobId: string | null;
    }>
  ) =>
    request<{ event: CalendarEventItem }>(
      `/workspaces/${workspaceId}/calendar/events/${eventId}`,
      { method: 'PATCH', body: JSON.stringify(data) }
    ),

  deleteCalendarEvent: (workspaceId: string, eventId: string) =>
    fetch(`${BASE}/workspaces/${workspaceId}/calendar/events/${eventId}`, {
      method: 'DELETE',
      credentials: 'include',
    }).then(async (res) => {
      if (!res.ok && res.status !== 204) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message ?? 'Delete failed');
      }
    }),

  aiExtract: async (workspaceId: string, file: File): Promise<ExtractionResult> => {
    const contentType = file.type === 'application/pdf' ? 'application/pdf'
      : file.name.endsWith('.csv') ? 'text/csv'
      : 'text/plain';

    const body = contentType === 'application/pdf'
      ? await file.arrayBuffer()
      : await file.text();

    const res = await fetch(`${BASE}/workspaces/${workspaceId}/import/extract`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': contentType },
      body
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? 'Extraction failed');
    }

    const data = await res.json();
    return data.extraction as ExtractionResult;
  },

  uploadWorkspaceDocument: async (
    workspaceId: string,
    file: File,
    opts?: { linkedJobId?: string; runAiAnalysis?: boolean }
  ) => {
    const form = new FormData();
    form.append('file', file);
    if (opts?.linkedJobId) form.append('linkedJobId', opts.linkedJobId);
    if (opts?.runAiAnalysis) form.append('runAiAnalysis', 'true');
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/documents/upload`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? 'Upload failed');
    }
    return res.json() as Promise<{
      document: {
        id: string;
        filename: string;
        mimeType: string;
        status: string;
        processingStatus: string;
        aiAnalysisStatus: string;
        linkedJobId: string | null;
        extractedTextAvailable: boolean;
        sourceType: string;
      };
    }>;
  },

  adminGetWorkspaces: () =>
    request<{ workspaces: AdminWorkspace[] }>('/admin/workspaces'),

  getInlineImageRelevance: (workspaceId: string) =>
    request<{
      summary: {
        analyzerVersion: string
        totalInlineImages: number
        classified: number
        relevant: number
        noise: number
        uncertain: number
        remaining: number
      }
    }>(`/workspaces/${workspaceId}/inline-image-relevance`),

  analyzeInlineImages: (workspaceId: string, body: { force?: boolean } = {}) =>
    request<{
      jobId: string
      summary: {
        analyzerVersion: string
        totalInlineImages: number
        classified: number
        relevant: number
        noise: number
        uncertain: number
        remaining: number
      }
    }>(`/workspaces/${workspaceId}/inline-image-relevance/analyze`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  correctInlineImageRelevance: (
    workspaceId: string,
    emailAttachmentId: string,
    body: {
      relevance: 'RELEVANT' | 'NOISE'
      noiseReason?:
        | 'LOGO'
        | 'ICON'
        | 'SIGNATURE_GRAPHIC'
        | 'DECORATIVE'
        | 'TRACKING_PIXEL'
        | 'BADGE'
        | 'REPEATED_BRANDING'
        | 'OTHER_NOISE'
        | null
    }
  ) =>
    request<{ classification: InlineImageRelevanceInfo }>(
      `/workspaces/${workspaceId}/inline-image-relevance/${emailAttachmentId}/correct`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  listWorkerJobs: (query: {
    status?: string
    queue?: string
    q?: string
    workspaceId?: string
    page?: number
  }) => {
    const params = new URLSearchParams()
    if (query.status) params.set('status', query.status)
    if (query.queue) params.set('queue', query.queue)
    if (query.q) params.set('q', query.q)
    if (query.workspaceId) params.set('workspaceId', query.workspaceId)
    if (query.page) params.set('page', String(query.page))
    const qs = params.toString()
    return request<WorkerJobsList>(`/system/worker-jobs${qs ? `?${qs}` : ''}`)
  },

  getWorkerJob: (queue: string, jobId: string) =>
    request<WorkerJobDetail>(`/system/worker-jobs/${encodeURIComponent(queue)}/${encodeURIComponent(jobId)}`),

  retryWorkerJob: (queue: string, jobId: string) =>
    request(`/system/worker-jobs/${encodeURIComponent(queue)}/${encodeURIComponent(jobId)}/retry`, { method: 'POST' }),

  cancelWorkerJob: (queue: string, jobId: string) =>
    request(`/system/worker-jobs/${encodeURIComponent(queue)}/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' }),

  removeWorkerJob: (queue: string, jobId: string) =>
    request(`/system/worker-jobs/${encodeURIComponent(queue)}/${encodeURIComponent(jobId)}`, { method: 'DELETE' }),

  pauseWorkerQueue: (queue: string) =>
    request<{ message?: string }>(`/system/worker-queues/${encodeURIComponent(queue)}/pause`, { method: 'POST' }),

  resumeWorkerQueue: (queue: string) =>
    request(`/system/worker-queues/${encodeURIComponent(queue)}/resume`, { method: 'POST' }),

  disableWorkerSchedule: (queue: string, connectionId: string) =>
    request(`/system/worker-queues/${encodeURIComponent(queue)}/schedules/disable`, {
      method: 'POST',
      body: JSON.stringify({ connectionId }),
    }),

  adminCreateWorkspace: (name: string, slug: string) =>
    request<{ workspace: { id: string; name: string; slug: string } }>('/admin/workspaces', {
      method: 'POST', body: JSON.stringify({ name, slug })
    }),

  adminDeleteWorkspace: (workspaceId: string) =>
    request<{ status: string }>(`/admin/workspaces/${workspaceId}`, { method: 'DELETE' }),

  adminGetMailboxes: (opts?: { workspaceId?: string }) => {
    const p = new URLSearchParams();
    if (opts?.workspaceId) p.set('workspaceId', opts.workspaceId);
    const q = p.toString();
    return request<{ mailboxes: AdminMailbox[] }>(
      `/admin/mailboxes${q ? `?${q}` : ''}`
    );
  },

  adminRegisterMailbox: (data: { workspaceId: string; provider: string; email: string; ingestionSource?: string }) =>
    request<{ mailbox: { id: string; workspaceId: string; provider: string; email: string; status: string; ingestionMode: string } }>('/admin/mailboxes', {
      method: 'POST', body: JSON.stringify(data)
    }),

  /**
   * Platform Admin delegated Outlook authorize: OAuth identity may differ from
   * the registered mailbox; callback verifies Graph access to the target.
   */
  adminAuthorizeDelegatedMailbox: (mailboxId: string) =>
    request<{
      status: string;
      flow: string;
      authorizationUrl: string;
      requestedScopes: string[];
      mailbox: { id: string; workspaceId: string; email: string; provider: string };
    }>(`/admin/mailboxes/${mailboxId}/authorize-delegated`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  adminPauseMailbox: (mailboxId: string) =>
    request<{ status: string }>(`/admin/mailboxes/${mailboxId}/pause`, { method: 'PATCH', body: JSON.stringify({}) }),

  adminResumeMailbox: (mailboxId: string) =>
    request<{ status: string }>(`/admin/mailboxes/${mailboxId}/resume`, { method: 'PATCH', body: JSON.stringify({}) }),

  adminChangeIngestionMode: (mailboxId: string, ingestionSource: 'NATIVE' | 'N8N') =>
    request<{ status: string }>(`/admin/mailboxes/${mailboxId}/ingestion-mode`, {
      method: 'PATCH', body: JSON.stringify({ ingestionSource })
    }),

  adminGetMembers: (workspaceId: string) =>
    request<{ members: AdminMember[] }>(`/admin/workspaces/${workspaceId}/members`),

  // Jobs
  getJobs: (workspaceId: string, params?: {
    page?: number; pageSize?: number; status?: string; customerId?: string;
    search?: string; assignedUserId?: string; hasOverdueTasks?: boolean;
    showArchived?: boolean; sortBy?: string; sortDir?: string;
  }, init?: { signal?: AbortSignal }) => {
    const p = new URLSearchParams();
    if (params?.page) p.set('page', String(params.page));
    if (params?.pageSize) p.set('pageSize', String(params.pageSize));
    if (params?.status) p.set('status', params.status);
    if (params?.customerId) p.set('customerId', params.customerId);
    if (params?.search) p.set('search', params.search);
    if (params?.assignedUserId) p.set('assignedUserId', params.assignedUserId);
    if (params?.hasOverdueTasks) p.set('hasOverdueTasks', 'true');
    if (params?.showArchived) p.set('showArchived', 'true');
    if (params?.sortBy) p.set('sortBy', params.sortBy);
    if (params?.sortDir) p.set('sortDir', params.sortDir);
    return request<{ jobs: JobSummary[]; pagination: { page: number; pageSize: number; totalCount: number; totalPages: number } }>(
      `/workspaces/${workspaceId}/jobs?${p.toString()}`,
      init?.signal ? { signal: init.signal } : undefined
    );
  },

  getJobsLookup: (workspaceId: string, params?: { showArchived?: boolean; search?: string }) => {
    const p = new URLSearchParams();
    if (params?.showArchived) p.set('showArchived', 'true');
    if (params?.search) p.set('search', params.search);
    return request<{ jobs: JobLookup[] }>(
      `/workspaces/${workspaceId}/jobs/lookup?${p.toString()}`
    );
  },

  createJob: (workspaceId: string, data: {
    jobNumber: string; name: string; status?: string; customerId?: string | null;
    description?: string; notes?: string; startDate?: string; targetCompletionDate?: string;
    memberUserIds?: string[]; aliases?: string[];
  }) => request<{ job: JobDetail }>(`/workspaces/${workspaceId}/jobs`, {
    method: 'POST', body: JSON.stringify(data)
  }),

  previewJobImport: async (workspaceId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/jobs/import/preview`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message ?? 'Preview failed');
    }
    return res.json() as Promise<JobImportPreviewResponse>;
  },

  confirmJobImport: (
    workspaceId: string,
    body: {
      filename?: string;
      rows: Array<{
        rowIndex: number;
        import: boolean;
        date?: string | null;
        jobNumber: string;
        name: string;
        rawCustomerName?: string | null;
        customerAction: 'LINK' | 'CREATE' | 'NONE';
        customerId?: string | null;
      }>;
    }
  ) =>
    request<{
      importRunId: string;
      status: string;
      createdCount: number;
      skippedCount: number;
      errorCount: number;
      errors: Array<{ rowIndex: number; error: string }>;
      createdJobs: Array<{ id: string; jobNumber: string; name: string }>;
    }>(`/workspaces/${workspaceId}/jobs/import/confirm`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getJob: (workspaceId: string, jobId: string) =>
    request<{ job: JobDetail }>(`/workspaces/${workspaceId}/jobs/${jobId}`),

  getJobIntelligence: (workspaceId: string, jobId: string, category?: string) =>
    request<Record<string, unknown>>(
      `/workspaces/${workspaceId}/jobs/${jobId}/intelligence${
        category ? `?category=${encodeURIComponent(category)}` : ''
      }`
    ),

  analyzeJobIntelligence: (workspaceId: string, jobId: string) =>
    request<{ runId: string; status: string }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/intelligence/analyze`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  verifyJobIntelligenceEvent: (workspaceId: string, jobId: string, eventId: string) =>
    request<Record<string, unknown>>(
      `/workspaces/${workspaceId}/jobs/${jobId}/intelligence/events/${eventId}/verify`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  rejectJobIntelligenceEvent: (workspaceId: string, jobId: string, eventId: string) =>
    request<Record<string, unknown>>(
      `/workspaces/${workspaceId}/jobs/${jobId}/intelligence/events/${eventId}/reject`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  correctJobIntelligenceEvent: (
    workspaceId: string,
    jobId: string,
    eventId: string,
    patch: Record<string, unknown>
  ) =>
    request<Record<string, unknown>>(
      `/workspaces/${workspaceId}/jobs/${jobId}/intelligence/events/${eventId}/correct`,
      { method: 'POST', body: JSON.stringify(patch) }
    ),


  updateJob: (workspaceId: string, jobId: string, data: {
    name?: string; jobNumber?: string; status?: string; customerId?: string | null;
    description?: string; notes?: string; startDate?: string | null; targetCompletionDate?: string | null;
    bidDueAt?: string | null; totalCost?: number | null;
    originalContractValue?: number | null; originalEstimatedCost?: number | null;
    estimatorUserId?: string | null;
    contractorCustomerId?: string | null; clientCustomerId?: string | null;
    siteName?: string | null; siteAddress1?: string | null; siteAddress2?: string | null;
    siteCity?: string | null; siteState?: string | null; sitePostalCode?: string | null;
  }) => request<{ job: JobDetail }>(`/workspaces/${workspaceId}/jobs/${jobId}`, {
    method: 'PUT', body: JSON.stringify(data)
  }),

  getJobPartyOptions: (workspaceId: string) =>
    request<{ members: Array<{ id: string; name: string | null; email: string }>; customers: Array<{ id: string; name: string }> }>(
      `/workspaces/${workspaceId}/jobs/party-options`
    ),

  createJobFabricationItem: (workspaceId: string, jobId: string, data: { name: string; quantity: number; estimatedHoursPerPiece: number }) =>
    request<{ items: JobFabricationItem[]; estimatedHours: number }>(`/workspaces/${workspaceId}/jobs/${jobId}/fabrication-items`, {
      method: 'POST', body: JSON.stringify(data),
    }),

  updateJobFabricationItem: (workspaceId: string, jobId: string, itemId: string, data: { name?: string; quantity?: number; estimatedHoursPerPiece?: number; sortOrder?: number }) =>
    request<{ items: JobFabricationItem[]; estimatedHours: number }>(`/workspaces/${workspaceId}/jobs/${jobId}/fabrication-items/${itemId}`, {
      method: 'PUT', body: JSON.stringify(data),
    }),

  deleteJobFabricationItem: (workspaceId: string, jobId: string, itemId: string) =>
    request<{ items: JobFabricationItem[]; estimatedHours: number }>(`/workspaces/${workspaceId}/jobs/${jobId}/fabrication-items/${itemId}`, {
      method: 'DELETE',
    }),

  reorderJobFabricationItems: (workspaceId: string, jobId: string, ids: string[]) =>
    request<{ items: JobFabricationItem[]; estimatedHours: number }>(`/workspaces/${workspaceId}/jobs/${jobId}/fabrication-order`, {
      method: 'PUT', body: JSON.stringify({ ids }),
    }),

  getBidding: (workspaceId: string, params?: { search?: string; due?: string; sort?: string }) => {
    const p = new URLSearchParams()
    if (params?.search) p.set('search', params.search)
    if (params?.due) p.set('due', params.due)
    if (params?.sort) p.set('sort', params.sort)
    const qs = p.toString()
    return request<{
      summary: { active: number; dueThisWeek: number; pastDue: number; unread: number }
      bids: BiddingProject[]
    }>(`/workspaces/${workspaceId}/bidding${qs ? `?${qs}` : ''}`)
  },

  getBiddingIntakeSuggestions: (workspaceId: string, messageId: string) =>
    request<{
      suggestions: {
        projectName: string | null
        projectNameSource: 'attachment' | 'subject_cleanup' | 'body' | 'ai' | null
        alternateProjectNames: string[]
        jobNumber: string | null
        bidDueAt: string | null
        bidDueSource: 'deterministic' | 'ai' | null
        customer: {
          status: 'NONE' | 'EXISTING' | 'AMBIGUOUS' | 'NEW'
          customerId: string | null
          customerName: string | null
          candidates: Array<{ id: string; name: string; score: number }>
        }
      }
    }>(`/workspaces/${workspaceId}/bidding/intake-suggestions?messageId=${encodeURIComponent(messageId)}`),

  addEmailToBidding: (workspaceId: string, data: {
    messageId: string
    action: 'use_job' | 'create'
    jobId?: string
    name?: string
    jobNumber?: string | null
    customerId?: string | null
    /** Proposed new company — created only on Add to Bidding confirm after re-resolve. */
    customerName?: string | null
    /** Credible alternate project names — JOB EntityAlias only on confirm. */
    alternateProjectNames?: string[]
    bidDueAt?: string | null
    confirmMove?: boolean
  }) => request<{
    job: { id: string; name: string; jobNumber: string | null; status: string }
    assigned: number
  }>(`/workspaces/${workspaceId}/bidding/from-email`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  removeJobFromBidding: (workspaceId: string, jobId: string) =>
    request<{ jobId: string; status: string }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/remove-from-bidding`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  archiveJob: (workspaceId: string, jobId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/archive`, {
      method: 'POST', body: JSON.stringify({})
    }),

  restoreJob: (workspaceId: string, jobId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/restore`, {
      method: 'POST', body: JSON.stringify({})
    }),

  /** Permanent Job delete — OWNER only. Does not delete emails/customers/vendors. */
  deleteJob: (workspaceId: string, jobId: string) =>
    request<void>(`/workspaces/${workspaceId}/jobs/${jobId}`, { method: 'DELETE' }),

  assignEmailToJob: (workspaceId: string, jobId: string, data: { messageId?: string; threadId?: string }) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/emails`, {
      method: 'POST', body: JSON.stringify(data)
    }),

  removeEmailFromJob: (workspaceId: string, jobId: string, messageId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/emails/${messageId}`, {
      method: 'DELETE'
    }),

  deleteJobEmail: (workspaceId: string, jobId: string, messageId: string) =>
    request<{ status: string; messageId: string; jobId: string }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/emails/${messageId}/delete`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  moveEmailToJob: (workspaceId: string, jobId: string, data: { messageId: string; targetJobId: string }) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/emails/move`, {
      method: 'POST', body: JSON.stringify(data)
    }),

  getJobEmails: (workspaceId: string, jobId: string, page = 1, pageSize = 25) =>
    request<{ emails: JobEmail[]; pagination: { page: number; pageSize: number; totalCount: number; totalPages: number } }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/emails?page=${page}&pageSize=${pageSize}`
    ),

  getJobTasks: (
    workspaceId: string,
    jobId: string,
    filters?: TaskListFilters & { page?: number; pageSize?: number }
  ) => {
    const p = new URLSearchParams()
    if (filters?.page) p.set('page', String(filters.page))
    if (filters?.pageSize) p.set('pageSize', String(filters.pageSize))
    if (filters?.statusFilter) p.set('statusFilter', filters.statusFilter)
    if (filters?.due && filters.due !== 'ALL') p.set('due', filters.due)
    if (filters?.priority && filters.priority !== 'ALL') p.set('priority', filters.priority)
    if (filters?.source && filters.source !== 'ALL') p.set('source', filters.source)
    if (filters?.emailClassification && filters.emailClassification !== 'ALL') {
      p.set('emailClassification', filters.emailClassification)
    }
    if (filters?.businessTypeKey) p.set('businessTypeKey', filters.businessTypeKey)
    if (filters?.sender) p.set('sender', filters.sender)
    if (filters?.sort) p.set('sort', filters.sort)
    if (filters?.timezone) p.set('timezone', filters.timezone)
    const q = p.toString()
    return request<{
      tasks: JobTask[]
      pagination?: {
        page: number
        pageSize: number
        totalCount: number | null
        totalPages: number | null
        hasMore: boolean
      }
    }>(`/workspaces/${workspaceId}/jobs/${jobId}/tasks${q ? `?${q}` : ''}`)
  },

  listJobParticipants: (workspaceId: string, jobId: string) =>
    request<{ participants: JobParticipant[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/participants`
    ),

  searchJobParticipantCandidates: (workspaceId: string, q: string, limit?: number) => {
    const p = new URLSearchParams({ q })
    if (limit) p.set('limit', String(limit))
    return request<ParticipantCandidateBucket>(
      `/workspaces/${workspaceId}/jobs/participant-candidates?${p}`
    )
  },

  createJobParticipant: (
    workspaceId: string,
    jobId: string,
    body: {
      role: JobParticipantRole
      userId?: string | null
      customerId?: string | null
      vendorId?: string | null
      contactId?: string | null
      isPrimary?: boolean
      title?: string | null
      notes?: string | null
    }
  ) =>
    request<{ participant: JobParticipant }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/participants`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  updateJobParticipant: (
    workspaceId: string,
    jobId: string,
    participantId: string,
    body: {
      role?: JobParticipantRole
      isPrimary?: boolean
      title?: string | null
      notes?: string | null
    }
  ) =>
    request<{ participant: JobParticipant }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/participants/${participantId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  deleteJobParticipant: (workspaceId: string, jobId: string, participantId: string) =>
    request<void>(`/workspaces/${workspaceId}/jobs/${jobId}/participants/${participantId}`, {
      method: 'DELETE',
    }),

  getJobScope: (workspaceId: string, jobId: string) =>
    request<JobScopePayload>(`/workspaces/${workspaceId}/jobs/${jobId}/scope`),

  createJobWorkPackage: (
    workspaceId: string,
    jobId: string,
    body: {
      name: string
      description?: string | null
      status?: JobWorkPackageStatus
      parentId?: string | null
      notes?: string | null
    }
  ) =>
    request<{ workPackage: JobWorkPackage } & JobScopePayload>(
      `/workspaces/${workspaceId}/jobs/${jobId}/work-packages`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  updateJobWorkPackage: (
    workspaceId: string,
    jobId: string,
    packageId: string,
    body: {
      name?: string
      description?: string | null
      status?: JobWorkPackageStatus
      parentId?: string | null
      notes?: string | null
      sortOrder?: number
    }
  ) =>
    request<{ workPackage: JobWorkPackage } & JobScopePayload>(
      `/workspaces/${workspaceId}/jobs/${jobId}/work-packages/${packageId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  deleteJobWorkPackage: (workspaceId: string, jobId: string, packageId: string) =>
    request<JobScopePayload>(
      `/workspaces/${workspaceId}/jobs/${jobId}/work-packages/${packageId}`,
      { method: 'DELETE' }
    ),

  reorderJobWorkPackages: (workspaceId: string, jobId: string, orderedIds: string[]) =>
    request<JobScopePayload>(
      `/workspaces/${workspaceId}/jobs/${jobId}/work-packages/reorder`,
      { method: 'PUT', body: JSON.stringify({ orderedIds }) }
    ),

  assignFabricationItemWorkPackage: (
    workspaceId: string,
    jobId: string,
    itemId: string,
    workPackageId: string | null
  ) =>
    request<JobScopePayload>(
      `/workspaces/${workspaceId}/jobs/${jobId}/fabrication-items/${itemId}/work-package`,
      { method: 'PATCH', body: JSON.stringify({ workPackageId }) }
    ),

  getJobMilestones: (workspaceId: string, jobId: string) =>
    request<{ milestones: JobMilestone[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/milestones`),

  createJobMilestone: (
    workspaceId: string,
    jobId: string,
    body: {
      type?: JobMilestoneType
      name?: string | null
      plannedDate?: string | null
      workPackageId?: string | null
      notes?: string | null
    }
  ) =>
    request<{ milestone: JobMilestone; milestones: JobMilestone[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/milestones`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  updateJobMilestone: (
    workspaceId: string,
    jobId: string,
    milestoneId: string,
    body: {
      type?: JobMilestoneType
      name?: string
      plannedDate?: string | null
      actualDate?: string | null
      workPackageId?: string | null
      notes?: string | null
      status?: JobMilestoneStatus
    }
  ) =>
    request<{ milestone: JobMilestone; milestones: JobMilestone[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/milestones/${milestoneId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  deleteJobMilestone: (workspaceId: string, jobId: string, milestoneId: string) =>
    request<{ milestones: JobMilestone[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/milestones/${milestoneId}`,
      { method: 'DELETE' }
    ),

  getJobDocuments: (
    workspaceId: string,
    jobId: string,
    params?: {
      type?: 'ALL' | 'IMAGES' | 'PDF' | 'SPREADSHEETS' | 'DOCUMENTS' | 'OTHER';
      sort?: 'newest' | 'oldest' | 'name' | 'type' | 'documentDate';
      page?: number;
      pageSize?: number;
      imageRelevance?: 'ALL' | 'RELEVANT' | 'NOISE' | 'UNCERTAIN' | 'NOT_ANALYZED';
      docCategory?:
        | 'ALL'
        | 'DRAWINGS'
        | 'SHOP_SUBMITTALS'
        | 'RFIS'
        | 'ASI_BULLETIN_ADDENDUM'
        | 'CONTRACTS_POS'
        | 'CHANGE_ORDERS'
        | 'INVOICES'
        | 'DELIVERY'
        | 'OTHER';
      controlState?: 'ALL' | 'CURRENT' | 'SUPERSEDED' | 'UNCLASSIFIED';
      q?: string;
    }
  ) => {
    const p = new URLSearchParams();
    if (params?.type && params.type !== 'ALL') p.set('type', params.type);
    if (params?.sort) p.set('sort', params.sort);
    if (params?.page) p.set('page', String(params.page));
    if (params?.pageSize) p.set('pageSize', String(params.pageSize));
    if (params?.imageRelevance && params.imageRelevance !== 'ALL') {
      p.set('imageRelevance', params.imageRelevance);
    }
    if (params?.docCategory && params.docCategory !== 'ALL') {
      p.set('docCategory', params.docCategory);
    }
    if (params?.controlState && params.controlState !== 'ALL') {
      p.set('controlState', params.controlState);
    }
    if (params?.q?.trim()) p.set('q', params.q.trim());
    const qs = p.toString();
    return request<{
      files: JobLibraryFile[];
      documents: JobDocument[];
      pagination: { page: number; pageSize: number; totalCount: number; totalPages: number };
      filters: {
        type: string;
        sort: string;
        imageRelevance?: string;
        docCategory?: string;
        controlState?: string;
        q?: string | null;
      };
      imageRelevanceCounts?: {
        all: number;
        relevant: number;
        noise: number;
        uncertain: number;
        notAnalyzed: number;
      };
    }>(`/workspaces/${workspaceId}/jobs/${jobId}/documents${qs ? `?${qs}` : ''}`);
  },

  upsertJobDocumentControl: (
    workspaceId: string,
    jobId: string,
    body: {
      sourceType: 'EMAIL_ATTACHMENT' | 'JOB_UPLOAD'
      sourceId: string
      documentType: JobDocumentRecordType
      documentNumber?: string | null
      title?: string | null
      revision?: string | null
      documentDate?: string | null
      workPackageId?: string | null
      submittalStatus?: JobDocumentSubmittalStatus | null
      supersedesId?: string | null
      notes?: string | null
      isCurrent?: boolean
    }
  ) =>
    request<{ control: JobDocumentControl }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/document-control`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),

  clearJobDocumentControl: (workspaceId: string, jobId: string, recordId: string) =>
    request<void>(`/workspaces/${workspaceId}/jobs/${jobId}/document-control/${recordId}`, {
      method: 'DELETE',
    }),

  listJobRfis: (workspaceId: string, jobId: string) =>
    request<{ rfis: JobRfi[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/rfis`),

  createJobRfi: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ rfi: JobRfi }>(`/workspaces/${workspaceId}/jobs/${jobId}/rfis`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobRfi: (workspaceId: string, jobId: string, rfiId: string, body: Record<string, unknown>) =>
    request<{ rfi: JobRfi }>(`/workspaces/${workspaceId}/jobs/${jobId}/rfis/${rfiId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  listJobDirectives: (workspaceId: string, jobId: string) =>
    request<{ directives: JobDirective[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/directives`),

  createJobDirective: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ directive: JobDirective }>(`/workspaces/${workspaceId}/jobs/${jobId}/directives`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listJobChanges: (workspaceId: string, jobId: string) =>
    request<{ changes: JobChange[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/changes`),

  createJobChange: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ change: JobChange }>(`/workspaces/${workspaceId}/jobs/${jobId}/changes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobChange: (workspaceId: string, jobId: string, changeId: string, body: Record<string, unknown>) =>
    request<{ change: JobChange }>(`/workspaces/${workspaceId}/jobs/${jobId}/changes/${changeId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  listJobChangeOrders: (workspaceId: string, jobId: string) =>
    request<{ changeOrders: JobChangeOrder[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/change-orders`),

  createJobChangeOrder: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ changeOrder: JobChangeOrder }>(`/workspaces/${workspaceId}/jobs/${jobId}/change-orders`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobChangeOrder: (
    workspaceId: string,
    jobId: string,
    changeOrderId: string,
    body: Record<string, unknown>
  ) =>
    request<{ changeOrder: JobChangeOrder }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/change-orders/${changeOrderId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  listJobProcurementItems: (workspaceId: string, jobId: string) =>
    request<{ items: JobProcurementItem[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/procurement-items`
    ),

  listJobRfqs: (workspaceId: string, jobId: string) =>
    request<{ rfqs: JobRfq[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/rfqs`),

  createJobRfq: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ rfq: JobRfq }>(`/workspaces/${workspaceId}/jobs/${jobId}/rfqs`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobRfq: (
    workspaceId: string,
    jobId: string,
    rfqId: string,
    body: Record<string, unknown>
  ) =>
    request<{ rfq: JobRfq }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/rfqs/${rfqId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  deleteJobRfq: (workspaceId: string, jobId: string, rfqId: string) =>
    request<void>(`/workspaces/${workspaceId}/jobs/${jobId}/rfqs/${rfqId}`, {
      method: 'DELETE',
    }),

  createJobProcurementItem: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ item: JobProcurementItem }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/procurement-items`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  updateJobProcurementItem: (
    workspaceId: string,
    jobId: string,
    itemId: string,
    body: Record<string, unknown>
  ) =>
    request<{ item: JobProcurementItem }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/procurement-items/${itemId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  recordJobProcurementReceipt: (
    workspaceId: string,
    jobId: string,
    itemId: string,
    body: Record<string, unknown>
  ) =>
    request<{ item: JobProcurementItem }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/procurement-items/${itemId}/receipts`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listJobPurchaseOrders: (workspaceId: string, jobId: string) =>
    request<{ purchaseOrders: JobPurchaseOrder[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/purchase-orders`
    ),

  createJobPurchaseOrder: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ purchaseOrder: JobPurchaseOrder }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/purchase-orders`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  updateJobPurchaseOrder: (
    workspaceId: string,
    jobId: string,
    purchaseOrderId: string,
    body: Record<string, unknown>
  ) =>
    request<{ purchaseOrder: JobPurchaseOrder }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/purchase-orders/${purchaseOrderId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  listReferenceVendors: (workspaceId: string) =>
    request<{ vendors: Array<{ id: string; name: string }> }>(
      `/workspaces/${workspaceId}/reference/vendors`
    ),

  listJobDeliveries: (workspaceId: string, jobId: string) =>
    request<{ deliveries: JobDelivery[] }>(`/workspaces/${workspaceId}/jobs/${jobId}/deliveries`),

  createJobDelivery: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ delivery: JobDelivery }>(`/workspaces/${workspaceId}/jobs/${jobId}/deliveries`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobDelivery: (
    workspaceId: string,
    jobId: string,
    shipmentId: string,
    body: Record<string, unknown>
  ) =>
    request<{ delivery: JobDelivery }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/deliveries/${shipmentId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  addJobDeliveryItem: (
    workspaceId: string,
    jobId: string,
    shipmentId: string,
    body: Record<string, unknown>
  ) =>
    request<{ delivery: JobDelivery }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/deliveries/${shipmentId}/items`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listJobInstallations: (workspaceId: string, jobId: string) =>
    request<{ installations: JobInstallationRecord[] }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/installations`
    ),

  createJobInstallation: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ installation: JobInstallationRecord }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/installations`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listJobInvoices: (workspaceId: string, jobId: string) =>
    request<{ invoices: JobInvoice[]; billingSnapshot: JobBillingSnapshot | null }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/invoices`
    ),

  createJobInvoice: (workspaceId: string, jobId: string, body: Record<string, unknown>) =>
    request<{ invoice: JobInvoice }>(`/workspaces/${workspaceId}/jobs/${jobId}/invoices`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateJobInvoice: (
    workspaceId: string,
    jobId: string,
    invoiceId: string,
    body: Record<string, unknown>
  ) =>
    request<{ invoice: JobInvoice }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/invoices/${invoiceId}`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),

  deleteJobInvoice: (workspaceId: string, jobId: string, invoiceId: string) =>
    request<{ ok: boolean }>(`/workspaces/${workspaceId}/jobs/${jobId}/invoices/${invoiceId}`, {
      method: 'DELETE',
    }),

  getBillingPeriodEvidence: (
    workspaceId: string,
    jobId: string,
    periodStart: string,
    periodEnd: string
  ) => {
    const p = new URLSearchParams({ periodStart, periodEnd })
    return request<{
      deliveries: BillingPeriodDelivery[]
      installations: BillingPeriodInstallation[]
    }>(`/workspaces/${workspaceId}/jobs/${jobId}/billing-period-evidence?${p}`)
  },

  previewTaskBulkDelete: (
    workspaceId: string,
    connectionId: string,
    before: string,
    timezone?: string
  ) => {
    const p = new URLSearchParams({ before });
    if (timezone) p.set('timezone', timezone);
    return request<{
      count: number;
      before: string;
      timezone: string;
      cutoffAt: string;
      dateField: 'sourceDate' | 'createdAt';
      keepRule: string;
    }>(
      `/workspaces/${workspaceId}/inbox-connections/${connectionId}/tasks/bulk-delete-preview?${p}`
    );
  },

  bulkDeleteTasks: (
    workspaceId: string,
    connectionId: string,
    before: string,
    timezone?: string
  ) =>
    request<{
      deleted: number;
      before: string;
      timezone: string;
      cutoffAt: string;
      dateField: 'sourceDate' | 'createdAt';
    }>(`/workspaces/${workspaceId}/inbox-connections/${connectionId}/tasks/bulk-delete`, {
      method: 'POST',
      body: JSON.stringify({ before, timezone: timezone ?? 'UTC' }),
    }),

  getJobFiles: (workspaceId: string, jobId: string, folderId?: string | null) => {
    const q = folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''
    return request<{
      folderId: string | null
      breadcrumb: Array<{ id: string; name: string }>
      folders: JobFileFolder[]
      files: JobStoredFile[]
    }>(`/workspaces/${workspaceId}/jobs/${jobId}/files${q}`)
  },

  createJobFolder: (workspaceId: string, jobId: string, data: { name: string; parentFolderId?: string | null }) =>
    request<{ folder: { id: string; name: string; parentFolderId: string | null; createdAt: string } }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/folders`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  renameJobFolder: (workspaceId: string, jobId: string, folderId: string, name: string) =>
    request<{ folder: { id: string; name: string; parentFolderId: string | null; createdAt: string } }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/folders/${folderId}`,
      { method: 'PATCH', body: JSON.stringify({ name }) }
    ),

  deleteJobFolder: async (workspaceId: string, jobId: string, folderId: string) => {
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/jobs/${jobId}/folders/${folderId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ message: res.statusText }))
      throw new Error(body.message ?? body.error ?? `Request failed: ${res.status}`)
    }
  },

  uploadJobFile: async (workspaceId: string, jobId: string, file: File, folderId?: string | null) => {
    const form = new FormData()
    form.append('file', file)
    if (folderId) form.append('folderId', folderId)
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/jobs/${jobId}/files`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ message: res.statusText }))
      throw new Error(body.message ?? body.error ?? `Upload failed: ${res.status}`)
    }
    return res.json() as Promise<{ file: JobStoredFile }>
  },

  updateJobFile: (workspaceId: string, jobId: string, fileId: string, data: { folderId?: string | null; filename?: string }) =>
    request<{ file: JobStoredFile }>(`/workspaces/${workspaceId}/jobs/${jobId}/files/${fileId}`, {
      method: 'PATCH', body: JSON.stringify(data)
    }),

  deleteJobFile: async (workspaceId: string, jobId: string, fileId: string) => {
    const res = await fetch(`${BASE}/workspaces/${workspaceId}/jobs/${jobId}/files/${fileId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ message: res.statusText }))
      throw new Error(body.message ?? body.error ?? `Request failed: ${res.status}`)
    }
  },

  getJobFileDownloadUrl: (workspaceId: string, jobId: string, fileId: string, inline = false) =>
    `${BASE}/workspaces/${workspaceId}/jobs/${jobId}/files/${fileId}/download${inline ? '?inline=true' : ''}`,

  getJobActivity: (workspaceId: string, jobId: string, page = 1) =>
    request<{ activity: JobActivity[]; pagination: { page: number; pageSize: number; totalCount: number; totalPages: number } }>(
      `/workspaces/${workspaceId}/jobs/${jobId}/activity?page=${page}&pageSize=50`
    ),

  addJobMember: (workspaceId: string, jobId: string, userId: string, role?: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/members`, {
      method: 'POST', body: JSON.stringify({ userId, role })
    }),

  removeJobMember: (workspaceId: string, jobId: string, userId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/members/${userId}`, {
      method: 'DELETE'
    }),

  addJobAlias: (workspaceId: string, jobId: string, alias: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/aliases`, {
      method: 'POST', body: JSON.stringify({ alias })
    }),

  removeJobAlias: (workspaceId: string, jobId: string, aliasId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/jobs/${jobId}/aliases/${aliasId}`, {
      method: 'DELETE'
    }),

  getEmailAttachments: (workspaceId: string, emailId: string) =>
    request<{ attachments: StoredAttachment[] }>(`/workspaces/${workspaceId}/emails/${emailId}/attachments`),

  getStoredAttachmentDownloadUrl: (workspaceId: string, attachmentId: string, inline = false) =>
    `${BASE}/workspaces/${workspaceId}/attachments/${attachmentId}/download${inline ? '?inline=true' : ''}`,

  listIntelligence: (workspaceId: string, params?: { includeHidden?: boolean }) => {
    const p = new URLSearchParams()
    if (params?.includeHidden) p.set('includeHidden', 'true')
    const q = p.toString()
    return request<{ components: IntelligenceSafeDto[] }>(
      `/workspaces/${workspaceId}/intelligence${q ? `?${q}` : ''}`
    )
  },

  getAiControlCenter: (workspaceId: string) =>
    request<AiControlCenterDto>(`/workspaces/${workspaceId}/ai-control`),

  updateAiControlCenter: (
    workspaceId: string,
    body: {
      confirm: true
      expectedConfigVersion?: number | null
      subsystems: Record<string, Partial<AiControlSubsystemState>>
    }
  ) =>
    request<{ config: AiControlConfigPayload; note: string }>(
      `/workspaces/${workspaceId}/ai-control`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),

  getJobIntelligenceLabConfig: (workspaceId: string) =>
    request<{
      productionIntelligenceModelId: string
      productionMatcherPolicyId: string
      documentedMatcherPolicyId: string | null
      intelligenceModels: Array<Record<string, unknown>>
      matcherModels: Array<Record<string, unknown>>
    }>(`/workspaces/${workspaceId}/intelligence/job-intelligence/config`),

  setJobIntelligenceProductionModel: (
    workspaceId: string,
    body: { intelligenceModelId: string; confirm: true }
  ) =>
    request<{ productionIntelligenceModelId: string; note: string }>(
      `/workspaces/${workspaceId}/intelligence/job-intelligence/config/production-model`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  runJobIntelligenceLab: (
    workspaceId: string,
    body: {
      jobId: string
      associationMode: 'PRODUCTION_ASSIGNMENTS' | 'MATCHER_POLICY'
      matcherModelId?: string
      intelligenceModelId?: string
    }
  ) =>
    request<{ runId: string; status: string }>(
      `/workspaces/${workspaceId}/intelligence/job-intelligence/lab/runs`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listJobIntelligenceLabRuns: (workspaceId: string, jobId?: string) => {
    const q = jobId ? `?jobId=${encodeURIComponent(jobId)}` : ''
    return request<{ runs: Array<Record<string, unknown>> }>(
      `/workspaces/${workspaceId}/intelligence/job-intelligence/lab/runs${q}`
    )
  },

  getJobIntelligenceLabRun: (workspaceId: string, runId: string) =>
    request<{ run: Record<string, unknown> }>(
      `/workspaces/${workspaceId}/intelligence/job-intelligence/lab/runs/${runId}`
    ),

  compareJobIntelligenceLabRuns: (workspaceId: string, runIds: string[]) =>
    request<{ comparison: Record<string, unknown> }>(
      `/workspaces/${workspaceId}/intelligence/job-intelligence/lab/compare`,
      { method: 'POST', body: JSON.stringify({ runIds }) }
    ),

  getIntelligence: (workspaceId: string, intelligenceId: string) =>
    request<{
      component: IntelligenceSafeDto
      instructions: Array<{
        key: string
        available: boolean
        text: string | null
        note?: string
      }>
    }>(`/workspaces/${workspaceId}/intelligence/${encodeURIComponent(intelligenceId)}`),

  previewJobMatcherEvalDataset: (
    workspaceId: string,
    body: {
      dataset?: JobMatcherEvalDatasetSpec
      limit?: 50 | 100 | 500
    }
  ) =>
    request<{ preview: JobMatcherEvalPreview }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/eval-dataset-preview`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  evaluateJobMatcherIntelligence: (
    workspaceId: string,
    body: {
      dataset?: JobMatcherEvalDatasetSpec
      limit?: 50 | 100 | 500
      maxWrongDetails?: number
      /** Single-policy legacy; must be runnable (not retired). */
      identityPolicy?: JobMatcherRunnableIdentityPolicy
      /** Preferred: one or more runnable policies to evaluate / compare. */
      identityPolicies?: JobMatcherRunnableIdentityPolicy[]
      compareWithIdentityPolicy?:
        | Exclude<JobMatcherRunnableIdentityPolicy, 'BASELINE'>
        | 'ALL_THREE'
      evaluationRunId?: string
    }
  ) =>
    request<{ evaluation: JobMatcherEvalResult }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getJobMatcherEvalProgress: (workspaceId: string, evaluationRunId: string) =>
    request<{
      progress: {
        evaluationRunId: string
        workspaceId: string
        status: 'running' | 'completed' | 'failed'
        phase: string
        emailsTotal: number
        emailsCompleted: number
        policiesTotal: number
        policiesCompleted: number
        error: string | null
        updatedAt: number
      }
    }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/progress`
    ),

  getJobMatcherEvalRun: (workspaceId: string, evaluationRunId: string) =>
    request<{
      evaluation: JobMatcherEvalResult
      exclusions: JobMatcherEvalExclusionDto[]
      groundTruthCorrections: JobMatcherEvalGroundTruthCorrectionDto[]
    }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}`
    ),

  listJobMatcherEvalGroundTruthCorrections: (
    workspaceId: string,
    evaluationRunId: string
  ) =>
    request<{ groundTruthCorrections: JobMatcherEvalGroundTruthCorrectionDto[] }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/ground-truth-corrections`
    ),

  verifyJobMatcherEvalGroundTruthCorrection: (
    workspaceId: string,
    evaluationRunId: string,
    body: {
      emailMessageId: string
      correctedGroundTruthJobId: string
      sourceModelPolicy?: string
      note?: string
    }
  ) =>
    request<{ groundTruthCorrection: JobMatcherEvalGroundTruthCorrectionDto }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/ground-truth-corrections`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  reverseJobMatcherEvalGroundTruthCorrection: (
    workspaceId: string,
    evaluationRunId: string,
    emailMessageId: string
  ) =>
    request<{ reversed: boolean }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/ground-truth-corrections/${encodeURIComponent(emailMessageId)}`,
      { method: 'DELETE' }
    ),

  previewJobMatcherEvalGroundTruthRestoration: (
    workspaceId: string,
    params: {
      scope: 'CURRENT_EVALUATION' | 'TENANT_ALL'
      evaluationRunId?: string
    }
  ) => {
    const q = new URLSearchParams()
    q.set('scope', params.scope)
    if (params.evaluationRunId) q.set('evaluationRunId', params.evaluationRunId)
    return request<{ preview: JobMatcherEvalGroundTruthRestorationPreview }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/ground-truth-corrections/restore-preview?${q.toString()}`
    )
  },

  restoreJobMatcherEvalGroundTruthCorrections: (
    workspaceId: string,
    body: {
      scope: 'CURRENT_EVALUATION' | 'TENANT_ALL'
      evaluationRunId?: string
      confirm: true
    }
  ) =>
    request<{
      restoration: {
        reversedCount: number
        affectedEmailCount: number
        alreadyClean: boolean
      }
    }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/ground-truth-corrections/restore`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listJobMatcherEvalExclusions: (workspaceId: string, evaluationRunId: string) =>
    request<{ exclusions: JobMatcherEvalExclusionDto[] }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/exclusions`
    ),

  excludeJobMatcherEvalEmail: (
    workspaceId: string,
    evaluationRunId: string,
    body: { emailMessageId: string; reason?: string }
  ) =>
    request<{ exclusion: JobMatcherEvalExclusionDto }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/exclusions`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  restoreJobMatcherEvalEmail: (
    workspaceId: string,
    evaluationRunId: string,
    emailMessageId: string
  ) =>
    request<{ restored: boolean }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/evaluate/${encodeURIComponent(evaluationRunId)}/exclusions/${encodeURIComponent(emailMessageId)}`,
      { method: 'DELETE' }
    ),

  getJobMatcherEvalEmail: (workspaceId: string, emailMessageId: string) =>
    request<{ email: JobMatcherEvalEmailDetail }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/emails/${encodeURIComponent(emailMessageId)}`
    ),

  listJobMatcherTestEmails: (
    workspaceId: string,
    params?: { search?: string; take?: number }
  ) => {
    const p = new URLSearchParams()
    if (params?.search?.trim()) p.set('search', params.search.trim())
    if (params?.take) p.set('take', String(params.take))
    const q = p.toString()
    return request<{
      emails: Array<{
        id: string
        subject: string | null
        senderEmail: string | null
        receivedAt: string | null
        jobId: string | null
        jobName: string | null
        jobNumber: string | null
        jobAssignmentSource: string | null
      }>
    }>(`/workspaces/${workspaceId}/intelligence/job-matcher/test-emails${q ? `?${q}` : ''}`)
  },

  testJobMatcherOne: (
    workspaceId: string,
    body: { emailMessageId: string }
  ) =>
    request<{ test: JobMatcherTestOneResult }>(
      `/workspaces/${workspaceId}/intelligence/job-matcher/test-one`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  previewSubtypeDiscovery: (
    workspaceId: string,
    body: SubtypeDiscoveryConfigInput
  ) =>
    request<{ preview: SubtypeDiscoveryPreview }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/preview`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  startSubtypeDiscoveryRun: (
    workspaceId: string,
    body: SubtypeDiscoveryConfigInput
  ) =>
    request<{ runId: string; jobId: string; config: SubtypeDiscoveryConfigInput }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listSubtypeDiscoveryRuns: (workspaceId: string) =>
    request<{
      runs: Array<{
        id: string
        status: string
        createdAt: string
        completedAt: string | null
        summary: SubtypeDiscoverySummary | null
        config: SubtypeDiscoveryConfigInput
      }>
    }>(`/workspaces/${workspaceId}/intelligence/subtype-discovery/runs`),

  getSubtypeDiscoveryRun: (workspaceId: string, runId: string) =>
    request<{ run: SubtypeDiscoveryRunDto }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}`
    ),

  cancelSubtypeDiscoveryRun: (workspaceId: string, runId: string) =>
    request<{ status: string }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/cancel`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  listSubtypeRecommendationDecisions: (workspaceId: string, runId: string) =>
    request<{ decisions: SubtypeRecommendationDecisionDto[] }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/decisions`
    ),

  setSubtypeRecommendationDecision: (
    workspaceId: string,
    runId: string,
    recommendationId: string,
    body: {
      status: 'REJECTED' | 'MERGED' | 'DEFERRED' | 'PENDING'
      editedPayload?: SubtypeRecommendationEditPayload | null
      mergeTargetKey?: string | null
      notes?: string | null
    }
  ) =>
    request<{ decision: SubtypeRecommendationDecisionDto }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/recommendations/${encodeURIComponent(recommendationId)}/decision`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  previewSubtypeRecommendationApproval: (
    workspaceId: string,
    runId: string,
    recommendationId: string,
    body?: { editedPayload?: SubtypeRecommendationEditPayload | null }
  ) =>
    request<{ preview: SubtypeApprovalPreview }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/recommendations/${encodeURIComponent(recommendationId)}/preview-approval`,
      { method: 'POST', body: JSON.stringify(body ?? {}) }
    ),

  approveSubtypeRecommendation: (
    workspaceId: string,
    runId: string,
    recommendationId: string,
    body: {
      confirmApply: true
      editedPayload?: SubtypeRecommendationEditPayload | null
      notes?: string | null
    }
  ) =>
    request<{
      decision: SubtypeRecommendationDecisionDto
      revision: TaxonomyRevisionDto
      businessTypeId: string
    }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/recommendations/${encodeURIComponent(recommendationId)}/approve`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listTaxonomyRevisions: (workspaceId: string) =>
    request<{ revisions: TaxonomyRevisionDto[] }>(
      `/workspaces/${workspaceId}/intelligence/taxonomy/revisions`
    ),

  rollbackTaxonomyRevision: (
    workspaceId: string,
    revisionId: string,
    body: { confirmRollback: true }
  ) =>
    request<{ revision: TaxonomyRevisionDto; rollbackRevision: TaxonomyRevisionDto }>(
      `/workspaces/${workspaceId}/intelligence/taxonomy/revisions/${encodeURIComponent(revisionId)}/rollback`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  runSubtypeTaxonomyEval: (
    workspaceId: string,
    runId: string,
    body: { proposedRecommendationIds: string[] }
  ) =>
    request<{
      evalRunId: string
      metrics: SubtypeTaxonomyEvalMetrics
      emailChangeCount: number
    }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/runs/${encodeURIComponent(runId)}/taxonomy-eval`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listSubtypeTaxonomyEvals: (workspaceId: string, discoveryRunId?: string) => {
    const q = discoveryRunId
      ? `?discoveryRunId=${encodeURIComponent(discoveryRunId)}`
      : ''
    return request<{
      evals: Array<{
        id: string
        label: string
        discoveryRunId: string | null
        groundTruthQuality: string
        metrics: SubtypeTaxonomyEvalMetrics
        createdAt: string
      }>
    }>(`/workspaces/${workspaceId}/intelligence/subtype-discovery/taxonomy-evals${q}`)
  },

  getSubtypeTaxonomyEval: (workspaceId: string, evalRunId: string) =>
    request<{
      eval: {
        id: string
        label: string
        discoveryRunId: string | null
        taxonomySnapshot: unknown
        metrics: SubtypeTaxonomyEvalMetrics
        emailChanges: unknown
        groundTruthQuality: string
        methodologyNotes: string
        createdAt: string
      }
    }>(
      `/workspaces/${workspaceId}/intelligence/subtype-discovery/taxonomy-evals/${encodeURIComponent(evalRunId)}`
    ),

  getCustomers: (
    workspaceId: string,
    params?: { includeCounts?: boolean; search?: string }
  ) => {
    const p = new URLSearchParams()
    if (params?.includeCounts) p.set('includeCounts', 'true')
    if (params?.search?.trim()) p.set('search', params.search.trim())
    const q = p.toString()
    return request<{ customers: CustomerSummary[] }>(
      `/workspaces/${workspaceId}/reference/customers${q ? `?${q}` : ''}`
    )
  },

  createCustomer: (
    workspaceId: string,
    body: {
      name: string
      primaryEmail?: string | null
      domain?: string | null
      phone?: string | null
      externalRef?: string | null
      notes?: string | null
    }
  ) =>
    request<{ customer: CustomerSummary; created: boolean }>(
      `/workspaces/${workspaceId}/reference/customers`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  getCustomer: (workspaceId: string, customerId: string) =>
    request<CustomerDetailResponse>(
      `/workspaces/${workspaceId}/reference/customers/${customerId}`
    ),

  updateCustomer: (
    workspaceId: string,
    customerId: string,
    body: {
      name?: string
      primaryEmail?: string | null
      domain?: string | null
      phone?: string | null
      externalRef?: string | null
      notes?: string | null
    }
  ) =>
    request<{ customer: CustomerSummary }>(
      `/workspaces/${workspaceId}/reference/customers/${customerId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  getWorkspaceMembers: (workspaceId: string) =>
    request<{ members: WorkspaceMemberSummary[] }>(`/admin/workspaces/${workspaceId}/members`),

  // Discovered Folders
  getDiscoveredFolders: (workspaceId: string, params?: {
    status?: string; mailboxEmail?: string; connectionId?: string; search?: string; hasMatch?: boolean;
    root?: string; page?: number; pageSize?: number;
  }) => {
    const p = new URLSearchParams();
    if (params?.status) p.set('status', params.status);
    if (params?.mailboxEmail) p.set('mailboxEmail', params.mailboxEmail);
    if (params?.connectionId) p.set('connectionId', params.connectionId);
    if (params?.search) p.set('search', params.search);
    if (params?.hasMatch !== undefined) p.set('hasMatch', String(params.hasMatch));
    if (params?.root) p.set('root', params.root);
    if (params?.page) p.set('page', String(params.page));
    if (params?.pageSize) p.set('pageSize', String(params.pageSize));
    return request<{
      folders: DiscoveredFolderItem[];
      pagination: { page: number; pageSize: number; totalCount: number; totalPages: number };
      summary: FolderSummaryMetrics;
    }>(
      `/workspaces/${workspaceId}/discovered-folders?${p.toString()}`
    );
  },

  getDiscoveredFolderDetail: (workspaceId: string, folderId: string) =>
    request<FolderDetailResponse>(`/workspaces/${workspaceId}/discovered-folders/${folderId}`),

  matchDiscoveredFolder: (workspaceId: string, folderId: string, jobId: string) =>
    request<{ status: string; matchStatus?: string; matchedJobId: string }>(
      `/workspaces/${workspaceId}/discovered-folders/${folderId}/match`,
      { method: 'POST', body: JSON.stringify({ jobId }) }
    ),

  unmatchDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string; matchStatus?: string; matchedJobId: null }>(
      `/workspaces/${workspaceId}/discovered-folders/${folderId}/unmatch`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  scanProjectFolders: (workspaceId: string, connectionId: string) =>
    request<ProjectFolderScanSummary>(`/workspaces/${workspaceId}/project-folders/scan`, {
      method: 'POST',
      body: JSON.stringify({ connectionId }),
    }),

  analyzeProjectFolderEmails: (
    workspaceId: string,
    connectionId: string,
    folderIds?: string[]
  ) =>
    request<{ status: string; runId: string }>(
      `/workspaces/${workspaceId}/project-folders/analyze-emails`,
      {
        method: 'POST',
        body: JSON.stringify({
          connectionId,
          ...(folderIds && folderIds.length > 0 ? { folderIds } : {}),
        }),
      }
    ),

  getProjectFolderEmailAnalyzeRun: (workspaceId: string, runId: string) =>
    request<{
      run: {
        id: string;
        status: string;
        progress: {
          foldersTotal: number;
          foldersDone: number;
          currentFolderName: string | null;
          processed: number;
          created: number;
          existing: number;
          assigned: number;
          classifyQueued: number;
          classifySkipped: number;
          attachmentQueued: number;
          conflicts: number;
          failed: number;
          unavailable: number;
        };
        errorMessage: string | null;
      };
    }>(`/workspaces/${workspaceId}/project-folders/analyze-emails/${runId}`),

  getLatestProjectFolderEmailAnalyzeRun: (workspaceId: string, connectionId: string) =>
    request<{
      run: {
        id: string;
        status: string;
        progress: {
          foldersTotal: number;
          foldersDone: number;
          currentFolderName: string | null;
          processed: number;
          created: number;
          existing: number;
          assigned: number;
          classifyQueued: number;
          classifySkipped: number;
          attachmentQueued: number;
          conflicts: number;
          failed: number;
          unavailable: number;
        };
        errorMessage: string | null;
      } | null;
    }>(
      `/workspaces/${workspaceId}/project-folders/analyze-emails/latest?connectionId=${encodeURIComponent(connectionId)}`
    ),

  startBidAnalysis: (
    workspaceId: string,
    connectionId: string,
    opts?: {
      operation?: 'scan' | 'analyze' | 'scan_bids'
      scanRangePreset?: string
      customSinceAt?: string | null
    }
  ) =>
    request<{
      status: string;
      runId: string;
      operation?: 'scan' | 'analyze' | 'scan_bids';
      scanRangePreset?: string;
      scanSinceAt?: string | null;
    }>(`/workspaces/${workspaceId}/bid-analysis/analyze`, {
      method: 'POST',
      body: JSON.stringify({
        connectionId,
        operation: opts?.operation ?? 'scan_bids',
        scanRangePreset: opts?.scanRangePreset ?? '90d',
        ...(opts?.customSinceAt !== undefined
          ? { customSinceAt: opts.customSinceAt }
          : {}),
      }),
    }),

  getBidAnalysisRun: (workspaceId: string, runId: string) =>
    request<{
      run: {
        id: string;
        status: string;
        scanRangePreset?: string | null;
        scanSinceAt?: string | null;
        progress: BidEmailAnalyzeProgressView;
        errorMessage: string | null;
      };
    }>(`/workspaces/${workspaceId}/bid-analysis/runs/${runId}`),

  getLatestBidAnalysisRun: (workspaceId: string, connectionId: string) =>
    request<{
      run: {
        id: string;
        status: string;
        scanRangePreset?: string | null;
        scanSinceAt?: string | null;
        progress: BidEmailAnalyzeProgressView;
        errorMessage: string | null;
      } | null;
    }>(
      `/workspaces/${workspaceId}/bid-analysis/runs/latest?connectionId=${encodeURIComponent(connectionId)}`
    ),

  listBidFolderDiscovery: (
    workspaceId: string,
    params: {
      connectionId: string;
      role: 'BID_INVITE' | 'QUOTE';
      sort?: 'newest' | 'oldest';
      search?: string;
      page?: number;
      pageSize?: number;
    }
  ) => {
    const p = new URLSearchParams({
      connectionId: params.connectionId,
      role: params.role,
      sort: params.sort ?? 'newest',
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 50),
    });
    if (params.search) p.set('search', params.search);
    return request<{
      total: number;
      page: number;
      pageSize: number;
      items: BidFolderDiscoveryItem[];
    }>(`/workspaces/${workspaceId}/bid-analysis/discovery?${p.toString()}`);
  },

  getBidFolderDiscoveryCounts: (workspaceId: string, connectionId: string) =>
    request<{ bidInvites: number; quotes: number }>(
      `/workspaces/${workspaceId}/bid-analysis/discovery/counts?connectionId=${encodeURIComponent(connectionId)}`
    ),

  listBidCandidates: (
    workspaceId: string,
    params: { connectionId: string; status?: string; limit?: number; includeHistory?: boolean }
  ) => {
    const p = new URLSearchParams();
    p.set('connectionId', params.connectionId);
    if (params.status) p.set('status', params.status);
    if (params.limit) p.set('limit', String(params.limit));
    if (params.includeHistory) p.set('includeHistory', 'true');
    const q = p.toString();
    return request<{ candidates: BidCandidateSummary[] }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates?${q}`
    );
  },

  getBidCandidate: (workspaceId: string, candidateId: string) =>
    request<{ candidate: BidCandidateDetail }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates/${candidateId}`
    ),

  updateBidCandidate: (
    workspaceId: string,
    candidateId: string,
    body: {
      projectName?: string | null;
      customerName?: string | null;
      bidDueAt?: string | null;
      jobNumber?: string | null;
      scope?: string | null;
      notes?: string | null;
      status?: 'READY' | 'NEEDS_REVIEW' | 'DISCOVERED';
      reviewNotes?: string | null;
    }
  ) =>
    request<{ status: string; candidateId: string }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates/${candidateId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  clearBidAnalysis: (workspaceId: string, connectionId: string) =>
    request<{
      status: string;
      discoveryDeleted: number;
      quotesDeleted: number;
      candidateEmailsUnlinked: number;
      candidatesDeleted: number;
      runsDeleted: number;
      confirmedRetained?: number;
      candidatesRetained?: number;
      durableQuotesRetained?: number;
    }>(`/workspaces/${workspaceId}/bid-analysis/clear`, {
      method: 'POST',
      body: JSON.stringify({ connectionId }),
    }),

  /** @deprecated Prefer createOperationalBidCandidate — no Job number. */
  createBidCandidate: (
    workspaceId: string,
    body: {
      projectName: string;
      customerName?: string | null;
      bidDueAt?: string | null;
      jobNumber?: string | null;
      notes?: string | null;
    }
  ) =>
    request<{ candidateId: string }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates`,
      {
        method: 'POST',
        body: JSON.stringify({
          projectName: body.projectName,
          customerName: body.customerName,
          bidDueAt: body.bidDueAt,
          notes: body.notes,
          // jobNumber intentionally omitted — Candidates do not get Job numbers.
        }),
      }
    ),

  listOperationalBidCandidates: (
    workspaceId: string,
    params?: {
      quote?: 'all' | 'with' | 'without';
      dueSoon?: boolean;
      includeArchived?: boolean;
      search?: string;
    }
  ) => {
    const q = new URLSearchParams();
    if (params?.quote) q.set('quote', params.quote);
    if (params?.dueSoon) q.set('dueSoon', 'true');
    if (params?.includeArchived) q.set('includeArchived', 'true');
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<{
      candidates: OperationalBidCandidate[];
      summary: {
        total: number;
        withQuote: number;
        withoutQuote: number;
        dueSoon: number;
      };
    }>(`/workspaces/${workspaceId}/bid-candidates${qs ? `?${qs}` : ''}`);
  },

  getOperationalBidCandidate: (workspaceId: string, candidateId: string) =>
    request<{ candidate: OperationalBidCandidateDetail }>(
      `/workspaces/${workspaceId}/bid-candidates/${candidateId}`
    ),

  previewConvertBidCandidateToJob: (workspaceId: string, candidateId: string) =>
    request<{
      preview: {
        candidateId: string
        lifecycle: string
        convertible: boolean
        alreadyConverted: boolean
        existingJobId: string | null
        projectName: string
        customerId: string | null
        customerName: string | null
        suggestedJobNumber: string | null
        startDate: string | null
        bidDueAt: string | null
        scopeSummary: string | null
        notes: string | null
        estimatorUserId: string | null
        externalProjectNumber: string | null
        emailCount: number
        quoteCount: number
        carryForward: {
          emails: boolean
          quotes: boolean
          attachmentsViaEmails: boolean
          aliases: boolean
          notes: boolean
          scope: boolean
        }
      }
    }>(`/workspaces/${workspaceId}/bid-candidates/${candidateId}/convert-to-job`),

  convertBidCandidateToJob: (
    workspaceId: string,
    candidateId: string,
    body: {
      projectName?: string
      customerName?: string | null
      customerId?: string | null
      jobNumber: string
      startDate?: string | null
      bidDueAt?: string | null
      description?: string | null
      notes?: string | null
      estimatorUserId?: string | null
      confirmCreateDespiteExisting?: boolean
    }
  ) =>
    request<{
      candidate: {
        id: string
        lifecycle: string
        canonicalJobId: string
      }
      job: {
        id: string
        jobNumber: string | null
        name: string
        status: string
      }
      created: boolean
      reused: boolean
      attachedEmailCount: number
    }>(`/workspaces/${workspaceId}/bid-candidates/${candidateId}/convert-to-job`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createOperationalBidCandidate: (
    workspaceId: string,
    body: {
      projectName: string;
      customerName?: string | null;
      customerId?: string | null;
      resolveCreateCustomer?: boolean;
      bidDueAt?: string | null;
      anticipatedStartAt?: string | null;
      scope?: string | null;
      notes?: string | null;
      externalProjectNumber?: string | null;
    }
  ) =>
    request<{ candidateId: string; lifecycle: string }>(
      `/workspaces/${workspaceId}/bid-candidates`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  /** Inbox → permanent Bid Candidate (no Job / Job number). */
  createBidCandidateFromEmail: (
    workspaceId: string,
    body: {
      messageId: string;
      projectName: string;
      customerName?: string | null;
      customerId?: string | null;
      resolveCreateCustomer?: boolean;
      bidDueAt?: string | null;
      anticipatedStartAt?: string | null;
      scope?: string | null;
      notes?: string | null;
      externalProjectNumber?: string | null;
      role?: 'BID_INVITE' | 'QUOTE' | 'SUPPORTING' | 'ADDENDUM';
    }
  ) =>
    request<{ candidateId: string; emailMessageId: string; lifecycle: string }>(
      `/workspaces/${workspaceId}/bid-candidates/from-email`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  /** Inbox → assign EmailMessage to existing Bid Candidate (manual = authoritative). */
  assignEmailToBidCandidate: (
    workspaceId: string,
    candidateId: string,
    body: {
      messageId: string;
      role?: 'BID_INVITE' | 'SUPPORTING' | 'ADDENDUM' | 'QUOTE';
      forceReassign?: boolean;
    }
  ) =>
    request<{ candidateId: string; emailMessageId: string }>(
      `/workspaces/${workspaceId}/bid-candidates/${candidateId}/assign-email`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  patchOperationalBidCandidate: (
    workspaceId: string,
    candidateId: string,
    body: {
      projectName?: string;
      customerName?: string | null;
      customerId?: string | null;
      bidDueAt?: string | null;
      anticipatedStartAt?: string | null;
      scope?: string | null;
      scopeDetail?: {
        tradeCategory?: string | null;
        summary?: string | null;
        items?: string[];
        work?: string[];
        exclusions?: string[];
        qualifications?: string[];
      };
      notes?: string | null;
      lifecycle?: 'OPEN' | 'QUOTED' | 'LOST' | 'ARCHIVED';
      estimatorUserId?: string | null;
      externalProjectNumber?: string | null;
    }
  ) =>
    request<{ candidateId: string }>(
      `/workspaces/${workspaceId}/bid-candidates/${candidateId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  unlinkEmailFromBidCandidate: (
    workspaceId: string,
    candidateId: string,
    emailMessageId: string
  ) =>
    request<{ candidateId: string; emailMessageId: string; unlinked: boolean }>(
      `/workspaces/${workspaceId}/bid-candidates/${candidateId}/emails/${emailMessageId}`,
      { method: 'DELETE' }
    ),

  resolveBidCandidateExistingJob: (
    workspaceId: string,
    candidateId: string,
    body: {
      resolution: 'SAME' | 'DIFFERENT' | 'NEEDS_REVIEW';
      existingJobId?: string;
    }
  ) =>
    request<{ candidateId: string; existingJobMatchStatus: string }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates/${candidateId}/resolve-existing-job`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  listBidQuotes: (
    workspaceId: string,
    params?: {
      connectionId?: string;
      matchStatus?: string;
      page?: number;
      pageSize?: number;
    }
  ) => {
    const p = new URLSearchParams();
    if (params?.connectionId) p.set('connectionId', params.connectionId);
    if (params?.matchStatus) p.set('matchStatus', params.matchStatus);
    if (params?.page) p.set('page', String(params.page));
    if (params?.pageSize) p.set('pageSize', String(params.pageSize));
    const q = p.toString();
    return request<{
      total: number;
      page: number;
      pageSize: number;
      quotes: BidQuoteStagingSummary[];
    }>(`/workspaces/${workspaceId}/bid-analysis/quotes${q ? `?${q}` : ''}`);
  },

  updateBidQuote: (
    workspaceId: string,
    quoteId: string,
    body: {
      bidCandidateId?: string | null;
      unmatch?: boolean;
      reject?: boolean;
      displayName?: string | null;
      extractedScope?: string | null;
      extractedAmount?: number | null;
      currency?: string | null;
      extractedNotes?: string | null;
    }
  ) =>
    request<{ status: string; quoteId: string }>(
      `/workspaces/${workspaceId}/bid-analysis/quotes/${quoteId}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),

  importBidCandidates: (workspaceId: string, candidateIds: string[]) =>
    request<{
      imported: Array<{
        candidateId: string;
        jobId: string;
        created: boolean;
        attachedEmailCount?: number;
        emailConflicts?: Array<{
          emailMessageId: string;
          existingJobId: string;
          reason: string;
        }>;
      }>;
      failed: Array<{ candidateId: string; reason: string; code?: string }>;
      skipped: Array<{ candidateId: string; reason: string }>;
    }>(`/workspaces/${workspaceId}/bid-analysis/import`, {
      method: 'POST',
      body: JSON.stringify({ candidateIds }),
    }),

  promoteBidCandidate: (
    workspaceId: string,
    candidateId: string,
    body: {
      mode?: 'create' | 'attach';
      existingJobId?: string;
      projectName?: string;
      customerName?: string | null;
      bidDueAt?: string | null;
      jobNumber?: string | null;
      confirmCreateDespiteExisting?: boolean;
    }
  ) =>
    request<{
      candidateId: string;
      jobId: string;
      created: boolean;
      attachedEmailCount: number;
    }>(`/workspaces/${workspaceId}/bid-analysis/candidates/${candidateId}/promote`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  rejectBidCandidate: (
    workspaceId: string,
    candidateId: string,
    reviewNotes?: string | null
  ) =>
    request<{ status: string; candidateId: string }>(
      `/workspaces/${workspaceId}/bid-analysis/candidates/${candidateId}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reviewNotes: reviewNotes ?? null }),
      }
    ),

  getVerifiedProjectFolders: (
    workspaceId: string,
    params?: { connectionId?: string; mailboxEmail?: string }
  ) => {
    const p = new URLSearchParams();
    if (params?.connectionId) p.set('connectionId', params.connectionId);
    if (params?.mailboxEmail) p.set('mailboxEmail', params.mailboxEmail);
    const q = p.toString();
    return request<{ folders: DiscoveredFolderItem[] }>(
      `/workspaces/${workspaceId}/project-folders/verified${q ? `?${q}` : ''}`
    );
  },

  /** Active Jobs with no SUGGESTED/VERIFIED DiscoveredFolder for this mailbox. */
  getJobsWithoutProjectFolder: (
    workspaceId: string,
    connectionId: string,
    pageSize = 200
  ) => {
    const p = new URLSearchParams({
      connectionId,
      pageSize: String(pageSize),
    });
    return request<{ total: number; jobsTotal?: number; jobs: JobLookup[] }>(
      `/workspaces/${workspaceId}/project-folders/jobs-without-folder?${p.toString()}`
    );
  },

  approveDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}/approve`, {
      method: 'POST', body: JSON.stringify({})
    }),

  createJobFromFolder: (workspaceId: string, folderId: string, jobData?: {
    jobNumber?: string; name?: string; status?: string; customerId?: string;
    description?: string; startDate?: string; targetCompletionDate?: string;
  }) =>
    request<{ status: string; job: { id: string; name: string; jobNumber: string | null } }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}/create-job`, {
      method: 'POST', body: JSON.stringify(jobData ?? {})
    }),

  ignoreDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}/ignore`, {
      method: 'POST', body: JSON.stringify({})
    }),

  restoreDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}/restore`, {
      method: 'POST', body: JSON.stringify({})
    }),

  archiveDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}/archive`, {
      method: 'POST', body: JSON.stringify({})
    }),

  deleteDiscoveredFolder: (workspaceId: string, folderId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/discovered-folders/${folderId}`, {
      method: 'DELETE'
    }),

  clearDiscoveredFolders: (workspaceId: string) =>
    request<{ status: string; deletedFolders: number; deletedAliases: number }>(
      `/workspaces/${workspaceId}/discovered-folders`,
      { method: 'DELETE' }
    ),

  // Job Folder Roots
  getJobFolderRoots: (workspaceId: string) =>
    request<{ roots: JobFolderRootItem[] }>(`/workspaces/${workspaceId}/job-folder-roots`),

  addJobFolderRoot: (workspaceId: string, data: { rootName: string; mailboxEmail?: string; providerFolderId?: string; folderPath?: string; folderName?: string }) =>
    request<{ root: JobFolderRootItem }>(`/workspaces/${workspaceId}/job-folder-roots`, {
      method: 'POST', body: JSON.stringify(data)
    }),

  removeJobFolderRoot: (workspaceId: string, rootId: string) =>
    request<{ status: string }>(`/workspaces/${workspaceId}/job-folder-roots/${rootId}`, {
      method: 'DELETE'
    }),
};

export interface ImportResult {
  status: string;
  entity: string;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; error: string }>;
}

export interface ExtractedRecord {
  name: string;
  email?: string | null;
  phone?: string | null;
  domain?: string | null;
  company?: string | null;
  jobNumber?: string | null;
  notes?: string | null;
}

export interface ExtractionResult {
  inferredType: 'customer' | 'vendor' | 'contact' | 'job' | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  records: ExtractedRecord[];
}

export interface AdminWorkspace {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  createdAt: string;
  counts: { members: number; connections: number; messages: number };
}

export interface WorkerJobCapabilities {
  pause: boolean
  resume: boolean
  cancel: boolean
  retry: boolean
  remove: boolean
  revert: boolean
}

export interface WorkerJobProgress {
  current: number
  total: number | null
  percent: number | null
  unit: string
  stage?: string
}

export interface WorkerJobRow {
  queue: string
  jobId: string
  jobName: string
  displayName: string
  displayState: string
  queueState: string | null
  runState: string | null
  workspaceId: string | null
  resourceLabel: string
  resourceKind: string
  resourceId: string | null
  inboxConnectionId: string | null
  queuedAt: string | null
  startedAt: string | null
  finishedAt: string | null
  durationMs: number | null
  attemptsMade: number
  maxAttempts: number | null
  progress: WorkerJobProgress | null
  origin: string
  attention: 'LONG_RUNNING' | 'INCONSISTENT' | null
  lastProgressAt: string | null
  queueUnreadable: boolean
  failedReason: string | null
  capabilities: WorkerJobCapabilities
  revertReason: string
}

export interface WorkerJobsList {
  summary: {
    active: number
    queued: number
    delayed: number
    failed: number
    paused: number
    completed: number
  }
  queues: Array<{
    name: string
    displayName: string
    paused: boolean
    counts: WorkerJobsList['summary']
  }>
  schedules: Array<{
    queue: string
    id: string | null
    pattern: string | null
    next: number | null
    connectionId: string | null
    canDisable: boolean
  }>
  jobs: WorkerJobRow[]
  page: number
  pageSize: number
  total: number
  truncated: boolean
}

export interface WorkerJobDetail {
  job: WorkerJobRow
  payload: unknown
  stack: string[]
  queuePaused: boolean
}

export interface AdminMailbox {
  id: string;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  provider: string;
  email: string;
  displayName: string | null;
  status: string;
  ingestionMode: string;
  nativeListeningEnabled?: boolean;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastReceivedAt: string | null;
  lastProcessedAt: string | null;
  lastError: string | null;
  counts: { messages: number; threads: number };
}

export interface AdminMember {
  membershipId: string;
  userId: string;
  email: string;
  name: string | null;
  role: string;
  isPlatformAdmin: boolean;
  lastLoginAt: string | null;
  memberSince: string;
}

export interface JobLookup {
  id: string;
  jobNumber: string | null;
  name: string;
  status: string;
  customerName?: string | null;
}

export interface InlineImageRelevanceInfo {
  emailAttachmentId: string;
  relevance: 'RELEVANT' | 'NOISE' | 'UNCERTAIN';
  noiseReason:
    | 'LOGO'
    | 'ICON'
    | 'SIGNATURE_GRAPHIC'
    | 'DECORATIVE'
    | 'TRACKING_PIXEL'
    | 'BADGE'
    | 'REPEATED_BRANDING'
    | 'OTHER_NOISE'
    | null;
  confidence: number;
  method: string;
  analyzerVersion: string;
  evidence: string;
  analyzedAt: string;
  correctedAt: string | null;
  priorRelevance: 'RELEVANT' | 'NOISE' | 'UNCERTAIN' | null;
  priorMethod: string | null;
}

export interface JobDocumentControl {
  id: string
  jobId: string
  sourceType: 'EMAIL_ATTACHMENT' | 'JOB_UPLOAD'
  jobFileId: string | null
  emailAttachmentId: string | null
  documentType: JobDocumentRecordType
  documentTypeLabel: string
  documentNumber: string | null
  title: string | null
  revision: string | null
  documentDate: string | null
  workPackageId: string | null
  workPackageName: string | null
  submittalStatus: JobDocumentSubmittalStatus | null
  submittalStatusLabel: string | null
  isCurrent: boolean
  supersedesId: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export type JobDocumentRecordType =
  | 'OTHER'
  | 'ARCHITECTURAL_DRAWING'
  | 'STRUCTURAL_DRAWING'
  | 'CIVIL_DRAWING'
  | 'SPECIFICATION'
  | 'SHOP_DRAWING'
  | 'SUBMITTAL'
  | 'RFI_DOCUMENT'
  | 'ASI'
  | 'BULLETIN'
  | 'ADDENDUM'
  | 'PROPOSAL_QUOTE'
  | 'PURCHASE_ORDER'
  | 'CONTRACT'
  | 'CHANGE_ORDER'
  | 'INVOICE'
  | 'DELIVERY_DOCUMENT'

export type JobDocumentSubmittalStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'APPROVED_AS_NOTED'
  | 'REVISE_AND_RESUBMIT'
  | 'REJECTED'

export interface JobLibraryFile {
  id: string;
  filename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  date: string;
  sourceType: 'EMAIL_ATTACHMENT' | 'JOB_UPLOAD';
  fileType: 'IMAGES' | 'PDF' | 'SPREADSHEETS' | 'DOCUMENTS' | 'OTHER';
  emailId: string | null;
  emailSubject: string | null;
  sender: string | null;
  folderId: string | null;
  previewable: boolean;
  /** Present for email-attachment images when analyzed. Never implies deletion/hiding. */
  imageRelevance?: InlineImageRelevanceInfo | null;
  /** Project document-control metadata. Null = Unclassified. */
  control?: JobDocumentControl | null;
}

export interface BiddingProject {
  id: string
  name: string
  jobNumber: string | null
  status: string
  customerId: string | null
  customerName: string | null
  bidDueAt: string | null
  emailCount: number
  threadCount: number
  unreadCount: number
  lastActivityAt: string | null
  recentSender: string | null
}

export type BidCandidateLifecycle =
  | 'OPEN'
  | 'QUOTED'
  | 'CONVERTED'
  | 'LOST'
  | 'ARCHIVED'

export interface OperationalBidCandidate {
  id: string
  identityKey: string
  lifecycle: BidCandidateLifecycle
  analysisStatus: string
  projectName: string | null
  customerName: string | null
  customerId: string | null
  bidDueAt: string | null
  anticipatedStartAt: string | null
  scopeSummary: string | null
  notes: string | null
  quoteCount: number
  emailCount: number
  quoteAmount: number | null
  quoteCurrency: string | null
  externalProjectNumber: string | null
  canonicalJobId: string | null
  createdAt: string
  updatedAt: string
}

export interface OperationalBidCandidateDetail {
  id: string
  identityKey: string
  lifecycle: BidCandidateLifecycle
  analysisStatus: string
  projectName: string | null
  customerName: string | null
  customerId: string | null
  bidDueAt: string | null
  anticipatedStartAt: string | null
  estimator: { id: string; name: string | null; email: string } | null
  externalProjectNumber: string | null
  scopeSummary: string | null
  scopeDetail: unknown
  notes: string | null
  originalBidSource: string
  canonicalJobId: string | null
  canonicalJob: {
    id: string
    jobNumber: string | null
    name: string
    status: string
  } | null
  createdAt: string
  updatedAt: string
  userEditedFields?: unknown
  emails: Array<{
    id: string
    role: string
    isPrimary: boolean
    matchConfidence: number | null
    message: {
      id: string
      subject: string | null
      senderName: string | null
      senderEmail: string
      receivedAt: string | null
      sentAt: string
      direction: string | null
      hasAttachments: boolean
      attachmentMetadata: unknown
      inboxConnectionId: string
    }
  }>
  quotes: Array<{
    id: string
    displayName: string | null
    amount: number | null
    currency: string | null
    scopeSummary: string | null
    scopeDetail: unknown
    notes: string | null
    isDurable: boolean
    matchStatus: string
    message: {
      id: string
      subject: string | null
      sentAt: string
      receivedAt: string | null
      hasAttachments: boolean
      attachmentMetadata: unknown
      inboxConnectionId: string
    }
  }>
}

export interface JobFabricationItem {
  id: string;
  name: string;
  quantity: number;
  estimatedHoursPerPiece: number;
  totalHours: number;
  sortOrder: number;
  workPackageId?: string | null;
}

export type JobWorkPackageStatus =
  | 'NOT_STARTED'
  | 'DETAILING'
  | 'AWAITING_APPROVAL'
  | 'FIELD_MEASURE'
  | 'READY_FOR_FABRICATION'
  | 'FABRICATING'
  | 'READY_TO_SHIP'
  | 'DELIVERED'
  | 'INSTALLING'
  | 'COMPLETE'
  | 'ON_HOLD'

export interface JobWorkPackage {
  id: string
  jobId: string
  parentId: string | null
  name: string
  description: string | null
  status: JobWorkPackageStatus
  statusLabel: string
  sortOrder: number
  notes: string | null
  itemCount: number
  totalQuantity: number
  estimatedHours: number
  childCount: number
  nextMilestone?: {
    id: string
    name: string
    type: string
    typeLabel: string
    plannedDate: string | null
    overdue: boolean
  } | null
  procurementItemCount?: number
  procurementAtRiskCount?: number
  deliveryCount?: number
  lastDeliveryDate?: string | null
  createdAt: string
  updatedAt: string
}

export interface JobWorkPackageSummary {
  total: number
  byStatus: Array<{ status: JobWorkPackageStatus; label: string; count: number }>
  active: Array<{ id: string; name: string; status: JobWorkPackageStatus; statusLabel: string }>
}

export type JobMilestoneType =
  | 'GENERAL'
  | 'SHOP_DRAWINGS'
  | 'SUBMITTAL'
  | 'APPROVAL'
  | 'FIELD_MEASURE'
  | 'MATERIAL_REQUIRED'
  | 'MATERIAL_ORDERED'
  | 'MATERIAL_EXPECTED'
  | 'FABRICATION_START'
  | 'FABRICATION_COMPLETE'
  | 'READY_TO_SHIP'
  | 'DELIVERY'
  | 'INSTALLATION_START'
  | 'INSTALLATION_COMPLETE'
  | 'PROJECT_COMPLETE'

export type JobMilestoneStatus = 'OPEN' | 'COMPLETE' | 'CANCELLED'

export interface JobMilestone {
  id: string
  jobId: string
  workPackageId: string | null
  workPackageName: string | null
  type: JobMilestoneType
  typeLabel: string
  name: string
  plannedDate: string | null
  actualDate: string | null
  status: JobMilestoneStatus
  overdue: boolean
  daysOverdue: number | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface JobScheduleSummary {
  upcoming: Array<{
    id: string
    name: string
    typeLabel: string
    plannedDate: string
    workPackageName: string | null
  }>
  overdue: Array<{
    id: string
    name: string
    typeLabel: string
    plannedDate: string
    workPackageName: string | null
    daysOverdue: number
  }>
  upcomingCount: number
  overdueCount: number
  undatedOpenCount: number
}

export interface JobChangesSummary {
  openRfiCount: number
  overdueRfiCount: number
  proposedChangeCount: number
  proposedSellImpact: string | null
  pendingChangeOrderCount: number
}

export interface JobProcurementSummary {
  needsOrderingCount: number
  atRiskCount: number
  pastExpectedCount: number
  orderedAmount: string | null
}

export interface JobDeliverySummary {
  plannedCount: number
  inTransitCount: number
  lateCount: number
  nextDelivery: {
    id: string
    deliveryNumber: string
    plannedDeliveryDate: string | null
    packageNames: string[]
  } | null
}

export type JobRfqStatus = 'DRAFT' | 'REQUESTED' | 'RECEIVED' | 'DECLINED' | 'CANCELLED'

export interface JobRfqSummary {
  totalCount: number
  draftCount: number
  requestedCount: number
  receivedCount: number
  outstandingCount: number
}

export interface JobRfq {
  id: string
  workspaceId: string
  jobId: string
  vendorId: string | null
  vendorName: string | null
  workPackageId: string | null
  workPackageName: string | null
  emailMessageId: string | null
  title: string
  description: string | null
  status: JobRfqStatus
  requestedDate: string | null
  dueDate: string | null
  receivedDate: string | null
  quotedAmount: string | null
  notes: string | null
  documentRecordIds: string[]
  createdAt: string
  updatedAt: string
}

export type JobInvoiceStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'VOID'

export interface JobInvoiceChangeOrderAllocation {
  id: string
  changeOrderId: string
  amount: string | null
  notes: string | null
  changeOrderNumber: string
  changeOrderTitle: string | null
  changeOrderStatus: string
  changeOrderSellAmount: string | null
}

export interface JobInvoice {
  id: string
  jobId: string
  invoiceNumber: string
  billingPeriodStart: string | null
  billingPeriodEnd: string | null
  invoiceDate: string
  dueDate: string | null
  status: JobInvoiceStatus
  amount: string | null
  billToCustomerId: string | null
  billToCustomerName: string | null
  documentRecordId: string | null
  documentRecord: {
    id: string
    documentType: string
    documentNumber: string | null
    title: string | null
  } | null
  notes: string | null
  changeOrderAllocations: JobInvoiceChangeOrderAllocation[]
  createdAt: string
  updatedAt: string
}

export interface JobBillingSnapshot {
  invoiceCount: number
  draftInvoiceCount: number
  draftInvoiceValue: string | null
  submittedInvoiceValue: string | null
  approvedInvoiceValue: string | null
  totalBilled: string | null
  totalBilledInvoiceCount: number
  revisedContractValue: string | null
  revisedContractValueComplete: boolean
  remainingToBill: string | null
  remainingToBillComplete: boolean
  billingPercentOfRevisedContract: string | null
  billingExceedsKnownContract: boolean
  changeOrderBilled: Array<{
    changeOrderId: string
    number: string
    approvedSellAmount: string | null
    billedToDate: string | null
    remainingUnbilled: string | null
    remainingComplete: boolean
  }>
}

export interface BillingPeriodDelivery {
  id: string
  deliveryNumber: string
  actualDeliveryDate: string | null
  status: string
  packageNames: string[]
  itemSummary: string
}

export interface BillingPeriodInstallation {
  id: string
  eventType: string
  eventDate: string | null
  workPackageName: string | null
  notes: string | null
}

/** Canonical Phase H financial snapshot from the API (one calculation path). */
export interface JobFinancialSnapshot {
  originalContractValue: string | null
  approvedChangeOrderValue: string | null
  approvedChangeOrderKnownCount: number
  approvedChangeOrderUnknownCount: number
  revisedContractValue: string | null
  revisedContractValueComplete: boolean
  pendingProposedSellValue: string | null
  pendingProposedSellUnknownCount: number
  pendingChangeOrderValue: string | null
  pendingChangeOrderUnknownCount: number
  originalEstimatedCost: string | null
  approvedChangeEstimatedCost: string | null
  approvedChangeCostKnownCount: number
  approvedChangeCostUnknownCount: number
  currentEstimatedCost: string | null
  currentEstimatedCostComplete: boolean
  purchaseOrderCommittedValue: string | null
  purchaseOrderCommittedKnownCount: number
  purchaseOrderUnknownCount: number
  knownProcurementActualCost: string | null
  knownProcurementActualCount: number
  estimatedGrossProfit: string | null
  estimatedGrossMarginPercent: string | null
  estimatedFabricationHours: number
  legacyEnteredTotal: string | null
}

export type JobShipmentStatus = 'PLANNED' | 'READY' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED'

export interface JobDelivery {
  id: string
  jobId: string
  deliveryNumber: string
  status: JobShipmentStatus
  plannedShipDate: string | null
  actualShipDate: string | null
  plannedDeliveryDate: string | null
  actualDeliveryDate: string | null
  destinationName: string | null
  destinationAddress1: string | null
  destinationAddress2: string | null
  destinationCity: string | null
  destinationState: string | null
  destinationPostalCode: string | null
  carrierName: string | null
  driverName: string | null
  truckNumber: string | null
  notes: string | null
  packages: Array<{ id: string; name: string }>
  lineCount: number
  items: Array<{
    id: string
    workPackage: { id: string; name: string } | null
    fabricationItem: { id: string; name: string; quantity: string | null } | null
    description: string
    quantity: string | null
    unit: string | null
    notes: string | null
    sortOrder: number
  }>
  documents: Array<{
    id: string
    documentNumber: string | null
    title: string | null
    documentType: string
  }>
  risk: {
    lateToShip: boolean
    lateDelivery: boolean
    atRisk: boolean
  }
  createdAt: string
  updatedAt: string
}

export interface JobInstallationRecord {
  id: string
  jobId: string
  eventType: 'STARTED' | 'PROGRESS' | 'COMPLETED'
  eventDate: string | null
  workPackage: { id: string; name: string } | null
  shipment: { id: string; deliveryNumber: string; status: string } | null
  participant: { id: string; role: string } | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export type JobProcurementCategory =
  | 'MATERIAL'
  | 'JOIST_DECK'
  | 'HARDWARE'
  | 'COATING'
  | 'OUTSOURCED_FABRICATION'
  | 'DETAILING'
  | 'ENGINEERING'
  | 'TESTING'
  | 'OTHER'

export type JobProcurementItemStatus =
  | 'NEEDED'
  | 'PRICING'
  | 'READY_TO_ORDER'
  | 'ORDERED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CANCELLED'

export interface JobProcurementItem {
  id: string
  jobId: string
  workPackage: { id: string; name: string } | null
  category: JobProcurementCategory
  isService: boolean
  description: string
  quantity: string | null
  unit: string | null
  status: JobProcurementItemStatus
  vendor: { id: string; name: string } | null
  requiredDate: string | null
  expectedDate: string | null
  receivedDate: string | null
  estimatedCost: string | null
  actualCost: string | null
  purchaseOrder: { id: string; poNumber: string; status: string } | null
  sourceChange: { id: string; number: string; title: string } | null
  quantityReceivedTotal: string | null
  receipts: Array<{
    id: string
    receivedDate: string | null
    quantityReceived: string | null
    marksComplete: boolean
    notes: string | null
    createdAt: string
  }>
  risk: {
    overdueToOrder: boolean
    lateExpected: boolean
    pastExpected: boolean
    atRisk: boolean
  }
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface JobPurchaseOrder {
  id: string
  jobId: string
  poNumber: string
  vendor: { id: string; name: string } | null
  status: 'DRAFT' | 'ISSUED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'
  orderedDate: string | null
  expectedDate: string | null
  amount: string | null
  documentRecord: {
    id: string
    documentNumber: string | null
    title: string | null
    documentType: string
  } | null
  notes: string | null
  items: Array<{
    id: string
    description: string
    status: string
    category: string
    quantity: string | null
    unit: string | null
    workPackage: { id: string; name: string } | null
    estimatedCost: string | null
    actualCost: string | null
  }>
  createdAt: string
  updatedAt: string
}

export interface JobRfi {
  id: string
  jobId: string
  number: string
  subject: string
  question: string | null
  status: 'DRAFT' | 'OPEN' | 'ANSWERED' | 'CLOSED' | 'CANCELLED'
  submittedDate: string | null
  responseDueDate: string | null
  answeredDate: string | null
  response: string | null
  overdue: boolean
  requestedBy: { id: string; role: string; name: string } | null
  assignedTo: { id: string; role: string; name: string } | null
  workPackages: Array<{ id: string; name: string }>
  documents: Array<{ id: string; documentNumber: string | null; title: string | null; documentType: string }>
  changes: Array<{ id: string; number: string; title: string; status: string }>
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface JobDirective {
  id: string
  jobId: string
  type: 'ASI' | 'BULLETIN' | 'ADDENDUM' | 'OTHER'
  status: 'ACTIVE' | 'VOID'
  number: string
  title: string
  issuedDate: string | null
  summary: string | null
  notes: string | null
  workPackages: Array<{ id: string; name: string }>
  documents: Array<{ id: string; documentNumber: string | null; title: string | null; documentType: string }>
  changes: Array<{ id: string; number: string; title: string; status: string }>
  createdAt: string
  updatedAt: string
}

export interface JobChange {
  id: string
  jobId: string
  number: string
  title: string
  description: string | null
  type: string
  status: 'IDENTIFIED' | 'PRICING' | 'PROPOSED' | 'APPROVED' | 'REJECTED' | 'VOID'
  sourceRfi: { id: string; number: string; subject: string } | null
  sourceDirective: { id: string; number: string; title: string; type: string } | null
  changeOrder: { id: string; number: string; status: string } | null
  costImpact: string | null
  sellImpact: string | null
  scheduleImpactDays: number | null
  scheduleImpactNote: string | null
  identifiedDate: string | null
  proposedDate: string | null
  approvedDate: string | null
  workPackages: Array<{ id: string; name: string }>
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface JobChangeOrder {
  id: string
  jobId: string
  number: string
  title: string | null
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'VOID'
  submittedDate: string | null
  approvedDate: string | null
  sellAmount: string | null
  notes: string | null
  changes: Array<{
    id: string
    number: string
    title: string
    status: string
    sellImpact: string | null
    costImpact: string | null
  }>
  createdAt: string
  updatedAt: string
}

export interface JobScopePayload {
  packages: JobWorkPackage[]
  items: JobFabricationItem[]
  unassignedItems: JobFabricationItem[]
  estimatedHours: number
  summary: JobWorkPackageSummary
}

export interface JobSummary {
  id: string;
  jobNumber: string | null;
  name: string;
  status: string;
  customerId: string | null;
  customerName: string | null;
  description: string | null;
  totalCost?: string | null;
  startDate: string | null;
  targetCompletionDate: string | null;
  bidDueAt?: string | null;
  archivedAt: string | null;
  createdAt: string;
  emailCount: number;
  openTaskCount: number;
  overdueTaskCount: number;
  lastActivityAt: string | null;
  nextDueDate: string | null;
  assignedMembers: Array<{ userId: string; name: string | null; email: string; role: string | null }>;
}

export interface JobDetail extends JobSummary {
  notes: string | null;
  externalRef: string | null;
  attachmentCount: number;
  totalCost: string | null;
  originalContractValue?: string | null;
  originalEstimatedCost?: string | null;
  estimatedHours: number | null;
  estimatorUserId: string | null;
  estimatorName: string | null;
  contractorCustomerId: string | null;
  contractorName: string | null;
  clientCustomerId: string | null;
  clientName: string | null;
  fabricationItems: JobFabricationItem[];
  projectManager?: JobParticipant | null;
  participants?: JobParticipant[];
  emailContacts?: JobEmailContact[];
  workPackageSummary?: JobWorkPackageSummary | null;
  scheduleSummary?: JobScheduleSummary | null;
  changesSummary?: JobChangesSummary | null;
  procurementSummary?: JobProcurementSummary | null;
  deliverySummary?: JobDeliverySummary | null;
  financialSnapshot?: JobFinancialSnapshot | null;
  billingSnapshot?: JobBillingSnapshot | null;
  rfqSummary?: JobRfqSummary | null;
  siteName?: string | null;
  siteAddress1?: string | null;
  siteAddress2?: string | null;
  siteCity?: string | null;
  siteState?: string | null;
  sitePostalCode?: string | null;
  members: Array<{ id: string; userId: string; name: string | null; email: string; role: string | null; createdAt: string }>;
  aliases: Array<{ id: string; alias: string; normalizedAlias: string }>;
}

export type JobParticipantRole =
  | 'PROJECT_MANAGER'
  | 'ESTIMATOR'
  | 'GENERAL_CONTRACTOR'
  | 'CLIENT'
  | 'OWNER'
  | 'ARCHITECT'
  | 'ENGINEER'
  | 'DETAILER'
  | 'ERECTOR'
  | 'SUPPLIER'
  | 'OTHER'

export type JobParticipantPartyType = 'USER' | 'CUSTOMER' | 'VENDOR' | 'CONTACT'

export interface JobEmailContact {
  id: string
  contactId: string
  name: string | null
  email: string | null
  source: 'LEARNED_FROM_EMAIL' | 'MANUAL'
  firstEmailMessageId: string | null
  lastSeenAt: string
}

export interface JobParticipant {
  id: string
  jobId: string
  role: JobParticipantRole
  partyType: JobParticipantPartyType
  isPrimary: boolean
  title: string | null
  notes: string | null
  name: string | null
  organizationName: string | null
  email: string | null
  phone: string | null
  userId: string | null
  customerId: string | null
  vendorId: string | null
  contactId: string | null
  createdAt: string
  updatedAt: string
}

export interface ParticipantCandidateBucket {
  users: Array<{ id: string; name: string | null; email: string; partyType: 'USER' }>
  customers: Array<{
    id: string
    name: string
    email: string | null
    phone: string | null
    partyType: 'CUSTOMER'
  }>
  vendors: Array<{
    id: string
    name: string
    email: string | null
    phone: string | null
    partyType: 'VENDOR'
  }>
  contacts: Array<{
    id: string
    name: string | null
    email: string | null
    phone: string | null
    organizationName: string | null
    partyType: 'CONTACT'
  }>
}

export interface JobImportPreviewRow {
  rowIndex: number;
  date: string | null;
  jobNumber: string;
  name: string;
  rawCustomerName: string | null;
  matchedCustomerId: string | null;
  matchedCustomerName: string | null;
  customerStatus: 'MATCHED' | 'AMBIGUOUS' | 'NOT_FOUND' | 'EMPTY';
  customerCandidates: Array<{ id: string; name: string; score: number }>;
  status: 'READY' | 'EXISTING' | 'CONFLICT' | 'CUSTOMER_NOT_FOUND' | 'CUSTOMER_AMBIGUOUS' | 'INVALID';
  selected: boolean;
  existingJobId: string | null;
  existingJobName: string | null;
  errors: string[];
  warnings: string[];
  lowConfidence: boolean;
}

export interface JobImportPreviewResponse {
  filename: string;
  sheetName: string | null;
  warnings: string[];
  dateFieldMapping: string;
  summary: {
    total: number;
    ready: number;
    existing: number;
    conflict: number;
    customerReview: number;
    invalid: number;
  };
  rows: JobImportPreviewRow[];
  customers: Array<{ id: string; name: string }>;
}

export interface JobEmail {
  id: string;
  threadId: string;
  inboxConnectionId: string;
  subject: string | null;
  senderName: string | null;
  senderEmail: string;
  sentAt: string;
  receivedAt: string | null;
  snippet?: string | null;
  hasAttachments?: boolean;
  isRead?: boolean;
  mailboxCategory: string;
  jobAssignmentSource: string | null;
  jobAssignmentIsManual: boolean;
  classification?: Classification | null;
}

export interface JobFileFolder {
  id: string;
  name: string;
  parentFolderId: string | null;
  createdAt: string;
  childFolderCount: number;
  fileCount: number;
}

export interface JobStoredFile {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string | null;
  uploadStatus: string;
  createdAt: string;
  createdByUserId: string | null;
}

export interface JobTask {
  id: string;
  title: string;
  summary?: string | null;
  description?: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  assigneeGuess?: string | null;
  assigneeUserId?: string | null;
  completedAt?: string | null;
  createdAt: string;
  sourceEmail?: TaskSourceEmail | null;
}

export interface JobDocument {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  emailSubject: string | null;
  emailSenderEmail: string;
  emailMessageId?: string;
  source?: 'email';
  createdAt: string;
}

export interface JobActivity {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  previousValue: unknown;
  newValue: unknown;
  createdAt: string;
}

export interface StoredAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isInline: boolean;
  contentId: string | null;
  uploadStatus: 'PENDING' | 'UPLOADED' | 'FAILED' | 'REJECTED';
  createdAt: string;
}

export interface CustomerSummary {
  id: string;
  name: string;
  normalizedName: string;
  primaryEmail: string | null;
  domain: string | null;
  phone?: string | null;
  externalRef?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
  _count?: {
    aliases: number;
    contacts: number;
    jobs: number;
    bidCandidates?: number;
  };
}

export interface IntelligenceSafeDto {
  id: string
  name: string
  description: string
  type: string
  status: string
  version: string
  purpose: string
  implementation: { packages: string[]; entryPoints: string[] }
  inputs: string
  outputs: string
  pipeline: {
    nodes: Array<{ id: string; kind: string; label: string; description?: string }>
    edges: Array<{ from: string; to: string; label?: string }>
  }
  instructions:
    | {
        available: true
        source: string
        inspectionKeys: string[]
        summary: string
        editable: false
      }
    | { available: false; reason: string }
  rules:
    | {
        available: true
        items: Array<{ id: string; title: string; summary: string; version?: string }>
        summary: string
      }
    | { available: false; reason: string }
  evaluation: {
    supported: boolean
    evaluatorId?: string
    metrics: string[]
    groundTruthQuality: string
    groundTruthNotes: string
    notes: string
  }
  explainability: {
    available: boolean
    capabilities: string[]
    notes: string
  }
  featureFlags: Array<{
    envName: string
    defaultEnabled: boolean
    effect: string
  }>
  discoverable: boolean
}

export interface JobMatcherEvalDatasetSpec {
  jobsMode: 'ALL' | 'SPECIFIC' | 'SELECTED'
  jobIds: string[]
  sampling: 'TOTAL' | 'PER_JOB' | 'ALL_ELIGIBLE'
  count: number | null
  jobLifecycle: 'ALL' | 'CURRENT' | 'ARCHIVED'
}

export interface JobMatcherEvalPreview {
  spec: JobMatcherEvalDatasetSpec
  summaryLabel: string
  workspaceTotalEmails: number
  authoritativeEmailCount: number
  eligibleCount: number
  jobsInScope: number
  expectedMax: number
  capped: boolean
  capReason: string | null
  jobs: Array<{
    id: string
    name: string
    jobNumber: string | null
    status: string
    eligibleEmailCount: number
  }>
  groundTruth: string
}

export type JobMatcherEvalFailureCategory =
  | 'PROJECT_IDENTITY'
  | 'CONTACT'
  | 'THREAD'
  | 'MULTI_MARKER_INTERACTION'
  | 'OTHER_DETERMINISTIC'

export type JobMatcherEvalEvidenceFamily =
  | 'JOB_NAME'
  | 'ENTITY_ALIAS'
  | 'SITE_NAME'
  | 'EXTERNAL_REF'
  | 'OTHER_IDENTITY'

export interface JobMatcherEvalRowDiagnostics {
  failureCategory: JobMatcherEvalFailureCategory | null
  failureSubcategory: JobMatcherEvalEvidenceFamily | null
  resolvingMarker: 'NAME' | 'CONTACT' | 'THREAD' | null
  contributingMarkers: Array<'NAME' | 'CONTACT' | 'THREAD'>
  resolvingEvidenceType: string | null
  resolvingEvidenceFamily: JobMatcherEvalEvidenceFamily | null
  candidateCountBeforeResolving: number | null
  candidateCountAfterResolving: number | null
  groundTruthSurvivedMarker1: boolean | null
  groundTruthSurvivedMarker2: boolean | null
  groundTruthSurvivedMarker3: boolean | null
  firstGroundTruthLossStage: 'NAME' | 'CONTACT' | 'THREAD' | 'NEVER_PRESENT' | 'NEVER_LOST' | null
  marker1CandidateCount: number | null
  marker2CandidateCount: number | null
  marker3CandidateCount: number | null
}

/** V2.5 identity-profile diagnostics (mirrors shared V25IdentityDiagnostics). */
export interface JobMatcherV25CandidateAnalysis {
  jobId: string
  jobLabel: string
  score: number
  familyScore: number
  distinguishingScore: number
  status: 'SELECTED' | 'CANDIDATE' | 'REJECTED'
  reason: string
  matchedTerms: string[]
  contradictions: string[]
}

export interface JobMatcherV25TermAnalysis {
  term: string
  role: string
  semanticImportance: string
  competitiveImportance: string
  documentFrequency: number
  scopedDocumentFrequency: number | null
  source: 'subject' | 'body' | 'attachment'
  matched: boolean
  negated: boolean
  incidental: boolean
  jobIds: string[]
  score: number
  capability: string
  usedForResolution: boolean
  note: string
}

export interface JobMatcherV25Diagnostics {
  profileVersion: string
  scoringRevision: string
  status: 'MATCH' | 'AMBIGUOUS' | 'CONFLICT' | null
  reason: string
  resolutionReason: string
  selectedJobId: string | null
  familyJobIds: string[]
  candidates: JobMatcherV25CandidateAnalysis[]
  termAnalyses: JobMatcherV25TermAnalysis[]
  profileSource: string
  fallbackProfileJobIds: string[]
  winnerScore: number | null
  runnerUpScore: number | null
  margin: number | null
}

export interface JobMatcherEvalRow {
  emailMessageId: string
  subject: string | null
  direction: string | null
  trueJobId: string
  trueJobName: string
  trueJobNumber: string | null
  jobAssignmentSource: string | null
  predictedJobId: string | null
  predictedJobName: string | null
  predictedJobNumber: string | null
  decision: string
  outcome: string
  resolvingMarker: string | null
  evidence: Array<{ type: string; value: string }>
  markerTrace: Array<{
    marker: string
    status: string
    candidateJobIds: string[]
    candidateJobNames: string[]
  }>
  /** Policy that produced this row (must match displayIdentityPolicy for list/export). */
  identityPolicy?: JobMatcherIdentityPolicy
  /** Marker 1 identity diagnostics (V2.5 adds v25Diagnostics; absent on historical evals). */
  identityDiagnostics?: {
    reason?: string
    v25Diagnostics?: JobMatcherV25Diagnostics
  } | null
  diagnostics?: JobMatcherEvalRowDiagnostics
  /** Set client-side when a verified ground-truth correction is applied. */
  originalTrueJobId?: string
  groundTruthCorrected?: boolean
  effectiveTrueJobId?: string
}

export interface JobMatcherEvalDiagnostics {
  wrongMatchCount: number
  wrongByFailureCategory: Array<{
    category: JobMatcherEvalFailureCategory
    count: number
    pct: number
  }>
  wrongByResolvingMarker: Array<{
    marker: 'NAME' | 'CONTACT' | 'THREAD' | 'NONE'
    count: number
    pct: number
  }>
  wrongProjectIdentityByEvidence: Array<{
    family: JobMatcherEvalEvidenceFamily
    count: number
    pct: number
  }>
  evidenceCollisions: Array<{ value: string; evidenceType: string; count: number }>
  markerPerformance: Array<{
    marker: 'NAME' | 'CONTACT' | 'THREAD'
    resolved: number
    correct: number
    wrong: number
    precision: number | null
  }>
  groundTruthSurvival: {
    afterMarker1: { count: number; applicable: number; pct: number }
    afterMarker2: { count: number; applicable: number; pct: number }
    afterMarker3: { count: number; applicable: number; pct: number }
  }
  firstGroundTruthLoss: Array<{
    stage: 'NAME' | 'CONTACT' | 'THREAD' | 'NEVER_PRESENT' | 'NEVER_LOST'
    count: number
  }>
  candidateBucketsAfterResolving: Array<{
    bucket: '1' | '2-3' | '4-5' | '6-10' | '10+'
    count: number
  }>
  commonConfusions: Array<{
    actualJobId: string
    actualJobName: string
    actualJobNumber: string | null
    predictedJobId: string
    predictedJobName: string
    predictedJobNumber: string | null
    count: number
  }>
  jobDiagnostics: Array<{
    jobId: string
    jobNumber: string | null
    jobName: string
    evaluated: number
    correct: number
    wrong: number
    ambiguous: number
    conflict: number
    noMatch: number
    precision: number | null
    primaryFailureCategory: JobMatcherEvalFailureCategory | null
  }>
  definitions: Record<string, string>
}

/**
 * All historically recognized policies (including retired V3 for result display).
 */
export type JobMatcherIdentityPolicy =
  | 'BASELINE'
  | 'CONTEXT_AWARE_V1'
  | 'CONTEXT_AWARE_V2'
  | 'CONTEXT_AWARE_V2_1'
  | 'CONTEXT_AWARE_V2_2'
  | 'CONTEXT_AWARE_V2_3'
  | 'CONTEXT_AWARE_V2_4'
  | 'CONTEXT_AWARE_V3'
  | 'CONTEXT_AWARE_V2_5'

/**
 * Policies accepted for *new* evaluation runs (excludes retired policies).
 * Derived from the shared registry via JobMatchRunnablePolicyId.
 */
export type JobMatcherRunnableIdentityPolicy = JobMatchRunnablePolicyId

export type JobMatcherTransitionCategory =
  | 'WRONG_TO_CORRECT'
  | 'WRONG_TO_UNRESOLVED'
  | 'WRONG_TO_WRONG_SAME_JOB'
  | 'WRONG_TO_WRONG_DIFFERENT_JOB'
  | 'CORRECT_TO_CORRECT'
  | 'CORRECT_TO_UNRESOLVED'
  | 'CORRECT_TO_WRONG'
  | 'UNRESOLVED_TO_CORRECT'
  | 'UNRESOLVED_TO_WRONG'
  | 'UNRESOLVED_TO_UNRESOLVED'

export interface JobMatcherIdentityCompareSide {
  decision: string
  outcome: string
  predictedJobId: string | null
  predictedJobName: string | null
  resolvingMarker: string | null
  evidence: Array<{ type: string; value: string }>
  identityDiagnostics: {
    identityStrength: string
    matchedPhrase: string | null
    matchedTerms: string[]
    weakTerms: string[]
    reason: string
    resolutionAllowed: boolean
    strongIdentityAnchor: boolean
  } | null
  contactDiagnostics?: {
    reason: string
    associationClass: string
    authorityClass: string
    resolutionAllowed: boolean
    evidenceIndependentFromThread: boolean | null
  } | null
  markerCandidateCounts?: {
    name: number
    contact: number
    thread: number
    final: number
  } | null
  gtInNameCandidates?: boolean | null
  gtInFinalCandidates?: boolean | null
}

export interface JobMatcherIdentityCompareRow {
  emailMessageId: string
  subject: string | null
  trueJobId: string
  trueJobName: string
  groundTruthSource: string | null
  baseline: JobMatcherIdentityCompareSide
  proposed: JobMatcherIdentityCompareSide
  transition: JobMatcherTransitionCategory
  decisionTransition?: string
  changeAttribution?: { reason: string; detail: string }
  wrongFailureCategory?: string | null
  unresolvedRecoverability?: string | null
  groundTruthReviewFlag: boolean
}

export interface JobMatcherIdentityCompareReport {
  baselinePolicy: JobMatcherIdentityPolicy
  proposedPolicy: JobMatcherIdentityPolicy
  baselineMetrics: JobMatcherEvalResult['metrics']
  proposedMetrics: JobMatcherEvalResult['metrics']
  metricsDelta: {
    evaluated: number
    correct: { baseline: number; proposed: number; delta: number }
    wrong: { baseline: number; proposed: number; delta: number }
    ambiguous: { baseline: number; proposed: number; delta: number }
    conflict: { baseline: number; proposed: number; delta: number }
    noMatch: { baseline: number; proposed: number; delta: number }
    precision: { baseline: number | null; proposed: number | null; delta: number | null }
    correctCoverage: { baseline: number; proposed: number; delta: number }
    wrongMatchRate: { baseline: number; proposed: number; delta: number }
    ambiguityRate: { baseline: number; proposed: number; delta: number }
    conflictRate: { baseline: number; proposed: number; delta: number }
    noMatchRate: { baseline: number; proposed: number; delta: number }
  }
  transitions: Record<JobMatcherTransitionCategory, number>
  rows: JobMatcherIdentityCompareRow[]
  safetyRegressions: { correctToWrong: number; unresolvedToWrong: number }
  coverageLoss: { correctToUnresolved: number }
  runtimeMs: { baseline: number; proposed: number; overheadRatio: number | null }
  diagnostics?: {
    decisionTransitions: Record<string, number>
    newlyWrong: {
      correctToWrong: number
      unresolvedToWrong: number
      wrongDifferentJob: number
      totalNewlyWrong: number
      wrongToCorrect: number
    }
    changeReasonCounts: Record<string, number>
    wrongFailureCategories: Record<string, number>
    unresolvedRecoverability: Record<string, number>
    regressionEmailIds: string[]
    improvementEmailIds: string[]
    integrityError?: string | null
  }
}

export interface JobMatcherEvalResult {
  intelligenceId: 'job-matcher'
  databaseWrites: 'NONE'
  autoAssignEnabled: boolean
  evaluationRunId?: string
  /** Sorted selected email-id fingerprint for this run. */
  datasetFingerprint?: string
  identityPolicy?: JobMatcherIdentityPolicy
  /** Current experiment revision stamped on this run (legacy results may omit). */
  experimentRevision?: string
  dataset: {
    spec: JobMatcherEvalDatasetSpec
    summaryLabel: string
    eligibleCount: number
    jobsInScope: number
    expectedMax: number
    sampleSizeRequested: number | null
    actualEvaluated: number
    capped: boolean
    capReason: string | null
    selectedEmailIds?: string[]
    workspaceSummary?: {
      totalEmails: number
      authoritativeEmails: number
    }
  }
  metrics: {
    totalEvaluated: number
    correctMatches: number
    wrongMatches: number
    ambiguous: number
    conflict: number
    noMatch: number
    precision: number | null
    correctCoverage: number
    wrongMatchRate: number
    ambiguityRate: number
    conflictRate: number
    noMatchRate: number
    marker1Resolutions?: number
    marker2Resolutions?: number
    marker3Resolutions?: number
  }
  diagnostics?: JobMatcherEvalDiagnostics
  jobBreakdown: Array<{
    jobId: string
    jobNumber: string | null
    jobName: string
    jobStatus: string | null
    evaluated: number
    correct: number
    wrong: number
    ambiguous: number
    conflict: number
    noMatch: number
  }>
  rows: JobMatcherEvalRow[]
  wrongMatches: Array<{
    emailMessageId: string
    subject: string | null
    actualJobName: string
    predictedJobName: string | null
    resolvingMarker: string | null
  }>
  /** Most advanced / production-preferred policy for default display. */
  displayIdentityPolicy?: JobMatcherIdentityPolicy
  displayMetrics?: JobMatcherEvalResult['metrics']
  /**
   * Per-policy metrics + email rows for every policy scored in this run.
   * Dashboard matcher selector switches among these without re-evaluating.
   */
  policyResults?: JobMatcherEvalPolicyResultBundle[]
  comparison?: JobMatcherIdentityCompareReport | null
  threeWayComparison?: {
    policies:
      | ['BASELINE', 'CONTEXT_AWARE_V1', 'CONTEXT_AWARE_V2']
      | ['BASELINE', 'CONTEXT_AWARE_V1', 'CONTEXT_AWARE_V2', 'CONTEXT_AWARE_V2_1']
    baselineMetrics: JobMatcherEvalResult['metrics']
    v1Metrics: JobMatcherEvalResult['metrics']
    v2Metrics: JobMatcherEvalResult['metrics']
    v21Metrics?: JobMatcherEvalResult['metrics'] | null
    baselineToV1: Record<JobMatcherTransitionCategory, number>
    v1ToV2: Record<JobMatcherTransitionCategory, number>
    v2ToV21?: Record<JobMatcherTransitionCategory, number> | null
    rows: Array<{
      emailMessageId: string
      subject: string | null
      trueJobId: string
      trueJobName: string
      groundTruthSource: string | null
      baseline: JobMatcherIdentityCompareSide
      v1: JobMatcherIdentityCompareSide
      v2: JobMatcherIdentityCompareSide
      v21?: JobMatcherIdentityCompareSide | null
      baselineToV1: JobMatcherTransitionCategory
      v1ToV2: JobMatcherTransitionCategory
      v2ToV21?: JobMatcherTransitionCategory | null
      groundTruthReviewFlag: boolean
    }>
    safetyRegressions: {
      v1ToV2CorrectToWrong: number
      v1ToV2UnresolvedToWrong: number
      v2ToV21CorrectToWrong?: number
      v2ToV21UnresolvedToWrong?: number
      v2ToV21WrongDifferentJob?: number
    }
    coverageLoss: {
      v1ToV2CorrectToUnresolved: number
      v2ToV21CorrectToUnresolved?: number
    }
    runtimeMs: { baseline: number; v1: number; v2: number }
  } | null
  /**
   * Compare All: production V2 + experimental V2.1 + V2.2 on the same dataset.
   * Absent on historical two-policy / BASELINE three-way runs.
   */
  v2FamilyComparison?: JobMatcherV2FamilyCompareReport | null
  /** Dynamic N-policy comparison (preferred for new multi-model runs). */
  multiPolicyComparison?: JobMatcherMultiPolicyCompareReport | null
  /** Policies requested for this run. */
  selectedIdentityPolicies?: JobMatcherIdentityPolicy[]
  evaluationSelectionMode?: 'SINGLE' | 'COMPARE'
  runtimeMs?: number
  groundTruthQuality: string
  groundTruthNotes: string
}

export interface JobMatcherMultiPolicyCompareRow {
  emailMessageId: string
  subject: string | null
  trueJobId: string
  trueJobName: string
  groundTruthSource: string | null
  sides: Array<{
    policy: JobMatcherIdentityPolicy
    summary: JobMatcherIdentityCompareSide
  }>
  policiesDisagree: boolean
  groundTruthReviewFlag: boolean
}

export interface JobMatcherMultiPolicyCompareReport {
  policies: JobMatcherIdentityPolicy[]
  baselinePolicy: JobMatcherIdentityPolicy
  metricsByPolicy: Record<string, JobMatcherEvalResult['metrics']>
  performanceScores: Record<string, number | null>
  rows: JobMatcherMultiPolicyCompareRow[]
  runtimeMsByPolicy: Record<string, number>
}

/** Email-level V2 / V2.1 / V2.2 comparison row (same ground truth). */
export interface JobMatcherV2FamilyCompareRow {
  emailMessageId: string
  subject: string | null
  trueJobId: string
  trueJobName: string
  groundTruthSource: string | null
  v2: JobMatcherIdentityCompareSide
  v21: JobMatcherIdentityCompareSide
  v22: JobMatcherIdentityCompareSide
  v2ToV21: JobMatcherTransitionCategory
  v2ToV22: JobMatcherTransitionCategory
  v21ToV22: JobMatcherTransitionCategory
  policiesDisagree: boolean
  groundTruthReviewFlag: boolean
}

export interface JobMatcherV2FamilyCompareReport {
  policies: [
    'CONTEXT_AWARE_V2',
    'CONTEXT_AWARE_V2_1',
    'CONTEXT_AWARE_V2_2',
  ]
  v2Metrics: JobMatcherEvalResult['metrics']
  v21Metrics: JobMatcherEvalResult['metrics']
  v22Metrics: JobMatcherEvalResult['metrics']
  v2ToV21: Record<JobMatcherTransitionCategory, number>
  v2ToV22: Record<JobMatcherTransitionCategory, number>
  v21ToV22: Record<JobMatcherTransitionCategory, number>
  rows: JobMatcherV2FamilyCompareRow[]
  runtimeMs: { v2: number; v21: number; v22: number }
  performanceScores: {
    v2: number | null
    v21: number | null
    v22: number | null
  }
}

/** One scored policy's full metrics + rows within a completed evaluation run. */
export interface JobMatcherEvalPolicyResultBundle {
  identityPolicy: JobMatcherIdentityPolicy
  /** Present on new independent V2.1/V2.2 experiments; null/absent = legacy algorithm. */
  experimentRevision?: string | null
  metrics: JobMatcherEvalResult['metrics']
  diagnostics?: JobMatcherEvalDiagnostics
  jobBreakdown: JobMatcherEvalResult['jobBreakdown']
  rows: JobMatcherEvalRow[]
  wrongMatches: JobMatcherEvalResult['wrongMatches']
}

/** Run-specific evaluation exclusion (does not change ground truth). */
export interface JobMatcherEvalExclusionDto {
  id: string
  evaluationRunId: string
  emailMessageId: string
  excludedByUserId: string | null
  reason: string | null
  createdAt: string
  updatedAt: string
}

/** Verified ground-truth correction (eval only; never edits EmailMessage.jobId). */
export interface JobMatcherEvalGroundTruthCorrectionDto {
  id: string
  emailMessageId: string
  originalGroundTruthJobId: string
  correctedGroundTruthJobId: string
  correctedJobName: string | null
  correctedJobNumber: string | null
  verificationStatus: 'ACTIVE' | 'REVERSED'
  verifiedAt: string
  verifiedByUserId: string | null
  sourceEvaluationRunId: string | null
  sourceModelPolicy: string | null
  note: string | null
  reversedAt: string | null
  reversedByUserId: string | null
  createdAt: string
  updatedAt: string
}

/** Admin restore preview for historical JobMatcherEvalGroundTruthCorrection overlays. */
export interface JobMatcherEvalGroundTruthRestorationPreview {
  scope: 'CURRENT_EVALUATION' | 'TENANT_ALL'
  evaluationRunId: string | null
  activeCount: number
  reversedCount: number
  affectedEmailCount: number
  affectedEvaluationRunCount: number
  restorationNecessary: boolean
  message: string
  items: Array<{
    id: string
    emailMessageId: string
    originalGroundTruthJobId: string
    originalGroundTruthJobLabel: string | null
    correctedGroundTruthJobId: string
    correctedGroundTruthJobLabel: string | null
    verificationStatus: 'ACTIVE' | 'REVERSED'
    sourceEvaluationRunId: string | null
    sourceModelPolicy: string | null
    verifiedAt: string
  }>
  truncated: boolean
}

export interface JobMatcherEvalEmailDetail {
  id: string
  subject: string | null
  from: { name: string | null; email: string }
  to: Array<{ name: string | null; email: string }>
  cc: Array<{ name: string | null; email: string }>
  direction: string | null
  sentAt: string
  receivedAt: string | null
  bodyText: string | null
  bodyHtml: string | null
  hasAttachments: boolean
  inboxConnectionId: string
  jobId: string | null
  jobAssignmentSource: string | null
  jobAssignmentIsManual: boolean
  job: { id: string; name: string; jobNumber: string | null; status: string } | null
  attachments: Array<{
    id: string
    filename: string
    mimeType: string
    sizeBytes: number
    isInline: boolean
    uploadStatus: string
  }>
}

export type SubtypeDiscoveryConfigInput = {
  samplePreset?: 'ALL_ELIGIBLE' | '500' | '2500' | '10000' | 'CUSTOM'
  customCount?: number | null
  mailboxCategory?: 'BUSINESS' | 'PERSONAL' | 'ALL'
  inboxConnectionId?: string | null
  receivedAfter?: string | null
  receivedBefore?: string | null
}

export type SubtypeDiscoveryPreview = {
  eligibleCount: number
  requestedCount: number | null
  willSample: number
  capped: boolean
  config: SubtypeDiscoveryConfigInput
}

export type SubtypeDiscoverySummary = {
  emailsEligible: number
  emailsSelected: number
  emailsPrepared: number
  emailsExcluded: number
  emailsAnalyzed: number
  clustersDiscovered: number
  proposedNewSubtypes: number
  existingSubtypeMatches: number
  refinements: number
  mergeCandidates: number
  unresolvedClusters: number
  durationMs: number
  samplingMethod: string
  embeddingModel: string
  interpretModel: string
  clusterAlgorithm: string
  pipelineVersion: string
}

export type SubtypeDiscoveryRecommendation = {
  id: string
  clusterId: string
  kind: string
  suggestedSubtypeName: string | null
  recommendedParentType: string | null
  definition: string | null
  inclusionCriteria: string | null
  exclusionCriteria: string | null
  supportingEmailCount: number
  shareOfAnalyzed: number
  similarExistingSubtypes: string[]
  overlapNotes: string | null
  rationale: string
  examples: Array<{
    emailMessageId: string
    subject: string | null
    snippet: string | null
    mailboxCategory: string | null
    businessTypeKey: string | null
  }>
  supportingEmailIds?: string[]
  clusterCohesion: number
}

export type SubtypeRecommendationEditPayload = {
  suggestedSubtypeName: string
  systemKey: string
  recommendedParentType: 'BUSINESS'
  definition: string
  inclusionCriteria: string
  exclusionCriteria: string
}

export type SubtypeRecommendationDecisionDto = {
  id: string
  discoveryRunId: string
  recommendationId: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MERGED' | 'DEFERRED'
  editedPayload: SubtypeRecommendationEditPayload | null
  mergeTargetKey: string | null
  notes: string | null
  decidedByUserId: string | null
  decidedAt: string | null
  taxonomyRevisionId: string | null
}

export type SubtypeApprovalPreview = {
  changeType: 'ADD_SUBTYPE'
  parentType: 'BUSINESS'
  systemKey: string
  displayLabel: string
  definition: string
  inclusionCriteria: string
  exclusionCriteria: string
  duplicateOf: string | null
  willCreateWorkspaceBusinessType: true
  willReclassifyHistoricalEmails: false
}

export type TaxonomyRevisionDto = {
  id: string
  version: number
  status: string
  changeType: string
  payload: Record<string, unknown>
  businessTypeId: string | null
  systemKey: string | null
  discoveryRunId: string | null
  recommendationId: string | null
  approvedByUserId: string
  createdAt: string
  rolledBackAt: string | null
  rolledBackByUserId: string | null
  rollbackOfRevisionId: string | null
}

export type SubtypeTaxonomyEvalMetrics = {
  current: {
    emailsInDataset: number
    labeledCount: number
    unlabeledCount: number
    coverage: number
    otherBusinessCount: number
    distribution: Record<string, number>
    groundTruthPrecision: number | null
    groundTruthLabeled: number
    ambiguousOrNullVsGt: number
    confusion: Array<{ actual: string; predicted: string; count: number }>
  }
  proposed: SubtypeTaxonomyEvalMetrics['current']
  delta: {
    coverage: number
    otherBusinessCount: number
    groundTruthPrecision: number | null
    newlyMatchingGt: number
    newlyMismatchingGt: number
    assignmentChanges: number
  }
  methodologyNotes: string
  groundTruthQuality: string
}

export type SubtypeDiscoveryRunDto = {
  id: string
  status: string
  config: SubtypeDiscoveryConfigInput
  progress: {
    phase: string
    emailsEligible: number
    emailsSelected: number
    emailsPrepared: number
    emailsEmbedded: number
    clustersFound: number
    clustersInterpreted: number
    message: string | null
  }
  summary: SubtypeDiscoverySummary | null
  recommendations: SubtypeDiscoveryRecommendation[]
  algorithmVersions: Record<string, string>
  sampledEmailCount: number
  errorMessage: string | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface JobMatcherTestOneResult {
  intelligenceId: 'job-matcher'
  databaseWrites: 'NONE'
  email: {
    id: string
    subject: string | null
    senderEmail: string | null
    direction: string | null
    jobId: string | null
    jobAssignmentSource: string | null
  }
  result: {
    decision: string
    selectedJobId: string | null
    selectedJobName: string | null
    confidence: number | null
    evidence: Array<{ type: string; value: string }>
    markerTrace: Array<{
      marker: string
      status: string
      candidateJobIds?: string[]
    }>
    matcherVersion: string
    resolvingMarker: string | null
  }
  historical: {
    jobId: string | null
    jobName: string | null
    authoritativeGroundTruth: boolean
    outcome: string | null
  }
}

export interface CustomerDetailResponse {
  customer: CustomerSummary & {
    phone: string | null;
    externalRef: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
    _count: {
      aliases: number;
      contacts: number;
      jobs: number;
      bidCandidates: number;
    };
  };
  jobs: Array<{
    id: string;
    jobNumber: string | null;
    name: string;
    status: string;
    startDate: string | null;
    archivedAt: string | null;
    updatedAt: string;
  }>;
  bidCandidates: Array<{
    id: string;
    projectName: string | null;
    lifecycle: string;
    bidDueAt: string | null;
    anticipatedStartAt: string | null;
    canonicalJobId: string | null;
    updatedAt: string;
    quotes: Array<{
      id: string;
      quotedAmount: string | number | null;
      matchStatus: string;
    }>;
  }>;
  contacts: Array<{
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    role: string | null;
    domain: string | null;
  }>;
}

export interface WorkspaceMemberSummary {
  membershipId: string;
  userId: string;
  email: string;
  name: string | null;
  role: string;
}
