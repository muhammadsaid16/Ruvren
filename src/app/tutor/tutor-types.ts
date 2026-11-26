export interface SavedTutorSession {
  id: string;
  title: string;
  topic: string;
  clarifiedGoal: string;
  sessionPhase: "init" | "probing" | "teaching" | "completed";
  currentStepIndex: number;
  planSteps: StepPlan[];
  messages: Array<Omit<ChatMessage, "timestamp"> & { timestamp: string | number }>;
  attachedFilesList: string[];
  attachedSources: string;
  currentStepExplanation?: string;
  currentStepCheck?: StepCheck | null;
  stepAwaitingAnswer?: boolean;
  pendingDiagnostics?: DiagnosticQuestion[];
  currentDiagnosticIdx?: number;
  diagnosticResponses?: Array<{ question: string; answer: string; thinking?: string }>;
  savedCount?: number | null;
  updatedAt: number;
}

export interface StepPlan {
  stepNumber: number;
  title: string;
  premise: string;
  targetProposition: string;
  estimatedMinutes?: number;
}

export interface StepCheck {
  question: string;
  options: string[];
  correctIndex: number;
  hint?: string;
}

export interface StepEvaluation {
  isCorrect: boolean;
  feedback: string;
  misconceptionAnalysis?: string;
  repairedExplanation?: string;
  canProceed: boolean;
}

export interface GeneratedCard {
  front: string;
  back: string;
  kind: "basic" | "choice";
  choices?: string[];
}

export interface DiagnosticQuestion {
  id: string;
  question: string;
  options?: string[];
  purpose?: string;
}

export interface ChatMessage {
  id: string;
  sender: "tutor" | "user";
  text: string;
  timestamp: Date;
  options?: string[];
  selectedOption?: string;
  isCheckQuestion?: boolean;
  correctOptionIndex?: number;
  stepNumber?: number;
  stepTitle?: string;
  evaluation?: StepEvaluation;
  generatedCards?: GeneratedCard[];
  attachedFileName?: string;
}
