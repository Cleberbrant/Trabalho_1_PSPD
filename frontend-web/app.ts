import pb from "./textprocessor_pb.wrapper.ts";
import { TextProcessorClient } from "./TextprocessorServiceClientPb.ts";

const defaultGateway = "http://192.168.49.2:32365"; // Envoy gRPC-Web endpoint (Minikube NodePort)

let isProcessing = false;

function byId<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T | null;
}

function getTextRequestCtor(): any {
  // tenta vários caminhos possíveis dependendo de como o stub foi gerado
  return (
    // export padrão
    (pb as any).TextRequest ||
    // agrupamento comum: proto namespace
    (pb as any).textprocessor?.TextRequest ||
    (pb as any).proto?.textprocessor?.TextRequest ||
    (pb as any).default?.textprocessor?.TextRequest ||
    (pb as any).default?.TextRequest ||
    // último recurso: procurar por qualquer export que termine com "TextRequest"
    Object.values(pb).find((v: any) => v && v.name === "TextRequest")
  );
}

async function processTextViaGrpc() {
  if (isProcessing) return;

  const textInput = byId<HTMLTextAreaElement>("textInput");
  const gatewayInput = byId<HTMLInputElement>("gatewayUrl");
  const submitBtn = byId<HTMLButtonElement>("submitBtn");
  const wordCountEl = byId<HTMLElement>("wordCount");
  const charCountEl = byId<HTMLElement>("charCount");
  const errorEl = byId<HTMLElement>("error");

  if (
    !textInput ||
    !gatewayInput ||
    !submitBtn ||
    !wordCountEl ||
    !charCountEl ||
    !errorEl
  )
    return;

  const text = textInput.value.trim();
  const gatewayUrl = (gatewayInput.value || defaultGateway).trim();

  if (!text) {
    showError("Por favor, digite algum texto para análise via gRPC");
    return;
  }

  const TextRequestCtor = getTextRequestCtor();
  if (!TextRequestCtor) {
    showError(
      "Não foi possível localizar TextRequest no stub gerado (textprocessor_pb.js)."
    );
    console.error("pb exports:", pb);
    return;
  }

  try {
    isProcessing = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "⏳ Processando via gRPC...";
    wordCountEl.textContent = "...";
    charCountEl.textContent = "...";
    errorEl.style.display = "none";

    const client = new TextProcessorClient(gatewayUrl, null, null);

    const req = new TextRequestCtor();
    // campo conforme proto
    if (typeof req.setText === "function") {
      req.setText(text);
    } else {
      // fallback assign
      req.text = text;
    }

    // Preparar metadata com stress_level se ativo
    const metadata: { [key: string]: string } = stressEnabled
      ? { stress_level: String(stressLevel) }
      : {};

    // CountWords
    await new Promise<void>((resolve) => {
      client.countWords(req, metadata, (err: any, resp: any) => {
        if (err) {
          console.error("CountWords error", err);
          wordCountEl.textContent = "ERR";
        } else {
          wordCountEl.textContent =
            typeof resp.getWordCount === "function"
              ? String(resp.getWordCount())
              : String(resp.word_count ?? resp.wordCount ?? "-");
        }
        resolve();
      });
    });

    // CountCharacters
    await new Promise<void>((resolve) => {
      client.countCharacters(req, metadata, (err: any, resp: any) => {
        if (err) {
          console.error("CountCharacters error", err);
          charCountEl.textContent = "ERR";
        } else {
          charCountEl.textContent =
            typeof resp.getCharCount === "function"
              ? String(resp.getCharCount())
              : String(resp.char_count ?? resp.charCount ?? "-");
        }
        resolve();
      });
    });
  } catch (e: any) {
    console.error("Erro gRPC:", e);
    showError(e.message || String(e));
  } finally {
    isProcessing = false;
    const submit = byId<HTMLButtonElement>("submitBtn");
    if (submit) {
      submit.disabled = false;
      submit.textContent = "📊 ANALISAR VIA gRPC";
    }
  }
}

