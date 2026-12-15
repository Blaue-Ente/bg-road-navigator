import { describe, expect, it } from "vitest";
import { aiConfig, aiSetup, chatText, extraBodyFromEnv, openRouterConfig } from "@/lib/ai/provider";

const config = { url: "https://ai.example/v1/chat", key: "secret-key", model: "m" };
const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("chatText", () => {
  it("returns the answer without a reasoning block", async () => {
    const text = await chatText(
      { system: "s", user: "u" },
      {
        config,
        fetchImpl: reply(200, {
          choices: [{ message: { content: "<think>hmm</think>Hello" } }],
        }),
      }
    );
    expect(text).toBe("Hello");
  });

  it("reports the status and message of a refusal, never the key", async () => {
    const errors: string[] = [];
    const text = await chatText(
      { system: "s", user: "u" },
      {
        config,
        fetchImpl: reply(404, { detail: "Function not found for model m" }),
        onError: (message) => errors.push(message),
      }
    );
    expect(text).toBeNull();
    expect(errors[0]).toMatch(/^404 /);
    expect(errors[0]).toContain("not found");
    expect(errors[0]).not.toContain("secret-key");
  });

  it("reports an empty answer", async () => {
    const errors: string[] = [];
    await chatText(
      { system: "s", user: "u" },
      {
        config,
        fetchImpl: reply(200, { choices: [{ message: { content: "<think>x</think>" } }] }),
        onError: (message) => errors.push(message),
      }
    );
    expect(errors[0]).toContain("empty answer from m");
    expect(errors[0]).toContain("finish=");
  });

  it("is null without a config", async () => {
    expect(await chatText({ system: "s", user: "u" }, { config: null })).toBeNull();
  });
});

describe("extraBodyFromEnv", () => {
  const env = (value: Record<string, string>) => value as unknown as NodeJS.ProcessEnv;
  it("reads a JSON object and never lets it replace the model or messages", () => {
    expect(extraBodyFromEnv(env({}))).toEqual({});
    expect(
      extraBodyFromEnv(
        env({ AI_EXTRA_BODY: '{"chat_template_kwargs":{"enable_thinking":false},"model":"x","messages":[]}' })
      )
    ).toEqual({ chat_template_kwargs: { enable_thinking: false } });
    expect(extraBodyFromEnv(env({ AI_EXTRA_BODY: "not json" }))).toEqual({});
    expect(extraBodyFromEnv(env({ AI_EXTRA_BODY: "[1]" }))).toEqual({});
  });
});

describe("openRouterConfig", () => {
  const env = (value: Record<string, string>) => value as unknown as NodeJS.ProcessEnv;
  it("finds the key under the usual names and is null without one", () => {
    expect(openRouterConfig("m", env({}))).toBeNull();
    expect(openRouterConfig("m", env({ OPENROUTER_API_KEY: " k1 " }))).toMatchObject({
      key: "k1",
      model: "m",
      url: "https://openrouter.ai/api/v1/chat/completions",
    });
    expect(openRouterConfig("m", env({ OPENROUTER_API: "k2" }))?.key).toBe("k2");
    expect(
      openRouterConfig("m", env({ OPENROUTER_TOKEN: "sk-or-v1-abcdef0123456789" }))?.key
    ).toBe("sk-or-v1-abcdef0123456789");
    expect(openRouterConfig("m", env({ OPENROUTER_NOTE: "not a key" }))).toBeNull();
  });
});

describe("aiConfig", () => {
  const env = (value: Record<string, string>) => value as unknown as NodeJS.ProcessEnv;
  it("uses NVIDIA or AI_* settings by default", () => {
    expect(aiConfig(env({}))).toBeNull();
    expect(aiConfig(env({ NVIDIA_API_KEY: "n" }))).toMatchObject({ key: "n" });
    expect(aiConfig(env({ AI_API_KEY: "a", AI_BASE_URL: "https://x/v1", AI_MODEL: "m" }))).toEqual({
      url: "https://x/v1",
      key: "a",
      model: "m",
    });
  });
  it("runs on OpenRouter with its own key when AI_PROVIDER=openrouter", () => {
    expect(
      aiConfig(env({ AI_PROVIDER: "OpenRouter", OPENROUTER_API_KEY: "or-key", NVIDIA_API_KEY: "n" }))
    ).toEqual({
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: "or-key",
      model: "openai/gpt-6-luna-pro",
    });
    expect(
      aiConfig(env({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", AI_MODEL: "x/y:free" }))?.model
    ).toBe("x/y:free");
    expect(aiConfig(env({ AI_PROVIDER: "openrouter" }))).toBeNull();
  });
  it("treats a blank setting as unset", () => {
    expect(aiConfig(env({ AI_API_KEY: " ", NVIDIA_API_KEY: "n", AI_BASE_URL: "", AI_MODEL: "" }))).toEqual({
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      key: "n",
      model: "mistralai/mistral-large-4-1t-a52b",
    });
  });
});

describe("aiSetup", () => {
  const env = (value: Record<string, string>) => value as unknown as NodeJS.ProcessEnv;
  it("names NVIDIA by default, also when nothing is set", () => {
    expect(aiSetup(env({}))).toEqual({ texts: "nvidia", separateNvidia: false });
    expect(aiSetup(env({ NVIDIA_API_KEY: "n" }))).toEqual({ texts: "nvidia", separateNvidia: false });
  });

  it("names OpenRouter when the texts run there, and NVIDIA as well while its key is set", () => {
    expect(
      aiSetup(env({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", NVIDIA_API_KEY: "n" }))
    ).toEqual({ texts: "openrouter", separateNvidia: true });
    expect(aiSetup(env({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k" }))).toEqual({
      texts: "openrouter",
      separateNvidia: false,
    });
    // Switched to OpenRouter without its key: the texts are off, the car lookup stays on NVIDIA.
    expect(aiSetup(env({ AI_PROVIDER: "openrouter", NVIDIA_API_KEY: "n" }))).toEqual({
      texts: "nvidia",
      separateNvidia: false,
    });
  });

  it("calls any other address the operator's own provider", () => {
    expect(
      aiSetup(env({ AI_API_KEY: "a", AI_BASE_URL: "https://llm.example.com/v1/chat/completions" }))
    ).toEqual({ texts: "other", separateNvidia: false });
    expect(aiSetup(env({ AI_API_KEY: "a", AI_BASE_URL: "not a url" })).texts).toBe("other");
    expect(
      aiSetup(env({ AI_API_KEY: "a", AI_BASE_URL: "https://integrate.api.nvidia.com/v1/chat/completions" })).texts
    ).toBe("nvidia");
  });
});
