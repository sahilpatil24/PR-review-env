# TaskBoard: PR Preview Environments

[![CI/CD](https://github.com/YOUR_USERNAME/taskboard/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR_USERNAME/taskboard/actions/workflows/ci.yml)

A NestJS + React + PostgreSQL task tracker, used as the cargo for a complete CI/CD platform.

**Every pull request gets its own live copy of the whole app** (frontend, backend and a fresh database) at its own URL. The environment is tested, scanned, deployed, smoke-tested and linked in a PR comment automatically, and it is destroyed, data included, when the PR closes. Merging to `main` updates a long-lived staging environment.

![Preview comment on a pull request](docs/images/pr-comment.png)

> Replace the images in `docs/images/` with your own screenshots: the PR comment, the Deployments panel, and a Grafana dashboard.

---

## Table of contents

- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository structure](#repository-structure)
- [Run it locally](#run-it-locally)
- [The application](#the-application)
- [CI/CD pipeline](#cicd-pipeline)
- [Preview environments in detail](#preview-environments-in-detail)
- [Server setup](#server-setup)
- [Jenkins](#jenkins)
- [Monitoring](#monitoring)
- [Security](#security)
- [Design decisions](#design-decisions)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)

---

## How it works

1. A developer opens or updates PR #12.
2. GitHub Actions lints and tests the backend (on Node 20 and 22, against a real Postgres) and builds the frontend.
3. Docker images are built once, tagged with the commit (`sha-abc1234`) and pushed to GitHub Container Registry.
4. Trivy scans the images for known vulnerabilities.
5. The workflow connects to the server over SSH and runs a deploy script that starts an isolated copy of the app named `pr-12`.
6. Traefik, the reverse proxy, detects the new containers from their Docker labels and routes `pr-12.<server-ip>.sslip.io` to them.
7. A smoke test checks that the URL answers and serves **the exact commit** that was just built. A bot comments the link on the PR.
8. New commits repeat steps 2 to 7 and update the same URL. If a deploy fails its health check, the script rolls back to the previous release.
9. When the PR is closed or merged, the environment is removed: containers, network, database volume and files.
10. Pushes to `main` run the same pipeline and deploy `staging.<server-ip>.sslip.io`.

## Architecture

```mermaid
flowchart LR
  Dev[Developer] -->|opens PR| GH[GitHub]
  GH --> TEST[Lint and test<br/>backend + Postgres, frontend build]
  TEST --> IMG[Build and push images<br/>GHCR, tagged by commit]
  IMG --> SCAN[Trivy scan]
  SCAN --> DEP[Deploy over SSH]
  DEP --> VPS

  subgraph VPS[Linux server]
    TR[Traefik reverse proxy]
    subgraph PR12[pr-12]
      W1[web nginx] --> A1[api NestJS] --> D1[(Postgres)]
    end
    subgraph PR15[pr-15]
      W2[web nginx] --> A2[api NestJS] --> D2[(Postgres)]
    end
    subgraph STG[staging]
      W3[web nginx] --> A3[api NestJS] --> D3[(Postgres)]
    end
    TR --> W1
    TR --> W2
    TR --> W3
    MON[Prometheus + Grafana]
  end

  Browser --> TR
  DEP --> SMOKE[Smoke test + PR comment]
  GH -->|PR closed| CLEAN[Cleanup workflow]
  CLEAN -->|compose down -v| VPS
```

Traffic path inside an environment: `browser → Traefik (port 80) → nginx → /api → NestJS → PostgreSQL`. Only the web container is reachable from the proxy. The API and database sit on a private per-environment network.

## Tech stack

| Area       | Technology                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Backend    | NestJS, TypeORM, PostgreSQL 16, JWT (Passport), class-validator, Terminus health checks         |
| Frontend   | React, Vite, served by nginx                                                                    |
| Containers | Docker (multi-stage builds), Docker Compose                                                     |
| CI/CD      | GitHub Actions (matrix builds, service containers, caching, environments, concurrency), Jenkins |
| Registry   | GitHub Container Registry (GHCR)                                                                |
| Server     | Ubuntu on a VPS, Traefik v3 reverse proxy, UFW firewall                                         |
| IaC        | Ansible                                                                                         |
| Monitoring | Prometheus, Grafana, node-exporter, cAdvisor                                                    |
| Security   | Trivy, Dependabot, branch protection, non-root containers, generated per-environment secrets    |

## Repository structure

```
taskboard/
├── backend/                      NestJS API (src/, test/, Dockerfile)
├── frontend/                     React app (src/, Dockerfile, nginx.conf)
├── docker-compose.yml            Full stack for local use
├── deploy/                       Runs on the server
│   ├── compose.preview.yml       One environment: web + api + db + Traefik labels
│   ├── preview-up.sh             Create or update an environment, with rollback
│   └── preview-down.sh           Destroy an environment and its data
├── .github/
│   ├── workflows/ci.yml          Test, build, push, scan, deploy
│   ├── workflows/preview-cleanup.yml
│   ├── actions/ssh-setup/        Reusable composite action
│   └── dependabot.yml
├── infra/
│   ├── ansible/                  Server provisioning playbook
│   ├── traefik/                  Reverse proxy stack
│   ├── jenkins/                  Jenkins stack
│   └── monitoring/               Prometheus, Grafana, exporters
├── Jenkinsfile                   The same pipeline in Jenkins
└── docs/                         Screenshots and guides
```

## Run it locally

### Full stack with Docker (recommended)

Requires Docker with Compose.

```bash
cp .env.example .env          # set JWT_SECRET
docker compose up --build
```

Open http://localhost:8080. Stop with `docker compose down` (add `-v` to delete the database).

### Development mode

Requires Node 20 or 22 and a Postgres instance.

```bash
# database
docker run -d --name taskboard-db \
  -e POSTGRES_USER=taskboard -e POSTGRES_PASSWORD=taskboard -e POSTGRES_DB=taskboard \
  -p 5432:5432 postgres:16-alpine

# backend
cd backend
cp .env.example .env
npm ci
npm run start:dev             # http://localhost:3000/api

# frontend (second terminal)
cd frontend
npm ci
npm run dev                   # http://localhost:5173, proxies /api to the backend
```

### Tests

```bash
cd backend
npm test                      # unit tests
npm run test:e2e              # end-to-end tests (needs the database above)
```

Before committing: `npm run format && npm run lint`.

## The application

TaskBoard is deliberately small. It exists to give the pipeline something realistic to ship: two services, a database, tests, health checks and a version endpoint.

Features: register and log in (JWT), create, update and delete your own tasks, cycle a task through `todo → doing → done`. The page footer shows the running environment and commit.

### API

All routes are prefixed with `/api`.

| Method | Path             | Auth | Description                                               |
| ------ | ---------------- | ---- | --------------------------------------------------------- |
| POST   | `/auth/register` | no   | Create an account, returns `{ accessToken }`              |
| POST   | `/auth/login`    | no   | Log in, returns `{ accessToken }`                         |
| GET    | `/auth/me`       | yes  | The current user                                          |
| GET    | `/tasks`         | yes  | List your tasks, newest first                             |
| POST   | `/tasks`         | yes  | Create a task `{ title, description? }`                   |
| PATCH  | `/tasks/:id`     | yes  | Update `title`, `description` or `status`                 |
| DELETE | `/tasks/:id`     | yes  | Delete a task (204)                                       |
| GET    | `/health`        | no   | Readiness: app and database (503 if the database is down) |
| GET    | `/health/live`   | no   | Liveness: process is serving HTTP                         |
| GET    | `/version`       | no   | Running commit, environment name and PR number            |

Authenticated routes need `Authorization: Bearer <token>`. A user can only ever see and modify their own tasks; other users' task ids return 404.

### Configuration

All configuration is through environment variables.

| Variable                              | Default              | Purpose                                                                     |
| ------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| `PORT`                                | `3000`               | API port                                                                    |
| `DB_HOST` / `DB_PORT`                 | `localhost` / `5432` | Database address                                                            |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `taskboard`          | Database credentials                                                        |
| `DB_SYNC`                             | `false`              | Let TypeORM create tables automatically (enabled in previews and local use) |
| `JWT_SECRET`                          | none, **required**   | Token signing key. The app refuses to start without it                      |
| `GIT_SHA`                             | `dev`                | Commit shown by `/api/version`                                              |
| `APP_ENV`                             | `local`              | Environment name shown by `/api/version`                                    |
| `PR_NUMBER`                           | `0`                  | PR number shown by `/api/version`                                           |

## CI/CD pipeline

`.github/workflows/ci.yml` runs on every pull request and every push to `main`.

| Job        | What it does                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| `backend`  | Matrix over Node 20 and 22. Starts a Postgres service container, then lint, build, unit tests and e2e tests   |
| `frontend` | Installs, builds, uploads `dist` as an artifact                                                               |
| `images`   | Builds both Docker images once, tags them `sha-<commit>`, pushes to GHCR with layer caching                   |
| `scan`     | Trivy scans each pushed image for HIGH and CRITICAL vulnerabilities                                           |
| `deploy`   | Copies the deploy files to the server over SSH, runs `preview-up.sh`, runs the smoke test, comments on the PR |

`preview-cleanup.yml` runs when a PR closes and runs `preview-down.sh` for `pr-<number>`.

Notable details: concurrency groups cancel superseded PR runs and queue deploys per environment; the workflow's token has least-privilege permissions per job; fork PRs are skipped for jobs that need secrets; the SSH setup is a reusable composite action.

### Required repository settings

| Type     | Name             | Value                                                              |
| -------- | ---------------- | ------------------------------------------------------------------ |
| Secret   | `DEPLOY_SSH_KEY` | Private key of the server's deploy user                            |
| Variable | `DEPLOY_HOST`    | Server IP address                                                  |
| Variable | `BASE_DOMAIN`    | e.g. `203.0.113.10.sslip.io`                                       |
| Variable | `DEPLOY_USER`    | Optional, defaults to `deploy`                                     |
| Variable | `PLATFORMS`      | Optional, `linux/amd64` (default) or `linux/arm64` for ARM servers |

Image registry login uses the per-run `GITHUB_TOKEN`, so no registry password is stored anywhere.

## Preview environments in detail

Each environment is a separate Docker Compose project named after it (`pr-12`, `staging`), so containers, networks and volumes never collide.

| Step      | What happens                                                                                                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create    | `preview-up.sh` validates the name, generates a random database password and JWT secret on the server (only on first creation), writes the release settings and runs `docker compose up -d --wait` |
| Update    | Same script. Secrets and data are kept, images and `GIT_SHA` change                                                                                                                                |
| Route     | Traefik reads the labels on the `web` container and routes ``Host(`pr-12.<BASE_DOMAIN>`)`` to it                                                                                                   |
| Verify    | `--wait` blocks until healthchecks pass. The workflow then checks that `/api/version` reports the deployed commit                                                                                  |
| Roll back | If the new release is unhealthy, the previous release's settings are restored and started again, and the job fails                                                                                 |
| Destroy   | `compose down --volumes --remove-orphans`, then the environment's files are deleted. `staging` cannot be destroyed by the script                                                                   |

Each container has a memory limit, so one runaway preview cannot take down the server.

## Server setup

The server is reproducible from code. Requirements: Ubuntu 24.04 VPS, a public IP, SSH access.

```bash
cd infra/ansible
# edit inventory.ini with your server IP and base domain
ansible-playbook -i inventory.ini site.yml --check --diff   # dry run
ansible-playbook -i inventory.ini site.yml                  # apply
```

The playbook installs Docker, creates the unprivileged `deploy` user with key-only login, hardens SSH, configures the firewall (22, 80, 443), starts Traefik, writes the server config and schedules a daily cleanup of old images. It is idempotent: a second run reports no changes.

## Jenkins

The same pipeline exists as a `Jenkinsfile` (test inside Docker, build, push, deploy, smoke test) for comparison with GitHub Actions. Jenkins runs in a container on the server, bound to localhost only, and polls the repository. It deploys to the `jenkins` environment so it never touches `staging`.

```bash
ssh -L 8081:localhost:8081 deploy@<server>      # then open http://localhost:8081
```

Credentials it needs in Jenkins: `ghcr` (username and token with package write access) and `deploy-ssh` (the deploy key).

## Monitoring

Prometheus scrapes node-exporter (host), cAdvisor (containers) and Traefik (requests). Grafana is bound to localhost.

```bash
ssh -L 3001:localhost:3001 deploy@<server>      # then open http://localhost:3001
```

Useful query, memory used per preview environment:

```
sum by (container_label_com_docker_compose_project) (
  container_memory_working_set_bytes{container_label_com_docker_compose_project!=""}
)
```

## Security

- Containers run as a non-root user and are built with multi-stage builds, so no compilers or dev dependencies ship.
- Secrets are never in Git or images. Preview secrets are generated per environment on the server.
- CI tokens are short-lived and scoped by `permissions:`. The deploy key logs in as a limited user.
- Images are scanned with Trivy before every deploy. Dependabot opens weekly PRs for npm packages, base images and GitHub Actions.
- `main` is protected: changes need a pull request and passing checks.
- Jenkins and Grafana are reachable only through SSH tunnels, not the internet.
- The API validates and whitelists all input, hashes passwords with bcrypt, and checks ownership on every task query.

## Design decisions

| Decision                                  | Why                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Build once, deploy many                   | The same image runs in every environment. Behavior differs only through environment variables, so what was tested is what ships |
| Images tagged by commit                   | Every deployment is traceable to one commit and can be rolled back exactly. No `latest`                                         |
| nginx proxies `/api`                      | The browser only talks to one origin, so there is no CORS and no per-environment frontend build                                 |
| Only `web` joins the shared proxy network | Each environment's `api` and `db` stay private, and service names cannot clash between environments                             |
| Secrets generated on the server           | They never pass through CI or logs, and each environment has its own                                                            |
| `up --wait` plus a smoke test             | "Deployed" means healthy and serving the right commit, not just "containers started"                                            |
| sslip.io hostnames                        | Working preview URLs with no DNS setup. HTTP only, see the roadmap for HTTPS                                                    |
| `DB_SYNC` in previews                     | Simple schema creation for disposable databases. Real production should use migrations                                          |

## Troubleshooting

| Symptom                                     | Likely cause                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| Preview URL returns 404                     | Traefik has no route: check `docker logs traefik` and that the `Host` matches   |
| 502 or 504                                  | `api` unhealthy, or `web` not on the proxy network                              |
| Deploy job: `Permission denied (publickey)` | `DEPLOY_SSH_KEY` secret is wrong, or the public key is not in `authorized_keys` |
| `exec format error` in container logs       | Image CPU type does not match the server. Set the `PLATFORMS` variable          |
| Image push `denied`                         | Missing `packages: write`, or an uppercase image name                           |
| API container exits at startup              | Missing `JWT_SECRET`, or the database is unreachable. Read `docker logs`        |

## Roadmap

- HTTPS with Let's Encrypt on a custom domain
- Database migrations as a deploy step instead of `DB_SYNC`
- Alerting with Alertmanager
- Centralised logs with Loki
- Terraform for the server and DNS
- Blue/green or canary deployments for staging
- Reusable workflows so other repositories can adopt the same pipeline

## License

MIT. Replace with your preferred license and add a `LICENSE` file.
# PR Preview Test 
# E2E Smoke Test 
