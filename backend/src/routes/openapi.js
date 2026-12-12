import { selection, confirmation } from "../services/cleanup.js";
import { z } from "zod";
import { requirementsSchema } from "./jobs.js";
import { weightsSchema } from "../ranking/score.js";
const json = (schema) => ({ content: { "application/json": { schema } } });
const object = { type: "object" };
const error = {
  description: "Structured error",
  ...json({
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string" },
          message: { type: "string" },
          fields: { type: "array", items: object },
        },
      },
    },
  }),
};
const paths = {};
function operation(
  path,
  method,
  summary,
  { body, status = 200, response = object, publicRoute = false } = {},
) {
  const parameters = [...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: {
      type: "string",
      ...(name === "decision"
        ? { enum: ["approve", "decline"] }
        : { format: "uuid" }),
    },
  }));
  if (
    method === "get" &&
    [
      "/jobs",
      "/resumes",
      "/runs",
      "/candidates",
      "/approvals",
      "/audit-logs",
    ].includes(path)
  )
    parameters.push(
      {
        name: "limit",
        in: "query",
        schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      {
        name: "offset",
        in: "query",
        schema: { type: "integer", minimum: 0, default: 0 },
      },
    );
  paths[`/api/v1${path}`] ??= {};
  paths[`/api/v1${path}`][method] = {
    summary,
    operationId: method + path.replace(/[^a-zA-Z]/g, "_"),
    security: publicRoute
      ? []
      : [{ cookieAuth: [], ...(method === "get" ? {} : { csrfToken: [] }) }],
    parameters,
    ...(body ? { requestBody: { required: true, ...json(body) } } : {}),
    responses: {
      [status]: {
        description:
          status === 202
            ? "Accepted; poll status endpoint"
            : status === 204
              ? "Completed without response body"
              : "Successful response",
        ...(status === 204 ? {} : json(response)),
      },
      400: error,
      401: error,
      403: error,
      404: error,
      409: error,
      422: error,
      500: error,
    },
  };
}
operation("/auth/login", "post", "Create an authenticated eight-hour session", {
  publicRoute: true,
  body: {
    type: "object",
    required: ["email", "password"],
    additionalProperties: false,
    properties: {
      email: { type: "string", format: "email" },
      password: { type: "string", maxLength: 72 },
    },
  },
});
operation(
  "/auth/me",
  "get",
  "Return current user and session-bound CSRF token",
);
operation("/auth/logout", "post", "Revoke current session", { status: 204 });
const jobProperties = {
  title: { type: "string", minLength: 2, maxLength: 200 },
  description: { type: "string", minLength: 20, maxLength: 30000 },
  requirements: z.toJSONSchema(requirementsSchema),
  weights: z.toJSONSchema(weightsSchema),
  reviewed: { type: "boolean" },
};
operation("/jobs", "get", "List workspace jobs");
operation("/jobs", "post", "Create job", {
  status: 201,
  body: {
    type: "object",
    required: ["title", "description"],
    properties: jobProperties,
    additionalProperties: false,
  },
});
operation("/jobs/{id}", "get", "Get workspace job");
operation("/jobs/{id}", "patch", "Update job with optimistic version check", {
  body: {
    type: "object",
    required: ["version"],
    properties: { ...jobProperties, version: { type: "integer", minimum: 1 } },
    additionalProperties: false,
  },
});
operation("/jobs/{id}", "delete", "Archive job", { status: 204 });
operation("/jobs/{id}/runs", "post", "Queue ranking of reviewed job", {
  status: 202,
});
operation(
  "/jobs/{id}/extract",
  "post",
  "Queue draft requirement extraction; human review is reset",
  {
    status: 202,
    body: {
      type: "object",
      required: ["version"],
      properties: { version: { type: "integer", minimum: 1 } },
    },
  },
);
operation(
  "/resumes/upload",
  "post",
  "Queue up to ten validated PDF/DOCX resumes",
  { status: 202 },
);
paths["/api/v1/resumes/upload"].post.requestBody = {
  required: true,
  content: {
    "multipart/form-data": {
      schema: {
        type: "object",
        required: ["resumes"],
        properties: {
          resumes: {
            type: "array",
            maxItems: 10,
            items: { type: "string", format: "binary" },
          },
        },
      },
    },
  },
};
for (const path of [
  "/resumes",
  "/resumes/{id}",
  "/candidates",
  "/candidates/{id}",
  "/runs",
  "/runs/{id}",
  "/runs/{id}/traces",
  "/runs/{id}/rankings",
  "/approvals",
  "/audit-logs",
  "/privacy/tasks",
  "/models",
  "/dashboard",
  "/evaluations/latest",
])
  operation(path, "get", `Read ${path}`);
