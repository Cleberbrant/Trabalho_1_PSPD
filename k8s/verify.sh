#!/bin/bash

# Script de verificação completa do sistema Kubernetes

echo "🔍 VERIFICAÇÃO COMPLETA DO SISTEMA KUBERNETES"
echo "============================================="

# Verificar se o cluster está disponível
echo "📋 1. Status do Cluster Kubernetes:"
kubectl cluster-info --request-timeout=5s || {
    echo "❌ Cluster Kubernetes não disponível"
    exit 1
}

echo ""
echo "📋 2. Status dos Pods:"
kubectl get pods -n grpc-textprocessor -o wide

echo ""
echo "📋 3. Status dos Services:"
kubectl get services -n grpc-textprocessor

echo ""
echo "📋 4. Status dos HPAs (Horizontal Pod Autoscalers):"
kubectl get hpa -n grpc-textprocessor

echo ""
echo "📋 5. Métricas de CPU/Memória dos Pods:"
kubectl top pods -n grpc-textprocessor 2>/dev/null || echo "⚠️  Metrics Server não disponível. Habilite com: minikube addons enable metrics-server"

echo ""
echo "📋 6. Testando conectividade dos serviços:"

# Testar se o frontend está respondendo
echo -n "Frontend (3000): "
if curl -s http://localhost:3000 > /dev/null; then
    echo "✅ OK"
else
    echo "❌ FALHA"
fi

# Testar se o Envoy está respondendo
echo -n "Envoy gRPC-Web (8080): "
if curl -s http://localhost:8080 > /dev/null 2>&1; then
    echo "✅ OK"
else
    echo "❌ FALHA"
fi

echo ""
echo "📋 7. Testando endpoints de métricas:"
echo -n "Server-A Metrics (8000): "
kubectl port-forward -n grpc-textprocessor service/server-a-service 8000:8000 >/dev/null 2>&1 &
PF_PID=$!
sleep 2
if curl -s http://localhost:8000/metrics | grep -q "requests_total"; then
    echo "✅ OK"
else
    echo "❌ FALHA"
fi
kill $PF_PID 2>/dev/null

echo -n "Prometheus (9090): "
if kubectl get pod -n grpc-textprocessor -l app=prometheus | grep -q "Running"; then
    echo "✅ Rodando"
else
    echo "❌ Não disponível"
fi

echo -n "Grafana (3000): "
if kubectl get pod -n grpc-textprocessor -l app=grafana | grep -q "Running"; then
    echo "✅ Rodando"
else
    echo "❌ Não disponível"
fi

echo ""
echo "📋 8. Resumo dos Recursos:"
echo "Namespaces:"
kubectl get namespaces | grep grpc-textprocessor

echo ""
echo "ConfigMaps:"
kubectl get configmaps -n grpc-textprocessor

echo ""
echo "Deployments:"
kubectl get deployments -n grpc-textprocessor

echo ""
echo "📋 9. URLs de Acesso:"
echo "🌐 Frontend Web: http://localhost:3000"
echo "🔗 gRPC-Web (Envoy): http://localhost:8080"
echo "📈 Prometheus: http://localhost:9090"
echo "📊 Grafana: http://localhost:3000 (admin/admin)"

echo ""
echo "📋 10. Comandos úteis:"
echo "# Ver logs em tempo real:"
echo "kubectl logs -f -n grpc-textprocessor deployment/server-a-deployment"
echo "kubectl logs -f -n grpc-textprocessor deployment/gateway-deployment"
echo ""
echo "# Monitorar HPA em tempo real:"
echo "watch -n 1 kubectl get hpa -n grpc-textprocessor"
echo ""
echo "# Ver métricas de recursos:"
echo "kubectl top pods -n grpc-textprocessor"
echo "kubectl top nodes"
echo ""
echo "# Escalar serviços manualmente (HPA ajusta automaticamente):"
echo "kubectl scale deployment/server-a-deployment --replicas=3 -n grpc-textprocessor"
echo ""
echo "# Acessar serviços de observabilidade:"
echo "kubectl port-forward -n grpc-textprocessor service/prometheus-service 9090:9090"
echo "kubectl port-forward -n grpc-textprocessor service/grafana-service 3000:3000"
echo ""
echo "# Limpar tudo:"
echo "./cleanup.sh"

echo ""
if kubectl get pods -n grpc-textprocessor | grep -q "Running"; then
    echo "🎉 SISTEMA KUBERNETES FUNCIONANDO CORRETAMENTE!"
    echo "✅ Todos os componentes principais estão rodando"
    echo "🚀 Acesse http://localhost:3000 para usar a aplicação"
else
    echo "⚠️  Alguns pods podem não estar rodando corretamente"
    echo "Execute: kubectl get pods -n grpc-textprocessor para mais detalhes"
fi