function showError(msg: string) {
  const errorEl = byId<HTMLElement>("error");
  if (!errorEl) return;
  errorEl.textContent = `⚠️ ${msg}`;
  errorEl.style.display = "block";
  setTimeout(() => (errorEl.style.display = "none"), 7000);
}

function clearText() {
  const t = byId<HTMLTextAreaElement>("textInput");
  const wc = byId<HTMLElement>("wordCount");
  const cc = byId<HTMLElement>("charCount");
  if (t) t.value = "";
  if (wc) wc.textContent = "-";
  if (cc) cc.textContent = "-";
}

function loadExample() {
  const t = byId<HTMLTextAreaElement>("textInput");
  if (!t) return;
  t.value = "teste gRPC Web integracao";
}

function demoStreaming() {
  alert("Demo streaming não implementado no cliente TS (ok no futuro).");
}

document.addEventListener("DOMContentLoaded", () => {
  const gw = byId<HTMLInputElement>("gatewayUrl");
  if (gw && (!gw.value || gw.value.includes("4000"))) gw.value = defaultGateway;

  const submit = byId<HTMLButtonElement>("submitBtn");
  if (submit)
    submit.addEventListener("click", (e) => {
      e.preventDefault();
      processTextViaGrpc();
    });

  const clearBtn = byId<HTMLButtonElement>("clearBtn");
  if (clearBtn)
    clearBtn.addEventListener("click", (e) => {
      e.preventDefault();
      clearText();
    });

  const exampleBtn = byId<HTMLButtonElement>("exampleBtn");
  if (exampleBtn)
    exampleBtn.addEventListener("click", (e) => {
      e.preventDefault();
      loadExample();
    });

  const streamBtn = byId<HTMLButtonElement>("streamBtn");
  if (streamBtn)
    streamBtn.addEventListener("click", (e) => {
      e.preventDefault();
      demoStreaming();
    });

  // Stress test event listeners
  setupStressTestListeners();
});

// ============ STRESS TEST FUNCTIONALITY ============

let stressEnabled = false;
let stressLevel = 0;

function setupStressTestListeners() {
  const stressToggle = byId<HTMLInputElement>("stressEnabled");
  const stressSlider = byId<HTMLInputElement>("stressLevel");
  const stressValueSpan = byId<HTMLElement>("stressLevelValue");
  const stressContainer = byId<HTMLElement>("stressLevelContainer");
  const burstBtn = byId<HTMLButtonElement>("burstTestBtn");

  if (stressToggle) {
    stressToggle.addEventListener("change", () => {
      stressEnabled = stressToggle.checked;

      if (stressSlider) stressSlider.disabled = !stressEnabled;
      if (burstBtn) burstBtn.disabled = !stressEnabled;
      if (stressContainer) {
        stressContainer.classList.toggle("active", stressEnabled);
      }

      console.log(`Stress mode ${stressEnabled ? "enabled" : "disabled"}`);
    });
  }

  if (stressSlider && stressValueSpan) {
    stressSlider.addEventListener("input", () => {
      stressLevel = parseInt(stressSlider.value);
      stressValueSpan.textContent = String(stressLevel);
      console.log(`Stress level set to ${stressLevel}`);
    });
  }

  if (burstBtn) {
    burstBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      await runBurstTest();
    });
  }
}