paths["/api/v1/jobs/{id}/runs"].post.requestBody = {
  required: false,
  ...json({
    type: "object",
    additionalProperties: false,
    properties: {
      resume_ids: {
        type: "array",
        items: { type: "string", format: "uuid" },
        minItems: 1,
        maxItems: 5000,
        uniqueItems: true,
        description:
          "Ready resumes in this workspace. Omit for all ready resumes.",
      },
      version: { type: "integer", minimum: 1 },
    },
  }),
};
operation(
  "/runs/{id}/rankings/{candidateId}/report",
  "get",
  "Download the match explanation for a ranked resume",
);
paths["/api/v1/runs/{id}/rankings/{candidateId}/report"].get.responses[200] = {
  description: "Word document with scores and evidence",
  content: {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
      schema: { type: "string", format: "binary" },
    },
  },
};
operation("/resumes/{id}/file", "get", "Download authorized original document");
paths["/api/v1/resumes/{id}/file"].get.responses[200] = {
  description: "Original PDF or DOCX attachment",
  content: {
    "application/octet-stream": {
      schema: { type: "string", format: "binary" },
    },
  },
};
operation("/resumes/{id}/retry", "post", "Retry failed ingestion", {
  status: 202,
});
operation(
  "/runs/{id}/retry",
  "post",
  "Retry failed ranking within attempt budget",
  { status: 202 },
);
operation(
  "/candidates/{id}",
  "delete",
  "Exclude candidate immediately and queue physical erasure",
  { status: 202 },
);
operation(
  "/approvals",
  "post",
  "Propose a human decision for a published candidate",
  {
    status: 201,
    body: {
      type: "object",
      required: ["run_id", "candidate_id", "action", "reason"],
      additionalProperties: false,
      properties: {
        run_id: { type: "string", format: "uuid" },
        candidate_id: { type: "string", format: "uuid" },
        action: { enum: ["shortlist", "reject", "offer"] },
        reason: { type: "string", minLength: 5, maxLength: 2000 },
      },
    },
  },
);
operation(
  "/approvals/{id}/{decision}",
  "post",
  "Reviewer-only immutable approval or decline with audit",
  {
    body: {
      type: "object",
      required: ["reason"],
      additionalProperties: false,
      properties: { reason: { type: "string", minLength: 5, maxLength: 2000 } },
    },
  },
);
operation(
  "/cleanup/preview",
  "post",
  "Preview selected jobs, rankings, candidate files and pending proposals",
  { body: z.toJSONSchema(selection, { io: "input" }) },
);
operation(
  "/cleanup",
  "post",
  "Delete the previewed selection and queue file and vector erasure",
  { body: z.toJSONSchema(confirmation, { io: "input" }) },
);
export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Meridian Agentic ATS API",
    version: "0.1.0",
    description:
      "Local workspace-scoped API. Every mutation requires the configured Origin. Authenticated mutations also require the session CSRF token. Resume and workflow operations return task/run status for polling. Generic response objects are documented by runtime examples; full response schemas remain a documentation gate.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      cookieAuth: { type: "apiKey", in: "cookie", name: "ats_session" },
      csrfToken: { type: "apiKey", in: "header", name: "X-CSRF-Token" },
    },
  },
  paths,
};
