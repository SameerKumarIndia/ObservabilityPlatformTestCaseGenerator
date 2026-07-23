import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  baseURL: process.env.ANTHROPIC_BASE_URL || undefined,
});

export async function POST(request) {
  try {
    const { last3 } = await request.json();
    const response = await client.messages.create({
      model: process.env.CLAUDE_MODEL,
      max_tokens: 10,
      system: "You are a conversation monitor. Reply with exactly one word.",
      messages: [{
        role: "user",
        content: `Has this conversation reached a clear conclusion?\nConversation:\n${last3}\nReply with only: DONE or CONTINUE`,
      }],
    });
    return Response.json(response);
  } catch (error) {
    return Response.json(
      { error: { message: error.message || "API request failed" } },
      { status: error.status || 500 }
    );
  }
}
