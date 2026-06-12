import { Router, Request, Response } from "express";
import { runQuery, getQuery, allQuery } from "../database";
import {
  BudgetAdjustment,
  BudgetAdjustmentItem,
  BudgetAdjustmentDetail,
  CreateAdjustmentRequest,
  BudgetCategories,
  BudgetCategory,
  AdjustmentDirection,
  Topic,
  Project,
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

const getAdjustmentWithItems = async (
  adjustmentId: number,
): Promise<BudgetAdjustmentDetail | undefined> => {
  const adjustment = await getQuery<BudgetAdjustment>(
    "SELECT * FROM budget_adjustments WHERE id = ?",
    [adjustmentId],
  );
  if (!adjustment) return undefined;

  const items = await allQuery<BudgetAdjustmentItem>(
    "SELECT * FROM budget_adjustment_items WHERE adjustment_id = ?",
    [adjustmentId],
  );

  return { ...adjustment, items };
};

router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, applicant } = req.query;

    let sql = "SELECT * FROM budget_adjustments WHERE 1=1";
    const params: any[] = [];

    if (status) {
      sql += " AND status = ?";
      params.push(status);
    }
    if (applicant) {
      sql += " AND applicant = ?";
      params.push(applicant);
    }

    sql += " ORDER BY created_at DESC";

    const adjustments = await allQuery<BudgetAdjustment>(sql, params);
    res.json(adjustments);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取调剂申请列表失败" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const adjustment = await getAdjustmentWithItems(parseInt(req.params.id));
    if (!adjustment) {
      return res.status(404).json({ error: "调剂申请不存在" });
    }
    res.json(adjustment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取调剂详情失败" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const { reason, applicant, items } = req.body as CreateAdjustmentRequest;

    if (
      !reason ||
      !applicant ||
      !items ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({ error: "缺少必要参数" });
    }

    const decreaseTotal = items
      .filter((i) => i.direction === "decrease")
      .reduce((sum, i) => sum + i.amount, 0);
    const increaseTotal = items
      .filter((i) => i.direction === "increase")
      .reduce((sum, i) => sum + i.amount, 0);

    if (decreaseTotal !== increaseTotal) {
      return res.status(400).json({
        error: "调剂金额不平衡，调减总额必须等于调增总额",
        details: {
          decrease_total: decreaseTotal,
          increase_total: increaseTotal,
        },
      });
    }

    if (decreaseTotal === 0) {
      return res.status(400).json({ error: "调剂金额不能为零" });
    }

    for (const item of items) {
      if (!item.topic_id || !item.category || !item.direction || !item.amount) {
        return res
          .status(400)
          .json({ error: "每条调剂明细必须包含课题ID、科目、方向和金额" });
      }

      if (item.amount <= 0) {
        return res.status(400).json({ error: "调剂金额必须大于零" });
      }

      if (!BudgetCategories.includes(item.category as BudgetCategory)) {
        return res.status(400).json({
          error: `无效的预算科目: ${item.category}，有效科目为: ${BudgetCategories.join(", ")}`,
        });
      }

      if (item.direction !== "decrease" && item.direction !== "increase") {
        return res.status(400).json({
          error: `无效的调剂方向: ${item.direction}，必须为 decrease 或 increase`,
        });
      }

      const topic = await getQuery<Topic>("SELECT * FROM topics WHERE id = ?", [
        item.topic_id,
      ]);
      if (!topic) {
        return res
          .status(400)
          .json({ error: `课题ID ${item.topic_id} 不存在` });
      }

      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [topic.project_id],
      );
      if (project && project.status !== "in_research") {
        return res.status(400).json({
          error: `课题"${topic.name}"所属项目不在在研状态，无法发起调剂`,
        });
      }

      const budget = await getQuery<any>(
        "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
        [item.topic_id, item.category],
      );
      if (!budget) {
        return res.status(400).json({
          error: `课题ID ${item.topic_id} 下没有"${item.category}"科目的预算`,
        });
      }

      if (item.direction === "decrease") {
        const newBudget = budget.budget_amount - item.amount;
        if (newBudget < 0) {
          return res.status(400).json({
            error: `课题ID ${item.topic_id} 的"${item.category}"科目调减后预算为负数`,
            details: {
              current_budget: budget.budget_amount,
              decrease_amount: item.amount,
            },
          });
        }

        const spentResult = await getQuery<any>(
          "SELECT COALESCE(SUM(amount), 0) as spent FROM expenses WHERE budget_id = ?",
          [budget.id],
        );
        const currentSpent = spentResult?.spent || 0;
        if (newBudget < currentSpent) {
          return res.status(400).json({
            error: `课题ID ${item.topic_id} 的"${item.category}"科目已支出${currentSpent}元，调减后预算${newBudget}元不足以覆盖已支出金额`,
            details: {
              current_budget: budget.budget_amount,
              current_spent: currentSpent,
              decrease_amount: item.amount,
              budget_after: newBudget,
            },
          });
        }
      }
    }

    const adjustmentResult = await runQuery<any>(
      `INSERT INTO budget_adjustments (reason, applicant) VALUES (?, ?)`,
      [reason, applicant],
    );
    const adjustmentId = adjustmentResult.lastID;

    for (const item of items) {
      const budget = await getQuery<any>(
        "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
        [item.topic_id, item.category],
      );

      const budgetBefore = budget.budget_amount;
      const budgetAfter =
        item.direction === "decrease"
          ? budgetBefore - item.amount
          : budgetBefore + item.amount;

      await runQuery(
        `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          adjustmentId,
          item.topic_id,
          item.category,
          item.direction,
          item.amount,
          budgetBefore,
          budgetAfter,
        ],
      );
    }

    const adjustment = await getAdjustmentWithItems(adjustmentId);
    res.status(201).json(adjustment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "创建调剂申请失败" });
  }
});

router.post("/:id/approve", async (req: Request, res: Response) => {
  try {
    const adjustmentId = parseInt(req.params.id);
    const adjustment = await getQuery<BudgetAdjustment>(
      "SELECT * FROM budget_adjustments WHERE id = ?",
      [adjustmentId],
    );

    if (!adjustment) {
      return res.status(404).json({ error: "调剂申请不存在" });
    }

    if (adjustment.status !== "pending") {
      return res.status(400).json({
        error: `调剂申请当前状态为"${adjustment.status}"，只有待审批状态才能审批`,
      });
    }

    const items = await allQuery<BudgetAdjustmentItem>(
      "SELECT * FROM budget_adjustment_items WHERE adjustment_id = ?",
      [adjustmentId],
    );

    const affectedProjectIds = new Set<number>();

    for (const item of items) {
      const currentBudget = await getQuery<any>(
        "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
        [item.topic_id, item.category],
      );

      if (!currentBudget) {
        return res.status(400).json({
          error: `课题ID ${item.topic_id} 的"${item.category}"科目预算已不存在，无法完成调剂`,
        });
      }

      if (currentBudget.budget_amount !== item.budget_before) {
        return res.status(400).json({
          error: `课题ID ${item.topic_id} 的"${item.category}"科目预算已变更（申请时: ${item.budget_before}，当前: ${currentBudget.budget_amount}），请重新提交调剂申请`,
          details: {
            topic_id: item.topic_id,
            category: item.category,
            expected: item.budget_before,
            actual: currentBudget.budget_amount,
          },
        });
      }

      const newBudget =
        item.direction === "decrease"
          ? currentBudget.budget_amount - item.amount
          : currentBudget.budget_amount + item.amount;

      if (newBudget < 0) {
        return res.status(400).json({
          error: `课题ID ${item.topic_id} 的"${item.category}"科目调减后预算为负数，审批拒绝`,
        });
      }

      const spentResult = await getQuery<any>(
        "SELECT COALESCE(SUM(amount), 0) as spent FROM expenses WHERE budget_id = ?",
        [currentBudget.id],
      );
      const currentSpent = spentResult?.spent || 0;

      if (newBudget < currentSpent) {
        return res.status(400).json({
          error: `课题ID ${item.topic_id} 的"${item.category}"科目已支出${currentSpent}元，调整后预算${newBudget}元不足以覆盖已支出金额，审批拒绝`,
          details: {
            topic_id: item.topic_id,
            category: item.category,
            current_spent: currentSpent,
            new_budget: newBudget,
            overrun: currentSpent - newBudget,
          },
        });
      }

      const topic = await getQuery<Topic>("SELECT * FROM topics WHERE id = ?", [
        item.topic_id,
      ]);
      if (topic) {
        affectedProjectIds.add(topic.project_id);
      }
    }

    for (const projectId of affectedProjectIds) {
      const project = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [projectId],
      );
      if (project) {
        const allocatedAfterAdjustment =
          await getProjectAllocatedBudget(projectId);
        if (allocatedAfterAdjustment > project.total_budget) {
          return res.status(400).json({
            error: `调剂后项目"${project.name}"的课题分配总额将超过项目总经费，审批拒绝`,
            details: {
              project_id: projectId,
              project_total_budget: project.total_budget,
              allocated_after_adjustment: allocatedAfterAdjustment,
              overrun: allocatedAfterAdjustment - project.total_budget,
            },
          });
        }
      }
    }

    for (const item of items) {
      const currentBudget = await getQuery<any>(
        "SELECT * FROM budgets WHERE topic_id = ? AND category = ?",
        [item.topic_id, item.category],
      );

      const newBudget =
        item.direction === "decrease"
          ? currentBudget.budget_amount - item.amount
          : currentBudget.budget_amount + item.amount;

      await runQuery("UPDATE budgets SET budget_amount = ? WHERE id = ?", [
        newBudget,
        currentBudget.id,
      ]);

      await runQuery(
        "UPDATE budget_adjustment_items SET budget_before = ?, budget_after = ? WHERE id = ?",
        [currentBudget.budget_amount, newBudget, item.id],
      );
    }

    await runQuery(
      "UPDATE budget_adjustments SET status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [adjustmentId],
    );

    const updatedAdjustment = await getAdjustmentWithItems(adjustmentId);
    res.json(updatedAdjustment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "审批调剂申请失败" });
  }
});

router.post("/:id/reject", async (req: Request, res: Response) => {
  try {
    const adjustmentId = parseInt(req.params.id);
    const { reject_reason } = req.body;

    const adjustment = await getQuery<BudgetAdjustment>(
      "SELECT * FROM budget_adjustments WHERE id = ?",
      [adjustmentId],
    );

    if (!adjustment) {
      return res.status(404).json({ error: "调剂申请不存在" });
    }

    if (adjustment.status !== "pending") {
      return res.status(400).json({
        error: `调剂申请当前状态为"${adjustment.status}"，只有待审批状态才能驳回`,
      });
    }

    await runQuery(
      "UPDATE budget_adjustments SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [adjustmentId],
    );

    const updatedAdjustment = await getAdjustmentWithItems(adjustmentId);
    res.json(updatedAdjustment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "驳回调剂申请失败" });
  }
});

export default router;
