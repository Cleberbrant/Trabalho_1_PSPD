# Guia de Deploy no Kubernetes - Passo a Passo

## 📋 Pré-requisitos

Antes de começar, certifique-se de ter:

- **Minikube** instalado e rodando
- **kubectl** instalado
- **Docker** rodando

## 🚀 Passo 1: Preparar o Cluster Kubernetes

### 1.1 Iniciar o Minikube (se não estiver rodando)

```bash
minikube start --cpus=4 --memory=8192
```

> 💡 Usamos 4 CPUs e 8GB RAM para ter recursos suficientes para todos os serviços + Prometheus + Grafana

### 1.2 Habilitar o Metrics Server (necessário para HPA)

```bash
minikube addons enable metrics-server
```

### 1.3 Verificar que o Metrics Server está rodando

```bash
kubectl get deployment metrics-server -n kube-system
```

Aguarde até ver `READY 1/1`.

## 🏗️ Passo 2: Build das Imagens Docker

O Minikube usa seu próprio Docker daemon. Configure seu terminal para usar o Docker do Minikube:

```bash
eval $(minikube docker-env)
```

> ⚠️ **IMPORTANTE**: Execute este comando em CADA terminal novo que você abrir!

### 2.1 Build do Server A (Python)

```bash
cd ~/workspace/PSPD/trabalho_1/server-a-words
docker build -t server-a-words:latest .
```

### 2.2 Build do Server B (Go)

```bash
cd ~/workspace/PSPD/trabalho_1/server-b-chars
docker build -t server-b-chars:latest .
```

### 2.3 Build do Gateway (Node.js)

```bash
cd ~/workspace/PSPD/trabalho_1/gateway-stub
docker build -t gateway-stub:latest .
```

### 2.4 Build do Frontend (TypeScript/Vite)

```bash
cd ~/workspace/PSPD/trabalho_1/frontend-web
docker build -t frontend-web:latest .
```

### 2.5 Verificar as imagens

```bash
docker images | grep -E "server-a-words|server-b-chars|gateway-stub|frontend-web"
```

Você deve ver as 4 imagens listadas com a tag `latest`.

## 📦 Passo 3: Deploy no Kubernetes

Volte para o diretório raiz:

```bash
cd ~/workspace/PSPD/trabalho_1
```

### 3.1 Usar o script de deploy automático

```bash
cd k8s
chmod +x deploy.sh
./deploy.sh
```

O script irá:

1. Criar o namespace `grpc-textprocessor`
2. Aplicar todos os manifestos na ordem correta
3. Aguardar os deployments ficarem prontos

### 3.2 OU Deploy manual (se preferir)

Se quiser fazer manualmente para entender cada etapa:

```bash
cd k8s

# 1. Namespace e ConfigMap
kubectl apply -f 00-namespace-configmap.yaml

# 2. Server A
kubectl apply -f 01-server-a.yaml

# 3. Server B
kubectl apply -f 02-server-b.yaml

# 4. Gateway
kubectl apply -f 03-gateway.yaml

# 5. Envoy Proxy
kubectl apply -f 04-envoy.yaml

# 6. Frontend
kubectl apply -f 05-frontend.yaml

# 7. Prometheus
kubectl apply -f 06-prometheus.yaml

# 8. Grafana
kubectl apply -f 07-grafana.yaml

# 9. HPA - Server A
kubectl apply -f 08-hpa-server-a.yaml

# 10. HPA - Server B
kubectl apply -f 09-hpa-server-b.yaml
```

## ✅ Passo 4: Verificar o Deploy

### 4.1 Verificar todos os pods

```bash
kubectl get pods -n grpc-textprocessor
```

Aguarde até que todos os pods estejam com status `Running` e `READY 1/1` (ou 2/2 para Envoy).

### 4.2 Usar o script de verificação

```bash
cd ~/workspace/PSPD/trabalho_1/k8s
chmod +x verify.sh
./verify.sh
```

Este script verifica:

- Status dos pods
- Status dos services
- Status dos HPAs
- Se o Metrics Server está funcionando

### 4.3 Verificar os HPAs especificamente

```bash
kubectl get hpa -n grpc-textprocessor
```

Você deve ver algo como:

```
NAME              REFERENCE                    TARGETS   MINPODS   MAXPODS   REPLICAS
server-a-hpa      Deployment/server-a-deploy   0%/50%    1         10        1
server-b-hpa      Deployment/server-b-deploy   0%/50%    1         10        1
```

> ⚠️ Se a coluna TARGETS mostrar `<unknown>`, aguarde ~30 segundos. O Metrics Server precisa coletar as primeiras métricas.

## 🌐 Passo 5: Acessar as Aplicações

### 5.1 Expor o Frontend

Em um **novo terminal**:

```bash
kubectl port-forward -n grpc-textprocessor service/frontend-service 3000:3000
```

Acesse: **http://localhost:3000**

### 5.2 Expor o Prometheus

Em **outro terminal**:

