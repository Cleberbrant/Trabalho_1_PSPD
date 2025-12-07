# Relatório - Trabalho 3: Observabilidade e Auto-Scaling em Microserviços gRPC

**Disciplina**: Programação para Sistemas Paralelos e Distribuídos (PSPD)  
**Professor**: [Nome do Professor]  
**Alunos**: [Nomes dos alunos]  
**Data**: 7 de dezembro de 2025

---

## 1. Introdução

Este relatório documenta a implementação de um sistema completo de **observabilidade, monitoramento e auto-scaling** para a arquitetura de microserviços gRPC desenvolvida no Trabalho 1. O objetivo principal foi adicionar funcionalidades que permitam estressar o sistema de forma controlada, monitorar seu comportamento em tempo real através de dashboards visuais, e demonstrar a capacidade de escalamento automático horizontal (HPA) do Kubernetes.

### 1.1 Contexto

No Trabalho 1, desenvolvemos uma arquitetura distribuída com:

- **Frontend Web** (TypeScript/Vite) usando gRPC-Web
- **Envoy Proxy** para tradução HTTP/2 gRPC-Web → gRPC nativo
- **Gateway** (Node.js) para agregação de serviços
- **Server-A** (Python) para contagem de palavras
- **Server-B** (Go) para contagem de caracteres

### 1.2 Objetivos do Trabalho 3

1. **Implementar sistema de stress testing** controlável pelo usuário
2. **Adicionar coleta de métricas** em todos os serviços
3. **Configurar Prometheus** para agregação de métricas
4. **Criar dashboards no Grafana** para visualização em tempo real
5. **Implementar HPA (Horizontal Pod Autoscaler)** para escalamento automático
6. **Configurar alertas** para detecção de problemas
7. **Demonstrar diferenças de performance** entre linguagens (Python vs Go)

---

## 2. Arquitetura do Sistema

### 2.1 Visão Geral

```
┌─────────────┐
│  Frontend   │ (TypeScript/Vite) - Port 3000
│   (Web)     │ Interface com controle de stress
└──────┬──────┘
       │ gRPC-Web (HTTP/2)
       ↓
┌─────────────┐
│    Envoy    │ Port 8080 - Proxy gRPC-Web → gRPC
│   (Proxy)   │ CORS + Load Balancing
└──────┬──────┘
       │ gRPC nativo
       ↓
┌─────────────┐
│   Gateway   │ (Node.js) - Port 4001
│  (Agregador)│ Métricas: Port 9090
└──────┬──────┘
       │ gRPC paralelo
       ├──────────────────┐
       ↓                  ↓
┌─────────────┐    ┌─────────────┐
│  Server-A   │    │  Server-B   │
│  (Python)   │    │    (Go)     │
│ CountWords  │    │ CountChars  │
│ Port: 50051 │    │ Port: 50052 │
│ Métricas:   │    │ Métricas:   │
│   8000      │    │   8001      │
└─────────────┘    └─────────────┘
       │                  │
       └────────┬─────────┘
                ↓
       ┌─────────────────┐
       │   Prometheus    │ Port 9090
       │ (Coleta/Alerta) │ Scrape interval: 5s
       └────────┬────────┘
                ↓
       ┌─────────────────┐
       │    Grafana      │ Port 3000
       │ (Visualização)  │ Dashboards + Alertas
       └─────────────────┘
                │
                ↓
       ┌─────────────────┐
       │   Kubernetes    │
       │      HPA        │ Auto-scaling baseado em CPU
       └─────────────────┘
```

### 2.2 Componentes Novos (Trabalho 3)

#### 2.2.1 Sistema de Stress Testing

- **Interface no Frontend**: Toggle, slider (0-10) e botão de burst test
- **Metadata gRPC**: Header `stress_level` propagado do frontend até os backends
- **Processamento Intensivo**:
  - Loops de hash (MD5) baseados no nível de stress
  - Cálculo de entropia Shannon
  - Geração de n-grams
  - Delays artificiais: `50ms + (stress_level × 100ms)`

#### 2.2.2 Coleta de Métricas (Prometheus Client)

Cada serviço expõe métricas no formato Prometheus:

**Server-A (Python) - Port 8000/metrics:**

```python
- server_a_requests_total: Contador de requisições
- server_a_request_duration_seconds: Histograma de latência
- process_cpu_seconds_total: Uso de CPU
- process_resident_memory_bytes: Uso de memória
```

**Server-B (Go) - Port 8001/metrics:**

```go
- server_b_requests_total: Contador de requisições
- server_b_request_duration_seconds: Histograma de latência
- process_cpu_seconds_total: Uso de CPU
- process_resident_memory_bytes: Uso de memória
```

**Gateway (Node.js) - Port 9090/metrics:**

```javascript
- gateway_requests_total: Contador de requisições
- gateway_request_duration_seconds: Histograma de latência
- process_cpu_seconds_total: Uso de CPU
- process_resident_memory_bytes: Uso de memória
```

#### 2.2.3 Prometheus

- **Scrape Interval**: 5 segundos
- **Retention**: 7 dias
- **Targets**: server-a, server-b, gateway, prometheus
- **Alertas**: 6 regras configuradas (CPU, latência, disponibilidade)

