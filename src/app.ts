import express, { Request, Response } from "express";
import cors from "cors";
import { initDatabase } from "./database";
import projectsRouter from "./routes/projects";
import topicsRouter from "./routes/topics";
import expensesRouter from "./routes/expenses";
import statsRouter from "./routes/stats";
import adjustmentsRouter from "./routes/adjustments";

const app = express();
const PORT = parseInt(process.env.PORT || "3000", 10);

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

export async function startServer(port: number = PORT): Promise<void> {
  try {
    await initDatabase();
    console.log("数据库初始化完成");

    app.listen(port, () => {
      console.log(`\n🚀 科研项目管理后端服务已启动`);
      console.log(`📍 服务地址: http://localhost:${port}`);
      console.log(`📊 健康检查: http://localhost:${port}/api/health`);
    });
  } catch (err) {
    console.error("启动失败:", err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

export default app;
