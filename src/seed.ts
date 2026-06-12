import { initDatabase, runQuery, getQuery, db } from "./database";

interface SeedProject {
  name: string;
  funding_source: string;
  principal_investigator: string;
  start_year: number;
  end_year: number;
  status: string;
  topics: SeedTopic[];
}

interface SeedTopic {
  name: string;
  researcher: string;
  research_content: string;
  phase_goals: string;
  goals_completed: number;
  budgets: { category: string; budget_amount: number }[];
  expenses: {
    category: string;
    amount: number;
    description: string;
    expense_date: string;
  }[];
}

const seedData: SeedProject[] = [
  {
    name: "基于深度学习的医学影像智能诊断系统研究",
    funding_source: "国家自然科学基金-面上项目",
    principal_investigator: "张教授",
    start_year: 2023,
    end_year: 2026,
    status: "in_research",
    topics: [
      {
        name: "医学影像数据预处理与增强技术",
        researcher: "李博士",
        research_content:
          "研究医学影像的去噪、配准、分割等预处理技术，以及针对小样本数据的增强方法",
        phase_goals:
          "1. 完成3种医学影像去噪算法的对比研究；2. 提出1种新的小样本数据增强方法；3. 发表SCI论文1篇",
        goals_completed: 1,
        budgets: [
          { category: "设备", budget_amount: 150000 },
          { category: "材料", budget_amount: 50000 },
          { category: "测试化验", budget_amount: 80000 },
          { category: "劳务", budget_amount: 120000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 85000,
            description: "购买高性能GPU工作站",
            expense_date: "2023-06-15",
          },
          {
            category: "材料",
            amount: 28000,
            description: "购买数据存储介质和耗材",
            expense_date: "2023-07-20",
          },
          {
            category: "测试化验",
            amount: 45000,
            description: "数据集标注服务费用",
            expense_date: "2023-09-10",
          },
          {
            category: "劳务",
            amount: 72000,
            description: "研究生助研津贴",
            expense_date: "2024-01-15",
          },
        ],
      },
      {
        name: "深度学习模型优化与轻量化研究",
        researcher: "王博士",
        research_content:
          "研究针对医学影像的深度学习模型结构优化、知识蒸馏、量化压缩等轻量化技术",
        phase_goals:
          "1. 提出2种模型轻量化方法；2. 在3种医学影像任务上验证有效性；3. 发表SCI论文2篇；4. 申请发明专利1项",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 200000 },
          { category: "材料", budget_amount: 30000 },
          { category: "测试化验", budget_amount: 100000 },
          { category: "劳务", budget_amount: 150000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 120000,
            description: "购买服务器和计算资源",
            expense_date: "2023-08-05",
          },
          {
            category: "测试化验",
            amount: 65000,
            description: "模型训练与测试计算费用",
            expense_date: "2023-11-20",
          },
          {
            category: "劳务",
            amount: 90000,
            description: "研究生助研津贴",
            expense_date: "2024-02-01",
          },
        ],
      },
      {
        name: "智能诊断系统集成与临床验证",
        researcher: "赵博士",
        research_content:
          "集成前面研究成果，构建完整的智能诊断系统，并在合作医院进行临床验证",
        phase_goals:
          "1. 完成智能诊断系统原型开发；2. 完成至少2家医院的临床验证；3. 形成临床验证报告；4. 申请软件著作权1项",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 100000 },
          { category: "材料", budget_amount: 80000 },
          { category: "测试化验", budget_amount: 150000 },
          { category: "劳务", budget_amount: 180000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 65000,
            description: "购买系统部署硬件",
            expense_date: "2024-03-10",
          },
          {
            category: "材料",
            amount: 42000,
            description: "临床验证相关材料",
            expense_date: "2024-04-15",
          },
          {
            category: "测试化验",
            amount: 88000,
            description: "临床测试与评估费用",
            expense_date: "2024-05-20",
          },
        ],
      },
    ],
  },
  {
    name: "新型二维材料的可控制备与光电性能研究",
    funding_source: "国家自然科学基金-青年项目",
    principal_investigator: "刘教授",
    start_year: 2024,
    end_year: 2026,
    status: "in_research",
    topics: [
      {
        name: "二维材料的可控制备方法研究",
        researcher: "陈博士",
        research_content:
          "研究化学气相沉积法制备高质量二维过渡金属硫化物的生长条件与参数优化",
        phase_goals:
          "1. 建立稳定的二维材料制备工艺；2. 实现原子级厚度的可控生长；3. 发表SCI论文2篇",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 300000 },
          { category: "材料", budget_amount: 150000 },
          { category: "测试化验", budget_amount: 100000 },
          { category: "劳务", budget_amount: 80000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 180000,
            description: "CVD生长系统配件升级",
            expense_date: "2024-02-20",
          },
          {
            category: "材料",
            amount: 95000,
            description: "购买高纯前驱体材料",
            expense_date: "2024-03-05",
          },
          {
            category: "测试化验",
            amount: 55000,
            description: "材料表征分析费用",
            expense_date: "2024-04-10",
          },
        ],
      },
      {
        name: "二维材料光电性能调控研究",
        researcher: "周博士",
        research_content: "研究缺陷、掺杂、异质结对二维材料光电性能的调控机制",
        phase_goals:
          "1. 阐明3种调控机制；2. 实现光电性能的有效调控；3. 发表SCI论文3篇；4. 申请发明专利1项",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 200000 },
          { category: "材料", budget_amount: 80000 },
          { category: "测试化验", budget_amount: 120000 },
          { category: "劳务", budget_amount: 100000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 120000,
            description: "光电测试系统搭建",
            expense_date: "2024-03-15",
          },
          {
            category: "测试化验",
            amount: 72000,
            description: "光电性能测试与分析",
            expense_date: "2024-05-10",
          },
        ],
      },
    ],
  },
  {
    name: "城市交通拥堵的智能预测与疏导策略研究",
    funding_source: "国家重点研发计划子课题",
    principal_investigator: "王教授",
    start_year: 2023,
    end_year: 2025,
    status: "in_research",
    topics: [
      {
        name: "多源交通数据融合与特征提取",
        researcher: "孙博士",
        research_content:
          "研究多源交通数据（卡口、浮动车、手机信令等）的融合方法与关键特征提取技术",
        phase_goals:
          "1. 建立多源数据融合框架；2. 提取有效的交通状态特征；3. 发表SCI/ EI论文2篇",
        goals_completed: 1,
        budgets: [
          { category: "设备", budget_amount: 120000 },
          { category: "材料", budget_amount: 60000 },
          { category: "测试化验", budget_amount: 90000 },
          { category: "劳务", budget_amount: 110000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 72000,
            description: "数据采集与处理设备",
            expense_date: "2023-09-10",
          },
          {
            category: "材料",
            amount: 38000,
            description: "数据授权与购买",
            expense_date: "2023-10-15",
          },
          {
            category: "测试化验",
            amount: 58000,
            description: "数据清洗与标注费用",
            expense_date: "2023-12-01",
          },
          {
            category: "劳务",
            amount: 66000,
            description: "研究生助研津贴",
            expense_date: "2024-01-20",
          },
        ],
      },
      {
        name: "交通拥堵智能预测模型",
        researcher: "钱博士",
        research_content: "研究基于深度学习的短时和中长期交通拥堵预测模型",
        phase_goals:
          "1. 提出2种拥堵预测模型；2. 预测准确率达到85%以上；3. 发表SCI/EI论文3篇",
        goals_completed: 1,
        budgets: [
          { category: "设备", budget_amount: 180000 },
          { category: "材料", budget_amount: 40000 },
          { category: "测试化验", budget_amount: 110000 },
          { category: "劳务", budget_amount: 130000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 108000,
            description: "计算服务器集群",
            expense_date: "2023-10-20",
          },
          {
            category: "测试化验",
            amount: 75000,
            description: "模型训练与测试",
            expense_date: "2024-01-10",
          },
          {
            category: "劳务",
            amount: 78000,
            description: "研究生助研津贴",
            expense_date: "2024-02-15",
          },
        ],
      },
      {
        name: "交通疏导策略优化与仿真验证",
        researcher: "吴博士",
        research_content: "研究基于强化学习的交通信号配时优化和动态疏导策略",
        phase_goals:
          "1. 提出2种疏导策略优化方法；2. 完成仿真平台搭建与验证；3. 发表SCI/EI论文2篇；4. 形成策略建议报告",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 150000 },
          { category: "材料", budget_amount: 50000 },
          { category: "测试化验", budget_amount: 130000 },
          { category: "劳务", budget_amount: 140000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 90000,
            description: "交通仿真软件与硬件",
            expense_date: "2024-02-10",
          },
          {
            category: "测试化验",
            amount: 68000,
            description: "仿真实验与效果评估",
            expense_date: "2024-04-20",
          },
        ],
      },
    ],
  },
  {
    name: "面向老年痴呆早期筛查的脑电信号分析技术研究",
    funding_source: "国家自然科学基金-面上项目",
    principal_investigator: "张教授",
    start_year: 2022,
    end_year: 2025,
    status: "in_research",
    topics: [
      {
        name: "脑电信号采集与预处理技术",
        researcher: "郑博士",
        research_content:
          "研究便携式脑电信号采集方案和适用于老年人群的信号预处理算法",
        phase_goals:
          "1. 建立便携式脑电采集方案；2. 提出抗干扰预处理算法；3. 发表SCI论文1篇",
        goals_completed: 1,
        budgets: [
          { category: "设备", budget_amount: 250000 },
          { category: "材料", budget_amount: 60000 },
          { category: "测试化验", budget_amount: 80000 },
          { category: "劳务", budget_amount: 90000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 180000,
            description: "便携式脑电设备采购与改装",
            expense_date: "2022-08-15",
          },
          {
            category: "材料",
            amount: 42000,
            description: "电极耗材和导电膏",
            expense_date: "2022-09-20",
          },
          {
            category: "测试化验",
            amount: 58000,
            description: "信号质量测试与评估",
            expense_date: "2022-11-10",
          },
          {
            category: "劳务",
            amount: 72000,
            description: "研究生助研津贴",
            expense_date: "2023-01-15",
          },
        ],
      },
      {
        name: "认知障碍相关脑电特征提取",
        researcher: "冯博士",
        research_content:
          "研究与轻度认知障碍和早期老年痴呆相关的脑电生物标志物",
        phase_goals:
          "1. 识别3-5种相关脑电特征；2. 建立特征库；3. 发表SCI论文2篇",
        goals_completed: 1,
        budgets: [
          { category: "设备", budget_amount: 100000 },
          { category: "材料", budget_amount: 40000 },
          { category: "测试化验", budget_amount: 150000 },
          { category: "劳务", budget_amount: 100000 },
        ],
        expenses: [
          {
            category: "测试化验",
            amount: 120000,
            description: "临床数据采集与分析",
            expense_date: "2023-03-15",
          },
          {
            category: "劳务",
            amount: 80000,
            description: "研究生助研津贴",
            expense_date: "2023-06-01",
          },
        ],
      },
    ],
  },
  {
    name: "智慧农业物联网关键技术研究与示范",
    funding_source: "浙江省重点研发计划",
    principal_investigator: "刘教授",
    start_year: 2023,
    end_year: 2025,
    status: "in_research",
    topics: [
      {
        name: "低功耗农业物联网节点研发",
        researcher: "何博士",
        research_content: "研究适用于农田环境的低功耗、长续航物联网监测节点",
        phase_goals:
          "1. 研发3种监测节点；2. 续航时间达到1年以上；3. 申请发明专利2项",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 350000 },
          { category: "材料", budget_amount: 120000 },
          { category: "测试化验", budget_amount: 100000 },
          { category: "劳务", budget_amount: 120000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 210000,
            description: "物联网节点开发与测试设备",
            expense_date: "2023-07-10",
          },
          {
            category: "材料",
            amount: 78000,
            description: "传感器和电子元器件",
            expense_date: "2023-08-15",
          },
          {
            category: "测试化验",
            amount: 65000,
            description: "环境适应性测试",
            expense_date: "2023-10-20",
          },
        ],
      },
      {
        name: "农业大数据智能分析平台",
        researcher: "韩博士",
        research_content:
          "研究农业多源数据的存储、分析和可视化技术，构建智能分析平台",
        phase_goals:
          "1. 建立农业大数据平台；2. 实现5种以上智能分析模型；3. 发表论文2篇；4. 申请软件著作权2项",
        goals_completed: 0,
        budgets: [
          { category: "设备", budget_amount: 280000 },
          { category: "材料", budget_amount: 80000 },
          { category: "测试化验", budget_amount: 120000 },
          { category: "劳务", budget_amount: 150000 },
        ],
        expenses: [
          {
            category: "设备",
            amount: 196000,
            description: "服务器和存储设备",
            expense_date: "2023-09-05",
          },
          {
            category: "劳务",
            amount: 90000,
            description: "研究生助研津贴",
            expense_date: "2024-01-10",
          },
        ],
      },
    ],
  },
];

