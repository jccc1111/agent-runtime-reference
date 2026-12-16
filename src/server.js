const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Agent } = require('./agent');
const { ToolRegistry } = require('./tools');
const { registerLocalTools } = require('./local-tools');
const { DemoProvider } = require('./mock-provider');

const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const notesDir = path.join(root, 'agent-data', 'notes');
const contentTypes = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8' };

function send(response, status, body, contentType = 'application/json; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  response.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8_192) reject(new Error('Request body exceeds 8KB'));
    });
    request.on('end', () => resolve(body));
    request.on('error', reject);
  });
}

async function runAgent(input) {
  const tools = new ToolRegistry();
  registerLocalTools(tools, { notesDir });
  return new Agent({ provider: new DemoProvider(), tools }).run(input);
}

async function handler(request, response) {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'POST' && url.pathname === '/api/run') {
      const payload = JSON.parse(await readBody(request));
      if (typeof payload.message !== 'string' || !payload.message.trim()) return send(response, 400, { error: 'message is required' });
      const result = await runAgent(payload.message.trim());
      return send(response, 200, { answer: result.answer, steps: result.steps, trace: result.trace, status: result.status });
    }
    if (request.method === 'GET' && url.pathname === '/api/status') {
      return send(response, 200, { mode: 'demo-provider', tools: ['calculator', 'write_note', 'read_note'], maxSteps: 6 });
    }
    if (request.method !== 'GET') return send(response, 405, { error: 'Method not allowed' });
    const requested = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.resolve(publicDir, requested);
    if (!file.startsWith(`${publicDir}${path.sep}`)) return send(response, 403, { error: 'Forbidden' });
    const content = await fs.readFile(file);
    return send(response, 200, content, contentTypes[path.extname(file)] || 'application/octet-stream');
  } catch (error) {
    const status = error.code === 'ENOENT' ? 404 : 500;
    return send(response, status, { error: error.message });
  }
}

const port = Number(process.env.PORT || 4173);
http.createServer(handler).listen(port, () => console.log(`Agent Workbench running at http://localhost:${port}`));
