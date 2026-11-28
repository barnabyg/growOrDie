// A model asked one question that must be answered with one JSON object of a
// given shape. The question is put to the OpenAI Responses API as a single
// strict function tool the model has to call, so the provider holds the answer
// to the schema. It knows nothing of the game: the blind player builds its
// questions and checks the answers.

export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
export const DEFAULT_TIMEOUT_MS = 120_000;
const RETRIES = 2;

/**
 * @typedef {{ instructions: string, input: string, name: string,
 *   description: string, schema: object }} StructuredRequest
 * @typedef {{ value: unknown, usage?: { inputTokens: number,
 *   outputTokens: number } }} StructuredAnswer
 * @typedef {{ identity?: { provider: string, model: string },
 *   ask(request: StructuredRequest): Promise<StructuredAnswer> }} StructuredModel
 */

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The Responses API body that asks `request` of `model`. */
export function responsesBody(request, { model, reasoningEffort }) {
  return {
    model,
    ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
    instructions: request.instructions,
    input: [{ role: "user", content: request.input }],
    tools: [
      {
        type: "function",
        name: request.name,
        description: request.description,
        strict: true,
        parameters: request.schema,
      },
    ],
    tool_choice: { type: "function", name: request.name },
    parallel_tool_calls: false,
    store: false,
  };
}

/** The tool call's arguments and the usage from a Responses API reply. */
export function readResponse(response, name) {
  if (!isRecord(response) || !Array.isArray(response.output)) {
    throw new Error("The model's response had no output.");
  }
  const call = response.output.find(
    (item) =>
      isRecord(item) &&
      item.type === "function_call" &&
      item.name === name &&
      typeof item.arguments === "string",
  );
  if (!call) throw new Error(`The model did not answer with ${name}.`);
  let value;
  try {
    value = JSON.parse(call.arguments);
  } catch {
    throw new Error(`The model's ${name} was not JSON.`);
  }
  const usage = response.usage;
  return isRecord(usage) &&
    typeof usage.input_tokens === "number" &&
    typeof usage.output_tokens === "number"
    ? {
        value,
        usage: {
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
        },
      }
    : { value };
}

/** True for HTTP statuses worth one more try. */
const retryable = (status) => status === 429 || status >= 500;

/**
 * @param {{ apiKey: string, model: string, reasoningEffort?: string,
 *   timeoutMs?: number, fetch?: typeof fetch, wait?: (ms: number) => Promise<void> }} config
 * @returns {StructuredModel}
 */
export function createOpenAiModel(config) {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("The timeout must be a positive number of milliseconds.");
  }
  const send = config.fetch ?? fetch;
  const wait =
    config.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  return {
    identity: { provider: "openai", model: config.model },
    async ask(request) {
      const body = JSON.stringify(responsesBody(request, config));
      for (let attempt = 0; ; attempt += 1) {
        const response = await send(OPENAI_RESPONSES_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            "content-type": "application/json",
          },
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) {
          return readResponse(await response.json(), request.name);
        }
        if (attempt < RETRIES && retryable(response.status)) {
          await wait(1_000 * 2 ** attempt);
          continue;
        }
        const detail = (await response.text()).slice(0, 300);
        throw new Error(`OpenAI answered ${response.status}: ${detail}`);
      }
    },
  };
}
