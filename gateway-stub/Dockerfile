# Dockerfile para o Gateway (Node.js)
FROM node:18-alpine

WORKDIR /app

# Copiar package.json primeiro para aproveitar o cache
COPY gateway-stub/package*.json ./
RUN npm install

# Copiar o código do servidor
COPY gateway-stub/server.js .

# Criar diretório proto e copiar o arquivo proto (mesmo nível que app)
RUN mkdir -p /proto
COPY proto/textprocessor.proto /proto/

# Expor a porta 4001 (gRPC) e 9090 (métricas)
EXPOSE 4001 9090

# Comando para iniciar o gateway
CMD ["node", "server.js"]