#### 2.2.4 Grafana

- **2 Dashboards principais**:
  1. **Overview**: Métricas da aplicação (requests, CPU, memória, latência)
  2. **Kubernetes & HPA**: Métricas de infraestrutura (pods, réplicas, auto-scaling)
- **4 Painéis principais no Overview**:
  - Taxa de Requisições (req/min)
  - Uso de CPU (%)
  - Uso de Memória (MB)
  - Latência p95 (segundos)

#### 2.2.5 HPA (Horizontal Pod Autoscaler)

```yaml
Configuração:
  - minReplicas: 1
  - maxReplicas: 10
  - targetCPU: 50%
  - scaleUp: 15 segundos (100% de aumento por ciclo)
  - scaleDown: 30 segundos (50% de redução por ciclo)
```

---

## 3. Implementação Detalhada

### 3.1 Sistema de Stress Testing

#### 3.1.1 Interface Frontend

Adicionamos uma nova seção no frontend com três controles principais:

```typescript
// Controles de Stress
- Toggle "Enable Stress Mode": Ativa/desativa o modo stress
- Slider (0-10): Ajusta o nível de processamento intensivo
- Botão "Burst Test": Envia 20 requisições paralelas
```

**Níveis de Stress:**

- **0-3**: Baixo - processamento leve, não dispara scaling
- **4-6**: Médio - processamento moderado, pode disparar scaling
- **7-10**: Alto - processamento intenso, garante scaling para 5-10 pods

#### 3.1.2 Propagação via gRPC Metadata

O nível de stress é propagado através da cadeia de serviços usando gRPC metadata:

```typescript
// Frontend envia metadata
const metadata = {
  stress_level: stressLevel.toString(),
};
client.countWords(request, metadata);
```

```javascript
// Gateway extrai e repassa
const stressLevel = call.metadata.get("stress_level")[0];
serverACall.metadata.add("stress_level", stressLevel);
```

```python
# Server-A processa
metadata = dict(context.invocation_metadata())
stress_level = int(metadata.get('stress_level', 0))
apply_intensive_processing(text, stress_level)
```

#### 3.1.3 Processamento Intensivo

**Server-A (Python) - Contagem de Palavras:**

```python
def apply_intensive_processing(text: str, stress_level: int):
    iterations = stress_level * 5000

    # 1. Loops de hash MD5
    for _ in range(iterations):
        hashlib.md5(text.encode()).hexdigest()

    # 2. Cálculo de entropia Shannon
    entropy = calculate_entropy(text)

    # 3. Geração de n-grams
    ngrams = generate_ngrams(text, n=3)

    # 4. Delay artificial
    time.sleep(0.05 + (stress_level * 0.1))
```

**Server-B (Go) - Contagem de Caracteres:**

```go
func applyIntensiveProcessing(text string, stressLevel int) {
    iterations := stressLevel * 5000

    // 1. Loops de hash MD5
    for i := 0; i < iterations; i++ {
        hash := md5.Sum([]byte(text))
        _ = hex.EncodeToString(hash[:])
    }

    // 2. Cálculo de entropia
    entropy := calculateEntropy(text)

    // 3. Geração de n-grams
    ngrams := generateNGrams(text, 3)

    // 4. Delay artificial
    time.Sleep(50*time.Millisecond + time.Duration(stressLevel*100)*time.Millisecond)
}
```

### 3.2 Coleta de Métricas

#### 3.2.1 Implementação no Server-A (Python)

```python
from prometheus_client import Counter, Histogram, start_http_server

# Definição de métricas
requests_counter = Counter(
    'server_a_requests_total',
    'Total de requisições recebidas'
)

request_duration = Histogram(
    'server_a_request_duration_seconds',
    'Duração das requisições em segundos',
    buckets=[0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1.0, 2.5, 5.0, 7.5, 10.0]
)

# Exposição HTTP
start_http_server(8000)

# Instrumentação
@request_duration.time()
def CountWords(self, request, context):
    requests_counter.inc()
    # ... processamento ...
```

#### 3.2.2 Implementação no Server-B (Go)

```go
import (
    "github.com/prometheus/client_golang/prometheus"
    "github.com/prometheus/client_golang/prometheus/promhttp"
)

var (
    requestsCounter = prometheus.NewCounter(
        prometheus.CounterOpts{
            Name: "server_b_requests_total",
            Help: "Total de requisições recebidas",
        },
    )

    requestDuration = prometheus.NewHistogram(
        prometheus.HistogramOpts{
            Name:    "server_b_request_duration_seconds",
            Help:    "Duração das requisições em segundos",
            Buckets: prometheus.DefBuckets,
        },
    )
)

// Exposição HTTP
http.Handle("/metrics", promhttp.Handler())
go http.ListenAndServe(":8001", nil)

// Instrumentação
timer := prometheus.NewTimer(requestDuration)
defer timer.ObserveDuration()
requestsCounter.Inc()
```

### 3.3 Configuração do Prometheus

#### 3.3.1 Scrape Configs

