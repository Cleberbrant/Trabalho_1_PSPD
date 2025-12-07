| Aluno                                | Matrícula |
| ------------------------------------ | --------- |
| Cleber de Oliveira Brant             | 200061216 |
| Matheus Ferreira Diogo               | 200024949 |
| Milena Beatriz Aires de Santana Dias | 190093625 |
| Sabrina Caldas Berno                 | 211029586 |

# PSPD - Sistema gRPC (Palavras / Caracteres)

## Objetivo Principal

O projeto implementa um sistema de processamento de texto distribuído que conta palavras e caracteres usando diferentes servidores, demonstrando conceitos de:

- Comunicação entre serviços (microserviços)
- Protocolo gRPC
- Arquitetura distribuída com múltiplas linguagens
- Proxy/Gateway para roteamento de requisições
- gRPC-Web para comunicação frontend-backend

Ambiente local: Ubuntu + Python (server A) + Go (server B) + Node (gateway + frontend) + Envoy (gRPC-Web).

# Existem duas formas de ambientação, local e utilizando Docker/Kubernetes

## Ambiente local

### 1. Instalar dependências base (Ubuntu), é necessário ter docker instalado(Para rodar envoy.yaml)

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip golang-go nodejs npm docker.io curl
```

Verificar versões:

```bash
python3 --version
go version
node -v
npm -v
docker --version
```

## 2. Clonar o projeto

```bash
git clone <URL_DO_REPOSITORIO>
cd Trabalho_1_PSPD
```

## 3. Servidor A (Python - CountWords)

```bash
cd server-a-words
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
# Rode em um terminal separado
```

Porta: 50051

## 4. Servidor B (Go - CountCharacters)

```bash
cd server-b-chars
go mod tidy
go run .
# Rode em um terminal separado
```

Porta: 50052

## 5. Gateway (Node gRPC - porta 4001)

```bash
cd gateway-stub
npm install
node server.js
# Rode em um terminal separado
```

Porta: 4001 (encaminha CountWords -> server A, CountCharacters -> server B)

## 6. Envoy (gRPC-Web -> gRPC)

Na raiz do projeto:

```bash
cd ..  # garantir que está em Trabalho_1_PSPD
docker rm -f envoy || true
docker run -d --name envoy \
  --network host \
  -v "$(pwd)/envoy.yaml":/etc/envoy/envoy.yaml:ro \
  envoyproxy/envoy:v1.29-latest
  # Rode em um terminal separado
```

Portas:

- 8080 (gRPC-Web)
- 9901 (Admin)

Teste CORS (deve retornar 204):

```bash
curl -i -X OPTIONS 'http://localhost:8080/textprocessor.TextProcessor/CountWords' \
  -H 'Origin: http://localhost:3000' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type,x-grpc-web,x-user-agent'
```

## 7. Frontend (porta 3000)

Em outro terminal:

```bash
cd frontend-web
npm install
npm run dev
```

Abrir: http://localhost:3000  
Endpoint gRPC-Web no campo: http://localhost:8080  
Digite algum texto
Clicar “ANALISAR VIA GRPC”.

## 8. Testes diretos (opcional)

gRPC direto (sem Envoy) com grpcurl (instale se quiser):

```bash
# CountWords
grpcurl -plaintext -d '{"text":"um dois tres"}' localhost:50051 textprocessor.TextProcessor/CountWords
# CountCharacters
grpcurl -plaintext -d '{"text":"abc xyz"}' localhost:50052 textprocessor.TextProcessor/CountCharacters
# Listar métodos via gateway
grpcurl -plaintext localhost:4001 list textprocessor.TextProcessor
```

## 10. Estrutura de portas (resumo)

| Componente        | Porta | Protocolo |
| ----------------- | ----- | --------- |
| server-a (Python) | 50051 | gRPC      |
| server-b (Go)     | 50052 | gRPC      |
| gateway (Node)    | 4001  | gRPC      |
| Envoy             | 8080  | gRPC-Web  |
| Frontend dev      | 3000  | HTTP      |

## 11. Encerrar tudo

```bash
docker stop envoy
pkill -f server.js || true
pkill -f main.py || true
pkill -f server-b-chars || true
```

Se usar venv:

```bash
deactivate
```

## Versão Kubernetes com ambiente Docker

### Pré-requisitos

- Docker instalado e funcionando (`docker ps` deve funcionar)
- kubectl instalado
- Cluster Kubernetes (minikube)

### Como Rodar

```bash
# 1. Iniciar cluster (escolha um)
minikube start

# 2. Buildar docker-files(Na raiz do projeto)
eval $(minikube docker-env)

docker build -t server-a-words:latest server-a-words
docker build -t server-b-chars:latest server-b-chars
docker build -t gateway-stub:latest -f gateway-stub/Dockerfile .
docker build -t frontend-web:latest frontend-web

# Deploy no Kubernetes
cd k8s
./deploy.sh

