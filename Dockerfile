# فروشگاه قراردادها و اوراق قضایی — سرور Node بدون وابستگی
# سایت استاتیک موجود از همین سرور سرو می‌شود و API فروشگاه از همان مبدأ در دسترس است.
FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production

COPY . .

EXPOSE 8080
CMD ["sh", "-c", "node server.js --port ${PORT:-8080}"]