```bash
kubectl port-forward -n grpc-textprocessor service/prometheus-service 9091:9090
```

Acesse: **http://localhost:9091**

### 5.3 Expor o Grafana

Em **outro terminal**:

```bash
kubectl port-forward -n grpc-textprocessor service/grafana-service 3001:3000
```

Acesse: **http://localhost:3001**

- **Usuário**: admin
- **Senha**: admin123

## 🧪 Passo 6: Testar o Sistema Completo

### 6.1 Teste Básico

1. Acesse **http://localhost:3000**
2. Digite um texto na caixa de entrada
3. Clique em **"Process Text"**
4. Verifique que aparecem:
   - Contagem de palavras
   - Contagem de caracteres
   - Tempo de processamento

### 6.2 Teste de Stress

1. **Habilite o modo stress** (toggle)
2. Ajuste o **nível de stress** (0-10):
   - 0-3: Baixo (processamento leve)
   - 4-6: Médio (processamento moderado)
   - 7-10: Alto (processamento intenso)
3. Digite um **texto grande** (quanto maior, melhor para visualizar)
4. Clique em **"Burst Test (20 requests)"**

### 6.3 Monitorar o Auto-Scaling

Em **outro terminal**, monitore os HPAs em tempo real:

```bash
watch -n 2 'kubectl get hpa -n grpc-textprocessor'
```

Durante o teste de stress, você verá:

- **TARGETS**: Uso de CPU subir (ex: 85%/50%)
- **REPLICAS**: Número de réplicas aumentar (ex: 1 → 3 → 5)

### 6.4 Monitorar os Pods

Em **outro terminal**:

```bash
watch -n 2 'kubectl get pods -n grpc-textprocessor -o wide'
```

Você verá novos pods sendo criados durante o stress.

## 📊 Passo 7: Visualizar no Grafana

1. Acesse **http://localhost:3001**
2. Login: **admin** / **admin123**
3. Vá em **Dashboards** (menu lateral esquerdo, ícone de 4 quadrados)
4. Você verá 2 dashboards:

### Dashboard 1: **gRPC Text Processor - Overview**

- Request Rate (req/s)
- Request Latency (ms)
- Error Rate (%)
- Active Connections
- CPU Usage por serviço
- Memory Usage por serviço

### Dashboard 2: **gRPC Text Processor - Kubernetes & HPA**

- HPA Current Replicas (Server A e B)
- HPA Desired Replicas
- CPU Utilization vs Target
- Pod Count por serviço
- Pod Restart Count

## 🔍 Passo 8: Monitorar Métricas no Prometheus

1. Acesse **http://localhost:9091**
2. Clique em **"Graph"**
3. Teste algumas queries:

### Query 1: Request Rate

```promql
sum(rate(grpc_requests_total[1m])) by (service)
```

### Query 2: CPU Usage por Serviço

```promql
sum(rate(process_cpu_seconds_total[1m])) by (service)
```

### Query 3: Latência Média

```promql
histogram_quantile(0.95, sum(rate(grpc_request_duration_seconds_bucket[1m])) by (le, service))
```

### Query 4: HPA Replicas

```promql
kube_horizontalpodautoscaler_status_current_replicas
```

## 📈 Passo 9: Demonstração Completa

Para uma demonstração impressionante:

