import express, { Request, Response } from "express";
import cors from "cors";
import { initDatabase } from "./database";
import projectsRouter from "./routes/projects";
import topicsRouter from "./routes/topics";
import expensesRouter from "./routes/expenses";
import statsRouter from "./routes/stats";
import adjustmentsRouter from "./routes/adjustments";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/api/health", (req: Request, res: Response) => {
  res.json({ status: "ok", message: "科研项目管理后端服务运行正常" });
});

app.use("/api/projects", projectsRouter);
app.use("/api/topics", topicsRouter);
app.use("/api/expenses", expensesRouter);
app.use("/api/stats", statsRouter);
app.use("/api/adjustments", adjustmentsRouter);

app.use((err: Error, req: Request, res: Response, next: any) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务器内部错误" });
});

app.use((req: Request, res: Response) => {
  res.status(404).json({ error: "接口不存在" });
});

async function start() {
  try {
    await initDatabase();
    console.log("数据库初始化完成");

    app.listen(PORT, () => {
      console.log(`\n🚀 科研项目管理后端服务已启动`);
      console.log(`📍 服务地址: http://localhost:${PORT}`);
      console.log(`📊 健康检查: http://localhost:${PORT}/api/health`);
      console.log(`\n📋 API 文档:`);
      console.log(`  项目管理:   GET|POST|PUT|DELETE /api/projects`);
      console.log(`              POST /api/projects/:id/submit-review`);
      console.log(`              POST /api/projects/:id/approve-completion`);
      console.log(`  课题管理:   GET|POST|PUT|DELETE /api/topics`);
      console.log(`              POST /api/topics/:id/mark-goals-complete`);
      console.log(`              POST /api/topics/:id/mark-goals-incomplete`);
      console.log(`              PUT  /api/topics/:id/budgets`);
      console.log(`  报销管理:   GET|POST|DELETE /api/expenses`);
      console.log(`  预算调剂:   GET|POST /api/adjustments`);
      console.log(`              GET  /api/adjustments/:id`);
      console.log(`              POST /api/adjustments/:id/approve`);
      console.log(`              POST /api/adjustments/:id/reject`);
      console.log(`  统计分析:   GET /api/stats/overview`);
      console.log(`              GET /api/stats/by-funding-source`);
      console.log(`              GET /api/stats/by-pi`);
    });
  } catch (err) {
    console.error("启动失败:", err);
    process.exit(1);
  }
}

start();
