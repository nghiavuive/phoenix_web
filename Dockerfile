# Đóng gói máy chủ Project Phoenix để chạy trên Fly.io (hoặc bất kỳ nơi nào chạy được Docker).
FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY index.html ./
COPY js ./js
COPY server ./server
ENV PORT=8080 PHOENIX_DATA=/data
EXPOSE 8080
CMD ["node", "server/server.mjs"]
