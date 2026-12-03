// Configuração da IA (Gemini) com rodízio de chaves e troca automática quando uma chave falha.
//
// Onde ficam as chaves: Firestore -> coleção "config" -> documento "ai":
//   apiKeys : lista com quantas chaves você quiser            (recomendado)
//   apiKey  : uma chave só                                     (formato antigo, continua funcionando)
//   model   : opcional; se não existir, usa "gemini-3.6-flash"
//
// Como funciona (window.TechStartGemini.generate):
//   1) Rodízio: cada chamada começa pela chave seguinte à última usada. A primeira chave de cada
//      visita é sorteada, para espalhar o uso entre os jogadores.
//   2) Troca automática: se a chave falhar (cota, chave inválida, instabilidade), a mesma chamada
//      tenta a próxima chave, sem o jogador perceber.
//   3) Descanso: chave que estourou a cota fica de lado por um tempo. Isso é lembrado mesmo
//      se a página for recarregada.
//   4) Erros que trocar de chave não resolve (modelo inexistente, pedido inválido) não giram o rodízio.
//
// No console do navegador: TechStartGemini.status() mostra as chaves e quais estão descansando.

(function () {
  "use strict";

  const DEFAULT_MODEL = "gemini-3.6-flash";
  const REQUEST_TIMEOUT_MS = 8000;
  const MAX_KEY_ATTEMPTS = 3;
  const COOLDOWN_STORAGE_KEY = "techstart_ai_cooldowns";
  const COOLDOWN_MS = {
    rateLimit: 60 * 1000,          // limite por minuto
    dailyQuota: 30 * 60 * 1000,    // cota do dia esgotada
    invalidKey: 60 * 60 * 1000,    // chave inválida, expirada ou bloqueada
    transient: 15 * 1000,          // instabilidade/503: evita repetir a chave na mesma rajada
  };

  let keys = [];
  let model = DEFAULT_MODEL;
  let cursor = 0;
  let cooldowns = loadCooldowns();

  // ----- utilidades -------------------------------------------------------

  function keyId(key) {
    return key.slice(-8);
  }

  function mask(key) {
    return `…${key.slice(-4)}`;
  }

  function loadCooldowns() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(COOLDOWN_STORAGE_KEY) || "{}");
      const now = Date.now();
      return Object.fromEntries(Object.entries(saved).filter(([, until]) => Number(until) > now));
    } catch (error) {
      return {};
    }
  }

  function saveCooldowns() {
    try {
      window.localStorage.setItem(COOLDOWN_STORAGE_KEY, JSON.stringify(cooldowns));
    } catch (error) {
      /* sem localStorage: o descanso vale só nesta página */
    }
  }

  function isResting(key) {
    return (cooldowns[keyId(key)] || 0) > Date.now();
  }

  function rest(key, kind) {
    const duration = COOLDOWN_MS[kind] || 0;
    if (!duration) return;
    cooldowns[keyId(key)] = Date.now() + duration;
    saveCooldowns();
  }

  // Aceita lista, texto com várias chaves (separadas por vírgula, espaço ou quebra de linha) ou o campo antigo.
  function collectKeys(data) {
    const found = [];
    const add = (value) => {
      if (Array.isArray(value)) {
        value.forEach(add);
      } else if (typeof value === "string") {
        value.split(/[\s,;]+/).forEach((part) => found.push(part));
      }
    };
    add(data.apiKeys);
    add(data.apiKey);
    return [...new Set(found.map((key) => key.trim()).filter(Boolean))];
  }

  function failure(message, kind, fatal) {
    const error = new Error(message);
    error.kind = kind;
    error.fatal = Boolean(fatal);
    return error;
  }

  // Ordem de tentativa: rodízio a partir do cursor, sem as chaves que estão descansando.
  function attemptOrder() {
    if (!keys.length) return [];
    const rotated = keys.map((_, index) => keys[(cursor + index) % keys.length]);
    const ready = rotated.filter((key) => !isResting(key));
    if (ready.length) return ready;
    // Todas descansando: tenta só a que volta primeiro, em vez de desistir de vez.
    const soonest = [...rotated].sort((a, b) => (cooldowns[keyId(a)] || 0) - (cooldowns[keyId(b)] || 0))[0];
    return [soonest];
  }

  // ----- chamada ao Gemini ---------------------------------------------------

  async function callGemini(key, prompt, generationConfig) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
          signal: controller.signal,
        }
      );
    } catch (error) {
      throw failure(
        error.name === "AbortError" ? "A IA demorou demais para responder." : "Falha de rede ao falar com a IA.",
        "transient"
      );
    } finally {
      window.clearTimeout(timer);
    }

    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const detail = JSON.stringify(data?.error || {});
      const message = data?.error?.message || `Erro ${response.status} da IA.`;
      if (response.status === 429) {
        throw failure(message, /PerDay|daily/i.test(detail) ? "dailyQuota" : "rateLimit");
      }
      if (response.status === 401 || response.status === 403 ||
          (response.status === 400 && /api[ _]?key|expired/i.test(detail))) {
        throw failure(message, "invalidKey");
      }
      if (response.status >= 500) {
        throw failure(message, "transient");
      }
      // 404 (modelo inexistente), 400 (pedido inválido): outra chave não resolve.
      throw failure(message, "request", true);
    }

    const candidate = data?.candidates?.[0];
    const text = candidate?.content?.parts?.map((part) => part.text || "").join("").trim();
    if (!text) {
      throw failure(`A IA não retornou texto (${candidate?.finishReason || "sem motivo"}).`, "empty", true);
    }
    return { text, finishReason: candidate?.finishReason || "" };
  }

  async function generate(prompt, generationConfig = {}) {
    if (window.TechStartAiConfigReady) {
      await window.TechStartAiConfigReady;
    }
    if (!keys.length) {
      throw new Error("Nenhuma chave da IA configurada.");
    }

    let lastError;
    for (const key of attemptOrder().slice(0, MAX_KEY_ATTEMPTS)) {
      try {
        const result = await callGemini(key, prompt, generationConfig);
        cursor = (keys.indexOf(key) + 1) % keys.length;
        return result;
      } catch (error) {
        lastError = error;
        cursor = (keys.indexOf(key) + 1) % keys.length;
        if (error.fatal) {
          throw error;
        }
        rest(key, error.kind);
        console.warn(`IA: a chave ${mask(key)} falhou (${error.kind}). Tentando a próxima.`, error.message);
      }
    }
    throw lastError || new Error("A IA não respondeu.");
  }

  function status() {
    return {
      model,
      keys: keys.map((key) => ({
        key: mask(key),
        descansandoPorSegundos: Math.max(0, Math.round(((cooldowns[keyId(key)] || 0) - Date.now()) / 1000)),
      })),
    };
  }

  window.TechStartGemini = { generate, status };

  // ----- carregamento da configuração -------------------------------------------

  async function loadAiConfig() {
    const client = window.TechStartFirebaseClient;

    if (!client || !client.enabled || !client.db) {
      throw new Error("Firebase ainda não está pronto/configurado.");
    }

    const doc = await client.db.collection("config").doc("ai").get();

    if (!doc.exists) {
      throw new Error("Documento config/ai não encontrado.");
    }

    const data = doc.data() || {};
    keys = collectKeys(data);
    model = String(data.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
    cursor = keys.length ? Math.floor(Math.random() * keys.length) : 0;

    if (!keys.length) {
      throw new Error("O documento config/ai não tem nenhuma chave (campo apiKeys ou apiKey).");
    }

    // Compatibilidade com código antigo que lê uma chave só.
    window.TechStartGeminiApiKey = keys[0];

    console.log(`Configuração da IA carregada (${keys.length} chave${keys.length > 1 ? "s" : ""}).`);
  }

  window.TechStartAiConfigReady = loadAiConfig().catch((error) => {
    console.error("Erro ao carregar configuração da IA:", error);
    throw error;
  });
})();