async function seed() {
  console.log("开始初始化数据库...");
  await initDatabase();
  console.log("数据库初始化完成");

  console.log("开始插入初始化数据...");

  for (const projectData of seedData) {
    console.log(`插入项目: ${projectData.name}`);

    const projectResult = await runQuery<any>(
      `INSERT INTO projects (name, funding_source, principal_investigator, start_year, end_year, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        projectData.name,
        projectData.funding_source,
        projectData.principal_investigator,
        projectData.start_year,
        projectData.end_year,
        projectData.status,
      ],
    );

    const projectId = projectResult.lastID;
    let projectTotalBudget = 0;

    for (const topicData of projectData.topics) {
      console.log(`  插入课题: ${topicData.name}`);

      const topicResult = await runQuery<any>(
        `INSERT INTO topics (project_id, name, researcher, research_content, phase_goals, goals_completed)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          projectId,
          topicData.name,
          topicData.researcher,
          topicData.research_content,
          topicData.phase_goals,
          topicData.goals_completed,
        ],
      );

      const topicId = topicResult.lastID;

      const budgetMap: Record<string, number> = {};
      for (const budgetData of topicData.budgets) {
        const budgetResult = await runQuery<any>(
          "INSERT INTO budgets (topic_id, category, budget_amount) VALUES (?, ?, ?)",
          [topicId, budgetData.category, budgetData.budget_amount],
        );
        budgetMap[budgetData.category] = budgetResult.lastID;
        projectTotalBudget += budgetData.budget_amount;
      }

      for (const expenseData of topicData.expenses) {
        const budgetId = budgetMap[expenseData.category];
        if (budgetId) {
          await runQuery(
            `INSERT INTO expenses (topic_id, budget_id, category, amount, description, expense_date)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              topicId,
              budgetId,
              expenseData.category,
              expenseData.amount,
              expenseData.description,
              expenseData.expense_date,
            ],
          );
        }
      }
    }

    await runQuery("UPDATE projects SET total_budget = ? WHERE id = ?", [
      projectTotalBudget,
      projectId,
    ]);
  }

  console.log("\n初始化数据插入完成！");
  console.log(`共插入 ${seedData.length} 个项目`);
  const topicCount = seedData.reduce((sum, p) => sum + p.topics.length, 0);
  console.log(`共插入 ${topicCount} 个课题`);

  console.log("\n插入预算调剂示例数据...");

  const adjustment1 = await runQuery<any>(
    `INSERT INTO budget_adjustments (reason, status, applicant) VALUES (?, ?, ?)`,
    ["课题2设备预算结余，调增课题1测试化验预算", "approved", "张教授"],
  );
  const adj1Id = adjustment1.lastID;

  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj1Id, 2, "设备", "decrease", 30000, 200000, 170000],
  );
  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj1Id, 1, "测试化验", "increase", 30000, 80000, 110000],
  );

  await runQuery(
    "UPDATE budgets SET budget_amount = 170000 WHERE topic_id = 2 AND category = ?",
    ["设备"],
  );
  await runQuery(
    "UPDATE budgets SET budget_amount = 110000 WHERE topic_id = 1 AND category = ?",
    ["测试化验"],
  );

  const adjustment2 = await runQuery<any>(
    `INSERT INTO budget_adjustments (reason, status, applicant) VALUES (?, ?, ?)`,
    ["课题1材料预算充足，调增课题3劳务预算", "pending", "张教授"],
  );
  const adj2Id = adjustment2.lastID;

  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj2Id, 1, "材料", "decrease", 15000, 50000, 35000],
  );
  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj2Id, 3, "劳务", "increase", 15000, 180000, 195000],
  );

  const adjustment3 = await runQuery<any>(
    `INSERT INTO budget_adjustments (reason, status, applicant) VALUES (?, ?, ?)`,
    ["课题2材料预算调减至课题2测试化验", "rejected", "刘教授"],
  );
  const adj3Id = adjustment3.lastID;

  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj3Id, 5, "材料", "decrease", 20000, 150000, 130000],
  );
  await runQuery(
    `INSERT INTO budget_adjustment_items (adjustment_id, topic_id, category, direction, amount, budget_before, budget_after) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [adj3Id, 5, "测试化验", "increase", 20000, 100000, 120000],
  );

  console.log("预算调剂示例数据插入完成");

  db.close();
}

seed().catch((err) => {
  console.error("初始化失败:", err);
  db.close();
  process.exit(1);
});
