import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
});

export async function POST(request) {
  try {
    const { model, max_tokens, system, messages } = await request.json();
    const response = await client.messages.create({
      model: model || process.env.CLAUDE_MODEL,
      max_tokens: max_tokens || 1000,
      system,
      messages,
    });
    return Response.json(response);
  } catch (error) {
    return Response.json(
      { error: { message: error.message || "API request failed" } },
      { status: error.status || 500 }
    );
  }
}
