# Imagen de BaaS Lite: páginas SSR (EJS) y API REST (Express) en un solo contenedor.
# La base de datos vive fuera del contenedor: PostgreSQL en Neon (DATABASE_URL).
# Sin DATABASE_URL usa PGlite y guarda los datos en /app/data/pglite (montar un volumen para conservarlos).

# Imagen base oficial de Node 22 (misma versión que la matriz del CI), variante slim: Debian reducido
FROM node:22-slim

# Carpeta de trabajo dentro del contenedor: aquí vive el código de la aplicación
WORKDIR /app

# Copia primero solo los manifiestos: si no cambian, Docker reutiliza la capa de dependencias en caché
COPY package.json package-lock.json ./

# Instala las versiones exactas del lockfile, sin dependencias de desarrollo, y limpia la caché de npm
RUN npm ci --omit=dev && npm cache clean --force

# Copia el resto del código (lo excluido en .dockerignore no entra) con dueño "node", usuario sin privilegios
COPY --chown=node:node . .

# Carpeta para los datos de PGlite (modo local) con permisos de escritura para el usuario "node"
RUN mkdir -p /app/data/pglite && chown -R node:node /app/data

# Ruta por defecto de PGlite dentro del contenedor (solo se usa si no hay DATABASE_URL)
ENV PGLITE_DIR=/app/data/pglite

# Puerto en el que escucha la aplicación (las plataformas pueden cambiarlo con la variable PORT)
EXPOSE 3000

# Ejecuta la aplicación como usuario sin privilegios, no como root
USER node

# Docker revisa cada 30 s que /api/health responda 200 (estado "healthy" en docker ps)
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Comando de arranque: node directo (sin npm) para recibir SIGTERM y cerrar la conexión a la base en orden
CMD ["node", "src/server.js"]
