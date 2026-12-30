import type {
  EcosystemExecutionResult,
  EcosystemInputField,
  EcosystemSectionId,
} from './ecosystem';

export type SuperHubSectionId =
  | EcosystemSectionId
  | 'ai_hub'
  | 'personal'
  | 'creator'
  | 'business_center'
  | 'academy'
  | 'documents'
  | 'shopping'
  | 'travel'
  | 'developer_studio'
  | 'website_builder'
  | 'communication'
  | 'data_intelligence'
  | 'voice'
  | 'vision'
  | 'translator'
  | 'meetings'
  | 'career'
  | 'finance'
  | 'health'
  | 'legal';

export type SuperHubCategoryId =
  | 'core'
  | 'productivity'
  | 'business_finance'
  | 'creation_web'
  | 'knowledge_data'
  | 'life_specialties'
  | 'catalog_system';

export interface SuperHubNavItem {
  id: SuperHubSectionId;
  label: string;
  shortLabel?: string;
  iconKey: string;
  keywords: string[];
  description: string;
}

export interface SuperHubCategoryDef {
  id: SuperHubCategoryId;
  label: string;
  items: SuperHubNavItem[];
}

export type SpecialistDepartmentId =
  | 'business_center'
  | 'academy'
  | 'shopping'
  | 'travel'
  | 'communication'
  | 'career'
  | 'health'
  | 'legal';

export interface DepartmentModeSpec {
  id: string;
  label: string;
  description: string;
  defaultPrompt: string;
  fields: EcosystemInputField[];
}

export interface DepartmentSpec {
  id: SpecialistDepartmentId;
  name: string;
  tagline: string;
  description: string;
  iconKey: string;
  disclaimer?: string;
  requiresJurisdiction?: boolean;
  requiresWebGrounding?: boolean;
  quickExamples: string[];
  modes: DepartmentModeSpec[];
}

export interface HubPlanStep {
  id: string;
  order: number;
  title: string;
  departmentId: SuperHubSectionId;
  agentId?: string;
  rationale: string;
  instruction: string;
  dependsOnIds: string[];
  requiresHumanApproval: boolean;
  enabled: boolean;
  browserDirective?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  result?: EcosystemExecutionResult;
  error?: string;
}

export interface HubOrchestrationPlan {
  id: string;
  userObjective: string;
  interpretedGoal: string;
  problemSummary: string;
  selectedDepartments: SuperHubSectionId[];
  humanAttentionPoints: string[];
  steps: HubPlanStep[];
  status: 'draft' | 'approved' | 'running' | 'completed' | 'partial';
  workspaceProjectId?: string;
  workspaceNoteId?: string;
  workspaceReportId?: string;
  modelUsed?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PersonalAgendaItem {
  id: string;
  title: string;
  kind: 'appointment' | 'reminder' | 'goal';
  dateIso: string;
  timeHint?: string;
  priority: 'low' | 'medium' | 'high';
  notes?: string;
  completed: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FinanceLedgerEntry {
  id: string;
  kind: 'income' | 'expense';
  title: string;
  category: string;
  amount: number;
  currency: 'MZN' | 'EUR' | 'USD' | 'BRL';
  dateIso: string;
  notes?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MeetingActionItem {
  id: string;
  title: string;
  owner?: string;
  dueHint?: string;
  sentToTasks?: boolean;
}

export interface MeetingNoteRecord {
  id: string;
  title: string;
  participants: string;
  dateIso: string;
  consentConfirmed: boolean;
  transcript: string;
  summary: string;
  keyTopics: string[];
  decisions: string[];
  actionItems: MeetingActionItem[];
  minutesMarkdown: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ParsedTabularDataset {
  name: string;
  columns: string[];
  numericColumns: string[];
  rows: Array<Record<string, string | number>>;
  rawRowCount: number;
  columnStats: Array<{
    column: string;
    isNumeric: boolean;
    count: number;
    sum?: number;
    avg?: number;
    min?: number;
    max?: number;
    uniqueCount: number;
  }>;
}

export interface DataAnalysisSession {
  id: string;
  name: string;
  rowCount: number;
  columns: string[];
  chartType: 'bar' | 'line' | 'area' | 'pie';
  labelColumn: string;
  valueColumn: string;
  aiSummary: string;
  patterns: string[];
  anomalies: string[];
  recommendations: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CreatorAssetRecord {
  id: string;
  kind: 'image' | 'video' | 'audio' | 'music' | 'script' | 'svg_graphic';
  title: string;
  prompt: string;
  textContent?: string;
  mediaDataUrl?: string;
  downloadUrl?: string;
  mimeType?: string;
  providerLabel: string;
  createdAtMs: number;
}

export interface MediaCapabilityInfo {
  available: boolean;
  model: string;
  tier: 'free' | 'paid';
  reason?: string;
}

export interface MediaCapabilitiesStatus {
  hasApiKey: boolean;
  checkedAtMs: number;
  textAndResearch: MediaCapabilityInfo;
  visionOcr: MediaCapabilityInfo;
  vectorGraphicFallback: MediaCapabilityInfo;
  imageGen: MediaCapabilityInfo;
  videoGen: MediaCapabilityInfo;
  musicGen: MediaCapabilityInfo;
  ttsNeural: MediaCapabilityInfo;
  audioTranscribe: MediaCapabilityInfo;
}

export type DocumentTemplateId =
  | 'cv'
  | 'letter'
  | 'proposal'
  | 'report'
  | 'script'
  | 'presentation'
  | 'table';
