import { Router, Request, Response } from "express";
import { runQuery, getQuery, allQuery, runInTransaction } from "../database";
import {
  Project,
  ProjectDetail,
  TopicDetail,
  BudgetWithSpent,
  CreateProjectRequest,
  ProjectStatus,
} from "../types";

const router = Router();

const REQUIRED_EXECUTION_RATE = 0.85;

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

const getProjectWithDetails = async (
  projectId: number,
): Promise<ProjectDetail | undefined> => {
  const project = await getQuery<Project>(
    "SELECT * FROM projects WHERE id = ?",
    [projectId],
  );
  if (!project) return undefined;

  const topics = await allQuery<any>(
    `SELECT t.*,
      (SELECT COALESCE(SUM(b.budget_amount), 0) FROM budgets b WHERE b.topic_id = t.id) as total_budget,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.topic_id = t.id) as total_spent
     FROM topics t WHERE t.project_id = ?`,
    [projectId],
  );

  const topicsWithDetails: TopicDetail[] = await Promise.all(
    topics.map(async (topic) => {
      const budgets = await allQuery<any>(
        `SELECT b.*,
          COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.budget_id = b.id), 0) as spent
         FROM budgets b WHERE b.topic_id = ?`,
        [topic.id],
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
    }),
  );

  const totalSpent = topicsWithDetails.reduce(
    (sum, t) => sum + t.total_spent,
    0,
  );
  const allocatedBudget = topicsWithDetails.reduce(
    (sum, t) => sum + t.total_budget,
    0,
  );

  return {
    ...project,
    topics: topicsWithDetails,
    total_spent: totalSpent,
    allocated_budget: allocatedBudget,
    budget_execution_rate:
      project.total_budget > 0 ? totalSpent / project.total_budget : 0,
  };
};

router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, funding_source, principal_investigator } = req.query;

    let sql = "SELECT * FROM projects WHERE 1=1";
    const params: any[] = [];

    if (status) {
      sql += " AND status = ?";
      params.push(status);
    }
    if (funding_source) {
      sql += " AND funding_source = ?";
      params.push(funding_source);
    }
    if (principal_investigator) {
      sql += " AND principal_investigator = ?";
      params.push(principal_investigator);
    }

    sql += " ORDER BY created_at DESC";

    const projects = await allQuery<Project>(sql, params);
    res.json(projects);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取项目列表失败" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const project = await getProjectWithDetails(parseInt(req.params.id));
    if (!project) {
      return res.status(404).json({ error: "项目不存在" });
    }
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "获取项目详情失败" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const {
      name,
      funding_source,
      principal_investigator,
      start_year,
      end_year,
      total_budget,
    } = req.body as CreateProjectRequest;

    if (
      !name ||
      !funding_source ||
      !principal_investigator ||
      !start_year ||
      !end_year ||
      total_budget === undefined ||
      total_budget === null
    ) {
      return res.status(400).json({ error: "缺少必要参数" });
    }

    if (typeof total_budget !== "number" || total_budget < 0) {
      return res.status(400).json({ error: "项目总经费必须是非负数字" });
    }

    if (start_year > end_year) {
      return res.status(400).json({ error: "起始年份不能大于结束年份" });
    }

    const result = await runQuery<any>(
      `INSERT INTO projects (name, funding_source, principal_investigator, start_year, end_year, total_budget)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        name,
        funding_source,
        principal_investigator,
        start_year,
        end_year,
        total_budget,
      ],
    );

    const project = await getQuery<Project>(
      "SELECT * FROM projects WHERE id = ?",
      [result.lastID],
    );
    res.status(201).json(project);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "创建项目失败" });
  }
});

router.put("/:id", async (req: Request, res: Response) => {
  try {
    const {
      name,
      funding_source,
      principal_investigator,
      start_year,
      end_year,
      total_budget,
    } = req.body as CreateProjectRequest;
    const projectId = parseInt(req.params.id);

    if (start_year && end_year && start_year > end_year) {
      return res.status(400).json({ error: "起始年份不能大于结束年份" });
    }

    if (
      total_budget !== undefined &&
      total_budget !== null &&
      (typeof total_budget !== "number" || total_budget < 0)
    ) {
      return res.status(400).json({ error: "项目总经费必须是非负数字" });
    }

    const project = await runInTransaction<Project>(async () => {
      const existing = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [projectId],
      );
      if (!existing) {
        const error: any = new Error("项目不存在");
        error.statusCode = 404;
        throw error;
      }

      let newTotalBudget = existing.total_budget;
      if (total_budget !== undefined && total_budget !== null) {
        const allocatedBudget = await getProjectAllocatedBudget(projectId);
        if (total_budget < allocatedBudget) {
          const error: any = new Error(
            `项目总经费不能低于已分配给课题的预算总额`,
          );
          error.statusCode = 400;
          error.details = {
            current_total_budget: existing.total_budget,
            allocated_budget: allocatedBudget,
            requested_total_budget: total_budget,
          };
          throw error;
        }
        newTotalBudget = total_budget;
      }

      await runQuery(
        `UPDATE projects SET
          name = COALESCE(?, name),
          funding_source = COALESCE(?, funding_source),
          principal_investigator = COALESCE(?, principal_investigator),
          start_year = COALESCE(?, start_year),
          end_year = COALESCE(?, end_year),
          total_budget = ?,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          name,
          funding_source,
          principal_investigator,
          start_year,
          end_year,
          newTotalBudget,
          projectId,
        ],
      );

      const updated = await getQuery<Project>(
        "SELECT * FROM projects WHERE id = ?",
        [projectId],
      );
      if (!updated) {
        throw new Error("更新项目失败");
      }
      return updated;
    });

    res.json(project);
  } catch (err: any) {
    console.error(err);
    const statusCode = err.statusCode || 500;
    const response: any = { error: err.message || "更新项目失败" };
    if (err.details) {
      response.details = err.details;
    }
    res.status(statusCode).json(response);
  }
});