# 3. Acessar (em terminais separados)
kubectl port-forward -n grpc-textprocessor service/frontend-service 3000:80
kubectl port-forward -n grpc-textprocessor service/envoy-service 8080:8080

# 3.1 Verificar se tudo esta executando corretamente
cd k8s
./verify.sh

# 4. Abri link da aplicação
Frontend: http://localhost:3000

# 5. Ver logs dos pods:
kubectl logs -n grpc-textprocessor -l app=server-a -f --tail=50
kubectl logs -n grpc-textprocessor -l app=server-b -f --tail=50
kubectl logs -n grpc-textprocessor -l app=frontend -f --tail=50

```

### Como Parar

```bash
# Remover do Kubernetes
cd k8s
./cleanup.sh

# Parar cluster (opcional)
minikube stop
```

### O que é Criado

- **5 serviços** com 2 replicas cada (total: 10 pods)
- **Load balancers** automáticos
- **Service discovery** interno
- **Configurações** via ConfigMaps
- **Prometheus** para coleta de métricas
- **Grafana** para visualização de dashboards
- **HPA (Horizontal Pod Autoscaler)** para auto-scaling baseado em CPU

---

## 🔥 Observabilidade e Teste de Stress (Trabalho 3)

### Visão Geral

O sistema foi estendido com funcionalidades de observabilidade completa:

- **Métricas Prometheus** em todos os serviços (Server-A, Server-B, Gateway)
- **Dashboards Grafana** para visualização em tempo real
- **Auto-Scaling (HPA)** baseado em uso de CPU
- **Interface de Teste de Stress** no frontend para simular carga

### Arquitetura de Observabilidade

```
Frontend → [stress_level via metadata] → Gateway → Server-A/B
                                            ↓
                                      Métricas HTTP
                                            ↓
┌──────────────┐      ┌──────────────┐      ┌──────────────┐
│  Server-A    │ ───► │  Prometheus  │ ───► │   Grafana    │
│  :8000       │      │  :9090       │      │   :3000      │
└──────────────┘      └──────────────┘      └──────────────┘
┌──────────────┐           │                      │
│  Server-B    │ ──────────┘                      │
│  :8001       │                                  │
└──────────────┘                                  ▼
┌──────────────┐                          [Dashboards]
│  Gateway     │                          - Overview
│  :9090       │                          - Kubernetes/HPA
└──────────────┘
```

### Métricas Coletadas

#### Server-A (Python - porta 8000)

- `requests_total`: Total de requisições processadas
- `request_duration_seconds`: Histograma de duração das requisições
- `words_processed_total`: Total de palavras processadas
- `cpu_usage_percent`: Uso de CPU em porcentagem
- `memory_usage_bytes`: Uso de memória em bytes

#### Server-B (Go - porta 8001)

- `server_b_requests_total`: Total de requisições
- `server_b_request_duration_seconds`: Duração das requisições
- `server_b_chars_processed_total`: Total de caracteres processados
- `server_b_cpu_usage_percent`: Uso de CPU
- `server_b_memory_usage_bytes`: Uso de memória

#### Gateway (Node.js - porta 9090)

- `gateway_requests_total`: Total de requisições por método
- `gateway_request_duration_seconds`: Duração das requisições
- `gateway_active_connections`: Conexões ativas

### Como Usar o Sistema de Stress

#### 1. Acessar o Frontend

```bash
# Port-forward do Envoy (se usando Kubernetes)
kubectl port-forward -n grpc-textprocessor service/envoy-service 8080:8080

# Em outro terminal, acesse
http://localhost:3000
```

#### 2. Interface de Teste de Stress

Na página do frontend, você encontrará uma nova seção **"🔥 Teste de Stress do Sistema"**:

1. **Ativar Modo Stress**: Toggle para habilitar/desabilitar o modo stress
2. **Slider de Nível (0-10)**:
   - 0 = Sem stress (processamento normal)
   - 1-3 = Stress leve
   - 4-7 = Stress moderado
   - 8-10 = Stress extremo
3. **Botão "💥 TESTE DE RAJADA"**: Envia 20 requisições simultâneas

#### 3. O que Acontece em Cada Nível

O `stress_level` controla a intensidade do processamento:

- **Operações CPU-bound**:

  - Análise de frequência de palavras/caracteres
  - Cálculo de n-grams (Server-A)
  - Cálculo de entropia de Shannon (Server-B)
  - Hash loops: `stress_level * 5000` iterações de SHA256
  - Validações regex e processamento de strings

- **Delays artificiais**:
  - Base: 50ms
  - Adicional: `stress_level * 100ms`
  - Exemplo: stress=10 → 50ms + 1000ms = 1.05s por requisição

#### 4. Monitorar Auto-Scaling

```bash
# Terminal 1: Monitorar HPAs em tempo real
watch -n 1 kubectl get hpa -n grpc-textprocessor

