FROM node:18-alpine

# Tentukan folder kerja dalam container
WORKDIR /app

# Salin manifest dependensi terlebih dahulu
COPY package*.json ./

# Instal dependensi produksi (mengabaikan devDependencies)
RUN npm ci --only=production

# Salin seluruh file proyek ke dalam container
COPY . .

# Buat folder data untuk database persistent (jika diperlukan)
RUN mkdir -p /app/data

# Atur environment variable bawaan
ENV PORT=3000
ENV NODE_ENV=production

# Ekspos port aplikasi
EXPOSE 3000

# Jalankan server
CMD ["node", "server.js"]