router.post("/:id/submit-review", async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);

    const updatedProject = await runInTransaction<ProjectDetail>(async () => {
      const project = await getProjectWithDetails(projectId);

      if (!project) {
        const error: any = new Error("项目不存在");
        error.statusCode = 404;
        throw error;
      }

      if (project.status !== "in_research") {
        const error: any = new Error("只有在研项目才能提交结题待审");
        error.statusCode = 400;
        throw error;
      }

      if (project.topics.length === 0) {
        const error: any = new Error("项目下没有课题，无法提交结题");
        error.statusCode = 400;
        throw error;
      }

      const incompleteTopics = project.topics.filter(
        (t) => t.goals_completed === 0,
      );
      if (incompleteTopics.length > 0) {
        const error: any = new Error("存在未完成阶段目标的课题");
        error.statusCode = 400;
        error.incomplete_topics = incompleteTopics.map((t) => ({
          id: t.id,
          name: t.name,
        }));
        throw error;
      }

      if (project.budget_execution_rate < REQUIRED_EXECUTION_RATE) {
        const error: any = new Error(
          `经费执行率不足${(REQUIRED_EXECUTION_RATE * 100).toFixed(0)}%，当前为${(project.budget_execution_rate * 100).toFixed(2)}%`,
        );
        error.statusCode = 400;
        throw error;
      }

      await runQuery(
        "UPDATE projects SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        ["pending_review", projectId],
      );

      const updated = await getProjectWithDetails(projectId);
      if (!updated) {
        throw new Error("提交结题待审失败");
      }
      return updated;
    });

    res.json(updatedProject);
  } catch (err: any) {
    console.error(err);
    const statusCode = err.statusCode || 500;
    const response: any = { error: err.message || "提交结题待审失败" };
    if (err.incomplete_topics) {
      response.incomplete_topics = err.incomplete_topics;
    }
    res.status(statusCode).json(response);
  }
});

router.post("/:id/approve-completion", async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);
    const project = await getQuery<Project>(
      "SELECT * FROM projects WHERE id = ?",
      [projectId],
    );

    if (!project) {
      return res.status(404).json({ error: "项目不存在" });
    }

    if (project.status !== "pending_review") {
      return res.status(400).json({ error: "只有结题待审的项目才能批准结题" });
    }

    await runQuery(
      "UPDATE projects SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      ["completed", projectId],
    );

    const updatedProject = await getQuery<Project>(
      "SELECT * FROM projects WHERE id = ?",
      [projectId],
    );
    res.json(updatedProject);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "批准结题失败" });
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);
    const existing = await getQuery<Project>(
      "SELECT * FROM projects WHERE id = ?",
      [projectId],
    );
    if (!existing) {
      return res.status(404).json({ error: "项目不存在" });
    }

    await runQuery("DELETE FROM projects WHERE id = ?", [projectId]);
    res.json({ message: "删除成功" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "删除项目失败" });
  }
});

export default router;
