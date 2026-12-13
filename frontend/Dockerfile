
# ======================================
# BUILD REACT FRONTEND
# ======================================
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

# ======================================
# NGINX PRODUCTION SERVER
# ======================================
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

# HTTP and HTTPS ports
EXPOSE 80 443

# ======================================
# FRONTEND HEALTH CHECK
# ======================================
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget --no-check-certificate -q -O /dev/null https://127.0.0.1/ || exit 1