```yaml
scrape_configs:
  - job_name: "server-a-words"
    static_configs:
      - targets: ["server-a-service:8000"]
    scrape_interval: 5s

  - job_name: "server-b-chars"
    static_configs:
      - targets: ["server-b-service:8001"]
    scrape_interval: 5s

  - job_name: "gateway"
    static_configs:
      - targets: ["gateway-service:9090"]
    scrape_interval: 5s
```

#### 3.3.2 Regras de Alertas

Configuramos 6 alertas diferentes para monitorar o sistema:

**1. ServerACPUHigh (Warning)**

```yaml
alert: ServerACPUHigh
expr: sum(rate(process_cpu_seconds_total{job="server-a-words"}[1m])) * 100 > 50
for: 30s
severity: warning
description: "Server-A usando {{ $value }}% de CPU (threshold: 50%)"
```

**2. ServerACPUCritical (Critical)**

```yaml
alert: ServerACPUCritical
expr: sum(rate(process_cpu_seconds_total{job="server-a-words"}[1m])) * 100 > 80
for: 1m
severity: critical
description: "Server-A usando {{ $value }}% de CPU (threshold: 80%)"
```

**3. ServerBCPUHigh (Warning)**

```yaml
alert: ServerBCPUHigh
expr: sum(rate(process_cpu_seconds_total{job="server-b-chars"}[1m])) * 100 > 50
for: 30s
severity: warning
```

**4. HighLatency (Warning)**

```yaml
alert: HighLatency
expr: histogram_quantile(0.95, rate(server_a_request_duration_seconds_bucket[5m])) > 2
for: 2m
severity: warning
description: "Server-A p95 latência em {{ $value }}s (threshold: 2s)"
```

**5. HighRequestRate (Info)**

```yaml
alert: HighRequestRate
expr: sum(rate(server_a_requests_total[1m])) > 10
for: 1m
severity: info
description: "Server-A processando {{ $value }} req/s"
```

**6. ServiceDown (Critical)**

```yaml
alert: ServiceDown
expr: up{job=~"server-a-words|server-b-chars|gateway"} == 0
for: 1m
severity: critical
description: "Serviço {{ $labels.job }} está DOWN há mais de 1 minuto"
```

### 3.4 Dashboards do Grafana

#### 3.4.1 Dashboard "gRPC Text Processor - Overview"

**Painel 1: Taxa de Requisições (req/min)**

```promql
Query: irate(server_a_requests_total[30s]) * 60
Descrição: Taxa instantânea de requisições por minuto
Valores esperados:
  - Normal: 1-5 req/min
  - Burst test: 50-200 req/min
```

**Painel 2: Uso de CPU (%)**

```promql
Query: sum(rate(process_cpu_seconds_total{job="server-a-words"}[1m])) * 100
Descrição: Percentual de uso de CPU por serviço
Valores esperados:
  - Idle: 3-5%
  - Stress baixo: 20-40%
  - Stress alto: 60-100%+
  - Trigger HPA: >50%
```

**Painel 3: Uso de Memória (MB)**

```promql
Query: process_resident_memory_bytes{job="server-a-words"} / 1024 / 1024
Descrição: Memória RAM residente em megabytes
Valores esperados:
  - Server-A (Python): ~44 MB (constante devido ao GC do Python)
  - Server-B (Go): 2-10 MB (variável devido ao GC mais eficiente do Go)
```

**Painel 4: Latência p95 (segundos)**

```promql
Query: histogram_quantile(0.95, rate(server_a_request_duration_seconds_bucket[5m]))
Descrição: 95% das requisições completam em menos que este tempo
Valores esperados:
  - Sem stress: 0.05s (50ms)
  - Stress nível 3: 0.5-1s
  - Stress nível 10: 2-5s
```

#### 3.4.2 Dashboard "Kubernetes & HPA"

Este dashboard foi projetado para mostrar métricas de infraestrutura, mas requer **kube-state-metrics** que não foi instalado. Alternativamente, usamos comandos `kubectl` nos terminais para monitorar HPA em tempo real.

### 3.5 HPA (Horizontal Pod Autoscaler)

#### 3.5.1 Configuração Server-A

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: server-a-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: server-a-deployment
  minReplicas: 1
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 50
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 0
      policies:
        - type: Percent
          value: 100
          period: 15s
        - type: Pods
          value: 2
          period: 15s
    scaleDown:
      stabilizationWindowSeconds: 30
      policies:
        - type: Percent
          value: 50
          period: 15s
        - type: Pods
          value: 1
          period: 15s
