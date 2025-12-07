# Dockerfile para o Servidor A (Python - CountWords)
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copia todo o código (antes: COPY *.py .  que falhava)
COPY . .

# Porta gRPC e porta de métricas Prometheus
EXPOSE 50051 8000
CMD ["python","main.py"]