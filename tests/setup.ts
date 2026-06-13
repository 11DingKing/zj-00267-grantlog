import { db, initDatabase } from "../src/database";

export const clearDatabase = async (): Promise<void> => {
  const tables = [
    "expenses",
    "budget_adjustment_items",
    "budget_adjustments",
    "budgets",
    "topics",
    "projects",
  ];
  for (const table of tables) {
    await new Promise<void>((resolve, reject) => {
      db.run(`DELETE FROM ${table}`, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
};

export const closeDatabase = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

export const setupTestDB = async (): Promise<void> => {
  await initDatabase();
  await clearDatabase();
};
