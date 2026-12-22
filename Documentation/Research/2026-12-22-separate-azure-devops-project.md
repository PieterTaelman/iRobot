# 2026-12-22 — Separate Azure DevOps project

Replaces the pipeline decision in [2026-12-22 — Hosting on the NAS with Docker](2026-12-22-hosting-nas-docker.md). Its
other decisions stay the same.

## Decision

IRobot-Build and IRobot-Release live in their own Azure DevOps project, `IRobot-Project`, with their own environment
`irobot-prod`. Nothing for IRobot goes into the StockPilot project.

## Consequences

- An environment and its agent belong to one project, so the NAS runs a second agent in its own folder.
- The two products share no pipelines, permissions or environments in Azure DevOps.