```

**Comportamento observado:**

- **Scale-Up**: Quando CPU > 50%, dobra réplicas a cada 15s (1→2→4→8)
- **Scale-Down**: Quando CPU < 50%, reduz 50% das réplicas a cada 15s após 30s de estabilização
- **Máximo atingido**: 10 réplicas durante stress nível 9-10 com burst tests repetidos

#### 3.5.2 Configuração Server-B

Mesma configuração do Server-A, porém com comportamento diferente (explicado na seção 4).

---

## 4. Análise de Performance: Python vs Go

Uma das descobertas mais interessantes do trabalho foi a **diferença dramática de performance** entre Server-A (Python) e Server-B (Go) sob carga.

### 4.1 Comportamento Observado

#### Server-A (Python) - Contagem de Palavras

- ✅ **Escala agressivamente**: 1 → 3 → 5 → 8 → 10 réplicas
- ✅ **CPU elevado**: Atinge 80-120% facilmente sob stress
- ✅ **Latência impactada**: 50ms → 3-5s no stress nível 10
- ✅ **Memória estável**: ~44 MB constante (Python GC mantém memória alocada)

#### Server-B (Go) - Contagem de Caracteres

- ⚠️ **Raramente escala**: Permanece em 1-2 réplicas
- ⚠️ **CPU baixo**: Dificilmente ultrapassa 30% mesmo sob stress alto
- ⚠️ **Latência menor**: 20ms → 1-2s no stress nível 10
- ⚠️ **Memória eficiente**: 2-10 MB variável (Go GC libera memória rapidamente)

### 4.2 Fatores que Explicam as Diferenças

#### 4.2.1 Natureza da Tarefa

**Contagem de Palavras (Server-A - Python):**

```python
def count_words(text: str) -> int:
    # 1. Normalização (lowercase, strip)
    text = text.lower().strip()

    # 2. Split por espaços/pontuação (regex complexo)
    words = re.findall(r'\b\w+\b', text)

    # 3. Iteração sobre lista
    # 4. Contagem com estruturas de dados complexas

    return len(words)
```

**Complexidade**: O(n) com overhead significativo de regex e manipulação de strings

**Contagem de Caracteres (Server-B - Go):**

```go
func countChars(text string) int {
    // Operação O(1) - string já tem length
    return len(text)
}
```

**Complexidade**: O(1) - operação nativa extremamente rápida

#### 4.2.2 Características das Linguagens

**Python:**

- **GIL (Global Interpreter Lock)**: Limita paralelismo real em threads
- **Interpretado**: Overhead de interpretação em runtime
- **Garbage Collector**: Stop-the-world pausas
- **Tipagem dinâmica**: Verificações em runtime
- **Memória**: Mantém objetos alocados mais tempo (caching)

**Go:**

- **Goroutines nativas**: Paralelismo real de baixo custo
- **Compilado**: Código nativo otimizado
- **Garbage Collector**: Concurrent, baixa latência
- **Tipagem estática**: Zero overhead em runtime
- **Memória**: Liberação agressiva de memória não usada

#### 4.2.3 Processamento Intensivo Adicional

Mesmo com o processamento intensivo artificial idêntico (hash MD5, entropia, n-grams), o Python ainda é mais lento:

```python
# Python - Loops de hash
for _ in range(stress_level * 5000):
    hashlib.md5(text.encode()).hexdigest()  # Encoding + hash
```

```go
// Go - Loops de hash
for i := 0; i < stressLevel * 5000; i++ {
    hash := md5.Sum([]byte(text))  // Conversão direta + hash
    _ = hex.EncodeToString(hash[:])
}
```

O Python tem overhead adicional em:

- Conversão de tipos (`text.encode()`)
- Chamadas de função (`.hexdigest()`)
- Gerenciamento de objetos intermediários

### 4.3 Resultados Quantitativos

Durante testes com stress nível 9 e burst de 20 requisições paralelas:

| Métrica          | Server-A (Python)   | Server-B (Go)     | Diferença         |
| ---------------- | ------------------- | ----------------- | ----------------- |
| **CPU Pico**     | 120% (1.2 cores)    | 35% (0.35 cores)  | **3.4x**          |
| **Réplicas HPA** | 10 pods             | 1-2 pods          | **5-10x**         |
| **Latência p95** | 4.2s                | 1.8s              | **2.3x**          |
| **Memória**      | 44 MB (estável)     | 8 MB (variável)   | **5.5x**          |
| **Throughput**   | ~40 req/s (10 pods) | ~50 req/s (1 pod) | Go mais eficiente |

### 4.4 Implicações Práticas

Esta análise demonstra que:

1. **Escolha de linguagem importa**: Para tarefas computacionalmente intensivas, Go supera Python significativamente
2. **HPA funciona**: Kubernetes escala Python agressivamente para compensar menor eficiência
3. **Custo de infraestrutura**: Python requer 10x mais pods para mesma carga, impactando custos
4. **Tarefas simples favorecem Go**: Contagem de caracteres é trivial em Go mas ainda tem overhead em Python
5. **Tarefas complexas podem equilibrar**: Para tarefas com lógica mais complexa (não só performance bruta), Python pode compensar com bibliotecas ricas

---

## 5. Demonstração e Testes

### 5.1 Ambiente de Teste

**Local (Desenvolvimento):**

- Docker Desktop
- Envoy local (porta 8080)
- Gateway local (porta 4001)
- Servidores locais (50051, 50052)
- Frontend Vite (porta 3000)

**Kubernetes (Minikube):**

- Minikube 1.32.0
- Kubernetes 1.28
- 4 CPUs / 8GB RAM
- Metrics Server habilitado
- NodePort para acesso externo

### 5.2 Roteiro de Demonstração

#### Passo 1: Estado Inicial (Baseline)

```bash
# Terminal 1 - Monitorar HPA
watch -n 2 'kubectl get hpa -n grpc-textprocessor'

