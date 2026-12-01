FROM python:3.15-slim AS guia

COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /bin/uv

ENV UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0 \
    NO_MKDOCS_2_WARNING=1

WORKDIR /guia

RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=backend/uv.lock,target=uv.lock \
    --mount=type=bind,source=backend/pyproject.toml,target=pyproject.toml \
    uv sync --locked --only-group docs

COPY mkdocs.yml ./
COPY guia guia
RUN .venv/bin/mkdocs build --strict

FROM node:24-alpine AS frontend

RUN npm install -g pnpm@12.18.0

WORKDIR /frontend

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY frontend ./
RUN pnpm build

FROM nginx:1.30-alpine

COPY --from=guia /guia/build/guia /usr/share/nginx/guia
COPY --from=frontend /frontend/dist /usr/share/nginx/web
COPY postman/banco.postman_collection.json postman/produccion.postman_environment.json \
     /usr/share/nginx/guia/descargas/
