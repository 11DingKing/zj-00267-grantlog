import { Router, Request, Response } from "express";
import { runQuery, getQuery, allQuery, runInTransaction } from "../database";
import {
  Topic,
  Project,
  TopicDetail,
  BudgetWithSpent,
  CreateTopicRequest,
  BudgetCategories,
  BudgetCategory,
} from "../types";

const router = Router();

const getProjectAllocatedBudget = async (
  projectId: number,
): Promise<number> => {
  const result = await getQuery<any>(
    `SELECT COALESCE(SUM(b.budget_amount), 0) as total
     FROM budgets b
     INNER JOIN topics t ON b.topic_id = t.id
     WHERE t.project_id = ?`,
    [projectId],
  );
  return result?.total || 0;
};

const getTopicTotalBudget = async (topicId: number): Promise<number> => {
  const result = await getQuery<any>(
    `SELECT COALESCE(SUM(budget_amount), 0) as total FROM budgets WHERE topic_id = ?`,
    [topicId],
  );
  return result?.total || 0;
};

const getTopicWithDetails = async (
  topicId: number,
): Promise<TopicDetail | undefined> => {
  const topic = await getQuery<any>(
    `SELECT t.*,
      (SELECT COALESCE(SUM(b.budget_amount), 0) FROM budgets b WHERE b.topic_id = t.id) as total_budget,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.topic_id = t.id) as total_spent
     FROM topics t WHERE t.id = ?`,
    [topicId],
  );
  if (!topic) return undefined;

  const budgets = await allQuery<any>(
    `SELECT b.*,
      COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.budget_id = b.id), 0) as spent
     FROM budgets b WHERE b.topic_id = ?`,
    [topicId],
  );

  const budgetsWithSpent: BudgetWithSpent[] = budgets.map((b) => ({
    ...b,
    remaining: b.budget_amount - b.spent,
    execution_rate: b.budget_amount > 0 ? b.spent / b.budget_amount : 0,
  }));

  return {
    ...topic,
    budgets: budgetsWithSpent,
    budget_execution_rate:
      topic.total_budget > 0 ? topic.total_spent / topic.total_budget : 0,
  };
};

router.get("/", async (req: Request, res: Response) => {
  try {
    const { project_id, researcher } = req.query;

    let sql = `SELECT t.*,
      (SELECT COALESCE(SUM(b.budget_amount), 0) FROM budgets b WHERE b.topic_id = t.id) as total_budget,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.topic_id = t.id) as total_spent
     FROM topics t WHERE 1=1`;
    const params: any[] = [];

    if (project_id) {
      sql += " AND t.project_id = ?";
      params.push(project_id);
    }
    if (researcher) {
      sql += " AND t.researcher = ?";
      params.push(researcher);
    }

    sql += " ORDER BY t.created_at DESC";

    const topics = await allQuery<any>(sql, params);
    res.json(topics);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取课题列表失败" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const topic = await getTopicWithDetails(parseInt(req.params.id));
    if (!topic) {
      return res.status(404).json({ error: "课题不存在" });
    }
    res.json(topic);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取课题详情失败" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const {
      project_id,
      name,
      researcher,
      research_content,
      phase_goals,
      budgets,
    } = req.body as CreateTopicRequest;

    if (
      !project_id ||
      !name ||
      !researcher ||
      !research_content ||
      !phase_goals ||
      !budgets
    ) {
      return res.status(400).json({ error: "缺少必要参数" });
    }

    const categories = budgets.map((b) => b.category);
    const uniqueCategories = [...new Set(categories)];
    if (categories.length !== uniqueCategories.length) {
      return res.status(400).json({ error: "预算科目不能重复" });
    }

    for (const budget of budgets) {
      if (!BudgetCategories.includes(budget.category as BudgetCategory)) {
        return res.status(400).json({
          error: `无效的预算科目: ${budget.category}，有效科目为: ${BudgetCategories.join(", ")}`,
        });
      }
      if (budget.budget_amount < 0) {
        return res
          .status(400)
          .json({ error: `预算金额不能为负数: ${budget.category}` });
      }
    }

    const newTopicBudgetTotal = budgets.reduce(
      (sum, b) => sum + b.budget_amount,
      0,
    );

    const topic = await runInTransaction<TopicDetail>(async () => {
      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [project_id],
      );
      if (!project) {
        const error: any = new Error("所属项目不存在");
        error.statusCode = 404;
        throw error;
      }

      if (project.status !== "in_research") {
        const error: any = new Error("只能在在研项目下添加课题");
        error.statusCode = 400;
        throw error;
      }

      const currentAllocatedBudget =
        await getProjectAllocatedBudget(project_id);
      const newAllocatedBudget = currentAllocatedBudget + newTopicBudgetTotal;
      if (newAllocatedBudget > project.total_budget) {
        const error: any = new Error("课题预算总额超过项目剩余可用经费");
        error.statusCode = 400;
        error.details = {
          project_total_budget: project.total_budget,
          current_allocated_budget: currentAllocatedBudget,
          remaining_budget: project.total_budget - currentAllocatedBudget,
          requested_topic_budget: newTopicBudgetTotal,
          overrun: newAllocatedBudget - project.total_budget,
        };
        throw error;
      }

      const result = await runQuery<any>(
        `INSERT INTO topics (project_id, name, researcher, research_content, phase_goals)
         VALUES (?, ?, ?, ?, ?)`,
        [project_id, name, researcher, research_content, phase_goals],
      );

      const topicId = result.lastID;

      for (const budget of budgets) {
        await runQuery(
          "INSERT INTO budgets (topic_id, category, budget_amount) VALUES (?, ?, ?)",
          [topicId, budget.category, budget.budget_amount],
        );
      }

      const inserted = await getTopicWithDetails(topicId);
      if (!inserted) {
        throw new Error("创建课题失败");
      }
      return inserted;
    });

    res.status(201).json(topic);
  } catch (err: any) {
    console.error(err);
    const statusCode = err.statusCode || 500;
    const response: any = { error: err.message || "创建课题失败" };
    if (err.details) {
      response.details = err.details;
    }
    res.status(statusCode).json(response);
  }
});

