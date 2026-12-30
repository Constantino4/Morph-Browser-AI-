export type EcosystemSectionId =
  | 'dashboard'
  | 'agents'
  | 'tools'
  | 'workspace'
  | 'tasks'
  | 'reports'
  | 'marketplace'
  | 'workflows'
  | 'memory';

export type EcosystemCategoryId =
  | 'business'
  | 'marketing'
  | 'education'
  | 'technology'
  | 'productivity'
  | 'ecommerce'
  | 'social'
  | 'research';

export type ToolCategoryId =
  | 'research_business'
  | 'marketing_content'
  | 'productivity_work'
  | 'education_tech';

export type UserGoalId =
  | 'build_business'
  | 'find_remote_work'
  | 'study'
  | 'grow_company'
  | 'create_content'
  | 'research_tech'
  | 'find_suppliers'
  | 'sell_online';

export type InputFieldType = 'text' | 'textarea' | 'url' | 'select';

export interface EcosystemInputField {
  key: string;
  label: string;
  type: InputFieldType;
  placeholder: string;
  required?: boolean;
  options?: string[];
  helperText?: string;
}

export interface AgentManifest {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  category: EcosystemCategoryId;
  objective: string;
  systemInstruction: string;
  capabilities: string[];
  quickPrompts: string[];
  inputFields: EcosystemInputField[];
  requiredPermissions: Array<'web_search' | 'url_context' | 'browser_handoff' | 'workspace_save'>;
  recommendedGoals: UserGoalId[];
  outputFormatHint: string;
  version: string;
  author: string;
  isNative: boolean;
  iconKey: string;
  accentTone: 'blue' | 'emerald' | 'amber' | 'slate' | 'rose' | 'indigo' | 'teal' | 'violet';
}

export interface ToolManifest {
  id: string;
  name: string;
  description: string;
  instructions: string;
  category: ToolCategoryId;
  marketplaceCategory: EcosystemCategoryId;
  inputFields: EcosystemInputField[];
  outputFormatHint: string;
  useUrlContext?: boolean;
  browserPromptTemplate: string;
  recommendedGoals: UserGoalId[];
  iconKey: string;
}

export interface EcosystemSource {
  title: string;
  url: string;
  domain?: string;
}

export interface EcosystemTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface EcosystemComparisonItem {
  name: string;
  highlights: string[];
  pros: string[];
  cons: string[];
  notes?: string;
}

export interface EcosystemExecutionResult {
  id: string;
  kind: 'agent' | 'tool' | 'workflow_step';
  sourceId: string;
  sourceName: string;
  objective: string;
  summary: string;
  sections: Array<{ heading: string; content: string }>;
  tables: EcosystemTable[];
  comparisons: EcosystemComparisonItem[];
  sources: EcosystemSource[];
  conclusions: string[];
  recommendations: string[];
  browserDirective: string;
  createdAtMs: number;
  usedMemory?: boolean;
  projectId?: string;
  modelUsed?: string;
}

export interface EcosystemProjectItem {
  id: string;
  title: string;
  description: string;
  goal?: UserGoalId;
  status: 'active' | 'paused' | 'completed';
  tags: string[];
  savedNoteIds: string[];
  savedReportIds: string[];
  savedTaskIds: string[];
  savedResearchCount: number;
  lastSummary?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface EcosystemReportItem {
  id: string;
  title: string;
  objective: string;
  executiveSummary: string;
  collectedInfo: Array<{ heading: string; content: string }>;
  comparisons: EcosystemComparisonItem[];
  tables: EcosystemTable[];
  sources: EcosystemSource[];
  conclusions: string[];
  recommendations: string[];
  originKind?: 'agent' | 'tool' | 'workflow' | 'manual';
  originName?: string;
  projectId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type WorkflowStepKind = 'agent' | 'tool' | 'browser';

export interface WorkflowStepDef {
  id: string;
  order: number;
  title: string;
  kind: WorkflowStepKind;
  targetId: string;
  instruction: string;
}

export interface EcosystemWorkflowItem {
  id: string;
  title: string;
  category: EcosystemCategoryId;
  description: string;
  steps: WorkflowStepDef[];
  isTemplate?: boolean;
  lastRunAtMs?: number;
  lastSummary?: string;
  runCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AiMemoryEntry {
  id: string;
  label: string;
  value: string;
  category: 'preference' | 'project' | 'research' | 'context';
  active: boolean;
  updatedAtMs: number;
}

export interface AiMemoryProfile {
  selectedGoals: UserGoalId[];
  useMemoryInAgents: boolean;
  activeAgentIds: string[];
  entries: AiMemoryEntry[];
  updatedAtMs: number;
}

export interface EcosystemActivityItem {
  id: string;
  kind: 'agent' | 'tool' | 'workflow' | 'report' | 'project' | 'memory' | 'browser';
  title: string;
  detail: string;
  status: 'completed' | 'running' | 'failed';
  projectId?: string;
  createdAtMs: number;
}

export interface GoalDefinition {
  id: UserGoalId;
  label: string;
  description: string;
  recommendedAgentIds: string[];
  recommendedToolIds: string[];
  recommendedWorkflowIds: string[];
}
