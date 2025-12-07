import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import reflectionPkg from "grpc-reflection-js"; // CommonJS
import path from "path";
import { fileURLToPath } from "url";
import http from "http";
import promClient from "prom-client";

const { ServerReflection } = reflectionPkg || {};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, "..", "proto", "textprocessor.proto");

// Métricas Prometheus
const register = new promClient.Registry();

const requestsTotal = new promClient.Counter({
  name: "gateway_requests_total",
  help: "Total de requisições recebidas",
  labelNames: ["method"],
  registers: [register],
});

const requestDuration = new promClient.Histogram({
  name: "gateway_request_duration_seconds",
  help: "Duração das requisições em segundos",
  labelNames: ["method"],
  registers: [register],
});

const activeConnections = new promClient.Gauge({
  name: "gateway_active_connections",
  help: "Número de conexões ativas",
  registers: [register],
});

const pkgDef = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const proto = grpc.loadPackageDefinition(pkgDef).textprocessor;

const serverA = process.env.SERVER_A_HOST || "localhost:50051";
const serverB = process.env.SERVER_B_HOST || "localhost:50052";

const clientA = new proto.TextProcessor(
  serverA,
  grpc.credentials.createInsecure()
);
const clientB = new proto.TextProcessor(
  serverB,
  grpc.credentials.createInsecure()
);

const impl = {
  CountWords(call, cb) {
    activeConnections.inc();
    requestsTotal.inc({ method: "CountWords" });
    const end = requestDuration.startTimer({ method: "CountWords" });

    // Extrai stress_level dos metadados
    const metadata = call.metadata;
    const stressLevel = metadata.get("stress_level")[0] || "0";

    // Cria metadata para forward
    const forwardMetadata = new grpc.Metadata();
    forwardMetadata.add("stress_level", stressLevel);

    clientA.CountWords(
      { text: call.request.text },
      forwardMetadata,
      (err, response) => {
        end();
        activeConnections.dec();
        cb(err, response);
      }
    );
  },
  CountCharacters(call, cb) {
    activeConnections.inc();
    requestsTotal.inc({ method: "CountCharacters" });
    const end = requestDuration.startTimer({ method: "CountCharacters" });

    // Extrai stress_level dos metadados
    const metadata = call.metadata;
    const stressLevel = metadata.get("stress_level")[0] || "0";

    // Cria metadata para forward
    const forwardMetadata = new grpc.Metadata();
    forwardMetadata.add("stress_level", stressLevel);

    clientB.CountCharacters(
      { text: call.request.text },
      forwardMetadata,
      (err, response) => {
        end();
        activeConnections.dec();
        cb(err, response);
      }
    );
  },
};

// Servidor HTTP para métricas
function startMetricsServer() {
  const metricsPort = process.env.METRICS_PORT || "9090";
  const server = http.createServer(async (req, res) => {
    if (req.url === "/metrics") {
      res.setHeader("Content-Type", register.contentType);
      const metrics = await register.metrics();
      res.end(metrics);
    } else {
      res.statusCode = 404;
      res.end("Not Found");
    }
  });

  server.listen(metricsPort, () => {
    console.log(
      `Métricas disponíveis em http://localhost:${metricsPort}/metrics`
    );
  });
}

function start() {
  const s = new grpc.Server();
  s.addService(proto.TextProcessor.service, impl);

  // Reflection (ignora se lib não expõe)
  try {
    if (ServerReflection && typeof ServerReflection.enable === "function") {
      ServerReflection.enable(s, {
        textprocessor: { TextProcessor: proto.TextProcessor.service },
      });
      console.log("Reflection habilitado");
    } else {
      console.log("Reflection não disponível (prosseguindo sem)");
    }
  } catch (e) {
    console.log("Falha ao habilitar reflection (ignorando):", e.message);
  }

  const port = process.env.GATEWAY_GRPC_PORT || "4001";
  s.bindAsync(
    "0.0.0.0:" + port,
    grpc.ServerCredentials.createInsecure(),
    (err) => {
      if (err) {
        console.error("bind error", err);
        process.exit(1);
      }
      console.log("Gateway gRPC na porta", port);
      console.log("A(Python):", serverA, "| B(Go):", serverB);
      s.start();
    }
  );

  // Inicia servidor de métricas
  startMetricsServer();
}

start();