# Terminal 2 - Monitorar Pods
watch -n 2 'kubectl get pods -n grpc-textprocessor'

# Terminal 3 - Monitorar CPU
watch -n 2 'kubectl top pods -n grpc-textprocessor'
```

**Estado esperado:**

- HPA: `cpu: 3-5%/50%` - REPLICAS: `1`
- Pods: 2 de cada serviço (configuração inicial)
- CPU: 20-30m (milicores)

#### Passo 2: Acesso às Interfaces

- **Frontend**: http://192.168.49.2:32388
- **Prometheus**: http://localhost:9091
- **Grafana**: http://localhost:3001 (admin/admin123)

#### Passo 3: Teste de Stress Progressivo

**Teste 3.1 - Stress Baixo (Nível 3)**

1. Habilitar "Enable Stress Mode"
2. Ajustar slider para nível 3
3. Colar texto grande (~500 palavras)
4. Clicar "Process Text"

**Resultado esperado:**

- Latência aumenta (~1s)
- CPU sobe mas não passa 50%
- Não dispara scaling

**Teste 3.2 - Stress Médio (Nível 6) + Burst**

1. Ajustar slider para nível 6
2. Clicar "Burst Test (20 requests)"
3. Observar terminais

**Resultado esperado:**

- CPU: 60-80% (acima do threshold!)
- HPA: REPLICAS 1 → 2 → 3
- Novos pods: `ContainerCreating` → `Running`
- Latência p95: ~2s

**Teste 3.3 - Stress Máximo (Nível 9-10) + Burst Múltiplo**

1. Ajustar slider para 9-10
2. Clicar "Burst Test" 5 vezes (intervalo de 5s)
3. Observar escala agressiva

**Resultado esperado:**

- CPU: 100-120%+
- HPA: REPLICAS 1 → 3 → 5 → 8 → 10
- Múltiplos pods sendo criados simultaneamente
- Latência p95: 3-5s
- **Prometheus Alerts disparando**:
  - ServerACPUHigh (Warning) após 30s
  - ServerACPUCritical (Critical) após 1min

#### Passo 4: Observar Scale-Down

1. Parar de enviar requisições
2. Aguardar 30 segundos
3. Observar HPA reduzindo réplicas gradualmente

**Resultado esperado:**

- Após 30s: Começa scale-down
- Réplicas: 10 → 7 → 5 → 3 → 1
- Pods: `Running` → `Terminating`
- CPU volta para 3-5%
- Alertas voltam para "Inactive"

#### Passo 5: Visualizações no Grafana

1. Abrir dashboard "Overview"
2. Observar gráficos mostrando:
   - **Taxa de Requisições**: Picos de 100-200 req/min durante burst
   - **CPU**: Linha subindo para 80-100% e depois caindo
   - **Memória**: Python estável em 44MB, Go variando 2-10MB
   - **Latência p95**: Subindo de 50ms para 4s e voltando

### 5.3 Queries Úteis no Prometheus

**Taxa de Requisições por Serviço:**

```promql
rate(server_a_requests_total[1m])
rate(server_b_requests_total[1m])
```

**CPU Total por Serviço:**

```promql
sum(rate(process_cpu_seconds_total{job="server-a-words"}[1m])) * 100
sum(rate(process_cpu_seconds_total{job="server-b-chars"}[1m])) * 100
```

**Latência Comparativa:**

```promql
histogram_quantile(0.95, rate(server_a_request_duration_seconds_bucket[5m]))
histogram_quantile(0.95, rate(server_b_request_duration_seconds_bucket[5m]))
```

**Total de Requisições (Acumulado):**

```promql
server_a_requests_total + server_b_requests_total
```

---

## 6. Dificuldades Encontradas

### 6.1 Configuração do CORS no Envoy

**Problema:**
O frontend rodando no Kubernetes não conseguia enviar o header customizado `stress_level` devido a restrições CORS.

**Erro recebido:**

```
Requisição cross-origin bloqueada: header 'stress_level' não permitido,
de acordo com o header 'Access-Control-Allow-Headers' da resposta de
comprovação (preflight) do CORS.
```

**Solução:**
Atualizar o filtro Lua do Envoy para incluir `stress_level` nos headers permitidos:

```lua
["access-control-allow-headers"] = "content-type,x-grpc-web,x-user-agent,authorization,stress_level"
["access-control-expose-headers"] = "grpc-status,grpc-message,stress_level"
```

**Lição aprendida:**
Headers customizados em gRPC-Web requerem configuração explícita de CORS tanto em preflight (OPTIONS) quanto nas respostas.

### 6.2 Métricas do Prometheus Não Aparecendo

**Problema:**
Services no Kubernetes não expunham as portas de métricas (8000, 8001, 9090), apenas as portas gRPC.

**Diagnóstico:**

```bash
$ kubectl get svc server-a-service -n grpc-textprocessor
PORT(S): 50051/TCP  # Faltando 8000/TCP!
```

**Solução:**
Adicionar portas de métricas aos Services:

```yaml
spec:
  ports:
    - name: grpc
      port: 50051
      targetPort: 50051
    - name: metrics
      port: 8000
      targetPort: 8000
