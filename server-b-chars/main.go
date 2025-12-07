package main

import (
	"context"
	"crypto/sha256"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"time"
	"unicode/utf8"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"github.com/shirou/gopsutil/v3/process"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"

	"server-b-chars/textprocessorpb"
)

// Métricas Prometheus
var (
	requestsTotal = prometheus.NewCounter(prometheus.CounterOpts{
		Name: "server_b_requests_total",
		Help: "Total de requisições recebidas",
	})
	requestDuration = prometheus.NewHistogram(prometheus.HistogramOpts{
		Name:    "server_b_request_duration_seconds",
		Help:    "Duração das requisições em segundos",
		Buckets: prometheus.DefBuckets,
	})
	charsProcessed = prometheus.NewGauge(prometheus.GaugeOpts{
		Name: "server_b_chars_processed_total",
		Help: "Total de caracteres processados",
	})
	cpuUsage = prometheus.NewGauge(prometheus.GaugeOpts{
		Name: "server_b_cpu_usage_percent",
		Help: "Uso de CPU em percentual",
	})
	memoryUsage = prometheus.NewGauge(prometheus.GaugeOpts{
		Name: "server_b_memory_usage_mb",
		Help: "Uso de memória em MB",
	})
)

func init() {
	prometheus.MustRegister(requestsTotal)
	prometheus.MustRegister(requestDuration)
	prometheus.MustRegister(charsProcessed)
	prometheus.MustRegister(cpuUsage)
	prometheus.MustRegister(memoryUsage)
}

// performIntensiveProcessing realiza processamento CPU-intensive
func performIntensiveProcessing(text string, stressLevel int) {
	log.Printf("🔥 Stress Level %d/10 - Iniciando processamento intensivo", stressLevel)

	// 1. Análise de distribuição de caracteres (frequência)
	charFreq := make(map[rune]int)
	for _, r := range text {
		charFreq[r]++
	}

	// 2. Cálculo de Entropia de Shannon
	totalChars := float64(len([]rune(text)))
	entropy := 0.0
	for _, count := range charFreq {
		if count > 0 {
			p := float64(count) / totalChars
			entropy -= p * math.Log2(p)
		}
	}

	// 3. Validações regex complexas (CPU-intensive)
	patterns := []string{
		`[a-zA-Z]+`,
		`[0-9]+`,
		`[^a-zA-Z0-9\s]`,
		`\b\w{5,}\b`,
	}
	for _, pattern := range patterns {
		re := regexp.MustCompile(pattern)
		_ = re.FindAllString(text, -1)
	}

	// 4. Loops de hash SHA256 (CPU-intensive)
	// Escala com stressLevel: nível 10 = 50000 iterações
	iterations := stressLevel * 5000
	for i := 0; i < iterations; i++ {
		data := []byte(fmt.Sprintf("%s_%d", text, i))
		_ = sha256.Sum256(data)
	}

	// 5. Categorização Unicode completa
	letterCount, digitCount, spaceCount, otherCount := 0, 0, 0, 0
	for _, r := range text {
		switch {
		case 'a' <= r && r <= 'z', 'A' <= r && r <= 'Z':
			letterCount++
		case '0' <= r && r <= '9':
			digitCount++
		case r == ' ' || r == '\t' || r == '\n':
			spaceCount++
		default:
			otherCount++
		}
	}

	// 6. Delay artificial moderado (simulando I/O)
	// 50ms base + até 1s no nível 10
	delay := time.Duration(50+(stressLevel*100)) * time.Millisecond
	time.Sleep(delay)

	log.Printf("✅ Processamento intensivo concluído: %d hashes, entropia: %.2f", iterations, entropy)
}

type charServer struct {
	textprocessorpb.UnimplementedTextProcessorServer
}

// Unary: conta caracteres
func (s *charServer) CountCharacters(ctx context.Context, req *textprocessorpb.TextRequest) (*textprocessorpb.CharCountResponse, error) {
	startTime := time.Now()
	requestsTotal.Inc()

	text := req.GetText()
	count := utf8.RuneCountInString(text)

	// Extrair stress_level do metadata gRPC
	stressLevel := 0
	md, ok := metadata.FromIncomingContext(ctx)
	if ok {
		if values := md.Get("stress_level"); len(values) > 0 {
			if level, err := strconv.Atoi(values[0]); err == nil {
				stressLevel = level
				// Clamp 0-10
				if stressLevel < 0 {
					stressLevel = 0
				}
				if stressLevel > 10 {
					stressLevel = 10
				}
			}
		}
	}

	log.Printf("CountCharacters '%s' -> %d (stress: %d)", truncate(text, 40), count, stressLevel)

	// Processamento intensivo se stress_level > 0
	if stressLevel > 0 {
		performIntensiveProcessing(text, stressLevel)
	}

	// Atualizar métricas
	charsProcessed.Set(float64(count))
	duration := time.Since(startTime).Seconds()
	requestDuration.Observe(duration)

	log.Printf("✅ CountCharacters concluído (duração: %.2fs)", duration)
	return &textprocessorpb.CharCountResponse{CharCount: int32(count)}, nil
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "..."
}

// startMetricsServer inicia servidor HTTP para métricas Prometheus
func startMetricsServer() {
	metricsPort := os.Getenv("METRICS_PORT")
	if metricsPort == "" {
		metricsPort = "8001"
	}

	// Handler para atualizar métricas de sistema
	http.HandleFunc("/metrics", func(w http.ResponseWriter, r *http.Request) {
		// Atualizar métricas de sistema
		proc, err := process.NewProcess(int32(os.Getpid()))
		if err == nil {
			if cpuPercent, err := proc.CPUPercent(); err == nil {
				cpuUsage.Set(cpuPercent)
			}
			if memInfo, err := proc.MemoryInfo(); err == nil {
				memoryUsage.Set(float64(memInfo.RSS) / 1024 / 1024) // MB
			}
		}

		// Servir métricas Prometheus
		promhttp.Handler().ServeHTTP(w, r)
	})

	log.Printf("📊 Servidor de métricas na porta %s", metricsPort)
	if err := http.ListenAndServe(":"+metricsPort, nil); err != nil {
		log.Fatalf("metrics server error: %v", err)
	}
}

func main() {
	// Iniciar servidor de métricas em goroutine separada
	go startMetricsServer()

	port := os.Getenv("GRPC_PORT")
	if port == "" {
		port = "50052"
	}
	lis, err := net.Listen("tcp", ":"+port)
	if err != nil {
		log.Fatalf("listen error: %v", err)
	}
	grpcServer := grpc.NewServer()
	textprocessorpb.RegisterTextProcessorServer(grpcServer, &charServer{})
	log.Printf("🚀 Servidor B (Go) na porta %s", port)
	if err := grpcServer.Serve(lis); err != nil {
		log.Fatalf("serve error: %v", err)
	}
}