async function processTextWithStress(
  text: string,
  gatewayUrl: string,
  currentStressLevel: number
): Promise<{ success: boolean; duration: number }> {
  const startTime = performance.now();

  try {
    const TextRequestCtor = getTextRequestCtor();
    if (!TextRequestCtor) {
      throw new Error("TextRequest constructor not found");
    }

    const client = new TextProcessorClient(gatewayUrl, null, null);
    const req = new TextRequestCtor();

    if (typeof req.setText === "function") {
      req.setText(text);
    } else {
      req.text = text;
    }

    // Criar metadata com stress_level
    const metadata: { [key: string]: string } = {
      stress_level: String(currentStressLevel),
    };

    // CountWords com metadata
    await new Promise<void>((resolve, reject) => {
      client.countWords(req, metadata, (err: any, resp: any) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });

    // CountCharacters com metadata
    await new Promise<void>((resolve, reject) => {
      client.countCharacters(req, metadata, (err: any, resp: any) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });

    const duration = performance.now() - startTime;
    return { success: true, duration };
  } catch (error) {
    const duration = performance.now() - startTime;
    console.error("Request failed:", error);
    return { success: false, duration };
  }
}

async function runBurstTest() {
  const textInput = byId<HTMLTextAreaElement>("textInput");
  const gatewayInput = byId<HTMLInputElement>("gatewayUrl");
  const burstBtn = byId<HTMLButtonElement>("burstTestBtn");
  const resultsDiv = byId<HTMLElement>("stressResults");

  if (!textInput || !gatewayInput || !burstBtn || !resultsDiv) return;

  const text = textInput.value.trim() || "Teste de stress com carga intensiva";
  const gatewayUrl = (gatewayInput.value || defaultGateway).trim();
  const currentStressLevel = stressLevel;

  const BURST_SIZE = 20;

  // Atualizar UI
  burstBtn.disabled = true;
  burstBtn.textContent = "⏳ EXECUTANDO TESTE...";
  resultsDiv.style.display = "block";

  const requestsSentEl = byId<HTMLElement>("requestsSent");
  const requestsSuccessEl = byId<HTMLElement>("requestsSuccess");
  const requestsFailedEl = byId<HTMLElement>("requestsFailed");
  const avgTimeEl = byId<HTMLElement>("avgTime");

  if (requestsSentEl) requestsSentEl.textContent = String(BURST_SIZE);
  if (requestsSuccessEl) requestsSuccessEl.textContent = "0";
  if (requestsFailedEl) requestsFailedEl.textContent = "0";
  if (avgTimeEl) avgTimeEl.textContent = "...";

  console.log(
    `Starting burst test: ${BURST_SIZE} requests with stress level ${currentStressLevel}`
  );

  // Executar requisições em paralelo
  const promises: Promise<{ success: boolean; duration: number }>[] = [];
  for (let i = 0; i < BURST_SIZE; i++) {
    promises.push(processTextWithStress(text, gatewayUrl, currentStressLevel));
  }

  const results = await Promise.all(promises);

  // Processar resultados
  const successCount = results.filter((r) => r.success).length;
  const failedCount = results.filter((r) => !r.success).length;
  const totalDuration = results.reduce((sum, r) => sum + r.duration, 0);
  const avgDuration = totalDuration / results.length;

  // Atualizar estatísticas
  if (requestsSuccessEl) requestsSuccessEl.textContent = String(successCount);
  if (requestsFailedEl) requestsFailedEl.textContent = String(failedCount);
  if (avgTimeEl) avgTimeEl.textContent = `${avgDuration.toFixed(0)}ms`;

  console.log(
    `Burst test completed: ${successCount} success, ${failedCount} failed, avg ${avgDuration.toFixed(
      0
    )}ms`
  );

  // Restaurar botão
  burstBtn.disabled = false;
  burstBtn.textContent = "💥 TESTE DE RAJADA";

  if (successCount === BURST_SIZE) {
    showSuccess(
      `✅ Teste concluído! ${successCount}/${BURST_SIZE} requisições bem-sucedidas`
    );
  } else if (successCount > 0) {
    showError(
      `⚠️ Teste parcial: ${successCount}/${BURST_SIZE} bem-sucedidas, ${failedCount} falharam`
    );
  } else {
    showError("❌ Teste falhou: Todas as requisições falharam");
  }
}

function showSuccess(msg: string) {
  const errorEl = byId<HTMLElement>("error");
  if (!errorEl) return;
  errorEl.textContent = msg;
  errorEl.style.display = "block";
  errorEl.style.background =
    "linear-gradient(135deg, #d4edda 0%, #c3e6cb 100%)";
  errorEl.style.color = "#155724";
  errorEl.style.borderColor = "#c3e6cb";
  setTimeout(() => {
    errorEl.style.display = "none";
    errorEl.style.background = "";
    errorEl.style.color = "";
    errorEl.style.borderColor = "";
  }, 5000);
}
