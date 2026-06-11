import { Router, Request, Response } from 'express';
import { allQuery } from '../database';
import { StatsByFundingSource, StatsByPI } from '../types';

const router = Router();

router.get('/by-funding-source', async (req: Request, res: Response) => {
  try {
    const sql = `
      SELECT
        p.funding_source,
        SUM(CASE WHEN p.status = 'in_research' THEN 1 ELSE 0 END) as in_research_count,
        SUM(CASE WHEN p.status = 'completed' THEN 1 ELSE 0 END) as completed_count,
        COALESCE(SUM(p.total_budget), 0) as total_budget,
        COALESCE(SUM((
          SELECT COALESCE(SUM(e.amount), 0)
          FROM expenses e
          INNER JOIN topics t ON e.topic_id = t.id
          WHERE t.project_id = p.id
        )), 0) as total_spent
      FROM projects p
      GROUP BY p.funding_source
      ORDER BY total_budget DESC
    `;

    const results = await allQuery<any>(sql);

    const stats: StatsByFundingSource[] = results.map(r => ({
      funding_source: r.funding_source,
      in_research_count: r.in_research_count,
      completed_count: r.completed_count,
      total_budget: r.total_budget,
      total_spent: r.total_spent,
      avg_execution_rate: r.total_budget > 0 ? r.total_spent / r.total_budget : 0
    }));

    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '按资助来源统计失败' });
  }
});

router.get('/by-pi', async (req: Request, res: Response) => {
  try {
    const sql = `
      SELECT
        p.principal_investigator,
        SUM(CASE WHEN p.status = 'in_research' THEN 1 ELSE 0 END) as in_research_count,
        SUM(CASE WHEN p.status = 'completed' THEN 1 ELSE 0 END) as completed_count,
        COALESCE(SUM(p.total_budget), 0) as total_budget,
        COALESCE(SUM((
          SELECT COALESCE(SUM(e.amount), 0)
          FROM expenses e
          INNER JOIN topics t ON e.topic_id = t.id
          WHERE t.project_id = p.id
        )), 0) as total_spent
      FROM projects p
      GROUP BY p.principal_investigator
      ORDER BY total_budget DESC
    `;

    const results = await allQuery<any>(sql);

    const stats: StatsByPI[] = results.map(r => ({
      principal_investigator: r.principal_investigator,
      in_research_count: r.in_research_count,
      completed_count: r.completed_count,
      total_budget: r.total_budget,
      total_spent: r.total_spent,
      avg_execution_rate: r.total_budget > 0 ? r.total_spent / r.total_budget : 0
    }));

    res.json(stats);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '按负责人统计失败' });
  }
});

router.get('/overview', async (req: Request, res: Response) => {
  try {
    const sql = `
      SELECT
        COUNT(*) as total_projects,
        SUM(CASE WHEN status = 'in_research' THEN 1 ELSE 0 END) as in_research_count,
        SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END) as pending_review_count,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count,
        COALESCE(SUM(total_budget), 0) as total_budget
      FROM projects
    `;

    const projectStats = await allQuery<any>(sql);

    const budgetSql = `
      SELECT
        e.category,
        COALESCE(SUM(e.amount), 0) as total_spent
      FROM expenses e
      GROUP BY e.category
    `;

    const categoryStats = await allQuery<any>(budgetSql);

    const totalSpent = categoryStats.reduce((sum, c) => sum + c.total_spent, 0);

    res.json({
      projects: projectStats[0],
      total_spent: totalSpent,
      overall_execution_rate: projectStats[0].total_budget > 0
        ? totalSpent / projectStats[0].total_budget
        : 0,
      by_category: categoryStats
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '获取概览统计失败' });
  }
});

export default router;