# Terminal 2: Ver métricas de CPU
watch -n 1 kubectl top pods -n grpc-textprocessor

# Terminal 3: Ver pods escalando
watch -n 1 'kubectl get pods -n grpc-textprocessor | grep server'
```

**Comportamento do HPA:**

- **Target**: 50% de CPU
- **Min Replicas**: 1
- **Max Replicas**: 10
- **Scale Up**: Rápido (15s, dobra pods ou +2)
- **Scale Down**: Conservador (30s, reduz 50% ou -1)

### Acessar Ferramentas de Observabilidade

#### Prometheus (Métricas Brutas)

```bash
kubectl port-forward -n grpc-textprocessor service/prometheus-service 9090:9090
```

Acesse: http://localhost:9090

**Queries úteis:**

```promql
# Taxa de requisições por serviço
rate(requests_total[1m])
rate(server_b_requests_total[1m])
rate(gateway_requests_total[1m])

# Uso de CPU
cpu_usage_percent
server_b_cpu_usage_percent

# Latência p95
histogram_quantile(0.95, rate(request_duration_seconds_bucket[5m]))

# Status do HPA
kube_horizontalpodautoscaler_status_current_replicas{namespace="grpc-textprocessor"}
```

#### Grafana (Dashboards Visuais)

```bash
kubectl port-forward -n grpc-textprocessor service/grafana-service 3000:3000
```

Acesse: http://localhost:3000

- **Usuário**: admin
- **Senha**: admin

**Dashboards Disponíveis:**

1. **PSPD - Visão Geral do Sistema**

   - Taxa de requisições por serviço
   - Uso de CPU e Memória
   - Latência (p95) das requisições
   - Taxa de processamento (palavras/s, caracteres/s)
   - Gauges de total de requisições

2. **PSPD - Recursos Kubernetes & HPA**
   - Número de pods por serviço
   - Status dos serviços (up/down)
   - Réplicas atuais do HPA
   - CPU Utilization vs Target (50%)
   - Requests e Limits de recursos

### Exemplo de Teste Completo

```bash
# 1. Verificar setup inicial
cd k8s
./verify.sh

# 2. Abrir terminais de monitoramento
# Terminal 1:
watch -n 1 kubectl get hpa -n grpc-textprocessor

# Terminal 2:
watch -n 1 kubectl top pods -n grpc-textprocessor

# 3. Abrir Grafana
kubectl port-forward -n grpc-textprocessor service/grafana-service 3000:3000
# Acesse http://localhost:3000 e abra o dashboard "PSPD - Recursos Kubernetes & HPA"

# 4. No Frontend (http://localhost:3000):
#    - Ative "Modo Stress"
#    - Configure nível 8-10
#    - Clique em "TESTE DE RAJADA" 5-10 vezes
#    - Aguarde 30-60 segundos

# 5. Observe:
#    - CPU subindo nos pods (Terminal 2)
#    - HPA escalando pods (Terminal 1)
#    - Grafana mostrando métricas em tempo real
#    - Novas réplicas aparecendo: kubectl get pods -n grpc-textprocessor
```

### Verificar Métricas Manualmente

```bash
# Server-A
kubectl port-forward -n grpc-textprocessor service/server-a-service 8000:8000
curl http://localhost:8000/metrics

# Server-B
kubectl port-forward -n grpc-textprocessor service/server-b-service 8001:8001
curl http://localhost:8001/metrics

# Gateway
kubectl port-forward -n grpc-textprocessor service/gateway-service 9090:9090
curl http://localhost:9090/metrics
```

### Configuração do Metrics Server (Necessário para HPA)

O HPA requer o Metrics Server para funcionar:

```bash
# Habilitar no minikube
minikube addons enable metrics-server

# Verificar
kubectl get deployment metrics-server -n kube-system

# Aguardar disponibilidade
kubectl wait --for=condition=available --timeout=300s deployment/metrics-server -n kube-system

# Testar
kubectl top nodes
kubectl top pods -n grpc-textprocessor
```

**Documentação completa**: Ver `docs/kubernetes-setup.md` para instruções detalhadas de setup e troubleshooting.

### Troubleshooting Observabilidade

#### HPA mostra "<unknown>" para CPU

```bash
# Aguardar 1-2 minutos após deploy
# Verificar se metrics-server está funcionando
kubectl top nodes

# Verificar se pods têm resource requests definidos
kubectl describe pod -n grpc-textprocessor | grep -A 5 "Requests"
```

#### Prometheus não está coletando métricas

```bash
# Verificar logs
kubectl logs -n grpc-textprocessor -l app=prometheus

# Verificar targets no Prometheus UI
# Acesse http://localhost:9090/targets
```

#### Grafana não mostra dados

```bash
# Verificar se datasource está configurado
kubectl logs -n grpc-textprocessor -l app=grafana

# No Grafana UI, ir em Configuration > Data Sources
# Verificar se Prometheus está "Working"
```

---