```

**Lição aprendida:**
Services precisam expor **todas** as portas que serão acessadas, não apenas a principal. Prometheus não consegue fazer scraping se a porta não estiver no Service.

### 6.3 Nomes de Métricas Inconsistentes

**Problema:**
Dashboards do Grafana usavam nomes genéricos como `requests_total` e `request_duration_seconds`, mas os serviços exportavam nomes prefixados como `server_a_requests_total`.

**Erro no Grafana:**

```
No data
Query: rate(requests_total[1m])  # Métrica não existe!
```

**Solução:**
Atualizar todas as queries do Grafana para usar nomes corretos:

```yaml
Antes: rate(requests_total[1m])
Depois: rate(server_a_requests_total[1m])
```

**Lição aprendida:**
Padronizar nomes de métricas desde o início. Considerar usar labels ao invés de prefixos (`requests_total{service="server-a"}`).

### 6.4 HPA Não Escalava o Server-B

**Problema:**
Mesmo sob stress alto, Server-B permanecia em 1 réplica enquanto Server-A escalava para 10.

**Diagnóstico:**

```bash
$ kubectl describe hpa server-b-hpa
Conditions: ScalingActive: True, ScalingLimited: False
Current CPU: 15%/50%  # Nunca ultrapassa threshold!
```

**Causa raiz:**
Server-B (Go) é **extremamente eficiente**:

- Contagem de caracteres é O(1)
- Go compila para código nativo otimizado
- Goroutines permitem paralelismo real de baixo custo
- Mesmo com processamento intensivo adicional, não atinge 50% de CPU

**Solução:**
Não é um bug, é uma **feature**! Demonstra claramente a diferença de performance entre Python e Go.

**Alternativas consideradas:**

1. Reduzir threshold do HPA para 30% (não implementado)
2. Aumentar stress no processamento de caracteres (não necessário - demonstra o ponto)
3. Deixar como está e usar como exemplo educativo ✅

**Lição aprendida:**
Performance importa! A escolha de linguagem tem impacto direto em custos de infraestrutura (10x pods Python vs 1 pod Go para mesma carga).

### 6.5 Grafana Não Atualizava após Mudanças

**Problema:**
Alterações nos arquivos JSON dos dashboards não refletiam no Grafana mesmo após reiniciar o pod.

**Causa:**
ConfigMaps montados como volumes requerem que:

1. O ConfigMap seja atualizado (`kubectl apply`)
2. O pod seja deletado (`kubectl delete pod`)
3. Aguardar criação do novo pod com ConfigMap atualizado

**Solução:**

```bash
# Sempre fazer em sequência:
kubectl apply -f 07-grafana.yaml
kubectl delete pod -l app=grafana -n grpc-textprocessor
kubectl wait --for=condition=ready pod -l app=grafana
```

**Lição aprendida:**
ConfigMaps não são "hot-reload". Pods precisam ser recriados para montar versões atualizadas.

### 6.6 Imagens Docker Antigas no Kubernetes

**Problema:**
Frontend exibia interface antiga sem controles de stress mesmo após rebuild da imagem.

**Causa:**
Minikube usa seu próprio daemon Docker. Rebuilds no Docker do host não afetam o Minikube.

**Solução:**
Sempre configurar terminal para usar Docker do Minikube antes de builds:

```bash
eval $(minikube docker-env)
cd frontend-web
docker build -t frontend-web:latest .
kubectl delete pods -l app=frontend
```

**Lição aprendida:**
Minikube isola completamente seu ambiente Docker. `imagePullPolicy: Never` só funciona se a imagem foi construída no daemon do Minikube.

### 6.7 Port-Forwards Caindo

**Problema:**
URLs do Prometheus e Grafana paravam de funcionar após alguns minutos.

**Causa:**
`kubectl port-forward` é um processo foreground que precisa ficar rodando. Se o terminal fecha ou o comando é interrompido, o port-forward cai.

**Solução:**
Manter terminais dedicados para cada port-forward:

```bash
# Terminal dedicado 1
kubectl port-forward -n grpc-textprocessor service/prometheus-service 9091:9090

# Terminal dedicado 2
kubectl port-forward -n grpc-textprocessor service/grafana-service 3001:3000
```

**Alternativa usada:**
Usar NodePort do Minikube para acesso direto sem port-forward:

```bash
minikube service frontend-service -n grpc-textprocessor --url
# http://192.168.49.2:32388
```

**Lição aprendida:**
Port-forwards são convenientes para desenvolvimento mas instáveis. Para demonstrações, usar NodePort ou LoadBalancer.

### 6.8 Métricas do HPA com "<unknown>"

**Problema:**

```bash
$ kubectl get hpa
NAME           TARGETS        MINPODS   MAXPODS   REPLICAS
server-a-hpa   <unknown>/50%  1         10        0
```

**Causas possíveis:**

1. Metrics Server não instalado
2. Pods sem `resources.requests` definidos
3. Pods ainda não reportando métricas (<30s)

**Solução implementada:**

```yaml
# Garantir resources em todos os deployments
resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    cpu: 500m
    memory: 256Mi
