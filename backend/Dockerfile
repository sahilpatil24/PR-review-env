# syntax=docker/dockerfile:1

# ---- Stage 1: install ALL dependencies (dev + prod) ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- Stage 2: compile TypeScript to JavaScript ----
FROM deps AS build
COPY . .
RUN npm run build

# ---- Stage 3 (optional target): lint + unit tests inside the build ----
FROM build AS test
RUN npx eslint "{src,test}/**/*.ts" && npm test

# ---- Stage 4: production-only dependencies ----
FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- Stage 5: the final, small runtime image ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
