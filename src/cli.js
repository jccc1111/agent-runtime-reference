const path = require('node:path');
const { Agent } = require('./agent');
const { ToolRegistry } = require('./tools');
const { registerLocalTools } = require('./local-tools');
const { DemoProvider } = require('./mock-provider');

function parseArgs(args) {
  const providerIndex = args.indexOf('--provider');
  const providerPath = providerIndex >= 0 ? args[providerIndex + 1] : null;
  const message = (providerIndex >= 0 ? args.filter((_, index) => index !== providerIndex && index !== providerIndex + 1) : args).join(' ').trim();
  return { providerPath, message };
}

async function main() {
  const { providerPath, message } = parseArgs(process.argv.slice(2));
  if (!message) throw new Error('Usage: node src/cli.js [--provider /absolute/path/to/adapter.js] "your request"');
  // A real adapter stays outside this repository; it exports { complete: async ({ messages, tools }) => response }.
  const provider = providerPath ? require(path.resolve(providerPath)) : new DemoProvider();
  const tools = new ToolRegistry();
  registerLocalTools(tools, { notesDir: path.resolve('agent-data', 'notes') });
  const result = await new Agent({ provider, tools }).run(message);
  console.log(result.answer);
  console.log(`steps=${result.steps} toolCalls=${result.trace.length}`);
}

main().catch((error) => {
  console.error(`Agent error: ${error.message}`);
  process.exitCode = 1;
});
