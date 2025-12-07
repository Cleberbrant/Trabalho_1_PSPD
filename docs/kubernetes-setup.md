# Kubernetes Setup - PSPD Trabalho 3

Este documento contém as instruções para configurar o ambiente Kubernetes com suporte a métricas e auto-scaling (HPA).

## Pré-requisitos

- **Minikube** instalado e funcionando
- **kubectl** configurado
- **Docker** para build das imagens

## 1. Iniciar Minikube

```bash
# Iniciar minikube com recursos adequados
minikube start --cpus=4 --memory=4096 --driver=docker

# Verificar status
minikube status
```

## 2. Habilitar Métricas Server

O Metrics Server é necessário para o HPA funcionar corretamente.

```bash
# Habilitar metrics-server no minikube
minikube addons enable metrics-server

# Verificar se o metrics-server está rodando
kubectl get deployment metrics-server -n kube-system

# Aguardar até que esteja pronto
kubectl wait --for=condition=available --timeout=300s deployment/metrics-server -n kube-system
```

### Verificação do Metrics Server

```bash
# Verificar se as métricas de nodes estão disponíveis
kubectl top nodes

# Verificar se as métricas de pods estão disponíveis (após deploy)
kubectl top pods -n pspd
```

Se houver erros, pode ser necessário aplicar patch:

```bash
kubectl patch deployment metrics-server -n kube-system --type='json' -p='[
  {
    "op": "add",
    "path": "/spec/template/spec/containers/0/args/-",
    "value": "--kubelet-insecure-tls"
  }
]'
```

## 3. Instalar Kube-State-Metrics (Opcional)

O kube-state-metrics fornece métricas adicionais sobre objetos Kubernetes para dashboards mais detalhados.

```bash
# Criar namespace para monitoramento (se não existir)
kubectl create namespace pspd

# Aplicar kube-state-metrics
kubectl apply -f https://raw.githubusercontent.com/kubernetes/kube-state-metrics/master/examples/standard/cluster-role.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/kube-state-metrics/master/examples/standard/cluster-role-binding.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/kube-state-metrics/master/examples/standard/service-account.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/kube-state-metrics/master/examples/standard/service.yaml
kubectl apply -f https://raw.githubusercontent.com/kubernetes/kube-state-metrics/master/examples/standard/deployment.yaml

# Verificar deployment
kubectl get deployment kube-state-metrics -n kube-system
```

### Alternativa: Instalar via Minikube Addon

```bash
# Verificar addons disponíveis
minikube addons list

# Se disponível, habilitar
# minikube addons enable kube-state-metrics
```

## 4. Configurar Docker Environment

Para usar as imagens locais no Minikube:

```bash
# Configurar shell para usar docker daemon do minikube
eval $(minikube docker-env)

# Verificar
docker ps

# Build das imagens (executar na raiz do projeto)
docker build -t server-a-words:latest -f server-a-words/Dockerfile .
docker build -t server-b-chars:latest -f server-b-chars/Dockerfile .
docker build -t gateway-stub:latest -f gateway-stub/Dockerfile .
docker build -t frontend-web:latest -f frontend-web/Dockerfile .
```

## 5. Deploy da Aplicação

```bash
# Executar script de deploy
cd k8s
./deploy.sh

# Ou aplicar manualmente em ordem
kubectl apply -f 00-namespace-configmap.yaml
kubectl apply -f 01-server-a.yaml
kubectl apply -f 02-server-b.yaml
kubectl apply -f 03-gateway.yaml
kubectl apply -f 04-envoy.yaml
kubectl apply -f 05-frontend.yaml
kubectl apply -f 06-prometheus.yaml
kubectl apply -f 07-grafana.yaml
kubectl apply -f 08-hpa-server-a.yaml
kubectl apply -f 09-hpa-server-b.yaml
```

## 6. Verificar Deployment

```bash
# Verificar pods
kubectl get pods -n pspd

# Verificar services
kubectl get svc -n pspd

# Verificar HPAs
kubectl get hpa -n pspd

# Verificar métricas dos pods
kubectl top pods -n pspd

# Logs de um pod específico
kubectl logs -f <pod-name> -n pspd
```

## 7. Acessar Serviços

### Frontend (via Envoy)

```bash
minikube service envoy-service -n pspd --url
# Ou usar port-forward
kubectl port-forward svc/envoy-service 8080:8080 -n pspd
# Acesse: http://localhost:8080
```

