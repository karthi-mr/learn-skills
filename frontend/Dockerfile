# ---- build stage ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- serve stage ----
# The current stable nginx on the slim Alpine variant (no curl, image libraries or other extras
# that we don't use), with all Alpine security updates applied at build time.
FROM nginx:stable-alpine-slim
RUN apk upgrade --no-cache
# our own main config (after apk upgrade, which may swap in Alpine's) — it loads conf.d inside the http block
COPY nginx-main.conf /etc/nginx/nginx.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