router.put("/:id", async (req: Request, res: Response) => {
  try {
    const { name, researcher, research_content, phase_goals } = req.body;
    const topicId = parseInt(req.params.id);

    const existing = await getQuery<Topic>(
      "SELECT * FROM topics WHERE id = ?",
      [topicId],
    );
    if (!existing) {
      return res.status(404).json({ error: "课题不存在" });
    }

    await runQuery(
      `UPDATE topics SET
        name = COALESCE(?, name),
        researcher = COALESCE(?, researcher),
        research_content = COALESCE(?, research_content),
        phase_goals = COALESCE(?, phase_goals),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [name, researcher, research_content, phase_goals, topicId],
    );

    const topic = await getTopicWithDetails(topicId);
    res.json(topic);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "更新课题失败" });
  }
});

router.post("/:id/mark-goals-complete", async (req: Request, res: Response) => {
  try {
    const topicId = parseInt(req.params.id);
    const existing = await getQuery<Topic>(
      "SELECT * FROM topics WHERE id = ?",
      [topicId],
    );

    if (!existing) {
      return res.status(404).json({ error: "课题不存在" });
    }

    if (existing.goals_completed === 1) {
      return res.status(400).json({ error: "阶段目标已经标记为完成" });
    }

    await runQuery(
      "UPDATE topics SET goals_completed = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [topicId],
    );

    const topic = await getTopicWithDetails(topicId);
    res.json(topic);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "标记阶段目标完成失败" });
  }
});

router.post(
  "/:id/mark-goals-incomplete",
  async (req: Request, res: Response) => {
    try {
      const topicId = parseInt(req.params.id);
      const existing = await getQuery<Topic>(
        "SELECT * FROM topics WHERE id = ?",
        [topicId],
      );

      if (!existing) {
        return res.status(404).json({ error: "课题不存在" });
      }

      if (existing.goals_completed === 0) {
        return res.status(400).json({ error: "阶段目标已经是未完成状态" });
      }

      await runQuery(
        "UPDATE topics SET goals_completed = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [topicId],
      );

      const topic = await getTopicWithDetails(topicId);
      res.json(topic);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "标记阶段目标未完成失败" });
    }
  },
);

router.put("/:id/budgets", async (req: Request, res: Response) => {
  try {
    const topicId = parseInt(req.params.id);
    const { budgets } = req.body as {
      budgets: Array<{ category: BudgetCategory; budget_amount: number }>;
    };

    if (!budgets || !Array.isArray(budgets)) {
      return res.status(400).json({ error: "缺少预算参数" });
    }

    const categories = budgets.map((b) => b.category);
    const uniqueCategories = [...new Set(categories)];
    if (categories.length !== uniqueCategories.length) {
      return res.status(400).json({ error: "预算科目不能重复" });
    }

    for (const budget of budgets) {
      if (!BudgetCategories.includes(budget.category as BudgetCategory)) {
        return res.status(400).json({
          error: `无效的预算科目: ${budget.category}，有效科目为: ${BudgetCategories.join(", ")}`,
        });
      }
      if (budget.budget_amount < 0) {
        return res
          .status(400)
          .json({ error: `预算金额不能为负数: ${budget.category}` });
      }
    }

    const newTopicBudgetTotal = budgets.reduce(
      (sum, b) => sum + b.budget_amount,
      0,
    );

    const topic = await runInTransaction<TopicDetail>(async () => {
      const existing = await getQuery<Topic>(
        "SELECT * FROM topics WHERE id = ?",
        [topicId],
      );
      if (!existing) {
        const error: any = new Error("课题不存在");
        error.statusCode = 404;
        throw error;
      }

      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [existing.project_id],
      );
      if (project && project.status !== "in_research") {
        const error: any = new Error("只能修改在研项目的课题预算");
        error.statusCode = 400;
        throw error;
      }

      for (const budget of budgets) {
        const currentBudget = await getQuery<any>(
          "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
          [topicId, budget.category],
        );

        if (currentBudget) {
          const spent = await getQuery<any>(
            "SELECT COALESCE(SUM(amount), 0) as spent FROM expenses WHERE budget_id = ?",
            [currentBudget.id],
          );
          if (spent && spent.spent > budget.budget_amount) {
            const error: any = new Error(
              `${budget.category}科目已支出${spent.spent}元，不能将预算调整为${budget.budget_amount}元（低于已支出金额）`,
            );
            error.statusCode = 400;
            throw error;
          }
        }
      }

      const currentTopicBudget = await getTopicTotalBudget(topicId);
      const currentProjectAllocated = await getProjectAllocatedBudget(
        existing.project_id,
      );
      const newProjectAllocated =
        currentProjectAllocated - currentTopicBudget + newTopicBudgetTotal;

      if (project && newProjectAllocated > project.total_budget) {
        const error: any = new Error("调整后课题预算总额超过项目总经费");
        error.statusCode = 400;
        error.details = {
          project_total_budget: project.total_budget,
          current_topic_budget: currentTopicBudget,
          requested_topic_budget: newTopicBudgetTotal,
          current_project_allocated: currentProjectAllocated,
          new_project_allocated: newProjectAllocated,
          overrun: newProjectAllocated - project.total_budget,
        };
        throw error;
      }

      for (const budget of budgets) {
        const currentBudget = await getQuery<any>(
          "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
          [topicId, budget.category],
        );

        if (currentBudget) {
          await runQuery("UPDATE budgets SET budget_amount = ? WHERE id = ?", [
            budget.budget_amount,
            currentBudget.id,
          ]);
        } else {
          await runQuery(
            "INSERT INTO budgets (topic_id, category, budget_amount) VALUES (?, ?, ?)",
            [topicId, budget.category, budget.budget_amount],
          );
        }
      }

      const updated = await getTopicWithDetails(topicId);
      if (!updated) {
        throw new Error("更新预算失败");
      }
      return updated;
    });

    res.json(topic);
  } catch (err: any) {
    console.error(err);
    const statusCode = err.statusCode || 500;
    const response: any = { error: err.message || "更新预算失败" };
    if (err.details) {
      response.details = err.details;
    }
    res.status(statusCode).json(response);
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const topicId = parseInt(req.params.id);
    const existing = await getQuery<Topic>(
      "SELECT * FROM topics WHERE id = ?",
      [topicId],
    );
    if (!existing) {
      return res.status(404).json({ error: "课题不存在" });
    }

    await runQuery("DELETE FROM topics WHERE id = ?", [topicId]);

    res.json({ message: "删除成功" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "删除课题失败" });
  }
});

export default router;
