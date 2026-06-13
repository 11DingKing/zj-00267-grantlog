import request from "supertest";
import app from "../src/app";
import { initDatabase } from "../src/database";
import { clearDatabase } from "./setup";

const REQUIRED_EXECUTION_RATE = 0.85;

beforeAll(async () => {
  process.env.GRANTLOG_DB_NAME = "grantlog_test.db";
  await initDatabase();
  await clearDatabase();
});

afterEach(async () => {
  await clearDatabase();
});

afterAll(async () => {
  const { db } = await import("../src/database");
  await new Promise<void>((resolve, reject) => {
    db.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
});

describe("完整业务流程测试", () => {
  test("建项目-拆课题-分预算-报销-结题 全流程", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-全流程验证",
      funding_source: "国家自然科学基金",
      principal_investigator: "张教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 500000,
    });
    expect(projectRes.status).toBe(201);
    expect(projectRes.body.name).toBe("测试项目-全流程验证");
    expect(projectRes.body.total_budget).toBe(500000);
    expect(projectRes.body.status).toBe("in_research");
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题一：核心算法研究",
        researcher: "李博士",
        research_content: "研究深度学习算法优化",
        phase_goals: "完成算法原型设计与性能测试",
        budgets: [
          { category: "设备", budget_amount: 200000 },
          { category: "材料", budget_amount: 100000 },
          { category: "测试化验", budget_amount: 80000 },
          { category: "劳务", budget_amount: 120000 },
        ],
      });
    expect(topicRes.status).toBe(201);
    expect(topicRes.body.name).toBe("课题一：核心算法研究");
    expect(topicRes.body.total_budget).toBe(500000);
    expect(topicRes.body.budgets.length).toBe(4);
    expect(topicRes.body.goals_completed).toBe(0);
    const topicId = topicRes.body.id;

    const deviceBudget = topicRes.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(deviceBudget.budget_amount).toBe(200000);
    expect(deviceBudget.spent).toBe(0);
    expect(deviceBudget.remaining).toBe(200000);
    expect(deviceBudget.execution_rate).toBe(0);

    const projectDetailRes = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectDetailRes.status).toBe(200);
    expect(projectDetailRes.body.allocated_budget).toBe(500000);
    expect(projectDetailRes.body.total_spent).toBe(0);
    expect(projectDetailRes.body.budget_execution_rate).toBe(0);

    const expense1Res = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 80000,
      description: "采购GPU服务器一台",
      expense_date: "2024-03-15",
    });
    expect(expense1Res.status).toBe(201);
    expect(expense1Res.body.amount).toBe(80000);
    expect(expense1Res.body.category).toBe("设备");

    const topicAfterExpense1 = await request(app).get(`/api/topics/${topicId}`);
    const deviceAfter1 = topicAfterExpense1.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(deviceAfter1.spent).toBe(80000);
    expect(deviceAfter1.remaining).toBe(120000);
    expect(deviceAfter1.execution_rate).toBe(0.4);

    const expense2Res = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 110000,
      description: "采购网络设备",
      expense_date: "2024-04-20",
    });
    expect(expense2Res.status).toBe(201);

    const topicAfterExpense2 = await request(app).get(`/api/topics/${topicId}`);
    const deviceAfter2 = topicAfterExpense2.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(deviceAfter2.spent).toBe(190000);
    expect(deviceAfter2.remaining).toBe(10000);
    expect(deviceAfter2.execution_rate).toBe(0.95);

    const overrunRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 10001,
      description: "超出预算的报销",
      expense_date: "2024-05-01",
    });
    expect(overrunRes.status).toBe(400);
    expect(overrunRes.body.error).toBe("报销金额超出预算");
    expect(overrunRes.body.details.remaining).toBe(10000);
    expect(overrunRes.body.details.overrun).toBe(1);

    const topicAfterOverrun = await request(app).get(`/api/topics/${topicId}`);
    const deviceAfterOverrun = topicAfterOverrun.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(deviceAfterOverrun.spent).toBe(190000);

    const exactRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 10000,
      description: "刚好花完设备预算",
      expense_date: "2024-05-10",
    });
    expect(exactRes.status).toBe(201);

    const topicAfterExact = await request(app).get(`/api/topics/${topicId}`);
    const deviceAfterExact = topicAfterExact.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(deviceAfterExact.spent).toBe(200000);
    expect(deviceAfterExact.remaining).toBe(0);
    expect(deviceAfterExact.execution_rate).toBe(1);

    const materialExpenseRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 70000,
      description: "实验材料费",
      expense_date: "2024-06-01",
    });
    expect(materialExpenseRes.status).toBe(201);

    const testExpenseRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "测试化验",
      amount: 60000,
      description: "测试化验费",
      expense_date: "2024-07-01",
    });
    expect(testExpenseRes.status).toBe(201);

    const laborExpenseRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: 100000,
      description: "研究生劳务费",
      expense_date: "2024-08-01",
    });
    expect(laborExpenseRes.status).toBe(201);

    const projectBeforeGoals = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectBeforeGoals.body.budget_execution_rate).toBeGreaterThan(
      REQUIRED_EXECUTION_RATE,
    );

    const submitNoGoalsRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitNoGoalsRes.status).toBe(400);
    expect(submitNoGoalsRes.body.error).toBe("存在未完成阶段目标的课题");
    expect(submitNoGoalsRes.body.incomplete_topics.length).toBe(1);
    expect(submitNoGoalsRes.body.incomplete_topics[0].id).toBe(topicId);

    const projectAfterFailedSubmit = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectAfterFailedSubmit.body.status).toBe("in_research");

    const markGoalsRes = await request(app).post(
      `/api/topics/${topicId}/mark-goals-complete`,
    );
    expect(markGoalsRes.status).toBe(200);
    expect(markGoalsRes.body.goals_completed).toBe(1);

    const submitRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.status).toBe("pending_review");

    const approveRes = await request(app).post(
      `/api/projects/${projectId}/approve-completion`,
    );
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe("completed");
  });

  test("边界条件：执行率差一点点不让结题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-执行率边界",
      funding_source: "省部级基金",
      principal_investigator: "王教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "赵研究员",
        research_content: "基础研究",
        phase_goals: "完成初步实验",
        budgets: [{ category: "设备", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    const belowRateAmount = Math.floor(100000 * REQUIRED_EXECUTION_RATE) - 1;
    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: belowRateAmount,
      description: "部分支出",
      expense_date: "2024-06-01",
    });

    const projectDetail = await request(app).get(`/api/projects/${projectId}`);
    expect(projectDetail.body.budget_execution_rate).toBeLessThan(
      REQUIRED_EXECUTION_RATE,
    );

    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);

    const submitRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitRes.status).toBe(400);
    expect(submitRes.body.error).toContain("经费执行率不足");

    const projectAfter = await request(app).get(`/api/projects/${projectId}`);
    expect(projectAfter.body.status).toBe("in_research");
  });

  test("边界条件：报销金额刚好等于科目预算余额", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-刚好花完",
      funding_source: "横向课题",
      principal_investigator: "刘教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 50000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题B",
        researcher: "陈博士",
        research_content: "应用研究",
        phase_goals: "完成原型",
        budgets: [{ category: "材料", budget_amount: 30000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 10000,
      description: "第一批材料",
      expense_date: "2024-03-01",
    });

    const exactRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 20000,
      description: "第二批材料，刚好花完",
      expense_date: "2024-04-01",
    });
    expect(exactRes.status).toBe(201);

    const topicAfter = await request(app).get(`/api/topics/${topicId}`);
    const materialBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(materialBudget.spent).toBe(30000);
    expect(materialBudget.remaining).toBe(0);
    expect(materialBudget.execution_rate).toBe(1);
  });

  test("边界条件：超出预算1分钱也必须被拦下", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-超支拦截",
      funding_source: "校级基金",
      principal_investigator: "周教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 10000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题C",
        researcher: "吴博士",
        research_content: "探索研究",
        phase_goals: "完成调研",
        budgets: [{ category: "测试化验", budget_amount: 5000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "测试化验",
      amount: 5000,
      description: "全额测试费",
      expense_date: "2024-05-01",
    });

    const overrunRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "测试化验",
      amount: 0.01,
      description: "超出一分钱",
      expense_date: "2024-05-02",
    });
    expect(overrunRes.status).toBe(400);
    expect(overrunRes.body.error).toBe("报销金额超出预算");
    expect(overrunRes.body.details.overrun).toBeCloseTo(0.01, 10);

    const topicAfter = await request(app).get(`/api/topics/${topicId}`);
    const testBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "测试化验",
    );
    expect(testBudget.spent).toBe(5000);
  });

  test("边界条件：没有课题的项目不能结题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-空课题",
      funding_source: "其他",
      principal_investigator: "孙教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const submitRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitRes.status).toBe(400);
    expect(submitRes.body.error).toBe("项目下没有课题，无法提交结题");

    const projectAfter = await request(app).get(`/api/projects/${projectId}`);
    expect(projectAfter.body.status).toBe("in_research");
  });

  test("边界条件：已结题的项目不能再报销", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-已结题",
      funding_source: "国家重点研发",
      principal_investigator: "钱教授",
      start_year: 2023,
      end_year: 2024,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "结题课题",
        researcher: "郑博士",
        research_content: "研究内容",
        phase_goals: "全部完成",
        budgets: [{ category: "劳务", budget_amount: 200000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: 180000,
      description: "劳务支出",
      expense_date: "2024-10-01",
    });

    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);
    await request(app).post(`/api/projects/${projectId}/submit-review`);
    await request(app).post(`/api/projects/${projectId}/approve-completion`);

    const completedProject = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(completedProject.body.status).toBe("completed");

    const expenseAfterCompleteRes = await request(app)
      .post("/api/expenses")
      .send({
        topic_id: topicId,
        category: "劳务",
        amount: 5000,
        description: "结题后还想报销",
        expense_date: "2024-12-01",
      });
    expect(expenseAfterCompleteRes.status).toBe(400);
    expect(expenseAfterCompleteRes.body.error).toBe(
      "只能在在研项目下添加报销记录",
    );
  });

  test("预算占用累加正确性验证", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-预算累加",
      funding_source: "市科委",
      principal_investigator: "冯教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 500000,
    });
    const projectId = projectRes.body.id;

    const topic1Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题1",
        researcher: "研究员甲",
        research_content: "内容A",
        phase_goals: "目标A",
        budgets: [
          { category: "设备", budget_amount: 100000 },
          { category: "材料", budget_amount: 50000 },
        ],
      });
    const topic1Id = topic1Res.body.id;

    const topic2Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题2",
        researcher: "研究员乙",
        research_content: "内容B",
        phase_goals: "目标B",
        budgets: [
          { category: "设备", budget_amount: 80000 },
          { category: "测试化验", budget_amount: 70000 },
        ],
      });

    const projectAfterTopics = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectAfterTopics.body.allocated_budget).toBe(300000);
    expect(projectAfterTopics.body.topics.length).toBe(2);

    await request(app).post("/api/expenses").send({
      topic_id: topic1Id,
      category: "设备",
      amount: 30000,
      description: "设备1",
      expense_date: "2024-02-01",
    });
    await request(app).post("/api/expenses").send({
      topic_id: topic1Id,
      category: "设备",
      amount: 20000,
      description: "设备2",
      expense_date: "2024-03-01",
    });

    const topic1After = await request(app).get(`/api/topics/${topic1Id}`);
    const topic1Device = topic1After.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(topic1Device.spent).toBe(50000);
    expect(topic1Device.remaining).toBe(50000);
    expect(topic1Device.execution_rate).toBe(0.5);

    const projectAfterExpenses = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectAfterExpenses.body.total_spent).toBe(50000);
    expect(projectAfterExpenses.body.budget_execution_rate).toBe(0.1);
  });

  test("边界条件：课题预算总额不能超过项目剩余可用经费", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-课题预算超限",
      funding_source: "国家级基金",
      principal_investigator: "卫教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topic1Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题1",
        researcher: "研究员A",
        research_content: "内容A",
        phase_goals: "目标A",
        budgets: [{ category: "设备", budget_amount: 150000 }],
      });
    expect(topic1Res.status).toBe(201);

    const topic2Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题2",
        researcher: "研究员B",
        research_content: "内容B",
        phase_goals: "目标B",
        budgets: [{ category: "材料", budget_amount: 60000 }],
      });
    expect(topic2Res.status).toBe(400);
    expect(topic2Res.body.error).toBe("课题预算总额超过项目剩余可用经费");
    expect(topic2Res.body.details.remaining_budget).toBe(50000);
    expect(topic2Res.body.details.overrun).toBe(10000);

    const projectAfter = await request(app).get(`/api/projects/${projectId}`);
    expect(projectAfter.body.topics.length).toBe(1);
    expect(projectAfter.body.allocated_budget).toBe(150000);
  });

  test("边界条件：阶段目标重复标记已完成应被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-重复标记目标",
      funding_source: "横向课题",
      principal_investigator: "蒋教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "沈博士",
        research_content: "研究内容",
        phase_goals: "阶段目标",
        budgets: [{ category: "劳务", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    const mark1Res = await request(app).post(
      `/api/topics/${topicId}/mark-goals-complete`,
    );
    expect(mark1Res.status).toBe(200);
    expect(mark1Res.body.goals_completed).toBe(1);

    const mark2Res = await request(app).post(
      `/api/topics/${topicId}/mark-goals-complete`,
    );
    expect(mark2Res.status).toBe(400);
    expect(mark2Res.body.error).toBe("阶段目标已经标记为完成");

    const unmarkRes = await request(app).post(
      `/api/topics/${topicId}/mark-goals-incomplete`,
    );
    expect(unmarkRes.status).toBe(200);
    expect(unmarkRes.body.goals_completed).toBe(0);

    const unmark2Res = await request(app).post(
      `/api/topics/${topicId}/mark-goals-incomplete`,
    );
    expect(unmark2Res.status).toBe(400);
    expect(unmark2Res.body.error).toBe("阶段目标已经是未完成状态");
  });

  test("边界条件：课题预算调整不能低于已支出金额", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-预算调整低于支出",
      funding_source: "校级基金",
      principal_investigator: "韩教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 300000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "杨博士",
        research_content: "应用研究",
        phase_goals: "完成原型",
        budgets: [{ category: "材料", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 60000,
      description: "材料支出",
      expense_date: "2024-05-01",
    });

    const adjustRes = await request(app)
      .put(`/api/topics/${topicId}/budgets`)
      .send({
        budgets: [{ category: "材料", budget_amount: 50000 }],
      });
    expect(adjustRes.status).toBe(400);
    expect(adjustRes.body.error).toContain("不能将预算调整为");
    expect(adjustRes.body.error).toContain("低于已支出金额");

    const validAdjustRes = await request(app)
      .put(`/api/topics/${topicId}/budgets`)
      .send({
        budgets: [{ category: "材料", budget_amount: 80000 }],
      });
    expect(validAdjustRes.status).toBe(200);
    const materialBudget = validAdjustRes.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(materialBudget.budget_amount).toBe(80000);
    expect(materialBudget.spent).toBe(60000);
    expect(materialBudget.remaining).toBe(20000);
  });

  test("边界条件：课题预算调整后总额不能超过项目总经费", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-预算调整超项目总经费",
      funding_source: "省部级基金",
      principal_investigator: "朱教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topic1Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题1",
        researcher: "研究员甲",
        research_content: "内容1",
        phase_goals: "目标1",
        budgets: [{ category: "设备", budget_amount: 100000 }],
      });

    const topic2Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题2",
        researcher: "研究员乙",
        research_content: "内容2",
        phase_goals: "目标2",
        budgets: [{ category: "材料", budget_amount: 50000 }],
      });
    const topic2Id = topic2Res.body.id;

    const adjustRes = await request(app)
      .put(`/api/topics/${topic2Id}/budgets`)
      .send({
        budgets: [{ category: "材料", budget_amount: 120000 }],
      });
    expect(adjustRes.status).toBe(400);
    expect(adjustRes.body.error).toBe("调整后课题预算总额超过项目总经费");
    expect(adjustRes.body.details.overrun).toBe(20000);

    const projectAfter = await request(app).get(`/api/projects/${projectId}`);
    expect(projectAfter.body.allocated_budget).toBe(150000);
  });

  test("边界条件：项目编辑总预算不能低于已分配的课题预算", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-编辑总预算低于已分配",
      funding_source: "市科委",
      principal_investigator: "秦教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 500000,
    });
    const projectId = projectRes.body.id;

    await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "研究员A",
        research_content: "内容A",
        phase_goals: "目标A",
        budgets: [{ category: "设备", budget_amount: 200000 }],
      });

    const editRes = await request(app).put(`/api/projects/${projectId}`).send({
      total_budget: 150000,
    });
    expect(editRes.status).toBe(400);
    expect(editRes.body.error).toContain("不能低于已分配给课题的预算总额");
    expect(editRes.body.details.allocated_budget).toBe(200000);
    expect(editRes.body.details.requested_total_budget).toBe(150000);

    const validEditRes = await request(app)
      .put(`/api/projects/${projectId}`)
      .send({
        total_budget: 300000,
      });
    expect(validEditRes.status).toBe(200);
    expect(validEditRes.body.total_budget).toBe(300000);
  });

  test("边界条件：已结题项目不能删除报销记录", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-已结题删报销",
      funding_source: "国家重点研发",
      principal_investigator: "尤教授",
      start_year: 2023,
      end_year: 2024,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "结题课题",
        researcher: "许博士",
        research_content: "研究内容",
        phase_goals: "全部完成",
        budgets: [{ category: "劳务", budget_amount: 200000 }],
      });
    const topicId = topicRes.body.id;

    const expenseRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: 180000,
      description: "劳务支出",
      expense_date: "2024-10-01",
    });
    const expenseId = expenseRes.body.id;

    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);
    await request(app).post(`/api/projects/${projectId}/submit-review`);
    await request(app).post(`/api/projects/${projectId}/approve-completion`);

    const deleteRes = await request(app).delete(`/api/expenses/${expenseId}`);
    expect(deleteRes.status).toBe(400);
    expect(deleteRes.body.error).toBe("只能删除在研项目的报销记录");

    const topicAfter = await request(app).get(`/api/topics/${topicId}`);
    const laborBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "劳务",
    );
    expect(laborBudget.spent).toBe(180000);
  });

  test("预算调剂：创建调剂-调剂金额不平衡被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-调剂不平衡",
      funding_source: "横向课题",
      principal_investigator: "何教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 300000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "吕博士",
        research_content: "基础研究",
        phase_goals: "完成实验",
        budgets: [
          { category: "设备", budget_amount: 150000 },
          { category: "材料", budget_amount: 150000 },
        ],
      });
    const topicId = topicRes.body.id;

    const unbalancedRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "不平衡调剂测试",
        applicant: "测试员",
        items: [
          {
            topic_id: topicId,
            category: "设备",
            direction: "decrease",
            amount: 50000,
          },
          {
            topic_id: topicId,
            category: "材料",
            direction: "increase",
            amount: 30000,
          },
        ],
      });
    expect(unbalancedRes.status).toBe(400);
    expect(unbalancedRes.body.error).toBe(
      "调剂金额不平衡，调减总额必须等于调增总额",
    );
    expect(unbalancedRes.body.details.decrease_total).toBe(50000);
    expect(unbalancedRes.body.details.increase_total).toBe(30000);
  });

  test("预算调剂：创建调剂-调减后预算低于已支出被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-调剂低于支出",
      funding_source: "校级基金",
      principal_investigator: "施教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 300000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "张博士",
        research_content: "应用研究",
        phase_goals: "完成原型",
        budgets: [
          { category: "设备", budget_amount: 150000 },
          { category: "材料", budget_amount: 150000 },
        ],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 100000,
      description: "设备采购",
      expense_date: "2024-06-01",
    });

    const invalidAdjustRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "调减过多",
        applicant: "测试员",
        items: [
          {
            topic_id: topicId,
            category: "设备",
            direction: "decrease",
            amount: 80000,
          },
          {
            topic_id: topicId,
            category: "材料",
            direction: "increase",
            amount: 80000,
          },
        ],
      });
    expect(invalidAdjustRes.status).toBe(400);
    expect(invalidAdjustRes.body.error).toContain("不足以覆盖已支出金额");

    const validAdjustRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "正常调剂",
        applicant: "测试员",
        items: [
          {
            topic_id: topicId,
            category: "设备",
            direction: "decrease",
            amount: 30000,
          },
          {
            topic_id: topicId,
            category: "材料",
            direction: "increase",
            amount: 30000,
          },
        ],
      });
    expect(validAdjustRes.status).toBe(201);
    expect(validAdjustRes.body.status).toBe("pending");
    expect(validAdjustRes.body.items.length).toBe(2);
    const adjustmentId = validAdjustRes.body.id;

    const approveRes = await request(app).post(
      `/api/adjustments/${adjustmentId}/approve`,
    );
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe("approved");

    const topicAfter = await request(app).get(`/api/topics/${topicId}`);
    const deviceBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    const materialBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(deviceBudget.budget_amount).toBe(120000);
    expect(materialBudget.budget_amount).toBe(180000);
    expect(deviceBudget.spent).toBe(100000);
    expect(deviceBudget.remaining).toBe(20000);
  });

  test("预算调剂：驳回调剂不改变预算", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-调剂驳回",
      funding_source: "省部级基金",
      principal_investigator: "孔教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "曹博士",
        research_content: "研究内容",
        phase_goals: "完成研究",
        budgets: [
          { category: "设备", budget_amount: 100000 },
          { category: "劳务", budget_amount: 100000 },
        ],
      });
    const topicId = topicRes.body.id;

    const adjustRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "待驳回调剂",
        applicant: "测试员",
        items: [
          {
            topic_id: topicId,
            category: "设备",
            direction: "decrease",
            amount: 50000,
          },
          {
            topic_id: topicId,
            category: "劳务",
            direction: "increase",
            amount: 50000,
          },
        ],
      });
    const adjustmentId = adjustRes.body.id;

    const rejectRes = await request(app)
      .post(`/api/adjustments/${adjustmentId}/reject`)
      .send({ reject_reason: "不合理" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status).toBe("rejected");

    const topicAfter = await request(app).get(`/api/topics/${topicId}`);
    const deviceBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    const laborBudget = topicAfter.body.budgets.find(
      (b: any) => b.category === "劳务",
    );
    expect(deviceBudget.budget_amount).toBe(100000);
    expect(laborBudget.budget_amount).toBe(100000);

    const reApproveRes = await request(app).post(
      `/api/adjustments/${adjustmentId}/approve`,
    );
    expect(reApproveRes.status).toBe(400);
    expect(reApproveRes.body.error).toContain("只有待审批状态才能审批");
  });

  test("边界条件：报销时不存在的预算科目应被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-无预算科目报销",
      funding_source: "横向课题",
      principal_investigator: "严教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "华博士",
        research_content: "研究内容",
        phase_goals: "目标",
        budgets: [{ category: "设备", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    const noBudgetRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 5000,
      description: "无预算的材料支出",
      expense_date: "2024-07-01",
    });
    expect(noBudgetRes.status).toBe(400);
    expect(noBudgetRes.body.error).toBe("该课题下没有材料科目的预算");
  });

  test("边界条件：只有在研项目才能添加课题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-已完成加课题",
      funding_source: "国家重点研发",
      principal_investigator: "金教授",
      start_year: 2023,
      end_year: 2024,
      total_budget: 200000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "魏博士",
        research_content: "研究内容",
        phase_goals: "全部完成",
        budgets: [{ category: "劳务", budget_amount: 200000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: 180000,
      description: "劳务支出",
      expense_date: "2024-10-01",
    });
    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);
    await request(app).post(`/api/projects/${projectId}/submit-review`);
    await request(app).post(`/api/projects/${projectId}/approve-completion`);

    const addTopicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题B-后加",
        researcher: "研究员",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [{ category: "设备", budget_amount: 10000 }],
      });
    expect(addTopicRes.status).toBe(400);
    expect(addTopicRes.body.error).toBe("只能在在研项目下添加课题");
  });

  test("边界条件：结题待审状态不能重复提交结题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-重复提交结题",
      funding_source: "国家级基金",
      principal_investigator: "陶教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "姜博士",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [{ category: "设备", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 90000,
      description: "设备支出",
      expense_date: "2024-08-01",
    });
    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);

    const submit1Res = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submit1Res.status).toBe(200);
    expect(submit1Res.body.status).toBe("pending_review");

    const submit2Res = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submit2Res.status).toBe(400);
    expect(submit2Res.body.error).toBe("只有在研项目才能提交结题待审");
  });

  test("边界条件：只有待审状态的项目才能批准结题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-直接批准结题",
      funding_source: "横向课题",
      principal_investigator: "戚教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const approveFromResearchRes = await request(app).post(
      `/api/projects/${projectId}/approve-completion`,
    );
    expect(approveFromResearchRes.status).toBe(400);
    expect(approveFromResearchRes.body.error).toBe(
      "只有结题待审的项目才能批准结题",
    );

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "谢博士",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [{ category: "设备", budget_amount: 100000 }],
      });
    const topicId = topicRes.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "设备",
      amount: 90000,
      description: "设备支出",
      expense_date: "2024-09-01",
    });
    await request(app).post(`/api/topics/${topicId}/mark-goals-complete`);
    await request(app).post(`/api/projects/${projectId}/submit-review`);
    await request(app).post(`/api/projects/${projectId}/approve-completion`);

    const approveFromCompletedRes = await request(app).post(
      `/api/projects/${projectId}/approve-completion`,
    );
    expect(approveFromCompletedRes.status).toBe(400);
    expect(approveFromCompletedRes.body.error).toBe(
      "只有结题待审的项目才能批准结题",
    );
  });

  test("删除报销后预算正确释放", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-删除报销释放预算",
      funding_source: "校级基金",
      principal_investigator: "邹教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 80000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "喻博士",
        research_content: "研究内容",
        phase_goals: "阶段目标",
        budgets: [{ category: "材料", budget_amount: 80000 }],
      });
    const topicId = topicRes.body.id;

    const expense1Res = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 30000,
      description: "第一批材料",
      expense_date: "2024-03-01",
    });
    expect(expense1Res.status).toBe(201);
    const expense1Id = expense1Res.body.id;

    const expense2Res = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 25000,
      description: "第二批材料",
      expense_date: "2024-04-01",
    });
    expect(expense2Res.status).toBe(201);

    const topicBeforeDelete = await request(app).get(`/api/topics/${topicId}`);
    const materialBefore = topicBeforeDelete.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(materialBefore.spent).toBe(55000);
    expect(materialBefore.remaining).toBe(25000);
    expect(materialBefore.execution_rate).toBe(55000 / 80000);

    const projectBeforeDelete = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectBeforeDelete.body.total_spent).toBe(55000);
    expect(projectBeforeDelete.body.budget_execution_rate).toBe(55000 / 80000);

    const deleteRes = await request(app).delete(`/api/expenses/${expense1Id}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.message).toBe("删除成功");

    const topicAfterDelete = await request(app).get(`/api/topics/${topicId}`);
    const materialAfter = topicAfterDelete.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(materialAfter.spent).toBe(25000);
    expect(materialAfter.remaining).toBe(55000);
    expect(materialAfter.execution_rate).toBe(25000 / 80000);

    const projectAfterDelete = await request(app).get(
      `/api/projects/${projectId}`,
    );
    expect(projectAfterDelete.body.total_spent).toBe(25000);
    expect(projectAfterDelete.body.budget_execution_rate).toBe(25000 / 80000);

    const reAddRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "材料",
      amount: 50000,
      description: "重新报销",
      expense_date: "2024-05-01",
    });
    expect(reAddRes.status).toBe(201);

    const topicAfterReAdd = await request(app).get(`/api/topics/${topicId}`);
    const materialReAdd = topicAfterReAdd.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(materialReAdd.spent).toBe(75000);
    expect(materialReAdd.remaining).toBe(5000);
  });

  test("边界条件：删除不存在的报销应返回404", async () => {
    const deleteRes = await request(app).delete("/api/expenses/99999");
    expect(deleteRes.status).toBe(404);
    expect(deleteRes.body.error).toBe("报销记录不存在");
  });

  test("边界条件：报销金额为零被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-零金额报销",
      funding_source: "横向课题",
      principal_investigator: "柏教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 50000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "水博士",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [{ category: "劳务", budget_amount: 50000 }],
      });
    const topicId = topicRes.body.id;

    const zeroRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: 0,
      description: "零元报销",
      expense_date: "2024-06-01",
    });
    expect(zeroRes.status).toBe(400);
    expect(zeroRes.body.error).toBe("报销金额必须大于0");

    const negativeRes = await request(app).post("/api/expenses").send({
      topic_id: topicId,
      category: "劳务",
      amount: -100,
      description: "负金额报销",
      expense_date: "2024-06-01",
    });
    expect(negativeRes.status).toBe(400);
  });

  test("统计接口：按资助来源统计", async () => {
    await request(app).post("/api/projects").send({
      name: "项目A-国自然",
      funding_source: "国家自然科学基金",
      principal_investigator: "窦教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 200000,
    });

    await request(app).post("/api/projects").send({
      name: "项目B-国自然",
      funding_source: "国家自然科学基金",
      principal_investigator: "章教授",
      start_year: 2023,
      end_year: 2025,
      total_budget: 300000,
    });

    await request(app).post("/api/projects").send({
      name: "项目C-省部级",
      funding_source: "省部级基金",
      principal_investigator: "云教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });

    const statsRes = await request(app).get("/api/stats/by-funding-source");
    expect(statsRes.status).toBe(200);
    expect(Array.isArray(statsRes.body)).toBe(true);

    const nsfc = statsRes.body.find(
      (s: any) => s.funding_source === "国家自然科学基金",
    );
    expect(nsfc).toBeDefined();
    expect(nsfc.in_research_count).toBe(2);
    expect(nsfc.completed_count).toBe(0);
    expect(nsfc.total_budget).toBe(500000);
    expect(nsfc.total_spent).toBe(0);
    expect(nsfc.avg_execution_rate).toBe(0);

    const provincial = statsRes.body.find(
      (s: any) => s.funding_source === "省部级基金",
    );
    expect(provincial).toBeDefined();
    expect(provincial.in_research_count).toBe(1);
    expect(provincial.total_budget).toBe(100000);
  });

  test("统计接口：按负责人统计", async () => {
    await request(app).post("/api/projects").send({
      name: "项目1",
      funding_source: "国家级基金",
      principal_investigator: "苏教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 150000,
    });

    await request(app).post("/api/projects").send({
      name: "项目2",
      funding_source: "省部级基金",
      principal_investigator: "苏教授",
      start_year: 2023,
      end_year: 2025,
      total_budget: 80000,
    });

    await request(app).post("/api/projects").send({
      name: "项目3",
      funding_source: "横向课题",
      principal_investigator: "潘教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 60000,
    });

    const statsRes = await request(app).get("/api/stats/by-pi");
    expect(statsRes.status).toBe(200);
    expect(Array.isArray(statsRes.body)).toBe(true);

    const suProf = statsRes.body.find(
      (s: any) => s.principal_investigator === "苏教授",
    );
    expect(suProf).toBeDefined();
    expect(suProf.in_research_count).toBe(2);
    expect(suProf.total_budget).toBe(230000);
    expect(suProf.total_spent).toBe(0);

    const panProf = statsRes.body.find(
      (s: any) => s.principal_investigator === "潘教授",
    );
    expect(panProf).toBeDefined();
    expect(panProf.in_research_count).toBe(1);
    expect(panProf.total_budget).toBe(60000);
  });

  test("统计接口：概览统计", async () => {
    await request(app).post("/api/projects").send({
      name: "概览项目1",
      funding_source: "国家级基金",
      principal_investigator: "葛教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 100000,
    });

    await request(app).post("/api/projects").send({
      name: "概览项目2",
      funding_source: "省部级基金",
      principal_investigator: "奚教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 50000,
    });

    const overviewRes = await request(app).get("/api/stats/overview");
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.projects).toBeDefined();
    expect(overviewRes.body.projects.total_projects).toBe(2);
    expect(overviewRes.body.projects.in_research_count).toBe(2);
    expect(overviewRes.body.projects.pending_review_count).toBe(0);
    expect(overviewRes.body.projects.completed_count).toBe(0);
    expect(overviewRes.body.projects.total_budget).toBe(150000);
    expect(overviewRes.body.total_spent).toBe(0);
    expect(overviewRes.body.overall_execution_rate).toBe(0);
    expect(Array.isArray(overviewRes.body.by_category)).toBe(true);
  });

  test("多课题项目结题：所有课题目标都完成才能结题", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-多课题结题",
      funding_source: "国家重点研发",
      principal_investigator: "范教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 250000,
    });
    const projectId = projectRes.body.id;

    const topic1Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题一",
        researcher: "彭博士",
        research_content: "内容一",
        phase_goals: "目标一",
        budgets: [{ category: "设备", budget_amount: 150000 }],
      });
    const topic1Id = topic1Res.body.id;

    const topic2Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题二",
        researcher: "鲁博士",
        research_content: "内容二",
        phase_goals: "目标二",
        budgets: [{ category: "材料", budget_amount: 100000 }],
      });
    const topic2Id = topic2Res.body.id;

    await request(app).post("/api/expenses").send({
      topic_id: topic1Id,
      category: "设备",
      amount: 130000,
      description: "设备支出",
      expense_date: "2024-06-01",
    });
    await request(app).post("/api/expenses").send({
      topic_id: topic2Id,
      category: "材料",
      amount: 90000,
      description: "材料支出",
      expense_date: "2024-06-15",
    });

    const projectDetail = await request(app).get(`/api/projects/${projectId}`);
    expect(projectDetail.body.budget_execution_rate).toBeGreaterThan(
      REQUIRED_EXECUTION_RATE,
    );
    expect(projectDetail.body.total_spent).toBe(220000);
    expect(projectDetail.body.allocated_budget).toBe(250000);

    const submitNoGoalsRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitNoGoalsRes.status).toBe(400);
    expect(submitNoGoalsRes.body.error).toBe("存在未完成阶段目标的课题");
    expect(submitNoGoalsRes.body.incomplete_topics.length).toBe(2);

    await request(app).post(`/api/topics/${topic1Id}/mark-goals-complete`);

    const submitOneGoalRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitOneGoalRes.status).toBe(400);
    expect(submitOneGoalRes.body.incomplete_topics.length).toBe(1);
    expect(submitOneGoalRes.body.incomplete_topics[0].id).toBe(topic2Id);

    await request(app).post(`/api/topics/${topic2Id}/mark-goals-complete`);

    const submitAllGoalsRes = await request(app).post(
      `/api/projects/${projectId}/submit-review`,
    );
    expect(submitAllGoalsRes.status).toBe(200);
    expect(submitAllGoalsRes.body.status).toBe("pending_review");
  });

  test("边界条件：项目总预算为零的情况", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-零预算",
      funding_source: "其他",
      principal_investigator: "韦教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 0,
    });
    expect(projectRes.status).toBe(201);
    expect(projectRes.body.total_budget).toBe(0);
    const projectId = projectRes.body.id;

    const projectDetail = await request(app).get(`/api/projects/${projectId}`);
    expect(projectDetail.body.budget_execution_rate).toBe(0);
    expect(projectDetail.body.allocated_budget).toBe(0);

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "昌博士",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [{ category: "设备", budget_amount: 0 }],
      });
    expect(topicRes.status).toBe(201);
    expect(topicRes.body.total_budget).toBe(0);
  });

  test("预算调剂：跨课题调剂验证", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-跨课题调剂",
      funding_source: "国家级基金",
      principal_investigator: "马教授",
      start_year: 2024,
      end_year: 2026,
      total_budget: 300000,
    });
    const projectId = projectRes.body.id;

    const topic1Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题1",
        researcher: "研究员甲",
        research_content: "内容1",
        phase_goals: "目标1",
        budgets: [{ category: "设备", budget_amount: 150000 }],
      });
    const topic1Id = topic1Res.body.id;

    const topic2Res = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题2",
        researcher: "研究员乙",
        research_content: "内容2",
        phase_goals: "目标2",
        budgets: [{ category: "材料", budget_amount: 100000 }],
      });
    const topic2Id = topic2Res.body.id;

    const adjustRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "跨课题调剂测试",
        applicant: "测试员",
        items: [
          {
            topic_id: topic1Id,
            category: "设备",
            direction: "decrease",
            amount: 30000,
          },
          {
            topic_id: topic2Id,
            category: "材料",
            direction: "increase",
            amount: 30000,
          },
        ],
      });
    expect(adjustRes.status).toBe(201);
    const adjustmentId = adjustRes.body.id;

    const approveRes = await request(app).post(
      `/api/adjustments/${adjustmentId}/approve`,
    );
    expect(approveRes.status).toBe(200);

    const topic1After = await request(app).get(`/api/topics/${topic1Id}`);
    const topic1Device = topic1After.body.budgets.find(
      (b: any) => b.category === "设备",
    );
    expect(topic1Device.budget_amount).toBe(120000);

    const topic2After = await request(app).get(`/api/topics/${topic2Id}`);
    const topic2Material = topic2After.body.budgets.find(
      (b: any) => b.category === "材料",
    );
    expect(topic2Material.budget_amount).toBe(130000);

    const projectAfter = await request(app).get(`/api/projects/${projectId}`);
    expect(projectAfter.body.allocated_budget).toBe(250000);
  });

  test("边界条件：调剂金额为零被拦截", async () => {
    const projectRes = await request(app).post("/api/projects").send({
      name: "测试项目-零调剂",
      funding_source: "横向课题",
      principal_investigator: "苗教授",
      start_year: 2024,
      end_year: 2025,
      total_budget: 100000,
    });
    const projectId = projectRes.body.id;

    const topicRes = await request(app)
      .post("/api/topics")
      .send({
        project_id: projectId,
        name: "课题A",
        researcher: "凤博士",
        research_content: "内容",
        phase_goals: "目标",
        budgets: [
          { category: "设备", budget_amount: 50000 },
          { category: "材料", budget_amount: 50000 },
        ],
      });
    const topicId = topicRes.body.id;

    const zeroAdjustRes = await request(app)
      .post("/api/adjustments")
      .send({
        reason: "零金额调剂",
        applicant: "测试员",
        items: [
          {
            topic_id: topicId,
            category: "设备",
            direction: "decrease",
            amount: 0,
          },
          {
            topic_id: topicId,
            category: "材料",
            direction: "increase",
            amount: 0,
          },
        ],
      });
    expect(zeroAdjustRes.status).toBe(400);
    expect(zeroAdjustRes.body.error).toBe("调剂金额不能为零");
  });
});
