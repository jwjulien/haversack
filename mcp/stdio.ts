import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import PocketBase from 'pocketbase';
import { createPocketBaseDataSource } from '../src/mcp/data';
import { createHaversackMcpTools } from '../src/mcp/tools';

async function authenticatePocketBase(): Promise<PocketBase> {
  const url = (process.env.HAVERSACK_PB_URL || 'http://127.0.0.1:8090').trim();
  const pb = new PocketBase(url);
  pb.autoCancellation(false);

  const token = process.env.HAVERSACK_PB_TOKEN?.trim();
  const email = process.env.HAVERSACK_PB_EMAIL?.trim();
  const password = process.env.HAVERSACK_PB_PASSWORD;

  if (token) {
    pb.authStore.save(token, null);
    try {
      await pb.collection('users').authRefresh();
    } catch (err) {
      throw new Error(
        `Failed to refresh HAVERSACK_PB_TOKEN against ${url}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return pb;
  }

  if (email && password) {
    try {
      await pb.collection('users').authWithPassword(email, password);
    } catch (err) {
      throw new Error(
        `Failed to sign in to PocketBase (${url}) as ${email}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
    return pb;
  }

  throw new Error(
    'Haversack MCP requires authentication. Set either HAVERSACK_PB_TOKEN or both HAVERSACK_PB_EMAIL and HAVERSACK_PB_PASSWORD.',
  );
}

async function main() {
  const pb = await authenticatePocketBase();
  const ds = createPocketBaseDataSource(pb);
  const tools = createHaversackMcpTools(ds);

  const server = new McpServer({
    name: 'haversack',
    version: '0.1.0',
  });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema,
      },
      async (args: Record<string, unknown>) => {
        try {
          return await tool.handler(args);
        } catch (err) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: `Tool "${tool.name}" failed: ${
                  err instanceof Error ? err.message : String(err)
                }`,
              },
            ],
          };
        }
      },
    );
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `[haversack-mcp] Connected via stdio (${tools.length} tools registered, user: ${
      pb.authStore.record?.email ?? pb.authStore.record?.id ?? 'authenticated'
    })`,
  );
}

main().catch((err) => {
  console.error('[haversack-mcp] Fatal startup error:', err);
  process.exit(1);
});