1. **Abra 4 terminais lado a lado**:

   - Terminal 1: `watch -n 2 'kubectl get hpa -n grpc-textprocessor'`
   - Terminal 2: `watch -n 2 'kubectl get pods -n grpc-textprocessor'`
   - Terminal 3: Frontend (http://localhost:3000)
   - Terminal 4: Grafana Dashboard K8s (http://localhost:3001)

2. **Execute stress test**:

   - Habilite stress mode
   - Nível 8-10
   - Texto grande
   - Clique "Burst Test" **várias vezes** (3-5 vezes com intervalo de 5 segundos)

3. **Observe em tempo real**:

   - Terminal 1: CPU% subindo, réplicas aumentando
   - Terminal 2: Novos pods sendo criados (ContainerCreating → Running)
   - Grafana: Gráficos mostrando escala automática
   - Frontend: Requisições sendo processadas

4. **Após ~30 segundos sem stress**:
   - HPA começa a fazer scale-down
   - Pods são terminados gradualmente
   - Sistema volta ao estado normal (1 réplica)

## 🛠️ Comandos Úteis

### Ver logs de um serviço específico

```bash
# Server A
kubectl logs -n grpc-textprocessor -l app=server-a --tail=50 -f

# Server B
kubectl logs -n grpc-textprocessor -l app=server-b --tail=50 -f

# Gateway
kubectl logs -n grpc-textprocessor -l app=gateway --tail=50 -f

# Prometheus
kubectl logs -n grpc-textprocessor -l app=prometheus --tail=50 -f
```

### Ver métricas de CPU/Memory em tempo real

```bash
kubectl top pods -n grpc-textprocessor
```

### Escalar manualmente (para testes)

```bash
# Aumentar para 5 réplicas
kubectl scale deployment server-a-deploy -n grpc-textprocessor --replicas=5

# Voltar para 1
kubectl scale deployment server-a-deploy -n grpc-textprocessor --replicas=1
```

### Descrever um HPA (ver eventos)

```bash
kubectl describe hpa server-a-hpa -n grpc-textprocessor
```

### Ver eventos do namespace

```bash
kubectl get events -n grpc-textprocessor --sort-by='.lastTimestamp'
```

## 🧹 Limpeza (quando terminar)

### Remover apenas a aplicação (manter Minikube)

```bash
cd ~/workspace/PSPD/trabalho_1/k8s
chmod +x cleanup.sh
./cleanup.sh
```

### Parar o Minikube

```bash
minikube stop
```

### Deletar o Minikube completamente

```bash
minikube delete
```

## 🐛 Troubleshooting

### Problema: Pods ficam em "ImagePullBackOff"

**Causa**: Imagens Docker não foram construídas no daemon do Minikube.

**Solução**:

```bash
eval $(minikube docker-env)
# Rebuildar as imagens
cd server-a-words && docker build -t server-a-words:latest .
# Repetir para todos os serviços
```

### Problema: HPA mostra TARGETS como "<unknown>"

**Causa**: Metrics Server não está coletando métricas ainda, ou pods não estão reportando métricas.

**Solução**:

```bash
# Verificar Metrics Server
kubectl get deployment metrics-server -n kube-system

# Aguardar 30-60 segundos
# Verificar se pods têm resources definidos
kubectl describe pod -n grpc-textprocessor -l app=server-a | grep -A 5 "Requests"
```

### Problema: Frontend não conecta no Envoy

**Causa**: Port-forward não está rodando ou porta incorreta.

**Solução**:

```bash
# Verificar se o service está correto
kubectl get svc -n grpc-textprocessor

# Port-forward do frontend
kubectl port-forward -n grpc-textprocessor service/frontend-service 3000:3000
```

### Problema: Grafana não mostra dados

**Causa**: Prometheus não está coletando métricas ou datasource não está configurado.

**Solução**:

```bash
# Verificar targets do Prometheus
# Acesse: http://localhost:9091/targets
# Todos devem estar "UP"

# Se algum estiver DOWN, verificar logs
kubectl logs -n grpc-textprocessor -l app=prometheus
```

## 📚 Próximos Passos

Após o deploy funcionar:

1. ✅ Teste diferentes níveis de stress (0-10)
2. ✅ Observe o comportamento do HPA em cada nível
3. ✅ Explore os dashboards do Grafana
4. ✅ Experimente queries customizadas no Prometheus
5. ✅ Ajuste os thresholds do HPA (editar `08-hpa-server-a.yaml` e `09-hpa-server-b.yaml`)
6. ✅ Teste com diferentes tamanhos de texto

## 🎯 Demonstração para Apresentação

**Roteiro sugerido**:

1. **Introdução** (2 min)

   - Explicar arquitetura: Frontend → Envoy → Gateway → [Server-A, Server-B]
   - Mostrar stack de observabilidade: Prometheus + Grafana
   - Explicar HPA (Horizontal Pod Autoscaler)

2. **Estado Inicial** (1 min)

   - Mostrar `kubectl get pods` (1 réplica de cada)
   - Mostrar `kubectl get hpa` (0% CPU)
   - Mostrar Grafana Dashboard

3. **Teste de Stress** (3 min)

   - Executar burst test com nível 8-10
   - Mostrar em tempo real:
     - CPU subindo no HPA
     - Novos pods sendo criados
     - Gráficos no Grafana
     - Requisições sendo processadas

4. **Scale Down** (2 min)

   - Parar de enviar requisições
   - Mostrar HPA fazendo scale-down após 30s
   - Explicar política de cool-down

5. **Métricas e Insights** (2 min)
   - Mostrar queries no Prometheus
   - Explorar dashboards do Grafana
   - Destacar latência, throughput, error rate

**Total**: ~10 minutos

---

## ✅ Checklist Final

Antes da apresentação, certifique-se:

- [ ] Minikube está rodando com recursos adequados (4 CPUs, 8GB RAM)
- [ ] Metrics Server está habilitado e funcionando
- [ ] Todas as 4 imagens Docker foram construídas no daemon do Minikube
- [ ] Todos os manifestos foram aplicados (10 arquivos YAML)
- [ ] Todos os pods estão Running
- [ ] HPAs mostram TARGETS (não `<unknown>`)
- [ ] Port-forwards estão ativos (Frontend, Prometheus, Grafana)
- [ ] Dashboards do Grafana estão carregando dados
- [ ] Prometheus mostra todos os targets como UP
- [ ] Teste de stress funciona e escala pods
- [ ] Terminal com `watch` dos HPAs está preparado
- [ ] Terminal com `watch` dos pods está preparado

---

**Boa sorte na apresentação! 🚀**
