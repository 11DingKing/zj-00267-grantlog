export type ProjectStatus = "in_research" | "pending_review" | "completed";

export const BudgetCategories = ["设备", "材料", "测试化验", "劳务"] as const;
export type BudgetCategory = (typeof BudgetCategories)[number];

export interface Project {
  id: number;
  name: string;
  funding_source: string;
  principal_investigator: string;
  start_year: number;
  end_year: number;
  total_budget: number;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
}

export interface Topic {
  id: number;
  project_id: number;
  name: string;
  researcher: string;
  research_content: string;
  phase_goals: string;
  goals_completed: number;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: number;
  topic_id: number;
  category: BudgetCategory;
  budget_amount: number;
  created_at: string;
}

export interface Expense {
  id: number;
  topic_id: number;
  budget_id: number;
  category: BudgetCategory;
  amount: number;
  description?: string;
  expense_date: string;
  created_at: string;
}

export interface ProjectDetail extends Project {
  topics: TopicDetail[];
  total_spent: number;
  allocated_budget: number;
  budget_execution_rate: number;
}

export interface TopicDetail extends Topic {
  budgets: BudgetWithSpent[];
  total_budget: number;
  total_spent: number;
  budget_execution_rate: number;
}

export interface BudgetWithSpent extends Budget {
  spent: number;
  remaining: number;
  execution_rate: number;
}

export interface CreateProjectRequest {
  name: string;
  funding_source: string;
  principal_investigator: string;
  start_year: number;
  end_year: number;
  total_budget: number;
}

export interface CreateTopicRequest {
  project_id: number;
  name: string;
  researcher: string;
  research_content: string;
  phase_goals: string;
  budgets: Array<{
    category: BudgetCategory;
    budget_amount: number;
  }>;
}

export interface CreateExpenseRequest {
  topic_id: number;
  category: BudgetCategory;
  amount: number;
  description?: string;
  expense_date: string;
}

export type BudgetAdjustmentStatus = "pending" | "approved" | "rejected";
export type AdjustmentDirection = "decrease" | "increase";

export interface BudgetAdjustment {
  id: number;
  reason: string;
  status: BudgetAdjustmentStatus;
  applicant: string;
  created_at: string;
  updated_at: string;
}

export interface BudgetAdjustmentItem {
  id: number;
  adjustment_id: number;
  topic_id: number;
  category: BudgetCategory;
  direction: AdjustmentDirection;
  amount: number;
  budget_before: number;
  budget_after: number;
  created_at: string;
}

export interface BudgetAdjustmentDetail extends BudgetAdjustment {
  items: BudgetAdjustmentItem[];
}

export interface CreateAdjustmentRequest {
  reason: string;
  applicant: string;
  items: Array<{
    topic_id: number;
    category: BudgetCategory;
    direction: AdjustmentDirection;
    amount: number;
  }>;
}

export interface StatsByFundingSource {
  funding_source: string;
  in_research_count: number;
  completed_count: number;
  total_budget: number;
  total_spent: number;
  avg_execution_rate: number;
}

export interface StatsByPI {
  principal_investigator: string;
  in_research_count: number;
  completed_count: number;
  total_budget: number;
  total_spent: number;
  avg_execution_rate: number;
}
