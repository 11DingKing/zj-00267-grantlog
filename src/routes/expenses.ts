import { Router, Request, Response } from "express";
import { runQuery, getQuery, allQuery, runInTransaction } from "../database";
import {
  Expense,
  Topic,
  Project,
  CreateExpenseRequest,
  BudgetCategories,
  BudgetCategory,
} from "../types";

const router = Router();

router.get("/", async (req: Request, res: Response) => {
  try {
    const { topic_id, category, start_date, end_date } = req.query;

    let sql = "SELECT * FROM expenses WHERE 1=1";
    const params: any[] = [];

    if (topic_id) {
      sql += " AND topic_id = ?";
      params.push(topic_id);
    }
    if (category) {
      sql += " AND category = ?";
      params.push(category);
    }
    if (start_date) {
      sql += " AND expense_date >= ?";
      params.push(start_date);
    }
    if (end_date) {
      sql += " AND expense_date <= ?";
      params.push(end_date);
    }

    sql += " ORDER BY expense_date DESC, created_at DESC";

    const expenses = await allQuery<Expense>(sql, params);
    res.json(expenses);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取报销记录失败" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const expense = await getQuery<Expense>(
      "SELECT * FROM expenses WHERE id = ?",
      [parseInt(req.params.id)],
    );
    if (!expense) {
      return res.status(404).json({ error: "报销记录不存在" });
    }
    res.json(expense);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取报销详情失败" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const { topic_id, category, amount, description, expense_date } =
      req.body as CreateExpenseRequest;

    if (
      topic_id === undefined ||
      topic_id === null ||
      !category ||
      amount === undefined ||
      amount === null ||
      !expense_date
    ) {
      return res.status(400).json({ error: "缺少必要参数" });
    }

    if (amount <= 0) {
      return res.status(400).json({ error: "报销金额必须大于0" });
    }

    if (!BudgetCategories.includes(category as BudgetCategory)) {
      return res.status(400).json({
        error: `无效的预算科目: ${category}，有效科目为: ${BudgetCategories.join(", ")}`,
      });
    }

    const expense = await runInTransaction<Expense>(async () => {
      const topic = await getQuery<Topic>("SELECT * FROM topics WHERE id = ?", [
        topic_id,
      ]);
      if (!topic) {
        const error: any = new Error("课题不存在");
        error.statusCode = 404;
        throw error;
      }

      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [topic.project_id],
      );
      if (project && project.status !== "in_research") {
        const error: any = new Error("只能在在研项目下添加报销记录");
        error.statusCode = 400;
        throw error;
      }

      const budget = await getQuery<any>(
        "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
        [topic_id, category],
      );

      if (!budget) {
        const error: any = new Error(`该课题下没有${category}科目的预算`);
        error.statusCode = 400;
        throw error;
      }

      const spentResult = await getQuery<any>(
        "SELECT COALESCE(SUM(amount), 0) as spent FROM expenses WHERE budget_id = ?",
        [budget.id],
      );
      const currentSpent = spentResult?.spent || 0;
      const newSpent = currentSpent + amount;

      if (newSpent > budget.budget_amount) {
        const adjustments = await allQuery<any>(
          `SELECT bai.direction, bai.amount, bai.budget_before, bai.budget_after, ba.reason, ba.created_at
           FROM budget_adjustment_items bai
           INNER JOIN budget_adjustments ba ON bai.adjustment_id = ba.id
           WHERE bai.topic_id = ? AND bai.category = ? AND ba.status = 'approved'
           ORDER BY ba.created_at DESC`,
          [topic_id, category],
        );

        const error: any = new Error("报销金额超出预算");
        error.statusCode = 400;
        error.details = {
          category,
          budget_amount: budget.budget_amount,
          current_spent: currentSpent,
          requested_amount: amount,
          remaining: budget.budget_amount - currentSpent,
          overrun: newSpent - budget.budget_amount,
          budget_adjustments:
            adjustments.length > 0
              ? adjustments.map((a) => ({
                  direction: a.direction,
                  amount: a.amount,
                  budget_before: a.budget_before,
                  budget_after: a.budget_after,
                  reason: a.reason,
                  adjusted_at: a.created_at,
                }))
              : undefined,
        };
        throw error;
      }

      const result = await runQuery<any>(
        `INSERT INTO expenses (topic_id, budget_id, category, amount, description, expense_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [topic_id, budget.id, category, amount, description, expense_date],
      );

      const inserted = await getQuery<Expense>(
        "SELECT * FROM expenses WHERE id = ?",
        [result.lastID],
      );
      if (!inserted) {
        throw new Error("创建报销记录失败");
      }
      return inserted;
    });

    res.status(201).json(expense);
  } catch (err: any) {
    console.error(err);
    const statusCode = err.statusCode || 500;
    const response: any = { error: err.message || "创建报销记录失败" };
    if (err.details) {
      response.details = err.details;
    }
    res.status(statusCode).json(response);
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const expenseId = parseInt(req.params.id);
    const existing = await getQuery<Expense>(
      "SELECT * FROM expenses WHERE id = ?",
      [expenseId],
    );
    if (!existing) {
      return res.status(404).json({ error: "报销记录不存在" });
    }

    const topic = await getQuery<Topic>("SELECT * FROM topics WHERE id = ?", [
      existing.topic_id,
    ]);
    if (topic) {
      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [topic.project_id],
      );
      if (project && project.status !== "in_research") {
        return res.status(400).json({ error: "只能删除在研项目的报销记录" });
      }
    }

    await runQuery("DELETE FROM expenses WHERE id = ?", [expenseId]);
    res.json({ message: "删除成功" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "删除报销记录失败" });
  }
});

export default router;
