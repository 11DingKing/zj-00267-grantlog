import sqlite3 from "sqlite3";
import { resolve } from "path";

const dbPath = resolve(
  __dirname,
  "..",
  process.env.GRANTLOG_DB_NAME || "grantlog.db",
);

export const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error("数据库连接失败:", err.message);
  } else {
    console.log("数据库连接成功");
  }
});

export const initDatabase = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        funding_source TEXT NOT NULL,
        principal_investigator TEXT NOT NULL,
        start_year INTEGER NOT NULL,
        end_year INTEGER NOT NULL,
        total_budget REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'in_research',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS topics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        researcher TEXT NOT NULL,
        research_content TEXT NOT NULL,
        phase_goals TEXT NOT NULL,
        goals_completed INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS budgets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        topic_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        budget_amount REAL NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        topic_id INTEGER NOT NULL,
        budget_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        description TEXT,
        expense_date DATE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE,
        FOREIGN KEY (budget_id) REFERENCES budgets(id) ON DELETE CASCADE
      )`);

      db.run(
        `CREATE INDEX IF NOT EXISTS idx_topics_project_id ON topics(project_id)`,
      );
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_budgets_topic_id ON budgets(topic_id)`,
      );
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_expenses_topic_id ON expenses(topic_id)`,
      );
      db.run(`CREATE TABLE IF NOT EXISTS budget_adjustments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        applicant TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS budget_adjustment_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        adjustment_id INTEGER NOT NULL,
        topic_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        direction TEXT NOT NULL,
        amount REAL NOT NULL,
        budget_before REAL NOT NULL DEFAULT 0,
        budget_after REAL NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (adjustment_id) REFERENCES budget_adjustments(id) ON DELETE CASCADE,
        FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
      )`);

      db.run(
        `CREATE INDEX IF NOT EXISTS idx_expenses_budget_id ON expenses(budget_id)`,
      );
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_adjustment_items_adjustment_id ON budget_adjustment_items(adjustment_id)`,
      );
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_adjustment_items_topic_id ON budget_adjustment_items(topic_id)`,
        (err) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });
  });
};

export const runQuery = <T>(sql: string, params: any[] = []): Promise<T> => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this as T);
    });
  });
};

export const getQuery = <T>(
  sql: string,
  params: any[] = [],
): Promise<T | undefined> => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row as T);
    });
  });
};

export const allQuery = <T>(sql: string, params: any[] = []): Promise<T[]> => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows as T[]);
    });
  });
};

export const beginTransaction = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.run("BEGIN IMMEDIATE", (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export const commitTransaction = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.run("COMMIT", (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export const rollbackTransaction = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.run("ROLLBACK", (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export const runInTransaction = async <T>(
  fn: () => Promise<T>,
): Promise<T> => {
  await beginTransaction();
  try {
    const result = await fn();
    await commitTransaction();
    return result;
  } catch (err) {
    await rollbackTransaction();
    throw err;
  }
};
