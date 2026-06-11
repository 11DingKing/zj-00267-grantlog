import { Router, Request, Response } from 'express';
import { runQuery, getQuery, allQuery } from '../database';
import {
  Project,
  ProjectDetail,
  TopicDetail,
  BudgetWithSpent,
  CreateProjectRequest,
  ProjectStatus
} from '../types';

const router = Router();

const REQUIRED_EXECUTION_RATE = 0.85;

const getProjectWithDetails = async (projectId: number): Promise<ProjectDetail | undefined> => {
  const project = await getQuery<Project>(
    'SELECT * FROM projects WHERE id = ?',
    [projectId]
  );
  if (!project) return undefined;

  const topics = await allQuery<any>(
    `SELECT t.*,
      (SELECT COALESCE(SUM(b.budget_amount), 0) FROM budgets b WHERE b.topic_id = t.id) as total_budget,
      (SELECT COALESCE(SUM(e.amount), 0) FROM expenses e WHERE e.topic_id = t.id) as total_spent
     FROM topics t WHERE t.project_id = ?`,
    [projectId]
  );

  const topicsWithDetails: TopicDetail[] = await Promise.all(
    topics.map(async (topic) => {
      const budgets = await allQuery<any>(
        `SELECT b.*,
          COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.budget_id = b.id), 0) as spent
         FROM budgets b WHERE b.topic_id = ?`,
        [topic.id]
      );

      const budgetsWithSpent: BudgetWithSpent[] = budgets.map(b => ({
        ...b,
        remaining: b.budget_amount - b.spent,
        execution_rate: b.budget_amount > 0 ? b.spent / b.budget_amount : 0
      }));

      return {
        ...topic,
        budgets: budgetsWithSpent,
        budget_execution_rate: topic.total_budget > 0 ? topic.total_spent / topic.total_budget : 0
      };
    })
  );

  const totalSpent = topicsWithDetails.reduce((sum, t) => sum + t.total_spent, 0);

  return {
    ...project,
    topics: topicsWithDetails,
    total_spent: totalSpent,
    budget_execution_rate: project.total_budget > 0 ? totalSpent / project.total_budget : 0
  };
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const { status, funding_source, principal_investigator } = req.query;

    let sql = 'SELECT * FROM projects WHERE 1=1';
    const params: any[] = [];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (funding_source) {
      sql += ' AND funding_source = ?';
      params.push(funding_source);
    }
    if (principal_investigator) {
      sql += ' AND principal_investigator = ?';
      params.push(principal_investigator);
    }

    sql += ' ORDER BY created_at DESC';

    const projects = await allQuery<Project>(sql, params);
    res.json(projects);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '获取项目列表失败' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const project = await getProjectWithDetails(parseInt(req.params.id));
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '获取项目详情失败' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, funding_source, principal_investigator, start_year, end_year } = req.body as CreateProjectRequest;

    if (!name || !funding_source || !principal_investigator || !start_year || !end_year) {
      return res.status(400).json({ error: '缺少必要参数' });
    }

    if (start_year > end_year) {
      return res.status(400).json({ error: '起始年份不能大于结束年份' });
    }

    const result = await runQuery<any>(
      `INSERT INTO projects (name, funding_source, principal_investigator, start_year, end_year)
       VALUES (?, ?, ?, ?, ?)`,
      [name, funding_source, principal_investigator, start_year, end_year]
    );

    const project = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [result.lastID]);
    res.status(201).json(project);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '创建项目失败' });
  }
});

router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { name, funding_source, principal_investigator, start_year, end_year } = req.body as CreateProjectRequest;
    const projectId = parseInt(req.params.id);

    const existing = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!existing) {
      return res.status(404).json({ error: '项目不存在' });
    }

    if (start_year && end_year && start_year > end_year) {
      return res.status(400).json({ error: '起始年份不能大于结束年份' });
    }

    await runQuery(
      `UPDATE projects SET
        name = COALESCE(?, name),
        funding_source = COALESCE(?, funding_source),
        principal_investigator = COALESCE(?, principal_investigator),
        start_year = COALESCE(?, start_year),
        end_year = COALESCE(?, end_year),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [name, funding_source, principal_investigator, start_year, end_year, projectId]
    );

    const project = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [projectId]);
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '更新项目失败' });
  }
});

router.post('/:id/submit-review', async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);
    const project = await getProjectWithDetails(projectId);

    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    if (project.status !== 'in_research') {
      return res.status(400).json({ error: '只有在研项目才能提交结题待审' });
    }

    if (project.topics.length === 0) {
      return res.status(400).json({ error: '项目下没有课题，无法提交结题' });
    }

    const incompleteTopics = project.topics.filter(t => t.goals_completed === 0);
    if (incompleteTopics.length > 0) {
      return res.status(400).json({
        error: '存在未完成阶段目标的课题',
        incomplete_topics: incompleteTopics.map(t => ({ id: t.id, name: t.name }))
      });
    }

    if (project.budget_execution_rate < REQUIRED_EXECUTION_RATE) {
      return res.status(400).json({
        error: `经费执行率不足${(REQUIRED_EXECUTION_RATE * 100).toFixed(0)}%，当前为${(project.budget_execution_rate * 100).toFixed(2)}%`
      });
    }

    await runQuery(
      'UPDATE projects SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['pending_review', projectId]
    );

    const updatedProject = await getProjectWithDetails(projectId);
    res.json(updatedProject);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '提交结题待审失败' });
  }
});

router.post('/:id/approve-completion', async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);
    const project = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [projectId]);

    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    if (project.status !== 'pending_review') {
      return res.status(400).json({ error: '只有结题待审的项目才能批准结题' });
    }

    await runQuery(
      'UPDATE projects SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['completed', projectId]
    );

    const updatedProject = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [projectId]);
    res.json(updatedProject);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '批准结题失败' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const projectId = parseInt(req.params.id);
    const existing = await getQuery<Project>('SELECT * FROM projects WHERE id = ?', [projectId]);
    if (!existing) {
      return res.status(404).json({ error: '项目不存在' });
    }

    await runQuery('DELETE FROM projects WHERE id = ?', [projectId]);
    res.json({ message: '删除成功' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '删除项目失败' });
  }
});

export default router;