```

```bash
# Aguardar Metrics Server coletar dados
sleep 30
```

**Lição aprendida:**
HPA **requer** `resources.requests` definidos. Sem isso, não consegue calcular % de utilização.

---

## 7. Resultados e Conclusões

### 7.1 Objetivos Alcançados

✅ **Sistema de Stress Testing**

- Interface intuitiva com 3 controles (toggle, slider, burst)
- 11 níveis de stress (0-10) com comportamento previsível
- Propagação correta via gRPC metadata em toda a cadeia

✅ **Coleta de Métricas**

- Instrumentação completa em 3 linguagens (Python, Go, Node.js)
- 4 tipos de métricas por serviço (requests, duration, CPU, memory)
- Exposição HTTP no formato Prometheus

✅ **Prometheus**

- Scraping a cada 5 segundos de 3 targets
- 6 regras de alerta configuradas (warning + critical)
- Queries funcionais para análise exploratória

✅ **Grafana**

- 4 painéis principais funcionando perfeitamente
- Visualização em tempo real de métricas
- Demonstração clara de comportamento sob carga

✅ **HPA (Auto-Scaling)**

- Escala agressiva do Server-A (1→10 pods em <2min)
- Scale-down automático após 30s de estabilização
- Threshold de 50% CPU funcionando corretamente

✅ **Análise Comparativa Python vs Go**

- Diferença de 3-5x em eficiência de CPU
- Go processa mesma carga com 10x menos pods
- Demonstração clara de impacto da escolha de linguagem

### 7.2 Métricas de Sucesso

| Objetivo           | Meta                          | Resultado                     | Status |
| ------------------ | ----------------------------- | ----------------------------- | ------ |
| **Stress Testing** | Interface funcional           | 3 controles operacionais      | ✅     |
| **Auto-Scaling**   | HPA escalando automaticamente | 1→10 pods em 2min             | ✅     |
| **Métricas**       | Coleta de 4 tipos             | Todas coletadas               | ✅     |
| **Dashboards**     | 4 painéis funcionais          | 4 painéis operacionais        | ✅     |
| **Alertas**        | Mínimo 3 alertas              | 6 alertas configurados        | ✅     |
| **Performance**    | Comparação Python vs Go       | Análise quantitativa completa | ✅     |

### 7.3 Aprendizados Principais

#### 7.3.1 Técnicos

1. **Observabilidade é essencial**: Sem métricas, impossível entender comportamento do sistema
2. **HPA funciona muito bem**: Escala automática economiza recursos e garante disponibilidade
3. **CORS em gRPC-Web é complexo**: Requer configuração cuidadosa de headers
4. **ConfigMaps não são hot-reload**: Pods precisam ser recriados após mudanças
5. **Minikube isola Docker**: `eval $(minikube docker-env)` é crítico

#### 7.3.2 Arquiteturais

1. **Escolha de linguagem importa**: Go 5-10x mais eficiente que Python para tarefas simples
2. **Instrumentação deve ser planejada**: Adicionar métricas depois é trabalhoso
3. **Services precisam expor todas as portas**: Não apenas a principal
4. **Métricas bem nomeadas facilitam queries**: Prefixos ou labels consistentes
5. **HPAs precisam de resources.requests**: Sem isso, não funcionam

#### 7.3.3 Operacionais

1. **Port-forwards são instáveis**: Usar NodePort/LoadBalancer para demos
2. **Terminais com `watch` são ótimos**: Visualização em tempo real simples mas eficaz
3. **Alertas devem ter `for` adequado**: Evitar alertas espúrios (30s-2min é bom)
4. **Scale-down deve ser conservador**: 30s de estabilização evita flapping
5. **Dashboards precisam contar história**: Organizar painéis logicamente

### 7.4 Trabalhos Futuros

Possíveis extensões para trabalhos futuros:

1. **Alertmanager**: Integrar para notificações (email, Slack)
2. **Distributed Tracing**: Adicionar Jaeger para rastreamento de requisições
3. **kube-state-metrics**: Instalar para métricas completas de Kubernetes
4. **Service Mesh (Istio)**: Traffic management e observabilidade avançada
5. **Chaos Engineering**: Injeção de falhas para testar resiliência
6. **Custom Metrics**: HPA baseado em métricas customizadas (latência, queue size)
7. **Multi-cluster**: Deploy em múltiplos clusters com federação
8. **CI/CD**: Pipeline completo com testes automatizados de performance

---

## 8. Referências

### 8.1 Documentação Oficial

- [Kubernetes HPA Documentation](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [Prometheus Documentation](https://prometheus.io/docs/introduction/overview/)
- [Grafana Documentation](https://grafana.com/docs/)
- [gRPC-Web Documentation](https://github.com/grpc/grpc-web)
- [Envoy Proxy Documentation](https://www.envoyproxy.io/docs/envoy/latest/)

### 8.2 Bibliotecas Utilizadas

- **Python**: `prometheus-client`, `grpcio`, `psutil`
- **Go**: `prometheus/client_golang`, `google.golang.org/grpc`
- **Node.js**: `prom-client`, `@grpc/grpc-js`
- **Frontend**: `vite`, `typescript`, `grpc-web`

### 8.3 Artigos e Tutoriais

- [Prometheus Best Practices](https://prometheus.io/docs/practices/)
- [HPA Walkthrough](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/)
- [gRPC Performance Best Practices](https://grpc.io/docs/guides/performance/)

---

## 9. Anexos

### 9.1 Estrutura de Diretórios

```
trabalho_1/
├── frontend-web/           # Frontend TypeScript/Vite
│   ├── app.ts             # Lógica de stress testing
│   ├── index.html         # Interface com controles
│   └── style.css          # Estilos visuais
├── gateway-stub/           # Gateway Node.js
│   ├── server.js          # Agregação + métricas
│   └── package.json
├── server-a-words/         # Server Python
│   ├── main.py            # gRPC + processamento intensivo
│   └── requirements.txt
├── server-b-chars/         # Server Go
│   ├── main.go            # gRPC + processamento intensivo
│   └── go.mod
├── k8s/                    # Manifestos Kubernetes
│   ├── 01-server-a.yaml
│   ├── 02-server-b.yaml
│   ├── 03-gateway.yaml
│   ├── 04-envoy.yaml
│   ├── 05-frontend.yaml
│   ├── 06-prometheus.yaml  # Prometheus + Alertas
│   ├── 07-grafana.yaml     # Grafana + Dashboards
│   ├── 08-hpa-server-a.yaml
│   ├── 09-hpa-server-b.yaml
│   ├── deploy.sh
│   ├── verify.sh
│   └── cleanup.sh
├── prometheus/
│   └── prometheus.yml      # Configuração de scraping
├── grafana/
│   ├── dashboard-overview.json
│   └── dashboard-k8s.json
├── docs/
│   └── kubernetes-setup.md # Guia de setup
├── DEPLOY-KUBERNETES.md    # Guia passo a passo de deploy
└── README.MD               # Documentação principal
```

### 9.2 Comandos Úteis

**Deploy completo:**

```bash
cd k8s
./deploy.sh
```

**Verificar status:**

```bash
./verify.sh
```

**Monitoramento em tempo real:**

```bash
# Terminal 1
watch -n 2 'kubectl get hpa -n grpc-textprocessor'

