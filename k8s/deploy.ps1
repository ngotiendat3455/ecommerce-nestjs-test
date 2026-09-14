# Script triển khai tự động lên Kubernetes cluster
Write-Host ">>> [1/5] Applying Namespace..." -ForegroundColor Cyan
kubectl apply -f k8s/00-namespace.yaml

Write-Host ">>> [2/5] Applying ConfigMap & Secret..." -ForegroundColor Cyan
kubectl apply -f k8s/01-configmap-secrets.yaml

Write-Host ">>> [3/5] Applying Infrastructure (Postgres, RabbitMQ, Redis, Jaeger, Prometheus, Alertmanager, Grafana)..." -ForegroundColor Cyan
kubectl apply -f k8s/02-infrastructure/

Write-Host ">>> [4/5] Applying Microservices (Catalog, Inventory, Core, Gateway)..." -ForegroundColor Cyan
kubectl apply -f k8s/03-services/

Write-Host ">>> [5/5] Applying HPA & Ingress..." -ForegroundColor Cyan
kubectl apply -f k8s/04-hpa.yaml
kubectl apply -f k8s/05-ingress.yaml

Write-Host "`n>>> Deployment completed! Checking pods status..." -ForegroundColor Green
kubectl get pods -n shopsphere