### Prometheus

```bash
kubectl port-forward svc/prometheus-service 9090:9090 -n pspd
# Acesse: http://localhost:9090
```

### Grafana

```bash
kubectl port-forward svc/grafana-service 3000:3000 -n pspd
# Acesse: http://localhost:3000
# Usuário: admin
# Senha: admin
```

### Métricas dos Serviços

```bash
# Server-A
kubectl port-forward svc/server-a-service 8000:8000 -n pspd
curl http://localhost:8000/metrics

# Server-B
kubectl port-forward svc/server-b-service 8001:8001 -n pspd
curl http://localhost:8001/metrics

# Gateway
kubectl port-forward svc/gateway-service 9090:9090 -n pspd
curl http://localhost:9090/metrics
```

## 8. Testar Auto-Scaling

### Monitorar HPA em tempo real

```bash
watch -n 1 kubectl get hpa -n pspd
```

### Gerar carga de stress

1. Acesse o frontend
2. Ative o "Modo Stress"
3. Configure o nível de stress (5-10)
4. Execute "Teste de Rajada" múltiplas vezes
5. Observe os pods escalando no comando watch acima

### Observar escalação

```bash
# Terminal 1: Monitorar HPAs
watch -n 1 'kubectl get hpa -n pspd && echo && kubectl get pods -n pspd'

# Terminal 2: Monitorar métricas de CPU
watch -n 1 kubectl top pods -n pspd

# Terminal 3: Logs do HPA
kubectl logs -f deployment/server-a-deployment -n pspd
```

## 9. Troubleshooting

### Metrics Server não funciona

```bash
# Verificar logs
kubectl logs -n kube-system deployment/metrics-server

# Restart do metrics-server
kubectl rollout restart deployment metrics-server -n kube-system

# Verificar se os nodes estão reportando métricas
kubectl get --raw /apis/metrics.k8s.io/v1beta1/nodes
```

### HPA mostra "<unknown>" para CPU

```bash
# Aguarde 1-2 minutos após o deploy
# Verifique se o metrics-server está coletando dados
kubectl get --raw /apis/metrics.k8s.io/v1beta1/namespaces/pspd/pods

# Verifique se os pods têm resource requests definidos
kubectl describe pod <pod-name> -n pspd | grep -A 5 "Requests"
```

### Pods não iniciam

```bash
# Verificar eventos
kubectl get events -n pspd --sort-by='.lastTimestamp'

# Descrever pod com problema
kubectl describe pod <pod-name> -n pspd

# Verificar logs
kubectl logs <pod-name> -n pspd
```

### Imagens não encontradas

```bash
# Reconfigurar docker environment
eval $(minikube docker-env)

# Rebuild imagens
cd .. # voltar para raiz
docker build -t server-a-words:latest -f server-a-words/Dockerfile .
docker build -t server-b-chars:latest -f server-b-chars/Dockerfile .
docker build -t gateway-stub:latest -f gateway-stub/Dockerfile .

# Verificar imagens no minikube
docker images | grep server
```

## 10. Limpeza

```bash
# Remover todos os recursos
cd k8s
./cleanup.sh

# Ou manualmente
kubectl delete namespace pspd

# Parar minikube
minikube stop

# Deletar cluster (se necessário)
minikube delete
```

## 11. Comandos Úteis

```bash
# Ver descrição completa do HPA
kubectl describe hpa server-a-hpa -n pspd

# Ver eventos de escalação
kubectl get events -n pspd --field-selector involvedObject.kind=HorizontalPodAutoscaler

# Forçar atualização do HPA
kubectl patch hpa server-a-hpa -n pspd -p '{"spec":{"minReplicas":2}}'

# Ver configuração do metrics-server
kubectl get configmap -n kube-system

# Testar query Prometheus
kubectl port-forward svc/prometheus-service 9090:9090 -n pspd
# Acesse http://localhost:9090 e teste queries como:
# - rate(requests_total[1m])
# - cpu_usage_percent
# - kube_horizontalpodautoscaler_status_current_replicas
```

## Recursos Adicionais

- [Kubernetes Metrics Server](https://github.com/kubernetes-sigs/metrics-server)
- [Kubernetes HPA](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/)
- [Prometheus Kubernetes](https://prometheus.io/docs/prometheus/latest/configuration/configuration/#kubernetes_sd_config)
- [Grafana Dashboards](https://grafana.com/grafana/dashboards/)
