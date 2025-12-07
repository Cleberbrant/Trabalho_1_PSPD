#!/usr/bin/env python3
"""
Servidor A - Contador de Palavras (Python)
Implementa todos os RPCs definidos em textprocessor.proto.
"""

import os
import re
import time
import hashlib
import logging
from concurrent import futures
from collections import Counter
from http.server import HTTPServer, BaseHTTPRequestHandler
from threading import Thread

import grpc
import textprocessor_pb2 as pb
import textprocessor_pb2_grpc as pb_grpc
import psutil
from prometheus_client import Counter as PromCounter, Histogram, Gauge, generate_latest, CONTENT_TYPE_LATEST

# Logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("ServidorA")

# Métricas Prometheus
REQUESTS_TOTAL = PromCounter('server_a_requests_total', 'Total de requisições recebidas')
REQUEST_DURATION = Histogram('server_a_request_duration_seconds', 'Duração das requisições em segundos')
WORDS_PROCESSED = Gauge('server_a_words_processed_total', 'Total de palavras processadas')
CPU_USAGE = Gauge('server_a_cpu_usage_percent', 'Uso de CPU em percentual')
MEMORY_USAGE = Gauge('server_a_memory_usage_mb', 'Uso de memória em MB')

def perform_intensive_processing(text, stress_level):
    """
    Realiza processamento CPU-intensive baseado no stress_level.
    stress_level: 0-10 (0 = sem stress, 10 = máximo stress)
    """
    if stress_level == 0:
        return
    
    logger.info(f"🔥 Stress Level {stress_level}/10 - Iniciando processamento intensivo")
    
    words = re.findall(r'\b\w+\b', text.lower(), re.UNICODE)
    
    # 1. Análise de frequência de palavras
    freq = Counter(words)
    
    # 2. Cálculo de n-gramas (bigramas e trigramas)
    bigrams = [f"{words[i]} {words[i+1]}" for i in range(len(words)-1)] if len(words) > 1 else []
    trigrams = [f"{words[i]} {words[i+1]} {words[i+2]}" for i in range(len(words)-2)] if len(words) > 2 else []
    
    # 3. Complexidade lexical (type/token ratio)
    unique_ratio = len(set(words)) / len(words) if words else 0
    
    # 4. Loops de hash computation (CPU-intensive)
    # Escala com stress_level: nível 10 = 50000 iterações
    iterations = stress_level * 5000
    for i in range(iterations):
        hashlib.sha256(f"{text}_{i}".encode()).hexdigest()
    
    # 5. Processamento adicional de strings (CPU-bound)
    for _ in range(stress_level * 1000):
        _ = "".join(sorted(text))
        _ = text.upper().lower()
    
    # 6. Delay artificial moderado (simulando I/O)
    # 500ms a 1s dependendo do stress_level
    delay = 0.05 + (stress_level * 0.1)  # 0.05s base + até 1s no nível 10
    time.sleep(delay)
    
    logger.info(f"✅ Processamento intensivo concluído: {iterations} hashes, {len(bigrams)} bigramas")


class TextProcessorService(pb_grpc.TextProcessorServicer):
    """Implementação dos métodos gRPC definidos em textprocessor.proto."""

    def CountWords(self, request, context):
        start_time = time.time()
        REQUESTS_TOTAL.inc()
        
        text = request.text.strip()
        logger.info(f"📝 CountWords: '{text[:50]}{'...' if len(text) > 50 else ''}'")
        
        # Extrair stress_level do metadata gRPC
        stress_level = 0
        metadata = dict(context.invocation_metadata())
        if 'stress_level' in metadata:
            try:
                stress_level = int(metadata['stress_level'])
                stress_level = max(0, min(10, stress_level))  # Clamp 0-10
            except ValueError:
                stress_level = 0
        
        if not text:
            REQUEST_DURATION.observe(time.time() - start_time)
            return pb.WordCountResponse(word_count=0)
        
        # Contagem básica de palavras (sempre executada)
        words = re.findall(r'\b\w+\b', text, re.UNICODE)
        word_count = len(words)
        
        # Processamento intensivo se stress_level > 0
        if stress_level > 0:
            perform_intensive_processing(text, stress_level)
        else:
            time.sleep(0.05)  # delay original para modo normal
        
        # Atualizar métricas
        WORDS_PROCESSED.set(word_count)
        duration = time.time() - start_time
        REQUEST_DURATION.observe(duration)
        
        resp = pb.WordCountResponse(word_count=word_count)
        logger.info(f"✅ CountWords -> {resp.word_count} (duração: {duration:.2f}s, stress: {stress_level})")
        return resp

class MetricsHandler(BaseHTTPRequestHandler):
    """Handler HTTP para expor métricas Prometheus"""
    def do_GET(self):
        if self.path == '/metrics':
            # Atualizar métricas de sistema antes de expor
            process = psutil.Process()
            CPU_USAGE.set(process.cpu_percent(interval=0.1))
            MEMORY_USAGE.set(process.memory_info().rss / 1024 / 1024)  # MB
            
            self.send_response(200)
            self.send_header('Content-Type', CONTENT_TYPE_LATEST)
            self.end_headers()
            self.wfile.write(generate_latest())
        else:
            self.send_response(404)
            self.end_headers()
    
    def log_message(self, format, *args):
        # Suprimir logs HTTP para não poluir console
        pass


def start_metrics_server():
    """Inicia servidor HTTP para métricas Prometheus na porta 8000"""
    metrics_port = int(os.getenv("METRICS_PORT", "8000"))
    server = HTTPServer(('', metrics_port), MetricsHandler)
    logger.info(f"📊 Servidor de métricas na porta {metrics_port}")
    server.serve_forever()


def serve():
    # Iniciar servidor de métricas em thread separada
    metrics_thread = Thread(target=start_metrics_server, daemon=True)
    metrics_thread.start()
    
    port = os.getenv("GRPC_PORT", "50051")
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=10))
    pb_grpc.add_TextProcessorServicer_to_server(TextProcessorService(), server)
    listen_addr = f"[::]:{port}"
    server.add_insecure_port(listen_addr)
    logger.info(f"🚀 Servidor A (Python) escutando em {listen_addr}")
    server.start()
    try:
        server.wait_for_termination()
    except KeyboardInterrupt:
        logger.info("🛑 Encerrando...")
        server.stop(0)

if __name__ == "__main__":
    serve()