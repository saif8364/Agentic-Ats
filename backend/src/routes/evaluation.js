import { Router } from "express";
import { readFile } from "node:fs/promises";
import { HttpError } from "../middleware/errors.js";
export function evaluationRoutes() {
  const router = Router();
  router.get("/latest", async (req, res) => {
    try {
      const [retrieval, parsing, performance] = await Promise.all(
        ["latest", "parsing", "performance"].map((name) =>
          readFile(`evaluation/results/${name}.json`, "utf8").then(JSON.parse),
        ),
      );
      res.json({
        id: "synthetic-development",
        retrieval,
        parsing,
        performance,
      });
    } catch (error) {
      if (error.code === "ENOENT")
        throw new HttpError(
          404,
          "NO_EVALUATION",
          "No evaluation report has been generated",
        );
      throw error;
    }
  });
  return router;
}