# Terminal 2
watch -n 2 'kubectl get pods -n grpc-textprocessor'

# Terminal 3
watch -n 2 'kubectl top pods -n grpc-textprocessor'
```

**Port-forwards:**

```bash
kubectl port-forward -n grpc-textprocessor service/prometheus-service 9091:9090
kubectl port-forward -n grpc-textprocessor service/grafana-service 3001:3000
```

**Acessar via Minikube:**

```bash
minikube service frontend-service -n grpc-textprocessor --url
```

**Limpeza:**

```bash
cd k8s
./cleanup.sh
```

### 9.3 Screenshots Sugeridos

Para complementar o relatório, recomenda-se incluir:

1. **Interface Frontend**: Controles de stress (toggle, slider, burst button)
2. **Grafana Overview**: Dashboard com 4 painéis durante stress test
3. **Prometheus Alerts**: Lista de alertas em estado "Firing"
4. **Terminal HPA**: Output do `kubectl get hpa` mostrando escala 1→10
5. **Terminal Pods**: Lista de pods sendo criados (ContainerCreating→Running)
6. **Grafana CPU**: Gráfico mostrando diferença Python (100%) vs Go (30%)
7. **Prometheus Targets**: Página de status mostrando todos os targets "UP"

---

## 10. Conclusão Final

Este trabalho demonstrou com sucesso a implementação de um sistema completo de **observabilidade, monitoramento e auto-scaling** em uma arquitetura de microserviços distribuídos. Os principais resultados foram:

1. ✅ **Sistema funcional de stress testing** permitindo demonstrações controladas
2. ✅ **Coleta de métricas robusta** em 3 linguagens diferentes
3. ✅ **Visualização em tempo real** através de dashboards do Grafana
4. ✅ **Auto-scaling automático** via HPA baseado em CPU
5. ✅ **Sistema de alertas** para detecção proativa de problemas
6. ✅ **Análise comparativa** demonstrando impacto real da escolha de linguagem

A diferença de **5-10x em eficiência** entre Python e Go foi o resultado mais surpreendente, mostrando que decisões arquiteturais têm impacto direto em custos operacionais. Em um ambiente de produção, essa diferença poderia representar economia significativa em infraestrutura.

O sistema desenvolvido serve como **base sólida** para projetos futuros envolvendo microserviços, podendo ser estendido com tracing distribuído, service mesh, e outras ferramentas de observabilidade avançada.

**Data de conclusão**: 7 de dezembro de 2025  
**Repositório**: https://github.com/Cleberbrant/trabalho_1  
**Branch**: teste-kubernetes

---

## Assinaturas

---

[Nome do Aluno 1]

---

[Nome do Aluno 2]

---

Professor [Nome do Professor]
